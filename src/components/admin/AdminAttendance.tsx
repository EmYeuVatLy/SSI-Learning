import React, { useMemo, useState } from 'react';
import { Archive, CheckSquare, History, Plus, RotateCcw, ShieldAlert } from 'lucide-react';
import { DEFAULT_SHIFT_CONFIG } from '../../../shared/time';
import {WorkSchedulePanel} from '../common/WorkSchedulePanel';
import {WorkExceptionPanel} from '../common/WorkExceptionPanel';
import type {
  AttendanceRecord,
  AttendanceVerifyStatus,
  LmsStoreState,
  UserProfile,
} from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import {
  calculateLateMinutes,
  formatVnDate,
  getVisibleUsersForActor,
  validateVietnamAttendanceTimes,
} from '../../utils/lmsHelpers';
import { ConfirmDialog, EmptyState, Modal, Panel, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';

interface AdminAttendanceProps {
  state: LmsStoreState;
  actor: UserProfile;
  onRunMutation: (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;
}

export const AdminAttendance: React.FC<AdminAttendanceProps> = ({ state, actor, onRunMutation }) => {
  const vnToday = state.serverVnNow.date;
  const monthPrefix = vnToday.slice(0, 7);

  const [fromDate, setFromDate] = useState(`${monthPrefix}-01`);
  const [toDate, setToDate] = useState(`${monthPrefix}-31`);
  const [personFilter, setPersonFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'pending' | 'archived'>('active');

  // Verify / Edit modal
  const [verifyTarget, setVerifyTarget] = useState<AttendanceRecord | null>(null);
  const [vInStatus, setVInStatus] = useState<AttendanceVerifyStatus>('Đã xác nhận');
  const [vOutStatus, setVOutStatus] = useState<AttendanceVerifyStatus>('Chưa bấm');
  const [vConclusionMode, setVConclusionMode] = useState<'schedule' | 'admin_ontime' | 'admin_late'>('schedule');
  const [vLateMinutes, setVLateMinutes] = useState<number>(1);
  const [vInTime, setVInTime] = useState('');
  const [vOutTime, setVOutTime] = useState('');
  const [vEvidence, setVEvidence] = useState('');
  const [vReason, setVReason] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  // Add manual missed attendance modal
  const [missedOpen, setMissedOpen] = useState(false);
  const [mUserId, setMUserId] = useState('');
  const [mDate, setMDate] = useState(vnToday);
  const [mIn, setMIn] = useState<string>(DEFAULT_SHIFT_CONFIG.shiftStart);
  const [mOut, setMOut] = useState('');
  const [mEvidence, setMEvidence] = useState('');
  const [mReason, setMReason] = useState('');
  const [missedError, setMissedError] = useState<string | null>(null);

  // Archive / Restore / Audit
  const [archiveTarget, setArchiveTarget] = useState<AttendanceRecord | null>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [restoreTarget, setRestoreTarget] = useState<AttendanceRecord | null>(null);
  const [auditTarget, setAuditTarget] = useState<AttendanceRecord | null>(null);

  const visibleLearners = useMemo(() => getVisibleUsersForActor(state, actor), [state, actor]);
  const scopedIds = useMemo(() => {
    const s = new Set(visibleLearners.map((u) => u.id));
    if (actor.role === 'admin') s.add(actor.id);
    return s;
  }, [visibleLearners, actor]);

  const filteredRecords = useMemo(() => {
    return state.attendance
      .filter((rec) => {
        if (!scopedIds.has(rec.userId)) return false;
        if (fromDate && rec.date < fromDate) return false;
        if (toDate && rec.date > toDate) return false;
        if (personFilter !== 'all' && rec.userId !== personFilter) return false;
        if (statusFilter === 'archived') return rec.archived;
        if (rec.archived) return false;
        if (statusFilter === 'pending') {
          return (
            rec.checkInStatus === 'Chờ duyệt' ||
            rec.checkOutStatus === 'Chờ duyệt' ||
            rec.adjustmentRequest?.status === 'Chờ xử lý'
          );
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.attendance, scopedIds, fromDate, toDate, personFilter, statusFilter]);

  const openVerifyModal = (rec: AttendanceRecord) => {
    const initialInTime =
      rec.verifiedClockIn || rec.adjustmentRequest?.requestedIn || rec.selfClockIn || '';
    const initialOutTime =
      rec.verifiedClockOut || rec.adjustmentRequest?.requestedOut || rec.selfClockOut || '';
    const initialMode = rec.checkInConclusionMode || 'schedule';
    const computedLate = calculateLateMinutes(initialInTime, rec.lateThreshold);

    setVerifyTarget(rec);
    setVInStatus(rec.checkInStatus === 'Chờ duyệt' ? 'Đã xác nhận' : rec.checkInStatus);
    setVOutStatus(rec.checkOutStatus);
    setVConclusionMode(initialMode);
    setVLateMinutes(rec.lateMinutes > 0 ? rec.lateMinutes : computedLate > 0 ? computedLate : 5);
    setVInTime(initialInTime);
    setVOutTime(initialOutTime);
    setVEvidence(rec.evidence || '');
    setVReason(rec.decisionReason || '');
    setVerifyError(null);
  };

  const handleValidateVerifyBeforeConfirm = () => {
    if (!verifyTarget) return;
    if (verifyTarget.userId === actor.id) {
      setVerifyError('Quản trị viên không được tự xử lý chấm công của chính mình.');
      return;
    }
    if (!vEvidence.trim()) {
      setVerifyError('Vui lòng nhập căn cứ xác nhận giờ thực tế.');
      return;
    }
    if (!vReason.trim() || vReason.trim().length < 3) {
      setVerifyError('Vui lòng nhập lý do quyết định (tối thiểu 3 ký tự).');
      return;
    }
    const timeErr = validateVietnamAttendanceTimes({
      date: verifyTarget.date,
      clockIn: vInTime || verifyTarget.selfClockIn,
      clockOut: vOutTime,
      requireClockIn: vInStatus === 'Đã xác nhận',
      requireClockOut: vOutStatus === 'Đã xác nhận',
    });
    if (timeErr) {
      setVerifyError(timeErr);
      return;
    }
    if (vInStatus === 'Đã xác nhận' && vConclusionMode === 'admin_late' && (!vLateMinutes || vLateMinutes <= 0)) {
      setVerifyError('Khi chọn "Đi trễ theo đối chiếu admin", vui lòng nhập số phút trễ > 0.');
      return;
    }
    setVerifyError(null);
    setConfirmSaveOpen(true);
  };

  const handleValidateMissedAndSave = () => {
    if (!mUserId) {
      setMissedError('Vui lòng chọn nhân sự.');
      return;
    }
    if (mUserId === actor.id) {
      setMissedError('Không tự bổ sung công cho chính mình.');
      return;
    }
    if (!mEvidence.trim() || mReason.trim().length < 3) {
      setMissedError('Vui lòng nhập đầy đủ căn cứ và lý do bổ sung.');
      return;
    }
    const timeErr = validateVietnamAttendanceTimes({
      date: mDate,
      clockIn: mIn,
      clockOut: mOut,
      requireClockIn: true,
    });
    if (timeErr) {
      setMissedError(timeErr);
      return;
    }
    setMissedError(null);
    void onRunMutation(
      () =>
        apiClient.addManualAttendance({
          userId: mUserId,
          workDate: mDate,
          clockIn: mIn,
          clockOut: mOut.trim() || null,
          evidence: mEvidence.trim(),
          reason: mReason.trim(),
        }),
      'Đã bổ sung bản ghi chấm công và lưu audit.'
    ).then((ok) => {
      if (ok) setMissedOpen(false);
    });
  };

  const canRestoreRecord = (rec: AttendanceRecord): boolean => {
    return !state.attendance.some(
      (other) => !other.archived && other.userId === rec.userId && other.date === rec.date
    );
  };

  const canMutateAttendance = actor.role === 'admin' || actor.role === 'mentor';

  const previewScheduleLate = verifyTarget
    ? calculateLateMinutes(vInTime || verifyTarget.selfClockIn, verifyTarget.lateThreshold)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
            Bảng công &amp; Xác nhận chấm công
          </h1>
          <p className="text-sm text-[#5B6B84] mt-1">
            Xác nhận riêng giờ vào/ra theo giờ Việt Nam (UTC+7), khóa chống ghi đè đồng thời theo revision và lưu vết audit đầy đủ.
          </p>
        </div>

        {actor.role==='admin' && (
          <button
            type="button"
            onClick={() => {
              setMUserId(visibleLearners[0]?.id || '');
              setMDate(state.serverVnNow.date);
              setMIn(DEFAULT_SHIFT_CONFIG.shiftStart);
              setMOut('');
              setMEvidence('');
              setMReason('');
              setMissedError(null);
              setMissedOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Bổ sung quên bấm công
          </button>
        )}
      </div>

      {/* Filters */}
      <WorkSchedulePanel state={state} actor={actor} onRunMutation={onRunMutation}/>
      <WorkExceptionPanel state={state} actor={actor} onRunMutation={onRunMutation}/>
      <Panel className="p-4 flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="att-from-date" className="block text-[11px] font-semibold text-[#5B6B84] mb-1">
            Từ ngày
          </label>
          <input
            id="att-from-date"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
          />
        </div>
        <div>
          <label htmlFor="att-to-date" className="block text-[11px] font-semibold text-[#5B6B84] mb-1">
            Đến ngày
          </label>
          <input
            id="att-to-date"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
          />
        </div>
        <div>
          <label htmlFor="att-person-filter" className="block text-[11px] font-semibold text-[#5B6B84] mb-1">
            Nhân sự
          </label>
          <select
            id="att-person-filter"
            value={personFilter}
            onChange={(e) => setPersonFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#E4E8F0] text-sm bg-white min-w-[200px]"
          >
            <option value="all">Tất cả trong phạm vi</option>
            {visibleLearners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code} · {u.name}
              </option>
            ))}
            {actor.role === 'admin' && (
              <option value={actor.id}>
                {actor.code} · {actor.name} (Bản thân)
              </option>
            )}
          </select>
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#F5F6FA] rounded-xl ml-auto">
          {(
            [
              { k: 'active', label: 'Đang hoạt động' },
              { k: 'pending', label: 'Chờ xác nhận' },
              { k: 'archived', label: 'Đã lưu trữ (Archive)' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.k}
              type="button"
              onClick={() => setStatusFilter(tab.k)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                statusFilter === tab.k
                  ? 'bg-white text-[#24334B] shadow-sm font-semibold'
                  : 'text-[#5B6B84] hover:text-[#24334B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </Panel>

      {/* Attendance Admin Table */}
      <Panel className="overflow-hidden">
        {filteredRecords.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Không có bản ghi chấm công nào"
              description="Thay đổi khoảng ngày lọc hoặc bộ lọc trạng thái để kiểm tra dữ liệu."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#FAFBFD] border-b border-[#E4E8F0] text-xs font-semibold text-[#5B6B84]">
                  <th className="py-3 px-4">Ngày</th>
                  <th className="py-3 px-4">Nhân sự</th>
                  <th className="py-3 px-4">Tự khai (Vào / Ra)</th>
                  <th className="py-3 px-4">Xác nhận Vào &amp; Ra</th>
                  <th className="py-3 px-4">Giờ thực tế &amp; Kết luận</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F6]">
                {filteredRecords.map((rec) => {
                  const isSelf = rec.userId === actor.id;
                  const restorable = rec.archived && canRestoreRecord(rec);
                  return (
                    <tr key={rec.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3.5 px-4 font-mono-num text-xs font-semibold text-[#24334B] whitespace-nowrap">
                        {formatVnDate(rec.date)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#24334B]">{rec.userName}</div>
                        <div className="text-[11px] text-[#5B6B84] mt-0.5">{state.users.find(u => u.id === rec.userId)?.code}</div>
                        {rec.adjustmentRequest && (
                          <div className="text-[11px] text-[#D7193F] mt-0.5">
                            Đề nghị điều chỉnh: {rec.adjustmentRequest.requestedIn || '—'} →{' '}
                            {rec.adjustmentRequest.requestedOut || '—'} ({rec.adjustmentRequest.reason})
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-xs text-[#24334B] whitespace-nowrap">
                        {rec.selfClockIn || 'Chưa bấm'} → {rec.selfClockOut || 'Chưa bấm'}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1 items-start text-[11px]">
                          <span>
                            Vào: <StatusTag label={rec.checkInStatus} tone={mapWorkflowTone(rec.checkInStatus)} />
                          </span>
                          <span>
                            Ra: <StatusTag label={rec.checkOutStatus} tone={mapWorkflowTone(rec.checkOutStatus)} />
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-mono-num text-xs font-semibold text-[#24334B]">
                          {rec.verifiedClockIn || '—'} →{' '}
                          {rec.verifiedClockOut ||
                            (rec.checkOutStatus === 'Chưa bấm' ? 'Chưa ra ca' : '—')}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <StatusTag
                            label={
                              rec.conclusion === 'Trễ' && rec.lateMinutes > 0
                                ? `Trễ ${rec.lateMinutes} phút`
                                : rec.conclusion
                            }
                            tone={mapWorkflowTone(rec.conclusion)}
                          />
                          <span className="font-mono-num text-[10px] text-[#56657A]">
                            rev {rec.revision}
                          </span>
                        </div>
                        {rec.evidence && (
                          <div className="text-[11px] text-[#5B6B84] mt-1">
                            Căn cứ: {rec.evidence}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAuditTarget(rec)}
                            className="p-1.5 rounded-lg border border-[#E4E8F0] text-[#5B6B84] hover:text-[#24334B]"
                            title="Xem lịch sử audit"
                          >
                            <History className="w-4 h-4" />
                          </button>

                          {isSelf ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F5F6FA] border border-[#E4E8F0] text-[11px] text-[#5B6B84]">
                              <ShieldAlert className="w-3.5 h-3.5 text-[#D7193F]" />
                              Không tự duyệt công mình
                            </span>
                          ) : canMutateAttendance && !rec.archived ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openVerifyModal(rec)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#24334B] text-white text-xs font-medium hover:bg-[#192436]"
                              >
                                <CheckSquare className="w-3.5 h-3.5" />
                                Xác nhận / Sửa
                              </button>
                              {actor.role === 'admin' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setArchiveTarget(rec);
                                    setArchiveReason('');
                                  }}
                                  className="p-1.5 rounded-lg border border-[#E4E8F0] text-[#5B6B84] hover:text-[#D7193F] hover:border-[#F8CBD4]"
                                  title="Lưu trữ (Archive)"
                                >
                                  <Archive className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          ) : actor.role === 'admin' && rec.archived ? (
                            <button
                              type="button"
                              disabled={!restorable}
                              onClick={() => setRestoreTarget(rec)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs font-medium text-[#24334B] hover:border-[#D7193F] disabled:opacity-45"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              {restorable ? 'Khôi phục' : 'Đã có bản mới'}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* VERIFY / EDIT ATTENDANCE MODAL */}
      <Modal
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title={`Xác nhận chấm công: ${verifyTarget?.userName || ''}`}
        subtitle={
          verifyTarget
            ? `Ngày ${formatVnDate(verifyTarget.date)} · Ngưỡng trễ ${verifyTarget.lateThreshold} · Revision #${verifyTarget.revision}`
            : undefined
        }
      >
        {verifyTarget && (
          <div className="space-y-4">
            {verifyError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                {verifyError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl border border-[#E4E8F0] space-y-2.5">
                <label htmlFor="v-in-status" className="block text-xs font-semibold text-[#24334B]">
                  1. Xác nhận Giờ vào ca
                </label>
                <select
                  id="v-in-status"
                  value={vInStatus}
                  onChange={(e) => setVInStatus(e.target.value as AttendanceVerifyStatus)}
                  className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs bg-white"
                >
                  <option value="Đã xác nhận">Đã xác nhận</option>
                  <option value="Chờ duyệt">Chờ duyệt</option>
                  <option value="Từ chối">Từ chối</option>
                  <option value="Chưa bấm">Chưa bấm</option>
                </select>

                <div>
                  <label htmlFor="v-in-time" className="block text-[11px] text-[#5B6B84] mb-1">
                    Giờ vào thực tế
                  </label>
                  <input
                    id="v-in-time"
                    type="time"
                    value={vInTime}
                    onChange={(e) => setVInTime(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-sm font-mono-num"
                  />
                </div>

                <div>
                  <label htmlFor="v-in-conclusion" className="block text-[11px] font-semibold text-[#24334B] mb-1">
                    Kết luận giờ vào
                  </label>
                  <select
                    id="v-in-conclusion"
                    value={vConclusionMode}
                    onChange={(e) =>
                      setVConclusionMode(
                        e.target.value as 'schedule' | 'admin_ontime' | 'admin_late'
                      )
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs bg-white"
                  >
                    <option value="schedule">
                      Tính theo lịch (ngưỡng {verifyTarget.lateThreshold})
                    </option>
                    <option value="admin_ontime">Đúng giờ theo đối chiếu admin</option>
                    <option value="admin_late">Đi trễ theo đối chiếu admin</option>
                  </select>
                </div>

                {vConclusionMode === 'admin_late' ? (
                  <div>
                    <label htmlFor="v-late-minutes" className="block text-[11px] text-[#5B6B84] mb-1">
                      Số phút đi trễ (&gt; 0) *
                    </label>
                    <input
                      id="v-late-minutes"
                      type="number"
                      min={1}
                      value={vLateMinutes}
                      onChange={(e) => setVLateMinutes(Number(e.target.value))}
                      className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-sm font-mono-num"
                    />
                  </div>
                ) : (
                  <div className="text-[11px] font-mono-num text-[#5B6B84]">
                    {vConclusionMode === 'admin_ontime'
                      ? 'Kết luận: Đúng giờ'
                      : previewScheduleLate > 0
                        ? `Kết luận theo lịch: Trễ ${previewScheduleLate} phút`
                        : 'Kết luận theo lịch: Đúng giờ'}
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl border border-[#E4E8F0] space-y-2.5">
                <label htmlFor="v-out-status" className="block text-xs font-semibold text-[#24334B]">
                  2. Xác nhận Giờ ra ca
                </label>
                <select
                  id="v-out-status"
                  value={vOutStatus}
                  onChange={(e) => setVOutStatus(e.target.value as AttendanceVerifyStatus)}
                  className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs bg-white"
                >
                  <option value="Chưa bấm">Chưa bấm</option>
                  <option value="Chờ duyệt">Chờ duyệt</option>
                  <option value="Đã xác nhận">Đã xác nhận</option>
                  <option value="Từ chối">Từ chối</option>
                </select>

                <div>
                  <label htmlFor="v-out-time" className="block text-[11px] text-[#5B6B84] mb-1">
                    Giờ ra thực tế
                  </label>
                  <input
                    id="v-out-time"
                    type="time"
                    value={vOutTime}
                    onChange={(e) => setVOutTime(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-sm font-mono-num"
                  />
                </div>
                <p className="text-[11px] text-[#5B6B84] leading-relaxed">
                  Giờ tự khai của thực tập sinh luôn được bảo toàn; không tự gán giờ ra khi chưa checkout.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="v-evidence" className="block text-xs font-semibold text-[#24334B] mb-1">
                Căn cứ xác nhận giờ thực tế *
              </label>
              <input
                id="v-evidence"
                type="text"
                value={vEvidence}
                onChange={(e) => setVEvidence(e.target.value)}
                placeholder="VD: Log cửa ra vào chi nhánh / xác nhận Mentor..."
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>

            <div>
              <label htmlFor="v-reason" className="block text-xs font-semibold text-[#24334B] mb-1">
                Lý do / Ghi chú quyết định *
              </label>
              <input
                id="v-reason"
                type="text"
                value={vReason}
                onChange={(e) => setVReason(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleValidateVerifyBeforeConfirm}
                className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335]"
              >
                Lưu xác nhận
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        onConfirm={() => {
          if (!verifyTarget) return;
          void onRunMutation(
            () =>
              apiClient.verifyAttendance(verifyTarget.id, {
                expectedRevision: verifyTarget.revision,
                checkInStatus: vInStatus,
                checkOutStatus: vOutStatus,
                conclusionMode: vConclusionMode,
                lateMinutesOverride: vConclusionMode === 'admin_late' ? vLateMinutes : 0,
                verifiedClockIn: vInStatus === 'Đã xác nhận' ? vInTime : null,
                verifiedClockOut: vOutStatus === 'Đã xác nhận' ? vOutTime : null,
                evidence: vEvidence.trim(),
                reason: vReason.trim(),
              }),
            `Đã xác nhận bảng công cho ${verifyTarget.userName}.`
          ).then((ok) => {
            if (ok) setVerifyTarget(null);
          });
        }}
        title="Xác nhận cập nhật bảng công"
        message="Giờ tự khai của người học được giữ nguyên; thao tác xác nhận sẽ được lưu vào nhật ký audit. Bạn chắc chắn muốn áp dụng?"
        confirmLabel="Xác nhận lưu"
      />

      {/* ADD MANUAL MISSED CLOCK-IN MODAL */}
      <Modal
        open={missedOpen}
        onClose={() => setMissedOpen(false)}
        title="Bổ sung công cho người học quên bấm"
        subtitle="Tạo bản ghi chấm công có căn cứ (giờ Việt Nam UTC+7, không nhận ngày/giờ tương lai) và ghi audit log."
        maxWidth="max-w-md"
      >
        <div className="space-y-3.5">
          {missedError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {missedError}
            </div>
          )}
          <div>
            <label htmlFor="m-user" className="block text-xs font-semibold text-[#24334B] mb-1">
              Nhân sự
            </label>
            <select
              id="m-user"
              value={mUserId}
              onChange={(e) => setMUserId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white"
            >
              {visibleLearners.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="m-date" className="block text-xs font-semibold text-[#24334B] mb-1">
              Ngày công (không quá hôm nay {formatVnDate(state.serverVnNow.date)})
            </label>
            <input
              id="m-date"
              type="date"
              max={state.serverVnNow.date}
              value={mDate}
              onChange={(e) => setMDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="m-in" className="block text-xs font-semibold text-[#24334B] mb-1">
                Giờ vào *
              </label>
              <input
                id="m-in"
                type="time"
                value={mIn}
                onChange={(e) => setMIn(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="m-out" className="block text-xs font-semibold text-[#24334B] mb-1">
                Giờ ra (tùy chọn)
              </label>
              <input
                id="m-out"
                type="time"
                value={mOut}
                onChange={(e) => setMOut(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
          </div>
          <div>
            <label htmlFor="m-evidence" className="block text-xs font-semibold text-[#24334B] mb-1">
              Căn cứ xác nhận *
            </label>
            <input
              id="m-evidence"
              type="text"
              value={mEvidence}
              onChange={(e) => setMEvidence(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>
          <div>
            <label htmlFor="m-reason" className="block text-xs font-semibold text-[#24334B] mb-1">
              Lý do bổ sung *
            </label>
            <input
              id="m-reason"
              type="text"
              value={mReason}
              onChange={(e) => setMReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
            <button
              type="button"
              onClick={() => setMissedOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleValidateMissedAndSave}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335]"
            >
              Lưu bổ sung
            </button>
          </div>
        </div>
      </Modal>

      {/* ARCHIVE CONFIRM MODAL */}
      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title="Lưu trữ bản ghi công (Archive)"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#5B6B84] leading-relaxed">
            Bản ghi ngày <strong>{archiveTarget ? formatVnDate(archiveTarget.date) : ''}</strong> của{' '}
            <strong>{archiveTarget?.userName}</strong> sẽ chuyển sang Archive (giữ nguyên audit log), cho phép người học chấm lại trong ngày nếu cần.
          </p>
          <div>
            <label htmlFor="archive-reason" className="block text-xs font-semibold text-[#24334B] mb-1">
              Lý do lưu trữ (tối thiểu 3 ký tự) *
            </label>
            <input
              id="archive-reason"
              type="text"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setArchiveTarget(null)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={archiveReason.trim().length < 3 || !archiveTarget}
              onClick={() => {
                if (!archiveTarget) return;
                void onRunMutation(
                  () => apiClient.archiveAttendance(archiveTarget.id, true, archiveReason.trim(),archiveTarget.revision),
                  'Đã chuyển bản ghi chấm công vào Archive.'
                ).then((ok) => {
                  if (ok) setArchiveTarget(null);
                });
              }}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
            >
              Chuyển vào Archive
            </button>
          </div>
        </div>
      </Modal>

      {/* RESTORE CONFIRM DIALOG */}
      <ConfirmDialog
        open={Boolean(restoreTarget)}
        onClose={() => setRestoreTarget(null)}
        onConfirm={() => {
          if (!restoreTarget) return;
          void onRunMutation(
            () =>
              apiClient.archiveAttendance(
                restoreTarget.id,
                false,
                'Quản trị xác nhận khôi phục bản ghi cũ từ Archive',restoreTarget.revision
              ),
            'Đã khôi phục bản ghi từ Archive.'
          );
        }}
        title="Khôi phục bản ghi từ Archive"
        message={
          restoreTarget
            ? `Khôi phục bản ghi ngày ${formatVnDate(restoreTarget.date)} của ${restoreTarget.userName}?`
            : ''
        }
        confirmLabel="Xác nhận khôi phục"
      />

      {/* AUDIT LOG MODAL */}
      <Modal
        open={Boolean(auditTarget)}
        onClose={() => setAuditTarget(null)}
        title={`Nhật ký kiểm toán (Audit): ${auditTarget?.userName || ''}`}
        subtitle={auditTarget ? `Ngày ${formatVnDate(auditTarget.date)}` : undefined}
      >
        {auditTarget &&
          (auditTarget.auditLog.length === 0 ? (
            <p className="text-sm text-[#5B6B84]">Chưa có thay đổi audit cho bản ghi này.</p>
          ) : (
            <div className="divide-y divide-[#EEF1F6]">
              {auditTarget.auditLog.map((aud) => (
                <div key={aud.id} className="py-3 first:pt-0 last:pb-0 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#24334B]">{aud.action}</span>
                    <span className="font-mono-num text-[#56657A]">{aud.timestamp}</span>
                  </div>
                  <div className="text-[#5B6B84]">
                    Trước: <span className="text-[#24334B]">{aud.before}</span> → Sau:{' '}
                    <span className="text-[#24334B] font-medium">{aud.after}</span>
                  </div>
                  <div className="text-[#5B6B84]">
                    Người thực hiện: <strong className="text-[#24334B]">{aud.actorName}</strong> · Lý do: {aud.reason}
                  </div>
                </div>
              ))}
            </div>
          ))}
      </Modal>
    </div>
  );
};
