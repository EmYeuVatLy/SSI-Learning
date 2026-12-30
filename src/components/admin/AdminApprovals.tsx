import { useMemo, useRef, useState } from 'react';
import { Download, Files, Search } from 'lucide-react';
import type { ApprovalItem, InboxState, LmsStoreState, UserProfile, WorkflowStatus } from '../../types/lms';
import { buildSafeCsv } from '../../../shared/csv';
import { exportReportCsv } from '../../services/reportExport';
import { canApproveCohort, getVisibleUsersForActor } from '../../utils/lmsHelpers';
import { inboxState } from '../common/InboxActions';
import { EmptyState, Panel } from '../common/UiPrimitives';
import { ApprovalDetail, ApprovalBadge, recordCode, recordTime, type ReviewRunner } from './ApprovalDetail';
import '../../design-system/approvals.css';

interface AdminApprovalsProps {
  state: LmsStoreState;
  actor: UserProfile;
  onRunMutation: ReviewRunner;
}

const categories = ['Nhật ký tuần / KPI', 'Checklist minh chứng', 'Việc mentor giao', 'Học bù'];
const statuses: WorkflowStatus[] = ['Chờ duyệt', 'Đã gửi', 'Yêu cầu sửa', 'Đã duyệt', 'Mở lại', 'Nháp'];
const tabs = ['Chờ duyệt', 'Yêu cầu sửa', 'Đã duyệt', 'all'] as const;
const pending = (item: ApprovalItem) => ['Đã gửi','Chờ duyệt'].includes(item.status);
const keyOf = (item: ApprovalItem) => item.sourceKind + ':' + item.id;
const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d').trim();

export function AdminApprovals({state, actor, onRunMutation}: AdminApprovalsProps) {
  const [shelf,setShelf] = useState<InboxState>('active');
  const [category,setCategory] = useState('all');
  const [query,setQuery] = useState('');
  const [selection,setSelection] = useState('');
  const [exporting,setExporting] = useState(false);
  const [exportError,setExportError] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);

  const records = useMemo(() => {
    const users = new Map(getVisibleUsersForActor(state,actor).map(u => [u.id,u.code]));
    const courses = new Map(state.courses.map(c => [c.id,c]));
    return state.approvals.filter(a => users.has(a.learnerId) &&
      (actor.role !== 'mentor' || canApproveCohort(actor,a.cohortId))).map(item => {
      const code = users.get(item.learnerId);
      const course = courses.get(item.courseId);
      return {item,code,course,shelf:inboxState(state,item.sourceKind,item.id),
        search:normalize([item.id,recordCode(item),item.learnerName,code,item.title,item.periodLabel,
          item.category,course?.code,course?.name].join(' '))};
    });
  },[state,actor]);

  const pendingCount = records.filter(r => r.shelf === 'active' && pending(r.item)).length;
  const [status,setStatus] = useState(pendingCount ? 'Chờ duyệt' : 'all');
  const scoped = records.filter(r => r.shelf === shelf);
  const term = normalize(query);
  const matches = scoped.filter(({item,search}) =>
    (category === 'all' || item.category === category) &&
    (status === 'all' || (status === 'Chờ duyệt' ? pending(item) : status === item.status)) &&
    search.includes(term));
  const selected = matches.find(r => keyOf(r.item) === selection) ?? matches[0];

  function resetSelection() {
    setSelection('');
    if (list.current) list.current.scrollTop = 0;
  }
  function changeTab(next: InboxState, filter = 'all') {
    setShelf(next);
    setStatus(filter);
    resetSelection();
  }
  async function download() {
    setExporting(true);
    setExportError(false);
    try {
      const csv = buildSafeCsv(
        ['Hồ sơ','ID','Học viên','Mã học viên','Khóa học','Nhóm hồ sơ','Tiêu đề','Kỳ','Trạng thái','Cập nhật','Kết quả','Công bố KPI'],
        matches.map(({item,code,course}) => [recordCode(item),item.id,item.learnerName,code,course?.code,item.category,
          item.title,item.periodLabel,item.status,recordTime(item),item.metricRange,
          item.isKpiItem ? (item.kpiPublished ? 'Đã công bố' : 'Chưa công bố') : ''])
      );
      await exportReportCsv(csv,'danh-sach-ho-so.csv');
    } catch { setExportError(true); }
    finally { setExporting(false); }
  }

  return <div className="v4-page-stack approvals">
    <div className="v4-page-head v4-strict-head">
      <div><h1>Nhật ký/KPI chờ duyệt</h1><p>{pendingCount} hồ sơ cần xử lý</p></div>
      <button className="v4-btn" disabled={exporting || !matches.length} onClick={download}>
        <Download size={16}/>Xuất danh sách
      </button>
    </div>
    {exportError && <p role="alert">Không thể xuất danh sách. Vui lòng thử lại.</p>}
    <div className="ssi-v4-directory-tabs" role="group" aria-label="Trạng thái hồ sơ">
      {tabs.map(st => <button key={st} aria-pressed={shelf === 'active' && (st === status ||
        (st === 'Chờ duyệt' && status === 'Đã gửi') || (st === 'all' && ['Nháp','Mở lại'].includes(status)))}
        onClick={() => changeTab('active',st)}>{st === 'all' ? 'Tất cả' : st}</button>)}
      {(['archive','trash'] as const).map(st => <button key={st} aria-pressed={shelf === st}
        onClick={() => changeTab(st)}>{st === 'archive' ? 'Lưu trữ' : 'Thùng rác'}</button>)}
    </div>
    <div className="approval-filters" data-report-filter>
      <label><Search size={16}/><input type="search" value={query} onChange={e => {setQuery(e.target.value);resetSelection();}}
        aria-label="Tìm hồ sơ" placeholder="Tìm hồ sơ"/></label>
      <select aria-label="Nhóm hồ sơ" value={category} onChange={e => {setCategory(e.target.value);resetSelection();}}>
        <option value="all">Tất cả nhóm</option>
        {categories.map(cat => <option key={cat}>{cat}</option>)}
      </select>
      <select aria-label="Lọc hồ sơ theo trạng thái" value={status} onChange={e => changeTab(shelf,e.target.value)}>
        <option value="all">Tất cả trạng thái</option>
        {statuses.map(st => <option key={st}>{st}</option>)}
      </select>
      <button className="v4-btn" onClick={() => {changeTab('active');setCategory('all');setQuery('');}}>Đặt lại</button>
      <span role="status" className="approval-count"><Files size={16}/>
        <span><b>{matches.length}</b>{matches.length !== scoped.length && ' / '+scoped.length} hồ sơ</span>
      </span>
    </div>
    {!selected ? <EmptyState title={status === 'Chờ duyệt' && !pendingCount && shelf === 'active'
      ? 'Không có hồ sơ chờ duyệt' : 'Không có hồ sơ phù hợp'}
      description="Đổi bộ lọc hoặc chọn Đặt lại để xem tất cả hồ sơ đang hiển thị."/> :
    <Panel className="v4-strict-split">
      <div className="approval-list" ref={list} role="group" aria-label="Danh sách hồ sơ">
        {matches.map(({item}) => <button key={keyOf(item)} aria-pressed={selected.item === item}
          onClick={() => {
            setSelection(keyOf(item));
            if (window.matchMedia('(max-width: 760px)').matches || (detail.current?.getBoundingClientRect().top ?? 0) < 60)
              detail.current?.scrollIntoView({block:'start'});
          }}>
          <span className="approval-row-head"><ApprovalBadge label={item.status}/><small>{recordCode(item)}</small></span>
          <span className="approval-name">{item.learnerName} · {item.sourceKind === 'checklist' ? item.dueDate : item.periodLabel}</span>
          <small>{item.sourceKind === 'journal' ? item.category : item.title} · {recordTime(item)}</small>
        </button>)}
      </div>
      <div ref={detail} className="approval-detail">
        <ApprovalDetail key={keyOf(selected.item)} item={selected.item} course={selected.course}
          journal={selected.item.sourceKind === 'journal' ? state.weeklyJournals.find(j => j.id === selected.item.id) : undefined}
          canReview={shelf === 'active' && selected.item.learnerId !== actor.id && canApproveCohort(actor,selected.item.cohortId)}
          shelf={shelf} run={onRunMutation}/>
      </div>
    </Panel>}
  </div>;
}
