import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { buildSafeCsv } from '../../../shared/csv';
import { exportReportCsv } from '../../services/reportExport';
import type { LmsStoreState } from '../../types/lms';
import { formatVnDateTime } from '../../utils/lmsHelpers';
import { Modal } from '../common/UiPrimitives';

export function SettingsTable<T>({columns, rows, render, empty, name}: {
  columns: string[]; rows: T[]; render: (row:T)=>ReactNode; empty:string; name:string;
}) {
  const [index, setIndex] = useState(1);
  const size = 12, pages = Math.max(1,Math.ceil(rows.length/size));
  const page = Math.min(index,pages);
  const visible = rows.slice((page-1)*size,page*size);
  return <>
    <div className="cfg-table" role="region" tabIndex={0} aria-label={name}>
      <table>
        <thead><tr>{columns.map(c=><th key={c} scope="col">{c || <span className="sr-only">Thao tác</span>}</th>)}</tr></thead>
        <tbody key={page} className="ssi-table-change">{visible.map(render)}</tbody>
      </table>
    </div>
    {!visible.length && <p className="cfg-empty">{empty}</p>}
    <footer className="cfg-footer">
      <span>Hiển thị {visible.length}{pages>1 ? ' / '+rows.length : ''} bản ghi</span>
      <div>{pages>1 && <button aria-label="Trang trước" disabled={page===1} onClick={()=>setIndex(page-1)}><ChevronLeft size={16}/></button>}
        Trang {page} / {pages}
        {pages>1 && <button aria-label="Trang sau" disabled={page===pages} onClick={()=>setIndex(page+1)}><ChevronRight size={16}/></button>}
      </div>
    </footer>
  </>;
}

const headings = ['Thời gian','Người thực hiện','Hành động','Đối tượng','Lý do'];
const normalize = (value:string) => value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d');

export function SettingsAudit({state}:{state:LmsStoreState}) {
  const [query,setQuery] = useState('');
  const [selected,setSelected] = useState('');
  const [exporting,setExporting] = useState(false);
  const [error,setError] = useState('');
  const users = new Map(state.users.map(user=>[user.id,user]));
  const labels = new Map([
    ['due','Nhắc hạn'], ['attendance_shift','Ca chấm công'], ['journal_deadline','Hạn nhật ký'],
    ...state.cohorts.map(c=>[c.id,c.code] as const),
    ...state.courses.map(c=>[c.id,c.code] as const),
    ...state.users.map(u=>[u.id,u.code] as const),
    ...state.weeklyJournals.map(j=>[j.id,j.periodLabel] as const),
  ]);
  const logs = [...state.auditLogs].sort((a,b)=>Date.parse(b.serverTime)-Date.parse(a.serverTime)).map(log=>{
    const actor = log.actorId ? users.get(log.actorId) : null;
    const name = actor?.name || (log.actorId ? 'Tài khoản không còn hiển thị' : 'Hệ thống');
    const cells = [formatVnDateTime(log.serverTime),name,log.action,labels.get(log.entityId)||log.entityId||log.entityType,log.reason || '—'];
    return {log,cells,actor};
  });
  const needle = normalize(query);
  const rows = logs.filter(({log,cells,actor})=>normalize([...cells,actor?.code,log.actorId,log.entityType,log.entityId,log.id].join(' ')).includes(needle));
  const detail = logs.find(r=>r.log.id===selected);
  async function download() {
    if (!rows.length || exporting) return;
    setExporting(true);
    setError('');
    try {
      const csv = buildSafeCsv([...headings,'Loại đối tượng','Mã đối tượng','Mã bản ghi'],
        rows.map(({log,cells})=>[...cells,log.entityType,log.entityId,log.id]));
      await exportReportCsv(csv,'SSI-audit-'+state.serverVnNow.date+'.csv');
    } catch { setError('Không thể xuất nhật ký. Vui lòng thử lại.'); }
    finally { setExporting(false); }
  }
  return <>
    <section className="cfg-panel cfg-audit">
      <header><h2>Nhật ký Audit hệ thống</h2><span className="cfg-code">Chỉ đọc</span></header>
      <SettingsTable key={needle} name="Nhật ký Audit" columns={[...headings,'']} rows={rows}
        empty={needle?'Không có bản ghi phù hợp.':'Chưa có bản ghi kiểm toán.'}
        render={({log,cells})=><tr key={log.id}>
          {cells.map((value,i)=><td key={headings[i]}>{i===2?<span className="cfg-code">{value}</span>:value}</td>)}
          <td><button className="cfg-link" onClick={()=>setSelected(log.id)}>Chi tiết</button></td>
        </tr>}/>
    </section>
    <div className="cfg-tools">
      <label><Search size={16}/><input type="search" aria-label="Tìm kiếm nhật ký Audit" placeholder="Tìm kiếm..." value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <button className="cfg-btn" onClick={download} disabled={!rows.length || exporting}><Download size={16}/>Xuất CSV</button>
      {logs.length>=150 && <small>Phạm vi tìm kiếm và xuất CSV gồm 150 bản ghi gần nhất.</small>}
    </div>
    {error && <p role="alert">{error}</p>}
    {detail && <Modal open title="Chi tiết nhật ký Audit" onClose={()=>setSelected('')}>
      <dl className="cfg-detail">
        {detail.cells.map((value,i)=><div key={headings[i]}><dt>{headings[i]}</dt><dd>{value}{i===1 && detail.actor && ' · '+detail.actor.code}</dd></div>)}
        <div><dt>Loại đối tượng</dt><dd>{detail.log.entityType}</dd></div>
        <div><dt>Mã đối tượng</dt><dd>{detail.log.entityId || '—'}</dd></div>
        <div><dt>Mã bản ghi</dt><dd>{detail.log.id}</dd></div>
      </dl>
    </Modal>}
  </>;
}
