import assert from 'node:assert/strict';import {_android as android,expect,type Page} from '@playwright/test';import {randomUUID,randomBytes} from 'node:crypto';import {readFile,writeFile,rm} from 'node:fs/promises';
import {cloudAdmin,privateDirectory,remoteQuery} from './lib/cloud-backup.ts';
const checkUi=expect.configure({timeout:25000});
const {db}=await cloudAdmin(),serial='emulator-5556',pkg='vn.ssitraining.pilot';
const device=(await android.devices()).find(d=>d.serial()===serial);assert(device,'Use the fixed isolated QA emulator');
assert.equal((await device.shell('getprop ro.kernel.qemu')).toString().trim(),'1');
await privateDirectory('.cache/android-qa');const journal='.cache/android-qa/identities.json';
type Owned={id:string;username:string;email:string};let owned:Owned[]=[];
const checked=async<T>(p:PromiseLike<{data:T;error:unknown}>)=>{const r=await p;assert.equal(r.error,null);return r.data;};
async function cleanup(){for(const u of owned){assert(u.username.startsWith('qa.mobile.')&&u.email.endsWith('@qa.ssi.invalid'));const found=await db.auth.admin.getUserById(u.id);if(!found.data.user)continue;assert.equal(found.data.user.email,u.email);const p=await checked(db.from('profiles').select('code').eq('id',u.id).maybeSingle());if(p)assert.equal(p.code,u.username);await checked(db.from('audit_logs').delete().eq('actor_id',u.id));assert.equal((await db.auth.admin.deleteUser(u.id)).error,null);}if(owned.length)assert.equal((await checked(db.from('profiles').select('id').in('id',owned.map(u=>u.id))))?.length,0);await rm(journal,{force:true});owned=[];}
try{owned=JSON.parse(await readFile(journal,'utf8'));await cleanup();}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
const counts=()=>remoteQuery(`SELECT (SELECT count(*) FROM profiles WHERE code NOT LIKE 'qa.%' AND code NOT LIKE 'backup-qa.%') AS profiles,(SELECT count(*) FROM attendance_records) AS attendance,(SELECT count(*) FROM storage.objects) AS storage_objects;`);
const before=await counts(),report:Record<string,unknown>={checkedAt:new Date().toISOString(),environment:'Android 17 API37 x86_64 emulator; not a physical device',before};
let page:Page;const secrets:string[]=[];
const native=async(path:string,method='GET',body?:unknown)=>page.evaluate(async options=>{try{return await(window as any).Capacitor.Plugins.SsiSession.request(options);}catch(e){return{error:(e as any).code||'NATIVE_ERROR'};}},{path,method,body:body===undefined?undefined:JSON.stringify(body)});
async function login(username:string,password:string){await page.reload();await checkUi(page.locator('#login-username')).toBeVisible();await page.locator('#login-username').fill(username);await page.locator('#login-password').fill(password);await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await checkUi(page.locator('.ssi-shell')).toBeVisible();}
try{
 page=await(await device.webView({pkg})).page();await device.shell('logcat -c');
 // The debug APK must disable Capacitor method-data logging before credentials
 // are supplied. Inspect packaged assets independently before running this tool.
 const bad=await native('https://example.invalid/api/auth/login');assert.equal(bad.error,'NATIVE_ERROR');
 const ready=await native('/api/live');assert.equal(ready.status,200,'Emulator TLS/network not ready; no certificate bypass is allowed');
 const results=[];
 for(const role of ['learner','mentor','manager','admin'] as const){
  console.log('Checking role',role);
  const suffix=randomUUID(),username='qa.mobile.'+suffix,email=suffix+'@qa.ssi.invalid',password=randomBytes(24).toString('base64url');secrets.push(password);
  const auth=await db.auth.admin.createUser({email,password,email_confirm:true});assert(auth.data.user&&!auth.error);const id=auth.data.user.id;owned.push({id,username,email});await writeFile(journal,JSON.stringify(owned));
  await checked(db.from('profiles').insert({id,code:username,full_name:'QA mobile release',role,must_change_password:false}));await checked(db.from('auth_login_aliases').insert({user_id:id,username,technical_email:email}));
  await login(username,password);const workspace=await native('/api/workspace');assert.equal(workspace.status,200);assert.equal(JSON.parse(workspace.body).currentUser.id,id);assert(!Object.keys(workspace.headers).some(k=>k.toLowerCase()==='set-cookie'));
  assert(!(await page.evaluate(()=>document.cookie)).includes('ssi_access'));assert(!(await page.evaluate(()=>document.cookie)).includes('ssi_refresh'));
  assert.equal((await page.evaluate(()=>navigator.serviceWorker.getRegistrations())).length,0);
  assert.equal((await native('/api/auth/refresh','POST')).status,200);
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const performance=await native('/api/performance?from='+today+'&to='+today);
  assert.equal(performance.status,role==='manager'?403:200);
  if(role==='learner'||role==='mentor'){
   const value=JSON.parse(performance.body);assert.equal(value.total,0);assert.equal(value.intakes.length,0);assert.equal(value.mentors.length,0);
   assert.equal((await native('/api/performance?from='+today+'&to='+today+'&learnerId='+randomUUID())).status,403);
  }
  if(role!=='manager'){
   await page.goto('https://localhost/'+(role==='learner'?'hoc-vien':'quan-tri')+'/hieu-suat');
   await checkUi(page.getByRole('heading',{name:role==='learner'?'Hiệu suất cá nhân':role==='mentor'?'Hiệu suất nhóm phụ trách':'Dashboard hiệu suất',exact:true})).toBeVisible();
   await checkUi(page.locator(role==='learner'?'.performance-dashboard .perf-empty:not(:has([role=alert])), .performance-dashboard .lp-detail':'.perf-stats').first()).toBeVisible();
   if(role==='learner'){
    await page.locator('.v4-export-menu summary').click();
    await page.getByRole('button',{name:'CSV trang này',exact:true}).click();
    await checkUi.poll(async()=>String(await device.shell('dumpsys activity activities'))).toMatch(/(?:topResumedActivity|ResumedActivity)[=:][^\n]*(?:ChooserActivity|ResolverActivity)/);
    await checkUi.poll(async()=>String(await device.shell('dumpsys window'))).toMatch(/mCurrentFocus=[^\n]*(?:Chooser|Resolver)/);
    await device.shell('input keyevent 4');
    await checkUi.poll(async()=>String(await device.shell('dumpsys window'))).toMatch(/mCurrentFocus=[^\n]*MainActivity/);
    assert.equal(page.url(),'https://localhost/hoc-vien/hieu-suat');
    await checkUi(page.getByRole('button',{name:'In / lưu PDF',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'In / lưu PDF',exact:true}).click();
    await checkUi.poll(async()=>String(await device.shell('dumpsys activity activities'))).toMatch(/(?:topResumedActivity|ResumedActivity)[=:][^\n]*com.android.printspooler/);
    assert(await page.locator('.performance-dashboard .perf-empty, .performance-dashboard .lp-detail').count(),'Printing must retain the report DOM while the system dialog is open');
    await device.shell('input keyevent 4');
    report.dashboardCsvChooser=true;report.dashboardNativePrint=true;
   }
  }
  if(role!=='learner'){
   const file=await native('/api/reports/export.csv');
   assert.equal(file.status,200);assert(file.headers['content-type']?.startsWith('text/csv'));
   assert(file.body.includes('KPI công bố TB'));
  }
  if(role==='learner'){
   await page.screenshot({path:'.review/android-emulator-learner.png'});
   await device.shell('input keyevent 3');await device.shell('am start -n '+pkg+'/.MainActivity');
   assert.equal((await native('/api/workspace')).status,200);
   await device.shell('am force-stop '+pkg);await device.shell('am start -n '+pkg+'/.MainActivity');page=await(await device.webView({pkg})).page();await checkUi(page.locator('.ssi-shell')).toBeVisible();assert.equal((await native('/api/workspace')).status,200);
   await checked(db.from('profiles').update({account_status:'locked'}).eq('id',id));assert.equal((await native('/api/workspace')).status,403);await checked(db.from('profiles').update({account_status:'active'}).eq('id',id));
   const temporary=randomBytes(24).toString('base64url'),finalPassword=randomBytes(24).toString('base64url');secrets.push(temporary,finalPassword);assert.equal((await db.auth.admin.updateUserById(id,{password:temporary})).error,null);await checked(db.from('profiles').update({must_change_password:true}).eq('id',id));await checked(db.rpc('rpc_revoke_user_sessions',{p_user_id:id}));
   await login(username,temporary);const forbidden=await native('/api/attendance/clock-in','POST');assert.equal(forbidden.status,403);assert.equal(JSON.parse(forbidden.body).error,'PASSWORD_CHANGE_REQUIRED');
   assert.equal((await native('/api/auth/change-password','POST',{currentPassword:temporary,newPassword:finalPassword})).status,200);await login(username,finalPassword);
  }
  assert.equal((await native('/api/auth/logout','POST')).status,200);assert.equal((await native('/api/workspace')).status,401);await page.reload();await checkUi(page.locator('#login-username')).toBeVisible();
  results.push({role,login:true,workspace:true,refresh:true,logout:true});
 }
 const logs=(await device.shell('logcat -d')).toString();assert(secrets.every(s=>!logs.includes(s)),'Credential appeared in emulator logs; inspect private QA environment');
 report.roles=results;report.resumeAndColdReopen=true;report.accountLock=true;report.passwordChangeGate=true;report.credentialLogCheck=true;report.noWebViewAuthCookies=true;report.noServiceWorker=true;
}finally{await cleanup();const after=await counts();assert.deepEqual(after,before,'Real counts changed during native QA');report.after=after;report.cleanupVerified=true;await writeFile('.review/android-smoke-result.json',JSON.stringify(report,null,2));await device.close();}
console.log(JSON.stringify(report));
