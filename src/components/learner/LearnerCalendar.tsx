import React, { useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ListFilter,
} from "lucide-react";
import {
  CalendarEntryRow,
  CourseTabKey,
  LmsStoreState,
  UserProfile,
} from "../../types/lms";
import { apiClient } from "../../services/apiClient";
import { getVnNow } from "../../../shared/time";
import {isScheduledWorkday} from '../../../shared/work-schedule';
import { deriveCalendarEvents, formatVnDate } from "../../utils/lmsHelpers";
import { EmptyState, Modal, Panel } from "../common/UiPrimitives";

interface LearnerCalendarProps {
  state: LmsStoreState;
  actor: UserProfile;
  onOpenCourse: (courseId: string, tab?: CourseTabKey, itemId?: string) => void;
  onRunMutation: (
    fn: () => Promise<unknown>,
    message?: string,
  ) => Promise<boolean>;
}

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

export const LearnerCalendar: React.FC<LearnerCalendarProps> = ({
  state,
  actor,
  onOpenCourse,
  onRunMutation,
}) => {
  const serverToday = state.serverVnNow.date;
  const myCohort=state.cohorts.find(c=>c.id===actor.cohortId);
  const workPeriodStart=myCohort&&myCohort.startDate>actor.joinDate?myCohort.startDate:actor.joinDate;
  const workPeriodEnd=actor.endDate&&myCohort?([actor.endDate,myCohort.endDate].sort()[0]):actor.endDate||myCohort?.endDate;
  const initYear = Number(serverToday.slice(0, 4)) || new Date().getFullYear();
  const initMonth =
    (Number(serverToday.slice(5, 7)) || new Date().getMonth() + 1) - 1;

  const [selectedCourseId, setSelectedCourseId] = useState<string>("all");
  const [year, setYear] = useState<number>(initYear);
  const [month, setMonth] = useState<number>(initMonth);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [holidayForm, setHolidayForm] = useState(false),
    [holidayTitle, setHolidayTitle] = useState(""),
    [holidayStart, setHolidayStart] = useState(serverToday),
    [holidayEnd, setHolidayEnd] = useState(serverToday),
    [holidayNote, setHolidayNote] = useState("");
  const [selectedHoliday, setSelectedHoliday] = useState<
    LmsStoreState["calendarHolidays"][number] | null
  >(null);
  const holidays = useMemo(
    () => [
      ...(state.calendarHolidays || []),
      ...Array.from({ length: 3 }, (_, i) => {
        const y = year + i - 1;
        return {
          id: `newyear-${y}`,
          title: "Tết dương lịch",
          startsOn: `${y}-01-01`,
          endsOn: `${y}-01-01`,
          note: "Ngày 1 tháng 1 hằng năm.",
        };
      }),
    ],
    [state.calendarHolidays, year],
  );
  const staff = actor.role === "admin" || actor.role === "mentor";
  const [formOpen, setFormOpen] = useState(false),
    [entryTitle, setEntryTitle] = useState(""),
    [entryContent, setEntryContent] = useState(""),
    [entryLocation, setEntryLocation] = useState("");
  const [entryCourse, setEntryCourse] = useState(""),
    [entryDate, setEntryDate] = useState(`${serverToday}T09:00`);
  const [entryKind, setEntryKind] =
      useState<CalendarEntryRow["kind"]>("Ghi chú"),
    [entryVisibility, setEntryVisibility] = useState<"personal" | "course">(
      staff ? "course" : "personal",
    );
  const [selectedEntry, setSelectedEntry] = useState<CalendarEntryRow | null>(
      null,
    ),
    [saving, setSaving] = useState(false);

  const enrolledCourses = useMemo(
    () =>
      state.courses.filter(
        (c) => staff || c.enrolledUserIds.includes(actor.id),
      ),
    [state.courses, actor.id, staff],
  );

  const allEvents = useMemo(
    () =>
      [
        ...holidays.flatMap((h) => {
          const result = [];
          for (
            let d = Date.parse(h.startsOn);
            d <= Date.parse(h.endsOn);
            d += 86400000
          )
            result.push({
              id: `holiday:${h.id}:${new Date(d).toISOString().slice(0, 10)}`,
              courseId: "",
              courseName: "Ngày nghỉ",
              title: h.title,
              date: new Date(d).toISOString().slice(0, 10),
              timeLabel: "Cả ngày",
              type: "Ngày nghỉ",
              targetTab: "overview" as const,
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
        ...state.calendarEntries.map((e) => {
          const vn = getVnNow(new Date(e.startsAt));
          return {
            id: e.id,
            courseId: e.courseId || "",
            courseName:
              e.visibility === "personal"
                ? "Ghi chú riêng của bạn"
                : state.courses.find((c) => c.id === e.courseId)?.name || "",
            title: e.title,
            date: vn.date,
            timeLabel: vn.time,
            type: e.kind,
            targetTab: "overview" as const,
          };
        }),
      ].sort((a, b) =>
        (a.date + a.timeLabel).localeCompare(b.date + b.timeLabel),
      ),
    [state, actor.id, staff, enrolledCourses, holidays],
  );

  const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;

  const filteredEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      if (
        selectedCourseId !== "all" &&
        ev.courseId !== selectedCourseId &&
        ev.type !== "Ngày nghỉ"
      )
        return false;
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
    for (let i = 0; i < startOffset; i++)
      cells.push({ dateStr: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        dateStr: `${monthKey}-${String(d).padStart(2, "0")}`,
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
            Bấm trực tiếp vào sự kiện để mở đúng bài tập, bài kiểm tra, buổi đào
            tạo hoặc nhật ký KPI.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {actor.role === "admin" && (
            <button
              type="button"
              onClick={() => {
                setHolidayStart(selectedDay || serverToday);
                setHolidayEnd(selectedDay || serverToday);
                setHolidayTitle("");
                setHolidayNote("");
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
              setEntryCourse(
                selectedCourseId === "all"
                  ? enrolledCourses[0]?.id || ""
                  : selectedCourseId,
              );
              setEntryDate(`${selectedDay || serverToday}T09:00`);
              setEntryTitle("");
              setEntryContent("");
              setEntryLocation("");
              setFormOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm"
          >
            {staff ? "Thêm lịch / hoạt động" : "Thêm ghi chú cá nhân"}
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
                return (
                  <div
                    key={`empty-${idx}`}
                    className="h-20 rounded-xl bg-[#FAFBFD]"
                  />
                );
              }
              const dayEvents = allEvents.filter(
                (ev) =>
                  ev.date === cell.dateStr &&
                  (selectedCourseId === "all" ||
                    ev.courseId === selectedCourseId ||
                    ev.type === "Ngày nghỉ"),
              );
              const isSelected = selectedDay === cell.dateStr;
              const isToday = cell.dateStr === serverToday;
              const dayHolidays = holidays.filter(
                (h) => cell.dateStr! >= h.startsOn && cell.dateStr! <= h.endsOn,
              );

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  aria-label={`${formatVnDate(cell.dateStr)}${dayHolidays.length ? " · " + dayHolidays.map((h) => h.title).join(", ") : ""}`}
                  data-holiday={dayHolidays.length ? "true" : undefined}
                  onClick={() =>
                    setSelectedDay(isSelected ? null : cell.dateStr)
                  }
                  className={`h-20 p-2 rounded-xl border text-left flex flex-col justify-between transition-colors ${
                    isSelected
                      ? "border-[#D7193F] bg-[#FDF2F4]/60"
                      : dayHolidays.length
                        ? "border-rose-200 bg-rose-50 text-rose-800"
                        : isToday
                          ? "border-[#24334B] bg-[#F5F6FA]"
                          : "border-[#E4E8F0] bg-white hover:bg-[#FAFBFD]"
                  }`}
                >
                  <span
                    className={`font-mono-num text-xs font-semibold ${
                      isToday ? "text-[#D7193F]" : "text-[#24334B]"
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                  {actor.role==='learner'&&cell.dateStr>=workPeriodStart&&(!workPeriodEnd||cell.dateStr<=workPeriodEnd)&&<span className="text-[10px] text-[#5B6B84]">{isScheduledWorkday(state.workSchedules||[],actor.id,actor.cohortId,cell.dateStr,state.calendarHolidays,state.workExceptions)?'Đi làm':'Nghỉ theo lịch'}</span>}
                  {dayHolidays.length > 0 && (
                    <span
                      className="text-[10px] text-[#D7193F] truncate w-full"
                      title={dayHolidays.map((h) => h.title).join(", ")}
                    >
                      {dayHolidays[0].title}
                    </span>
                  )}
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
              actionLabel={
                selectedCourseId !== "all" || selectedDay
                  ? "Xóa bộ lọc"
                  : undefined
              }
              onAction={() => {
                setSelectedCourseId("all");
                setSelectedDay(null);
              }}
            />
          ) : (
            <div className="divide-y divide-[#EEF1F6]">
              {filteredEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    if (ev.type === "Ngày nghỉ") {
                      const holiday = holidays.find(
                        (h) => ev.id === `holiday:${h.id}:${ev.date}`,
                      );
                      if (holiday) setSelectedHoliday(holiday);
                      return;
                    }
                    const entry = state.calendarEntries.find(
                      (e) => e.id === ev.id,
                    );
                    if (entry) setSelectedEntry(entry);
                    else
                      onOpenCourse(
                        ev.courseId,
                        ev.targetTab,
                        "targetItemId" in ev ? ev.targetItemId : undefined,
                      );
                  }}
                  className="w-full text-left py-3 first:pt-0 last:pb-0 hover:bg-[#FAFBFD] px-2 -mx-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-[#D7193F]">
                      {ev.type}
                    </span>
                    <span className="font-mono-num text-[#5B6B84]">
                      {formatVnDate(ev.date)} · {ev.timeLabel}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[#24334B]">
                    {ev.title}
                  </div>
                  <div className="text-xs text-[#5B6B84] mt-0.5">
                    {ev.courseName}
                  </div>
                </button>
              ))}
            </div>
          )}
        </Panel>
      </div>
      <Modal
        open={holidayForm}
        onClose={() => setHolidayForm(false)}
        title="Thêm ngày nghỉ"
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          <p className="text-xs text-[#5B6B84]">
            Khoảng nghỉ do quản trị cấu hình sẽ hiện cho mọi tài khoản. Nhập
            lịch nghỉ đã được đơn vị chốt.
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
              saving ||
              holidayTitle.trim().length < 2 ||
              !holidayStart ||
              !holidayEnd ||
              holidayEnd < holidayStart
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
                "Đã lưu lịch ngày nghỉ.",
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
        title={selectedHoliday?.title || "Ngày nghỉ"}
        maxWidth="max-w-lg"
      >
        {selectedHoliday && (
          <div className="space-y-3 text-sm">
            <p>
              {formatVnDate(selectedHoliday.startsOn)} –{" "}
              {formatVnDate(selectedHoliday.endsOn)} · Cả ngày
            </p>
            <p className="whitespace-pre-wrap">{selectedHoliday.note}</p>
            {actor.role === "admin" &&
              !selectedHoliday.id.startsWith("newyear-") && (
                <button
                  type="button"
                  onClick={() =>
                    void onRunMutation(
                      () => apiClient.deleteHoliday(selectedHoliday.id),
                      "Đã xóa lịch nghỉ.",
                    ).then((ok) => {
                      if (ok) setSelectedHoliday(null);
                    })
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
        title={staff ? "Thêm lịch học / hoạt động" : "Thêm ghi chú cá nhân"}
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          {staff && (
            <label className="block text-xs">
              Phạm vi
              <select
                aria-label="Phạm vi lịch"
                value={entryVisibility}
                onChange={(e) =>
                  setEntryVisibility(e.target.value as "course" | "personal")
                }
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
              {entryVisibility === "personal" && (
                <option value="">Không gắn khóa</option>
              )}
              {enrolledCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {staff && (
            <label className="block text-xs">
              Loại sự kiện
              <select
                aria-label="Loại sự kiện"
                value={entryKind}
                onChange={(e) =>
                  setEntryKind(e.target.value as CalendarEntryRow["kind"])
                }
                className="w-full border rounded-lg p-2 mt-1"
              >
                <option>Lịch học</option>
                <option>Hoạt động</option>
                <option>Ghi chú</option>
              </select>
            </label>
          )}
          <label className="block text-xs">
            Tên sự kiện
            <input
              aria-label="Tên sự kiện"
              value={entryTitle}
              onChange={(e) => setEntryTitle(e.target.value)}
              className="w-full border rounded-lg p-2 mt-1"
            />
          </label>
          <label className="block text-xs">
            Ngày giờ (Việt Nam)
            <input
              aria-label="Ngày giờ sự kiện"
              type="datetime-local"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="w-full border rounded-lg p-2 mt-1"
            />
          </label>
          <label className="block text-xs">
            Nội dung / ghi chú
            <textarea
              aria-label="Nội dung sự kiện"
              value={entryContent}
              onChange={(e) => setEntryContent(e.target.value)}
              rows={3}
              className="w-full border rounded-lg p-2 mt-1"
            />
          </label>
          <label className="block text-xs">
            Địa điểm / liên kết
            <input
              aria-label="Địa điểm sự kiện"
              value={entryLocation}
              onChange={(e) => setEntryLocation(e.target.value)}
              className="w-full border rounded-lg p-2 mt-1"
            />
          </label>
          <button
            type="button"
            disabled={
              saving ||
              entryTitle.trim().length < 2 ||
              !entryDate ||
              (entryVisibility === "course" && !entryCourse)
            }
            onClick={async () => {
              setSaving(true);
              const ok = await onRunMutation(
                () =>
                  apiClient.createCalendarEntry({
                    courseId: entryCourse || null,
                    visibility: entryVisibility,
                    kind: staff ? entryKind : "Ghi chú",
                    title: entryTitle.trim(),
                    content: entryContent.trim(),
                    startsAt: new Date(`${entryDate}:00+07:00`).toISOString(),
                    location: entryLocation.trim(),
                  }),
                "Đã lưu sự kiện vào lịch.",
              );
              setSaving(false);
              if (ok) setFormOpen(false);
            }}
            className="px-4 py-2 rounded-lg bg-[#D7193F] text-white text-sm disabled:opacity-50"
          >
            Lưu sự kiện
          </button>
        </div>
      </Modal>
      <Modal
        open={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        title={selectedEntry?.title || "Sự kiện"}
        maxWidth="max-w-lg"
      >
        {selectedEntry && (
          <div className="space-y-3 text-sm">
            <p>
              {getVnNow(new Date(selectedEntry.startsAt)).date}{" "}
              {getVnNow(new Date(selectedEntry.startsAt)).time} (giờ Việt Nam)
            </p>
            <p className="whitespace-pre-wrap">{selectedEntry.content}</p>
            <p>{selectedEntry.location}</p>
            <p className="text-xs text-[#5B6B84]">
              {selectedEntry.visibility === "personal"
                ? "Ghi chú cá nhân, chỉ bạn nhìn thấy."
                : "Sự kiện công bố cho khóa học."}
            </p>
            {(selectedEntry.ownerId === actor.id ||
              (staff && selectedEntry.visibility === "course")) && (
              <button
                type="button"
                onClick={() =>
                  void onRunMutation(
                    () => apiClient.deleteCalendarEntry(selectedEntry.id),
                    "Đã xóa sự kiện.",
                  ).then((ok) => {
                    if (ok) setSelectedEntry(null);
                  })
                }
                className="px-3 py-2 border rounded-lg text-[#D7193F] text-xs"
              >
                Xóa sự kiện
              </button>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
