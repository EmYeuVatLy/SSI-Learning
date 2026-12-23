import type {Database} from '../database.types.ts';
import {httpUrl} from '../../shared/validation.ts';
import {readSubmissions,readQuizAttempts,readQuizAnswers} from '../private-reads.ts';
import {SUBMISSION_SAFE_COLUMNS,ATTEMPT_SAFE_COLUMNS,ANSWER_SAFE_COLUMNS} from '../safe-columns.ts';
import { Hono } from 'hono';
import { z } from 'zod';
import { parseBulkEnrollmentTokens } from '../../shared/csv.ts';
import { TEMPLATE_TRAINING_SESSIONS } from '../../shared/templates.ts';
import { requireAuth, requireConfiguredBackend, requireRoles, verifyOriginAndCsrf, type AppHonoEnv } from '../middleware/auth.ts';
import { appendAuditLog, createAdminClient, createUserClient } from '../supabase.ts';
import { ensureLearnerCourseChecklistAndSessions } from './admin.ts';
import { importQuizFile } from '../quiz-import.ts';

export const courseRoutes = new Hono<AppHonoEnv>();

courseRoutes.use('*', requireConfiguredBackend, verifyOriginAndCsrf, requireAuth);

const intakeSchema = z.object({
  code: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_-]+$/, 'Mã đợt chỉ gồm chữ, số, - hoặc _'),
  name: z.string().trim().min(3).max(160),
  programVersionId: z.string().uuid(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  mentorId: z.string().uuid().optional().nullable(),
  status: z.enum(['Sắp khai giảng', 'Đang diễn ra', 'Đã kết thúc']).default('Đang diễn ra'),
});

courseRoutes.post('/intakes', requireRoles('admin'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = intakeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Dữ liệu đợt không hợp lệ.' }, 400);
  }
  if (parsed.data.endDate < parsed.data.startDate) {
    return c.json({ error: 'INVALID_DATE_RANGE', message: 'Ngày kết thúc đợt phải lớn hơn hoặc bằng ngày bắt đầu.' }, 400);
  }

  const db = createUserClient(env, actor.accessToken);
  const saved=await db.rpc('rpc_save_intake',{p_id:null,p_input:parsed.data});
  if(saved.error)return c.json({error:'INTAKE_CREATE_FAILED',message:saved.error.message},400);
  return c.json({intake:saved.data},201);
});

courseRoutes.patch('/intakes/:id',requireRoles('admin'),async c=>{
 const parsed=intakeSchema.safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Thông tin đợt chưa hợp lệ.'},400);
 const db=createUserClient(c.get('env'),c.get('user').accessToken);
 const saved=await db.rpc('rpc_save_intake',{p_id:c.req.param('id')!,p_input:parsed.data});
 if(saved.error)return c.json({error:'INTAKE_UPDATE_FAILED',message:saved.error.message},400);
 return c.json({intake:saved.data});
});

courseRoutes.post('/intakes/:id/clone',requireRoles('admin'),async c=>{
 const parsed=z.object({code:z.string().trim().min(3).max(30).regex(/^[a-zA-Z0-9_-]+$/),name:z.string().trim().min(3).max(160),startDate:z.iso.date(),endDate:z.iso.date()}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success||parsed.data.endDate<parsed.data.startDate)return c.json({error:'VALIDATION_ERROR',message:'Cần mã, tên và khoảng ngày hợp lệ cho đợt mới.'},400);
 const db=createUserClient(c.get('env'),c.get('user').accessToken);
 const result=await db.rpc('rpc_clone_intake',{p_source:c.req.param('id')!,p_code:parsed.data.code,p_name:parsed.data.name,p_start:parsed.data.startDate,p_end:parsed.data.endDate});
 if(result.error)return c.json({error:'CLONE_FAILED',message:result.error.message},400);
 return c.json({result:result.data},201);
});

const courseSchema = z.object({
  completionCriteria: z.object({minMaterialPercent:z.number().min(0).max(100),minAttendancePercent:z.number().min(0).max(100),requireChecklistApproved:z.boolean(),checklistMode:z.enum(['standard','assignment_count']).default('standard'),requiredAssignmentCount:z.number().int().min(1).max(100).default(1)}).optional(),
  code: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_-]+$/, 'Mã khóa học chỉ gồm chữ, số, - hoặc _'),
  name: z.string().trim().min(3).max(160),
  intakeId: z.string().uuid(),
  description: z.string().default(''),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  passScore: z.number().min(1).max(100).default(70),
  status: z.enum(['Nháp', 'Đang mở', 'Đã đóng', 'Lưu trữ']).default('Đang mở'),
  artworkVariant: z.enum(['crimson-grid', 'navy-arc', 'prism-red', 'slate-bars']).default('crimson-grid'),
});

courseRoutes.post('/courses', requireRoles('admin'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = courseSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Thông tin khóa học không hợp lệ.' }, 400);
  }
  if (parsed.data.endDate < parsed.data.startDate) {
    return c.json({ error: 'INVALID_DATE_RANGE', message: 'Ngày kết thúc khóa học phải sau hoặc bằng ngày bắt đầu.' }, 400);
  }

  const db = createUserClient(env, actor.accessToken);
  const {data: course,error} = await db.rpc('rpc_create_course',{p_input:parsed.data});
  if(error)return c.json({error:'COURSE_CREATE_FAILED',message:error.message},400);

  return c.json({ course }, 201);
});

courseRoutes.patch('/courses/:id', requireRoles('admin'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const id = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = courseSchema.partial().safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'Thông tin cập nhật khóa học không hợp lệ.' }, 400);
  }
  if (parsed.data.startDate && parsed.data.endDate && parsed.data.endDate < parsed.data.startDate) {
    return c.json({ error: 'INVALID_DATE_RANGE', message: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.' }, 400);
  }

  const provided=new Set(Object.keys(body as object));
  for(const key of Object.keys(parsed.data) as Array<keyof typeof parsed.data>) if(!provided.has(key))delete parsed.data[key];
  const db = createUserClient(env, actor.accessToken);
  const { data: before } = await db.from('courses').select('*').eq('id', id).single();
  if (!before) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy khóa học.' }, 404);

  if(parsed.data.intakeId && parsed.data.intakeId!==before.intake_id)return c.json({error:'IMMUTABLE_INTAKE',message:'Khóa đã tạo phải giữ đợt; hãy tạo khóa mới cho đợt mới.'},400);
  const nextStart = parsed.data.startDate ?? before.start_date;
  const nextEnd = parsed.data.endDate ?? before.end_date;
  if (nextEnd < nextStart) {
    return c.json({ error: 'INVALID_DATE_RANGE', message: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.' }, 400);
  }

  const patch: Database['public']['Tables']['courses']['Update'] = { updated_at: new Date().toISOString() };
  if (parsed.data.code) patch.code = parsed.data.code.toUpperCase();
  if (parsed.data.name) patch.name = parsed.data.name;
  if (parsed.data.description !== undefined) patch.description = parsed.data.description;
  if (parsed.data.startDate) patch.start_date = parsed.data.startDate;
  if (parsed.data.endDate) patch.end_date = parsed.data.endDate;
  if (parsed.data.passScore !== undefined) patch.pass_score = parsed.data.passScore;
  if (parsed.data.status) patch.status = parsed.data.status;
  if(parsed.data.completionCriteria)patch.completion_criteria=parsed.data.completionCriteria;
  if(parsed.data.artworkVariant)patch.artwork_variant=parsed.data.artworkVariant;

  const { data: updated, error } = await db.from('courses').update(patch).eq('id', id).select().single();
  if (error) return c.json({ error: 'COURSE_UPDATE_FAILED', message: error.message }, 400);

  await appendAuditLog(env, {
    actorId: actor.id,
    action: 'UPDATE_COURSE',
    entityType: 'course',
    entityId: id,
    beforeData: before,
    afterData: updated,
    reason: 'Cập nhật thông tin khóa học',
  });

  return c.json({ course: updated });
});

// The client resolves the import preview to IDs. The database rechecks every
// learner and course and commits all courses in one transaction.
courseRoutes.post('/courses/enroll-bulk', requireRoles('admin'), async (c) => {
  const parsed = z.object({
    courseIds: z.array(z.string().uuid()).min(1),
    userIds: z.array(z.string().uuid()).min(1).max(500),
  }).strict().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'Chọn ít nhất một khóa học và từ 1 đến 500 học viên.' }, 400);
  }
  const db = createUserClient(c.get('env'), c.get('user').accessToken);
  const { data, error } = await db.rpc('rpc_enroll_courses', {
    p_course_ids: parsed.data.courseIds,
    p_user_ids: parsed.data.userIds,
  });
  if (error) return c.json({ error: 'ENROLL_FAILED', message: error.message }, 400);
  return c.json({ ok: true, result: data });
});

// Single-course clients, including already installed Android builds.
courseRoutes.post('/courses/:id/enroll-bulk', requireRoles('admin'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const courseId = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    userIds: z.array(z.string().uuid()).optional(),
    importText: z.string().optional(),
  }).safeParse(body);

  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'Danh sách ghi danh không hợp lệ.' }, 400);
  }

  const admin = createAdminClient(env);
  const db = createUserClient(env, actor.accessToken);
  const { data: course } = await db.from('courses').select('id, intake_id, name').eq('id', courseId).single();
  if (!course) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy khóa học.' }, 404);

  const targetUserIds = new Set<string>(parsed.data.userIds ?? []);

  if (parsed.data.importText && parsed.data.importText.trim().length > 0) {
    const parseRes = parseBulkEnrollmentTokens(parsed.data.importText);
    if (parseRes.invalidEntries.length > 0) {
      return c.json(
        {
          error: 'IMPORT_VALIDATION_FAILED',
          message: `Import bị hủy toàn bộ do có ${parseRes.invalidEntries.length} dòng sai định dạng.`,
          invalidEntries: parseRes.invalidEntries,
        },
        400
      );
    }
    if (parseRes.identifiers.length === 0) {
      return c.json({ error: 'IMPORT_EMPTY', message: 'Không tìm thấy mã hoặc tên đăng nhập nào trong file import.' }, 400);
    }

    const { data: aliases } = await admin
      .from('auth_login_aliases')
      .select('username, user_id')
      .in('username', parseRes.identifiers);
    const { data: profilesByCode } = await admin
      .from('profiles')
      .select('id, code, role, account_status');

    const resolvedErrors: Array<{ token: string; reason: string }> = [];
    for (const token of parseRes.identifiers) {
      const aliasHit = (aliases ?? []).find((a: { username: string }) => a.username.toLowerCase() === token);
      const codeHit = (profilesByCode ?? []).find((p: { code: string }) => p.code.toLowerCase() === token);
      const userId = aliasHit?.user_id ?? codeHit?.id;
      const profile = (profilesByCode ?? []).find((p: { id: string }) => p.id === userId);
      if (!profile) {
        resolvedErrors.push({ token, reason: 'Không tồn tại trong hệ thống' });
      } else if (profile.role !== 'learner') {
        resolvedErrors.push({ token, reason: 'Tài khoản không phải học viên/thực tập sinh' });
      } else if (profile.account_status !== 'active') {
        resolvedErrors.push({ token, reason: 'Tài khoản đang bị khóa' });
      } else {
        targetUserIds.add(profile.id);
      }
    }

    if (resolvedErrors.length > 0) {
      return c.json(
        {
          error: 'IMPORT_ATOM_ABORTED',
          message: `Hủy ghi danh toàn bộ lô (${resolvedErrors.length} mục không hợp lệ). Không ghi một phần.`,
          invalidEntries: resolvedErrors,
        },
        400
      );
    }
  }

  const userIdsArr = Array.from(targetUserIds);
  if (userIdsArr.length === 0) {
    return c.json({ error: 'EMPTY_LIST', message: 'Vui lòng chọn ít nhất 1 học viên để ghi danh.' }, 400);
  }

  const { data: rpcRes, error: rpcErr } = await db.rpc('rpc_bulk_enroll_course', {
    p_course_id: courseId,
    p_user_ids: userIdsArr,
  });

  if (rpcErr) {
    return c.json({ error: 'ENROLL_FAILED', message: rpcErr.message }, 400);
  }

  return c.json({ ok: true, result: rpcRes });
});

courseRoutes.post('/courses/:id/remove-learner', requireRoles('admin'), async c => {
  const parsed=z.object({learnerId:z.string().uuid(),reason:z.string().trim().min(3)}).safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Cần học viên và lý do gỡ khỏi khóa học.'},400);
  const actor=c.get('user'),env=c.get('env'),courseId=c.req.param('id')!;
  const db=createUserClient(env,actor.accessToken);
  const found=await db.from('course_enrollments').select('id,status,course_id,user_id').eq('course_id',courseId).eq('user_id',parsed.data.learnerId).maybeSingle();
  if(!found.data)return c.json({error:'NOT_ENROLLED',message:'Học viên chưa được ghi danh vào khóa này.'},404);
  if(found.data.status==='suspended')return c.json({error:'ALREADY_REMOVED',message:'Học viên đã được gỡ khỏi khóa.'},409);
  const updated=await db.from('course_enrollments').update({status:'suspended'}).eq('id',found.data.id).neq('status','suspended').select('id').maybeSingle();
  if(updated.error||!updated.data)return c.json({error:'REMOVE_FAILED',message:updated.error?.message||'Không thể gỡ học viên khỏi khóa.'},400);
  await appendAuditLog(env,{actorId:actor.id,action:'REMOVE_LEARNER_FROM_COURSE',entityType:'course_enrollment',entityId:found.data.id,beforeData:found.data,afterData:{...found.data,status:'suspended'},reason:parsed.data.reason});
  return c.json({ok:true});
});

courseRoutes.post('/materials/:materialId/toggle', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const materialId = c.req.param('materialId')!;
  const db = createUserClient(env, actor.accessToken);

  const { data: existing } = await db
    .from('material_progress')
    .select('id')
    .eq('material_id', materialId)
    .eq('user_id', actor.id)
    .maybeSingle();

  if (existing) {
    await db.from('material_progress').delete().eq('id', existing.id);
    return c.json({ completed: false });
  }
  await db.from('material_progress').insert({ material_id: materialId, user_id: actor.id });
  return c.json({ completed: true });
});

courseRoutes.post('/assignments', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    courseId: z.string().uuid(),
    title: z.string().trim().min(2).max(160),
    description: z.string().default(''),
    instructions: z.string().default(''),
    dueAt: z.string(),
    maxScore: z.number().positive().max(1000).default(100),
    passThreshold: z.number().min(0).max(1000).default(70),
    weight: z.number().min(0).max(100).default(20),
    isHiddenScore: z.boolean().default(false),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Dữ liệu bài tập không hợp lệ.' }, 400);
  const db = createUserClient(env, actor.accessToken);
  const { data, error } = await db
    .from('assignments')
    .insert({
      course_id: parsed.data.courseId,
      title: parsed.data.title,
      description: parsed.data.description,
      instructions: parsed.data.instructions,
      due_at: parsed.data.dueAt,
      max_score: parsed.data.maxScore,
      pass_threshold: parsed.data.passThreshold,
      weight: parsed.data.weight,
      is_hidden_score: parsed.data.isHiddenScore,
    })
    .select()
    .single();
  if (error) return c.json({ error: 'ASSIGNMENT_CREATE_FAILED', message: error.message }, 400);
  return c.json({ assignment: data }, 201);
});

courseRoutes.post('/assignments/:assignmentId/submit', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const assignmentId = c.req.param('assignmentId')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    mode: z.enum(['draft', 'submit']).default('submit'),
    text: z.string().default(''),
    attachments: z.array(z.object({ fileId: z.string().uuid().optional(), name: z.string() })).default([]),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Nội dung nộp bài không hợp lệ.' }, 400);
  if (parsed.data.mode === 'submit' && !parsed.data.text.trim())return c.json({error:'TEXT_REQUIRED',message:'Hãy bổ sung Nội dung bài làm/Ghi chú nộp bài.'},400);
  if (parsed.data.mode === 'submit' && (parsed.data.attachments.length===0||parsed.data.attachments.some(f=>!f.fileId)))return c.json({error:'FILE_REQUIRED',message:'Hãy bổ sung Tệp đính kèm.'},400);

  const db = createUserClient(env, actor.accessToken);
  const { data: assignment } = await db.from('assignments').select('*').eq('id', assignmentId).single();
  if (!assignment) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy bài tập.' }, 404);

  const saved=await db.rpc('rpc_save_submission',{p_assignment:assignmentId,p_input:parsed.data});
  if(saved.error)return c.json({error:'SUBMIT_FAILED',message:saved.error.message},400);
  if(!saved.data)throw new Error('Thiếu mã bài nộp');
  const submission=await readSubmissions(db).eq('id',saved.data).single();
  if(submission.error)throw new Error(submission.error.message);
  return c.json({submission:submission.data});
});

courseRoutes.post('/submissions/:submissionId/grade', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const submissionId = c.req.param('submissionId')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    score: z.number().min(0).max(1000).nullable(),
    feedback: z.string().default(''),
    requestResubmit: z.boolean().default(false),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Điểm hoặc nhận xét không hợp lệ.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const graded=await db.rpc('rpc_grade_submission',{p_submission:submissionId,p_input:parsed.data});
  if(graded.error)return c.json({error:'GRADE_FAILED',message:graded.error.message},400);
  if(!graded.data)throw new Error('Thiếu mã bài chấm');
  const submission=await readSubmissions(db).eq('id',graded.data).single();
  if(submission.error)throw new Error(submission.error.message);
  return c.json({submission:submission.data});
});

// Quiz attempt start, save, submit, and essay grading
courseRoutes.post('/quizzes/:quizId/start', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const quizId = c.req.param('quizId')!;
  const db = createUserClient(env, actor.accessToken);
  const admin = createAdminClient(env);

  try {
    await admin.rpc('rpc_finalize_expired_quizzes');
  } catch {
    // ignore cleanup errors
  }

  const { data: quiz } = await db.from('quizzes').select('*').eq('id', quizId).single();
  if (!quiz) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy bài kiểm tra.' }, 404);

  const { data: existingAttempts } = await readQuizAttempts(db)
    .eq('quiz_id', quizId)
    .eq('learner_id', actor.id)
    .order('attempt_number', { ascending: false });

  const active = (existingAttempts ?? []).find((a) => a.status === 'Đang làm');
  if (active) {
    const { data: savedAnswers } = await readQuizAnswers(db).eq('attempt_id', active.id);
    return c.json({ attempt: active, answers: savedAnswers ?? [] });
  }

  const attemptCount = (existingAttempts ?? []).length;
  if (attemptCount >= quiz.max_attempts) {
    return c.json({ error: 'MAX_ATTEMPTS_REACHED', message: `Bạn đã dùng hết ${quiz.max_attempts} lượt làm bài.` }, 403);
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + quiz.duration_minutes * 60000);
  const { data: created, error } = await db
    .from('quiz_attempts')
    .insert({
      quiz_id: quizId,
      learner_id: actor.id,
      attempt_number: attemptCount + 1,
      started_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      status: 'Đang làm',
    })
    .select(ATTEMPT_SAFE_COLUMNS)
    .single();

  if (error) return c.json({ error: 'QUIZ_START_FAILED', message: error.message }, 400);
  return c.json({ attempt: created, answers: [] }, 201);
});

courseRoutes.post('/quiz-attempts/:attemptId/answer', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const attemptId = c.req.param('attemptId')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    questionId: z.string().uuid(),
    selectedIndices: z.array(z.number().int().min(0)).default([]),
    essayText: z.string().default(''),
    expectedRevision:z.number().int().min(0).optional(),
    requestId:z.string().uuid().optional(),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Câu trả lời không hợp lệ.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  if(parsed.data.expectedRevision!==undefined||parsed.data.requestId!==undefined){
    if(parsed.data.expectedRevision===undefined||!parsed.data.requestId)return c.json({error:'VALIDATION_ERROR',message:'Thiếu phiên bản hoặc mã lưu đáp án.'},400);
    const saved=await db.rpc('rpc_save_quiz_answer',{p_attempt:attemptId,p_question:parsed.data.questionId,p_selected:parsed.data.selectedIndices,p_essay:parsed.data.essayText,p_revision:parsed.data.expectedRevision,p_request:parsed.data.requestId});
    if(saved.error)return c.json({error:saved.error.message.includes('CONFLICT')?'ANSWER_CONFLICT':saved.error.message.includes('ATTEMPT_CLOSED')?'ATTEMPT_CLOSED':'SAVE_ANSWER_FAILED',message:saved.error.message},saved.error.message.includes('CONFLICT')||saved.error.message.includes('ATTEMPT_CLOSED')?409:400);
    return c.json({answer:saved.data});
  }
  const { data: attempt } = await readQuizAttempts(db).eq('id', attemptId).single();
  if (!attempt || attempt.learner_id !== actor.id) {
    return c.json({ error: 'FORBIDDEN', message: 'Không tìm thấy lượt làm bài hợp lệ.' }, 403);
  }

  if (attempt.status !== 'Đang làm' || new Date() > new Date(attempt.expires_at)) {
    const admin = createAdminClient(env);
    await admin.rpc('rpc_submit_quiz_attempt', { p_attempt_id: attemptId, p_auto_expired: true });
    return c.json({ error: 'ATTEMPT_CLOSED', message: 'Bài kiểm tra đã hết giờ hoặc đã chốt.' }, 409);
  }

  const { data: saved, error } = await db
    .from('quiz_answers')
    .upsert(
      {
        attempt_id: attemptId,
        question_id: parsed.data.questionId,
        selected_indices: parsed.data.selectedIndices,
        essay_text: parsed.data.essayText,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'attempt_id,question_id' }
    )
    .select(ANSWER_SAFE_COLUMNS)
    .single();

  if (error) return c.json({ error: 'SAVE_ANSWER_FAILED', message: error.message }, 400);
  return c.json({ answer: saved });
});

courseRoutes.post('/quiz-attempts/:attemptId/fullscreen-exit', requireRoles('learner'), async c => {
  const input = z.object({ attemptId: z.string().uuid(), eventId: z.string().uuid() }).safeParse({
    attemptId: c.req.param('attemptId'),
    eventId: (await c.req.json<{eventId?:unknown}>().catch(() => null))?.eventId,
  });
  if (!input.success) return c.json({ error: 'INVALID_EVENT', message: 'Sự kiện toàn màn hình không hợp lệ.' }, 400);
  const db = createUserClient(c.get('env'), c.get('user').accessToken);
  const result = await db.rpc('rpc_record_quiz_fullscreen_exit', {
    p_attempt: input.data.attemptId, p_event: input.data.eventId,
  });
  if (result.error) return c.json({ error: 'FULLSCREEN_EXIT_FAILED', message: result.error.message }, 400);
  return c.json(result.data);
});

courseRoutes.post('/quiz-attempts/:attemptId/submit', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const attemptId = c.req.param('attemptId')!;
  const db = createUserClient(env, actor.accessToken);

  const { data, error } = await db.rpc('rpc_submit_quiz_attempt', {
    p_attempt_id: attemptId,
    p_auto_expired: false,
  });

  if (error) return c.json({ error: 'QUIZ_SUBMIT_FAILED', message: error.message }, 400);
  return c.json({ attempt: data });
});

courseRoutes.post('/courses/:courseId/materials', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const courseId = c.req.param('courseId')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    title: z.string().trim().min(2).max(160),
    materialType: z.enum(['Tài liệu PDF', 'Bài giảng video', 'Quy trình nội bộ', 'Hướng dẫn thực hành', 'Liên kết']).default('Tài liệu PDF'),
    summary: z.string().default(''),
    durationLabel: z.string().default('20 phút đọc'),
    externalUrl: httpUrl.optional().nullable(),
    fileId: z.string().uuid().optional().nullable(),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Thông tin học liệu không hợp lệ.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  // Older materials only have sort_order and updated_at. Preserve explicit order on edits.
  const tail = await db.from('learning_materials').select('sort_order').eq('course_id',courseId)
    .order('sort_order',{ascending:false}).limit(1);
  if (tail.error) return c.json({error:'MATERIAL_ORDER_FAILED',message:'Không đọc được thứ tự học liệu.'},400);
  const { data, error } = await db
    .from('learning_materials')
    .insert({
      course_id: courseId,
      title: parsed.data.title,
      material_type: parsed.data.materialType,
      group_key: 'hoc_lieu',
      sort_order: (tail.data[0]?.sort_order ?? 0) + 1,
      content_markdown: parsed.data.summary,
      duration_label: parsed.data.durationLabel,
      external_url: parsed.data.externalUrl ?? null,
      file_object_id: parsed.data.fileId ?? null,
    })
    .select()
    .single();

  if (error) return c.json({ error: 'MATERIAL_CREATE_FAILED', message: error.message }, 400);
  return c.json({ material: data }, 201);
});

courseRoutes.post('/courses/:courseId/quizzes/import-preview', requireRoles('admin','mentor'), async c => {
  const courseId=c.req.param('courseId')!;
  const db=createUserClient(c.get('env'),c.get('user').accessToken);
  const permission=await db.rpc('app_can_review_course',{target_course_id:courseId});
  if(permission.error||!permission.data)return c.json({error:'FORBIDDEN',message:'Không có quyền nhập đề cho khóa này.'},403);
  let form:FormData;
  try {form=await c.req.raw.formData();} catch {return c.json({error:'INVALID_FILE',message:'Cần chọn tệp Word hoặc Excel.'},400);}
  const file=form.get('file');
  if(!(file instanceof File))return c.json({error:'INVALID_FILE',message:'Cần chọn tệp Word hoặc Excel.'},400);
  if(file.size>2_000_000)return c.json({error:'FILE_TOO_LARGE',message:'Tệp đề không được vượt 2 MB.'},413);
  try {
    const questions=await importQuizFile(file.name,Buffer.from(await file.arrayBuffer()));
    return c.json({questions,count:questions.length});
  } catch(error) {
    return c.json({error:'IMPORT_INVALID',message:error instanceof Error?error.message:'Không đọc được tệp đề.'},400);
  }
});

courseRoutes.post('/courses/:courseId/quizzes', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const courseId = c.req.param('courseId')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    title: z.string().trim().min(2).max(160),
    description: z.string().default(''),
    dueAt: z.string(),
    durationMinutes: z.number().int().min(1).max(240).default(15),
    opensAt:z.iso.datetime({offset:true}).nullable().optional(),
    maxAttempts: z.number().int().min(1).max(10).default(2),
    maxScore: z.number().positive().max(1000).default(100),
    passThreshold: z.number().min(0).max(1000).default(70),
    weight: z.number().min(0).max(100).default(20),
    isHiddenScore: z.boolean().default(false),
    allowReviewAnswers: z.boolean().default(true),
    reviewAttempts: z.array(z.number().int().min(1).max(10)).max(10).optional(),
    shuffleQuestions:z.boolean().default(false),
    questions: z.array(
      z.object({
        questionType: z.enum(['single_choice', 'multi_choice', 'true_false', 'essay']).default('single_choice'),
        prompt: z.string().trim().min(2),
        options: z.array(z.string()).default([]),
        points: z.number().positive().default(10),
        correctIndices: z.array(z.number().int().min(0)).default([]),
        rubricNote: z.string().default(''),
      })
    ).min(1),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Dữ liệu bài kiểm tra chưa hợp lệ.' }, 400);
  if(!Number.isFinite(Date.parse(parsed.data.dueAt))||Date.parse(parsed.data.dueAt)<=Date.now())return c.json({error:'PAST_DEADLINE',message:'Hạn đóng bài kiểm tra cần ở tương lai. Thời lượng làm bài chỉ bắt đầu khi học viên bấm Bắt đầu.'},400);
  if(parsed.data.opensAt&&Date.parse(parsed.data.opensAt)>=Date.parse(parsed.data.dueAt))return c.json({error:'INVALID_WINDOW',message:'Thời gian mở bài cần trước hạn đóng kỳ kiểm tra.'},400);

  const db=createUserClient(env,actor.accessToken);
  const result=await db.rpc('rpc_create_quiz',{p_course_id:courseId,p_input:parsed.data});
  if(result.error)return c.json({error:'QUIZ_CREATE_FAILED',message:result.error.message},400);
  return c.json({quiz:result.data},201);
});

courseRoutes.patch('/quizzes/:id/schedule',requireRoles('admin','mentor'),async c=>{
 const parsed=z.object({dueAt:z.iso.datetime({offset:true}),opensAt:z.iso.datetime({offset:true}).nullable().optional()}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success||Date.parse(parsed.data.dueAt)<=Date.now())return c.json({error:'VALIDATION_ERROR',message:'Chọn hạn đóng bài ở tương lai.'},400);
 const db=createUserClient(c.get('env'),c.get('user').accessToken);
 if(parsed.data.opensAt&&Date.parse(parsed.data.opensAt)>=Date.parse(parsed.data.dueAt))return c.json({error:'INVALID_WINDOW',message:'Thời gian mở cần trước thời gian đóng.'},400);
 const result=await db.from('quizzes').update({due_at:parsed.data.dueAt,...(parsed.data.opensAt!==undefined?{opens_at:parsed.data.opensAt}:{})}).eq('id',c.req.param('id')!).select('id').single();
 if(result.error)return c.json({error:'SCHEDULE_FAILED',message:result.error.message},400);
 return c.json({ok:true});
});

courseRoutes.patch('/quizzes/:id/review-policy', requireRoles('admin', 'mentor'), async (c) => {
  const parsed = z.object({
    quizId: z.string().uuid(),
    attempts: z.array(z.number().int().min(1).max(10)).max(10),
  }).safeParse({
    quizId: c.req.param('id'),
    attempts: (await c.req.json<{ attempts?: unknown }>().catch(() => null))?.attempts,
  });
  if (!parsed.success) return c.json({ error: 'INVALID_REVIEW_POLICY', message: 'Chọn các lượt làm được xem lại.' }, 400);

  const db = createUserClient(c.get('env'), c.get('user').accessToken);
  const result = await db.rpc('rpc_set_quiz_review_policy', {
    p_quiz: parsed.data.quizId, p_attempts: parsed.data.attempts,
  });
  if (result.error) return c.json({ error: 'REVIEW_POLICY_FAILED', message: result.error.message }, 400);
  if (!result.data) return c.json({ error: 'FORBIDDEN', message: 'Bạn không phụ trách khóa học này.' }, 403);
  return c.json({ ok: true });
});

courseRoutes.post('/quiz-attempts/:attemptId/grade-essay', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const attemptId = c.req.param('attemptId')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    questionGrades: z.array(
      z.object({
        answerId: z.string().uuid(),
        awardedPoints: z.number().min(0).max(1000),
        feedback: z.string().default(''),
      })
    ).min(1),
    overallFeedback: z.string().default(''),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Điểm chấm tự luận không hợp lệ.' }, 400);

  const db=createUserClient(env,actor.accessToken);
  const result=await db.rpc('rpc_grade_quiz_essays',{p_attempt_id:attemptId,p_grades:parsed.data.questionGrades,p_feedback:parsed.data.overallFeedback});
  if(result.error)return c.json({error:'GRADE_ESSAY_FAILED',message:result.error.message},400);
  return c.json({attempt:result.data});
});

courseRoutes.post('/grade-items/:itemId/grade', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const itemId = c.req.param('itemId')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    learnerId: z.string().uuid(),
    score: z.number().min(0).max(1000).nullable(),
    feedback: z.string().default(''),
    reason: z.string().trim().min(2),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Thông tin nhập điểm không hợp lệ.' }, 400);
  if (parsed.data.learnerId === actor.id) {
    return c.json({ error: 'SELF_GRADE_BLOCKED', message: 'Không thể tự chấm điểm của chính mình.' }, 403);
  }

  const db = createUserClient(env, actor.accessToken);
  const result=await db.rpc('rpc_grade_manual_item',{p_item:itemId,p_learner:parsed.data.learnerId,p_score:parsed.data.score,p_feedback:parsed.data.feedback,p_reason:parsed.data.reason});
  if(result.error)return c.json({error:'GRADE_SAVE_FAILED',message:result.error.message},400);
  return c.json({grade:result.data});
});

courseRoutes.post('/training-shelf', requireRoles('admin'),async c=>{
 const state=z.enum(['active','archive','trash']);
 const parsed=z.object({kind:z.enum(['intake','course']),id:z.string().uuid(),from:state,to:state}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:'INVALID_ACTION',message:'Thao tác không hợp lệ.'},400);
 const {kind,id,from,to}=parsed.data;
 const db=createUserClient(c.get('env'),c.get('user').accessToken);
 const {error}=await db.rpc('rpc_training_shelf',{p_kind:kind,p_id:id,p_from:from,p_to:to});
 if(error)return c.json({error:'SHELF_CONFLICT',message:error.code==='P0001'?error.message:'Không thể chuyển mục đã chọn.'},409);
 return c.json({ok:true});
});
