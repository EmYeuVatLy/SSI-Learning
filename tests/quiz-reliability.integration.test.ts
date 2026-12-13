import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {createFixture,api,row,rootDb} from './helpers/qa.ts';
test('answer CAS blocks stale writes, replays safely after lost responses, and cannot bypass scope or expiry',async()=>{
 const f=await createFixture();try{
 const made=await api(f.admin,`/courses/${f.courseId}/quizzes`,'POST',{title:'QA reliable answers',dueAt:new Date(Date.now()+86400000).toISOString(),durationMinutes:15,maxAttempts:1,questions:[{questionType:'single_choice',prompt:'A or B',options:['A','B'],correctIndices:[0],points:1}]});assert.equal(made.status,201);const quiz=(await made.json()).quiz;
 const q=await row<{id:string}>(rootDb.from('quiz_questions').select('id').eq('quiz_id',quiz.id).single());
 const started=await api(f.learner,`/quizzes/${quiz.id}/start`,'POST');assert.equal(started.status,201);const attempt=(await started.json()).attempt;
 const payload={questionId:q.id,selectedIndices:[0],essayText:'',expectedRevision:0,requestId:randomUUID()};
 const write=()=>api(f.learner,`/quiz-attempts/${attempt.id}/answer`,'POST',payload);
 const first=await write();assert.equal(first.status,200,JSON.stringify(await first.clone().json()));assert.equal((await first.json()).answer.revision,1);
 const replay=await write();assert.equal(replay.status,200);assert.equal((await replay.json()).answer.revision,1);
 assert.equal((await api(f.learner,`/quiz-attempts/${attempt.id}/answer`,'POST',{...payload,selectedIndices:[1],requestId:randomUUID()})).status,409);
 const direct=await f.peer.db.rpc('rpc_save_quiz_answer',{p_attempt:attempt.id,p_question:q.id,p_selected:[1],p_essay:'',p_revision:1,p_request:randomUUID()});assert(direct.error);
 const newer=await api(f.learner,`/quiz-attempts/${attempt.id}/answer`,'POST',{...payload,selectedIndices:[1],expectedRevision:1,requestId:randomUUID()});assert.equal(newer.status,200);assert.equal((await newer.json()).answer.revision,2);
 const legacy=await api(f.learner,`/quiz-attempts/${attempt.id}/answer`,'POST',{questionId:q.id,selectedIndices:[0]});assert.equal(legacy.status,200);assert.equal((await row<{revision:number}>(rootDb.from('quiz_answers').select('revision').eq('attempt_id',attempt.id).single())).revision,3);
 await row(rootDb.from('quiz_attempts').update({expires_at:new Date(Date.now()-1000).toISOString()}).eq('id',attempt.id).select('id'));
 const expired=await f.learner.db.rpc('rpc_save_quiz_answer',{p_attempt:attempt.id,p_question:q.id,p_selected:[1],p_essay:'',p_revision:3,p_request:randomUUID()});assert(expired.error?.message.includes('ATTEMPT_CLOSED'));
 }finally{await f.cleanup();}
});
