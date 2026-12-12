import 'dotenv/config';import assert from 'node:assert/strict';import {execFileSync} from 'node:child_process';import {readFile,writeFile} from 'node:fs/promises';import {randomUUID} from 'node:crypto';
import {createFixture,api,row,rootDb} from '../tests/helpers/qa.ts';
const container='supabase_db_ssi-training-web';
function sql(text:string){return execFileSync('docker',['exec','-i',container,'psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-At'],{input:text,encoding:'utf8'}).trim();}
sql(await readFile('supabase/operations/enable-scheduled-jobs.sql','utf8'));
sql(await readFile('supabase/operations/enable-scheduled-jobs.sql','utf8'));
assert.equal(Number(sql("SELECT count(*) FROM cron.job WHERE jobname='ssi-training-maintenance';")),1,'Repeating setup must not duplicate the five-minute job');
const f=await createFixture(),jobName='ssi-qa-cron-'+randomUUID();
try{
 const quiz=await api(f.admin,`/courses/${f.courseId}/quizzes`,'POST',{title:'QA cron thật',dueAt:new Date(Date.now()+86400000).toISOString(),durationMinutes:1,maxAttempts:1,questions:[{questionType:'single_choice',prompt:'Chọn A',options:['A','B'],correctIndices:[0],points:10}]});const qb=await quiz.json();assert.equal(quiz.status,201,JSON.stringify(qb));
 const question=await row<{id:string}>(rootDb.from('quiz_questions').select('id').eq('quiz_id',qb.quiz.id).single());
 const start=await api(f.learner,`/quizzes/${qb.quiz.id}/start`,'POST');const sb=await start.json();assert.equal(start.status,201,JSON.stringify(sb));
 assert.equal((await api(f.learner,`/quiz-attempts/${sb.attempt.id}/answer`,'POST',{questionId:question.id,selectedIndices:[0]})).status,200);
 await rootDb.from('quiz_attempts').update({expires_at:new Date(Date.now()-1000).toISOString()}).eq('id',sb.attempt.id);
 // One-second interval is for this disposable drill only. The normal job stays */5.
 sql(`SELECT cron.schedule('${jobName}','1 second','SELECT ssi_operations.run_maintenance();');`);
 let result:{status:string;total_score:number}|undefined;
 for(let n=0;n<20;n++){
  result=await row<{status:string;total_score:number}>(rootDb.from('quiz_attempts').select('status,total_score').eq('id',sb.attempt.id).single());
  if(result.status==='Hết giờ tự chốt')break;await new Promise(resolve=>setTimeout(resolve,500));
 }
 assert.equal(result?.status,'Hết giờ tự chốt');assert.equal(result?.total_score,100);
 const finished=Number(sql(`SELECT count(*) FROM cron.job_run_details d JOIN cron.job j ON j.jobid=d.jobid WHERE j.jobname='${jobName}' AND d.status='succeeded';`));assert(finished>=1,'Real pg_cron worker must report success');
 const inaccessible=await f.learner.db.schema('ssi_operations').rpc('run_maintenance');assert(inaccessible.error,'Learner cannot execute the privileged maintenance function');
 const report={verifiedAt:new Date().toISOString(),realPgCron:true,browserIndependent:true,normalSchedule:'*/5 * * * *',temporaryDrillSucceeded:true,objectiveScore:100,clientExecutionDenied:true};
 await writeFile('.review/db-cron-result.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{sql(`SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname='${jobName}';`);await f.cleanup();}
