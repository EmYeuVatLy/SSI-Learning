import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createFixture,api,rootDb,row} from './helpers/qa.ts';
import type {SupplementalItem,SupplementalChecklist,SupportDetail,SupportTicketRecord} from '../shared/supplemental-workflows.ts';

let f:Awaited<ReturnType<typeof createFixture>>;
before(async()=>{f=await createFixture();});
after(async()=>{if(f)await f.cleanup();});
test('Supplemental checklist persists with RLS, course enrollment, revision checks, and no changes to KPI checklist',async()=>{
 const path='/practice/courses/'+f.courseId+'/supplemental-checklist';
 const base=await row(rootDb.from('checklist_items').select('*').eq('course_id',f.courseId).order('id'));
 const create={learnerIds:[f.learner.id,f.peer.id],title:'QA Checklist bổ sung',instructions:'Nộp minh chứng',dueOn:null};
 assert.equal((await api(f.learner,path,'POST',create)).status,403);
 assert.equal((await api(f.manager,path)).status,403);
 const response=await api(f.mentor,path,'POST',create);
 const payload=await response.json() as {items:SupplementalItem[]};assert.equal(response.status,201,JSON.stringify(payload));assert.equal(payload.items.length,2);
 const own=payload.items.find(i=>i.learner_id===f.learner.id)!;
 const peer=payload.items.find(i=>i.learner_id===f.peer.id)!;
 const visible=await(await api(f.learner,path)).json() as {items:SupplementalItem[]};
 assert(visible.items.every(i=>i.learner_id===f.learner.id));assert(visible.items.some(i=>i.id===own.id));
 const transition=(id:string)=>'/practice/supplemental-checklist/'+id+'/transition';
 assert.equal((await api(f.learner,transition(peer.id),'POST',{expectedRevision:1,action:'submit',note:'Không được sửa của người khác'})).status,403);
 assert.equal((await api(f.learner,transition(own.id),'POST',{expectedRevision:1,action:'approve',note:'Không được tự duyệt'})).status,403);
 const intent={originalName:'qa-evidence.txt',mimeType:'text/plain',sizeBytes:3,entityType:'supplemental_evidence',entityId:own.id,courseId:f.courseId};
 assert.equal((await api(f.peer,'/files/upload-url','POST',intent)).status,403);
 assert.equal((await api(f.learner,'/files/upload-url','POST',{...intent,entityId:peer.id})).status,403);
 const signed=await api(f.learner,'/files/upload-url','POST',intent);const uploaded=await signed.json();assert.equal(signed.status,200,JSON.stringify(uploaded));f.storagePaths.push(uploaded.file.storage_path);
 assert.equal((await api(f.mentor,'/files/'+uploaded.file.id+'/download-url')).status,403);
 assert.equal((await api(f.learner,transition(own.id),'POST',{expectedRevision:1,action:'submit',note:'',evidenceFileId:uploaded.file.id})).status,400);
 assert((await fetch(uploaded.signedUrl,{method:'PUT',headers:{'content-type':'text/plain'},body:'abc'})).ok);
 assert.equal((await api(f.learner,'/files/'+uploaded.file.id+'/complete','POST')).status,200);
 const submitted=await api(f.learner,transition(own.id),'POST',{expectedRevision:1,action:'submit',note:'',evidenceFileId:uploaded.file.id});assert.equal(submitted.status,200,JSON.stringify(await submitted.json()));
 assert.equal((await api(f.peer,'/files/'+uploaded.file.id+'/download-url')).status,403);
 const download=await api(f.mentor,'/files/'+uploaded.file.id+'/download-url');assert.equal(download.status,200);assert.equal(await(await fetch((await download.json()).downloadUrl)).text(),'abc');
 const list=await(await api(f.mentor,path)).json() as SupplementalChecklist;assert.equal(list.items.find(i=>i.id===own.id)?.evidence_file_name,'qa-evidence.txt');
 assert.equal((await api(f.mentor,transition(own.id),'POST',{expectedRevision:1,action:'approve',note:'Phiên bản cũ'})).status,409);
 const approved=await api(f.mentor,transition(own.id),'POST',{expectedRevision:2,action:'approve',note:'Đã đối chiếu minh chứng'});const updated=await approved.json() as {item:SupplementalItem};assert.equal(approved.status,200,JSON.stringify(updated));assert.equal(updated.item.status,'Đã duyệt');
 assert.deepEqual(await row(rootDb.from('checklist_items').select('*').eq('course_id',f.courseId).order('id')),base);
 // Direct table writes are denied; all state changes must use the guarded RPC.
 const bypass=await f.learner.db.from('supplemental_checklist_items').update({status:'Đã duyệt'}).eq('id',own.id);assert(bypass.error);
});

test('Automatic checklist rules assign once to active learners, including later enrollments; stopping preserves existing tasks',async()=>{
 const path='/practice/courses/'+f.courseId+'/supplemental-checklist';
 const create=await api(f.mentor,path,'POST',{learnerIds:[],title:'QA Tự động giao',instructions:'Kiểm thử giao tự động',dueOn:null,autoAssign:true});
 const result=await create.json() as {items:SupplementalItem[]};assert.equal(create.status,201,JSON.stringify(result));assert.equal(result.items.length,2);
 const all=await(await api(f.mentor,path)).json() as SupplementalChecklist;const rule=all.rules.find(r=>r.title==='QA Tự động giao')!;assert(rule.enabled);
 assert.equal((await(await api(f.learner,path)).json() as SupplementalChecklist).rules.length,0);
 const later=await f.addLearner();const enroll='/courses/'+f.courseId+'/enroll-bulk';
 const first=await api(f.admin,enroll,'POST',{userIds:[later.id]});assert.equal(first.status,200,JSON.stringify(await first.json()));
 assert.equal((await api(f.admin,enroll,'POST',{userIds:[later.id]})).status,200);
 const assigned=await(await api(later,path)).json() as SupplementalChecklist;
 assert.equal(assigned.items.filter(i=>i.rule_id===rule.id).length,1);
 const stop='/practice/supplemental-rules/'+rule.id+'/stop';
 assert.equal((await api(f.learner,stop,'POST')).status,403);
 assert.equal((await api(f.mentor,stop,'POST')).status,200);
 const after=await f.addLearner();assert.equal((await api(f.admin,enroll,'POST',{userIds:[after.id]})).status,200);
 const final=await(await api(f.mentor,path)).json() as SupplementalChecklist;
 assert.equal(final.items.filter(i=>i.rule_id===rule.id).length,3);assert.equal(final.rules.find(r=>r.id===rule.id)?.enabled,false);
 const bypass=await f.learner.db.from('supplemental_checklist_rules').update({enabled:true}).eq('id',rule.id);assert(bypass.error);
});

test('Support owner sees only own event history; only admin transitions and stale versions are denied',async()=>{
 const path='/reports/support-tickets';
 const created=await api(f.learner,path,'POST',{category:'Khóa học',subject:'QA Hỗ trợ',message:'Kiểm tra quy trình tiếp nhận'});
 const payload=await created.json() as {ticket:SupportTicketRecord};assert.equal(created.status,201,JSON.stringify(payload));
 const ticketPath=path+'/'+payload.ticket.id;
 assert.equal((await api(f.peer,ticketPath)).status,404);
 assert.equal((await api(f.mentor,ticketPath)).status,403);
 assert.equal((await api(f.learner,ticketPath+'/transition','POST',{expectedRevision:1,status:'Đã đóng',message:'Không tự đóng'})).status,403);
 const started=await api(f.admin,ticketPath+'/transition','POST',{expectedRevision:1,status:'Đang xử lý',message:'Đã tiếp nhận QA'});assert.equal(started.status,200,JSON.stringify(await started.json()));
 assert.equal((await api(f.admin,ticketPath+'/transition','POST',{expectedRevision:1,status:'Đã đóng',message:'Phiên bản cũ'})).status,409);
 const closed=await api(f.admin,ticketPath+'/transition','POST',{expectedRevision:2,status:'Đã đóng',message:'Đã hoàn thành QA'});assert.equal(closed.status,200,JSON.stringify(await closed.json()));
 const detail=await(await api(f.learner,ticketPath)).json() as SupportDetail;assert.equal(detail.ticket.status,'Đã đóng');assert.equal(detail.events.length,2);assert.equal(detail.events[1].message,'Đã hoàn thành QA');
 const override=await f.learner.db.from('support_tickets').update({status:'Đang xử lý'}).eq('id',payload.ticket.id);assert(override.error);
 const insert=await f.learner.db.from('support_tickets').insert({user_id:f.learner.id,category:'QA',subject:'QA bypass',message:'QA bypass',status:'Đã đóng'});assert(insert.error);
});
