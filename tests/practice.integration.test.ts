import {test,before,after} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {createFixture,api,row,rootDb} from './helpers/qa.ts';import {mapWorkspacePayload} from '../src/services/workspaceMapper.ts';import {getVnNow} from '../shared/time.ts';
let f:Awaited<ReturnType<typeof createFixture>>;
before(async()=>{f=await createFixture();});after(async()=>{if(f)await f.cleanup();});
test('Mentor assignment persists, revokes immediately and can be assigned again',async()=>{
 for(const action of ['assign','revoke','assign'] as const){const response=await api(f.admin,`/admin/intakes/${f.intakeId}/mentors`,'POST',{mentorId:f.mentor.id,action,reason:'QA phân quyền mentor'});assert.equal(response.status,200,JSON.stringify(await response.json()));const active=await row(rootDb.from('intake_mentors').select('id').eq('intake_id',f.intakeId).eq('mentor_id',f.mentor.id).eq('is_active',true));assert.equal(active.length,action==='assign'?1:0);}
});
test('Material creation maps real SQL content and rejects learner authoring',async()=>{
 const payload={title:'Học liệu QA',materialType:'Liên kết',summary:'Nội dung hướng dẫn QA',externalUrl:'https://example.com/qa'};
 assert.equal((await api(f.learner,`/courses/${f.courseId}/materials`,'POST',payload)).status,403);
 const created=await api(f.mentor,`/courses/${f.courseId}/materials`,'POST',payload);const data=await created.json();assert.equal(created.status,201,JSON.stringify(data));
 const raw=await api(f.learner,'/workspace');const mapped=mapWorkspacePayload(await raw.json());const material=mapped.state.courses.find(c=>c.id===f.courseId)?.materials.find(m=>m.id===data.material.id);assert.equal(material?.summary,payload.summary);assert.equal(material?.externalUrl,payload.externalUrl);
 assert.equal((await api(f.mentor,`/courses/${f.courseId}/materials`,'POST',{...payload,externalUrl:'javascript:alert(1)'})).status,400);
});
test('Mentoring tasks submit and review against actual schema; private notes stay staff-only',async()=>{
 const payload={intakeId:f.intakeId,courseId:f.courseId,learnerId:f.learner.id,title:'Công việc QA',description:'Chuẩn bị nội dung',dueAt:new Date(Date.now()+86400000).toISOString()};
 const taskRes=await api(f.mentor,'/practice/mentoring/tasks','POST',payload);const body=await taskRes.json();assert.equal(taskRes.status,201,JSON.stringify(body));const task=body.task;
 const submit=await api(f.learner,`/practice/mentoring/tasks/${task.id}/update`,'POST',{status:'Đã gửi',evidenceText:'Đã hoàn thành nội dung QA'});assert.equal(submit.status,200,JSON.stringify(await submit.json()));
 assert.equal((await api(f.learner,`/practice/mentoring/tasks/${task.id}/update`,'POST',{status:'Đã duyệt'})).status,403);
 const grade=await api(f.mentor,`/practice/mentoring/tasks/${task.id}/update`,'POST',{status:'Đã duyệt',reviewNote:'Đã đối chiếu QA'});const reviewed=await grade.json();assert.equal(grade.status,200,JSON.stringify(reviewed));assert.equal(reviewed.task.feedback,'Đã đối chiếu QA');
 const meeting=await api(f.mentor,'/practice/mentoring/meetings','POST',{...payload,meetingAt:new Date().toISOString(),privateNote:'Ghi chú riêng QA',sharedSummary:'Tóm tắt chia sẻ'});const mb=await meeting.json();assert.equal(meeting.status,201,JSON.stringify(mb));
 const learner=await api(f.learner,'/workspace');const lb=await learner.json();assert.equal(lb.mentoringPrivateNotes.length,0);assert(lb.mentoringMeetings.some((x:{id:string})=>x.id===mb.meeting.id));assert(!JSON.stringify(lb).includes('Ghi chú riêng QA'));
 const staff=await api(f.mentor,'/workspace');assert((await staff.json()).mentoringPrivateNotes.some((x:{meeting_id:string})=>x.meeting_id===mb.meeting.id));
});
test('Manual grades preserve zero, hide raw results and write history atomically',async()=>{
 const item=await row<{id:string}>(rootDb.from('grade_items').insert({course_id:f.courseId,title:'Điểm QA',item_type:'manual',max_score:10,pass_threshold:5,weight:10}).select('id').single());
 const grade=await api(f.mentor,`/grade-items/${item.id}/grade`,'POST',{learnerId:f.learner.id,score:0,feedback:'Đã kiểm tra',reason:'QA chấm điểm'});const data=await grade.json();assert.equal(grade.status,200,JSON.stringify(data));assert.equal(data.grade.score,0);
 assert.equal((await api(f.mentor,`/grade-items/${item.id}/grade`,'POST',{learnerId:f.learner.id,score:11,feedback:'',reason:'QA'})).status,400);
 const history=await row(rootDb.from('grade_history').select('*').eq('grade_id',data.grade.id));assert.equal(history.length,1);assert.equal(history[0].after_score,0);
 await rootDb.from('grade_items').update({is_hidden:true}).eq('id',item.id);const raw=await f.learner.db.from('grades').select('*').eq('grade_item_id',item.id);assert.equal(raw.data?.length,0);
});
test('Makeup approval keeps original absence, history and a single attendance row',async()=>{
 const sessions=await row(rootDb.from('training_sessions').select('id').eq('course_id',f.courseId).order('session_order'));
 const absent=await api(f.mentor,`/practice/sessions/${sessions[0].id}/attendance`,'POST',{learnerId:f.learner.id,status:'Vắng',note:'QA vắng gốc'});const ab=await absent.json();assert.equal(absent.status,200,JSON.stringify(ab));
 const request=await api(f.learner,'/practice/makeup','POST',{missedAttendanceId:ab.attendance.id,makeupSessionId:sessions[1].id,evidenceNote:'Đã hoàn tất nội dung học bù QA'});const rb=await request.json();assert.equal(request.status,200,JSON.stringify(rb));
 const revise=await api(f.mentor,`/practice/makeup/${rb.makeup.id}/review`,'POST',{status:'Yêu cầu sửa',reason:'Bổ sung căn cứ QA'});assert.equal(revise.status,200,JSON.stringify(await revise.json()));
 const again=await api(f.learner,'/practice/makeup','POST',{missedAttendanceId:ab.attendance.id,makeupSessionId:sessions[1].id,evidenceNote:'Minh chứng đã bổ sung QA'});assert.equal(again.status,200,JSON.stringify(await again.json()));
 const approved=await api(f.mentor,`/practice/makeup/${rb.makeup.id}/review`,'POST',{status:'Đã duyệt',reason:'Đã đối chiếu học bù QA'});assert.equal(approved.status,200,JSON.stringify(await approved.json()));
 const saved=await row<{status:string;original_status:string}>(rootDb.from('session_attendance').select('status,original_status').eq('id',ab.attendance.id).single());assert.equal(saved.status,'Học bù');assert.equal(saved.original_status,'Vắng');
 const history=await row(rootDb.from('session_attendance_history').select('before_status,after_status').eq('attendance_id',ab.attendance.id));assert(history.some(x=>x.before_status==='Vắng'&&x.after_status==='Học bù'));
});
test('Pause/resume is revisioned and transferring retains old journals and dates',async()=>{
 const id=f.memberships[1].id;
 const pause=await api(f.admin,`/admin/memberships/${id}`,'PATCH',{expectedRevision:1,status:'Tạm dừng',reason:'QA tạm dừng'});const pb=await pause.json();assert.equal(pause.status,200,JSON.stringify(pb));
 assert.equal((await api(f.admin,`/admin/memberships/${id}`,'PATCH',{expectedRevision:1,status:'Đang tham gia',reason:'QA xung đột'})).status,409);
 const start=await api(f.peer,`/quizzes/${randomUUID()}/start`,'POST');assert.notEqual(start.status,201);
 const resume=await api(f.admin,`/admin/memberships/${id}`,'PATCH',{expectedRevision:2,status:'Đang tham gia',reason:'QA mở lại'});assert.equal(resume.status,200,JSON.stringify(await resume.json()));
 const newIntake=await api(f.admin,'/intakes','POST',{code:'QA-'+randomUUID().slice(0,8),name:'Đợt đích QA',programVersionId:f.versionId,startDate:getVnNow().date,endDate:'2027-12-31'});const nb=await newIntake.json();assert.equal(newIntake.status,201,JSON.stringify(nb));
 const transfer=await api(f.admin,`/admin/memberships/${id}/transfer`,'POST',{expectedRevision:3,intakeId:nb.intake.id,internshipStartDate:getVnNow().date,trainingStartDate:getVnNow().date,roadmapStartDate:getVnNow().date,reason:'QA chuyển giữ lịch sử'});const tb=await transfer.json();assert.equal(transfer.status,200,JSON.stringify(tb));assert.notEqual(tb.membership.id,id);
 const old=await row<{is_current:boolean;roadmap_start_date:string}>(rootDb.from('intake_memberships').select('is_current,roadmap_start_date').eq('id',id).single());assert.equal(old.is_current,false);assert.equal(old.roadmap_start_date,f.memberships[1].roadmap_start_date);
});

test('Training schedules support scoped edits, revision conflicts and preserve recorded attendance',async()=>{
 const input={courseId:f.courseId,title:'Buổi bổ sung QA',scheduledStart:'2027-01-04T02:00:00Z',scheduledEnd:'2027-01-04T03:30:00Z',locationOrLink:'Phòng học QA',reason:'QA bổ sung lịch đào tạo'};
 assert.equal((await api(f.learner,'/practice/sessions','POST',input)).status,403);
 const created=await api(f.mentor,'/practice/sessions','POST',input);const body=await created.json();assert.equal(created.status,201,JSON.stringify(body));
 const changed=await api(f.mentor,`/practice/sessions/${body.session.id}`,'PATCH',{...input,expectedRevision:1,scheduledStart:'2027-01-05T02:00:00Z',scheduledEnd:'2027-01-05T03:30:00Z'});const cb=await changed.json();assert.equal(changed.status,200,JSON.stringify(cb));assert.equal(cb.session.revision,2);
 assert.equal((await api(f.mentor,`/practice/sessions/${body.session.id}`,'PATCH',{...input,expectedRevision:1})).status,409);
 const fakeMakeup=await api(f.mentor,`/practice/sessions/${body.session.id}/attendance`,'POST',{learnerId:f.learner.id,status:'Học bù',note:'QA bypass'});assert.equal(fakeMakeup.status,400);
 const absent=await api(f.mentor,`/practice/sessions/${body.session.id}/attendance`,'POST',{learnerId:f.learner.id,status:'Vắng',note:'QA giữ lịch gốc'});assert.equal(absent.status,200,JSON.stringify(await absent.json()));
 const moved=await api(f.mentor,`/practice/sessions/${body.session.id}`,'PATCH',{...input,expectedRevision:2});assert.equal(moved.status,400);
 const invalid=await api(f.mentor,'/practice/sessions','POST',{...input,scheduledEnd:input.scheduledStart});assert.equal(invalid.status,400);
});
