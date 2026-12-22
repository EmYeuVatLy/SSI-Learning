import { KPI_DEFINITIONS } from '../../../shared/kpi';
import React, { useEffect, useRef, useState } from 'react';
import {
  LoaderCircle,
  BarChart3,
  Users,
  ClipboardCheck,
  Clock,
  RefreshCw,
  Download,
  Printer,
  ArrowLeft,
  ArrowRight,
  Info,
  CalendarDays,
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { nativeIsForeground } from '../../services/native';
import { serverNow } from '../../services/serverClock';
import { Panel, Modal, StatusTag } from '../common/UiPrimitives';
import {
  safePercent,
  PERFORMANCE_STATUSES,
  validatePeriod,
  performancePeriod,
  missingKpiReason,
  type PerformanceFilters,
  type PerformanceReport,
  type PerformanceLearner,
  type PerformanceMentor,
} from '../../../shared/performance';
import { performanceCsv } from '../../../shared/performanceCsv';
import { exportReportCsv, printReport, isReportExportActive } from '../../services/reportExport';
import type { UserProfile, LmsStoreState, CourseTabKey, LearnerNavKey } from '../../types/lms';
import './performance.css';
import { KpiChart } from './KpiChart';
import { LearnerPerformanceDetail } from './LearnerPerformanceDetail';
const number = (n: number | null | undefined, unit = '') =>
  n == null ? '—' : new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(n) + unit;
const percent = (a: number, b: number) => number(safePercent(a, b), '%');
const vnDate = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(serverNow()));
const button = 'perf-button';
const dateLabel = (value: string) =>
  new Date(value + 'T12:00:00+07:00').toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
const courseHref = (id: string) =>
  (location.pathname.startsWith('/hoc-vien') ? '/hoc-vien' : '/quan-tri') + '/khoa-hoc/' + id;

function Status({ value }: { value: string }) {
  return (
    <StatusTag
      label={value}
      tone={
        value === 'Đạt'
          ? 'success'
          : value === 'Cần cải thiện'
            ? 'warning'
            : value === 'Cần hỗ trợ'
              ? 'danger'
              : 'neutral'
      }
    />
  );
}
function Stat({
  label,
  value,
  note,
  icon: Icon,
  href, footer, progress, tone = "red",
}: {
  label: string;
  value: React.ReactNode;
  note: string;
  icon: typeof Users;
  href?: string; footer?: string; progress?: number | null; tone?: string;
}) {
  return (
    <Panel className="perf-stat v4-performance-stat" data-tone={tone}>
      <div className="perf-stat-label">
        <span>{label}</span>
        <i><Icon size={17} aria-hidden="true" /></i>
      </div>
      <div className="perf-value" title={note}>
        {value}
      </div>
      <p>{note}</p>
      {progress != null && <progress aria-label={label} value={Math.max(0,Math.min(progress,100))} max={100}/>}
      {href && <a className="v4-perf-stat-footer" href={href} onClick={e => {if(href.startsWith("#")){ e.preventDefault(); document.getElementById(href.slice(1))?.scrollIntoView({block:"start",behavior:"smooth"});}}}>{footer ?? "Xem chi tiết"}<ArrowRight size={16}/></a>}
    </Panel>
  );
}
function ChecklistStat({ report }: { report: PerformanceReport }) {
  const done = report.rows.reduce((n, row) => n + row.checklist_done, 0);
  const total = report.rows.reduce((n, row) => n + row.checklist_total, 0);
  const paged = report.total > report.rows.length;
  return (
    <Stat
      label={paged ? 'Checklist duyệt · trang này' : 'Checklist đã duyệt'}
      value={total ? `${done}/${total}` : '—'}
      note={total ? `${percent(done, total)} mục đã duyệt` : 'Chưa có checklist'}
      icon={ClipboardCheck}
    />
  );
}
function Bar({
  label,
  value,
  max,
  caption,
  onClick,
}: {
  label: string;
  value: number;
  max: number;
  caption?: string;
  onClick?: () => void;
}) {
  const body = (
    <>
      <div className="perf-bar-label">
        <span>{label}</span>
        <strong>{caption ?? number(value)}</strong>
      </div>
      <div className="perf-track">
        <div style={{ width: Math.max(0, Math.min(100, max > 0 ? (100 * value) / max : 0)) + '%' }} />
      </div>
    </>
  );
  return onClick ? (
    <button type="button" className="perf-bar perf-bar-button" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="perf-bar">{body}</div>
  );
}
function Trend({ rows }: { rows: PerformanceReport['trend'] }) { return <KpiChart rows={rows} />; }
function Loading() {
  return (
    <p className="flex items-center justify-center gap-2 p-5 text-sm" role="status">
      <LoaderCircle size={18} className="text-[#D7193F] motion-safe:animate-spin" />
      Đang tải…
    </p>
  );
}
// One in-memory result per authenticated workspace object. Never reuse without checking the live revision.
const lastReport = new WeakMap<
  UserProfile,
  { key: string; sync: string; at: number; report: PerformanceReport }
>();
function useReport(filters: PerformanceFilters, revision: number, actor?: UserProfile, sync?: string) {
  const key = JSON.stringify(filters);
  const [data, setData] = useState<PerformanceReport | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  const [wake, refresh] = useState(0);
  useEffect(() => {
    let timer: number | undefined;
    const resume = () => {
      if (isReportExportActive()) return;
      window.clearTimeout(timer);
      if (document.hidden || !nativeIsForeground()) {
        setData(null);
        setLoading(true);
        refresh((n) => n + 1);
        return;
      }
      timer = window.setTimeout(() => refresh((n) => n + 1), 120);
    };
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, []);
  const previousRevision = useRef(revision);
  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError('');
    setLoading(true);
    if (document.hidden || !nativeIsForeground()) return;
    if (!validatePeriod(filters.from, filters.to)) {
      setError('Chọn khoảng ngày hợp lệ, tối đa 366 ngày.');
      setLoading(false);
      return;
    }
    const forced = previousRevision.current !== revision;
    previousRevision.current = revision;
    async function read() {
      const saved = actor && lastReport.get(actor);
      if (
        !forced &&
        sync &&
        saved &&
        saved.sync === sync &&
        saved.key === key &&
        performance.now() - saved.at < 60000
      ) {
        const res = await apiClient.getWorkspaceUpdates(sync);
        if (cancelled) return;
        if (!res.changed) {
          setData(saved.report);
          return;
        }
      }
      const report = await apiClient.getPerformance(filters);
      if (cancelled || document.hidden) return;
      if (actor && sync) lastReport.set(actor, { key, sync, at: performance.now(), report });
      setData(report);
    }
    void read()
      .catch((e) => {
        if (!cancelled) {
          if (actor) lastReport.delete(actor);
          setError(e instanceof Error ? e.message : 'Chưa tải được dashboard.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [key, revision, wake, actor, sync]);
  return { data, error, loading };
}
function PersonalKpiTrend({ detail }: { detail: NonNullable<PerformanceReport['detail']> }) {
  const rows = [...detail.journals].sort((a, b) => a.due_at.localeCompare(b.due_at));
  return (
    <Panel className="perf-panel">
      <h2>KPI theo tuần báo cáo</h2>
      <KpiChart mode="line" rows={rows.map((journal) => {
        const snapshot = journal.id === detail.kpiSource ? detail.learner.kpi : null;
        const value = journal.kpi_published
          ? snapshot ?? journal.published_summary?.overallPercent ?? null
          : null;
        return {
          period_code: journal.id,
          label: journal.period_label,
          due: journal.due_at,
          count: value == null ? 0 : 1,
          value,
        };
      })} />
    </Panel>
  );
}
function PersonalProgress({ person: p }: { person: PerformanceLearner }) {
  const rate = safePercent(p.checklist_done, p.checklist_total);
  return (
    <Panel className="perf-panel perf-personal-progress" id="v4-progress">
      <h2>Tiến độ thực tập</h2>
      <strong>{rate === null ? '—' : number(rate, '%')}</strong>
      <div className="perf-personal-progress-row"><span>Checklist đã duyệt</span><b>{p.checklist_done} / {p.checklist_total}</b></div>
      <div className="perf-track" role="meter" aria-label="Checklist đã duyệt" aria-valuemin={0} aria-valuemax={100} aria-valuenow={rate ?? 0} aria-valuetext={rate === null ? 'Chưa có checklist áp dụng' : number(rate, '%')}>
        <div style={{ width: `${rate ?? 0}%` }} />
      </div>
      <div className="perf-personal-progress-row"><span>Ngày công xác nhận</span><b>{p.attendance_confirmed} ngày</b></div>
      <div className="perf-personal-progress-row"><span>Chờ xác nhận</span><b>{p.attendance_pending} ngày</b></div>
    </Panel>
  );
}
function ScoreChart({ detail: d }: { detail: NonNullable<PerformanceReport['detail']> }) {
  const scores = [
    ...(d.assignments ?? [])
      .filter((a) => !a.score_hidden && a.score != null)
      .map((a) => ({ title: a.title, score: a.score!, max: a.max_score, quiz: false })),
    ...d.quizzes
      .filter((q) => !q.score_hidden && q.total_score != null && q.status === 'Đã chấm')
      .map((q) => ({ title: q.title, score: q.total_score!, max: q.max_score, quiz: true })),
  ].filter((a) => a.max > 0);
  return (
    <Panel className="perf-panel">
      <h2>Điểm đã công bố</h2>
      {scores.length ? (
        <div className="score-bars">
          {scores.map((a, i) => (
            <div key={i}>
              <div className="flex justify-between gap-3">
                <span>
                  {a.quiz ? 'Kiểm tra' : 'Bài tập'} · {a.title}
                </span>
                <strong>
                  {number(a.score)}/{number(a.max)}
                </strong>
              </div>
              <div className="perf-track">
                <div
                  style={{
                    width: Math.min(100, Math.max(0, (a.score / a.max) * 100)) + '%',
                    background: a.quiz ? '#2563a5' : '#B91335',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-600 mt-3">Chưa có điểm để vẽ biểu đồ.</p>
      )}
    </Panel>
  );
}
export function PerformanceDashboard({ actor, sync, learnerWorkspace, onOpenLearnerCourse, onLearnerNavigate }: {
  actor: UserProfile; sync: string; learnerWorkspace?: LmsStoreState;
  onOpenLearnerCourse?: (courseId: string, tab?: CourseTabKey, itemId?: string) => void;
  onLearnerNavigate?: (nav: LearnerNavKey) => void;
}) {
  const today = vnDate();
  const [filters, setFilters] = useState<PerformanceFilters>({
    ...performancePeriod(today, 'month'),
    page: 1,
    pageSize: 20,
  });
  const [tab, setTab] = useState<'overview' | 'mentors' | 'team' | 'personal'>(
    actor.role === 'learner' ? 'personal' : actor.role === 'mentor' ? 'team' : 'overview',
  );
  const [revision, setRevision] = useState(0),
    [selected, setSelected] = useState<PerformanceLearner | null>(null),
    [mentor, setMentor] = useState<PerformanceMentor | null>(null),
    [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState('');
  const { data, error, loading } = useReport(filters, revision, actor, sync),
    identity = useRef(actor.id);
  useEffect(() => {
    if (identity.current !== actor.id) {
      identity.current = actor.id;
      setSelected(null);
      setMentor(null);
      setRevision((n) => n + 1);
    }
  }, [actor.id]);
  const update = (patch: Partial<PerformanceFilters>) => {
    setSelected(null);
    setMentor(null);
    setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));
  };
  const latestPeriod = (start: string) => {
    const end = new Date(start + 'T12:00:00Z');
    end.setUTCDate(end.getUTCDate() + 6);
    update({ from: start, to: end.toISOString().slice(0, 10), status: undefined });
  };
  const download = async () => {
    if (!data || exporting) return;
    setExporting(true);
    setExportError('');
    try {
      await exportReportCsv(
        performanceCsv(data, filters, tab === 'mentors' ? 'mentors' : 'learners'),
        `SSI-hieu-suat-${filters.from}-${filters.to}-trang-${data.page}.csv`,
      );
    } catch {
      setExportError('Chưa xuất được báo cáo. Hãy thử lại.');
    } finally {
      setExporting(false);
    }
  };
  if (actor.role === 'manager') return null;
  return (
    <section className="performance-dashboard" data-role={actor.role} aria-labelledby="performance-title">
      <header className="perf-heading">
        <div>
          <h1 id="performance-title">
            {actor.role === 'learner'
              ? 'Hiệu suất cá nhân'
              : actor.role === 'mentor'
                ? 'Hiệu suất nhóm phụ trách'
                : 'Dashboard hiệu suất'}
          </h1>
          <p>{actor.role === 'learner' ? [actor.name, actor.code, learnerWorkspace?.cohorts.find(c => c.id === actor.cohortId)?.code || actor.cohortName].filter(Boolean).join(' · ') : 'KPI, tiến độ học tập và kết quả hướng dẫn'}</p>
        </div>
        <div className="perf-tools">
          <button className={button} onClick={() => setRevision((n) => n + 1)} disabled={loading}>
            <RefreshCw size={16} />
            Tải lại
          </button>
          <details className="v4-export-menu"><summary className={button+" perf-export"}><Download size={16}/> Xuất báo cáo</summary><div className="v4-export-options">          <button aria-label="CSV trang này" className={button + " perf-export"} onClick={() => void download()} disabled={!data || loading || exporting}>
            <Download size={16} />
            Xuất CSV
          </button>
          <button
            className={button}
            onClick={() => void printReport().catch(() => setExportError('Chưa mở được hộp thoại in.'))}
            disabled={!data || loading}
          >
            <Printer size={16} />
            In / lưu PDF
          </button>
          </div></details>
        </div>
      </header>
      <nav aria-label="Chế độ dashboard" className="perf-tabs">
        {(actor.role === 'admin'
          ? [
              ['overview', 'Tổng quan'],
              ['mentors', 'Hiệu suất mentor'],
              ['team', 'Thực tập sinh'],
            ]
          : actor.role === 'mentor'
            ? [['team', 'Nhóm phụ trách']]
            : [['personal', 'Cá nhân']]
        ).map(([key, label]) => (
          <button
            key={key}
            aria-current={tab === key ? 'page' : undefined}
            onClick={() => {
              setTab(key as typeof tab);
              update({ page: 1 });
              setMentor(null);
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="perf-filter-panel">
      <div className="perf-presets" role="group" aria-label="Chọn nhanh khoảng ngày">
        {(
          [
            ['month', 'Tháng này'],
            ['previous-month', 'Tháng trước'],
            ['30-days', '30 ngày gần đây'],
          ] as const
        ).map(([key, label]) => {
          const range = performancePeriod(today, key);
          return (
            <button
              className={button}
              key={key}
              aria-pressed={filters.from === range.from && filters.to === range.to}
              onClick={() => update(range)}
            >
              {label}
            </button>
          );
        })}
        <button type="button" className={button} onClick={()=>document.querySelector<HTMLInputElement>('[data-report-filter] input[type=date]')?.focus()}>{actor.role === 'learner' && <CalendarDays size={16} aria-hidden="true"/>} Khoảng tùy chỉnh</button>
      </div>
      <form
        className="perf-filters"
        data-report-filter
        onSubmit={(e) => e.preventDefault()}
        aria-label="Bộ lọc dashboard"
      >
        <label>
          Từ ngày
          <input type="date" value={filters.from} onChange={(e) => update({ from: e.target.value })} />
        </label>
        <label>
          Đến ngày
          <input type="date" value={filters.to} onChange={(e) => update({ to: e.target.value })} />
        </label>
        <label>
          Đợt
          <select
            aria-label="Đợt"
            value={filters.intakeId ?? ''}
            onChange={(e) =>
              update({ intakeId: e.target.value || undefined, courseId: undefined, mentorId: undefined })
            }
          >
            <option value="">Tất cả đợt</option>
            {data?.intakes.map((i) => (
              <option key={i.id} value={i.id}>
                {i.code} · {i.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Khóa học
          <select
            aria-label="Khóa học"
            value={filters.courseId ?? ''}
            onChange={(e) => update({ courseId: e.target.value || undefined })}
          >
            <option value="">Tất cả khóa học</option>
            {data?.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>
        </label>
        {actor.role !== 'learner' && tab !== 'mentors' && (
          <label>
            Trạng thái KPI
            <select
              aria-label="Trạng thái KPI"
              value={filters.status ?? ''}
              onChange={(e) => update({ status: e.target.value || undefined })}
            >
              <option value="">Tất cả</option>
              {PERFORMANCE_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className={button} onClick={() => {
          setSelected(null);
          setMentor(null);
          setFilters({ ...performancePeriod(today, 'month'), page: 1, pageSize: 20 });
        }}>Đặt lại</button>
        {filters.mentorId && (
          <button type="button" className={button} onClick={() => update({ mentorId: undefined })}>
            Bỏ lọc mentor
          </button>
        )}
      </form>
      </div>
      {exportError && (
        <p role="alert" className="perf-error">
          {exportError}
        </p>
      )}
      {loading && <Loading />}
      {error && (
        <Panel className="perf-empty">
          <p role="alert">{error}</p>
          <button className={button} onClick={() => setRevision((n) => n + 1)}>
            Thử lại
          </button>
        </Panel>
      )}
      {data && !loading && !error && (
        <>
          {tab === 'mentors' ? (
            <MentorDashboard
              report={data}
              onPage={(page) => update({ page })}
              rows={data.mentors}
              onSelect={setMentor}
              onLearners={(id) => {
                update({ mentorId: id });
                setTab('team');
              }}
            />
          ) : (
            <>
              {tab !== 'personal' && (
                <div className="perf-stats">
                  <Stat
                    label="KPI công bố bình quân"
                    value={number(data.summary.kpiAverage, '%')}
                    note={`${data.summary.published}/${data.summary.learners} người có KPI`}
                    icon={BarChart3}
                  />
                  <Stat
                    label="Học viên trong phạm vi"
                    value={data.summary.learners}
                    note={`${data.summary.overdue} công việc quá hạn`}
                    icon={Users}
                  />
                  <ChecklistStat report={data} />
                  <Stat
                    label="Hồ sơ chờ xử lý"
                    value={data.summary.pending}
                    note="Nhật ký, bài nộp, công, lịch"
                    icon={Clock}
                  />
                </div>
              )}
              {tab === 'personal' ? (
                data.detail ? (
                   learnerWorkspace && onOpenLearnerCourse && onLearnerNavigate ? (
                     <LearnerPerformanceDetail detail={data.detail} workspace={learnerWorkspace} courses={data.courses} filterCourseId={filters.courseId} onPeriod={latestPeriod} onOpenCourse={onOpenLearnerCourse} onNavigate={onLearnerNavigate} />
                   ) : <LearnerDetail detail={data.detail} onPeriod={latestPeriod} />
                ) : (
                  <Panel className="perf-empty">
                    <p>Chưa có hồ sơ thực tập trong khoảng ngày đã chọn.</p>
                    {!data.intakes.length && <p>Không có đợt nào đang hiển thị. Nếu đã được phân công, hãy nhờ quản trị viên kiểm tra đợt thực tập và mục lưu trữ.</p>}
                  </Panel>
                )
              ) : (
                <>
                  <div className="perf-columns perf-v4-overview">
                    <Panel className="perf-panel">
                      <h2>KPI đã công bố theo kỳ</h2>
                      <Trend rows={data.trend} />
                    </Panel>
                    <Panel className="perf-panel">
                      <h2>Phân bổ trạng thái KPI</h2>
                      <p className="perf-v4-status-total">{data.summary.learners} học viên</p>
                      {data.summary.learners > 0 && <div className="perf-v4-status-strip" aria-hidden="true">
                        {PERFORMANCE_STATUSES.map((status,index) => {
                          const count = data.statuses.find(row => row.status === status)?.count ?? 0;
                          return count > 0 && <span key={status} data-segment={index} style={{flexGrow:count}} />;
                        })}
                      </div>}
                      {PERFORMANCE_STATUSES.map((status,index) => {
                        const count = data.statuses.find(row => row.status === status)?.count ?? 0;
                        return <button type="button" key={status} className="perf-v4-status-row"
                          aria-pressed={filters.status === status}
                          onClick={() => update({status:filters.status === status ? undefined : status})}>
                          <span className="perf-v4-dot" data-segment={index} aria-hidden="true" />
                          <span>{status}</span><strong>{count}</strong>
                        </button>;
                      })}
                    </Panel>
                  </div>
                  <Panel className="perf-panel">
                    <div className="perf-panel-heading">
                      <h2>Thực tập sinh {filters.status ? '· ' + filters.status : ''}</h2>
                      <span>{data.total} người</span>
                    </div>
                    <div
                      className="perf-table"
                      role="region"
                      aria-label="Bảng hiệu suất thực tập sinh"
                      tabIndex={0}
                    >
                      <table>
                        <thead>
                          <tr>
                            <th>Thực tập sinh</th>
                            <th>KPI công bố</th>
                            <th>Checklist</th>
                            <th>Quá hạn</th>
                            <th>Trạng thái</th>
                            <th>Chi tiết</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.rows.map((p) => (
                            <tr key={p.id}>
                              <td>
                                <strong>{p.name}</strong>
                                <small>{p.code}</small>
                              </td>
                              <td>
                                {number(p.kpi, '%')}
                                <small>{p.period_label ?? 'Chưa công bố'}</small>
                              </td>
                              <td>
                                {p.checklist_done}/{p.checklist_total}
                              </td>
                              <td>{p.assignments_overdue + p.tasks_overdue}</td>
                              <td>
                                <Status value={p.status} />
                              </td>
                              <td>
                                <button
                                  className={button}
                                  onClick={() => setSelected(p)}
                                  aria-label={'Xem dashboard ' + p.code}
                                >
                                  Xem
                                </button>
                              </td>
                            </tr>
                          ))}
                          {!data.rows.length && (
                            <tr>
                              <td colSpan={6}>Không có người phù hợp bộ lọc.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    <div className="perf-pagination">
                      <span>
                        Trang {data.page} · tối đa {data.pageSize} người/trang
                      </span>
                      <div>
                        <button
                          className={button}
                          disabled={data.page <= 1}
                          onClick={() => update({ page: data.page - 1 })}
                        >
                          <ArrowLeft size={15} />
                          Trước
                        </button>
                        <button
                          className={button}
                          disabled={data.page * data.pageSize >= data.total}
                          onClick={() => update({ page: data.page + 1 })}
                        >
                          Sau
                          <ArrowRight size={15} />
                        </button>
                      </div>
                    </div>
                  </Panel>
                </>
              )}
            </>
          )}
          {actor.role !== 'learner' && <><details className="perf-method">
            <summary>Cách tính và giới hạn dữ liệu</summary>
            <ul>
              <li>
                KPI dùng snapshot đã công bố, chọn kỳ gần nhất mỗi người. Nếu cùng người/kỳ có nhiều khóa, chọn
                snapshot công bố mới nhất; không cộng trùng. Mở chi tiết để xem nguồn khóa và kỳ.
              </li>
              <li>
                Checklist là trạng thái hiện tại, không phải KPI hoặc ảnh chụp quá khứ. Bài tập và nhiệm vụ được
                chọn theo hạn trong kỳ, công theo ngày làm. Chỉ tính hai đầu ca đã xác nhận; chờ duyệt không phải
                vắng.
              </li>
              <li>
                Báo cáo hiện tại đúng hạn dựa trên submitted_at hiện hành và due_at. Sau nộp lại/đổi hạn chỉ mô tả
                bản hiện hành, chưa suy ra lần nộp đầu.
              </li>
              <li>
                Lượt phản hồi/duyệt chỉ tính từ{' '}
                {new Date(data.trackingSince).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} UTC+7; số
                0 trước đó không chứng minh không hoạt động. Không dùng số lượt hoặc KPI TTS để tự xếp loại mentor.
                Chưa đủ lịch sử để tính SLA phản hồi.
              </li>
              <li>
                KPI/nhật ký theo tuần ISO giao khoảng ngày, độc lập hạn nộp; bài tập theo hạn, quiz theo ngày nộp.
                Khoảng ngày lọc đối tượng và kỳ KPI, quyền dựa trên phân công hiện tại. Không tái dựng trạng thái
                lịch sử. Điểm 0 khác thiếu dữ liệu; tỷ lệ có mẫu số 0 hiển thị —.
              </li>
              <li>
                CSV và bản in dùng đúng số liệu đã tải của trang này; không chứa ghi chú riêng. Khi cần toàn danh
                sách hãy đổi trang, không coi trang hiện tại là toàn bộ export.
              </li>
            </ul>
          </details>
          <footer className="perf-footer">
            Chốt số liệu: {new Date(data.asOf).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} UTC+7 ·
            Nguồn: dữ liệu được phép đọc tại SSI Training
          </footer></>}
        </>
      )}
      {selected && (
        <Modal open title={'Dashboard · ' + selected.name} onClose={() => setSelected(null)} maxWidth="max-w-5xl">
          <p className="perf-caption">
            Phạm vi: {dateLabel(filters.from)} – {dateLabel(filters.to)} ·{' '}
            {filters.courseId
              ? data?.courses.find((c) => c.id === filters.courseId)?.name
              : 'Tất cả khóa được phép'}
          </p>
          <DetailLoader
            filters={{ ...filters, status: undefined, page: 1, learnerId: selected.id }}
            revision={revision}
            onPeriod={latestPeriod}
          />
        </Modal>
      )}
      {mentor && (
        <Modal open title={'Mentor · ' + mentor.name} onClose={() => setMentor(null)}>
          <div className="perf-detail">
            <p>
              {mentor.code} · {mentor.learners} thực tập sinh trong phạm vi bộ lọc.
            </p>
            <dl>
              <div>
                <dt>Nhiệm vụ đã giao / đến hạn</dt>
                <dd>
                  {mentor.assigned} / {mentor.due}
                </dd>
              </div>
              <div>
                <dt>Báo cáo hiện tại đúng hạn</dt>
                <dd>
                  {mentor.reported_on_time}/{mentor.due} · {percent(mentor.reported_on_time, mentor.due)}
                </dd>
              </div>
              <div>
                <dt>Đã được admin duyệt</dt>
                <dd>{mentor.approved}</dd>
              </div>
              <div>
                <dt>Đang chờ admin</dt>
                <dd>{mentor.pending}</dd>
              </div>
              <div>
                <dt>Quá hạn chưa báo cáo</dt>
                <dd>{mentor.overdue}</dd>
              </div>
              <div>
                <dt>Buổi kèm cặp có ghi nhận</dt>
                <dd>{mentor.meetings}</dd>
              </div>
            </dl>
            <p>
              Số liệu phản hồi mới: {mentor.reviews} lượt. Chưa đủ lịch sử toàn kỳ để kết luận chất lượng hướng dẫn
              hoặc thời gian phản hồi.
            </p>
          </div>
        </Modal>
      )}
      {actor.role !== 'learner' && <details className="perf-period-note">
        <summary className="cursor-pointer">Phạm vi và cách chọn kỳ báo cáo</summary>
      <p className="perf-scope">
        <Info size={15} aria-hidden="true" />
        {actor.role === 'admin'
          ? 'Admin · Toàn bộ dữ liệu trong bộ lọc'
          : 'Mentor · Chỉ các đợt đang được admin phân công'}{' '}
        · UTC+7 · {dateLabel(filters.from)} – {dateLabel(filters.to)}
      </p>
        KPI và nhật ký được chọn theo{' '}
        <strong>tuần báo cáo</strong> giao khoảng ngày trên, kể cả khi hạn nộp ở tuần sau. Công theo ngày làm; bài
        tập theo hạn nộp; bài kiểm tra theo ngày nộp.
      </details>}
    </section>
  );
}
function DetailLoader({
  filters,
  revision,
  onPeriod,
}: {
  filters: PerformanceFilters;
  revision: number;
  onPeriod: (start: string) => void;
}) {
  const { data, error, loading } = useReport(filters, revision);
  return loading ? (
    <Loading />
  ) : error ? (
    <p role="alert">{error}</p>
  ) : data?.detail ? (
    <LearnerDetail detail={data.detail} onPeriod={onPeriod} />
  ) : (
    <p>Không có hồ sơ thực tập giao với khoảng ngày đã chọn. Kiểm tra kỳ và đợt.</p>
  );
}
function LearnerDetail({
  detail: d,
  onPeriod,
}: {
  detail: NonNullable<PerformanceReport['detail']>;
  onPeriod: (start: string) => void;
}) {
  const [activityTab, setActivityTab] = useState<"all"|"todo"|"submitted"|"feedback">("all");
  const p = d.learner,
    applied = d.kpi?.metrics?.filter((m) => m.target != null) ?? [],
    unused = d.kpi?.metrics?.filter((m) => m.target == null) ?? [];
  return (
    <div className="perf-detail">
      <div className="perf-detail-heading" hidden={location.pathname.startsWith("/hoc-vien")}>
        <div>
          <h2>{p.name}</h2>
          <p>
            {p.code} · {d.period ?? 'Chưa có KPI công bố trong kỳ đã chọn'}
          </p>
        </div>
        <Status value={p.status} />
      </div>
      {d.kpiDemo && (
        <div className="perf-notice">
          <strong>DỮ LIỆU MÔ PHỎNG</strong>
          <p>Điểm và trạng thái mẫu để kiểm tra dashboard, không phải đánh giá của mentor thật.</p>
        </div>
      )}
      {p.kpi == null && (
        <div className="perf-notice" role="status">
          <strong>Chưa có KPI công bố trong kỳ đã chọn</strong>
          <p>{missingKpiReason(d)}</p>
          <a className={button} href="#v4-journals">Xem nhật ký</a>
          {d.outsidePeriod?.latestStart && (
            <button className={button} onClick={() => onPeriod(d.outsidePeriod!.latestStart!)}>
              Xem kỳ KPI gần nhất
            </button>
          )}
        </div>
      )}
      <div className="perf-stats">
        <Stat
          label="KPI cá nhân"
          href="#v4-kpi-metrics" footer="Xem KPI" tone="red"
          value={p.kpi == null ? <span aria-label="Chưa công bố">—</span> : number(p.kpi, '%')}
          note={d.period ?? 'Chưa công bố'}
          icon={BarChart3}
        />
        <Stat
          label="Bài nộp đúng hạn"
          href="#v4-activities" footer="Xem bài tập" tone="blue" progress={safePercent(p.assignments_on_time,p.assignments_due)}
          value={p.assignments_due ? `${p.assignments_on_time}/${p.assignments_due}` : <span aria-label="Chưa có bài đến hạn">—</span>}
          note={
            p.assignments_due
              ? percent(p.assignments_on_time, p.assignments_due) + ' bài đúng hạn'
              : 'Chưa có bài đến hạn trong kỳ'
          }
          icon={ClipboardCheck}
        />
        <Stat
          label="Công đã xác nhận"
          value={<>{p.attendance_confirmed}<small> ngày</small></>}
          href="#v4-progress" footer="Xem chuyên cần" tone="purple"
          note={
            p.attendance_pending
              ? `${p.attendance_pending} bản ghi chờ xác nhận`
              : 'Không có bản ghi chờ'
          }
          icon={Clock}
        />
        <Stat
          label="Checklist được duyệt"
          href="#v4-progress" footer="Xem tiến độ" tone="teal" progress={safePercent(p.checklist_done,p.checklist_total)}
          value={`${p.checklist_done}/${p.checklist_total}`}
          note={
            p.checklist_total
              ? percent(p.checklist_done, p.checklist_total) + ' mục hiện tại'
              : 'Chưa có checklist áp dụng'
          }
          icon={ClipboardCheck}
        />
      </div>
      <p className="perf-caption v4-pending-caption">
        Đang chờ: {p.submissions_pending} bài tập, {p.quizzes_pending ?? 0} bài kiểm tra, {p.journals_pending} nhật
        ký. Lịch: {p.schedules_pending}; ngoại lệ: {p.exceptions_pending}.
      </p>
      <div className="perf-columns perf-v4-overview">
        <PersonalKpiTrend detail={d} />
        <div className="perf-detail-stack">
          <PersonalProgress person={p} />
          <Panel className="perf-panel"><div className="perf-panel-heading"><h2>Sắp đến hạn</h2><a className="v4-link" href="#v4-activities">Xem tất cả</a></div>
            {d.todo.slice(0,3).map(t => <div className="v4-list-row" key={t.id}><i><Clock size={17}/></i><span><strong>{t.title}</strong><small>{t.kind} · {new Date(t.due_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</small></span>{t.course_id && <a className="v4-link" href={courseHref(t.course_id)}>Mở</a>}</div>)}
            {!d.todo.length && <p className="v4-muted">Không có nhiệm vụ chưa nộp trong kỳ.</p>}
          </Panel>
        </div>
      </div>
      <Panel className="perf-panel" id="v4-journals">
        <div className="perf-panel-heading"><h2>Nhật ký theo tuần báo cáo</h2>{d.courseId && <a className="v4-link" href={courseHref(d.courseId)}>Mở nhật ký</a>}</div>
        <div className="perf-table"><table><thead><tr><th>Tuần báo cáo</th><th>Hạn nộp</th><th>Trạng thái</th><th>KPI</th></tr></thead><tbody>
        {d.journals.map(j => <tr key={j.id}><td><strong>{j.period_label}</strong></td><td>{new Date(j.due_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</td><td>{j.status}</td><td>{j.kpi_published ? 'Đã công bố' : 'Chưa công bố'}</td></tr>)}
        {!d.journals.length && <tr><td colSpan={4} className="perf-empty">Chưa có nhật ký trong kỳ.</td></tr>}
        </tbody></table></div>
      </Panel>
      <Panel className="perf-panel v4-activity-panel" id="v4-activities">
        <h2>Hoạt động học tập</h2>
        <div className="ssi-v4-directory-tabs" role="group" aria-label="Lọc hoạt động">
          {([['all','Tất cả'],['todo','Cần hoàn thành'],['submitted','Đã nộp'],['feedback','Điểm & phản hồi']] as const).map(([key,label]) => <button type="button" key={key} aria-pressed={activityTab===key} onClick={() => setActivityTab(key)}>{label}</button>)}
        </div>
      {(activityTab === "all" || activityTab === "submitted") && <div className="perf-columns">
        <Panel className="perf-panel">
          <h2>Bài tập và phản hồi</h2>
          {d.assignments
            ? d.assignments.map((a) => (
                <div className="perf-kpi" key={a.id}>
                  <div>
                    <strong>{a.title}</strong>
                    <p>
                      {a.status === 'Đã nộp' ? 'Đã nộp · Chờ chấm' : a.status}
                      {a.is_late ? ' · Nộp muộn' : ''}
                    </p>
                    <p>
                      {a.score_hidden
                        ? 'Điểm chưa được công bố'
                        : a.score != null
                          ? `Điểm: ${number(a.score)}/${a.max_score}`
                          : 'Chưa có điểm'}
                    </p>
                    {a.feedback && <p>{a.feedback}</p>}
                    <a className={button} href={courseHref(a.course_id)}>
                      Mở bài tập trong khóa
                    </a>
                  </div>
                </div>
              ))
            : d.feedback.map((f, i) => (
                <div className="perf-kpi" key={i}>
                  <div>
                    <strong>
                      {f.title} · {number(f.score)}/{f.max_score}
                    </strong>
                    <p>{f.feedback || 'Chưa có nhận xét.'}</p>
                  </div>
                </div>
              ))}
          {!(d.assignments?.length ?? d.feedback.length) && (
            <p>Không có bài tập đến hạn trong khoảng ngày đã chọn.</p>
          )}
        </Panel>
        <Panel className="perf-panel">
          <h2>Bài kiểm tra đã nộp</h2>
          {d.quizzes.map((q, i) => (
            <div className="perf-kpi" key={q.attempt_id ?? i}>
              <div>
                <strong>{q.title}</strong>
                <p>{q.total_score == null && q.status !== 'Đã chấm' ? 'Đã nộp · Chờ chấm tự luận' : q.status}</p>
                <p>
                  {q.score_hidden
                    ? 'Điểm chưa được công bố'
                    : q.total_score == null
                      ? 'Chưa có điểm tổng kết'
                      : `Điểm: ${number(q.total_score)}/${q.max_score}`}
                </p>
                {q.course_id && (
                  <a className={button} href={courseHref(q.course_id)}>
                    Mở bài kiểm tra trong khóa
                  </a>
                )}
              </div>
            </div>
          ))}
          {!d.quizzes.length && <p>Không có bài kiểm tra đã nộp trong khoảng ngày này.</p>}
        </Panel>
      </div>}
      {(activityTab === "all" || activityTab === "todo") && <Panel className="perf-panel">
        <h2>Việc cần hoàn thành trong kỳ</h2>
        {d.todo.map((t) => (
          <div className="perf-kpi" key={t.id}>
            <div>
              <strong>{t.title}</strong>
              <p>
                {t.kind} · {new Date(t.due_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
              </p>
              {t.course_id && (
                <a className={button} href={courseHref(t.course_id)}>
                  Mở khóa học
                </a>
              )}
            </div>
          </div>
        ))}
        {!d.todo.length && (
          <p>Không có bài/nhiệm vụ chưa nộp trong kỳ. Bài đã nộp chờ chấm được liệt kê ở trên.</p>
        )}
      </Panel>}
      {(activityTab === "all" || activityTab === "feedback") && <><ScoreChart detail={d} />{activityTab === "feedback" && d.feedback.map((f,i) => <div className="perf-kpi" key={i}><div><strong>{f.title} · {number(f.score)}/{f.max_score}</strong><p>{f.feedback || 'Chưa có nhận xét.'}</p></div></div>)}</>}
      </Panel>
        <Panel className="perf-panel" id="v4-kpi-metrics">
          <h2>KPI thực hành · 11 chỉ số</h2>
          {d.kpi ? (
            <>
              <p className="perf-caption">
                {d.courseName ?? 'Khóa học trong phạm vi'} · {d.periodCode ?? d.period}
                {d.periodStart && d.periodEnd
                  ? ' · ' + dateLabel(d.periodStart) + ' – ' + dateLabel(d.periodEnd)
                  : ''}
                . Chỉ tính các mục tiêu áp dụng cho giai đoạn này.
              </p>
              <div className="perf-table"><table><thead><tr><th>Chỉ số</th><th>Thực tế</th><th>Mục tiêu</th><th>Tiến độ</th><th>Trạng thái</th></tr></thead><tbody>
                {applied.map(m => <tr key={m.key}><td><strong>{m.label}</strong>{m.note && <small>{m.note}</small>}</td><td>{number(m.rawValue)} {m.unit}</td><td>{number(m.target)} {m.unit}</td><td><strong>{number(m.rawPercent,'%')}</strong>{m.rawPercent != null && <progress max={100} aria-label={m.label} value={Math.max(0,Math.min(100,m.rawPercent))}/>}</td><td>{m.status}</td></tr>)}
              </tbody></table></div>
              {unused.length > 0 && (
                <details className="perf-method">
                  <summary>{unused.length} chỉ số không áp dụng cho giai đoạn này</summary>
                  <ul>
                    {unused.map((m) => (
                      <li key={m.key}>
                        {m.label} · {m.note ?? 'Chưa có mục tiêu trong giai đoạn'}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          ) : (
            <><div className="perf-table"><table><thead><tr><th>Chỉ số</th><th>Thực tế</th><th>Mục tiêu</th><th>Tiến độ</th><th>Trạng thái</th></tr></thead><tbody>{KPI_DEFINITIONS.map(m=><tr key={m.key}><td><strong>{m.label}</strong></td><td>—</td><td>—</td><td>—</td><td><StatusTag label="Chưa công bố" tone="neutral"/></td></tr>)}</tbody></table></div><p className="perf-caption">Điểm và mục tiêu của kỳ chỉ hiển thị khi có dữ liệu công bố hợp lệ.</p></>
          )}
          {d.courseId && (
            <a className={button} href={courseHref(d.courseId)}>
              Mở khóa học và nhật ký
            </a>
          )}
        </Panel>
    </div>
  );
}
function MentorDashboard({
  report,
  onPage,
  rows,
  onSelect,
  onLearners,
}: {
  report: PerformanceReport;
  onPage: (page: number) => void;
  rows: PerformanceMentor[];
  onSelect: (m: PerformanceMentor) => void;
  onLearners: (id: string) => void;
}) {
  const total = (key: keyof PerformanceMentor) =>
    Number(
      report.mentorSummary[
        (key === 'reported_on_time' ? 'onTime' : key) as keyof PerformanceReport['mentorSummary']
      ] ?? 0,
    );
  return (
    <>
      <div className="perf-stats">
        <Stat
          label="Mentor trong phạm vi"
          value={report.mentorTotal}
          note="Có phân công hoặc nhiệm vụ trong kỳ"
          icon={Users}
        />
        <Stat
          label="Báo cáo hiện tại đúng hạn"
          value={`${total('reported_on_time')}/${total('due')}`}
          note={percent(total('reported_on_time'), total('due')) + ' nhiệm vụ đến hạn'}
          icon={ClipboardCheck}
        />
        <Stat label="Chờ admin duyệt" value={total('pending')} note="Tách khỏi chưa hoàn thành" icon={Clock} />
        <Stat
          label="Phản hồi / duyệt mới"
          value={total('reviews')}
          note="Chỉ sự kiện từ khi bật dashboard"
          icon={BarChart3}
        />
      </div>
      <div className="perf-columns">
        <Panel className="perf-panel">
          <h2>Báo cáo hiện tại đúng hạn</h2>
          <p className="perf-caption">Tối đa 12 mentor đầu trên trang hiện tại.</p>
          {rows.slice(0, 12).map((m) => (
            <Bar
              key={m.id}
              label={m.name}
              value={m.reported_on_time}
              max={m.due}
              caption={`${m.reported_on_time}/${m.due} · ${percent(m.reported_on_time, m.due)}`}
            />
          ))}
          {!rows.length && <p className="perf-empty">Chưa có mentor thuộc bộ lọc.</p>}
        </Panel>
        <Panel className="perf-panel">
          <h2>Khối lượng và kết quả phê duyệt</h2>
          <Bar label="Đã giao" value={total('assigned')} max={total('assigned')} />
          <Bar label="Đã được admin duyệt" value={total('approved')} max={total('assigned')} />
          <Bar label="Báo cáo chờ admin" value={total('pending')} max={total('assigned')} />
          <Bar label="Quá hạn chưa báo cáo / cần sửa" value={total('overdue')} max={total('assigned')} />
          <p className="perf-caption">Các chỉ số mô tả khối lượng hiện tại, không tự tạo điểm xếp hạng mentor.</p>
        </Panel>
      </div>
      <Panel className="perf-panel">
        <h2>Đối chiếu mentor</h2>
        <div className="perf-table" role="region" aria-label="Bảng hiệu suất mentor" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Mentor</th>
                <th>TTS</th>
                <th>Đã giao</th>
                <th>Đúng hạn / đến hạn</th>
                <th>Đã duyệt</th>
                <th>Phản hồi mới</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td>
                    <strong>{m.name}</strong>
                    <small>{m.code}</small>
                  </td>
                  <td>
                    <button className={button} onClick={() => onLearners(m.id)}>
                      {m.learners} TTS
                    </button>
                  </td>
                  <td>{m.assigned}</td>
                  <td>
                    {m.reported_on_time}/{m.due}
                  </td>
                  <td>{m.approved}</td>
                  <td>{m.reviews}</td>
                  <td>
                    <button className={button} onClick={() => onSelect(m)} aria-label={'Xem mentor ' + m.code}>
                      Xem
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="perf-pagination">
          <span>
            Trang {report.page} · {report.mentorTotal} mentor
          </span>
          <div>
            <button className={button} disabled={report.page <= 1} onClick={() => onPage(report.page - 1)}>
              Trước
            </button>
            <button
              className={button}
              disabled={report.page * report.pageSize >= report.mentorTotal}
              onClick={() => onPage(report.page + 1)}
            >
              Sau
            </button>
          </div>
        </div>
      </Panel>
    </>
  );
}
