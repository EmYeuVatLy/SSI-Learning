import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import serverless from '../api/index.ts';
import {qaUser,rootDb} from './helpers/qa.ts';
let user:Awaited<ReturnType<typeof qaUser>>;
const origin='https://ssi-preview.vercel.app';
const previous=process.env.APP_URL,previousVercel=process.env.VERCEL;
before(async()=>{user=await qaUser('learner');process.env.APP_URL=origin;process.env.VERCEL='1';});
after(async()=>{if(user)await rootDb.auth.admin.deleteUser(user.id);if(previous===undefined)delete process.env.APP_URL;else process.env.APP_URL=previous;if(previousVercel===undefined)delete process.env.VERCEL;else process.env.VERCEL=previousVercel;});

test('Vercel shared function preserves routes/query, HTTPS cookies and real Auth',async()=>{
 const health=await serverless.fetch(new Request(origin+'/api/health?qa=vercel'));assert.equal(health.status,200);assert.equal((await health.json()).configured,true);
 const login=await serverless.fetch(new Request(origin+'/api/auth/login',{method:'POST',headers:{origin,'content-type':'application/json','x-vercel-forwarded-for':'192.0.2.50','x-ssi-client-ip':'untrusted-internal-header'},body:JSON.stringify({username:user.username,password:user.password})}));
 assert.equal(login.status,200,JSON.stringify(await login.clone().json()));
 const cookies=login.headers.getSetCookie();assert(cookies.some(x=>x.startsWith('ssi_access=')&&x.includes('HttpOnly')&&x.includes('Secure')));
 const cookie=cookies.map(c=>c.split(';')[0]).join('; ');
 const workspace=await serverless.fetch(new Request(origin+'/api/workspace?qa=vercel',{headers:{cookie}}));assert.equal(workspace.status,200);const data=await workspace.json();assert.equal(data.currentUser.id,user.id);assert.equal(data.users.length,1);
 const invalid=await serverless.fetch(new Request(origin+'/api/unknown-route',{headers:{cookie}}));assert.equal(invalid.status,404);assert((invalid.headers.get('content-type')||'').includes('json'));
});
test('Vercel function enforces CSRF and never caches authenticated data',async()=>{
 const denied=await serverless.fetch(new Request(origin+'/api/attendance/clock-in',{method:'POST',headers:{cookie:user.cookie,origin:'https://untrusted.invalid','x-csrf-token':user.csrf}}));assert.equal(denied.status,403);
 const me=await serverless.fetch(new Request(origin+'/api/auth/me',{headers:{cookie:user.cookie}}));assert.equal(me.status,200);assert.equal(me.headers.get('cache-control'),'no-store');
});
test('Vercel configuration keeps API routing before SPA and excludes private deployment files',async()=>{
 const config=JSON.parse(await readFile('vercel.json','utf8'));
 assert.equal(config.framework,'vite');assert.equal(config.rewrites[0].source,'/api/:path*');assert.equal(config.rewrites[0].destination,'/api');assert(!config.crons,'Frequent maintenance uses PostgreSQL cron, not Hobby daily jobs');
 const ignore=await readFile('.vercelignore','utf8');for(const entry of ['.review','.env*','backups','node_modules'])assert(ignore.split(/\r?\n/).includes(entry));
});
