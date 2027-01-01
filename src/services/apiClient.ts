import type { SupplementalItem, SupplementalChecklist, SupplementalCreate, SupplementalRule, SupplementalTransition, SupportDetail, SupportTransition, SupportTicketRecord } from '../../shared/supplemental-workflows';
import {uploadMime} from '../../shared/upload-file';
import type { MaterialAccess, MaterialPreview } from '../../shared/material-access';
import {performanceQuery,type PerformanceFilters,type PerformanceReport} from '../../shared/performance';
import type { KpiMetricsInput } from '../../shared/kpi';
import {reportQuery,type ReportFilters,type ReportSummary} from '../../shared/reports';
import type { BackendHealthStatus, LifecycleStatus, UserProfile } from '../types/lms';
import {observeServerTime} from './serverClock';
import {trackWrite} from './activity';
import {isNative,nativeFetch,nativeHasSession} from './native';
const request=(path:string,options?:RequestInit)=>isNative()?nativeFetch(path,options):fetch(path,options);

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface QuizQuestionInput {
  questionType:'single_choice'|'multi_choice'|'essay';
  prompt:string;
  options:string[];
  points:number;
  correctIndices:number[];
  rubricNote:string;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      return decodeURIComponent(trimmed.slice(name.length + 1));
    }
  }
  return null;
}

let refreshInFlight: Promise<boolean> | null = null;
let workspaceInFlight:Promise<Record<string,unknown>>|null=null;

async function tryRefreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = request('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      signal:AbortSignal.timeout(15000),
      headers: {
        'x-csrf-token': readCookie('ssi_csrf') ?? '',
      },
    })
      .then((res) => {if(res.status>=500)throw new ApiError(503,'AUTH_UNAVAILABLE','Chưa kiểm tra được phiên. Hãy thử lại khi kết nối ổn định.');return res.ok;})
      .catch((error) => {if(error instanceof ApiError)throw error;throw new ApiError(0,'NETWORK_UNAVAILABLE','Kết nối gián đoạn khi kiểm tra phiên; hãy thử lại.');})
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

async function apiResponse(
  path: string,
  options: RequestInit = {},
  allowRetry = true
): Promise<Response> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (method !== 'GET' && method !== 'HEAD') {
    const csrf = readCookie('ssi_csrf');
    if (csrf) headers.set('x-csrf-token', csrf);
  }

  let res:Response;
  const started=performance.now();
  const writing=!['GET','HEAD'].includes(method);if(writing)trackWrite(1);
  try{res = await request(path, {
    ...options,
    credentials: 'include',
    headers,
    signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000),
  });
  }catch{throw new ApiError(0,'NETWORK_UNAVAILABLE','Kết nối bị gián đoạn hoặc phản hồi quá lâu. Hãy tải lại dữ liệu để kiểm tra kết quả trước khi thực hiện lại thao tác.');}finally{if(writing)trackWrite(-1);}
  observeServerTime(res.headers.get('x-server-time'),started);

  if (
    res.status === 401 &&
    (Boolean(readCookie('ssi_csrf'))||isNative()&&nativeHasSession()) &&
    allowRetry &&
    !path.startsWith('/api/auth/login') &&
    !path.startsWith('/api/auth/refresh') &&
    !path.startsWith('/api/health')
  ) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return apiResponse(path, options, false);
    }
  }

  return res;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}, allowRetry = true): Promise<T> {
  const res = await apiResponse(path, options, allowRetry);
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    throw new ApiError(
      res.status,
      payload?.error || 'API_ERROR',
      payload?.message || `Yêu cầu thất bại (${res.status}).`,
      payload
    );
  }

  if(payload===null)throw new ApiError(502,'INVALID_API_RESPONSE','Máy chủ trả về phản hồi không đầy đủ. Hãy kiểm tra trạng thái trước khi thử lại.');
  return payload as T;
}

export const apiClient = {
  getPerformance:(filters:PerformanceFilters)=>apiFetch<PerformanceReport>('/api/performance'+performanceQuery(filters)),
  getOperations:()=>apiFetch<{readiness:{ok:boolean;checks?:{database:boolean;storage:boolean}};metrics:{checkedAt?:string;databaseBytes:number|null;storageBytes:number;storageObjects:number;cron:{active:boolean;schedule:string;lastStatus:string;lastFinishedAt:string}|null};api:{failures:number;lastFailureAt:string|null;scope:string}}>('/api/admin/operations'),
  getServerTime:()=>apiFetch<{serverUtcIso:string}>('/api/time'),
  getWorkspaceUpdates:(since:string)=>apiFetch<{changed:boolean;syncToken:string;serverVnNow:{date:string;time:string;isoUtc:string}}>(`/api/workspace/updates?since=${encodeURIComponent(since)}`),
  requestWorkException:(payload:{membershipId?:string|null;date:string;reason:string})=>apiFetch('/api/attendance/work-exceptions',{method:'POST',body:JSON.stringify(payload)}),
  decideWorkException:(id:string,payload:{expectedRevision:number;status:'approved'|'rejected'|'withdrawn';note:string})=>apiFetch(`/api/attendance/work-exceptions/${id}/decision`,{method:'POST',body:JSON.stringify(payload)}),
  requestWorkSchedule: (payload:{membershipId?:string|null;weekdays:number[];effectiveFrom:string;note:string})=>apiFetch('/api/attendance/work-schedules',{method:'POST',body:JSON.stringify(payload)}),
  reviewWorkSchedule: (id:string,payload:{expectedRevision:number;decision:'approved'|'rejected';reviewNote:string})=>apiFetch(`/api/attendance/work-schedules/${id}/review`,{method:'POST',body:JSON.stringify(payload)}),
  withdrawWorkSchedule: (id:string,expectedRevision:number)=>apiFetch(`/api/attendance/work-schedules/${id}/withdraw`,{method:'POST',body:JSON.stringify({expectedRevision})}),
  getHealth: () => apiFetch<BackendHealthStatus>('/api/health'),

  getMe: () =>
    apiFetch<{
      user: {
        id: string;
        code: string;
        username: string;
        fullName: string;
        displayEmail: string | null;
        role: UserProfile['role'];
        accountStatus: 'active' | 'locked';
        mustChangePassword: boolean;
        department: string;
        assignedIntakeIds: string[];
      };
    }>('/api/auth/me'),

  login: (username: string, password: string) =>
    apiFetch<{ user: unknown }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  changePassword: (currentPassword: string, newPassword: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  getWorkspace: (fresh=false) => {
    if(workspaceInFlight&&!fresh)return workspaceInFlight;
    const pending=apiFetch<Record<string,unknown>>('/api/workspace');
    workspaceInFlight=pending;
    void pending.finally(()=>{if(workspaceInFlight===pending)workspaceInFlight=null;}).catch(()=>{});
    return pending;
  },

  // Files via private Supabase signed URLs
  uploadPrivateFile: async (
    file: File,
    params: {
      entityType:
        | 'material'
        | 'assignment_prompt'
        | 'assignment_submission'
        | 'checklist_evidence'
        | 'supplemental_evidence'
        | 'journal_evidence'
        | 'task_evidence'
        | 'discussion'
        | 'roadmap_evidence';
      entityId: string;
      courseId?: string | null;
      materialAccess?: MaterialAccess;
    }
  ) => {
    const mimeType=uploadMime(file.name,file.type);
    const intent = await apiFetch<{
      file: { id: string; original_name: string };
      signedUrl: string;
      token: string;
    }>('/api/files/upload-url', {
      method: 'POST',
      body: JSON.stringify({
        originalName: file.name,
        mimeType: mimeType,
        sizeBytes: file.size,
        entityType: params.entityType,
        entityId: params.entityId,
        courseId: params.courseId ?? null,
        materialAccess: params.materialAccess,
      }),
    });

    // The signed Storage PUT bypasses apiResponse's automatic write tracking.
    trackWrite(1);
    const uploadRes = await fetch(intent.signedUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
      },
      body: file,
      signal:AbortSignal.timeout(120000),
    }).catch(()=>{throw new ApiError(0,'STORAGE_UPLOAD_INTERRUPTED','Tải tệp bị gián đoạn hoặc quá lâu. Hãy kiểm tra kết nối rồi thử tải lại.');}).finally(() => trackWrite(-1));

    if (!uploadRes.ok) {
      throw new ApiError(uploadRes.status, 'STORAGE_UPLOAD_FAILED', 'Không thể tải tệp lên kho lưu trữ.');
    }
    await apiFetch(`/api/files/${intent.file.id}/complete`, {method: 'POST'});

    return {
      fileId: intent.file.id,
      name: intent.file.original_name,
    };
  },

  previewMaterial: (fileId: string, page: number, signal: AbortSignal) =>
    apiFetch<MaterialPreview>(`/api/files/${fileId}/preview?page=${page}`, { signal }),

  setMaterialAccessBulk: (files: {id:string; expected:MaterialAccess}[], access: MaterialAccess) =>
    apiFetch<{changed:number}>('/api/files/material-access', {
      method:'PATCH', body:JSON.stringify({files, access}),
    }),

  setMaterialAccess: (fileId: string, access: MaterialAccess, expected: MaterialAccess) =>
    apiFetch<{ok:boolean}>(`/api/files/${fileId}/access`, {
      method:'PATCH', body:JSON.stringify({access, expected}),
    }),

  getFileDownloadUrl: (fileId: string) =>
    apiFetch<{ downloadUrl: string; originalName: string; mimeType: string }>(
      `/api/files/${fileId}/download-url`
    ),

  saveCourseRoadmap:(id:string,phases:import('../types/lms').RoadmapMilestone[])=>apiFetch<{ok:boolean}>(`/api/courses/${id}/roadmap`,{method:'PUT',body:JSON.stringify({phases})}),
  submitRoadmap:(id:string,payload:{phaseId:string;content:string;attachments:import('../types/lms').AttachmentRef[]})=>apiFetch<{submission:unknown}>(`/api/courses/${id}/roadmap-submissions`,{method:'POST',body:JSON.stringify(payload)}),
  reviewRoadmap:(id:string,status:'Đã duyệt'|'Yêu cầu sửa',feedback:string)=>apiFetch<{submission:unknown}>(`/api/roadmap-submissions/${id}/review`,{method:'POST',body:JSON.stringify({status,feedback})}),
  changeShelf:(item:import('../types/lms').ShelfItem,to:import('../types/lms').ShelfState)=>apiFetch('/api/training-shelf',{method:'POST',body:JSON.stringify({kind:item.kind,id:item.id,from:item.state,to})}),
  saveNote:(id:string|null,payload:Omit<import('../types/lms').CalendarEntryRow,'id'|'ownerId'|'startsAt'>&{startsAt:string|null})=>apiFetch('/api/calendar-entries'+(id?'/'+id:''),{method:id?'PATCH':'POST',body:JSON.stringify(payload)}),
  createCalendarEntry:(payload:Omit<import('../types/lms').CalendarEntryRow,'id'|'ownerId'>)=>apiFetch<{entry:unknown}>('/api/calendar-entries',{method:'POST',body:JSON.stringify(payload)}),
  deleteCalendarEntry:(id:string)=>apiFetch<{ok:boolean}>(`/api/calendar-entries/${id}`,{method:'DELETE'}),
  changeUserRole:(id:string,role:string,reason:string)=>apiFetch<{ok:boolean}>(`/api/admin/users/${id}/role`,{method:'POST',body:JSON.stringify({role,reason})}),
  updateQuizSchedule:(id:string,dueAt:string,opensAt?:string|null)=>apiFetch<{ok:boolean}>(`/api/quizzes/${id}/schedule`,{method:'PATCH',body:JSON.stringify({dueAt,opensAt})}),
  updateQuizReviewPolicy: (id: string, attempts: number[]) => apiFetch<{ ok: boolean }>(
    `/api/quizzes/${id}/review-policy`, { method: 'PATCH', body: JSON.stringify({ attempts }) }),
  createHoliday:(payload:{title:string;startsOn:string;endsOn:string;note:string})=>apiFetch<{holiday:unknown}>('/api/calendar-holidays',{method:'POST',body:JSON.stringify(payload)}),
  deleteHoliday:(id:string)=>apiFetch<{ok:boolean}>(`/api/calendar-holidays/${id}`,{method:'DELETE'}),

  // Attendance
  clockIn: () => apiFetch<{ record: unknown }>('/api/attendance/clock-in', { method: 'POST' }),
  clockOut: () => apiFetch<{ record: unknown }>('/api/attendance/clock-out', { method: 'POST' }),
  requestCorrection: (
    recordId: string,
    payload: { requestedIn?: string | null; requestedOut?: string | null; reason: string }
  ) =>
    apiFetch<{ correction: unknown }>(`/api/attendance/${recordId}/correction-request`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  correctAttendance: (recordId: string, payload: { expectedRevision: number; clockIn: string; clockOut: string | null; reason: string }) =>
    apiFetch<{ record: unknown }>(`/api/attendance/${recordId}/correct`, { method: 'POST', body: JSON.stringify(payload) }),
  verifyAttendanceBulk: (records: {id:string; revision:number}[], evidence:string, reason:string) =>
    apiFetch<{ verified:number }>('/api/attendance/verify-bulk', {
      method:'POST', body:JSON.stringify({records,evidence,reason}),
    }),
  verifyAttendance: (
    recordId: string,
    payload: {
      expectedRevision: number;
      checkInStatus: string;
      checkOutStatus: string;
      conclusionMode: 'schedule' | 'admin_ontime' | 'admin_late';
      lateMinutesOverride?: number;
      verifiedClockIn?: string | null;
      verifiedClockOut?: string | null;
      evidence: string;
      reason: string;
    }
  ) =>
    apiFetch<{ record: unknown }>(`/api/attendance/${recordId}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  archiveAttendance: (recordId: string, archived: boolean, reason: string, expectedRevision:number) =>
    apiFetch<{ record: unknown }>(`/api/attendance/${recordId}/archive`, {
      method: 'POST',
      body: JSON.stringify({ archived, reason,expectedRevision }),
    }),
  addManualAttendance: (payload: {
    userId: string;
    workDate: string;
    clockIn: string;
    clockOut?: string | null;
    evidence: string;
    reason: string;
  }) =>
    apiFetch<{ record: unknown }>('/api/attendance/manual', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Admin: users, mentors, memberships, intakes, program versions, settings
  createUser: (payload: {
    username: string;
    code: string;
    fullName: string;
    displayEmail?: string | null;
    role: UserProfile['role'];
    department: string;
    password: string;
    intakeId?: string | null;
    internshipStartDate?: string;
    trainingStartDate?: string;
    roadmapStartDate?: string;
    googleEmail?: string | null;
    googleApproved?: boolean;
  }) =>
    apiFetch<{ ok: boolean; userId: string }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleUserStatus: (userId: string, accountStatus: 'active' | 'locked', reason: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ accountStatus, reason }),
    }),

  archiveUser: (userId:string,reason:string) => apiFetch<{ok:boolean}>(`/api/admin/users/${userId}/archive`,{method:'POST',body:JSON.stringify({reason})}),
  deleteUser: (userId:string,code:string,reason:string) => apiFetch<{ok:boolean}>(`/api/admin/users/${userId}/delete`,{method:'POST',body:JSON.stringify({code,reason})}),
  restoreUser: (userId:string,reason:string) => apiFetch<{ok:boolean}>(`/api/admin/users/${userId}/restore`,{method:'POST',body:JSON.stringify({reason})}),
  removeLearnerFromCourse: (courseId:string,learnerId:string,reason:string) => apiFetch<{ok:boolean}>(`/api/courses/${courseId}/remove-learner`,{method:'POST',body:JSON.stringify({learnerId,reason})}),

  resetUserPassword: (userId: string, newPassword: string, reason: string, requirePasswordChange = true) =>
    apiFetch<{ ok: boolean }>(`/api/admin/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword, reason, requirePasswordChange }),
    }),

  updateUserGoogleLink: (
    userId: string,
    payload: { googleEmail: string | null; googleApproved: boolean; reason: string }
  ) =>
    apiFetch<{ ok: boolean }>(`/api/admin/users/${userId}/google-link`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  manageIntakeMentor: (
    intakeId: string,
    payload: { mentorId: string; action: 'assign' | 'revoke'; reason: string }
  ) =>
    apiFetch<{ ok: boolean }>(`/api/admin/intakes/${intakeId}/mentors`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  manageIntakeManager: (intakeId: string, managerId: string, isActive: boolean) =>
    apiFetch<{ok: boolean}>(`/api/admin/intakes/${intakeId}/managers`, {
      method: 'POST', body: JSON.stringify({managerId, isActive}),
    }),

  transferMembership: (membershipId: string, payload: {expectedRevision: number; intakeId: string; internshipStartDate: string; trainingStartDate: string; roadmapStartDate: string; endDate?: string|null; reason: string}) =>
    apiFetch<{membership:unknown}>(`/api/admin/memberships/${membershipId}/transfer`,{method:'POST',body:JSON.stringify(payload)}),

  updateMembership: (
    membershipId: string,
    payload: {
      expectedRevision: number;
      status?: LifecycleStatus;
      internshipStartDate?: string;
      trainingStartDate?: string;
      roadmapStartDate?: string;
      endDate?: string | null;
      privateNote?: string;
      reason: string;
    }
  ) =>
    apiFetch<{ membership: unknown }>(`/api/admin/memberships/${membershipId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  createProgramVersion: (payload: {
    programId?: string;
    versionCode: string;
    title: string;
    effectiveFrom: string;
    status: 'Bản nháp' | 'Đang áp dụng' | 'Hiệu lực tương lai' | 'Đã lưu trữ';
    note?: string;
    config?: Record<string, unknown>;
  }) =>
    apiFetch<{ version: unknown }>('/api/admin/program-versions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTrainingSettings: (changes: import('../../shared/program-config').TrainingSettings) =>
    apiFetch<{ok:boolean}>('/api/admin/settings', {method:'PUT', body: JSON.stringify(changes)}),

  updateSystemSetting: (key: string, value: Record<string, unknown>) =>
    apiFetch<{ setting: unknown }>(`/api/admin/settings/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify({ value }),
    }),

  // Intakes & Courses
  createIntake: (payload: {
    mentorId?: string|null;
    code: string;
    name: string;
    programVersionId: string;
    startDate: string;
    endDate: string;
    status: 'Sắp khai giảng' | 'Đang diễn ra' | 'Đã kết thúc';
  }) =>
    apiFetch<{ intake: unknown }>('/api/intakes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cloneIntake: (sourceId:string,payload:{code:string;name:string;startDate:string;endDate:string}) => apiFetch<{result:{intakeId:string;courses:number;fileMaterialsNeedReupload:number}}>(`/api/intakes/${sourceId}/clone`,{method:'POST',body:JSON.stringify(payload)}),

  updateIntake: (id:string,payload:{code:string;name:string;programVersionId:string;startDate:string;endDate:string;status:string;mentorId?:string|null}) =>
    apiFetch<{intake:unknown}>(`/api/intakes/${id}`,{method:'PATCH',body:JSON.stringify(payload)}),

  createCourse: (payload: {
    code: string;
    name: string;
    intakeId: string;
    description?: string;
    startDate: string;
    endDate: string;
    passScore: number;
    completionCriteria?: {minMaterialPercent:number;minAttendancePercent:number;requireChecklistApproved:boolean;checklistMode:'standard'|'assignment_count';requiredAssignmentCount:number};
    status?: 'Nháp' | 'Đang mở' | 'Đã đóng' | 'Lưu trữ';
    artworkVariant?: 'crimson-grid' | 'navy-arc' | 'prism-red' | 'slate-bars';
  }) =>
    apiFetch<{ course: unknown }>('/api/courses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateCourse: (
    courseId: string,
    payload: {
      code?: string;
      name?: string;
      description?: string;
      startDate?: string;
      endDate?: string;
      passScore?: number;
      completionCriteria?: {minMaterialPercent:number;minAttendancePercent:number;requireChecklistApproved:boolean;checklistMode:'standard'|'assignment_count';requiredAssignmentCount:number};
      status?: 'Nháp' | 'Đang mở' | 'Đã đóng' | 'Lưu trữ';
    }
  ) =>
    apiFetch<{ course: unknown }>(`/api/courses/${courseId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  enrollCourses: (courseIds: string[], userIds: string[]) =>
    apiFetch<{ ok: boolean; result: { course_id: string; enrolled_count: number; skipped_count: number }[] }>('/api/courses/enroll-bulk', {
      method: 'POST',
      body: JSON.stringify({ courseIds, userIds }),
    }),

  toggleMaterial: (materialId: string) =>
    apiFetch<{ completed: boolean }>(`/api/materials/${materialId}/toggle`, {
      method: 'POST',
    }),

  createMaterial: (
    courseId: string,
    payload: {
      title: string;
      materialType: 'Tài liệu PDF' | 'Bài giảng video' | 'Quy trình nội bộ' | 'Hướng dẫn thực hành' | 'Liên kết';
      summary: string;
      durationLabel: string;
      externalUrl?: string | null;
      fileId?: string | null;
    }
  ) =>
    apiFetch<{ material: unknown }>(`/api/courses/${courseId}/materials`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createAssignment: (payload: {
    courseId: string;
    title: string;
    description: string;
    instructions?: string;
    dueAt: string;
    maxScore: number;
    passThreshold: number;
    weight: number;
    isHiddenScore: boolean;
  }) =>
    apiFetch<{ assignment: unknown }>('/api/assignments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitAssignment: (
    assignmentId: string,
    payload: { mode: 'draft' | 'submit'; text: string; attachments: Array<{ fileId?: string; name: string }> }
  ) =>
    apiFetch<{ submission: unknown }>(`/api/assignments/${assignmentId}/submit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  gradeSubmission: (
    submissionId: string,
    payload: { score: number | null; feedback: string; requestResubmit: boolean }
  ) =>
    apiFetch<{ submission: unknown }>(`/api/submissions/${submissionId}/grade`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createQuiz: (
    courseId: string,
    payload: {
      title: string;
      description: string;
      dueAt: string;
      durationMinutes: number;
      opensAt?:string|null;
      maxAttempts: number;
      maxScore: number;
      passThreshold: number;
      weight: number;
      isHiddenScore: boolean;
      allowReviewAnswers: boolean;
      reviewAttempts?:number[];
      questions: QuizQuestionInput[];
    }
  ) =>
    apiFetch<{ quiz: unknown }>(`/api/courses/${courseId}/quizzes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  importQuizPreview: (courseId:string,file:File) => {
    const body=new FormData();body.append('file',file);
    return apiFetch<{questions:QuizQuestionInput[];count:number}>(`/api/courses/${courseId}/quizzes/import-preview`,{method:'POST',body});
  },

  recordQuizFullscreenExit: (attemptId: string, eventId: string) =>
    apiFetch<{exitCount:number;needsReview:boolean;status:string;submittedAt:string|null}>(
      `/api/quiz-attempts/${attemptId}/fullscreen-exit`, { method:'POST', body:JSON.stringify({eventId}) }),

  startQuizAttempt: (quizId: string) =>
    apiFetch<{ attempt: unknown; answers: unknown[] }>(`/api/quizzes/${quizId}/start`, {
      method: 'POST',
    }),

  saveQuizAnswer: (
    attemptId: string,
    payload: { questionId: string; selectedIndices: number[]; essayText: string;expectedRevision?:number;requestId?:string }
  ) =>
    apiFetch<{ answer: {revision:number} }>(`/api/quiz-attempts/${attemptId}/answer`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitQuizAttempt: (attemptId: string) =>
    apiFetch<{ attempt: unknown }>(`/api/quiz-attempts/${attemptId}/submit`, {
      method: 'POST',
    }),

  gradeQuizEssay: (
    attemptId: string,
    payload: {
      questionGrades: Array<{ answerId: string; awardedPoints: number; feedback: string }>;
      overallFeedback: string;
    }
  ) =>
    apiFetch<{ attempt: unknown }>(`/api/quiz-attempts/${attemptId}/grade-essay`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  gradeManualItem: (
    itemId: string,
    payload: { learnerId: string; score: number | null; feedback: string; reason: string }
  ) =>
    apiFetch<{ grade: unknown }>(`/api/grade-items/${itemId}/grade`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Practice, KPI, Checklist, Mentoring, Sessions
  createOrGetJournal: (payload: {
    courseId: string;
    learnerId?: string;
    periodCode: string;
    periodLabel: string;
    roadmapPhase: string;
    sundayDate?: string;
  }) =>
    apiFetch<{ journal: unknown }>('/api/practice/journals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  transitionJournal: (
    journalId: string,
    payload: {
      expectedRevision: number;
      nextStatus: 'Nháp' | 'Đã gửi' | 'Yêu cầu sửa' | 'Đã duyệt' | 'Mở lại';
      reason: string;
      workSummary?: string;
      resultsSummary?: string;
      blockersSummary?: string;
      nextPlan?: string;
      evidenceLinks?: string[];
      kpiMetrics?: KpiMetricsInput;
    }
  ) =>
    apiFetch<{ journal: unknown; kpiSummary: unknown }>(
      `/api/practice/journals/${journalId}/transition`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  saveTrainingSession: (id:string|null,payload:{courseId:string;expectedRevision?:number;title:string;scheduledStart:string;scheduledEnd:string;locationOrLink:string;reason:string}) =>
    apiFetch<{session:unknown}>(id ? `/api/practice/sessions/${id}` : '/api/practice/sessions',{method:id?'PATCH':'POST',body:JSON.stringify(payload)}),
  createTrainingRegistration: (payload: {
    intakeId: string; title: string; eventKind: 'training' | 'talkshow';
    scheduledStart: string; scheduledEnd: string; registrationClosesAt: string; locationOrLink: string;
  }) => apiFetch('/api/practice/training-registrations', { method: 'POST', body: JSON.stringify(payload) }),
  voteTrainingRegistration: (id: string, payload: { attending: boolean; note: string; expectedRevision: number }) =>
    apiFetch(`/api/practice/training-registrations/${id}/vote`, { method: 'POST', body: JSON.stringify(payload) }),
  setTrainingRegistrationOpen: (id: string, expectedRevision: number, open: boolean) =>
    apiFetch(`/api/practice/training-registrations/${id}/open`, {
      method: 'PATCH', body: JSON.stringify({ expectedRevision, open }),
    }),

  updateChecklistItem: (
    itemId: string,
    payload: {
      status: 'Nháp' | 'Đã gửi' | 'Yêu cầu sửa' | 'Đã duyệt';
      evidenceText?: string;
      evidenceFileId?: string | null;
      reviewNote?: string;
    }
  ) =>
    apiFetch<{ item: unknown }>(`/api/practice/checklist/${itemId}/update`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createMentoringMeeting: (payload: {
    intakeId: string;
    courseId?: string | null;
    learnerId: string;
    meetingAt: string;
    title: string;
    sharedSummary: string;
    nextActions: string;
    privateNote?: string;
  }) =>
    apiFetch<{ meeting: unknown }>('/api/practice/mentoring/meetings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createMentoringTask: (payload: {
    intakeId: string;
    courseId?: string | null;
    learnerId: string;
    title: string;
    description: string;
    dueAt?: string | null;
  }) =>
    apiFetch<{ task: unknown }>('/api/practice/mentoring/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createMentorWorkTask: (payload:{courseId:string;mentorId:string;title:string;description:string;dueAt:string})=>apiFetch<{task:unknown}>('/api/practice/mentoring/mentor-work',{method:'POST',body:JSON.stringify(payload)}),
  reportMentorWorkTask: (id:string,evidenceText:string)=>apiFetch<{task:unknown}>(`/api/practice/mentoring/mentor-work/${id}/report`,{method:'POST',body:JSON.stringify({evidenceText})}),
  reviewMentorWorkTask: (id:string,status:'Đã duyệt'|'Yêu cầu sửa',reviewNote:string)=>apiFetch<{task:unknown}>(`/api/practice/mentoring/mentor-work/${id}/review`,{method:'POST',body:JSON.stringify({status,reviewNote})}),

  updateMentoringTask: (
    taskId: string,
    payload: {
      status: 'Nháp' | 'Đã gửi' | 'Yêu cầu sửa' | 'Đã duyệt';
      evidenceText?: string;
      reviewNote?: string;
    }
  ) =>
    apiFetch<{ task: unknown }>(`/api/practice/mentoring/tasks/${taskId}/update`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recordSessionAttendance: (
    sessionId: string,
    payload: {
      learnerId: string;
      status: 'Chưa điểm danh' | 'Có mặt' | 'Đi muộn' | 'Vắng' | 'Có phép' | 'Học bù';
      note?: string;
      expectedRevision?: number;
    }
  ) =>
    apiFetch<{ attendance: unknown }>(`/api/practice/sessions/${sessionId}/attendance`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitMakeup: (payload: {
    missedAttendanceId: string;
    makeupSessionId?: string | null;
    evidenceNote: string;
  }) =>
    apiFetch<{ makeup: unknown }>('/api/practice/makeup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  reviewMakeup: (
    makeupId: string,
    payload: { status: 'Đã duyệt' | 'Yêu cầu sửa'; reason: string }
  ) =>
    apiFetch<{ makeup: unknown }>(`/api/practice/makeup/${makeupId}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createBaseline: (payload: {
    membershipId: string;
    courseId?: string | null;
    learnerId: string;
    dimension: string;
    capturedDate: string;
    source: string;
    rawText: string;
    unit?: string;
    normalizationNote?: string;
  }) =>
    apiFetch<{ baseline: unknown }>('/api/practice/baselines', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Reports, Notifications, Discussions, Support
  getReportSummary: (intakeId?: string,filters:ReportFilters={}) =>
    apiFetch<ReportSummary>(`/api/reports/summary${reportQuery(intakeId,filters)}`),

  downloadReportCsv: async (intakeId?: string,filters:ReportFilters={}) => {
    const res = await apiResponse(`/api/reports/export.csv${reportQuery(intakeId,filters)}`);
    if (!res.ok || res.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'text/csv') {
      throw new ApiError(res.status, 'EXPORT_FAILED', 'Không thể tải báo cáo CSV.');
    }
    // Response.text() strips the UTF-8 BOM needed by Excel for Vietnamese text.
    return '\uFEFF' + (await res.text()).replace(/^\uFEFF/, '');
  },

  setInboxState: (kind:import('../types/lms').InboxKind,id:string,state:import('../types/lms').InboxState) =>
    apiFetch<{ok:boolean}>('/api/reports/inbox/state',{method:'POST',body:JSON.stringify({kind,id,state})}),

  markNotificationRead: (id: string, read = true) =>
    apiFetch<{ ok: boolean }>(`/api/reports/notifications/${id}/${read ? 'read' : 'unread'}`, { method: 'POST' }),

  markAllNotificationsRead: () =>
    apiFetch<{ ok: boolean }>('/api/reports/notifications/mark-all-read', { method: 'POST' }),

  runReminders: () =>
    apiFetch<{ ok: boolean; remindersCreated: number }>('/api/reports/run-reminders', {
      method: 'POST',
    }),

  createDiscussion: (payload: { attachmentId?:string; courseId: string; title: string; body: string }) =>
    apiFetch<{ thread: unknown }>('/api/reports/discussions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  starDiscussion:(id:string,starred:boolean)=>apiFetch('/api/reports/discussions/'+id+'/star',{method:'POST',body:JSON.stringify({starred})}),
  replyDiscussion: (threadId: string, body: string,extra?:{parentId:string;title?:string;attachmentId?:string}) =>
    apiFetch<{ post: unknown }>(`/api/reports/discussions/${threadId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ body,...extra }),
    }),

  listSupplementalChecklist: (courseId:string)=>apiFetch<SupplementalChecklist>(`/api/practice/courses/${courseId}/supplemental-checklist`),
  createSupplementalChecklist: (courseId:string,payload:SupplementalCreate)=>apiFetch<{items:SupplementalItem[]}>(`/api/practice/courses/${courseId}/supplemental-checklist`,{method:'POST',body:JSON.stringify(payload)}),
  stopSupplementalRule: (id:string)=>apiFetch<{rule:SupplementalRule}>(`/api/practice/supplemental-rules/${id}/stop`,{method:'POST'}),
  transitionSupplementalChecklist: (id:string,payload:SupplementalTransition)=>apiFetch<{item:SupplementalItem}>(`/api/practice/supplemental-checklist/${id}/transition`,{method:'POST',body:JSON.stringify(payload)}),
  getSupportTicket: (id:string)=>apiFetch<SupportDetail>(`/api/reports/support-tickets/${id}`),
  transitionSupportTicket: (id:string,payload:SupportTransition)=>apiFetch<{ticket:SupportTicketRecord}>(`/api/reports/support-tickets/${id}/transition`,{method:'POST',body:JSON.stringify(payload)}),
  createSupportTicket: (payload: { category: string; subject: string; message: string }) =>
    apiFetch<{ ticket: unknown }>('/api/reports/support-tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
