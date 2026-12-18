import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createFixture,api,row,rootDb} from './helpers/qa.ts';
import {mapWorkspacePayload} from '../src/services/workspaceMapper.ts';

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
