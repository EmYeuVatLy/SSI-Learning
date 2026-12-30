import {useState} from 'react';
import {MessageSquareText,Search} from 'lucide-react';
import type {SupportTicket} from '../../types/lms';
import {Panel,Modal,StatusTag} from '../common/UiPrimitives';
import {SupportTicketThread,supportStatusLabel,supportStatusTone,supportTime} from '../common/SupportTicketThread';
type Props={tickets:SupportTicket[];onRunMutation:(fn:()=>Promise<unknown>,message?:string)=>Promise<boolean>};
export function AdminSupportInbox({tickets,onRunMutation}:Props){
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[selectedId,setSelectedId]=useState<string|null>(null);
 const list=tickets.filter(t=>(filter==='all'||t.status===filter)&&[t.subject,t.userName,t.category,t.id].join(' ').toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')));
 const toKey=(s:string)=>{const m=/^(\d{2})\/(\d{2})\/(\d{4})(.*)$/.exec(s);return m?m[3]+'-'+m[2]+'-'+m[1]+m[4]:s;};
 list.sort((a,b)=>toKey(b.createdAt).localeCompare(toKey(a.createdAt)));
 const selected=tickets.find(t=>t.id===selectedId);
 const statuses=[['all','Tất cả'],['Đã tiếp nhận','Chờ xử lý'],['Đang xử lý','Đang xử lý'],['Đã đóng','Đã giải quyết']] as const;
 return <Panel className="v4-card v4-workflow-panel"><div className="v4-card-head v4-workflow-head"><h2>Yêu cầu hỗ trợ học viên</h2><span className="v4-muted">{tickets.filter(t=>t.status!=='Đã đóng').length} đang mở</span></div>
  <div className="v4-workflow-summary">{statuses.slice(1).map(([key,label])=><div key={key}><span>{label}</span><strong>{tickets.filter(t=>t.status===key).length}</strong></div>)}</div>
  <div className="v4-workflow-toolbar" data-report-filter><div className="v4-support-search"><Search size={17}/><input aria-label="Tìm yêu cầu hỗ trợ" type="search" placeholder="Tìm tiêu đề hoặc học viên" value={query} onChange={e=>setQuery(e.target.value)}/></div><select aria-label="Lọc trạng thái hỗ trợ" value={filter} onChange={e=>setFilter(e.target.value)}>{statuses.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
  {list.length?<div className="overflow-x-auto"><table className="v4-workflow-table"><thead><tr><th>Yêu cầu</th><th>Học viên</th><th>Thời gian</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody className="ssi-table-change" key={filter}>{list.map(t=><tr key={t.id}><td><strong>{t.subject}</strong><small>{t.category}</small></td><td>{t.userName}</td><td>{supportTime(t.createdAt)}</td><td><StatusTag label={supportStatusLabel(t.status)} tone={supportStatusTone(t.status)}/></td><td><button type="button" className="v4-link" onClick={()=>setSelectedId(t.id)}>{t.status==='Đã đóng'?'Chi tiết':'Xử lý'}</button></td></tr>)}</tbody></table></div>:<div className="v4-workflow-empty"><MessageSquareText size={24}/><strong>Không có yêu cầu phù hợp</strong></div>}
  <Modal open={!!selected} title="Xử lý yêu cầu hỗ trợ" maxWidth="max-w-2xl" onClose={()=>setSelectedId(null)}>{selected&&<SupportTicketThread key={selected.id} ticket={selected} onRunMutation={onRunMutation}/>}</Modal>
 </Panel>
}
