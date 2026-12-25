import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Check, Clock, RefreshCw } from 'lucide-react';
import { DEFAULT_SHIFT_CONFIG } from '../../../shared/time';
import { WEEK_DAYS } from '../../../shared/internship-policy';
import { trainingSettingsSchema, type TrainingSettings } from '../../../shared/program-config';
import type { BackendHealthStatus, LmsStoreState } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { formatVnDateTime } from '../../utils/lmsHelpers';
import { Modal } from '../common/UiPrimitives';
import { SettingsAudit, SettingsTable } from './SettingsAudit';
import './adminSettings.css';

type Props = {
  state:LmsStoreState;
  health:BackendHealthStatus | null;
  onSave:(changes:TrainingSettings)=>Promise<boolean>;
  onManagerScopeChange:(intakeId:string,managerId:string,isActive:boolean)=>Promise<boolean>;
  onRunReminders:()=>Promise<number|null>;
};
const sections = [
  ['operations','Trạng thái hệ thống'],['config','Cấu hình đào tạo'],['scope','Phân quyền'],
  ['reminders','Nhắc hạn'],['audit','Nhật ký Audit'],
] as const;
const pad = (v:unknown)=>String(v).padStart(2,'0');
function settings(state:LmsStoreState) {
  const shift = state.systemSettings.attendance_shift || {};
  const deadline = state.systemSettings.journal_deadline;
  const versions = state.programVersions.filter(v=>state.cohorts.some(c=>c.programVersionId===v.id));
  const defaults = versions.map(v=>{
    const kpi = v.rawConfig?.kpi as Record<string,unknown> | undefined;
    return {day:String(kpi?.journalDeadlineDay || 'Chủ nhật'),time:String(kpi?.journalDeadlineTime || '20:00')};
  });
  const multiple = !deadline && defaults.some(d=>d.day!==defaults[0].day || d.time!==defaults[0].time);
  return {
    shiftName:String(shift.shiftName || DEFAULT_SHIFT_CONFIG.shiftName),
    shiftStart:String(shift.shiftStart || DEFAULT_SHIFT_CONFIG.shiftStart),
    shiftEnd:String(shift.shiftEnd || DEFAULT_SHIFT_CONFIG.shiftEnd),
    lateThreshold:String(shift.lateThreshold || DEFAULT_SHIFT_CONFIG.lateThreshold),
    minAttendancePercent:String(shift.minAttendancePercent ?? DEFAULT_SHIFT_CONFIG.minAttendancePercent),
    day:multiple ? '' : String(deadline?.dayOfWeek || defaults[0]?.day || 'Chủ nhật'),
    time:deadline ? pad(deadline.hour)+':'+pad(deadline.minute) : multiple ? '' : defaults[0]?.time || '20:00',
  };
}

function Operations({health,state}:Pick<Props,'health'|'state'>) {
  const [data,setData] = useState<Awaited<ReturnType<typeof apiClient.getOperations>> | null>(null);
  const [backend,setBackend] = useState(health);
  const [loading,setLoading] = useState(true);
  const [revision,setRevision] = useState(0);
  useEffect(()=>{
    let live = true;
    setLoading(true);
    void Promise.allSettled([apiClient.getOperations(), apiClient.getHealth()]).then(([ops,status])=>{
      if(!live) return;
      setData(ops.status==='fulfilled' ? ops.value : null);
      setBackend(status.status==='fulfilled' ? status.value : null);
      setLoading(false);
    });
    return ()=>{live=false;};
  },[revision]);
  const m = data?.metrics, cron = m?.cron;
  const now = m?.checkedAt || backend?.serverVnNow?.isoUtc || state.serverVnNow.isoUtc;
  const age = cron?.lastFinishedAt ? Date.parse(now)-Date.parse(cron.lastFinishedAt) : Infinity;
  const cronOk = cron?.active && cron.lastStatus==='succeeded' && age>=0 && age<900000;
  const db = data?.readiness.checks?.database ?? data?.readiness.ok;
  const storage = data?.readiness.checks?.storage ?? data?.readiness.ok;
  const size = (n?:number|null)=>n==null?'—':(n/1e6).toFixed(2)+' MB';
  const status = (ok?:boolean)=>ok==null?'Chưa xác nhận':ok?'Sẵn sàng':'Cần kiểm tra';
  const stats = [
    {label:'Database',value:size(m?.databaseBytes),note:status(db),icon:Check},
    {label:'Storage',value:size(m?.storageBytes),note:m ? m.storageObjects+' tệp riêng' : 'Chưa có số liệu',icon:BookOpen},
    {label:'Cron',value:cronOk?'Hoạt động':cron?.active?'Cần kiểm tra':cron?'Đã tắt':'—',
      note:cron?.lastFinishedAt?'Lần cuối · '+formatVnDateTime(cron.lastFinishedAt):'Chưa ghi nhận lần chạy',icon:Clock},
    {label:'API 5xx',value:data?.api.failures ?? '—',note:'Instance hiện tại',icon:Check},
  ];
  const rows = [
    ['Database & Auth', status(db),data?.api.scope==='local'||backend?.storageBucket==='qa'?'Máy chủ cục bộ':backend?.configured?'Supabase':'Chưa xác nhận'],
    ['Kho tệp riêng',status(storage),backend?.storageBucket==='qa'?'Tệp cục bộ':backend?.storageBucket || '—'],
    ['Google Allowlist',!backend?'Chưa xác nhận':backend.googleOAuthConfigured?'Đã cấu hình':'Chưa bật',
      !backend?'—':backend.googleOAuthConfigured?'Đăng nhập Google':'Đăng nhập nội bộ'],
    ['Giờ hệ thống','UTC+7',formatVnDateTime(now)],
  ];
  return <>
    <div className="cfg-stats" aria-busy={loading}>
      {stats.map(({icon:Icon,label,value,note})=><section className="cfg-panel" key={label}>
        <h2>{label}<Icon size={16} aria-hidden="true"/></h2><strong>{value}</strong><small>{note}</small>
      </section>)}
    </div>
    <section className="cfg-panel cfg-infra">
      <header><h2>Trạng thái hạ tầng máy chủ</h2>
        <button type="button" className="cfg-btn cfg-small" disabled={loading} onClick={()=>setRevision(v=>v+1)}>
          <RefreshCw size={14}/>{loading?'Đang kiểm tra…':'Kiểm tra lại'}
        </button>
      </header>
      {!loading && (!data || !backend) && <p role="alert">Không đọc được đầy đủ trạng thái máy chủ. Vui lòng kiểm tra lại.</p>}
      <SettingsTable columns={['Dịch vụ','Trạng thái','Chi tiết']} rows={rows} name="Trạng thái hạ tầng" empty=""
        render={([name,value,detail])=><tr key={name}><td>{name}</td><td>
          <span className="cfg-tag" data-tone={value==='UTC+7'?'blue':value==='Sẵn sàng'||value==='Đã cấu hình'?'green':value==='Cần kiểm tra'?'red':''}>{value}</span>
        </td><td>{detail}</td></tr>}/>
    </section>
  </>;
}

function ManagerScope({state,onManagerScopeChange}:Pick<Props,'state'|'onManagerScopeChange'>) {
  const managers = state.users.filter(u=>u.role==='manager' && u.accountStatus==='active' && !u.archivedAt);
  const [manager,setManager] = useState('');
  const [intake,setIntake] = useState('');
  const [busy,setBusy] = useState(false);
  const scopes = state.managerScopes ?? [];
  const assigned = scopes.some(s=>s.intakeId===intake && s.managerId===manager && s.isActive);
  const valid = managers.some(m=>m.id===manager) && state.cohorts.some(c=>c.id===intake);
  async function change(cid:string,uid:string,active:boolean) {
    if(busy) return;
    setBusy(true);
    try { await onManagerScopeChange(cid,uid,active); }
    finally { setBusy(false); }
  }
  return <section className="cfg-panel">
    <div className="cfg-body" data-report-filter>
      <h2>Phạm vi báo cáo của quản lý</h2>
      <div className="cfg-fields">
        <label>Tài khoản quản lý<select value={manager} disabled={busy||!managers.length} onChange={e=>setManager(e.target.value)}>
          <option value="">{managers.length?'Chọn quản lý':'Chưa có tài khoản quản lý'}</option>
          {managers.map(u=><option value={u.id} key={u.id}>{u.name} · {u.code}</option>)}
        </select></label>
        <label>Đợt được xem báo cáo<select value={intake} disabled={busy||!state.cohorts.length} onChange={e=>setIntake(e.target.value)}>
          <option value="">Chọn đợt</option>
          {state.cohorts.map(c=><option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
        </select></label>
      </div>
      <div className="cfg-actions"><button className="cfg-btn primary" disabled={busy||assigned||!valid}
        onClick={()=>change(intake,manager,true)}>{assigned?'Đã cấp quyền':'Cấp quyền'}</button></div>
    </div>
    <SettingsTable name="Phạm vi quản lý" columns={['Quản lý','Phạm vi','Trạng thái','']} rows={scopes}
      empty="Chưa có phân quyền báo cáo cho quản lý."
      render={s=>{
        const u = state.users.find(user=>user.id===s.managerId);
        const c = state.cohorts.find(cohort=>cohort.id===s.intakeId);
        const enabled = s.isActive && u?.accountStatus==='active' && !u.archivedAt;
        return <tr key={s.managerId+s.intakeId}><td>{u?.name || s.managerId}</td><td>{c?.code || s.intakeId}</td>
          <td><span className="cfg-tag" data-tone={enabled?'green':''}>{enabled?'Hoạt động':s.isActive?'Tạm ngưng':'Đã thu hồi'}</span></td>
          <td>{s.isActive && <button className="cfg-link" disabled={busy} onClick={()=>change(s.intakeId,s.managerId,false)}>Thu hồi</button>}</td></tr>;
      }}/>
  </section>;
}

export function AdminSettings({state,health,onSave,onManagerScopeChange,onRunReminders}:Props) {
  const [tab,setTab] = useState<typeof sections[number][0]>('operations');
  const saved = settings(state);
  const [draft,setDraft] = useState<Partial<typeof saved>>({});
  const form = {...saved,...draft};
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [confirm,setConfirm] = useState(false);
  const [result,setResult] = useState<number|null>(null);
  const changed = (key:keyof typeof saved)=>saved[key]!==form[key];
  const field = (key:keyof typeof saved)=>({
    value:form[key],
    onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement>)=>{
      setDraft({...draft,[key]:e.target.value});
      setError('');
    },
  });
  async function save(e:FormEvent) {
    e.preventDefault();
    if(busy) return;
    const {day,time,minAttendancePercent,...shift} = form;
    const [hour,minute] = time.split(':').map(Number);
    const shiftChanged = (Object.keys(saved) as (keyof typeof saved)[]).some(k=>k!=='day' && k!=='time' && changed(k));
    const deadlineChanged = changed('day') || changed('time');
    if(!shiftChanged && !deadlineChanged) return;
    const changes = trainingSettingsSchema.safeParse({
      ...(shiftChanged && {attendance_shift:{...shift,minAttendancePercent:Number(minAttendancePercent)}}),
      ...(deadlineChanged && {journal_deadline:{dayOfWeek:day,hour,minute}}),
    });
    if(!changes.success) {
      setError('Kiểm tra tên ca, giờ vào, giờ tan ca, ngưỡng trễ và hạn nộp. Ngưỡng trễ phải từ giờ vào đến trước giờ tan ca.');
      return;
    }
    setBusy(true);
    try { if(await onSave(changes.data)) {setDraft({}); setResult(null);} }
    finally { setBusy(false); }
  }
  async function send() {
    if(busy) return;
    setBusy(true);setResult(null);
    try {
      const count = await onRunReminders();
      setResult(count);
      setConfirm(false);
      setTab('reminders');
    } finally {setBusy(false);}
  }
  const remindButton = (primary:boolean)=><button className={'cfg-btn'+(primary?' primary':'')} disabled={busy} onClick={()=>setConfirm(true)}>Gửi nhắc hạn</button>;
  return <div className="cfg-page">
    <header><div><h1>Cấu hình &amp; audit</h1><p>Cấu hình vận hành, quyền truy cập và nhật ký hệ thống.</p></div>
      {remindButton(false)}
    </header>
    <div className="cfg-layout">
      <aside className="cfg-panel cfg-nav" role="group" aria-label="Phân mục cấu hình">
        <h2>Cài đặt</h2>
        {sections.map(([key,title])=><button key={key} disabled={busy} aria-pressed={tab===key} onClick={()=>setTab(key)}>{title}</button>)}
      </aside>
      <div className="cfg-content">
        {tab==='operations' && <Operations health={health} state={state}/>}
        {tab==='scope' && <ManagerScope state={state} onManagerScopeChange={onManagerScopeChange}/>}
        {tab==='config' && <form className="cfg-panel cfg-body" onSubmit={save}>
          <h2>Ca chấm công &amp; hạn nhật ký</h2>
          <fieldset className="cfg-fields" disabled={busy}>
            <label>Tên ca<input id="set-shift-name" required maxLength={100} {...field('shiftName')}/></label>
            <label>Giờ vào<input type="time" required {...field('shiftStart')}/></label>
            <label>Giờ tan ca<input type="time" required {...field('shiftEnd')}/></label>
            <label>Ngưỡng trễ<input type="time" required {...field('lateThreshold')}/></label>
            <label>Chuyên cần tối thiểu (%)<input type="number" required min="0" max="100" step="any" {...field('minAttendancePercent')}/></label>
            <label>Hạn nhật ký (Thứ)<select required={!!form.time} {...field('day')}>
              {!saved.day && <option value="">Theo từng chương trình</option>}
              {WEEK_DAYS.map(day=><option key={day}>{day}</option>)}
            </select></label>
            <label>Giờ nộp<input type="time" required={!!form.day} {...field('time')}/></label>
          </fieldset>
          <p className="cfg-note">Giờ Việt Nam (UTC+7). Thay đổi áp dụng cho bản ghi chấm công và nhật ký tạo mới. Các bản ghi đã có giữ nguyên giờ và hạn nộp.</p>
          {error && <p role="alert">{error}</p>}
          <div className="cfg-actions"><button type="submit" className="cfg-btn primary" disabled={busy||!(Object.keys(saved) as (keyof typeof saved)[]).some(changed)}>{busy?'Đang lưu…':'Lưu cấu hình'}</button></div>
        </form>}
        {tab==='reminders' && <section className="cfg-panel cfg-body">
          <h2>Nhắc hạn nhật ký &amp; bài tập</h2>
          {[
            ['Nhật ký tuần',saved.day?saved.day+' · '+saved.time:'Theo từng chương trình'],
            ['Bài tập đến hạn','Học viên chưa nộp bài trong khóa đang mở'],
            ['Bài kiểm tra đến hạn','Học viên chưa hoàn tất bài kiểm tra'],
          ].map(([title,description])=><div key={title} className="cfg-reminder">
            <div><strong>{title}</strong><small>{description}</small></div><span className="cfg-tag" data-tone="green">Áp dụng</span>
          </div>)}
          {result!==null && <p className="cfg-note" role="status">{result?'Đã gửi '+result+' thông báo nhắc hạn mới.':'Không có nhắc hạn mới cần gửi.'}</p>}
          <div className="cfg-actions">{remindButton(true)}</div>
        </section>}
        {tab==='audit' && <SettingsAudit state={state}/>}
      </div>
    </div>
    {confirm && <Modal open title="Gửi nhắc hạn" onClose={()=>{if(!busy)setConfirm(false);}} maxWidth="max-w-lg">
      <p>Gửi thông báo trong hệ thống cho học viên có nhật ký, bài tập hoặc bài kiểm tra cần hoàn thành trong 24 giờ tới hoặc đã quá hạn tối đa 7 ngày. Mỗi nội dung chỉ được nhắc một lần trong ngày.</p>
      <div className="cfg-actions"><button className="cfg-btn" disabled={busy} onClick={()=>setConfirm(false)}>Hủy</button>
        <button className="cfg-btn primary" disabled={busy} onClick={send}>{busy?'Đang gửi…':'Xác nhận gửi'}</button>
      </div>
    </Modal>}
  </div>;
}
