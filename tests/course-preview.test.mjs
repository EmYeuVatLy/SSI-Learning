import { createApprovalPreview } from '../scripts/v4-approvals.mjs';
import { createResultsFixture } from '../scripts/v4-results-fixture.mjs';
import test from 'node:test';
import { createSettingsPreview } from '../scripts/v4-settings.mjs';
import assert from 'node:assert/strict';
import { createSupplementalWorkflowsPreview } from '../scripts/v4-supplemental-workflows-fixture.mjs';

test('Local course preserves learning progress, roadmap evidence and review across roles', () => {
  const preview = createSupplementalWorkflowsPreview({
    courses:[{id:'c', status:'Đang mở', roadmap:[]}],
    enrollments:[{course_id:'c', user_id:'u', status:'active'}],
    profiles:[{id:'u', role:'learner', account_status:'active'}],
    materials:[{id:'m', course_id:'c'}], materialProgress:[], memberships:[], checklistItems:[],
  });
  const learner = (path, data = {}) => preview.handle('learner', 'u', path, 'POST', data);
  const toggle = () => learner('/api/materials/m/toggle').body.completed;
  assert.equal(toggle(), true);
  assert.equal(toggle(), false);
  const phase = {id:'p',title:'Hội nhập',weekLabel:'Tuần 1',targetOutcome:'',status:'Đang thực hiện'};
  const save = (id) => preview.handle('admin','a','/api/courses/c/roadmap','PUT',{phases:[{...phase,id}]});
  assert.equal(save('p').status,200);
  const submit = () => learner('/api/courses/c/roadmap-submissions',{phaseId:'p',content:'Bài thực hành',attachments:[]});
  const submission = submit().body.submission;
  const review = (status) => preview.handle('admin','a','/api/roadmap-submissions/'+submission.id+'/review','POST',{status,feedback:'Nhận xét'});
  assert.equal(submit().status,409);
  assert.equal(review('Yêu cầu sửa').status,200);
  assert.equal(submit().status,200);
  assert.equal(review('Đã duyệt').status,200);
  assert.equal(preview.scope('learner','u').roadmapSubmissions[0].status,'Đã duyệt');
  assert.equal(preview.scope('learner','other').roadmapSubmissions.length,0);
  assert.equal(save('other').status,409);
});

test('Training settings validate both sections before writing and protect manager scopes and audit logs', () => {
  const profiles = [{id:'m',role:'manager',account_status:'active'},{id:'l',role:'learner',account_status:'active'}];
  const shift = {shiftName:'Ca sáng',shiftStart:'08:00',shiftEnd:'12:00',lateThreshold:'08:15',minAttendancePercent:85};
  const preview=createSettingsPreview({shift,profiles,intake:{id:'i'}});
  const save=(role,changes)=>preview.handle(role,'actor','/api/admin/settings','PUT',changes);
  const changed={...shift,shiftEnd:'16:00'};
  assert.equal(save('learner',{attendance_shift:changed}).status,403);
  assert.equal(save('admin',{attendance_shift:changed,journal_deadline:{hour:99}}).status,400);
  assert.equal(shift.shiftEnd,'12:00');
  assert.equal(save('admin',{attendance_shift:changed}).status,200);
  assert.equal(preview.scope('learner').systemSettings[0].value.shiftEnd,'16:00');
  const grant=(managerId,isActive)=>preview.handle('admin','actor','/api/admin/intakes/i/managers','POST',{managerId,isActive});
  assert.equal(grant('l',true).status,400);
  assert.equal(grant('m',true).status,200);
  assert.equal(preview.scope('admin').managerScopes[0].is_active,true);
  assert.equal(grant('m',false).status,200);
  assert.equal(preview.scope('admin').managerScopes[0].is_active,false);
  assert.equal(preview.scope('admin').auditLogs.length,3);
  assert.equal(preview.scope('learner').auditLogs,undefined);
  assert.equal(preview.scope('learner').managerScopes,undefined);
});

test('Deadline notifications follow active enrollments, skip completed work and deduplicate per day', () => {
  const profiles=[{id:'l',role:'learner',account_status:'active'}];
  const preview=createSettingsPreview({profiles,intake:{id:'i'}});
  const w={serverVnNow:{date:'2026-12-25',isoUtc:'2026-12-25T02:00:00Z'},
    enrollments:[{user_id:'l',course_id:'c',status:'active'}],memberships:[{user_id:'l',status:'Đang tham gia'}],
    courses:[{id:'c',status:'Đang mở'}],weeklyJournals:[],quizzes:[],attempts:[],
    assignments:['a','b'].map(id=>({id,title:id,course_id:'c',due_at:'2026-12-25T09:00:00Z'})),
    submissions:[{assignment_id:'a',learner_id:'l',status:'Đã chấm'}]};
  const send=()=>preview.handle('admin','actor','/api/reports/run-reminders','POST',{},()=>w).body.remindersCreated;
  assert.equal(send(),1);
  assert.equal(send(),0);
  assert.deepEqual(preview.inbox('l',[]).map(n=>n.source),['due:assignment:b']);
  assert.equal(preview.inbox('other',[]).length,0);
});

test('Approval preview mirrors journal and checklist decisions without changing another learner or a published week', () => {
  const {weeklyJournals,checklistItems} = createResultsFixture('2026-12-20T07:00:00Z','intake');
  const review = createApprovalPreview(weeklyJournals,checklistItems);
  const student = weeklyJournals[0].learner_id;
  const otherWeek = structuredClone(weeklyJournals[1]);
  const change = (nextStatus, expectedRevision, staff=true) => review.handle(staff?'admin':'learner',staff?'admin':student,
    '/api/practice/journals/j1/transition','POST',{expectedRevision,nextStatus,reason:'Nhận xét tuần 1'});
  assert.equal(change('Mở lại',1).status,200);
  assert.equal(weeklyJournals[0].kpi_published,false);
  assert.equal(change('Đã duyệt',2).status,409);
  assert.equal(change('Đã gửi',2,false).status,200);
  assert.equal(change('Đã duyệt',3,false).status,403);
  assert.equal(change('Yêu cầu sửa',3).status,200);
  assert.equal(change('Đã gửi',4,false).status,200);
  assert.equal(change('Đã duyệt',3).status,409);
  assert.equal(change('Đã duyệt',5).status,200);
  const mine = review.scope('learner',student);
  assert.equal(mine.journalRevisions.length,5);
  assert.equal(mine.weeklyJournals[0].kpi_published,true);
  assert.equal(review.scope('learner','other').journalRevisions.length,0);
  const url='/api/practice/checklist/checklist-result-18/update';
  assert.equal(review.handle('learner',student,url,'POST',{status:'Đã gửi',evidenceText:'Nội dung'}).status,200);
  assert.equal(review.handle('admin','admin',url,'POST',{status:'Đã duyệt',reviewNote:'Đủ minh chứng'}).status,200);
  assert.equal(review.scope('learner',student).checklistHistory.at(-1).reason,'Đủ minh chứng');
  assert.deepEqual(weeklyJournals[1],otherWeek);
});
