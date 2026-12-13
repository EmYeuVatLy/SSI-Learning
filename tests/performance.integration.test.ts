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
