import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import {cloudAdmin,privateDirectory,remoteQuery} from './lib/cloud-backup.ts';

// Deliberately separate from the local-only write/load harness. No courses,
// intakes, attendance, holidays, or existing identities are changed here.
const origin='https://ssi-training.vercel.app';
const {db}=await cloudAdmin();
const journal='.cache/production-smoke/identities.json';
await privateDirectory('.cache/production-smoke');
type Owned={id:string;username:string;email:string};
let owned:Owned[]=[];
async function checked<T>(p:PromiseLike<{data:T;error:unknown}>){const r=await p;assert.equal(r.error,null);return r.data;}
async function cleanup(){
 for(const u of owned){
  assert(u.username.startsWith('qa.smoke.')&&u.email.endsWith('@qa.ssi.invalid'));
  const identity=await db.auth.admin.getUserById(u.id);
  if(!identity.data.user){assert(identity.error?.status===404||!identity.error);continue;}
  assert.equal(identity.data.user.email,u.email);
  const profile=await checked(db.from('profiles').select('code').eq('id',u.id).maybeSingle());
  if(profile)assert.equal(profile.code,u.username);
  await checked(db.from('audit_logs').delete().eq('actor_id',u.id));
  await checked(db.from('auth_rate_limits').delete().eq('rate_key',createHash('sha256').update('username:'+u.username).digest('hex')));
  assert.equal((await db.auth.admin.deleteUser(u.id)).error,null);
  assert.equal(await checked(db.from('profiles').select('id',{count:'exact',head:true}).eq('id',u.id)),null);
 }
 const remaining=await checked(db.from('profiles').select('id').in('id',owned.map(u=>u.id)));
 assert(remaining);assert.equal(remaining.length,0);
 await rm(journal,{force:true});owned=[];
}
try{owned=JSON.parse(await readFile(journal,'utf8'));await cleanup();}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
const baseline=async()=>remoteQuery(`SELECT (SELECT count(*) FROM profiles WHERE code NOT LIKE 'qa.%' AND code NOT LIKE 'backup-qa.%') AS profiles,(SELECT count(*) FROM attendance_records) AS attendance,(SELECT count(*) FROM file_objects WHERE uploaded_at IS NOT NULL) AS uploaded_metadata,(SELECT count(*) FROM storage.objects) AS storage_objects;`);
const before=await baseline();
const report:Record<string,unknown>={checkedAt:new Date().toISOString(),origin,mode:'light scoped smoke; no load or real business writes',before};
try{
 const home=await fetch(origin+'/login');assert.equal(home.status,200);
 for(const name of ['content-security-policy','x-frame-options','x-content-type-options','referrer-policy'])assert(home.headers.get(name),'Missing '+name);
 report.headers=Object.fromEntries(['content-security-policy','x-frame-options','x-content-type-options','referrer-policy'].map(k=>[k,home.headers.get(k)]));
 for(const path of ['/api/live','/api/ready']){const r=await fetch(origin+path);assert.equal(r.status,200);report[path]=await r.json();}
 assert.equal((await fetch(origin+'/api/workspace')).status,401);
 const roles=[];
 for(const role of ['learner','mentor','manager','admin'] as const){
  const suffix=randomUUID(),username='qa.smoke.'+suffix,email=suffix+'@qa.ssi.invalid',password=randomBytes(24).toString('base64url');
  const identity=await db.auth.admin.createUser({email,password,email_confirm:true});assert(identity.data.user);assert.equal(identity.error,null);
  const id=identity.data.user.id;owned.push({id,username,email});await writeFile(journal,JSON.stringify(owned));
  await checked(db.from('profiles').insert({id,code:username,full_name:'QA scoped release smoke',role,must_change_password:false}));
  await checked(db.from('auth_login_aliases').insert({user_id:id,username,technical_email:email}));
  const browser=await chromium.launch({channel:'chrome'});
  try{
   const context=await browser.newContext({viewport:{width:role==='learner'?390:1440,height:844}}),page=await context.newPage();
   const errors:string[]=[];page.on('pageerror',e=>errors.push(e.name));
   await page.goto(origin+'/login');await page.locator('#login-username').fill(username);await page.locator('#login-password').fill(password);
   const login=page.waitForResponse(r=>r.url().endsWith('/api/auth/login')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();assert.equal((await login).status(),200);
   await page.locator('.ssi-shell').waitFor();await page.evaluate(()=>document.fonts.ready);
   assert((await page.locator('body').evaluate(e=>getComputedStyle(e).fontFamily)).includes('Be Vietnam Pro'));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   const workspace=await context.request.get(origin+'/api/workspace');assert.equal(workspace.status(),200);const body=await workspace.json();assert(body.syncToken);
   if(role==='learner'){assert.equal(body.users.length,1);assert.equal(body.users[0].id,id);}
   const samples:Record<string,unknown>={role,login:true,workspace:true,layout:true};
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const dashboard=await context.request.get(origin+'/api/performance?from='+today+'&to='+today);
   assert.equal(dashboard.status(),role==='manager'?403:200);
   assert(dashboard.headers()['cache-control']?.includes('no-store'));
   if(role!=='manager'){
    const view=await dashboard.json();assert.equal(view.role,role);assert(view.trackingSince);
    if(role==='learner'||role==='mentor'){assert.equal(view.total,0);assert.equal(view.intakes.length,0);assert.equal(view.mentors.length,0);}
    await page.goto(origin+(role==='learner'?'/hoc-vien':'/quan-tri')+'/hieu-suat');
    await page.getByRole('heading',{name:role==='learner'?'Hiệu suất cá nhân':role==='mentor'?'Hiệu suất nhóm phụ trách':'Dashboard hiệu suất',exact:true}).waitFor();
    await page.locator(role==='learner'?'.performance-dashboard .perf-empty:not(:has([role=alert])), .performance-dashboard .lp-detail':'.perf-stats').first().waitFor();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    samples.dashboard={api:true,ui:true,scope:true};
   }
   const operations=await context.request.get(origin+'/api/admin/operations');
   assert.equal(operations.status(),role==='admin'?200:403);
   if(role==='admin'){
    const operation=await operations.json();assert.equal(operation.readiness.ok,true);
    assert.equal(operation.metrics.egressMeasured,false);assert(operation.metrics.cron?.active);
    samples.operations={checked:true,cronActive:true,egressMeasured:false};
   }
   if(role==='learner'){
    assert(workspace.headers()['cache-control']?.includes('no-store'));
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    const persisted=await page.evaluate(async()=>({
     localKeys:Object.keys(localStorage),sessionKeys:Object.keys(sessionStorage),
     databases:(await indexedDB.databases()).map(d=>d.name),
     cachedPaths:(await Promise.all((await caches.keys()).map(async name=>{
      const keys=await(await caches.open(name)).keys();return keys.map(k=>new URL(k.url).pathname);
     }))).flat(),
    }));
    assert(persisted.localKeys.every(k=>k==='ssi-sidebar-collapsed'));
    assert.equal(persisted.sessionKeys.length,0);assert.equal(persisted.databases.length,0);
    assert(persisted.cachedPaths.includes('/index.html'));
    assert(persisted.cachedPaths.every(p=>p==='/index.html'||p==='/offline.html'||p==='/manifest.webmanifest'||p.startsWith('/assets/')||p.startsWith('/icons/')));
    const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');
    const apiCacheFlags:boolean[]=[];
    cdp.on('Network.responseReceived',({response})=>{if(response.url===origin+'/api/workspace')apiCacheFlags.push(!!response.fromDiskCache||!!response.fromServiceWorker);});
    for(let n=0;n<2;n++)assert.equal(await page.evaluate(async()=>{const r=await fetch('/api/workspace');await r.arrayBuffer();return r.status;}),200);
    assert.equal(apiCacheFlags.length,2);assert(apiCacheFlags.every(cached=>!cached));await cdp.detach();
    samples.persistence={staticCacheOnly:true,noTokenInLocalStorageOrIndexedDB:true,apiNotServedByHttpCacheOrWorker:true};
    for(const [label,path] of [['full','/api/workspace'],['idle','/api/workspace/updates?since='+body.syncToken]]){
     const times:number[]=[],sizes:number[]=[];
     for(let n=0;n<5;n++){const t=performance.now(),r=await context.request.get(origin+path);assert.equal(r.status(),200);const b=await r.body();times.push(performance.now()-t);sizes.push(b.length);}
     times.sort((a,b)=>a-b);samples[label]={requests:5,p50Ms:Math.round(times[2]),p95Ms:Math.round(times[4]),bodyBytes:Math.round(sizes.reduce((a,b)=>a+b,0)/5),errors:0};
    }
   }
   await mkdir('.review',{recursive:true});await page.screenshot({path:'.review/production-'+role+'.png',fullPage:true});
   const csrf=(await context.cookies()).find(c=>c.name==='ssi_csrf')?.value;assert(csrf);
   const logout=await context.request.post(origin+'/api/auth/logout',{headers:{origin,'x-csrf-token':csrf}});assert.equal(logout.status(),200);
   assert.equal((await context.request.get(origin+'/api/workspace')).status(),401);assert.deepEqual(errors,[]);
   if(role==='learner'){
    await context.setOffline(true);await page.goto(origin+'/login');
    await page.getByText(/Không thể kết nối|Kết nối bị gián đoạn|Mất kết nối/).first().waitFor();
    assert.equal(await page.locator('.ssi-shell').count(),0);samples.offlineShellWithoutWorkspace=true;
    await context.setOffline(false);
   }
   roles.push(samples);
  }finally{await browser.close();}
 }
 report.roles=roles;
}finally{
 await cleanup();
 const after=await baseline();report.after=after;assert.deepEqual(after,before,'Non-QA counts changed; investigate before declaring success');report.cleanupVerified=true;
 await writeFile('.review/production-release-smoke.json',JSON.stringify(report,null,2));
}
console.log(JSON.stringify(report));
