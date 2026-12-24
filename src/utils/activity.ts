import { getVnNow } from '../../shared/time';
import type { AppNotification, Course, LmsStoreState, UserProfile } from '../types/lms';
import { formatVnDate, formatVnDateTime } from './lmsHelpers';

export function visibleCourses(state: LmsStoreState, actor: UserProfile) {
  return state.courses.filter(c => actor.role === 'admin' ||
    (actor.role === 'mentor' ? actor.assignedCohortIds?.includes(c.cohortId)
      : actor.role === 'learner' && c.enrolledUserIds.includes(actor.id)));
}

// Both search and the inbox use the same Vietnam time and submission state.
export function workInfo(state: LmsStoreState, actor: UserProfile, course: Course, kind: string, id: string) {
  const staff = actor.role !== 'learner';
  const assignment = kind === 'assignment' ? course.assignments.find(a => a.id === id) : undefined;
  const quiz = kind === 'quiz' ? course.quizzes.find(q => q.id === id) : undefined;
  const journal = kind === 'journal' ? state.weeklyJournals.find(j => j.id === id && j.courseId === course.id &&
    (staff || j.learnerId === actor.id)) : undefined;
  if (!assignment && !quiz && !journal) return;
  const due = journal ? formatVnDateTime(journal.dueAt) : formatVnDateTime(quiz?.dueAt || assignment?.dueDate);
  const now = state.serverVnNow;
  const limit = journal?.dueAt || quiz?.dueAt || (assignment?.dueDate ? assignment.dueDate.replace(' ', 'T') + ':00+07:00' : '');
  const left = Date.parse(limit) - Date.parse(now.isoUtc);
  const name = journal ? 'Nhật ký KPI · ' + journal.periodLabel : (assignment || quiz)!.title;
  const openTime = quiz?.opensAt && Date.parse(quiz.opensAt) > Date.parse(now.isoUtc) ? formatVnDateTime(quiz.opensAt) : '';
  const rows = assignment?.submissions || quiz?.attempts || [];
  const submitted = rows.filter(r => ['Đã nộp', 'Hết giờ tự chốt', 'Đã chấm'].includes(r.status));
  const label = journal ? 'Nhật ký' : quiz ? 'Bài kiểm tra' : 'Bài tập';
  let status: string;
  let action = false;
  if (staff) {
    const pending = submitted.filter(r => r.status !== 'Đã chấm').length;
    status = journal ? journal.status : pending ? pending + ' bài chờ chấm' : submitted.length ? 'Đã chấm' : 'Chưa có bài nộp';
    action = journal ? ['Chờ duyệt','Đã gửi'].includes(journal.status) : pending > 0;
  } else if (journal ? ['Đã duyệt','Đã gửi','Chờ duyệt'].includes(journal.status) : submitted.some(r => r.learnerId === actor.id)) {
    status = 'Đã hoàn thành';
  } else if (course.status !== 'Đang mở') {
    status = course.status === 'Nháp' ? 'Chưa mở' : 'Đã đóng';
  } else if (openTime) {
    status = 'Chưa mở';
  } else if (left <= 0) {
    status = 'Quá hạn';
    action = Boolean(assignment?.allowLate);
  } else {
    status = left <= 86400000 ? 'Sắp đến hạn' : 'Cần hoàn thành';
    action = true;
  }
  const learner = journal && staff ? state.users.find(u => u.id === journal.learnerId)?.name : '';
  const details = [course.code, name, learner, openTime && 'Mở ' + openTime, due !== '—' && 'Hạn ' + due].filter(Boolean).join(' · ');
  return { label, status, action, details, due, openTime };
}

export function resolveNotices(state: LmsStoreState, actor: UserProfile): AppNotification[] {
  const courses = visibleCourses(state, actor);
  const staff = actor.role !== 'learner';
  return state.notifications.map((n): AppNotification => {
    const [event, kind, id] = (n.eventKey || '').split(':');
    if (event === 'due' || event === 'review') {
      const course = kind === 'journal' ? courses.find(c => c.id === state.weeklyJournals.find(j => j.id === id)?.courseId)
        : courses.find(c => (kind === 'quiz' ? c.quizzes : c.assignments).some(x => x.id === id));
      const info = course && workInfo(state, actor, course, kind, id);
      if (!course || !info) return { ...n, requiresAction: false };
      return { ...n, title: info.label + ' · ' + info.status, detail: info.details, requiresAction: info.action,
        target: { kind: 'course', id: course.id, tab: kind === 'journal' ? 'journal_kpi' : kind === 'quiz' ? 'exam' : 'training', item: id } };
    }
    if (event === 'session' || event === 'training-registration') {
      const s = state.trainingSessions.find(x => x.id === kind);
      if (!s) return { ...n, requiresAction: false };
      const now = Date.parse(state.serverVnNow.isoUtc);
      const upcoming = Date.parse(s.scheduledStart) > now;
      const signup = event === 'training-registration' && upcoming && s.registrationOpen &&
        (!s.registrationClosesAt || Date.parse(s.registrationClosesAt) > now) &&
        !state.trainingRegistrations?.some(r => r.sessionId === s.id && r.learnerId === actor.id);
      return { ...n, title: signup ? 'Đăng ký buổi đào tạo' : upcoming ? 'Buổi đào tạo sắp tới' :
        Date.parse(s.scheduledEnd) > now ? 'Buổi đào tạo đang diễn ra' : 'Buổi đào tạo đã kết thúc',
        detail: s.title + ' · ' + formatVnDateTime(s.scheduledStart), requiresAction: Boolean(signup),
        target: !s.registrationEnabled && courses.some(c => c.id === s.courseId)
          ? { kind:'course', id:s.courseId, tab:'training', item:s.id }
          : { kind: 'calendar', date: getVnNow(new Date(s.scheduledStart)).date } };
    }
    if (['attendance','clock-in','clock-out'].includes(event)) {
      const r = state.attendance.find(a => a.id === kind && (staff || a.userId === actor.id));
      if (!r || r.archived) return { ...n, requiresAction: false };
      const pending = r.adjustmentRequest?.status === 'Chờ xử lý' ||
        (event !== 'clock-out' && r.checkInStatus === 'Chờ duyệt') || (event !== 'clock-in' && r.checkOutStatus === 'Chờ duyệt');
      return { ...n, title: staff && pending ? 'Yêu cầu xác nhận chấm công' : 'Kết quả chấm công',
        detail: [staff && r.userName, formatVnDate(r.date), 'Giờ vào ' + r.checkInStatus.toLowerCase(), 'giờ ra ' + r.checkOutStatus.toLowerCase()].filter(Boolean).join(' · '),
        requiresAction: staff && pending, target: {kind:'attendance', id:r.id} };
    }
    if (event === 'work-schedule' || event === 'work-exception') {
      const request = (event === 'work-schedule' ? state.workSchedules : state.workExceptions).find(x => x.id === kind);
      const pending = request?.status === 'pending';
      return { ...n, requiresAction: staff && pending,
        title: staff && request && !pending ? n.title.replace(/chờ duyệt/i, 'đã xử lý') : n.title };
    }
    return n;
  });
}
