import {ShelfActions,TrainingShelf} from './TrainingShelf';
import {CourseLearnersDialog} from './CourseLearnersDialog';
import { MaterialAccessSelect } from '../common/MaterialFile';
import { uploadMime } from '../../../shared/upload-file';
import type { MaterialAccess } from '../../../shared/material-access';
import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarRange,
  CheckSquare,
  CircleX,
  Download,
  Edit3,
  FileUp,
  Layers,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import type {
  AssignmentSubmission,
  Cohort,
  Course,
  CourseQuiz,
  LmsStoreState,
  QuizAttempt,
  SessionAttendanceRow,
  TrainingSessionRow,
  UserProfile,
} from '../../types/lms';
import { apiClient, type QuizQuestionInput } from '../../services/apiClient';
import { formatVnDate, formatVnDateTime } from '../../utils/lmsHelpers';
import { EmptyState, Modal, Panel, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';
import { QuizReviewOptions } from '../common/QuizReviewOptions';

export type CourseManagementAction = 'material' | 'assignment' | 'quiz' | 'session' | 'submissions' | 'quizzes' | 'sessions' | 'manual' | 'config';
export type CourseManagementRequest = { courseId: string; action: CourseManagementAction; itemId?: string };

interface AdminCoursesProps {
  dialogOnly?: boolean;
  managementRequest?: CourseManagementRequest | null;
  state: LmsStoreState;
  actor: UserProfile;
  onOpenCourse: (courseId: string) => void;
  onRunMutation: (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;
}

export const AdminCourses: React.FC<AdminCoursesProps> = ({
  state,
  actor,
  onOpenCourse,
  onRunMutation,
  dialogOnly = false,
  managementRequest,
}) => {
  const [query, setQuery] = useState('');
  const [learnersCourseId, setLearnersCourseId] = useState<string | null>(null);
  const learnersCourse = state.courses.find(course => course.id === learnersCourseId) || null;
  const [directoryView, setDirectoryView] = useState<'courses' | 'cohorts' | 'archive' | 'trash'>('courses');
  const [courseStatusFilter, setCourseStatusFilter] = useState('all');
  const [sessionEditor,setSessionEditor]=useState<{session:TrainingSessionRow|null;courseId:string}|null>(null);
  const [sessionTitle,setSessionTitle]=useState('');
  const [sessionStart,setSessionStart]=useState('');
  const [sessionEnd,setSessionEnd]=useState('');
  const [sessionLocation,setSessionLocation]=useState('');
  const [sessionReason,setSessionReason]=useState('');
  const [sessionError,setSessionError]=useState('');
  const [sessionSaving,setSessionSaving]=useState(false);
  const openSessionEditor=(courseId:string,session:TrainingSessionRow|null)=>{
    const localTime=(iso:string)=>new Date(new Date(iso).getTime()+7*3600000).toISOString().slice(0,16);
    setSessionEditor({courseId,session});setSessionTitle(session?.title || '');
    setSessionStart(session ? localTime(session.scheduledStart) : `${state.serverVnNow.date}T09:00`);
    setSessionEnd(session ? localTime(session.scheduledEnd) : `${state.serverVnNow.date}T10:30`);
    setSessionLocation(session?.locationOrLink || 'Phòng đào tạo chi nhánh SSI');setSessionReason('');setSessionError('');
  };
  const [selectedCohortFilter, setSelectedCohortFilter] = useState<string>('all');
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const mentors = useMemo(() => state.users.filter((u) => ['admin','mentor'].includes(u.role) && u.accountStatus === 'active' && !u.archivedAt), [state.users]);
  const [cohortModalOpen, setCohortModalOpen] = useState(false);
  const [editingCohort,setEditingCohort] = useState<Cohort|null>(null);
  const [coCode, setCoCode] = useState('');
  const [coName, setCoName] = useState('');
  const [coStart, setCoStart] = useState(state.serverVnNow.date);
  const [coEnd, setCoEnd] = useState(state.serverVnNow.date);
  const [coMentorId, setCoMentorId] = useState(mentors[0]?.id || '');
  const [coProgramId, setCoProgramId] = useState(
    state.programVersions.find((v) => v.status === 'Đang áp dụng')?.id ||
      state.programVersions[0]?.id ||
      ''
  );
  const [coStatus, setCoStatus] = useState<Cohort['status']>('Đang diễn ra');
  const [cohortError, setCohortError] = useState<string | null>(null);
  const [cloneOpen,setCloneOpen]=useState(false);
  const [cloneSourceId,setCloneSourceId]=useState(state.cohorts[0]?.id||'');
  const [cloneCode,setCloneCode]=useState('');
  const [cloneName,setCloneName]=useState('');
  const [cloneStart,setCloneStart]=useState(state.serverVnNow.date);
  const [cloneEnd,setCloneEnd]=useState(state.serverVnNow.date);
  const [cloneError,setCloneError]=useState<string|null>(null);

  // Course form fields
  const [cName, setCName] = useState('');
  const [cCode, setCCode] = useState('');
  const [cCohortId, setCCohortId] = useState(state.cohorts[0]?.id || '');
  const [cDesc, setCDesc] = useState('');
  const [cStart, setCStart] = useState(state.serverVnNow.date);
  const [cEnd, setCEnd] = useState(state.serverVnNow.date);
  const [cPass, setCPass] = useState(70);
  const [cStatus, setCStatus] = useState<Course['status']>('Đang mở');
  const [cMinMaterial,setCMinMaterial]=useState(80);
  const [cMinAttendance,setCMinAttendance]=useState(85);
  const [cRequireChecklist,setCRequireChecklist]=useState(true);
  const [cChecklistMode,setCChecklistMode]=useState<'standard'|'assignment_count'>('standard');
  const [cRequiredAssignments,setCRequiredAssignments]=useState(1);

  // Add content modal
  const [contentCourse, setContentCourse] = useState<Course | null>(null);
  const [contentKind, setContentKind] = useState<'material' | 'assignment' | 'quiz'>('material');
  const [itemTitle, setItemTitle] = useState('');
  const [matType, setMatType] = useState<
    'Tài liệu PDF' | 'Bài giảng video' | 'Quy trình nội bộ' | 'Hướng dẫn thực hành' | 'Liên kết'
  >('Tài liệu PDF');
  const [matDuration, setMatDuration] = useState('20 phút đọc');
  const [matUrl, setMatUrl] = useState('');
  const [matFile, setMatFile] = useState<File | null>(null);
  const [matAccess, setMatAccess] = useState<MaterialAccess>('download');
  const [itemDesc, setItemDesc] = useState('');
  const [itemDueAt, setItemDueAt] = useState(`${new Date(Date.parse(state.serverVnNow.date)+7*86400000).toISOString().slice(0,10)}T17:30`);
  const [quizOpensAt,setQuizOpensAt]=useState(`${state.serverVnNow.date}T00:00`);
  const [itemWeight, setItemWeight] = useState(20);
  const [itemMaxScore, setItemMaxScore] = useState(100);
  const [itemPassThreshold, setItemPassThreshold] = useState(70);
  const [itemHidden, setItemHidden] = useState(false);

  // Quiz builder fields
  const [quizDuration, setQuizDuration] = useState(15);
  const [quizMaxAttempts, setQuizMaxAttempts] = useState(2);
  const [quizAllowReview, setQuizAllowReview] = useState(false);
  const [qType, setQType] = useState<'single_choice' | 'multi_choice' | 'essay'>('single_choice');
  const [quizQuestionPrompt, setQuizQuestionPrompt] = useState('');
  const [quizOptions,setQuizOptions]=useState(['','','']);
  const [reviewAttempts,setReviewAttempts]=useState<number[]>([]);
  const [quizRubric, setQuizRubric] = useState('');
  const [quizCorrect, setQuizCorrect] = useState('A');
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestionInput[]>([]);
  const [importingQuiz, setImportingQuiz] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const readManualQuestion = (): QuizQuestionInput => {
    const opts=qType==='essay'?[]:quizOptions.map(x=>x.trim());
    while(opts.length&&!opts.at(-1))opts.pop();
    if(opts.some(x=>!x))throw new Error('Hãy nhập đủ các lựa chọn ở giữa.');;
    if(qType!=='essay' && !/^[A-Z](\s*[,;]\s*[A-Z])*$/i.test(quizCorrect.trim()))throw new Error('Đáp án đúng cần ghi A, B, C hoặc nhiều chữ ngăn cách bằng dấu phẩy.');
    const answerLetters=[...new Set(quizCorrect.toUpperCase().match(/[A-Z]/g)||[])];
    const answerIndices=answerLetters.map(letter=>letter.charCodeAt(0)-65);
    if(quizQuestionPrompt.trim().length<2)throw new Error('Cần nhập nội dung câu hỏi.');
    if(qType!=='essay' && (opts.length<2 || answerIndices.length<1 || answerIndices.some(i=>i>=opts.length) || (qType==='single_choice'&&answerIndices.length!==1)))throw new Error('Câu trắc nghiệm cần ít nhất 2 lựa chọn và đáp án đúng khớp các lựa chọn.');
    return {questionType:qType,prompt:quizQuestionPrompt.trim(),options:opts,points:1,correctIndices:qType==='essay'?[]:answerIndices,rubricNote:quizRubric.trim()};
  };

  const addManualQuestion = () => {
    try {const question=readManualQuestion();setQuizQuestions(prev=>[...prev,question]);setQuizQuestionPrompt('');setQuizOptions(['','','']);setQuizCorrect('A');setQuizRubric('');setContentError(null);}
    catch(error){setContentError(error instanceof Error?error.message:'Câu hỏi không hợp lệ.');}
  };

  // Grading & Session Attendance modal
  const [gradingItemId, setGradingItemId] = useState<string | undefined>();
  const [gradingCourse, setGradingCourse] = useState<Course | null>(null);
  const [gradingTab, setGradingTab] = useState<'submissions' | 'quizzes' | 'sessions' | 'manual'>(
    'submissions'
  );
  const [gradingSub, setGradingSub] = useState<{
    sub: AssignmentSubmission;
    maxScore: number;
    title: string;
  } | null>(null);
  const [gScore, setGScore] = useState<string>('');
  const [gFeedback, setGFeedback] = useState('');
  const [gResubmit, setGResubmit] = useState(false);

  const [gradingAttempt, setGradingAttempt] = useState<{
    quiz: CourseQuiz;
    attempt: QuizAttempt;
  } | null>(null);
  const essayRows = gradingAttempt?.attempt.answerRows.filter(row=>gradingAttempt.quiz.questions.some(q=>q.id===row.questionId&&q.questionType==='essay'))||[];

  const [essayScores, setEssayScores] = useState<Record<string, string>>({});
  const [essayFeedbacks, setEssayFeedbacks] = useState<Record<string, string>>({});
  const [overallQuizFeedback, setOverallQuizFeedback] = useState('');

  const [manualGradeTarget, setManualGradeTarget] = useState<{
    itemId: string;
    title: string;
    maxScore: number;
    learnerId: string;
  } | null>(null);
  const [manualScore, setManualScore] = useState('');
  const [manualFeedback, setManualFeedback] = useState('');
  const [manualReason, setManualReason] = useState('');

  const visibleCohorts = useMemo(() => {
    if (actor.role === 'mentor') {
      const assigned = new Set(actor.assignedCohortIds || []);
      return state.cohorts.filter((co) => assigned.has(co.id));
    }
    return state.cohorts;
  }, [state.cohorts, actor]);

  const scopedCourses = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.courses.filter((c) => {
      if (actor.role === 'mentor' && !(actor.assignedCohortIds || []).includes(c.cohortId)) {
        return false;
      }
      if (selectedCohortFilter !== 'all' && c.cohortId !== selectedCohortFilter) return false;
      if (courseStatusFilter !== 'all' && c.status !== courseStatusFilter) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q);
    });
  }, [state.courses, actor, query, selectedCohortFilter, courseStatusFilter]);

  const liveGradingCourse = useMemo(
    () =>
      gradingCourse ? state.courses.find((c) => c.id === gradingCourse.id) || gradingCourse : null,
    [state.courses, gradingCourse]
  );

  const downloadPrivateAttachment = async (fileId?: string) => {
    if (!fileId) return;
    try {
      const { downloadUrl, originalName } = await apiClient.getFileDownloadUrl(fileId);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = originalName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch(error) {
      await onRunMutation(async()=>{throw error});
    }
  };

  const openNewCohortModal = () => {
    setEditingCohort(null);
    setCoCode('');
    setCoName('');
    setCoStart(state.serverVnNow.date);
    setCoEnd(state.serverVnNow.date);
    setCoMentorId('');
    setCoProgramId(
      state.programVersions.find((v) => v.status === 'Đang áp dụng')?.id ||
        state.programVersions[0]?.id ||
        ''
    );
    setCoStatus('Đang diễn ra');
    setCohortError(null);
    setCohortModalOpen(true);
  };

  const openEditCohort = (co:Cohort) => {
    setEditingCohort(co);setCoCode(co.code);setCoName(co.name);setCoStart(co.startDate);setCoEnd(co.endDate);
    setCoMentorId('');setCoProgramId(co.programVersionId);setCoStatus(co.status);setCohortError(null);setCohortModalOpen(true);
  };

  const handleSaveCohortSubmit = async () => {
    const cleanCode = coCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,32}$/.test(cleanCode)) {
      setCohortError('Mã đợt chỉ gồm chữ in hoa, số, - hoặc _ (3–32 ký tự).');
      return;
    }
    if (!coName.trim() || coName.trim().length < 3) {
      setCohortError('Tên đợt thực tập / học việc phải có ít nhất 3 ký tự.');
      return;
    }
    if (!coStart || !coEnd || coEnd < coStart) {
      setCohortError('Ngày kết thúc đợt phải bằng hoặc sau ngày bắt đầu.');
      return;
    }
    if (!coProgramId) {
      setCohortError('Vui lòng chọn phiên bản chương trình áp dụng.');
      return;
    }
    setCohortError(null);
    setSaving(true);
    const ok = await onRunMutation(async () => {
      const payload={code:cleanCode,name:coName.trim(),programVersionId:coProgramId,startDate:coStart,endDate:coEnd,status:coStatus,mentorId:coMentorId || null};
      if(editingCohort)await apiClient.updateIntake(editingCohort.id,payload);
      else await apiClient.createIntake(payload);
    }, `${editingCohort ? 'Đã cập nhật' : 'Đã tạo'} đợt "${coName.trim()}" (${cleanCode}).`);
    setSaving(false);
    if (ok) setCohortModalOpen(false);
  };

  const openNewCourseModal = () => {
    setCMinMaterial(80);setCMinAttendance(85);setCRequireChecklist(true);
    setEditingCourse(null);
    setCName('');
    setCCode('');
    setCCohortId(
      selectedCohortFilter !== 'all' ? selectedCohortFilter : state.cohorts[0]?.id || ''
    );
    setCDesc('');
    setCStart(state.serverVnNow.date);
    setCEnd(state.serverVnNow.date);
    setCPass(70);
    setCStatus('Đang mở');
    setCMinMaterial(80);setCMinAttendance(85);setCRequireChecklist(true);setCChecklistMode('standard');setCRequiredAssignments(1);
    setFormError(null);
    setCourseModalOpen(true);
  };

  const openEditCourseModal = (course: Course) => {
    setEditingCourse(course);
    setCMinMaterial(course.completionCriteria.minMaterialPercent);setCMinAttendance(course.completionCriteria.minAttendancePercent);setCRequireChecklist(course.completionCriteria.requireChecklistApproved);setCChecklistMode(course.completionCriteria.checklistMode);setCRequiredAssignments(course.completionCriteria.requiredAssignmentCount);
    setCName(course.name);
    setCCode(course.code);
    setCCohortId(course.cohortId);
    setCDesc(course.description);
    setCStart(course.startDate);
    setCEnd(course.endDate);
    setCPass(course.passScore);
    setCStatus(course.status);
    setFormError(null);
    setCourseModalOpen(true);
  };

  const handleSaveCourseSubmit = async () => {
    if (!cName.trim() || cName.trim().length < 3) {
      setFormError('Tên khóa học phải có ít nhất 3 ký tự.');
      return;
    }
    const cleanCode = cCode.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,40}$/.test(cleanCode)) {
      setFormError('Mã khóa chỉ gồm chữ in hoa, số, - hoặc _ (3–40 ký tự).');
      return;
    }
    if (!cStart || !cEnd || cEnd < cStart) {
      setFormError('Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.');
      return;
    }
    if (cPass < 1 || cPass > 100) {
      setFormError('Ngưỡng đạt phải nằm trong khoảng 1–100.');
      return;
    }
    if (!editingCourse && !cCohortId) {
      setFormError('Vui lòng chọn đợt thực tập trước khi tạo khóa học.');
      return;
    }

    setFormError(null);
    setSaving(true);
    const ok = await onRunMutation(
      async () => {
        if (editingCourse) {
          await apiClient.updateCourse(editingCourse.id, {
            code: cleanCode,
            name: cName.trim(),
            description: cDesc.trim(),
            startDate: cStart,
            endDate: cEnd,
            passScore: cPass,
            completionCriteria:{minMaterialPercent:cMinMaterial,minAttendancePercent:cMinAttendance,requireChecklistApproved:cRequireChecklist,checklistMode:cChecklistMode,requiredAssignmentCount:cRequiredAssignments},
            status: cStatus,
          });
        } else {
          await apiClient.createCourse({
            code: cleanCode,
            name: cName.trim(),
            intakeId: cCohortId,
            description: cDesc.trim(),
            startDate: cStart,
            endDate: cEnd,
            passScore: cPass,
            completionCriteria:{minMaterialPercent:cMinMaterial,minAttendancePercent:cMinAttendance,requireChecklistApproved:cRequireChecklist,checklistMode:cChecklistMode,requiredAssignmentCount:cRequiredAssignments},
            status: cStatus,
            artworkVariant: 'crimson-grid',
          });
        }
      },
      editingCourse
        ? `Đã cập nhật cấu hình khóa "${cleanCode}".`
        : `Đã tạo khóa học "${cleanCode}" kèm 4 nhóm và 7 buổi mẫu.`
    );
    setSaving(false);
    if (ok) setCourseModalOpen(false);
  };

  const handleSaveContent = async () => {
    if (!contentCourse) return;
    if (!itemTitle.trim() || itemTitle.trim().length < 2) {
      setContentError(contentKind==='quiz'&&!itemTitle.trim() ? 'Hãy nhập tiêu đề bài kiểm tra.' : 'Vui lòng nhập tiêu đề ít nhất 2 ký tự.');
      document.getElementById('content-title')?.focus();
      return;
    }
    const stagedQuestions=[...quizQuestions];
    if (contentKind === 'quiz') {
      if(!Number.isInteger(quizDuration)||quizDuration<1||quizDuration>240){setContentError('Nhập thời lượng từ 1 đến 240 phút.');return;}
      if(!Number.isInteger(quizMaxAttempts)||quizMaxAttempts<1||quizMaxAttempts>10){setContentError('Chọn từ 1 đến 10 lượt.');return;}
      if(quizAllowReview&&!itemHidden&&!reviewAttempts.some(n=>n>=1&&n<=quizMaxAttempts)){setContentError('Chọn ít nhất một lượt được xem lại.');return;}
      if (quizQuestionPrompt.trim()) {try{stagedQuestions.push(readManualQuestion());}catch(error){setContentError(error instanceof Error?error.message:'Câu hỏi không hợp lệ.');return;}}
      if(!stagedQuestions.length){setContentError('Cần thêm hoặc nhập ít nhất một câu hỏi.');return;}
      if(stagedQuestions.length>200){setContentError('Tối đa 200 câu hỏi mỗi bài kiểm tra.');return;}
      if(stagedQuestions.some(q=>q.prompt.trim().length<2 || !Number.isFinite(q.points) || q.points<=0 || q.points>1000 || Number(q.points.toFixed(2))!==q.points || (q.questionType!=='essay' && (q.options.length<2 || q.options.some(x=>!x.trim()) || q.correctIndices.length<1 || q.correctIndices.some(i=>i<0||i>=q.options.length) || (q.questionType==='single_choice'&&q.correctIndices.length!==1))))){setContentError('Cần kiểm tra lại nội dung, lựa chọn, đáp án và điểm của từng câu.');return;}
    }

    const dueDate = new Date(`${itemDueAt}:00+07:00`);
    if(contentKind!=='material'&&!Number.isFinite(dueDate.getTime())){setContentError('Chọn ngày giờ hạn nộp hợp lệ.');return;}
    if(contentKind==='quiz'&&dueDate.getTime()<=Date.now()){setContentError('Hạn đóng kỳ kiểm tra cần ở tương lai. Thời lượng làm bài tính từ lúc học viên bấm bắt đầu.');return;}
    if(contentKind==='quiz'&&(!quizOpensAt||!Number.isFinite(Date.parse(`${quizOpensAt}:00+07:00`))||Date.parse(`${quizOpensAt}:00+07:00`)>=dueDate.getTime())){setContentError('Thời gian mở bài cần trước hạn đóng kỳ kiểm tra.');return;}
    setContentError(null);
    setSaving(true);
    const dueIso = Number.isFinite(dueDate.getTime())?dueDate.toISOString():new Date().toISOString();

    const ok = await onRunMutation(async () => {
      if (contentKind === 'material') {
        let uploadedFileId: string | null = null;
        if (matFile) {
          const uploaded = await apiClient.uploadPrivateFile(matFile, {
            entityType: 'material',
            materialAccess: matAccess,
            entityId: contentCourse.id,
            courseId: contentCourse.id,
          });
          uploadedFileId = uploaded.fileId;
        }
        await apiClient.createMaterial(contentCourse.id, {
          title: itemTitle.trim(),
          materialType: matType,
          summary: itemDesc.trim(),
          durationLabel: matDuration.trim() || '20 phút đọc',
          externalUrl: matUrl.trim() || null,
          fileId: uploadedFileId,
        });
      } else if (contentKind === 'assignment') {
        await apiClient.createAssignment({
          courseId: contentCourse.id,
          title: itemTitle.trim(),
          description: itemDesc.trim(),
          instructions: itemDesc.trim(),
          dueAt: dueIso,
          maxScore: itemMaxScore,
          passThreshold: itemPassThreshold,
          weight: itemWeight,
          isHiddenScore: itemHidden,
        });
      } else {
        await apiClient.createQuiz(contentCourse.id, {
          title: itemTitle.trim(),
          description: itemDesc.trim(),
          dueAt: dueIso,
          durationMinutes: quizDuration,
          opensAt:new Date(`${quizOpensAt}:00+07:00`).toISOString(),
          maxAttempts: quizMaxAttempts,
          maxScore: itemMaxScore,
          passThreshold: itemPassThreshold,
          weight: itemWeight,
          isHiddenScore: itemHidden,
          allowReviewAnswers: quizAllowReview && !itemHidden,
          reviewAttempts:quizAllowReview&&!itemHidden?reviewAttempts.filter(i=>i<=quizMaxAttempts):[],
          questions: stagedQuestions,
        });
      }
    }, 'Đã lưu nội dung mới vào khóa học.');

    setSaving(false);
    if (ok) {
      setContentCourse(null);
      setItemTitle('');
      setItemDesc('');
      setMatFile(null);
      setMatUrl('');
      setQuizQuestionPrompt('');
      setQuizOptions(['','','']);
      setQuizRubric('');
      setQuizCorrect('A');
      setQuizQuestions([]);
    }
  };

  // Share the existing authoring and grading workbench with the course detail.
  useEffect(() => {
    if (!managementRequest || !['admin','mentor'].includes(actor.role)) return;
    const { courseId, action, itemId } = managementRequest;
    const c = state.courses.find(c => c.id === courseId && (actor.role !== 'mentor' || (actor.assignedCohortIds || []).includes(c.cohortId)));
    if (!c) return;
    if (action === 'config') { if (actor.role === 'admin') openEditCourseModal(c); return; }
    if (action === 'session') { openSessionEditor(c.id, state.trainingSessions.find(s => s.courseId === c.id && s.id === itemId) || null); return; }
    if (action === 'material' || action === 'assignment' || action === 'quiz') {
      setContentCourse(c); setContentKind(action); setContentError(null);
      setItemTitle(''); setItemDesc(''); setMatFile(null); setMatUrl(''); setItemHidden(false);
      setMatType('Tài liệu PDF'); setMatDuration('20 phút đọc'); setItemMaxScore(100); setItemPassThreshold(70); setItemWeight(20);
      setQuizDuration(15); setQuizMaxAttempts(2); setQType('single_choice');
      setItemDueAt(new Date(Date.parse(state.serverVnNow.date) + 7*86400000).toISOString().slice(0,10)+'T17:30');
      setQuizOpensAt(state.serverVnNow.date+'T00:00'); setReviewAttempts([]); setQuizAllowReview(false);
      setQuizQuestions([]); setQuizQuestionPrompt(''); setQuizOptions(['','','']); setQuizRubric(''); setQuizCorrect('A');
      return;
    }
    setGradingCourse(c); setGradingTab(action); setGradingItemId(itemId);
    // Only explicit requests open forms; a workspace refresh must not reset edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [managementRequest]);

  return (
    <div className={dialogOnly ? 'ssi-course-management-dialogs' : 'space-y-6 ssi-v4-admin-course-directory'}>
      {!dialogOnly && <>
      <div className="ssi-v4-directory-heading flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
            Khóa học &amp; đợt
          </h1>
        </div>
        {actor.role === 'admin' && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={()=>{const source=state.cohorts.find(co=>co.id===selectedCohortFilter)||state.cohorts[0];if(!source)return;setCloneSourceId(source.id);setCloneStart(state.serverVnNow.date);setCloneEnd(new Date(Date.parse(`${state.serverVnNow.date}T00:00:00Z`)+Date.parse(`${source.endDate}T00:00:00Z`)-Date.parse(`${source.startDate}T00:00:00Z`)).toISOString().slice(0,10));setCloneCode('');setCloneName('');setCloneError(null);setCloneOpen(true);}} disabled={!state.cohorts.length} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E4E8F0] bg-white text-[#24334B] text-sm font-semibold disabled:opacity-50"><Layers className="w-4 h-4" />Sao chép đợt</button>
            <button
              type="button"
              onClick={openNewCohortModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E4E8F0] bg-white text-[#24334B] text-sm font-semibold hover:border-[#D7193F] hover:text-[#D7193F] whitespace-nowrap"
            >
              <CalendarRange className="w-4 h-4" />
              Tạo đợt thực tập/học việc
            </button>
            <button
              type="button"
              onClick={openNewCourseModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Tạo khóa học mới
            </button>
          </div>
        )}
      </div>

      <div className="ssi-course-summary" aria-label="Tổng quan khóa học và đợt">
        {[
          ['Đợt thực tập', visibleCohorts.length, `${visibleCohorts.filter(c=>c.status==='Đang diễn ra').length} đang diễn ra`],
          ['Khóa học', scopedCourses.length, 'Khóa theo bộ lọc'],
          ['Học viên', new Set(scopedCourses.flatMap((course) => course.enrolledUserIds)).size, 'Người đã ghi danh'],
          ['Chờ chấm', scopedCourses.reduce((count, course) => count + course.quizzes.reduce((n,q)=>n+q.attempts.filter(a=>(a.status==='Đã nộp'||a.status==='Hết giờ tự chốt')&&a.score==null).length,0), 0), 'Lượt kiểm tra chờ chấm'],
        ].map(([label, value, description]) => (
          <Panel key={label} className="ssi-course-summary-item">
            <span>{label}</span>
            <strong className="font-mono-num">{value}</strong>
            <small>{description}</small>
          </Panel>
        ))}
      </div>

      <div className="ssi-v4-directory-tabs" role="group" aria-label="Danh mục khóa học và đợt">
        {([
          {id:'cohorts',label:'Đợt thực tập',count:visibleCohorts.length},
          {id:'courses',label:'Khóa học',count:state.courses.filter(c=>actor.role!=='mentor'||(actor.assignedCohortIds||[]).includes(c.cohortId)).length},
          ...(actor.role==='admin' ? [
            {id:'archive',label:'Kho lưu trữ',count:state.shelf.filter(x=>x.state==='archive').length},
            {id:'trash',label:'Thùng rác',count:state.shelf.filter(x=>x.state==='trash').length}
          ] : [])
        ] as {id:'courses'|'cohorts'|'archive'|'trash';label:string;count:number}[]).map(item=>
          <button type="button" key={item.id} aria-pressed={directoryView===item.id} onClick={()=>setDirectoryView(item.id)}>
            {item.label} <span className="ssi-v4-count">({item.count})</span>
          </button>
        )}
      </div>
      {actor.role==='admin'&&(directoryView==='archive'||directoryView==='trash')&&
        <TrainingShelf items={state.shelf} run={onRunMutation} selected={directoryView} hideControls/>}
      {/* Cohorts Strip */}
      {directoryView==='cohorts'&&<Panel className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#24334B]">
            <Layers className="w-4 h-4 text-[#D7193F]" />
            <span>Các đợt thực tập / học việc ({visibleCohorts.length})</span>
          </div>
          {actor.role==='admin' && selectedCohortFilter!=='all' && <button className="text-xs font-semibold text-[#D7193F]" onClick={()=>{const co=state.cohorts.find(x=>x.id===selectedCohortFilter);if(co)openEditCohort(co);}}>Sửa thông tin đợt đang chọn</button>}
          {selectedCohortFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedCohortFilter('all')}
              className="text-xs font-medium text-[#D7193F] hover:underline"
            >
              Xem khóa học tất cả các đợt
            </button>
          )}
        </div>

        {visibleCohorts.length === 0 ? (
          <p className="text-xs text-[#5B6B84]">Chưa có đợt thực tập nào được khởi tạo.</p>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            {visibleCohorts.map((co) => {
              const prog = state.programVersions.find((p) => p.id === co.programVersionId);
              const courseCount = state.courses.filter((c) => c.cohortId === co.id).length;
              const active = selectedCohortFilter === co.id;
              return (
                <div key={co.id} data-intake-id={co.id} className="min-w-0 space-y-1">
                <button
                  type="button"
                  onClick={() => {setSelectedCohortFilter(active ? 'all' : co.id);setDirectoryView('courses');}}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                    active
                      ? 'border-[#D7193F] bg-[#FDF2F4]/50'
                      : 'border-[#E4E8F0] bg-[#FAFBFD] hover:border-[#C9D2E3]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-xs font-bold text-[#24334B]">
                      {co.code}
                    </span>
                    <StatusTag
                      label={co.status}
                      tone={
                        co.status === 'Đang diễn ra'
                          ? 'success'
                          : co.status === 'Sắp khai giảng'
                            ? 'warning'
                            : 'neutral'
                      }
                    />
                  </div>
                  <div className="text-sm font-semibold text-[#24334B] mt-1 line-clamp-1">
                    {co.name}
                  </div>
                  <div className="text-[11px] text-[#5B6B84] mt-1 font-mono-num">
                    {formatVnDate(co.startDate)} – {formatVnDate(co.endDate)} · {courseCount} khóa
                  </div>
                  <div className="text-[11px] text-[#5B6B84] mt-0.5 truncate">
                    Mentor: {co.mentorName} · {prog?.versionCode || 'Khung chuẩn'}
                  </div>
                </button>
                {actor.role==='admin'&&<div className="flex gap-2 flex-wrap items-center">
                  <button type="button" className="text-xs font-semibold p-2" onClick={()=>openEditCohort(co)}>Sửa đợt</button>
                  <ShelfActions item={{kind:'intake',id:co.id,name:co.name,code:co.code,state:'active'}} run={onRunMutation} onDone={()=>setSelectedCohortFilter('all')}/>
                </div>}
                </div>
              );
            })}
          </div>
        )}
      </Panel>}

      {/* Filters */}
      {directoryView==='courses'&&<><div className="ssi-v4-directory-filters flex flex-wrap items-center gap-3">
        <div className="relative w-72">
          <Search className="w-4 h-4 text-[#56657A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Tìm kiếm khóa học theo tên hoặc mã"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên hoặc mã khóa..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E4E8F0] bg-white text-sm"
          />
        </div>
        <select
          aria-label="Lọc khóa học theo đợt thực tập"
          value={selectedCohortFilter}
          onChange={(e) => setSelectedCohortFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-[#E4E8F0] bg-white text-sm text-[#24334B]"
        >
          <option value="all">Tất cả các đợt</option>
          {visibleCohorts.map((co) => (
            <option key={co.id} value={co.id}>
              {co.code} · {co.name}
            </option>
          ))}
        </select>
        <select aria-label="Lọc khóa học theo trạng thái" value={courseStatusFilter}
          onChange={e=>setCourseStatusFilter(e.target.value)} className="px-3.5 py-2 rounded-xl border border-[#E4E8F0] bg-white text-sm text-[#24334B]">
          <option value="all">Tất cả trạng thái</option>
          {Array.from(new Set(state.courses.filter(c=>actor.role!=='mentor'||(actor.assignedCohortIds||[]).includes(c.cohortId)).map(c=>c.status))).map(status=><option key={status} value={status}>{status}</option>)}
        </select>
        <button type="button" className="ssi-v4-reset-filter" onClick={()=>{setQuery('');setSelectedCohortFilter('all');setCourseStatusFilter('all');}}>Đặt lại</button>
      </div>

      {/* Course List */}
      {scopedCourses.length === 0 ? (
        <EmptyState
          title="Không tìm thấy khóa học phù hợp"
          description="Thay đổi bộ lọc hoặc tạo khóa học mới cho đợt thực tập."
          actionLabel={actor.role === 'admin' ? 'Tạo khóa học mới' : undefined}
          onAction={actor.role === 'admin' ? openNewCourseModal : undefined}
        />
      ) : (
        <div className="space-y-4">
          <Panel className="ssi-course-table-panel overflow-hidden">
            <h2 className="ssi-course-table-title">Khóa học</h2>
            <div className="overflow-x-auto" role="region" aria-label="Danh sách khóa học">
              <table className="ssi-course-table">
                <thead><tr>
                  <th>Khóa học</th><th>Đợt</th><th>Sĩ số</th><th>Học liệu</th>
                  <th>Bài tập</th><th>Kiểm tra</th><th>Trạng thái</th><th>Thao tác</th>
                </tr></thead>
                <tbody>{scopedCourses.map((course) => (
                  <tr key={course.id}>
                    <td><button type="button" onClick={() => onOpenCourse(course.id)} className="ssi-course-link">{course.name}</button><small>{course.code}</small></td>
                    <td>{course.cohortName}</td>
                    <td className="font-mono-num">{course.enrolledUserIds.length}</td>
                    <td className="font-mono-num">{course.materials.length}</td>
                    <td className="font-mono-num">{course.assignments.length}</td>
                    <td className="font-mono-num">{course.quizzes.length}</td>
                    <td><StatusTag label={course.status} tone={mapWorkflowTone(course.status)} /></td>
                    <td><div className="ssi-course-table-actions">
                      <button type="button" onClick={() => onOpenCourse(course.id)} className="ssi-course-open">Mở khóa</button>
                      <details className="v4-course-action-menu" onClick={event=>{if((event.target as HTMLElement).closest('button.ssi-course-edit'))event.currentTarget.open=false;}}>
                        <summary aria-label={`Thao tác khác · ${course.code}`} title="Thao tác khác">⋯</summary>
                        <div className="v4-course-action-items">
                      {actor.role === 'admin' && <button type="button" onClick={() => openEditCourseModal(course)} className="ssi-course-edit">Sửa</button>}
                      {actor.role === 'admin' && <button type="button" onClick={() => setLearnersCourseId(course.id)} className="ssi-course-edit">Học viên</button>}
                      <button type="button" onClick={() => setExpandedCourseId((current) => current === course.id ? null : course.id)} className="ssi-course-edit" aria-expanded={expandedCourseId === course.id} aria-controls={`course-detail-${course.id}`}>{expandedCourseId === course.id ? 'Ẩn chi tiết' : 'Chi tiết'}</button>
                      {actor.role === 'admin' && <ShelfActions item={{kind:'course',id:course.id,name:course.name,code:course.code,state:'active'}} run={onRunMutation}/>}
                        </div>
                      </details>
                    </div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <p className="ssi-course-table-footer">Hiển thị {scopedCourses.length} khóa học</p>
          </Panel>
          <div className="ssi-course-cards">
          {scopedCourses.map((course) => {
            const pendingSubs = course.assignments.reduce(
              (sum, a) => sum + a.submissions.filter((s) => s.status === 'Đã nộp').length,
              0
            );
            const pendingEssay = course.quizzes.reduce(
              (sum, q) => sum + q.attempts.filter((at) => at.status === 'Đã nộp' || at.status === 'Hết giờ tự chốt').length,
              0
            );

            return (
              <Panel key={course.id} id={`course-detail-${course.id}`} className={`p-5 ssi-course-detail ${expandedCourseId === course.id ? 'is-expanded' : ''}`} data-course-id={course.id}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 max-w-2xl">
                    <div className="flex items-center gap-2 text-xs text-[#5B6B84]">
                      <BookOpen className="w-4 h-4 text-[#D7193F]" />
                      <span className="font-mono-num font-semibold text-[#24334B]">
                        {course.code}
                      </span>
                      <StatusTag label={course.status} tone={mapWorkflowTone(course.status)} />
                      <span>·</span>
                      <span>{course.cohortName}</span>
                      <span>·</span>
                      <span className="font-mono-num">
                        {formatVnDate(course.startDate)} – {formatVnDate(course.endDate)}
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold text-[#24334B]">{course.name}</h2>
                    <p className="text-xs text-[#5B6B84] leading-relaxed">{course.description}</p>
                    <div className="pt-1 flex flex-wrap items-center gap-4 text-xs text-[#5B6B84]">
                      <span>
                        Sĩ số:{' '}
                        <strong className="font-mono-num text-[#24334B]">
                          {course.enrolledUserIds.length}
                        </strong>
                      </span>
                      <span>
                        Học liệu:{' '}
                        <strong className="font-mono-num text-[#24334B]">
                          {course.materials.length}
                        </strong>
                      </span>
                      <span>
                        Bài tập:{' '}
                        <strong className="font-mono-num text-[#24334B]">
                          {course.assignments.length}
                        </strong>
                      </span>
                      <span>Kiểm tra: <strong className="font-mono-num text-[#24334B]">{course.quizzes.length}</strong></span>
                      <span>Checklist: <strong className="text-[#24334B]">{course.completionCriteria.checklistMode==='assignment_count'?`${course.completionCriteria.requiredAssignmentCount} bài đã chấm`:'20 bước minh chứng'}</strong></span>
                      <span>
                        Ngưỡng đạt:{' '}
                        <strong className="font-mono-num text-[#24334B]">
                          {course.passScore}/100
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {actor.role === 'admin' && <button type="button" onClick={() => setLearnersCourseId(course.id)} className="inline-flex items-center gap-1.5 min-h-11 px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs font-medium text-[#24334B] hover:border-[#D7193F]"><Users className="w-4 h-4" /> Quản lý học viên</button>}
                    {actor.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => openEditCourseModal(course)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs font-medium text-[#24334B] hover:border-[#D7193F]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Sửa cấu hình
                      </button>
                    )}
                    {actor.role==='admin'&&<ShelfActions item={{kind:'course',id:course.id,name:course.name,code:course.code,state:'active'}} run={onRunMutation}/>}
                    {(actor.role === 'admin' || actor.role === 'mentor') && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setContentCourse(course);
                            setContentKind('material');
                            setMatFile(null);
                            setMatAccess('download');
                            setMatUrl('');
                            setItemTitle('');
                            setItemDesc('');
                            setContentError(null);
                            setItemDueAt(`${new Date(Date.parse(state.serverVnNow.date)+7*86400000).toISOString().slice(0,10)}T17:30`);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs font-medium text-[#24334B] hover:border-[#D7193F]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Thêm học liệu
                        </button>
                        <button type="button" onClick={()=>{setContentCourse(course);setContentKind('assignment');setItemTitle('');setContentError(null);setItemDueAt(`${new Date(Date.parse(state.serverVnNow.date)+7*86400000).toISOString().slice(0,10)}T17:30`);}} className="px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs font-medium">Tạo bài nộp tệp</button>
                        <button type="button" onClick={()=>{setContentCourse(course);setContentKind('quiz');setReviewAttempts([]);setQuizAllowReview(false);setQuizOptions(['','','']);setQuizCorrect('A');setItemTitle('');setQuizQuestions([]);setQuizQuestionPrompt('');setContentError(null);setItemDueAt(`${new Date(Date.parse(state.serverVnNow.date)+7*86400000).toISOString().slice(0,10)}T17:30`);}} className="px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs font-medium">Tạo kỳ kiểm tra / tự luận</button>
                        <button
                          type="button"
                          onClick={() => {
                            setGradingCourse(course); setGradingItemId(undefined);
                            setGradingTab('submissions');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D7193F]/40 bg-[#FDF2F4] text-xs font-semibold text-[#D7193F] hover:bg-[#FBE4E8]"
                        >
                          <CheckSquare className="w-3.5 h-3.5" />
                          Chấm bài &amp; Điểm danh
                          {(pendingSubs > 0 || pendingEssay > 0) && (
                            <span className="font-mono-num px-1.5 py-0.5 rounded bg-[#D7193F] text-white text-[10px]">
                              {pendingSubs + pendingEssay}
                            </span>
                          )}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenCourse(course.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#24334B] text-white text-xs font-semibold hover:bg-[#192436]"
                    >
                      Mở khóa học
                    </button>
                  </div>
                </div>
              </Panel>
            );
          })}
          </div>
        </div>
      )}</>}

      </>}
      {actor.role === 'admin' && <CourseLearnersDialog key={learnersCourseId || 'closed'} course={learnersCourse} users={state.users} onClose={() => setLearnersCourseId(null)} onRunMutation={onRunMutation} />}
      {/* CREATE COHORT MODAL */}
      <Modal open={cloneOpen} onClose={()=>setCloneOpen(false)} title="Sao chép cấu trúc đợt thực tập" subtitle="Tạo đợt và khóa học mới ở trạng thái nháp. Không sao chép thành viên, bài nộp, điểm hay lịch sử." maxWidth="max-w-md">
        <div className="space-y-3">
          {cloneError && <p className="text-xs text-[#B91335]">{cloneError}</p>}
          <div><label htmlFor="clone-source" className="block text-xs font-semibold mb-1">Đợt làm mẫu *</label><select id="clone-source" value={cloneSourceId} onChange={e=>{setCloneSourceId(e.target.value);const source=state.cohorts.find(co=>co.id===e.target.value);if(source)setCloneEnd(new Date(Date.parse(`${cloneStart}T00:00:00Z`)+Date.parse(`${source.endDate}T00:00:00Z`)-Date.parse(`${source.startDate}T00:00:00Z`)).toISOString().slice(0,10));}} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm">{state.cohorts.map(co=><option key={co.id} value={co.id}>{co.code} · {co.name}</option>)}</select></div>
          <div><label htmlFor="clone-code" className="block text-xs font-semibold mb-1">Mã đợt mới *</label><input id="clone-code" value={cloneCode} onChange={e=>setCloneCode(e.target.value.toUpperCase())} placeholder="VD: K13B-2027" className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" /></div>
          <div><label htmlFor="clone-name" className="block text-xs font-semibold mb-1">Tên đợt mới *</label><input id="clone-name" value={cloneName} onChange={e=>setCloneName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" /></div>
          <div className="grid grid-cols-2 gap-2"><div><label htmlFor="clone-start" className="block text-xs font-semibold mb-1">Ngày bắt đầu *</label><input id="clone-start" type="date" value={cloneStart} onChange={e=>{setCloneStart(e.target.value);const source=state.cohorts.find(co=>co.id===cloneSourceId);if(source&&e.target.value)setCloneEnd(new Date(Date.parse(`${e.target.value}T00:00:00Z`)+Date.parse(`${source.endDate}T00:00:00Z`)-Date.parse(`${source.startDate}T00:00:00Z`)).toISOString().slice(0,10));}} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" /></div><div><label htmlFor="clone-end" className="block text-xs font-semibold mb-1">Ngày kết thúc *</label><input id="clone-end" type="date" value={cloneEnd} onChange={e=>setCloneEnd(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" /></div></div>
          <p className="text-[11px] text-[#5B6B84]">Bài tập, đề kiểm tra, đáp án và lịch học được chuyển ngày theo đợt mới. Tệp học liệu riêng tư cần tải lại sau khi sao chép.</p>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E8F0]"><button type="button" onClick={()=>setCloneOpen(false)} className="px-4 py-2 rounded-xl border text-sm">Hủy</button><button type="button" disabled={saving||!cloneSourceId||!cloneCode.trim()||!cloneName.trim()||!cloneStart||!cloneEnd} onClick={()=>{
            if(cloneEnd<cloneStart){setCloneError('Ngày kết thúc phải sau ngày bắt đầu.');return;}setCloneError(null);setSaving(true);
            void onRunMutation(()=>apiClient.cloneIntake(cloneSourceId,{code:cloneCode.trim(),name:cloneName.trim(),startDate:cloneStart,endDate:cloneEnd}), 'Đã sao chép cấu trúc đợt. Kiểm tra khóa học nháp và tải lại tệp học liệu trước khi mở.').then(ok=>{setSaving(false);if(ok)setCloneOpen(false);});
          }} className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold disabled:opacity-50">Tạo bản sao</button></div>
        </div>
      </Modal>

      <Modal
        open={cohortModalOpen}
        onClose={() => setCohortModalOpen(false)}
        title={editingCohort ? `Sửa đợt: ${editingCohort.code}` : "Tạo đợt thực tập / học việc mới"}
        subtitle="Lưu trực tiếp vào cơ sở dữ liệu và hiển thị ngay để chọn khi tạo khóa học."
      >
        <div className="space-y-4">
          {cohortError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {cohortError}
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="cohort-code" className="block text-xs font-semibold text-[#24334B] mb-1">
                Mã đợt (duy nhất) *
              </label>
              <input
                id="cohort-code"
                type="text"
                value={coCode}
                onChange={(e) => setCoCode(e.target.value)}
                placeholder="VD: K13A-2027"
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num uppercase"
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="cohort-name" className="block text-xs font-semibold text-[#24334B] mb-1">
                Tên đợt thực tập / học việc *
              </label>
              <input
                id="cohort-name"
                type="text"
                value={coName}
                onChange={(e) => setCoName(e.target.value)}
                placeholder="VD: Đợt Thực tập K13A · Chi nhánh HCM"
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cohort-start" className="block text-xs font-semibold text-[#24334B] mb-1">
                Ngày bắt đầu *
              </label>
              <input
                id="cohort-start"
                type="date"
                value={coStart}
                onChange={(e) => setCoStart(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="cohort-end" className="block text-xs font-semibold text-[#24334B] mb-1">
                Ngày kết thúc *
              </label>
              <input
                id="cohort-end"
                type="date"
                value={coEnd}
                onChange={(e) => setCoEnd(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cohort-mentor" className="block text-xs font-semibold text-[#24334B] mb-1">
                Thêm mentor phụ trách (tùy chọn)
              </label>
              <select
                id="cohort-mentor"
                value={coMentorId}
                onChange={(e) => setCoMentorId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white"
              >
                <option value="">-- Chưa phân công ngay --</option>
                {mentors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.department})
                  </option>
                ))}
              </select>
              {mentors.length===0&&<p className="text-xs text-[#B91335] mt-1">Chưa có tài khoản Mentor đang hoạt động. Tạo Mentor trong mục Nhân sự &amp; ghi danh trước khi phân công.</p>}
            </div>
            <div>
              <label htmlFor="cohort-status" className="block text-xs font-semibold text-[#24334B] mb-1">
                Trạng thái đợt
              </label>
              <select
                id="cohort-status"
                value={coStatus}
                onChange={(e) => setCoStatus(e.target.value as Cohort['status'])}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white"
              >
                <option value="Sắp khai giảng">Sắp khai giảng</option>
                <option value="Đang diễn ra">Đang diễn ra</option>
                <option value="Đã kết thúc">Đã kết thúc</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="cohort-program" className="block text-xs font-semibold text-[#24334B] mb-1">
              Phiên bản chương trình áp dụng *
            </label>
            <select
              id="cohort-program"
              value={coProgramId}
              onChange={(e) => setCoProgramId(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white"
            >
              {state.programVersions.map((ver) => (
                <option key={ver.id} value={ver.id}>
                  {ver.versionCode} · {ver.title} ({ver.status})
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
            <button
              type="button"
              onClick={() => setCohortModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveCohortSubmit()}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
            >
              {saving ? 'Đang lưu...' : editingCohort ? 'Lưu thay đổi đợt' : 'Lưu đợt mới'}
            </button>
          </div>
        </div>
      </Modal>

      {/* CREATE / EDIT COURSE MODAL */}
      <Modal
        open={courseModalOpen}
        onClose={() => setCourseModalOpen(false)}
        title={editingCourse ? `Sửa khóa học: ${editingCourse.code}` : 'Tạo khóa học mới'}
        subtitle="Khi tạo mới, hệ thống tự khởi tạo 4 nhóm nội dung và 7 buổi đào tạo chuẩn."
      >
        <div className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="course-name" className="block text-xs font-semibold text-[#24334B] mb-1">
                Tên khóa học *
              </label>
              <input
                id="course-name"
                type="text"
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="VD: Kỹ năng Tư vấn & Giao dịch Cơ sở"
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              />
            </div>
            <div>
              <label htmlFor="course-code" className="block text-xs font-semibold text-[#24334B] mb-1">
                Mã khóa *
              </label>
              <input
                id="course-code"
                type="text"
                value={cCode}
                onChange={(e) => setCCode(e.target.value)}
                placeholder="SSI-CORE-101"
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="course-cohort" className="block text-xs font-semibold text-[#24334B] mb-1">
                Thuộc đợt thực tập *
              </label>
              <select
                id="course-cohort"
                disabled={Boolean(editingCourse)}
                value={cCohortId}
                onChange={(e) => setCCohortId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white disabled:bg-[#F5F6FA]"
              >
                {state.cohorts.map((co) => (
                  <option key={co.id} value={co.id}>
                    {co.code} · {co.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="course-status" className="block text-xs font-semibold text-[#24334B] mb-1">
                Trạng thái khóa
              </label>
              <select
                id="course-status"
                value={cStatus}
                onChange={(e) => setCStatus(e.target.value as Course['status'])}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white"
              >
                <option value="Đang mở">Đang mở</option>
                <option value="Nháp">Nháp</option>
                <option value="Đã đóng">Đã đóng</option>
                {cStatus==='Lưu trữ'&&<option value="Lưu trữ">Lưu trữ (trạng thái cũ)</option>}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="course-start" className="block text-xs font-semibold text-[#24334B] mb-1">
                Ngày bắt đầu *
              </label>
              <input
                id="course-start"
                type="date"
                value={cStart}
                onChange={(e) => setCStart(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="course-end" className="block text-xs font-semibold text-[#24334B] mb-1">
                Ngày kết thúc *
              </label>
              <input
                id="course-end"
                type="date"
                value={cEnd}
                onChange={(e) => setCEnd(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="course-pass" className="block text-xs font-semibold text-[#24334B] mb-1">
                Ngưỡng đạt (/100)
              </label>
              <input
                id="course-pass"
                type="number"
                min={1}
                max={100}
                value={cPass}
                onChange={(e) => setCPass(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
          </div>

          <fieldset className="border border-[#E4E8F0] rounded-xl p-4 space-y-3 text-xs">
            <legend className="font-semibold text-[#24334B] px-1">Điều kiện hoàn thành khóa</legend>
            <div className="grid grid-cols-2 gap-3"><label>Học liệu tối thiểu (%)<input aria-label="Học liệu tối thiểu (%)" type="number" min={0} max={100} value={cMinMaterial} onChange={e=>setCMinMaterial(Number(e.target.value))} className="w-full border rounded-lg p-2 mt-1"/></label><label>Điểm danh tối thiểu (%)<input aria-label="Điểm danh tối thiểu (%)" type="number" min={0} max={100} value={cMinAttendance} onChange={e=>setCMinAttendance(Number(e.target.value))} className="w-full border rounded-lg p-2 mt-1"/></label></div>
            <label>Kiểu checklist<select aria-label="Kiểu checklist" value={cChecklistMode} onChange={e=>setCChecklistMode(e.target.value as 'standard'|'assignment_count')} className="w-full border rounded-lg p-2 mt-1"><option value="standard">20 bước minh chứng</option><option value="assignment_count">Số bài tập đã nộp và được chấm</option></select></label>
            {cChecklistMode==='standard' ? <label className="flex gap-2 items-center"><input type="checkbox" checked={cRequireChecklist} onChange={e=>setCRequireChecklist(e.target.checked)}/>Yêu cầu duyệt đủ checklist minh chứng</label> : <label>Số bài cần hoàn thành<input aria-label="Số bài cần hoàn thành" type="number" min={1} max={100} value={cRequiredAssignments} onChange={e=>setCRequiredAssignments(Number(e.target.value))} className="w-full border rounded-lg p-2 mt-1"/></label>}
            <p className="text-[#5B6B84]">Điểm học tập phải đủ điều kiện chốt; trạng thái xem học liệu không thay thế điểm danh hoặc KPI.</p>
          </fieldset>
          <div>
            <label htmlFor="course-desc" className="block text-xs font-semibold text-[#24334B] mb-1">
              Mô tả khóa học
            </label>
            <textarea
              id="course-desc"
              rows={2}
              value={cDesc}
              onChange={(e) => setCDesc(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
            <button
              type="button"
              onClick={() => setCourseModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveCourseSubmit()}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
            >
              {saving ? 'Đang lưu...' : editingCourse ? 'Lưu thay đổi' : 'Tạo khóa học'}
            </button>
          </div>
        </div>
      </Modal>

      {/* ADD MATERIAL / ASSIGNMENT / QUIZ MODAL */}
      <Modal
        open={Boolean(contentCourse)}
        onClose={() => setContentCourse(null)}
        title={`${contentKind==='material'?'Thêm học liệu':contentKind==='assignment'?'Tạo bài nộp tệp':'Tạo kỳ kiểm tra / tự luận'}: ${contentCourse?.code || ''}`}
        subtitle={contentKind==='quiz'?'Tạo đề có câu hỏi, thời lượng và lượt làm riêng.':contentKind==='material'?'Đính kèm tệp để chọn quyền xem và tải xuống của học viên.':'Học viên nộp nội dung hoặc tệp và nhận phản hồi từ người phụ trách.'}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          {contentCourse&&<div className="rounded-xl bg-[#F5F6FA] border border-[#E4E8F0] p-4 space-y-2"><div className="text-xs font-semibold text-[#24334B]">Tổng quan nội dung khóa</div><div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs"><span>Học liệu: <strong>{contentCourse.materials.length}</strong></span><span>Bài tập: <strong>{contentCourse.assignments.length}</strong></span><span>Kiểm tra: <strong>{contentCourse.quizzes.length}</strong></span><span>Lộ trình: <strong>{contentCourse.roadmap.length} giai đoạn</strong></span></div><p className="text-xs text-[#5B6B84]">Checklist: {contentCourse.completionCriteria.checklistMode==='assignment_count'?`${contentCourse.completionCriteria.requiredAssignmentCount} bài nộp được chấm`:'20 bước minh chứng'} · Việc mentor: {state.mentorWorkTasks.filter(t=>t.courseId===contentCourse.id).length}</p></div>}
          {contentError && (
            <div role="alert" className="sticky top-0 z-10 flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 shadow-sm">
              <CircleX className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="flex-1">{contentError}</span>
              <button type="button" className="p-1" aria-label="Đóng thông báo lỗi" onClick={()=>setContentError(null)}>×</button>
            </div>
          )}
          <div>
            <label htmlFor="content-title" className="block text-xs font-semibold text-[#24334B] mb-1">
              Tiêu đề <span className="text-[#D7193F]" aria-hidden="true">*</span>
            </label>
            <input
              id="content-title" required
              type="text"
              value={itemTitle}
              onChange={(e) => {setItemTitle(e.target.value);setContentError(null)}}
              placeholder="VD: Bài tập Tuần 2 · Rà soát quy trình mở tài khoản"
              className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>

          <div>
            <label htmlFor="content-desc" className="block text-xs font-semibold text-[#24334B] mb-1">
              Mô tả / Yêu cầu
            </label>
            <textarea
              id="content-desc"
              rows={2}
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>

          {contentKind === 'material' ? (
            <div className="space-y-3 p-4 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#24334B] mb-1">
                    Loại học liệu
                  </label>
                  <select
                    value={matType}
                    onChange={(e) => setMatType(e.target.value as typeof matType)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs bg-white"
                  >
                    <option value="Tài liệu PDF">Tài liệu PDF</option>
                    <option value="Bài giảng video">Bài giảng video</option>
                    <option value="Quy trình nội bộ">Quy trình nội bộ</option>
                    <option value="Hướng dẫn thực hành">Hướng dẫn thực hành</option>
                    <option value="Liên kết">Liên kết</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#24334B] mb-1">
                    Thời lượng ước tính
                  </label>
                  <input
                    type="text"
                    value={matDuration}
                    onChange={(e) => setMatDuration(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#24334B] mb-1">
                  Đường dẫn tham khảo (tùy chọn)
                </label>
                <input
                  type="url"
                  value={matUrl}
                  onChange={(e) => setMatUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs bg-white"
                />
              </div>
              <div>
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#E4E8F0] bg-white text-xs font-medium cursor-pointer hover:border-[#D7193F]">
                  <FileUp className="w-3.5 h-3.5 text-[#D7193F]" />
                  <span>{matFile ? matFile.name : 'Tải tệp đính kèm lên kho riêng (tùy chọn)'}</span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => { setMatFile(e.target.files?.[0] || null); setMatAccess('download'); }}
                  />
                </label>
                {matFile && <MaterialAccessSelect value={matAccess} change={setMatAccess} mime={uploadMime(matFile.name,matFile.type)} />}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-[#24334B] mb-1">
                    {contentKind==='quiz'?'Hạn đóng kỳ kiểm tra':'Hạn nộp'}
                  </label>
                  <input
                    type="datetime-local"
                    value={itemDueAt}
                    onChange={(e) => setItemDueAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#24334B] mb-1">
                    Thang điểm tối đa
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={itemMaxScore}
                    onChange={(e) => setItemMaxScore(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#24334B] mb-1">
                    Trọng số (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={itemWeight}
                    onChange={(e) => setItemWeight(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-semibold text-[#24334B] mb-1">
                    Điểm đạt tối thiểu
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={itemMaxScore}
                    value={itemPassThreshold}
                    onChange={(e) => setItemPassThreshold(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-xs font-mono-num"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-[#24334B] pt-4">
                  <input
                    type="checkbox"
                    checked={itemHidden}
                    onChange={(e) => setItemHidden(e.target.checked)}
                    className="accent-[#D7193F]"
                  />
                  Ẩn điểm bài này
                </label>
              </div>
            </div>
          )}

          {contentKind === 'quiz' && (
            <div className="p-4 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0] space-y-3">
              <label className="block text-xs">Thời gian bắt đầu kỳ kiểm tra <span className="text-red-600">*</span><input aria-label="Thời gian mở kỳ kiểm tra" type="datetime-local" value={quizOpensAt} onChange={e=>setQuizOpensAt(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-lg border border-[#E4E8F0] bg-white"/></label>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-[#5B6B84] mb-1">Thời lượng (phút)</label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    aria-label="Thời lượng (phút)"
                    value={Number.isFinite(quizDuration)?quizDuration:''}
                    onChange={(e) => setQuizDuration(e.target.valueAsNumber)}
                    className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] bg-white text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5B6B84] mb-1">Số lượt tối đa</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    aria-label="Số lượt tối đa"
                    value={Number.isFinite(quizMaxAttempts)?quizMaxAttempts:''}
                    onChange={(e) => {setQuizMaxAttempts(e.target.valueAsNumber);setReviewAttempts(e.target.value?[e.target.valueAsNumber]:[])}}
                    className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] bg-white text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5B6B84] mb-1">Loại câu hỏi #1</label>
                  <select
                    value={qType}
                    onChange={(e) => setQType(e.target.value as typeof qType)}
                    className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] bg-white text-xs"
                  >
                    <option value="single_choice">Một lựa chọn</option>
                    <option value="multi_choice">Nhiều lựa chọn</option>
                    <option value="essay">Tự luận (chấm tay)</option>
                  </select>
                </div>
              </div>

              <QuizReviewOptions enabled={quizAllowReview} attempts={reviewAttempts} maxAttempts={quizMaxAttempts}
                hiddenScore={itemHidden} onAttemptsChange={setReviewAttempts} onToggle={enabled => {
                  setQuizAllowReview(enabled);
                  setReviewAttempts(enabled ? [quizMaxAttempts] : []);
                }} />

              <div className="rounded-xl border border-[#E4E8F0] bg-white p-3 space-y-2">
                <div className="text-xs font-semibold text-[#24334B]">Nhập nhiều câu hỏi từ Word hoặc Excel</div>
                <p className="text-[11px] text-[#5B6B84]">Word (.docx) dùng các dòng “Câu 1. …”, “A. …”, “B. …”, “Đáp án: A”, “Điểm: 2,5”. Excel (.xlsx) gồm các cột Câu hỏi, A, B, Đáp án, có thể thêm C–H và Điểm. Nếu bỏ qua điểm, mỗi câu mặc định 1 điểm.</p>
                <input type="file" accept=".docx,.xlsx" aria-label="Chọn tệp đề Word hoặc Excel" disabled={importingQuiz} onChange={e=>{
                  const file=e.target.files?.[0];e.target.value='';if(!file||!contentCourse)return;
                  setImportingQuiz(true);setContentError(null);
                  void apiClient.importQuizPreview(contentCourse.id,file).then(result=>setQuizQuestions(prev=>[...prev,...result.questions])).catch(error=>setContentError(error instanceof Error?error.message:'Không đọc được tệp đề.')).finally(()=>setImportingQuiz(false));
                }} className="block w-full text-xs file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border file:border-[#E4E8F0] file:bg-[#FAFBFD]" />
                {importingQuiz && <p className="text-xs text-[#5B6B84]">Đang đọc và kiểm tra câu hỏi...</p>}
              </div>

              {quizQuestions.length>0 && <div className="max-h-80 overflow-y-auto space-y-2" aria-label="Câu hỏi đã thêm">
                <div className="text-xs font-semibold">{quizQuestions.length} câu hỏi đã nhập</div>
                {quizQuestions.map((q,index)=><div key={index} className="p-3 rounded-xl border border-[#E4E8F0] bg-white space-y-2">
                  <div className="flex flex-wrap gap-2 items-center"><strong className="text-xs mr-auto">Câu {index+1}</strong>
                    <label className="text-xs">Điểm trọng số câu <input type="number" min={0} step={1} max={1000}
                      value={Number.isFinite(q.points)?q.points:''}
                      onChange={e=>{const points=e.target.valueAsNumber;setQuizQuestions(prev=>prev.map((item,i)=>i===index?{...item,points}:item))}}
                      className="ml-1 w-20 px-2 py-1 rounded border" /></label>
                    <button type="button" onClick={()=>setQuizQuestions(prev=>prev.filter((_,i)=>i!==index))} className="text-xs text-[#D7193F]">Bỏ câu</button></div>
                  <textarea value={q.prompt} onChange={e=>setQuizQuestions(prev=>prev.map((item,i)=>i===index?{...item,prompt:e.target.value}:item))} rows={2} aria-label={`Nội dung câu ${index+1}`} className="w-full px-3 py-2 rounded-lg border border-[#E4E8F0] text-xs" />
                  {q.questionType==='essay'?<p className="text-xs">Tự luận · Chấm tay</p>:<>
                  <select value={q.questionType} onChange={e=>setQuizQuestions(prev=>prev.map((item,i)=>i===index?{...item,questionType:e.target.value as QuizQuestionInput['questionType'],correctIndices:item.correctIndices.slice(0,e.target.value==='single_choice'?1:undefined)}:item))} className="px-2 py-1 rounded-lg border text-xs"><option value="single_choice">Một đáp án</option><option value="multi_choice">Nhiều đáp án</option></select>
                  <div className="grid grid-cols-2 gap-2">{q.options.map((option,optionIndex)=><label key={optionIndex} className="flex items-center gap-1.5 text-xs"><input type={q.questionType==='single_choice'?'radio':'checkbox'} name={`correct-${index}`} checked={q.correctIndices.includes(optionIndex)} onChange={()=>setQuizQuestions(prev=>prev.map((item,i)=>i===index?{...item,correctIndices:item.questionType==='single_choice'?[optionIndex]:item.correctIndices.includes(optionIndex)?item.correctIndices.filter(n=>n!==optionIndex):[...item.correctIndices,optionIndex]}:item))} /><span>{String.fromCharCode(65+optionIndex)}.</span><input value={option} onChange={e=>setQuizQuestions(prev=>prev.map((item,i)=>i===index?{...item,options:item.options.map((x,n)=>n===optionIndex?e.target.value:x)}:item))} className="min-w-0 flex-1 px-2 py-1 rounded border border-[#E4E8F0]" /></label>)}</div>
                  {q.options.length<26&&<button type="button" className="border rounded-lg px-2 py-1 text-xs" aria-label={'Thêm lựa chọn câu '+(index+1)} onClick={()=>setQuizQuestions(prev=>prev.map((x,i)=>i===index?{...x,options:[...x.options,'']}:x))}>+ Thêm lựa chọn</button>}</>}
                </div>)}
              </div>}

              <input
                type="text"
                value={quizQuestionPrompt}
                onChange={(e) => setQuizQuestionPrompt(e.target.value)}
                placeholder="Nhập thêm một câu hỏi..."
                className="w-full px-3 py-2 rounded-lg border border-[#E4E8F0] bg-white text-xs"
              />

              {qType !== 'essay' ? (
                <div className="grid grid-cols-3 gap-2">
                  {quizOptions.map((v,i)=><input key={i} type="text" value={v} placeholder={'Lựa chọn '+String.fromCharCode(65+i)}
                    onChange={e=>setQuizOptions(old=>old.map((x,j)=>i===j?e.target.value:x))}
                    className="px-3 py-1.5 rounded-lg border border-[#E4E8F0] bg-white text-xs"/>)}
                  {quizOptions.length<26&&<button type="button" className="border rounded-lg text-sm" onClick={()=>setQuizOptions(old=>[...old,''])}>+ Thêm lựa chọn</button>}
                  <input type="text" value={quizCorrect} onChange={e=>setQuizCorrect(e.target.value)} placeholder="Đáp án đúng: A hoặc A,C" aria-label="Đáp án đúng của câu đang nhập" className="col-span-3 px-3 py-1.5 rounded-lg border border-[#E4E8F0] bg-white text-xs" />
                </div>
              ) : (
                <input
                  type="text"
                  value={quizRubric}
                  onChange={(e) => setQuizRubric(e.target.value)}
                  placeholder="Thang chấm gợi ý cho Mentor (ẩn khỏi học viên khi đang thi)..."
                  className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] bg-white text-xs"
                />
              )}
              <button type="button" onClick={addManualQuestion} className="px-3 py-1.5 rounded-lg border border-[#D7193F] text-[#D7193F] text-xs font-semibold">+ Thêm câu đang nhập</button>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
            <button
              type="button"
              onClick={() => setContentCourse(null)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveContent()}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
            >
              {saving ? 'Đang lưu...' : 'Lưu vào khóa học'}
            </button>
          </div>
        </div>
      </Modal>

      {/* GRADING & SESSION ATTENDANCE WORKBENCH MODAL */}
      <Modal
        open={Boolean(liveGradingCourse)}
        onClose={() => {
          setGradingCourse(null);
          setGradingSub(null);
          setGradingAttempt(null);
          setManualGradeTarget(null);
        }}
        title={`Chấm điểm & Điểm danh buổi học: ${liveGradingCourse?.code || ''}`}
        subtitle={liveGradingCourse?.name}
        maxWidth="max-w-4xl"
      >
        {liveGradingCourse && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 border-b border-[#E4E8F0] pb-2">
              {(
                [
                  { k: 'submissions', label: `Bài tập (${liveGradingCourse.assignments.length})` },
                  { k: 'quizzes', label: `Kiểm tra (${liveGradingCourse.quizzes.length})` },
                  {
                    k: 'sessions',
                    label: `Điểm danh buổi học (${state.trainingSessions.filter((s) => s.courseId === liveGradingCourse.id).length})`,
                  },
                  { k: 'manual', label: 'Bổ sung điểm' },
                ] as const
              ).map((t) => (
                <button
                  key={t.k}
                  type="button"
                  onClick={() => { setGradingTab(t.k); setGradingItemId(undefined); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    gradingTab === t.k ? 'bg-[#24334B] text-white' : 'text-[#5B6B84] hover:bg-[#F5F6FA]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {gradingItemId && <button type="button" className="v4-link" onClick={() => setGradingItemId(undefined)}>Xem tất cả nội dung</button>}
            {gradingTab === 'submissions' && (
              <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                {liveGradingCourse.assignments.filter(a => !gradingItemId || a.id === gradingItemId).map((asg) => (
                  <div key={asg.id} className="p-4 rounded-xl border border-[#E4E8F0] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-semibold text-[#24334B]">{asg.title}</div>
                      <span className="font-mono-num text-xs text-[#5B6B84]">
                        Thang /{asg.maxScore} · Trọng số {asg.weight}%
                      </span>
                    </div>
                    {asg.submissions.length === 0 ? (
                      <div className="text-xs text-[#56657A]">Chưa có học viên nào nộp bài.</div>
                    ) : (
                      <div className="divide-y divide-[#EEF1F6]">
                        {asg.submissions.map((sub) => {
                          const learner = state.users.find((u) => u.id === sub.learnerId);
                          return (
                            <div
                              key={sub.id}
                              className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                            >
                              <div className="space-y-1 max-w-xl">
                                <div className="flex items-center gap-2">
                                  <strong className="text-[#24334B]">
                                    {learner?.name || sub.learnerId}
                                  </strong>
                                  <StatusTag label={sub.status} tone={mapWorkflowTone(sub.status)} />
                                  <span className="font-mono-num text-[#56657A]">
                                    {sub.submittedAt}
                                  </span>
                                </div>
                                <div className="text-[#24334B] whitespace-pre-wrap">{sub.text}</div>
                                {sub.attachments.length > 0 && (
                                  <div className="flex flex-wrap gap-2 pt-1">
                                    {sub.attachments.map((att, idx) => (
                                      <button
                                        key={`${att.name}-${idx}`}
                                        type="button"
                                        onClick={() => void downloadPrivateAttachment(att.fileId)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#E4E8F0] bg-[#FAFBFD] text-[#24334B] hover:border-[#D7193F]"
                                      >
                                        <Download className="w-3 h-3" /> {att.name}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono-num font-bold text-[#24334B]">
                                  {sub.score !== null ? `${sub.score}/${asg.maxScore}` : 'Chưa chấm'}
                                </span>
                                {sub.learnerId !== actor.id && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setGradingSub({ sub, maxScore: asg.maxScore, title: asg.title });
                                      setGScore(sub.score !== null ? String(sub.score) : '');
                                      setGFeedback(sub.feedback || '');
                                      setGResubmit(false);
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-[#D7193F] text-white font-semibold hover:bg-[#B91335]"
                                  >
                                    Chấm điểm
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {gradingTab === 'quizzes' && (
              <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                {liveGradingCourse.quizzes.filter(q => !gradingItemId || q.id === gradingItemId).map((qz) => (
                  <div key={qz.id} className="p-4 rounded-xl border border-[#E4E8F0] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-semibold text-[#24334B]">{qz.title}</div>
                      <span className="font-mono-num text-xs text-[#5B6B84]">
                        Thang /{qz.maxScore} · {qz.questions.length} câu hỏi
                      </span>
                    </div>
                    {qz.attempts.length === 0 ? (
                      <div className="text-xs text-[#56657A]">Chưa có lượt làm bài nào.</div>
                    ) : (
                      <div className="divide-y divide-[#EEF1F6]">
                        {qz.attempts.map((att) => {
                          const learner = state.users.find((u) => u.id === att.learnerId);
                          return (
                            <div
                              key={att.id}
                              className="py-2 flex items-center justify-between text-xs"
                            >
                              <div>
                                <strong className="text-[#24334B]">
                                  {learner?.name || att.learnerId}
                                </strong>{' '}
                                <span className="text-[#5B6B84]">
                                  · Lượt #{att.attemptNumber} · {att.submittedAt || att.startedAt}
                                  {(att.fullscreenExits ?? 0) >= 4 && <StatusTag label="Cần xem xét · 4 lần thoát" tone="warning" />}
                                </span>
                                <span className="ml-2">
                                  <StatusTag label={att.status} tone={mapWorkflowTone(att.status)} />
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono-num font-bold text-[#24334B]">
                                  {att.score !== null ? `${att.score}/${qz.maxScore}` : 'Chưa chấm'}
                                </span>
                                {att.learnerId !== actor.id && att.status !== 'Đang làm' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setGradingAttempt({ quiz: qz, attempt: att });
                                      const initS: Record<string, string> = {};
                                      const initF: Record<string, string> = {};
                                      for (const r of att.answerRows) {
                                        initS[r.id] =
                                          r.awardedPoints !== null ? String(r.awardedPoints) : '';
                                        initF[r.id] = r.feedback || '';
                                      }
                                      setEssayScores(initS);
                                      setEssayFeedbacks(initF);
                                      setOverallQuizFeedback(att.feedback || '');
                                    }}
                                    className="px-3 py-1 rounded-lg border border-[#E4E8F0] hover:border-[#D7193F] font-semibold"
                                  >
                                    Chấm tự luận / Chi tiết
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {gradingTab === 'sessions' && (
              <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                <button type="button" onClick={()=>openSessionEditor(liveGradingCourse.id,null)} className="text-sm font-semibold text-[#D7193F] border rounded-xl px-4 py-2">Thêm buổi đào tạo</button>
                {state.trainingSessions
                  .filter((s) => s.courseId === liveGradingCourse.id && (!gradingItemId || s.id === gradingItemId))
                  .sort((a, b) => a.sessionOrder - b.sessionOrder)
                  .map((sess) => {
                    const learnersInCourse = state.users.filter((u) =>
                      liveGradingCourse.enrolledUserIds.includes(u.id)
                    );
                    return (
                      <div key={sess.id} className="p-4 rounded-xl border border-[#E4E8F0] space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="text-sm font-semibold text-[#24334B]">
                            Buổi {sess.sessionOrder}: {sess.title}
                          </div>
                          <span className="font-mono-num text-xs text-[#5B6B84]">
                            {formatVnDateTime(sess.scheduledStart)}
                          </span>
                          <button type="button" onClick={()=>openSessionEditor(liveGradingCourse.id,sess)} className="text-xs text-[#D7193F] font-semibold">Sửa lịch buổi {sess.sessionOrder}</button>
                        </div>
                        {learnersInCourse.length === 0 ? (
                          <div className="text-xs text-[#56657A]">Chưa có học viên ghi danh.</div>
                        ) : (
                          <div className="divide-y divide-[#EEF1F6] text-xs">
                            {learnersInCourse.map((learner) => {
                              const rec = state.sessionAttendance.find(
                                (sa) => sa.sessionId === sess.id && sa.learnerId === learner.id
                              );
                              const curStatus: SessionAttendanceRow['status'] =
                                rec?.status || 'Chưa điểm danh';
                              return (
                                <div
                                  key={learner.id}
                                  className="py-2 flex items-center justify-between gap-2"
                                >
                                  <span className="font-medium text-[#24334B]">
                                    {learner.code} · {learner.name}
                                  </span>
                                  <select
                                    value={curStatus}
                                    onChange={(e) => {
                                      const nextSt = e.target.value as SessionAttendanceRow['status'];
                                      void onRunMutation(
                                        () =>
                                          apiClient.recordSessionAttendance(sess.id, {
                                            learnerId: learner.id,
                                            status: nextSt,
                                            expectedRevision: rec?.revision ?? 0,
                                            note: `Mentor cập nhật tại buổi ${sess.sessionOrder}`,
                                          }),
                                        `Đã cập nhật điểm danh "${nextSt}" cho ${learner.name}.`
                                      );
                                    }}
                                    className="px-2.5 py-1 rounded-lg border border-[#E4E8F0] bg-white text-xs"
                                  >
                                    <option value="Chưa điểm danh">Chưa điểm danh</option>
                                    <option value="Có mặt">Có mặt</option>
                                    <option value="Đi muộn">Đi muộn</option>
                                    <option value="Vắng">Vắng</option>
                                    <option value="Có phép">Có phép</option>
                                    {curStatus==='Học bù' && <option value="Học bù">Học bù đã duyệt</option>}
                                  </select>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}

            {gradingTab === 'manual' && (
              <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                {state.gradeItems.filter(
                  (gi) => gi.courseId === liveGradingCourse.id && gi.itemType === 'manual'
                ).length === 0 ? (
                  <div className="text-xs text-[#56657A] py-4">
                    Khóa học chưa có điểm bổ sung.
                  </div>
                ) : (
                  state.gradeItems
                    .filter((gi) => gi.courseId === liveGradingCourse.id && gi.itemType === 'manual')
                    .map((gi) => (
                      <div key={gi.id} className="p-4 rounded-xl border border-[#E4E8F0] space-y-2">
                        <div className="text-sm font-semibold text-[#24334B]">
                          {gi.title} (/{gi.maxScore} · {gi.weight}%)
                        </div>
                        <div className="divide-y divide-[#EEF1F6] text-xs">
                          {liveGradingCourse.enrolledUserIds.map((uid) => {
                            const learner = state.users.find((u) => u.id === uid);
                            const gr = state.manualGrades.find(
                              (g) => g.gradeItemId === gi.id && g.learnerId === uid
                            );
                            return (
                              <div key={uid} className="py-2 flex items-center justify-between">
                                <span className="font-medium text-[#24334B]">
                                  {learner?.name || uid}
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono-num">
                                    {gr?.score !== null && gr?.score !== undefined
                                      ? `${gr.score}/${gi.maxScore}`
                                      : 'Chưa chấm'}
                                  </span>
                                  {uid !== actor.id && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setManualGradeTarget({
                                          itemId: gi.id,
                                          title: gi.title,
                                          maxScore: gi.maxScore,
                                          learnerId: uid,
                                        });
                                        setManualScore(
                                          gr?.score !== null && gr?.score !== undefined
                                            ? String(gr.score)
                                            : ''
                                        );
                                        setManualFeedback(gr?.feedback || '');
                                        setManualReason('');
                                      }}
                                      className="px-2.5 py-1 rounded-lg border border-[#E4E8F0] hover:border-[#D7193F]"
                                    >
                                      Nhập điểm
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))
                )}
              </div>
            )}

            {/* Sub-form: Grade Assignment */}
            {gradingSub && (
              <div className="p-4 rounded-xl bg-[#FAFBFD] border border-[#D7193F]/30 space-y-3">
                <div className="text-xs font-semibold text-[#24334B]">
                  Chấm bài tập: {gradingSub.title} (Thang /{gradingSub.maxScore})
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="assignment-grade-score" className="block text-[11px] text-[#5B6B84] mb-1">
                      Điểm (0 = 0 điểm; trống = chưa chấm)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={gradingSub.maxScore}
                      step="0.5"
                      value={gScore}
                      id="assignment-grade-score"
                      onChange={(e) => setGScore(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] bg-white text-xs font-mono-num"
                    />
                  </div>
                  <div className="col-span-2">
                    <label htmlFor="assignment-grade-feedback" className="block text-[11px] text-[#5B6B84] mb-1">Nhận xét</label>
                    <input
                      type="text"
                      value={gFeedback}
                      id="assignment-grade-feedback"
                      onChange={(e) => setGFeedback(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] bg-white text-xs"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={gResubmit}
                    onChange={(e) => setGResubmit(e.target.checked)}
                    className="accent-[#D7193F]"
                  />
                  Yêu cầu học viên nộp lại
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setGradingSub(null)}
                    className="px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const numScore = gScore.trim() === '' ? null : Number(gScore);
                      void onRunMutation(
                        () =>
                          apiClient.gradeSubmission(gradingSub.sub.id, {
                            score: numScore,
                            feedback: gFeedback.trim(),
                            requestResubmit: gResubmit,
                          }),
                        'Đã lưu kết quả chấm bài tập.'
                      ).then((ok) => {
                        if (ok) setGradingSub(null);
                      });
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-[#D7193F] text-white text-xs font-semibold"
                  >
                    Lưu điểm
                  </button>
                </div>
              </div>
            )}

            {/* Sub-form: Grade Quiz Essay */}
            {gradingAttempt && (
              <div className="p-4 rounded-xl bg-[#FAFBFD] border border-[#D7193F]/30 space-y-3">
                <div className="text-xs font-semibold text-[#24334B]">
                  Chấm phần tự luận / kiểm tra · Lượt #{gradingAttempt.attempt.attemptNumber}
                </div>
                {gradingAttempt.attempt.answerRows.length === 0 ? (
                  <p className="text-xs text-[#5B6B84]">Chưa có câu trả lời nào được lưu.</p>
                ) : (
                  <div className="space-y-2.5">
                    {gradingAttempt.quiz.questions.map((q) => {
                      const row = gradingAttempt.attempt.answerRows.find(r=>r.questionId===q.id);
                      if(q.questionType!=='essay'){
                        const choices=(ids:number[]=[])=>ids.map(i=>String.fromCharCode(i+65)+'. '+q.options[i]).join(' · ')||'Bỏ trống';
                        return <div key={q.id} className="p-3 rounded-lg bg-white border text-xs space-y-1">
                          <strong>{q.prompt}</strong>
                          <p>Đã chọn: {choices(row?.selectedIndices)}</p><p>Đáp án đúng: {choices(q.correctIndices)}</p>
                          <p>Điểm tự động: {row?.awardedPoints??0}/{q.points}</p></div>;
                      }
                      if(!row)return <p key={q.id}>{q.prompt} · Chưa có câu trả lời.</p>;
                      return (
                        <div key={row.id} className="p-3 rounded-lg bg-white border border-[#E4E8F0] text-xs space-y-1.5">
                          <div className="font-semibold text-[#24334B]">
                            {q?.prompt || 'Câu hỏi'} (Tối đa {q?.points ?? 10} đ)
                          </div>
                          {row.essayText && (
                            <div className="p-2 rounded bg-[#F5F6FA] text-[#24334B]">
                              Trả lời: {row.essayText}
                            </div>
                          )}
                          <div className="grid grid-cols-3 gap-2">
                            <input
                              type="number"
                              min={0}
                              max={q?.points ?? 100}
                              step="any"
                              aria-label={"Điểm tự luận "+q.prompt}
                              placeholder="Điểm"
                              value={essayScores[row.id] ?? ''}
                              onChange={(e) =>
                                setEssayScores((prev) => ({ ...prev, [row.id]: e.target.value }))
                              }
                              className="px-2.5 py-1 rounded border border-[#E4E8F0] font-mono-num"
                            />
                            <input
                              type="text"
                              placeholder="Nhận xét từng câu"
                              value={essayFeedbacks[row.id] ?? ''}
                              onChange={(e) =>
                                setEssayFeedbacks((prev) => ({ ...prev, [row.id]: e.target.value }))
                              }
                              className="col-span-2 px-2.5 py-1 rounded border border-[#E4E8F0]"
                            />
                          </div>
                        </div>
                      );
                    })}
                    {essayRows.length>0&&<input
                      type="text"
                      placeholder="Nhận xét tổng quát bài kiểm tra"
                      value={overallQuizFeedback}
                      onChange={(e) => setOverallQuizFeedback(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] bg-white text-xs"
                    />}
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setGradingAttempt(null)}
                        className="px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs"
                      >
                        Đóng
                      </button>
                      {essayRows.length>0&&<button
                        type="button"
                        disabled={essayRows.some(r=>!essayScores[r.id]?.trim() || !Number.isFinite(Number(essayScores[r.id])) || Number(essayScores[r.id])<0 || Number(essayScores[r.id])>(gradingAttempt.quiz.questions.find(q=>q.id===r.questionId)?.points??0))}
                        onClick={() => {
                          const questionGrades = essayRows.map((r) => ({
                            answerId: r.id,
                            awardedPoints: Number(essayScores[r.id]),
                            feedback: essayFeedbacks[r.id] || '',
                          }));
                          void onRunMutation(
                            () =>
                              apiClient.gradeQuizEssay(gradingAttempt.attempt.id, {
                                questionGrades,
                                overallFeedback: overallQuizFeedback.trim(),
                              }),
                            'Đã chốt điểm bài kiểm tra.'
                          ).then((ok) => {
                            if (ok) setGradingAttempt(null);
                          });
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-[#D7193F] text-white text-xs font-semibold"
                      >
                        Lưu điểm kiểm tra
                      </button>}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Sub-form: Grade Manual Item */}
            {manualGradeTarget && (
              <div className="p-4 rounded-xl bg-[#FAFBFD] border border-[#D7193F]/30 space-y-2.5 text-xs">
                <div className="font-semibold text-[#24334B]">
                  Cập nhật đầu điểm: {manualGradeTarget.title}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min={0}
                    max={manualGradeTarget.maxScore}
                    placeholder="Điểm"
                    value={manualScore}
                    onChange={(e) => setManualScore(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E4E8F0] bg-white font-mono-num"
                  />
                  <input
                    type="text"
                    placeholder="Phản hồi"
                    value={manualFeedback}
                    onChange={(e) => setManualFeedback(e.target.value)}
                    className="col-span-2 px-2.5 py-1.5 rounded-lg border border-[#E4E8F0] bg-white"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Lý do nhập/sửa điểm (lưu lịch sử) *"
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] bg-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setManualGradeTarget(null)}
                    className="px-3 py-1.5 rounded-lg border border-[#E4E8F0]"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    disabled={!manualReason.trim()}
                    onClick={() => {
                      const num = manualScore.trim() === '' ? null : Number(manualScore);
                      void onRunMutation(
                        () =>
                          apiClient.gradeManualItem(manualGradeTarget.itemId, {
                            learnerId: manualGradeTarget.learnerId,
                            score: num,
                            feedback: manualFeedback.trim(),
                            reason: manualReason.trim(),
                          }),
                        'Đã lưu đầu điểm và lịch sử thay điểm.'
                      ).then((ok) => {
                        if (ok) setManualGradeTarget(null);
                      });
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-[#D7193F] text-white font-semibold disabled:opacity-50"
                  >
                    Lưu điểm
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
      <Modal open={Boolean(sessionEditor)} onClose={()=>{if(!sessionSaving)setSessionEditor(null);}} title={sessionEditor?.session ? 'Sửa lịch đào tạo' : 'Thêm buổi đào tạo'} subtitle="Giờ Việt Nam (UTC+7). Buổi đã điểm danh giữ lịch gốc; hãy tạo buổi bổ sung khi cần.">
        <form className="space-y-4" onSubmit={async e=>{
          e.preventDefault();if(!sessionEditor || sessionSaving)return;
          if(!sessionTitle.trim() || !sessionStart || !sessionEnd || sessionEnd<=sessionStart || sessionReason.trim().length<3){setSessionError('Cần tên buổi, giờ kết thúc sau giờ bắt đầu và lý do ít nhất 3 ký tự.');return;}
          setSessionSaving(true);setSessionError('');
          try{const ok=await onRunMutation(()=>apiClient.saveTrainingSession(sessionEditor.session?.id || null,{courseId:sessionEditor.courseId,expectedRevision:sessionEditor.session?.revision || 1,title:sessionTitle.trim(),scheduledStart:new Date(sessionStart+':00+07:00').toISOString(),scheduledEnd:new Date(sessionEnd+':00+07:00').toISOString(),locationOrLink:sessionLocation.trim(),reason:sessionReason.trim()}),'Đã lưu lịch đào tạo.');if(ok)setSessionEditor(null);}finally{setSessionSaving(false);}
        }}>
          {sessionError && <p role="alert" className="text-sm text-[#D7193F]">{sessionError}</p>}
          <label className="block text-sm">Tên buổi học<input aria-label="Tên buổi học" required maxLength={160} value={sessionTitle} onChange={e=>setSessionTitle(e.target.value)} className="block w-full border rounded-xl p-3 mt-1"/></label>
          <div className="grid grid-cols-2 gap-3"><label className="text-sm">Bắt đầu<input aria-label="Bắt đầu" type="datetime-local" required value={sessionStart} onChange={e=>setSessionStart(e.target.value)} className="block w-full border rounded-xl p-3 mt-1"/></label><label className="text-sm">Kết thúc<input aria-label="Kết thúc" type="datetime-local" required value={sessionEnd} onChange={e=>setSessionEnd(e.target.value)} className="block w-full border rounded-xl p-3 mt-1"/></label></div>
          <label className="block text-sm">Địa điểm hoặc liên kết<input aria-label="Địa điểm hoặc liên kết" maxLength={2000} value={sessionLocation} onChange={e=>setSessionLocation(e.target.value)} className="block w-full border rounded-xl p-3 mt-1"/></label>
          <label className="block text-sm">Lý do thay đổi lịch<input aria-label="Lý do thay đổi lịch" required minLength={3} maxLength={1000} value={sessionReason} onChange={e=>setSessionReason(e.target.value)} className="block w-full border rounded-xl p-3 mt-1"/></label>
          <div className="flex justify-end gap-3"><button type="button" disabled={sessionSaving} onClick={()=>setSessionEditor(null)} className="border rounded-xl px-4 py-2">Hủy</button><button type="submit" disabled={sessionSaving} className="bg-[#D7193F] text-white rounded-xl px-4 py-2 disabled:opacity-50">{sessionSaving?'Đang lưu...':'Lưu lịch đào tạo'}</button></div>
        </form>
      </Modal>
    </div>
  );
};
