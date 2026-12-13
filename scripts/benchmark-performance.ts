import'dotenv/config';import assert from'node:assert/strict';import{writeFile}from'node:fs/promises';import{createFixture,api,type QaUser}from'../tests/helpers/qa.ts';import{getVnNow}from'../shared/time.ts';
const f=await createFixture(),users:QaUser[]=[f.learner,f.peer];
try{
 for(let i=0;i<98;i+=5)users.push(...await Promise.all(Array.from({length:Math.min(5,98-i)},()=>f.addLearner())));
 assert.equal((await api(f.admin,`/courses/${f.courseId}/enroll-bulk`,'POST',{userIds:users.map(u=>u.id)})).status,200);
 const today=getVnNow().date,route=`/performance?from=${today}&to=${today}&intakeId=${f.intakeId}`;
 const measure=async(user:QaUser,path:string,n:number)=>{const times:number[]=[],bytes:number[]=[];let errors=0;for(let i=0;i<n;i++){const start=performance.now(),r=await api(user,path),body=await r.text();times.push(performance.now()-start);bytes.push(Buffer.byteLength(body));if(!r.ok)errors++;}times.sort((a,b)=>a-b);assert.equal(errors,0);return{requests:n,p50Ms:Math.round(times[Math.floor(n*.5)-1]),p95Ms:Math.round(times[Math.ceil(n*.95)-1]),bodyBytes:Math.round(bytes.reduce((a,b)=>a+b,0)/n),errors}};
 const adminDashboard=await measure(f.admin,route,20),learnerDashboard=await measure(f.learner,route,20),fullWorkspace=await measure(f.admin,'/workspace',5);
 const result={measuredAt:new Date().toISOString(),environment:'Local Docker, authenticated in-process API; 100 QA Auth users, 2000 checklist rows, 20 rows/page; warm reads; no other test or build concurrently',adminDashboard,learnerDashboard,fullWorkspace,note:'Body is uncompressed JSON, not network compressed transfer. Full workspace is a broader payload, not the same report before optimization; there was no dashboard endpoint at the checkpoint. No hosted load or cold-start inference.'};await writeFile('.review/performance-benchmark.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await f.cleanup()}
