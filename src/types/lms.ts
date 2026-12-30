import type { CourseGradeSummary } from '../../shared/grading';
import type { KpiEvaluationSummary, KpiMetricsInput } from '../../shared/kpi';
import type { UserRole } from '../../shared/rbac';

export type DemoRole = UserRole;

export type WorkspaceSpace = 'learner' | 'admin';

export type LearnerNavKey =
  | 'performance'
  | 'overview'
  | 'courses'
  | 'attendance'
  | 'calendar'
  | 'results'
  | 'support'
  | 'profile';

export type AdminNavKey =
  | 'performance'
  | 'dashboard'
  | 'courses'
  | 'people'
  | 'calendar'
  | 'attendance'
  | 'approvals'
  | 'program'
  | 'reports'
  | 'settings'
  | 'profile';

export type MoodleGroupKey = 'hoc_lieu' | 'thuc_hanh' | 'bai_tap' | 'kem_cap';

export type CourseTabKey =
  | 'overview'
  | 'training'
  | 'exam'
  | 'roadmap'
  | 'journal_kpi'
  | 'checklist'
  | 'mentoring'
  | 'status'
  | 'history';

export type WorkflowStatus =
  | 'Nháp'
  | 'Đã gửi'
  | 'Chờ duyệt'
  | 'Yêu cầu sửa'
  | 'Đã duyệt'
  | 'Mở lại';

export type ApprovalCategory =
  | 'Nhật ký tuần / KPI'
  | 'Checklist minh chứng'
  | 'Điểm danh buổi học'
  | 'Việc mentor giao'
  | 'Học bù';

export type AttendanceVerifyStatus = 'Chờ duyệt' | 'Đã xác nhận' | 'Từ chối' | 'Chưa bấm';

export type LifecycleStatus = 'Đang tham gia' | 'Tạm dừng' | 'Hoàn thành' | 'Rút khỏi đợt';

export interface BackendHealthStatus {
  simulateAccountActions?: boolean;
  androidRelease?: {version:string;build:number};
  ok: boolean;
  configured: boolean;
  missingVars: string[];
  googleOAuthConfigured: boolean;
  storageBucket: string;
  serverVnNow: {
    date: string;
    time: string;
    isoUtc: string;
  };
}

export interface AttachmentRef {
  fileId?: string;
  name: string;
}

export interface UserProfile {
  id: string;
  code: string;
  name: string;
  email: string;
  username: string;
  role: UserRole;
  roleLabel: string;
  accountStatus: 'active' | 'locked';
  archivedAt?: string | null;
  mustChangePassword: boolean;
  department: string;
  membershipId?: string;
  membershipRevision?: number;
  cohortIds?: string[];
  membershipPeriods?: Array<{ intakeId: string; start: string; end: string | null }>;
  cohortId: string;
  cohortName: string;
  mentorId?: string;
  mentorName?: string;
  joinDate: string; // internship_start_date
  trainingStartDate?: string;
  roadmapStartDate?: string;
  endDate?: string | null;
  lifecycleStatus: LifecycleStatus;
  privateNote?: string;
  assignedCohortIds?: string[];
}

export interface LifecycleHistoryEntry {
  id: string;
  userId: string;
  date: string;
  action: string;
  fromCohort?: string;
  toCohort?: string;
  fromStatus?: string;
  toStatus: string;
  actor: string;
  reason: string;
}

export interface Cohort {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  mentorId: string;
  mentorName: string;
  mentorIds: string[];
  status: 'Đang diễn ra' | 'Sắp khai giảng' | 'Đã kết thúc';
  programVersionId: string;
}

export interface LearningMaterial {
  id: string;
  courseId: string;
  group: MoodleGroupKey;
  title: string;
  type: 'Tài liệu PDF' | 'Bài giảng video' | 'Quy trình nội bộ' | 'Hướng dẫn thực hành' | 'Liên kết';
  durationLabel: string;
  completedByLearnerIds: string[];
  updatedAt: string;
  summary: string;
  externalUrl?: string | null;
  fileId?: string | null;
  fileAccess?: import('../../shared/material-access').MaterialAccess;
  fileMime?: string;
  canEditFileAccess?: boolean;
}

export interface AssignmentSubmission {
  id: string;
  learnerId: string;
  submittedAt: string;
  text: string;
  attachments: AttachmentRef[];
  score: number | null;
  feedback?: string;
  status: 'Nháp' | 'Đã nộp' | 'Đã chấm' | 'Yêu cầu nộp lại';
  isLate?: boolean;
  revision?: number;
}

export interface CourseAssignment {
  id: string;
  courseId: string;
  group: MoodleGroupKey;
  title: string;
  description: string;
  instructions?: string;
  dueDate: string;
  maxScore: number;
  passThreshold: number;
  weight: number;
  isHiddenScore: boolean;
  allowLate?: boolean;
  attachments: AttachmentRef[];
  submissions: AssignmentSubmission[];
}

export interface QuizQuestion {
  id: string;
  questionType: 'single_choice' | 'multi_choice' | 'true_false' | 'essay';
  prompt: string;
  options: string[];
  points: number;
  correctIndices?: number[]; // Present ONLY for admin/mentor
  rubricNote?: string;
}

export interface QuizAnswerRow {
  revision:number;
  id: string;
  attemptId: string;
  questionId: string;
  selectedIndices: number[];
  essayText: string;
  awardedPoints: number | null;
  feedback: string;
}

export interface QuizAttempt {
  id: string;
  learnerId: string;
  attemptNumber: number;
  fullscreenExits?: number;
  canReview?: boolean;
  elapsedSeconds?: number;
  startedAt: string;
  expiresAt: string;
  submittedAt?: string;
  answers: Record<string, number[]>;
  essayAnswers: Record<string, string>;
  answerRows: QuizAnswerRow[];
  solutions?:Record<string,number[]>;
  remainingSeconds: number;
  status: 'Đang làm' | 'Đã nộp' | 'Hết giờ tự chốt' | 'Đã chấm';
  score: number | null;
  feedback?: string;
}

export interface CourseQuiz {
  id: string;
  courseId: string;
  group: MoodleGroupKey;
  title: string;
  description?: string;
  dueDate: string;
  dueAt: string | null;
  opensAt?: string | null;
  durationMinutes: number;
  maxAttempts: number;
  maxScore: number;
  passThreshold: number;
  weight: number;
  isHiddenScore: boolean;
  allowReviewAnswers: boolean;
  reviewAttempts?: number[];
  shuffleQuestions?: boolean;
  questions: QuizQuestion[];
  attempts: QuizAttempt[];
}

export interface RoadmapMilestone {
  id: string;
  weekLabel: string;
  title: string;
  targetOutcome: string;
  status: 'Hoàn thành' | 'Đang thực hiện' | 'Sắp tới';
}

export interface RoadmapSubmissionRow {
  id:string;courseId:string;phaseId:string;learnerId:string;content:string;attachments:AttachmentRef[];
  status:'Đã nộp'|'Đã duyệt'|'Yêu cầu sửa';feedback:string;submittedAt:string;
}
export type ShelfState='active'|'archive'|'trash';
export type ShelfItem={kind:'intake'|'course';id:string;code:string;name:string;state:ShelfState;blocked?:boolean;at?:string};
export interface CalendarEntryRow {
  scheduled?:boolean;pinned?:boolean;completed?:boolean;category?:string;remindMinutes?:number|null;
  id:string;ownerId:string;courseId:string|null;visibility:'course'|'personal';kind:'Lịch học'|'Hoạt động'|'Ghi chú';title:string;content:string;startsAt:string;location:string;
}

export interface ApprovalRevision {
  version: number;
  updatedAt: string;
  updatedBy: string;
  content: string;
  metricRange: string;
  status: WorkflowStatus;
  reason: string;
}

export interface ApprovalItem {
  updatedAt: string;
  evidenceFileId?: string | null;
  reviewNote?: string;
  id: string;
  sourceKind: 'journal' | 'checklist' | 'makeup' | 'mentoring_task';
  revision: number;
  courseId: string;
  cohortId: string;
  learnerId: string;
  learnerName: string;
  category: ApprovalCategory;
  title: string;
  periodLabel: string;
  dueDate: string;
  status: WorkflowStatus;
  currentContent: string;
  metricRange: string;
  sourceLabel: string;
  isKpiItem: boolean;
  kpiPublished: boolean;
  revisions: ApprovalRevision[];
}

export interface CurrentStatusEntry {
  id: string;
  courseId: string;
  learnerId: string;
  dimension: string;
  rangeValue: string;
  source: string;
  updatedAt: string;
  note: string;
  unit?: string;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  cohortId: string;
  cohortName: string;
  description: string;
  startDate: string;
  endDate: string;
  passScore: number;
  status: 'Nháp' | 'Đang mở' | 'Đã đóng' | 'Lưu trữ';
  completionCriteria: {
    minMaterialPercent: number;
    minAttendancePercent: number;
    requireChecklistApproved: boolean;
    checklistMode: 'standard' | 'assignment_count';
    requiredAssignmentCount: number;
  };
  mentorName: string;
  enrolledUserIds: string[];
  /** Active enrollments only; used for assigning supplemental work. */
  activeEnrolledUserIds?: string[];
  artworkVariant: 'crimson-grid' | 'navy-arc' | 'prism-red' | 'slate-bars';
  roadmap: RoadmapMilestone[];
  materials: LearningMaterial[];
  assignments: CourseAssignment[];
  quizzes: CourseQuiz[];
  currentStatuses: CurrentStatusEntry[];
}

export interface AttendanceAuditEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  action: string;
  before: string;
  after: string;
  reason: string;
}

export interface AttendanceAdjustmentRequest {
  id: string;
  requestedIn?: string;
  requestedOut?: string;
  reason: string;
  status: 'Chờ xử lý' | 'Đã xử lý' | 'Từ chối';
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  revision: number;
  userId: string;
  userName: string;
  cohortId: string;
  date: string;
  shiftName: string;
  shiftStart: string;
  shiftEnd: string;
  lateThreshold: string;
  selfClockIn?: string;
  selfClockOut?: string;
  verifiedClockIn?: string;
  verifiedClockOut?: string;
  checkInStatus: AttendanceVerifyStatus;
  checkOutStatus: AttendanceVerifyStatus;
  checkInConclusionMode?: 'schedule' | 'admin_ontime' | 'admin_late';
  conclusion: 'Đúng giờ' | 'Trễ' | 'Chưa xác nhận' | 'Vắng mặt';
  lateMinutes: number;
  evidence?: string;
  decisionReason?: string;
  archived: boolean;
  archivedAt?: string;
  adjustmentRequest?: AttendanceAdjustmentRequest;
  auditLog: AttendanceAuditEntry[];
}

export interface CalendarEvent {
  id: string;
  courseId: string;
  courseName: string;
  title: string;
  date: string;
  timeLabel: string;
  type: 'Bài tập' | 'Kiểm tra' | 'Nhật ký KPI' | 'Buổi đào tạo';
  targetTab: CourseTabKey;
  targetItemId?: string;
}

export interface ProgramVersion {
  rawConfig?:Record<string,unknown>;
  id: string;
  programId: string;
  versionCode: string;
  title: string;
  effectiveFrom: string;
  status: 'Bản nháp' | 'Đang áp dụng' | 'Hiệu lực tương lai' | 'Đã lưu trữ';
  createdBy: string;
  createdAt: string;
  note: string;
  groups: {
    academic: {
      passScore: number;
      quizWeight: number;
      assignmentWeight: number;
      finalExamWeight: number;
    };
    attendance: {
      shiftStart: string;
      shiftEnd: string;
      lateThreshold: string;
      minAttendancePercent: number;
    };
    kpi: {
      minWeeklyHours: number;
      requireMentorApprovalBeforePublish: boolean;
      allowRangeEvaluation: boolean;
    };
    visibility: {
      hidePendingComponentScores: boolean;
      allowProvisionalTotal: boolean;
    };
  };
}

export type ActivityTarget =
  | { kind: 'course'; id: string; tab?: CourseTabKey; item?: string }
  | { kind: 'calendar'; date: string; entryId?: string }
  | { kind: 'attendance'; id: string }
  | { kind: 'people'; code: string };

export interface AppNotification {
  createdMs?: number;
  target?: ActivityTarget;
  requiresAction?: boolean;
  eventKey?: string;
  id: string;
  targetSpace: WorkspaceSpace;
  title: string;
  detail: string;
  createdAt: string;
  read: boolean;
  linkPath?: string;
  linkTo?: {
    space: WorkspaceSpace;
    nav: LearnerNavKey | AdminNavKey;
    courseId?: string;
  };
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  category: string;
  subject: string;
  message: string;
  createdAt: string;
  status: string;
}

export interface WeeklyJournalRow {
  id: string;
  membershipId: string;
  courseId: string;
  learnerId: string;
  periodCode: string;
  periodLabel: string;
  roadmapPhase: string;
  dueAt: string;
  status: WorkflowStatus;
  revision: number;
  workSummary: string;
  resultsSummary: string;
  blockersSummary: string;
  nextPlan: string;
  evidenceLinks: string[];
  kpiMetrics: KpiMetricsInput;
  kpiSummary: KpiEvaluationSummary | null;
  overallPercent: number | null;
  classification: string;
  kpiPublished: boolean;
  reviewReason: string;
  updatedAt: string;
}

export interface ChecklistItemRow {
  id: string;
  membershipId: string;
  courseId: string;
  learnerId: string;
  itemOrder: number;
  title: string;
  phaseLabel: string;
  dueWeekLabel: string;
  status: WorkflowStatus;
  evidenceText: string;
  evidenceFileId: string | null;
  reviewNote: string;
  updatedAt: string;
}

export interface TrainingSessionRow {
  id: string;
  revision?: number;
  courseId: string;
  intakeId: string;
  title: string;
  sessionOrder: number;
  scheduledStart: string;
  scheduledEnd: string;
  locationOrLink: string;
  instructorId: string | null;
  registrationEnabled?: boolean;
  registrationOpen?: boolean;
  registrationClosesAt?: string | null;
  eventKind?: 'training' | 'talkshow';
}

export interface TrainingRegistration {
  sessionId: string;
  learnerId: string;
  attending: boolean;
  note: string;
  revision: number;
  updatedAt: string;
}

export interface SessionAttendanceRow {
  id: string;
  sessionId: string;
  learnerId: string;
  status: 'Chưa điểm danh' | 'Có mặt' | 'Đi muộn' | 'Vắng' | 'Có phép' | 'Học bù';
  verifiedBy: string | null;
  verifiedAt: string | null;
  note: string;
  revision?: number;
}

export interface MakeupLinkRow {
  id: string;
  missedAttendanceId: string;
  makeupSessionId: string | null;
  evidenceNote: string;
  status: 'Đã gửi' | 'Đã duyệt' | 'Yêu cầu sửa';
  reviewReason: string;
  createdAt: string;
}

export interface MentoringMeetingRow {
  id: string;
  intakeId: string;
  courseId: string | null;
  learnerId: string;
  mentorId: string;
  meetingAt: string;
  title: string;
  sharedSummary: string;
  nextActions: string;
}

export interface MentoringTaskRow {
  id: string;
  intakeId: string;
  courseId: string | null;
  learnerId: string;
  assignedBy: string;
  title: string;
  description: string;
  dueAt: string | null;
  status: WorkflowStatus;
  evidenceText: string;
  reviewNote: string;
}

export interface MentorWorkTaskRow {
  id: string;
  intakeId: string;
  courseId: string;
  mentorId: string;
  assignedBy: string;
  title: string;
  description: string;
  dueAt: string;
  status: 'Đã giao' | 'Đã báo cáo' | 'Yêu cầu sửa' | 'Đã duyệt';
  evidenceText: string;
  reviewNote: string;
  submittedAt: string | null;
  reviewedAt: string | null;
}

export interface MentoringPrivateNoteRow {
  id: string;
  meetingId: string;
  authorId: string;
  note: string;
  createdAt: string;
}

export interface FileObjectRow {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  entityType: string;
  entityId: string;
  courseId: string | null;
  ownerId: string;
  createdAt: string;
}

export interface AuditLogRow {
  id: string;
  actorId: string | null;
  serverTime: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeData: unknown;
  afterData: unknown;
  reason: string;
}

export interface DiscussionThreadRow {
  starred?:boolean;
  id: string;
  courseId: string;
  authorId: string;
  title: string;
  createdAt: string;
}

export interface DiscussionPostRow {
  authorName?:string;parentId?:string;title?:string;
  attachmentId?:string;
  id: string;
  threadId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface GradeItemRow {
  id: string;
  courseId: string;
  title: string;
  itemType: 'assignment' | 'quiz' | 'manual';
  maxScore: number;
  passThreshold: number;
  weight: number;
  isHidden: boolean;
}

export interface ManualGradeRow {
  id: string;
  gradeItemId: string;
  learnerId: string;
  score: number | null;
  feedback: string;
  gradedAt: string | null;
}

export type InboxKind = 'notification' | 'journal' | 'checklist' | 'mentoring_task' | 'makeup';
export type InboxState = 'active' | 'archive' | 'trash';
export interface LmsStoreState {
  inboxStates?: Array<{kind:InboxKind;item_id:string;state:InboxState}>;
  historyEvents?: Array<{id:string;courseId:string;learnerId:string;at:string;title:string;detail:string}>;
  managerScopes?: Array<{intakeId: string; managerId: string; isActive: boolean}>;
  users: UserProfile[];
  cohorts: Cohort[];
  courses: Course[];
  attendance: AttendanceRecord[];
  workSchedules: import('../../shared/work-schedule').WorkScheduleRequest[];
  workExceptions: import('../../shared/work-schedule').WorkDayException[];
  approvals: ApprovalItem[];
  lifecycleHistory: LifecycleHistoryEntry[];
  programVersions: ProgramVersion[];
  notifications: AppNotification[];
  supportTickets: SupportTicket[];
  weeklyJournals: WeeklyJournalRow[];
  checklistItems: ChecklistItemRow[];
  trainingSessions: TrainingSessionRow[];
  trainingRegistrations?: TrainingRegistration[];
  sessionAttendance: SessionAttendanceRow[];
  makeupLinks: MakeupLinkRow[];
  mentoringMeetings: MentoringMeetingRow[];
  mentoringTasks: MentoringTaskRow[];
  mentorWorkTasks: MentorWorkTaskRow[];
  mentorReviewCounts: Record<string, number>;
  roadmapSubmissions:RoadmapSubmissionRow[];
  shelf:ShelfItem[];
  calendarEntries:CalendarEntryRow[];
  calendarHolidays:Array<{id:string;title:string;startsOn:string;endsOn:string;note:string}>;
  mentoringPrivateNotes: MentoringPrivateNoteRow[];
  fileObjects: FileObjectRow[];
  auditLogs: AuditLogRow[];
  systemSettings: Record<string, Record<string, unknown>>;
  discussionThreads: DiscussionThreadRow[];
  discussionPosts: DiscussionPostRow[];
  gradeItems: GradeItemRow[];
  manualGrades: ManualGradeRow[];
  gradeSummariesByCourse: Record<string, CourseGradeSummary>;
  serverVnNow: { date: string; time: string; isoUtc: string };
}
