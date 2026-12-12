import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createFixture,api,row,rootDb} from './helpers/qa.ts';
import {mapWorkspacePayload} from '../src/services/workspaceMapper.ts';

let f:Awaited<ReturnType<typeof createFixture>>;
before(async()=>{f=await createFixture();});
after(async()=>{if(f)await f.cleanup();});

test('admin assigns mentor work; learner cannot see or report it; admin reviews it',async()=>{
 const dueAt=new Date(Date.now()+86400000).toISOString();
 const created=await api(f.admin,'/practice/mentoring/mentor-work','POST',{courseId:f.courseId,mentorId:f.mentor.id,title:'Phản hồi nhật ký tuần',description:'Kiểm tra bài thực hành',dueAt});
 const body=await created.json();assert.equal(created.status,201,JSON.stringify(body));const id=body.task.id;
 assert.equal((await api(f.learner,'/practice/mentoring/mentor-work','POST',{courseId:f.courseId,mentorId:f.mentor.id,title:'Giả',dueAt})).status,403);
 assert.equal((await api(f.learner,`/practice/mentoring/mentor-work/${id}/report`,'POST',{evidenceText:'Giả'})).status,403);
 const learnerPayload=await (await api(f.learner,'/workspace')).json();assert.equal(learnerPayload.mentorWorkTasks.length,0);
 const mentorPayload=await (await api(f.mentor,'/workspace')).json();const mapped=mapWorkspacePayload(mentorPayload);assert(mapped.state.mentorWorkTasks.some(t=>t.id===id));
 assert.equal((await api(f.admin,`/practice/mentoring/mentor-work/${id}/review`,'POST',{status:'Đã duyệt'})).status,409);
 const report=await api(f.mentor,`/practice/mentoring/mentor-work/${id}/report`,'POST',{evidenceText:'Đã đối chiếu và phản hồi'});assert.equal(report.status,200,JSON.stringify(await report.clone().json()));
 const reviewed=await api(f.admin,`/practice/mentoring/mentor-work/${id}/review`,'POST',{status:'Đã duyệt',reviewNote:'Đạt yêu cầu'});assert.equal(reviewed.status,200,JSON.stringify(await reviewed.clone().json()));
 const saved=await row<{status:string;submitted_at:string;reviewed_at:string}>(rootDb.from('mentor_work_tasks').select('status,submitted_at,reviewed_at').eq('id',id).single());assert.equal(saved.status,'Đã duyệt');assert(saved.submitted_at&&saved.reviewed_at);assert(new Date(saved.submitted_at)<=new Date(dueAt));
});
