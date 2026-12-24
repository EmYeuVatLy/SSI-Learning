import { ArrowLeft, NotebookText, Plus } from 'lucide-react';
import { isoWeekMonday } from '../../../shared/internship-policy';
import type { Course, UserProfile, WeeklyJournalRow } from '../../types/lms';
import { formatVnDate, formatVnDateTime } from '../../utils/lmsHelpers';
import { EmptyState, Modal, mapWorkflowTone } from '../common/UiPrimitives';
import { CourseBadge } from './CourseSummary';
import './CourseJournal.css';

type Journal = WeeklyJournalRow;
const number = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 2});
const published = (j: Journal) => j.status === 'Đã duyệt' && j.kpiPublished;
const deadline = (j: Journal) => formatVnDateTime(j.dueAt).replace(' ', ' · ');
const score = (j: Journal) => !published(j) ? 'Chưa công bố' :
  j.overallPercent == null || !Number.isFinite(j.overallPercent) ? 'Chưa có điểm' : number.format(j.overallPercent) + '/100';

function reportWeek(code: string) {
  try {
    const start = isoWeekMonday(code);
    const end = new Date(Date.parse(start) + 6 * 86400000).toISOString();
    return formatVnDate(start) + ' – ' + formatVnDate(end);
  } catch {
    return code || 'Chưa xác định';
  }
}

interface Context {
  course: Course;
  actor: UserProfile;
  users: UserProfile[];
}

function owner(j: Journal, users: UserProfile[]) {
  const u = users.find(person => person.id === j.learnerId);
  return u ? [u.name, u.code].filter(Boolean).join(' · ') : j.learnerId;
}

function Facts({course,actor,users,item}: Context & {item: Journal}) {
  const live = published(item);
  return <dl className="cj-facts">
    <div><dt>Khóa học</dt><dd>{course.name}</dd></div>
    {actor.role !== 'learner' && <div><dt>Học viên</dt><dd>{owner(item, users)}</dd></div>}
    <div><dt>Tuần báo cáo</dt><dd>{reportWeek(item.periodCode)}</dd></div>
    <div><dt>Hạn nộp</dt><dd>{deadline(item)}</dd></div>
    <div><dt>Nhật ký</dt><dd><CourseBadge label={item.status} tone={mapWorkflowTone(item.status)}/></dd></div>
    <div><dt>KPI</dt><dd><CourseBadge label={live ? 'Đã công bố' : 'Chưa công bố'} tone={live ? 'success' : 'neutral'}/></dd></div>
    <div><dt>Điểm KPI</dt><dd>{score(item)}</dd></div>
  </dl>;
}

export function JournalPreview(props: Context & {item: Journal; close: () => void; open: () => void}) {
  return <Modal open title={'Nhật ký · ' + props.item.periodLabel} maxWidth="cj-dialog" onClose={props.close}>
    <div className="cj-preview">
      <Facts {...props}/>
      <button type="button" className="lc-btn lc-primary" onClick={props.open}><NotebookText size={17}/>Mở nhật ký trong khóa</button>
    </div>
    <div className="cj-footer"><button type="button" className="lc-btn" onClick={props.close}>Đóng</button></div>
  </Modal>;
}

interface JournalProps extends Context {
  journals: Journal[];
  selected?: Journal;
  highlight?: string;
  preview: (id: string) => void;
  back: () => void;
  create: () => void;
  edit: (j: Journal) => void;
  review: (j: Journal) => void;
}

export function CourseJournal(props: JournalProps) {
  const {actor, course, users, journals, selected: item} = props;
  const staff = actor.role === 'admin' || actor.role === 'mentor';
  const canCreate = (actor.role === 'learner' || actor.role === 'admin') && course.status === 'Đang mở';
  if (!item) return <section className="lc-card cj-list">
    <div className="lc-heading lc-between flex-wrap">
      <h2>Nhật ký theo tuần</h2>
      {canCreate && journals.length > 0 && <button type="button" onClick={props.create} className="lc-btn"><Plus size={16}/>Tạo / Mở nhật ký tuần</button>}
    </div>
    {!journals.length && <EmptyState title="Chưa có nhật ký KPI trong khóa này"
      description="Tạo nhật ký tuần để ghi nhận đầu việc thực hành và 11 chỉ số KPI gửi duyệt."
      actionLabel={canCreate ? 'Tạo nhật ký đầu tiên' : undefined} onAction={canCreate ? props.create : undefined}/>}
    {journals.map(j => {
      const tone = published(j) ? 'success' : mapWorkflowTone(j.status);
      return <button type="button" key={j.id} className="lc-row" id={'course-journal-' + j.id}
        aria-haspopup="dialog" data-calendar-target={props.highlight === j.id || undefined} onClick={() => props.preview(j.id)}>
        <span className="lc-icon" data-tone={tone}><NotebookText size={18}/></span>
        <span><strong>Nhật ký KPI · {j.periodLabel}</strong>
          {staff && <small>{owner(j,users)}</small>}<small>Hạn {deadline(j)}</small>
        </span>
        <CourseBadge label={published(j) ? 'Đã công bố' : j.status} tone={tone}/>
      </button>;
    })}
  </section>;

  const editable = canCreate && (['Nháp','Yêu cầu sửa','Mở lại'].includes(item.status) ||
    (actor.role === 'admin' && item.status === 'Đã gửi'));
  const reviewable = staff && ['Đã gửi','Chờ duyệt','Đã duyệt'].includes(item.status);
  const metrics = item.kpiSummary?.metrics ?? [];
  const visible = published(item) || staff;
  return <section className="lc-card cj-detail" tabIndex={-1} id="course-journal-detail">
    <button type="button" onClick={props.back} className="lc-back"><ArrowLeft size={16}/>Nhật ký theo tuần</button>
    <div className="lc-heading lc-between flex-wrap">
      <div><h2>Nhật ký · {item.periodLabel}</h2><small>{[item.periodCode, item.roadmapPhase].filter(Boolean).join(' · ')}</small></div>
      <div className="flex flex-wrap gap-2">
        {editable && <button className="lc-btn lc-primary" type="button" onClick={() => props.edit(item)}>
          {staff ? 'Nhập/chỉnh cho học viên' : 'Nhập liệu / Gửi duyệt'}
        </button>}
        {reviewable && <button className="lc-btn lc-primary" type="button" onClick={() => props.review(item)}>Nhận xét / Duyệt</button>}
      </div>
    </div>
    <div className="cj-columns">
      <Facts {...props} item={item}/>
      <div className="cj-text">
        {[['Công việc',item.workSummary],['Kết quả',item.resultsSummary],['Khó khăn',item.blockersSummary],['Kế hoạch tiếp theo',item.nextPlan]].map(([label,value]) =>
          <div key={label}><strong>{label}</strong><p>{value || 'Chưa cập nhật'}</p></div>)}
        {item.evidenceLinks.length > 0 && <div><strong>Minh chứng</strong>{item.evidenceLinks.map((link,i) =>
          <p key={i}>{/^https?:\/\//i.test(link) ? <a href={link} target="_blank" rel="noopener noreferrer">{link}</a> : link}</p>)}</div>}
      </div>
    </div>
    <div className="lc-between flex-wrap cj-kpi-head">
      <h3>11 chỉ số KPI thực hành</h3>
      {visible && item.classification && <CourseBadge label={item.classification} tone={mapWorkflowTone(item.classification)}/>}
    </div>
    {visible && metrics.length > 0 ? <div className="overflow-x-auto" role="region" aria-label="Kết quả KPI từng chỉ số" tabIndex={0}>
      <table className="cj-table">
        <thead><tr><th>Chỉ số</th><th>Mục tiêu</th><th>Thực hiện</th><th>Tỷ lệ đạt</th></tr></thead>
        <tbody>{metrics.map(m => <tr key={m.key}>
          <th scope="row">{m.label}<small>{m.unit}{m.note && ' · ' + m.note}</small></th>
          <td>{m.status === 'Không áp dụng' || m.target == null ? '—' : number.format(m.target)}</td>
          <td>{m.rawRangeText || (m.rawValue == null ? '—' : number.format(m.rawValue))}</td>
          <td>{m.status !== 'Hợp lệ' ? m.status : m.rawPercent == null ? '—' : number.format(m.rawPercent) + '%'}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p>{published(item) ? 'Chưa có chi tiết từng chỉ số.' : 'KPI được công bố sau khi mentor phê duyệt.'}</p>}
    <div className="cj-feedback"><strong>Nhận xét · Phiên bản {item.revision}</strong><p>{item.reviewReason || 'Chưa có nhận xét duyệt'}</p>
      {item.updatedAt && <small>Cập nhật {item.updatedAt}</small>}</div>
  </section>;
}
