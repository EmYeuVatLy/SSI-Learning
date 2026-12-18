import {test} from 'node:test';import assert from 'node:assert/strict';import {createFixture,api} from './helpers/qa.ts';
test('operational metadata is admin-only and its SQL function is not exposed to authenticated callers',async()=>{
 const f=await createFixture();try{
  for(const u of [f.learner,f.mentor,f.manager]){assert.equal((await api(u,'/admin/operations')).status,403);assert((await u.db.rpc('rpc_operator_health')).error);}
  assert((await f.admin.db.rpc('rpc_operator_health')).error,'Only the backend service role executes the health SQL');
  const response=await api(f.admin,'/admin/operations');assert.equal(response.status,200);const body=await response.json();assert(body.readiness.ok);assert(body.metrics.databaseBytes>0);assert.equal(body.metrics.egressMeasured,false);assert(!JSON.stringify(body).includes(process.env.SUPABASE_SERVICE_ROLE_KEY!));
 }finally{await f.cleanup();}
});
