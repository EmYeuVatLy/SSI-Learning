import { BulkAttendanceDialog, useAttendanceSelection } from './BulkAttendance';
import './adminAttendance.css';
import { MetricCard } from '../v4/Primitives';
import React, { useMemo, useState } from 'react';
import { Archive, Check, CheckSquare, Clock, Ellipsis, History, List, Pencil, Plus, RotateCcw, Search, TrendingUp } from 'lucide-react';
import { DEFAULT_SHIFT_CONFIG } from '../../../shared/time';
import { AttendanceTable, PersonCell } from './AttendanceTable';
import { AttendanceRequests } from './AttendanceRequests';
import { hasConfirmedAttendance, needsAttendanceReview } from '../../utils/attendance';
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
import { ConfirmDialog, Modal, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';

interface AdminAttendanceProps {
  recordId?: string;
  state: LmsStoreState;
  actor: UserProfile;
  onRunMutation: (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;
}

export const AdminAttendance: React.FC<AdminAttendanceProps> = ({ recordId, state, actor, onRunMutation }) => {
  const selectedRow = React.useRef<HTMLTableRowElement>(null);
  React.useEffect(() => {
    if (!recordId) return;
    selectedRow.current?.focus({preventScroll:true});
    selectedRow.current?.scrollIntoView({block:'center'});
  }, [recordId]);
  const selectedRecord = state.attendance.find(r => r.id === recordId);
  const vnToday = state.serverVnNow.date;
  const monthPrefix = vnToday.slice(0, 7);

  const [fromDate, setFromDate] = useState(selectedRecord?.date ?? `${monthPrefix}-01`);
  const [toDate, setToDate] = useState(selectedRecord?.date ?? vnToday);
  const [personFilter, setPersonFilter] = useState(selectedRecord?.userId ?? 'all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'pending' | 'archived'>(selectedRecord?.archived ? 'archived' : 'active');

  const [correctionTarget, setCorrectionTarget] = useState<AttendanceRecord | null>(null);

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
  const [verifying, setVerifying] = useState(false);
  const savedDay = React.useRef<{id:string; index:number} | null>(null);
  React.useEffect(() => {
    if (verifyTarget || !savedDay.current) return;
    const { id, index } = savedDay.current;
    savedDay.current = null;
    const rows = Array.from(document.querySelectorAll<HTMLTableRowElement>('[data-workday-id]'));
    const updated = rows.find(row => row.dataset.workdayId === id);
    if (updated) {
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        updated.animate([{backgroundColor:'#c9f7df'}, {backgroundColor:'transparent'}], {duration:720,easing:'ease-out'});
      }
      return;
    }
    // The reviewed day can leave the pending filter. Continue at the same position.
    const next = rows[Math.min(Math.max(index,0), rows.length-1)];
    const target = next?.querySelector('button') ?? document.querySelector<HTMLButtonElement>('[data-workday-tabs] button[aria-pressed=true]');
    target?.focus();
  }, [verifyTarget]);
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
  const [section, setSection] = useState<'records' | 'schedule' | 'exception'>('records');
  const [search, setSearch] = useState('');
  const [requestStatus, setRequestStatus] = useState('all');
  const [saving, setSaving] = useState(false);
  const profiles = new Map(visibleLearners.map(user => [user.id, user]));
  if (actor.role === 'admin') profiles.set(actor.id, actor);
  const shift = state.systemSettings.attendance_shift as {shiftStart?: string} | undefined;
  const invalidRange = Boolean(fromDate && toDate && fromDate > toDate);
  const query = normalize(search);
  const matches = (userId: string, date: string, text = '') => {
    const user = profiles.get(userId);
    if (!user || (personFilter !== 'all' && personFilter !== userId)) return false;
    if ((fromDate && date < fromDate) || (toDate && date > toDate)) return false;
    return !query || normalize([user.name, user.code, user.username, text].join(' ')).includes(query);
  };
  const scoped = state.attendance.filter(r => matches(r.userId, r.date));
  const periodRecords = scoped.filter(r => !r.archived);
  const pending = periodRecords.filter(needsAttendanceReview);
  const verified = periodRecords.filter(hasConfirmedAttendance);
  const filteredRecords = (statusFilter === 'archived' ? scoped.filter(r => r.archived)
    : statusFilter === 'pending' ? pending : periodRecords).sort((a,b) => b.date.localeCompare(a.date));
  const tableKey = JSON.stringify([section, statusFilter, fromDate, toDate, personFilter, query, requestStatus]);
  const canMutateAttendance = actor.role === 'admin' || actor.role === 'mentor';
  const codes = useMemo(() => new Map(state.users.map(u => [u.id, u.code])), [state.users]);
  const showBulk = canMutateAttendance && section === 'records' && statusFilter !== 'archived';
  const bulk = useAttendanceSelection(filteredRecords, actor.id, tableKey);
  const resetFilters = () => {
    setFromDate(monthPrefix + '-01');
    setToDate(vnToday);
    setPersonFilter('all');
    setSearch('');
    setRequestStatus('all');
  };

  const openVerifyModal = (rec: AttendanceRecord) => {
    const request = rec.adjustmentRequest?.status === 'Chờ xử lý' ? rec.adjustmentRequest : undefined;
    const initialInTime = request?.requestedIn || rec.verifiedClockIn || rec.selfClockIn || '';
    const initialOutTime = request?.requestedOut || rec.verifiedClockOut || rec.selfClockOut || '';
    const initialMode = (rec.verifiedClockIn && rec.checkInConclusionMode) || 'schedule';
    const computedLate = calculateLateMinutes(initialInTime, rec.lateThreshold);

    setVerifyTarget(rec);
    setVInStatus(rec.checkInStatus === 'Chờ duyệt' ? 'Đã xác nhận' : rec.checkInStatus);
    setVOutStatus(rec.checkOutStatus === 'Chờ duyệt' && rec.selfClockOut ? 'Đã xác nhận' : rec.checkOutStatus);
    setVConclusionMode(initialMode);
    setVLateMinutes(rec.verifiedClockIn && rec.lateMinutes > 0 ? rec.lateMinutes : computedLate > 0 ? computedLate : 5);
    setVInTime(initialInTime);
    setVOutTime(initialOutTime);
    setVEvidence(request ? '' : rec.evidence || '');
    setVReason(request ? '' : rec.decisionReason || '');
    setVerifyError(null);
  };

  const handleValidateVerifyBeforeConfirm = () => {
    if (!verifyTarget) return;
    if (verifyTarget.userId === actor.id) {
      setVerifyError('Quản trị viên không được tự xử lý chấm công của chính mình.');
      return;
    }
    if (vOutStatus === 'Đã xác nhận' && !verifyTarget.selfClockOut) {
      setVerifyError('Chưa có giờ ra tự khai. Hãy bổ sung qua Sửa bản khai trước khi xác nhận.');
      return;
    }
    if (vEvidence.trim().length < 3) {
      setVerifyError('Vui lòng nhập căn cứ xác nhận giờ thực tế (tối thiểu 3 ký tự).');
      return;
    }
    if (!vReason.trim() || vReason.trim().length < 3) {
      setVerifyError('Vui lòng nhập lý do quyết định (tối thiểu 3 ký tự).');
      return;
    }
    const timeErr = validateVietnamAttendanceTimes({
      date: verifyTarget.date,
      clockIn: vInStatus === 'Đã xác nhận' ? vInTime : null,
      clockOut: vOutStatus === 'Đã xác nhận' ? vOutTime : null,
      requireClockIn: vInStatus === 'Đã xác nhận',
      requireClockOut: vOutStatus === 'Đã xác nhận',
    });
    if (timeErr) {
      setVerifyError(timeErr);
      return;
    }
    if (vInStatus === 'Đã xác nhận' && vConclusionMode === 'admin_late' && (!Number.isInteger(vLateMinutes) || vLateMinutes <= 0)) {
      setVerifyError('Vui lòng nhập số phút trễ là số nguyên lớn hơn 0.');
      return;
    }
    setVerifyError(null);
    setConfirmSaveOpen(true);
  };

  const handleValidateMissedAndSave = () => {
    if (saving) return;
    if (!mUserId) {
      setMissedError('Vui lòng chọn nhân sự.');
      return;
    }
    if (mUserId === actor.id) {
      setMissedError('Không tự bổ sung công cho chính mình.');
      return;
    }
    if (state.attendance.some(r => !r.archived && r.userId === mUserId && r.date === mDate)) {
      setMissedError('Ngày này đã có công. Hãy điều chỉnh bản ghi hiện có.');
      return;
    }
    if (mEvidence.trim().length < 3 || mReason.trim().length < 3) {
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
    setSaving(true);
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
      if (!ok) return setMissedError('Chưa lưu được ngày công. Vui lòng kiểm tra lại.');
      setMissedOpen(false);
      setSection('records');
      setStatusFilter('active');
      if (!matches(mUserId, mDate)) {
        setSearch('');
        setPersonFilter(mUserId);
        setFromDate(mDate);
        setToDate(mDate);
      }
    }).finally(() => setSaving(false));
  };

  const canRestoreRecord = (rec: AttendanceRecord): boolean => {
    return !state.attendance.some(
      (other) => !other.archived && other.userId === rec.userId && other.date === rec.date
    );
  };

  const previewScheduleLate = verifyTarget
    ? calculateLateMinutes(vInTime || verifyTarget.selfClockIn, verifyTarget.lateThreshold)
    : 0;

  return (
    <div className="v4-page-stack att-admin">
      <div className="v4-page-head v4-strict-head">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
            Bảng công &amp; xác nhận
          </h1>
          <p className="text-sm text-[#5B6B84] mt-1">
            Quản lý giờ tự khai và xác minh công độc lập (UTC+7).
          </p>
        </div>

        {actor.role==='admin' && (
          <button
            type="button"
            onClick={() => {
              setMUserId(visibleLearners.find(u => u.id === personFilter)?.id || visibleLearners[0]?.id || '');
              setMDate(state.serverVnNow.date);
              setMIn(shift?.shiftStart || DEFAULT_SHIFT_CONFIG.shiftStart);
              setMOut('');
              setMEvidence('');
              setMReason('');
              setMissedError(null);
              setMissedOpen(true);
            }}
            className="v4-btn primary" disabled={!visibleLearners.length}
          >
            <Plus className="w-4 h-4" />
            Bổ sung quên bấm công
          </button>
        )}
      </div>

      <div className="v4-strict-grid4">
        <MetricCard label="Chờ xác nhận" value={pending.length} detail="Bản ghi cần xử lý" icon={<Clock size={18}/>}/>
        <MetricCard label="Đã xác nhận" value={verified.length} detail="Đã đủ xác nhận vào và ra" icon={<Check size={18}/>}/>
        <MetricCard label="Đi trễ" value={verified.filter(r=>r.conclusion==='Trễ').length} detail="Công đã xác nhận" icon={<List size={18}/>}/>
        <MetricCard label="Thiếu giờ ra" value={periodRecords.filter(r=>!r.selfClockOut&&!r.verifiedClockOut).length} detail="Chưa có giờ kết thúc" icon={<TrendingUp size={18}/>}/>
      </div>
      <div className="ssi-v4-directory-tabs" role="group" data-workday-tabs aria-label="Phân mục bảng công">
        <button type="button" aria-pressed={section==='records'&&statusFilter==='active'} onClick={()=>{setSection('records');setStatusFilter('active')}}>Bảng công</button>
        <button type="button" aria-pressed={section==='records'&&statusFilter==='pending'} onClick={()=>{setSection('records');setStatusFilter('pending')}}>Chờ xác nhận</button>
        {([['schedule','Lịch đi làm'],['exception','Ngoại lệ']] as const).map(([key,label])=><button key={key} type="button" aria-pressed={section===key} onClick={()=>setSection(key)}>{label}</button>)}
        <button type="button" aria-pressed={section==='records'&&statusFilter==='archived'} onClick={()=>{setSection('records');setStatusFilter('archived')}}>Lưu trữ</button>
      </div>
      <div className="att-filters" role="search" aria-label="Lọc bảng công">
        <label className="att-search">
          <Search size={16} aria-hidden="true"/>
          <input type="search" aria-label="Tìm kiếm" placeholder="Tìm kiếm..." value={search}
            onChange={e => setSearch(e.target.value)}/>
        </label>
        <label>Từ ngày<input type="date" data-report-filter id="att-from-date" value={fromDate} onChange={e => setFromDate(e.target.value)}/></label>
        <label>Đến ngày<input type="date" data-report-filter id="att-to-date" value={toDate} onChange={e => setToDate(e.target.value)}/></label>
        <select data-report-filter id="att-person-filter" aria-label="Nhân sự" value={personFilter} onChange={e => setPersonFilter(e.target.value)}>
          <option value="all">Tất cả nhân sự</option>
          {[...profiles.values()].map(u => <option key={u.id} value={u.id}>{u.code} · {u.name}</option>)}
        </select>
        {section !== 'records' && <select data-report-filter id="work-schedule-status" aria-label="Trạng thái lịch"
          value={requestStatus} onChange={e => setRequestStatus(e.target.value)}>
          <option value="all">Tất cả trạng thái</option>
          <option value="pending">Chờ duyệt</option>
          <option value="approved">Đã duyệt</option>
          <option value="rejected">Từ chối</option>
          <option value="withdrawn">Đã rút</option>
        </select>}
        <button type="button" className="v4-btn" onClick={resetFilters}>Đặt lại</button>
        {section !== 'records' && <small>Lọc đề xuất theo ngày gửi</small>}
      </div>
      {invalidRange ? <p role="alert" className="v4-attendance-form-error">Ngày bắt đầu không được sau ngày kết thúc.</p>
      : section !== 'records' ? <AttendanceRequests key={section} section={section} matches={matches}
          state={state} actor={actor} onRunMutation={onRunMutation} tableKey={tableKey} status={requestStatus}/>
      : <AttendanceTable key={tableKey} selectedId={recordId} rows={filteredRecords}
          toolbar={showBulk && filteredRecords.length > 0 && <div className="att-bulk">
            <label>{bulk.selectAll} Chọn tất cả trong bộ lọc</label>
            <span aria-live="polite">Đã chọn {bulk.selected.length}/{bulk.available.length} bản ghi đủ điều kiện</span>
            {filteredRecords.some(r => r.adjustmentRequest?.status === 'Chờ xử lý') && <span>Đề nghị điều chỉnh cần duyệt riêng.</span>}
            <button type="button" className="v4-btn primary disabled:opacity-50" disabled={!bulk.selected.length} onClick={bulk.open}>
              <CheckSquare size={16}/> Xác nhận hàng loạt{bulk.selected.length ? ' (' + bulk.selected.length + ')' : ''}
            </button>
          </div>}
          title={statusFilter === 'archived' ? 'Công đã lưu trữ' : 'Bảng xác nhận chấm công'}
          columns={['Nhân sự','Ngày','Giờ tự khai','Giờ xác nhận','Kết luận','Trạng thái']}
          renderRow={rec => {
            const isSelf = rec.userId === actor.id;
            const adjustment = rec.adjustmentRequest;
            const restorable = rec.archived && canRestoreRecord(rec);
            const label = rec.conclusion === 'Trễ' ? 'Trễ ' + rec.lateMinutes + ' phút'
              : rec.conclusion === 'Chưa xác nhận' && needsAttendanceReview(rec) ? 'Chờ xác nhận' : rec.conclusion;
            return <tr key={rec.id} data-workday-id={rec.id} data-calendar-target={rec.id === recordId ? 'true' : undefined}
              ref={rec.id === recordId ? selectedRow : undefined} tabIndex={rec.id === recordId ? -1 : undefined}>
              <td><div className="att-select-person">{showBulk && <label>{bulk.checkbox(rec)}</label>}<PersonCell user={profiles.get(rec.userId)} name={rec.userName}/></div>
                {adjustment?.status === 'Chờ xử lý' && <small className="att-adjust">
                  Đề nghị điều chỉnh · {adjustment.requestedIn || '—'} → {adjustment.requestedOut || '—'}
                </small>}
              </td>
              <td data-label="Ngày">{formatVnDate(rec.date)}</td>
              <td data-label="Giờ tự khai" className="att-time">{rec.selfClockIn || '—'} → {rec.selfClockOut || '—'}</td>
              <td data-label="Giờ xác nhận" className="att-time">{rec.verifiedClockIn || '—'} → {rec.verifiedClockOut || (rec.checkOutStatus === 'Chưa bấm' ? 'Chưa ra ca' : '—')}</td>
              <td data-label="Kết luận"><StatusTag label={label} tone={label === 'Chờ xác nhận' ? 'warning' : mapWorkflowTone(rec.conclusion)}/></td>
              <td data-label="Trạng thái">{rec.archived ? <StatusTag label="Đã lưu trữ"/> : rec.checkInStatus === rec.checkOutStatus && rec.checkInStatus !== 'Đã xác nhận'
                ? <StatusTag label={rec.checkInStatus === 'Chờ duyệt' ? 'Chờ xác nhận' : rec.checkInStatus} tone={mapWorkflowTone(rec.checkInStatus)}/>
                : <div className="v4-attendance-split-status">
                  <span>Vào <StatusTag label={rec.checkInStatus} tone={mapWorkflowTone(rec.checkInStatus)}/></span>
                  <span>Ra <StatusTag label={rec.checkOutStatus} tone={mapWorkflowTone(rec.checkOutStatus)}/></span>
                </div>}</td>
              <td><div className="att-actions">
                {isSelf ? <small>Không tự duyệt công mình</small> : canMutateAttendance && !rec.archived ?
                  <button type="button" className="v4-btn" onClick={() => openVerifyModal(rec)}>Xác nhận / Sửa</button>
                  : actor.role === 'admin' && rec.archived &&
                  <button type="button" className="v4-btn" disabled={!restorable} onClick={() => setRestoreTarget(rec)}>
                    <RotateCcw size={14}/>{restorable ? 'Khôi phục' : 'Đã có bản mới'}
                  </button>}
                <AttendanceMenu canEdit={actor.role === 'admin' && !isSelf && !rec.archived}
                  history={() => setAuditTarget(rec)} correct={() => setCorrectionTarget(rec)}
                  archive={() => { setArchiveTarget(rec); setArchiveReason(''); }}/>
              </div></td>
            </tr>;
          }}/>}
      {showBulk && bulk.review && <BulkAttendanceDialog codes={codes} records={bulk.review} stale={bulk.stale} close={bulk.close} run={onRunMutation}/>}
      {correctionTarget && <CorrectAttendanceModal target={correctionTarget} onClose={()=>setCorrectionTarget(null)} onRunMutation={onRunMutation}/>}
      {/* VERIFY / EDIT ATTENDANCE MODAL */}
      <Modal
        open={Boolean(verifyTarget)}
        onClose={() => { if (!verifying) setVerifyTarget(null); }}
        title={`Xác nhận chấm công: ${verifyTarget?.userName || ''}`}
        subtitle={
          verifyTarget
            ? `Ngày ${formatVnDate(verifyTarget.date)} · Ngưỡng trễ ${verifyTarget.lateThreshold} · Revision #${verifyTarget.revision}`
            : undefined
        }
      >
        {verifyTarget && (
          <div className="space-y-4">
            <div className="att-summary">
              <p>Giờ tự khai · {verifyTarget.selfClockIn || '—'} → {verifyTarget.selfClockOut || '—'}</p>
              {(verifyTarget.verifiedClockIn || verifyTarget.verifiedClockOut) && <p>Đã xác nhận · {verifyTarget.verifiedClockIn || '—'} → {verifyTarget.verifiedClockOut || '—'}</p>}
              {verifyTarget.adjustmentRequest?.status === 'Chờ xử lý' && <p>Đề nghị · {verifyTarget.adjustmentRequest.requestedIn || '—'} → {verifyTarget.adjustmentRequest.requestedOut || '—'} · {verifyTarget.adjustmentRequest.reason}</p>}
            </div>
            {verifyError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                {verifyError}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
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
                disabled={verifying} onClick={() => setVerifyTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={verifying} aria-busy={verifying} onClick={handleValidateVerifyBeforeConfirm}
                className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335]"
              >
                {verifying ? 'Đang lưu…' : 'Lưu xác nhận'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        onConfirm={() => {
          if (!verifyTarget || verifying) return;
          setVerifying(true);
          const index = Array.from(document.querySelectorAll<HTMLTableRowElement>('[data-workday-id]'))
            .findIndex(row => row.dataset.workdayId === verifyTarget.id);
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
            `Đã cập nhật bảng công cho ${verifyTarget.userName}.`
          ).then((ok) => {
            if (ok) {
              savedDay.current = {id:verifyTarget.id, index};
              setVerifyTarget(null);
            }
          }).finally(() => setVerifying(false));
        }}
        title="Lưu giờ công đã xác nhận?"
        message="Giờ tự khai vẫn được giữ nguyên. Hệ thống sẽ ghi lại thao tác xác nhận của bạn."
        context={verifyTarget && verifyTarget.userName+' · '+formatVnDate(verifyTarget.date) || undefined}
        confirmLabel="Lưu xác nhận"
      />

      {/* ADD MANUAL MISSED CLOCK-IN MODAL */}
      <Modal open={missedOpen} onClose={() => { if (!saving) setMissedOpen(false); }}
        title="Bổ sung công khi quên bấm">
        <form className="v4-attendance-form att-manual" onSubmit={e => { e.preventDefault(); handleValidateMissedAndSave(); }}>
          <div className="att-pair">
            <label>Nhân sự
              <select id="m-user" value={mUserId} onChange={e => setMUserId(e.target.value)} required>
                {visibleLearners.map(u => <option key={u.id} value={u.id}>{u.code} · {u.name}</option>)}
              </select>
            </label>
            <label>Ngày công
              <input id="m-date" type="date" required max={vnToday} value={mDate} onChange={e => setMDate(e.target.value)}/>
            </label>
            <label>Giờ vào
              <input id="m-in" type="time" required value={mIn} onChange={e => setMIn(e.target.value)}/>
            </label>
            <label>Giờ ra
              <input id="m-out" type="time" value={mOut} onChange={e => setMOut(e.target.value)}/>
            </label>
          </div>
          <label>Căn cứ xác nhận
            <input id="m-evidence" required minLength={3} value={mEvidence} onChange={e => setMEvidence(e.target.value)}/>
          </label>
          <label>Lý do
            <textarea id="m-reason" rows={2} required minLength={3} value={mReason} onChange={e => setMReason(e.target.value)}/>
          </label>
          {missedError && <p role="alert" className="v4-attendance-form-error">{missedError}</p>}
          <div className="v4-attendance-form-footer">
            <button type="button" className="v4-btn" disabled={saving} onClick={() => setMissedOpen(false)}>Hủy</button>
            <button type="submit" className="v4-btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
          </div>
        </form>
      </Modal>

      {/* ARCHIVE CONFIRM MODAL */}
      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title="Lưu trữ bản ghi công"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#5B6B84] leading-relaxed">
            Bản ghi ngày <strong>{archiveTarget ? formatVnDate(archiveTarget.date) : ''}</strong> của{' '}
            <strong>{archiveTarget?.userName}</strong> sẽ được lưu trữ và hủy xác nhận. Khi khôi phục, giờ công cần được duyệt lại.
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
                  'Đã chuyển bản ghi chấm công vào kho lưu trữ.'
                ).then((ok) => {
                  if (ok) setArchiveTarget(null);
                });
              }}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
            >
              Chuyển vào lưu trữ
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
                'Quản trị xác nhận khôi phục bản ghi cũ từ kho lưu trữ',restoreTarget.revision
              ),
            'Đã khôi phục bản ghi từ kho lưu trữ.'
          );
        }}
        title="Khôi phục ngày công?"
        message="Bản ghi sẽ chuyển từ Lưu trữ về Bảng công."
        context={
          restoreTarget
            ? `${restoreTarget.userName} · ${formatVnDate(restoreTarget.date)}`
            : ''
        }
        confirmLabel="Khôi phục"
      />

      {/* AUDIT LOG MODAL */}
      <Modal
        open={Boolean(auditTarget)}
        onClose={() => setAuditTarget(null)}
        title={`Chi tiết & lịch sử · ${auditTarget?.userName || ''}`}
        subtitle={auditTarget ? `Ngày ${formatVnDate(auditTarget.date)}` : undefined}
      >
        {auditTarget && <div className="att-summary">
          <p>{auditTarget.shiftName} · {auditTarget.shiftStart} – {auditTarget.shiftEnd} · Ngưỡng trễ {auditTarget.lateThreshold} · Phiên bản {auditTarget.revision}</p>
          <p>Vào · {auditTarget.checkInStatus} / Ra · {auditTarget.checkOutStatus}</p>
          {auditTarget.evidence && <p>Căn cứ · {auditTarget.evidence}</p>}
          {auditTarget.decisionReason && <p>Lý do · {auditTarget.decisionReason}</p>}
          {auditTarget.adjustmentRequest && <p>Điều chỉnh ({auditTarget.adjustmentRequest.status}) · {auditTarget.adjustmentRequest.requestedIn || '—'} → {auditTarget.adjustmentRequest.requestedOut || '—'} · {auditTarget.adjustmentRequest.reason}</p>}
        </div>}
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
                    Trước: <span className="text-[#24334B]">{auditSummary(aud.before)}</span> → Sau:{' '}
                    <span className="text-[#24334B] font-medium">{auditSummary(aud.after)}</span>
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


function auditSummary(value: string) {
  if (!value.startsWith('{')) return value;
  try {
    const row = JSON.parse(value);
    if (!('self_clock_in' in row || 'clockIn' in row)) return value;
    return [
      row.archived && 'Đã lưu trữ',
      'Tự khai ' + (row.self_clock_in || row.clockIn || '—') + ' → ' + (row.self_clock_out || row.clockOut || '—'),
      (row.verified_clock_in || row.verified_clock_out) &&
        'Xác nhận ' + (row.verified_clock_in || '—') + ' → ' + (row.verified_clock_out || '—'),
      row.conclusion === 'Trễ' && row.late_minutes ? 'Trễ ' + row.late_minutes + ' phút' : row.conclusion,
      row.evidence,
    ].filter(Boolean).join(' · ');
  } catch {
    return value;
  }
}

function CorrectAttendanceModal({target,onClose,onRunMutation}:{target:AttendanceRecord;onClose:()=>void;onRunMutation:AdminAttendanceProps['onRunMutation']}) {
  const [clockIn,setClockIn]=useState(target.selfClockIn||''), [clockOut,setClockOut]=useState(target.selfClockOut||''), [reason,setReason]=useState(''), [error,setError]=useState(''), [saving,setSaving]=useState(false);
  return <Modal open title="Sửa bản khai chấm công" subtitle={target.userName+' · '+formatVnDate(target.date)} onClose={()=>{if(!saving)onClose()}}>
    <form className="v4-attendance-form" onSubmit={async e=>{
      e.preventDefault();if(saving)return;
      const invalid=validateVietnamAttendanceTimes({date:target.date,clockIn,clockOut,requireClockIn:true});
      if(invalid||reason.trim().length<3){setError(invalid||'Vui lòng nhập lý do điều chỉnh (ít nhất 3 ký tự).');return;}
      setError('');setSaving(true);
      try{if(await onRunMutation(()=>apiClient.correctAttendance(target.id,{expectedRevision:target.revision,clockIn,clockOut:clockOut||null,reason:reason.trim()}),'Đã sửa bản khai. Bản ghi cần được xác nhận lại.'))onClose();else setError('Chưa lưu được thay đổi. Kiểm tra thông báo hoặc tải lại bản ghi.');}finally{setSaving(false)}
    }}>
      <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">Sửa giờ tự khai sẽ hủy kết quả xác nhận cũ và đưa bản ghi về trạng thái chờ duyệt. Thay đổi được ghi vào lịch sử audit.</div>
      <label>Giờ vào tự khai<input type="time" required value={clockIn} onChange={e=>setClockIn(e.target.value)}/></label>
      <label>Giờ ra tự khai (không bắt buộc)<input type="time" value={clockOut} onChange={e=>setClockOut(e.target.value)}/></label>
      <label>Lý do điều chỉnh<textarea required minLength={3} rows={3} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      {error&&<p className="text-sm text-red-700" role="alert">{error}</p>}
      <div className="v4-attendance-form-footer"><button className="v4-btn" type="button" disabled={saving} onClick={onClose}>Hủy</button><button className="v4-btn primary" type="submit" disabled={saving}>{saving?'Đang lưu…':'Lưu bản khai'}</button></div>
    </form>
  </Modal>;
}

function normalize(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();
}

function AttendanceMenu({canEdit, history, correct, archive}: {
  canEdit: boolean; history: () => void; correct: () => void; archive: () => void;
}) {
  const id = React.useId();
  const popup = React.useRef<HTMLDivElement>(null);
  return <>
    <button type="button" className="v4-btn" aria-label="Thao tác khác" popoverTarget={id}
      onClick={event => {
        const rect = event.currentTarget.getBoundingClientRect();
        if (popup.current) {
          popup.current.style.right = Math.max(8, window.innerWidth - rect.right) + 'px';
          popup.current.style.top = rect.bottom + 140 > window.innerHeight ? 'auto' : rect.bottom + 4 + 'px';
          popup.current.style.bottom = rect.bottom + 140 > window.innerHeight ? window.innerHeight - rect.top + 4 + 'px' : 'auto';
        }
      }}><Ellipsis size={18}/></button>
    <div popover="auto" className="att-menu" ref={popup} id={id} onClick={() => popup.current?.hidePopover()}>
      <button type="button" onClick={history}><History size={16}/>Chi tiết & lịch sử</button>
      {canEdit && <>
        <button type="button" onClick={correct}><Pencil size={16}/>Sửa bản khai</button>
        <button type="button" onClick={archive}><Archive size={16}/>Lưu trữ</button>
      </>}
    </div>
  </>;
}
