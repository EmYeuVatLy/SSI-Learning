/* Local QA-only exam state. No Supabase calls. */
import { randomUUID } from 'node:crypto';
export function createExamPreview({quizzes,questions,seedAttempts,enrollments,getAnswerKeys}) {
  const attempts=[...seedAttempts], answers=[], fullscreen=new Map(), receipts=new Map();
  const now=()=>new Date().toISOString();
  const result=(body,status=200,changed=true)=>({body,status,changed});
  const fail=(message,status=400)=>result({error:'PREVIEW_EXAM',message},status,false);
  const getQuiz=id=>quizzes.find(q=>q.id===id);
  const getQuestions=id=>questions.filter(q=>q.quiz_id===id);
  const getAnswers=id=>answers.filter(a=>a.attempt_id===id);
  const same=(a,b)=>JSON.stringify([...a].sort((x,y)=>x-y))===JSON.stringify([...b].sort((x,y)=>x-y));
  function calculate(attempt,forceReview=false) {
    const q=getQuiz(attempt.quiz_id), items=getQuestions(q.id), totalWeight=items.reduce((n,i)=>n+i.points,0);
    const keys=getAnswerKeys();
    for(const item of items){
      let answer=answers.find(a=>a.attempt_id===attempt.id&&a.question_id===item.id);
      if(!answer){answer={id:randomUUID(),attempt_id:attempt.id,question_id:item.id,selected_indices:[],essay_text:'',revision:1};answers.push(answer);}
      if(item.question_type!=='essay')answer.awarded_points=same(answer.selected_indices,keys.find(k=>k.question_id===item.id)?.correct_indices||[])?item.points:0;
    }
    const ready=!forceReview&&getAnswers(attempt.id).every(a=>a.awarded_points!=null);
    attempt.total_score=ready&&totalWeight>0?Math.round(100*q.max_score*getAnswers(attempt.id).reduce((n,a)=>n+(a.awarded_points||0),0)/totalWeight)/100:null;
    attempt.status=ready?'Đã chấm':'Đã nộp';
    return attempt;
  }
  function submit(attempt,forceReview=false){attempt.submitted_at=now();return calculate(attempt,forceReview);}
  function handle(role,userId,path,method,d) {
    const change=path.match(/^\/api\/quizzes\/([^/]+)\/(schedule|review-policy)$/);
    if(method==='PATCH'&&change){
      if(role!=='admin')return fail('Không có quyền cập nhật kỳ kiểm tra.',403);
      const quiz=getQuiz(change[1]);
      if(!quiz)return fail('Không tìm thấy kỳ kiểm tra.',404);
      if(change[2]==='schedule'){
        const opens=d.opensAt===undefined?quiz.opens_at:d.opensAt;
        if(!(Date.parse(d.dueAt)>Date.now())||(opens!=null&&!(Date.parse(opens)<Date.parse(d.dueAt))))
          return fail('Hạn đóng phải ở tương lai và sau giờ mở bài.');
        quiz.opens_at=opens;
        quiz.due_at=d.dueAt;
      } else {
        if(!Array.isArray(d.attempts)||d.attempts.some(n=>!Number.isInteger(n)||n<1||n>quiz.max_attempts))
          return fail('Lượt xem lại không hợp lệ.');
        quiz.review_attempts=[...new Set(d.attempts)];
        quiz.allow_review_answers=quiz.review_attempts.length>0;
      }
      return result({ok:true});
    }
    if(method!=='POST')return null;
    const start=path.match(/^\/api\/quizzes\/([^/]+)\/start$/);
    const action=path.match(/^\/api\/quiz-attempts\/([^/]+)\/(answer|submit|fullscreen-exit|grade-essay)$/);
    if(!start&&!action)return null;
    if(start){
      if(role!=='learner')return fail('Chỉ học viên được bắt đầu làm bài.',403);
      const q=getQuiz(start[1]);
      if(!q||!enrollments.some(e=>e.user_id===userId&&e.course_id===q.course_id&&e.status==='active'))return fail('Không có quyền làm bài.',403);
      const my=attempts.filter(a=>a.quiz_id===q.id&&a.learner_id===userId),active=my.find(a=>a.status==='Đang làm');
      if(active&&Date.parse(active.expires_at)>Date.now())return result({attempt:active,answers:getAnswers(active.id)},200,false);
      if(active){submit(active);}
      if(Date.now()<Date.parse(q.opens_at)||Date.now()>=Date.parse(q.due_at))return fail('Kỳ kiểm tra chưa mở hoặc đã đóng.');
      if(my.length>=q.max_attempts)return fail('Đã hết lượt làm bài.');
      if(!getQuestions(q.id).length)return fail('Chưa có câu hỏi.');
      const attempt={id:randomUUID(),quiz_id:q.id,learner_id:userId,attempt_number:my.length+1,status:'Đang làm',started_at:now(),expires_at:new Date(Math.min(Date.now()+q.duration_minutes*60000,Date.parse(q.due_at))).toISOString(),total_score:null};
      attempts.push(attempt);fullscreen.set(attempt.id,0);return result({attempt,answers:[]});
    }
    const attempt=attempts.find(a=>a.id===action[1]),kind=action[2];
    if(!attempt)return fail('Không tìm thấy lượt làm bài.',404);
    if(kind==='grade-essay'){
      if(role!=='admin')return fail('Không có quyền chấm điểm.',403);
      if(attempt.status==='Đang làm'||!Array.isArray(d.questionGrades))return fail('Chưa thể chấm điểm.');
      const items=getQuestions(attempt.quiz_id),grades=d.questionGrades;
      if(grades.some(g=>{const a=getAnswers(attempt.id).find(x=>x.id===g.answerId),q=items.find(q=>q.id===a?.question_id);return !q||q.question_type!=='essay'||!Number.isFinite(g.awardedPoints)||g.awardedPoints<0||g.awardedPoints>q.points}))return fail('Điểm tự luận không hợp lệ.');
      grades.forEach(g=>Object.assign(answers.find(a=>a.id===g.answerId),{awarded_points:g.awardedPoints,grader_feedback:g.feedback||''}));
      attempt.feedback=d.overallFeedback||'';calculate(attempt);return result({attempt});
    }
    if(role!=='learner'||attempt.learner_id!==userId)return fail('Không có quyền sửa lượt làm bài.',403);
    if(kind==='fullscreen-exit'){
      const key=attempt.id+':'+d.eventId;if(receipts.has(key))return result(receipts.get(key),200,false);
      if(attempt.status!=='Đang làm')return result({exitCount:fullscreen.get(attempt.id)||0,needsReview:false,status:attempt.status,submittedAt:attempt.submitted_at||null},200,false);
      if(!d.eventId)return fail('Thiếu mã sự kiện.');
      const count=(fullscreen.get(attempt.id)||0)+1;fullscreen.set(attempt.id,count);
      if(count>=4)submit(attempt,true);
      const body={exitCount:count,needsReview:count>=4,status:attempt.status,submittedAt:attempt.submitted_at||null};receipts.set(key,body);return result(body);
    }
    if(kind==='submit'){
      if(attempt.status!=='Đang làm')return result({attempt},200,false);
      return result({attempt:submit(attempt)});
    }
    if(attempt.status!=='Đang làm'||Date.parse(attempt.expires_at)<=Date.now())return fail('Lượt làm đã kết thúc.',409);
    const question=getQuestions(attempt.quiz_id).find(q=>q.id===d.questionId);
    if(!question)return fail('Câu hỏi không thuộc đề này.',400);
    const prev=getAnswers(attempt.id).find(a=>a.question_id===question.id), key=attempt.id+':answer:'+d.requestId;
    if(d.requestId&&receipts.has(key))return result(receipts.get(key),200,false);
    if(d.expectedRevision!=null&&d.expectedRevision!==(prev?.revision||0))return fail('Đáp án đã thay đổi.',409);
    const selected=d.selectedIndices||[];
    if(!Array.isArray(selected)||selected.some(i=>!Number.isInteger(i)||i<0||i>=question.options.length)||(question.question_type==='single_choice'&&selected.length>1))return fail('Đáp án không hợp lệ.');
    const answer={id:prev?.id||randomUUID(),attempt_id:attempt.id,question_id:question.id,selected_indices:selected,essay_text:d.essayText||'',revision:(prev?.revision||0)+1};
    if(prev)Object.assign(prev,answer);else answers.push(answer);
    const body={answer};if(d.requestId)receipts.set(key,body);return result(body);
  }
  function scope(role,userId){
    const visible=attempts.filter(a=>role==='admin'||a.learner_id===userId);
    const reviewable=visible.filter(a=>{
      const quiz=getQuiz(a.quiz_id);
      return role==='learner'&&a.status==='Đã chấm'&&a.total_score!=null&&!quiz?.is_hidden_score
        &&quiz?.allow_review_answers&&quiz.review_attempts?.includes(a.attempt_number);
    });
    const reviewIds=new Set(reviewable.map(a=>a.id));
    const ids=new Set(visible.filter(a=>role==='admin'||a.status==='Đang làm'||reviewIds.has(a.id)).map(a=>a.id));
    const keys=new Map(getAnswerKeys().map(k=>[k.question_id,k.correct_indices]));
    return {
      attempts:visible.map(a=>role==='admin'||!getQuiz(a.quiz_id)?.is_hidden_score?a:{...a,total_score:null,feedback:''}),
      answers:answers.filter(a=>ids.has(a.attempt_id)).map(a=>role==='admin'||reviewIds.has(a.attempt_id)?a:{...a,awarded_points:null,grader_feedback:''}),
      quizReviewableAttempts:reviewable.map(a=>({attempt_id:a.id})),
      quizReviews:reviewable.flatMap(a=>getQuestions(a.quiz_id).filter(q=>q.question_type!=='essay').map(q=>({
        attempt_id:a.id,question_id:q.id,solution:keys.get(q.id)||[]
      }))),
      quizFullscreenStates:visible.filter(a=>fullscreen.has(a.id)).map(a=>({attempt_id:a.id,exit_count:fullscreen.get(a.id)}))
    };
  }
  return {handle,scope,attempts};
}
