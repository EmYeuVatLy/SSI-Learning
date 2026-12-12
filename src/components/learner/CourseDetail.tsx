import {stableShuffle} from '../../../shared/shuffle';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  History,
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
import { apiClient } from '../../services/apiClient';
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

interface CourseDetailProps {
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
  { key: 'roadmap', label: 'Lộ trình' },
  { key: 'journal_kpi', label: 'Nhật ký & KPI' },
  { key: 'checklist', label: 'Checklist' },
  { key: 'mentoring', label: 'Kèm cặp' },
  { key: 'status', label: 'Hiện trạng' },
  { key: 'history', label: 'Lịch sử' },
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
}) => {
  const [activeTab, setActiveTab] = useState<CourseTabKey>(initialTab);
  const [activeAssignment, setActiveAssignment] = useState<CourseAssignment | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<CourseQuiz | null>(null);
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);

  // Assignment modal state
  const [asgText, setAsgText] = useState('');
  const [asgFiles, setAsgFiles] = useState<AttachmentRef[]>([]);
  const [uploadingAsgFile, setUploadingAsgFile] = useState(false);

  // Quiz modal state
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number[]>>({});
  const [quizEssays, setQuizEssays] = useState<Record<string, string>>({});
  const [quizSeconds, setQuizSeconds] = useState(0);
  const [quizAutoSubmitted, setQuizAutoSubmitted] = useState(false);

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

  // Checklist edit modal
  const [editingChecklist, setEditingChecklist] = useState<ChecklistItemRow | null>(null);
  const [chkEvidence, setChkEvidence] = useState('');
  const [chkFileId, setChkFileId] = useState<string | null>(null);
  const [chkFileName, setChkFileName] = useState<string | null>(null);
  const [uploadingChkFile, setUploadingChkFile] = useState(false);

  // Mentoring task modal
  const [editingTask, setEditingTask] = useState<MentoringTaskRow | null>(null);
  const [taskEvidence, setTaskEvidence] = useState('');

  // Makeup session modal
  const [makeupTargetAttendanceId, setMakeupTargetAttendanceId] = useState<string | null>(null);
  const [makeupSessionId, setMakeupSessionId] = useState<string>('');
  const [makeupNote, setMakeupNote] = useState('');

  // Discussion state
  const [threadTitle, setThreadTitle] = useState('');
  const [threadBody, setThreadBody] = useState('');
  const [replyBodies, setReplyBodies] = useState<Record<string, string>>({});

  useEffect(() => {
    setActiveTab(initialTab);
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

  const courseLearners = useMemo(
    () => state.users.filter(u => u.role === 'learner' && u.accountStatus === 'active' && u.lifecycleStatus === 'Đang tham gia' && u.cohortId === course.cohortId && course.enrolledUserIds.includes(u.id)),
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
          (m.courseId === course.id || m.courseId === null) &&
          (actor.role !== 'learner' || m.learnerId === actor.id)
      ),
    [state.mentoringMeetings, course.id, actor.id, actor.role]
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

  const courseThreads = useMemo(
    () => state.discussionThreads.filter((t) => t.courseId === course.id),
    [state.discussionThreads, course.id]
  );

  const currentStatuses = useMemo(
    () =>
      course.currentStatuses.filter(
        (s) => actor.role !== 'learner' || s.learnerId === actor.id
      ),
    [course.currentStatuses, actor.id, actor.role]
  );

  const openAssignmentModal = (asg: CourseAssignment) => {
    const existing = asg.submissions.find((s) => s.learnerId === actor.id);
    setAsgText(existing?.text || '');
    setAsgFiles(existing?.attachments || []);
    setActiveAssignment(asg);
  };

  const openQuizModal = async (qz: CourseQuiz) => {
    setActiveQuiz(qz);
    setQuizAutoSubmitted(false);
    const inProgress = qz.attempts.find(
      (a) => a.learnerId === actor.id && a.status === 'Đang làm'
    );
    const latestSubmitted = qz.attempts
      .filter((a) => a.learnerId === actor.id && a.status !== 'Đang làm')
      .sort((a, b) => b.attemptNumber - a.attemptNumber)[0];

    if (inProgress) {
      setActiveAttemptId(inProgress.id);
      setQuizAnswers(inProgress.answers || {});
      setQuizEssays(inProgress.essayAnswers || {});
      const rem = inProgress.expiresAt
        ? Math.max(0, Math.floor((Date.parse(inProgress.expiresAt) - Date.now()) / 1000))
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

  const refreshedQuiz = activeQuiz
    ? course.quizzes.find((q) => q.id === activeQuiz.id) || activeQuiz
    : null;
  const refreshedAsg = activeAssignment
    ? course.assignments.find((a) => a.id === activeAssignment.id) || activeAssignment
    : null;

  const activeAttempt: QuizAttempt | undefined = refreshedQuiz?.attempts.find(
    (a) => a.id === activeAttemptId && a.learnerId === actor.id
  );
  const isAttemptRunning = activeAttempt?.status === 'Đang làm';

  // Server-anchored countdown timer for active quiz attempt
  useEffect(() => {
    if (!refreshedQuiz || !activeAttempt || activeAttempt.status !== 'Đang làm') return;
    const calcRem = () =>
      Math.max(0, Math.floor((Date.parse(activeAttempt.expiresAt) - Date.now()) / 1000));
    setQuizSeconds(calcRem());
    const timer = window.setInterval(() => {
      const next = calcRem();
      setQuizSeconds(next);
      if (next <= 0 && !quizAutoSubmitted) {
        setQuizAutoSubmitted(true);
        void onRunMutation(
          () => apiClient.submitQuizAttempt(activeAttempt.id),
          'Hết thời gian làm bài — hệ thống đã tự động chốt bài.'
        );
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [refreshedQuiz, activeAttempt, quizAutoSubmitted, onRunMutation]);

  const handleStartQuizAttempt = async (qz: CourseQuiz) => {
    await onRunMutation(async () => {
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
        exp ? Math.max(0, Math.floor((Date.parse(exp) - Date.now()) / 1000)) : qz.durationMinutes * 60
      );
      setQuizAutoSubmitted(false);
    });
  };

  const handleSaveQuizAnswer = async (
    attemptId: string,
    questionId: string,
    selectedIndices: number[],
    essayText: string
  ) => {
    try {
      await apiClient.saveQuizAnswer(attemptId, { questionId, selectedIndices, essayText });
    } catch {
      // Non-blocking save; final submit enforces server consistency
    }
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
    await onRunMutation(async () => {
      const res = await apiClient.getFileDownloadUrl(fileId);
      triggerSignedDownload(res.downloadUrl, res.originalName || fallbackName);
    });
  };

  const handleUploadAsgFile = async (file: File) => {
    if (!refreshedAsg) return;
    setUploadingAsgFile(true);
    try {
      const ref = await apiClient.uploadPrivateFile(file, {
        entityType: 'assignment_submission',
        entityId: refreshedAsg.id,
        courseId: course.id,
      });
      setAsgFiles((prev) => [...prev, ref]);
    } finally {
      setUploadingAsgFile(false);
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
    } finally {
      setUploadingChkFile(false);
    }
  };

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

          <div className="w-60 shrink-0 p-4 rounded-xl bg-[#F5F6FA] border border-[#E4E8F0]">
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
          </div>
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
      {activeTab === 'overview' && (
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
                            label={sub ? sub.status : 'Chưa nộp'}
                            tone={mapWorkflowTone(sub ? sub.status : 'Chưa nộp')}
                          />
                        </button>
                      );
                    })}

                    {qzs.map((q) => {
                      const att = q.attempts.find(
                        (at) => at.learnerId === actor.id && at.status !== 'Đang làm'
                      );
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => void openQuizModal(q)}
                          className="w-full text-left px-3 py-2.5 rounded-xl border border-[#E4E8F0] hover:border-[#D7193F] flex items-center justify-between gap-2 text-xs transition-colors"
                        >
                          <span className="font-medium text-[#24334B] truncate">{q.title}</span>
                          <StatusTag
                            label={
                              q.isHiddenScore && att
                                ? 'Đã nộp · Điểm ẩn'
                                : att
                                  ? `${att.status} (${att.score ?? 'Chờ'})`
                                  : `${q.durationMinutes} phút`
                            }
                            tone={att ? 'success' : 'warning'}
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
      {activeTab === 'training' && (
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

          {/* Assignments & Quizzes */}
          <div className="grid grid-cols-2 gap-6">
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
                            label={sub ? sub.status : 'Chưa nộp'}
                            tone={mapWorkflowTone(sub ? sub.status : 'Chưa nộp')}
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

            <Panel className="p-6">
              <h2 className="text-lg font-semibold text-[#24334B] mb-4">Bài kiểm tra đánh giá</h2>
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
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-semibold text-[#24334B]">{qz.title}</div>
                          <StatusTag
                            label={activeAtt ? 'Đang làm' : latestDone ? latestDone.status : 'Chưa làm'}
                            tone={mapWorkflowTone(
                              activeAtt ? 'Đang làm' : latestDone ? latestDone.status : 'Chưa nộp'
                            )}
                          />
                        </div>
                        <div className="text-xs text-[#5B6B84] flex items-center gap-3 font-mono-num">
                          <span>{qz.questions.length} câu</span>
                          <span>·</span>
                          <span>{qz.durationMinutes} phút</span>
                          <span>·</span>
                          <span>Lượt: {myAttempts.length}/{qz.maxAttempts}</span>
                        </div>
                        {qz.isHiddenScore && (
                          <div className="text-[11px] text-[#5B6B84] flex items-center gap-1">
                            <Lock className="w-3 h-3" /> Điểm bài kiểm tra này đang được ẩn theo cấu hình khóa.
                          </div>
                        )}
                        <div className="pt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => void openQuizModal(qz)}
                            className="px-3.5 py-1.5 rounded-lg bg-[#D7193F] text-white text-xs font-medium hover:bg-[#B91335]"
                          >
                            {activeAtt
                              ? 'Tiếp tục làm bài'
                              : latestDone && myAttempts.length >= qz.maxAttempts
                                ? 'Xem bài làm'
                                : latestDone
                                  ? 'Xem / Làm lượt tiếp theo'
                                  : 'Mở bài kiểm tra'}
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
                    <div key={sess.id} className="py-3.5 flex items-center justify-between gap-4">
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

          {/* Course Discussions */}
          <Panel className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#24334B]" />
              <h2 className="text-lg font-semibold text-[#24334B]">
                Thảo luận &amp; Hỏi đáp trong khóa ({courseThreads.length})
              </h2>
            </div>

            <div className="p-4 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0] space-y-2.5">
              <input
                type="text"
                value={threadTitle}
                onChange={(e) => setThreadTitle(e.target.value)}
                placeholder="Tiêu đề câu hỏi hoặc chủ đề thảo luận..."
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] bg-white text-sm"
              />
              <textarea
                rows={2}
                value={threadBody}
                onChange={(e) => setThreadBody(e.target.value)}
                placeholder="Nội dung chi tiết..."
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] bg-white text-sm"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!threadTitle.trim() || !threadBody.trim()}
                  onClick={() =>
                    void onRunMutation(async () => {
                      await apiClient.createDiscussion({
                        courseId: course.id,
                        title: threadTitle.trim(),
                        body: threadBody.trim(),
                      });
                      setThreadTitle('');
                      setThreadBody('');
                    }, 'Đã đăng chủ đề thảo luận mới.')
                  }
                  className="px-4 py-2 rounded-xl bg-[#24334B] text-white text-xs font-semibold hover:bg-[#192436] disabled:opacity-50"
                >
                  Đăng thảo luận
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {courseThreads.map((th) => {
                const posts = state.discussionPosts.filter((p) => p.threadId === th.id);
                return (
                  <div key={th.id} className="p-4 rounded-xl border border-[#E4E8F0] space-y-3">
                    <div>
                      <div className="text-sm font-semibold text-[#24334B]">{th.title}</div>
                      <div className="text-[11px] font-mono-num text-[#7A889E]">
                        {formatVnDateTime(th.createdAt)}
                      </div>
                    </div>
                    <div className="space-y-2 pl-3 border-l-2 border-[#E4E8F0]">
                      {posts.map((p) => (
                        <div key={p.id} className="text-xs text-[#24334B] space-y-0.5">
                          <p>{p.body}</p>
                          <div className="text-[10px] font-mono-num text-[#7A889E]">
                            {formatVnDateTime(p.createdAt)}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={replyBodies[th.id] || ''}
                        onChange={(e) =>
                          setReplyBodies((prev) => ({ ...prev, [th.id]: e.target.value }))
                        }
                        placeholder="Viết phản hồi..."
                        className="flex-1 px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs"
                      />
                      <button
                        type="button"
                        disabled={!(replyBodies[th.id] || '').trim()}
                        onClick={() =>
                          void onRunMutation(async () => {
                            await apiClient.replyDiscussion(th.id, (replyBodies[th.id] || '').trim());
                            setReplyBodies((prev) => ({ ...prev, [th.id]: '' }));
                          }, 'Đã gửi phản hồi.')
                        }
                        className="px-3 py-1.5 rounded-lg bg-[#D7193F] text-white text-xs font-medium disabled:opacity-50"
                      >
                        Trả lời
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 3: Lộ trình */}
      {activeTab === 'roadmap' && (
        <Panel className="p-6">
          <h2 className="text-lg font-semibold text-[#24334B] mb-4">Lộ trình học tập theo tuần</h2>
          {course.roadmap.length === 0 ? (
            <EmptyState
              title="Chưa thiết lập lộ trình chi tiết"
              description="Lộ trình từng tuần sẽ hiển thị tại đây khi quản trị khóa cập nhật."
            />
          ) : (
            <div className="divide-y divide-[#EEF1F6]">
              {course.roadmap.map((step) => (
                <div key={step.id} className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-mono-num font-semibold text-[#D7193F]">
                      {step.weekLabel}
                    </div>
                    <div className="text-[15px] font-semibold text-[#24334B]">{step.title}</div>
                    <p className="text-xs text-[#5B6B84]">{step.targetOutcome}</p>
                  </div>
                  <StatusTag label={step.status} tone={mapWorkflowTone(step.status)} />
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      {/* TAB 4: Nhật ký & KPI (11 KPI types) */}
      {activeTab === 'journal_kpi' && (
        <Panel className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[#24334B]">
                Nhật ký thực tập &amp; KPI 11 chỉ số
              </h2>
              <p className="text-xs text-[#5B6B84] mt-0.5">
                Hạn chuẩn: Chủ nhật 20:00 (giờ VN). KPI chỉ công bố chính thức sau khi Mentor phê duyệt; phân biệt giá trị 0, chưa nhập và không áp dụng.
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
                <div key={item.id} className="p-4 rounded-xl border border-[#E4E8F0] space-y-3">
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
      {activeTab === 'checklist' && (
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
              {courseChecklist.map((item) => (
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
              ))}
            </div>
          )}
        </Panel>
      )}

      {/* TAB 6: Kèm cặp */}
      {activeTab === 'mentoring' && (
        <div className="space-y-6">
          <Panel className="p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[#24334B]">
              Nhiệm vụ kèm cặp do Mentor giao ({courseTasks.length})
            </h2>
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
            <h2 className="text-lg font-semibold text-[#24334B]">
              Biên bản buổi kèm cặp ({courseMeetings.length})
            </h2>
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
                        <span className="text-sm font-semibold text-[#24334B]">{mtg.title}</span>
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
          <div>
            <h2 className="text-lg font-semibold text-[#24334B]">
              Hiện trạng năng lực &amp; quan sát thực tế (Baseline)
            </h2>
            <p className="text-xs text-[#5B6B84] mt-0.5">
              Các nhận định hiện trạng giữ nguyên khoảng ước lượng gốc (vd: 30–40) kèm nguồn đo đạc, không tự làm tròn thành số đơn.
            </p>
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

      {/* TAB 8: Lịch sử */}
      {activeTab === 'history' && (
        <Panel className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-[#24334B]" />
            <h2 className="text-lg font-semibold text-[#24334B]">
              Lịch sử cập nhật nhật ký, checklist &amp; kèm cặp
            </h2>
          </div>
          <div className="divide-y divide-[#EEF1F6]">
            {(state.historyEvents || []).filter(e=>e.courseId===course.id && (actor.role!=='learner' || e.learnerId===actor.id)).length===0 ? <p className="text-sm text-[#5B6B84] py-4">Chưa phát sinh lịch sử thay đổi trong khóa này.</p> :
              (state.historyEvents || []).filter(e=>e.courseId===course.id && (actor.role!=='learner' || e.learnerId===actor.id)).sort((a,b)=>b.at.localeCompare(a.at)).map(row=><div key={row.id} className="py-3 flex items-start justify-between gap-4 text-sm"><div><div className="font-semibold text-[#24334B]">{row.title}</div><div className="text-xs text-[#5B6B84] mt-0.5">{row.detail}</div></div><div className="text-[11px] text-[#7A889E] shrink-0">{formatVnDateTime(row.at)}</div></div>)}
          </div>
        </Panel>
      )}

      {/* ASSIGNMENT MODAL */}
      <Modal
        open={Boolean(refreshedAsg)}
        onClose={() => setActiveAssignment(null)}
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
              <div className="p-4 rounded-xl bg-[#F5F6FA] border border-[#E4E8F0] space-y-2">
                <p className="text-sm text-[#24334B] leading-relaxed">{refreshedAsg.description}</p>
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
                    <StatusTag label={mySub.status} tone={mapWorkflowTone(mySub.status)} />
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
                      Nội dung bài làm / Ghi chú nộp bài
                    </label>
                    <textarea
                      id="asg-submission-text"
                      rows={4}
                      value={asgText}
                      onChange={(e) => setAsgText(e.target.value)}
                      placeholder="Nhập nội dung bài làm hoặc ghi chú đính kèm..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E4E8F0] text-sm text-[#24334B]"
                    />

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-semibold text-[#24334B]">
                          Tệp đính kèm riêng tư (lưu trên kho bảo mật)
                        </span>
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E4E8F0] text-xs font-medium hover:bg-[#F5F6FA] cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-[#D7193F]" />
                          {uploadingAsgFile ? 'Đang tải lên...' : 'Chọn tệp tải lên'}
                          <input
                            type="file"
                            className="hidden"
                            disabled={uploadingAsgFile}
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
                      onClick={() => setActiveAssignment(null)}
                      className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
                    >
                      Đóng
                    </button>
                    <button
                      type="button"
                      disabled={!asgText.trim() && asgFiles.length === 0}
                      onClick={() =>
                        void onRunMutation(async () => {
                          await apiClient.submitAssignment(refreshedAsg.id, {
                            mode: 'draft',
                            text: asgText.trim(),
                            attachments: asgFiles,
                          });
                          setActiveAssignment(null);
                        }, 'Đã lưu nháp bài tập.')
                      }
                      className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium text-[#24334B] hover:bg-[#F5F6FA] disabled:opacity-50"
                    >
                      Lưu nháp
                    </button>
                    <button
                      type="button"
                      disabled={!asgText.trim() && asgFiles.length === 0}
                      onClick={() =>
                        void onRunMutation(async () => {
                          await apiClient.submitAssignment(refreshedAsg.id, {
                            mode: 'submit',
                            text: asgText.trim(),
                            attachments: asgFiles,
                          });
                          setActiveAssignment(null);
                        }, 'Đã nộp bài tập thành công.')
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      {mySub && mySub.status !== 'Nháp' ? 'Nộp cập nhật' : 'Nộp bài'}
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* QUIZ MODAL (Server timer, auto-save answers, MCQ + Multi + Essay) */}
      <Modal
        open={Boolean(refreshedQuiz)}
        onClose={() => setActiveQuiz(null)}
        title={refreshedQuiz?.title || 'Kiểm tra'}
        subtitle={
          refreshedQuiz
            ? `${refreshedQuiz.questions.length} câu hỏi · ${refreshedQuiz.durationMinutes} phút · Tối đa ${refreshedQuiz.maxAttempts} lượt · Ngưỡng đạt ${refreshedQuiz.passThreshold}/${refreshedQuiz.maxScore}`
            : undefined
        }
        maxWidth="max-w-2xl"
      >
        {refreshedQuiz && (() => {
          const myAttempts = refreshedQuiz.attempts.filter((a) => a.learnerId === actor.id);
          const canStartNew =
            actor.role === 'learner' &&
            !isAttemptRunning &&
            myAttempts.length < refreshedQuiz.maxAttempts;

          return (
            <div className="space-y-5">
              <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#F5F6FA] border border-[#E4E8F0]">
                <div className="flex items-center gap-2 text-xs font-medium text-[#24334B]">
                  <Timer className="w-4 h-4 text-[#D7193F]" />
                  {isAttemptRunning ? (
                    <>
                      <span>Thời gian còn lại (theo máy chủ):</span>
                      <span className="font-mono-num font-bold text-[#D7193F]">
                        {formatTimer(quizSeconds)}
                      </span>
                    </>
                  ) : activeAttempt ? (
                    <span>
                      Lượt #{activeAttempt.attemptNumber} · {activeAttempt.status}{' '}
                      {activeAttempt.submittedAt
                        ? `lúc ${formatVnDateTime(activeAttempt.submittedAt)}`
                        : ''}
                    </span>
                  ) : (
                    <span>Chưa bắt đầu lượt làm bài</span>
                  )}
                </div>

                {activeAttempt && !isAttemptRunning && (
                  <span className="text-xs font-semibold font-mono-num text-[#24334B]">
                    {refreshedQuiz.isHiddenScore
                      ? 'Điểm đang ẩn theo cấu hình khóa'
                      : `Kết quả: ${activeAttempt.score ?? 'Chờ chấm'}/${refreshedQuiz.maxScore}`}
                  </span>
                )}
              </div>

              {!activeAttempt && actor.role === 'learner' ? (
                <div className="p-6 text-center space-y-3 border border-dashed border-[#D6DCE8] rounded-xl">
                  <p className="text-sm text-[#24334B]">
                    Khi bấm <strong>Bắt đầu làm bài</strong>, đồng hồ máy chủ sẽ bắt đầu đếm ngược{' '}
                    <strong>{refreshedQuiz.durationMinutes} phút</strong> và tự động lưu từng câu trả lời vào cơ sở dữ liệu.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleStartQuizAttempt(refreshedQuiz)}
                    className="px-5 py-2.5 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335]"
                  >
                    Bắt đầu làm bài (Lượt {myAttempts.length + 1}/{refreshedQuiz.maxAttempts})
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {(refreshedQuiz.shuffleQuestions && activeAttempt ? stableShuffle(refreshedQuiz.questions,activeAttempt.id) : refreshedQuiz.questions).map((q, qIdx) => {
                    const selected = isAttemptRunning
                      ? quizAnswers[q.id] || []
                      : activeAttempt?.answers[q.id] || [];
                    const essayVal = isAttemptRunning
                      ? quizEssays[q.id] || ''
                      : activeAttempt?.essayAnswers[q.id] || '';
                    const ansRow = activeAttempt?.answerRows.find((r) => r.questionId === q.id);

                    const showReview =
                      !isAttemptRunning &&
                      Boolean(activeAttempt) &&
                      !refreshedQuiz.isHiddenScore &&
                      refreshedQuiz.allowReviewAnswers &&
                      Array.isArray(q.correctIndices);

                    return (
                      <div key={q.id} className="p-4 rounded-xl border border-[#E4E8F0] space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-semibold text-[#24334B]">
                            Câu {qIdx + 1}. {q.prompt}
                          </div>
                          <span className="text-[11px] font-mono-num text-[#5B6B84] shrink-0">
                            {q.points} đ
                          </span>
                        </div>

                        {q.questionType === 'essay' ? (
                          <div className="space-y-2">
                            <textarea
                              rows={3}
                              disabled={!isAttemptRunning}
                              value={essayVal}
                              onChange={(e) => {
                                const val = e.target.value;
                                setQuizEssays((prev) => ({ ...prev, [q.id]: val }));
                              }}
                              onBlur={() => {
                                if (isAttemptRunning && activeAttempt) {
                                  void handleSaveQuizAnswer(activeAttempt.id, q.id, [], essayVal);
                                }
                              }}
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
                              const isRight = showReview && q.correctIndices!.includes(optIdx);
                              const isWrongSelected =
                                showReview && isSelected && !q.correctIndices!.includes(optIdx);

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
                                  <input
                                    type={q.questionType === 'multi_choice' ? 'checkbox' : 'radio'}
                                    name={`quiz-${q.id}`}
                                    disabled={!isAttemptRunning}
                                    checked={isSelected}
                                    onChange={() => {
                                      if (!isAttemptRunning || !activeAttempt) return;
                                      const next =
                                        q.questionType === 'multi_choice'
                                          ? isSelected
                                            ? selected.filter((i) => i !== optIdx)
                                            : [...selected, optIdx]
                                          : [optIdx];
                                      setQuizAnswers((prev) => ({ ...prev, [q.id]: next }));
                                      void handleSaveQuizAnswer(activeAttempt.id, q.id, next, '');
                                    }}
                                    className="mt-0.5 accent-[#D7193F]"
                                  />
                                  <span className="leading-relaxed">{opt}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-[#E4E8F0]">
                <span className="text-xs text-[#5B6B84]">
                  {isAttemptRunning
                    ? 'Đáp án tự động lưu vào máy chủ khi bạn chọn.'
                    : `Lượt đã thực hiện: ${myAttempts.length}/${refreshedQuiz.maxAttempts}`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveQuiz(null)}
                    className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
                  >
                    Đóng
                  </button>
                  {canStartNew && activeAttempt && (
                    <button
                      type="button"
                      onClick={() => void handleStartQuizAttempt(refreshedQuiz)}
                      className="px-4 py-2 rounded-xl border border-[#D7193F] text-sm font-medium text-[#D7193F] hover:bg-[#FDF2F4]"
                    >
                      Làm lượt mới
                    </button>
                  )}
                  {isAttemptRunning && activeAttempt && (
                    <button
                      type="button"
                      onClick={() =>
                        void onRunMutation(
                          () => apiClient.submitQuizAttempt(activeAttempt.id),
                          'Đã nộp bài kiểm tra.'
                        )
                      }
                      className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335]"
                    >
                      Nộp bài kiểm tra
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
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
