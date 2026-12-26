/* QA-only workflow state, shared between the two local preview accounts. */
import { randomUUID } from 'node:crypto';
export function createSupplementalWorkflowsPreview({courses,enrollments,profiles,memberships,checklistItems,materials=[],materialProgress=[]}) {
 const now=()=>new Date().toISOString();
 const items=[],rules=[],events=[],files=new Map();
 const MAX=15*1024*1024,allowedMime=new Set(["application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","text/plain","text/csv","image/png","image/jpeg"]);
 const tickets=[
  {id:'HT-0024',user_id:'learner-1',category:'Chấm công & Lịch học',subject:'Xác nhận ngày công 15/12',message:'Nhờ bộ phận đào tạo kiểm tra trạng thái chấm công.',created_at:'2026-12-16T07:00:00Z',status:'Đã tiếp nhận',revision:1},
  {id:'HT-0017',user_id:'learner-1',category:'Nhật ký KPI & Mentor',subject:'Hướng dẫn nộp nhật ký KPI',message:'Đã nhận được hướng dẫn nộp nhật ký theo tuần.',created_at:'2026-12-10T07:00:00Z',status:'Đã đóng',revision:2}
 ];
 events.push({id:randomUUID(),ticket_id:'HT-0017',actor_id:'admin-1',from_status:'Đã tiếp nhận',to_status:'Đã đóng',message:'Bộ phận Đào tạo đã gửi hướng dẫn và xác nhận hoàn tất yêu cầu.',revision:2,created_at:'2026-12-11T02:00:00Z'});
 const ok=(body,status=200,changed=false)=>({body,status,changed}),fail=(message,status=400)=>ok({error:status===409?'CONFLICT_REVISION':'QA_WORKFLOW',message},status);
 const text=(s,min,max)=>typeof s==='string'&&s.trim().length>=min&&s.trim().length<=max;
 const enrolled=(cid,id)=>enrollments.some(e=>e.course_id===cid&&e.user_id===id&&e.status==='active');
 const canAccess=(role,id,cid)=>courses.some(c=>c.id===cid)&&(role==='admin'||role==='learner'&&enrolled(cid,id));
 const validDate=d=>d===null||typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 const roadmapSubmissions=[];
 const scope=(role,id)=>({
  roadmapSubmissions:roadmapSubmissions.filter(s=>role==='admin'||s.learner_id===id && enrolled(s.course_id,id)),
  supportTickets:tickets.filter(t=>role==='admin'||t.user_id===id)});
 const makeItem=(courseId,learnerId,createdBy,title,instructions,dueOn,ruleId=null)=>({id:randomUUID(),course_id:courseId,learner_id:learnerId,created_by:createdBy,title,instructions,due_on:dueOn,status:'Chưa nộp',evidence:'',evidence_file_id:null,rule_id:ruleId,review_note:'',reviewed_by:null,reviewed_at:null,revision:1,created_at:now(),updated_at:now()});
 // Separate from the fixed KPI checklist seed. No shared KPI calculation reads these rows.
 if(enrolled('m1','learner-1'))items.push(makeItem('m1','learner-1','admin-1','Tóm tắt bản tin thị trường','Chuẩn bị 3 nhận định và nguồn thông tin để trao đổi trong buổi đào tạo.','2026-12-25'));
 if(enrolled('m1','learner-2'))items.push(makeItem('m1','learner-2','admin-1','Ghi chú nghiên cứu riêng','Tóm tắt nội dung học được.','2026-12-25'));
 const eligible=(cid,lid)=>enrolled(cid,lid)&&profiles.some(p=>p.id===lid&&p.role==='learner'&&p.account_status==='active');
 const publicItem=i=>({...i,evidence_file_name:files.get(i.evidence_file_id)?.original_name??null});
 function assignNew(courseId,lid) {
  if(courses.find(c=>c.id===courseId)?.status!=='Đang mở'||!eligible(courseId,lid))return false;
  let changed=false;
  for(const rule of rules.filter(r=>r.course_id===courseId&&r.enabled)){
   if(items.some(i=>i.rule_id===rule.id&&i.learner_id===lid))continue;
   items.unshift(makeItem(courseId,lid,rule.created_by,rule.title,rule.instructions,rule.due_on,rule.id));changed=true;
  }return changed;
 }
 const canReadFile=(role,id,f)=>f.owner_id===id||role==='admin'&&(
   items.some(i=>i.id===f.entity_id&&i.evidence_file_id===f.id)||
   roadmapSubmissions.some(s=>s.attachments.some(a=>a.fileId===f.id)));
 async function transfer(role,id,path,method,req,res){
  const match=path.match(/^\/__qa-supplemental-file\/(upload|download)\/([^/]+)\/([^/]+)$/);
  if(!match)return false;
  const f=files.get(match[2]),send=(code)=>{res.writeHead(code);res.end();return true;};
  if(!f||f.token!==match[3])return send(404);
  if(match[1]==='upload'&&method==='PUT'){
   if(role!=='learner'||id!==f.owner_id||f.uploaded_at||Number(req.headers['content-length']??0)>MAX||req.headers['content-type']!==f.mime_type)return send(403);
   const chunks=[];let len=0;
   for await(const chunk of req){len+=chunk.length;if(len>MAX||len>f.size_bytes)return send(413);chunks.push(chunk);}
   if(len!==f.size_bytes||[...files.values()].reduce((n,x)=>n+(x.bytes?.length??0),0)+len>80*1024*1024)return send(400);
   f.bytes=Buffer.concat(chunks);return send(200);
  }
  if(match[1]==='download'&&method==='GET'){
   if(!f.uploaded_at||!f.bytes||!canReadFile(role,id,f))return send(403);
   res.writeHead(200,{'Content-Type':f.mime_type,'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(f.original_name),'Content-Length':f.bytes.length});res.end(f.bytes);return true;
  }return send(405);
 }
 function handle(role,id,path,method,d) {
  const toggle=path.match(/^\/api\/materials\/([^/]+)\/toggle$/);
  if(toggle && method==='POST'){
   const material=materials.find(m=>m.id===toggle[1]);
   if(role!=='learner'||!material||!eligible(material.course_id,id))return fail('Không có quyền cập nhật học liệu.',403);
   const index=materialProgress.findIndex(p=>p.material_id===material.id&&p.user_id===id);
   if(index<0)materialProgress.push({material_id:material.id,user_id:id});
   else materialProgress.splice(index,1);
   return ok({completed:index<0},200,true);
  }
  const plan=path.match(/^\/api\/courses\/([^/]+)\/(roadmap|roadmap-submissions)$/);
  if(plan){
   const course=courses.find(c=>c.id===plan[1]);
   if(!course||!canAccess(role,id,course.id))return fail('Không tìm thấy khóa học.',404);
   if(plan[2]==='roadmap'&&method==='PUT'&&role==='admin'){
    const phases=d.phases;
    if(!Array.isArray(phases)||!phases.length||phases.length>50||phases.some(p=>!text(p?.id,1,100)||!text(p.title,2,160)||
      !text(p.weekLabel,1,100)||!text(p.targetOutcome,0,5000)||!['Hoàn thành','Đang thực hiện','Sắp tới'].includes(p.status))||
      new Set(phases.map(p=>p.id)).size!==phases.length)return fail('Lộ trình không hợp lệ.');
    if(roadmapSubmissions.some(s=>s.course_id===course.id&&!phases.some(p=>p.id===s.phase_id)))return fail('Hãy giữ giai đoạn đã có bài nộp.',409);
    course.roadmap=phases;
    return ok({ok:true},200,true);
   }
   if(plan[2]!=='roadmap-submissions'||method!=='POST'||role!=='learner'||course.status!=='Đang mở')return fail('Không có quyền thực hiện.',403);
   const prior=roadmapSubmissions.find(s=>s.course_id===course.id&&s.phase_id===d.phaseId&&s.learner_id===id);
   if(prior&&prior.status!=='Yêu cầu sửa')return fail('Bài này đã được nộp.',409);
   const attached=d.attachments||[];
   if(!course.roadmap?.some(p=>p.id===d.phaseId)||!Array.isArray(attached)||attached.length>10||
     (!text(d.content,0,20000)||(!d.content.trim()&&!attached.length)))return fail('Hãy nhập nội dung hoặc đính kèm tệp.');
   if(attached.some(a=>{
    const f=files.get(a.fileId);
    return !f?.uploaded_at||f.owner_id!==id||f.course_id!==course.id||f.entity_id!==course.id;
   }))return fail('Tệp đính kèm không hợp lệ.');
   const submission=prior||{id:randomUUID(),course_id:course.id,learner_id:id,phase_id:d.phaseId};
   Object.assign(submission,{content:d.content||'',attachments:attached,submitted_at:now(),status:'Đã nộp',feedback:''});
   if(!prior)roadmapSubmissions.push(submission);
   return ok({submission},200,true);
  }
  const review=path.match(/^\/api\/roadmap-submissions\/([^/]+)\/review$/);
  if(review&&method==='POST'){
   const submission=roadmapSubmissions.find(s=>s.id===review[1]);
   if(role!=='admin'||!submission)return fail('Không có quyền duyệt bài.',403);
   if(!['Đã duyệt','Yêu cầu sửa'].includes(d.status)||!text(d.feedback,2,5000))return fail('Nhận xét không hợp lệ.');
   Object.assign(submission,{status:d.status,feedback:d.feedback.trim()});
   return ok({submission},200,true);
  }
  const list=path.match(/^\/api\/practice\/courses\/([^/]+)\/supplemental-checklist$/);
  const transition=path.match(/^\/api\/practice\/supplemental-checklist\/([^/]+)\/transition$/);
  const support=path.match(/^\/api\/reports\/support-tickets(?:\/([^/]+)(\/transition)?)?$/);
  const stop=path.match(/^\/api\/practice\/supplemental-rules\/([^/]+)\/stop$/);
  const enroll=path.match(/^\/api\/courses\/([^/]+)\/enroll-bulk$/);
  const removeEnrollment=path.match(/^\/api\/courses\/([^/]+)\/remove-learner$/);
  const fileAction=path.match(/^\/api\/files\/([^/]+)\/(complete|download-url)$/);
  if(path==='/api/files/upload-url'&&method==='POST'&&['supplemental_evidence','roadmap_evidence'].includes(d.entityType)){
   const roadmap=d.entityType==='roadmap_evidence';
   const i=roadmap ? {id:d.courseId,course_id:d.courseId,learner_id:id,status:'Chưa nộp'} : items.find(x=>x.id===d.entityId);
   if(roadmap&&d.entityId!==d.courseId)return fail('Khóa học không hợp lệ.');
   if(role!=='learner'||!i||i.learner_id!==id||i.course_id!==d.courseId||!eligible(i.course_id,id)||courses.find(c=>c.id===i.course_id)?.status!=='Đang mở'||!['Chưa nộp','Yêu cầu sửa'].includes(i.status))return fail('Không có quyền tải tệp.',403);
   if((roadmap ? !/^[a-z0-9.+-]+\/[a-z0-9._+-]+$/i.test(d.mimeType) : !allowedMime.has(d.mimeType))||!text(d.originalName,1,200)||!Number.isInteger(d.sizeBytes)||d.sizeBytes<1||d.sizeBytes>MAX)return fail('Tệp không hợp lệ.');
   const f={id:randomUUID(),owner_id:id,entity_id:i.id,course_id:i.course_id,original_name:d.originalName,mime_type:d.mimeType||'application/octet-stream',size_bytes:d.sizeBytes,token:randomUUID(),uploaded_at:null,bytes:null};
   files.set(f.id,f);return ok({file:{id:f.id,original_name:f.original_name},signedUrl:'/__qa-supplemental-file/upload/'+f.id+'/'+f.token,token:f.token});
  }
  if(fileAction){
   const f=files.get(fileAction[1]);if(!f)return null;
   if(fileAction[2]==='complete'&&method==='POST'){
    if(role!=='learner'||f.owner_id!==id)return fail('Không có quyền xác nhận tệp.',403);
    if(!f.bytes)return fail('Tệp chưa tải lên hoàn chỉnh.',409);
    f.uploaded_at=now();return ok({ok:true});
   }
   if(fileAction[2]==='download-url'&&method==='GET'){
    if(!canReadFile(role,id,f))return fail('Không có quyền tải tệp.',403);
    if(!f.uploaded_at)return fail('Tệp chưa tải lên hoàn chỉnh.',409);
    return ok({downloadUrl:'/__qa-supplemental-file/download/'+f.id+'/'+f.token,originalName:f.original_name,mimeType:f.mime_type});
   }
  }
  if(stop&&method==='POST'){
   if(role!=='admin')return fail('Không có quyền dừng giao tự động.',403);
   const r=rules.find(r=>r.id===stop[1]);if(!r)return fail('Không tìm thấy quy tắc.',404);
   if(r.enabled){r.enabled=false;r.stopped_at=now();return ok({rule:r},200,true);}return ok({rule:r});
  }
  if(removeEnrollment&&method==='POST'){
   if(role!=='admin')return fail('Chỉ quản trị được loại học viên khỏi khóa.',403);
   if(!text(d.reason,3,500))return fail('Cần lý do loại học viên khỏi khóa.');
   const e=enrollments.find(e=>e.course_id===removeEnrollment[1]&&e.user_id===d.learnerId);
   if(!e)return fail('Học viên chưa được ghi danh vào khóa này.',404);
   if(e.status==='suspended')return fail('Học viên đã được gỡ khỏi khóa.',409);
   e.status='suspended';return ok({ok:true},200,true);
  }
  if(path==='/api/courses/enroll-bulk'&&method==='POST'){
   if(role!=='admin')return fail('Chỉ quản trị được ghi danh.',403);
   if(!Array.isArray(d.courseIds)||!d.courseIds.length||d.courseIds.some(cid=>!courses.some(c=>c.id===cid)))return fail('Khóa học không hợp lệ.');
   const result=[];
   for(const cid of new Set(d.courseIds)){
    const response=handle(role,id,'/api/courses/'+cid+'/enroll-bulk',method,d);
    if(response.status!==200)return response;
    const count=response.body.result.enrolled_count;
    result.push({course_id:cid,enrolled_count:count,skipped_count:new Set(d.userIds).size-count});
   }
   return ok({ok:true,result},200,result.some(r=>r.enrolled_count>0));
  }
  if(enroll&&method==='POST'){
   if(role!=='admin')return fail('Chỉ quản trị được ghi danh.',403);
   const c=courses.find(c=>c.id===enroll[1]);if(!c||!Array.isArray(d.userIds)||!d.userIds.length||d.userIds.length>500)return fail('Danh sách ghi danh không hợp lệ.');
   if(d.userIds.some(lid=>!profiles.some(p=>p.id===lid&&p.role==='learner'&&p.account_status==='active')))return fail('Có học viên không hợp lệ.');
   let n=0;
   for(const lid of new Set(d.userIds)){
    if(enrolled(c.id,lid))continue;
    let m=memberships.find(m=>m.user_id===lid&&m.intake_id===c.intake_id);if(!m){m={id:randomUUID(),user_id:lid,intake_id:c.intake_id,is_current:true,status:'Đang tham gia',revision:1,internship_start_date:c.start_date,training_start_date:c.start_date,roadmap_start_date:c.start_date,end_date:c.end_date};memberships.push(m);}
    const e=enrollments.find(e=>e.user_id===lid&&e.course_id===c.id);
    if(e)e.status='active';else enrollments.push({course_id:c.id,user_id:lid,membership_id:m.id,status:'active'});
    // Simulate the pre-existing enrollment behavior: new learners also receive the
    // ordinary unsubmitted checklist; never change any existing learner's KPI.
    for(const template of checklistItems.filter(i=>i.learner_id==='learner-1'&&i.course_id==='m1')){
     if(!checklistItems.some(i=>i.learner_id===lid&&i.course_id===c.id&&i.item_order===template.item_order))
      checklistItems.push({...template,id:randomUUID(),course_id:c.id,membership_id:m.id,learner_id:lid,status:'Nháp',updated_at:now()});
    }
    assignNew(c.id,lid);n++;
   }
   return ok({ok:true,result:{enrolled_count:n}},200,n>0);
  }
  if(list) {
   const cid=list[1];if(!canAccess(role,id,cid))return fail('Không có quyền truy cập khóa học.',403);
   if(method==='GET')return ok({items:items.filter(i=>i.course_id===cid&&(role==='admin'||i.learner_id===id)).map(publicItem),rules:role==='admin'?rules.filter(r=>r.course_id===cid):[]});
   if(method!=='POST')return null;
   if(role!=='admin')return fail('Chỉ quản trị có quyền giao checklist.',403);
   if(courses.find(c=>c.id===cid)?.status!=='Đang mở')return fail('Khóa học không mở để giao mục mới.');
   if(!Array.isArray(d.learnerIds)||(d.autoAssign?d.learnerIds.length!==0:!d.learnerIds.length||d.learnerIds.length>200)||!text(d.title,2,160)||!text(d.instructions,0,3000)||!validDate(d.dueOn))return fail('Thông tin checklist không hợp lệ.');
   const recipients=d.autoAssign?profiles.filter(p=>eligible(cid,p.id)).map(p=>p.id):[...new Set(d.learnerIds)];
   if(recipients.some(lid=>!enrolled(cid,lid)||!profiles.some(p=>p.id===lid&&p.role==='learner'&&p.account_status==='active')))return fail('Học viên không còn thuộc khóa học.');
   let rule=null;if(d.autoAssign){rule={id:randomUUID(),course_id:cid,created_by:id,title:d.title.trim(),instructions:d.instructions.trim(),due_on:d.dueOn,enabled:true,created_at:now(),stopped_at:null};rules.unshift(rule);}
   const added=recipients.map(lid=>makeItem(cid,lid,id,d.title.trim(),d.instructions.trim(),d.dueOn,rule?.id??null));
   items.unshift(...added);return ok({items:added},201,true);
  }
  if(transition&&method==='POST'){
   const i=items.find(i=>i.id===transition[1]);if(!i)return fail('Không tìm thấy checklist.',404);
   if(d.action==='submit'?(role!=='learner'||i.learner_id!==id||!enrolled(i.course_id,id)||courses.find(c=>c.id===i.course_id)?.status!=='Đang mở'):role!=='admin')return fail('Bạn không có quyền thao tác.',403);
   if(i.revision!==d.expectedRevision)return fail('Mục đã thay đổi, hãy tải lại.',409);
   if(!text(d.note,0,3000)||(d.note.trim().length<3&&!(d.action==='submit'&&d.evidenceFileId))||(d.evidenceFileId&&d.action!=='submit'))return fail('Cần minh chứng hoặc ghi chú.');
   const f=d.evidenceFileId?files.get(d.evidenceFileId):null;if(d.evidenceFileId&&(!f||!f.uploaded_at||f.owner_id!==i.learner_id||f.entity_id!==i.id||f.course_id!==i.course_id))return fail('Tệp sai đối tượng hoặc chưa tải hoàn chỉnh.');
   const state=i.status;
   if(d.action==='submit'&&['Chưa nộp','Yêu cầu sửa'].includes(state))Object.assign(i,{status:'Đã gửi',evidence:d.note.trim(),evidence_file_id:f?.id??null,review_note:'',reviewed_by:null,reviewed_at:null});
   else if(d.action==='approve'&&state==='Đã gửi')Object.assign(i,{status:'Đã duyệt',review_note:d.note.trim(),reviewed_by:id,reviewed_at:now()});
   else if(d.action==='return'&&state==='Đã gửi')Object.assign(i,{status:'Yêu cầu sửa',review_note:d.note.trim(),reviewed_by:id,reviewed_at:now()});
   else if(d.action==='cancel'&&state==='Chưa nộp')Object.assign(i,{status:'Đã hủy',review_note:d.note.trim(),reviewed_by:id,reviewed_at:now()});
   else return fail('Trạng thái không cho phép thao tác.');
   i.revision++;i.updated_at=now();return ok({item:i},200,true);
  }
  if(support){
   if(!support[1]&&method==='POST'){
    if(role!=='learner')return fail('Chỉ học viên được gửi yêu cầu.',403);
    if(!text(d.category,2,80)||!text(d.subject,3,160)||!text(d.message,5,3000))return fail('Vui lòng nhập tiêu đề và mô tả hỗ trợ.');
    const ticket={id:randomUUID(),user_id:id,category:d.category.trim(),subject:d.subject.trim(),message:d.message.trim(),created_at:now(),status:'Đã tiếp nhận',revision:1};
    tickets.unshift(ticket);return ok({ticket},201,true);
   }
   const t=tickets.find(t=>t.id===support[1]);if(!t||role!=='admin'&&t.user_id!==id)return fail('Không tìm thấy yêu cầu.',404);
   if(method==='GET'&&!support[2])return ok({ticket:t,events:events.filter(e=>e.ticket_id===t.id).sort((a,b)=>a.revision-b.revision)});
   if(method==='POST'&&support[2]){
    if(role!=='admin')return fail('Bạn không có quyền phản hồi.',403);
    if(t.revision!==d.expectedRevision)return fail('Yêu cầu đã thay đổi, hãy tải lại.',409);
    if(!['Đang xử lý','Đã đóng'].includes(d.status)||!text(d.message,3,3000)||t.status==='Đã đóng'&&d.status!=='Đang xử lý')return fail('Kiểm tra trạng thái và phản hồi.');
    const previous=t.status;t.status=d.status;t.revision++;
    events.push({id:randomUUID(),ticket_id:t.id,actor_id:id,from_status:previous,to_status:t.status,message:d.message.trim(),created_at:now(),revision:t.revision});
    return ok({ticket:t},200,true);
   }
  }
  return null;
 }
 const storage=()=>{
   const uploaded=[...files.values()].filter(f=>f.uploaded_at && f.bytes);
   return {storageBytes:uploaded.reduce((n,f)=>n+f.bytes.length,0),storageObjects:uploaded.length};
 };
 return {scope,handle,transfer,storage};
}
