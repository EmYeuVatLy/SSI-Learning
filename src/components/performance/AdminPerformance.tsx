import { ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, ClipboardCheck, Search, TrendingUp, Users } from 'lucide-react';
import { safePercent, type PerformanceLearner, type PerformanceMentor } from '../../../shared/performance';
import { statusLabel, type adminReport, type Comparison } from './adminReport';
import './adminPerformance.css';

const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const pct = (v: number | null) => v == null ? '—' : format.format(v) + '%';
function ComparisonChart({ bars, mentor, due, multiIntake }: { bars: Comparison[]; mentor: boolean; due:number; multiIntake:boolean }) {
  const max = Math.max(100, ...bars.map(b => Math.ceil(Math.max(b.target ?? 0,b.value ?? 0)/20)*20));
  return <section className="ap-card ap-comparison">
    <h2>{mentor ? 'Báo cáo mentor theo tuần' : 'KPI công bố theo đợt'}</h2>
    <p>{bars.length === 1 ? bars[0].note : 'Thực tế so với mục tiêu'}</p>
    <div className="ap-key"><span>Mục tiêu</span><span>Thực tế</span></div>
    {bars.length ? <div className="ap-plot">
      <div className="ap-axis">{[4,3,2,1,0].map(n => <span key={n}>{n ? pct(n*max/4) : '0'}</span>)}</div>
      <div className="ap-bars">{bars.map(b => {
        const delta = b.target == null || b.value == null ? null : Math.round((b.value-b.target)*10)/10;
        const text = [b.label, 'Mục tiêu ' + pct(b.target), 'Thực tế ' + pct(b.value), b.note].join(' · ');
        return <div key={b.label} role="img" tabIndex={0} aria-label={text} title={text} className="ap-group">
          <div>{[b.target,b.value].map((v,i) => <span key={i} data-missing={v == null || undefined} style={{height: v == null ? undefined : v*100/max + '%'}}><b>{pct(v)}</b></span>)}</div>
          <small>{b.label}</small>
          {delta != null && <span className="ap-gap" data-met={delta >= 0}>
            {delta === 0 ? 'Đạt mục tiêu' : (delta > 0 ? '+' : '−') + format.format(Math.abs(delta)) + ' điểm %'}
          </span>}
        </div>;
      })}</div>
    </div> : <div className="ap-empty">{mentor ? (due ? 'Chưa đủ dữ liệu để phân bổ báo cáo theo tuần.' : 'Chưa có báo cáo mentor đến hạn trong kỳ.') : 'Không có học viên trong phạm vi đã chọn.'}</div>}
    <p className="ap-caption">{mentor ? 'Tuần bắt đầu từ thứ Hai. Mốc 100% khi tất cả báo cáo đều đúng hạn.' : 'Chỉ tính KPI đã công bố. Mục tiêu theo ngưỡng đạt của chương trình.'}</p>
    {multiIntake && <p className="ap-caption">Chọn một đợt để tính cả học viên thuộc nhiều đợt vào biểu đồ.</p>}
  </section>;
}
function Badge({status}: {status:string}) {
  const tone = ['Đạt','Hoạt động'].includes(status) ? 'good' : ['Cần hỗ trợ','Có việc quá hạn'].includes(status) ? 'bad'
    : ['Cần cải thiện','Chờ duyệt'].includes(status) ? 'warn' : 'neutral';
  return <span className="ap-badge" data-tone={tone}>{statusLabel(status)}</span>;
}
function Person({name,code}: {name:string;code:string}) {
  return <div className="ap-person"><span aria-hidden="true">{name.trim().split(/\s+/).slice(-2).map(n=>n[0]).join('').toUpperCase()}</span>
    <div><strong>{name}</strong><small>{code}</small></div></div>;
}
function Rate({value}:{value:number|null}) {
  return value == null ? <>—</> : <div className="ap-rate"><span><i style={{width:Math.max(0,Math.min(100,value))+'%'}}/></span><strong>{pct(value)}</strong></div>;
}
type Props = {
  view: ReturnType<typeof adminReport>; tab: string; search:string; status?:string;
  onSearch:(text:string)=>void; onStatus:(label:string)=>void; onPage:(n:number)=>void;
  onLearners:(id:string)=>void; onMentor:(m:PerformanceMentor)=>void; onLearner:(p:PerformanceLearner)=>void;
};
export function AdminPerformance({view, tab, search, status, onSearch, onStatus, onPage, onLearners, onMentor, onLearner}:Props) {
  const mentor = tab === 'mentors';
  const {report, bars, checklist, onTime, due, reviews, total, pages} = view;
  const {summary:s, statuses, page} = report;
  const base = statuses.reduce((n,row)=> n+row.count,0);
  const cards = mentor ? [
    {label:'Mentor phụ trách', icon:Users, value:total, note:'Theo phạm vi đang xem'},
    {label:'Báo cáo đúng hạn', icon:Check, value:pct(safePercent(onTime,due)), note:due ? onTime+'/'+due+' báo cáo' : 'Chưa có báo cáo đến hạn'},
    {label:'Phản hồi / duyệt', icon:ClipboardCheck, value:reviews, note:'Trong kỳ báo cáo'},
    {label:'Học viên được hướng dẫn', icon:BookOpen, value:s.learners, note:'Theo phân công của đợt'},
  ] : [
    {label:'KPI công bố trung bình', icon:TrendingUp, value:pct(s.kpiAverage), note:s.published+'/'+s.learners+' học viên đã có KPI'},
    {label:'Học viên trong phạm vi', icon:Users, value:s.learners, note:tab === 'team' ? s.overdue+' công việc quá hạn' : 'Có hồ sơ thực tập trong kỳ'},
    {label:'Checklist đã duyệt', icon:Check, value:checklist[1] ? checklist.join('/') : '—', note:'Minh chứng được xác nhận'},
    {label:'Hồ sơ chờ duyệt', icon:ClipboardCheck, value:s.pending, note:'Nhật ký, bài nộp, công và lịch'},
  ];
  const heading = mentor ? 'Hiệu suất mentor' : 'Hiệu suất thực tập sinh';
  return <>
    <div className="ap-stats">{cards.map(({label,icon:Icon,value,note})=><section className="ap-card" key={label}>
      <h2>{label}<Icon size={16} aria-hidden="true"/></h2><strong>{value}</strong><p>{note}</p>
    </section>)}</div>
    <div className="ap-charts">
      <ComparisonChart bars={bars} mentor={mentor} due={due} multiIntake={view.multiIntake}/>
      <section className="ap-card ap-distribution">
        <h2>Phân bổ trạng thái KPI</h2>
        <strong>{base} học viên</strong>
        <div className="ap-strip" aria-hidden="true">{statuses.map(({status:label,count},i)=>count>0 && <i key={label} data-dim={!!status && status!==label || undefined} data-segment={i} style={{flexGrow:count}}/>)}</div>
        {statuses.map(({status:label,count},i)=>label==='Chờ duyệt' && !count && status!==label ? null :
          <button key={label} type="button" disabled={mentor && !count} aria-pressed={status===label} onClick={()=>onStatus(label)}>
            <i data-segment={i}/>{statusLabel(label)}<strong>{count} <small>({pct(safePercent(count,base))})</small></strong>
          </button>)}
        {status && <p className="ap-caption">Phân bổ trước khi lọc trạng thái KPI.</p>}
      </section>
    </div>
    <section className="ap-card ap-directory">
      <header><h2>{heading}</h2><label><Search size={16} aria-hidden="true"/><input type="search" placeholder="Tìm kiếm..." aria-label={'Tìm kiếm trong bảng '+heading} value={search} onChange={e=>onSearch(e.target.value)}/></label></header>
      <div className="ap-table" role="region" aria-label={'Bảng '+heading.toLowerCase()} tabIndex={0}>
        <table><thead><tr>{(mentor ? ['Mentor','Học viên','Đúng hạn','Kết quả','Phản hồi','Trạng thái'] :
          ['Học viên','Đợt','Mentor','KPI','Checklist','Công','Trạng thái']).map(h=><th scope="col" key={h} title={h==='Kết quả'?'Tỷ lệ báo cáo đúng hạn':undefined}>{h}</th>)}
          <th scope="col"><span className="sr-only">Chi tiết</span></th></tr></thead>
          <tbody key={JSON.stringify([tab,page,status,search])}>{mentor ? report.mentors.map(m=><tr key={m.id}>
            <td><Person name={m.name} code={m.code}/></td>
            <td><button disabled={!m.learners} className="ap-count" aria-label={m.learners+' TTS'} onClick={()=>onLearners(m.id)}>{m.learners}</button></td>
            <td>{m.due ? m.reported_on_time+'/'+m.due : '—'}</td>
            <td><Rate value={safePercent(m.reported_on_time,m.due)}/></td>
            <td>{m.reviews}</td><td><Badge status={m.activity}/></td>
            <td><button className="ap-link" onClick={()=>onMentor(m)} aria-label={'Xem mentor '+m.code}>Chi tiết <ArrowRight size={14}/></button></td>
          </tr>) : report.rows.map(p=><tr key={p.id}>
            <td><Person name={p.name} code={p.code}/></td><td>{p.intakeCodes || '—'}</td><td>{p.mentorNames || '—'}</td>
            <td><Rate value={p.kpi}/>{tab==='team' && p.period_label && <small>{p.period_label}</small>}</td>
            <td>{p.checklist_total ? p.checklist_done+'/'+p.checklist_total : '—'}</td>
            <td>{p.attendance_confirmed} ngày{tab==='team' && p.attendance_pending>0 && <small>{p.attendance_pending} chờ duyệt</small>}</td>
            <td><Badge status={p.status}/>{tab==='team' && p.assignments_overdue+p.tasks_overdue>0 && <small>{p.assignments_overdue+p.tasks_overdue} việc quá hạn</small>}</td>
            <td><button className="ap-link" onClick={()=>onLearner(p)} aria-label={'Xem dashboard '+p.code}>Chi tiết <ArrowRight size={14}/></button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {!total && <p className="ap-empty" role="status">Không có {mentor ? 'mentor':'học viên'} phù hợp bộ lọc.</p>}
      <footer><span aria-live="polite">Hiển thị {mentor?report.mentors.length:report.rows.length}{pages>1?' / '+total:''} bản ghi</span>
        <div>{pages>1 && <button aria-label="Trang trước" disabled={page<=1} onClick={()=>onPage(page-1)}><ChevronLeft size={16}/></button>}
          Trang {page} / {pages}
          {pages>1 && <button aria-label="Trang sau" disabled={page>=pages} onClick={()=>onPage(page+1)}><ChevronRight size={16}/></button>}</div></footer>
    </section>
  </>;
}
