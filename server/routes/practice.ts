import type {Database} from '../database.types.ts';
import {httpUrl} from '../../shared/validation.ts';
import {kpiInputSchema} from '../../shared/program-config.ts';
import { Hono } from 'hono';
import { z } from 'zod';
import { evaluateSingleWeekKpi, type KpiMetricsInput } from '../../shared/kpi.ts';
import { getVnNow, getVnSundayDeadlineIso } from '../../shared/time.ts';
import { requireAuth, requireConfiguredBackend, requireRoles, verifyOriginAndCsrf, type AppHonoEnv } from '../middleware/auth.ts';
import { appendAuditLog, createUserClient } from '../supabase.ts';

export const practiceRoutes = new Hono<AppHonoEnv>();

practiceRoutes.use('*', requireConfiguredBackend, verifyOriginAndCsrf, requireAuth);

const trainingFailureStatus = (message: string) =>
  message.includes('FORBIDDEN:') ? 403 : message.includes('CONFLICT:') ? 409 : 400;
practiceRoutes.post('/training-registrations', requireRoles('admin', 'mentor'), async (c) => {
  const input = z.object({
    intakeId: z.uuid(), title: z.string().trim().min(2).max(160),
    eventKind: z.enum(['training', 'talkshow']), scheduledStart: z.iso.datetime({ offset: true }),
    scheduledEnd: z.iso.datetime({ offset: true }), registrationClosesAt: z.iso.datetime({ offset: true }),
    locationOrLink: z.string().trim().max(2000).default(''),
  }).safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Cần đợt, tên buổi và lịch đăng ký hợp lệ.' }, 400);
  const result = await createUserClient(c.get('env'), c.get('user').accessToken).rpc('rpc_create_training_registration', {
    p_intake: input.data.intakeId, p_input: input.data,
  });
  if (result.error) return c.json({ error: 'TRAINING_CREATE_FAILED', message: result.error.message }, trainingFailureStatus(result.error.message));
  return c.json({ session: result.data }, 201);
});

practiceRoutes.post('/training-registrations/:id/vote', requireRoles('learner'), async (c) => {
  const input = z.object({
    sessionId: z.uuid(), attending: z.boolean(), note: z.string().trim().max(1000).default(''),
    expectedRevision: z.number().int().min(0).optional(),
  }).safeParse({ ...(await c.req.json<Record<string, unknown>>().catch(() => ({}))), sessionId: c.req.param('id') });
  if (!input.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Chọn đăng ký hợp lệ.' }, 400);
  const result = await createUserClient(c.get('env'), c.get('user').accessToken).rpc('rpc_vote_training_registration', {
    p_session: input.data.sessionId, p_attending: input.data.attending,
    p_note: input.data.note, p_expected: input.data.expectedRevision ?? null,
  });
  if (result.error) return c.json({ error: 'TRAINING_VOTE_FAILED', message: result.error.message }, trainingFailureStatus(result.error.message));
  return c.json({ registration: result.data });
});

practiceRoutes.patch('/training-registrations/:id/open', requireRoles('admin', 'mentor'), async (c) => {
  const input = z.object({
    sessionId: z.uuid(), open: z.boolean(), expectedRevision: z.number().int().positive(),
  }).safeParse({ ...(await c.req.json<Record<string, unknown>>().catch(() => ({}))), sessionId: c.req.param('id') });
  if (!input.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Thiếu trạng thái hoặc phiên bản buổi.' }, 400);
  const result = await createUserClient(c.get('env'), c.get('user').accessToken).rpc('rpc_set_training_registration_open', {
    p_session: input.data.sessionId, p_open: input.data.open, p_expected: input.data.expectedRevision,
  });
  if (result.error) return c.json({ error: 'TRAINING_STATE_FAILED', message: result.error.message }, trainingFailureStatus(result.error.message));
  return c.json({ session: result.data });
});

const trainingSessionSchema=z.object({courseId:z.string().uuid(),expectedRevision:z.number().int().positive().optional(),title:z.string().trim().min(2).max(160),scheduledStart:z.iso.datetime({offset:true}),scheduledEnd:z.iso.datetime({offset:true}),locationOrLink:z.string().trim().max(2000).default(''),reason:z.string().trim().min(3).max(1000)});
practiceRoutes.post('/sessions',requireRoles('admin','mentor'),async c=>{
 const parsed=trainingSessionSchema.safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Cần tên buổi, lịch hợp lệ và lý do.'},400);
 const db=createUserClient(c.get('env'),c.get('user').accessToken);
 const result=await db.rpc('rpc_save_training_session',{p_id:null,p_course:parsed.data.courseId,p_expected:null,p_input:parsed.data});
 if(result.error)return c.json({error:'SCHEDULE_SAVE_FAILED',message:result.error.message},400);
 return c.json({session:result.data},201);
});
practiceRoutes.patch('/sessions/:id',requireRoles('admin','mentor'),async c=>{
 const parsed=trainingSessionSchema.required({expectedRevision:true}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Cần phiên bản buổi học, lịch và lý do hợp lệ.'},400);
 const db=createUserClient(c.get('env'),c.get('user').accessToken);
 const result=await db.rpc('rpc_save_training_session',{p_id:c.req.param('id')!,p_course:parsed.data.courseId,p_expected:parsed.data.expectedRevision,p_input:parsed.data});
 if(result.error)return c.json({error:'SCHEDULE_SAVE_FAILED',message:result.error.message},result.error.message.includes('CONFLICT_REVISION')?409:400);
 return c.json({session:result.data});
});

// Create or get weekly journal
practiceRoutes.post('/journals', requireRoles('admin','learner'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    courseId: z.string().uuid(),
    learnerId: z.string().uuid().optional(),
    periodCode: z.string().trim().min(3).max(32),
    periodLabel: z.string().trim().min(3).max(120),
    roadmapPhase: z.string().default(''),
    sundayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Thông tin nhật ký tuần không hợp lệ.' }, 400);

  if(actor.role==='admin' && !parsed.data.learnerId)return c.json({error:'VALIDATION_ERROR',message:'Cần chọn học viên để nhập nhật ký.'},400);
  if(actor.role==='learner' && parsed.data.learnerId && parsed.data.learnerId!==actor.id)return c.json({error:'FORBIDDEN',message:'Không thể tạo nhật ký cho người khác.'},403);
  const db=createUserClient(env,actor.accessToken);
  const result=actor.role==='admin'
    ? await db.rpc('rpc_admin_create_journal',{p_course_id:parsed.data.courseId,p_period:parsed.data.periodCode,p_label:parsed.data.periodLabel,p_learner_id:parsed.data.learnerId!})
    : await db.rpc('rpc_create_journal',{p_course_id:parsed.data.courseId,p_period:parsed.data.periodCode,p_label:parsed.data.periodLabel});
  if(result.error)return c.json({error:'JOURNAL_CREATE_FAILED',message:result.error.message},400);
  return c.json({journal:result.data},201);
});

practiceRoutes.post('/journals/:id/transition', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const id = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    expectedRevision: z.number().int().min(1),
    nextStatus: z.enum(['Nháp', 'Đã gửi', 'Yêu cầu sửa', 'Đã duyệt', 'Mở lại']),
    reason: z.string().default(''),
    workSummary: z.string().optional(),
    resultsSummary: z.string().optional(),
    blockersSummary: z.string().optional(),
    nextPlan: z.string().optional(),
    evidenceLinks: z.array(httpUrl).max(30).optional(),
    kpiMetrics: kpiInputSchema.optional(),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Dữ liệu nhật ký/KPI không hợp lệ.' }, 400);

  const db=createUserClient(env,actor.accessToken);const x=parsed.data;
  const result=await db.rpc('rpc_transition_journal',{p_journal_id:id,p_expected_revision:x.expectedRevision,p_next_status:x.nextStatus,p_reason:x.reason,p_work_summary:x.workSummary??null,p_results_summary:x.resultsSummary??null,p_blockers_summary:x.blockersSummary??null,p_next_plan:x.nextPlan??null,p_evidence_links:x.evidenceLinks??null,p_kpi_metrics:x.kpiMetrics??null});
  if(result.error)return c.json({error:result.error.message.includes('CONFLICT_REVISION')?'CONFLICT_REVISION':'TRANSITION_FAILED',message:result.error.message},result.error.message.includes('CONFLICT_REVISION')?409:400);
  return c.json({journal:result.data,kpiSummary:result.data.kpi_summary});
});

practiceRoutes.post('/checklist/:id/update', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const id = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    status: z.enum(['Nháp', 'Đã gửi', 'Yêu cầu sửa', 'Đã duyệt']),
    evidenceText: z.string().optional(),
    evidenceFileId: z.string().uuid().optional().nullable(),
    reviewNote: z.string().optional(),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Dữ liệu checklist không hợp lệ.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const { data: item } = await db.from('checklist_items').select('*').eq('id', id).single();
  if (!item) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy mục checklist.' }, 404);

  const isStaff = actor.role === 'admin' || actor.role === 'mentor';
  if (parsed.data.status === 'Đã duyệt' || parsed.data.status === 'Yêu cầu sửa') {
    if (!isStaff || item.learner_id === actor.id) {
      return c.json({ error: 'FORBIDDEN', message: 'Chỉ mentor/quản trị được duyệt hoặc yêu cầu sửa checklist.' }, 403);
    }
    if (parsed.data.status === 'Yêu cầu sửa' && !parsed.data.reviewNote?.trim()) {
      return c.json({ error: 'REASON_REQUIRED', message: 'Cần nhập ghi chú khi yêu cầu sửa.' }, 400);
    }
  }

  const patch: Database['public']['Tables']['checklist_items']['Update'] = {
    status: parsed.data.status,
    updated_at: new Date().toISOString(),
  };
  if (parsed.data.evidenceText !== undefined) patch.evidence_text = parsed.data.evidenceText;
  if (parsed.data.evidenceFileId !== undefined) patch.evidence_file_id = parsed.data.evidenceFileId;
  if (isStaff && item.learner_id !== actor.id) {
    patch.reviewed_by = actor.id;
    patch.reviewed_at = new Date().toISOString();
    if (parsed.data.reviewNote !== undefined) patch.review_note = parsed.data.reviewNote;
  }

  const { data: updated, error } = await db.from('checklist_items').update(patch).eq('id', id).select().single();
  if (error) return c.json({ error: 'CHECKLIST_UPDATE_FAILED', message: error.message }, 400);

  return c.json({ item: updated });
});

practiceRoutes.post('/mentoring/meetings', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    intakeId: z.string().uuid(),
    courseId: z.string().uuid().optional().nullable(),
    learnerId: z.string().uuid(),
    meetingAt: z.string(),
    title: z.string().trim().min(2).max(160),
    sharedSummary: z.string().default(''),
    nextActions: z.string().default(''),
    privateNote: z.string().optional(),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Thông tin buổi kèm cặp không hợp lệ.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const { data: meeting, error } = await db
    .from('mentoring_meetings')
    .insert({
      intake_id: parsed.data.intakeId,
      course_id: parsed.data.courseId ?? null,
      learner_id: parsed.data.learnerId,
      mentor_id: actor.id,
      meeting_at: parsed.data.meetingAt,
      title: parsed.data.title,
      shared_summary: parsed.data.sharedSummary,
      next_actions: parsed.data.nextActions,
    })
    .select()
    .single();

  if (error) return c.json({ error: 'MEETING_CREATE_FAILED', message: error.message }, 400);

  if (parsed.data.privateNote?.trim()) {
    await db.from('mentoring_private_notes').insert({
      meeting_id: meeting.id,
      author_id: actor.id,
      note: parsed.data.privateNote.trim(),
    });
  }

  return c.json({ meeting }, 201);
});

practiceRoutes.post('/sessions/:sessionId/attendance', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const sessionId = c.req.param('sessionId')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    learnerId: z.string().uuid(),
    status: z.enum(['Chưa điểm danh', 'Có mặt', 'Đi muộn', 'Vắng', 'Có phép', 'Học bù']),
    note: z.string().default(''),
    expectedRevision: z.number().int().min(0).optional(),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Dữ liệu điểm danh buổi học không hợp lệ.' }, 400);
  if (parsed.data.learnerId === actor.id) {
    return c.json({ error: 'SELF_APPROVAL_BLOCKED', message: 'Không thể tự xác nhận điểm danh cho chính mình.' }, 403);
  }

  const db = createUserClient(env, actor.accessToken);
  const { data, error } = await db.rpc('rpc_record_training_attendance', {
    p_session: sessionId, p_learner: parsed.data.learnerId, p_status: parsed.data.status,
    p_note: parsed.data.note, p_expected: parsed.data.expectedRevision ?? null,
  });

  if (error) return c.json({ error: 'SESSION_ATTENDANCE_FAILED', message: error.message }, trainingFailureStatus(error.message));
  return c.json({ attendance: data });
});

practiceRoutes.post('/makeup', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    missedAttendanceId: z.string().uuid(),
    makeupSessionId: z.string().uuid().optional().nullable(),
    evidenceNote: z.string().trim().min(3),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Cần nhập đầy đủ minh chứng học bù.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const result=await db.rpc('rpc_request_makeup',{p_attendance:parsed.data.missedAttendanceId,p_session:parsed.data.makeupSessionId??null,p_note:parsed.data.evidenceNote});
  if(result.error)return c.json({error:'MAKEUP_FAILED',message:result.error.message},400);
  return c.json({makeup:result.data});
});

practiceRoutes.post('/makeup/:id/review', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const id = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    status: z.enum(['Đã duyệt', 'Yêu cầu sửa']),
    reason: z.string().default(''),
  }).safeParse(body);
  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Dữ liệu duyệt học bù không hợp lệ.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const result=await db.rpc('rpc_review_makeup',{p_id:id,p_status:parsed.data.status,p_reason:parsed.data.reason});
  if(result.error)return c.json({error:'REVIEW_FAILED',message:result.error.message},400);
  return c.json({makeup:result.data});
});

practiceRoutes.post('/baselines', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    membershipId: z.string().uuid(),
    courseId: z.string().uuid().optional().nullable(),
    learnerId: z.string().uuid(),
    dimension: z.string().trim().min(2).max(120),
    capturedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    source: z.string().trim().min(2).max(160),
    rawText: z.string().trim().min(1).max(200),
    unit: z.string().default(''),
    normalizationNote: z.string().default(''),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Dữ liệu hiện trạng ban đầu không hợp lệ.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const membership = await db.from('intake_memberships').select('user_id,intake_id,status').eq('id', parsed.data.membershipId).maybeSingle();
  if (!membership.data || membership.data.user_id !== parsed.data.learnerId || membership.data.status !== 'Đang tham gia') {
    return c.json({ error: 'INVALID_MEMBERSHIP', message: 'Học viên không có hồ sơ đang tham gia phù hợp.' }, 400);
  }
  if (parsed.data.courseId) {
    const course = await db.from('courses').select('intake_id').eq('id', parsed.data.courseId).maybeSingle();
    if (!course.data || course.data.intake_id !== membership.data.intake_id) {
      return c.json({ error: 'INVALID_COURSE', message: 'Khóa học không thuộc đợt của học viên.' }, 400);
    }
  }
  const { data, error } = await db
    .from('baseline_snapshots')
    .insert({
      membership_id: parsed.data.membershipId,
      course_id: parsed.data.courseId ?? null,
      learner_id: parsed.data.learnerId,
      dimension: parsed.data.dimension,
      captured_date: parsed.data.capturedDate,
      source: parsed.data.source,
      raw_text: parsed.data.rawText,
      unit: parsed.data.unit,
      normalization_note: parsed.data.normalizationNote,
      recorded_by: actor.id,
    })
    .select()
    .single();

  if (error) return c.json({ error: 'BASELINE_FAILED', message: error.message }, 400);
  return c.json({ baseline: data }, 201);
});

practiceRoutes.post('/mentoring/tasks', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    intakeId: z.string().uuid(),
    courseId: z.string().uuid().optional().nullable(),
    learnerId: z.string().uuid(),
    title: z.string().trim().min(2).max(160),
    description: z.string().default(''),
    dueAt: z.iso.datetime({offset:true}),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Thông tin việc mentor giao không hợp lệ.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const { data, error } = await db
    .from('mentoring_tasks')
    .insert({
      intake_id: parsed.data.intakeId,
      course_id: parsed.data.courseId ?? null,
      learner_id: parsed.data.learnerId,
      owner_id: actor.id,
      title: parsed.data.title,
      description: parsed.data.description,
      due_at: parsed.data.dueAt,
      status: 'Chưa nộp',
    })
    .select()
    .single();

  if (error) return c.json({ error: 'TASK_CREATE_FAILED', message: error.message }, 400);
  return c.json({ task: data }, 201);
});

practiceRoutes.post('/mentoring/tasks/:id/update', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const id = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    status: z.enum(['Nháp', 'Đã gửi', 'Yêu cầu sửa', 'Đã duyệt']),
    evidenceText: z.string().optional(),
    reviewNote: z.string().optional(),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Dữ liệu cập nhật công việc không hợp lệ.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const { data: task } = await db.from('mentoring_tasks').select('*').eq('id', id).single();
  if (!task) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy công việc.' }, 404);

  const isStaff = actor.role === 'admin' || actor.role === 'mentor';
  if ((parsed.data.status === 'Đã duyệt' || parsed.data.status === 'Yêu cầu sửa') && (!isStaff || task.learner_id === actor.id)) {
    return c.json({ error: 'FORBIDDEN', message: 'Chỉ mentor/quản trị được duyệt công việc.' }, 403);
  }

  const patch: Database['public']['Tables']['mentoring_tasks']['Update'] = { status: parsed.data.status === 'Nháp' ? 'Chưa nộp' : parsed.data.status, updated_at: new Date().toISOString() };
  if (parsed.data.evidenceText !== undefined) patch.evidence_text = parsed.data.evidenceText;
  if (isStaff && task.learner_id !== actor.id && parsed.data.reviewNote !== undefined) {
    patch.feedback = parsed.data.reviewNote;
  }

  const { data: updated, error } = await db.from('mentoring_tasks').update(patch).eq('id', id).select().single();
  if (error) return c.json({ error: 'TASK_UPDATE_FAILED', message: error.message }, 400);
  return c.json({ task: updated });
});

practiceRoutes.post('/mentoring/mentor-work', requireRoles('admin'), async c=>{
  const parsed=z.object({courseId:z.string().uuid(),mentorId:z.string().uuid(),title:z.string().trim().min(2).max(160),description:z.string().max(5000).default(''),dueAt:z.iso.datetime({offset:true})}).safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Thông tin giao việc mentor chưa hợp lệ.'},400);
  const actor=c.get('user'),db=createUserClient(c.get('env'),actor.accessToken);
  const {data:course}=await db.from('courses').select('intake_id').eq('id',parsed.data.courseId).single();
  if(!course)return c.json({error:'NOT_FOUND',message:'Không tìm thấy khóa học.'},404);
  const {data,error}=await db.from('mentor_work_tasks').insert({intake_id:course.intake_id,course_id:parsed.data.courseId,mentor_id:parsed.data.mentorId,assigned_by:actor.id,title:parsed.data.title,description:parsed.data.description,due_at:parsed.data.dueAt}).select().single();
  if(error)return c.json({error:'MENTOR_TASK_CREATE_FAILED',message:error.message},400);
  return c.json({task:data},201);
});

practiceRoutes.post('/mentoring/mentor-work/:id/report',requireRoles('mentor','admin'),async c=>{
  const parsed=z.object({evidenceText:z.string().trim().min(2).max(10000)}).safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Cần nội dung báo cáo công việc.'},400);
  const actor=c.get('user'),db=createUserClient(c.get('env'),actor.accessToken);
  const {data:task}=await db.from('mentor_work_tasks').select('status').eq('id',c.req.param('id')!).eq('mentor_id',actor.id).single();
  if(!task||!['Đã giao','Yêu cầu sửa'].includes(task.status))return c.json({error:'INVALID_STATE',message:'Công việc không thể gửi báo cáo ở trạng thái này.'},409);
  const {data,error}=await db.from('mentor_work_tasks').update({status:'Đã báo cáo',evidence_text:parsed.data.evidenceText,submitted_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',c.req.param('id')!).eq('mentor_id',actor.id).select().single();
  if(error)return c.json({error:'MENTOR_TASK_REPORT_FAILED',message:error.message},400);
  return c.json({task:data});
});

practiceRoutes.post('/mentoring/mentor-work/:id/review',requireRoles('admin'),async c=>{
  const parsed=z.object({status:z.enum(['Đã duyệt','Yêu cầu sửa']),reviewNote:z.string().trim().max(5000).default('')}).safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success||parsed.data.status==='Yêu cầu sửa'&&!parsed.data.reviewNote)return c.json({error:'VALIDATION_ERROR',message:'Cần trạng thái và nhận xét hợp lệ.'},400);
  const db=createUserClient(c.get('env'),c.get('user').accessToken);
  const {data:before}=await db.from('mentor_work_tasks').select('status,mentor_id').eq('id',c.req.param('id')!).single();
  if(before?.mentor_id===c.get('user').id)return c.json({error:'SELF_REVIEW_BLOCKED',message:'Cần quản trị viên khác duyệt nhiệm vụ của bạn.'},403);
  if(!before||before.status!=='Đã báo cáo')return c.json({error:'INVALID_STATE',message:'Chỉ duyệt công việc mentor đã báo cáo.'},409);
  const {data,error}=await db.from('mentor_work_tasks').update({status:parsed.data.status,review_note:parsed.data.reviewNote,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',c.req.param('id')!).select().single();
  if(error)return c.json({error:'MENTOR_TASK_REVIEW_FAILED',message:error.message},400);
  return c.json({task:data});
});

function supplementalError(message:string) {
  const status=message.includes('CONFLICT_REVISION')?409:message.includes('FORBIDDEN')?403:message.includes('NOT_FOUND')?404:400;
  return {status:status as 400|403|404|409,body:{error:status===409?'CONFLICT_REVISION':'SUPPLEMENTAL_FAILED',message:status===409?'Mục đã thay đổi. Hãy tải lại trước khi tiếp tục.':status===403?'Bạn không có quyền thao tác.':status===404?'Không tìm thấy mục.':message.includes('INVALID_FILE')?'Tệp không thuộc mục checklist hoặc chưa tải lên hoàn chỉnh.':'Kiểm tra học viên, trạng thái và nội dung checklist.'}};
}
practiceRoutes.get('/courses/:courseId/supplemental-checklist',requireRoles('admin','mentor','learner'),async c=>{
  const id=z.string().uuid().safeParse(c.req.param('courseId'));
  if(!id.success)return c.json({error:'VALIDATION_ERROR',message:'Khóa học không hợp lệ.'},400);
  const db=createUserClient(c.get('env'),c.get('user').accessToken);
  const r=await db.rpc('rpc_list_supplemental_checklist',{p_course:id.data});
  if(r.error){const e=supplementalError(r.error.message);return c.json(e.body,e.status);}
  return c.json(r.data);
});
practiceRoutes.post('/courses/:courseId/supplemental-checklist',requireRoles('admin','mentor'),async c=>{
  const id=z.string().uuid().safeParse(c.req.param('courseId'));
  const v=z.object({learnerIds:z.array(z.string().uuid()).max(200),autoAssign:z.boolean().default(false),title:z.string().trim().min(2).max(160),instructions:z.string().trim().max(3000),dueOn:z.iso.date().nullable()}).refine(d=>d.autoAssign?d.learnerIds.length===0:d.learnerIds.length>0).safeParse(await c.req.json().catch(()=>null));
  if(!id.success||!v.success)return c.json({error:'VALIDATION_ERROR',message:'Kiểm tra tên, học viên và hạn hoàn thành.'},400);
  const db=createUserClient(c.get('env'),c.get('user').accessToken),d=v.data;
  const r=await db.rpc('rpc_create_supplemental_checklist',{p_course:id.data,p_learners:d.learnerIds,p_title:d.title,p_instructions:d.instructions,p_due_on:d.dueOn,p_auto_assign:d.autoAssign});
  if(r.error){const e=supplementalError(r.error.message);return c.json(e.body,e.status);}
  return c.json({items:r.data},201);
});
practiceRoutes.post('/supplemental-checklist/:id/transition',requireRoles('admin','mentor','learner'),async c=>{
  const id=z.string().uuid().safeParse(c.req.param('id'));
  const v=z.object({expectedRevision:z.number().int().positive(),action:z.enum(['submit','approve','return','cancel']),note:z.string().trim().max(3000),evidenceFileId:z.string().uuid().nullable().optional()}).refine(d=>d.action==='submit'?(d.note.length>=3||!!d.evidenceFileId):d.note.length>=3&&!d.evidenceFileId).safeParse(await c.req.json().catch(()=>null));
  if(!id.success||!v.success)return c.json({error:'VALIDATION_ERROR',message:'Cần trạng thái, phiên bản và nội dung hợp lệ.'},400);
  const d=v.data;
  if((c.get('user').role==='learner')!==(d.action==='submit'))return c.json({error:'FORBIDDEN',message:'Bạn không có quyền thực hiện thao tác.'},403);
  const r=await createUserClient(c.get('env'),c.get('user').accessToken).rpc('rpc_transition_supplemental_checklist',{p_id:id.data,p_expected:d.expectedRevision,p_action:d.action,p_note:d.note,p_file_id:d.evidenceFileId??null});
  if(r.error){const e=supplementalError(r.error.message);return c.json(e.body,e.status);}
  return c.json({item:r.data});
});

practiceRoutes.post('/supplemental-rules/:id/stop',requireRoles('admin','mentor'),async c=>{
  const id=z.string().uuid().safeParse(c.req.param('id'));
  if(!id.success)return c.json({error:'VALIDATION_ERROR',message:'Quy tắc không hợp lệ.'},400);
  const r=await createUserClient(c.get('env'),c.get('user').accessToken).rpc('rpc_stop_supplemental_rule',{p_id:id.data});
  if(r.error){const e=supplementalError(r.error.message);return c.json(e.body,e.status);}
  return c.json({rule:r.data});
});
