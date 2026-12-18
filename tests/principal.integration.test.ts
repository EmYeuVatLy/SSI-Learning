import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createFixture,api,rootDb} from './helpers/qa.ts';
let f:Awaited<ReturnType<typeof createFixture>>;
before(async()=>{f=await createFixture();});after(async()=>{if(f)await f.cleanup();});
test('principal is caller-only and observes scope revocation without cached privileges',async()=>{
 const read=await f.learner.db.rpc('rpc_request_principal');assert.equal(read.error,null);
 const result=read.data as Record<string,unknown>;assert.equal(result.id,f.learner.id);assert.equal(result.sessionLive,true);assert(!('technical_email' in result));
 const before=await (await api(f.mentor,'/auth/me')).json();assert(before.user.assignedIntakeIds.includes(f.intakeId));
 const revoke=await api(f.admin,`/admin/intakes/${f.intakeId}/mentors`,'POST',{mentorId:f.mentor.id,action:'revoke',reason:'QA scope freshness'});assert.equal(revoke.status,200);
 const next=await (await api(f.mentor,'/auth/me')).json();assert(!next.user.assignedIntakeIds.includes(f.intakeId));
});
test('revoked sessions cannot recover profile data through the new principal RPC',async()=>{
 const revoked=await rootDb.rpc('rpc_revoke_user_sessions',{p_user_id:f.peer.id});assert.equal(revoked.error,null);
 const read=await f.peer.db.rpc('rpc_request_principal');assert.equal(read.error,null);assert.deepEqual(read.data,{sessionLive:false});
 assert.equal((await api(f.peer,'/workspace')).status,401);
});
