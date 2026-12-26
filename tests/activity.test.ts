import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveNotices, workInfo } from '../src/utils/activity.ts';
import { createPreviewInbox } from '../scripts/v4-notifications.mjs';
import { getVnNow } from '../shared/time.ts';
import type { Course, LmsStoreState, UserProfile } from '../src/types/lms.ts';

function sample() {
  const actor = {id:'u', role:'learner'} as UserProfile;
  const course = {id:'c',code:'M01',status:'Đang mở',enrolledUserIds:['u'],
    assignments:[{id:'a',title:'VN-Index',dueDate:'2026-12-20 17:00',allowLate:true,submissions:[]}],
    quizzes:[{id:'q',title:'Cuối kỳ',opensAt:'2026-12-25T01:00:00Z',dueAt:'2026-12-28T13:00:00Z',attempts:[]}]
  } as unknown as Course;
  const state = {courses:[course],serverVnNow:getVnNow(new Date('2026-12-24T10:00Z')),
    users:[actor], weeklyJournals:[{id:'j',periodLabel:'Tuần 2',status:'Đã duyệt',courseId:'c',learnerId:'u',dueAt:'2026-12-25T13:00Z'}],
    notifications:[{eventKey:'due:assignment:a:2026-12-24'},{eventKey:'due:quiz:q:2026-12-24'}]
  } as unknown as LmsStoreState;
  return {actor, course, state};
}

test('Deadline notices use server time and stop requesting action on submission', () => {
  const {actor,course,state} = sample();
  const [late, future] = resolveNotices(state, actor);
  assert.match(late.title,/Quá hạn/);
  assert.equal(late.requiresAction,true);
  assert.deepEqual(late.target,{kind:'course',id:'c',item:'a',tab:'training'});
  assert.match(future.title,/Chưa mở/);
  assert.match(future.detail,/25\/12\/2026 08:00.*28\/12\/2026 20:00/);
  assert.equal(future.requiresAction,false);
  course.assignments[0].allowLate=false;
  assert.equal(resolveNotices(state,actor)[0].requiresAction,false);
  course.assignments[0].submissions.push({learnerId:'u',status:'Đã nộp'} as never);
  state.serverVnNow=getVnNow(new Date('2026-12-28T04:00Z'));
  const [done, due] = resolveNotices(state,actor);
  assert.match(done.title,/Đã hoàn thành/);
  assert.match(due.title,/Sắp đến hạn/);
  assert.equal(due.requiresAction,true);
});

test('Only pending journals and ungraded submissions require staff action', () => {
  const {actor,course,state} = sample();
  actor.role='admin';
  const journal = () => workInfo(state,actor,course,'journal','j');
  assert.equal(journal()?.action,false);
  state.weeklyJournals[0].status='Đã gửi';
  assert.equal(journal()?.action,true);
  course.quizzes[0].attempts.push({status:'Đã nộp'} as never);
  const quiz = () => workInfo(state,actor,course,'quiz','q');
  assert.equal(quiz()?.action,true);
  course.quizzes[0].attempts[0].status='Đã chấm';
  assert.equal(quiz()?.action,false);
});

test('Preview follows the next session and retains per-record read state', () => {
  const sync=createPreviewInbox('learner','u');
  const data={serverVnNow:{isoUtc:'2026-12-24T10:00Z'},attendanceRecords:[],courses:[{id:'c',status:'Đang mở'}],
    enrollments:[{course_id:'c',user_id:'u',status:'active'}],assignments:[],quizzes:[],weeklyJournals:[],
    trainingSessions:[25,23,30].map(day=>({course_id:'c',id:'s'+day,title:'Buổi '+day,scheduled_start:'2026-12-'+day+'T02:00Z'}))};
  const [first]=sync(data);
  assert.equal(first.event_key,'session:s25');
  first.read_at=null;
  assert.equal(sync(data)[0].read_at,null);
  data.serverVnNow.isoUtc='2026-12-26T02:00Z';
  assert.deepEqual(sync(data).map(n=>n.event_key),['session:s30','session:s25']);
  data.enrollments=[];
  assert.equal(sync(data).length,0);
});
