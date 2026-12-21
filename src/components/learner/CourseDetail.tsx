import { SupplementalChecklistPanel } from '../common/SupplementalChecklistPanel';
import {useQuizFullscreen} from '../../services/useQuizFullscreen';
import {buildLearnerPath,buildQuizRoomPath,parseQuizRoomPath} from '../../utils/router';
import type { CourseManagementAction } from '../admin/AdminCourses';
import { AdminTrainingContent, AdminCourseOverview, MentoringMeetingForm } from '../admin/AdminCourseContent';
import {CourseForum} from './CourseForum';
import { CourseRoadmap } from './CourseRoadmap';
import { QuizAttemptCards } from './QuizAttemptCards';
import { QuizReviewOptions } from '../common/QuizReviewOptions';
import {stableShuffle} from '../../../shared/shuffle';
import { SsiLogoMark } from '../common/BrandArtwork';
import React, { useEffect, useMemo, useState,useRef } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  Lock,
  MessageSquare,
  Paperclip,
  PlayCircle,
  Send,
  Timer,
  Upload,
  UserCheck,
} from 'lucide-react';
import { KPI_DEFINITIONS, evaluateSingleWeekKpi, type KpiMetricsInput } from '../../../shared/kpi';
import {evaluatePeriodKpi,isoWeekMonday} from '../../../shared/internship-policy';
import {parseProgramConfig} from '../../../shared/program-config';
import {computeRoadmapWeekInfo} from '../../../shared/time';
import {
  AttachmentRef,
  ChecklistItemRow,
  Course,
  CourseAssignment,
  CourseQuiz,
  CourseTabKey,
  LmsStoreState,
  MentoringTaskRow,
  MoodleGroupKey,
  QuizAttempt,
  UserProfile,
  WeeklyJournalRow,
} from '../../types/lms';
import { apiClient, ApiError } from '../../services/apiClient';
import {QuizSaveQueue,type SaveStatus} from '../../services/quizSaveQueue';
import {remainingSeconds} from '../../services/serverClock';
import {setActivity,hasDirtyForm,markDirtyForm} from '../../services/activity';
import {
  computeCourseProgress,
  formatVnDate,
  formatVnDateTime,
} from '../../utils/lmsHelpers';
import {
  EmptyState,
  Modal,
  Panel,
  StatusTag,
  mapWorkflowTone,
} from '../common/UiPrimitives';

export interface CourseDetailProps {
  onManage?: (action: CourseManagementAction, itemId?: string) => void;
  state: LmsStoreState;
  actor: UserProfile;
  course: Course;
  initialTab?: CourseTabKey;
  initialItemId?: string;
  onBack: () => void;
  onRunMutation: (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;
}

const COURSE_TABS: Array<{ key: CourseTabKey; label: string }> = [
  { key: 'overview', label: 'Tổng quan' },
  { key: 'training', label: 'Đào tạo' },
  { key: 'exam', label: 'Kỳ kiểm tra' },
  { key: 'roadmap', label: 'Lộ trình' },
  { key: 'journal_kpi', label: 'Nhật ký & KPI' },
  { key: 'checklist', label: 'Checklist' },
  { key: 'mentoring', label: 'Kèm cặp' },
  { key: 'status', label: 'Hiện trạng' },
];

const MOODLE_GROUPS: Array<{ key: MoodleGroupKey; title: string; subtitle: string }> = [
  {
    key: 'hoc_lieu',
    title: '1. Học liệu & đào tạo',
    subtitle: 'Tài liệu nền tảng, bài giảng video và buổi đào tạo trực tiếp',
  },
  {
    key: 'thuc_hanh',
    title: '2. Thực hành & KPI',
    subtitle: 'Nhật ký tuần 11 chỉ số KPI và checklist minh chứng theo giai đoạn',
  },
  {
    key: 'bai_tap',
    title: '3. Bài tập & kiểm tra',
    subtitle: 'Bài tập nộp tệp đính kèm và bài kiểm tra bấm giờ phía máy chủ',
  },
  {
    key: 'kem_cap',
    title: '4. Kèm cặp & học bù',
    subtitle: 'Phiên kèm cặp với Mentor, nhiệm vụ được giao và xác nhận học bù',
  },
];

function triggerSignedDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export const CourseDetail: React.FC<CourseDetailProps> = ({
  state,
  actor,
  course,
  initialTab = 'overview',
  initialItemId,
  onBack,
  onRunMutation,
  onManage,
}) => {
  const staff = actor.role === 'admin' || actor.role === 'mentor';
  const [activeTab, setActiveTab] = useState<CourseTabKey>(initialTab==='history'?'overview':initialTab);
  const [activeAssignment, setActiveAssignment] = useState<CourseAssignment | null>(null);
  const [acceptedExamRules, setAcceptedExamRules] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState<CourseQuiz | null>(null);
  const [room, setRoom] = useState(() => parseQuizRoomPath(window.location.pathname));
  const [reviewingQuiz, setReviewingQuiz] = useState(false);
  const [reviewAttemptId, setReviewAttemptId] = useState<string | null>(null);
  const [checkingReviewId, setCheckingReviewId] = useState<string | null>(null);
  const reviewRequest = useRef(0);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    reviewHeading.current?.focus();
  }, [reviewAttemptId]);
  const [markedQuestions, setMarkedQuestions] = useState<string[]>([]);
  const [focusedQuestionId, setFocusedQuestionId] = useState<string | null>(null);
  useEffect(() => { setMarkedQuestions([]); setFocusedQuestionId(null); }, [room?.quizId]);
  const jumpToQuestion = (questionId: string) => {
    setReviewingQuiz(false);
    setFocusedQuestionId(questionId);
    requestAnimationFrame(() => {
      const question = document.getElementById('exam-question-' + questionId);
      question?.focus({ preventScroll: true });
      question?.scrollIntoView({ block: 'start' });
    });
  };
  useEffect(() => {
    const updateRoom = () => {
      const nextRoom = parseQuizRoomPath(window.location.pathname);
      setRoom(nextRoom);
      if (!nextRoom) setActiveQuiz(null);
    };
    window.addEventListener('popstate', updateRoom);
    return () => window.removeEventListener('popstate', updateRoom);
  }, []);
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);

  // Assignment modal state
  const [asgText, setAsgText] = useState('');
  const [asgFiles, setAsgFiles] = useState<AttachmentRef[]>([]);
  const [uploadingAsgFile, setUploadingAsgFile] = useState(false);
  const [savingAssignment,setSavingAssignment]=useState(false);
  const [assignmentUncertain,setAssignmentUncertain]=useState(false);
  const assignmentBusy=useRef(false);
  const assignmentUploadBusy=useRef(false);
  const assignmentView=useRef<string|null>(null);
  const [assignmentError,setAssignmentError]=useState('');
  const [gradingSubId, setGradingSubId] = useState<string | null>(null);
  const [gradeScore, setGradeScore] = useState('');
  const [gradeFeedback, setGradeFeedback] = useState('');
  const [gradeResubmit, setGradeResubmit] = useState(false);

  // Quiz modal state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number[]>>({});
  const [quizEssays, setQuizEssays] = useState<Record<string, string>>({});
  const [quizSeconds, setQuizSeconds] = useState(0);
  const [quizAutoSubmitted, setQuizAutoSubmitted] = useState(false);
  const [saveStatuses,setSaveStatuses]=useState<SaveStatus>({});
  const [quizMessage,setQuizMessage]=useState('');
  const [quizSubmitting,setQuizSubmitting]=useState(false);
  const startLock = useRef(false);
  const [quizStarting, setQuizStarting] = useState(false);
  const saveQueue=useRef<QuizSaveQueue|null>(null),submitLock=useRef(false);
  const [quizSchedules,setQuizSchedules]=useState<Record<string,string>>({});
  const [quizOpenSchedules,setQuizOpenSchedules]=useState<Record<string,string>>({});
  const [reviewPolicy, setReviewPolicy] = useState<{ quiz: CourseQuiz; enabled: boolean; attempts: number[] } | null>(null);
  const [savingReviewPolicy, setSavingReviewPolicy] = useState(false);

  // Create journal period modal
  const [newJournalOpen, setNewJournalOpen] = useState(false);
  const [newJournalLearnerId, setNewJournalLearnerId] = useState('');
  const [newPeriodCode, setNewPeriodCode] = useState(computeRoadmapWeekInfo(actor.roadmapStartDate||actor.joinDate,state.serverVnNow.date).calendarWeekCode);
  const [newPeriodLabel, setNewPeriodLabel] = useState('Tuần 1');
  const [newRoadmapPhase, setNewRoadmapPhase] = useState('GĐ 1 · Tuần 1');

  // Edit journal + 11 KPI modal
  const [editingJournal, setEditingJournal] = useState<WeeklyJournalRow | null>(null);
  const [jWork, setJWork] = useState('');
  const [jResults, setJResults] = useState('');
  const [jBlockers, setJBlockers] = useState('');
  const [jNextPlan, setJNextPlan] = useState('');
  const [jLinksText, setJLinksText] = useState('');
  const [jReason, setJReason] = useState('');
  const [jKpiMetrics, setJKpiMetrics] = useState<KpiMetricsInput>({});
  const [reviewingJournal, setReviewingJournal] = useState<WeeklyJournalRow | null>(null);
  const [journalReviewStatus, setJournalReviewStatus] = useState<'Đã duyệt' | 'Yêu cầu sửa' | 'Mở lại'>('Đã duyệt');
  const [journalReviewReason, setJournalReviewReason] = useState('');
  const [baselineOpen, setBaselineOpen] = useState(false);
  const [baselineLearnerId, setBaselineLearnerId] = useState('');
  const [baselineDimension, setBaselineDimension] = useState('');
  const [baselineValue, setBaselineValue] = useState('');
  const [baselineUnit, setBaselineUnit] = useState('');
  const [baselineSource, setBaselineSource] = useState('');
  const [baselineNote, setBaselineNote] = useState('');

  // Checklist edit modal
  const [editingChecklist, setEditingChecklist] = useState<ChecklistItemRow | null>(null);
  const [chkEvidence, setChkEvidence] = useState('');
  const [chkFileId, setChkFileId] = useState<string | null>(null);
  const [chkFileName, setChkFileName] = useState<string | null>(null);
  const [uploadingChkFile, setUploadingChkFile] = useState(false);

  // Mentoring task modal
  const [editingTask, setEditingTask] = useState<MentoringTaskRow | null>(null);
  const [taskEvidence, setTaskEvidence] = useState('');
  const [mentorWorkTitle,setMentorWorkTitle]=useState('');
  const [mentorWorkDescription,setMentorWorkDescription]=useState('');
  const [mentorWorkDue,setMentorWorkDue]=useState('');
  const [mentorWorkAssignee,setMentorWorkAssignee]=useState('');
  const [mentorWorkDrafts,setMentorWorkDrafts]=useState<Record<string,string>>({});
  const [traineeTaskLearner,setTraineeTaskLearner]=useState('');
  const [traineeTaskTitle,setTraineeTaskTitle]=useState('');
  const [traineeTaskDescription,setTraineeTaskDescription]=useState('');
  const [traineeTaskDue,setTraineeTaskDue]=useState('');

  // Makeup session modal
  const [makeupTargetAttendanceId, setMakeupTargetAttendanceId] = useState<string | null>(null);
  const [makeupSessionId, setMakeupSessionId] = useState<string>('');
  const [makeupNote, setMakeupNote] = useState('');

  useEffect(() => {
    setActiveTab(initialTab==='history'?'overview':initialTab);
  }, [initialTab, course.id]);

  const progress = computeCourseProgress(course, actor.id);

  const courseSessions = useMemo(
    () =>
      state.trainingSessions
        .filter((s) => s.courseId === course.id)
        .sort((a, b) => a.sessionOrder - b.sessionOrder),
    [state.trainingSessions, course.id]
  );

  const courseJournals = useMemo(
    () =>
      state.weeklyJournals.filter(
        (j) => j.courseId === course.id && (actor.role !== 'learner' || j.learnerId === actor.id)
      ),
    [state.weeklyJournals, course.id, actor.id, actor.role]
  );

  const handledCalendarTarget = useRef<string | null>(null);
  // Calendar deep targets are rendered in the correct tab before receiving focus.
  // Merely visiting a journal must never open an edit/approval mutation flow.
  useEffect(() => {
    if (!initialItemId) { handledCalendarTarget.current = null; return; }
    if (activeTab !== initialTab) return;
    const targetId = activeTab === 'training' && courseSessions.some(session => session.id === initialItemId)
      ? 'course-session-' + initialItemId
      : activeTab === 'journal_kpi' && courseJournals.some(journal => journal.id === initialItemId)
        ? 'course-journal-' + initialItemId : null;
    if (!targetId || handledCalendarTarget.current === targetId) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      if (!target) return;
      handledCalendarTarget.current = targetId;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center', behavior: 'auto' });
    });
    return () => cancelAnimationFrame(frame);
  }, [initialItemId, initialTab, activeTab, course.id, courseSessions, courseJournals]);

  const courseLearners = useMemo(
    () => state.users.filter(u => u.role === 'learner' && u.accountStatus === 'active' && u.lifecycleStatus === 'Đang tham gia' && (u.cohortId === course.cohortId || u.cohortIds?.includes(course.cohortId)) && course.enrolledUserIds.includes(u.id)),
    [state.users, course.cohortId, course.enrolledUserIds]
  );

  const courseChecklist = useMemo(
    () =>
      state.checklistItems
        .filter((c) => c.courseId === course.id && (actor.role !== 'learner' || c.learnerId === actor.id))
        .sort((a, b) => a.itemOrder - b.itemOrder),
    [state.checklistItems, course.id, actor.id, actor.role]
  );

  const courseMeetings = useMemo(
    () =>
      state.mentoringMeetings.filter(
        (m) =>
          (m.courseId === course.id || (m.courseId === null && m.intakeId === course.cohortId)) &&
          (actor.role !== 'learner' || m.learnerId === actor.id)
      ),
    [state.mentoringMeetings, course.id, course.cohortId, actor.id, actor.role]
  );

  const courseTasks = useMemo(
    () =>
      state.mentoringTasks.filter(
        (t) =>
          (t.courseId === course.id || t.courseId === null) &&
          (actor.role !== 'learner' || t.learnerId === actor.id)
      ),
    [state.mentoringTasks, course.id, actor.id, actor.role]
  );
  const mentorWork=useMemo(()=>state.mentorWorkTasks.filter(t=>t.courseId===course.id&&(actor.role==='admin'||t.mentorId===actor.id)),[state.mentorWorkTasks,course.id,actor.id,actor.role]);
  const assignedMentors=useMemo(()=>{const cohort=state.cohorts.find(co=>co.id===course.cohortId);return state.users.filter(u=>['admin','mentor'].includes(u.role)&&u.accountStatus==='active'&&!u.archivedAt&&cohort?.mentorIds.includes(u.id));},[state.users,state.cohorts,course.cohortId]);

  const currentStatuses = useMemo(
    () =>
      course.currentStatuses.filter(
        (s) => actor.role !== 'learner' || s.learnerId === actor.id
      ),
    [course.currentStatuses, actor.id, actor.role]
  );

  const openAssignmentModal = (asg: CourseAssignment) => {
    if (staff) { onManage?.('submissions', asg.id); return; }
    if(assignmentBusy.current||assignmentUploadBusy.current)return;
    assignmentView.current=asg.id;setAssignmentError('');setAssignmentUncertain(false);
    const existing = asg.submissions.find((s) => s.learnerId === actor.id);
    setAsgText(existing?.text || '');
    setAsgFiles(existing?.attachments || []);
    setActiveAssignment(asg);
  };

  const pendingEssay=(q:CourseQuiz,a:QuizAttempt)=>a.status!=='Đang làm'&&a.status!=='Đã chấm'&&q.questions.some(x=>x.questionType==='essay');
  const resultLabel=(q:CourseQuiz,a:QuizAttempt)=>pendingEssay(q,a)?'Đã nộp (chờ chấm bài)':
    (a.status==='Đã chấm'?'Đã chấm':'Đã nộp')+(q.isHiddenScore||a.score==null?'':' · '+a.score+'/'+q.maxScore);
  const openQuizModal = (qz: CourseQuiz, requestedAttempt?: string | null, openRoom = true) => {
    if (actor.role === 'learner' && openRoom) {
      const path = buildQuizRoomPath(course.id, qz.id);
      window.history.pushState(null, '', path);
      setRoom(parseQuizRoomPath(path));
    }
    setReviewingQuiz(false);
    setFocusedQuestionId(null);
    setMarkedQuestions([]);
    reviewRequest.current += 1;
    setReviewAttemptId(null);
    setCheckingReviewId(null);
    setQuizMessage('');
    void apiClient.getServerTime().catch(() => {});
    setAcceptedExamRules(false);
    setActiveQuiz(qz);
    setQuizAutoSubmitted(false);
    const inProgress = qz.attempts.find(
      (a) => a.learnerId === actor.id && a.status === 'Đang làm'
    );
    const latestSubmitted = qz.attempts
      .filter((a) => a.learnerId === actor.id && a.status !== 'Đang làm')
      .sort((a, b) => b.attemptNumber - a.attemptNumber)[0];

    const requested = qz.attempts.find(a => a.id === requestedAttempt && a.learnerId === actor.id);
    if (requestedAttempt) {
      setActiveAttemptId(requested?.id ?? null);
      setQuizAnswers(requested?.answers ?? {});
      setQuizEssays(requested?.essayAnswers ?? {});
      setQuizSeconds(requested?.status === 'Đang làm' ? remainingSeconds(requested.expiresAt) : 0);
      return;
    }

    if (inProgress) {
      setActiveAttemptId(inProgress.id);
      setQuizAnswers(inProgress.answers || {});
      setQuizEssays(inProgress.essayAnswers || {});
      const rem = inProgress.expiresAt
        ? remainingSeconds(inProgress.expiresAt)
        : inProgress.remainingSeconds;
      setQuizSeconds(rem);
      return;
    }

    if (latestSubmitted && qz.attempts.filter((a) => a.learnerId === actor.id).length >= qz.maxAttempts) {
      setActiveAttemptId(latestSubmitted.id);
      setQuizAnswers(latestSubmitted.answers || {});
      setQuizEssays(latestSubmitted.essayAnswers || {});
      setQuizSeconds(0);
      return;
    }

    if (actor.role === 'learner') {
      // If no attempts or can still take attempt, show preview or start immediately when user clicks start
      setActiveAttemptId(latestSubmitted?.id ?? null);
      setQuizAnswers(latestSubmitted?.answers || {});
      setQuizEssays(latestSubmitted?.essayAnswers || {});
      setQuizSeconds(qz.durationMinutes * 60);
    } else {
      setActiveAttemptId(null);
      setQuizAnswers({});
      setQuizEssays({});
      setQuizSeconds(qz.durationMinutes * 60);
    }
  };

  useEffect(() => {
    if (!initialItemId) return;
    const foundAsg = course.assignments.find((a) => a.id === initialItemId);
    if (foundAsg) {
      openAssignmentModal(foundAsg);
      return;
    }
    const foundQuiz = course.quizzes.find((q) => q.id === initialItemId);
    if (foundQuiz) {
      void openQuizModal(foundQuiz);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialItemId, course.id]);

  useEffect(() => {
    if (actor.role !== 'learner' || room?.courseId !== course.id) return;
    const quiz = course.quizzes.find(q => q.id === room.quizId);
    if (quiz) {
      setActiveTab('exam');
      void openQuizModal(quiz, room.attemptId, false);
    }
    // Rehydrate only on navigation. A workspace refresh must not replace an unsaved answer.
  }, [room?.quizId, room?.attemptId, course.id, actor.id]);

  const refreshedQuiz = room
    ? course.quizzes.find(q => q.id === room.quizId)
    : activeQuiz && (course.quizzes.find(q => q.id === activeQuiz.id) || activeQuiz);
  const refreshedAsg = activeAssignment
    ? course.assignments.find((a) => a.id === activeAssignment.id) || activeAssignment
    : null;

  const activeAttempt: QuizAttempt | undefined = refreshedQuiz?.attempts.find(
    (a) => a.id === activeAttemptId && a.learnerId === actor.id
  );
  const isAttemptRunning = activeAttempt?.status === 'Đang làm';
  const fullscreen = useQuizFullscreen(activeAttempt, () => onRunMutation(async () => {}));
  const saveRoomAttempt = (id: string) => {
    if (!room || !refreshedQuiz) return;
    window.history.replaceState(null, '', buildQuizRoomPath(course.id, refreshedQuiz.id, id, refreshedQuiz.attempts.some(a=>a.id===id && a.status!=='Đang làm')));
  };
  useEffect(() => {
    if (room && activeAttempt && room.quizId === refreshedQuiz?.id) saveRoomAttempt(activeAttempt.id);
  }, [room?.quizId, activeAttempt?.id, activeAttempt?.status, refreshedQuiz?.id]);
  useEffect(()=>{setActivity('quiz-running',isAttemptRunning);return()=>setActivity('quiz-running',false);},[isAttemptRunning]);

  useEffect(()=>{
    setSaveStatuses({});
    if(!activeAttemptId||!activeAttempt||activeAttempt.status!=='Đang làm')return;
    const queue=new QuizSaveQueue(async value=>(await apiClient.saveQuizAnswer(activeAttemptId,value)).answer,setSaveStatuses,activeAttempt.answerRows);
    saveQueue.current=queue;
    const leaving=(event:BeforeUnloadEvent)=>{if(queue.hasUnconfirmed()){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',leaving);
    return()=>{queue.dispose();if(saveQueue.current===queue)saveQueue.current=null;window.removeEventListener('beforeunload',leaving);};
  },[activeAttempt?.id,activeAttempt?.status]);

  const submitQuiz=async(auto=false)=>{
    if(!activeAttempt||submitLock.current||(!auto&&fullscreen.locked))return;
    submitLock.current=true;setQuizSubmitting(true);setQuizMessage('');
    try{
      if(!auto)await saveQueue.current?.flush();
      else if(saveQueue.current?.hasUnconfirmed())setQuizMessage('Đã hết giờ. Chỉ đáp án máy chủ nhận kịp hạn được tính; phần chưa lưu không được tự gửi lại.');
      const ok=await onRunMutation(()=>apiClient.submitQuizAttempt(activeAttempt.id),auto?'Đã đối chiếu bài hết giờ với máy chủ.':'Đã nộp bài kiểm tra.');
      if(ok)setReviewingQuiz(false);
      if(!ok)setQuizMessage('Chưa xác nhận được trạng thái nộp. Hãy kiểm tra kết nối rồi đối chiếu máy chủ; không bắt đầu lượt khác.');
    }catch(error){setQuizMessage(error instanceof Error?error.message:'Chưa lưu hết đáp án.');}
    finally{submitLock.current=false;setQuizSubmitting(false);}
  };
  const closeQuiz=()=>{
    if (isAttemptRunning && fullscreen.full) return;
    if (fullscreen.needsSync) { setQuizMessage('Hãy đồng bộ lần thoát đang chờ trước khi rời phòng.'); return; }
    if(saveQueue.current?.hasUnconfirmed()&&isAttemptRunning){
      setQuizMessage('Còn đáp án chưa lưu. Hãy thử lưu lại hoặc tải lại để đối chiếu; tải lại sẽ bỏ phần chưa được máy chủ nhận.');
      return;
    }
    fullscreen.leave();
    reviewRequest.current += 1;
    setReviewAttemptId(null);
    setCheckingReviewId(null);
    setActiveQuiz(null);
    if (room) {
      setRoom(null);
      window.history.replaceState(null, '', buildLearnerPath('courses', course.id));
      setActiveTab('exam');
    }
  };

  // Server-anchored countdown timer for active quiz attempt
  useEffect(() => {
    if (!refreshedQuiz || !activeAttempt || activeAttempt.status !== 'Đang làm') return;
    const calcRem = () =>
      remainingSeconds(activeAttempt.expiresAt);
    setQuizSeconds(calcRem());
    const timer = window.setInterval(() => {
      const next = calcRem();
      setQuizSeconds(next);
      if (next <= 0 && !quizAutoSubmitted) {
        setQuizAutoSubmitted(true);
        void submitQuiz(true);
      }
    }, 1000);
    const resume=()=>{if(document.visibilityState==='visible')void apiClient.getServerTime().then(()=>setQuizSeconds(calcRem())).catch(()=>setQuizMessage('Chưa đồng bộ lại giờ máy chủ; thời hạn bài thi không thay đổi.'));};
    window.addEventListener('focus',resume);document.addEventListener('visibilitychange',resume);
    return () => {window.clearInterval(timer);window.removeEventListener('focus',resume);document.removeEventListener('visibilitychange',resume);};
  }, [refreshedQuiz, activeAttempt, quizAutoSubmitted, onRunMutation]);

  const handleStartQuizAttempt = async (qz: CourseQuiz) => {
    if (startLock.current) return;
    startLock.current = true;
    setQuizStarting(true);
    // Fullscreen must be requested directly from the click's user gesture.
    fullscreen.enter();
    setReviewingQuiz(false);
    setReviewAttemptId(null);
    setMarkedQuestions([]);
    setFocusedQuestionId(null);
    const ok=await onRunMutation(async () => {
      const res = await apiClient.startQuizAttempt(qz.id);
      const started = res.attempt as { id: string; expires_at?: string; expiresAt?: string };
      const rows = (res.answers || []) as Array<{
        question_id?: string;
        questionId?: string;
        selected_indices?: number[];
        selectedIndices?: number[];
        essay_text?: string;
        essayText?: string;
      }>;
      const ansMap: Record<string, number[]> = {};
      const essayMap: Record<string, string> = {};
      for (const r of rows) {
        const qid = r.questionId ?? r.question_id ?? '';
        if (!qid) continue;
        ansMap[qid] = r.selectedIndices ?? r.selected_indices ?? [];
        essayMap[qid] = r.essayText ?? r.essay_text ?? '';
      }
      setActiveAttemptId(started.id);
      setQuizAnswers(ansMap);
      setQuizEssays(essayMap);
      const exp = started.expiresAt ?? started.expires_at;
      setQuizSeconds(
        exp ? remainingSeconds(exp) : qz.durationMinutes * 60
      );
      setQuizAutoSubmitted(false);
    });
    if(!ok)fullscreen.leave();
    startLock.current = false;
    setQuizStarting(false);
  };

  useEffect(() => {
    if ((activeAttempt && activeAttempt.status !== 'Đang làm') || (!room && !activeQuiz)) fullscreen.leave();
  }, [activeAttempt?.status, room?.quizId, activeQuiz?.id]);

  const handleSaveQuizAnswer = async (
    attemptId: string,
    questionId: string,
    selectedIndices: number[],
    essayText: string
  ) => {
    if(!fullscreen.locked&&attemptId===activeAttemptId&&activeAttempt&&remainingSeconds(activeAttempt.expiresAt)>0)saveQueue.current?.set(questionId,{selectedIndices,essayText});
  };

  const openJournalEditor = (journal: WeeklyJournalRow) => {
    setEditingJournal(journal);
    setJWork(journal.workSummary || '');
    setJResults(journal.resultsSummary || '');
    setJBlockers(journal.blockersSummary || '');
    setJNextPlan(journal.nextPlan || '');
    setJLinksText((journal.evidenceLinks || []).join('\n'));
    setJReason('');
    setJKpiMetrics(journal.kpiMetrics || {});
  };

  const liveKpiPreview = useMemo(() => {
    try {
    const relevantChecks=courseChecklist.filter(c=>c.learnerId===editingJournal?.learnerId&&c.itemOrder<=6);
    const approvedChk = relevantChecks.filter((c) => c.status === 'Đã duyệt').length;
    const learner=state.users.find(u=>u.id===editingJournal?.learnerId)||actor;
    const start=learner.roadmapStartDate||learner.joinDate;
    const period=editingJournal?.periodCode||newPeriodCode;
    const cohort=state.cohorts.find(c=>c.id===course.cohortId);
    const version=state.programVersions.find(v=>v.id===cohort?.programVersionId);
    const configuration=parseProgramConfig(version?.rawConfig);
    return evaluatePeriodKpi({
      week:computeRoadmapWeekInfo(start,isoWeekMonday(period)).roadmapWeekIndex,
      input: jKpiMetrics,
      phases:configuration.templates.roadmapPhases,
      thresholds:configuration.kpi,
      priorPeriods:state.weeklyJournals.filter(j=>j.membershipId===editingJournal?.membershipId&&j.id!==editingJournal?.id).map(j=>({week:computeRoadmapWeekInfo(start,isoWeekMonday(j.periodCode)).roadmapWeekIndex,input:j.kpiMetrics,approved:j.status==='Đã duyệt'})),
      checklistApprovedCount: approvedChk,
      checklistTotalApplicable: relevantChecks.length,
      approvedByMentor: false,
    });
    }catch{return {overallPercent:null,classification:'Thiếu dữ liệu' as const,missingKeys:[],metrics:[]};}
  }, [jKpiMetrics, courseChecklist,editingJournal,actor,state,course,newPeriodCode]);

  const formatTimer = (secs: number) => {
    const mm = Math.floor(secs / 60)
      .toString()
      .padStart(2, '0');
    const ss = (secs % 60).toString().padStart(2, '0');
    return `${mm}:${ss}`;
  };

  const handleDownloadFile = async (fileId?: string | null, fallbackName = 'tai_lieu') => {
    if (!fileId) return;
    try {
      const res = await apiClient.getFileDownloadUrl(fileId);
      triggerSignedDownload(res.downloadUrl, res.originalName || fallbackName);
    } catch(error) {
      await onRunMutation(async()=>{throw error});
    }
  };

  const closeAssignment=()=>{
    if(assignmentBusy.current||assignmentUploadBusy.current)return;
    assignmentView.current=null;setActiveAssignment(null);
  };
  const saveAssignment=async(mode:'draft'|'submit')=>{
    if(!refreshedAsg||assignmentBusy.current||assignmentUploadBusy.current||assignmentUncertain)return;
    assignmentBusy.current=true;setSavingAssignment(true);setAssignmentError('');
    let serverConfirmed=false;
    try{
      const ok=await onRunMutation(async()=>{
        try{
          if(mode==='submit'&&!asgText.trim())throw new Error('Hãy bổ sung Nội dung bài làm/Ghi chú nộp bài.');
          if(mode==='submit'&&!asgFiles.length)throw new Error('Hãy bổ sung Tệp đính kèm.');
          await apiClient.submitAssignment(refreshedAsg.id,{mode,text:asgText.trim(),attachments:asgFiles});
          serverConfirmed=true;
        }catch(error){
          if(error instanceof ApiError&&(error.status===0||error.status>=500))setAssignmentUncertain(true);
          setAssignmentError(error instanceof Error?error.message:'Chưa lưu được bài làm. Hãy kiểm tra lại trước khi thử lại.');throw error;
        }
      },mode==='draft'?'Đã lưu nháp bài tập.':'Bạn đã nộp bài thành công!');
      if(ok){assignmentView.current=null;setActiveAssignment(null);}
      else if(serverConfirmed){setAssignmentUncertain(true);setAssignmentError('Máy chủ đã nhận bài làm nhưng chưa tải được trạng thái mới. Hãy kiểm tra trạng thái trước khi thao tác tiếp.');}
    }finally{assignmentBusy.current=false;setSavingAssignment(false);}
  };
  const checkAssignment=async()=>{
    if(assignmentBusy.current||assignmentUploadBusy.current)return;
    const scope=document.getElementById('asg-submission-text')?.closest('[role="dialog"]');
    const dirty=!!scope&&hasDirtyForm(scope);
    assignmentBusy.current=true;setSavingAssignment(true);
    try{
      const ok=await onRunMutation(async()=>{},'Đã tải lại trạng thái bài nộp từ máy chủ.');
      if(ok){setAssignmentUncertain(false);setAssignmentError('');}
    }finally{assignmentBusy.current=false;setSavingAssignment(false);if(scope&&dirty)markDirtyForm(scope);}
  };
  const handleUploadAsgFile = async (file: File) => {
    if (!refreshedAsg||assignmentUploadBusy.current||assignmentBusy.current||assignmentUncertain) return;
    const id=refreshedAsg.id;
    assignmentUploadBusy.current=true;setUploadingAsgFile(true);setAssignmentError('');
    try {
      const ref = await apiClient.uploadPrivateFile(file, {
        entityType: 'assignment_submission',entityId:id,courseId:course.id,
      });
      if(assignmentView.current===id)setAsgFiles(prev=>[...prev,ref]);
    } catch(error) {
      if(assignmentView.current===id)setAssignmentError(error instanceof Error?error.message:'Không thể tải tệp. Hãy kiểm tra mạng và thử lại.');
      await onRunMutation(async()=>{throw error});
    } finally {
      assignmentUploadBusy.current=false;setUploadingAsgFile(false);
    }
  };

  const handleUploadChecklistFile = async (file: File) => {
    if (!editingChecklist) return;
    setUploadingChkFile(true);
    try {
      const ref = await apiClient.uploadPrivateFile(file, {
        entityType: 'checklist_evidence',
        entityId: editingChecklist.id,
        courseId: course.id,
      });
      setChkFileId(ref.fileId);
      setChkFileName(ref.name);
    } catch(error) {
      await onRunMutation(async()=>{throw error});
    } finally {
      setUploadingChkFile(false);
    }
  };

  const renderQuiz = () => {
    if (!refreshedQuiz) return null;
    const myAttempts = refreshedQuiz.attempts.filter((a) => a.learnerId === actor.id);
    const ongoingAttempt = myAttempts.find(attempt => attempt.status === 'Đang làm');
    const isStaffPreview=actor.role==='admin'||actor.role==='mentor';
    const deadlinePassed=Boolean(refreshedQuiz.dueAt&&remainingSeconds(refreshedQuiz.dueAt)<=0);
    const beforeOpening=Boolean(refreshedQuiz.opensAt&&remainingSeconds(refreshedQuiz.opensAt)>0);
    const canStartNew =
      actor.role === 'learner' &&
      !ongoingAttempt &&
      myAttempts.length < refreshedQuiz.maxAttempts && !deadlinePassed && !beforeOpening;

    const questions = refreshedQuiz.shuffleQuestions && activeAttempt
      ? stableShuffle(refreshedQuiz.questions, activeAttempt.id) : refreshedQuiz.questions;
    const answered = (questionId:string) =>
      !!quizAnswers[questionId]?.length || !!quizEssays[questionId]?.trim();
    const remaining = questions.filter(q => !answered(q.id)).length;
    const focusedMode = Boolean(room && isAttemptRunning) || isStaffPreview;
    const focusIndex = Math.max(0, questions.findIndex(q => q.id === focusedQuestionId));
    const focusQuestion = questions[focusIndex];
    const questionLocked = isAttemptRunning && (fullscreen.locked || quizSubmitting || quizSeconds <= 0);
    const answerSaveStates = Object.values(saveStatuses);
    const saveFailed = answerSaveStates.some(answer => answer.status === 'error');
    const savePending = answerSaveStates.some(answer => answer.status === 'saving');
    const saveConfirmed = answerSaveStates.some(answer => answer.status === 'saved') || !!activeAttempt?.answerRows.length;
    const visibleReviewId = activeAttempt?.canReview && !refreshedQuiz.isHiddenScore &&
      activeAttempt.id === reviewAttemptId ? reviewAttemptId : null;
    const handleReview = async (attempt: QuizAttempt) => {
      if (checkingReviewId) return;
      if (attempt.id === visibleReviewId) {
        setReviewAttemptId(null);
        return;
      }
      const requestId = ++reviewRequest.current;
      setCheckingReviewId(attempt.id);
      setReviewAttemptId(null);
      const updated = await onRunMutation(async () => {});
      if (requestId !== reviewRequest.current) return;
      setCheckingReviewId(null);
      if (updated) {
        setActiveAttemptId(attempt.id);
        setReviewAttemptId(attempt.id);
      }
    };
    return (
      <div className="ssi-v4-exam-content space-y-5">
        {activeAttempt && !isAttemptRunning && !isStaffPreview &&
          <section className="ssi-exam-receipt ssi-v4-completion" aria-label="Biên nhận bài kiểm tra">
            <span className="ssi-v4-receipt-symbol" aria-hidden="true">✓</span>
            <h2>Biên nhận bài kiểm tra</h2>
            <p className="ssi-v4-receipt-subtitle">Đã ghi nhận bài làm trên máy chủ.</p>
            <div className="ssi-v4-exam-receipt-metrics">
              <div title={activeAttempt.canReview?'Số câu có đáp án đã lưu.':'Máy chủ không cung cấp chi tiết đáp án cho lượt chưa được phép xem lại.'}><span>{activeAttempt.canReview?'Đã trả lời':'Số câu hỏi'}</span><strong>{activeAttempt.canReview?`${questions.filter(q=>!!activeAttempt.answers[q.id]?.length||!!activeAttempt.essayAnswers[q.id]?.trim()).length}/${questions.length}`:questions.length}</strong></div>
              <div><span>Thời gian làm</span><strong>{activeAttempt.elapsedSeconds==null?'—':formatTimer(activeAttempt.elapsedSeconds)}</strong></div>
              <div><span>Cảnh báo</span><strong>{Math.min(activeAttempt.fullscreenExits??0,3)}/3</strong></div>
            </div>
            <div className="ssi-v4-receipt-info"><div><span>Lượt thi</span><b>{activeAttempt.attemptNumber}/{refreshedQuiz.maxAttempts}</b></div>
              <div><span>Thời điểm nộp</span><b>{activeAttempt.submittedAt||'—'}</b></div>
              <div><span>Trạng thái</span><b>{activeAttempt.status}</b></div></div>
            <p className="ssi-v4-receipt-id">Mã lượt: {activeAttempt.id}</p>
            {(activeAttempt.fullscreenExits ?? 0) >= 4 &&
              <p>Bài đã chốt từ đáp án máy chủ nhận được và được đánh dấu để người phụ trách xem xét.</p>}
          </section>}
        {isAttemptRunning && fullscreen.locked &&
          <section className="ssi-exam-warning" aria-label="Cảnh báo toàn màn hình">
            <h2>{fullscreen.finalized ? 'Lượt thi đã chốt' : fullscreen.needsSync ? 'Đang xác nhận lần thoát' : `Cảnh báo ${fullscreen.count}/3`}</h2>
            <p>Đồng hồ máy chủ tiếp tục chạy.</p>
            {fullscreen.needsSync ?
              <button type="button" disabled={fullscreen.syncing} onClick={fullscreen.retry}>Đồng bộ lại</button> :
              fullscreen.finalized ?
                <button type="button" onClick={() => void onRunMutation(async () => {})}>Tải lại biên nhận</button> :
                <button type="button" onClick={fullscreen.enter}>Bật lại toàn màn hình</button>}
          </section>}
        {fullscreen.error && isAttemptRunning && <p role="status">{fullscreen.error}</p>}
        {room && isAttemptRunning && !fullscreen.full && !fullscreen.locked &&
          <button type="button" className="ssi-exam-mark" onClick={fullscreen.enter}>Bật toàn màn hình</button>}

        {!focusedMode&&<p className="text-sm text-[#5B6B84]">Thời gian tham gia: {refreshedQuiz.opensAt?formatVnDateTime(refreshedQuiz.opensAt):'Mở ngay'} đến {refreshedQuiz.dueAt?formatVnDateTime(refreshedQuiz.dueAt):'Không giới hạn'}</p>}
        {!isAttemptRunning && !isStaffPreview && (
          <QuizAttemptCards quiz={refreshedQuiz} attempts={myAttempts} visibleReviewId={visibleReviewId}
            checkingReviewId={checkingReviewId} onReview={attempt => void handleReview(attempt)} />
        )}
        {(!activeAttempt || isAttemptRunning) && !focusedMode && <div className="ssi-clock flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#F5F6FA] border border-[#E4E8F0]">
          <div className="flex items-center gap-2 text-xs font-medium text-[#24334B]">
            <Timer className="w-4 h-4 text-[#D7193F]" />
            {isAttemptRunning ? (
              <>
                <span>Thời gian còn lại (theo máy chủ):</span>
                <span className="font-mono-num font-bold text-[#D7193F]">
                  {formatTimer(quizSeconds)}
                </span>
              </>
            ) : (
              <span>{isStaffPreview?'Xem thử đề — chọn đáp án để kiểm tra giao diện, không tính lượt hay lưu kết quả.':'Chưa bắt đầu lượt làm bài'}</span>
            )}
          </div>

        </div>}

        {!activeAttempt && actor.role === 'learner' ? (
          <div className="ssi-v4-exam-intro v4-exam-instructions">
            <div className="v4-card-head"><h2>Trước khi bắt đầu</h2><StatusTag tone="navy" label={`Lượt ${myAttempts.length + 1}/${refreshedQuiz.maxAttempts}`}/></div>
            <div className="ssi-v4-exam-receipt-metrics">
              <div><span>Câu hỏi</span><strong>{questions.length}</strong></div>
              <div><span>Thời lượng</span><strong>{refreshedQuiz.durationMinutes} phút</strong></div>
              <div><span>Ngưỡng đạt</span><strong>{refreshedQuiz.passThreshold}/{refreshedQuiz.maxScore}</strong></div>
            </div>
            <div className="v4-exam-dates">
              <span><b>Mở đề</b> {refreshedQuiz.opensAt ? formatVnDateTime(refreshedQuiz.opensAt) : 'Theo lịch khóa học'}</span>
              <span><b>Hạn nộp</b> {refreshedQuiz.dueAt ? formatVnDateTime(refreshedQuiz.dueAt) : 'Theo thời lượng bài thi'}</span>
            </div>
            <h3>Quy định làm bài</h3>
            <ul className="v4-exam-rules">
              <li><span>01</span><div><strong>Toàn màn hình</strong><p>Trình duyệt sẽ yêu cầu toàn màn hình khi bắt đầu. Nếu thiết bị không hỗ trợ, hệ thống sẽ thông báo.</p></div></li>
              <li><span>02</span><div><strong>Tối đa 3 cảnh báo</strong><p>Khi đã bật toàn màn hình, mỗi lần thoát sẽ yêu cầu quay lại. Lần thứ tư sẽ chốt theo đáp án máy chủ đã nhận.</p></div></li>
              <li><span>03</span><div><strong>Thời gian làm bài</strong><p>Đồng hồ máy chủ đếm ngược {refreshedQuiz.durationMinutes} phút và tự chốt khi hết giờ.</p></div></li>
              <li><span>04</span><div><strong>Lưu đáp án</strong><p>Đáp án tự động lưu. Kiểm tra trạng thái lưu và rà soát bài trước khi nộp.</p></div></li>
            </ul>
            <label className="v4-exam-consent"><input type="checkbox" checked={acceptedExamRules} onChange={e => setAcceptedExamRules(e.target.checked)}/> Tôi đã đọc và đồng ý với các quy định làm bài.</label>
            <div className="v4-exam-start"><button className="v4-btn" type="button" onClick={closeQuiz}>Quay lại khóa học</button>
            <button type="button" disabled={!canStartNew || quizStarting || !acceptedExamRules} onClick={() => void handleStartQuizAttempt(refreshedQuiz)} className="v4-btn primary">
              Bắt đầu làm bài (Lượt {myAttempts.length + 1}/{refreshedQuiz.maxAttempts})
            </button></div>
            {deadlinePassed&&<p className="text-sm text-[#D7193F]">Kỳ kiểm tra đã đóng lúc {formatVnDateTime(refreshedQuiz.dueAt!)}. Bạn chưa sử dụng lượt làm; liên hệ người phụ trách để gia hạn.</p>}
            {beforeOpening&&<p className="text-sm text-[#5B6B84]">Kỳ kiểm tra mở lúc {formatVnDateTime(refreshedQuiz.opensAt!)}. Bạn chưa sử dụng lượt làm.</p>}
          </div>
        ) : (isAttemptRunning || isStaffPreview || visibleReviewId) && (
          <>
          {focusedMode&&<div className="ssi-v4-exam-progress">
            <strong>{questions.length - remaining}/{questions.length} câu đã trả lời</strong>
            <progress value={questions.length-remaining} max={Math.max(1,questions.length)} aria-label="Tiến độ làm bài"/>
            <span role="status" aria-live="polite">{isStaffPreview?'Chế độ xem thử':saveFailed?'Lưu thất bại — còn đáp án chưa được máy chủ xác nhận.':savePending?'Đang lưu đáp án…':saveConfirmed?'Đã lưu đáp án trên máy chủ.':'Chưa có đáp án để lưu.'}</span>
          </div>}
          <div className={focusedMode ? 'ssi-exam-grid ssi-v4-focused-grid' : 'space-y-4'}>
            {focusedMode && <nav className="ssi-exam-palette" aria-label="Điều hướng câu hỏi">
              <h2>Danh sách câu hỏi</h2>
              <div className="ssi-v4-exam-palette-summary">
                <section><strong>{questions.length-remaining}</strong><span>Đã trả lời</span></section>
                <section><strong>{remaining}</strong><span>Chưa trả lời</span></section>
                <section><strong>{markedQuestions.length}</strong><span>Đánh dấu</span></section>
              </div>
              <div>{questions.map((q, index)=><button type="button" key={q.id} disabled={fullscreen.locked}
                aria-label={`Đến câu ${index + 1}${answered(q.id) ? ', đã trả lời' : ''}${markedQuestions.includes(q.id) ? ', đã đánh dấu' : ''}`}
                data-answered={answered(q.id)} data-marked={markedQuestions.includes(q.id)} aria-current={focusQuestion?.id===q.id?'step':undefined}
                onClick={() => jumpToQuestion(q.id)}>{index + 1}</button>)}</div>
              <div className="ssi-v4-exam-legend"><span data-tone="current">Đang xem</span><span data-tone="answered">Đã trả lời</span><span data-tone="marked">Đánh dấu</span></div>
              {isAttemptRunning&&<>{!reviewingQuiz&&<button type="button" className="ssi-v4-exam-palette-submit" disabled={questionLocked} onClick={()=>setReviewingQuiz(true)}>Nộp bài kiểm tra</button>}
                <div className="ssi-v4-exam-violations"><span>{fullscreen.full?'Toàn màn hình':'Chế độ trình duyệt'}</span><strong>{Math.min(fullscreen.count,3)}/3 cảnh báo</strong></div></>}
            </nav>}
            <div className="space-y-4 min-w-0">
            {visibleReviewId && <h2 ref={reviewHeading} tabIndex={-1} className="text-lg font-bold text-[#182F4A]">
              Xem lại lượt {activeAttempt?.attemptNumber}
            </h2>}
            {reviewingQuiz && isAttemptRunning &&
              <section className="ssi-exam-receipt">
                <h2>Rà soát bài làm</h2>
                <p>{remaining ? `Còn ${remaining} câu chưa trả lời.` : 'Đã trả lời tất cả câu hỏi.'}</p>
                {markedQuestions.length > 0 && <p>Đã đánh dấu {markedQuestions.length} câu để xem lại.</p>}
                <button type="button" disabled={fullscreen.locked} onClick={() => setReviewingQuiz(false)}>Quay lại làm bài</button>
              </section>}
            {(!reviewingQuiz || !isAttemptRunning) && questions.map((q, qIdx) => {
              if(focusedMode&&q.id!==focusQuestion?.id)return null;
              const selected = isAttemptRunning || isStaffPreview
                ? quizAnswers[q.id] || []
                : activeAttempt?.answers[q.id] || [];
              const essayVal = isAttemptRunning || isStaffPreview
                ? quizEssays[q.id] || ''
                : activeAttempt?.essayAnswers[q.id] || '';
              const ansRow = activeAttempt?.answerRows.find((r) => r.questionId === q.id);

              const solution=activeAttempt?.solutions?.[q.id];
              const showReview =
                !isAttemptRunning &&
                Boolean(activeAttempt) &&
                !refreshedQuiz.isHiddenScore &&
                refreshedQuiz.allowReviewAnswers &&
                Array.isArray(solution);

              return (
                <div key={q.id} id={`exam-question-${q.id}`} tabIndex={-1} data-quiz-answer className={`p-4 rounded-xl border border-[#E4E8F0] space-y-2.5 ${focusedMode?'ssi-v4-question-card':''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold text-[#24334B]">
                      Câu {qIdx + 1}{focusedMode?` / ${questions.length}`: `. ${q.prompt}`}
                    </div>
                    <span className="text-[11px] font-mono-num text-[#5B6B84] shrink-0">
                      {activeAttempt&&!isAttemptRunning?((showReview||q.questionType==='essay')&&ansRow?.awardedPoints!=null?ansRow.awardedPoints:showReview&&!ansRow?0:'_')+' / ':''}{q.points} đ
                    </span>
                  </div>
                  {focusedMode && (
                    <button type="button" className="ssi-exam-mark" aria-pressed={markedQuestions.includes(q.id)}
                      disabled={fullscreen.locked} onClick={() => setMarkedQuestions(ids =>
                        ids.includes(q.id) ? ids.filter(id => id !== q.id) : [...ids, q.id])}>
                      Đánh dấu câu {qIdx + 1}
                    </button>
                  )}
                  {focusedMode&&<><h2 className="ssi-v4-question-prompt">{q.prompt}</h2>
                    <p className="ssi-v4-question-hint">{q.questionType==='essay'?'Nhập câu trả lời tự luận.':q.questionType==='multi_choice'?'Chọn tất cả phương án phù hợp.':'Chọn một phương án phù hợp nhất.'}</p></>}

                  {q.questionType === 'essay' ? (
                    <div className="space-y-2">
                      <textarea
                        rows={focusedMode?7:3}
                        disabled={(!isAttemptRunning && !isStaffPreview)||quizSubmitting||isAttemptRunning&&(quizSeconds<=0||fullscreen.locked)}
                        value={essayVal}
                        onChange={(e) => {
                          const val = e.target.value;
                          setQuizEssays((prev) => ({ ...prev, [q.id]: val }));
                          if(isAttemptRunning&&activeAttempt)void handleSaveQuizAnswer(activeAttempt.id,q.id,[],val);
                        }}
                        aria-label={`Câu trả lời tự luận ${qIdx+1}`}
                        placeholder="Nhập câu trả lời tự luận..."
                        className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs"
                      />
                      {ansRow?.feedback && !refreshedQuiz.isHiddenScore && (
                        <div className="text-xs text-[#D7193F]">
                          Phản hồi: {ansRow.feedback} ({ansRow.awardedPoints ?? '—'}/{q.points})
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {q.options.map((opt, optIdx) => {
                        const isSelected = selected.includes(optIdx);
                        const isRight = showReview && solution!.includes(optIdx);
                        const isWrongSelected =
                          showReview && isSelected && !solution!.includes(optIdx);

                        return (
                          <label
                            key={optIdx}
                            className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs transition-colors ${
                              isRight
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                                : isWrongSelected
                                  ? 'border-rose-300 bg-rose-50 text-rose-950'
                                  : isSelected
                                    ? 'border-[#D7193F] bg-[#FDF2F4]/60 text-[#24334B]'
                                    : 'border-[#E4E8F0] hover:bg-[#F5F6FA]'
                            }`}
                          >
                            {isRight&&<strong>Đáp án đúng</strong>}{isWrongSelected&&<strong>Chọn sai</strong>}
                            {focusedMode&&<span className="ssi-v4-option-letter" aria-hidden="true">{String.fromCharCode(65+optIdx)}</span>}
                            <input
                              type={q.questionType === 'multi_choice' ? 'checkbox' : 'radio'}
                              name={`quiz-${q.id}`}
                              disabled={(!isAttemptRunning && !isStaffPreview)||quizSubmitting||isAttemptRunning&&(quizSeconds<=0||fullscreen.locked)}
                              checked={isSelected}
                              onChange={() => {
                                if (!isStaffPreview && (!isAttemptRunning || !activeAttempt)) return;
                                const next =
                                  q.questionType === 'multi_choice'
                                    ? isSelected
                                      ? selected.filter((i) => i !== optIdx)
                                      : [...selected, optIdx]
                                    : [optIdx];
                                setQuizAnswers((prev) => ({ ...prev, [q.id]: next }));
                                if(isAttemptRunning&&activeAttempt)void handleSaveQuizAnswer(activeAttempt.id, q.id, next, '');
                              }}
                              className="mt-0.5 accent-[#D7193F]"
                            />
                            <span className="leading-relaxed">{opt}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                  {focusedMode&&<div className="ssi-v4-question-actions">
                    <button type="button" className="ssi-v4-exam-button" disabled={questionLocked||qIdx===0} onClick={()=>jumpToQuestion(questions[qIdx-1].id)}>← Câu trước</button>
                    <button type="button" className="ssi-v4-exam-button" disabled={questionLocked||!answered(q.id)} onClick={()=>{
                      setQuizAnswers(prev=>({...prev,[q.id]:[]}));
                      setQuizEssays(prev=>({...prev,[q.id]:''}));
                      if(isAttemptRunning&&activeAttempt)void handleSaveQuizAnswer(activeAttempt.id,q.id,[],'');
                    }}>Xóa trả lời</button>
                    <button type="button" className="ssi-v4-exam-button is-primary" disabled={questionLocked||qIdx===questions.length-1} onClick={()=>jumpToQuestion(questions[qIdx+1].id)}>Câu tiếp →</button>
                  </div>}
                </div>
              );
            })}
            </div>
          </div>
          </>
        )}

        {isAttemptRunning&&(!focusedMode||saveFailed)&&<div role={focusedMode?undefined:'status'} aria-live={focusedMode?undefined:'polite'} className="text-sm text-[#56657A]">
          {!focusedMode&&(saveFailed ? 'Lưu thất bại — còn đáp án chưa được máy chủ xác nhận.' :
            savePending ? 'Đang lưu đáp án…' :
            saveConfirmed ? 'Đã lưu đáp án trên máy chủ.' : 'Chưa có đáp án để lưu.')}
          {saveFailed && <button type="button" className="ml-2 underline text-[#B91335]" disabled={fullscreen.locked} onClick={()=>void saveQueue.current?.flush().catch(e=>setQuizMessage(e.message))}>Thử lưu lại</button>}
        </div>}
        {quizMessage&&<p role="alert" className="text-sm text-[#B91335]">{quizMessage}</p>}
        {isAttemptRunning&&quizSeconds<=0&&<button type="button" disabled={quizSubmitting} className="text-sm underline" onClick={()=>void submitQuiz(true)}>Kiểm tra trạng thái bài trên máy chủ</button>}
        {(!focusedMode||reviewingQuiz||isAttemptRunning&&!fullscreen.full)&&<div className="flex items-center justify-between gap-3 flex-wrap pt-2 border-t border-[#E4E8F0]">
          <span className="text-xs text-[#5B6B84]">
            {isAttemptRunning && focusedMode ? '' : isAttemptRunning
              ? 'Đáp án tự động lưu vào máy chủ khi bạn chọn.'
              : `Lượt đã thực hiện: ${myAttempts.length}/${refreshedQuiz.maxAttempts}`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={closeQuiz}
              disabled={isAttemptRunning && fullscreen.full}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Đóng
            </button>
            {canStartNew && activeAttempt && (
              <button
                type="button"
                disabled={quizStarting}
                onClick={() => void handleStartQuizAttempt(refreshedQuiz)}
                className="px-4 py-2 rounded-xl border border-[#D7193F] text-sm font-medium text-[#D7193F] hover:bg-[#FDF2F4]"
              >
                Làm lượt mới
              </button>
            )}
            {ongoingAttempt && !isAttemptRunning && (
              <button type="button" onClick={() => {
                openQuizModal(refreshedQuiz, ongoingAttempt.id, false);
                fullscreen.enter();
              }} className="px-4 py-2 rounded-xl border border-[#D7193F] text-sm font-medium text-[#B91335]">
                Tiếp tục lượt {ongoingAttempt.attemptNumber}
              </button>
            )}
            {isAttemptRunning && activeAttempt && (!focusedMode||reviewingQuiz) && (
              <button
                type="button"
                disabled={quizSubmitting||quizSeconds<=0||fullscreen.locked}
                onClick={() => room && !reviewingQuiz ? setReviewingQuiz(true) : void submitQuiz()}
                className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335]"
              >
                {room && reviewingQuiz ? 'Xác nhận nộp bài' : 'Nộp bài kiểm tra'}
              </button>
            )}
          </div>
        </div>}
      </div>
    );
  };

  if (actor.role === 'learner' && room?.courseId === course.id) {
    const attemptUnavailable = room.attemptId &&
      !refreshedQuiz?.attempts.some(attempt => attempt.id === room.attemptId && attempt.learnerId === actor.id);
    return <section className="ssi-exam-room ssi-v4-exam-page" role="dialog" aria-label={refreshedQuiz?.title || 'Phòng kiểm tra'}>
      <header className="ssi-exam-header ssi-v4-exam-top">
        <SsiLogoMark className="h-11 w-11 shrink-0"/>
        <div className="ssi-v4-exam-brand"><span>SSI Training</span><h1>{refreshedQuiz?.title || 'Phòng kiểm tra'}</h1></div>
        {isAttemptRunning?<div className="ssi-v4-exam-timer"><span>Thời gian còn lại (theo máy chủ):</span><strong>{formatTimer(quizSeconds)}</strong></div>:
          <button type="button" className="ssi-v4-exam-button" onClick={closeQuiz}>Về kỳ kiểm tra</button>}
      </header>
      {refreshedQuiz && !attemptUnavailable ? renderQuiz() :
        <div className="ssi-exam-receipt"><p>{refreshedQuiz ? 'Không tìm thấy lượt thi trong tài khoản này.' : 'Bài kiểm tra không còn hiển thị trong khóa học này.'}</p>
          <button type="button" onClick={closeQuiz}>Quay lại khóa học</button></div>}
    </section>;
  }
  if ((actor.role==='admin'||actor.role==='mentor')&&refreshedQuiz) {
    return <section className="ssi-exam-room ssi-v4-exam-page" role="dialog" aria-label={refreshedQuiz.title}>
      <header className="ssi-exam-header ssi-v4-exam-top"><SsiLogoMark className="h-11 w-11 shrink-0"/>
        <div className="ssi-v4-exam-brand"><span>SSI Training · Xem thử đề</span><h1>{refreshedQuiz.title}</h1></div>
        <button type="button" className="ssi-v4-exam-button" onClick={closeQuiz}>Đóng xem thử</button>
      </header>
      <div className="ssi-v4-preview-notice">Chế độ xem thử · Không tạo lượt thi hoặc ghi kết quả.</div>
      {renderQuiz()}
    </section>;
  }

  return (
    <div className="space-y-6">
      {/* Back + Course Header */}
      <Panel className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5B6B84] hover:text-[#D7193F]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Quay lại danh sách khóa học
            </button>
            <div className="flex items-center gap-2 text-xs text-[#5B6B84]">
              <BookOpen className="w-4 h-4 text-[#D7193F]" />
              <span className="font-mono-num font-semibold text-[#24334B]">{course.code}</span>
              <span>·</span>
              <span>{course.cohortName}</span>
              <span>·</span>
              <span>Mentor: {course.mentorName}</span>
            </div>
            <h1 className="text-[26px] font-bold tracking-tight text-[#24334B]">{course.name}</h1>
            <p className="text-sm text-[#5B6B84] leading-relaxed">{course.description}</p>
          </div>

          {staff ? <div className="v4-course-admin-header"><StatusTag label={course.status} tone={mapWorkflowTone(course.status)}/><strong>{course.enrolledUserIds.length} học viên</strong>{actor.role === 'admin' && <button type="button" className="v4-btn" onClick={() => onManage?.('config')}>Sửa cấu hình khóa</button>}</div> : <div className="w-60 shrink-0 p-4 rounded-xl bg-[#F5F6FA] border border-[#E4E8F0]">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[#5B6B84] font-medium">Tiến độ hoàn thành</span>
              <span className="font-mono-num font-bold text-[#24334B]">{progress}%</span>
            </div>
            <div className="h-2 rounded-full bg-white border border-[#E4E8F0] overflow-hidden">
              <div className="h-full bg-[#D7193F]" style={{ width: `${progress}%` }} />
            </div>
            <div className="mt-2.5 text-[11px] text-[#5B6B84]">
              Ngưỡng đạt: <strong className="text-[#24334B] font-mono-num">{course.passScore}/100</strong> ·{' '}
              Học liệu ≥ {course.completionCriteria.minMaterialPercent}%
            </div>
          </div>}
        </div>

        {/* 8 Tabs */}
        <div
          className="mt-6 pt-3 border-t border-[#E4E8F0] flex items-center gap-1 overflow-x-auto"
          role="tablist"
          aria-label="Phân mục khóa học"
        >
          {COURSE_TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.key)}
                className={`px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#D7193F] text-white'
                    : 'text-[#5B6B84] hover:text-[#24334B] hover:bg-[#F5F6FA]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </Panel>

      {/* TAB 1: Tổng quan */}
      {activeTab === 'overview' && staff && onManage && <AdminCourseOverview course={course} state={state} selectTab={setActiveTab} onManage={onManage}/> }
      {activeTab === 'overview' && !staff && (
        <div className="grid grid-cols-2 gap-5">
          {MOODLE_GROUPS.map((grp) => {
            const mats = grp.key === 'hoc_lieu' ? course.materials : [];
            const asgs = grp.key === 'bai_tap' ? course.assignments : [];
            const qzs = grp.key === 'bai_tap' ? course.quizzes : [];

            return (
              <Panel key={grp.key} className="p-5 flex flex-col justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[#24334B]">{grp.title}</h2>
                  <p className="text-xs text-[#5B6B84] mt-0.5 mb-4">{grp.subtitle}</p>

                  <div className="space-y-2">
                    {mats.map((m) => {
                      const done = m.completedByLearnerIds.includes(actor.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setActiveTab('training')}
                          className="w-full text-left px-3 py-2.5 rounded-xl border border-[#E4E8F0] hover:border-[#D7193F] flex items-center justify-between gap-2 text-xs transition-colors"
                        >
                          <span className="font-medium text-[#24334B] truncate">{m.title}</span>
                          <StatusTag
                            label={done ? 'Đã xong' : m.durationLabel}
                            tone={done ? 'success' : 'neutral'}
                          />
                        </button>
                      );
                    })}

                    {grp.key === 'thuc_hanh' && (
                      <>
                        {courseJournals.slice(0, 3).map((j) => (
                          <button
                            key={j.id}
                            type="button"
                            onClick={() => setActiveTab('journal_kpi')}
                            className="w-full text-left px-3 py-2.5 rounded-xl border border-[#E4E8F0] hover:border-[#D7193F] flex items-center justify-between gap-2 text-xs transition-colors"
                          >
                            <span className="font-medium text-[#24334B] truncate">
                              Nhật ký KPI · {j.periodLabel}
                            </span>
                            <StatusTag label={j.status} tone={mapWorkflowTone(j.status)} />
                          </button>
                        ))}
                        {courseChecklist.slice(0, 2).map((chk) => (
                          <button
                            key={chk.id}
                            type="button"
                            onClick={() => setActiveTab('checklist')}
                            className="w-full text-left px-3 py-2.5 rounded-xl border border-[#E4E8F0] hover:border-[#D7193F] flex items-center justify-between gap-2 text-xs transition-colors"
                          >
                            <span className="font-medium text-[#24334B] truncate">
                              Checklist: {chk.title}
                            </span>
                            <StatusTag label={chk.status} tone={mapWorkflowTone(chk.status)} />
                          </button>
                        ))}
                      </>
                    )}

                    {asgs.map((a) => {
                      const sub = a.submissions.find((s) => s.learnerId === actor.id);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => openAssignmentModal(a)}
                          className="w-full text-left px-3 py-2.5 rounded-xl border border-[#E4E8F0] hover:border-[#D7193F] flex items-center justify-between gap-2 text-xs transition-colors"
                        >
                          <span className="font-medium text-[#24334B] truncate">{a.title}</span>
                          <StatusTag
                            label={sub ? sub.status==='Đã nộp'?'Chờ chấm bài':sub.status==='Nháp'?'Đang lưu nháp':sub.status : 'Chưa nộp'}
                            tone={sub?.status==='Đã nộp'?'warning':mapWorkflowTone(sub ? sub.status : 'Chưa nộp')}
                          />
                        </button>
                      );
                    })}

                    {qzs.map((q) => {
                      const att = q.attempts.filter(at=>at.learnerId===actor.id).sort((a,b)=>b.attemptNumber-a.attemptNumber)[0];
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => void openQuizModal(q)}
                          className="ssi-quiz-summary w-full text-left px-3 py-2.5 rounded-xl border border-[#E4E8F0] hover:border-[#D7193F] flex items-center justify-between gap-2 text-xs transition-colors"
                        >
                          <span className="font-medium text-[#24334B] truncate">{q.title}</span>
                          <StatusTag
                            label={att ? att.status==='Đang làm'?'Đang làm':resultLabel(q,att) : q.durationMinutes+' phút'}
                            tone={att&&att.status!=='Đang làm'&&!pendingEssay(q,att)?'success':'warning'}
                          />
                        </button>
                      );
                    })}

                    {grp.key === 'kem_cap' &&
                      courseTasks.slice(0, 4).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setActiveTab('mentoring')}
                          className="w-full text-left px-3 py-2.5 rounded-xl border border-[#E4E8F0] hover:border-[#D7193F] flex items-center justify-between gap-2 text-xs transition-colors"
                        >
                          <span className="font-medium text-[#24334B] truncate">{t.title}</span>
                          <StatusTag label={t.status} tone={mapWorkflowTone(t.status)} />
                        </button>
                      ))}
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {/* TAB 2: Đào tạo */}
      {activeTab === 'training' && staff && onManage && <div className="space-y-6"><AdminTrainingContent course={course} state={state} onManage={onManage} download={handleDownloadFile} initialItemId={initialItemId}/><CourseForum key={course.id} state={state} course={course} onRunMutation={onRunMutation} download={handleDownloadFile}/></div>}
      {activeTab === 'training' && !staff && (
        <div className="space-y-6">
          {/* Materials */}
          <Panel className="p-6">
            <h2 className="text-lg font-semibold text-[#24334B] mb-4">
              Học liệu &amp; Bài giảng trong khóa
            </h2>
            {course.materials.length === 0 ? (
              <EmptyState
                title="Chưa có học liệu"
                description="Giảng viên/Quản trị sẽ bổ sung học liệu trong khóa này."
              />
            ) : (
              <div className="divide-y divide-[#EEF1F6]">
                {course.materials.map((mat) => {
                  const done = mat.completedByLearnerIds.includes(actor.id);
                  return (
                    <div
                      key={mat.id}
                      className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs text-[#5B6B84]">
                          {mat.type === 'Bài giảng video' ? (
                            <PlayCircle className="w-4 h-4 text-[#D7193F]" />
                          ) : (
                            <FileText className="w-4 h-4 text-[#24334B]" />
                          )}
                          <span>{mat.type}</span>
                          <span>·</span>
                          <span className="font-mono-num">{mat.durationLabel}</span>
                          <span>·</span>
                          <span>Cập nhật {formatVnDate(mat.updatedAt)}</span>
                        </div>
                        <div className="text-[15px] font-semibold text-[#24334B]">{mat.title}</div>
                        <p className="text-xs text-[#5B6B84] max-w-2xl">{mat.summary}</p>
                        <div className="flex items-center gap-3 pt-1">
                          {mat.fileId && (
                            <button
                              type="button"
                              onClick={() => void handleDownloadFile(mat.fileId, mat.title)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#D7193F] hover:underline"
                            >
                              <Download className="w-3.5 h-3.5" /> Tải tài liệu
                            </button>
                          )}
                          {mat.externalUrl && (
                            <a
                              href={mat.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#24334B] hover:underline"
                            >
                              <ExternalLink className="w-3.5 h-3.5" /> Mở liên kết học liệu
                            </a>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void onRunMutation(
                            () => apiClient.toggleMaterial(mat.id),
                            done ? 'Đã bỏ đánh dấu hoàn thành học liệu.' : 'Đã đánh dấu hoàn thành học liệu.'
                          )
                        }
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                          done
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-white border-[#E4E8F0] text-[#24334B] hover:border-[#D7193F] hover:text-[#D7193F]'
                        }`}
                      >
                        {done ? '✓ Đã hoàn thành' : 'Đánh dấu đã học'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          {/* Assignments */}
          <div className="grid grid-cols-1 gap-6">
            <Panel className="p-6">
              <h2 className="text-lg font-semibold text-[#24334B] mb-4">Bài tập nộp trực tuyến</h2>
              {course.assignments.length === 0 ? (
                <p className="text-sm text-[#5B6B84]">Khóa học chưa có bài tập.</p>
              ) : (
                <div className="space-y-3">
                  {course.assignments.map((asg) => {
                    const sub = asg.submissions.find((s) => s.learnerId === actor.id);
                    return (
                      <div
                        key={asg.id}
                        className="p-4 rounded-xl border border-[#E4E8F0] hover:border-[#C9D2E3] transition-colors space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-semibold text-[#24334B]">{asg.title}</div>
                          <StatusTag
                            label={sub ? sub.status==='Đã nộp'?'Chờ chấm bài':sub.status==='Nháp'?'Đang lưu nháp':sub.status : 'Chưa nộp'}
                            tone={sub?.status==='Đã nộp'?'warning':mapWorkflowTone(sub ? sub.status : 'Chưa nộp')}
                          />
                        </div>
                        <div className="text-xs text-[#5B6B84] flex items-center gap-3 font-mono-num">
                          <span>Hạn: {formatVnDateTime(asg.dueDate)}</span>
                          <span>·</span>
                          <span>Trọng số {asg.weight}%</span>
                          <span>·</span>
                          <span>
                            Điểm:{' '}
                            {asg.isHiddenScore
                              ? 'Đang ẩn'
                              : sub?.score === null || sub === undefined
                                ? 'Chưa chấm'
                                : `${sub.score}/${asg.maxScore}`}
                          </span>
                        </div>
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => openAssignmentModal(asg)}
                            className="px-3.5 py-1.5 rounded-lg bg-[#24334B] text-white text-xs font-medium hover:bg-[#192436]"
                          >
                            {sub ? 'Xem bài nộp & phản hồi' : 'Mở & nộp bài'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>


          </div>

          {/* Training Sessions & Makeup Submission */}
          <Panel className="p-6">
            <div className="flex items-center gap-2 mb-4">
              <Calendar className="w-5 h-5 text-[#D7193F]" />
              <h2 className="text-lg font-semibold text-[#24334B]">
                Buổi đào tạo tập trung &amp; Điểm danh (tách biệt với chấm công ca)
              </h2>
            </div>
            {courseSessions.length === 0 ? (
              <p className="text-sm text-[#5B6B84]">Chưa có lịch buổi đào tạo trong khóa này.</p>
            ) : (
              <div className="divide-y divide-[#EEF1F6]">
                {courseSessions.map((sess) => {
                  const att = state.sessionAttendance.find(
                    (sa) => sa.sessionId === sess.id && sa.learnerId === actor.id
                  );
                  const makeup = att
                    ? state.makeupLinks.find((m) => m.missedAttendanceId === att.id)
                    : undefined;
                  return (
                    <div key={sess.id} id={'course-session-' + sess.id} tabIndex={-1}
                      data-calendar-target={initialTab==='training' && initialItemId===sess.id?'true':undefined}
                      className="py-3.5 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-semibold text-[#24334B]">{sess.title}</div>
                        <div className="text-xs text-[#5B6B84] font-mono-num mt-0.5">
                          {formatVnDateTime(sess.scheduledStart)} – {formatVnDateTime(sess.scheduledEnd)} ·{' '}
                          {sess.locationOrLink || 'Phòng đào tạo chi nhánh'}
                        </div>
                        {makeup && (
                          <div className="text-xs text-[#D7193F] mt-1">
                            Học bù ({makeup.status}): {makeup.evidenceNote}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusTag
                          label={att?.status || 'Chưa điểm danh'}
                          tone={mapWorkflowTone(att?.status || 'Nháp')}
                        />
                        {att && att.status === 'Vắng' && !makeup && actor.role === 'learner' && (
                          <button
                            type="button"
                            onClick={() => {
                              setMakeupTargetAttendanceId(att.id);
                              setMakeupSessionId('');
                              setMakeupNote('');
                            }}
                            className="px-3 py-1.5 rounded-lg border border-[#D7193F] text-xs font-medium text-[#D7193F] hover:bg-[#FDF2F4]"
                          >
                            Gửi minh chứng học bù
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          <CourseForum key={course.id} state={state} course={course} onRunMutation={onRunMutation} download={handleDownloadFile} />
        </div>
      )}

      {/* Kỳ kiểm tra riêng */}
      {activeTab === 'exam' && (
        <div className="space-y-4">
          <p className="text-sm text-[#5B6B84]">Mỗi bài kiểm tra có thời lượng, lượt làm và điểm riêng. Câu trả lời được lưu trong khi làm bài.</p>
            <Panel className="p-6">
              <div className="v4-card-head mb-4"><h2 className="text-lg font-semibold text-[#24334B]">Bài kiểm tra đánh giá</h2>{staff && onManage && <div className="v4-actions"><button className="v4-btn" onClick={() => onManage('quizzes')}>Chấm bài kiểm tra</button><button className="v4-btn primary" onClick={() => onManage('quiz')}>+ Tạo kỳ kiểm tra</button></div>}</div>
              {course.quizzes.length === 0 ? (
                <p className="text-sm text-[#5B6B84]">Khóa học chưa có bài kiểm tra.</p>
              ) : (
                <div className="space-y-3">
                  {course.quizzes.map((qz) => {
                    const myAttempts = qz.attempts.filter((a) => a.learnerId === actor.id);
                    const activeAtt = myAttempts.find((a) => a.status === 'Đang làm');
                    const latestDone = myAttempts
                      .filter((a) => a.status !== 'Đang làm')
                      .sort((a, b) => b.attemptNumber - a.attemptNumber)[0];
                    return (
                      <div
                        key={qz.id}
                        className="p-4 rounded-xl border border-[#E4E8F0] hover:border-[#C9D2E3] transition-colors space-y-2"
                      >
                        <div className="ssi-quiz-summary flex items-start justify-between gap-2">
                          <div className="text-sm font-semibold text-[#24334B]">{qz.title}</div>
                          <StatusTag
                            label={staff ? qz.attempts.filter(a=>a.status!=='Đang làm').length+' lượt nộp' : activeAtt?'Đang làm':latestDone?resultLabel(qz,latestDone):'Chưa làm'}
                            tone={activeAtt?'warning':latestDone?pendingEssay(qz,latestDone)?'warning':'success':'neutral'}
                          />
                        </div>
                        <div className="text-xs text-[#5B6B84] flex items-center gap-3 font-mono-num">
                          <span>{qz.questions.length} câu</span>
                          <span>·</span>
                          <span>{qz.durationMinutes} phút</span>
                          <span>·</span>
                          <span>{staff ? 'Tối đa '+qz.maxAttempts+' lượt/học viên' : 'Lượt: '+myAttempts.length+'/'+qz.maxAttempts}</span>
                        </div>
                        {qz.isHiddenScore && (
                          <div className="text-[11px] text-[#5B6B84] flex items-center gap-1">
                            <Lock className="w-3 h-3" /> Điểm bài kiểm tra này đang được ẩn theo cấu hình khóa.
                          </div>
                        )}
                        <div className="pt-1 flex flex-wrap justify-end gap-2">
                          {staff && onManage && <button className="v4-btn" onClick={() => onManage('quizzes',qz.id)}>Xem lượt nộp &amp; chấm điểm</button>}
                          {(actor.role === 'admin' || actor.role === 'mentor') && (
                            <button type="button" className="px-3.5 py-1.5 rounded-lg border text-xs font-medium"
                              onClick={() => setReviewPolicy({
                                quiz: qz,
                                enabled: qz.allowReviewAnswers && !!qz.reviewAttempts?.length,
                                attempts: qz.reviewAttempts ?? [],
                              })}>
                              Quyền xem lại
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void openQuizModal(qz)}
                            className="px-3.5 py-1.5 rounded-lg bg-[#D7193F] text-white text-xs font-medium hover:bg-[#B91335]"
                          >
                            {actor.role!=='learner'?'Xem thử đề kiểm tra':activeAtt
                              ? 'Tiếp tục làm bài'
                              : latestDone && myAttempts.length >= qz.maxAttempts
                                ? 'Xem kết quả'
                                : latestDone
                                  ? 'Xem / Làm lượt tiếp theo'
                                  : 'Mở bài kiểm tra'}
                          </button>
                        </div>
                        <p className="text-xs text-[#5B6B84]">Hạn đóng kỳ kiểm tra: {qz.dueAt?formatVnDateTime(qz.dueAt):'Không giới hạn'} {qz.dueAt&&Date.parse(qz.dueAt)<=Date.now()?'· Đã đóng theo lịch':''}</p>
                        <p className="text-xs text-[#5B6B84]">Thời gian tham gia: {qz.opensAt?formatVnDateTime(qz.opensAt):'Mở ngay'} đến {qz.dueAt?formatVnDateTime(qz.dueAt):'Không giới hạn'}</p>
                        {(actor.role==='admin'||actor.role==='mentor')&&<div className="flex flex-wrap gap-2 items-end"><label className="text-xs">Mở bài<input aria-label={`Thời gian mở ${qz.title}`} type="datetime-local" value={quizOpenSchedules[qz.id]??(qz.opensAt?formatVnDateTime(qz.opensAt).replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1').replace(' ','T'):'')} onChange={e=>setQuizOpenSchedules(s=>({...s,[qz.id]:e.target.value}))} className="block mt-1 border rounded-lg p-2 text-xs"/></label><label className="text-xs">Đóng bài<input aria-label={`Hạn đóng ${qz.title}`} type="datetime-local" value={quizSchedules[qz.id]??(qz.dueAt?formatVnDateTime(qz.dueAt).replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1').replace(' ','T'):'')} onChange={e=>setQuizSchedules(s=>({...s,[qz.id]:e.target.value}))} className="block mt-1 border rounded-lg p-2 text-xs"/></label><button type="button" disabled={quizSchedules[qz.id]===undefined&&quizOpenSchedules[qz.id]===undefined} onClick={()=>void onRunMutation(()=>apiClient.updateQuizSchedule(qz.id,quizSchedules[qz.id]?new Date(`${quizSchedules[qz.id]}:00+07:00`).toISOString():qz.dueAt!,quizOpenSchedules[qz.id]===undefined?qz.opensAt:quizOpenSchedules[qz.id]?new Date(`${quizOpenSchedules[qz.id]}:00+07:00`).toISOString():null),'Đã cập nhật thời gian kỳ kiểm tra.')} className="border rounded-lg p-2 text-xs disabled:opacity-50">Lưu thời gian</button></div>}
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>
        </div>
      )}

      {/* TAB 3: Lộ trình */}
      {activeTab === 'roadmap' && <CourseRoadmap course={course} state={state} actor={actor} onRunMutation={onRunMutation}/>}

      {/* TAB 4: Nhật ký & KPI (11 KPI types) */}
      {activeTab === 'journal_kpi' && (
        <Panel className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[#24334B]">
                Nhật ký thực tập &amp; KPI 11 chỉ số
              </h2>
              <p className="text-xs text-[#5B6B84] mt-0.5">
                Hạn chuẩn: Chủ nhật 20:00. KPI chỉ công bố chính thức sau khi Mentor phê duyệt; phân biệt giá trị 0, chưa nhập và không áp dụng.
              </p>
            </div>
            {(actor.role === 'learner' || actor.role === 'admin') && course.status === 'Đang mở' && (
              <button
                type="button"
                onClick={() => setNewJournalOpen(true)}
                className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-xs font-semibold hover:bg-[#B91335]"
              >
                + Tạo / Mở nhật ký tuần
              </button>
            )}
          </div>

          {courseJournals.length === 0 ? (
            <EmptyState
              title="Chưa có nhật ký KPI trong khóa này"
              description="Tạo nhật ký tuần để ghi nhận đầu việc thực hành và 11 chỉ số KPI gửi duyệt."
              actionLabel={(actor.role === 'learner' || actor.role === 'admin') && course.status === 'Đang mở' ? 'Tạo nhật ký đầu tiên' : undefined}
              onAction={(actor.role === 'learner' || actor.role === 'admin') && course.status === 'Đang mở' ? () => setNewJournalOpen(true) : undefined}
            />
          ) : (
            <div className="space-y-4">
              {courseJournals.map((item) => (
                <div key={item.id} id={'course-journal-' + item.id} tabIndex={-1}
                  data-calendar-target={initialTab==='journal_kpi' && initialItemId===item.id?'true':undefined}
                  className="p-4 rounded-xl border border-[#E4E8F0] space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-mono-num text-[#5B6B84]">
                        {item.periodCode} · {item.periodLabel} · {item.roadmapPhase} · Hạn {formatVnDateTime(item.dueAt)}
                      </div>
                      {actor.role !== 'learner' && <div className="text-xs text-[#5B6B84] mt-0.5">Học viên: {state.users.find(u => u.id === item.learnerId)?.name || item.learnerId}</div>}
                      <div className="text-[15px] font-semibold text-[#24334B] mt-0.5">
                        {item.workSummary || 'Nhật ký thực tập tuần (chưa điền nội dung)'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusTag label={item.status} tone={mapWorkflowTone(item.status)} />
                      <StatusTag
                        label={item.classification}
                        tone={mapWorkflowTone(item.classification)}
                      />
                      {course.status === 'Đang mở' && ((actor.role === 'learner' && ['Nháp','Yêu cầu sửa','Mở lại'].includes(item.status)) || (actor.role === 'admin' && ['Nháp','Yêu cầu sửa','Mở lại','Đã gửi'].includes(item.status))) && (
                        <button
                          type="button"
                          onClick={() => openJournalEditor(item)}
                          className="px-3 py-1 rounded-lg border border-[#E4E8F0] text-xs font-medium text-[#24334B] hover:border-[#D7193F]"
                        >
                          {actor.role === 'admin' ? 'Nhập/chỉnh cho học viên' : 'Nhập liệu / Gửi duyệt'}
                        </button>
                      )}
                      {(actor.role === 'admin' || actor.role === 'mentor') && ['Đã gửi','Chờ duyệt','Đã duyệt'].includes(item.status) && (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewingJournal(item);
                            setJournalReviewStatus(item.status === 'Đã duyệt' ? 'Mở lại' : 'Đã duyệt');
                            setJournalReviewReason('');
                          }}
                          className="px-3 py-1 rounded-lg border border-[#D7193F] text-xs font-medium text-[#D7193F] hover:bg-[#FDF2F4]"
                        >
                          Nhận xét / Duyệt
                        </button>
                      )}
                    </div>
                  </div>
                  {item.resultsSummary && (
                    <p className="text-xs text-[#24334B]">
                      <strong>Kết quả:</strong> {item.resultsSummary}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6B84] pt-2 border-t border-[#F0F3F8]">
                    <span>
                      Tổng KPI tuần:{' '}
                      <strong className="font-mono-num text-[#24334B]">
                        {item.kpiPublished
                          ? item.overallPercent !== null
                            ? `${item.overallPercent}% (${item.classification})`
                            : item.classification
                          : 'Chờ duyệt công bố'}
                      </strong>
                    </span>
                    <span className="font-mono-num">
                      Revision #{item.revision} · {item.reviewReason || 'Chưa có nhận xét duyệt'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      {/* TAB 5: Checklist */}
      {activeTab === 'checklist' && <SupplementalChecklistPanel key={course.id+actor.id} course={course} actor={actor} learners={state.users.filter(u=>u.role==='learner'&&u.accountStatus==='active'&&(course.activeEnrolledUserIds||course.enrolledUserIds).includes(u.id)&&(u.cohortIds?.includes(course.cohortId)||(u.cohortId===course.cohortId&&u.lifecycleStatus==='Đang tham gia')))} onRunMutation={onRunMutation}/>}
      {activeTab === 'checklist' && course.completionCriteria.checklistMode === 'assignment_count' && (
        <Panel className="p-6 space-y-4">
          <h2 className="text-lg font-semibold text-[#24334B]">Checklist theo bài tập được chấm</h2>
          <p className="text-sm text-[#5B6B84]">Cần ít nhất {course.completionCriteria.requiredAssignmentCount} bài tập đã nộp và được người phụ trách chấm. Bài cần nộp lại chưa được tính.</p>
          {actor.role==='learner' ? <p className="text-sm font-semibold">Đã hoàn thành {course.assignments.filter(a=>a.submissions.some(s=>s.learnerId===actor.id&&s.status==='Đã chấm')).length}/{course.completionCriteria.requiredAssignmentCount} bài</p> : <p className="text-sm font-semibold">Theo dõi bài nộp và chấm điểm ở mục Đào tạo.</p>}
          <div className="space-y-2">{course.assignments.map(a=>{const submissions=actor.role==='learner'?a.submissions.filter(s=>s.learnerId===actor.id):a.submissions;const graded=submissions.filter(s=>s.status==='Đã chấm').length;return <div key={a.id} className="rounded-xl border border-[#E4E8F0] p-3 flex items-center justify-between gap-3"><div><div className="text-sm font-semibold">{a.title}</div><div className="text-xs text-[#5B6B84]">{actor.role==='learner'?(graded?'Đã chấm':submissions.some(s=>s.status==='Đã nộp')?'Đã nộp, chờ chấm':'Chưa hoàn thành'):`${graded}/${submissions.length} bài nộp đã chấm`}</div></div><button type="button" onClick={()=>setActiveTab('training')} className="px-3 py-1.5 rounded-lg border text-xs">Xem / chấm bài</button></div>})}</div>
          {course.assignments.length===0&&<EmptyState title="Chưa có bài tập" description="Người phụ trách tạo bài tập trong khóa để dùng checklist theo số bài được chấm."/>}
        </Panel>
      )}
      {activeTab === 'checklist' && course.completionCriteria.checklistMode !== 'assignment_count' && (
        <Panel className="p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-[#24334B]">
              Checklist xây kênh &amp; minh chứng (20 bước)
            </h2>
            <p className="text-xs text-[#5B6B84] mt-0.5">
              Tỷ lệ checklist được Mentor duyệt tự động liên thông vào chỉ số 11 của KPI tuần.
            </p>
          </div>
          {courseChecklist.length === 0 ? (
            <EmptyState
              title="Chưa có checklist minh chứng"
              description="Các mục checklist sẽ được khởi tạo tự động khi học viên được ghi danh theo đợt."
            />
          ) : (
            <div className="space-y-3">
              {Array.from(new Set(courseChecklist.map(item=>`${item.learnerId}:${item.phaseLabel}`))).map(group=>{const items=courseChecklist.filter(item=>`${item.learnerId}:${item.phaseLabel}`===group);return <details key={group} className="border rounded-xl"><summary className="cursor-pointer p-4 text-sm font-semibold">{items[0]?.phaseLabel} · {Array.from(new Set(items.map(i=>i.dueWeekLabel))).join(', ')} {actor.role!=='learner'&&`· ${state.users.find(u=>u.id===items[0]?.learnerId)?.name||''}`} <span className="text-xs font-normal">({items.filter(i=>i.status==='Đã duyệt').length}/{items.length} đã duyệt)</span></summary><div className="px-3 pb-3 space-y-2">{items.map((item) => (
                <div key={item.id} className="p-4 rounded-xl border border-[#E4E8F0] space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <ClipboardList className="w-4 h-4 text-[#D7193F]" />
                      <span className="text-xs font-mono-num text-[#5B6B84]">
                        #{item.itemOrder} · {item.phaseLabel} ({item.dueWeekLabel})
                      </span>
                      <span className="text-sm font-semibold text-[#24334B]">{item.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusTag label={item.status} tone={mapWorkflowTone(item.status)} />
                      {item.evidenceFileId && (
                        <button
                          type="button"
                          onClick={() => void handleDownloadFile(item.evidenceFileId, `minh_chung_${item.itemOrder}`)}
                          className="p-1.5 rounded-lg border border-[#E4E8F0] text-[#5B6B84] hover:text-[#24334B]"
                          title="Tải tệp minh chứng"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {item.status !== 'Đã duyệt' && actor.role === 'learner' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingChecklist(item);
                            setChkEvidence(item.evidenceText || '');
                            setChkFileId(item.evidenceFileId || null);
                            setChkFileName(item.evidenceFileId ? 'Tệp minh chứng đã tải lên' : null);
                          }}
                          className="px-3 py-1 rounded-lg border border-[#E4E8F0] text-xs font-medium hover:border-[#D7193F]"
                        >
                          Nộp minh chứng
                        </button>
                      )}
                    </div>
                  </div>
                  {item.evidenceText && <p className="text-xs text-[#24334B]">{item.evidenceText}</p>}
                  {item.reviewNote && (
                    <div className="text-xs text-[#D7193F]">Phản hồi Mentor: {item.reviewNote}</div>
                  )}
                </div>
              ))}</div></details>;})}
            </div>
          )}
        </Panel>
      )}

      {/* TAB 6: Kèm cặp */}
      {activeTab === 'mentoring' && (
        <div className="space-y-6">
          {(actor.role==='admin'||actor.role==='mentor')&&<Panel className="p-6 space-y-4">
            <div><h2 className="text-lg font-semibold text-[#24334B]">Nhiệm vụ và KPI mentor</h2><p className="text-xs text-[#5B6B84]">Hoàn thành đúng hạn khi mentor gửi báo cáo trước hạn và admin duyệt. Phản hồi/duyệt được đếm từ lịch sử nhật ký và checklist của khóa.</p></div>
            {(actor.role==='admin'?assignedMentors:assignedMentors.filter(u=>u.id===actor.id)).map(mentor=>{const tasks=mentorWork.filter(t=>t.mentorId===mentor.id);return <div key={mentor.id} className="rounded-xl border border-[#E4E8F0] p-3 text-sm"><strong>{mentor.name}</strong><div className="text-xs text-[#5B6B84] mt-1">Được giao: {tasks.length} · Hoàn thành đúng hạn: {tasks.filter(t=>t.status==='Đã duyệt'&&t.submittedAt&&new Date(t.submittedAt)<=new Date(t.dueAt)).length} · Phản hồi/duyệt: {state.mentorReviewCounts[`${mentor.id}:${course.id}`]||0}</div></div>})}
            {actor.role==='admin'&&<div className="rounded-xl border border-[#E4E8F0] p-4 space-y-2"><h3 className="text-sm font-semibold">Giao việc riêng cho mentor</h3><select aria-label="Mentor nhận việc" value={mentorWorkAssignee} onChange={e=>setMentorWorkAssignee(e.target.value)} className="w-full border rounded-lg p-2 text-sm"><option value="">Chọn mentor của đợt</option>{assignedMentors.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select>{assignedMentors.length===0&&<p className="text-xs text-[#B91335]">Chưa có mentor được phân công vào đợt. Hãy phân công tại Quản lý học viên.</p>}<input aria-label="Tên việc mentor" value={mentorWorkTitle} onChange={e=>setMentorWorkTitle(e.target.value)} placeholder="Tên nhiệm vụ" className="w-full border rounded-lg p-2 text-sm"/><textarea aria-label="Mô tả việc mentor" value={mentorWorkDescription} onChange={e=>setMentorWorkDescription(e.target.value)} placeholder="Yêu cầu và kết quả mong đợi" rows={2} className="w-full border rounded-lg p-2 text-sm"/><label className="text-xs">Hạn báo cáo<input aria-label="Hạn việc mentor" type="datetime-local" value={mentorWorkDue} onChange={e=>setMentorWorkDue(e.target.value)} className="w-full border rounded-lg p-2 mt-1 text-sm"/></label><button type="button" disabled={!mentorWorkAssignee||mentorWorkTitle.trim().length<2||!mentorWorkDue} onClick={()=>void onRunMutation(async()=>{await apiClient.createMentorWorkTask({courseId:course.id,mentorId:mentorWorkAssignee,title:mentorWorkTitle.trim(),description:mentorWorkDescription.trim(),dueAt:new Date(mentorWorkDue).toISOString()});setMentorWorkTitle('');setMentorWorkDescription('');setMentorWorkDue('');},'Đã giao việc mentor.')} className="px-3 py-2 rounded-lg bg-[#D7193F] text-white text-xs disabled:opacity-50">Giao nhiệm vụ</button></div>}
            {mentorWork.length===0?<p className="text-sm text-[#5B6B84]">Chưa có nhiệm vụ mentor.</p>:<div className="space-y-3">{mentorWork.map(t=><div key={t.id} className="rounded-xl border border-[#E4E8F0] p-4 space-y-2"><div className="flex justify-between gap-2"><strong className="text-sm">{t.title}</strong><StatusTag label={t.status} tone={mapWorkflowTone(t.status)}/></div><p className="text-xs text-[#5B6B84]">{state.users.find(u=>u.id===t.mentorId)?.name||'Mentor'} · Hạn {formatVnDateTime(t.dueAt)}</p><p className="text-xs">{t.description}</p>{t.evidenceText&&<p className="text-xs">Báo cáo: {t.evidenceText}</p>}{t.reviewNote&&<p className="text-xs text-[#D7193F]">Nhận xét admin: {t.reviewNote}</p>}{(actor.role==='mentor'||actor.role==='admin')&&t.mentorId===actor.id&&['Đã giao','Yêu cầu sửa'].includes(t.status)&&<div className="space-y-2"><textarea aria-label={`Báo cáo ${t.title}`} rows={2} value={mentorWorkDrafts[t.id]||''} onChange={e=>setMentorWorkDrafts(p=>({...p,[t.id]:e.target.value}))} className="w-full border rounded-lg p-2 text-sm" placeholder="Nội dung thực hiện và minh chứng"/><button type="button" disabled={(mentorWorkDrafts[t.id]||'').trim().length<2} onClick={()=>void onRunMutation(()=>apiClient.reportMentorWorkTask(t.id,(mentorWorkDrafts[t.id]||'').trim()),'Đã gửi báo cáo cho admin.')} className="px-3 py-1.5 rounded-lg bg-[#D7193F] text-white text-xs disabled:opacity-50">Gửi báo cáo</button></div>}{actor.role==='admin'&&t.mentorId!==actor.id&&t.status==='Đã báo cáo'&&<div className="space-y-2"><textarea aria-label={`Nhận xét ${t.title}`} rows={2} value={mentorWorkDrafts[t.id]||''} onChange={e=>setMentorWorkDrafts(p=>({...p,[t.id]:e.target.value}))} className="w-full border rounded-lg p-2 text-sm" placeholder="Nhận xét cho mentor"/><div className="flex gap-2"><button type="button" onClick={()=>void onRunMutation(()=>apiClient.reviewMentorWorkTask(t.id,'Đã duyệt',(mentorWorkDrafts[t.id]||'').trim()),'Đã duyệt việc mentor.')} className="px-3 py-1.5 rounded-lg bg-[#D7193F] text-white text-xs">Duyệt</button><button type="button" disabled={!(mentorWorkDrafts[t.id]||'').trim()} onClick={()=>void onRunMutation(()=>apiClient.reviewMentorWorkTask(t.id,'Yêu cầu sửa',(mentorWorkDrafts[t.id]||'').trim()),'Đã yêu cầu mentor sửa báo cáo.')} className="px-3 py-1.5 rounded-lg border text-xs disabled:opacity-50">Yêu cầu sửa</button></div></div>}</div>)}</div>}
          </Panel>}
          <Panel className="p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[#24334B]">
              Nhiệm vụ kèm cặp do Mentor giao ({courseTasks.length})
            </h2>
            {(actor.role==='admin'||actor.role==='mentor')&&<div className="rounded-xl border border-[#E4E8F0] p-4 space-y-2"><h3 className="text-sm font-semibold">Giao bài tập riêng cho học viên</h3><select aria-label="Học viên nhận bài" value={traineeTaskLearner} onChange={e=>setTraineeTaskLearner(e.target.value)} className="w-full border rounded-lg p-2 text-sm"><option value="">Chọn học viên đang học khóa</option>{courseLearners.map(u=><option key={u.id} value={u.id}>{u.name} · {u.code}</option>)}</select><input aria-label="Tên bài giao riêng" value={traineeTaskTitle} onChange={e=>setTraineeTaskTitle(e.target.value)} placeholder="Tên bài tập" className="w-full border rounded-lg p-2 text-sm"/><textarea aria-label="Mô tả bài giao riêng" value={traineeTaskDescription} onChange={e=>setTraineeTaskDescription(e.target.value)} rows={2} placeholder="Yêu cầu bài tập" className="w-full border rounded-lg p-2 text-sm"/><label className="text-xs">Hạn nộp<input aria-label="Hạn bài giao riêng" type="datetime-local" value={traineeTaskDue} onChange={e=>setTraineeTaskDue(e.target.value)} className="w-full border rounded-lg p-2 mt-1 text-sm"/></label><button type="button" disabled={!traineeTaskLearner||traineeTaskTitle.trim().length<2||!traineeTaskDue} onClick={()=>void onRunMutation(async()=>{await apiClient.createMentoringTask({intakeId:course.cohortId,courseId:course.id,learnerId:traineeTaskLearner,title:traineeTaskTitle.trim(),description:traineeTaskDescription.trim(),dueAt:new Date(traineeTaskDue).toISOString()});setTraineeTaskTitle('');setTraineeTaskDescription('');setTraineeTaskDue('');},'Đã giao bài tập riêng cho học viên.')} className="px-3 py-2 rounded-lg bg-[#D7193F] text-white text-xs disabled:opacity-50">Giao cho học viên</button></div>}
            {courseTasks.length === 0 ? (
              <p className="text-sm text-[#5B6B84]">Chưa có nhiệm vụ kèm cặp nào được giao.</p>
            ) : (
              <div className="space-y-3">
                {courseTasks.map((task) => (
                  <div key={task.id} className="p-4 rounded-xl border border-[#E4E8F0] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-[#24334B]" />
                        <span className="text-sm font-semibold text-[#24334B]">{task.title}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusTag label={task.status} tone={mapWorkflowTone(task.status)} />
                        {task.status !== 'Đã duyệt' && actor.role === 'learner' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTask(task);
                              setTaskEvidence(task.evidenceText || '');
                            }}
                            className="px-3 py-1 rounded-lg border border-[#E4E8F0] text-xs font-medium hover:border-[#D7193F]"
                          >
                            Báo cáo &amp; gửi duyệt
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-[#5B6B84]">{task.description}</p>
                    {actor.role!=='learner'&&<p className="text-xs text-[#5B6B84]">Học viên: {state.users.find(u=>u.id===task.learnerId)?.name||task.learnerId} · Hạn {task.dueAt?formatVnDateTime(task.dueAt):'Theo đợt'}</p>}
                    {task.evidenceText && (
                      <div className="text-xs text-[#24334B]">
                        <strong>Minh chứng đã nộp:</strong> {task.evidenceText}
                      </div>
                    )}
                    {task.reviewNote && (
                      <div className="text-xs text-[#D7193F]">
                        <strong>Nhận xét Mentor:</strong> {task.reviewNote}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel className="p-6 space-y-4">
            <div className="v4-card-head"><h2 className="text-lg font-semibold text-[#24334B]">Biên bản buổi kèm cặp ({courseMeetings.length})</h2>{staff && <MentoringMeetingForm course={course} learners={courseLearners} now={state.serverVnNow.date} onRunMutation={onRunMutation}/>}</div>
            {courseMeetings.length === 0 ? (
              <p className="text-sm text-[#5B6B84]">Chưa có biên bản buổi kèm cặp nào.</p>
            ) : (
              <div className="space-y-3">
                {courseMeetings.map((mtg) => {
                  const privateNotes =
                    actor.role === 'admin' || actor.role === 'mentor'
                      ? state.mentoringPrivateNotes.filter((pn) => pn.meetingId === mtg.id)
                      : [];
                  return (
                    <div key={mtg.id} className="p-4 rounded-xl border border-[#E4E8F0] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-[#24334B]">{mtg.title}{staff && <span className="block text-xs font-normal text-[#5B6B84] mt-1">{state.users.find(u=>u.id===mtg.learnerId)?.name || 'Học viên'}</span>}</span>
                        <span className="text-xs font-mono-num text-[#5B6B84]">
                          {formatVnDateTime(mtg.meetingAt)}
                        </span>
                      </div>
                      <p className="text-xs text-[#24334B]">
                        <strong>Tóm tắt trao đổi:</strong> {mtg.sharedSummary}
                      </p>
                      <p className="text-xs text-[#5B6B84]">
                        <strong>Hành động tiếp theo:</strong> {mtg.nextActions}
                      </p>
                      {privateNotes.map((pn) => (
                        <div
                          key={pn.id}
                          className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950"
                        >
                          <strong>Ghi chú riêng Mentor/Admin:</strong> {pn.note}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 7: Hiện trạng */}
      {activeTab === 'status' && (
        <Panel className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
            <h2 className="text-lg font-semibold text-[#24334B]">
              Hiện trạng năng lực &amp; quan sát thực tế (Baseline)
            </h2>
            <p className="text-xs text-[#5B6B84] mt-0.5">
              Các nhận định hiện trạng giữ nguyên khoảng ước lượng gốc (vd: 30–40) kèm nguồn đo đạc, không tự làm tròn thành số đơn.
            </p>
            </div>
            {(actor.role === 'admin' || actor.role === 'mentor') && <button type="button" onClick={() => setBaselineOpen(true)} className="shrink-0 px-3 py-2 rounded-xl bg-[#D7193F] text-white text-xs font-semibold">+ Ghi nhận hiện trạng</button>}
          </div>
          {currentStatuses.length === 0 ? (
            <EmptyState
              title="Chưa có ghi nhận hiện trạng"
              description="Mentor sẽ cập nhật khoảng đánh giá và nguồn quan sát sau các phiên kèm cặp."
            />
          ) : (
            <div className="grid grid-cols-2 gap-4">
              {currentStatuses.map((st) => (
                <div key={st.id} className="p-4 rounded-xl border border-[#E4E8F0] bg-[#FAFBFD] space-y-2">
                  {actor.role !== 'learner' && <div className="text-xs font-semibold text-[#D7193F]">{state.users.find(u=>u.id===st.learnerId)?.name || st.learnerId}</div>}
                  <div className="text-xs font-medium text-[#5B6B84]">{st.dimension}</div>
                  <div className="text-xl font-bold font-mono-num text-[#24334B]">
                    {st.rangeValue} {st.unit || ''}
                  </div>
                  <div className="text-xs text-[#24334B]">{st.note}</div>
                  <div className="pt-2 border-t border-[#E4E8F0] text-[11px] text-[#5B6B84]">
                    Nguồn: <strong className="text-[#24334B]">{st.source}</strong> · Ghi nhận{' '}
                    {formatVnDate(st.updatedAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      <Modal open={baselineOpen} onClose={() => setBaselineOpen(false)} title="Ghi nhận hiện trạng" subtitle="Thêm bản ghi mới; các ghi nhận trước vẫn được giữ để đối chiếu.">
        <div className="space-y-3">
          <label className="block text-xs font-semibold">Học viên *</label>
          <select id="baseline-learner" value={baselineLearnerId} onChange={e=>setBaselineLearnerId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm">
            <option value="">Chọn học viên trong khóa</option>
            {courseLearners.filter(u=>u.membershipId).map(u=><option key={u.id} value={u.id}>{u.name} · {u.code}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="baseline-dimension" className="block text-xs font-semibold mb-1">Chỉ tiêu / năng lực *</label><input id="baseline-dimension" value={baselineDimension} onChange={e=>setBaselineDimension(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" /></div>
            <div><label htmlFor="baseline-value" className="block text-xs font-semibold mb-1">Giá trị gốc hoặc khoảng *</label><input id="baseline-value" value={baselineValue} onChange={e=>setBaselineValue(e.target.value)} placeholder="VD: 30–40" className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" /></div>
            <div><label htmlFor="baseline-unit" className="block text-xs font-semibold mb-1">Đơn vị</label><input id="baseline-unit" value={baselineUnit} onChange={e=>setBaselineUnit(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" /></div>
            <div><label htmlFor="baseline-source" className="block text-xs font-semibold mb-1">Nguồn quan sát *</label><input id="baseline-source" value={baselineSource} onChange={e=>setBaselineSource(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" /></div>
          </div>
          <div><label htmlFor="baseline-note" className="block text-xs font-semibold mb-1">Ghi chú diễn giải</label><textarea id="baseline-note" rows={3} value={baselineNote} onChange={e=>setBaselineNote(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" /></div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E8F0]"><button type="button" onClick={()=>setBaselineOpen(false)} className="px-4 py-2 rounded-xl border text-sm">Hủy</button><button type="button" disabled={!baselineLearnerId || baselineDimension.trim().length<2 || !baselineValue.trim() || baselineSource.trim().length<2} onClick={()=>void onRunMutation(async()=>{
            const learner=courseLearners.find(u=>u.id===baselineLearnerId);
            if(!learner?.membershipId)throw new Error('Hồ sơ học viên không còn hợp lệ.');
            await apiClient.createBaseline({membershipId:learner.membershipId,courseId:course.id,learnerId:learner.id,dimension:baselineDimension.trim(),capturedDate:state.serverVnNow.date,source:baselineSource.trim(),rawText:baselineValue.trim(),unit:baselineUnit.trim(),normalizationNote:baselineNote.trim()});
            setBaselineOpen(false);setBaselineDimension('');setBaselineValue('');setBaselineUnit('');setBaselineSource('');setBaselineNote('');
          },'Đã ghi nhận hiện trạng.')} className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold disabled:opacity-50">Lưu ghi nhận</button></div>
        </div>
      </Modal>

      {/* ASSIGNMENT MODAL */}
      <Modal
        open={Boolean(refreshedAsg)}
        onClose={closeAssignment}
        title={refreshedAsg?.title || 'Bài tập'}
        subtitle={
          refreshedAsg
            ? `Hạn nộp: ${formatVnDateTime(refreshedAsg.dueDate)} · Thang điểm ${refreshedAsg.maxScore} · Trọng số ${refreshedAsg.weight}%`
            : undefined
        }
      >
        {refreshedAsg && (() => {
          const mySub = refreshedAsg.submissions.find((s) => s.learnerId === actor.id);
          return (
            <div className="space-y-5">
              {assignmentError&&<p className="border border-rose-200 bg-rose-50 rounded-xl p-3 text-sm text-rose-800" aria-live="polite">{assignmentError}</p>}
              {assignmentUncertain&&<div className="border border-amber-200 bg-amber-50 rounded-xl p-3 text-sm"><p>Chưa xác nhận được trạng thái mới nhất. Nội dung đang nhập được giữ lại. Không cần nộp lại trước khi kiểm tra.</p><button type="button" disabled={savingAssignment} className="mt-2 px-3 py-2 border rounded-lg" onClick={()=>void checkAssignment()}>Kiểm tra trạng thái bài nộp</button></div>}
              {savingAssignment&&<p role="status" className="text-sm text-[#5B6B84]">Đang lưu bài làm…</p>}
              <div className="p-4 rounded-xl bg-[#F5F6FA] border border-[#E4E8F0] space-y-2">
                <p className="text-sm text-[#24334B] leading-relaxed">{refreshedAsg.description || 'Bài tập chưa có mô tả. Người phụ trách có thể bổ sung yêu cầu trong phần tạo nội dung khóa học.'}</p>
                {refreshedAsg.instructions && (
                  <p className="text-xs text-[#5B6B84]">{refreshedAsg.instructions}</p>
                )}
                {refreshedAsg.attachments.length > 0 && (
                  <div className="pt-2 flex flex-wrap gap-2">
                    {refreshedAsg.attachments.map((file, idx) => (
                      <button
                        key={`${file.fileId || file.name}-${idx}`}
                        type="button"
                        onClick={() => void handleDownloadFile(file.fileId, file.name)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#E4E8F0] text-xs font-mono-num text-[#24334B] hover:border-[#D7193F]"
                      >
                        <Paperclip className="w-3.5 h-3.5 text-[#D7193F]" />
                        {file.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {mySub && (
                <div className="p-4 rounded-xl border border-[#E4E8F0] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#24334B]">
                      Cập nhật: {formatVnDateTime(mySub.submittedAt)}
                    </span>
                    <StatusTag label={mySub.status==='Đã nộp'?'Chờ chấm bài':mySub.status==='Nháp'?'Đang lưu nháp':mySub.status} tone={mySub.status==='Đã nộp'?'warning':mapWorkflowTone(mySub.status)} />
                  </div>
                  <div className="text-xs text-[#5B6B84]">
                    Điểm:{' '}
                    <strong className="font-mono-num text-[#24334B]">
                      {refreshedAsg.isHiddenScore
                        ? 'Đang ẩn theo cấu hình'
                        : mySub.score === null
                          ? 'Chưa chấm'
                          : `${mySub.score}/${refreshedAsg.maxScore}`}
                    </strong>
                  </div>
                  {mySub.feedback && (
                    <div className="p-3 rounded-lg bg-[#FDF2F4]/60 border border-[#F8CBD4] text-xs text-[#24334B]">
                      <strong>Phản hồi Mentor:</strong> {mySub.feedback}
                    </div>
                  )}
                </div>
              )}

              {actor.role === 'learner' && (
                <>
                  <div className="space-y-3">
                    <label htmlFor="asg-submission-text" className="block text-xs font-semibold text-[#24334B]">
                      Nội dung bài làm / Ghi chú nộp bài <span className="text-red-600">*</span>
                    </label>
                    <textarea
                      id="asg-submission-text"
                      aria-required="true"
                      readOnly={assignmentUncertain||savingAssignment||Boolean(mySub&&!['Nháp','Yêu cầu nộp lại'].includes(mySub.status))}
                      rows={4}
                      value={asgText}
                      onChange={(e) => setAsgText(e.target.value)}
                      placeholder="Nhập nội dung bài làm hoặc ghi chú đính kèm..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E4E8F0] text-sm text-[#24334B]"
                    />

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-semibold text-[#24334B]">
                          Tệp đính kèm <span className="text-red-600">*</span>
                        </span>
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E4E8F0] text-xs font-medium hover:bg-[#F5F6FA] cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-[#D7193F]" />
                          {uploadingAsgFile ? 'Đang tải lên...' : 'Chọn tệp tải lên'}
                          <input
                            type="file"
                            className="hidden"
                            disabled={assignmentUncertain||savingAssignment||uploadingAsgFile||Boolean(mySub&&!['Nháp','Yêu cầu nộp lại'].includes(mySub.status))}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void handleUploadAsgFile(file);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                      {asgFiles.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {asgFiles.map((f, idx) => (
                            <span
                              key={`${f.fileId || f.name}-${idx}`}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F5F6FA] border border-[#E4E8F0] text-xs font-mono-num"
                            >
                              {f.fileId ? (
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadFile(f.fileId, f.name)}
                                  className="hover:underline"
                                >
                                  {f.name}
                                </button>
                              ) : (
                                <span>{f.name}</span>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setAsgFiles(asgFiles.filter((_, i) => i !== idx))
                                }
                                className="text-[#D7193F] font-bold ml-1"
                                aria-label={`Bỏ tệp ${f.name}`}
                                disabled={assignmentUncertain||savingAssignment||uploadingAsgFile||Boolean(mySub&&!['Nháp','Yêu cầu nộp lại'].includes(mySub.status))}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
                    <button
                      type="button"
                      disabled={savingAssignment||uploadingAsgFile}
                      onClick={closeAssignment}
                      className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
                    >
                      Đóng
                    </button>
                    <button
                      type="button"
                      disabled={assignmentUncertain||savingAssignment||uploadingAsgFile||(!asgText.trim()&&asgFiles.length===0)||Boolean(mySub&&!['Nháp','Yêu cầu nộp lại'].includes(mySub.status))}
                      onClick={() => void saveAssignment('draft')}
                      className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium text-[#24334B] hover:bg-[#F5F6FA] disabled:opacity-50"
                    >
                      Lưu nháp
                    </button>
                    <button
                      type="button"
                      disabled={assignmentUncertain||savingAssignment||uploadingAsgFile||Boolean(mySub&&!['Nháp','Yêu cầu nộp lại'].includes(mySub.status))}
                      onClick={() => void saveAssignment('submit')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      Nộp bài
                    </button>
                  </div>
                </>
              )}
              {(actor.role === 'admin' || actor.role === 'mentor') && <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#24334B]">Bài nộp của học viên ({refreshedAsg.submissions.length})</h3>
                {refreshedAsg.submissions.length===0 && <p className="text-xs text-[#5B6B84]">Chưa có bài nộp. Học viên đã ghi danh sẽ thấy nút mở bài, lưu nháp và nộp tệp trong tài khoản của họ.</p>}
                {refreshedAsg.submissions.map(sub=><div key={sub.id} className="p-3 rounded-xl border border-[#E4E8F0] space-y-2 text-xs">
                  <div className="flex justify-between gap-2"><strong>{state.users.find(u=>u.id===sub.learnerId)?.name||sub.learnerId}</strong><StatusTag label={sub.status} tone={mapWorkflowTone(sub.status)} /></div>
                  {sub.text && <p className="whitespace-pre-wrap">{sub.text}</p>}
                  {sub.attachments.map((file,i)=><button key={`${file.fileId||file.name}-${i}`} type="button" onClick={()=>void handleDownloadFile(file.fileId,file.name)} className="block text-[#D7193F] hover:underline">{file.name}</button>)}
                  <p>Điểm: {sub.score===null?'Chưa chấm':`${sub.score}/${refreshedAsg.maxScore}`}{sub.feedback?` · ${sub.feedback}`:''}</p>
                  <button type="button" onClick={()=>{setGradingSubId(sub.id);setGradeScore(sub.score===null?'':String(sub.score));setGradeFeedback(sub.feedback||'');setGradeResubmit(false);}} className="px-3 py-1.5 rounded-lg border border-[#D7193F] text-[#D7193F] font-semibold">Chấm / nhận xét</button>
                  {gradingSubId===sub.id && <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E4E8F0]">
                    <div><label htmlFor="course-grade-score" className="block mb-1">Điểm (0 được chấp nhận)</label><input id="course-grade-score" type="number" min={0} max={refreshedAsg.maxScore} value={gradeScore} onChange={e=>setGradeScore(e.target.value)} className="w-full px-3 py-2 rounded-lg border" /></div>
                    <div><label htmlFor="course-grade-feedback" className="block mb-1">Nhận xét</label><input id="course-grade-feedback" value={gradeFeedback} onChange={e=>setGradeFeedback(e.target.value)} className="w-full px-3 py-2 rounded-lg border" /></div>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={gradeResubmit} onChange={e=>setGradeResubmit(e.target.checked)} />Yêu cầu nộp lại</label>
                    <div className="flex justify-end"><button type="button" disabled={!gradeResubmit && (gradeScore.trim()===''||Number(gradeScore)>refreshedAsg.maxScore||Number(gradeScore)<0)} onClick={()=>void onRunMutation(()=>apiClient.gradeSubmission(sub.id,{score:gradeResubmit?null:Number(gradeScore),feedback:gradeFeedback.trim(),requestResubmit:gradeResubmit}),'Đã lưu kết quả bài nộp.').then(ok=>{if(ok)setGradingSubId(null);})} className="px-3 py-2 rounded-lg bg-[#D7193F] text-white disabled:opacity-50">Lưu chấm bài</button></div>
                  </div>}
                </div>)}
              </div>}
            </div>
          );
        })()}
      </Modal>

      {/* QUIZ MODAL (Server timer, auto-save answers, MCQ + Multi + Essay) */}
      <Modal
        open={Boolean(refreshedQuiz) && !room}
        onClose={closeQuiz}
        title={refreshedQuiz?.title || 'Kiểm tra'}
        subtitle={
          refreshedQuiz
            ? `${refreshedQuiz.questions.length} câu hỏi · ${refreshedQuiz.durationMinutes} phút · Tối đa ${refreshedQuiz.maxAttempts} lượt · Ngưỡng đạt ${refreshedQuiz.passThreshold}/${refreshedQuiz.maxScore}`
            : undefined
        }
        maxWidth="max-w-2xl"
      >
        {renderQuiz()}
      </Modal>

      <Modal open={!!reviewPolicy} onClose={() => { if (!savingReviewPolicy) setReviewPolicy(null); }}
        title={reviewPolicy ? `Quyền xem lại · ${reviewPolicy.quiz.title}` : 'Quyền xem lại'}>
        {reviewPolicy && (
          <form className="space-y-4" onSubmit={async event => {
            event.preventDefault();
            if (savingReviewPolicy || (reviewPolicy.enabled && !reviewPolicy.attempts.length)) return;
            setSavingReviewPolicy(true);
            const saved = await onRunMutation(
              () => apiClient.updateQuizReviewPolicy(reviewPolicy.quiz.id, reviewPolicy.enabled ? reviewPolicy.attempts : []),
              'Đã cập nhật quyền xem lại.',
            );
            setSavingReviewPolicy(false);
            if (saved) setReviewPolicy(null);
          }}>
            <QuizReviewOptions enabled={reviewPolicy.enabled} attempts={reviewPolicy.attempts}
              hiddenScore={reviewPolicy.quiz.isHiddenScore} maxAttempts={reviewPolicy.quiz.maxAttempts}
              onToggle={enabled => setReviewPolicy({
                ...reviewPolicy, enabled, attempts: enabled ? [reviewPolicy.quiz.maxAttempts] : [],
              })}
              onAttemptsChange={attempts => setReviewPolicy({ ...reviewPolicy, attempts })} />
            <button type="submit" disabled={savingReviewPolicy || (reviewPolicy.enabled && !reviewPolicy.attempts.length)}
              className="px-4 py-2 rounded-lg bg-[#D7193F] text-white text-sm font-semibold disabled:opacity-50">
              {savingReviewPolicy ? 'Đang lưu…' : 'Lưu quyền xem lại'}
            </button>
          </form>
        )}
      </Modal>

      {/* CREATE JOURNAL WEEK MODAL */}
      <Modal
        open={newJournalOpen}
        onClose={() => setNewJournalOpen(false)}
        title="Tạo / Mở nhật ký tuần thực tập"
        subtitle="Hạn nộp và giai đoạn được xác định theo chương trình của hồ sơ, dùng giờ Việt Nam."
        maxWidth="max-w-md"
      >
        <div className="space-y-3.5">
          {actor.role === 'admin' && (
            <div>
              <label htmlFor="nj-learner" className="block text-xs font-semibold text-[#24334B] mb-1">Học viên được nhập thay *</label>
              <select
                id="nj-learner"
                value={newJournalLearnerId}
                onChange={(e) => {
                  const id=e.target.value;
                  setNewJournalLearnerId(id);
                  const learner=courseLearners.find(u=>u.id===id);
                  if(learner){
                    const week=computeRoadmapWeekInfo(learner.roadmapStartDate||learner.joinDate,state.serverVnNow.date);
                    setNewPeriodCode(week.calendarWeekCode);
                    setNewPeriodLabel(`Tuần ${week.roadmapWeekIndex}`);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              >
                <option value="">Chọn học viên trong khóa</option>
                {courseLearners.map(u=><option key={u.id} value={u.id}>{u.name} · {u.code}</option>)}
              </select>
              {courseLearners.length===0 && <p className="text-xs text-[#D7193F] mt-1">Chưa có học viên đang tham gia khóa này.</p>}
            </div>
          )}
          <div>
            <label htmlFor="nj-code" className="block text-xs font-semibold text-[#24334B] mb-1">
              Mã tuần ISO (vd: 2026-W50)
            </label>
            <input
              id="nj-code"
              type="text"
              value={newPeriodCode}
              onChange={(e) => setNewPeriodCode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
            />
          </div>
          <div>
            <label htmlFor="nj-label" className="block text-xs font-semibold text-[#24334B] mb-1">
              Nhãn tuần hiển thị
            </label>
            <input
              id="nj-label"
              type="text"
              value={newPeriodLabel}
              onChange={(e) => setNewPeriodLabel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>
          <div>
            <label htmlFor="nj-phase" className="block text-xs font-semibold text-[#24334B] mb-1">
              Giai đoạn lộ trình
            </label>
            <input
              id="nj-phase"
              type="text"
              value={newRoadmapPhase}
              onChange={(e) => setNewRoadmapPhase(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
            <button
              type="button"
              onClick={() => setNewJournalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={!newPeriodCode.trim() || !newPeriodLabel.trim() || (actor.role === 'admin' && !newJournalLearnerId)}
              onClick={() =>
                void onRunMutation(async () => {
                  await apiClient.createOrGetJournal({
                    courseId: course.id,
                    learnerId: actor.role === 'admin' ? newJournalLearnerId : undefined,
                    periodCode: newPeriodCode.trim(),
                    periodLabel: newPeriodLabel.trim(),
                    roadmapPhase: newRoadmapPhase.trim() || 'GĐ 1',
                  });
                  setNewJournalOpen(false);
                }, 'Đã mở kỳ nhật ký tuần mới.')
              }
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335]"
            >
              Khởi tạo nhật ký
            </button>
          </div>
        </div>
      </Modal>

      {/* EDIT JOURNAL + 11 KPI MODAL */}
      <Modal
        open={Boolean(editingJournal)}
        onClose={() => setEditingJournal(null)}
        title={`Nhật ký & 11 Chỉ số KPI · ${editingJournal?.periodLabel || ''}`}
        subtitle={`Revision #${editingJournal?.revision ?? 1}${actor.role === 'admin' ? ' · Quản trị nhập thay học viên; phải ghi lý do và vẫn cần duyệt riêng.' : ''} · Để trống là "Chưa nhập", nhập 0 là giá trị thực 0, hoặc đánh dấu "Không áp dụng".`}
        maxWidth="max-w-3xl"
      >
        {editingJournal && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="j-work" className="block text-xs font-semibold text-[#24334B] mb-1">
                  Công việc đã thực hiện *
                </label>
                <textarea
                  id="j-work"
                  rows={2}
                  value={jWork}
                  onChange={(e) => setJWork(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs"
                />
              </div>
              <div>
                <label htmlFor="j-res" className="block text-xs font-semibold text-[#24334B] mb-1">
                  Kết quả đạt được
                </label>
                <textarea
                  id="j-res"
                  rows={2}
                  value={jResults}
                  onChange={(e) => setJResults(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs"
                />
              </div>
              <div>
                <label htmlFor="j-block" className="block text-xs font-semibold text-[#24334B] mb-1">
                  Vướng mắc
                </label>
                <input
                  id="j-block"
                  type="text"
                  value={jBlockers}
                  onChange={(e) => setJBlockers(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs"
                />
              </div>
              <div>
                <label htmlFor="j-next" className="block text-xs font-semibold text-[#24334B] mb-1">
                  Kế hoạch tuần tới
                </label>
                <input
                  id="j-next"
                  type="text"
                  value={jNextPlan}
                  onChange={(e) => setJNextPlan(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs"
                />
              </div>
            </div>

            <div>
              <label htmlFor="j-links" className="block text-xs font-semibold text-[#24334B] mb-1">
                Liên kết minh chứng (mỗi dòng 01 link)
              </label>
              <textarea
                id="j-links"
                rows={2}
                value={jLinksText}
                onChange={(e) => setJLinksText(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-1.5 rounded-xl border border-[#E4E8F0] text-xs font-mono-num"
              />
            </div>

            {/* 11 KPI table */}
            <div className="border border-[#E4E8F0] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#FAFBFD] border-b border-[#E4E8F0] flex items-center justify-between text-xs">
                <span className="font-semibold text-[#24334B]">Bảng nhập 11 chỉ số KPI thực hành</span>
                <span className="font-mono-num text-[#24334B]">
                  Tạm tính:{' '}
                  <strong>
                    {liveKpiPreview.overallPercent !== null
                      ? `${liveKpiPreview.overallPercent}% (${liveKpiPreview.classification})`
                      : liveKpiPreview.classification}
                  </strong>
                </span>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-[#EEF1F6]">
                {KPI_DEFINITIONS.filter(def=>liveKpiPreview.metrics.find(m=>m.key===def.key)?.status!=='Không áp dụng').map((def) => {
                  const entry = jKpiMetrics[def.key] || {};
                  const isChecklist = def.rule === 'checklist_ratio';
                  const isRatio = def.rule === 'ratio';
                  const isWeighted = def.rule === 'weighted_avg';
                  const na = Boolean(entry.notApplicable);

                  return (
                    <div key={def.key} className="px-4 py-2.5 grid grid-cols-12 gap-2 items-center text-xs">
                      <div className="col-span-4">
                        <div className="font-semibold text-[#24334B]">{def.label}</div>
                        <div className="text-[11px] text-[#5B6B84] font-mono-num">
                          Mục tiêu giai đoạn: {liveKpiPreview.metrics.find(m=>m.key===def.key)?.target??'—'} {def.unit}
                        </div>
                      </div>

                      <div className="col-span-4 flex items-center gap-1.5">
                        {isChecklist ? (
                          <span className="font-mono-num text-[#5B6B84]">
                            Tự tính từ checklist đã duyệt ({courseChecklist.filter((c) => c.learnerId === editingJournal.learnerId && c.status === 'Đã duyệt').length}/{courseChecklist.filter((c) => c.learnerId === editingJournal.learnerId).length})
                          </span>
                        ) : isRatio ? (
                          <>
                            <input
                              type="number"
                              disabled={na}
                              placeholder="Tử số"
                              value={entry.numerator ?? ''}
                              onChange={(e) =>
                                setJKpiMetrics((prev) => ({
                                  ...prev,
                                  [def.key]: {
                                    ...prev[def.key],
                                    numerator: e.target.value === '' ? null : Number(e.target.value),
                                  },
                                }))
                              }
                              className="w-20 px-2 py-1 rounded-lg border border-[#E4E8F0] font-mono-num"
                            />
                            <span>/</span>
                            <input
                              type="number"
                              disabled={na}
                              placeholder="Mẫu số"
                              value={entry.denominator ?? ''}
                              onChange={(e) =>
                                setJKpiMetrics((prev) => ({
                                  ...prev,
                                  [def.key]: {
                                    ...prev[def.key],
                                    denominator: e.target.value === '' ? null : Number(e.target.value),
                                  },
                                }))
                              }
                              className="w-20 px-2 py-1 rounded-lg border border-[#E4E8F0] font-mono-num"
                            />
                          </>
                        ) : (
                          <>
                            <input
                              type="number"
                              disabled={na}
                              placeholder="Chưa nhập"
                              value={entry.value ?? ''}
                              onChange={(e) =>
                                setJKpiMetrics((prev) => ({
                                  ...prev,
                                  [def.key]: {
                                    ...prev[def.key],
                                    value: e.target.value === '' ? null : Number(e.target.value),
                                  },
                                }))
                              }
                              className="w-24 px-2 py-1 rounded-lg border border-[#E4E8F0] font-mono-num"
                            />
                            {isWeighted && (
                              <input
                                type="number"
                                disabled={na}
                                placeholder="Số phiên"
                                value={entry.weightCount ?? ''}
                                onChange={(e) =>
                                  setJKpiMetrics((prev) => ({
                                    ...prev,
                                    [def.key]: {
                                      ...prev[def.key],
                                      weightCount: e.target.value === '' ? null : Number(e.target.value),
                                    },
                                  }))
                                }
                                className="w-20 px-2 py-1 rounded-lg border border-[#E4E8F0] font-mono-num"
                              />
                            )}
                          </>
                        )}
                      </div>

                      <div className="col-span-2">
                        <input
                          type="text"
                          disabled={na}
                          placeholder="Khoảng (vd 30–40)"
                          value={entry.rangeText || ''}
                          onChange={(e) =>
                            setJKpiMetrics((prev) => ({
                              ...prev,
                              [def.key]: {
                                ...prev[def.key],
                                rangeText: e.target.value,
                              },
                            }))
                          }
                          className="w-full px-2 py-1 rounded-lg border border-[#E4E8F0] text-[11px]"
                        />
                      </div>

                      <label className="col-span-2 flex items-center gap-1.5 text-[11px] text-[#5B6B84]">
                        <input
                          type="checkbox"
                          checked={na}
                          onChange={(e) =>
                            setJKpiMetrics((prev) => ({
                              ...prev,
                              [def.key]: {
                                ...prev[def.key],
                                notApplicable: e.target.checked,
                              },
                            }))
                          }
                          className="accent-[#D7193F]"
                        />
                        Không áp dụng
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="j-reason" className="block text-xs font-semibold text-[#24334B] mb-1">
                Lý do cập nhật / Ghi chú phiên bản {actor.role === 'admin' ? '*' : ''}
              </label>
              <input
                id="j-reason"
                type="text"
                value={jReason}
                onChange={(e) => setJReason(e.target.value)}
                placeholder="VD: Cập nhật số liệu tuần và minh chứng..."
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
              <button
                type="button"
                onClick={() => setEditingJournal(null)}
                className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={actor.role === 'admin' && jReason.trim().length < 3}
                onClick={() =>
                  void onRunMutation(async () => {
                    await apiClient.transitionJournal(editingJournal.id, {
                      expectedRevision: editingJournal.revision,
                      nextStatus: actor.role === 'admin' && editingJournal.status === 'Đã gửi' ? 'Đã gửi' : 'Nháp',
                      reason: actor.role === 'admin' ? jReason.trim() : jReason.trim() || 'Lưu bản nháp nhật ký',
                      workSummary: jWork.trim(),
                      resultsSummary: jResults.trim(),
                      blockersSummary: jBlockers.trim(),
                      nextPlan: jNextPlan.trim(),
                      evidenceLinks: jLinksText
                        .split(/\r?\n/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                      kpiMetrics: jKpiMetrics,
                    });
                    setEditingJournal(null);
                  }, actor.role === 'admin' && editingJournal.status === 'Đã gửi' ? 'Đã cập nhật nhật ký đang chờ duyệt.' : 'Đã lưu nháp nhật ký KPI.')
                }
                className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium text-[#24334B] hover:bg-[#F5F6FA] disabled:opacity-50"
              >
                {actor.role === 'admin' && editingJournal.status === 'Đã gửi' ? 'Lưu cập nhật' : 'Lưu nháp'}
              </button>
              {editingJournal.status !== 'Đã gửi' && <button
                type="button"
                disabled={!jWork.trim() || (actor.role === 'admin' && jReason.trim().length < 3)}
                onClick={() =>
                  void onRunMutation(async () => {
                    await apiClient.transitionJournal(editingJournal.id, {
                      expectedRevision: editingJournal.revision,
                      nextStatus: 'Đã gửi',
                      reason: actor.role === 'admin' ? jReason.trim() : jReason.trim() || 'Gửi Mentor phê duyệt nhật ký & KPI',
                      workSummary: jWork.trim(),
                      resultsSummary: jResults.trim(),
                      blockersSummary: jBlockers.trim(),
                      nextPlan: jNextPlan.trim(),
                      evidenceLinks: jLinksText
                        .split(/\r?\n/)
                        .map((s) => s.trim())
                        .filter(Boolean),
                      kpiMetrics: jKpiMetrics,
                    });
                    setEditingJournal(null);
                  }, 'Đã gửi nhật ký KPI chờ Mentor duyệt.')
                }
                className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
              >
                {actor.role === 'admin' ? 'Lưu và gửi duyệt' : 'Gửi Mentor duyệt'}
              </button>}
            </div>
          </div>
        )}
      </Modal>

      {/* REVIEW JOURNAL WITHOUT CHANGING LEARNER CONTENT */}
      <Modal
        open={Boolean(reviewingJournal)}
        onClose={() => setReviewingJournal(null)}
        title={`Nhận xét / Duyệt nhật ký · ${reviewingJournal?.periodLabel || ''}`}
        subtitle={reviewingJournal ? `${state.users.find(u=>u.id===reviewingJournal.learnerId)?.name || 'Học viên'} · Revision #${reviewingJournal.revision}` : undefined}
      >
        {reviewingJournal && <div className="space-y-4">
          <div className="p-3 rounded-xl border border-[#E4E8F0] bg-[#FAFBFD] text-xs text-[#24334B]">
            <div className="font-semibold">{reviewingJournal.workSummary || 'Chưa nhập công việc'}</div>
            {reviewingJournal.resultsSummary && <div className="mt-1">Kết quả: {reviewingJournal.resultsSummary}</div>}
          </div>
          <div>
            <div className="text-xs font-semibold text-[#24334B] mb-1.5">Kết luận</div>
            <div className="flex flex-wrap gap-2">
              {(reviewingJournal.status === 'Đã duyệt' ? (['Mở lại'] as const) : (['Đã duyệt','Yêu cầu sửa'] as const)).map(status => (
                <button key={status} type="button" onClick={() => setJournalReviewStatus(status)}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold ${journalReviewStatus === status ? 'border-[#D7193F] bg-[#FDF2F4] text-[#D7193F]' : 'border-[#E4E8F0] text-[#5B6B84]'}`}>
                  {status}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="journal-review-reason" className="block text-xs font-semibold text-[#24334B] mb-1">Nhận xét / Lý do lưu lịch sử *</label>
            <textarea id="journal-review-reason" rows={3} value={journalReviewReason} onChange={e=>setJournalReviewReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" />
          </div>
          <div className="flex justify-end gap-2 border-t border-[#E4E8F0] pt-3">
            <button type="button" onClick={() => setReviewingJournal(null)} className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm">Hủy</button>
            <button type="button" disabled={journalReviewReason.trim().length < 3}
              onClick={() => void onRunMutation(() => apiClient.transitionJournal(reviewingJournal.id, {
                expectedRevision: reviewingJournal.revision,
                nextStatus: journalReviewStatus,
                reason: journalReviewReason.trim(),
              }), `Đã cập nhật nhật ký: ${journalReviewStatus}.`).then(ok => { if(ok) setReviewingJournal(null); })}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold disabled:opacity-50">Lưu nhận xét</button>
          </div>
        </div>}
      </Modal>

      {/* CHECKLIST EVIDENCE MODAL */}
      <Modal
        open={Boolean(editingChecklist)}
        onClose={() => setEditingChecklist(null)}
        title={`Nộp minh chứng checklist #${editingChecklist?.itemOrder || ''}`}
        subtitle={editingChecklist?.title}
        maxWidth="max-w-lg"
      >
        {editingChecklist && (
          <div className="space-y-4">
            <div>
              <label htmlFor="chk-ev-text" className="block text-xs font-semibold text-[#24334B] mb-1">
                Mô tả minh chứng / Đường dẫn thực hiện *
              </label>
              <textarea
                id="chk-ev-text"
                rows={3}
                value={chkEvidence}
                onChange={(e) => setChkEvidence(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs text-[#5B6B84]">
                {chkFileName || 'Chưa đính kèm tệp minh chứng'}
              </span>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E4E8F0] text-xs font-medium hover:bg-[#F5F6FA] cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#D7193F]" />
                {uploadingChkFile ? 'Đang tải...' : 'Tải tệp minh chứng'}
                <input
                  type="file"
                  className="hidden"
                  disabled={uploadingChkFile}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadChecklistFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
              <button
                type="button"
                onClick={() => setEditingChecklist(null)}
                className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!chkEvidence.trim() && !chkFileId}
                onClick={() =>
                  void onRunMutation(async () => {
                    await apiClient.updateChecklistItem(editingChecklist.id, {
                      status: 'Đã gửi',
                      evidenceText: chkEvidence.trim(),
                      evidenceFileId: chkFileId,
                    });
                    setEditingChecklist(null);
                  }, 'Đã gửi minh chứng checklist.')
                }
                className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
              >
                Gửi Mentor duyệt
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MENTORING TASK EVIDENCE MODAL */}
      <Modal
        open={Boolean(editingTask)}
        onClose={() => setEditingTask(null)}
        title={`Báo cáo nhiệm vụ: ${editingTask?.title || ''}`}
        maxWidth="max-w-md"
      >
        {editingTask && (
          <div className="space-y-4">
            <textarea
              rows={3}
              value={taskEvidence}
              onChange={(e) => setTaskEvidence(e.target.value)}
              placeholder="Nhập kết quả và minh chứng hoàn thành..."
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!taskEvidence.trim()}
                onClick={() =>
                  void onRunMutation(async () => {
                    await apiClient.updateMentoringTask(editingTask.id, {
                      status: 'Đã gửi',
                      evidenceText: taskEvidence.trim(),
                    });
                    setEditingTask(null);
                  }, 'Đã gửi báo cáo nhiệm vụ.')
                }
                className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
              >
                Gửi duyệt
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MAKEUP ATTENDANCE SUBMISSION MODAL */}
      <Modal
        open={Boolean(makeupTargetAttendanceId)}
        onClose={() => setMakeupTargetAttendanceId(null)}
        title="Gửi minh chứng học bù buổi đào tạo"
        subtitle="Liên kết với buổi học gốc bị vắng để giữ lịch sử gốc và không đếm trùng hai lần."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="mk-session" className="block text-xs font-semibold text-[#24334B] mb-1">
              Buổi học bù (tùy chọn)
            </label>
            <select
              id="mk-session"
              value={makeupSessionId}
              onChange={(e) => setMakeupSessionId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white"
            >
              <option value="">Tự học lại qua video/tài liệu</option>
              {courseSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="mk-note" className="block text-xs font-semibold text-[#24334B] mb-1">
              Minh chứng &amp; tóm tắt nội dung đã học bù *
            </label>
            <textarea
              id="mk-note"
              rows={3}
              value={makeupNote}
              onChange={(e) => setMakeupNote(e.target.value)}
              placeholder="VD: Đã xem lại bản ghi Buổi 2 và hoàn thành bài tóm tắt gửi Mentor..."
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
            <button
              type="button"
              onClick={() => setMakeupTargetAttendanceId(null)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={!makeupNote.trim() || !makeupTargetAttendanceId}
              onClick={() =>
                void onRunMutation(async () => {
                  await apiClient.submitMakeup({
                    missedAttendanceId: makeupTargetAttendanceId!,
                    makeupSessionId: makeupSessionId || null,
                    evidenceNote: makeupNote.trim(),
                  });
                  setMakeupTargetAttendanceId(null);
                }, 'Đã gửi yêu cầu xác nhận học bù.')
              }
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
            >
              Gửi xác nhận học bù
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
