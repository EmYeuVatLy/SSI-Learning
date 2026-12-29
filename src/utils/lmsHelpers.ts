import { isoWeekMonday } from '../../shared/internship-policy';
import { parseBulkEnrollmentTokens } from '../../shared/csv';
import { evaluateCourseGrades, type CourseGradeSummary } from '../../shared/grading';
import { canViewPrivateNotes, canViewUserDirectoryOrPii } from '../../shared/rbac';
import {
  computeLateMinutes,
  DEFAULT_SHIFT_CONFIG,
  formatVnDateLabel,
  getVnNow,
  validateClockVerificationInput,
} from '../../shared/time';
import type {
  CalendarEvent,
  Course,
  LmsStoreState,
  UserProfile,
} from '../types/lms';

const WEEKDAYS_VN = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

export function getVietnamNowParts(now: Date = new Date()): {
  date: string;
  time: string;
  weekday: string;
  full: string;
} {
  const vn = getVnNow(now);
  return {
    date: vn.date,
    time: vn.time,
    weekday: WEEKDAYS_VN[vn.dayOfWeek] ?? 'Hôm nay',
    full: `${vn.date} ${vn.time}`,
  };
}

export function formatVnDate(yyyyMmDd?: string | null): string {
  if (!yyyyMmDd) return '—';
  const clean = yyyyMmDd.slice(0, 10);
  return formatVnDateLabel(clean);
}

export function formatReportWeek(code: string) {
  try {
    const start = isoWeekMonday(code);
    const end = new Date(Date.parse(start) + 6 * 86400000).toISOString();
    return formatVnDate(start) + ' – ' + formatVnDate(end);
  } catch {
    return code || 'Chưa xác định';
  }
}

export function formatVnDateTime(isoOrString?: string | null): string {
  if (!isoOrString) return '—';
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(isoOrString)) {
    return `${formatVnDateLabel(isoOrString.slice(0, 10))} ${isoOrString.slice(11, 16)}`;
  }
  const d = new Date(isoOrString);
  if (Number.isNaN(d.getTime())) return isoOrString;
  const vn = getVnNow(d);
  return `${formatVnDateLabel(vn.date)} ${vn.time}`;
}

export function calculateLateMinutes(
  clockInTime?: string | null,
  lateThreshold: string = DEFAULT_SHIFT_CONFIG.lateThreshold
): number {
  if (!clockInTime) return 0;
  try {
    return computeLateMinutes(clockInTime, lateThreshold);
  } catch {
    return 0;
  }
}

export function validateVietnamAttendanceTimes(params: {
  date: string;
  clockIn?: string | null;
  clockOut?: string | null;
  requireClockIn?: boolean;
  requireClockOut?: boolean;
}): string | null {
  const res = validateClockVerificationInput({
    workDate: params.date,
    checkInStatus: params.requireClockIn ? 'Đã xác nhận' : 'Chờ duyệt',
    checkOutStatus: params.requireClockOut ? 'Đã xác nhận' : 'Chờ duyệt',
    verifiedIn: params.clockIn,
    verifiedOut: params.clockOut,
  });
  return res.ok ? null : res.error;
}

export function canViewPrivateProfile(actor: UserProfile): boolean {
  return canViewPrivateNotes(actor.role);
}

export function canApproveCohort(actor: UserProfile, cohortId: string): boolean {
  if (actor.role === 'admin') return true;
  if (actor.role === 'mentor') return (actor.assignedCohortIds || []).includes(cohortId);
  return false;
}

export function getVisibleUsersForActor(state: LmsStoreState, actor: UserProfile): UserProfile[] {
  if (!canViewUserDirectoryOrPii(actor.role)) {
    return [];
  }
  const learners = state.users.filter((u) => u.role === 'learner');
  if (actor.role === 'admin') return learners;
  const assigned = new Set(actor.assignedCohortIds || []);
  return learners.filter((u) => assigned.has(u.cohortId)||(u.cohortIds||[]).some(id=>assigned.has(id)));
}

export function computeCourseProgress(course: Course, learnerId: string): number {
  return courseCompletion(course, learnerId).percent;
}

export function courseCompletion(course: Course, learnerId: string) {
  const total = course.materials.length + course.assignments.length + course.quizzes.length;
  let completed = 0;
  for (const m of course.materials) {
    if (m.completedByLearnerIds.includes(learnerId)) completed += 1;
  }
  for (const a of course.assignments) {
    if (a.submissions.some((s) => s.learnerId === learnerId && s.status !== 'Nháp')) completed += 1;
  }
  for (const q of course.quizzes) {
    if (q.attempts.some((at) => at.learnerId === learnerId && at.status !== 'Đang làm')) completed += 1;
  }
  return { completed, total, percent: total ? Math.round(completed / total * 100) : 0 };
}

export interface ComputedCourseGradeView {
  courseId: string;
  courseCode: string;
  courseName: string;
  passScore: number;
  totalWeight: number;
  gradedVisibleWeight: number;
  provisionalAverage: number | null;
  provisionalLabel: string;
  hasHiddenComponents: boolean;
  rows: Array<{
    id: string;
    title: string;
    kind: 'Bài tập' | 'Kiểm tra' | 'Bổ sung điểm';
    weight: number;
    maxScore: number;
    passThreshold: number;
    score: number | null;
    isHidden: boolean;
    status: string;
    feedback?: string | null;
  }>;
}

export function computeLearnerResults(state: LmsStoreState, learnerId: string) {
  const enrolledCourses = state.courses.filter((c) => c.enrolledUserIds.includes(learnerId));
  let hasHiddenComponents = false;

  const courseSummaries: ComputedCourseGradeView[] = enrolledCourses.map((course) => {
    const serverSummary: CourseGradeSummary | undefined = state.gradeSummariesByCourse?.[course.id];

    const evalSummary: CourseGradeSummary =
      serverSummary ??
      evaluateCourseGrades({
        courseId: course.id,
        coursePassScore: course.passScore,
        viewerRole: 'learner',
        components: [
          ...course.assignments.map((a) => {
            const sub = a.submissions.find((s) => s.learnerId === learnerId);
            return {
              id: a.id,
              title: a.title,
              type: 'assignment' as const,
              maxScore: a.maxScore,
              passThreshold: a.passThreshold,
              weight: a.weight,
              score: sub?.score ?? null,
              isHiddenScore: a.isHiddenScore,
              feedback: sub?.feedback,
            };
          }),
          ...course.quizzes.map((q) => {
            const best = q.attempts
              .filter((at) => at.learnerId === learnerId && at.status !== 'Đang làm')
              .sort((x, y) => Number(y.score ?? -1) - Number(x.score ?? -1))[0];
            return {
              id: q.id,
              title: q.title,
              type: 'quiz' as const,
              maxScore: q.maxScore,
              passThreshold: q.passThreshold,
              weight: q.weight,
              score: best?.score ?? null,
              isHiddenScore: q.isHiddenScore,
              feedback: best?.feedback,
            };
          }),
          ...state.gradeItems
            .filter((gi) => gi.courseId === course.id && gi.itemType === 'manual')
            .map((gi) => {
              const gr = state.manualGrades.find(
                (g) => g.gradeItemId === gi.id && g.learnerId === learnerId
              );
              return {
                id: gi.id,
                title: gi.title,
                type: 'manual' as const,
                maxScore: gi.maxScore,
                passThreshold: gi.passThreshold,
                weight: gi.weight,
                score: gr?.score ?? null,
                isHiddenScore: gi.isHidden,
                feedback: gr?.feedback,
              };
            }),
        ],
      });

    if (evalSummary.hasHiddenComponents) hasHiddenComponents = true;

    return {
      courseId: course.id,
      courseCode: course.code,
      courseName: course.name,
      passScore: course.passScore,
      totalWeight: evalSummary.totalConfiguredWeight,
      gradedVisibleWeight: evalSummary.gradedVisibleWeight,
      provisionalAverage: evalSummary.visibleWeightedPercent,
      provisionalLabel: evalSummary.provisionalLabel,
      hasHiddenComponents: evalSummary.hasHiddenComponents,
      rows: evalSummary.components.map((comp) => ({
        id: comp.id,
        title: comp.title,
        kind:
          comp.type === 'assignment'
            ? 'Bài tập'
            : comp.type === 'quiz'
              ? 'Kiểm tra'
              : 'Bổ sung điểm',
        weight: comp.weight,
        maxScore: comp.maxScore,
        passThreshold: comp.passThreshold,
        score: comp.score,
        isHidden: comp.isHidden,
        status: comp.statusLabel,
        feedback: comp.feedback,
      })),
    };
  });

  const gradedCourseAvgs = courseSummaries
    .map((cs) => cs.provisionalAverage)
    .filter((v): v is number => v !== null);
  const provisionalAverage =
    gradedCourseAvgs.length > 0
      ? Math.round(gradedCourseAvgs.reduce((a, b) => a + b, 0) / gradedCourseAvgs.length)
      : null;

  const totalMaterials = enrolledCourses.reduce((sum, c) => sum + c.materials.length, 0);
  const completedMaterials = enrolledCourses.reduce(
    (sum, c) =>
      sum + c.materials.filter((m) => m.completedByLearnerIds.includes(learnerId)).length,
    0
  );

  // Training sessions attendance (separate from daily shift clock-in)
  const enrolledCourseIds = new Set(enrolledCourses.map((c) => c.id));
  const courseSessions = state.trainingSessions.filter((s) => enrolledCourseIds.has(s.courseId));
  const attendedSessions = courseSessions.filter((s) => {
    const att = state.sessionAttendance.find(
      (sa) => sa.sessionId === s.id && sa.learnerId === learnerId
    );
    return att && (att.status === 'Có mặt' || att.status === 'Đi muộn' || att.status === 'Học bù');
  }).length;

  const kpiItems = state.weeklyJournals.filter((j) => j.learnerId === learnerId);
  const approvedKpis = kpiItems.filter((k) => k.status === 'Đã duyệt' && k.kpiPublished).sort((a,b) => b.periodCode.localeCompare(a.periodCode) || b.dueAt.localeCompare(a.dueAt));
  const latestApproved = approvedKpis[0];

  const myAttendance = state.attendance.filter((a) => a.userId === learnerId && !a.archived);
  const verifiedDays = myAttendance.filter(
    (a) => a.checkInStatus === 'Đã xác nhận' && a.checkOutStatus === 'Đã xác nhận'
  ).length;
  const onTimeDays = myAttendance.filter((a) => a.checkInStatus === 'Đã xác nhận' && a.checkOutStatus === 'Đã xác nhận' && a.conclusion === 'Đúng giờ').length;
  const lateDays = myAttendance.filter((a) => a.checkInStatus === 'Đã xác nhận' && a.checkOutStatus === 'Đã xác nhận' && a.conclusion === 'Trễ').length;
  const totalLateMinutes = myAttendance.reduce((acc, a) => acc + (a.lateMinutes || 0), 0);
  const pendingDays = myAttendance.filter(
    (a) => a.checkInStatus === 'Chờ duyệt' || a.checkOutStatus === 'Chờ duyệt'
  ).length;

  return {
    provisionalAverage,
    gradedCoursesCount: gradedCourseAvgs.length,
    coursesWithComponentsCount: courseSummaries.filter((cs) => cs.rows.length > 0).length,
    hasHiddenComponents,
    courseSummaries,
    trainingParticipation: {
      totalMaterials,
      completedMaterials,
      percent: totalMaterials > 0 ? Math.round((completedMaterials / totalMaterials) * 100) : 0,
      totalSessions: courseSessions.length,
      attendedSessions,
    },
    kpiResult: {
      approvedCount: approvedKpis.length,
      pendingCount: kpiItems.filter((k) => k.status === 'Đã gửi' || k.status === 'Chờ duyệt').length,
      publishedRangeLabel: latestApproved
        ? latestApproved.overallPercent !== null
          ? `${latestApproved.overallPercent}% (${latestApproved.classification})`
          : latestApproved.classification
        : null,
      items: kpiItems,
    },
    attendanceResult: {
      verifiedDays,
      onTimeDays,
      lateDays,
      totalLateMinutes,
      pendingDays,
    },
  };
}

export function deriveCalendarEvents(state: LmsStoreState, learnerId: string, staffView = false): CalendarEvent[] {
  // Staff receive only the courses and journals authorized by the workspace API.
  const enrolledCourses = state.courses.filter((c) => staffView || c.enrolledUserIds.includes(learnerId));
  const events: CalendarEvent[] = [];

  for (const c of enrolledCourses) {
    for (const a of c.assignments) {
      const dateStr = a.dueDate.slice(0, 10);
      events.push({
        id: `cal-a-${a.id}`,
        courseId: c.id,
        courseName: c.name,
        title: a.title,
        date: dateStr,
        timeLabel: a.dueDate.slice(11, 16) || '23:59',
        type: 'Bài tập',
        targetTab: 'training',
        targetItemId: a.id,
      });
    }
    for (const q of c.quizzes) {
      const dateStr = q.dueDate.slice(0, 10);
      events.push({
        id: `cal-q-${q.id}`,
        courseId: c.id,
        courseName: c.name,
        title: q.title,
        date: dateStr,
        timeLabel: q.dueDate.slice(11, 16) || '23:59',
        type: 'Kiểm tra',
        targetTab: 'exam',
        targetItemId: q.id,
      });
    }
    const sessions = state.trainingSessions.filter((s) => s.courseId === c.id);
    for (const s of sessions) {
      const vn = getVnNow(new Date(s.scheduledStart));
      events.push({
        id: `cal-s-${s.id}`,
        courseId: c.id,
        courseName: c.name,
        title: s.title,
        date: vn.date,
        timeLabel: vn.time,
        type: 'Buổi đào tạo',
        targetTab: 'training',
        targetItemId: s.id,
      });
    }
  }

  for (const j of state.weeklyJournals) {
    if (!staffView && j.learnerId !== learnerId) continue;
    const c = enrolledCourses.find((x) => x.id === j.courseId);
    if (!c) continue;
    const vn = getVnNow(new Date(j.dueAt));
    events.push({
      id: `cal-j-${j.id}`,
      courseId: c.id,
      courseName: c.name,
      title: `Nhật ký KPI · ${j.periodLabel}${staffView ? ` · ${state.users.find(u => u.id === j.learnerId)?.name || 'Học viên'}` : ''}`,
      date: vn.date,
      timeLabel: vn.time,
      type: 'Nhật ký KPI',
      targetTab: 'journal_kpi',
      targetItemId: j.id,
    });
  }

  return events.sort((a, b) => `${a.date} ${a.timeLabel}`.localeCompare(`${b.date} ${b.timeLabel}`));
}

export interface PendingDeadlineItem extends CalendarEvent {
  isOverdue: boolean;
  statusLabel: string;
}

export function deriveLearnerPendingDeadlines(state: LmsStoreState, learnerId: string) {
  const nowFull = `${state.serverVnNow.date} ${state.serverVnNow.time}`;
  const events = deriveCalendarEvents(state, learnerId);
  const pending: PendingDeadlineItem[] = [];

  for (const ev of events) {
    const course = state.courses.find((c) => c.id === ev.courseId);
    if (!course) continue;
    let statusLabel = 'Chưa hoàn thành';
    let completed = false;

    if (ev.type === 'Bài tập' && ev.targetItemId) {
      const asg = course.assignments.find((a) => a.id === ev.targetItemId);
      const sub = asg?.submissions.find((s) => s.learnerId === learnerId);
      if (sub && sub.status !== 'Nháp' && sub.status !== 'Yêu cầu nộp lại') {
        completed = true;
      } else {
        statusLabel = sub?.status || 'Chưa nộp';
      }
    } else if (ev.type === 'Kiểm tra' && ev.targetItemId) {
      const qz = course.quizzes.find((q) => q.id === ev.targetItemId);
      const att = qz?.attempts.find((at) => at.learnerId === learnerId && at.status !== 'Đang làm');
      if (att) {
        completed = true;
      } else {
        statusLabel = qz?.attempts.some((at) => at.learnerId === learnerId && at.status === 'Đang làm')
          ? 'Đang làm'
          : 'Chưa làm';
      }
    } else if (ev.type === 'Nhật ký KPI' && ev.targetItemId) {
      const j = state.weeklyJournals.find((x) => x.id === ev.targetItemId);
      if (j && (j.status === 'Đã duyệt' || j.status === 'Đã gửi')) {
        completed = true;
      } else {
        statusLabel = j?.status || 'Nháp';
      }
    } else {
      continue;
    }

    if (completed) continue;
    const dueFull = `${ev.date} ${ev.timeLabel}`;
    pending.push({
      ...ev,
      isOverdue: dueFull < nowFull,
      statusLabel,
    });
  }

  return {
    overdue: pending.filter((p) => p.isOverdue),
    upcoming: pending.filter((p) => !p.isOverdue),
  };
}

export interface BulkImportValidationLine {
  lineNumber: number;
  raw: string;
  identifier: string;
  matchedUser?: UserProfile;
  error?: string;
}

export function validateBulkEnrollmentInput(
  raw: string,
  targetCourse: Course,
  allUsers: UserProfile[]
): BulkImportValidationLine[] {
  const parsed = parseBulkEnrollmentTokens(raw);
  const rawLines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  return rawLines.map((line, idx) => {
    const lineNum = idx + 1;
    const invalidHit = parsed.invalidEntries.find((inv) => inv.line === lineNum);
    if (invalidHit) {
      return {
        lineNumber: lineNum,
        raw: line,
        identifier: line,
        error: invalidHit.reason,
      };
    }

    const token = line.split(/[,\t;]/)[0]?.trim().toLowerCase() ?? '';
    const matched = allUsers.find(
      (u) =>
        u.username.toLowerCase() === token ||
        u.code.toLowerCase() === token ||
        u.email.toLowerCase() === token
    );

    if (!matched) {
      return {
        lineNumber: lineNum,
        raw: line,
        identifier: token,
        error: 'Không tìm thấy trong danh bạ nhân sự.',
      };
    }
    if (matched.role !== 'learner') {
      return {
        lineNumber: lineNum,
        raw: line,
        identifier: token,
        matchedUser: matched,
        error: `Tài khoản có vai trò "${matched.roleLabel}", không phải Thực tập sinh.`,
      };
    }
    if (matched.accountStatus === 'locked') {
      return {
        lineNumber: lineNum,
        raw: line,
        identifier: token,
        matchedUser: matched,
        error: 'Tài khoản đang bị khóa.',
      };
    }
    if (targetCourse.enrolledUserIds.includes(matched.id)) {
      return {
        lineNumber: lineNum,
        raw: line,
        identifier: token,
        matchedUser: matched,
        error: 'Đã ghi danh trong khóa học này.',
      };
    }

    return {
      lineNumber: lineNum,
      raw: line,
      identifier: token,
      matchedUser: matched,
    };
  });
}
