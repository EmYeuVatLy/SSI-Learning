import {useCallback,useEffect,useRef,useState} from 'react';
import {ClipboardCheck,Plus,RefreshCw,Paperclip,Download} from 'lucide-react';
import type { Course,UserProfile } from '../../types/lms';
import type { SupplementalAction,SupplementalItem,SupplementalStatus,SupplementalRule } from '../../../shared/supplemental-workflows';
import {apiClient} from '../../services/apiClient';
import {formatVnDate} from '../../utils/lmsHelpers';
import {Modal,Panel,StatusTag} from './UiPrimitives';

const tone=(s:SupplementalStatus)=>s==='Đã duyệt'?'success':s==='Yêu cầu sửa'?'danger':s==='Đã gửi'?'warning':'neutral';
const actions:Record<SupplementalAction,string>={submit:'Nộp minh chứng',approve:'Duyệt checklist',return:'Yêu cầu sửa',cancel:'Hủy giao việc'};
type Props={course:Course;actor:UserProfile;learners:UserProfile[];onRunMutation:(fn:()=>Promise<unknown>,message?:string)=>Promise<boolean>};
export function SupplementalChecklistPanel({course,actor,learners,onRunMutation}:Props){
 const staff=actor.role==='admin'||actor.role==='mentor';
 const [items,setItems]=useState<SupplementalItem[]>([]),[rules,setRules]=useState<SupplementalRule[]>([]),[stopRule,setStopRule]=useState<SupplementalRule|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [filter,setFilter]=useState('all'),[learnerFilter,setLearnerFilter]=useState('all');
 const [createOpen,setCreateOpen]=useState(false),[targetLearner,setTargetLearner]=useState('all'),[title,setTitle]=useState(''),[instructions,setInstructions]=useState(''),[due,setDue]=useState('');
 const [detailId,setDetailId]=useState<string|null>(null),[action,setAction]=useState<SupplementalAction|null>(null),[expected,setExpected]=useState(0),[note,setNote]=useState(''),[busy,setBusy]=useState(false);
 const [file,setFile]=useState<File|null>(null),[fileRef,setFileRef]=useState<{fileId:string;name:string}|null>(null),[fileError,setFileError]=useState('');
 const request=useRef(0),mutation=useRef(false);
 const accept='.pdf,.doc,.docx,.xlsx,.txt,.csv,.png,.jpg,.jpeg';

 const load=useCallback(async()=>{
  const id=++request.current;
  try{const r=await apiClient.listSupplementalChecklist(course.id);if(id===request.current){setItems(r.items);setRules(r.rules??[]);setError('');}}
  catch(e){if(id===request.current)setError(e instanceof Error?e.message:'Không tải được checklist bổ sung.');}
  finally{if(id===request.current)setLoading(false);}
 },[course.id]);
 useEffect(()=>{setLoading(true);setItems([]);setRules([]);void load();const timer=setInterval(()=>{if(document.visibilityState==='visible')void load();},15000);return()=>{request.current++;clearInterval(timer);};},[load]);
 const available=learners.filter(u=>u.accountStatus==='active'&&u.role==='learner');
 const autoAssign=targetLearner==='all_future';
 const selectedIds=targetLearner==='all'?available.map(u=>u.id):available.filter(u=>u.id===targetLearner).map(u=>u.id);
 const active=items.filter(i=>i.status!=='Đã hủy'),shown=items.filter(i=>(filter==='all'||i.status===filter)&&(learnerFilter==='all'||i.learner_id===learnerFilter));
 const detail=items.find(i=>i.id===detailId);
 const learnerName=(id:string)=>learners.find(u=>u.id===id)?.name||(actor.id===id?actor.name:id);
 const openDetail=(i:SupplementalItem)=>{setDetailId(i.id);setAction(null);setNote('');setFile(null);setFileRef(null);setFileError('');setExpected(i.revision);};
 const chooseAction=(a:SupplementalAction,i:SupplementalItem)=>{setAction(a);setExpected(i.revision);setNote(a==='submit'?i.evidence:'');setFile(null);setFileError('');setFileRef(a==='submit'&&i.evidence_file_id?{fileId:i.evidence_file_id,name:i.evidence_file_name||'Minh chứng đã nộp'}:null);};
 const canCreate=course.status==='Đang mở'&&(autoAssign||selectedIds.length>0&&selectedIds.length<=200)&&title.trim().length>=2;
 const canTransition=!!detail&&!!action&&detail.revision===expected&&(action==='submit'?(course.status==='Đang mở'&&!fileError&&(note.trim().length>=3||!!file||!!fileRef)):note.trim().length>=3);
 async function create(e:React.FormEvent){e.preventDefault();if(mutation.current||!canCreate)return;mutation.current=true;setBusy(true);
  try{if(await onRunMutation(()=>apiClient.createSupplementalChecklist(course.id,{learnerIds:autoAssign?[]:selectedIds,title:title.trim(),instructions:instructions.trim(),dueOn:due||null,autoAssign}),'Đã giao checklist bổ sung.')){setCreateOpen(false);await load();setFilter('all');setLearnerFilter('all');}}finally{mutation.current=false;setBusy(false);}
 }
 async function transition(e:React.FormEvent){e.preventDefault();if(!detail||!action||mutation.current||!canTransition)return;mutation.current=true;setBusy(true);setFileError('');
  try{
   const ok=await onRunMutation(async()=>{
    let ref=fileRef;
    if(action==='submit'&&file){ref=await apiClient.uploadPrivateFile(file,{entityType:'supplemental_evidence',entityId:detail.id,courseId:course.id});setFileRef(ref);setFile(null);}
    return apiClient.transitionSupplementalChecklist(detail.id,{expectedRevision:expected,action,note:note.trim(),evidenceFileId:action==='submit'?ref?.fileId??null:null});
   },'Đã cập nhật checklist bổ sung.');
   if(ok){setAction(null);setNote('');setFile(null);setFileRef(null);}
   await load();
  }finally{mutation.current=false;setBusy(false);}
 }
 async function stop(){if(!stopRule||mutation.current)return;mutation.current=true;setBusy(true);try{if(await onRunMutation(()=>apiClient.stopSupplementalRule(stopRule.id),'Đã dừng tự động giao.')){setStopRule(null);await load();}}finally{mutation.current=false;setBusy(false);}}
 async function download(id:string){try{const res=await apiClient.getFileDownloadUrl(id);const link=document.createElement('a');link.href=res.downloadUrl;link.download=res.originalName;link.target='_blank';link.rel='noopener noreferrer';document.body.appendChild(link);link.click();link.remove();}catch(e){await onRunMutation(async()=>{throw e;});}}
 function selectFile(selected:File|null){setFileError('');if(!selected)return;
  if(!selected.size||selected.size>15*1024*1024){setFileError('Chọn tệp có dung lượng từ 1 byte đến 15 MB.');return;}
  if(!accept.split(',').some(ext=>selected.name.toLowerCase().endsWith(ext))){setFileError('Định dạng tệp không được hỗ trợ.');return;}
  setFile(selected);
 }
 return <Panel className="v4-card v4-workflow-panel">
  <div className="v4-card-head v4-workflow-head"><div><h2>Checklist bổ sung</h2><p className="v4-muted">Không tính vào KPI số 11 hoặc điều kiện hoàn thành khóa học.</p>{course.status!=='Đang mở'&&<p className="v4-muted">Khóa học không mở để giao hoặc nộp mục mới.</p>}</div><div className="v4-actions">
   <button type="button" className="v4-btn" aria-label="Tải lại checklist bổ sung" onClick={()=>void load()}><RefreshCw size={16}/> Tải lại</button>
   {staff&&course.status==='Đang mở'&&<button type="button" className="v4-btn primary" onClick={()=>{setTitle('');setInstructions('');setDue('');setTargetLearner('all');setCreateOpen(true)}}><Plus size={17}/> Thêm checklist</button>}
  </div></div>
  <div className="v4-workflow-summary"><div><span>Đã giao</span><strong>{active.length}</strong></div><div><span>Chờ duyệt</span><strong>{active.filter(i=>i.status==='Đã gửi').length}</strong></div><div><span>Đã duyệt</span><strong>{active.filter(i=>i.status==='Đã duyệt').length}</strong></div></div>
  <div className="v4-workflow-toolbar"><select aria-label="Trạng thái checklist bổ sung" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Tất cả trạng thái</option>{(['Chưa nộp','Đã gửi','Yêu cầu sửa','Đã duyệt','Đã hủy'] as const).map(s=><option key={s}>{s}</option>)}</select>
   {staff&&<select aria-label="Lọc học viên checklist" value={learnerFilter} onChange={e=>setLearnerFilter(e.target.value)}><option value="all">Tất cả học viên</option>{Array.from(new Set([...available.map(u=>u.id),...items.map(i=>i.learner_id)])).map(id=><option key={id} value={id}>{learnerName(id)}</option>)}</select>}</div>
  {error&&<div role="alert" className="v4-workflow-error">{error}</div>}
  {!loading&&shown.length>0?<div className="overflow-x-auto"><table className="v4-workflow-table"><thead><tr><th>Nội dung</th>{staff&&<th>Học viên</th>}<th>Hạn hoàn thành</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>
   {shown.map(i=><tr key={i.id}><td><strong>{i.title}</strong>{i.instructions&&<small>{i.instructions}</small>}</td>{staff&&<td>{learnerName(i.learner_id)}</td>}<td>{i.due_on?formatVnDate(i.due_on):'—'}</td><td><StatusTag label={i.status} tone={tone(i.status)}/></td><td><button type="button" className="v4-link" onClick={()=>openDetail(i)}>{!staff&&course.status==='Đang mở'&&['Chưa nộp','Yêu cầu sửa'].includes(i.status)?'Nộp minh chứng':staff&&i.status==='Đã gửi'?'Xem & duyệt':'Chi tiết'}</button></td></tr>)}
  </tbody></table></div>:!error&&<div className="v4-workflow-empty"><ClipboardCheck size={24}/><strong>{loading?'Đang tải checklist…':'Không có checklist phù hợp'}</strong></div>}
  {staff&&rules.filter(r=>r.enabled).length>0&&<div className="v4-workflow-rules"><h3>Tự động giao cho học viên mới</h3>{rules.filter(r=>r.enabled).map(r=><div className="v4-workflow-rule" key={r.id}><span><strong>{r.title}</strong><small>{r.due_on?'Hạn '+formatVnDate(r.due_on):'Không đặt hạn'}</small></span><StatusTag label="Đang áp dụng" tone="success"/><button type="button" className="v4-link" onClick={()=>setStopRule(r)}>Dừng tự động giao</button></div>)}</div>}
  <Modal open={!!stopRule} title="Dừng tự động giao checklist" onClose={()=>{if(!busy)setStopRule(null)}}>{stopRule&&<div className="v4-workflow-form"><div className="v4-workflow-message"><strong>{stopRule.title}</strong><p>Học viên ghi danh sau sẽ không nhận mục này. Các mục đã giao vẫn được giữ nguyên.</p></div><div className="v4-workflow-footer"><button className="v4-btn" disabled={busy} onClick={()=>setStopRule(null)}>Hủy</button><button className="v4-btn primary" disabled={busy} onClick={()=>void stop()}>Dừng tự động giao</button></div></div>}</Modal>
  <Modal open={createOpen} title="Giao checklist bổ sung" onClose={()=>{if(!busy)setCreateOpen(false)}}>
   <form className="v4-workflow-form" onSubmit={create}>
    <label>Giao cho<select required value={targetLearner} onChange={e=>setTargetLearner(e.target.value)}><option value="all">Tất cả học viên hiện tại ({available.length})</option><option value="all_future">Cả lớp, bao gồm học viên ghi danh sau</option>{available.map(u=><option key={u.id} value={u.id}>{u.name} · {u.code}</option>)}</select></label>
    {autoAssign&&<p className="v4-muted">Mỗi học viên nhận mục này một lần, cùng hạn hoàn thành. Có thể dừng giao tự động bất cứ lúc nào.</p>}
    <label>Tên checklist<input required minLength={2} maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Ví dụ: Chuẩn bị bản tóm tắt ngành"/></label>
    <label>Yêu cầu & minh chứng<textarea rows={4} maxLength={3000} value={instructions} onChange={e=>setInstructions(e.target.value)} placeholder="Nội dung cần thực hiện và cách nộp minh chứng"/></label>
    <label>Hạn hoàn thành (không bắt buộc)<input type="date" value={due} onChange={e=>setDue(e.target.value)}/></label>
    {selectedIds.length>200&&<p role="alert">Tối đa 200 học viên mỗi lần giao. Chọn từng học viên nếu vượt quá giới hạn.</p>}
    <div className="v4-workflow-footer"><button type="button" className="v4-btn" disabled={busy} onClick={()=>setCreateOpen(false)}>Hủy</button><button type="submit" className="v4-btn primary" disabled={busy||!canCreate}>{busy?'Đang giao…':'Giao checklist'}</button></div>
   </form>
  </Modal>
  <Modal open={!!detail} title="Chi tiết checklist bổ sung" onClose={()=>{if(!busy){setDetailId(null);setAction(null)}}}>
   {detail&&<div className="v4-workflow-form"><div className="v4-workflow-detail-title"><h3>{detail.title}</h3><StatusTag label={detail.status} tone={tone(detail.status)}/></div>
    {staff&&<p>Học viên: <strong>{learnerName(detail.learner_id)}</strong></p>}
    {detail.instructions&&<div className="v4-workflow-message">{detail.instructions}</div>}
    <p>Hạn hoàn thành: {detail.due_on?formatVnDate(detail.due_on):'Không đặt hạn'}</p>
    {(detail.evidence||detail.evidence_file_id)&&<div><h4>Minh chứng đã nộp</h4>{detail.evidence&&<div className="v4-workflow-message">{detail.evidence}</div>}{detail.evidence_file_id&&<button type="button" className="v4-workflow-attachment" onClick={()=>void download(detail.evidence_file_id!)}><Paperclip size={17}/><span>{detail.evidence_file_name||'Tệp minh chứng'}</span><Download size={17}/></button>}</div>}
    {detail.review_note&&<div><h4>Phản hồi người duyệt</h4><div className="v4-workflow-message">{detail.review_note}</div></div>}
    {!action&&<div className="v4-actions">
     {!staff&&course.status==='Đang mở'&&['Chưa nộp','Yêu cầu sửa'].includes(detail.status)&&<button className="v4-btn primary" type="button" onClick={()=>chooseAction('submit',detail)}>Nộp minh chứng</button>}
     {staff&&detail.status==='Đã gửi'&&<><button className="v4-btn" type="button" onClick={()=>chooseAction('return',detail)}>Yêu cầu sửa</button><button className="v4-btn primary" type="button" onClick={()=>chooseAction('approve',detail)}>Duyệt checklist</button></>}
     {staff&&detail.status==='Chưa nộp'&&<button className="v4-btn" type="button" onClick={()=>chooseAction('cancel',detail)}>Hủy giao việc</button>}
    </div>}
    {action&&<form className="v4-workflow-form" onSubmit={transition}>
      {detail.revision!==expected&&<p role="alert">Mục đã thay đổi. Hủy thao tác và mở lại nội dung mới nhất.</p>}
      <label>{action==='submit'?'Minh chứng (văn bản hoặc liên kết)':'Ghi chú / lý do'}<textarea required={action!=='submit'||!file&&!fileRef} minLength={action==='submit'&&(file||fileRef)?0:3} maxLength={3000} rows={4} value={note} onChange={e=>setNote(e.target.value)}/></label>
      {action==='submit'&&<div className="v4-workflow-upload"><label>Tệp đính kèm (tối đa 15 MB)<input type="file" accept={accept} disabled={busy} onChange={e=>{selectFile(e.target.files?.[0]??null);e.target.value='';}}/></label>{(file||fileRef)&&<div className="v4-workflow-attachment"><Paperclip size={17}/><span>{file?.name||fileRef?.name}</span><button type="button" className="v4-link" disabled={busy} onClick={()=>{setFile(null);setFileRef(null);setFileError('');}}>Bỏ tệp</button></div>}{fileError&&<p role="alert" className="v4-workflow-error">{fileError} <button type="button" className="v4-link" onClick={()=>setFileError('')}>Bỏ qua</button></p>}<p className="v4-muted">Tệp chỉ được chia sẻ với người có quyền duyệt sau khi nộp thành công.</p></div>}
      <div className="v4-workflow-footer"><button className="v4-btn" type="button" disabled={busy} onClick={()=>setAction(null)}>Quay lại</button><button type="submit" className="v4-btn primary" disabled={busy||!canTransition}>{busy?'Đang lưu…':actions[action]}</button></div>
    </form>}
   </div>}
  </Modal>
 </Panel>
}
