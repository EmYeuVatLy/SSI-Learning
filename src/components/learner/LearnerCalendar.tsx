import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, ListFilter } from 'lucide-react';
import { CourseTabKey, LmsStoreState, UserProfile } from '../../types/lms';
import { deriveCalendarEvents, formatVnDate } from '../../utils/lmsHelpers';
import { EmptyState, Panel } from '../common/UiPrimitives';

interface LearnerCalendarProps {
  state: LmsStoreState;
  actor: UserProfile;
  onOpenCourse: (courseId: string, tab?: CourseTabKey, itemId?: string) => void;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export const LearnerCalendar: React.FC<LearnerCalendarProps> = ({
  state,
  actor,
  onOpenCourse,
}) => {
  const serverToday = state.serverVnNow.date;
  const initYear = Number(serverToday.slice(0, 4)) || new Date().getFullYear();
  const initMonth = (Number(serverToday.slice(5, 7)) || new Date().getMonth() + 1) - 1;

  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [year, setYear] = useState<number>(initYear);
  const [month, setMonth] = useState<number>(initMonth);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const enrolledCourses = useMemo(
    () => state.courses.filter((c) => c.enrolledUserIds.includes(actor.id)),
    [state.courses, actor.id]
  );

  const allEvents = useMemo(() => deriveCalendarEvents(state, actor.id), [state, actor.id]);

  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;

  const filteredEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      if (selectedCourseId !== 'all' && ev.courseId !== selectedCourseId) return false;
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
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
            Lịch học &amp; Hạn nộp
          </h1>
          <p className="text-sm text-[#5B6B84] mt-1">
            Bấm trực tiếp vào sự kiện để mở đúng bài tập, bài kiểm tra, buổi đào tạo hoặc nhật ký KPI.
          </p>
        </div>

        <div className="flex items-center gap-3">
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

      <div className="grid grid-cols-12 gap-6 items-start">
        <Panel className="col-span-7 p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-[#D7193F]" />
              <h2 className="text-base font-semibold text-[#24334B]">
                Tháng {month + 1}/{year}
              </h2>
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
                  (selectedCourseId === 'all' || ev.courseId === selectedCourseId)
              );
              const isSelected = selectedDay === cell.dateStr;
              const isToday = cell.dateStr === serverToday;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDay(isSelected ? null : cell.dateStr)}
                  className={`h-20 p-2 rounded-xl border text-left flex flex-col justify-between transition-colors ${
                    isSelected
                      ? 'border-[#D7193F] bg-[#FDF2F4]/60'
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
                  {dayEvents.length > 0 && (
                    <div className="space-y-0.5 w-full">
                      <div className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#24334B] text-white truncate">
                        {dayEvents.length} sự kiện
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
              {filteredEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onOpenCourse(ev.courseId, ev.targetTab, ev.targetItemId)}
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
        </Panel>
      </div>
    </div>
  );
};
