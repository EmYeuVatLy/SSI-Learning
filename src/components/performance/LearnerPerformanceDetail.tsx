import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronRight, ClipboardList, Clock, FileText, Info, TrendingUp } from 'lucide-react';
import { KPI_DEFINITIONS } from '../../../shared/kpi';
import { isoWeekMonday } from '../../../shared/internship-policy';
import { parseProgramConfig } from '../../../shared/program-config';
import { missingKpiReason, safePercent, type PerformanceReport } from '../../../shared/performance';
import type { CourseTabKey, LearnerNavKey, LmsStoreState } from '../../types/lms';
import { Panel, Modal, StatusTag, mapWorkflowTone, type SemanticTone } from '../common/UiPrimitives';
import { KpiChart } from './KpiChart';

type Detail = NonNullable<PerformanceReport['detail']>;
type Journal = Detail['journals'][number];
type Activity = { key: string; title: string; courseId?: string | null; itemId?: string; tab?: CourseTabKey; kind: string; due?: string | null; status: string; tone: SemanticTone; result?: string; category: 'todo' | 'grading' | 'done'; feedback?: string | null; late?: boolean | null };
const number = (value: number | null | undefined) => value == null ? '—' : new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value);
const score = (value: number | null | undefined, max: number) => value == null ? '—' : `${number(value)}/${number(max)}`;
const rateText = (value: number | null) => value == null ? '—' : `${number(value)}%`;
const timeZone = 'Asia/Ho_Chi_Minh';
function shortDate(value?: string | null, time = false) {
  if (!value) return '—';
  const date = new Date(value.length === 10 ? `${value}T12:00:00+07:00` : value);
  if (!Number.isFinite(date.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', timeZone }).formatToParts(date);
  const day = `${parts.find(p => p.type === 'day')?.value}/${parts.find(p => p.type === 'month')?.value}`;
  return time && value.length !== 10 ? `${day} · ${date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone })}` : day;
}
function journalRange(j: Journal, workspace: LmsStoreState) {
  let start = j.period_start, end = j.period_end;
  if (!start || !end) {
    const code = j.period_code || workspace.weeklyJournals.find(w => w.id === j.id)?.periodCode;
    if (!code) return null;
    try { start = isoWeekMonday(code); end = new Date(Date.parse(start + 'T00:00:00Z') + 6 * 86400000).toISOString().slice(0, 10); } catch { return null; }
  }
  return `${shortDate(start)} – ${shortDate(end)}`;
}
function jump(id: string) { document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function Link({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" className="v4-link lp-link" onClick={onClick}>{children}</button>;
}
function Progress({ value, label, green = false }: { value: number; label: string; green?: boolean }) {
  const ref = useRef<HTMLProgressElement>(null);
  const previous = useRef(value);
  useLayoutEffect(() => {
    if (value === previous.current) return;
    previous.current = value;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const row = ref.current?.closest('tr');
    if (!row) return;
    const marks = Array.from(row.cells, cell => cell.animate(
      [{backgroundColor:'#cef6e3'}, {}], {duration:720, easing:'ease-out'}));
    return () => marks.forEach(animation => animation.cancel());
  }, [value]);
  return <progress ref={ref} className={green ? 'lp-green' : undefined} aria-label={label} max={100} value={Math.max(0, Math.min(value, 100))}/>;
}
function Metric({ label, value, note, icon, tone, progress, footer, onClick }: {
  label: string; value: ReactNode; note: string; icon: ReactNode; tone: string; progress?: number | null; footer: string; onClick: () => void;
}) {
  return <Panel className="lp-stat">
    <div className="lp-stat-head"><span>{label}</span><i className={`lp-icon ${tone}`} aria-hidden="true">{icon}</i></div>
    <strong className="lp-value">{value}</strong><p>{note}</p>
    {progress != null && <Progress value={progress} label={label} green={tone === 'green'}/>}
    <button type="button" className="lp-stat-footer" onClick={onClick}>{footer}<ChevronRight size={16}/></button>
  </Panel>;
}

export function LearnerPerformanceDetail({ detail: d, workspace, courses, filterCourseId, onPeriod, onOpenCourse, onNavigate }: {
  detail: Detail; workspace: LmsStoreState; courses: PerformanceReport['courses']; filterCourseId?: string; onPeriod: (start: string) => void;
  onOpenCourse: (id: string, tab?: CourseTabKey, itemId?: string) => void; onNavigate: (nav: LearnerNavKey) => void;
}) {
  const p = d.learner;
  const [activityTab, setActivityTab] = useState<'all' | 'todo' | 'grading' | 'done' | 'feedback'>('all');
  const [selectedPeriod, setSelectedPeriod] = useState<string>();
  const [order, setOrder] = useState<'none' | 'ascending' | 'descending'>('none');
  const activityBody = useRef<HTMLTableSectionElement>(null);
  const beforeSort = useRef(new Map<HTMLTableRowElement, number>());
  function sortActivities() {
    const body = activityBody.current;
    if (body && body.rows.length <= 50 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      beforeSort.current = new Map(Array.from(body.rows, row => [row, row.getBoundingClientRect().top]));
    }
    setOrder(old => old === 'none' ? 'ascending' : old === 'ascending' ? 'descending' : 'none');
  }
  useLayoutEffect(() => {
    const positions = beforeSort.current;
    beforeSort.current = new Map();
    const moves = Array.from(positions, ([row, top]) => ({row, dy:top - row.getBoundingClientRect().top}));
    const animations = moves.filter(({dy}) => dy).map(({row,dy}) =>
      row.animate([{transform:'translateY(' + dy + 'px)'}, {transform:'translateY(0)'}], {duration:180,easing:'ease-out'}));
    return () => animations.forEach(a => a.cancel());
  }, [order,activityTab]);
  const [journalFilter, setJournalFilter] = useState('all');

  const [feedbackDetail, setFeedbackDetail] = useState<Activity | null>(null);
  const [checklistPicker, setChecklistPicker] = useState(false);
  const [methodOpen, setMethodOpen] = useState(false);
  const journals = [...d.journals].sort((a,b) => a.due_at.localeCompare(b.due_at));
  const published = journals.filter(j => j.kpi_published);
  const weekCount = new Set(published.map(j => j.period_code || workspace.weeklyJournals.find(w => w.id === j.id)?.periodCode || j.period_label)).size;
  const journalValue = (j: Journal) => j.kpi_published ? (j.id === d.kpiSource ? p.kpi ?? j.published_summary?.overallPercent : j.published_summary?.overallPercent) ?? null : null;
  const checklistRate = safePercent(p.checklist_done, p.checklist_total);
  const courseInfo = (id?: string | null) => courses.find(c => c.id === id) || workspace.courses.find(c => c.id === id);
  const courseName = (id?: string | null) => {
    const name = courseInfo(id)?.name;
    if (!name) return '—';
    const short = name.match(/^(Module\s+\d+)\s*[–—-]\s+/i)?.[1];
    return short && courses.filter(c => c.name.startsWith(short + ' ')).length === 1 ? short : name;
  };
  const checklistCourses = workspace.courses.filter(c => courses.some(course => course.id === c.id) && workspace.checklistItems.some(item => item.courseId === c.id && item.learnerId === p.id));
  const openChecklist = () => {
    if (filterCourseId) onOpenCourse(filterCourseId, 'checklist');
    else if (checklistCourses.length === 1) onOpenCourse(checklistCourses[0].id, 'checklist');
    else if (checklistCourses.length > 1) setChecklistPicker(true);
    else if (d.courseId) onOpenCourse(d.courseId, 'checklist');
    else onNavigate('courses');
  };
  // A common program threshold may be shown as a reference, never used to recalculate scores/statuses.
  const targets = journals.map(j => {
    const course = workspace.courses.find(c => c.id === j.course_id);
    const cohort = workspace.cohorts.find(c => c.id === course?.cohortId);
    const version = workspace.programVersions.find(v => v.id === cohort?.programVersionId);
    if (!version) return null;
    try { return parseProgramConfig(version.rawConfig).kpi.passPercent; } catch { return null; }
  });
  const target = targets.length && targets[0] != null && targets.every(t => t === targets[0]) ? targets[0] : null;
  const selectedJournal = journals.slice(-12).find(j => j.id === selectedPeriod && journalValue(j) != null);
  const chartScore = selectedJournal ? journalValue(selectedJournal) : p.kpi;
  const gap = chartScore != null && target != null ? Math.round((chartScore - target) * 10) / 10 : null;
  const selectWeek = (id: string) => setSelectedPeriod(current => current === id ? undefined : id);
  const journalRows = journals.filter(j => journalFilter === 'all' || (journalFilter === 'published' ? j.kpi_published : journalFilter === 'unpublished' ? !j.kpi_published : j.status === journalFilter));

  // Keep all report records in scope. Consolidate a todo assignment with its corresponding assignment row.
  const activities: Activity[] = (d.assignments ?? []).map(a => {
    const submitted = ['Đã nộp','Đã chấm'].includes(a.status);
    const done = a.status === 'Đã chấm';
    const visibleScore = done && !a.score_hidden && a.score != null;
    return { key: `assignment-${a.id}`, title: a.title, courseId: a.course_id, itemId: a.id, tab: 'training', kind: 'Bài tập', due: a.due_at,
      status: visibleScore ? 'Đã công bố' : done && a.score_hidden ? 'Điểm đang ẩn' : a.status === 'Đã nộp' ? 'Chờ chấm' : a.status,
      tone: visibleScore ? 'success' : done && a.score_hidden ? 'neutral' : submitted || a.status === 'Chưa nộp' ? 'warning' : mapWorkflowTone(a.status),
      result: visibleScore ? score(a.score, a.max_score) : undefined, category: done ? 'done' : submitted ? 'grading' : 'todo', feedback: a.score_hidden ? null : a.feedback, late: a.is_late };
  });
  for (const q of d.quizzes) {
    const done = q.status === 'Đã chấm', visible = done && !q.score_hidden && q.total_score != null;
    const quiz = workspace.courses.find(c => c.id === q.course_id)?.quizzes.find(item => item.id === q.quiz_id);
    activities.push({ key: `quiz-${q.attempt_id ?? q.quiz_id ?? activities.length}`, title: q.title, courseId: q.course_id, itemId: q.quiz_id, tab: 'exam', kind: 'Kiểm tra', due: quiz?.dueAt || quiz?.dueDate,
      status: visible ? 'Đã công bố' : done && q.score_hidden ? 'Điểm đang ẩn' : done ? q.status : 'Chờ chấm', tone: visible ? 'success' : done ? 'neutral' : 'warning', result: visible ? score(q.total_score, q.max_score) : undefined, category: done ? 'done' : 'grading' });
  }
  for (const j of journals) {
    const currentValue = journalValue(j), done = j.status === 'Đã duyệt' || j.kpi_published;
    const pending = ['Đã gửi','Chờ duyệt'].includes(j.status);
    activities.push({ key: `journal-${j.id}`, title: `Nhật ký ${j.period_label}`, courseId: j.course_id, itemId: j.id, tab: 'journal_kpi', kind: 'Nhật ký', due: j.due_at,
      status: j.kpi_published ? 'Đã công bố' : j.status, tone: j.kpi_published ? 'success' : mapWorkflowTone(j.status), result: currentValue == null ? undefined : score(currentValue,100), category: done ? 'done' : pending ? 'grading' : 'todo' });
  }
  const todoActivities: Activity[] = d.todo.map(t => {
    const existing = activities.find(a => a.key === `assignment-${t.id}`);
    if (existing) return existing;
    const isAssignment = t.kind === 'assignment' || t.kind.toLowerCase().includes('bài tập');
    const row: Activity = { key: `todo-${t.id}`, title: t.title, courseId: t.course_id, itemId: isAssignment ? t.id : undefined, tab: isAssignment ? 'training' : 'mentoring', kind: isAssignment ? 'Bài tập' : 'Nhiệm vụ', due: t.due_at, status: 'Chưa hoàn thành', tone: 'warning', category: 'todo' };
    activities.push(row); return row;
  });
  for (const [i, f] of d.feedback.entries()) {
    if (activities.some(a => a.kind === 'Bài tập' && a.title === f.title && a.result === score(f.score, f.max_score) && (a.feedback || '') === (f.feedback || ''))) continue;
    activities.push({ key: `feedback-${i}`, title: f.title, kind: 'Bài tập', status: 'Đã công bố', tone: 'success', result: score(f.score, f.max_score), feedback: f.feedback, category: 'done' });
  }
  const activityMatches = (a: Activity, tab: typeof activityTab) => tab === 'all' || (tab === 'feedback' ? !!a.feedback : a.category === tab);
  const activityRows = activities.filter(a => activityMatches(a, activityTab));
  if (order !== 'none') activityRows.sort((a,b) => {
    const left = Date.parse(a.due ?? ''), right = Date.parse(b.due ?? '');
    if (isNaN(left) || isNaN(right)) return Number(isNaN(left)) - Number(isNaN(right));
    return order === 'ascending' ? left-right : right-left;
  });
  const tabs = [['all','Tất cả'],['todo','Cần hoàn thành'],['grading','Chờ chấm / duyệt'],['done','Đã hoàn thành'],['feedback','Phản hồi']] as const;
  const openActivity = (a: Activity) => a.courseId ? onOpenCourse(a.courseId, a.tab, a.itemId) : setFeedbackDetail(a);
  const goActivity = (tab: typeof activityTab) => { setActivityTab(tab); jump('v4-activities'); };
  const metrics = d.kpi?.metrics ?? [];
  const unused = metrics.filter(m => m.target == null);
  const displayed = metrics.filter(m => !unused.includes(m));

  return <div className="lp-detail">
    {d.kpiDemo && <div className="lp-notice warning" role="status"><Info size={19}/><div><strong>Dữ liệu mô phỏng</strong><p>Không phải đánh giá của mentor thật.</p></div></div>}
    {p.kpi != null ? <div className="lp-notice success" role="status"><Check size={19}/><div><strong>KPI đã được công bố</strong><p>{weekCount} tuần đã công bố trong kỳ báo cáo.</p></div><button className="lp-outline" onClick={() => jump('v4-kpi-metrics')}><ChevronRight size={16}/> Xem kết quả</button></div>
      : <div className="lp-notice warning" role="status"><Info size={19}/><div><strong>Chưa có KPI công bố trong kỳ đã chọn</strong><p>{missingKpiReason(d)}</p></div><button className="lp-outline" onClick={() => jump('v4-journals')}>Xem nhật ký</button>{d.outsidePeriod?.latestStart && <button className="lp-outline" onClick={() => onPeriod(d.outsidePeriod!.latestStart!)}>Xem kỳ KPI gần nhất</button>}</div>}
    <div className="lp-stats">
      <Metric label="KPI cá nhân" value={p.kpi == null ? '—' : <>{number(p.kpi)}<small> /100</small></>} note={p.kpi == null ? 'Chưa công bố' : `${weekCount} tuần công bố`} icon={<TrendingUp size={18}/>} tone="red" footer="Chi tiết KPI" onClick={() => jump('v4-kpi-metrics')}/>
      <Metric label="Bài nộp đúng hạn" value={p.assignments_due ? <>{p.assignments_on_time}<small>/{p.assignments_due}</small></> : '—'} note={p.assignments_due ? `${rateText(safePercent(p.assignments_on_time,p.assignments_due))} bài đúng hạn` : 'Chưa có bài đến hạn'} icon={<ClipboardList size={18}/>} tone="blue" progress={safePercent(p.assignments_on_time,p.assignments_due)} footer="Xem bài tập" onClick={() => goActivity('all')}/>
      <Metric label="Công đã xác nhận" value={<>{p.attendance_confirmed}<small> ngày</small></>} note={`${p.attendance_pending} ngày chờ xác nhận`} icon={<Clock size={18}/>} tone="amber" footer="Lịch sử chấm công" onClick={() => onNavigate('attendance')}/>
      <Metric label="Checklist được duyệt" value={<>{p.checklist_done}<small>/{p.checklist_total}</small></>} note={checklistRate == null ? 'Chưa có checklist áp dụng' : `${rateText(checklistRate)} hoàn thành`} icon={<Check size={18}/>} tone="green" progress={checklistRate} footer="Xem checklist" onClick={openChecklist}/>
    </div>
    <div className="lp-overview">
      <Panel className="lp-card lp-chart-card">
        <div className="lp-head"><h2>KPI theo tuần báo cáo</h2><Link onClick={() => jump('v4-journals')}>Xem nhật ký</Link></div>
        <div className="lp-chart-score" aria-live="polite" aria-atomic="true">
          <strong key={selectedJournal?.id ?? 'latest'} className="lp-value">{number(chartScore)}</strong>
          {chartScore != null && <span>/100 · {selectedJournal?.period_label ?? 'Kết quả gần nhất'}</span>}
          {gap != null && <span className="lp-delta" data-met={gap >= 0}>
            {gap === 0 ? 'Đạt mục tiêu' : gap > 0 ? 'Vượt '+number(gap)+' điểm' : 'Còn thiếu '+number(-gap)+' điểm'}
          </span>}
        </div>
        <KpiChart mode="line" personal target={target} selectedPeriod={selectedPeriod}
          onSelectPeriod={id => {
            if (!journalRows.some(j => j.id === id)) setJournalFilter('all');
            selectWeek(id);
          }} rows={journals.map(j => ({period_code:j.id,label:j.period_label,due:j.due_at,count:journalValue(j) == null ? 0 : 1,value:journalValue(j)}))}/>
      </Panel>
      <Panel className="lp-card lp-progress-card" id="v4-progress">
        <div className="lp-head"><h2>Tiến độ thực tập</h2><Link onClick={openChecklist}>Checklist</Link></div>
        <strong className="lp-value">{rateText(checklistRate)}</strong>
        <div className="lp-progress-row"><span>Checklist đã duyệt</span><b>{p.checklist_done} / {p.checklist_total}</b></div>
        {checklistRate != null && <Progress value={checklistRate} label="Tiến độ checklist" green/>}
        <div className="lp-progress-row"><span>Ngày công xác nhận</span><b>{p.attendance_confirmed} ngày</b></div><div className="lp-progress-row"><span>Chờ xác nhận</span><b>{p.attendance_pending} ngày</b></div>
        <div className="lp-upcoming"><div className="lp-head"><h3>Sắp đến hạn</h3><Link onClick={() => onNavigate('calendar')}>Lịch học</Link></div>
          {todoActivities.slice(0,3).map(t => <button className="lp-upcoming-row" type="button" key={t.key} onClick={() => openActivity(t)}><i className="lp-icon blue"><FileText size={18}/></i><span><strong>{t.title}</strong><small>{shortDate(t.due,true)}</small></span><StatusTag label={t.status} tone="warning"/></button>)}
          {!todoActivities.length && <p className="lp-empty">Không có nhiệm vụ chưa nộp trong kỳ.</p>}
        </div>
      </Panel>
    </div>
    <Panel className="lp-table-card" id="v4-journals">
      <div className="lp-head lp-table-head"><h2>Nhật ký theo tuần báo cáo</h2><select data-report-filter aria-label="Trạng thái nhật ký" value={journalFilter} onChange={e => {setJournalFilter(e.target.value); setSelectedPeriod(undefined)}}><option value="all">Tất cả trạng thái</option><option value="published">Đã công bố KPI</option><option value="unpublished">Chưa công bố KPI</option>{[...new Set(journals.map(j => j.status))].map(s => <option key={s}>{s}</option>)}</select></div>
      <div className="lp-table-wrap" role="region" aria-label="Bảng nhật ký theo tuần" tabIndex={0}><table><thead><tr><th>Tuần báo cáo</th><th>Khóa học</th><th>Hạn nộp</th><th>Nhật ký</th><th>Công bố KPI</th><th>Điểm</th><th><span className="sr-only">Thao tác</span></th></tr></thead><tbody key={journalFilter}>
        {journalRows.map(j => <tr key={j.id} data-linked={selectedPeriod === j.id || undefined}><td>{journalValue(j) != null && journals.slice(-12).includes(j)
          ? <button type="button" className="ssi-period" aria-pressed={selectedPeriod===j.id} onClick={() => selectWeek(j.id)}>{j.period_label}</button>
          : <strong>{j.period_label}</strong>}{journalRange(j,workspace) && <small>{journalRange(j,workspace)}</small>}</td><td>{courseName(j.course_id)}</td><td>{shortDate(j.due_at,true)}</td><td><StatusTag label={j.status} tone={mapWorkflowTone(j.status)}/></td><td><StatusTag label={j.kpi_published ? 'Đã công bố' : 'Chưa công bố'} tone={j.kpi_published ? 'success' : 'neutral'}/></td><td><strong>{journalValue(j) == null ? '—' : score(journalValue(j),100)}</strong></td><td><Link onClick={() => onOpenCourse(j.course_id,'journal_kpi',j.id)}>Xem chi tiết</Link></td></tr>)}
        {!journalRows.length && <tr><td colSpan={7} className="lp-empty">Không có nhật ký phù hợp bộ lọc.</td></tr>}
      </tbody></table></div><p className="lp-table-footer">{journalRows.length} nhật ký</p>
    </Panel>
    <Panel className="lp-table-card" id="v4-activities">
      <div className="lp-head lp-table-head"><h2>Hoạt động học tập</h2><Link onClick={() => onNavigate('calendar')}>Xem lịch học</Link></div>
      <div className="lp-tabs" role="group" aria-label="Lọc hoạt động học tập">{tabs.map(([key,label]) => <button key={key} type="button" aria-pressed={activityTab === key} onClick={() => setActivityTab(key)}>{label}<span>{activities.filter(a => activityMatches(a,key)).length}</span></button>)}</div>
      <div className="lp-table-wrap" role="region" aria-label="Bảng hoạt động học tập" tabIndex={0}><table><thead><tr><th>Hoạt động</th><th>Loại</th><th aria-sort={order}><button type="button" className="ssi-sort" onClick={sortActivities}>Hạn nộp <span aria-hidden="true">{order === 'none' ? '↕' : order === 'ascending' ? '↑' : '↓'}</span></button></th><th>Trạng thái</th><th>Kết quả</th><th><span className="sr-only">Thao tác</span></th></tr></thead><tbody ref={activityBody} key={activityTab}>
        {activityRows.map(a => <tr key={a.key}><td><strong>{a.title}</strong>{a.courseId && <small>{courseName(a.courseId)}</small>}</td><td>{a.kind}</td><td>{shortDate(a.due,true)}</td><td><StatusTag label={a.status} tone={a.tone}/>{a.late && <small>Nộp muộn</small>}</td><td>{a.result || '—'}{a.feedback && <button className="lp-feedback-link" onClick={() => setFeedbackDetail(a)}>Phản hồi</button>}</td><td><Link onClick={() => openActivity(a)}>Chi tiết</Link></td></tr>)}
        {!activityRows.length && <tr><td colSpan={6} className="lp-empty">Không có hoạt động phù hợp bộ lọc.</td></tr>}
      </tbody></table></div>
    </Panel>
    <Panel className="lp-table-card lp-metrics" id="v4-kpi-metrics">
      <div className="lp-head lp-table-head"><div><h2>KPI thực hành · 11 chỉ số</h2>{d.kpi && <p>{[d.courseName, d.period, d.periodStart && d.periodEnd ? `${shortDate(d.periodStart)} – ${shortDate(d.periodEnd)}` : null].filter(Boolean).join(' · ')}</p>}</div><button type="button" className="lp-method-link" onClick={() => setMethodOpen(true)}><Info size={17}/> Cách tính</button></div>
      <div className="lp-table-wrap" role="region" aria-label="Bảng 11 chỉ số KPI" tabIndex={0}><table><thead><tr><th>Chỉ số</th><th>Thực tế</th><th>Mục tiêu</th><th>Tiến độ</th><th>Trạng thái</th></tr></thead><tbody>
        {d.kpi ? displayed.map(m => <tr key={m.key}><td><strong>{m.label}</strong>{m.note && <small>{m.note}</small>}</td><td><strong className="lp-metric-number">{m.rawValue == null && m.rawRangeText ? m.rawRangeText : number(m.rawValue)}</strong>{(m.rawValue != null || m.rawRangeText) && <small>{m.unit}{m.rawValue != null && m.rawRangeText ? ` · ${m.rawRangeText}` : ''}</small>}</td><td>{number(m.target)} <small>{m.unit}</small></td><td>{m.rawPercent != null ? <div className="lp-meter"><Progress value={m.rawPercent} label={m.label}/><strong>{rateText(m.rawPercent)}</strong></div> : '—'}</td><td><StatusTag label={m.status} tone={m.status === 'Hợp lệ' ? 'success' : m.status === 'Không áp dụng' ? 'neutral' : 'warning'}/></td></tr>) : KPI_DEFINITIONS.map(m => <tr key={m.key}><td><strong>{m.label}</strong></td><td>—</td><td>—</td><td>—</td><td><StatusTag label="Chưa công bố" tone="neutral"/></td></tr>)}
      </tbody></table></div>
      {unused.length > 0 && <details className="lp-table-footer"><summary>{unused.length} chỉ số không áp dụng cho giai đoạn này</summary><ul>{unused.map(m => <li key={m.key}>{m.label} · {m.note ?? 'Chưa có mục tiêu trong giai đoạn'}</li>)}</ul></details>}
      {d.courseId && <div className="lp-table-footer"><Link onClick={() => onOpenCourse(d.courseId!,'journal_kpi',d.kpiSource ?? undefined)}>Mở khóa học và nhật ký</Link></div>}
    </Panel>
    {(p.submissions_pending || p.quizzes_pending || p.journals_pending || p.schedules_pending || p.exceptions_pending) ? <details className="perf-method"><summary>Hồ sơ đang chờ xử lý</summary><p>Bài tập: {p.submissions_pending} · Bài kiểm tra: {p.quizzes_pending ?? 0} · Nhật ký: {p.journals_pending} · Lịch: {p.schedules_pending} · Ngoại lệ: {p.exceptions_pending}</p></details> : null}
    {feedbackDetail && <Modal open title={feedbackDetail.title} onClose={() => setFeedbackDetail(null)}><div className="lp-feedback-dialog"><p>Kết quả: <strong>{feedbackDetail.result || '—'}</strong></p><p>{feedbackDetail.feedback || 'Chưa có nhận xét.'}</p></div></Modal>}
    {methodOpen && <Modal open title="Cách tính KPI" onClose={() => setMethodOpen(false)}><div className="lp-feedback-dialog"><p><strong>Nguồn:</strong> Nhật ký KPI đã công bố gần nhất trong kỳ và phạm vi khóa học đã chọn.</p><p><strong>Tiến độ chỉ số</strong> = Thực tế / Mục tiêu × 100% (khi có mục tiêu áp dụng).</p><p><strong>KPI tổng hợp</strong> là bình quân gia quyền các chỉ số áp dụng, giới hạn mỗi chỉ số ở 100% khi tính điểm. Thiếu dữ liệu bắt buộc sẽ không có điểm tổng hợp.</p>{d.courseId && <Link onClick={() => {setMethodOpen(false);onOpenCourse(d.courseId!,'journal_kpi',d.kpiSource ?? undefined);}}>Mở nhật ký nguồn</Link>}</div></Modal>}
    {checklistPicker && <Modal open title="Chọn khóa học để xem checklist" onClose={() => setChecklistPicker(false)}>{checklistCourses.map(c => <p key={c.id}><button className="perf-button" onClick={() => {setChecklistPicker(false);onOpenCourse(c.id,'checklist');}}>{c.name}<ChevronRight size={16}/></button></p>)}</Modal>}
  </div>;
}
