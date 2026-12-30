/* In-memory QA only. Mirrors the course management API without touching Supabase. */
import { randomUUID } from 'node:crypto';

export function createCourseManagementPreview({courses,enrollments,materials,assignments,quizzes,questions,trainingSessions,submissions,seedAttempts}) {
  const mentoringMeetings=[], mentoringPrivateNotes=[], sessionAttendance=[];
  const answerKeys=[{question_id:'q1',correct_indices:[0]}];
  const ok=(body,status=200)=>({body,status,changed:true});
  const fail=(message,status=400)=>({body:{error:'PREVIEW_COURSE',message},status,changed:false});
  const timestamp=()=>new Date().toISOString();
  const text=(v,min=2,max=160)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max;
  const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
  const enrollment=(cid,lid)=>enrollments.some(e=>e.course_id===cid&&e.user_id===lid&&e.status==='active');
  const course=id=>courses.find(c=>c.id===id);
  const scoreConfig=d=>Number.isFinite(d.maxScore)&&d.maxScore>0&&Number.isFinite(d.passThreshold)&&d.passThreshold>=0&&d.passThreshold<=d.maxScore&&Number.isFinite(d.weight)&&d.weight>=0&&d.weight<=100;
  function handle(role,userId,path,method,d) {
    const content=path.match(/^\/api\/courses\/([^/]+)\/(materials|quizzes)$/);
    const session=path.match(/^\/api\/practice\/sessions(?:\/([^/]+))?$/);
    const attendance=path.match(/^\/api\/practice\/sessions\/([^/]+)\/attendance$/);
    const grading=path.match(/^\/api\/submissions\/([^/]+)\/grade$/);
    const meeting=path==='/api/practice/mentoring/meetings';
    const assignment=path==='/api/assignments';
    if(!((method==='POST'&&(content||assignment||meeting||attendance||grading||session&&!session[1]))||(method==='PATCH'&&session&&session[1])))return null;
    if(role!=='admin')return fail('Không có quyền quản lý nội dung khóa học.',403);
    const cid=content?.[1]||d.courseId;
    if(content||assignment||session||meeting){
      if(!course(cid))return fail('Không tìm thấy khóa học.',404);
      if(!text(d.title))return fail('Vui lòng kiểm tra tiêu đề.');
    }
    if(content?.[2]==='materials'){
      if(!['Tài liệu PDF','Bài giảng video','Quy trình nội bộ','Hướng dẫn thực hành','Liên kết'].includes(d.materialType))return fail('Loại học liệu không hợp lệ.');
      if(d.fileId)return fail('Bản QA không lưu tệp tải lên.',501);
      const material={id:randomUUID(),course_id:cid,title:d.title.trim(),group_key:'hoc_lieu',material_type:d.materialType,sort_order:Math.max(0,...materials.filter(m=>m.course_id===cid).map(m=>m.sort_order))+1,duration_label:d.durationLabel,content_markdown:d.summary||'',external_url:d.externalUrl||null,updated_at:timestamp()};
      materials.push(material);return ok({material},201);
    }
    if(assignment||content?.[2]==='quizzes'){
      if(!date(d.dueAt)||!scoreConfig(d))return fail('Hạn nộp hoặc cấu hình điểm không hợp lệ.');
      const row={id:randomUUID(),course_id:cid,title:d.title.trim(),description:d.description||'',due_at:d.dueAt,max_score:d.maxScore,pass_threshold:d.passThreshold,weight:d.weight,is_hidden_score:!!d.isHiddenScore,created_at:timestamp()};
      if(assignment){
        const item={...row,instructions:d.instructions||'',allow_late:true};assignments.push(item);return ok({assignment:item},201);
      }
      if(!date(d.opensAt)||Date.parse(d.opensAt)>=Date.parse(d.dueAt)||!Number.isInteger(d.durationMinutes)||d.durationMinutes<=0||!Number.isInteger(d.maxAttempts)||d.maxAttempts<1||!Array.isArray(d.questions)||!d.questions.length||d.questions.some(q=>!text(q.prompt,1,10000)||!['essay','single_choice','multi_choice'].includes(q.questionType)||!Number.isFinite(q.points)||q.points<=0||(q.questionType!=='essay'&&(!Array.isArray(q.options)||!Array.isArray(q.correctIndices)||!q.correctIndices.length||q.correctIndices.some(i=>!Number.isInteger(i)||i<0||i>=q.options.length)))))return fail('Kiểm tra thời gian, câu hỏi và điểm đề.');
      const quiz={...row,opens_at:d.opensAt,duration_minutes:d.durationMinutes,max_attempts:d.maxAttempts,allow_review_answers:!!d.allowReviewAnswers,review_attempts:d.reviewAttempts||[],shuffle_questions:false};
      d.questions.forEach((q,i)=>{const id=randomUUID();questions.push({id,quiz_id:quiz.id,question_type:q.questionType,prompt:q.prompt,options:q.options||[],points:q.points,sort_order:i+1});answerKeys.push({question_id:id,correct_indices:q.correctIndices||[],rubric_note:q.rubricNote||''});});
      quizzes.push(quiz);return ok({quiz},201);
    }
    if(session){
      if(!date(d.scheduledStart)||!date(d.scheduledEnd)||Date.parse(d.scheduledEnd)<=Date.parse(d.scheduledStart)||!text(d.reason,3,1000))return fail('Kiểm tra thời gian và lý do.');
      const current=session[1]&&trainingSessions.find(s=>s.id===session[1]&&s.course_id===cid);
      if(session[1]&&!current)return fail('Không tìm thấy buổi đào tạo.',404);
      if(current&&current.revision!==d.expectedRevision)return fail('Lịch đã thay đổi.',409);
      const row={id:current?.id||randomUUID(),course_id:cid,intake_id:course(cid).intake_id,session_order:current?.session_order||Math.max(0,...trainingSessions.filter(s=>s.course_id===cid).map(s=>s.session_order))+1,title:d.title.trim(),scheduled_start:d.scheduledStart,scheduled_end:d.scheduledEnd,location_or_link:d.locationOrLink||'',instructor_id:current?.instructor_id||userId,event_kind:'training',revision:(current?.revision||0)+1};
      if(current)Object.assign(current,row);else trainingSessions.push(row);
      return ok({session:row},current?200:201);
    }
    if(attendance){
      const s=trainingSessions.find(s=>s.id===attendance[1]);
      if(!s||!enrollment(s.course_id,d.learnerId))return fail('Không tìm thấy học viên trong buổi đào tạo.',404);
      if(!['Chưa điểm danh','Có mặt','Đi muộn','Vắng','Có phép','Học bù'].includes(d.status))return fail('Trạng thái không hợp lệ.');
      const current=sessionAttendance.find(a=>a.session_id===s.id&&a.learner_id===d.learnerId);
      if(d.expectedRevision!=null&&(current?.revision||0)!==d.expectedRevision)return fail('Điểm danh đã thay đổi.',409);
      const row={id:current?.id||randomUUID(),session_id:s.id,learner_id:d.learnerId,status:d.status,note:d.note||'',verified_by:userId,verified_at:timestamp(),revision:(current?.revision||0)+1};
      if(current)Object.assign(current,row);else sessionAttendance.push(row);return ok({attendance:row});
    }
    if(meeting){
      if(!enrollment(cid,d.learnerId)||d.intakeId!==course(cid).intake_id||!date(d.meetingAt))return fail('Kiểm tra học viên và thời gian.');
      const row={id:randomUUID(),intake_id:d.intakeId,course_id:cid,learner_id:d.learnerId,mentor_id:userId,meeting_at:d.meetingAt,title:d.title.trim(),shared_summary:d.sharedSummary||'',next_actions:d.nextActions||''};
      mentoringMeetings.push(row);
      if(d.privateNote?.trim())mentoringPrivateNotes.push({id:randomUUID(),meeting_id:row.id,author_id:userId,note:d.privateNote.trim(),created_at:timestamp()});
      return ok({meeting:row},201);
    }
    if(grading){
      const sub=submissions.find(s=>s.id===grading[1]), item=assignments.find(a=>a.id===sub?.assignment_id);
      if(!sub||!item)return fail('Không tìm thấy bài nộp.',404);
      if(sub.status==='Nháp')return fail('Học viên chưa nộp bài.');
      if(!d.requestResubmit&&d.score!==null&&(!Number.isFinite(d.score)||d.score<0||d.score>item.max_score))return fail('Điểm không hợp lệ.');
      Object.assign(sub,{score:d.requestResubmit?null:d.score,feedback:d.feedback||'',status:d.requestResubmit?'Yêu cầu nộp lại':d.score===null?'Đã nộp':'Đã chấm',revision:sub.revision+1,graded_at:timestamp(),graded_by:userId});
      return ok({submission:sub});
    }
    return null;
  }
  const scope=(role,userId)=>({answerKeys:role==='admin'?answerKeys:[],mentoringMeetings:mentoringMeetings.filter(m=>role==='admin'||m.learner_id===userId),mentoringPrivateNotes:role==='admin'?mentoringPrivateNotes:[],sessionAttendance:sessionAttendance.filter(r=>role==='admin'||r.learner_id===userId)});
  return {scope,handle};
}
