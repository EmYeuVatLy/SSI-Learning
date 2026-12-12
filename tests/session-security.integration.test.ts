import test from 'node:test';import assert from 'node:assert/strict';
import {api,qaUser,rootDb} from './helpers/qa.ts';
import {apiApp} from '../server/app.ts';
test('Logout revokes the server session and direct database access using the old JWT',async()=>{
 const u=await qaUser('learner');try{
  assert.equal((await api(u,'/auth/me')).status,200);
  const logout=await api(u,'/auth/logout','POST');assert.equal(logout.status,200,JSON.stringify(await logout.json()));
  assert.equal((await api(u,'/auth/me')).status,401);
  const raw=await u.db.from('profiles').select('id').eq('id',u.id);assert.equal(raw.data?.length??0,0);
 }finally{await rootDb.auth.admin.deleteUser(u.id);}
});
test('Login attempts are counted atomically in PostgreSQL',async()=>{
 const u=await qaUser('learner');try{
  const statuses=await Promise.all(Array.from({length:7},async()=>{const response=await apiApp.request('http://localhost:3000/api/auth/login',{method:'POST',headers:{origin:'http://localhost:3000','content-type':'application/json'},body:JSON.stringify({username:u.username,password:'incorrect-qa-password'})});return response.status;}));
  assert(statuses.filter(x=>x===429).length>=2);assert(statuses.every(x=>x===401||x===429));
 }finally{await rootDb.auth.admin.deleteUser(u.id);}
});
test('Google OAuth checks signed state before any token exchange',async()=>{
 const oldId=process.env.GOOGLE_OAUTH_CLIENT_ID;const oldSecret=process.env.GOOGLE_OAUTH_CLIENT_SECRET;
 process.env.GOOGLE_OAUTH_CLIENT_ID='qa-client.invalid';process.env.GOOGLE_OAUTH_CLIENT_SECRET='qa-placeholder';
 try{
  const start=await apiApp.request('http://localhost:3000/api/auth/google/start');assert.equal(start.status,302);
  const redirect=new URL(start.headers.get('location')!);assert(redirect.searchParams.get('nonce'));assert.equal(redirect.searchParams.get('code_challenge_method'),'S256');assert(start.headers.getSetCookie().some(x=>x.includes('HttpOnly')));
  const rejected=await apiApp.request('http://localhost:3000/api/auth/google/callback?code=qa&state=forged');assert.equal(rejected.status,302);assert(rejected.headers.get('location')?.includes('invalid_state'));
 }finally{if(oldId===undefined)delete process.env.GOOGLE_OAUTH_CLIENT_ID;else process.env.GOOGLE_OAUTH_CLIENT_ID=oldId;if(oldSecret===undefined)delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;else process.env.GOOGLE_OAUTH_CLIENT_SECRET=oldSecret;}
});
