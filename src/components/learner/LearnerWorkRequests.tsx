import type { Notice } from '../common/Feedback';
import { useState, type FormEvent } from 'react';
import { CalendarDays, Check, Clock } from 'lucide-react';
import { activeWorkSchedule, DEFAULT_WORK_DAYS, WORK_DAY_OPTIONS, workDaysLabel } from '../../../shared/work-schedule';
import type { LmsStoreState, UserProfile } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { formatVnDate } from '../../utils/lmsHelpers';
import { Modal, Panel, StatusTag } from '../common/UiPrimitives';

export type WorkRequestMode = 'schedule' | 'exception';

type Props = {
  state: LmsStoreState;
  actor: UserProfile;
  today: string;
  mode: WorkRequestMode | null;
  close: () => void;
  onRunMutation: (fn: () => Promise<unknown>, message?: Notice) => Promise<boolean>;
};

const labels = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối', withdrawn: 'Đã rút' };
const tones = { pending: 'warning', approved: 'success', rejected: 'danger', withdrawn: 'neutral' } as const;

export function compactWorkDays(days: number[]) {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.length > 1 && sorted.every((day, index) => index === 0 || day === sorted[index - 1] + 1)) {
    return WORK_DAY_OPTIONS[sorted[0] - 1].label + ' – ' + WORK_DAY_OPTIONS[sorted.at(-1)! - 1].label;
  }
  return workDaysLabel(days);
}

function WorkRequestForm({ state, actor, today, mode, close, onRunMutation }: Props & { mode: WorkRequestMode }) {
  const schedule = mode === 'schedule';
  const active = activeWorkSchedule(state.workSchedules || [], actor.id, actor.cohortId, today);
  const pending = (state.workSchedules || []).some(r => r.learnerId === actor.id && r.status === 'pending');
  const [days, setDays] = useState<number[]>([...(active?.weekdays || DEFAULT_WORK_DAYS)]);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const blocked = actor.accountStatus !== 'active' || (schedule && pending);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || blocked) return;
    setError('');
    if (schedule && !days.length) { setError('Chọn ít nhất một thứ đi làm.'); return; }
    if (!date || date < today) { setError('Ngày áp dụng không được trước hôm nay.'); return; }
    if (!schedule && note.trim().length < 5) { setError('Nhập lý do ít nhất 5 ký tự.'); return; }
    setBusy(true);
    try {
      const ok = await onRunMutation(
        () => schedule
          ? apiClient.requestWorkSchedule({ weekdays: days, effectiveFrom: date, note: note.trim() })
          : apiClient.requestWorkException({ date, reason: note.trim() }),
        schedule ? {title:'Đã gửi lịch đi làm',detail:'Lịch bạn đề xuất đang chờ duyệt.'} : 'Đã gửi đề xuất ngoại lệ đi làm.',
      );
      if (ok) close();
      else setError('Chưa gửi được đề xuất. Kiểm tra thông báo và thử lại.');
    } catch {
      setError('Không thể gửi đề xuất. Vui lòng thử lại.');
    } finally { setBusy(false); }
  }

  return (
    <Modal open title={schedule ? 'Đăng ký lịch đi làm' : 'Đề xuất đi làm ngày nghỉ'} onClose={() => { if (!busy) close(); }}>
      <form className="v4-attendance-form" onSubmit={e => void submit(e)}>
        {schedule && <fieldset disabled={busy || blocked}>
          <legend>Các thứ đi làm cố định</legend>
          <div className="v4-attendance-day-options">
            {WORK_DAY_OPTIONS.map(d => <label key={d.value} data-checked={days.includes(d.value)}>
              <input aria-label={d.label} type="checkbox" checked={days.includes(d.value)}
                onChange={e => setDays(old => e.target.checked ? [...old, d.value].sort((a, b) => a - b) : old.filter(v => v !== d.value))} />
              <span>{d.value === 7 ? 'CN' : 'T' + (d.value + 1)}</span>
            </label>)}
          </div>
        </fieldset>}
        <label>{schedule ? 'Ngày bắt đầu' : 'Ngày ngoại lệ'}
          <input aria-label={schedule ? 'Ngày bắt đầu áp dụng' : 'Ngày đi làm ngoại lệ'} required type="date" min={today} value={date} disabled={busy || blocked}
            onChange={e => setDate(e.target.value)} />
        </label>
        <label>{schedule ? 'Ghi chú (không bắt buộc)' : 'Lý do'}
          <textarea aria-label={schedule ? 'Ghi chú lịch đi làm' : 'Lý do đi làm ngoại lệ'} rows={4} maxLength={1000}
            required={!schedule} minLength={schedule ? undefined : 5} value={note} disabled={busy || blocked}
            onChange={e => setNote(e.target.value)} placeholder={schedule ? 'Lý do thay đổi lịch' : 'Nhập lý do đi làm ngoại lệ'} />
        </label>
        {blocked && <p className="v4-attendance-form-error" role="status">{pending && schedule ? 'Đang có đề xuất lịch chờ duyệt. Rút yêu cầu đó trước khi tạo lịch mới.' : 'Tài khoản chưa thể gửi đề xuất.'}</p>}
        {error && <p className="v4-attendance-form-error" role="alert">{error}</p>}
        <div className="v4-attendance-form-footer">
          <button type="button" className="v4-btn" disabled={busy} onClick={close}>Hủy</button>
          <button className="v4-btn primary" type="submit" disabled={busy || blocked || (schedule ? !days.length : note.trim().length < 5)}>
            <Check size={16}/>{busy ? 'Đang gửi…' : 'Gửi đề xuất'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function LearnerWorkRequests(props: Props) {
  const { state, actor, mode, onRunMutation } = props;
  const schedules = (state.workSchedules || []).filter(r => r.learnerId === actor.id);
  const exceptions = (state.workExceptions || []).filter(r => r.learnerId === actor.id);
  const [busyId, setBusyId] = useState<string | null>(null);
  async function withdraw(id: string, revision: number, type: WorkRequestMode) {
    if (busyId) return;
    setBusyId(id);
    try {
      await onRunMutation(
        () => type === 'schedule' ? apiClient.withdrawWorkSchedule(id, revision) : apiClient.decideWorkException(id, { expectedRevision: revision, status: 'withdrawn', note: '' }),
        'Đã rút đề xuất.',
      );
    } finally { setBusyId(null); }
  }

  // Each request appears once, with its own review status and withdrawal action.
  const rows = [
    ...schedules.map(r => ({ ...r, type: 'schedule' as const, title: 'Lịch đi làm cố định',
      detail: compactWorkDays(r.weekdays) + (r.approvedFrom ? ' · Áp dụng ' + formatVnDate(r.approvedFrom) : ' · Đăng ký từ ' + formatVnDate(r.effectiveFrom)),
      description: r.note })),
    ...exceptions.map(r => ({ ...r, type: 'exception' as const, title: 'Đi làm ngoại lệ',
      detail: formatVnDate(r.workDate) + (r.status === 'approved' ? ' · Yêu cầu đã xử lý' : ''), description: r.reason })),
  ].sort((a,b) => b.createdAt.localeCompare(a.createdAt));

  return <>
    <Panel id="v4-work-schedule" className="v4-card v4-attendance-requests">
      <div className="v4-card-head"><h2>Yêu cầu lịch làm việc</h2></div>
      {rows.length ? rows.map(r => <div key={r.type + r.id} className="v4-attendance-request-row" id={r.type === 'exception' && r === rows.find(x => x.type === 'exception') ? 'v4-work-exception' : undefined}>
        <i>{r.type === 'schedule' ? <CalendarDays size={19}/> : <Clock size={19}/>}</i>
        <div className="v4-attendance-request-text">
          <strong>{r.title}</strong>
          <p>{r.detail}</p>
          {r.description && <p>{r.description}</p>}
          {r.reviewNote && <p>{r.reviewNote}</p>}
          {r.reviewedBy && <p>Người duyệt: {state.users.find(u => u.id === r.reviewedBy)?.name || 'Quản trị/Mentor'}</p>}
        </div>
        <div className="v4-attendance-request-actions">
          <StatusTag label={labels[r.status]} tone={tones[r.status]}/>
          {r.status === 'pending' && <button type="button" className="v4-link" disabled={busyId !== null} onClick={() => void withdraw(r.id, r.revision, r.type)}>
            {busyId === r.id ? 'Đang rút…' : r.type === 'schedule' ? 'Rút đề xuất lịch' : 'Rút ngoại lệ'}
          </button>}
        </div>
      </div>) : <p className="v4-attendance-empty">Chưa có yêu cầu lịch làm việc.</p>}
    </Panel>
    {mode && <WorkRequestForm key={mode} {...props} mode={mode}/>}
  </>;
}
