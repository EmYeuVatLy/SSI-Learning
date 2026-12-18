import React, { useMemo, useState } from 'react';
import {
  Clock,
  MapPin,
  Lock,
  Pin,
  Pencil,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ListFilter,
} from 'lucide-react';
import { CalendarEntryRow, CourseTabKey, LmsStoreState, UserProfile } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { getVnNow } from '../../../shared/time';
import { officialHolidays } from '../../utils/holidays';
import { deriveCalendarEvents, formatVnDate } from '../../utils/lmsHelpers';
import { EmptyState, Modal, Panel } from '../common/UiPrimitives';
import { TrainingRegistrations } from '../common/TrainingRegistrations';

interface LearnerCalendarProps {
  state: LmsStoreState;
  actor: UserProfile;
  onOpenCourse: (courseId: string, tab?: CourseTabKey, itemId?: string) => void;
  onRunMutation: (fn: () => Promise<unknown>, message?: string) => Promise<boolean>;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export const LearnerCalendar: React.FC<LearnerCalendarProps> = ({ state, actor, onOpenCourse, onRunMutation }) => {
  const serverToday = state.serverVnNow.date;
  const initYear = Number(serverToday.slice(0, 4)) || new Date().getFullYear();
  const initMonth = (Number(serverToday.slice(5, 7)) || new Date().getMonth() + 1) - 1;

  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [year, setYear] = useState<number>(initYear);
  const [month, setMonth] = useState<number>(initMonth);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [holidayForm, setHolidayForm] = useState(false),
    [holidayTitle, setHolidayTitle] = useState(''),
    [holidayStart, setHolidayStart] = useState(serverToday),
    [holidayEnd, setHolidayEnd] = useState(serverToday),
    [holidayNote, setHolidayNote] = useState('');
  const [selectedHoliday, setSelectedHoliday] = useState<LmsStoreState['calendarHolidays'][number] | null>(null);
  const holidays = useMemo(
    () => [
      ...(state.calendarHolidays || []),
      ...officialHolidays(year).filter(
        (h) => !state.calendarHolidays?.some((d) => d.startsOn <= h.startsOn && d.endsOn >= h.endsOn),
      ),
    ],
    [state.calendarHolidays, year],
  );
  const staff = actor.role === 'admin' || actor.role === 'mentor';
  const [formOpen, setFormOpen] = useState(false),
    [entryTitle, setEntryTitle] = useState(''),
    [entryContent, setEntryContent] = useState(''),
    [entryLocation, setEntryLocation] = useState('');
  const [entryCourse, setEntryCourse] = useState(''),
    [entryDate, setEntryDate] = useState(`${serverToday}T09:00`);
  const [entryKind, setEntryKind] = useState<CalendarEntryRow['kind']>('Ghi chú'),
    [entryVisibility, setEntryVisibility] = useState<'personal' | 'course'>(staff ? 'course' : 'personal');
  const [selectedEntry, setSelectedEntry] = useState<CalendarEntryRow | null>(null),
    [saving, setSaving] = useState(false);

  const [editId, setEditId] = useState<string | null>(null);
  const [scheduled, setScheduled] = useState(true),
    [pinned, setPinned] = useState(false),
    [completed, setCompleted] = useState(false);
  const [category, setCategory] = useState('Ghi chú'),
    [remind, setRemind] = useState(0);
  const [expanded, expand] = useState(false);
  const personal = entryVisibility === 'personal';
  const [date, time] = entryDate.split('T');
  function editNote(e: CalendarEntryRow) {
    const vn = getVnNow(new Date(e.startsAt));
    setEditId(e.id);
    setEntryTitle(e.title);
    setEntryContent(e.content);
    setEntryLocation(e.location);
    setEntryCourse(e.courseId || '');
    setEntryDate(vn.date + 'T' + vn.time);
    setEntryVisibility('personal');
    setEntryKind('Ghi chú');
    setScheduled(e.scheduled !== false);
    setCategory(e.category || 'Ghi chú');
    setRemind(e.remindMinutes || 0);
    setPinned(!!e.pinned);
    setCompleted(!!e.completed);
    setSelectedEntry(null);
    setFormOpen(true);
  }
  const enrolledCourses = useMemo(
    () => state.courses.filter((c) => staff || c.enrolledUserIds.includes(actor.id)),
    [state.courses, actor.id, staff],
  );

  const allEvents = useMemo(
    () =>
      [
        ...holidays.flatMap((h) => {
          const result = [];
          for (let d = Date.parse(h.startsOn); d <= Date.parse(h.endsOn); d += 86400000)
            result.push({
              id: `holiday:${h.id}:${new Date(d).toISOString().slice(0, 10)}`,
              courseId: '',
              courseName: 'Ngày nghỉ',
              title: h.title,
              date: new Date(d).toISOString().slice(0, 10),
              timeLabel: 'Cả ngày',
              type: 'Ngày nghỉ',
              targetTab: 'overview' as const,
            });
          return result;
        }),
        ...deriveCalendarEvents(
          staff
            ? {
                ...state,
                courses: enrolledCourses.map((c) => ({
                  ...c,
                  enrolledUserIds: [...c.enrolledUserIds, actor.id],
                })),
              }
            : state,
          actor.id,
        ),
        ...state.trainingSessions.filter(session => session.registrationEnabled).map(session => {
          const date = getVnNow(new Date(session.scheduledStart));
          return {
            id: 'registration:' + session.id, courseId: '',
            courseName: state.cohorts.find(intake => intake.id === session.intakeId)?.name || '',
            title: session.title, date: date.date, timeLabel: date.time,
            type: session.eventKind === 'talkshow' ? 'Talkshow' : 'Training',
            targetTab: 'training' as const,
          };
        }),
        ...state.calendarEntries
          .filter((e) => e.scheduled !== false)
          .map((e) => {
            const vn = getVnNow(new Date(e.startsAt));
            return {
              id: e.id,
              courseId: e.courseId || '',
              courseName:
                e.visibility === 'personal'
                  ? [
                      state.courses.find((c) => c.id === e.courseId)?.name,
                      e.pinned ? 'Đã ghim' : '',
                      e.completed ? 'Đã hoàn thành' : 'Riêng tư',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : state.courses.find((c) => c.id === e.courseId)?.name || '',
              title: e.title,
              date: vn.date,
              timeLabel: vn.time,
              pinned: e.pinned,
              type: e.visibility === 'personal' ? e.category || e.kind : e.kind,
              targetTab: 'overview' as const,
            };
          }),
      ].sort(
        (a, b) =>
          Number('pinned' in b && !!b.pinned) - Number('pinned' in a && !!a.pinned) ||
          (a.date + a.timeLabel).localeCompare(b.date + b.timeLabel),
      ),
    [state, actor.id, staff, enrolledCourses, holidays],
  );

  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;

  const [savedMonth, setSavedMonth] = useState('');
  React.useEffect(() => {
    expand(!!savedMonth && savedMonth === monthKey);
    setSavedMonth('');
  }, [monthKey, selectedDay, selectedCourseId]);
  const undated = state.calendarEntries
    .filter(
      (e) =>
        e.scheduled === false &&
        e.ownerId === actor.id &&
        (selectedCourseId === 'all' || e.courseId === selectedCourseId),
    )
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.startsAt.localeCompare(a.startsAt));
  const filteredEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      if (selectedCourseId !== 'all' && ev.courseId !== selectedCourseId && ev.type !== 'Ngày nghỉ') return false;
      if (selectedDay) return ev.date === selectedDay;
      return ev.date.startsWith(monthKey);
    });
  }, [allEvents, selectedCourseId, selectedDay, monthKey]);

  const monthGridDays = useMemo(() => {
    const first = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const jsDay = first.getDay();
    const startOffset = jsDay === 0 ? 6 : jsDay - 1;
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        dateStr: `${monthKey}-${String(d).padStart(2, '0')}`,
        dayNum: d,
      });
    }
    return cells;
  }, [year, month, monthKey]);

  const changeMonth = (delta: number) => {
    setSelectedDay(null);
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">Lịch học &amp; Hạn nộp</h1>
          <p className="text-sm text-[#5B6B84] mt-1">
            Bấm trực tiếp vào sự kiện để mở đúng bài tập, bài kiểm tra, buổi đào tạo hoặc nhật ký KPI.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {actor.role === 'admin' && (
            <button
              type="button"
              onClick={() => {
                setHolidayStart(selectedDay || serverToday);
                setHolidayEnd(selectedDay || serverToday);
                setHolidayTitle('');
                setHolidayNote('');
                setHolidayForm(true);
              }}
              className="px-4 py-2 rounded-xl border border-[#D7193F] text-[#D7193F] text-sm"
            >
              Thêm ngày nghỉ
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditId(null);
              setScheduled(true);
              setEntryVisibility(staff ? 'course' : 'personal');
              setCategory('Ghi chú');
              setPinned(false);
              setCompleted(false);
              setRemind(0);
              setEntryCourse(selectedCourseId === 'all' ? enrolledCourses[0]?.id || '' : selectedCourseId);
              setEntryDate(`${selectedDay || serverToday}T09:00`);
              setEntryTitle('');
              setEntryContent('');
              setEntryLocation('');
              setFormOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm"
          >
            {staff ? 'Thêm lịch / hoạt động' : 'Thêm ghi chú cá nhân'}
          </button>
          <div className="flex items-center gap-2 bg-white border border-[#E4E8F0] rounded-xl px-3 py-2">
            <ListFilter className="w-4 h-4 text-[#5B6B84]" />
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="text-sm text-[#24334B] bg-transparent focus:outline-none"
              aria-label="Lọc theo khóa học"
            >
              <option value="all">Tất cả khóa học</option>
              {enrolledCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <TrainingRegistrations state={state} actor={actor} onRunMutation={onRunMutation} />

      <div className="grid grid-cols-12 gap-6 items-start">
        <Panel className="col-span-7 p-5">
          <div className="flex items-center flex-wrap gap-2 justify-between mb-4">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-[#D7193F]" />
              <h2 className="sr-only">
                Tháng {month + 1}/{year}
              </h2>
              <select
                data-report-filter
                aria-label="Chọn tháng"
                className="rounded-lg border p-1.5"
                value={month}
                onChange={(e) => {
                  setMonth(Number(e.target.value));
                  setSelectedDay(null);
                }}
              >
                {Array.from({ length: 12 }, (_, m) => (
                  <option key={m} value={m}>
                    Tháng {m + 1}
                  </option>
                ))}
              </select>
              <select
                data-report-filter
                aria-label="Chọn năm"
                className="rounded-lg border p-1.5"
                value={year}
                onChange={(e) => {
                  setYear(Number(e.target.value));
                  setSelectedDay(null);
                }}
              >
                {Array.from({ length: 21 }, (_, i) => year + i - 10).map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              {selectedDay && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="px-2.5 py-1 text-xs font-medium text-[#D7193F] hover:bg-[#FDF2F4] rounded-lg"
                >
                  Xem cả tháng
                </button>
              )}
              <button
                type="button"
                onClick={() => changeMonth(-1)}
                className="p-1.5 rounded-lg border border-[#E4E8F0] hover:bg-[#F5F6FA]"
                aria-label="Tháng trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => changeMonth(1)}
                className="p-1.5 rounded-lg border border-[#E4E8F0] hover:bg-[#F5F6FA]"
                aria-label="Tháng sau"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-[#5B6B84] pb-2">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {monthGridDays.map((cell, idx) => {
              if (!cell.dateStr || !cell.dayNum) {
                return <div key={`empty-${idx}`} className="h-20 rounded-xl bg-[#FAFBFD]" />;
              }
              const dayEvents = allEvents.filter(
                (ev) =>
                  ev.date === cell.dateStr &&
                  ev.type !== 'Ngày nghỉ' &&
                  (selectedCourseId === 'all' || ev.courseId === selectedCourseId),
              );
              const isSelected = selectedDay === cell.dateStr;
              const isToday = cell.dateStr === serverToday;
              const dayHolidays = holidays.filter((h) => cell.dateStr! >= h.startsOn && cell.dateStr! <= h.endsOn);

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  aria-label={`${formatVnDate(cell.dateStr)}${
                    dayHolidays.length
                      ? ' · ' +
                        (dayHolidays
                          .filter((h) => !h.id.startsWith('official-'))
                          .map((h) => h.title)
                          .join(', ') || dayHolidays[0].title)
                      : ''
                  }`}
                  data-holiday={dayHolidays.length ? 'true' : undefined}
                  onClick={() => setSelectedDay(isSelected ? null : cell.dateStr)}
                  className={`min-h-20 gap-1.5 p-2 rounded-xl border text-left flex flex-col justify-between transition-colors ${
                    isSelected
                      ? 'border-[#D7193F] bg-[#FDF2F4]/60'
                      : dayHolidays.length
                        ? 'border-rose-200 bg-rose-50 text-rose-800'
                        : isToday
                          ? 'border-[#24334B] bg-[#F5F6FA]'
                          : 'border-[#E4E8F0] bg-white hover:bg-[#FAFBFD]'
                  }`}
                >
                  <span
                    className={`font-mono-num text-xs font-semibold ${
                      isToday ? 'text-[#D7193F]' : 'text-[#24334B]'
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                  {dayHolidays.length > 0 && (
                    <span
                      className="text-[10px] text-[#B91335] leading-snug w-full ssi-holiday"
                      title={dayHolidays.map((h) => h.title).join(', ')}
                    >
                      {dayHolidays
                        .filter((h) => !h.id.startsWith('official-'))
                        .map((h) => h.title)
                        .join(', ') || dayHolidays[0].title}
                    </span>
                  )}
                  {dayEvents.length > 0 && (
                    <div className="space-y-0.5 w-full">
                      <div className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#24334B] text-white truncate">
                        {dayEvents.length}
                        <span className="hidden sm:inline"> sự kiện</span>
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel className="col-span-5 p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#24334B]">
              {selectedDay
                ? `Sự kiện ngày ${formatVnDate(selectedDay)}`
                : `Danh sách sự kiện tháng ${month + 1}/${year}`}
            </h2>
            <p className="text-xs text-[#5B6B84] mt-0.5">
              Chọn một mục để đi thẳng tới hoạt động tương ứng trong khóa.
            </p>
          </div>

          {filteredEvents.length === 0 ? (
            <EmptyState
              title="Không có sự kiện nào"
              description="Không có hạn nộp bài tập, kiểm tra hoặc nhật ký KPI nào khớp với bộ lọc hiện tại."
              actionLabel={selectedCourseId !== 'all' || selectedDay ? 'Xóa bộ lọc' : undefined}
              onAction={() => {
                setSelectedCourseId('all');
                setSelectedDay(null);
              }}
            />
          ) : (
            <div className="divide-y divide-[#EEF1F6]">
              {(expanded ? filteredEvents : filteredEvents.slice(0, 5)).map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    if (ev.id.startsWith('registration:')) {
                      const panel = document.getElementById('training-registrations');
                      panel?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                      panel?.focus({ preventScroll: true });
                      return;
                    }
                    if (ev.type === 'Ngày nghỉ') {
                      const holiday = holidays.find((h) => ev.id === `holiday:${h.id}:${ev.date}`);
                      if (holiday) setSelectedHoliday(holiday);
                      return;
                    }
                    const entry = state.calendarEntries.find((e) => e.id === ev.id);
                    if (entry) setSelectedEntry(entry);
                    else
                      onOpenCourse(ev.courseId, ev.targetTab, 'targetItemId' in ev ? ev.targetItemId : undefined);
                  }}
                  className="w-full text-left py-3 first:pt-0 last:pb-0 hover:bg-[#FAFBFD] px-2 -mx-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-[#D7193F]">{ev.type}</span>
                    <span className="font-mono-num text-[#5B6B84]">
                      {formatVnDate(ev.date)} · {ev.timeLabel}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[#24334B]">{ev.title}</div>
                  <div className="text-xs text-[#5B6B84] mt-0.5">{ev.courseName}</div>
                </button>
              ))}
            </div>
          )}
          {filteredEvents.length > 5 && (
            <button
              className="mt-3 text-[#B91335] text-sm font-semibold p-2"
              aria-expanded={expanded}
              onClick={() => expand(!expanded)}
            >
              {expanded ? 'Thu gọn' : 'Xem thêm ' + (filteredEvents.length - 5) + ' sự kiện'}
            </button>
          )}
        </Panel>
      </div>
      {!!undated.length && (
        <Panel className="p-5">
          <h2 className="font-semibold">Ghi chú chưa đặt lịch</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
            {undated.map((e) => (
              <button
                key={e.id}
                className="border p-4 rounded-xl text-left break-words"
                onClick={() => setSelectedEntry(e)}
              >
                <span className="text-xs text-slate-600">
                  {e.pinned ? '📌 ' : ''}
                  {e.category} · {state.courses.find((c) => c.id === e.courseId)?.name || 'Riêng tư'}
                </span>
                <strong className="block">{e.title}</strong>
                <span className="text-sm text-slate-600">{e.completed ? 'Đã hoàn thành' : 'Chưa hoàn thành'}</span>
              </button>
            ))}
          </div>
        </Panel>
      )}
      <Modal open={holidayForm} onClose={() => setHolidayForm(false)} title="Thêm ngày nghỉ" maxWidth="max-w-lg">
        <div className="space-y-3">
          <p className="text-xs text-[#5B6B84]">
            Khoảng nghỉ do quản trị cấu hình sẽ hiện cho mọi tài khoản. Nhập lịch nghỉ đã được đơn vị chốt.
          </p>
          <label className="block text-xs">
            Tên ngày nghỉ
            <input
              aria-label="Tên ngày nghỉ"
              value={holidayTitle}
              onChange={(e) => setHolidayTitle(e.target.value)}
              className="w-full border rounded-lg p-2 mt-1"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs">
              Từ ngày
              <input
                aria-label="Ngày bắt đầu nghỉ"
                type="date"
                value={holidayStart}
                onChange={(e) => setHolidayStart(e.target.value)}
                className="w-full border rounded-lg p-2 mt-1"
              />
            </label>
            <label className="text-xs">
              Đến ngày
              <input
                aria-label="Ngày kết thúc nghỉ"
                type="date"
                min={holidayStart}
                value={holidayEnd}
                onChange={(e) => setHolidayEnd(e.target.value)}
                className="w-full border rounded-lg p-2 mt-1"
              />
            </label>
          </div>
          <label className="block text-xs">
            Ghi chú
            <textarea
              aria-label="Ghi chú ngày nghỉ"
              value={holidayNote}
              onChange={(e) => setHolidayNote(e.target.value)}
              rows={3}
              className="w-full border rounded-lg p-2 mt-1"
            />
          </label>
          <button
            type="button"
            disabled={
              saving || holidayTitle.trim().length < 2 || !holidayStart || !holidayEnd || holidayEnd < holidayStart
            }
            onClick={async () => {
              setSaving(true);
              const ok = await onRunMutation(
                () =>
                  apiClient.createHoliday({
                    title: holidayTitle.trim(),
                    startsOn: holidayStart,
                    endsOn: holidayEnd,
                    note: holidayNote.trim(),
                  }),
                'Đã lưu lịch ngày nghỉ.',
              );
              setSaving(false);
              if (ok) setHolidayForm(false);
            }}
            className="px-4 py-2 rounded-lg bg-[#D7193F] text-white text-sm disabled:opacity-50"
          >
            Lưu ngày nghỉ
          </button>
        </div>
      </Modal>
      <Modal
        open={Boolean(selectedHoliday)}
        onClose={() => setSelectedHoliday(null)}
        title={selectedHoliday?.title || 'Ngày nghỉ'}
        maxWidth="max-w-lg"
      >
        {selectedHoliday && (
          <div className="space-y-3 text-sm">
            <p>
              {formatVnDate(selectedHoliday.startsOn)} – {formatVnDate(selectedHoliday.endsOn)} · Cả ngày
            </p>
            <p className="whitespace-pre-wrap">{selectedHoliday.note}</p>
            {actor.role === 'admin' && !selectedHoliday.id.startsWith('official-') && (
              <button
                type="button"
                onClick={() =>
                  void onRunMutation(() => apiClient.deleteHoliday(selectedHoliday.id), 'Đã xóa lịch nghỉ.').then(
                    (ok) => {
                      if (ok) setSelectedHoliday(null);
                    },
                  )
                }
                className="border rounded-lg p-2 text-xs text-[#D7193F]"
              >
                Xóa ngày nghỉ
              </button>
            )}
          </div>
        )}
      </Modal>
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editId ? 'Chỉnh sửa ghi chú' : personal ? 'Thêm ghi chú cá nhân' : 'Thêm lịch học / hoạt động'}
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          {staff && !editId && (
            <label className="block text-xs">
              Phạm vi
              <select
                aria-label="Phạm vi lịch"
                value={entryVisibility}
                onChange={(e) => setEntryVisibility(e.target.value as 'course' | 'personal')}
                className="w-full border rounded-lg p-2 mt-1"
              >
                <option value="course">Công bố cho học viên trong khóa</option>
                <option value="personal">Ghi chú riêng của tôi</option>
              </select>
            </label>
          )}
          <label className="block text-xs">
            Khóa học
            <select
              aria-label="Khóa học của sự kiện"
              value={entryCourse}
              onChange={(e) => setEntryCourse(e.target.value)}
              className="w-full border rounded-lg p-2 mt-1"
            >
              {entryVisibility === 'personal' && <option value="">Không gắn khóa</option>}
              {enrolledCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {!personal && (
            <label className="block text-xs">
              Loại sự kiện
              <select
                aria-label="Loại sự kiện"
                value={entryKind}
                onChange={(e) => setEntryKind(e.target.value as CalendarEntryRow['kind'])}
                className="w-full border rounded-lg p-2 mt-1"
              >
                <option>Lịch học</option>
                <option>Hoạt động</option>
                <option>Ghi chú</option>
              </select>
            </label>
          )}
          <label className="block text-sm font-medium">
            {personal ? 'Tiêu đề ghi chú' : 'Tên sự kiện'} <span className="text-[#D7193F]">*</span>
            <input
              aria-label={personal ? 'Tiêu đề ghi chú' : 'Tên sự kiện'}
              required
              maxLength={160}
              value={entryTitle}
              placeholder={personal ? 'VD: Học livestream' : 'Tên sự kiện'}
              onChange={(e) => setEntryTitle(e.target.value)}
              className="w-full border rounded-lg p-2 mt-1"
            />
          </label>
          <label className="block text-sm">
            Nội dung
            <textarea
              aria-label={personal ? 'Nội dung ghi chú' : 'Nội dung sự kiện'}
              rows={3}
              maxLength={10000}
              placeholder="Nhập nội dung ghi chú…"
              value={entryContent}
              onChange={(e) => setEntryContent(e.target.value)}
              className="w-full border rounded-lg p-2 mt-1"
            />
          </label>
          {personal && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <select
                aria-label="Phân loại ghi chú"
                className="border p-2 rounded-lg"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {['Ghi chú', 'Lịch học', 'Bài tập', 'Lịch thi'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <label>
                <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> Ghim
              </label>
              <label>
                <input type="checkbox" checked={completed} onChange={(e) => setCompleted(e.target.checked)} /> Đã
                hoàn thành
              </label>
              <label className="w-full">
                <input type="checkbox" checked={scheduled} onChange={(e) => setScheduled(e.target.checked)} /> Đặt
                lịch cho ghi chú
              </label>
            </div>
          )}
          {(!personal || scheduled) && (
            <>
              {personal ? (
                <div className="flex gap-3 text-sm">
                  <label className="min-w-0 flex-1">
                    Ngày
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setEntryDate(e.target.value + 'T' + time)}
                      className="block mt-1 min-w-0 w-full rounded-lg p-2 border"
                    />
                  </label>
                  <label className="min-w-0 flex-1">
                    Giờ
                    <input
                      type="time"
                      value={time}
                      onChange={(e) => setEntryDate(date + 'T' + e.target.value)}
                      className="block mt-1 min-w-0 w-full rounded-lg p-2 border"
                    />
                  </label>
                </div>
              ) : (
                <label className="block text-sm">
                  Ngày giờ (Việt Nam)
                  <input
                    type="datetime-local"
                    aria-label="Ngày giờ sự kiện"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="block mt-1 w-full rounded-lg p-2 border"
                  />
                </label>
              )}
              <label className="block text-sm">
                Địa điểm hoặc liên kết (không bắt buộc)
                <input
                  aria-label="Địa điểm hoặc liên kết"
                  value={entryLocation}
                  onChange={(e) => setEntryLocation(e.target.value)}
                  placeholder="Nhập địa điểm hoặc URL…"
                  maxLength={500}
                  className="w-full border rounded-lg p-2 mt-1"
                />
              </label>
              {personal && (
                <label className="block text-sm">
                  Nhắc khi đang mở SSI Training
                  <select
                    className="block w-full border p-2 rounded-lg mt-1"
                    value={remind}
                    onChange={(e) => setRemind(Number(e.target.value))}
                  >
                    <option value={0}>Không nhắc</option>
                    {[5, 15, 30, 60].map((n) => (
                      <option key={n} value={n}>
                        Trước {n} phút
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          {personal && (
            <p className="flex items-center gap-2 text-xs text-slate-600">
              <Lock size={14} />
              Chỉ bạn có thể xem ghi chú này.
            </p>
          )}
          <div className="flex justify-end gap-3 text-sm">
            <button disabled={saving} className="rounded-lg px-4 border" onClick={() => setFormOpen(false)}>
              Hủy
            </button>
            <button
              disabled={
                saving ||
                entryTitle.trim().length < 2 ||
                ((!personal || scheduled) &&
                  (!date || !time || !Number.isFinite(Date.parse(entryDate + ':00+07:00')))) ||
                (!personal && !entryCourse)
              }
              className="bg-[#D7193F] text-white px-4 py-2 rounded-lg disabled:bg-slate-500"
              onClick={async () => {
                setSaving(true);
                const hasTime = !personal || scheduled;
                const ok = await onRunMutation(
                  () =>
                    apiClient.saveNote(editId, {
                      courseId: entryCourse || null,
                      visibility: entryVisibility,
                      kind: personal ? 'Ghi chú' : entryKind,
                      title: entryTitle.trim(),
                      content: entryContent.trim(),
                      location: hasTime ? entryLocation.trim() : '',
                      startsAt: hasTime ? new Date(entryDate + ':00+07:00').toISOString() : null,
                      pinned,
                      completed,
                      category,
                      remindMinutes: remind || null,
                    }),
                  personal ? 'Đã lưu ghi chú.' : 'Đã lưu sự kiện vào lịch.',
                );
                setSaving(false);
                if (ok) {
                  setFormOpen(false);
                  setSelectedDay(null);
                  setSelectedCourseId(entryCourse || 'all');
                  if (hasTime) {
                    if (
                      date.slice(0, 7) !== monthKey ||
                      selectedDay ||
                      selectedCourseId !== (entryCourse || 'all')
                    )
                      setSavedMonth(date.slice(0, 7));
                    setYear(Number(date.slice(0, 4)));
                    setMonth(Number(date.slice(5, 7)) - 1);
                    expand(true);
                  }
                }
              }}
            >
              {personal ? 'Lưu ghi chú' : 'Lưu sự kiện'}
            </button>
          </div>
        </div>
      </Modal>
      <Modal
        open={!!selectedEntry}
        onClose={() => setSelectedEntry(null)}
        title={selectedEntry?.visibility === 'personal' ? 'Ghi chú cá nhân' : 'Chi tiết sự kiện'}
        maxWidth="max-w-lg"
      >
        {selectedEntry &&
          (() => {
            const e = selectedEntry,
              isNote = e.visibility === 'personal',
              vn = getVnNow(new Date(e.startsAt));
            const course = state.courses.find((c) => c.id === e.courseId);
            let href = '';
            try {
              const url = new URL(e.location);
              if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) href = url.href;
            } catch {}
            return (
              <div className="space-y-4 text-sm break-words">
                <div className="flex gap-2 items-center flex-wrap">
                  {course && (
                    <span className="bg-indigo-50 text-indigo-800 px-3 py-1 rounded-full">{course.name}</span>
                  )}
                  {isNote && (
                    <span>
                      {e.category} · {e.completed ? 'Đã hoàn thành' : 'Chưa hoàn thành'}
                    </span>
                  )}
                  {e.pinned && <Pin size={16} />}
                </div>
                <h2 className="text-2xl font-semibold">{e.title}</h2>
                {e.scheduled !== false && (
                  <p className="flex gap-2 items-center">
                    <Clock size={16} />
                    {formatVnDate(vn.date)} · {vn.time}
                  </p>
                )}
                {e.location && (
                  <div className="flex gap-2 items-center">
                    <MapPin className="shrink-0" size={16} />
                    {href ? (
                      <a
                        className="break-all underline text-indigo-800"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {e.location}
                      </a>
                    ) : (
                      e.location
                    )}
                  </div>
                )}
                <div className="bg-slate-50 p-4 rounded-xl whitespace-pre-wrap">
                  <strong className="block mb-2">Nội dung</strong>
                  <p>{e.content || 'Chưa có nội dung.'}</p>
                </div>
                {isNote && (
                  <p className="flex items-center gap-2 text-slate-600 text-xs">
                    <Lock size={14} />
                    Ghi chú riêng tư{e.remindMinutes ? ' · Nhắc trước ' + e.remindMinutes + ' phút' : ''}
                  </p>
                )}
                {(e.ownerId === actor.id || (!isNote && staff)) && (
                  <div className="flex justify-between flex-wrap gap-2">
                    <button
                      className="px-3 py-2 border rounded-lg text-[#B91335]"
                      onClick={async () => {
                        if (!window.confirm(isNote ? 'Xóa ghi chú này?' : 'Xóa sự kiện này?')) return;
                        if (
                          await onRunMutation(
                            () => apiClient.deleteCalendarEntry(e.id),
                            isNote ? 'Đã xóa ghi chú.' : 'Đã xóa sự kiện.',
                          )
                        )
                          setSelectedEntry(null);
                      }}
                    >
                      {isNote ? 'Xóa ghi chú' : 'Xóa sự kiện'}
                    </button>
                    {isNote && (
                      <button
                        className="flex gap-2 items-center px-3 py-2 rounded-lg bg-[#D7193F] text-white"
                        onClick={() => editNote(e)}
                      >
                        <Pencil size={15} />
                        Chỉnh sửa ghi chú
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
      </Modal>
    </div>
  );
};
