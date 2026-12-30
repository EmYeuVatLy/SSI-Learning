import { useState, type FormEvent } from 'react';
import { WORK_DAY_OPTIONS, workDaysLabel, type WorkDayException, type WorkScheduleRequest } from '../../../shared/work-schedule';
import type { LmsStoreState, UserProfile } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { formatVnDate, getVietnamNowParts } from '../../utils/lmsHelpers';
import { Modal, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';
import { AttendanceTable, PersonCell } from './AttendanceTable';

type Request = WorkScheduleRequest | WorkDayException;
const labels = {pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối', withdrawn: 'Đã rút'};
const description = (row: Request) => 'weekdays' in row ? row.note : row.reason;

export function AttendanceRequests({section, state, actor, matches, status, tableKey, onRunMutation}: {
  section: 'schedule' | 'exception';
  state: LmsStoreState;
  actor: UserProfile;
  matches: (userId: string, date: string, text: string) => boolean;
  status: string;
  tableKey: string;
  onRunMutation: (fn: () => Promise<unknown>, message?: string) => Promise<boolean>;
}) {
  const schedule = section === 'schedule';
  const [target, setTarget] = useState<Request | null>(null);
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const profiles = new Map(state.users.map(u => [u.id, u]));
  const requests: Request[] = (schedule ? state.workSchedules : state.workExceptions) || [];
  // Review by submission date so a request for a future workday is visible immediately.
  const filtered = requests.filter(r => matches(r.learnerId, getVietnamNowParts(new Date(r.createdAt)).date,
    [description(r), r.reviewNote, 'weekdays' in r ? workDaysLabel(r.weekdays) : formatVnDate(r.workDate)].join(' ')));
  const rows = filtered.filter(r => status === 'all' || status === r.status)
    .sort((a,b) => Number(b.status === 'pending') - Number(a.status === 'pending') || b.createdAt.localeCompare(a.createdAt));
  const waiting = filtered.filter((r): r is WorkScheduleRequest => 'weekdays' in r && r.status === 'pending');
  async function review(event: FormEvent) {
    event.preventDefault();
    if (!target || busy) return;
    if (decision === 'rejected' && note.trim().length < 3) {
      setError('Vui lòng ghi lý do từ chối ít nhất 3 ký tự.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const ok = await onRunMutation(() => 'weekdays' in target
        ? apiClient.reviewWorkSchedule(target.id, {expectedRevision:target.revision, decision, reviewNote:note.trim()})
        : apiClient.decideWorkException(target.id, {expectedRevision:target.revision, status:decision, note:note.trim()}),
      schedule ? 'Đã lưu quyết định lịch đi làm.' : 'Đã lưu quyết định ngoại lệ đi làm.');
      if (ok) setTarget(null);
      else setError('Chưa lưu được quyết định. Kiểm tra lại trạng thái đề xuất.');
    } finally { setBusy(false); }
  }
  return <>
    <AttendanceTable key={tableKey} rows={rows}
      title={schedule ? 'Đề xuất lịch đi làm tuần' : 'Ngoại lệ theo ngày'}
      columns={['Học viên',schedule ? 'Ngày trong tuần' : 'Ngày','Lý do','Trạng thái']}
      renderRow={r => <tr key={r.id}>
        <td><PersonCell user={profiles.get(r.learnerId)}/>
          {r.intakeId && <small>{state.cohorts.find(c => c.id === r.intakeId)?.name}</small>}
        </td>
        <td data-label={schedule ? 'Ngày trong tuần' : 'Ngày'}>{'weekdays' in r ? <>
          {r.weekdays.map(day => day === 7 ? 'CN' : 'T' + (day + 1)).join(', ')}
          <small>Từ {formatVnDate(r.approvedFrom || r.effectiveFrom)}</small>
        </> : formatVnDate(r.workDate)}</td>
        <td data-label="Lý do">{description(r) || '—'}{r.reviewNote && <small>Phản hồi · {r.reviewNote}</small>}</td>
        <td data-label="Trạng thái"><StatusTag label={labels[r.status]} tone={mapWorkflowTone(labels[r.status])}/>
          {r.reviewedBy && <small>{profiles.get(r.reviewedBy)?.name || 'Admin/Mentor'}</small>}
        </td>
        <td>{r.status === 'pending' && actor.id !== r.learnerId && ['admin','mentor'].includes(actor.role) &&
          <button type="button" className="v4-btn" onClick={() => {
            setTarget(r); setDecision('approved'); setNote(''); setError('');
          }}>Xử lý</button>}</td>
      </tr>}/>
    {schedule && waiting.length > 0 && <details className="att-weekdays">
      <summary>Số lượt chọn theo thứ trong {waiting.length} đề xuất chờ duyệt</summary>
      <div>{WORK_DAY_OPTIONS.map(d => <span key={d.value}>{d.label} · {waiting.filter(r => r.weekdays.includes(d.value)).length}</span>)}</div>
    </details>}
    {target && <Modal open title={schedule ? 'Duyệt đề xuất lịch đi làm' : 'Duyệt ngoại lệ đi làm'}
      onClose={() => { if (!busy) setTarget(null); }}>
      <form className="v4-attendance-form" onSubmit={review}>
        <div><PersonCell user={profiles.get(target.learnerId)}/>
          <p className="mt-3">{'weekdays' in target
            ? workDaysLabel(target.weekdays) + ' · Đăng ký từ ' + formatVnDate(target.effectiveFrom)
            : formatVnDate(target.workDate)}</p>
          <p className="break-words">{description(target)}</p>
        </div>
        <label>{schedule ? 'Quyết định lịch' : 'Quyết định ngoại lệ'}
          <select value={decision} onChange={e => setDecision(e.target.value as typeof decision)}>
            <option value="approved">{schedule ? 'Đồng ý lịch đi làm' : 'Đồng ý đúng ngày này'}</option>
            <option value="rejected">Từ chối</option>
          </select>
        </label>
        <label>{schedule ? 'Phản hồi lịch đi làm' : 'Phản hồi ngoại lệ'}
          <textarea rows={3} required={decision === 'rejected'} minLength={decision === 'rejected' ? 3 : undefined}
            maxLength={1000} value={note} onChange={e => setNote(e.target.value)}/>
        </label>
        {error && <p role="alert" className="v4-attendance-form-error">{error}</p>}
        <div className="v4-attendance-form-footer">
          <button type="button" className="v4-btn" disabled={busy} onClick={() => setTarget(null)}>Hủy</button>
          <button type="submit" className="v4-btn primary" disabled={busy}>Lưu quyết định {schedule ? 'lịch' : 'ngoại lệ'}</button>
        </div>
      </form>
    </Modal>}
  </>;
}
