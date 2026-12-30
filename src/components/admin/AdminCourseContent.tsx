import { MaterialFile } from '../common/MaterialFile';
import { MaterialAccessButton } from './MaterialAccessButton';
import { useState, type FormEvent } from 'react';
import { ArrowRight, ChevronRight, ListChecks, NotebookPen, Route, ChartNoAxesCombined, type LucideIcon, BookOpen, CalendarDays, ClipboardCheck, FileText, Plus, Users } from 'lucide-react';
import type { Course, CourseTabKey, LmsStoreState, UserProfile } from '../../types/lms';
import type { CourseManagementAction } from './AdminCourses';
import { apiClient } from '../../services/apiClient';
import { formatVnDateTime } from '../../utils/lmsHelpers';
import { Modal, Panel, StatusTag } from '../common/UiPrimitives';

type Manage = (action: CourseManagementAction, itemId?: string) => void;
type Context = { course: Course; state: LmsStoreState; onManage: Manage };
const Action = ({ children, run, primary = false }: { children: React.ReactNode; run: () => void; primary?: boolean }) =>
  <button type="button" className={'v4-btn'+(primary?' primary':'')} onClick={run}>{children}</button>;
const Empty = ({label}: {label:string}) => <p className="v4-muted p-5 text-center">{label}</p>;

export function AdminCourseOverview({course,state,onManage,selectTab}:Context & {selectTab:(tab:CourseTabKey, filter?:number)=>void}) {
  const sessions = state.trainingSessions.filter(s=>s.courseId===course.id);
  const pending = course.assignments.reduce((n,a)=>n+a.submissions.filter(s=>s.status==='Đã nộp').length,0)
    + course.quizzes.reduce((n,q)=>n+q.attempts.filter(a=>a.status==='Đã nộp'||a.status==='Hết giờ tự chốt').length,0);
  const cards = [
    {title:'Học liệu & đào tạo',value:course.materials.length, detail:sessions.length+' buổi đào tạo',tab:'training',icon:BookOpen},
    {title:'Bài tập',value:course.assignments.length,detail:course.assignments.reduce((n,a)=>n+a.submissions.filter(s=>s.status==='Đã nộp').length,0)+' bài chờ chấm',tab:'training',filter:1,icon:FileText},
    {title:'Kỳ kiểm tra',value:course.quizzes.length,detail:course.quizzes.reduce((n,q)=>n+q.attempts.filter(a=>a.status!=='Đang làm').length,0)+' lượt nộp',tab:'exam',icon:ClipboardCheck},
    {title:'Học viên',value:course.enrolledUserIds.length,detail:pending+' hồ sơ chờ chấm',tab:'status',icon:Users}
  ] as const;
  const tools: {label:string; icon:LucideIcon; run:()=>void}[] = [
    {label:'Học liệu', icon:BookOpen, run:()=>selectTab('training',0)},
    {label:'Bài tập', icon:FileText, run:()=>selectTab('training',1)},
    {label:'Buổi đào tạo', icon:CalendarDays, run:()=>selectTab('training',2)},
    {label:'Kỳ kiểm tra', icon:ClipboardCheck, run:()=>selectTab('exam')},
    {label:'Bổ sung điểm', icon:Plus, run:()=>onManage('manual')},
    {label:'Lộ trình', icon:Route, run:()=>selectTab('roadmap')},
    {label:'Nhật ký & KPI', icon:NotebookPen, run:()=>selectTab('journal_kpi')},
    {label:'Checklist', icon:ListChecks, run:()=>selectTab('checklist')},
    {label:'Kèm cặp', icon:Users, run:()=>selectTab('mentoring')},
    {label:'Hiện trạng', icon:ChartNoAxesCombined, run:()=>selectTab('status')}
  ];
  return <div className="v4-page-stack">
    <div className="v4-strict-grid4">{cards.map((card)=>{const {title,value,detail,tab,icon:Icon}=card;return (<Panel className="v4-metric v4-strict-metric" key={title}>
      <div><span>{title}</span><i><Icon size={18}/></i></div><strong>{value}</strong><p>{detail}</p>
      <button className="v4-link" onClick={()=>selectTab(tab,'filter' in card ? card.filter : undefined)}>Xem chi tiết <ArrowRight size={14}/></button></Panel>)})}</div>
    <Panel className="v4-card"><div className="v4-card-head"><h2>Quản lý nội dung khóa học</h2></div>
      <div className="course-tools">
        {tools.map(({label,icon:Icon,run})=><button type="button" key={label} onClick={run}>
          <span><Icon size={19} aria-hidden/></span>{label}<ChevronRight size={15} aria-hidden/>
        </button>)}
      </div>
    </Panel>
    <Panel className="v4-card"><div className="v4-card-head"><h2>Lịch đào tạo</h2><button className="v4-link" onClick={()=>selectTab('training',2)}>Quản lý lịch</button></div>
      {sessions.length ? sessions.map(s=><button key={s.id} className="v4-list-row" onClick={()=>onManage('sessions',s.id)}><i><CalendarDays size={18}/></i><span><strong>{s.title}</strong><small>{formatVnDateTime(s.scheduledStart)} · {s.locationOrLink}</small></span><ArrowRight size={16}/></button>):<Empty label="Chưa có buổi đào tạo"/>}
    </Panel>
  </div>;
}

export function AdminTrainingContent({course,state,onManage,download,initialItemId,hideSection,onRunMutation}:Context & {hideSection:(index:number)=>boolean;onRunMutation:(fn:()=>Promise<unknown>,successMessage?:string)=>Promise<boolean>;download:(id?:string|null,name?:string)=>Promise<void>;initialItemId?:string}) {
  const sessions=state.trainingSessions.filter(s=>s.courseId===course.id).sort((a,b)=>a.sessionOrder-b.sessionOrder);
  const head=(label:string,actions:React.ReactNode)=><div className="v4-card-head v4-course-section-head"><h2>{label}</h2><div className="v4-actions">{actions}</div></div>;
  return <>
    <Panel id="training-0" hidden={hideSection(0)} className="v4-card v4-course-admin-table">
      {head('Học liệu & bài giảng',<>
        <MaterialAccessButton course={course} state={state} onRunMutation={onRunMutation} />
        <Action primary run={()=>onManage('material')}><Plus size={16}/> Thêm học liệu</Action>
      </>)}
      {course.materials.length?<div className="overflow-x-auto"><table><thead><tr><th>Học liệu</th><th>Loại</th><th>Thời lượng</th><th>Đã học</th><th>Thao tác</th></tr></thead><tbody>{course.materials.map(m=><tr key={m.id} id={'course-material-'+m.id}><td><strong>{m.title}</strong>{m.summary&&<small>{m.summary}</small>}</td><td>{m.type}</td><td>{m.durationLabel}</td><td>{m.completedByLearnerIds.filter(id=>course.enrolledUserIds.includes(id)).length}/{course.enrolledUserIds.length}</td><td>{m.fileId && <MaterialFile material={m} download={download} manage={onRunMutation}/>}{m.externalUrl&&<a className="v4-link" href={m.externalUrl} target="_blank" rel="noopener noreferrer">Mở liên kết</a>}{!m.fileId&&!m.externalUrl&&'—'}</td></tr>)}</tbody></table></div>:<Empty label="Chưa có học liệu"/>}
    </Panel>
    <Panel id="training-1" hidden={hideSection(1)} className="v4-card v4-course-admin-table">
      {head('Bài tập nộp trực tuyến',<><Action run={()=>onManage('submissions')}><ClipboardCheck size={16}/> Chấm bài tập</Action><Action primary run={()=>onManage('assignment')}><Plus size={16}/> Tạo bài tập</Action></>)}
      {course.assignments.length?<div className="overflow-x-auto"><table><thead><tr><th>Bài tập</th><th>Hạn nộp</th><th>Tỷ trọng</th><th>Bài đã nộp</th><th>Chờ chấm</th><th>Điểm</th><th>Thao tác</th></tr></thead><tbody>{course.assignments.map(a=><tr key={a.id}><td><strong>{a.title}</strong></td><td>{formatVnDateTime(a.dueDate)}</td><td>{a.weight}%</td><td>{a.submissions.filter(s=>s.status!=='Nháp').length}</td><td>{a.submissions.filter(s=>s.status==='Đã nộp').length}</td><td><StatusTag label={a.isHiddenScore?'Đang ẩn':'Theo kết quả chấm'} tone={a.isHiddenScore?'neutral':'success'}/></td><td><button className="v4-link" onClick={()=>onManage('submissions',a.id)}>Xem bài nộp</button></td></tr>)}</tbody></table></div>:<Empty label="Chưa có bài tập"/>}
    </Panel>
    <Panel id="training-2" hidden={hideSection(2)} className="v4-card v4-course-admin-table">
      {head('Buổi đào tạo & điểm danh',<><Action run={()=>onManage('sessions')}><Users size={16}/> Điểm danh</Action><Action primary run={()=>onManage('session')}><Plus size={16}/> Thêm buổi đào tạo</Action></>)}
      {sessions.length?<div className="overflow-x-auto"><table><thead><tr><th>Buổi đào tạo</th><th>Thời gian</th><th>Địa điểm</th><th>Điểm danh</th><th>Thao tác</th></tr></thead><tbody>{sessions.map(s=><tr key={s.id} id={'course-session-'+s.id} tabIndex={-1} data-calendar-target={initialItemId===s.id?'true':undefined}><td><strong>{s.title}</strong></td><td>{formatVnDateTime(s.scheduledStart)}<small>Đến {formatVnDateTime(s.scheduledEnd)}</small></td><td>{s.locationOrLink||'—'}</td><td>{state.sessionAttendance.filter(a=>a.sessionId===s.id&&a.status!=='Chưa điểm danh').length}/{course.enrolledUserIds.length}</td><td><div className="v4-actions"><button className="v4-link" onClick={()=>onManage('session',s.id)}>Sửa lịch</button><button className="v4-link" onClick={()=>onManage('sessions',s.id)}>Điểm danh</button></div></td></tr>)}</tbody></table></div>:<Empty label="Chưa có buổi đào tạo"/>}
    </Panel>
  </>;
}

export function MentoringMeetingForm({course,learners,now,onRunMutation}:{course:Course;learners:UserProfile[];now:string;onRunMutation:(fn:()=>Promise<unknown>,message?:string)=>Promise<boolean>}) {
  const [open,setOpen]=useState(false), [learner,setLearner]=useState(''), [date,setDate]=useState(now+'T09:00'),
    [title,setTitle]=useState(''), [summary,setSummary]=useState(''), [next,setNext]=useState(''), [privateNote,setPrivateNote]=useState(''),
    [busy,setBusy]=useState(false), [error,setError]=useState('');
  async function submit(e:FormEvent) {
    e.preventDefault(); if(busy||!learners.some(l=>l.id===learner)||title.trim().length<2||!Number.isFinite(Date.parse(date+':00+07:00')))return;
    setBusy(true);setError('');
    try{
      const ok=await onRunMutation(()=>apiClient.createMentoringMeeting({intakeId:course.cohortId,courseId:course.id,learnerId:learner,meetingAt:new Date(date+':00+07:00').toISOString(),title:title.trim(),sharedSummary:summary.trim(),nextActions:next.trim(),privateNote:privateNote.trim()||undefined}),'Đã tạo biên bản kèm cặp.');
      if(ok)setOpen(false);else setError('Chưa lưu được biên bản. Vui lòng kiểm tra thông báo.');
    }finally{setBusy(false)}
  }
  return <><Action primary run={()=>{setLearner(learners[0]?.id||'');setDate(now+'T09:00');setTitle('');setSummary('');setNext('');setPrivateNote('');setError('');setOpen(true)}}><Plus size={16}/> Tạo biên bản kèm cặp</Action>
    <Modal open={open} title="Tạo biên bản kèm cặp" onClose={()=>{if(!busy)setOpen(false)}}>
      <form onSubmit={submit} className="v4-attendance-form">
        <label>Học viên<select required aria-label="Học viên kèm cặp" value={learner} onChange={e=>setLearner(e.target.value)}><option value="">Chọn học viên</option>{learners.map(l=><option key={l.id} value={l.id}>{l.name} · {l.code}</option>)}</select></label>
        <label>Thời gian (UTC+7)<input type="datetime-local" required value={date} onChange={e=>setDate(e.target.value)}/></label>
        <label>Tiêu đề<input required minLength={2} maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/></label>
        <label>Tóm tắt trao đổi<textarea rows={3} value={summary} onChange={e=>setSummary(e.target.value)}/></label>
        <label>Hành động tiếp theo<textarea rows={3} value={next} onChange={e=>setNext(e.target.value)}/></label>
        <label>Ghi chú riêng (chỉ Mentor/Quản trị)<textarea rows={3} value={privateNote} onChange={e=>setPrivateNote(e.target.value)}/></label>
        {error&&<p role="alert">{error}</p>}
        <div className="v4-attendance-form-footer"><button className="v4-btn" type="button" disabled={busy} onClick={()=>setOpen(false)}>Hủy</button><button type="submit" className="v4-btn primary" disabled={busy||!learner||title.trim().length<2}>{busy?'Đang lưu…':'Lưu biên bản'}</button></div>
      </form>
    </Modal>
  </>;
}
