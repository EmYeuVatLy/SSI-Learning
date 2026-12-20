import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createFixture,api,row,rootDb} from './helpers/qa.ts';
import {mapWorkspacePayload} from '../src/services/workspaceMapper.ts';
import {randomUUID} from 'node:crypto';
import {getVnNow} from '../shared/time.ts';
import type {Database} from '../server/database.types.ts';

let f:Awaited<ReturnType<typeof createFixture>>;
before(async()=>{f=await createFixture();});after(async()=>{if(f)await f.cleanup();});

test('remove from one course retains identity and history; archive locks and hides the account',async()=>{
 const removed=await api(f.admin,`/courses/${f.courseId}/remove-learner`,'POST',{learnerId:f.peer.id,reason:'QA gỡ khỏi khóa'});assert.equal(removed.status,200,JSON.stringify(await removed.clone().json()));
 const enrollment=await row<{status:string}>(rootDb.from('course_enrollments').select('status').eq('course_id',f.courseId).eq('user_id',f.peer.id).single());assert.equal(enrollment.status,'suspended');
 const identity=await row<{account_status:string}>(rootDb.from('profiles').select('account_status').eq('id',f.peer.id).single());assert.equal(identity.account_status,'active');
 const archived=await api(f.admin,`/admin/users/${f.peer.id}/archive`,'POST',{reason:'QA giữ hồ sơ đối chiếu'});assert.equal(archived.status,200,JSON.stringify(await archived.clone().json()));
 assert.equal((await api(f.peer,'/workspace')).status,401);
 const adminPayload=await (await api(f.admin,'/workspace')).json();const mapped=mapWorkspacePayload(adminPayload);const user=mapped.state.users.find(u=>u.id===f.peer.id);assert(user?.archivedAt);assert.equal(user?.accountStatus,'locked');
 const restored=await api(f.admin,`/admin/users/${f.peer.id}/restore`,'POST',{reason:'QA khôi phục hồ sơ'});assert.equal(restored.status,200,JSON.stringify(await restored.clone().json()));
 const afterRestore=await row<{account_status:string;archived_at:string|null}>(rootDb.from('profiles').select('account_status,archived_at').eq('id',f.peer.id).single());assert.equal(afterRestore.account_status,'locked');assert.equal(afterRestore.archived_at,null);
});

test('course removal is admin-only, revokes the selected course and retains progress, membership and other enrollments',async()=>{
 const g=await createFixture();
 try{
  const created=await api(g.admin,'/courses','POST',{code:'QA-'+randomUUID().slice(0,8),name:'QA Khóa học khác',intakeId:g.intakeId,startDate:getVnNow().date,endDate:'2027-12-31'});
  assert.equal(created.status,201);const other=(await created.json()).course;
  assert.equal((await api(g.admin,`/courses/${other.id}/enroll-bulk`,'POST',{userIds:[g.peer.id]})).status,200);
  const materialResponse=await api(g.admin,`/courses/${g.courseId}/materials`,'POST',{title:'QA Học liệu giữ lịch sử'});
  assert.equal(materialResponse.status,201);const material=(await materialResponse.json()).material;
  assert.equal((await api(g.peer,`/materials/${material.id}/toggle`,'POST')).status,200);
  const membership=await row<Database['public']['Tables']['intake_memberships']['Row']>(rootDb.from('intake_memberships').select('*').eq('intake_id',g.intakeId).eq('user_id',g.peer.id).single());
  const enrollment=await row<Database['public']['Tables']['course_enrollments']['Row']>(rootDb.from('course_enrollments').select('*').eq('course_id',g.courseId).eq('user_id',g.peer.id).single());
  const otherEnrollment=await row<Database['public']['Tables']['course_enrollments']['Row']>(rootDb.from('course_enrollments').select('*').eq('course_id',other.id).eq('user_id',g.peer.id).single());
  const progress=await row<Database['public']['Tables']['material_progress']['Row']>(rootDb.from('material_progress').select('*').eq('material_id',material.id).eq('user_id',g.peer.id).single());
  const checklist=await row(rootDb.from('checklist_items').select('id').eq('course_id',g.courseId).eq('learner_id',g.peer.id).order('id'));
  const path=`/courses/${g.courseId}/remove-learner`,body={learnerId:g.peer.id,reason:'QA loại khỏi một khóa cụ thể'};
  for(const actor of [g.learner,g.peer,g.mentor,g.manager])assert.equal((await api(actor,path,'POST',body)).status,403);
  assert.equal((await api(g.admin,path,'POST',{...body,reason:' '})).status,400);
  const outsider=await g.addLearner();assert.equal((await api(g.admin,path,'POST',{...body,learnerId:outsider.id})).status,404);
  assert.equal((await api(g.admin,path,'POST',body)).status,200);
  assert.equal((await api(g.admin,path,'POST',body)).status,409);
  const learnerWorkspace=await (await api(g.peer,'/workspace')).json();
  assert(!learnerWorkspace.courses.some((c:{id:string})=>c.id===g.courseId));
  assert(learnerWorkspace.courses.some((c:{id:string})=>c.id===other.id));
  const privateMaterials=await g.peer.db.from('learning_materials').select('id').eq('id',material.id);assert.equal(privateMaterials.error,null);assert.deepEqual(privateMaterials.data,[]);
  assert.deepEqual(await row(rootDb.from('intake_memberships').select('*').eq('id',membership.id).single()),membership);
  assert.deepEqual(await row(rootDb.from('course_enrollments').select('*').eq('id',otherEnrollment.id).single()),otherEnrollment);
  assert.deepEqual(await row(rootDb.from('material_progress').select('*').eq('id',progress.id).single()),progress);
  assert.deepEqual(await row(rootDb.from('checklist_items').select('id').eq('course_id',g.courseId).eq('learner_id',g.peer.id).order('id')),checklist);
  assert.equal((await row<{status:string}>(rootDb.from('course_enrollments').select('status').eq('id',enrollment.id).single())).status,'suspended');
  const audit=await row<{reason:string;actor_id:string}>(rootDb.from('audit_logs').select('reason,actor_id').eq('entity_id',enrollment.id).eq('action','REMOVE_LEARNER_FROM_COURSE').single());
  assert.equal(audit.reason,body.reason);assert.equal(audit.actor_id,g.admin.id);
 }finally{await g.cleanup();}
});
