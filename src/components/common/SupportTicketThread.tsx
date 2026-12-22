import { useCallback,useEffect,useRef,useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { SupportDetail,SupportUpdateStatus } from '../../../shared/supplemental-workflows';
import type { SupportTicket } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { formatVnDateTime } from '../../utils/lmsHelpers';
import { StatusTag } from './UiPrimitives';
export const supportStatusLabel=(s:string)=>s==='Đã đóng'?'Đã giải quyết':s;
export const supportStatusTone=(s:string)=>s==='Đã đóng'?'success':s==='Đang xử lý'?'accent':'warning';
export const supportTime=(v:string)=>/^\d{2}\/\d{2}\/\d{4}/.test(v)?v:formatVnDateTime(v);
type Props={ticket:SupportTicket;onRunMutation?:(fn:()=>Promise<unknown>,message?:string)=>Promise<boolean>};
export function SupportTicketThread({ticket,onRunMutation}:Props){
 const [detail,setDetail]=useState<SupportDetail|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[expected,setExpected]=useState<number|null>(null);
 const seq=useRef(0);
 const load=useCallback(async()=>{const req=++seq.current;try{const res=await apiClient.getSupportTicket(ticket.id);if(req===seq.current){setDetail(res);setError('');}}catch(e){if(req===seq.current)setError(e instanceof Error?e.message:'Không tải được phản hồi.');}finally{if(req===seq.current)setLoading(false);}},[ticket.id]);
 useEffect(()=>{void load();const timer=setInterval(()=>{if(document.visibilityState==='visible')void load();},15000);return()=>{seq.current++;clearInterval(timer);};},[load,ticket.status]);
 const currentStatus=detail?.ticket.status||ticket.status;
 const revision=detail?.ticket.revision;
 const stale=expected!=null&&revision!==expected;
 async function send(status:SupportUpdateStatus){if(!onRunMutation||!revision||busy||message.trim().length<3||stale)return;setBusy(true);
  try{const ok=await onRunMutation(()=>apiClient.transitionSupportTicket(ticket.id,{expectedRevision:expected??revision,status,message:message.trim()}),'Đã cập nhật yêu cầu hỗ trợ.');if(ok){setMessage('');setExpected(null);}await load();}finally{setBusy(false);}
 }
 return <div className="v4-workflow-form v4-ticket-thread">
  <div className="v4-workflow-detail-title"><h3>{ticket.subject}</h3><StatusTag label={supportStatusLabel(currentStatus)} tone={supportStatusTone(currentStatus)}/></div>
  {onRunMutation&&<p>Học viên: <strong>{ticket.userName}</strong></p>}
  <p className="v4-muted">Mã yêu cầu: {ticket.id}<br/>{ticket.category} · {supportTime(ticket.createdAt)}</p>
  <div className="v4-workflow-message">{ticket.message}</div>
  <div className="v4-workflow-detail-title"><h4>Lịch sử phản hồi</h4><button type="button" className="v4-link" aria-label="Tải lại phản hồi" onClick={()=>void load()}><RefreshCw size={15}/> Tải lại</button></div>
  {error&&<p role="alert" className="v4-workflow-error">{error}</p>}
  {loading&&!detail&&<p role="status" className="v4-muted">Đang tải phản hồi…</p>}
  {detail&&!detail.events.length&&<p className="v4-muted">Chưa có phản hồi trong lịch sử.</p>}
  {detail?.events.map(event=><div className="v4-support-event" key={event.id}><div className="v4-workflow-detail-title"><strong>Bộ phận Đào tạo</strong><small>{supportTime(event.created_at)}</small></div><div><StatusTag label={supportStatusLabel(event.to_status)} tone={supportStatusTone(event.to_status)}/></div><p>{event.message}</p></div>)}
  {onRunMutation&&detail&&<div className="v4-workflow-form v4-ticket-response">
   <label>{currentStatus==='Đã đóng'?'Lý do mở lại yêu cầu':'Phản hồi cho học viên'}<textarea rows={4} maxLength={3000} minLength={3} value={message} disabled={busy} onChange={e=>{if(expected==null)setExpected(revision??null);setMessage(e.target.value);}} placeholder="Nhập nội dung xử lý hoặc hướng dẫn cụ thể"/></label>
   {stale&&<p role="alert">Yêu cầu đã thay đổi trong lúc soạn. <button type="button" className="v4-link" onClick={()=>setExpected(revision??null)}>Xác nhận dùng phiên bản mới</button></p>}
   <div className="v4-workflow-footer">
    {currentStatus==='Đã đóng'?<button className="v4-btn primary" disabled={busy||stale||message.trim().length<3} onClick={()=>void send('Đang xử lý')}>Mở lại yêu cầu</button>:<>
     <button type="button" className="v4-btn" disabled={busy||stale||message.trim().length<3} onClick={()=>void send('Đang xử lý')}>{currentStatus==='Đã tiếp nhận'?'Tiếp nhận & phản hồi':'Gửi phản hồi'}</button>
     <button type="button" className="v4-btn primary" disabled={busy||stale||message.trim().length<3} onClick={()=>void send('Đã đóng')}>Phản hồi & đóng yêu cầu</button>
    </>}
   </div>
  </div>}
 </div>
}
