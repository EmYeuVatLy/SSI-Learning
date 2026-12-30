import type {Database} from '../../server/database.types';
type DbRow<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row'];
import { DEFAULT_PROGRAM_CONFIG, TEMPLATE_ROADMAP_PHASES } from '../../shared/templates';
import { DEFAULT_SHIFT_CONFIG, getVnNow } from '../../shared/time';
import { formatVnDateTime } from '../utils/lmsHelpers';
import type {
  ApprovalItem,
  AttachmentRef,
  AttendanceRecord,
  Cohort,
  Course,
  LifecycleStatus,
  LmsStoreState,
  ProgramVersion,
  UserProfile,
  WorkflowStatus,
} from '../types/lms';
import type { CourseGradeSummary } from '../../shared/grading';
import type { KpiEvaluationSummary, KpiMetricsInput } from '../../shared/kpi';

const ROLE_LABELS: Record<UserProfile['role'], string> = {
  admin: 'Quản trị đào tạo chi nhánh',
  mentor: 'Mentor hướng dẫn',
  manager: 'Quản lý tổng hợp (chỉ báo cáo tổng hợp)',
  learner: 'Thực tập sinh / Học việc',
};

function journalSource(summary: KpiEvaluationSummary | null, input: KpiMetricsInput) {
  const valid = summary?.metrics?.filter(m => m.status === 'Hợp lệ') ?? [];
  const checklist = valid.filter(m => m.key === 'channel_checklist').length;
  const journal = valid.filter(m => m.key !== 'channel_checklist' && input[m.key] != null).length;
  const sources = [
    journal && journal + ' chỉ số từ nhật ký',
    checklist && checklist + (journal ? ' từ checklist' : ' chỉ số từ checklist'),
  ].filter(Boolean);
  return sources.join(' · ') || 'Chưa có chỉ số xác nhận';
}

function toAttachmentRefs(raw: unknown): AttachmentRef[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (typeof item === 'string') return { name: item };
    if (item && typeof item === 'object') {
      const obj = item as { fileId?: string; name?: string };
      return { fileId: obj.fileId, name: obj.name || 'tep-dinh-kem' };
    }
    return { name: 'tep-dinh-kem' };
  });
}

export function mapWorkspacePayload(raw: Record<string, unknown>): {
  actor: UserProfile;
  state: LmsStoreState;
} {
  const serverVnNow = (raw.serverVnNow as { date: string; time: string; isoUtc: string }) || {
    date: getVnNow().date,
    time: getVnNow().time,
    isoUtc: new Date().toISOString(),
  };

  const cur = raw.currentUser as {
    id: string;
    code: string;
    username: string;
    fullName: string;
    displayEmail: string | null;
    role: UserProfile['role'];
    mustChangePassword: boolean;
    department: string;
    assignedIntakeIds?: string[];
  };

  const rawJournalRevisions=(raw.journalRevisions || []) as DbRow<'weekly_journal_revisions'>[];
  const rawChecklistHistory=(raw.checklistHistory || []) as DbRow<'checklist_history'>[];
  const rawPracticeEvents=(raw.practiceEvents || []) as DbRow<'practice_event_history'>[];
  const rawSubmissionRevisions=(raw.submissionRevisions || []) as DbRow<'assignment_submission_revisions'>[];
  const rawUsers = (raw.users as Array<DbRow<'profiles'> & {username?:string}>) || [];
  const archivedUserIds=new Map(((raw.archivedUsers || []) as Array<{id:string;archived_at:string}>).map(u=>[u.id,u.archived_at]));
  const rawIntakes = (raw.intakes as Array<DbRow<'intakes'>>) || [];
  const rawIntakeMentors = ((raw.intakeMentors as Array<DbRow<'intake_mentors'>>) || []).filter(link=>link.is_active !== false);
  const rawMemberships = (raw.memberships as Array<(DbRow<'intake_memberships'> & {private_note?:string})>) || [];
  const rawLifecycle = (raw.lifecycleHistory as Array<DbRow<'lifecycle_history'>>) || [];
  const rawProgramVersions = (raw.programVersions as Array<DbRow<'program_versions'>>) || [];
  const rawCourses = (raw.courses as Array<DbRow<'courses'>>) || [];
  const rawSections = (raw.sections as Array<DbRow<'course_sections'>>) || [];
  type CreatedItem = {created_at:string;id:string};
  const oldestFirst = (a:CreatedItem,b:CreatedItem) =>
    Date.parse(a.created_at)-Date.parse(b.created_at) || a.id.localeCompare(b.id);
  const rawMaterials = (raw.materials as Array<DbRow<'learning_materials'>>) || [];
  const rawMaterialProgress = (raw.materialProgress as Array<DbRow<'material_progress'>>) || [];
  const rawEnrollments = (raw.enrollments as Array<DbRow<'course_enrollments'>>) || [];
  const rawAssignments = (raw.assignments as Array<DbRow<'assignments'>>) || [];
  const rawSubmissions = (raw.submissions as Array<DbRow<'assignment_submissions'>>) || [];
  const rawQuizzes = (raw.quizzes as Array<DbRow<'quizzes'>>) || [];
  const rawQuestions = (raw.questions as Array<DbRow<'quiz_questions'>>) || [];
  const rawAnswerKeys = (raw.answerKeys as Array<DbRow<'quiz_answer_keys'>>) || [];
  const reviews = new Map<string, Record<string,number[]>>();
  for(const row of (raw.quizReviews||[]) as {attempt_id:string;question_id:string;solution:number[]}[]){
    if(!reviews.has(row.attempt_id))reviews.set(row.attempt_id,{});
    reviews.get(row.attempt_id)![row.question_id]=row.solution;
  }
  const fullscreenExits = new Map(((raw.quizFullscreenStates || []) as {attempt_id:string;exit_count:number}[])
    .map(record => [record.attempt_id, record.exit_count]));
  const reviewableAttempts = new Set(((raw.quizReviewableAttempts || []) as { attempt_id: string }[])
    .map(record => record.attempt_id));
  const rawAttempts = (raw.attempts as Array<DbRow<'quiz_attempts'>>) || [];
  const rawAnswers = (raw.answers as Array<DbRow<'quiz_answers'>>) || [];
  const rawGradeItems = (raw.gradeItems as Array<DbRow<'grade_items'>>) || [];
  const rawGrades = (raw.grades as Array<DbRow<'grades'>>) || [];
  const rawSessions = (raw.trainingSessions as Array<DbRow<'training_sessions'>>) || [];
  const rawSessionAtt = (raw.sessionAttendance as Array<DbRow<'session_attendance'>>) || [];
  const rawMakeupLinks = (raw.makeupLinks as Array<DbRow<'makeup_links'>>) || [];
  const rawAttendance = (raw.attendanceRecords as Array<DbRow<'attendance_records'>>) || [];
  const rawCorrections = (raw.attendanceCorrections as Array<DbRow<'attendance_correction_requests'>>) || [];
  const rawAttAudit = (raw.attendanceAuditLogs as Array<DbRow<'attendance_audit_logs'>>) || [];
  const rawJournals = (raw.weeklyJournals as Array<DbRow<'weekly_journals'>>) || [];
  const rawChecklist = (raw.checklistItems as Array<DbRow<'checklist_items'>>) || [];
  const rawMeetings = (raw.mentoringMeetings as Array<DbRow<'mentoring_meetings'>>) || [];
  const rawPrivateNotes = (raw.mentoringPrivateNotes as Array<DbRow<'mentoring_private_notes'>>) || [];
  const rawTasks = (raw.mentoringTasks as Array<DbRow<'mentoring_tasks'>>) || [];
  const rawMentorWork = (raw.mentorWorkTasks as Array<DbRow<'mentor_work_tasks'>>) || [];
  const rawBaselines = (raw.baselineSnapshots as Array<DbRow<'baseline_snapshots'>>) || [];
  const rawNotifications = (raw.notifications as Array<DbRow<'notifications'>>) || [];
  const rawThreads = (raw.discussionThreads as Array<DbRow<'discussion_threads'>&{starred?:boolean}>) || [];
  const rawPosts = (raw.discussionPosts as Array<DbRow<'discussion_posts'>&{richBody?:string;author_name?:string}>) || [];
  const rawTickets = (raw.supportTickets as Array<DbRow<'support_tickets'>>) || [];
  const rawAudits = (raw.auditLogs as Array<DbRow<'audit_logs'>>) || [];
  const rawSettingsArr = (raw.systemSettings as Array<DbRow<'system_settings'>>) || [];
  const rawFiles = (raw.fileObjects as Array<DbRow<'file_objects'>>) || [];
  const materialFiles = new Map(rawFiles.filter(f => f.entity_type === 'material').map(f => [f.id, f]));

  const systemSettings: Record<string, Record<string, unknown>> = {};
  for (const s of rawSettingsArr) {
    systemSettings[String(s.key)] = (s.value as Record<string, unknown>) || {};
  }

  const shiftCfg = (systemSettings.attendance_shift || {}) as Record<string, unknown>;
  const shiftStart = String(shiftCfg.shiftStart || DEFAULT_SHIFT_CONFIG.shiftStart);
  const shiftEnd = String(shiftCfg.shiftEnd || DEFAULT_SHIFT_CONFIG.shiftEnd);
  const lateThreshold = String(shiftCfg.lateThreshold || DEFAULT_SHIFT_CONFIG.lateThreshold);

  const userById = new Map<string, Record<string, unknown>>();
  for (const u of rawUsers) userById.set(String(u.id), u);

  const cohorts: Cohort[] = rawIntakes.map((intake) => {
    const id = String(intake.id);
    const mentorLinks = rawIntakeMentors.filter((im) => String(im.intake_id) === id);
    const mentorIds = mentorLinks.map((m) => String(m.mentor_id));
    const firstMentor = mentorIds[0] ? userById.get(mentorIds[0]) : undefined;
    return {
      id,
      code: String(intake.code),
      name: String(intake.name),
      startDate: String(intake.start_date),
      endDate: String(intake.end_date),
      mentorId: mentorIds[0] || '',
      mentorName: firstMentor ? String(firstMentor.full_name) : 'Chưa gán Mentor',
      mentorIds,
      status: (intake.status as Cohort['status']) || 'Đang diễn ra',
      programVersionId: String(intake.program_version_id),
    };
  });

  const cohortById = new Map(cohorts.map((c) => [c.id, c]));

  const users: UserProfile[] = rawUsers.map((u) => {
    const id = String(u.id);
    const role = (u.role as UserProfile['role']) || 'learner';
    const memb =
      rawMemberships.find((m) => String(m.user_id) === id && m.is_current) ||
      rawMemberships.find((m) => String(m.user_id) === id);
    const cohort = memb ? cohortById.get(String(memb.intake_id)) : undefined;
    const assignedCohortIds =
      role === 'mentor'
        ? rawIntakeMentors.filter((im) => String(im.mentor_id) === id).map((im) => String(im.intake_id))
        : undefined;

    return {
      id,
      code: String(u.code || ''),
      name: String(u.full_name || ''),
      email: String(u.display_email || `${String(u.code || '').toLowerCase()}@ssi.internal`),
      username: id === cur.id ? cur.username : String(u.username || u.code || '').toLowerCase(),
      role,
      roleLabel: ROLE_LABELS[role],
      accountStatus: (u.account_status as 'active' | 'locked') || 'active',
      archivedAt: archivedUserIds.get(id) || null,
      mustChangePassword: Boolean(u.must_change_password),
      department: String(u.department || 'Chi nhánh SSI'),
      membershipId: memb ? String(memb.id) : undefined,
      membershipRevision: memb ? Number(memb.revision || 1) : undefined,
      membershipPeriods: rawMemberships.filter(m => m.user_id === id).map(m => ({
        intakeId: m.intake_id, start: m.internship_start_date, end: m.end_date,
      })),
      cohortIds: rawMemberships.filter(m=>m.user_id===id && m.status==='Đang tham gia').map(m=>m.intake_id),
      cohortId: cohort?.id || '',
      cohortName:
        role === 'mentor'
          ? (assignedCohortIds || []).map((cid) => cohortById.get(cid)?.code).filter(Boolean).join(', ') || 'Chưa phân công đợt'
          : rawMemberships.filter(m=>m.user_id===id && m.status==='Đang tham gia').map(m=>cohortById.get(m.intake_id)?.name).filter(Boolean).join(' · ') || cohort?.name || 'Chưa xếp đợt',
      mentorId: cohort?.mentorId,
      mentorName: cohort?.mentorName,
      joinDate: memb ? String(memb.internship_start_date) : serverVnNow.date,
      trainingStartDate: memb ? String(memb.training_start_date) : undefined,
      roadmapStartDate: memb ? String(memb.roadmap_start_date) : undefined,
      endDate: memb?.end_date ? String(memb.end_date) : null,
      lifecycleStatus: (memb?.status as LifecycleStatus) || 'Đang tham gia',
      privateNote: memb?.private_note !== undefined ? String(memb.private_note || '') : undefined,
      assignedCohortIds,
    };
  });

  const actorInUsers = users.find((u) => u.id === cur.id);
  const actor: UserProfile = actorInUsers
    ? {
        ...actorInUsers,
        email: String(cur.displayEmail || userById.get(cur.id)?.display_email || ''),
        department: cur.department || actorInUsers.department,
        username: cur.username,
        assignedCohortIds: cur.assignedIntakeIds || actorInUsers.assignedCohortIds,
      }
    : {
        id: cur.id,
        code: cur.code,
        name: cur.fullName,
        email: cur.displayEmail || '',
        username: cur.username,
        role: cur.role,
        roleLabel: ROLE_LABELS[cur.role],
        accountStatus: 'active',
        mustChangePassword: cur.mustChangePassword,
        department: cur.department,
        cohortId: '',
        cohortName: cur.role === 'learner' ? 'Chưa xếp đợt' : cur.department,
        joinDate: serverVnNow.date,
        lifecycleStatus: 'Đang tham gia',
        assignedCohortIds: cur.assignedIntakeIds || [],
      };

  const sectionGroupById = new Map<string, Course['materials'][number]['group']>();
  for (const s of rawSections) {
    sectionGroupById.set(String(s.id), (s.group_key as Course['materials'][number]['group']) || 'hoc_lieu');
  }

  const answerKeyMap = new Map<string, { correctIndices: number[]; rubricNote: string }>();
  for (const ak of rawAnswerKeys) {
    answerKeyMap.set(String(ak.question_id), {
      correctIndices: Array.isArray(ak.correct_indices) ? (ak.correct_indices as number[]) : [],
      rubricNote: String(ak.rubric_note || ''),
    });
  }

  const courses: Course[] = rawCourses.map((c) => {
    const cid = String(c.id);
    const cohort = cohortById.get(String(c.intake_id));
    const completion=(c.completion_criteria || {}) as Record<string,unknown>;
    const courseVersion=rawProgramVersions.find(v=>v.id===cohort?.programVersionId);
    const courseConfig=(courseVersion?.config || DEFAULT_PROGRAM_CONFIG) as typeof DEFAULT_PROGRAM_CONFIG;
    const enrolledIds = rawEnrollments
      .filter((e) => String(e.course_id) === cid && String(e.status) !== 'suspended')
      .map((e) => String(e.user_id));

    const materials = rawMaterials
      .filter((m) => String(m.course_id) === cid)
      .sort((a,b)=>a.sort_order-b.sort_order || Date.parse(a.updated_at)-Date.parse(b.updated_at) || a.id.localeCompare(b.id))
      .map((m) => {
        const mid = String(m.id);
        const file = m.file_object_id ? materialFiles.get(m.file_object_id) : undefined;
        const fileAccess = !file || file.material_access === 'hidden' ? 'hidden' as const
          : file.material_access === 'view' ? 'view' as const : 'download' as const;
        const completedBy = rawMaterialProgress
          .filter((mp) => String(mp.material_id) === mid)
          .map((mp) => String(mp.user_id));
        return {
          id: mid,
          courseId: cid,
          group: (m.group_key as Course['materials'][number]['group']) || (m.section_id ? sectionGroupById.get(String(m.section_id)) : null) || 'hoc_lieu',
          title: String(m.title),
          type: (m.material_type as Course['materials'][number]['type']) || 'Tài liệu PDF',
          durationLabel: String(m.duration_label || '20 phút'),
          completedByLearnerIds: completedBy,
          updatedAt: String(m.updated_at || c.created_at || serverVnNow.date).slice(0, 10),
          summary: String(m.content_markdown || ''),
          externalUrl: m.external_url ? String(m.external_url) : null,
          fileId: m.file_object_id ? String(m.file_object_id) : null,
          fileAccess,
          fileMime: file?.mime_type,
          canEditFileAccess: !!file && (cur.role === 'admin' || (cur.role === 'mentor' && cur.id === file.owner_id)),
        };
      });

    const assignments = rawAssignments
      .filter((a) => String(a.course_id) === cid)
      .sort(oldestFirst)
      .map((a) => {
        const aid = String(a.id);
        const subs = rawSubmissions
          .filter((s) => String(s.assignment_id) === aid)
          .map((s) => ({
            id: String(s.id),
            learnerId: String(s.learner_id),
            submittedAt: s.submitted_at ? formatVnDateTime(String(s.submitted_at)) : 'Bản nháp',
            text: String(s.latest_text || ''),
            attachments: toAttachmentRefs(s.latest_attachments),
            score: s.score !== null && s.score !== undefined ? Number(s.score) : null,
            feedback: s.feedback ? String(s.feedback) : undefined,
            status: (s.status as Course['assignments'][number]['submissions'][number]['status']) || 'Đã nộp',
            isLate: Boolean(s.is_late),
            revision: Number(s.revision || 1),
          }));

        return {
          id: aid,
          courseId: cid,
          group: (a.group_key as Course['assignments'][number]['group']) || 'bai_tap',
          title: String(a.title),
          description: String(a.description || ''),
          instructions: String(a.instructions || ''),
          dueDate: formatVnDateTime(String(a.due_at)).replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1'),
          maxScore: Number(a.max_score || 100),
          passThreshold: Number(a.pass_threshold || 70),
          weight: Number(a.weight || 0),
          isHiddenScore: Boolean(a.is_hidden_score),
          allowLate: Boolean(a.allow_late),
          attachments: rawFiles.filter(f=>f.entity_type==='assignment_prompt' && f.entity_id===aid).map(f=>({fileId:f.id,name:f.original_name})),
          submissions: subs,
        };
      });

    const quizzes = rawQuizzes
      .filter((q) => String(q.course_id) === cid)
      .sort(oldestFirst)
      .map((q) => {
        const qid = String(q.id);
        const qs = rawQuestions
          .filter((qq) => String(qq.quiz_id) === qid)
          .sort((a,b)=>a.sort_order-b.sort_order)
          .map((qq) => {
            const ak = answerKeyMap.get(String(qq.id));
            return {
              id: String(qq.id),
              questionType: (qq.question_type as 'single_choice' | 'multi_choice' | 'essay') || 'single_choice',
              prompt: String(qq.prompt),
              options: Array.isArray(qq.options) ? (qq.options as string[]) : [],
              points: Number(qq.points || 10),
              correctIndices: ak?.correctIndices,
              rubricNote: ak?.rubricNote,
            };
          });

        const attempts = rawAttempts
          .filter((at) => String(at.quiz_id) === qid)
          .map((at) => {
            const atId = String(at.id);
            const atAns = rawAnswers.filter((an) => String(an.attempt_id) === atId);
            const answersMap: Record<string, number[]> = {};
            const essayMap: Record<string, string> = {};
            for (const an of atAns) {
              const qId = String(an.question_id);
              answersMap[qId] = Array.isArray(an.selected_indices) ? (an.selected_indices as number[]) : [];
              if (an.essay_text) essayMap[qId] = String(an.essay_text);
            }
            const remainingSec = Math.max(
              0,
              Math.floor((new Date(String(at.expires_at)).getTime() - Date.now()) / 1000)
            );
            return {
              id: atId,
              learnerId: String(at.learner_id),
              attemptNumber: Number(at.attempt_number || 1),
              fullscreenExits: fullscreenExits.get(at.id) ?? 0,
              canReview: reviewableAttempts.has(atId),
              elapsedSeconds: at.submitted_at
                ? Math.max(0, Math.floor((Date.parse(at.submitted_at) - Date.parse(at.started_at)) / 1000))
                : undefined,
              startedAt: formatVnDateTime(String(at.started_at)),
              expiresAt: String(at.expires_at),
              submittedAt: at.submitted_at ? formatVnDateTime(String(at.submitted_at)) : undefined,
              answers: answersMap,
              solutions: reviews.get(atId),
              essayAnswers: essayMap,
              answerRows: atAns.map((an) => ({
                revision:Number(an.revision||1),
                id: String(an.id),
                attemptId: atId,
                questionId: String(an.question_id),
                selectedIndices: Array.isArray(an.selected_indices) ? (an.selected_indices as number[]) : [],
                essayText: String(an.essay_text || ''),
                awardedPoints: an.awarded_points !== null && an.awarded_points !== undefined ? Number(an.awarded_points) : null,
                feedback: String(an.grader_feedback || ''),
              })),
              remainingSeconds: remainingSec,
              status: (at.status as Course['quizzes'][number]['attempts'][number]['status']) || 'Đang làm',
              score: at.total_score !== null && at.total_score !== undefined ? Number(at.total_score) : null,
              feedback: at.feedback ? String(at.feedback) : undefined,
            };
          });

        return {
          id: qid,
          courseId: cid,
          group: (q.group_key as Course['quizzes'][number]['group']) || 'bai_tap',
          title: String(q.title),
          description: String(q.description || ''),
          dueAt: q.due_at || null,
          opensAt:q.opens_at || null,
          dueDate: formatVnDateTime(String(q.due_at)).replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1'),
          durationMinutes: Number(q.duration_minutes || 15),
          maxAttempts: Number(q.max_attempts || 2),
          maxScore: Number(q.max_score || 100),
          passThreshold: Number(q.pass_threshold || 70),
          weight: Number(q.weight || 0),
          isHiddenScore: Boolean(q.is_hidden_score),
          allowReviewAnswers: Boolean(q.allow_review_answers),
          reviewAttempts: q.review_attempts ?? undefined,
          shuffleQuestions: Boolean(q.shuffle_questions),
          questions: qs,
          attempts,
        };
      });

    const currentStatuses = rawBaselines
      .filter((b) => String(b.course_id || '') === cid || (!b.course_id && enrolledIds.includes(String(b.learner_id))))
      .map((b) => ({
        id: String(b.id),
        courseId: cid,
        learnerId: String(b.learner_id),
        dimension: String(b.dimension),
        rangeValue: String(b.raw_text),
        source: String(b.source),
        updatedAt: String(b.captured_date),
        note: String(b.normalization_note || ''),
        unit: String(b.unit || ''),
      }));

    return {
      id: cid,
      code: String(c.code),
      name: String(c.name),
      cohortId: String(c.intake_id),
      cohortName: cohort?.name || 'Đợt thực tập',
      description: String(c.description || ''),
      startDate: String(c.start_date),
      endDate: String(c.end_date),
      passScore: Number(c.pass_score || 70),
      status: (c.status as Course['status']) || 'Đang mở',
      completionCriteria: {
        minMaterialPercent: Number(completion.minMaterialPercent ?? 80),
        minAttendancePercent: Number(completion.minAttendancePercent ?? 85),
        requireChecklistApproved: Boolean(completion.requireChecklistApproved ?? true),
        checklistMode: completion.checklistMode === 'assignment_count' ? 'assignment_count' : 'standard',
        requiredAssignmentCount: Number(completion.requiredAssignmentCount ?? 1),
      },
      mentorName: cohort?.mentorName || 'Mentor chi nhánh',
      enrolledUserIds: enrolledIds,
      activeEnrolledUserIds: rawEnrollments.filter(e=>e.course_id===cid&&e.status==='active').map(e=>e.user_id),
      artworkVariant: (c.artwork_variant as Course['artworkVariant']) || 'crimson-grid',
      roadmap: Array.isArray(c.roadmap) ? c.roadmap as unknown as Course['roadmap'] : (courseConfig.templates?.roadmapPhases || TEMPLATE_ROADMAP_PHASES).map((ph) => ({
        id: `${cid}-rm-${ph.order}`,
        weekLabel: ph.weekLabel,
        title: ph.title,
        targetOutcome: ph.targetOutcome,
        status: ph.order === 1 ? 'Đang thực hiện' : 'Sắp tới',
      })),
      materials,
      assignments,
      quizzes,
      currentStatuses,
    };
  });

  const attendance: AttendanceRecord[] = rawAttendance.map((rec) => {
    const rid = String(rec.id);
    const uid = String(rec.user_id);
    const prof = userById.get(uid);
    const corrections = rawCorrections.filter(cr => String(cr.attendance_id) === rid)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const corr = corrections.find(cr => cr.status === 'Chờ xử lý') ?? corrections[0];
    const logs = rawAttAudit
      .filter((al) => String(al.attendance_id) === rid)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((al) => ({
        id: String(al.id),
        timestamp: formatVnDateTime(String(al.created_at)),
        actorId: String(al.actor_id || ''),
        actorName: String(al.actor_name || 'Hệ thống'),
        action: String(al.action),
        before: String(al.before_state),
        after: String(al.after_state),
        reason: String(al.reason),
      }));

    return {
      id: rid,
      revision: Number(rec.revision || 1),
      userId: uid,
      userName: prof ? String(prof.full_name) : 'Nhân sự SSI',
      cohortId: rec.intake_id ?? '',
      date: String(rec.work_date),
      shiftName: String(rec.shift_name || DEFAULT_SHIFT_CONFIG.shiftName),
      shiftStart: String(rec.shift_start || DEFAULT_SHIFT_CONFIG.shiftStart),
      shiftEnd: String(rec.shift_end || DEFAULT_SHIFT_CONFIG.shiftEnd),
      lateThreshold: String(rec.late_threshold || DEFAULT_SHIFT_CONFIG.lateThreshold),
      selfClockIn: rec.self_clock_in ? String(rec.self_clock_in) : undefined,
      selfClockOut: rec.self_clock_out ? String(rec.self_clock_out) : undefined,
      verifiedClockIn: rec.verified_clock_in ? String(rec.verified_clock_in) : undefined,
      verifiedClockOut: rec.verified_clock_out ? String(rec.verified_clock_out) : undefined,
      checkInStatus: (rec.check_in_status as AttendanceRecord['checkInStatus']) || 'Chờ duyệt',
      checkOutStatus: (rec.check_out_status as AttendanceRecord['checkOutStatus']) || 'Chưa bấm',
      checkInConclusionMode: (rec.check_in_conclusion_mode as AttendanceRecord['checkInConclusionMode']) || 'schedule',
      conclusion: (rec.conclusion as AttendanceRecord['conclusion']) || 'Chưa xác nhận',
      lateMinutes: Number(rec.late_minutes || 0),
      evidence: rec.evidence ? String(rec.evidence) : undefined,
      decisionReason: rec.decision_reason ? String(rec.decision_reason) : undefined,
      archived: Boolean(rec.archived),
      archivedAt: rec.archived_at ? formatVnDateTime(String(rec.archived_at)) : undefined,
      adjustmentRequest: corr
        ? {
            id: String(corr.id),
            requestedIn: corr.requested_in ? String(corr.requested_in) : undefined,
            requestedOut: corr.requested_out ? String(corr.requested_out) : undefined,
            reason: String(corr.reason),
            status: (corr.status as 'Chờ xử lý' | 'Đã xử lý' | 'Từ chối') || 'Chờ xử lý',
            createdAt: formatVnDateTime(String(corr.created_at)),
          }
        : undefined,
      auditLog: logs,
    };
  });

  const weeklyJournals = rawJournals.map((j) => ({
    id: String(j.id),
    membershipId: String(j.membership_id),
    courseId: String(j.course_id),
    learnerId: String(j.learner_id),
    periodCode: j.period_code || '',
    periodLabel: j.period_label || j.period_code || 'Chưa xác định',
    roadmapPhase: String(j.roadmap_phase || ''),
    dueAt: j.due_at || '',
    status: (j.status as WorkflowStatus) || 'Nháp',
    revision: Number(j.revision || 1),
    workSummary: String(j.work_summary || ''),
    resultsSummary: String(j.results_summary || ''),
    blockersSummary: String(j.blockers_summary || ''),
    nextPlan: String(j.next_plan || ''),
    evidenceLinks: Array.isArray(j.evidence_links) ? (j.evidence_links as string[]) : [],
    kpiMetrics: (j.kpi_metrics as KpiMetricsInput) || {},
    kpiSummary: (j.kpi_summary as unknown as KpiEvaluationSummary | null) || null,
    overallPercent: ((j.kpi_summary as Record<string,unknown>)?.overallPercent != null ? Number((j.kpi_summary as Record<string,unknown>).overallPercent) : null),
    classification: String((j.kpi_summary as Record<string,unknown>)?.classification || 'Thiếu dữ liệu'),
    kpiPublished: j.status === 'Đã duyệt' && Boolean(j.kpi_published),
    reviewReason: rawJournalRevisions.filter(r=>r.journal_id===j.id).sort((a,b)=>b.revision_number-a.revision_number)[0]?.reason || '',
    updatedAt: formatVnDateTime(j.updated_at || j.created_at),
  }));

  const checklistItems = rawChecklist.map((ci) => ({
    id: String(ci.id),
    membershipId: String(ci.membership_id),
    courseId: String(ci.course_id),
    learnerId: String(ci.learner_id),
    itemOrder: Number(ci.item_order),
    title: String(ci.title),
    phaseLabel: ci.phase_label || '',
    dueWeekLabel: ci.due_week_label || '',
    status: (ci.status as WorkflowStatus) || 'Nháp',
    evidenceText: String(ci.evidence_text || ''),
    evidenceFileId: ci.evidence_file_id ? String(ci.evidence_file_id) : null,
    reviewNote: String(ci.review_note || ''),
    updatedAt: formatVnDateTime(ci.updated_at),
  }));

  const trainingSessions = rawSessions.map((s) => ({
    id: String(s.id),
    revision: s.revision,
    courseId: s.course_id ?? '',
    intakeId: String(s.intake_id),
    title: String(s.title),
    sessionOrder: Number(s.session_order),
    scheduledStart: String(s.scheduled_start),
    scheduledEnd: String(s.scheduled_end),
    locationOrLink: String(s.location_or_link || 'Phòng đào tạo SSI'),
    instructorId: s.instructor_id ? String(s.instructor_id) : null,
    registrationEnabled: s.registration_enabled,
    registrationOpen: s.registration_open,
    registrationClosesAt: s.registration_closes_at,
    eventKind: s.event_kind as 'training' | 'talkshow',
  }));

  const sessionAttendance = rawSessionAtt.map((sa) => ({
    id: String(sa.id),
    sessionId: String(sa.session_id),
    learnerId: String(sa.learner_id),
    status: (sa.status as LmsStoreState['sessionAttendance'][number]['status']) || 'Chưa điểm danh',
    verifiedBy: sa.verified_by ? String(sa.verified_by) : null,
    verifiedAt: sa.verified_at ? String(sa.verified_at) : null,
    note: String(sa.note || ''),
    revision: sa.revision,
  }));

  const makeupLinks = rawMakeupLinks.map((ml) => ({
    id: String(ml.id),
    missedAttendanceId: String(ml.missed_attendance_id),
    makeupSessionId: ml.makeup_session_id ? String(ml.makeup_session_id) : null,
    evidenceNote: String(ml.evidence_note || ''),
    status: (ml.status as 'Đã gửi' | 'Đã duyệt' | 'Yêu cầu sửa') || 'Đã gửi',
    reviewReason: String(ml.review_reason || ''),
    createdAt: formatVnDateTime(String(ml.created_at)),
  }));

  const mentoringTasks = rawTasks.map((t) => ({
    id: String(t.id),
    intakeId: String(t.intake_id),
    courseId: t.course_id ? String(t.course_id) : null,
    learnerId: String(t.learner_id),
    assignedBy: String(t.owner_id),
    title: String(t.title),
    description: String(t.description || ''),
    dueAt: t.due_at ? String(t.due_at) : null,
    status: (t.status === 'Chưa nộp' ? 'Nháp' : t.status as WorkflowStatus) || 'Nháp',
    evidenceText: String(t.evidence_text || ''),
    reviewNote: String(t.feedback || ''),
  }));

  // Build unified approvals queue from real weekly_journals, checklist_items, makeup_links, mentoring_tasks
  const approvals: ApprovalItem[] = [
    ...weeklyJournals.map((j) => {
      const u = userById.get(j.learnerId);
      const course = courses.find((c) => c.id === j.courseId);
      return {
        id: j.id,
        updatedAt: j.updatedAt,
        sourceKind: 'journal' as const,
        revision: j.revision,
        courseId: j.courseId,
        cohortId: course?.cohortId || '',
        learnerId: j.learnerId,
        learnerName: u ? String(u.full_name) : 'Thực tập sinh',
        category: 'Nhật ký tuần / KPI' as const,
        title: `Nhật ký KPI · ${j.periodLabel}`,
        periodLabel: j.periodLabel,
        dueDate: formatVnDateTime(j.dueAt),
        status: j.status,
        currentContent: j.workSummary || j.resultsSummary || 'Chưa nhập nội dung tuần',
        metricRange:
          j.overallPercent !== null
            ? `${j.overallPercent}% · ${j.classification}`
            : j.classification,
        sourceLabel: journalSource(j.kpiSummary, j.kpiMetrics),
        isKpiItem: true,
        kpiPublished: j.kpiPublished,
        revisions: rawJournalRevisions.filter(r=>r.journal_id===j.id).sort((a,b)=>a.revision_number-b.revision_number).map(r=>({version:r.revision_number,updatedAt:formatVnDateTime(r.created_at),updatedBy:userById.get(r.actor_id)?.full_name as string || 'Người phụ trách',content:String((r.snapshot as Record<string,unknown>)?.work_summary || ''),metricRange:String((r.snapshot as Record<string,unknown>)?.status || r.status),status:r.status as WorkflowStatus,reason:r.reason})),
      };
    }),
    ...checklistItems
      .filter((ci) => ci.status !== 'Nháp' || ci.evidenceText || ci.evidenceFileId)
      .map((ci) => {
        const u = userById.get(ci.learnerId);
        const course = courses.find((c) => c.id === ci.courseId);
        return {
          id: ci.id,
          updatedAt: ci.updatedAt,
          evidenceFileId: ci.evidenceFileId,
          reviewNote: ci.reviewNote,
          sourceKind: 'checklist' as const,
          revision: 1,
          courseId: ci.courseId,
          cohortId: course?.cohortId || '',
          learnerId: ci.learnerId,
          learnerName: u ? String(u.full_name) : 'Thực tập sinh',
          category: 'Checklist minh chứng' as const,
          title: `#${ci.itemOrder}. ${ci.title}`,
          periodLabel: [ci.phaseLabel,ci.dueWeekLabel].filter(Boolean).join(' · ') || 'Chưa xác định',
          dueDate: ci.dueWeekLabel,
          status: ci.status,
          currentContent: ci.evidenceText || 'Chưa có mô tả minh chứng',
          metricRange: ci.status === 'Đã duyệt' ? 'Đã xác nhận đạt' : ci.status,
          sourceLabel: ci.itemOrder > 0 ? 'Checklist · Mục ' + ci.itemOrder : 'Checklist',
          isKpiItem: false,
          kpiPublished: false,
          revisions: rawChecklistHistory.filter(r=>r.checklist_item_id===ci.id).sort((a,b)=>a.created_at.localeCompare(b.created_at)).map((r,i)=>({version:i+1,updatedAt:formatVnDateTime(r.created_at),updatedBy:userById.get(r.actor_id)?.full_name as string || 'Người phụ trách',content:r.evidence_text,metricRange:r.status,status:r.status as WorkflowStatus,reason:r.reason})),
        };
      }),
    ...makeupLinks.map((ml) => {
      const sa = sessionAttendance.find((x) => x.id === ml.missedAttendanceId);
      const sess = trainingSessions.find((s) => s.id === sa?.sessionId);
      const u = sa ? userById.get(sa.learnerId) : undefined;
      return {
        id: ml.id,
        updatedAt: ml.createdAt,
        reviewNote: ml.reviewReason,
        sourceKind: 'makeup' as const,
        revision: 1,
        courseId: sess?.courseId || '',
        cohortId: sess?.intakeId || '',
        learnerId: sa?.learnerId || '',
        learnerName: u ? String(u.full_name) : 'Thực tập sinh',
        category: 'Học bù' as const,
        title: `Học bù: ${sess?.title || 'Buổi đào tạo'}`,
        periodLabel: ml.createdAt,
        dueDate: ml.createdAt,
        status: ml.status === 'Đã gửi' ? ('Chờ duyệt' as const) : (ml.status as WorkflowStatus),
        currentContent: ml.evidenceNote,
        metricRange: ml.status,
        sourceLabel: sess?.title || 'Chưa xác định buổi gốc',
        isKpiItem: false,
        kpiPublished: false,
        revisions: rawPracticeEvents.filter(r=>r.entity_type==='makeup_links'&&r.entity_id===ml.id).sort((a,b)=>a.created_at.localeCompare(b.created_at)).map((r,i)=>({version:i+1,updatedAt:formatVnDateTime(r.created_at),updatedBy:r.actor_id ? String(userById.get(r.actor_id)?.full_name || 'Người phụ trách') : 'Hệ thống',content:r.content,metricRange:r.status,status:(r.status==='Đã gửi'?'Chờ duyệt':r.status) as WorkflowStatus,reason:r.reason})),
      };
    }),
    ...mentoringTasks.map((mt, index) => {
      const u = userById.get(mt.learnerId);
      return {
        id: mt.id,
        updatedAt: formatVnDateTime(rawTasks[index].updated_at),
        evidenceFileId: rawTasks[index].evidence_file_id,
        reviewNote: mt.reviewNote,
        sourceKind: 'mentoring_task' as const,
        revision: 1,
        courseId: mt.courseId || '',
        cohortId: mt.intakeId,
        learnerId: mt.learnerId,
        learnerName: u ? String(u.full_name) : 'Thực tập sinh',
        category: 'Việc mentor giao' as const,
        title: mt.title,
        periodLabel: mt.dueAt ? formatVnDateTime(mt.dueAt) : 'Trong đợt',
        dueDate: mt.dueAt ? formatVnDateTime(mt.dueAt) : '—',
        status: mt.status,
        currentContent: mt.evidenceText || mt.description,
        metricRange: mt.status,
        sourceLabel: String(userById.get(mt.assignedBy)?.full_name || 'Chưa xác định'),
        isKpiItem: false,
        kpiPublished: false,
        revisions: rawPracticeEvents.filter(r=>r.entity_type==='mentoring_tasks'&&r.entity_id===mt.id).sort((a,b)=>a.created_at.localeCompare(b.created_at)).map((r,i)=>({version:i+1,updatedAt:formatVnDateTime(r.created_at),updatedBy:r.actor_id ? String(userById.get(r.actor_id)?.full_name || 'Người phụ trách') : 'Hệ thống',content:r.content,metricRange:r.status,status:(r.status==='Chưa nộp'?'Nháp':r.status) as WorkflowStatus,reason:r.reason})),
      };
    }),
  ];

  const programVersions: ProgramVersion[] = rawProgramVersions.map((pv) => {
    const cfg = (pv.config as Record<string, Record<string, unknown>>) || DEFAULT_PROGRAM_CONFIG;
    const creator = pv.created_by ? userById.get(String(pv.created_by)) : undefined;
    return {
      id: String(pv.id),
      programId: String(pv.program_id),
      rawConfig:pv.config as Record<string,unknown>,
      versionCode: String(pv.version_code),
      title: String(pv.title),
      effectiveFrom: String(pv.effective_from),
      status: (pv.status as ProgramVersion['status']) || 'Đang áp dụng',
      createdBy: creator ? String(creator.full_name) : 'Quản trị hệ thống',
      createdAt: String(pv.created_at || serverVnNow.date).slice(0, 10),
      note: String(pv.note || ''),
      groups: {
        academic: {
          passScore: Number(cfg.academic?.passScore ?? DEFAULT_PROGRAM_CONFIG.academic.passScore),
          quizWeight: Number(cfg.academic?.quizWeight ?? DEFAULT_PROGRAM_CONFIG.academic.quizWeight),
          assignmentWeight: Number(cfg.academic?.assignmentWeight ?? DEFAULT_PROGRAM_CONFIG.academic.assignmentWeight),
          finalExamWeight: Number(cfg.academic?.finalExamWeight ?? DEFAULT_PROGRAM_CONFIG.academic.finalExamWeight),
        },
        attendance: {
          shiftStart: String(cfg.attendance?.shiftStart ?? DEFAULT_PROGRAM_CONFIG.attendance.shiftStart),
          shiftEnd: String(cfg.attendance?.shiftEnd ?? DEFAULT_PROGRAM_CONFIG.attendance.shiftEnd),
          lateThreshold: String(cfg.attendance?.lateThreshold ?? DEFAULT_PROGRAM_CONFIG.attendance.lateThreshold),
          minAttendancePercent: Number(cfg.attendance?.minAttendancePercent ?? DEFAULT_PROGRAM_CONFIG.attendance.minAttendancePercent),
        },
        kpi: {
          minWeeklyHours: Number(cfg.kpi?.minWeeklyHours ?? 28),
          requireMentorApprovalBeforePublish: Boolean(cfg.kpi?.requireMentorApprovalBeforePublish ?? true),
          allowRangeEvaluation: Boolean(cfg.kpi?.allowRangeEvaluation ?? true),
        },
        visibility: {
          hidePendingComponentScores: Boolean(cfg.visibility?.hidePendingComponentScores ?? true),
          allowProvisionalTotal: Boolean(cfg.visibility?.allowProvisionalTotal ?? true),
        },
      },
    };
  });

  const lifecycleHistory = rawLifecycle.map((lh) => {
    const actUser = lh.actor_id ? userById.get(String(lh.actor_id)) : undefined;
    const fromCohort = lh.from_intake_id ? cohortById.get(String(lh.from_intake_id))?.name : undefined;
    const toCohort = lh.to_intake_id ? cohortById.get(String(lh.to_intake_id))?.name : undefined;
    return {
      id: String(lh.id),
      userId: String(lh.user_id),
      date: String(lh.created_at).slice(0, 10),
      action: String(lh.action),
      fromCohort,
      toCohort,
      fromStatus: lh.from_status ? String(lh.from_status) : undefined,
      toStatus: String(lh.to_status || ''),
      actor: actUser ? String(actUser.full_name) : 'Quản trị',
      reason: String(lh.reason || ''),
    };
  });

  const notifications = rawNotifications.map((n) => ({
    id: String(n.id),
    createdMs: Date.parse(n.created_at),
    targetSpace: (n.target_space as 'learner' | 'admin') || 'learner',
    title: String(n.title),
    detail: String(n.detail).replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g,'$3/$2/$1'),
    createdAt: formatVnDateTime(String(n.created_at)),
    read: Boolean(n.read_at),
    eventKey: n.event_key ?? undefined,
    linkPath: n.link_path ? String(n.link_path) : undefined,
  }));

  const supportTickets = rawTickets.map((t) => {
    const u = userById.get(String(t.user_id));
    return {
      id: String(t.id),
      userId: String(t.user_id),
      userName: u ? String(u.full_name) : actor.name,
      category: String(t.category),
      subject: String(t.subject),
      message: String(t.message),
      createdAt: formatVnDateTime(String(t.created_at)),
      status: String(t.status),
    };
  });

  const historyEvents: NonNullable<LmsStoreState['historyEvents']> = [
    ...rawJournalRevisions.map(r=>{const j=rawJournals.find(j=>j.id===r.journal_id);return {id:r.id,courseId:j?.course_id || '',learnerId:j?.learner_id || '',at:r.created_at,title:`Nhật ký ${j?.period_label || ''} · Rev #${r.revision_number}`,detail:r.status+' · '+r.reason};}),
    ...rawChecklistHistory.map(r=>{const item=rawChecklist.find(i=>i.id===r.checklist_item_id);return {id:r.id,courseId:item?.course_id || '',learnerId:item?.learner_id || '',at:r.created_at,title:item?.title || 'Checklist',detail:r.status+' · '+r.reason};}),
    ...rawPracticeEvents.map(r=>({id:r.id,courseId:r.course_id || '',learnerId:r.learner_id,at:r.created_at,title:r.entity_type==='mentoring_tasks'?'Công việc mentor giao':'Học bù',detail:r.status+' · '+(r.reason || r.content)})),
    ...rawSubmissionRevisions.map(r=>{const sub=rawSubmissions.find(x=>x.id===r.submission_id);const assignment=rawAssignments.find(a=>a.id===sub?.assignment_id);return {id:r.id,courseId:assignment?.course_id || '',learnerId:sub?.learner_id || '',at:r.created_at,title:(assignment?.title || 'Bài tập')+` · Rev #${r.revision_number}`,detail:r.action+(r.feedback?' · '+r.feedback:'')};}),
  ];
  const state: LmsStoreState = {
    trainingRegistrations: ((raw.trainingRegistrations || []) as DbRow<'training_registrations'>[]).map(row => ({
      sessionId: row.session_id, learnerId: row.learner_id, attending: row.attending,
      note: row.note, revision: row.revision, updatedAt: row.updated_at,
    })),
    inboxStates: (raw.inboxStates || []) as LmsStoreState["inboxStates"],
    historyEvents,
    managerScopes: ((raw.managerScopes as Array<Record<string, unknown>>) || []).map(s => ({intakeId: String(s.intake_id), managerId: String(s.manager_id), isActive: Boolean(s.is_active)})),
    users,
    cohorts,
    courses,
    attendance,
    workExceptions:((raw.workExceptions||[]) as DbRow<'work_day_exceptions'>[]).map(r=>({id:r.id,membershipId:r.membership_id,learnerId:r.learner_id,intakeId:r.intake_id,workDate:r.work_date,reason:r.reason,status:r.status as 'pending'|'approved'|'rejected'|'withdrawn',reviewedBy:r.reviewed_by,reviewedAt:r.reviewed_at,reviewNote:r.review_note,revision:r.revision,createdAt:r.created_at})),
    workSchedules: ((raw.workSchedules || []) as DbRow<'work_schedule_requests'>[]).map(r=>({id:r.id,membershipId:r.membership_id,learnerId:r.learner_id,intakeId:r.intake_id,weekdays:r.weekdays,effectiveFrom:r.effective_from,note:r.note,status:r.status as 'pending'|'approved'|'rejected'|'withdrawn',approvedFrom:r.approved_from,reviewedBy:r.reviewed_by,reviewedAt:r.reviewed_at,reviewNote:r.review_note,revision:r.revision,createdAt:r.created_at})),
    approvals,
    lifecycleHistory,
    programVersions,
    notifications,
    supportTickets,
    weeklyJournals,
    checklistItems,
    trainingSessions,
    sessionAttendance,
    makeupLinks,
    mentoringMeetings: rawMeetings.map((m) => ({
      id: String(m.id),
      intakeId: String(m.intake_id),
      courseId: m.course_id ? String(m.course_id) : null,
      learnerId: String(m.learner_id),
      mentorId: String(m.mentor_id),
      meetingAt: String(m.meeting_at),
      title: String(m.title),
      sharedSummary: String(m.shared_summary || ''),
      nextActions: String(m.next_actions || ''),
    })),
    mentoringTasks,
    mentorWorkTasks: rawMentorWork.map(t=>({id:t.id,intakeId:t.intake_id,courseId:t.course_id,mentorId:t.mentor_id,assignedBy:t.assigned_by,title:t.title,description:t.description,dueAt:t.due_at,status:t.status as 'Đã giao'|'Đã báo cáo'|'Yêu cầu sửa'|'Đã duyệt',evidenceText:t.evidence_text,reviewNote:t.review_note,submittedAt:t.submitted_at,reviewedAt:t.reviewed_at})),
    mentorReviewCounts: (()=>{const result:Record<string,number>={};const journalCourse=new Map(rawJournals.map(j=>[j.id,j.course_id]));const checklistCourse=new Map(rawChecklist.map(i=>[i.id,i.course_id]));for(const r of rawJournalRevisions){if(!['Đã duyệt','Yêu cầu sửa','Mở lại'].includes(r.status))continue;const key=`${r.actor_id}:${journalCourse.get(r.journal_id)}`;result[key]=(result[key]||0)+1;}for(const r of rawChecklistHistory){if(!['Đã duyệt','Yêu cầu sửa'].includes(r.status))continue;const key=`${r.actor_id}:${checklistCourse.get(r.checklist_item_id)}`;result[key]=(result[key]||0)+1;}return result;})(),
    roadmapSubmissions:((raw.roadmapSubmissions||[]) as DbRow<'roadmap_submissions'>[]).map(s=>({id:s.id,courseId:s.course_id,phaseId:s.phase_id,learnerId:s.learner_id,content:s.content,attachments:toAttachmentRefs(s.attachments),status:s.status as 'Đã nộp'|'Đã duyệt'|'Yêu cầu sửa',feedback:s.feedback,submittedAt:s.submitted_at})),
    calendarHolidays:((raw.calendarHolidays||[]) as DbRow<'calendar_holidays'>[]).map(h=>({id:h.id,title:h.title,startsOn:h.starts_on,endsOn:h.ends_on,note:h.note})),
    shelf:(raw.shelf??[]) as import('../types/lms').ShelfItem[],
    calendarEntries:((raw.calendarEntries||[]) as DbRow<'calendar_entries'>[]).map(e=>({id:e.id,ownerId:e.owner_id,courseId:e.course_id,visibility:e.visibility as 'course'|'personal',kind:e.kind as 'Lịch học'|'Hoạt động'|'Ghi chú',title:e.title,content:e.content,startsAt:e.starts_at,location:e.location,scheduled:e.scheduled,pinned:e.pinned,completed:e.completed,category:e.category,remindMinutes:e.remind_minutes})),
    mentoringPrivateNotes: rawPrivateNotes.map((pn) => ({
      id: String(pn.id),
      meetingId: String(pn.meeting_id),
      authorId: String(pn.author_id),
      note: String(pn.note),
      createdAt: formatVnDateTime(String(pn.created_at)),
    })),
    fileObjects: rawFiles.map((f) => ({
      id: String(f.id),
      originalName: String(f.original_name),
      mimeType: String(f.mime_type),
      sizeBytes: Number(f.size_bytes),
      entityType: String(f.entity_type),
      entityId: String(f.entity_id),
      courseId: f.course_id ? String(f.course_id) : null,
      ownerId: String(f.owner_id),
      createdAt: formatVnDateTime(String(f.created_at)),
    })),
    auditLogs: rawAudits.map((a) => ({
      id: String(a.id),
      actorId: a.actor_id ? String(a.actor_id) : null,
      serverTime: String(a.server_time),
      action: String(a.action),
      entityType: String(a.entity_type),
      entityId: String(a.entity_id ?? ''),
      beforeData: a.before_data,
      afterData: a.after_data,
      reason: String(a.reason || ''),
    })),
    systemSettings,
    discussionThreads: rawThreads.map((th) => ({
      id: String(th.id),starred:th.starred,
      courseId: String(th.course_id),
      authorId: String(th.author_id),
      title: String(th.title),
      createdAt: formatVnDateTime(String(th.created_at)),
    })),
    discussionPosts: rawPosts.map((p) => ({
      id: String(p.id),
      threadId: String(p.thread_id),
      authorName:p.author_name,parentId:p.parent_id??undefined,title:p.reply_title??undefined,
      attachmentId:p.attachment_id||undefined,
      authorId: String(p.author_id),
      body: String(p.richBody||p.body),
      createdAt: formatVnDateTime(String(p.created_at)),
    })),
    gradeItems: rawGradeItems.map((gi) => ({
      id: String(gi.id),
      courseId: String(gi.course_id),
      title: String(gi.title),
      itemType: (gi.item_type as 'assignment' | 'quiz' | 'manual') || 'manual',
      maxScore: Number(gi.max_score || 100),
      passThreshold: Number(gi.pass_threshold || 70),
      weight: Number(gi.weight || 0),
      isHidden: Boolean(gi.is_hidden),
    })),
    manualGrades: rawGrades.map((g) => ({
      id: String(g.id),
      gradeItemId: String(g.grade_item_id),
      learnerId: String(g.learner_id),
      score: g.score !== null && g.score !== undefined ? Number(g.score) : null,
      feedback: String(g.feedback || ''),
      gradedAt: g.updated_at ? formatVnDateTime(String(g.updated_at)) : null,
    })),
    gradeSummariesByCourse: (raw.gradeSummariesByCourse as Record<string, CourseGradeSummary>) || {},
    serverVnNow,
  };

  return { actor, state };
}
