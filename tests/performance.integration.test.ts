import{test}from'node:test';import assert from'node:assert/strict';import{randomUUID}from'node:crypto';
import{createFixture,api,row,rootDb}from'./helpers/qa.ts';import{getVnNow,computeRoadmapWeekInfo}from'../shared/time.ts';import type{PerformanceReport}from'../shared/performance.ts';import{performanceCsv}from'../shared/performanceCsv.ts';
const dates=()=>{const d=getVnNow().date;return{from:d,to:d}};
const query=(extra:Record<string,unknown>={})=>'/performance?'+new URLSearchParams({...dates(),...Object.fromEntries(Object.entries(extra).map(([k,v])=>[k,String(v)]))});
async function report(user:Parameters<typeof api>[0],extra:Record<string,unknown>={}){const r=await api(user,query(extra)),b=await r.json();assert.equal(r.status,200,JSON.stringify(b));assert.equal(r.headers.get('cache-control'),'no-store');return b as PerformanceReport}
test('performance scope, paging, ID guards and direct RPC revoke use current assignment',async()=>{
 const f=await createFixture(),other=await createFixture();try{
 const admin=await report(f.admin,{intakeId:f.intakeId,pageSize:1});assert.equal(admin.total,2);assert.equal(admin.rows.length,1);assert.equal(admin.summary.learners,2);assert.equal(admin.summary.kpiAverage,null);
 const second=await report(f.admin,{intakeId:f.intakeId,pageSize:1,page:2});assert.notEqual(admin.rows[0].id,second.rows[0].id);
 const mentor=await report(f.mentor);assert.deepEqual(new Set(mentor.rows.map(p=>p.id)),new Set([f.learner.id,f.peer.id]));assert(!JSON.stringify(mentor).includes(other.learner.id));assert.equal(mentor.mentors.length,0);
 assert.equal((await api(f.mentor,query({intakeId:other.intakeId}))).status,403);
 assert.equal((await api(f.mentor,query({learnerId:other.learner.id}))).status,403);
 assert.equal((await api(f.mentor,query({mentorId:f.mentor.id}))).status,403);
 assert.equal((await api(f.learner,query({learnerId:f.peer.id}))).status,403);
 const self=await report(f.learner);assert.equal(self.rows.length,1);assert.equal(self.detail?.learner.id,f.learner.id);assert.equal(self.mentors.length,0);
 assert.equal((await api(f.manager,query())).status,403);
 const csv=performanceCsv(mentor,{...dates()});assert(!csv.includes(other.learner.username));assert(csv.includes(f.learner.username));
 await row(rootDb.from('intake_mentors').update({is_active:false,revoked_at:new Date().toISOString()}).eq('intake_id',f.intakeId).eq('mentor_id',f.mentor.id).select());
 assert.equal((await report(f.mentor)).total,0);assert((await f.mentor.db.rpc('rpc_performance_dashboard',{p_from:dates().from,p_to:dates().to,p_intake:f.intakeId})).error);
 }finally{await other.cleanup();await f.cleanup()}
});
test('published KPI keeps observed zero, unpublished gaps, latest source and exact filtered counts',async()=>{
 const f=await createFixture();try{
 const d=dates().from,periodCode=computeRoadmapWeekInfo(d,d).calendarWeekCode;
 const created=await api(f.admin,'/practice/journals','POST',{courseId:f.courseId,learnerId:f.learner.id,periodCode,periodLabel:'Tuần kiểm thử',roadmapPhase:'GĐ 1'});const j=await created.json();assert.equal(created.status,201,JSON.stringify(j));
 // Local-only snapshot fixture with real QA-owned journal. Zero is an observed score.
 await row(rootDb.from('kpi_snapshots').insert({journal_id:j.journal.id,program_version_id:f.versionId,learner_id:f.learner.id,period_code:periodCode,overall_percent:0,classification:'Cần hỗ trợ',breakdown:{overallPercent:0,classification:'Cần hỗ trợ',metrics:[],missingKeys:[]},published:true}).select());
 const r=await report(f.admin,{intakeId:f.intakeId});assert.equal(r.summary.published,1);assert.equal(r.summary.kpiAverage,0);assert.equal(r.rows.find(x=>x.id===f.learner.id)?.kpi,0);assert.equal(r.rows.find(x=>x.id===f.peer.id)?.kpi,null);
 const filtered=await report(f.admin,{intakeId:f.intakeId,status:'Cần hỗ trợ'});assert.equal(filtered.total,1);assert.equal(filtered.summary.learners,1);assert.equal(filtered.rows[0].id,f.learner.id);
 const self=await report(f.learner);assert.equal(self.detail?.kpiSource,j.journal.id);assert.equal(self.detail?.kpi?.overallPercent,0);
 await row(rootDb.from('kpi_snapshots').update({published:false,superseded_at:new Date().toISOString()}).eq('journal_id',j.journal.id).select());
 assert.equal((await report(f.learner)).detail?.kpi,null);
 }finally{await f.cleanup()}
});
test('mentor reporting separates pending admin from overdue, excludes future denominator and deduplicates review events',async()=>{
 const f=await createFixture();try{
 const near=new Date(Date.now()+30000).toISOString();
 const made=await api(f.admin,'/practice/mentoring/mentor-work','POST',{courseId:f.courseId,mentorId:f.mentor.id,title:'QA kiểm tra hiệu suất',dueAt:near});const b=await made.json();assert.equal(made.status,201,JSON.stringify(b));
 assert.equal((await api(f.mentor,`/practice/mentoring/mentor-work/${b.task.id}/report`,'POST',{evidenceText:'Đã hoàn thành QA'})).status,200);
 let r=await report(f.admin,{intakeId:f.intakeId}),m=r.mentors.find(x=>x.id===f.mentor.id)!;assert.equal(m.pending,1);assert.equal(m.approved,0);assert.equal(m.overdue,0);assert.equal(m.due,0);assert.equal(m.reported_on_time,0);
 const approved=await api(f.admin,`/practice/mentoring/mentor-work/${b.task.id}/review`,'POST',{status:'Đã duyệt',reviewNote:'Đã đối chiếu'});assert.equal(approved.status,200,JSON.stringify(await approved.clone().json()));
 assert.equal((await api(f.admin,`/practice/mentoring/mentor-work/${b.task.id}/review`,'POST',{status:'Đã duyệt',reviewNote:'Đã đối chiếu'})).status,409);
 const events=await row(rootDb.from('performance_events').select('actor_id,action').eq('entity_id',b.task.id));assert.equal(events.filter(e=>e.action==='report').length,1);assert.equal(events.filter(e=>e.action==='review').length,1);
 assert.equal((await f.mentor.db.from('performance_events').select('id')).data?.length,0);
 assert((await f.mentor.db.from('performance_events').insert({actor_id:f.mentor.id,intake_id:f.intakeId,entity_table:'mentor_work_tasks',entity_id:randomUUID(),event_key:'fake',action:'review'})).error);
 r=await report(f.admin,{intakeId:f.intakeId});m=r.mentors.find(x=>x.id===f.mentor.id)!;assert.equal(m.approved,1);assert.equal(m.pending,0);
 // Local fixture simulates a completed past deadline without sleeping or changing clock.
 await row(rootDb.from('mentor_work_tasks').update({due_at:new Date(Date.now()-60000).toISOString(),submitted_at:new Date(Date.now()-120000).toISOString()}).eq('id',b.task.id).select());
 m=(await report(f.admin,{intakeId:f.intakeId})).mentors.find(x=>x.id===f.mentor.id)!;
 assert.equal(m.due,1);assert.equal(m.reported_on_time,1);assert.equal(m.overdue,0);
 }finally{await f.cleanup()}
});
test('dashboard rejects malformed periods and gates locked/password-required principals without widening raw grade grants',async()=>{
 const f=await createFixture();try{
 assert.equal((await api(f.admin,query({from:'2027-02-31'}))).status,400);assert.equal((await api(f.admin,query({from:'2020-01-01'}))).status,400);
 assert((await f.learner.db.from('assignment_submissions').select('score')).error,'Raw scores stay protected; report uses existing masked RPC');
 await row(rootDb.from('profiles').update({must_change_password:true}).eq('id',f.learner.id).select());
 assert.equal((await api(f.learner,query())).status,403);assert((await f.learner.db.rpc('rpc_performance_dashboard',{p_from:dates().from,p_to:dates().to})).error);
 await row(rootDb.from('profiles').update({must_change_password:false,account_status:'locked'}).eq('id',f.learner.id).select());assert.equal((await api(f.learner,query())).status,403);
 }finally{await f.cleanup()}
});

test('current ISO week KPI stays visible before its deadline and pending quiz is explicit for all scoped roles',async()=>{
 const f=await createFixture();try{
 const d=dates().from,periodCode=computeRoadmapWeekInfo(d,d).calendarWeekCode;
 const made=await api(f.learner,'/practice/journals','POST',{courseId:f.courseId,periodCode,periodLabel:'QA kỳ hiện tại'});const {journal}=await made.json();assert.equal(made.status,201);
 await row(rootDb.from('weekly_journals').update({due_at:new Date(Date.now()+5*86400000).toISOString(),status:'Đã duyệt',kpi_published:true}).eq('id',journal.id).select());
 await row(rootDb.from('kpi_snapshots').insert({journal_id:journal.id,program_version_id:f.versionId,learner_id:f.learner.id,period_code:periodCode,overall_percent:78.89,classification:'Cần cải thiện',breakdown:{overallPercent:78.89,classification:'Cần cải thiện',metrics:[],missingKeys:[],demo:true},published:true}).select());
 const quiz:any=await row(rootDb.from('quizzes').insert({course_id:f.courseId,title:'QA tự luận chờ chấm',due_at:new Date(Date.now()+86400000).toISOString()}).select().single());
 await row(rootDb.from('quiz_attempts').insert({quiz_id:quiz.id,learner_id:f.learner.id,attempt_number:1,started_at:new Date().toISOString(),expires_at:new Date(Date.now()+600000).toISOString(),submitted_at:new Date().toISOString(),status:'Đã nộp'}).select());
 for(const actor of [f.admin,f.mentor,f.learner]){
  const r=await report(actor,{intakeId:f.intakeId,learnerId:f.learner.id});assert.equal(r.detail?.learner.kpi,78.89,'A published current-week KPI must not disappear behind a future due_at');assert.equal(r.detail?.periodCode,periodCode);assert.equal(r.detail?.courseName,'Khóa kiểm thử tự động');assert.equal(r.detail?.quizzes[0]?.status,'Đã nộp');assert.equal(r.detail?.quizzes[0]?.total_score,null);assert.equal(r.summary.pending,1);assert.equal(r.detail?.kpiDemo,true);
 }
 const next=new Date(d+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+14);const later=next.toISOString().slice(0,10);
 const other=await report(f.learner,{from:later,to:later});assert.equal(other.detail?.learner.kpi,null);assert.equal(other.detail?.outsidePeriod?.published,1);
 }finally{await f.cleanup()}
});

test('ISO week crosses year and month boundaries without treating deadline as reporting period',async()=>{
 const f=await createFixture();try{
 await row(rootDb.from('intake_memberships').update({internship_start_date:'2025-01-01',roadmap_start_date:'2025-01-01'}).eq('id',f.memberships[0].id).select());
 const j:any=await row(rootDb.from('weekly_journals').insert({membership_id:f.memberships[0].id,course_id:f.courseId,learner_id:f.learner.id,period_code:'2026-W01',period_label:'QA giao năm',due_at:'2026-01-09T13:00:00Z',status:'Đã duyệt',kpi_published:true}).select().single());
 await row(rootDb.from('kpi_snapshots').insert({journal_id:j.id,program_version_id:f.versionId,learner_id:f.learner.id,period_code:'2026-W01',overall_percent:0,classification:'Cần hỗ trợ',breakdown:{overallPercent:0,classification:'Cần hỗ trợ',metrics:[],missingKeys:[]},published:true}).select());
 for(const [day,expected] of [['2025-12-28',null],['2025-12-29',0],['2025-12-31',0],['2026-01-01',0],['2026-01-04',0],['2026-01-05',null]] as const){const r=await report(f.learner,{from:day,to:day});assert.equal(r.detail?.learner.kpi,expected,day);if(expected===0){assert.equal(r.detail?.periodStart,'2025-12-29');assert.equal(r.detail?.periodEnd,'2026-01-04');}}
 }finally{await f.cleanup()}
});

test('hidden grades stay private while submitted assignments and quiz statuses stay visible',async()=>{
 const f=await createFixture();try{
 const due=new Date().toISOString();
 const a:any=await row(rootDb.from('assignments').insert({course_id:f.courseId,title:'QA điểm ẩn',due_at:due,is_hidden_score:true}).select().single());
 await row(rootDb.from('assignment_submissions').insert({assignment_id:a.id,learner_id:f.learner.id,status:'Đã chấm',score:91,feedback:'PRIVATE_GRADE_FEEDBACK',graded_at:due,submitted_at:due}).select());
 const q:any=await row(rootDb.from('quizzes').insert({course_id:f.courseId,title:'QA thi ẩn',due_at:due,is_hidden_score:true}).select().single());
 await row(rootDb.from('quiz_attempts').insert({quiz_id:q.id,learner_id:f.learner.id,started_at:due,expires_at:due,submitted_at:due,status:'Đã chấm',total_score:93,attempt_number:1}).select());
 const r=await report(f.learner);assert.equal(r.detail?.assignments?.[0].score,null);assert.equal(r.detail?.assignments?.[0].score_hidden,true);assert.equal(r.detail?.quizzes[0].total_score,null);assert.equal(r.detail?.quizzes[0].status,'Đã chấm');assert(!JSON.stringify(r).includes('PRIVATE_GRADE_FEEDBACK'));
 const peer=await report(f.peer);assert.equal(peer.detail?.quizzes.length,0);assert.equal(peer.detail?.assignments?.[0].status,'Chưa nộp');
 }finally{await f.cleanup()}
});
