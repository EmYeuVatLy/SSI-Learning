import { Award, BookOpen, CalendarDays, Check, ChevronRight, Clock, FileText, NotebookText, ListChecks, MessageSquare, ShieldCheck, UserRound, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ChecklistItemRow, Course, CourseAssignment, CourseQuiz, CourseTabKey, MentoringMeetingRow, MentoringTaskRow, TrainingSessionRow, WeeklyJournalRow } from '../../types/lms';
import { formatVnDateTime, courseCompletion } from '../../utils/lmsHelpers';
import { buildLearnerPath, navigateToUrl } from '../../utils/router';
import { remainingSeconds, serverNow } from '../../services/serverClock';
import { mapWorkflowTone, type SemanticTone } from '../common/UiPrimitives';
import './CourseSummary.css';

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const when = (date: string) => formatVnDateTime(date).replace(' ', ' · ');

export function CourseBadge({ label, tone = 'info' }: { label: string; tone?: SemanticTone | 'info' }) {
  return <span className="lc-badge" data-tone={tone}>{label}</span>;
}

function Meter({ value, label }: { value: number; label: string }) {
  return <progress className="lc-progress" aria-label={label} max={100} value={value}/>;
}

export function ChecklistMeter({ approved, total, label = 'đã duyệt' }: { approved: number; total: number; label?: string }) {
  if (!total) return null;
  const percent = Math.min(100, Math.round(approved / total * 100));
  return <div className="lc-check-meter">
    <div className="lc-between"><strong>{approved}/{total} {label}</strong><span>{percent}%</span></div>
    <Meter value={percent} label="Tiến độ checklist"/>
  </div>;
}

type OpenQuiz = (quiz: CourseQuiz, attemptId?: string) => void;

export function QuizFacts({quiz}: {quiz: CourseQuiz}) {
  return <>
    {quiz.description && <p>{quiz.description}</p>}
    <div className="lc-facts">
      <span><ListChecks/><b>{quiz.questions.length}</b> câu</span>
      <span><Clock/><b>{quiz.durationMinutes}</b> phút</span>
      <span><Award/>Ngưỡng <b>{quiz.passThreshold}/{quiz.maxScore}</b></span>
      <span><ShieldCheck/>Toàn màn hình</span>
    </div>
    <div className="lc-dates">
      {quiz.opensAt && <span><CalendarDays/>Mở bài <b>{when(quiz.opensAt)}</b></span>}
      <span><CalendarDays/>Đóng bài <b>{quiz.dueAt ? when(quiz.dueAt) : 'Không giới hạn'}</b></span>
    </div>
  </>;
}

export function QuizSummary({ quiz, learner, open }: { quiz: CourseQuiz; learner: string; open: OpenQuiz }) {
  const attempts = quiz.attempts.filter(a => a.learnerId === learner).sort((a,b) => a.attemptNumber - b.attemptNumber);
  const current = attempts.find(a => a.status === 'Đang làm');
  const available = Math.max(0, quiz.maxAttempts - attempts.length);
  const closed = quiz.dueAt && remainingSeconds(quiz.dueAt) <= 0;
  const scheduled = quiz.opensAt && remainingSeconds(quiz.opensAt) > 0;
  const label = current ? 'Đang làm' : closed ? 'Đã đóng' : !available ? 'Hết lượt' : scheduled ? 'Chưa mở' : 'Còn ' + available + ' lượt';
  return <article className="lc-quiz">
    <div className="lc-between">
      <h3>{quiz.title}</h3>
      <CourseBadge label={label} tone={current ? 'warning' : closed || !available ? 'neutral' : 'info'}/>
    </div>
    <QuizFacts quiz={quiz}/>
    {attempts.filter(a => a !== current).map(a => (
      <div className="lc-attempt lc-between" key={a.id}>
        <div><strong>Lượt {a.attemptNumber}</strong>
          <small>{quiz.isHiddenScore ? 'Chưa công bố điểm' : a.score == null ? 'Đã nộp · Chờ chấm bài' : 'Đã công bố · ' + number.format(a.score) + '/' + quiz.maxScore}</small>
        </div>
        <button type="button" className="lc-btn" onClick={() => open(quiz, a.id)}><Award size={16}/>Xem kết quả</button>
      </div>
    ))}
    {(current || available > 0) && <div className="lc-attempt lc-between">
      <div><strong>Lượt {current?.attemptNumber ?? attempts.length + 1}</strong>
        <small>{current ? 'Đang làm' : closed ? 'Đã hết hạn' : scheduled ? 'Chưa đến giờ mở' : 'Chưa bắt đầu'}</small>
      </div>
      {(current || !closed) && <button type="button" className="lc-btn lc-primary" onClick={() => open(quiz, current?.id)}>
        <BookOpen size={16}/>{current ? 'Tiếp tục làm bài' : attempts.length ? 'Làm bài kiểm tra' : 'Mở bài kiểm tra'}
      </button>}
    </div>}
  </article>;
}

function Card({ title, onMore, children }: { title: string; onMore?: () => void; children: ReactNode }) {
  return <section className="lc-card">
    <div className="lc-between lc-heading">
      <h2>{title}</h2>
      {onMore && <button type="button" className="lc-more" aria-label={'Xem tất cả ' + title} onClick={onMore}>Xem tất cả<ChevronRight size={15}/></button>}
    </div>{children}
  </section>;
}

function Row({ icon: Icon, title, detail, status, tone, go }: {
  icon: LucideIcon; title: string; detail: string; status: string; tone: SemanticTone | 'info'; go: () => void;
}) {
  return <button type="button" className="lc-row" onClick={go}>
    <span className="lc-icon" data-tone={tone}><Icon size={18}/></span>
    <span><strong>{title}</strong><small>{detail}</small></span>
    <CourseBadge label={status} tone={tone}/>
  </button>;
}

export function TrainingHighlights({course, sessions, learner, go}: {
  course: Course;
  sessions: TrainingSessionRow[];
  learner?: string;
  go: (id: string) => void;
}) {
  const now = serverNow();
  const next = sessions.filter(s => Date.parse(s.scheduledEnd) > now)
    .sort((a,b) => Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart))[0];
  const session = next ?? [...sessions].sort((a,b) => Date.parse(b.scheduledStart) - Date.parse(a.scheduledStart))[0];
  const upcoming = session && Date.parse(session.scheduledStart) > now;
  const seen = learner && course.materials.filter(m => m.completedByLearnerIds.includes(learner)).at(-1);
  const material = seen || course.materials[0];
  if (!material && !session) return null;
  const count = material?.completedByLearnerIds.filter(id => course.enrolledUserIds.includes(id)).length;
  return <div className="lc-highlights">
    <Card title="Học liệu & buổi học">
      {material && <Row icon={BookOpen} title={material.title}
        detail={['Học liệu', material.durationLabel].filter(Boolean).join(' · ')}
        tone={seen || (!learner && count) ? 'success' : 'info'}
        status={learner ? seen ? 'Đã xem' : 'Chưa học' : count + '/' + course.enrolledUserIds.length + ' đã học'}
        go={() => go('course-material-' + material.id)}/>}
      {session && <Row icon={CalendarDays} title={!next ? 'Buổi đào tạo gần nhất' : upcoming ? 'Buổi đào tạo tiếp theo' : 'Buổi đào tạo đang diễn ra'}
        detail={session.title + ' · ' + formatVnDateTime(session.scheduledStart).replace(/\/\d{4} /, ', ')}
        tone={next ? 'info' : 'neutral'} status={!next ? 'Đã kết thúc' : upcoming ? 'Sắp tới' : 'Đang diễn ra'}
        go={() => go('course-session-' + session.id)}/>}
    </Card>
  </div>;
}

export function MentorSummary({ course, meetings }: { course: Course; meetings: MentoringMeetingRow[] }) {
  const next = meetings.filter(m => Date.parse(m.meetingAt) >= serverNow()).sort((a,b) => a.meetingAt.localeCompare(b.meetingAt))[0];
  return <Card title="Mentor">
    <div className="lc-mentor">
      <span className="lc-icon"><UserRound size={18}/></span>
      <div><strong>{course.mentorName || 'Chưa phân công'}</strong>
        <small>{next ? 'Phiên trao đổi · ' + when(next.meetingAt) : 'Chưa có lịch trao đổi sắp tới'}</small>
      </div>
      <button className="lc-btn" type="button" onClick={() => navigateToUrl(buildLearnerPath('support'))}><MessageSquare size={16}/>Hỗ trợ</button>
    </div>
  </Card>;
}

interface Metrics {
  course: Course;
  learner: string;
  score: number | null;
}

function metrics({ course, learner, score }: Metrics) {
  const done = course.materials.filter(m => m.completedByLearnerIds.includes(learner)).length;
  const total = course.materials.length;
  return { done, total, overall: courseCompletion(course, learner), percent: total ? Math.round(100 * done / total) : 0,
    grade: score == null ? 'Chưa có điểm' : number.format(score) };
}

export function CourseStatus(props: Metrics & { children?: ReactNode }) {
  const { percent, grade, done, total, overall } = metrics(props);
  return <Card title="Hiện trạng học phần">
    {props.children}
    <dl className="lc-status">
      <div><dt>Tiến độ toàn khóa <small>{overall.total ? overall.completed+'/'+overall.total+' nội dung · Học liệu, bài tập và kiểm tra' : 'Chưa có nội dung'}</small></dt>
        <dd>{overall.total ? overall.percent+'%' : '—'}</dd>
        {overall.total > 0 && <dd className="lc-wide"><Meter value={overall.percent} label="Tiến độ toàn khóa"/></dd>}
      </div>
      <div><dt>Tiến độ học liệu <small>{total ? done+'/'+total+' học liệu' : 'Chưa có học liệu'}</small></dt><dd>{total ? percent+'%' : '—'}</dd>
        {total > 0 && <dd className="lc-wide"><Meter value={percent} label="Tiến độ học liệu"/></dd>}
      </div>
      <div><dt>Điểm học tập tạm tính</dt><dd>{grade}{props.score != null && '/100'}</dd></div>
      <div><dt>Ngưỡng đạt</dt><dd>{props.course.passScore}/100</dd></div>
      <div><dt>Học liệu tối thiểu</dt><dd>{props.course.completionCriteria.minMaterialPercent}%</dd></div>
    </dl>
  </Card>;
}

interface SummaryProps extends Metrics {
  journals: WeeklyJournalRow[];
  previewJournal: (id: string) => void;
  checklist: ChecklistItemRow[];
  sessions: TrainingSessionRow[];
  tasks: MentoringTaskRow[];
  status: string;
  go: (tab: CourseTabKey, id?: string) => void;
  openQuiz: OpenQuiz;
  openAssignment: (assignment: CourseAssignment) => void;
}

export function CourseSummary(props: SummaryProps) {
  const { course, learner, journals, checklist, sessions, status, go, openQuiz, openAssignment } = props;
  const { done, total, percent, grade, overall } = metrics(props);
  const material = course.materials.find(m => !m.completedByLearnerIds.includes(learner)) ?? course.materials.at(-1);
  const session = sessions.filter(s => Date.parse(s.scheduledEnd) > serverNow()).sort((a,b) => a.scheduledStart.localeCompare(b.scheduledStart))[0];
  const upcoming = session && Date.parse(session.scheduledStart) > serverNow();
  const byAssignment = course.completionCriteria.checklistMode === 'assignment_count';
  const graded = course.assignments.filter(a => a.submissions.some(s => s.learnerId === learner && s.status === 'Đã chấm')).length;
  const approved = checklist.filter(c => c.status === 'Đã duyệt').length;
  const checklistPreview = [...checklist].sort((a,b) => Number(a.status === 'Đã duyệt') - Number(b.status === 'Đã duyệt')).slice(0,3);
  const quiz = course.quizzes.find(q => q.attempts.some(a => a.learnerId === learner && a.status === 'Đang làm')) ?? course.quizzes[0];

  return <div className="lc-summary">
    <div className="lc-metrics">
      <section className="lc-card"><div className="lc-between">Tiến độ học liệu<i><BookOpen/></i></div>
        <strong>{total ? <>{percent}<span>%</span></> : '—'}</strong>
        {total > 0 && <Meter value={percent} label="Tiến độ học liệu"/>}
        <small>{total ? done+'/'+total+' học liệu' : 'Chưa có học liệu'}{overall.total > 0 && <> · Toàn khóa {overall.percent}%</>}</small>
      </section>
      <section className="lc-card"><div className="lc-between">Điểm học tập<i><Award/></i></div>
        <strong>{grade}{props.score != null && <span> / 100</span>}</strong>
        <small>Ngưỡng đạt {course.passScore}/100{props.score != null && ' · Điểm tạm tính'}</small>
      </section>
      <section className="lc-card"><div className="lc-between">Trạng thái thực tập<i><CalendarDays/></i></div>
        <strong>{status}</strong><small>{course.cohortName}</small>
      </section>
    </div>
    <div className="lc-columns">
      <div className="lc-stack">
        <Card title="Học liệu & đào tạo" onMore={() => go('training')}>
          {material && <Row icon={BookOpen} title={material.title} detail={[material.type, material.durationLabel].filter(Boolean).join(' · ')}
            status={done === total ? 'Đã xem' : 'Tiếp tục học'} tone={done === total ? 'success' : 'info'} go={() => go('training', 'course-material-' + material.id)}/>}
          {session && <Row icon={CalendarDays} title={upcoming ? 'Buổi đào tạo tiếp theo' : 'Buổi đào tạo đang diễn ra'}
            detail={session.title + ' · ' + when(session.scheduledStart)} status={upcoming ? 'Sắp tới' : 'Đang diễn ra'} tone="info"
            go={() => go('training', 'course-session-' + session.id)}/>}
          {course.assignments.slice(0,2).map(a => {
            const sub = a.submissions.find(s => s.learnerId === learner);
            const label = sub?.status === 'Đã nộp' ? 'Chờ chấm bài' : sub?.status ?? 'Chưa nộp';
            return <Row key={a.id} icon={FileText} title={a.title} detail={'Bài tập · Hạn ' + when(a.dueDate)}
              status={label} tone={mapWorkflowTone(label)} go={() => openAssignment(a)}/>;
          })}
          {!material && !session && !course.assignments.length && <p>Chưa có học liệu, lịch học hoặc bài tập.</p>}
        </Card>
        <Card title="Nhật ký & KPI" onMore={() => go('journal_kpi')}>
          {!journals.length && <p>Chưa có nhật ký thực tập.</p>}
          {journals.slice(0,3).map(j => <Row key={j.id} icon={NotebookText} title={'Nhật ký KPI · ' + j.periodLabel}
            detail={'Hạn ' + when(j.dueAt)} status={j.kpiPublished && j.status === 'Đã duyệt' ? 'Đã công bố' : j.status}
            tone={j.kpiPublished && j.status === 'Đã duyệt' ? 'success' : mapWorkflowTone(j.status)} go={() => props.previewJournal(j.id)}/>)}
        </Card>
        <Card title="Kèm cặp" onMore={() => go('mentoring')}>
          <Row icon={UserRound} title={course.mentorName} detail="Mentor phụ trách" status="Chi tiết" tone="info" go={() => go('mentoring')}/>
          {props.tasks.slice(0,3).map(task => <Row key={task.id} icon={ListChecks} title={task.title}
            detail={task.dueAt ? 'Hạn ' + when(task.dueAt) : 'Nhiệm vụ được giao'} status={task.status}
            tone={mapWorkflowTone(task.status)} go={() => go('mentoring', 'course-task-' + task.id)}/>)}
        </Card>
      </div>
      <div className="lc-stack lc-assessment">
        <Card title="Kết quả kiểm tra" onMore={() => go('exam')}>
          {quiz ? <QuizSummary quiz={quiz} learner={learner} open={openQuiz}/> : <p>Chưa có bài kiểm tra.</p>}
        </Card>
        <Card title="Checklist" onMore={() => go('checklist')}>
          {byAssignment ? <ChecklistMeter approved={graded} total={course.completionCriteria.requiredAssignmentCount} label="bài đã chấm"/> : <>
            <ChecklistMeter approved={approved} total={checklist.length}/>
            {!checklist.length && <p>Chưa có mục minh chứng.</p>}
            {checklistPreview.map(c => <Row key={c.id} icon={c.status === 'Đã duyệt' ? Check : ListChecks}
              title={c.title} detail={c.phaseLabel} status={c.status} tone={mapWorkflowTone(c.status)}
              go={() => go('checklist', 'course-check-' + c.id)}/>)}
          </>}
        </Card>
      </div>
    </div>
  </div>;
}
