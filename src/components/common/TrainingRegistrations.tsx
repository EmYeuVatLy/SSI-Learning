import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { LmsStoreState, SessionAttendanceRow, TrainingSessionRow, UserProfile } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { serverNow } from '../../services/serverClock';
import { formatVnDateTime } from '../../utils/lmsHelpers';
import { Modal, Panel, StatusTag, mapWorkflowTone } from './UiPrimitives';

interface Props {
  state: LmsStoreState;
  actor: UserProfile;
  onRunMutation: (fn: () => Promise<unknown>, message?: string) => Promise<boolean>;
  highlightedSessionId?: string | null;
}
const statuses: SessionAttendanceRow['status'][] = ['Chưa điểm danh', 'Có mặt', 'Đi muộn', 'Vắng', 'Có phép'];
const inputClass = 'mt-1 w-full rounded-lg border border-[#D6DCE8] bg-white p-2.5 text-sm';

export function TrainingRegistrations({ state, actor, onRunMutation, highlightedSessionId }: Props) {
  const staff = actor.role === 'admin' || actor.role === 'mentor';
  const available = state.cohorts.filter(intake => intake.status !== 'Đã kết thúc' &&
    (actor.role === 'admin' || actor.assignedCohortIds?.includes(intake.id)));
  const [creating, setCreating] = useState(false);
  const [intakeId, setIntakeId] = useState('');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<'training' | 'talkshow'>('training');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [deadline, setDeadline] = useState('');
  const [location, setLocation] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState('');
  const [roster, setRoster] = useState<TrainingSessionRow | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [gradingNotes, setGradingNotes] = useState<Record<string, string>>({});
  const [now, setNow] = useState(serverNow);
  const sessions = state.trainingSessions.filter(session => session.registrationEnabled)
    .sort((a, b) => b.scheduledStart.localeCompare(a.scheduledStart));
  useEffect(() => {
    if (!sessions.length) return;
    const timer = window.setInterval(() => setNow(serverNow()), 1000);
    return () => window.clearInterval(timer);
  }, [sessions.length]);
  const liveRoster = roster && sessions.find(session => session.id === roster.id);
  const registrations = state.trainingRegistrations || [];

  async function mutate(fn: () => Promise<unknown>, message: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await onRunMutation(fn, message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  async function create(event: FormEvent) {
    event.preventDefault();
    setError('');
    const iso = (value: string) => new Date(value + ':00+07:00').toISOString();
    if (!start || !end || !deadline || end <= start || deadline > start) {
      setError('Giờ kết thúc phải sau giờ bắt đầu, hạn đăng ký cần trước hoặc bằng giờ bắt đầu.');
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const created = await onRunMutation(() => apiClient.createTrainingRegistration({
        intakeId, title: title.trim(), eventKind: kind,
        scheduledStart: iso(start), scheduledEnd: iso(end), registrationClosesAt: iso(deadline),
        locationOrLink: location.trim(),
      }), 'Đã mở đăng ký và thông báo cho học viên trong đợt.');
      if (created) setCreating(false);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <section id="training-registrations" tabIndex={-1} aria-label="Đăng ký training và talkshow">
      <Panel className="p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#182F4A]">Đăng ký training &amp; talkshow</h2>
            <p className="mt-1 text-sm text-[#475569]">
              Chọn buổi tham gia trong đợt của bạn. Người phụ trách điểm danh thực tế từng buổi.
            </p>
          </div>
          {staff && <button type="button" disabled={!available.length} onClick={() => {
            setIntakeId(available[0]?.id || ''); setTitle(''); setStart(''); setEnd('');
            setDeadline(''); setLocation(''); setError(''); setCreating(true);
          }} className="rounded-lg bg-[#D7193F] text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-50">
            Tạo buổi đăng ký
          </button>}
        </div>
        {!sessions.length ? <p className="text-sm text-[#475569]">Chưa có buổi training hoặc talkshow mở đăng ký.</p> :
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {sessions.map(session => {
              const own = registrations.find(registration => registration.sessionId === session.id && registration.learnerId === actor.id);
              const attendance = state.sessionAttendance.find(record => record.sessionId === session.id && record.learnerId === actor.id);
              const open = session.registrationOpen && Date.parse(session.registrationClosesAt || '') > now;
              const intake = state.cohorts.find(item => item.id === session.intakeId);
              return <article key={session.id} id={'training-registration-' + session.id} tabIndex={-1}
                data-calendar-target={highlightedSessionId===session.id?'true':undefined} aria-labelledby={'training-title-' + session.id}
                className="min-w-0 rounded-xl border border-[#DFE5EC] bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-[#475569]">{session.eventKind === 'talkshow' ? 'Talkshow' : 'Training'} · {intake?.name}</p>
                    <h3 id={'training-title-' + session.id} className="font-semibold text-[#182F4A]">{session.title}</h3>
                  </div>
                  <StatusTag label={open ? 'Đang đăng ký' : 'Đã đóng đăng ký'} tone={open ? 'success' : 'neutral'} />
                </div>
                <dl className="text-sm text-[#24334B] space-y-1">
                  <div><dt className="inline text-[#475569]">Bắt đầu · </dt><dd className="inline">{formatVnDateTime(session.scheduledStart)}</dd></div>
                  <div><dt className="inline text-[#475569]">Kết thúc · </dt><dd className="inline">{formatVnDateTime(session.scheduledEnd)}</dd></div>
                  <div><dt className="inline text-[#475569]">Hạn đăng ký · </dt><dd className="inline">{formatVnDateTime(session.registrationClosesAt)}</dd></div>
                </dl>
                {session.locationOrLink && <p className="text-sm break-words">{session.locationOrLink}</p>}
                {staff ? <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setRoster(session)} className="rounded-lg border px-3 py-2 text-sm font-semibold">
                    Danh sách &amp; điểm danh
                  </button>
                  <button type="button" disabled={busy || Date.parse(session.registrationClosesAt || '') <= now}
                    onClick={() => void mutate(
                      () => apiClient.setTrainingRegistrationOpen(session.id, session.revision || 1, !session.registrationOpen),
                      session.registrationOpen ? 'Đã đóng đăng ký.' : 'Đã mở lại đăng ký.',
                    )} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">
                    {session.registrationOpen ? 'Đóng đăng ký' : 'Mở lại đăng ký'}
                  </button>
                  <p className="w-full text-sm text-[#475569]">
                    {registrations.filter(item => item.sessionId === session.id && item.attending).length} đăng ký tham gia
                  </p>
                </div> : <>
                  <p className="text-sm font-medium">{own ? own.attending ? 'Bạn đã đăng ký tham gia' : 'Bạn đã chọn không tham gia' : 'Bạn chưa đăng ký'}</p>
                  {attendance && <StatusTag label={attendance.status} tone={mapWorkflowTone(attendance.status)} />}
                  {open && <label className="block text-sm">
                    Ghi chú đăng ký
                    <input maxLength={1000} value={notes[session.id] ?? own?.note ?? ''} disabled={busy}
                      onChange={event => setNotes(current => ({ ...current, [session.id]: event.target.value }))}
                      className={inputClass} />
                  </label>}
                  <div className="flex flex-wrap gap-2">
                    {([true, false] as const).map(attending => <button type="button" key={String(attending)}
                      disabled={busy || !open || (!!attendance && attendance.status !== 'Chưa điểm danh')}
                      aria-pressed={own?.attending === attending}
                      onClick={() => void mutate(() => apiClient.voteTrainingRegistration(session.id, {
                        attending, note: notes[session.id] ?? own?.note ?? '', expectedRevision: own?.revision ?? 0,
                      }), attending ? 'Đã đăng ký tham gia buổi.' : 'Đã ghi nhận không tham gia.')}
                      className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-medium disabled:opacity-50 aria-pressed:bg-[#FDF0F2] aria-pressed:text-[#A90E28]">
                      {attending ? 'Đăng ký tham gia' : 'Không tham gia'}
                    </button>)}
                  </div>
                </>}
              </article>;
            })}
          </div>}
      </Panel>
      </section>
      <Modal open={creating} onClose={() => { if (!busy) setCreating(false); }} title="Tạo buổi training / talkshow">
        <form onSubmit={event => void create(event)} className="space-y-4">
          {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
          <label className="block text-sm font-medium">Đợt tham gia
            <select required aria-label="Đợt tham gia" value={intakeId} onChange={event => setIntakeId(event.target.value)} className={inputClass}>
              {available.map(intake => <option key={intake.id} value={intake.id}>{intake.code} · {intake.name}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">Loại buổi
            <select aria-label="Loại buổi" value={kind} onChange={event => setKind(event.target.value as typeof kind)} className={inputClass}>
              <option value="training">Training</option><option value="talkshow">Talkshow</option>
            </select>
          </label>
          <label className="block text-sm font-medium">Tên buổi
            <input required minLength={2} maxLength={160} value={title} onChange={event => setTitle(event.target.value)} className={inputClass} />
          </label>
          <div className="grid md:grid-cols-2 gap-3">
            <label className="block text-sm font-medium">Bắt đầu buổi (giờ Việt Nam)
              <input required type="datetime-local" value={start} onChange={event => setStart(event.target.value)} className={inputClass} />
            </label>
            <label className="block text-sm font-medium">Kết thúc buổi (giờ Việt Nam)
              <input required type="datetime-local" min={start} value={end} onChange={event => setEnd(event.target.value)} className={inputClass} />
            </label>
          </div>
          <label className="block text-sm font-medium">Hạn đăng ký (giờ Việt Nam)
            <input required type="datetime-local" max={start} value={deadline} onChange={event => setDeadline(event.target.value)} className={inputClass} />
          </label>
          <label className="block text-sm font-medium">Địa điểm / liên kết
            <input maxLength={2000} value={location} onChange={event => setLocation(event.target.value)} className={inputClass} />
          </label>
          <button disabled={busy} className="rounded-lg bg-[#D7193F] px-4 py-2.5 text-white text-sm font-semibold disabled:opacity-50" type="submit">
            {busy ? 'Đang tạo…' : 'Mở đăng ký'}
          </button>
        </form>
      </Modal>
      <Modal open={!!roster} onClose={() => setRoster(null)} title={liveRoster ? 'Đăng ký & điểm danh · ' + liveRoster.title : 'Danh sách đăng ký'}>
        {liveRoster ? <>
          {now < Date.parse(liveRoster.scheduledStart) && <p className="mb-3 text-sm text-[#475569]">Điểm danh mở khi buổi bắt đầu.</p>}
          {!registrations.some(item => item.sessionId === liveRoster.id) ? <p>Chưa có đăng ký.</p> :
            <div className="space-y-3">
              {registrations.filter(item => item.sessionId === liveRoster.id).map(registration => {
                const learner = state.users.find(person => person.id === registration.learnerId);
                const attendance = state.sessionAttendance.find(item => item.sessionId === liveRoster.id && item.learnerId === registration.learnerId);
                return <div key={registration.learnerId} className="rounded-lg border p-3 space-y-2 text-sm">
                  <p className="font-semibold">{learner?.name || 'Học viên'} · {learner?.code}</p>
                  <p>{registration.attending ? 'Đăng ký tham gia' : 'Không tham gia'}{registration.note ? ' · ' + registration.note : ''}</p>
                  {registration.attending && <div className="grid sm:grid-cols-2 gap-3">
                    <label>Ghi chú điểm danh
                      <input maxLength={1000} disabled={busy} className={inputClass}
                        value={gradingNotes[registration.learnerId] ?? attendance?.note ?? ''}
                        onChange={event => setGradingNotes(current => ({ ...current, [registration.learnerId]: event.target.value }))} />
                    </label>
                    <label>Điểm danh {learner?.code}
                      <select aria-label={'Điểm danh ' + learner?.code} value={attendance?.status || 'Chưa điểm danh'} className={inputClass}
                        disabled={busy || now < Date.parse(liveRoster.scheduledStart)}
                        onChange={event => void mutate(() => apiClient.recordSessionAttendance(liveRoster.id, {
                          learnerId: registration.learnerId, status: event.target.value as SessionAttendanceRow['status'],
                          note: gradingNotes[registration.learnerId] ?? attendance?.note ?? '', expectedRevision: attendance?.revision ?? 0,
                        }), 'Đã lưu điểm danh buổi và lịch sử.')}>
                        {statuses.map(status => <option key={status}>{status}</option>)}
                      </select>
                    </label>
                  </div>}
                </div>;
              })}
            </div>}
        </> : <p>Buổi này đã ngoài phạm vi truy cập. Hãy tải lại danh sách.</p>}
      </Modal>
    </>
  );
}
