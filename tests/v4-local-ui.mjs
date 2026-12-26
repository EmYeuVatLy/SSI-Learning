// Isolated UI QA: exercise actual built React app; intercept API in browser only.
// No live data, credentials, or production network. Run against local Vite preview.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const BASE = process.env.V4_QA_URL || 'http://127.0.0.1:4180';
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(BASE)) throw Error('QA requires loopback');
const stage = process.env.V4_QA_STAGE || 'after';
const refuseFullscreen = process.env.V4_QA_REFUSE_FULLSCREEN === '1';
const dir = '.review/v4-local-' + (process.env.V4_QA_RUN_LABEL || stage) + (refuseFullscreen ? '-refused' : '');
await mkdir(dir, { recursive: true });
const today = '2026-12-20', iso = '2026-12-20T07:00:00.000Z';
const isoNow = () => new Date().toISOString();
const profiles = [
  { id:'learner-1', code:'SSI-TTS-01', full_name:'Nguyễn Minh An', role:'learner', username:'qa.learner' },
  { id:'admin-1', code:'SSI-QT-01', full_name:'Quản trị SSI', role:'admin', username:'qa.admin' },
  { id:'mentor-1', code:'SSI-HD-01', full_name:'Mentor A', role:'mentor', username:'qa.mentor' },
  { id:'learner-2', code:'SSI-TTS-02', full_name:'Trần Bảo Linh', role:'learner', username:'qa.learner2' }
].map(p => ({...p, display_email:p.username+'@example.invalid', account_status:'active', must_change_password:false, department:'Chi nhánh SSI'}));
const intake = {id:'intake-1',code:'K01-2027',name:'Thực tập K01-2027',start_date:'2026-12-01',end_date:'2027-03-31',program_version_id:'ver-1',status:'Đang diễn ra'};
const courses = [
  {id:'m1',code:'M01-TTS',name:'Module 1 – Nền tảng SSI',status:'Đang mở'},
  {id:'m2',code:'M02-TTS',name:'Module 2 – Phân tích đầu tư',status:'Đang mở'},
  {id:'m0',code:'M00-TTS',name:'Hội nhập SSI',status:'Đã đóng'}
].map(c=>({...c,intake_id:intake.id,start_date:'2026-12-01',end_date:'2027-03-31',created_at:iso,description:'Chương trình thực tập SSI',pass_score:70,completion_criteria:{minMaterialPercent:80,minAttendancePercent:85,requireChecklistApproved:true},roadmap:[]}));
const learnerIds=['learner-1','learner-2'];
const enrollments=courses.flatMap(c=>learnerIds.map(user_id=>({course_id:c.id,user_id,status:'active'})));
const memberships=learnerIds.map((user_id,i)=>({id:'membership-'+i,user_id,intake_id:intake.id,is_current:true,status:'Đang tham gia',revision:1,internship_start_date:'2026-12-01',training_start_date:'2026-12-01',roadmap_start_date:'2026-12-01',end_date:'2027-03-31'}));
const materials=courses.flatMap(c=>Array.from({length:4},(_,i)=>({id:c.id+'-material-'+i,course_id:c.id,title:['Định hướng SSI','Kiến thức thị trường','Kỹ năng phân tích','Thực hành tổng hợp'][i],group_key:'hoc_lieu',material_type:'Tài liệu PDF',sort_order:i,duration_label:'20 phút',updated_at:iso,content_markdown:'Tài liệu minh họa QA'})));
const quiz={id:'quiz-1',course_id:'m1',title:'Bài kiểm tra V4',description:'Kiểm tra kiến thức nền tảng',due_at:new Date(Date.now()+86400000).toISOString(),opens_at:new Date(Date.now()-86400000).toISOString(),created_at:iso,duration_minutes:15,max_attempts:2,max_score:100,pass_threshold:70,weight:20,is_hidden_score:false,allow_review_answers:false,shuffle_questions:false};
const questions=[
 {id:'q1',quiz_id:quiz.id,question_type:'single_choice',prompt:'NIM là chỉ tiêu phản ánh điều gì?',options:['Biên lãi thuần','Tỷ lệ nợ xấu','Tỷ lệ thanh khoản'],points:50,sort_order:1},
 {id:'q2',quiz_id:quiz.id,question_type:'essay',prompt:'Giải thích vai trò quản trị rủi ro.',options:[],points:50,sort_order:2}
];
const health={ok:true,configured:true,missingVars:[],googleOAuthConfigured:false,storageBucket:'qa',serverVnNow:{date:today,time:'14:00',isoUtc:iso}};
const row=(id,name,code,kpi)=>({id,name,code,kpi,classification:kpi==null?null:'Đạt',period_label:'Tuần 2',status:kpi==null?'Thiếu dữ liệu':'Đạt',checklist_done:8,checklist_total:20,attendance_confirmed:3,attendance_pending:1,assignments_due:2,assignments_on_time:1,assignments_overdue:1,tasks_overdue:0,journals_pending:1,submissions_pending:1,quizzes_pending:0,schedules_pending:0,exceptions_pending:0});
const rows=[row('learner-1',profiles[0].full_name,profiles[0].code,null),row('learner-2',profiles[3].full_name,profiles[3].code,86)];
const paths={
 learner:['/hoc-vien/hieu-suat','/hoc-vien','/hoc-vien/khoa-hoc','/hoc-vien/cham-cong','/hoc-vien/lich-hoc','/hoc-vien/ket-qua','/hoc-vien/ho-tro'],
 admin:['/quan-tri/hieu-suat','/quan-tri','/quan-tri/khoa-hoc','/quan-tri/nhan-su','/quan-tri/lich-hoc','/quan-tri/cham-cong','/quan-tri/duyet','/quan-tri/chuong-trinh','/quan-tri/bao-cao','/quan-tri/cau-hinh']
};
const browser=await chromium.launch({ channel:'chrome',headless:true });
const results=[], faults=[], unknown=[], geometry=[];
try {
 for(const role of ['learner','admin']){
  const who=profiles.find(p=>p.role===role);
  const me={id:who.id,code:who.code,username:who.username,fullName:who.full_name,displayEmail:who.display_email,role,accountStatus:'active',mustChangePassword:false,department:who.department,assignedIntakeIds:[]};
  let attempt=null, answers=[], count=0, revision=0;
  const supportTickets=[
    {id:'HT-0024',user_id:'learner-1',category:'Chấm công & Lịch học',subject:'Xác nhận ngày công 15/12',message:'Nhờ bộ phận đào tạo kiểm tra trạng thái chấm công.',created_at:'2026-12-16T07:00:00Z',status:'Đã tiếp nhận'},
    {id:'HT-0017',user_id:'learner-1',category:'Nhật ký KPI & Mentor',subject:'Hướng dẫn nộp nhật ký KPI',message:'Đã nhận được hướng dẫn nộp nhật ký theo tuần.',created_at:'2026-12-10T07:00:00Z',status:'Đã đóng'}
  ];
  const events=new Map();
  const eventIds=[];
  let firstExitResponseLost=false;
  const workspace=()=>({
   currentUser:me, backendStatus:health, serverVnNow:health.serverVnNow, syncToken:'qa-'+role+'-'+revision,
   users:role==='learner'?profiles.filter(p=>['learner-1','mentor-1'].includes(p.id)):profiles,
   intakes:[intake],intakeMentors:[{intake_id:intake.id,mentor_id:'mentor-1'}],memberships:role==='learner'?memberships.slice(0,1):memberships,
   programVersions:[{id:'ver-1',program_id:'program-1',version_code:'V1',title:'Chương trình thực tập SSI',effective_from:'2026-12-01',status:'Đang áp dụng',created_by:'admin-1',created_at:iso}],
   courses,enrollments:role==='learner'?enrollments.filter(e=>e.user_id===me.id):enrollments,materials,
   materialProgress:materials.slice(0,3).map(m=>({material_id:m.id,user_id:'learner-1'})),
   quizzes:[quiz],questions,answerKeys:role==='admin'?[{question_id:'q1',correct_indices:[0]}]:[],
   attempts:attempt?[attempt]:[],answers:role==='learner'&&attempt?.status!=='Đang làm'?[]:answers,quizFullscreenStates:attempt?[{attempt_id:attempt.id,exit_count:count}]:[],
   assignments:[{id:'assignment-1',course_id:'m1',title:'Phân tích thị trường',description:'Bài tập thực hành',due_at:'2026-12-25T13:00:00Z',created_at:iso,max_score:100,weight:20,allow_late:true}],
   trainingSessions:[{id:'session-1',course_id:'m1',intake_id:intake.id,title:'Kinh tế vĩ mô',session_order:1,scheduled_start:'2026-12-23T02:00:00Z',scheduled_end:'2026-12-23T04:00:00Z',location_or_link:'Phòng đào tạo SSI',instructor_id:'mentor-1',revision:1,event_kind:'training'}],
   weeklyJournals:[{id:'j1',membership_id:'membership-0',course_id:'m1',learner_id:'learner-1',period_code:'2026-W51',period_label:'Tuần 2',due_at:'2026-12-25T13:00:00Z',status:'Nháp',revision:1,work_summary:'',results_summary:'',blockers_summary:'',next_plan:''}],
   notifications:[{id:'n1',target_space:role,title:'Buổi học sắp tới',detail:'Kinh tế vĩ mô · 23/12',created_at:iso}],
   supportTickets:role==='learner'?supportTickets.filter(t=>t.user_id===me.id):supportTickets,
  });
  const perf=q=>{
    const selected=role==='learner'?rows.slice(0,1):rows;
    const r=selected[0];
    return {asOf:iso,trackingSince:'2026-12-01',from:q.get('from')||'2026-12-01',to:q.get('to')||today,role,scopeModel:'QA',
     summary:{learners:selected.length,published:selected.filter(x=>x.kpi!==null).length,kpiAverage:role==='admin'?86:null,overdue:1,pending:1},
     statuses:[{status:'Đạt',count:role==='admin'?1:0},{status:'Thiếu dữ liệu',count:1}],
     trend:[{period_code:'W50',label:'Tuần 1',due:'2026-12-13',count:0,value:null},{period_code:'W51',label:'Tuần 2',due:'2026-12-20',count:role==='admin'?1:0,value:role==='admin'?86:null}],
     rows:selected,total:selected.length,page:1,pageSize:20,mentors:[],mentorTotal:0,mentorSummary:{count:0,assigned:0,due:0,onTime:0,approved:0,pending:0,overdue:0,reviews:0,meetings:0},
     intakes:[{id:intake.id,code:intake.code,name:intake.name}],courses:courses.map(({id,code,name})=>({id,code,name})),
     detail:role==='learner'||q.get('learnerId')?{learner:r,kpi:null,kpiSource:null,period:'Tuần 2',courseId:'m1',courseName:courses[0].name,journals:[{id:'j1',course_id:'m1',period_label:'Tuần 2',due_at:'2026-12-25T13:00:00Z',status:'Nháp',kpi_published:false,published_summary:null}],assignments:[],todo:[{id:'assignment-1',course_id:'m1',title:'Phân tích thị trường',due_at:'2026-12-25T13:00:00Z',kind:'assignment'}],feedback:[],quizzes:[]}:null
    };
  };
  const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true,serviceWorkers:'block'});
  if(refuseFullscreen)await context.addInitScript(()=>{Element.prototype.requestFullscreen=()=>Promise.reject(new DOMException('Unavailable','NotAllowedError'))});
  await context.addCookies([{name:'ssi_csrf',value:'qa-only',url:BASE}]);
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==BASE){await route.abort();return;}
   if(!u.pathname.startsWith('/api/')){await route.continue();return;}
   const path=u.pathname, method=route.request().method(), data=route.request().postDataJSON()||{};
   let body,status=200;
   if(path==='/api/auth/me')body={user:me};
   else if(path==='/api/health')body=health;
   else if(path==='/api/workspace')body=workspace();
   else if(path==='/api/workspace/updates')body={changed:false,syncToken:'qa-'+role+'-'+revision,serverVnNow:health.serverVnNow};
   else if(path==='/api/time')body={serverUtcIso:isoNow()};
   else if(path==='/api/performance')body=perf(u.searchParams);
   else if(path==='/api/reports/summary')body={intakes:[intake],summaryRows:[{intakeId:intake.id,intakeCode:intake.code,intakeName:intake.name,intakeStatus:intake.status,activeLearners:2,totalLearners:2,attendanceConfirmedOnTime:3,attendanceConfirmedLate:1,avgPublishedKpiPercent:86}],asOf:iso,historical:false,limitations:''};
   else if(path==='/api/admin/operations')body={readiness:{ok:true},metrics:{databaseBytes:10240,storageBytes:0,storageObjects:0,cron:null},api:{failures:0,lastFailureAt:null,scope:'QA'}};
   else if(/^\/api\/practice\/courses\/[^/]+\/supplemental-checklist$/.test(path)&&method==='GET')body={items:[],rules:[]};
   else if(path.startsWith('/api/reports/support-tickets/')&&method==='GET'){
     const ticket=supportTickets.find(t=>t.id===path.split('/').at(-1)&&(role==='admin'||t.user_id===me.id));
     if(ticket)body={ticket:{...ticket,revision:1},events:[]};else{status=404;body={error:'NOT_FOUND',message:'Không tìm thấy yêu cầu.'};}
   }
   else if(role==='learner'&&path==='/api/reports/support-tickets'&&method==='POST'){
     const category=String(data.category||'').trim(),subject=String(data.subject||'').trim(),message=String(data.message||'').trim();
     if(category.length<2||category.length>80||subject.length<3||subject.length>160||message.length<5||message.length>3000){
       status=400;body={error:'VALIDATION_ERROR',message:'Vui lòng nhập tiêu đề và mô tả hỗ trợ.'};
     }else{
       const ticket={id:randomUUID(),user_id:me.id,category,subject,message,created_at:isoNow(),status:'Đã tiếp nhận'};
       supportTickets.unshift(ticket);revision++;status=201;body={ticket};
     }
   }
   else if(role==='learner'&&path==='/api/quizzes/quiz-1/start'&&method==='POST'){
    attempt={id:'attempt-1',quiz_id:quiz.id,learner_id:me.id,attempt_number:1,status:'Đang làm',started_at:isoNow(),expires_at:new Date(Date.now()+900000).toISOString(),total_score:null};
    answers=[];count=0;revision++;body={attempt,answers};
   }else if(role==='learner'&&path==='/api/quiz-attempts/attempt-1/answer'&&method==='POST'){
    const prev=answers.find(a=>a.question_id===data.questionId), answer={id:prev?.id||randomUUID(),attempt_id:'attempt-1',question_id:data.questionId,selected_indices:data.selectedIndices||[],essay_text:data.essayText||'',revision:(prev?.revision||0)+1};
    answers=answers.filter(a=>a.question_id!==data.questionId).concat(answer);revision++;body={answer};
   }else if(role==='learner'&&path==='/api/quiz-attempts/attempt-1/fullscreen-exit'&&method==='POST'){
    eventIds.push(data.eventId);
    if(!events.has(data.eventId)){
      count++;if(count>=4){attempt.status='Đã nộp';attempt.submitted_at=isoNow();}revision++;
      events.set(data.eventId,{exitCount:count,needsReview:count>=4,status:attempt.status,submittedAt:attempt.submitted_at||null});
    }
    body=events.get(data.eventId);
    if(stage==='after'&&!firstExitResponseLost){firstExitResponseLost=true;await route.abort('connectionreset');return;}
   }else if(role==='learner'&&path==='/api/quiz-attempts/attempt-1/submit'&&method==='POST'){
    attempt.status='Đã nộp';attempt.submitted_at=isoNow();revision++;body={attempt};
   }else{unknown.push({role,path,method});status=404;body={error:'QA_UNIMPLEMENTED',message:'Endpoint not mocked by isolated QA'};}
   await route.fulfill({status,contentType:'application/json',headers:{'x-server-time':isoNow()},body:JSON.stringify(body)});
  });
  const page=await context.newPage();
  page.on('pageerror',e=>faults.push(role+': '+e.message));
  for(const path of paths[role]){
   await page.setViewportSize({width:1440,height:1000});
   await page.goto(BASE+path);
   await page.locator('.ssi-v4 .ssi-main h1').first().waitFor({timeout:15000});
   await page.waitForTimeout(400);
   const links=await page.locator('#ssi-primary-sidebar nav a').evaluateAll(a=>a.map(x=>x.getAttribute('href')));
   assert.deepEqual(links,paths[role],role+' routes');
   assert.equal(await page.locator('#ssi-primary-sidebar nav a[aria-current="page"]').getAttribute('href'),path);
   const title=(await page.locator('.ssi-main h1').first().textContent()).trim();
   const slug=path.split('/').filter(Boolean).join('-');
   for(const width of [1440,768,390]){
    await page.setViewportSize({width,height:1000});await page.waitForTimeout(160);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    results.push({role,path,title,width,overflow});
    if(width!==768)await page.screenshot({path:dir+'/'+slug+'-'+width+'.png'});
    if(width===1440)geometry.push({role,path,...await page.evaluate(()=>{const box=e=>{if(!e)return null;const r=e.getBoundingClientRect(),c=getComputedStyle(e);return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),font:c.fontSize,radius:c.borderRadius,margin:c.margin,gap:c.gap}};const main=document.querySelector('.ssi-main');const root=main.firstElementChild;return {title:box(main.querySelector('h1')),sidebar:box(document.querySelector('#ssi-primary-sidebar')),main:box(main),panels:[...root.children].filter(e=>e.getBoundingClientRect().height>0).slice(0,9).map(e=>({text:(e.innerText||'').slice(0,40),...box(e)}))}})});
   }
  }
  // Capture course detail (admin and learner). Existing route navigation remains intact.
  await page.setViewportSize({width:1440,height:1000});
  if(stage==='after'){
    await page.keyboard.press('Control+k');
    const searchDialog = page.getByRole('dialog', {name:'Tìm kiếm toàn hệ thống'});
    for (const name of ['Chức năng', 'Khóa học', 'Bài tập & kiểm tra', 'Nhật ký', 'Lịch học', 'Học liệu']) {
      await searchDialog.getByRole('region', {name, exact:true}).waitFor();
    }
    const canScroll = await searchDialog.locator('.ss-list').evaluate(el =>
      getComputedStyle(el).scrollbarWidth === 'none' && el.scrollHeight > el.clientHeight);
    if (!canScroll) throw new Error('Expected scrollable search results with a hidden scrollbar');
    await searchDialog.getByRole('searchbox').fill('M01');
    await searchDialog.getByRole('button', {name:/Nền tảng SSI/}).first().waitFor();
    await page.keyboard.press('Escape');
    await searchDialog.waitFor({state:'hidden'});
    results.push({role,shared:'Ctrl+K search and search result'});
  }

  if(stage==='after'){
    if(role==='learner'){
      await page.goto(BASE+'/hoc-vien/hieu-suat');
      await page.locator('.v4-export-menu summary').click();
      assert(await page.getByRole('button',{name:'CSV trang này'}).isVisible());
      await page.locator('.v4-export-menu summary').click();
      const activityFilter=page.getByRole('group',{name:'Lọc hoạt động học tập'});
      await activityFilter.getByRole('button',{name:/^Phản hồi/}).click();
      assert.equal(await activityFilter.getByRole('button',{name:/^Phản hồi/}).getAttribute('aria-pressed'),'true');
      await page.getByText('Không có hoạt động phù hợp bộ lọc.').waitFor();
      await activityFilter.getByRole('button',{name:/^Cần hoàn thành/}).click();
      assert.equal(await activityFilter.getByRole('button',{name:/^Cần hoàn thành/}).getAttribute('aria-pressed'),'true');
      await page.getByRole('region',{name:'Bảng hoạt động học tập'}).getByText('Phân tích thị trường',{exact:true}).waitFor();
      results.push({role,performance:'export menu and activity filters'});
      await page.goto(BASE+'/hoc-vien/ket-qua');
      await page.getByRole('heading',{name:'KPI thực hành',exact:true}).waitFor();
      await page.getByRole('combobox',{name:'Lọc bảng điểm theo khóa'}).selectOption('m1');
      assert.equal(await page.getByRole('combobox',{name:'Lọc bảng điểm theo khóa'}).inputValue(),'m1');
      const download=page.waitForEvent('download');await page.getByRole('button',{name:'Xuất bảng điểm'}).click();assert.equal((await download).suggestedFilename(),'SSI-Bang-diem.csv');
      results.push({role,results:'grade filter, safe export, KPI section'});
      await page.goto(BASE+'/hoc-vien/ho-tro');
      await page.getByRole('heading',{name:'Trung tâm hỗ trợ'}).waitFor();
      assert.equal(await page.locator('.v4-support-faq[open]').count(),6);
      assert((await page.locator('.v4-support-ticket').first().innerText()).includes('16/12/2026'));
      assert((await page.locator('.v4-support-ticket').nth(1).innerText()).includes('10/12/2026'));
      const firstFaq=page.locator('.v4-support-faq').first();
      await firstFaq.locator('summary').click(); assert.equal(await firstFaq.getAttribute('open'),null);
      await firstFaq.locator('summary').click(); assert.notEqual(await firstFaq.getAttribute('open'),null);
      await page.getByLabel('Chủ đề hỗ trợ').getByRole('button',{name:'Tài khoản',exact:true}).click();
      assert.equal(await page.locator('.v4-support-faq').filter({hasText:'đăng nhập Google Workspace'}).count(),1);
      await page.getByRole('button',{name:'Tất cả',exact:true}).first().click();
      await page.getByRole('searchbox',{name:'Tìm câu hỏi hỗ trợ'}).fill('hạn nộp');
      assert.equal(await page.locator('.v4-support-faq').count(),1);
      await page.getByRole('searchbox',{name:'Tìm câu hỏi hỗ trợ'}).clear();
      const filter=page.getByRole('group',{name:'Lọc yêu cầu hỗ trợ'});
      await filter.getByRole('button',{name:'Đã giải quyết',exact:true}).click();
      assert.equal(await page.locator('.v4-support-ticket').count(),1);
      await page.getByRole('button',{name:/Hướng dẫn nộp nhật ký KPI/}).click();
      await page.getByRole('dialog',{name:'Chi tiết yêu cầu hỗ trợ'}).waitFor();
      assert(await page.getByRole('dialog').getByText('HT-0017',{exact:false}).isVisible());
      await page.keyboard.press('Escape');
      await filter.getByRole('button',{name:'Đang mở',exact:true}).click();
      assert.equal(await page.locator('.v4-support-ticket').count(),1);
      await filter.getByRole('button',{name:'Tất cả',exact:true}).click();
      await page.getByRole('button',{name:'Tạo yêu cầu',exact:true}).click();
      await page.getByRole('dialog',{name:'Gửi yêu cầu hỗ trợ'}).waitFor();
      await page.getByLabel('Tiêu đề').fill('QA kiểm tra hỗ trợ');
      await page.getByLabel('Nội dung chi tiết').fill('Kiểm tra gửi yêu cầu giả lập.');
      await page.getByRole('dialog').getByRole('button',{name:'Gửi yêu cầu hỗ trợ'}).click();
      await page.getByRole('button',{name:/QA kiểm tra hỗ trợ/}).waitFor();
      assert.equal(await page.locator('.v4-support-ticket').count(),3);
      results.push({role,support:'six expanded FAQs, collapse, category, search, both ticket statuses, details and mock submit'});
      await page.goto(BASE+'/hoc-vien/lich-hoc');
      const views=page.getByRole('group',{name:'Chế độ lịch'});
      for(const label of ['Tuần','Danh sách','Tháng']){await views.getByRole('button',{name:label,exact:true}).click();assert.equal(await views.getByRole('button',{name:label,exact:true}).getAttribute('aria-pressed'),'true');}
      assert.equal(await page.locator('[data-calendar-panel]').count(),2);
      results.push({role,calendar:'three calendar layouts and day/upcoming panels'});
      await page.goto(BASE+'/hoc-vien/cham-cong');await page.getByRole('heading',{name:'Lịch làm việc tuần này'}).waitFor();
      assert.equal(await page.locator('.v4-week > div').count(),7);
      results.push({role,attendance:'server-derived seven day schedule'});
    }else{
      await page.goto(BASE+'/quan-tri/cham-cong');
      const nav=page.getByRole('group',{name:'Phân mục bảng công'});
      for(const label of ['Lịch đi làm','Ngoại lệ','Bảng công']){await nav.getByRole('button',{name:label,exact:true}).click();assert.equal(await nav.getByRole('button',{name:label,exact:true}).getAttribute('aria-pressed'),'true');}
      for(const label of ['Chờ xác nhận','Lưu trữ','Bảng công']){await nav.getByRole('button',{name:label,exact:true}).click();assert.equal(await nav.getByRole('button',{name:label,exact:true}).getAttribute('aria-pressed'),'true');}
      results.push({role,attendance:'five attendance tabs'});
      await page.goto(BASE+'/quan-tri/nhan-su');await page.getByRole('heading',{name:'Danh sách nhân sự'}).waitFor();assert.equal(await page.locator('.v4-strict-metric').count(),4);
      await page.getByRole('combobox',{name:'Trạng thái tài khoản học viên'}).selectOption('locked');await page.getByText('Không có thực tập sinh phù hợp').waitFor();
      await page.getByRole('button',{name:'Đặt lại',exact:true}).click();
      await page.getByRole('button',{name:/^Thao tác /}).first().click();
      await page.getByRole('dialog').getByRole('button',{name:'4 mốc & Đợt'}).click();
      await page.getByRole('dialog',{name:/4 mốc thực tập/}).waitFor();
      await page.keyboard.press('Escape');
      results.push({role,people:'metrics, status filter, reset, compact actions retain lifecycle modal'});
      await page.goto(BASE+'/quan-tri/chuong-trinh');await page.getByRole('button',{name:'So sánh phiên bản'}).click();await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');
      await page.getByRole('heading',{name:'Lộ trình chương trình'}).waitFor();
      results.push({role,program:'version comparison, roadmap'});
      await page.goto(BASE+'/quan-tri/bao-cao');await page.getByRole('heading',{name:'KPI công bố theo đợt'}).waitFor();assert.equal(await page.locator('.v4-strict-metric').count(),4);
      results.push({role,reports:'metrics, cohort KPI visualization'});
      await page.goto(BASE+'/quan-tri/duyet');await page.getByRole('group',{name:'Trạng thái hồ sơ'}).waitFor();await page.getByRole('button',{name:'Tất cả',exact:true}).click();assert(await page.locator('.v4-strict-split').isVisible());
      results.push({role,approvals:'split list and details'});
      await page.goto(BASE+'/quan-tri/cau-hinh');
      const settings=page.getByRole('group',{name:'Phân mục cấu hình'});
      for(const label of ['Trạng thái hệ thống','Phân quyền','Nhắc hạn','Nhật ký Audit','Cấu hình đào tạo']){await settings.getByRole('button',{name:label,exact:true}).click();assert.equal(await settings.getByRole('button',{name:label,exact:true}).getAttribute('aria-pressed'),'true');}
      results.push({role,settings:'five settings tabs'});
      await page.goto(BASE+'/quan-tri/khoa-hoc');
      const menu=page.locator('.v4-course-action-menu').first();await menu.locator('summary').click();
      await menu.getByRole('button',{name:'Sửa',exact:true}).click();await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');
      results.push({role,courses:'row action disclosure opens existing edit dialog'});
    }
  }
  if(role==='learner'){
   await page.goto(BASE+'/hoc-vien/khoa-hoc/m1'); await page.getByRole('tab',{name:'Kỳ kiểm tra',exact:true}).click();
   await page.screenshot({path:dir+'/learner-exams.png'});
   await page.getByRole('button',{name:'Mở bài kiểm tra',exact:true}).click();
   const room=page.locator('.ssi-exam-room');
   await room.waitFor();await page.screenshot({path:dir+'/learner-exam-intro.png'});
   if(stage==='after'){
     await page.setViewportSize({width:390,height:844});
     results.push({role,exam:'mobile intro',width:390,overflow:await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)});
     await page.setViewportSize({width:1440,height:1000});
   }
   assert(await room.getByRole('button',{name:/Bắt đầu làm bài/}).isDisabled());
   await room.getByRole('checkbox',{name:/Tôi đã đọc/}).check();
   await room.getByRole('button',{name:/Bắt đầu làm bài/}).click();
   await room.getByRole('radio').first().waitFor();
   await room.getByRole('radio').first().check();
   await page.waitForTimeout(600);await page.screenshot({path:dir+'/learner-exam-room.png'});
   if(stage==='after'){
    assert.equal(await room.locator('[data-quiz-answer]').count(),1);
    await room.getByRole('button',{name:'Câu tiếp →',exact:true}).click();
    await room.getByRole('textbox',{name:'Câu trả lời tự luận 2'}).fill('Bài tự luận QA');
    await page.waitForTimeout(500);
    await room.getByRole('button',{name:'Đánh dấu câu 2',exact:true}).click();
    await room.getByRole('button',{name:/Đến câu 1/}).click();
    assert(await room.getByRole('radio').first().isChecked());
    await room.getByRole('button',{name:'Xóa trả lời',exact:true}).click();
    assert.equal(await room.getByRole('radio').first().isChecked(),false);
    await room.getByRole('radio').first().check();
    await page.waitForTimeout(500);
    await room.getByRole('button',{name:'Nộp bài kiểm tra',exact:true}).click();
    await room.getByRole('heading',{name:'Rà soát bài làm'}).waitFor();
    await page.screenshot({path:dir+'/learner-exam-review.png'});
    await room.getByRole('button',{name:'Quay lại làm bài'}).click();
    assert.equal(await room.locator('[data-quiz-answer]').count(),1);
    results.push({role,exam:'one-question navigation, mark, clear, review, persisted answers'});
   }
   if(await page.evaluate(()=>Boolean(document.fullscreenElement))){
    for(let i=1;i<=4;i++){
     await page.evaluate(()=>document.exitFullscreen());
     if(i===1&&stage==='after'){
       await room.getByRole('button',{name:'Đồng bộ lại',exact:true}).waitFor();
       await room.getByRole('button',{name:'Đồng bộ lại',exact:true}).click();
     }
     if(i<4){await room.getByRole('heading',{name:'Cảnh báo '+i+'/3',exact:true}).waitFor(); await page.screenshot({path:dir+'/learner-exam-warning-'+i+'.png'});await room.getByRole('button',{name:'Bật lại toàn màn hình',exact:true}).click();await page.waitForTimeout(250);}
    }
    await room.getByRole('heading',{name:'Biên nhận bài kiểm tra'}).waitFor();
    assert.equal(count,4);
    if(stage==='after'){assert.equal(eventIds.length,5);assert.equal(eventIds[0],eventIds[1]);assert.equal(new Set(eventIds).size,4);}
    assert.match(page.url(),/\/luot\/[^/]+\/bien-nhan$/);
    results.push({role,exam:'native fullscreen 3 warnings, fourth exit, receipt (mock server)',count});
   }else{
    await room.getByRole('button',{name:'Nộp bài kiểm tra',exact:true}).click();
    await room.getByRole('button',{name:'Xác nhận nộp bài',exact:true}).click();
    await room.getByRole('heading',{name:'Biên nhận bài kiểm tra'}).waitFor();
    assert.equal(count,0);
    results.push({role,exam:'fullscreen unavailable in test browser; manual review and receipt'});
   }
   await page.screenshot({path:dir+'/learner-exam-receipt.png'});
   if(stage==='after'){
    assert.equal(await room.locator('.ssi-v4-exam-receipt-metrics div').first().innerText(),'Số câu hỏi\n2');
    await page.reload();await room.getByRole('heading',{name:'Biên nhận bài kiểm tra'}).waitFor();
    assert.equal(await room.locator('.ssi-v4-exam-receipt-metrics div').first().innerText(),'Số câu hỏi\n2');
    results.push({role,exam:'receipt reload persists server snapshot'});
   }
  }else if(stage==='after'){
    await page.goto(BASE+'/quan-tri/khoa-hoc');
    const directory=page.getByRole('group',{name:'Danh mục khóa học và đợt'});
    await directory.getByRole('button',{name:/Đợt thực tập/}).click();
    await page.getByText(intake.name,{exact:true}).waitFor();
    await directory.getByRole('button',{name:/Kho lưu trữ/}).click();
    await page.getByText('Chưa có mục nào.').waitFor();
    await directory.getByRole('button',{name:/Thùng rác/}).click();
    await page.getByText('Chưa có mục nào.').waitFor();
    await directory.getByRole('button',{name:/Khóa học/}).click();
    await page.getByLabel('Lọc khóa học theo trạng thái').selectOption('Đã đóng');
    assert.equal(await page.locator('.ssi-course-table tbody tr').count(),1);
    await page.getByRole('button',{name:'Đặt lại',exact:true}).click();
    assert.equal(await page.locator('.ssi-course-table tbody tr').count(),3);
    await page.getByRole('button',{name:'Tạo khóa học mới',exact:true}).click();
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
    results.push({role,course:'four directory views, status filter, reset, existing creation dialog'});
    await page.goto(BASE+'/quan-tri/khoa-hoc/m1');
    await page.getByRole('tab',{name:'Kỳ kiểm tra',exact:true}).click();
    await page.getByRole('button',{name:'Xem thử đề kiểm tra',exact:true}).click();
    const room=page.locator('.ssi-exam-room');
    await room.waitFor();
    await page.locator('.ssi-topbar').waitFor({state:'hidden'});
    await room.getByRole('radio').first().check();
    await room.getByRole('button',{name:'Câu tiếp →',exact:true}).click();
    await room.getByRole('textbox',{name:'Câu trả lời tự luận 2'}).fill('Chỉ xem thử');
    await page.screenshot({path:dir+'/admin-exam-preview.png'});
    await page.setViewportSize({width:390,height:844});
    results.push({role,exam:'mobile staff preview',width:390,overflow:await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)});
    await room.getByRole('button',{name:/Đến câu 1/}).click();
    assert(await room.getByRole('radio').first().isChecked());
    await page.setViewportSize({width:1440,height:1000});
    assert.equal(attempt,null,'staff preview must not create attempt');
    await room.getByRole('button',{name:'Đóng xem thử',exact:true}).click();
    await room.waitFor({state:'hidden'});
    results.push({role,exam:'staff preview uses focused room and does not create attempt'});
  }
  await context.close();
 }
}finally{
 await browser.close();
 await writeFile(dir+'/geometry.json',JSON.stringify(geometry,null,2));
 await writeFile(dir+'/results.json',JSON.stringify({results,faults,unknown},null,2));
 console.log(JSON.stringify({checks:results.length,overflows:results.filter(r=>r.overflow>1),faults,unknown},null,2));
}
assert.equal(faults.length,0,'Browser runtime errors');
assert.equal(results.filter(r=>r.overflow>1).length,0,'Page overflow');
assert.equal(unknown.length,0,'Unexpected API requests in isolated UI QA');
