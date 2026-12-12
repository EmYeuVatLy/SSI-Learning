import React, { useMemo } from 'react';
import { ArrowRight, Bell, BookOpen, CalendarClock, CheckCircle2, Clock } from 'lucide-react';
import {
  CourseTabKey,
  LearnerNavKey,
  LmsStoreState,
  UserProfile,
} from '../../types/lms';
import {
  computeCourseProgress,
  computeLearnerResults,
  deriveLearnerPendingDeadlines,
  formatVnDate,
  getVietnamNowParts,
} from '../../utils/lmsHelpers';
import { CourseArtworkBanner } from '../common/BrandArtwork';
import { EmptyState, Panel, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';

interface LearnerOverviewProps {
  state: LmsStoreState;
  actor: UserProfile;
  onOpenCourse: (courseId: string, tab?: CourseTabKey, itemId?: string) => void;
  onNavigate: (nav: LearnerNavKey) => void;
}

export const LearnerOverview: React.FC<LearnerOverviewProps> = ({
  state,
  actor,
  onOpenCourse,
  onNavigate,
}) => {
  const enrolledCourses = useMemo(
    () => state.courses.filter((c) => c.enrolledUserIds.includes(actor.id)),
    [state.courses, actor.id]
  );

  const results = useMemo(() => computeLearnerResults(state, actor.id), [state, actor.id]);
  const { overdue, upcoming } = useMemo(
    () => deriveLearnerPendingDeadlines(state, actor.id),
    [state, actor.id]
  );
  const vnNow = getVietnamNowParts();
  const serverToday = state.serverVnNow.date || vnNow.date;

  const todayRecord = useMemo(
    () => state.attendance.find((a) => a.userId === actor.id && a.date === serverToday && !a.archived),
    [state.attendance, actor.id, serverToday]
  );

  const primaryCourse = enrolledCourses[0];
  const avgProgress =
    enrolledCourses.length > 0
      ? Math.round(
          enrolledCourses.reduce((acc, c) => acc + computeCourseProgress(c, actor.id), 0) /
            enrolledCourses.length
        )
      : 0;

  const learnerNotifications = useMemo(
    () => state.notifications.filter((n) => n.targetSpace === 'learner').slice(0, 4),
    [state.notifications]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5B6B84]">
            Chào {actor.name} · {actor.cohortName || 'Chưa gán đợt'} · Hôm nay {vnNow.weekday}, {formatVnDate(serverToday)} (Giờ VN)
          </p>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B] mt-1">
            Trang học tập của bạn
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="px-4 py-2.5 rounded-xl border border-[#E4E8F0] bg-white text-sm font-medium text-[#24334B] hover:bg-[#F5F6FA] inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Clock className="w-4 h-4 text-[#5B6B84]" />
            {todayRecord
              ? todayRecord.selfClockOut
                ? `Đã chấm công (${todayRecord.selfClockIn || '—'} – ${todayRecord.selfClockOut})`
                : `Đang trong ca (${todayRecord.selfClockIn || todayRecord.verifiedClockIn || '—'})`
              : 'Chấm công hôm nay'}
          </button>

          {primaryCourse && (
            <button
              type="button"
              onClick={() => onOpenCourse(primaryCourse.id, 'training')}
              className="px-5 py-2.5 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] transition-colors inline-flex items-center gap-2 whitespace-nowrap shadow-sm"
            >
              <span>Tiếp tục học</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Compact 3-Metric Strip */}
      <div className="grid grid-cols-3 gap-5">
        <Panel className="p-5">
          <div className="text-xs font-medium text-[#5B6B84]">Tiến độ học liệu trung bình</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono-num text-[#24334B]">{avgProgress}%</span>
            <span className="text-xs text-[#5B6B84]">
              {enrolledCourses.length} khóa đang tham gia
            </span>
          </div>
          <div className="mt-3 h-2 w-full rounded-full bg-[#EEF1F6] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#D7193F] transition-all"
              style={{ width: `${avgProgress}%` }}
            />
          </div>
        </Panel>

        <Panel className="p-5">
          <div className="text-xs font-medium text-[#5B6B84]">Kết quả học tập tạm tính</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono-num text-[#24334B]">
              {results.provisionalAverage !== null ? `${results.provisionalAverage}/100` : 'Chưa có'}
            </span>
            <span className="text-xs text-[#5B6B84]">
              {results.hasHiddenComponents ? 'Có đầu điểm đang ẩn' : 'Đã công bố'}
            </span>
          </div>
          <p className="mt-2.5 text-xs text-[#5B6B84]">
            Tách riêng với KPI ({results.kpiResult.approvedCount} tuần đã duyệt) và ngày công xác nhận.
          </p>
        </Panel>

        <Panel className="p-5">
          <div className="text-xs font-medium text-[#5B6B84]">Chuyên cần đã xác nhận</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono-num text-[#24334B]">
              {results.attendanceResult.verifiedDays} ngày
            </span>
            <span className="text-xs text-[#5B6B84]">
              {results.attendanceResult.pendingDays} chờ duyệt
            </span>
          </div>
          <p className="mt-2.5 text-xs text-[#5B6B84]">
            Đúng giờ: {results.attendanceResult.onTimeDays} · Trễ: {results.attendanceResult.lateDays} ngày
          </p>
        </Panel>
      </div>

      {/* Main 2-column split */}
      <div className="grid grid-cols-12 gap-6 items-start">
        <div className="col-span-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#24334B]">Khóa học &amp; thực tập đang học</h2>
            <button
              type="button"
              onClick={() => onNavigate('courses')}
              className="text-xs font-semibold text-[#D7193F] hover:underline"
            >
              Xem tất cả khóa học
            </button>
          </div>

          {enrolledCourses.length === 0 ? (
            <EmptyState
              title="Chưa có khóa học được ghi danh"
              description="Bạn hiện chưa nằm trong danh sách khóa học nào. Vui lòng liên hệ Mentor hoặc bộ phận Đào tạo chi nhánh."
            />
          ) : (
            <div className="grid grid-cols-2 gap-4">
              {enrolledCourses.map((course) => {
                const progress = computeCourseProgress(course, actor.id);
                return (
                  <Panel
                    key={course.id}
                    className="overflow-hidden flex flex-col justify-between hover:border-[#C9D2E3] transition-colors"
                  >
                    <div>
                      <CourseArtworkBanner variant={course.artworkVariant} code={course.code} />
                      <div className="p-4">
                        <div className="flex items-center gap-1.5 text-xs text-[#5B6B84] mb-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-[#D7193F] shrink-0" />
                          <span className="truncate">{course.cohortName}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenCourse(course.id)}
                          className="text-left text-[15px] font-semibold text-[#24334B] hover:text-[#D7193F] transition-colors line-clamp-2"
                        >
                          {course.name}
                        </button>
                        <p className="text-xs text-[#5B6B84] mt-1.5 line-clamp-2">
                          Mentor: {course.mentorName} · {course.materials.length} học liệu ·{' '}
                          {course.assignments.length + course.quizzes.length} bài tập/kiểm tra
                        </p>
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-2 border-t border-[#F0F3F8] flex items-center justify-between gap-3">
                      <div className="flex-1">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-[#5B6B84]">Tiến độ</span>
                          <span className="font-mono-num font-semibold text-[#24334B]">
                            {progress}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#EEF1F6] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#D7193F]"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenCourse(course.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#24334B] text-white text-xs font-medium hover:bg-[#192436] whitespace-nowrap shrink-0"
                      >
                        Vào học
                      </button>
                    </div>
                  </Panel>
                );
              })}
            </div>
          )}
        </div>

        <div className="col-span-4 space-y-5">
          <Panel className="p-5">
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#D7193F]" />
                <h2 className="text-[15px] font-semibold text-[#24334B]">
                  Quá hạn &amp; Sắp đến hạn
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-xs font-medium text-[#D7193F] hover:underline"
              >
                Lịch học
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[#B42318] mb-2">
                  <span>Quá hạn</span>
                  <span className="font-mono-num">{overdue.length}</span>
                </div>
                {overdue.length === 0 ? (
                  <p className="text-xs text-[#5B6B84] py-1.5">Không có việc quá hạn.</p>
                ) : (
                  <div className="divide-y divide-[#EEF1F6]">
                    {overdue.slice(0, 4).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => onOpenCourse(ev.courseId, ev.targetTab, ev.targetItemId)}
                        className="w-full text-left py-2 first:pt-0 last:pb-0 hover:bg-[#FAFBFD] rounded-lg px-1.5 -mx-1.5 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-medium text-[#B42318]">{ev.type}</span>
                          <span className="font-mono-num font-semibold text-[#B42318]">
                            {formatVnDate(ev.date)} · {ev.timeLabel}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <span className="text-xs font-semibold text-[#24334B] line-clamp-1">
                            {ev.title}
                          </span>
                          <StatusTag label={ev.statusLabel} tone={mapWorkflowTone(ev.statusLabel)} />
                        </div>
                        <div className="text-[11px] text-[#5B6B84] truncate">{ev.courseName}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#EEF1F6]">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[#24334B] mb-2">
                  <span>Sắp đến hạn</span>
                  <span className="font-mono-num">{upcoming.length}</span>
                </div>
                {upcoming.length === 0 ? (
                  <p className="text-xs text-[#5B6B84] py-1.5">Không có việc sắp đến hạn.</p>
                ) : (
                  <div className="divide-y divide-[#EEF1F6]">
                    {upcoming.slice(0, 5).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => onOpenCourse(ev.courseId, ev.targetTab, ev.targetItemId)}
                        className="w-full text-left py-2 first:pt-0 last:pb-0 hover:bg-[#FAFBFD] rounded-lg px-1.5 -mx-1.5 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#5B6B84]">
                          <span className="font-medium text-[#D7193F]">{ev.type}</span>
                          <span className="font-mono-num">
                            {formatVnDate(ev.date)} · {ev.timeLabel}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <span className="text-xs font-semibold text-[#24334B] line-clamp-1">
                            {ev.title}
                          </span>
                          <StatusTag label={ev.statusLabel} tone={mapWorkflowTone(ev.statusLabel)} />
                        </div>
                        <div className="text-[11px] text-[#5B6B84] truncate">{ev.courseName}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Panel>

          <Panel className="p-5">
            <div className="flex items-center gap-2 mb-3">
              <Bell className="w-4 h-4 text-[#24334B]" />
              <h2 className="text-[15px] font-semibold text-[#24334B]">Thông báo gần đây</h2>
            </div>

            {learnerNotifications.length === 0 ? (
              <div className="text-xs text-[#5B6B84] py-3 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Không có thông báo mới.
              </div>
            ) : (
              <div className="space-y-3">
                {learnerNotifications.map((noti) => (
                  <div
                    key={noti.id}
                    className="pb-3 border-b border-[#EEF1F6] last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#24334B]">{noti.title}</span>
                      {!noti.read && <StatusTag label="Mới" tone={mapWorkflowTone('Mở lại')} />}
                    </div>
                    <p className="text-xs text-[#5B6B84] mt-1">{noti.detail}</p>
                    <div className="text-[11px] font-mono-num text-[#7A889E] mt-1">
                      {noti.createdAt}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
};
