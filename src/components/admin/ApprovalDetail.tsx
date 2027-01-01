import { useState } from 'react';
import { formatReportWeek } from '../../utils/lmsHelpers';
import { ChevronDown, FileText, Paperclip } from 'lucide-react';
import type { ApprovalItem, Course, InboxState, WeeklyJournalRow } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { InboxActions } from '../common/InboxActions';
import { Decision as ReviewDialog } from '../common/Feedback';
import { mapWorkflowTone } from '../common/UiPrimitives';

export type ReviewRunner = (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;
type Decision = 'Đã duyệt' | 'Yêu cầu sửa' | 'Mở lại';
const prefix = {journal:'NK',checklist:'CL',mentoring_task:'MT',makeup:'HB'};
export function recordCode(item: ApprovalItem) {
  const id = item.id;
  const local = id.match(/^(?:j|checklist-result-)([0-9]+)$/);
  if (local) return prefix[item.sourceKind] + '-' + local[1].padStart(3,'0');
  return /^[a-f0-9]{8}-/i.test(id) ? prefix[item.sourceKind] + '-' + id.slice(0,8).toUpperCase() : id;
}
export function recordTime(item: ApprovalItem) {
  return (item.revisions.at(-1)?.updatedAt || item.updatedAt).replace(/ (\d\d:\d\d).*$/, ' · $1');
}
export function ApprovalBadge({label}: {label:string}) {
  const tone = label === 'Đã công bố' ? 'success' : mapWorkflowTone(label);
  return <span className={'approval-badge '+tone}>{label === 'Đã gửi' ? 'Chờ duyệt' : label}</span>;
}

function Metrics({journal}: {journal:WeeklyJournalRow}) {
  const metrics = journal.kpiSummary?.metrics ?? [];
  return <section>
    <h3>{metrics.length ? 'KPI '+metrics.length+' chỉ số' : 'Chỉ số KPI'}</h3>
    {!metrics.length && <p>Chưa có kết quả từng chỉ số.</p>}
    {metrics.map(m => {
      const value = m.status === 'Hợp lệ' ? m.rawPercent : null;
      return <div key={m.key} className="approval-metric">
        <span>{m.label}</span>
        {value == null ? <small>{m.status === 'Hợp lệ' ? '—' : m.status}</small> :
          <span className="approval-meter">
            <span><i style={{width:Math.min(100,Math.max(0,value))+'%'}}/></span>
            <b>{value.toLocaleString('vi-VN',{maximumFractionDigits:2})}%</b>
          </span>}
      </div>;
    })}
  </section>;
}

function Evidence({item,journal}: {item:ApprovalItem; journal?:WeeklyJournalRow}) {
  const [busy,setBusy] = useState(false);
  const [failed,setFailed] = useState(false);
  async function openFile(id:string) {
    setBusy(true);
    setFailed(false);
    try {
      const file = await apiClient.getFileDownloadUrl(id);
      const a = document.createElement('a');
      a.href = file.downloadUrl;
      a.download = file.originalName || 'minh_chung';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  const links = journal?.evidenceLinks.filter(link => /^https?:\/\//i.test(link)) ?? [];
  return <section className="approval-content">
    <h3>Nội dung &amp; minh chứng</h3>
    {journal && ![journal.workSummary,journal.resultsSummary,journal.blockersSummary,journal.nextPlan].some(Boolean) && <p>{item.currentContent}</p>}
    {journal ? [['Công việc',journal.workSummary],['Kết quả',journal.resultsSummary],
      ['Khó khăn',journal.blockersSummary],['Kế hoạch tiếp theo',journal.nextPlan]].map(([label,content]) =>
      content && <p key={label}><b>{label}</b> · {content}</p>) : <p>{item.currentContent || 'Chưa có nội dung'}</p>}
    {links.map((link,i) => <a key={i} className="v4-btn" target="_blank" rel="noopener noreferrer" href={link}>
      <Paperclip size={15}/>Xem minh chứng {links.length > 1 ? i+1 : ''}</a>)}
    {item.evidenceFileId && <button className="v4-btn" disabled={busy} onClick={() => openFile(item.evidenceFileId!)}>
      <Paperclip size={15}/>Xem tệp minh chứng</button>}
    {failed && <p role="alert">Không thể mở tệp minh chứng. Vui lòng thử lại.</p>}
  </section>;
}

async function save(item: ApprovalItem, decision: Decision, reason: string) {
  if (item.sourceKind === 'journal') {
    return apiClient.transitionJournal(item.id,{expectedRevision:item.revision,nextStatus:decision,reason});
  }
  if (decision === 'Mở lại') throw new Error('Chỉ có thể mở lại nhật ký đã duyệt.');
  if (item.sourceKind === 'checklist') return apiClient.updateChecklistItem(item.id,{status:decision,reviewNote:reason});
  if (item.sourceKind === 'makeup') return apiClient.reviewMakeup(item.id,{status:decision,reason});
  return apiClient.updateMentoringTask(item.id,{status:decision,reviewNote:reason});
}

interface DetailProps {
  item: ApprovalItem;
  course?: Course;
  journal?: WeeklyJournalRow;
  canReview: boolean;
  shelf: InboxState;
  run: ReviewRunner;
}
function RecordInfo({item,course,journal}: Pick<DetailProps,'item'|'course'|'journal'>) {
  const code = recordCode(item);
  const source = {journal:'Nguồn KPI',checklist:'Nguồn',makeup:'Buổi học gốc',mentoring_task:'Người giao'};
  return <details className="approval-info" open>
    <summary><FileText size={17} aria-hidden="true"/>Thông tin hồ sơ<ChevronDown size={17} aria-hidden="true"/></summary>
    <dl>
      <div><dt>Mã hồ sơ</dt><dd>{code}{code !== item.id && <> <small>Mã gốc <code>{item.id}</code></small></>}</dd></div>
      <div><dt>{journal ? (item.kpiPublished ? 'KPI đã công bố' : 'KPI tạm tính') : 'Hiện trạng'}</dt>
        <dd>{item.metricRange}</dd></div>
      <div><dt>Khóa học</dt><dd>{course?.name || (item.courseId ? 'Chưa có thông tin khóa học' : 'Không gắn với khóa học')}</dd></div>
      <div><dt>Nhóm hồ sơ</dt><dd>{item.category}</dd></div>
      {journal && <>
        <div><dt>Kỳ báo cáo</dt><dd>{item.periodLabel} <small>{formatReportWeek(journal.periodCode)}</small></dd></div>
        <div><dt>Hạn nộp</dt><dd>{item.dueDate.replace(' ', ' · ')}</dd></div>
      </>}
      {item.sourceKind === 'checklist' && <div><dt>Giai đoạn và tuần</dt><dd>{item.periodLabel}</dd></div>}
      {item.sourceKind === 'makeup' && <div><dt>Ngày gửi yêu cầu</dt><dd>{item.periodLabel}</dd></div>}
      {item.sourceKind === 'mentoring_task' && <div><dt>Hạn hoàn thành</dt><dd>{item.dueDate}</dd></div>}
      <div className={journal ? 'approval-kpi-source' : undefined}>
        <dt>{source[item.sourceKind]}</dt><dd>{item.sourceLabel}</dd>
      </div>
    </dl>
  </details>;
}

export function ApprovalDetail({item,course,journal,canReview,shelf,run}: DetailProps) {
  const [review,setReview] = useState<{target:ApprovalItem;decision:Decision} | null>(null);
  const [reason,setReason] = useState('');
  const [busy,setBusy] = useState(false);
  const version = journal ? item.revision : item.revisions.at(-1)?.version;
  const period = journal?.periodLabel.replace(/^Tuần/, 'tuần');
  const awaiting = ['Đã gửi','Chờ duyệt'].includes(item.status);
  const approved = item.status === 'Đã duyệt';
  const minLength = journal ? 3 : 2;
  const changed = review && (review.target.revision !== item.revision || review.target.status !== item.status ||
    review.target.updatedAt !== item.updatedAt || !canReview);
  function start(decision:Decision) {
    setReason('');
    setReview({target:item,decision});
  }
  async function submit() {
    if (!review || busy || changed || reason.trim().length < minLength) return;
    setBusy(true);
    try {
      if (await run(() => save(review.target,review.decision,reason.trim()),'Đã cập nhật hồ sơ · '+review.decision))
        setReview(null);
    } finally {setBusy(false);}
  }

  return <>
    <header>
      <div className="approval-tags">
        <ApprovalBadge label={item.status}/>
        {version != null && <span>Phiên bản {version}</span>}
        {journal && <ApprovalBadge label={item.kpiPublished ? 'Đã công bố' : 'Chưa công bố'}/>}
      </div>
      <h2>{journal ? item.category+' — '+item.periodLabel : item.title}</h2>
      <p>{item.learnerName} · {recordTime(item)}{course && ' · '+course.code}</p>
    </header>
    <RecordInfo item={item} course={course} journal={journal}/>
    <Evidence item={item} journal={journal}/>
    {journal && <Metrics journal={journal}/>}
    <section>
      <h3>Lịch sử hồ sơ</h3>
      {item.revisions.length ? <ol className="approval-history">
        {item.revisions.map(rev =>
          <li key={rev.version}><b>{rev.status} · {rev.updatedBy}</b>
            <small>{rev.updatedAt} · Phiên bản {rev.version}</small>
            {rev.reason && <p>{rev.reason}</p>}
          </li>)}
      </ol> : <div className="v4-muted">
        <p>Chưa có lịch sử thay đổi.</p>
        {item.reviewNote && <p>{item.reviewNote}</p>}
      </div>}
    </section>
    <div className="approval-actions">
      <InboxActions kind={item.sourceKind} id={item.id} value={shelf} run={run}/>
      {canReview && (awaiting || (approved && !journal)) &&
        <button className="v4-btn" onClick={() => start('Yêu cầu sửa')}>Yêu cầu sửa</button>}
      {canReview && awaiting && <button className="v4-btn primary" onClick={() => start('Đã duyệt')}>Phê duyệt</button>}
      {canReview && approved && journal && <button className="v4-btn" onClick={() => start('Mở lại')}>Mở lại</button>}
    </div>
    {review && <ReviewDialog onClose={() => setReview(null)} busy={busy}
      tone={review.decision === 'Đã duyệt' ? 'success' : 'warning'}
      title={review.decision === 'Đã duyệt' ? (journal ? 'Duyệt nhật ký '+period+'?' : 'Phê duyệt hồ sơ?')
        : review.decision === 'Mở lại' ? 'Mở lại nhật ký '+period+'?' : (journal ? 'Yêu cầu sửa nhật ký?' : 'Yêu cầu sửa hồ sơ?')}
      message={review.decision === 'Mở lại' ? 'KPI của tuần này sẽ ngừng công bố. Học viên có thể sửa và gửi lại nhật ký.'
        : review.decision === 'Đã duyệt' ? 'Nhận xét của bạn sẽ được lưu cùng quyết định duyệt.'
        : 'Ghi rõ nội dung cần sửa để học viên có thể bổ sung và gửi lại.'}
      context={item.learnerName+' · '+item.title}
      disabled={!!changed || reason.trim().length < minLength} onConfirm={submit}
      confirmLabel={busy ? 'Đang lưu…' : review.decision === 'Mở lại' ? 'Mở lại nhật ký'
        : review.decision === 'Đã duyệt' ? (journal ? 'Duyệt nhật ký' : 'Phê duyệt') : 'Gửi yêu cầu sửa'}>
      <div className="space-y-4 text-sm">
        {changed && <p role="alert">Hồ sơ đã thay đổi. Hãy đóng và kiểm tra lại trước khi quyết định.</p>}
        <label className="block">Lý do / Nhận xét (ít nhất {minLength} ký tự)
          <textarea id="review-reason" rows={3} className="mt-2 w-full border rounded-lg p-3" required
            disabled={busy} value={reason} onChange={e => setReason(e.target.value)}/>
        </label>
      </div>
    </ReviewDialog>}
  </>;
}
