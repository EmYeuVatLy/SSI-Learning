import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Clock, FileEdit, LogIn, LogOut } from 'lucide-react';
import { DEFAULT_SHIFT_CONFIG } from '../../../shared/time';
import {isScheduledWorkday} from '../../../shared/work-schedule';
import {WorkSchedulePanel} from '../common/WorkSchedulePanel';
import {WorkExceptionPanel} from '../common/WorkExceptionPanel';
import { AttendanceRecord, LmsStoreState, UserProfile } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { serverNow } from '../../services/serverClock';
import {
  formatVnDate,
  getVietnamNowParts,
  validateVietnamAttendanceTimes,
} from '../../utils/lmsHelpers';
import {
  EmptyState,
  Modal,
  Panel,
  StatusTag,
  mapWorkflowTone,
} from '../common/UiPrimitives';

interface LearnerAttendanceProps {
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

export const LearnerAttendance: React.FC<LearnerAttendanceProps> = ({
  state,
  actor,
  onRunMutation,
  onClockIn,
  onClockOut,
  onRequestAdjustment,
}) => {
  const [vnClock, setVnClock] = useState(() => getVietnamNowParts(new Date(serverNow())));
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

  const confirmedDays = myRecords.filter((record) => record.checkInStatus === 'Đã xác nhận' && record.checkOutStatus === 'Đã xác nhận');
  const pendingDays = myRecords.filter((record) => record.checkInStatus === 'Chờ duyệt' || record.checkOutStatus === 'Chờ duyệt');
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
    if (!adjustTarget || submitting) return;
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
            Chấm công
          </h1>
          <p className="text-sm text-[#5B6B84] mt-1">
            Giờ Việt Nam (UTC+7). Giờ tự khai cần Quản trị/Mentor kiểm tra và xác nhận mới được tính công hợp lệ.
          </p>
        </div>

        <div className="px-4 py-2.5 rounded-xl bg-white border border-[#E4E8F0] text-right">
          <div className="text-[11px] text-[#5B6B84]">Giờ hệ thống Việt Nam ({vnClock.weekday})</div>
          <div className="text-lg font-bold font-mono-num text-[#24334B]">
            {new Intl.DateTimeFormat('en-GB', {
              timeZone: 'Asia/Ho_Chi_Minh',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: false,
            }).format(new Date(serverNow()))}{' '}
            · {formatVnDate(serverToday)}
          </div>
        </div>
      </div>

      {/* Today Clock-in/out Panel */}
      <Panel className="p-6 ssi-attendance-today">
        <div className="grid grid-cols-12 gap-6 items-center">
          <div className="col-span-7 space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#5B6B84]">
              <Clock className="w-4 h-4 text-[#D7193F]" />
              <span>{shiftName}: {shiftStart} – {shiftEnd}</span>
              <span>·</span>
              <span>Ngưỡng tính trễ: sau {lateThreshold}</span>
            </div>
            <h2 className="text-lg font-semibold text-[#24334B]">
              Trạng thái hôm nay ({formatVnDate(serverToday)})
            </h2>
            {clockInBlockReason && !todayRecord && (
              <div id="clock-in-block-reason" role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                <p>{clockInBlockReason}</p>
              </div>
            )}
            {!todayRecord ? (
              <p className="text-sm text-[#5B6B84]">
                {!clockInBlockReason && <>Bạn chưa bấm <strong>Bắt đầu ca</strong> hôm nay. Mỗi ngày chỉ tồn tại tối đa 01 bản ghi đang hoạt động.</>}
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-4 pt-1 text-sm">
                <div>
                  <span className="text-[#5B6B84]">Vào ca tự khai: </span>
                  <strong className="font-mono-num text-[#24334B]">
                    {todayRecord.selfClockIn || '—'}
                  </strong>{' '}
                  <StatusTag
                    label={todayRecord.checkInStatus}
                    tone={mapWorkflowTone(todayRecord.checkInStatus)}
                  />
                </div>
                <div>
                  <span className="text-[#5B6B84]">Ra ca tự khai: </span>
                  <strong className="font-mono-num text-[#24334B]">
                    {todayRecord.selfClockOut || 'Chưa bấm'}
                  </strong>{' '}
                  <StatusTag
                    label={todayRecord.checkOutStatus}
                    tone={mapWorkflowTone(todayRecord.checkOutStatus)}
                  />
                </div>
              </div>
            )}
            <p className="text-sm text-[#475569]">Mỗi ngày bắt đầu ca mới theo giờ Việt Nam. Quên chấm công ra hôm trước vẫn được bắt đầu ca hôm nay.</p>
            <div className="text-xs text-[#5B6B84] flex items-center gap-1.5 pt-1">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>
                Lưu ý: Bấm Bắt đầu/Kết thúc ca dùng giờ máy chủ Việt Nam ở trạng thái <strong>Chờ duyệt</strong> và gửi thông báo tới Quản trị.
              </span>
            </div>
          </div>

          <div className="col-span-5 flex items-center justify-end gap-3">
            <button
              type="button"
              disabled={submitting || !!clockInBlockReason}
              aria-describedby={clockInBlockReason && !todayRecord ? 'clock-in-block-reason' : undefined}
              aria-busy={submitting}
              onClick={() => void handleClockAction(onClockIn)}
              className="px-5 py-3 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:bg-[#E4E8F0] disabled:text-[#56657A] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              Bắt đầu ca
            </button>
            <button
              type="button"
              disabled={submitting || !todayRecord || Boolean(todayRecord.selfClockOut)}
              onClick={() => void handleClockAction(onClockOut)}
              className="px-5 py-3 rounded-xl bg-[#24334B] text-white text-sm font-semibold hover:bg-[#192436] disabled:bg-[#E4E8F0] disabled:text-[#56657A] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              Kết thúc ca
            </button>
          </div>
        </div>
        {actionMessage && <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-950">
          <p>{actionMessage}</p>
          <button type="button" disabled={submitting} className="mt-2 rounded-lg border px-3 py-2 font-semibold"
            onClick={() => void handleClockAction(async () => {
              const refreshed = await onRunMutation(async () => {});
              if (refreshed) setActionMessage('');
              return refreshed;
            })}>Tải lại trạng thái ca</button>
        </div>}
      </Panel>

      <div className="ssi-attendance-metrics" aria-label="Tổng hợp chấm công">
        {[
          ['Ngày công đã xác nhận', confirmedDays.length],
          ['Đúng giờ', onTimeDays.length],
          ['Đi trễ', lateDays.length],
          ['Chờ duyệt', pendingDays.length],
        ].map(([label, value]) => (
          <Panel className="ssi-attendance-metric" key={label}>
            <span>{label}</span>
            <strong className="font-mono-num">{value}</strong>
            <small>ngày</small>
          </Panel>
        ))}
      </div>

      {/* Attendance History Table */}
      <WorkSchedulePanel state={state} actor={actor} onRunMutation={onRunMutation}/>
      <WorkExceptionPanel state={state} actor={actor} onRunMutation={onRunMutation}/>
      <Panel className="overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E8F0] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#24334B]">Lịch sử chấm công theo ngày</h2>
            <p className="text-xs text-[#5B6B84]">
              Tách biệt rõ giờ tự khai của bạn và giờ thực tế được Quản trị xác nhận.
            </p>
          </div>
        </div>

        {myRecords.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Chưa có dữ liệu chấm công"
              description="Bấm Bắt đầu ca khi có mặt tại chi nhánh để hệ thống ghi nhận ngày công đầu tiên."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#FAFBFD] border-b border-[#E4E8F0] text-xs font-semibold text-[#5B6B84]">
                  <th className="py-3 px-4">Ngày</th>
                  <th className="py-3 px-4">Giờ tự khai (Vào / Ra)</th>
                  <th className="py-3 px-4">Trạng thái duyệt</th>
                  <th className="py-3 px-4">Giờ xác nhận quản trị</th>
                  <th className="py-3 px-4">Kết luận &amp; Lý do</th>
                  <th className="py-3 px-4 text-right">Điều chỉnh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F6]">
                {myRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#FAFBFD]">
                    <td className="py-3.5 px-4 font-mono-num font-medium text-[#24334B] whitespace-nowrap">
                      {formatVnDate(rec.date)}
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-[#24334B] whitespace-nowrap">
                      {rec.selfClockIn || '—'} <span className="text-[#9AA6B8]">→</span>{' '}
                      {rec.selfClockOut || (rec.date < serverToday ? 'Thiếu giờ ra' : 'Chưa bấm')}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col gap-1 items-start">
                        <span className="text-[11px] text-[#5B6B84]">
                          Vào: <StatusTag label={rec.checkInStatus} tone={mapWorkflowTone(rec.checkInStatus)} />
                        </span>
                        <span className="text-[11px] text-[#5B6B84]">
                          Ra: <StatusTag label={rec.checkOutStatus} tone={mapWorkflowTone(rec.checkOutStatus)} />
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-[#24334B] whitespace-nowrap">
                      {rec.verifiedClockIn || '—'} <span className="text-[#9AA6B8]">→</span>{' '}
                      {rec.verifiedClockOut || '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <StatusTag
                          label={
                            rec.conclusion === 'Trễ' && rec.lateMinutes > 0
                              ? `Trễ ${rec.lateMinutes} phút`
                              : rec.conclusion
                          }
                          tone={mapWorkflowTone(rec.conclusion)}
                        />
                      </div>
                      {(rec.decisionReason || rec.evidence) && (
                        <div className="text-xs text-[#5B6B84] mt-1">
                          {rec.decisionReason || rec.evidence}
                        </div>
                      )}
                      {rec.adjustmentRequest && (
                        <div className="text-[11px] text-[#D7193F] mt-1">
                          Đề nghị điều chỉnh ({rec.adjustmentRequest.status}): {rec.adjustmentRequest.reason}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openAdjustModal(rec)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs font-medium text-[#24334B] hover:border-[#D7193F] hover:text-[#D7193F] whitespace-nowrap"
                      >
                        <FileEdit className="w-3.5 h-3.5" />
                        Đề nghị điều chỉnh
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Adjustment Request Modal */}
      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title="Đề nghị điều chỉnh giờ chấm công"
        subtitle={
          adjustTarget
            ? `Ngày ${formatVnDate(adjustTarget.date)} · Yêu cầu sẽ gửi tới Quản trị để kiểm tra căn cứ.`
            : undefined
        }
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          {reqError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {reqError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="req-clock-in" className="block text-xs font-semibold text-[#24334B] mb-1">
                <span className="block min-h-10">Giờ vào đề nghị</span>
              </label>
              <input
                id="req-clock-in"
                type="time"
                value={reqIn}
                onChange={(e) => setReqIn(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="req-clock-out" className="block text-xs font-semibold text-[#24334B] mb-1">
                <span className="block min-h-10">Giờ ra đề nghị (để trống nếu chưa ra)</span>
              </label>
              <input
                id="req-clock-out"
                type="time"
                value={reqOut}
                onChange={(e) => setReqOut(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
          </div>
          <div>
            <label htmlFor="req-reason" className="block text-xs font-semibold text-[#24334B] mb-1">
              Lý do &amp; căn cứ đề nghị (bắt buộc)
            </label>
            <textarea
              id="req-reason"
              rows={3}
              value={reqReason}
              onChange={(e) => setReqReason(e.target.value)}
              placeholder="VD: Quên bấm kết thúc ca vì họp kèm cặp với Mentor đến 17:40..."
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
            <button
              type="button"
              onClick={() => setAdjustTarget(null)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={submitting || !reqReason.trim() || !adjustTarget}
              onClick={() => void handleSubmitAdjustment()}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
            >
              {submitting ? 'Đang gửi...' : 'Gửi đề nghị'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
