import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Check, ClipboardCheck, Clock, Info, LogIn, LogOut, Plus } from 'lucide-react';
import { DEFAULT_SHIFT_CONFIG } from '../../../shared/time';
import { activeWorkSchedule, DEFAULT_WORK_DAYS, isScheduledWorkday } from '../../../shared/work-schedule';
import { compactWorkDays, LearnerWorkRequests, type WorkRequestMode } from './LearnerWorkRequests';
import { AttendanceRecord, LmsStoreState, UserProfile } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { serverNow } from '../../services/serverClock';
import {
  formatVnDate,
  getVietnamNowParts,
  validateVietnamAttendanceTimes,
} from '../../utils/lmsHelpers';
import {
  Modal,
  Panel,
  StatusTag,
  mapWorkflowTone,
} from '../common/UiPrimitives';

interface LearnerAttendanceProps {
  recordId?: string;
  state: LmsStoreState;
  actor: UserProfile;
  onRunMutation:(fn:()=>Promise<unknown>,message?:string)=>Promise<boolean>;
  onClockIn: () => Promise<boolean>;
  onClockOut: () => Promise<boolean>;
  onRequestAdjustment: (
    recordId: string,
    payload: { requestedIn?: string; requestedOut?: string; reason: string }
  ) => Promise<boolean>;
}

export const LearnerAttendance: React.FC<LearnerAttendanceProps> = ({ recordId,
  state,
  actor,
  onRunMutation,
  onClockIn,
  onClockOut,
  onRequestAdjustment,
}) => {
  const selectedRow = React.useRef<HTMLTableRowElement>(null);
  React.useEffect(() => {
    if (!recordId) return;
    selectedRow.current?.focus({preventScroll:true});
    selectedRow.current?.scrollIntoView({block:'center'});
  }, [recordId]);
  const [vnClock, setVnClock] = useState(() => getVietnamNowParts(new Date(serverNow())));
  const [requestMode, setRequestMode] = useState<WorkRequestMode | null>(null);
  const [historyFilter, setHistoryFilter] = useState('all');
  const [adjustTarget, setAdjustTarget] = useState<AttendanceRecord | null>(null);
  const [reqIn, setReqIn] = useState('');
  const [reqOut, setReqOut] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [reqError, setReqError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const actionInFlight = useRef(false);
  const [actionMessage, setActionMessage] = useState('');

  const shiftCfg = (state.systemSettings.attendance_shift || {}) as Record<string, unknown>;
  const shiftName = String(shiftCfg.shiftName || DEFAULT_SHIFT_CONFIG.shiftName);
  const shiftStart = String(shiftCfg.shiftStart || DEFAULT_SHIFT_CONFIG.shiftStart);
  const shiftEnd = String(shiftCfg.shiftEnd || DEFAULT_SHIFT_CONFIG.shiftEnd);
  const lateThreshold = String(shiftCfg.lateThreshold || DEFAULT_SHIFT_CONFIG.lateThreshold);

  useEffect(() => {
    const t = window.setInterval(() => {
      setVnClock(getVietnamNowParts(new Date(serverNow())));
    }, 1000);
    const resume = () => {
      if (document.visibilityState === 'visible') {
        void apiClient.getServerTime()
          .then(() => setVnClock(getVietnamNowParts(new Date(serverNow()))))
          .catch(() => {});
      }
    };
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, []);

  const serverToday = vnClock.date;
  const scheduledToday = isScheduledWorkday(
    state.workSchedules || [], actor.id, null, serverToday, state.calendarHolidays, state.workExceptions,
  );

  const myRecords = useMemo(
    () =>
      state.attendance
        .filter((a) => a.userId === actor.id && !a.archived)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.attendance, actor.id]
  );

  const monthRecords = myRecords.filter(record => record.date.startsWith(serverToday.slice(0,7)));
  const confirmedDays = monthRecords.filter((record) => record.checkInStatus === 'Đã xác nhận' && record.checkOutStatus === 'Đã xác nhận');
  const pendingDays = monthRecords.filter((record) => record.checkInStatus === 'Chờ duyệt' || record.checkOutStatus === 'Chờ duyệt');
  const onTimeDays = confirmedDays.filter((record) => record.conclusion === 'Đúng giờ');
  const lateDays = confirmedDays.filter((record) => record.conclusion === 'Trễ');
  const todayRecord = useMemo(
    () => myRecords.find((r) => r.date === serverToday),
    [myRecords, serverToday]
  );
  const clockInBlockReason = todayRecord
    ? todayRecord.selfClockOut ? 'Bạn đã kết thúc ca hôm nay.' : 'Bạn đã bắt đầu ca hôm nay.'
    : actor.accountStatus !== 'active' ? 'Tài khoản đang bị khóa. Hãy liên hệ quản trị viên.'
    : !scheduledToday ? 'Hôm nay là ngày nghỉ hoặc nằm ngoài lịch đi làm đã duyệt.'
    : '';

  const openAdjustModal = (rec: AttendanceRecord) => {
    setAdjustTarget(rec);
    setReqIn(rec.adjustmentRequest?.requestedIn || rec.selfClockIn || '');
    setReqOut(rec.adjustmentRequest?.requestedOut || rec.selfClockOut || '');
    setReqReason(rec.adjustmentRequest?.reason || '');
    setReqError(null);
  };

  const handleClockAction = async (fn: () => Promise<boolean>) => {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    setActionMessage('');
    setSubmitting(true);
    try {
      if (!(await fn())) setActionMessage('Chưa xác nhận được thao tác. Hãy kiểm tra thông báo lỗi và tải lại trạng thái trước khi thử tiếp.');
    } catch {
      setActionMessage('Kết nối bị gián đoạn. Hãy tải lại trạng thái để kiểm tra ca đã được ghi nhận chưa.');
    } finally {
      actionInFlight.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmitAdjustment = async () => {
    if (!adjustTarget || submitting || reqReason.trim().length < 5) return;
    if (!reqIn.trim() && !reqOut.trim()) {
      setReqError('Vui lòng nhập ít nhất giờ vào hoặc giờ ra cần điều chỉnh.');
      return;
    }
    const err = validateVietnamAttendanceTimes({
      date: adjustTarget.date,
      clockIn: reqIn || adjustTarget.selfClockIn,
      clockOut: reqOut,
    });
    if (err) {
      setReqError(err);
      return;
    }
    setReqError(null);
    setSubmitting(true);
    try {
      const saved = await onRequestAdjustment(adjustTarget.id, {
        requestedIn: reqIn.trim() || undefined,
        requestedOut: reqOut.trim() || undefined,
        reason: reqReason.trim(),
      });
      if (saved) setAdjustTarget(null);
      else setReqError('Chưa gửi được đề nghị. Hãy kiểm tra thông báo lỗi và thử lại.');
    } finally {
      setSubmitting(false);
    }
  };

  const monday = new Date(serverToday + 'T12:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday);
    day.setUTCDate(day.getUTCDate() + i);
    const date = day.toISOString().slice(0,10);
    return { date, num: day.getUTCDate(), weekday: i === 6 ? 'CN' : `T${i+2}`,
      work: isScheduledWorkday(state.workSchedules || [], actor.id, null, date, state.calendarHolidays, state.workExceptions) };
  });
  const activeSchedule = activeWorkSchedule(state.workSchedules || [], actor.id, actor.cohortId, serverToday);
  const pendingSchedule = (state.workSchedules || []).some(r => r.learnerId === actor.id && r.status === 'pending');
  const sysTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(serverNow()));
  const history = myRecords.filter(r => {
    if (historyFilter === 'all') return true;
    if (historyFilter === 'confirmed') return r.checkInStatus === 'Đã xác nhận' && r.checkOutStatus === 'Đã xác nhận';
    if (historyFilter === 'pending') return [r.checkInStatus, r.checkOutStatus].includes('Chờ duyệt');
    if (historyFilter === 'rejected') return [r.checkInStatus, r.checkOutStatus].includes('Từ chối');
    return [r.checkInStatus, r.checkOutStatus].includes('Chưa bấm');
  });
  const monthLabel = 'Tháng ' + serverToday.slice(5,7) + '/' + serverToday.slice(0,4);
  const completed = Boolean(todayRecord?.selfClockOut);
  const metrics = [
    { label: 'Ngày công xác nhận', value: confirmedDays.length, icon: Check, detail: monthLabel },
    { label: 'Đúng giờ', value: onTimeDays.length, icon: Clock, detail: 'Trong số ngày xác nhận' },
    { label: 'Đi trễ', value: lateDays.length, icon: Clock, detail: 'Đã được xác nhận' },
    { label: 'Chờ duyệt', value: pendingDays.length, icon: ClipboardCheck, detail: pendingDays.length ? 'Cần xác nhận' : 'Không có ngày chờ duyệt' },
  ];
  const combinedStatus = (rec: AttendanceRecord) => {
    if (rec.checkInStatus !== rec.checkOutStatus) {
      return <div className="v4-attendance-split-status">
        <span>Vào: <StatusTag label={rec.checkInStatus} tone={mapWorkflowTone(rec.checkInStatus)}/></span>
        <span>Ra: <StatusTag label={rec.checkOutStatus} tone={mapWorkflowTone(rec.checkOutStatus)}/></span>
      </div>;
    }
    return <StatusTag label={rec.checkInStatus === 'Chờ duyệt' ? 'Chờ xác nhận' : rec.checkInStatus} tone={mapWorkflowTone(rec.checkInStatus)}/>;
  };

  return (
    <div className="v4-page-stack v4-attendance-page">
      <header className="v4-page-head v4-strict-head">
        <div><h1>Chấm công</h1><p>{shiftName} · {shiftStart} – {shiftEnd} · UTC+7</p></div>
        <div className="v4-actions">
          <button type="button" className="v4-btn" disabled={actor.accountStatus !== 'active' || pendingSchedule}
            title={pendingSchedule ? 'Đang có đề xuất lịch chờ duyệt' : undefined} onClick={() => setRequestMode('schedule')}>
            <CalendarDays size={17}/> Đăng ký lịch
          </button>
          <button type="button" className="v4-btn" disabled={actor.accountStatus !== 'active'} onClick={() => setRequestMode('exception')}>
            <Plus size={17}/> Đề xuất ngoại lệ
          </button>
        </div>
      </header>
      <div className="v4-attendance-top">
        <Panel className="v4-card ssi-attendance-today">
          <div className="v4-card-head">
            <h2>Ca làm việc hôm nay</h2>
            <StatusTag label={completed ? 'Đã kết thúc' : todayRecord ? 'Đang trong ca' : scheduledToday ? 'Chưa bắt đầu' : 'Ngày nghỉ'} tone={!completed && todayRecord ? 'success' : 'neutral'}/>
          </div>
          <div className="v4-clock-row">
            <div>
              <strong className="v4-attendance-clock">{sysTime}</strong>
              <p>{vnClock.weekday}, {formatVnDate(serverToday)} · Giờ máy chủ</p>
            </div>
            {!todayRecord ? (
              <button type="button" className="v4-btn primary" disabled={submitting || !!clockInBlockReason} aria-busy={submitting}
                aria-describedby={clockInBlockReason ? 'clock-in-block-reason' : undefined}
                onClick={() => void handleClockAction(onClockIn)}>
                <LogIn size={17}/> Bắt đầu ca
              </button>
            ) : !completed ? (
              <button type="button" className="v4-btn primary" disabled={submitting || actor.accountStatus !== 'active'} aria-busy={submitting} onClick={() => void handleClockAction(onClockOut)}>
                <LogOut size={17}/> Kết thúc ca
              </button>
            ) : null}
          </div>
          <div className="v4-clock-facts">{[
            {label:'Vào ca tự khai',time:todayRecord?.selfClockIn,status:todayRecord?.checkInStatus},
            {label:'Ra ca tự khai',time:todayRecord?.selfClockOut,status:todayRecord?.checkOutStatus},
          ].map(f => <div key={f.label}>
            <p>{f.label}</p><strong>{f.time || '—'}</strong>
            <StatusTag label={f.status || 'Chưa bấm'} tone={mapWorkflowTone(f.status || 'Chưa bấm')}/>
          </div>)}</div>
          {clockInBlockReason && !todayRecord && <p role="status" id="clock-in-block-reason" className="v4-attendance-warning">{clockInBlockReason}</p>}
          <div className="v4-attendance-info">
            <Info size={16}/><span>Giờ công chỉ được tính sau khi quản trị xác nhận.</span>
          </div>
          <details className="v4-attendance-policy">
            <summary>Quy định chấm công</summary>
            <p>Ngưỡng trễ: {lateThreshold}. Mỗi ngày bắt đầu ca mới theo giờ Việt Nam. Quên bấm ra hôm trước vẫn được bắt đầu ca hôm nay. Giờ tự khai được gửi tới quản trị để xác nhận.</p>
          </details>
          {actionMessage && <div role="alert" className="v4-attendance-warning">
            <p>{actionMessage}</p>
            <button type="button" disabled={submitting} className="v4-btn"
              onClick={() => void handleClockAction(async () => onRunMutation(async () => {}))}>Tải lại trạng thái ca</button>
          </div>}
        </Panel>

        <Panel className="v4-card v4-attendance-week-card">
          <div className="v4-card-head"><h2>Lịch làm việc tuần này</h2></div>
          <div className="v4-week">{week.map(d => <div key={d.date} data-today={d.date === serverToday} data-work={d.work} aria-label={formatVnDate(d.date) + ' · ' + (d.work ? 'Đi làm' : 'Nghỉ')}>
            <span>{d.weekday}</span><b>{d.num}</b><small>{d.date === serverToday ? 'Hôm nay' : d.work ? 'Đi làm' : 'Nghỉ'}</small>
          </div>)}</div>
          <div className="v4-attendance-week-summary">
            <div>
              <h3>{compactWorkDays(activeSchedule?.weekdays || DEFAULT_WORK_DAYS)}</h3>
              <p>{activeSchedule ? 'Lịch đã được duyệt' : 'Lịch mặc định'}</p>
            </div>
            <StatusTag label={activeSchedule ? 'Đang áp dụng' : 'Mặc định'} tone={activeSchedule ? 'success' : 'neutral'}/>
          </div>
          {pendingSchedule && <a href="#v4-work-schedule" className="v4-link v4-attendance-pending">Đề xuất lịch đang chờ duyệt</a>}
        </Panel>
      </div>
      <div className="v4-strict-grid4 v4-attendance-metrics" aria-label="Tổng hợp chấm công tháng này">
        {metrics.map(({ label, value, icon: Icon, detail }, index) => <Panel className="v4-metric v4-attendance-stat" key={label}>
          <div><span>{label}</span><i><Icon size={17}/></i></div>
          <strong>{value} <small>ngày</small></strong>
          {index === 3 && pendingDays.length ? <StatusTag label={detail} tone="warning"/> : <p>{detail}</p>}
        </Panel>)}
      </div>
      <Panel className="v4-attendance-history overflow-hidden">
        <div className="v4-strict-panel-title">
          <h2>Lịch sử chấm công</h2>
          <select aria-label="Lọc trạng thái chấm công" data-report-filter value={historyFilter} onChange={e => setHistoryFilter(e.target.value)}>
            <option value="all">Tất cả trạng thái</option><option value="confirmed">Đã xác nhận</option><option value="pending">Chờ xác nhận</option>
            <option value="rejected">Từ chối</option><option value="incomplete">Chưa bấm</option>
          </select>
        </div>
        {history.length ? <div className="overflow-x-auto" role="region" aria-label="Lịch sử chấm công" tabIndex={0}>
          <table className="w-full text-left border-collapse">
            <thead><tr>{['Ngày','Giờ tự khai','Giờ xác nhận','Trạng thái','Kết luận','Thao tác'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{history.map(rec => <tr key={rec.id} data-calendar-target={rec.id===recordId?'true':undefined}
              ref={rec.id === recordId ? selectedRow : undefined} tabIndex={rec.id === recordId ? -1 : undefined}>
              <td>{formatVnDate(rec.date)}</td>
              <td>{rec.selfClockIn || '—'} – {rec.selfClockOut || (rec.date < serverToday ? 'Thiếu giờ ra' : 'Chưa bấm')}</td>
              <td>{rec.verifiedClockIn || rec.verifiedClockOut ? `${rec.verifiedClockIn || '—'} – ${rec.verifiedClockOut || '—'}` : '—'}</td>
              <td>{combinedStatus(rec)}</td>
              <td>
                {rec.conclusion === 'Trễ' && rec.lateMinutes > 0 ? `Trễ ${rec.lateMinutes} phút` : rec.conclusion === 'Chưa xác nhận' && rec.checkInStatus === rec.checkOutStatus && rec.checkInStatus === 'Chờ duyệt' ? '—' : rec.conclusion}
                {(rec.decisionReason || rec.evidence) && <p className="v4-attendance-row-note">{rec.decisionReason || rec.evidence}</p>}
                {rec.adjustmentRequest && <p className="v4-attendance-row-note">Điều chỉnh ({rec.adjustmentRequest.status}): {rec.adjustmentRequest.reason}</p>}
              </td>
              <td><button type="button" className="v4-link" aria-label={`Điều chỉnh chấm công ngày ${formatVnDate(rec.date)}`} onClick={() => openAdjustModal(rec)}>Điều chỉnh</button></td>
            </tr>)}</tbody>
          </table>
        </div> : <div className="v4-attendance-empty">
          <strong>{myRecords.length ? 'Không có bản ghi trong trạng thái này' : 'Chưa có dữ liệu chấm công'}</strong>
          {myRecords.length ? <button type="button" className="v4-link" onClick={() => setHistoryFilter('all')}>Xem tất cả</button> : null}
        </div>}
        <div className="v4-attendance-table-footer">{history.length} bản ghi{historyFilter !== 'all' ? ' phù hợp' : ' gần đây'}</div>
      </Panel>
      <LearnerWorkRequests state={state} actor={actor} today={serverToday} mode={requestMode} close={() => setRequestMode(null)} onRunMutation={onRunMutation}/>
      <Modal open={Boolean(adjustTarget)} onClose={() => { if (!submitting) setAdjustTarget(null); }}
        title="Đề nghị điều chỉnh giờ chấm công" subtitle={adjustTarget ? 'Ngày ' + formatVnDate(adjustTarget.date) : undefined}>
        <form className="v4-attendance-form" onSubmit={e => { e.preventDefault(); void handleSubmitAdjustment(); }}>
          <div className="v4-attendance-time-fields">
            <label>Giờ vào đề nghị<input id="req-clock-in" type="time" value={reqIn} onChange={e => setReqIn(e.target.value)} disabled={submitting}/></label>
            <label>Giờ ra đề nghị<input id="req-clock-out" type="time" value={reqOut} onChange={e => setReqOut(e.target.value)} disabled={submitting}/></label>
          </div>
          <label>Lý do &amp; căn cứ đề nghị (bắt buộc)
            <textarea id="req-reason" rows={4} required minLength={5} value={reqReason} onChange={e => setReqReason(e.target.value)}
              placeholder="Nhập lý do điều chỉnh giờ chấm công" disabled={submitting}/>
          </label>
          {reqError && <p className="v4-attendance-form-error" role="alert">{reqError}</p>}
          <div className="v4-attendance-form-footer">
            <button type="button" className="v4-btn" disabled={submitting} onClick={() => setAdjustTarget(null)}>Hủy</button>
            <button type="submit" className="v4-btn primary" disabled={submitting || reqReason.trim().length < 5 || !adjustTarget}>
              <Check size={16}/>{submitting ? 'Đang gửi…' : 'Gửi đề nghị'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
