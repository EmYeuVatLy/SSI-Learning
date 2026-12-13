import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {apiApp} from '../server/app.ts';
import {assertIsolatedTestTarget} from './helpers/safety.ts';
import {qaUser,rootDb,type QaUser} from './helpers/qa.ts';
import {rm} from 'node:fs/promises';
assertIsolatedTestTarget();
const actors:QaUser[]=[];
before(async()=>{actors.push(await qaUser('admin'));actors.push(await qaUser('learner'));});
after(async()=>{for(const user of actors){assert(user.username.startsWith('qa.'));await rootDb.from('audit_logs').delete().eq('actor_id',user.id);const removed=await rootDb.auth.admin.deleteUser(user.id);assert.equal(removed.error,null);await rm(`.cache/qa-users/${user.id}.json`,{force:true});}});

const request=(path:string,options:RequestInit={})=>apiApp.request('http://localhost:3000/api'+path,options);
async function login(prefix:string){
  const actor=actors[prefix==='SEED_ADMIN'?0:1];
  const response=await request('/auth/login',{method:'POST',headers:{'content-type':'application/json',host:'localhost:3000',origin:'http://localhost:3000'},body:JSON.stringify({username:actor.username,password:actor.password})});
  assert.equal(response.status,200,'Real Supabase Auth login should succeed');
  const cookies=response.headers.getSetCookie();
  assert(cookies.some(x=>x.startsWith('ssi_access=') && x.includes('HttpOnly')));
  assert(cookies.some(x=>x.startsWith('ssi_refresh=') && x.includes('HttpOnly')));
  return {cookie:cookies.map(x=>x.split(';')[0]).join('; '),body:await response.json()};
}
test('Independent admin and learner sessions resolve actual database roles',async()=>{
  const admin=await login('SEED_ADMIN'); const learner=await login('SEED_LEARNER');
  assert.equal(admin.body.user.role,'admin'); assert.equal(learner.body.user.role,'learner'); assert.notEqual(admin.body.user.id,learner.body.user.id);
  for(const session of [admin,learner]){
    const me=await request('/auth/me',{headers:{cookie:session.cookie}}); assert.equal(me.status,200); assert.equal((await me.json()).user.id,session.body.user.id);
  }
  const denied=await request('/admin/users',{method:'POST',headers:{origin:'http://localhost:3000',cookie:learner.cookie,'content-type':'application/json','x-csrf-token':decodeURIComponent(learner.cookie.match(/ssi_csrf=([^;]+)/)![1])},body:'{}'}); assert.equal(denied.status,403);
});
test('Anonymous, cross-origin and missing CSRF writes are rejected',async()=>{
  assert.equal((await request('/auth/me')).status,401);
  assert.equal((await request('/auth/login',{method:'POST',headers:{host:'localhost:3000',origin:'https://attacker.invalid','content-type':'application/json'},body:'{}'})).status,403);
  const learner=await login('SEED_LEARNER');
  const noCsrf=await request('/attendance/clock-in',{method:'POST',headers:{origin:'http://localhost:3000',cookie:learner.cookie}});assert.equal(noCsrf.status,403);assert.equal((await noCsrf.json()).error,'CSRF_INVALID');
});
test('Locking an account invalidates an already authenticated session',async()=>{
  const learner=await login('SEED_LEARNER');
  const db=createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
  try{
    const changed=await db.from('profiles').update({account_status:'locked'}).eq('id',learner.body.user.id); assert.equal(changed.error,null);
    assert.equal((await request('/auth/me',{headers:{cookie:learner.cookie}})).status,403);
  }finally{await db.from('profiles').update({account_status:'active'}).eq('id',learner.body.user.id);}
});
