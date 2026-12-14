import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createFixture,api,row,rootDb} from './helpers/qa.ts';
import {readSubmissions,readQuizAttempts} from '../server/private-reads.ts';
import {getVnNow,computeRoadmapWeekInfo} from '../shared/time.ts';
let f:Awaited<ReturnType<typeof createFixture>>;
before(async()=>{f=await createFixture();});
after(async()=>{if(f)await f.cleanup();});

test('Create course/intake, validate dates and keep bulk enrollment atomic',async()=>{
 const invalid=await api(f.admin,'/intakes','POST',{code:'QA-'+randomUUID().slice(0,8),name:'Đợt không hợp lệ',programVersionId:f.versionId,startDate:'2027-12-31',endDate:'2026-01-01'});assert.equal(invalid.status,400);
 const before=await row(rootDb.from('course_enrollments').select('id').eq('course_id',f.courseId));
 const bad=await api(f.admin,`/courses/${f.courseId}/enroll-bulk`,'POST',{userIds:[f.learner.id,randomUUID()]});assert.equal(bad.status,400);
 const after=await row(rootDb.from('course_enrollments').select('id').eq('course_id',f.courseId));assert.equal(after.length,before.length);
 const workspace=await api(f.learner,'/workspace');assert.equal(workspace.status,200);const content=await workspace.json();assert(content.courses.some((x:{id:string})=>x.id===f.courseId));
 const outside=await api(f.manager,'/workspace');assert.equal(outside.status,200);const managerData=await outside.json();assert.equal(managerData.users.length,0);assert.equal(managerData.courses.length,0);
});

test('Concurrent clock-in is idempotent, notifies once and approvals remain separate',async()=>{
 const responses=await Promise.all([api(f.learner,'/attendance/clock-in','POST'),api(f.learner,'/attendance/clock-in','POST')]);
 const bodies=await Promise.all(responses.map(x=>x.json()));assert.deepEqual(responses.map(x=>x.status),[200,200],JSON.stringify(bodies));
 const r=bodies[0].record;assert.equal(r.id,bodies[1].record.id);
 const notifications=await row(rootDb.from('notifications').select('id').eq('recipient_id',f.admin.id).eq('event_key','clock-in:'+r.id));assert.equal(notifications.length,1);
 const verify={expectedRevision:r.revision,checkInStatus:'Đã xác nhận',checkOutStatus:'Chưa bấm',conclusionMode:'schedule',verifiedClockIn:'00:00',verifiedClockOut:null,evidence:'Đối chiếu QA',reason:'Kiểm thử đối soát'};
 const premature=await api(f.admin,`/attendance/${r.id}/verify`,'POST',{...verify,checkOutStatus:'Đã xác nhận',verifiedClockOut:'00:01'});assert.equal(premature.status,400);
 const approve=await api(f.admin,`/attendance/${r.id}/verify`,'POST',verify);const checked=await approve.json();assert.equal(approve.status,200,JSON.stringify(checked));assert.equal(checked.record.check_out_status,'Chưa bấm');assert.equal(checked.record.verified_clock_out,null);
 const stale=await api(f.admin,`/attendance/${r.id}/verify`,'POST',verify);assert.equal(stale.status,409);
 const forged=await f.learner.db.from('attendance_records').update({check_in_status:'Đã xác nhận'}).eq('id',r.id);assert(forged.error);
 const checkout=await api(f.learner,'/attendance/clock-out','POST');assert.equal(checkout.status,200);
 const closed=(await checkout.json()).record;
 const archive=await api(f.admin,`/attendance/${r.id}/archive`,'POST',{archived:true,expectedRevision:closed.revision,reason:'QA lưu trữ để thử lại'});assert.equal(archive.status,200,JSON.stringify(await archive.json()));
 const newClock=await api(f.learner,'/attendance/clock-in','POST');assert.equal(newClock.status,200);
 const restore=await api(f.admin,`/attendance/${r.id}/archive`,'POST',{archived:false,expectedRevision:closed.revision+1,reason:'QA kiểm tra xung đột'});assert.equal(restore.status,409);
});

test('Private upload, cross-session mentor download, no peer access or self-grading',async()=>{
 const dueAt=new Date(Date.now()+86400000).toISOString();const created=await api(f.admin,'/assignments','POST',{courseId:f.courseId,title:'Bài nộp QA',dueAt,maxScore:10,passThreshold:5});assert.equal(created.status,201);const assignment=(await created.json()).assignment;
 const intent=await api(f.learner,'/files/upload-url','POST',{originalName:'evidence.txt',mimeType:'text/plain',sizeBytes:7,entityType:'assignment_submission',entityId:assignment.id,courseId:f.courseId});const upload=await intent.json();assert.equal(intent.status,200,JSON.stringify(upload));f.storagePaths.push(upload.file.storage_path);
 const uploaded=await fetch(upload.signedUrl,{method:'PUT',headers:{'content-type':'text/plain'},body:'QA only'});assert(uploaded.ok,'Real Storage upload must succeed');
 const complete=await api(f.learner,`/files/${upload.file.id}/complete`,'POST');assert.equal(complete.status,200,JSON.stringify(await complete.json()));
 const submitted=await api(f.learner,`/assignments/${assignment.id}/submit`,'POST',{text:'Bài QA',attachments:[{fileId:upload.file.id,name:'evidence.txt'}]});const sub=await submitted.json();assert.equal(submitted.status,200,JSON.stringify(sub));
 const peer=await api(f.peer,`/files/${upload.file.id}/download-url`);assert.equal(peer.status,403);
 const mentor=await api(f.mentor,`/files/${upload.file.id}/download-url`);assert.equal(mentor.status,200);const download=await fetch((await mentor.json()).downloadUrl);assert.equal(await download.text(),'QA only');
 const cheat=await f.learner.db.from('assignment_submissions').update({score:10}).eq('id',sub.submission.id);assert(cheat.error);
 const grade=await api(f.mentor,`/submissions/${sub.submission.id}/grade`,'POST',{score:0,feedback:'QA điểm 0'});assert.equal(grade.status,200,JSON.stringify(await grade.json()));
 const reopen=await api(f.mentor,`/submissions/${sub.submission.id}/grade`,'POST',{score:null,feedback:'Bổ sung minh chứng',requestResubmit:true});assert.equal(reopen.status,200,JSON.stringify(await reopen.json()));
 const resubmit=await api(f.learner,`/assignments/${assignment.id}/submit`,'POST',{text:'Bài QA đã sửa',attachments:[{fileId:upload.file.id,name:'evidence.txt'}]});assert.equal(resubmit.status,200,JSON.stringify(await resubmit.json()));
 const revisions=await row(rootDb.from('assignment_submission_revisions').select('revision_number').eq('submission_id',sub.submission.id).order('revision_number'));assert.deepEqual(revisions.map(x=>x.revision_number),[1,2,3,4]);
 assert.equal((await api(f.mentor,`/submissions/${sub.submission.id}/grade`,'POST',{score:0,feedback:'QA điểm 0'})).status,200);
 await rootDb.from('assignments').update({is_hidden_score:true}).eq('id',assignment.id);
 const own=await readSubmissions(f.learner.db).eq('id',sub.submission.id).single();assert(own.data);assert.equal(own.data.score,null);assert.equal(own.data.feedback,'');
 const raw=await f.learner.db.from('assignment_submissions').select('score').eq('id',sub.submission.id);assert(raw.error);
 const hiddenHistory=await f.learner.db.from('assignment_submission_revisions').select('score').eq('submission_id',sub.submission.id);assert(hiddenHistory.error);
 const safeHistory=await f.learner.db.rpc('rpc_read_submission_revisions');assert.equal(safeHistory.error,null);assert(safeHistory.data.filter((r:{submission_id:string})=>r.submission_id===sub.submission.id).every((r:{score:number|null})=>r.score===null));
 await rootDb.from('intake_mentors').update({is_active:false}).eq('mentor_id',f.mentor.id).eq('intake_id',f.intakeId);
 assert.equal((await api(f.mentor,`/files/${upload.file.id}/download-url`)).status,403);
 await rootDb.from('intake_mentors').update({is_active:true}).eq('mentor_id',f.mentor.id).eq('intake_id',f.intakeId);
});

test('Journal states and revisions prevent learner self-approval and stale overwrite',async()=>{
 const today=getVnNow().date,periodCode=computeRoadmapWeekInfo(today,today).calendarWeekCode;
 const created=await api(f.learner,'/practice/journals','POST',{courseId:f.courseId,periodCode,periodLabel:'Tuần QA'});const body=await created.json();assert.equal(created.status,201,JSON.stringify(body));const journal=body.journal;
 const self=await api(f.learner,`/practice/journals/${journal.id}/transition`,'POST',{expectedRevision:journal.revision,nextStatus:'Đã duyệt'});assert.equal(self.status,400);
 const sent=await api(f.learner,`/practice/journals/${journal.id}/transition`,'POST',{expectedRevision:journal.revision,nextStatus:'Đã gửi',workSummary:'Công việc QA',kpiMetrics:{video:{value:0}}});const sentBody=await sent.json();assert.equal(sent.status,200,JSON.stringify(sentBody));
 const stale=await api(f.learner,`/practice/journals/${journal.id}/transition`,'POST',{expectedRevision:journal.revision,nextStatus:'Nháp'});assert.equal(stale.status,409);
 const raw=await f.learner.db.from('weekly_journals').update({status:'Đã duyệt'}).eq('id',journal.id);assert(raw.error);
});

test('Quiz saves on server, hides keys, grades objectives and scopes essay grading',async()=>{
 const dueAt=new Date(Date.now()+86400000).toISOString();
 const created=await api(f.admin,`/courses/${f.courseId}/quizzes`,'POST',{title:'Quiz QA đầy đủ',dueAt,durationMinutes:15,maxAttempts:1,maxScore:100,questions:[
 {questionType:'single_choice',prompt:'Chọn A',options:['A','B'],correctIndices:[0],points:10},
 {questionType:'multi_choice',prompt:'Chọn A và C',options:['A','B','C'],correctIndices:[0,2],points:10},
 {questionType:'true_false',prompt:'Nội dung đúng',options:['Đúng','Sai'],correctIndices:[0],points:10},
 {questionType:'essay',prompt:'Nêu lập luận',options:[],correctIndices:[],points:10}]});
 const cb=await created.json();assert.equal(created.status,201,JSON.stringify(cb));const quiz=cb.quiz;
 const questions=await row(f.learner.db.from('quiz_questions').select('id,question_type,options').eq('quiz_id',quiz.id).order('sort_order'));
 assert.equal(questions.length,4);const keys=await f.learner.db.from('quiz_answer_keys').select('*').in('question_id',questions.map(x=>x.id));assert.equal(keys.data?.length??0,0);
 const start=await api(f.learner,`/quizzes/${quiz.id}/start`,'POST');const sb=await start.json();assert.equal(start.status,201,JSON.stringify(sb));const attempt=sb.attempt;
 const invalidChoice=await api(f.learner,`/quiz-attempts/${attempt.id}/answer`,'POST',{questionId:questions[0].id,selectedIndices:[0,1]});assert.equal(invalidChoice.status,400);
 const outsideChoice=await api(f.learner,`/quiz-attempts/${attempt.id}/answer`,'POST',{questionId:questions[0].id,selectedIndices:[99]});assert.equal(outsideChoice.status,400);
 const duplicateChoice=await api(f.learner,`/quiz-attempts/${attempt.id}/answer`,'POST',{questionId:questions[1].id,selectedIndices:[0,0]});assert.equal(duplicateChoice.status,400);
 for(const q of questions){const selected=q.question_type==='multi_choice'?[0,2]:q.question_type==='essay'?[]:[0];const response=await api(f.learner,`/quiz-attempts/${attempt.id}/answer`,'POST',{questionId:q.id,selectedIndices:selected,essayText:q.question_type==='essay'?'Lập luận QA':''});assert.equal(response.status,200,JSON.stringify(await response.json()));}
 const resume=await api(f.learner,`/quizzes/${quiz.id}/start`,'POST');const resumed=await resume.json();assert.equal(resumed.attempt.id,attempt.id);assert.equal(resumed.answers.length,4);assert(resumed.answers.every((x:{awarded_points:number|null})=>x.awarded_points===null));
 const cheat=await f.learner.db.from('quiz_answers').update({awarded_points:10}).eq('attempt_id',attempt.id);assert(cheat.error);
 const submitted=await api(f.learner,`/quiz-attempts/${attempt.id}/submit`,'POST');const sub=await submitted.json();assert.equal(submitted.status,200,JSON.stringify(sub));assert.equal(sub.attempt.total_score,null);
 const debugAnswers=await rootDb.from('quiz_answers').select('question_id,selected_indices,awarded_points').eq('attempt_id',attempt.id);const debugKeys=await rootDb.from('quiz_answer_keys').select('question_id,correct_indices').in('question_id',questions.map(x=>x.id));
 assert.equal(sub.attempt.objective_score,null);
 const stored=await rootDb.from('quiz_attempts').select('objective_score').eq('id',attempt.id).single();
 assert.equal(stored.data?.objective_score,75,JSON.stringify({answers:debugAnswers.data,keys:debugKeys.data}));
 const essayAnswer=resumed.answers.find((x:{question_id:string})=>x.question_id===questions.find(q=>q.question_type==='essay')?.id);
 const tooHigh=await api(f.mentor,`/quiz-attempts/${attempt.id}/grade-essay`,'POST',{questionGrades:[{answerId:essayAnswer.id,awardedPoints:11}],overallFeedback:'QA'});assert.equal(tooHigh.status,400);
 const graded=await api(f.mentor,`/quiz-attempts/${attempt.id}/grade-essay`,'POST',{questionGrades:[{answerId:essayAnswer.id,awardedPoints:8}],overallFeedback:'QA đúng thang điểm'});const gb=await graded.json();assert.equal(graded.status,200,JSON.stringify(gb));assert.equal(gb.attempt.total_score,95);
 await rootDb.from('quizzes').update({is_hidden_score:true}).eq('id',quiz.id);
 const hidden=await readQuizAttempts(f.learner.db).eq('id',attempt.id).single();assert(hidden.data);assert.equal(hidden.data.total_score,null);
 const raw=await f.learner.db.from('quiz_attempts').select('total_score').eq('id',attempt.id);assert(raw.error);
});

test('A closed-browser quiz is finalized by a server job and attempts remain limited',async()=>{
 const created=await api(f.admin,`/courses/${f.courseId}/quizzes`,'POST',{title:'Quiz QA hết giờ',dueAt:new Date(Date.now()+86400000).toISOString(),durationMinutes:1,maxAttempts:1,questions:[{questionType:'single_choice',prompt:'Chọn A',options:['A','B'],correctIndices:[0],points:10}]});const cb=await created.json();assert.equal(created.status,201,JSON.stringify(cb));
 const question=await row<{id:string}>(rootDb.from('quiz_questions').select('id').eq('quiz_id',cb.quiz.id).single());const start=await api(f.peer,`/quizzes/${cb.quiz.id}/start`,'POST');const sb=await start.json();assert.equal(start.status,201,JSON.stringify(sb));
 assert.equal((await api(f.peer,`/quiz-attempts/${sb.attempt.id}/answer`,'POST',{questionId:question.id,selectedIndices:[0]})).status,200);
 // Move only this isolated QA attempt past expiry; no frontend request finalizes it.
 await rootDb.from('quiz_attempts').update({expires_at:new Date(Date.now()-1000).toISOString()}).eq('id',sb.attempt.id);
 const job=await rootDb.rpc('rpc_finalize_expired_quizzes');assert.equal(job.error,null);assert(job.data>=1);
 const finalized=await row<{status:string;total_score:number}>(rootDb.from('quiz_attempts').select('status,total_score').eq('id',sb.attempt.id).single());assert.equal(finalized.status,'Hết giờ tự chốt');assert.equal(finalized.total_score,100);
 assert.equal((await api(f.peer,`/quizzes/${cb.quiz.id}/start`,'POST')).status,403);
});

test('PostgreSQL computes KPI itself, freezes publication and scopes current/historical reports',async()=>{
 let j=await row<{id:string;revision:number}>(rootDb.from('weekly_journals').select('id,revision').eq('learner_id',f.learner.id).single());
 const incomplete=await api(f.mentor,`/practice/journals/${j.id}/transition`,'POST',{expectedRevision:j.revision,nextStatus:'Đã duyệt',reason:'Đã đối chiếu hồ sơ QA'});const ib=await incomplete.json();assert.equal(incomplete.status,200,JSON.stringify(ib));assert.equal(ib.journal.kpi_published,false);
 const opened=await api(f.mentor,`/practice/journals/${j.id}/transition`,'POST',{expectedRevision:ib.journal.revision,nextStatus:'Mở lại',reason:'QA bổ sung chỉ tiêu thiếu'});const ob=await opened.json();assert.equal(opened.status,200,JSON.stringify(ob));
 await rootDb.from('checklist_items').update({status:'Đã duyệt'}).eq('membership_id',f.memberships.find(m=>m.user_id===f.learner.id)!.id).lte('item_order',6);
 const sent=await api(f.learner,`/practice/journals/${j.id}/transition`,'POST',{expectedRevision:ob.journal.revision,nextStatus:'Đã gửi',kpiMetrics:{video:{value:5},end_follower:{value:50}}});const sb=await sent.json();assert.equal(sent.status,200,JSON.stringify(sb));
 const forged=await f.mentor.db.rpc('rpc_transition_journal',{p_journal_id:j.id,p_expected_revision:sb.journal.revision,p_next_status:'Đã duyệt',p_reason:'Đã đối chiếu KPI QA',p_kpi_summary:{overallPercent:1},p_overall_percent:1,p_classification:'Cần hỗ trợ'});assert.equal(forged.error,null);assert.equal(forged.data.kpi_summary.overallPercent,100);assert.equal(forged.data.kpi_published,true);
 const snapshot=await row<{frozen_at:string;overall_percent:number;program_version_id:string}>(rootDb.from('kpi_snapshots').select('frozen_at,overall_percent,program_version_id').eq('journal_id',j.id).single());assert.equal(snapshot.overall_percent,100);assert.equal(snapshot.program_version_id,f.versionId);
 const unlock=await f.admin.db.from('program_versions').update({is_locked:false}).eq('id',f.versionId);assert(unlock.error);
 const beforeGrant=await api(f.manager,'/reports/summary');assert.equal((await beforeGrant.json()).summaryRows.length,0);
 const grant=await api(f.admin,`/admin/intakes/${f.intakeId}/managers`,'POST',{managerId:f.manager.id,isActive:true});assert.equal(grant.status,200,JSON.stringify(await grant.json()));
 const report=await api(f.manager,'/reports/summary?intakeId='+f.intakeId);const rb=await report.json();assert.equal(report.status,200);assert.equal(rb.summaryRows.length,1);assert.equal(rb.summaryRows[0].avgPublishedKpiPercent,100);assert(!JSON.stringify(rb).includes(f.learner.username));
 const csv=await api(f.manager,'/reports/export.csv?intakeId='+f.intakeId);assert.equal(csv.status,200);assert((await csv.text()).includes('KPI công bố TB'));
 const reopen=await api(f.mentor,`/practice/journals/${j.id}/transition`,'POST',{expectedRevision:forged.data.revision,nextStatus:'Mở lại',reason:'QA kiểm tra lịch sử snapshot'});assert.equal(reopen.status,200,JSON.stringify(await reopen.json()));
 const current=await api(f.manager,'/reports/summary?intakeId='+f.intakeId);assert.equal((await current.json()).summaryRows[0].avgPublishedKpiPercent,null);
 const historical=await api(f.manager,'/reports/summary?intakeId='+f.intakeId+'&asOf='+encodeURIComponent(snapshot.frozen_at));const hb=await historical.json();assert.equal(historical.status,200,JSON.stringify(hb));assert.equal(hb.summaryRows[0].avgPublishedKpiPercent,100);assert.equal(hb.summaryRows[0].totalLearners,null);assert(hb.limitations.includes('Chưa tái dựng'));
 const revoke=await api(f.admin,`/admin/intakes/${f.intakeId}/managers`,'POST',{managerId:f.manager.id,isActive:false});assert.equal(revoke.status,200);
 const denied=await api(f.manager,'/reports/summary?intakeId='+f.intakeId);assert.equal((await denied.json()).summaryRows.length,0);
});
