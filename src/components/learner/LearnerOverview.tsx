import { workInfo } from '../../utils/activity';
import { inboxState } from '../common/InboxActions';
import React, { useMemo } from 'react';
import { ArrowRight, Bell, BookOpen, CalendarClock, CheckCircle2, Clock } from 'lucide-react';
import {
  AppNotification,
  CourseTabKey,
  LearnerNavKey,
  LmsStoreState,
  UserProfile,
} from '../../types/lms';
import {
  courseCompletion,
  computeLearnerResults,
  deriveLearnerPendingDeadlines,
  formatVnDate,
  formatVnDateTime,
  getVietnamNowParts,
} from '../../utils/lmsHelpers';
import { EmptyState, Panel, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';

interface LearnerOverviewProps {
  onOpenNotification: (notice: AppNotification) => void;
  state: LmsStoreState;
  actor: UserProfile;
  onOpenCourse: (courseId: string, tab?: CourseTabKey, itemId?: string) => void;
  onNavigate: (nav: LearnerNavKey) => void;
}

export const LearnerOverview: React.FC<LearnerOverviewProps> = ({
  state,
  actor,
  onOpenNotification,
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
  const progress = enrolledCourses.map(course => courseCompletion(course, actor.id));
  const primaryProgress = progress[0];
  const avgProgress = progress.length
    ? Math.round(progress.reduce((sum, item) => sum + item.percent, 0) / progress.length) : 0;

  const learnerNotifications = useMemo(
    () => state.notifications.filter((n) => n.targetSpace === 'learner' && inboxState(state, 'notification', n.id) === 'active').slice(0, 4),
    [state.notifications, state.inboxStates]
  );


  const next = state.trainingSessions.filter(session => enrolledCourses.some(c => c.id === session.courseId) &&
    Date.parse(session.scheduledStart) >= Date.parse(state.serverVnNow.isoUtc))
    .sort((a,b) => Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart));
  const shift = todayRecord?.selfClockOut
    ? `Đã chấm công (${todayRecord.selfClockIn || '—'} – ${todayRecord.selfClockOut})`
    : todayRecord ? `Đang trong ca · ${todayRecord.selfClockIn || todayRecord.verifiedClockIn || '—'}` : 'Ngoài ca làm việc';
  const tasks = [...overdue, ...upcoming].map(task => {
    const course = enrolledCourses.find(c => c.id === task.courseId);
    const kind = task.type === 'Kiểm tra' ? 'quiz' : task.type === 'Bài tập' ? 'assignment' : 'journal';
    const info = course && workInfo(state, actor, course, kind, task.targetItemId || '');
    return info ? { ...task, statusLabel: info.status } : task;
  });
  return (
    <div className="v4-page-stack">
      <header className="v4-page-head">
        <div><h1>Tổng quan</h1><p>{vnNow.weekday}, {formatVnDate(serverToday)}</p></div>
        <button className="v4-btn" onClick={() => onNavigate('performance')}><ArrowRight size={17}/> Xem hiệu suất</button>
      </header>
      <Panel className="v4-hero">
        <div><h2>Xin chào, {actor.name}</h2><p>{actor.cohortName || 'Chưa gắn đợt'}</p>
          <div className="v4-hero-meta"><span><Clock size={17}/>{shift}</span><span><CalendarClock size={17}/>{next[0] ? `Buổi học tiếp theo: ${formatVnDateTime(next[0].scheduledStart)}` : 'Chưa có buổi học sắp tới'}</span></div>
        </div>
        <div className="v4-actions"><button className="v4-btn" onClick={() => onNavigate('attendance')}><Clock size={17}/> Chấm công</button>
          {primaryCourse && <button className="v4-btn primary" onClick={() => onOpenCourse(primaryCourse.id, 'training')}><BookOpen size={17}/> Tiếp tục học</button>}
        </div>
      </Panel>
      <div className="v4-grid-three">
        <Panel className="v4-metric"><div><span>Tiến độ trung bình các khóa</span><i><BookOpen size={17}/></i></div><strong>{avgProgress}<small>%</small></strong>
          <p>{enrolledCourses.length} khóa đang tham gia</p><progress aria-label="Tiến độ trung bình các khóa" max={100} value={avgProgress}/></Panel>
        <Panel className="v4-metric"><div><span>Điểm học tập tạm tính</span><i><CheckCircle2 size={17}/></i></div><strong>{results.provisionalAverage ?? '—'}<small> / 100</small></strong>
          <p>{results.hasHiddenComponents ? 'Có đầu điểm chưa công bố' : 'Điểm đã công bố'}</p>
          <button className="v4-link" onClick={() => onNavigate('results')}>Xem kết quả <ArrowRight size={14}/></button></Panel>
        <Panel className="v4-metric"><div><span>Chuyên cần đã xác nhận</span><i><Clock size={17}/></i></div><strong>{results.attendanceResult.verifiedDays}<small> ngày</small></strong>
          <StatusTag label={`${results.attendanceResult.pendingDays} chờ duyệt`} tone="warning"/>
          <p>{results.attendanceResult.onTimeDays} đúng giờ · {results.attendanceResult.lateDays} trễ</p></Panel>
      </div>
      <div className="v4-grid-main">
        <Panel className="v4-card">
          <div className="v4-card-head"><h2>Tiếp tục học</h2><button className="v4-link" onClick={() => onNavigate('courses')}>Tất cả khóa học</button></div>
          {!primaryCourse ? <EmptyState title="Chưa có khóa học được ghi danh" description="Liên hệ Mentor hoặc bộ phận đào tạo."/> :
            <div className="v4-course-feature"><div className="v4-course-mark">{primaryCourse.code.match(/\d+/)?.[0]?.slice(-2) || 'SSI'}</div>
              <div className="v4-feature-body"><StatusTag label={primaryProgress.percent >= 100 ? 'Hoàn thành' : 'Đang học'} tone="navy"/>
                <h2>{primaryCourse.name}</h2><p>{primaryCourse.mentorName} · {primaryCourse.cohortName}</p>
                {primaryProgress.total > 0 && <progress aria-label="Tiến độ toàn khóa" max={100} value={primaryProgress.percent}/>}
                <div className="v4-feature-foot"><span>{primaryProgress.total ? primaryProgress.completed+'/'+primaryProgress.total+' nội dung · '+primaryProgress.percent+'%' : 'Chưa có nội dung'}</span>
                  <button className="v4-btn primary" onClick={() => onOpenCourse(primaryCourse.id)}><BookOpen size={17}/> Vào học</button></div>
              </div>
            </div>}
        </Panel>
        <Panel className="v4-card">
          <div className="v4-card-head"><h2>Lịch sắp tới</h2><button className="v4-link" onClick={() => onNavigate('calendar')}>Lịch học</button></div>
          {next.slice(0,3).map(n => <button className="v4-list-row" key={n.id} onClick={() => onNavigate('calendar')}><i><CalendarClock size={18}/></i><span><strong>{n.title}</strong><small>{formatVnDateTime(n.scheduledStart)}</small></span><ArrowRight size={16}/></button>)}
          {!next.length && <p className="v4-muted">Chưa có lịch học sắp tới.</p>}
        </Panel>
      </div>
      <div className="v4-grid-main">
        <Panel className="v4-card">
          <div className="v4-card-head"><h2>Nhiệm vụ của tôi</h2><StatusTag label={`${tasks.length} mục`} tone="neutral"/></div>
          {tasks.slice(0,9).map((ev) => <button className="v4-list-row" key={ev.id} onClick={() => onOpenCourse(ev.courseId,ev.targetTab,ev.targetItemId)}>
            <i><ClipboardIcon/></i><span><strong>{ev.title}</strong><small>{ev.courseName} · {formatVnDate(ev.date)} · {ev.timeLabel}</small></span><StatusTag label={ev.statusLabel} tone={mapWorkflowTone(ev.statusLabel)}/></button>)}
          {!tasks.length && <p className="v4-muted">Không có nhiệm vụ quá hạn hoặc sắp đến hạn.</p>}
        </Panel>
        <Panel className="v4-card">
          <div className="v4-card-head"><h2>Thông báo gần đây</h2></div>
          {!learnerNotifications.length && <p className="v4-muted">Không có thông báo mới.</p>}
          {learnerNotifications.map(n => <button type="button" onClick={() => onOpenNotification(n)} className="v4-list-row" key={n.id}><i><Bell size={18}/></i><span><strong>{n.title}</strong><small>{n.detail}</small><small>{n.createdAt}</small></span>{!n.read && <StatusTag label="Mới" tone="navy"/>}</button>)}
        </Panel>
      </div>
    </div>
  );
};
function ClipboardIcon(){return <CheckCircle2 size={18}/>;}
