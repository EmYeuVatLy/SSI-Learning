import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createFixture,api,row,rootDb} from './helpers/qa.ts';
import {runScheduledMaintenance} from '../server/jobs/scheduledJobs.ts';
import {resolveEnv} from '../server/env.ts';
let f:Awaited<ReturnType<typeof createFixture>>;
before(async()=>{f=await createFixture();});
after(async()=>{if(f)await f.cleanup();});
test('material access is enforced for previews, signed downloads and private storage',async()=>{
 const bytes=Buffer.from('Nội dung thử nghiệm');
 const intent=await api(f.mentor,'/files/upload-url','POST',{
   originalName:'qa.txt',mimeType:'text/plain',sizeBytes:bytes.length,entityType:'material',
   entityId:f.courseId,courseId:f.courseId,materialAccess:'view',
 });
 const data=await intent.json();
 assert.equal(intent.status,200,JSON.stringify(data));
 const {id,storage_path:path}=data.file;
 f.storagePaths.push(path);
 const url='/files/'+id;
 assert.ok((await fetch(data.signedUrl,{method:'PUT',headers:{'content-type':'text/plain'},body:bytes})).ok);
 assert.equal((await api(f.mentor,url+'/complete','POST')).status,200);
 assert.equal((await api(f.learner,url+'/preview')).status,403);
 const created=await api(f.mentor,'/courses/'+f.courseId+'/materials','POST',{title:'Tệp nội bộ',fileId:id});
 assert.equal(created.status,201,JSON.stringify(await created.json()));
 const workspace=async()=> (await (await api(f.learner,'/workspace')).json()).fileObjects.find((x:{id:string})=>x.id===id);
 assert.equal((await workspace()).material_access,'view');
 const preview=await api(f.learner,url+'/preview?page=1');
 const body=await preview.json();
 assert.equal(preview.status,200,JSON.stringify(body));
 assert.deepEqual(body,{kind:'text',text:bytes.toString(),page:1,pages:1});
 assert.equal((await api(f.manager,url+'/preview')).status,403);
 const original=()=>f.learner.db.storage.from('ssi-private-files').download(path);
 assert.ok((await original()).error);
 assert.equal((await api(f.learner,url+'/download-url')).status,403);
 const change=(actor:typeof f.admin,expected:string,access:string)=>api(actor,url+'/access','PATCH',{expected,access});
 assert.equal((await change(f.learner,'view','download')).status,403);
 assert.equal((await change(f.mentor,'view','download')).status,200);
 const link=await api(f.learner,url+'/download-url');
 assert.equal(link.status,200);
 assert.equal(await (await fetch((await link.json()).downloadUrl)).text(),bytes.toString());
 assert.equal(await (await original()).data?.text(),bytes.toString());
 assert.equal((await change(f.admin,'view','hidden')).status,409);
 assert.equal((await change(f.admin,'download','hidden')).status,200);
 assert.equal(await workspace(),undefined);
 assert.equal((await api(f.learner,url+'/preview')).status,403);
 assert.equal((await api(f.learner,url+'/download-url')).status,403);
 assert.ok((await original()).error);
 assert.equal((await api(f.mentor,url+'/preview')).status,200);
 assert.equal((await change(f.mentor,'hidden','view')).status,200);
 assert.equal((await api(f.learner,url+'/preview')).status,200);

 const second=await (await api(f.admin,'/files/upload-url','POST',{
   originalName:'qa2.txt',mimeType:'text/plain',sizeBytes:bytes.length,entityType:'material',
   entityId:f.courseId,courseId:f.courseId,materialAccess:'download',
 })).json();
 f.storagePaths.push(second.file.storage_path);
 assert.ok((await fetch(second.signedUrl,{method:'PUT',headers:{'content-type':'text/plain'},body:bytes})).ok);
 const secondUrl='/files/'+second.file.id;
 assert.equal((await api(f.admin,secondUrl+'/complete','POST')).status,200);
 assert.equal((await api(f.admin,'/courses/'+f.courseId+'/materials','POST',{title:'QA2',fileId:second.file.id})).status,201);
 const selection=[{id,expected:'view'},{id:second.file.id,expected:'download'}].sort((a,b)=>a.id.localeCompare(b.id));
 const bulk=(actor:typeof f.admin,files=selection,access='hidden')=>api(actor,'/files/material-access','PATCH',{files,access});
 assert.equal((await bulk(f.admin,[selection[0],selection[0]])).status,400);
 assert.equal((await bulk(f.mentor)).status,403);
 assert.equal((await bulk(f.admin,[selection[0],{...selection[1],expected:'hidden'}])).status,409);
 assert.equal((await workspace()).material_access,'view');
 assert.equal((await api(f.learner,secondUrl+'/download-url')).status,200);
 assert.deepEqual(await (await bulk(f.admin)).json(),{changed:2});
 for(const u of [url,secondUrl]) assert.equal((await api(f.learner,u+'/preview')).status,403);
 assert.deepEqual(await (await bulk(f.admin,selection.map(t=>({...t,expected:'hidden'})),'view')).json(),{changed:2});
});

test('Workspace reads beyond the PostgREST 1000-row cap without losing checklist entries',async()=>{
 const extra=Array.from({length:1005},(_,i)=>({membership_id:f.memberships[0].id,course_id:f.courseId,learner_id:f.learner.id,item_order:i+100,title:'QA pagination '+i,phase_label:'QA',due_week_label:'QA',status:'Nháp'}));
 const inserted=await rootDb.from('checklist_items').insert(extra);assert.equal(inserted.error,null);
 const workspace=await api(f.learner,'/workspace');const body=await workspace.json();assert.equal(workspace.status,200,JSON.stringify(body));assert.equal(body.checklistItems.filter((x:{learner_id:string})=>x.learner_id===f.learner.id).length,1025);
 const managerStart=performance.now();const manager=await api(f.manager,'/workspace');assert.equal(manager.status,200,JSON.stringify(await manager.json()));assert(performance.now()-managerStart<7000,'Manager must not scan raw checklist rows');
 const countItems=async (user:typeof f.mentor) => {
   const res=await api(user,'/workspace');
   assert.equal(res.status,200);
   return (await res.json()).checklistItems.filter((item:{course_id:string})=>item.course_id===f.courseId).length;
 };
 assert.equal(await countItems(f.admin),1045);
 assert.equal(await countItems(f.mentor),1045);
 assert.equal(await countItems(f.peer),20);
 assert.equal(await countItems(f.manager),0);
 const assignment=rootDb.from('intake_mentors');
 try {
   const revoked=await assignment.update({is_active:false}).eq('intake_id',f.intakeId).eq('mentor_id',f.mentor.id);
   assert.equal(revoked.error,null);
   assert.equal(await countItems(f.mentor),0);
 } finally {
   const restored=await rootDb.from('intake_mentors').update({is_active:true}).eq('intake_id',f.intakeId).eq('mentor_id',f.mentor.id);
   assert.equal(restored.error,null);
 }
 assert.equal(await countItems(f.mentor),1045);
});
test('Notification sweep runs without a browser, is atomic, scoped and idempotent',async()=>{
 const assignment=await row<{id:string}>(rootDb.from('assignments').insert({course_id:f.courseId,title:'QA nhắc hạn',due_at:new Date(Date.now()+3600000).toISOString()}).select('id').single());
 assert.equal((await api(f.learner,'/reports/run-reminders','POST')).status,403);
 const sent=await api(f.mentor,'/reports/run-reminders','POST');assert.equal(sent.status,200,JSON.stringify(await sent.json()));
 const first=await row(rootDb.from('notifications').select('id,event_key').eq('recipient_id',f.learner.id).like('event_key',`due:assignment:${assignment.id}:%`));assert.equal(first.length,1);
 await runScheduledMaintenance(resolveEnv());await runScheduledMaintenance(resolveEnv());
 const second=await row(rootDb.from('notifications').select('id').eq('recipient_id',f.learner.id).eq('event_key',first[0].event_key));assert.equal(second.length,1);
 const ledger=await row(rootDb.from('notification_delivery_ledger').select('id').eq('job_key',f.learner.id+':'+first[0].event_key));assert.equal(ledger.length,1);
 await rootDb.from('notification_delivery_ledger').delete().like('job_key',`%${assignment.id}%`);
});
test('File intents enforce entity scopes and completion verifies actual uploaded bytes',async()=>{
 const input={originalName:'qa.txt',mimeType:'text/plain',sizeBytes:3,entityType:'material',entityId:f.courseId,courseId:f.courseId};
 assert.equal((await api(f.learner,'/files/upload-url','POST',input)).status,403);
 assert.equal((await api(f.admin,'/files/upload-url','POST',{...input,entityId:randomUUID()})).status,403);
 const intent=await api(f.admin,'/files/upload-url','POST',input);const body=await intent.json();assert.equal(intent.status,200,JSON.stringify(body));f.storagePaths.push(body.file.storage_path);
 assert.equal((await api(f.admin,`/files/${body.file.id}/download-url`)).status,409);
 assert.equal((await api(f.admin,`/files/${body.file.id}/complete`,'POST')).status,409);
 assert((await fetch(body.signedUrl,{method:'PUT',headers:{'content-type':'text/plain'},body:'1234'})).ok);
 assert.equal((await api(f.admin,`/files/${body.file.id}/complete`,'POST')).status,400);
 const direct=await f.learner.db.from('file_objects').insert({bucket_name:'ssi-private-files',storage_path:f.learner.id+'/material/forged.txt',original_name:'forged',mime_type:'text/plain',size_bytes:1,entity_type:'material',entity_id:f.courseId,course_id:f.courseId,owner_id:f.learner.id});assert(direct.error);
});

test('only an enrolled author can publish their uploaded forum file; peers read after publication',async()=>{
 const group=await createFixture();
 try{
  const {learner,peer,courseId}=group,outsider=await group.addLearner();
  const intent={courseId,entityType:'discussion',entityId:courseId,originalName:'forum.txt',sizeBytes:4,mimeType:'text/plain'};
  assert.equal((await api(outsider,'/files/upload-url','POST',intent)).status,403);
  const created=await api(learner,'/files/upload-url','POST',intent);
  assert.equal(created.status,200);
  const {file,signedUrl}=await created.json();group.storagePaths.push(file.storage_path);
  assert((await fetch(signedUrl,{method:'PUT',headers:{'content-type':'text/plain'},body:'1234'})).ok);
  assert.equal((await api(learner,'/files/'+file.id+'/complete','POST')).status,200);
  const download='/files/'+file.id+'/download-url';
  assert.equal((await api(peer,download)).status,403);
  const body={courseId,title:'QA discussion',body:'file QA',attachmentId:file.id};
  assert.equal((await api(peer,'/reports/discussions','POST',body)).status,400);
  assert.equal((await api(learner,'/reports/discussions','POST',body)).status,201);
  assert.equal((await api(peer,download)).status,200);
  assert.equal((await api(outsider,download)).status,403);
  assert.equal((await api(learner,'/reports/discussions','POST',{...body,attachmentId:randomUUID()})).status,400);
 }finally{await group.cleanup()}
});
