// Temporary local preview harness only; serves the actual built duplicate.
import { createPreviewInbox } from './v4-notifications.mjs';
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createSupplementalWorkflowsPreview } from './v4-supplemental-workflows-fixture.mjs';
import { createExamPreview } from './v4-exam-fixture.mjs';
import { createCourseManagementPreview } from './v4-course-management-fixture.mjs';
import { createResultsFixture } from './v4-results-fixture.mjs';
import { createAttendancePreview, previewVietnamNow } from './v4-attendance-fixture.mjs';
const root=fileURLToPath(new URL('../dist',import.meta.url));
try { await stat(resolve(root,'index.html')); } catch { console.error('Missing build. Run npm ci, then npm run preview:qa.'); process.exit(1); }
const previewPort=(name,fallback)=>{ const port=Number(process.env[name]||fallback); if(!Number.isInteger(port)||port<1024||port>65535)throw new Error(`Invalid ${name}: expected 1024-65535`); return port; };
const learnerPort=previewPort('V4_LEARNER_PORT',4181), adminPort=previewPort('V4_ADMIN_PORT',4182);
if(learnerPort===adminPort)throw new Error('Learner and admin preview ports must be distinct');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ico':'image/x-icon','.jpg':'image/jpeg','.webp':'image/webp'};
const today = '2026-12-20', iso = '2026-12-20T07:00:00.000Z';
const isoNow = () => new Date().toISOString();
const profiles = [
  { id:'learner-1', code:'SSI-TTS-01', full_name:'Nguyễn Minh An', role:'learner', username:'qa.learner' },
  { id:'admin-1', code:'SSI-QT-01', full_name:'Quản trị SSI', role:'admin', username:'qa.admin' },
  { id:'mentor-1', code:'SSI-HD-01', full_name:'Mentor A', role:'mentor', username:'qa.mentor' },
  { id:'learner-2', code:'SSI-TTS-02', full_name:'Trần Bảo Linh', role:'learner', username:'qa.learner2' }
].map(p => ({...p, display_email:p.username+'@example.invalid', account_status:'active', must_change_password:false, department:'Chi nhánh SSI'}));
// Additional non-enrolled demo students for isolated enrollment tests only.
if(process.env.V4_QA_EXTRA_LEARNERS==='1')for(const n of [3,4])profiles.push({id:'learner-'+n,code:'SSI-QA-'+n,full_name:'Học viên QA '+n,role:'learner',username:'qa.learner'+n,display_email:'qa.learner'+n+'@example.invalid',account_status:'active',must_change_password:false,department:'Chi nhánh SSI'});
const intake = {id:'intake-1',code:'K01-2027',name:'Thực tập K01-2027',start_date:'2026-12-01',end_date:'2027-03-31',program_version_id:'ver-1',status:'Đang diễn ra'};
const courses = [
  {id:'m1',code:'M01-TTS',name:'Module 1 – Nền tảng SSI',status:'Đang mở'},
  {id:'m2',code:'M02-TTS',name:'Module 2 – Phân tích đầu tư',status:'Đang mở'},
  {id:'m0',code:'M00-TTS',name:'Hội nhập SSI',status:'Đã đóng'}
].map(c=>({...c,intake_id:intake.id,start_date:'2026-12-01',end_date:'2027-03-31',created_at:iso,description:'Chương trình thực tập SSI',pass_score:c.id==='m0'?70:80,completion_criteria:{minMaterialPercent:80,minAttendancePercent:85,requireChecklistApproved:true},roadmap:[]}));
// Only the sample module has a configured roadmap. Other courses exercise the empty state.
courses.find(c => c.id === 'm1').roadmap = [
  {id:'m1-intro', weekLabel:'Tuần 1', title:'Hội nhập', status:'Hoàn thành',
    targetOutcome:'Hoàn thành phần Định hướng SSI và đọc quy trình thực tập.'},
  {id:'m1-foundation', weekLabel:'Tuần 2–4', title:'Nền tảng đầu tư', status:'Đang thực hiện',
    targetOutcome:'Ôn các loại chứng khoán, lệnh giao dịch và cách đọc bảng giá. Ghi lại những điều đã học.'},
  {id:'m1-practice', weekLabel:'Tuần 5–6', title:'Thực hành phân tích', status:'Sắp tới',
    targetOutcome:'Áp dụng kiến thức phân tích cơ bản và kỹ thuật để phân tích biến động của chỉ số VN-Index.'},
];
const learnerIds=['learner-1','learner-2'];
const enrollments=courses.flatMap(c=>learnerIds.map(user_id=>({course_id:c.id,user_id,status:'active'})));
const memberships=learnerIds.map((user_id,i)=>({id:'membership-'+i,user_id,intake_id:intake.id,is_current:true,status:'Đang tham gia',revision:1,internship_start_date:'2026-12-01',training_start_date:'2026-12-01',roadmap_start_date:'2026-12-01',end_date:'2027-03-31'}));
const {materials,materialProgress,assignments,submissions,seedAttempts,attendanceRecords,checklistItems,weeklyJournals}=createResultsFixture(iso,intake.id);
const attendancePreview=createAttendancePreview(attendanceRecords,intake.id);
const quiz={id:'quiz-1',course_id:'m1',title:'Bài kiểm tra 1',description:'Kiểm tra kiến thức nền tảng',due_at:'2026-12-23T10:30:00Z',opens_at:'2026-12-12T01:00:00Z',created_at:iso,duration_minutes:15,max_attempts:2,max_score:100,pass_threshold:70,weight:20,is_hidden_score:false,allow_review_answers:false,shuffle_questions:false};
// Sample training sessions share the same workspace as courses, grades and calendar.
const trainingSessions=[
 ['session-intro','m0','Hội nhập SSI','2026-12-16',1],
 ['session-1','m2','Kinh tế vĩ mô','2026-12-23',1],
 ['session-invest','m1','Đầu tư và đầu cơ','2026-12-25',3],
 ['session-technical','m1','Phân tích kỹ thuật','2026-12-30',4],
].map(([id,course_id,title,date,session_order])=>({id,course_id,intake_id:intake.id,title,session_order,
 scheduled_start:date+'T02:00:00Z',scheduled_end:date+'T04:00:00Z',location_or_link:'Phòng đào tạo SSI',instructor_id:'mentor-1',revision:1,event_kind:'training'}));
const questions=[
 {id:'q1',quiz_id:quiz.id,question_type:'single_choice',prompt:'NIM là chỉ tiêu phản ánh điều gì?',options:['Biên lãi thuần','Tỷ lệ nợ xấu','Tỷ lệ thanh khoản'],points:50,sort_order:1},
 {id:'q2',quiz_id:quiz.id,question_type:'essay',prompt:'Giải thích vai trò quản trị rủi ro.',options:[],points:50,sort_order:2}
];
const quiz2={...quiz,id:'quiz-2',course_id:'m2',title:'Bài kiểm tra cuối kỳ',description:'Đánh giá kiến thức Module 2',opens_at:'2026-12-25T01:00:00Z',due_at:'2026-12-28T13:00:00Z',weight:40};
const quizzes=[quiz,quiz2];
const managementPreview=createCourseManagementPreview({courses,enrollments,materials,assignments,quizzes,questions,trainingSessions,submissions,seedAttempts});
const examPreview=createExamPreview({quizzes,questions,seedAttempts,enrollments,getAnswerKeys:()=>managementPreview.scope('admin','admin-1').answerKeys});
const supplementalPreview=createSupplementalWorkflowsPreview({courses,enrollments,profiles,memberships,checklistItems,materials,materialProgress});
let sharedRevision=0;
const health={ok:true,simulateAccountActions:true,configured:true,missingVars:[],googleOAuthConfigured:false,storageBucket:'qa',serverVnNow:{date:today,time:'14:00',isoUtc:iso}};
const row=(profile,from,to,courseId)=>{
  const journalList=weeklyJournals.filter(j=>j.learner_id===profile.id&&(!courseId||j.course_id===courseId)&&from<=(j.period_code==='2026-W50'?'2026-12-13':'2026-12-20')&&to>=(j.period_code==='2026-W50'?'2026-12-07':'2026-12-14'));
  const current=journalList.at(-1);
  const attendance=attendanceRecords.filter(a=>a.user_id===profile.id&&a.work_date>=from&&a.work_date<=to);
  const due=assignments.filter(a=>(!courseId||a.course_id===courseId)&&a.due_at.slice(0,10)>=from&&a.due_at.slice(0,10)<=to);
  const checklist=checklistItems.filter(c=>c.learner_id===profile.id&&(!courseId||c.course_id===courseId));
  const mySubmissions=submissions.filter(s=>s.learner_id===profile.id);
  return {id:profile.id,name:profile.full_name,code:profile.code,kpi:current?.kpi_summary.overallPercent??null,classification:current?.kpi_summary.classification??null,
  period_label:current?.period_label??null,status:current?.kpi_summary.classification??'Thiếu dữ liệu',checklist_done:checklist.filter(c=>c.status==='Đã duyệt').length,checklist_total:checklist.length,
  attendance_confirmed:attendance.filter(a=>a.check_in_status==='Đã xác nhận'&&a.check_out_status==='Đã xác nhận').length,
  attendance_pending:attendance.filter(a=>a.check_in_status==='Chờ duyệt'||a.check_out_status==='Chờ duyệt').length,
  assignments_due:due.length,assignments_on_time:due.filter(a=>mySubmissions.some(s=>s.assignment_id===a.id&&!s.is_late)).length,
  assignments_overdue:due.filter(a=>a.due_at.slice(0,10)<today&&!mySubmissions.some(s=>s.assignment_id===a.id)).length,
  tasks_overdue:0,journals_pending:0,submissions_pending:0,quizzes_pending:0,schedules_pending:0,exceptions_pending:0};
};
const paths={
 learner:['/hoc-vien/hieu-suat','/hoc-vien','/hoc-vien/khoa-hoc','/hoc-vien/cham-cong','/hoc-vien/lich-hoc','/hoc-vien/ket-qua','/hoc-vien/ho-tro'],
 admin:['/quan-tri/hieu-suat','/quan-tri','/quan-tri/khoa-hoc','/quan-tri/nhan-su','/quan-tri/lich-hoc','/quan-tri/cham-cong','/quan-tri/duyet','/quan-tri/chuong-trinh','/quan-tri/bao-cao','/quan-tri/cau-hinh']
};

for(const [role,port] of [['learner',learnerPort],['admin',adminPort]]) {
const who=profiles.find(p=>p.role===role);
  const me={id:who.id,code:who.code,username:who.username,fullName:who.full_name,displayEmail:who.display_email,role,accountStatus:'active',mustChangePassword:false,department:who.department,assignedIntakeIds:[]};
  let revision=0;
  const personalCalendarEntries=role==='learner'?[{
    id:'note-preview-livestream',owner_id:me.id,course_id:null,visibility:'personal',kind:'Ghi chú',title:'Livestream cá nhân',
    content:'Chuẩn bị kịch bản và tài liệu trước buổi livestream.',starts_at:'2026-12-16T11:00:00Z',location:'',scheduled:true,pinned:false,completed:false,category:'Ghi chú',remind_minutes:null,
  }]:[];
  const events=new Map();
  const eventIds=[];
  let firstExitResponseLost=false;
  const syncInbox = createPreviewInbox(role, me.id);
  const inboxStates = new Map();
  const token = () => ['qa', role, revision, sharedRevision, Math.floor(Date.now()/60000)].join('-');
  const workspace=()=>{
   const data = {
   currentUser:me, backendStatus:health, serverVnNow:previewVietnamNow(), syncToken:token(),
   users:role==='learner'?profiles.filter(p=>['learner-1','mentor-1'].includes(p.id)):profiles,
   intakes:[intake],intakeMentors:[{intake_id:intake.id,mentor_id:'mentor-1'}],memberships:role==='learner'?memberships.slice(0,1):memberships,
   programVersions:[{id:'ver-1',program_id:'program-1',version_code:'V1',title:'Chương trình thực tập SSI',effective_from:'2026-12-01',status:'Đang áp dụng',created_by:'admin-1',created_at:iso}],
   courses,enrollments:role==='learner'?enrollments.filter(e=>e.user_id===me.id):enrollments,materials,
   materialProgress,
   quizzes,questions,...managementPreview.scope(role,me.id),
   ...examPreview.scope(role,me.id),
   assignments,submissions,attendanceRecords,checklistItems:role==='learner'?checklistItems.filter(i=>i.learner_id===me.id):checklistItems,
   ...attendancePreview.scope(role,me.id),
   trainingSessions,calendarEntries:personalCalendarEntries,
   weeklyJournals,
   inboxStates: Array.from(inboxStates.values()),
   ...supplementalPreview.scope(role,me.id),
   };
   return {...data, notifications:syncInbox(data)};
  };
  const perf=q=>{
    const from=q.get('from')||'2026-12-01',to=q.get('to')||today,courseId=q.get('courseId')||undefined;
    const selected=(role==='learner'?[profiles[0]]:profiles.filter(p=>p.role==='learner'&&enrollments.some(e=>e.user_id===p.id&&e.status==='active'&&(!courseId||e.course_id===courseId)))).map(p=>row(p,from,to,courseId));
    const r=selected.find(p=>p.id===q.get('learnerId'))||selected[0];
    const reports=weeklyJournals.filter(j=>j.learner_id===r.id&&(!courseId||j.course_id===courseId)&&from<=(j.period_code==='2026-W50'?'2026-12-13':'2026-12-20')&&to>=(j.period_code==='2026-W50'?'2026-12-07':'2026-12-14'));
    const current=reports.at(-1),scored=selected.filter(x=>x.kpi!==null);
    const due=assignments.filter(a=>(!courseId||a.course_id===courseId)&&a.due_at.slice(0,10)>=from&&a.due_at.slice(0,10)<=to);
    return {asOf:iso,trackingSince:'2026-12-01',from,to,role,scopeModel:'QA',
     summary:{learners:selected.length,published:scored.length,kpiAverage:scored.length?scored.reduce((sum,x)=>sum+x.kpi,0)/scored.length:null,overdue:selected.reduce((sum,x)=>sum+x.assignments_overdue,0),pending:selected.reduce((sum,x)=>sum+x.attendance_pending,0)},
     statuses:['Đạt','Cần cải thiện','Cần hỗ trợ','Chờ duyệt','Thiếu dữ liệu'].map(status=>({status,count:selected.filter(x=>x.status===status).length})),
     trend:weeklyJournals.filter(j=>(!courseId||j.course_id===courseId)&&from<=(j.period_code==='2026-W50'?'2026-12-13':'2026-12-20')&&to>=(j.period_code==='2026-W50'?'2026-12-07':'2026-12-14')).map(j=>({period_code:j.period_code,label:j.period_label,due:j.due_at.slice(0,10),count:1,value:j.kpi_summary.overallPercent})),
     rows:selected,total:selected.length,page:1,pageSize:20,mentors:[],mentorTotal:0,mentorSummary:{count:0,assigned:0,due:0,onTime:0,approved:0,pending:0,overdue:0,reviews:0,meetings:0},
     intakes:[{id:intake.id,code:intake.code,name:intake.name}],courses:courses.map(({id,code,name})=>({id,code,name})),
     detail:role==='learner'||q.get('learnerId')?{
       learner:r,kpi:current?.kpi_summary??null,kpiSource:current?.id??null,period:current?.period_label??null,courseId:current?.course_id??null,courseName:courses.find(c=>c.id===current?.course_id)?.name??null,
       periodCode:current?.period_code??null,periodStart:current?(current.period_code==='2026-W50'?'2026-12-07':'2026-12-14'):null,periodEnd:current?(current.period_code==='2026-W50'?'2026-12-13':'2026-12-20'):null,
       journals:reports.map(j=>({id:j.id,course_id:j.course_id,period_label:j.period_label,due_at:j.due_at,status:j.status,kpi_published:j.kpi_published,published_summary:j.kpi_summary})),
       assignments:due.map(a=>{const sub=submissions.find(s=>s.learner_id===r.id&&s.assignment_id===a.id);return {id:a.id,course_id:a.course_id,title:a.title,due_at:a.due_at,status:sub?.status??'Chưa nộp',submitted_at:sub?.submitted_at??null,is_late:sub?.is_late??null,score_hidden:false,score:sub?.score??null,max_score:a.max_score,feedback:null};}),
       todo:due.filter(a=>!submissions.some(s=>s.learner_id===r.id&&s.assignment_id===a.id)).map(a=>({id:a.id,course_id:a.course_id,title:a.title,due_at:a.due_at,kind:'assignment'})),
       feedback:[],quizzes:examPreview.scope(role,me.id).attempts.filter(a=>a.learner_id===r.id&&a.submitted_at&&a.submitted_at.slice(0,10)>=from&&a.submitted_at.slice(0,10)<=to&&(!courseId||quizzes.find(q=>q.id===a.quiz_id)?.course_id===courseId)).map(a=>({quiz_id:a.quiz_id,attempt_id:a.id,course_id:quizzes.find(q=>q.id===a.quiz_id)?.course_id,title:quizzes.find(q=>q.id===a.quiz_id)?.title,total_score:a.total_score,max_score:quizzes.find(q=>q.id===a.quiz_id)?.max_score??100,status:a.status,score_hidden:!!quizzes.find(q=>q.id===a.quiz_id)?.is_hidden_score,submitted_at:a.submitted_at}))
     }:null
    };
  };

 const server=http.createServer(async (req,res)=>{
   res.setHeader('Cache-Control','no-store');
   res.setHeader('X-Content-Type-Options','nosniff');
   try {
    const u=new URL(req.url,'http://127.0.0.1:'+port),path=u.pathname,method=req.method;
    if(path==='/'){res.writeHead(302,{Location:role==='learner'?'/hoc-vien/hieu-suat':'/quan-tri/hieu-suat'});res.end();return;}
    if(await supplementalPreview.transfer(role,me.id,path,method,req,res))return;
    if(path.startsWith('/api/')) {
     let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1000000){res.writeHead(413);res.end();return;}}
     let data={};try{if(raw)data=JSON.parse(raw);}catch{}
let body,status=200;
   const attendanceAction=attendancePreview.handle(role,me.id,path,method,data);
   const managementAction=attendanceAction?null:managementPreview.handle(role,me.id,path,method,data);
   const examAction=attendanceAction||managementAction?null:examPreview.handle(role,me.id,path,method,data);
   const supplementalAction=attendanceAction||managementAction||examAction?null:supplementalPreview.handle(role,me.id,path,method,data);
   if(attendanceAction){({body,status}=attendanceAction);if(attendanceAction.changed){revision++;sharedRevision++;}}
   else if(managementAction){({body,status}=managementAction);if(managementAction.changed){revision++;sharedRevision++;}}
   else if(examAction){({body,status}=examAction);if(examAction.changed){revision++;sharedRevision++;}}
   else if(supplementalAction){({body,status}=supplementalAction);if(supplementalAction.changed){revision++;sharedRevision++;}}
   else if(method==='POST' && path==='/api/reports/notifications/mark-all-read'){
     for(const n of workspace().notifications) n.read_at ??= isoNow();
     revision++;body={ok:true};
   }
   else if(method==='POST' && path.startsWith('/api/reports/notifications/')){
     const [,id,action]=path.match(/^\/api\/reports\/notifications\/([^/]+)\/(read|unread)$/)||[];
     const n=workspace().notifications.find(item=>item.id===id);
     if(!n){status=404;body={error:'NOT_FOUND'};}
     else{n.read_at=action==='read'?isoNow():null;revision++;body={ok:true};}
   }
   else if(method==='POST' && path==='/api/reports/inbox/state' && data.kind==='notification'){
     if(!workspace().notifications.some(n=>n.id===data.id)||!['active','archive','trash'].includes(data.state)){
       status=400;body={error:'INVALID_INBOX_STATE'};
     }else{
       inboxStates.set(data.id,{kind:data.kind,item_id:data.id,state:data.state});
       revision++;body={ok:true};
     }
   }
   else if(path==='/api/auth/me')body={user:me};
   else if(path==='/api/health')body={...health,serverVnNow:previewVietnamNow()};
   else if(path==='/api/workspace')body=workspace();
   else if(path==='/api/workspace/updates')body={changed:u.searchParams.get('since')!==token(),syncToken:token(),serverVnNow:previewVietnamNow()};
   else if(path==='/api/time')body={serverUtcIso:isoNow()};
   else if(path==='/api/performance')body=perf(u.searchParams);
   else if(path==='/api/reports/summary')body={intakes:[intake],summaryRows:[{intakeId:intake.id,intakeCode:intake.code,intakeName:intake.name,intakeStatus:intake.status,activeLearners:memberships.filter(m=>m.status==='Đang tham gia').length,totalLearners:memberships.length,attendanceConfirmedOnTime:attendanceRecords.filter(a=>a.conclusion==='Đúng giờ').length,attendanceConfirmedLate:attendanceRecords.filter(a=>a.conclusion==='Trễ').length,avgPublishedKpiPercent:weeklyJournals.at(-1).kpi_summary.overallPercent}],asOf:iso,historical:false,limitations:''};
   else if(path==='/api/admin/operations')body={readiness:{ok:true},metrics:{databaseBytes:10240,storageBytes:0,storageObjects:0,cron:null},api:{failures:0,lastFailureAt:null,scope:'QA'}};
   else if(role==='learner'&&((path==='/api/calendar-entries'&&method==='POST')||(path.startsWith('/api/calendar-entries/')&&['PATCH','DELETE'].includes(method)))){
     const entryId=path==='/api/calendar-entries'?null:path.slice('/api/calendar-entries/'.length);
     const index=entryId?personalCalendarEntries.findIndex(e=>e.id===entryId&&e.owner_id===me.id):-1;
     if(entryId&&index<0){status=404;body={error:'NOT_FOUND',message:'Không tìm thấy ghi chú.'};}
     else if(method==='DELETE'){personalCalendarEntries.splice(index,1);revision++;body={ok:true};}
     else{
       const title=String(data.title||'').trim(),content=String(data.content||'').trim(),location=String(data.location||'').trim();
       const scheduled=data.startsAt!=null;
       if(data.visibility!=='personal'||title.length<2||title.length>160||content.length>10000||location.length>500||
         (scheduled&&!Number.isFinite(Date.parse(data.startsAt)))||(data.courseId&&!enrollments.some(e=>e.user_id===me.id&&e.course_id===data.courseId))||
         !['Ghi chú','Lịch học','Bài tập','Lịch thi'].includes(data.category||'Ghi chú')||(data.remindMinutes!=null&&![5,15,30,60].includes(data.remindMinutes))){
         status=400;body={error:'VALIDATION_ERROR',message:'Vui lòng kiểm tra thông tin ghi chú.'};
       }else{
         const entry={id:entryId||randomUUID(),owner_id:me.id,course_id:data.courseId||null,visibility:'personal',kind:'Ghi chú',title,content,location:scheduled?location:'',
           starts_at:scheduled?new Date(data.startsAt).toISOString():(personalCalendarEntries[index]?.starts_at||isoNow()),scheduled,pinned:!!data.pinned,
           completed:!!data.completed,category:data.category||'Ghi chú',remind_minutes:scheduled?(data.remindMinutes||null):null};
         if(index>=0)personalCalendarEntries[index]=entry;else personalCalendarEntries.push(entry);
         revision++;status=entryId?200:201;body={entry};
       }
     }
   }
   else{status=501;body={error:'PREVIEW_ONLY',message:'Chức năng ghi dữ liệu này cần backend Supabase thật. Bản xem thử không thay đổi dữ liệu production.'};}

     res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','x-server-time':isoNow(),'Set-Cookie':'ssi_csrf=preview-only; Path=/; SameSite=Lax'});res.end(JSON.stringify(body));return;
    }
    if(path==='/sw.js'){res.writeHead(404);res.end();return;}
    let file=resolve(root,'.'+decodeURIComponent(path));
    if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
    try { if(!(await stat(file)).isFile())throw Error('not file'); }catch{ if(extname(path)){res.writeHead(404);res.end();return;}file=resolve(root,'index.html'); }
    const content=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Set-Cookie':'ssi_csrf=preview-only; Path=/; SameSite=Lax'});res.end(content);
   }catch(e){console.error(role,e);res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({message:'Bản xem thử gặp lỗi.'}));}
 });
 server.listen(port,'127.0.0.1',()=>console.log(role+' preview http://127.0.0.1:'+port));
}
