// Temporary local preview harness only; serves the actual built duplicate.
import { createApprovalPreview } from './v4-approvals.mjs';
import { createPreviewInbox } from './v4-notifications.mjs';
import { createSettingsPreview } from './v4-settings.mjs';
import { previewPerformance } from './v4-performance.mjs';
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
const approvalPreview=createApprovalPreview(weeklyJournals,checklistItems);
const attendancePreview=createAttendancePreview(attendanceRecords,intake.id,profiles);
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
const settingsPreview=createSettingsPreview({
  shift:attendancePreview.shift,
  intake,profiles,storage:supplementalPreview.storage,
});
let sharedRevision=0;
const health={ok:true,simulateAccountActions:true,configured:true,missingVars:[],googleOAuthConfigured:false,storageBucket:'qa',serverVnNow:{date:today,time:'14:00',isoUtc:iso}};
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
  const visibleAttendance = () => role === 'learner' ? attendanceRecords.filter(r => r.user_id === me.id) : attendanceRecords;
  const confirmedCount = conclusion => visibleAttendance().filter(a => !a.archived && a.check_in_status === 'Đã xác nhận'
    && a.check_out_status === 'Đã xác nhận' && a.conclusion === conclusion).length;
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
   assignments,submissions,attendanceRecords:visibleAttendance(),checklistItems:role==='learner'?checklistItems.filter(i=>i.learner_id===me.id):checklistItems,
   ...attendancePreview.scope(role,me.id),
   ...settingsPreview.scope(role),
   trainingSessions,calendarEntries:personalCalendarEntries,
   ...approvalPreview.scope(role,me.id),
   inboxStates: Array.from(inboxStates.values()),
   ...supplementalPreview.scope(role,me.id),
   };
   return {...data, notifications:settingsPreview.inbox(me.id,syncInbox(data))};
  };
 const server=http.createServer(async (req,res)=>{
   res.setHeader('Cache-Control','no-store');
   res.setHeader('X-Content-Type-Options','nosniff');
   try {
    const u=new URL(req.url,'http://127.0.0.1:'+port),path=u.pathname,method=req.method;
    if(path==='/'){res.writeHead(302,{Location:role==='learner'?'/hoc-vien/hieu-suat':'/quan-tri/hieu-suat'});res.end();return;}
    if(await supplementalPreview.transfer(role,me.id,path,method,req,res))return;
    const importRoute=path.match(/^\/api\/courses\/([^/]+)\/quizzes\/import-preview$/);
    if(importRoute&&method==='POST'){
      const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
      if(role!=='admin')return reply(403,{message:'Không có quyền nhập đề.'});
      if(!courses.some(c=>c.id===importRoute[1]))return reply(404,{message:'Không tìm thấy khóa học.'});
      try{
        const chunks=[];
        let length=0;
        for await(const chunk of req){
          length+=chunk.length;
          if(length>2050000)return reply(413,{message:'Tệp đề vượt giới hạn 2 MB.'});
          chunks.push(chunk);
        }
        const form=await new Response(Buffer.concat(chunks),{headers:req.headers}).formData();
        const file=form.get('file');
        if(!file?.name)return reply(400,{message:'Chọn tệp đề Word hoặc Excel.'});
        const {importQuizFile}=await import('../server/quiz-import.ts');
        const questions=await importQuizFile(file.name,Buffer.from(await file.arrayBuffer()));
        return reply(200,{questions,count:questions.length});
      }catch(error){return reply(400,{message:error.message});}
    }
    if(path.startsWith('/api/')) {
     let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1000000){res.writeHead(413);res.end();return;}}
     let data={};try{if(raw)data=JSON.parse(raw);}catch{}
let body,status=200;
   const attendanceAction=attendancePreview.handle(role,me.id,path,method,data);
   const managementAction=attendanceAction?null:managementPreview.handle(role,me.id,path,method,data);
   const examAction=attendanceAction||managementAction?null:examPreview.handle(role,me.id,path,method,data);
   const supplementalAction=attendanceAction||managementAction||examAction?null:supplementalPreview.handle(role,me.id,path,method,data);
   const settingsAction=settingsPreview.handle(role,me.id,path,method,data,workspace);
   const approvalAction=approvalPreview.handle(role,me.id,path,method,data);
   if(approvalAction){({body,status}=approvalAction);if(approvalAction.changed){revision++;sharedRevision++;}}
   else if(settingsAction){({body,status}=settingsAction);if(settingsAction.changed){revision++;sharedRevision++;}}
   else if(attendanceAction){({body,status}=attendanceAction);if(attendanceAction.changed){revision++;sharedRevision++;}}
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
   else if(method==='POST' && path==='/api/reports/inbox/state'){
     const sources={notification:workspace().notifications,journal:weeklyJournals,checklist:checklistItems};
     const rows=Object.hasOwn(sources,data.kind) && (role==='admin'||data.kind==='notification') ? sources[data.kind] : [];
     if(!rows.some(n=>n.id===data.id)||!['active','archive','trash'].includes(data.state)){
       status=400;body={error:'INVALID_INBOX_STATE'};
     }else{
       inboxStates.set(data.kind+':'+data.id,{kind:data.kind,item_id:data.id,state:data.state});
       revision++;body={ok:true};
     }
   }
   else if(path==='/api/auth/me')body={user:me};
   else if(path==='/api/health')body={...health,serverVnNow:previewVietnamNow()};
   else if(path==='/api/workspace')body=workspace();
   else if(path==='/api/workspace/updates')body={changed:u.searchParams.get('since')!==token(),syncToken:token(),serverVnNow:previewVietnamNow()};
   else if(path==='/api/time')body={serverUtcIso:isoNow()};
   else if(path==='/api/performance')body=previewPerformance(workspace(),u.searchParams);
   else if(path==='/api/reports/summary')body={intakes:[intake],summaryRows:[{intakeId:intake.id,intakeCode:intake.code,intakeName:intake.name,intakeStatus:intake.status,activeLearners:memberships.filter(m=>m.status==='Đang tham gia').length,totalLearners:memberships.length,attendanceConfirmedOnTime:confirmedCount('Đúng giờ'),attendanceConfirmedLate:confirmedCount('Trễ'),avgPublishedKpiPercent:weeklyJournals.at(-1).kpi_summary.overallPercent}],asOf:iso,historical:false,limitations:''};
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

     if(status>=500)settingsPreview.failure();
     res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','x-server-time':isoNow(),'Set-Cookie':'ssi_csrf=preview-only; Path=/; SameSite=Lax'});res.end(JSON.stringify(body));return;
    }
    if(path==='/pwa-config.json'){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({enabled:false}));return;}
    if(path==='/sw.js'){res.writeHead(404);res.end();return;}
    let file=resolve(root,'.'+decodeURIComponent(path));
    if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
    try { if(!(await stat(file)).isFile())throw Error('not file'); }catch{ if(extname(path)){res.writeHead(404);res.end();return;}file=resolve(root,'index.html'); }
    const content=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Set-Cookie':'ssi_csrf=preview-only; Path=/; SameSite=Lax'});res.end(content);
   }catch(e){settingsPreview.failure();console.error(role,e);res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({message:'Bản xem thử gặp lỗi.'}));}
 });
 server.listen(port,'127.0.0.1',()=>console.log(role+' preview http://127.0.0.1:'+port));
}
