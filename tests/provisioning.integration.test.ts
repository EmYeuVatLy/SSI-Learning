import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID,randomBytes} from 'node:crypto';
import {createFixture,api,row,rootDb} from './helpers/qa.ts';import {apiApp} from '../server/app.ts';import {createClient} from '@supabase/supabase-js';
test('Admin provisions a real account; initial password gates API and RLS until changed',async()=>{
 const f=await createFixture();let id='';
 try{
  const username='qa.provision.'+randomUUID(),password=randomBytes(18).toString('base64url'),nextPassword=randomBytes(18).toString('base64url');
  const payload={username,code:'QA-'+randomUUID().slice(0,8),fullName:'QA tài khoản cấp mới',role:'learner',password,intakeId:f.intakeId};
  const invalid=await api(f.admin,'/admin/users','POST',{...payload,intakeId:randomUUID()});assert.equal(invalid.status,400);
  const created=await api(f.admin,'/admin/users','POST',payload);const body=await created.json();assert.equal(created.status,201,JSON.stringify(body));id=body.userId;
  const login=async(pw:string)=>apiApp.request('http://localhost:3000/api/auth/login',{method:'POST',headers:{origin:'http://localhost:3000','content-type':'application/json'},body:JSON.stringify({username,password:pw})});
  const response=await login(password),data=await response.json();assert.equal(response.status,200);assert.equal(data.user.mustChangePassword,true);
  const cookie=response.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '),csrf=decodeURIComponent(cookie.match(/ssi_csrf=([^;]+)/)![1]);
  const denied=await apiApp.request('http://localhost:3000/api/attendance/clock-in',{method:'POST',headers:{origin:'http://localhost:3000',cookie,'x-csrf-token':csrf}});assert.equal(denied.status,403);assert.equal((await denied.json()).error,'PASSWORD_CHANGE_REQUIRED');
  const token=cookie.match(/ssi_access=([^;]+)/)![1];const raw=createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_ANON_KEY!,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false}});assert.equal((await raw.from('profiles').select('id')).data?.length,0);
  const changed=await apiApp.request('http://localhost:3000/api/auth/change-password',{method:'POST',headers:{origin:'http://localhost:3000',cookie,'x-csrf-token':csrf,'content-type':'application/json'},body:JSON.stringify({currentPassword:password,newPassword:nextPassword})});assert.equal(changed.status,200,JSON.stringify(await changed.json()));
  const newLogin=await login(nextPassword);assert.equal(newLogin.status,200);assert.equal((await newLogin.json()).user.mustChangePassword,false);
  const profile=await row<{must_change_password:boolean}>(rootDb.from('profiles').select('must_change_password').eq('id',id).single());assert.equal(profile.must_change_password,false);
 }finally{
  if(id){await rootDb.from('intake_memberships').delete().eq('user_id',id);await rootDb.auth.admin.deleteUser(id);}
  await f.cleanup();
 }
});

test('Admin password reset optionally requires a new password and revokes previous sessions',async()=>{
 const f=await createFixture();
 try{
  for(const [learner,requirePasswordChange] of [[f.learner,true],[f.peer,false]] as const){
   const temporary=randomBytes(18).toString('base64url');
   const payload={newPassword:temporary,reason:'QA khôi phục tài khoản quên mật khẩu',requirePasswordChange};
   assert.equal((await api(f.mentor,`/admin/users/${learner.id}/reset-password`,'POST',payload)).status,403);
   const reset=await api(f.admin,`/admin/users/${learner.id}/reset-password`,'POST',payload);assert.equal(reset.status,200,JSON.stringify(await reset.clone().json()));
   assert.equal((await api(learner,'/workspace')).status,401);
   const login=async(password:string)=>apiApp.request('http://localhost:3000/api/auth/login',{method:'POST',headers:{origin:'http://localhost:3000','content-type':'application/json'},body:JSON.stringify({username:learner.username,password})});
   assert.equal((await login(learner.password)).status,401);
   const response=await login(temporary);assert.equal(response.status,200);assert.equal((await response.json()).user.mustChangePassword,requirePasswordChange);
   const cookie=response.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '),csrf=decodeURIComponent(cookie.match(/ssi_csrf=([^;]+)/)![1]);
   const token=cookie.match(/ssi_access=([^;]+)/)![1];const raw=createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_ANON_KEY!,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false}});
   const visible=await raw.from('profiles').select('id');assert.equal(visible.error,null);assert.equal((visible.data?.length||0)>0,!requirePasswordChange);
   if(requirePasswordChange){
    const nextPassword=randomBytes(18).toString('base64url');
    const changed=await apiApp.request('http://localhost:3000/api/auth/change-password',{method:'POST',headers:{origin:'http://localhost:3000',cookie,'x-csrf-token':csrf,'content-type':'application/json'},body:JSON.stringify({currentPassword:temporary,newPassword:nextPassword})});assert.equal(changed.status,200,JSON.stringify(await changed.clone().json()));
    const next=await login(nextPassword);assert.equal(next.status,200);assert.equal((await next.json()).user.mustChangePassword,false);
   }
   const audit=await row<{after_data:{must_change_password:boolean}}>(rootDb.from('audit_logs').select('after_data').eq('entity_id',learner.id).eq('action','ADMIN_RESET_PASSWORD').single());assert.equal(audit.after_data.must_change_password,requirePasswordChange);
  }
 }finally{await f.cleanup();}
});
