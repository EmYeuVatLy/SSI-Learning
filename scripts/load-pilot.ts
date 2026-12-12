import 'dotenv/config';import assert from 'node:assert/strict';import {writeFile} from 'node:fs/promises';
import {createFixture,api,row,rootDb,type QaUser} from '../tests/helpers/qa.ts';
const f=await createFixture();const learners:QaUser[]=[f.learner,f.peer];
try{
 // 100 distinct real Auth users, 20 checklist rows each, all in one pilot intake.
 for(let n=0;n<98;n+=5){learners.push(...await Promise.all(Array.from({length:Math.min(5,98-n)},()=>f.addLearner())));}
 const enrolled=await api(f.admin,`/courses/${f.courseId}/enroll-bulk`,'POST',{userIds:learners.map(u=>u.id)});assert.equal(enrolled.status,200,JSON.stringify(await enrolled.json()));
 const expected=await row(rootDb.from('checklist_items').select('id').eq('course_id',f.courseId).limit(1));assert(expected.length);
 const latencies:number[]=[];let failures=0;const counts:number[]=[];
 for(let n=0;n<100;n+=10){await Promise.all(learners.slice(n,n+10).map(async u=>{const begin=performance.now();const res=await api(u,'/workspace');const body=await res.json();latencies.push(performance.now()-begin);if(res.status!==200 || body.checklistItems?.length!==20 || body.users?.length!==1)failures++;counts.push(body.checklistItems?.length??0);}));}
 const start=performance.now();const admin=await api(f.admin,'/workspace');const body=await admin.json();assert.equal(admin.status,200,JSON.stringify(body));assert.equal(body.checklistItems.filter((x:{course_id:string})=>x.course_id===f.courseId).length,2000);
 latencies.sort((a,b)=>a-b);const result={measuredAt:new Date().toISOString(),learners:100,concurrency:10,requests:100,failures,p50Ms:Math.round(latencies[49]),p95Ms:Math.round(latencies[94]),maxMs:Math.round(latencies[99]),adminWorkspaceMs:Math.round(performance.now()-start),adminChecklistRows:2000,scopeIsolation:counts.every(x=>x===20),environment:'Local Docker; not a hosted capacity guarantee'};
 await writeFile('.review/load-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));assert.equal(failures,0);
}finally{await f.cleanup();}
