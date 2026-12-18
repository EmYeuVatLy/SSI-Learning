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

test('post-grading solutions are opt-in per attempt, masked while pending, hidden, or accessed by peers',async()=>{
 const f=await createFixture();
 const other=await createFixture();
 try {
  const made=await api(f.admin,`/courses/${f.courseId}/quizzes`,'POST',{
    title:'QA per-attempt review',dueAt:new Date(Date.now()+86400000).toISOString(),maxAttempts:2,
    allowReviewAnswers:true,reviewAttempts:[2],questions:[
      {questionType:'single_choice',prompt:'1+1',options:['1','2'],correctIndices:[1],points:1},
      {questionType:'essay',prompt:'Explain',points:4}
    ]});
  assert.equal(made.status,201);
  const {quiz}=await made.json();
  const questions=await row<{id:string}[]>(rootDb.from('quiz_questions').select('id').eq('quiz_id',quiz.id).order('sort_order'));
  const ids: string[] = [];
  const policyPath = '/quizzes/' + quiz.id + '/review-policy';
  assert.equal((await api(f.learner,policyPath,'PATCH',{attempts:[1]})).status,403);
  assert.equal((await api(other.mentor,policyPath,'PATCH',{attempts:[1]})).status,403);
  assert.equal((await api(f.mentor,policyPath,'PATCH',{attempts:[3]})).status,400);
  for(const n of [1,2]){
   const start=await api(f.learner,`/quizzes/${quiz.id}/start`,'POST');
   const {attempt}=await start.json();
   ids.push(attempt.id);
   const path='/quiz-attempts/'+attempt.id;
   assert.equal((await api(f.learner,path+'/answer','POST',{questionId:questions[0].id,selectedIndices:[1]})).status,200);
   const submit=await api(f.learner,path+'/submit','POST');
   assert.equal((await submit.json()).attempt.total_score,null);
   const pending=await (await api(f.learner,'/workspace','GET')).json();
   assert.deepEqual(pending.quizReviews,[]);
   assert.deepEqual(pending.quizReviewableAttempts,[]);
   assert(!pending.answers.some((x:{attempt_id:string})=>x.attempt_id===attempt.id));
   const essay=await row<{id:string}>(rootDb.from('quiz_answers').select('id').eq('attempt_id',attempt.id).eq('question_id',questions[1].id).single());
   const grade=await api(f.mentor,path+'/grade-essay','POST',{questionGrades:[{answerId:essay.id,awardedPoints:0}],overallFeedback:'Blank'});
   assert.equal(grade.status,200);
   const graded=await (await api(f.learner,'/workspace','GET')).json();
   assert.deepEqual(graded.quizReviews,n===1?[]:[{attempt_id:attempt.id,question_id:questions[0].id,solution:[1]}]);
   assert.deepEqual(graded.answerKeys,[]);
   assert.deepEqual(graded.quizReviewableAttempts, n === 1 ? [] : [{attempt_id:attempt.id}]);
   assert.equal(graded.answers.some((x:{attempt_id:string}) => x.attempt_id === attempt.id), n === 2);
   const directAnswers = await f.learner.db.rpc('rpc_read_quiz_answers').eq('attempt_id',attempt.id);
   assert.equal(directAnswers.error,null);
   assert.equal(!!directAnswers.data?.length,n === 2);
   assert.deepEqual((await f.peer.db.rpc('rpc_my_quiz_reviews')).data,[]);
  }
  assert.equal((await api(f.mentor,policyPath,'PATCH',{attempts:[1]})).status,200);
  const changed=await (await api(f.learner,'/workspace')).json();
  assert.deepEqual(changed.quizReviewableAttempts,[{attempt_id:ids[0]}]);
  assert.deepEqual(new Set(changed.answers.map((answer:{attempt_id:string}) => answer.attempt_id)),new Set([ids[0]]));
  assert.deepEqual(changed.attempts.map((attempt:{total_score:number}) => attempt.total_score),[20,20]);
  assert.equal((await api(f.admin,policyPath,'PATCH',{attempts:[]})).status,200);
  assert.deepEqual((await f.learner.db.rpc('rpc_read_quiz_answers')).data,[]);
  assert.equal((await api(f.admin,policyPath,'PATCH',{attempts:[2]})).status,200);
  await row(rootDb.from('quizzes').update({is_hidden_score:true}).eq('id',quiz.id).select('id'));
  assert.deepEqual((await f.learner.db.rpc('rpc_my_quiz_reviews')).data,[]);
  assert.deepEqual((await f.learner.db.rpc('rpc_read_quiz_answers')).data,[]);
 } finally{await f.cleanup();await other.cleanup()}
});
