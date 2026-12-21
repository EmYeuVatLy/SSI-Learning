import {InboxActions,InboxFilter,inboxState} from '../common/InboxActions';
import React, { useMemo, useState } from 'react';
import { ClipboardCheck, History, Lock } from 'lucide-react';
import type {
  InboxState,
  ApprovalCategory,
  ApprovalItem,
  LmsStoreState,
  UserProfile,
  WorkflowStatus,
} from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { canApproveCohort, getVisibleUsersForActor } from '../../utils/lmsHelpers';
import { EmptyState, Modal, Panel, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';

interface AdminApprovalsProps {
  state: LmsStoreState;
  actor: UserProfile;
  onRunMutation: (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;
}

const CATEGORIES: Array<'all' | ApprovalCategory> = [
  'all',
  'Nhật ký tuần / KPI',
  'Checklist minh chứng',
  'Việc mentor giao',
  'Học bù',
];

const STATUSES: Array<'all' | WorkflowStatus> = [
  'all',
  'Chờ duyệt',
  'Đã gửi',
  'Yêu cầu sửa',
  'Đã duyệt',
  'Mở lại',
  'Nháp',
];

export const AdminApprovals: React.FC<AdminApprovalsProps> = ({ state, actor, onRunMutation }) => {
  const [shelf,setShelf]=useState<InboxState>("active");
  const [catFilter, setCatFilter] = useState<'all' | ApprovalCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | WorkflowStatus>('all');
  const [selectedKey,setSelectedKey]=useState('');
  const [query,setQuery]=useState('');
  const [reviewTarget, setReviewTarget] = useState<ApprovalItem | null>(null);
  const [rStatus, setRStatus] = useState<'Đã duyệt' | 'Yêu cầu sửa' | 'Mở lại'>('Đã duyệt');
  const [rReason, setRReason] = useState('');

  const visibleLearners = useMemo(() => getVisibleUsersForActor(state, actor), [state, actor]);
  const visibleIds = useMemo(() => new Set(visibleLearners.map((u) => u.id)), [visibleLearners]);

  const items = useMemo(() => {
    return state.approvals.filter((a) => {
      if (!visibleIds.has(a.learnerId)) return false;
      if (actor.role==='mentor' && !canApproveCohort(actor,a.cohortId)) return false;
      if (inboxState(state,a.sourceKind,a.id)!==shelf) return false;
      if (catFilter !== 'all' && a.category !== catFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      return !query.trim() || [a.title,a.learnerName,a.periodLabel,a.category].join(" ").toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi"));
    });
  }, [state.approvals, visibleIds, catFilter, statusFilter, shelf, state.inboxStates, actor,query]);

  const selectedItem=items.find(a=>a.sourceKind+'-'+a.id===selectedKey)||items[0];
  const pendingCount=state.approvals.filter(a=>visibleIds.has(a.learnerId)&&(actor.role!=='mentor'||canApproveCohort(actor,a.cohortId))&&inboxState(state,a.sourceKind,a.id)==='active'&&['Chờ duyệt','Đã gửi'].includes(a.status)).length;
  const openReviewModal = (item: ApprovalItem) => {
    setReviewTarget(item);
    setRStatus(
      item.status === 'Đã duyệt' && item.sourceKind === 'journal' ? 'Mở lại' : 'Đã duyệt'
    );
    setRReason('');
  };

  const handleSubmitReview = () => {
    if (!reviewTarget || !rReason.trim()) return;
    const reason = rReason.trim();
    const target = reviewTarget;

    void onRunMutation(async () => {
      if (target.sourceKind === 'journal') {
        await apiClient.transitionJournal(target.id, {
          expectedRevision: target.revision,
          nextStatus: rStatus,
          reason,
        });
      } else if (target.sourceKind === 'checklist') {
        const st = rStatus === 'Mở lại' ? 'Yêu cầu sửa' : rStatus;
        await apiClient.updateChecklistItem(target.id, {
          status: st,
          reviewNote: reason,
        });
      } else if (target.sourceKind === 'makeup') {
        const st = rStatus === 'Mở lại' ? 'Yêu cầu sửa' : rStatus;
        await apiClient.reviewMakeup(target.id, {
          status: st,
          reason,
        });
      } else {
        const st = rStatus === 'Mở lại' ? 'Yêu cầu sửa' : rStatus;
        await apiClient.updateMentoringTask(target.id, {
          status: st,
          reviewNote: reason,
        });
      }
    }, `Đã cập nhật trạng thái "${rStatus}" kèm lý do.`).then((ok) => {
      if (ok) setReviewTarget(null);
    });
  };

  return (
    <div className="v4-page-stack">
      <div className="v4-page-head v4-strict-head">
        <div><h1>Nhật ký/KPI chờ duyệt</h1><p>{pendingCount} hồ sơ cần xử lý</p></div>
      </div>
      <div className="ssi-v4-directory-tabs" role="group" aria-label="Trạng thái hồ sơ">
        {(['Chờ duyệt','Yêu cầu sửa','Đã duyệt','all'] as const).map(st=><button key={st} type="button" aria-pressed={shelf==='active'&&statusFilter===st} onClick={()=>{setShelf('active');setStatusFilter(st)}}>{st==='all'?'Tất cả':st}</button>)}
        {(['archive','trash'] as const).map(st=><button key={st} type="button" aria-pressed={shelf===st} onClick={()=>{setShelf(st);setStatusFilter('all')}}>{st==='archive'?'Lưu trữ':'Thùng rác'}</button>)}
      </div>
      <div className="v4-strict-toolbar">
        <input className="v4-btn" type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Tìm hồ sơ" placeholder="Tìm hồ sơ"/>
        <select className="v4-btn" aria-label="Nhóm hồ sơ" value={catFilter} onChange={e=>setCatFilter(e.target.value as 'all'|ApprovalCategory)}>{CATEGORIES.map(cat=><option key={cat} value={cat}>{cat==='all'?'Tất cả nhóm':cat}</option>)}</select>
        <select className="v4-btn" aria-label="Lọc hồ sơ theo trạng thái" value={statusFilter} onChange={e=>setStatusFilter(e.target.value as 'all'|WorkflowStatus)}>{STATUSES.map(st=><option key={st} value={st}>{st==='all'?'Tất cả trạng thái':st}</option>)}</select>
        <button type="button" className="v4-btn" onClick={()=>{setShelf('active');setCatFilter('all');setStatusFilter('all');setQuery('')}}>Đặt lại</button>
        <span className="v4-muted">{items.length} hồ sơ</span>
      </div>
      {/* Queue Cards */}
      {items.length === 0 ? (
        <EmptyState
          title="Không có hồ sơ chờ duyệt khớp bộ lọc"
          description="Thử chọn 'Tất cả nhóm' hoặc 'Tất cả trạng thái' để xem toàn bộ danh sách."
        />
      ) : (
        <Panel className="v4-strict-split">
          <div className="v4-strict-inbox" aria-label="Danh sách hồ sơ">
            {items.map(item=><button type="button" key={item.sourceKind+'-'+item.id} aria-pressed={selectedItem===item} onClick={()=>setSelectedKey(item.sourceKind+'-'+item.id)}><StatusTag label={item.status} tone={mapWorkflowTone(item.status)}/><strong>{item.learnerName} · {item.periodLabel}</strong><small>{item.category}</small></button>)}
          </div>
          {selectedItem&&[selectedItem].map((item) => {
            const canAct =
              item.learnerId !== actor.id &&
              (item.cohortId ? canApproveCohort(actor, item.cohortId) : actor.role === 'admin');
            return (
              <div key={`${item.sourceKind}-${item.id}`} className="v4-strict-detail space-y-3">
                <InboxActions kind={item.sourceKind} id={item.id} value={shelf} run={onRunMutation}/>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#5B6B84]">
                      <ClipboardCheck className="w-4 h-4 text-[#D7193F]" />
                      <span className="font-semibold text-[#D7193F]">{item.category}</span>
                      <span>·</span>
                      <span className="font-semibold text-[#24334B]">{item.learnerName}</span>
                      <span>·</span>
                      <span className="font-mono-num">{item.periodLabel}</span>
                    </div>
                    <h2 className="text-base font-semibold text-[#24334B] mt-1">{item.title}</h2>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <StatusTag label={item.status} tone={mapWorkflowTone(item.status)} />
                    {canAct && shelf==="active" ? (
                      <button
                        type="button"
                        onClick={() => openReviewModal(item)}
                        className="px-3.5 py-1.5 rounded-xl bg-[#D7193F] text-white text-xs font-semibold hover:bg-[#B91335]"
                      >
                        Xử lý / Duyệt
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-[#56657A]">
                        <Lock className="w-3.5 h-3.5" /> Chỉ xem
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-sm text-[#24334B] leading-relaxed">{item.currentContent}</p>

                <div className="grid grid-cols-2 gap-4 p-3 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0] text-xs">
                  <div>
                    <span className="text-[#5B6B84]">Kết quả / Hiện trạng: </span>
                    <strong className="font-mono-num text-[#24334B]">{item.metricRange}</strong>
                    {item.isKpiItem && !item.kpiPublished && (
                      <span className="ml-2 text-[#D7193F] font-medium">(Chưa công bố KPI)</span>
                    )}
                  </div>
                  <div>
                    <span className="text-[#5B6B84]">Nguồn ghi nhận: </span>
                    <strong className="text-[#24334B]">{item.sourceLabel}</strong>
                  </div>
                </div>

                <details className="text-xs text-[#5B6B84]">
                  <summary className="cursor-pointer font-medium text-[#24334B] inline-flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" />
                    Phiên bản hiện tại (v{item.revision})
                  </summary>
                  <div className="mt-2 space-y-1.5 pl-4 border-l border-[#E4E8F0]">
                    {item.revisions.map((rev) => (
                      <div key={rev.version} className="py-1">
                        <span className="font-mono-num font-semibold text-[#24334B]">
                          v{rev.version} · {rev.updatedAt}
                        </span>{' '}
                        · {rev.updatedBy} · <strong className="text-[#24334B]">{rev.status}</strong> ·{' '}
                        <span>{rev.metricRange}</span>
                        <div>Lý do: {rev.reason}</div>
                      </div>
                    ))}
                  </div>
                </details>
              </div>
            );
          })}
        </Panel>
      )}

      {/* REVIEW MODAL */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={`Xử lý hồ sơ: ${reviewTarget?.title || ''}`}
        subtitle={
          reviewTarget
            ? `${reviewTarget.learnerName} · ${reviewTarget.category} · Revision v${reviewTarget.revision}`
            : undefined
        }
      >
        {reviewTarget && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#F5F6FA] border border-[#E4E8F0] text-xs text-[#24334B]">
              {reviewTarget.currentContent}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#24334B] mb-1.5">
                Trạng thái tiếp theo
              </label>
              <div
                className={`grid gap-2 ${
                  reviewTarget.sourceKind === 'journal' ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                {(reviewTarget.sourceKind === 'journal'
                  ? (['Đã duyệt', 'Yêu cầu sửa', 'Mở lại'] as const)
                  : (['Đã duyệt', 'Yêu cầu sửa'] as const)
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setRStatus(st)}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold ${
                      rStatus === st
                        ? 'border-[#D7193F] bg-[#FDF2F4] text-[#D7193F]'
                        : 'border-[#E4E8F0] text-[#5B6B84]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              {reviewTarget.isKpiItem && rStatus === 'Đã duyệt' && (
                <p className="text-[11px] text-emerald-700 mt-1.5">
                  Khi chuyển sang &quot;Đã duyệt&quot;, backend sẽ tính và đóng băng KPI snapshot để công bố sang Kết quả học tập.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="review-reason" className="block text-xs font-semibold text-[#24334B] mb-1">
                Lý do / Nhận xét lưu lịch sử (bắt buộc) *
              </label>
              <textarea
                id="review-reason"
                rows={3}
                value={rReason}
                onChange={(e) => setRReason(e.target.value)}
                placeholder="VD: Đủ minh chứng tuần, đồng ý công bố KPI hoặc yêu cầu bổ sung..."
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={rReason.trim().length < (reviewTarget.sourceKind === 'journal' ? 3 : 2)}
                onClick={handleSubmitReview}
                className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
              >
                Lưu quyết định ({rStatus})
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
