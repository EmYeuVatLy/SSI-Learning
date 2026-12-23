import { useId, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, FileUp, Search } from 'lucide-react';
import type { LmsStoreState } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { validateBulkEnrollmentInput } from '../../utils/lmsHelpers';
import { Modal } from '../common/UiPrimitives';

type Props = {
  state: LmsStoreState;
  learnerId?: string;
  onClose: () => void;
  onRunMutation: (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;
};

type Intake = { id: string; name: string; code: string };
type Choice = { id: string; name: string; detail: string; search: string; note?: string; intake?: Intake };
const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

function IntakeGroup({ intake, items, selected, defaultOpen, toggle, renderRow }: {
  intake: Intake; items: Choice[]; selected: Set<string>; defaultOpen: boolean;
  toggle: (items: Choice[], checked: boolean) => void; renderRow: (row: Choice) => ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  const count = items.filter(item => selected.has(item.id)).length;
  const all = count === items.length;
  return (
    <div>
      <div className={'flex items-center ' + (count ? 'bg-rose-50' : 'bg-slate-50')}>
        <label className="p-3 cursor-pointer flex items-center min-h-11">
          <input type="checkbox" checked={all} ref={input => { if (input) input.indeterminate = count > 0 && !all; }}
            aria-label={'Chọn tất cả khóa đang hiển thị trong ' + intake.name + ' ' + intake.code}
            onChange={e => toggle(items, e.target.checked)} className="h-4 w-4 accent-[#B91335]" />
        </label>
        <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}
          className="flex flex-1 items-center gap-x-2 text-left py-2 pr-3 min-w-0">
          <span className="flex-1 min-w-0 break-words">
            <strong className="block text-sm">{intake.name}</strong>
            {intake.code && <span className="block text-xs text-slate-500">{intake.code}</span>}
          </span>
          <span className={'text-xs whitespace-nowrap ' + (count ? 'text-[#B91335] font-semibold' : 'text-slate-600')}>
            {count ? count + '/' : ''}{items.length} khóa
          </span>
          <ChevronDown size={17} aria-hidden="true" className={open ? 'rotate-180' : ''} />
        </button>
      </div>
      <div id={panelId} hidden={!open} className="pl-4 divide-y divide-slate-100">
        {open && items.map(renderRow)}
      </div>
    </div>
  );
}

function Choices({ label, rows, selected, change }: {
  label: string; rows: Choice[]; selected: string[]; change: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const ids = new Set(selected);
  const words = normalize(query).trim().split(/\s+/);
  const shown = rows.filter(row => (!onlySelected || ids.has(row.id)) && words.every(word => row.search.includes(word)));
  const groups = new Map<string, { intake: Intake; items: Choice[] }>();
  for (const row of shown) {
    if (!row.intake) continue;
    const group = groups.get(row.intake.id);
    if (group) group.items.push(row);
    else groups.set(row.intake.id, { intake: row.intake, items: [row] });
  }
  const all = shown.length > 0 && shown.every(row => ids.has(row.id));
  function toggle(items: Choice[], checked: boolean) {
    for (const item of items) {
      if (checked) ids.add(item.id);
      else ids.delete(item.id);
    }
    change([...ids]);
  }
  function renderRow(row: Choice) {
    return (
      <label key={row.id} className={'flex items-start gap-3 px-3 py-2.5 cursor-pointer ' +
        (ids.has(row.id) ? 'bg-rose-50' : 'hover:bg-slate-50')}>
        <input type="checkbox" checked={ids.has(row.id)} onChange={e => toggle([row], e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[#B91335]" />
        <span className="min-w-0 break-words text-xs leading-5">
          <strong className="block text-sm">{row.name}</strong>
          <span className="text-slate-600">{row.detail}</span>
          {row.note && <span className="block text-emerald-800">{row.note}</span>}
        </span>
      </label>
    );
  }
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold text-sm">{label} ({ids.size})</h3>
        <button type="button" aria-pressed={onlySelected} className="text-xs underline"
          onClick={() => setOnlySelected(!onlySelected)}>{onlySelected ? 'Xem tất cả' : 'Xem đã chọn'}</button>
      </div>
      <div className="relative">
        <Search size={16} className="absolute left-3 top-3 text-slate-500" aria-hidden="true" />
        <input type="search" aria-label={'Tìm ' + label.toLowerCase()} value={query}
          placeholder="Tìm theo tên, mã hoặc đợt" onChange={e => setQuery(e.target.value)}
          className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm" />
      </div>
      <div className="flex justify-between items-center text-xs gap-2">
        <button type="button" className="py-1 font-semibold text-[#B91335] disabled:opacity-50"
          disabled={!shown.length} onClick={() => toggle(shown, !all)}>
          {all ? 'Bỏ chọn' : 'Chọn tất cả'} ({shown.length})
        </button>
        {ids.size > 0 && <button type="button" onClick={() => { change([]); setOnlySelected(false); }}>Bỏ chọn hết</button>}
      </div>
      <div role="group" aria-label={label} className="max-h-60 md:max-h-72 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
        {!shown.length && <p className="p-3 text-sm text-slate-500">{onlySelected && !ids.size ? 'Chưa chọn mục nào.' : 'Không có kết quả.'}</p>}
        {groups.size ? [...groups.values()].map(({ intake, items }) => (
          <IntakeGroup key={intake.id + ':' + query + ':' + onlySelected} intake={intake} items={items}
            selected={ids} defaultOpen={onlySelected || !!query.trim()} toggle={toggle} renderRow={renderRow} />
        )) : shown.map(renderRow)}
      </div>
    </div>
  );
}

export function EnrollmentDialog({ state, learnerId, onClose, onRunMutation }: Props) {
  const [courseIds, setCourseIds] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string[]>(learnerId ? [learnerId] : []);
  const [importing, setImporting] = useState(false);
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState('');
  const [busy, setBusy] = useState(false);
  const lines = useMemo(() => validateBulkEnrollmentInput(text, state.users), [text, state.users]);
  const learners = useMemo(() => {
    const eligible = state.users.filter(u => u.role === 'learner' && !u.archivedAt && u.accountStatus === 'active');
    if (learnerId) eligible.sort((a, b) => Number(b.id === learnerId) - Number(a.id === learnerId));
    return eligible;
  }, [state.users, learnerId]);
  const userIds = importing
    ? [...new Set(lines.flatMap(l => !l.error && l.matchedUser ? [l.matchedUser.id] : []))]
    : chosen;
  const selectedUsers = new Set(userIds);
  const selectedCourses = new Set(courseIds);
  const counts = new Map<string, number>();
  let skipped = 0;
  const intakes = new Map(state.cohorts.map(c => [c.id, c]));
  const courses = state.courses.map(c => {
    const intake = intakes.get(c.cohortId) ?? { id: c.cohortId, name: c.cohortName, code: '' };
    let existing = 0;
    for (const id of c.enrolledUserIds) {
      if (selectedUsers.has(id)) existing++;
      if (selectedCourses.has(c.id)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    if (selectedCourses.has(c.id)) skipped += existing;
    return {
      id: c.id, name: c.name, intake, detail: [c.code, c.status].filter(Boolean).join(' · '),
      search: normalize([c.code, c.name, intake.name, intake.code, c.status].join(' ')),
      note: existing ? existing + '/' + userIds.length + ' người đã ghi danh' : '',
    };
  });
  const people = learners.map(u => ({
    id: u.id, name: u.name, detail: [u.code, u.cohortName].filter(Boolean).join(' · '),
    search: normalize([u.name, u.code, u.username, u.cohortName].join(' ')),
    note: counts.has(u.id) ? 'Đã ghi danh ' + counts.get(u.id) + '/' + courseIds.length + ' khóa' : '',
  }));
  const pending = userIds.length * courseIds.length - skipped;
  const firstCourse = state.courses.find(c => c.id === courseIds[0]);
  const multipleIntakes = new Set(state.courses.filter(c => selectedCourses.has(c.id)).map(c => c.cohortId)).size > 1;
  const invalid = importing && (fileError || lines.some(line => line.error));
  const stale = courses.filter(c => selectedCourses.has(c.id)).length !== courseIds.length ||
    learners.filter(u => selectedUsers.has(u.id)).length !== userIds.length;
  const blocked = busy || reading || stale || !!invalid || userIds.length > 500 || pending <= 0;
  async function submit() {
    if (blocked) return;
    setBusy(true);
    try {
      const ok = await onRunMutation(() => apiClient.enrollCourses(courseIds, userIds),
        'Đã cập nhật ghi danh cho ' + userIds.length + ' học viên trong ' + courseIds.length + ' khóa học.');
      if (ok) onClose();
    } finally {
      setBusy(false);
    }
  }
  async function readFile(file?: File) {
    if (!file || reading || busy) return;
    setReading(true);
    setFileError('');
    try { setText(await file.text()); }
    catch { setFileError('Không đọc được tệp. Vui lòng chọn lại.'); }
    finally { setReading(false); }
  }
  return (
    <Modal open title="Ghi danh nhân sự vào khóa học" maxWidth="max-w-4xl"
      subtitle="Bấm tên đợt thực tập để chọn từng khóa hoặc tích ô cạnh tên đợt để chọn tất cả khóa đang hiển thị."
      onClose={() => { if (!busy) onClose(); }}>
      <fieldset disabled={busy || reading} className="ssi-enrollment min-w-0 text-[#24334B]">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Choices label="Khóa học" rows={courses} selected={courseIds} change={setCourseIds} />
          <div className="min-w-0">
            <div className="flex gap-2 mb-3">
              {['Chọn học viên', 'Dán mã / CSV / TXT'].map((tab, i) => (
                <button key={tab} type="button" aria-pressed={importing === !!i} onClick={() => setImporting(!!i)}
                  className={'rounded-lg px-3 py-2 text-xs font-semibold ' + (importing === !!i ? 'bg-[#24334B] text-white' : 'bg-slate-100')}>
                  {tab}
                </button>
              ))}
            </div>
            {!importing ? <Choices label="Học viên" rows={people} selected={chosen} change={setChosen} /> : (
              <div className="space-y-3 text-xs">
                <div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void readFile(e.dataTransfer.files[0]); }}
                  className="space-y-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
                  <p>Mỗi dòng một mã nhân sự hoặc tên đăng nhập. Có thể kéo tệp CSV/TXT vào đây.</p>
                  <label className="inline-flex items-center gap-2 cursor-pointer underline font-semibold">
                    <FileUp size={16} /> {reading ? 'Đang đọc…' : 'Chọn tệp'}
                    <input type="file" accept=".csv,.txt" className="sr-only"
                      onChange={e => { void readFile(e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                  <textarea rows={4} value={text} aria-label="Dán danh sách mã hoặc username để ghi danh hàng loạt"
                    onChange={e => { setText(e.target.value); setFileError(''); }}
                    className="w-full p-2 rounded-lg bg-white border border-slate-200" />
                </div>
                {invalid && <p role="alert" className="text-rose-700">{fileError || 'Hãy sửa các dòng lỗi trước khi ghi danh.'}</p>}
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                  {lines.map(line => <p key={line.lineNumber} className={'py-2 break-all ' + (line.error ? 'text-rose-700' : '')}>
                    #{line.lineNumber} {line.identifier} · {line.error || line.matchedUser?.name}
                  </p>)}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="sticky -bottom-4 -mb-4 pb-4 lg:-bottom-6 lg:-mb-6 lg:pb-6 bg-white mt-4 border-t border-slate-200 pt-3 flex flex-wrap items-center justify-between gap-3">
          <div aria-live="polite" className="text-sm">
            <strong>{userIds.length} học viên × {courseIds.length} khóa học</strong>
            <p className="text-xs mt-1">{pending} lượt cần ghi danh · Bỏ qua {skipped} lượt đã có</p>
            {multipleIntakes && firstCourse && learners.some(u => selectedUsers.has(u.id) && !u.membershipId) &&
              <p className="text-xs mt-1">Học viên chưa có đợt sẽ lấy đợt của khóa {firstCourse.code} làm đợt chính.</p>}
            {userIds.length > 500 && <p role="alert">Tối đa 500 học viên mỗi lần.</p>}
            {stale && <p role="alert">Danh sách đã thay đổi. Hãy mở lại cửa sổ ghi danh.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="v4-btn" onClick={onClose}>Hủy</button>
            <button type="button" className="v4-btn primary disabled:opacity-50" disabled={blocked}
              onClick={() => void submit()}>{busy ? 'Đang ghi danh…' : 'Xác nhận ghi danh'}</button>
          </div>
        </div>
      </fieldset>
    </Modal>
  );
}
