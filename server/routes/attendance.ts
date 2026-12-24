import { Hono } from 'hono';
import { z } from 'zod';
import { validateClockVerificationInput } from '../../shared/time.ts';
import { requireAuth, requireConfiguredBackend, requireRoles, verifyOriginAndCsrf, type AppHonoEnv } from '../middleware/auth.ts';
import { appendAuditLog, createUserClient } from '../supabase.ts';

export const attendanceRoutes = new Hono<AppHonoEnv>();

attendanceRoutes.use('*', requireConfiguredBackend, verifyOriginAndCsrf, requireAuth);

const scheduleErrorStatus=(message:string)=>message.includes('FORBIDDEN:')?403:message.includes('CONFLICT:')?409:400;
attendanceRoutes.post('/work-exceptions',requireRoles('learner'),async c=>{
 const parsed=z.object({membershipId:z.uuid().nullable().optional(),date:z.iso.date(),reason:z.string().trim().min(5).max(1000)}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Cần ngày hợp lệ và lý do từ 5 đến 1000 ký tự.'},400);
 const x=parsed.data,result=await createUserClient(c.get('env'),c.get('user').accessToken).rpc('rpc_request_work_exception',{p_membership_id:x.membershipId??null,p_date:x.date,p_reason:x.reason});
 if(result.error)return c.json({error:'EXCEPTION_FAILED',message:result.error.message},scheduleErrorStatus(result.error.message));return c.json({exception:result.data},201);
});
attendanceRoutes.post('/work-exceptions/:id/decision',async c=>{
 const parsed=z.object({expectedRevision:z.number().int().positive(),status:z.enum(['approved','rejected','withdrawn']),note:z.string().trim().max(1000).default('')}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success||!z.uuid().safeParse(c.req.param('id')).success)return c.json({error:'VALIDATION_ERROR',message:'Thiếu quyết định hoặc phiên bản đề xuất hợp lệ.'},400);
 const x=parsed.data,result=await createUserClient(c.get('env'),c.get('user').accessToken).rpc('rpc_decide_work_exception',{p_id:c.req.param('id')!,p_expected_revision:x.expectedRevision,p_status:x.status,p_note:x.note});
 if(result.error)return c.json({error:'EXCEPTION_FAILED',message:result.error.message},scheduleErrorStatus(result.error.message));return c.json({exception:result.data});
});
attendanceRoutes.post('/work-schedules',requireRoles('learner'),async c=>{
 const parsed=z.object({membershipId:z.string().uuid().nullable().optional(),weekdays:z.array(z.number().int().min(1).max(7)).min(1).max(7).refine(a=>new Set(a).size===a.length),effectiveFrom:z.iso.date(),note:z.string().trim().max(1000).default('')}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Chọn các thứ đi làm, ngày bắt đầu và ghi chú tối đa 1000 ký tự.'},400);
 const x=parsed.data,result=await createUserClient(c.get('env'),c.get('user').accessToken).rpc('rpc_request_work_schedule',{p_membership_id:x.membershipId??null,p_weekdays:x.weekdays,p_effective_from:x.effectiveFrom,p_note:x.note});
 if(result.error)return c.json({error:'SCHEDULE_REQUEST_FAILED',message:result.error.message},scheduleErrorStatus(result.error.message));
 return c.json({schedule:result.data},201);
});
attendanceRoutes.post('/work-schedules/:id/review',requireRoles('admin','mentor'),async c=>{
 const parsed=z.object({expectedRevision:z.number().int().positive(),decision:z.enum(['approved','rejected']),reviewNote:z.string().trim().max(1000).default('')}).refine(x=>x.decision!=='rejected'||x.reviewNote.length>=3).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success||!z.uuid().safeParse(c.req.param('id')).success)return c.json({error:'VALIDATION_ERROR',message:'Chọn quyết định hợp lệ; từ chối cần lý do ít nhất 3 ký tự.'},400);
 const x=parsed.data,result=await createUserClient(c.get('env'),c.get('user').accessToken).rpc('rpc_review_work_schedule',{p_id:c.req.param('id')!,p_expected_revision:x.expectedRevision,p_decision:x.decision,p_review_note:x.reviewNote});
 if(result.error)return c.json({error:'SCHEDULE_REVIEW_FAILED',message:result.error.message},scheduleErrorStatus(result.error.message));
 return c.json({schedule:result.data});
});
attendanceRoutes.post('/work-schedules/:id/withdraw',requireRoles('learner'),async c=>{
 const parsed=z.object({expectedRevision:z.number().int().positive()}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success||!z.uuid().safeParse(c.req.param('id')).success)return c.json({error:'VALIDATION_ERROR',message:'Thiếu phiên bản đề xuất hợp lệ.'},400);
 const result=await createUserClient(c.get('env'),c.get('user').accessToken).rpc('rpc_withdraw_work_schedule',{p_id:c.req.param('id')!,p_expected_revision:parsed.data.expectedRevision});
 if(result.error)return c.json({error:'SCHEDULE_WITHDRAW_FAILED',message:result.error.message},scheduleErrorStatus(result.error.message));
 return c.json({schedule:result.data});
});

attendanceRoutes.post('/manual',requireRoles('admin'),async c=>{
 const parsed=z.object({userId:z.string().uuid(),workDate:z.iso.date(),clockIn:z.string(),clockOut:z.string().nullable().optional(),evidence:z.string().trim().min(3),reason:z.string().trim().min(3)}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Cần người, ngày, giờ, căn cứ và lý do hợp lệ.'},400);
 const x=parsed.data;const db=createUserClient(c.get('env'),c.get('user').accessToken);
 const result=await db.rpc('rpc_manual_attendance',{p_user_id:x.userId,p_work_date:x.workDate,p_clock_in:x.clockIn,p_clock_out:x.clockOut??null,p_evidence:x.evidence,p_reason:x.reason});
 if(result.error)return c.json({error:'MANUAL_CLOCK_FAILED',message:result.error.message},400);
 return c.json({record:result.data},201);
});

attendanceRoutes.post('/:id/correct',requireRoles('admin'),async c=>{
 const parsed=z.object({expectedRevision:z.number().int().positive(),clockIn:z.string(),clockOut:z.string().nullable(),reason:z.string().trim().min(3)}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Cần phiên bản bản ghi, giờ và lý do hợp lệ.'},400);
 const x=parsed.data;const db=createUserClient(c.get('env'),c.get('user').accessToken);
 const result=await db.rpc('rpc_correct_attendance',{p_record_id:c.req.param('id')!,p_expected_revision:x.expectedRevision,p_clock_in:x.clockIn,p_clock_out:x.clockOut,p_reason:x.reason});
 if(result.error)return c.json({error:'CORRECTION_FAILED',message:result.error.message},result.error.message.includes('CONFLICT_REVISION')?409:400);
 return c.json({record:result.data});
});

attendanceRoutes.post('/clock-in', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const db = createUserClient(env, actor.accessToken);
  const { data, error } = await db.rpc('rpc_clock_in');
  if (error) {
    return c.json({ error: 'CLOCK_IN_FAILED', message: error.message }, 400);
  }
  return c.json({ record: data });
});

attendanceRoutes.post('/clock-out', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const db = createUserClient(env, actor.accessToken);
  const { data, error } = await db.rpc('rpc_clock_out');
  if (error) {
    return c.json({ error: 'CLOCK_OUT_FAILED', message: error.message }, 400);
  }
  return c.json({ record: data });
});

attendanceRoutes.post('/:id/correction-request', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const id = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    requestedIn: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().nullable(),
    requestedOut: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().nullable(),
    reason: z.string().trim().min(5, 'Lý do giải trình cần rõ ràng (ít nhất 5 ký tự).'),
  }).safeParse(body);

  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Yêu cầu giải trình không hợp lệ.' }, 400);
  }

  const db = createUserClient(env, actor.accessToken);
  const { data: rec } = await db.from('attendance_records').select('id, user_id').eq('id', id).single();
  if (!rec || rec.user_id !== actor.id) {
    return c.json({ error: 'FORBIDDEN', message: 'Chỉ được gửi giải trình cho bản ghi chấm công của chính bạn.' }, 403);
  }

  const { data, error } = await db
    .from('attendance_correction_requests')
    .insert({
      attendance_id: id,
      requester_id: actor.id,
      requested_in: parsed.data.requestedIn ?? null,
      requested_out: parsed.data.requestedOut ?? null,
      reason: parsed.data.reason,
    })
    .select()
    .single();

  if (error) return c.json({ error: 'CORRECTION_FAILED', message: error.message }, 400);
  return c.json({ correction: data }, 201);
});

const verifySchema = z.object({
  expectedRevision: z.number().int().min(1),
  checkInStatus: z.enum(['Chờ duyệt', 'Đã xác nhận', 'Từ chối', 'Chưa bấm']),
  checkOutStatus: z.enum(['Chờ duyệt', 'Đã xác nhận', 'Từ chối', 'Chưa bấm']),
  conclusionMode: z.enum(['schedule', 'admin_ontime', 'admin_late']),
  lateMinutesOverride: z.number().int().min(0).default(0),
  verifiedClockIn: z.string().optional().nullable(),
  verifiedClockOut: z.string().optional().nullable(),
  evidence: z.string().trim().min(2, 'Cần ghi căn cứ đối chiếu (camera, tin nhắn, log cửa...).'),
  reason: z.string().trim().min(3, 'Cần nhập lý do xác nhận hoặc điều chỉnh.'),
});

attendanceRoutes.post('/verify-bulk', requireRoles('admin', 'mentor'), async c => {
  const parsed = z.object({
    records: z.array(z.object({ id: z.uuid(), revision: z.number().int().positive() }).strict()).min(1),
    evidence: verifySchema.shape.evidence.min(3),
    reason: verifySchema.shape.reason,
  }).strict().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success || new Set(parsed.data.records.map(r => r.id)).size !== parsed.data.records.length) {
    return c.json({error:'VALIDATION_ERROR',message:'Hãy kiểm tra danh sách bản ghi, căn cứ và lý do xác nhận.'},400);
  }
  const db = createUserClient(c.get('env'),c.get('user').accessToken);
  const {records,evidence,reason} = parsed.data;
  const {data,error} = await db.rpc('rpc_verify_attendance_bulk',{
    p_records:records, p_evidence:evidence, p_reason:reason,
  });
  if (error) return c.json({error:'BULK_VERIFY_FAILED',message:error.message},
    error.code==='42501' ? 403 : error.code==='40001' ? 409 : 400);
  return c.json({verified:data});
});

attendanceRoutes.post('/:id/verify', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const id = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Dữ liệu xác nhận công không hợp lệ.' }, 400);
  }

  const db = createUserClient(env, actor.accessToken);
  const { data: rec } = await db.from('attendance_records').select('id, user_id, work_date').eq('id', id).single();
  if (!rec) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy bản ghi chấm công.' }, 404);
  if (rec.user_id === actor.id) {
    return c.json({ error: 'SELF_APPROVAL_BLOCKED', message: 'Không được tự duyệt hoặc trực tiếp sửa công của chính mình.' }, 403);
  }

  const timeCheck = validateClockVerificationInput({
    workDate: rec.work_date,
    checkInStatus: parsed.data.checkInStatus,
    checkOutStatus: parsed.data.checkOutStatus,
    verifiedIn: parsed.data.verifiedClockIn,
    verifiedOut: parsed.data.verifiedClockOut,
  });
  if (!timeCheck.ok) {
    return c.json({ error: 'INVALID_CLOCK_TIME', message: timeCheck.error }, 400);
  }

  const { data, error } = await db.rpc('rpc_verify_attendance', {
    p_record_id: id,
    p_expected_revision: parsed.data.expectedRevision,
    p_check_in_status: parsed.data.checkInStatus,
    p_check_out_status: parsed.data.checkOutStatus,
    p_conclusion_mode: parsed.data.conclusionMode,
    p_late_minutes_override: parsed.data.lateMinutesOverride,
    p_verified_in: parsed.data.verifiedClockIn ?? '',
    p_verified_out: parsed.data.verifiedClockOut ?? '',
    p_evidence: parsed.data.evidence,
    p_reason: parsed.data.reason,
  });

  if (error) {
    const isConflict = error.message.includes('CONFLICT_REVISION');
    return c.json({ error: isConflict ? 'CONFLICT_REVISION' : 'VERIFY_FAILED', message: error.message }, isConflict ? 409 : 400);
  }

  await appendAuditLog(env, {
    actorId: actor.id,
    action: 'VERIFY_ATTENDANCE',
    entityType: 'attendance_record',
    entityId: id,
    afterData: data,
    reason: parsed.data.reason,
  });

  return c.json({ record: data });
});

attendanceRoutes.post('/:id/archive', requireRoles('admin'), async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const id = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({ archived: z.boolean(), expectedRevision:z.number().int().positive(), reason: z.string().trim().min(3) }).safeParse(body);
  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Cần nhập lý do lưu trữ hoặc khôi phục.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const { data: rec } = await db.from('attendance_records').select('*').eq('id', id).single();
  if (!rec) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy bản ghi.' }, 404);
  if (rec.user_id === actor.id) return c.json({ error: 'SELF_ACTION_BLOCKED', message: 'Không được tự lưu trữ bản ghi của mình.' }, 403);

  const {data:updated,error}=await db.rpc('rpc_archive_attendance',{p_record_id:id,p_expected_revision:parsed.data.expectedRevision,p_archived:parsed.data.archived,p_reason:parsed.data.reason});
  if(error)return c.json({error:'ARCHIVE_FAILED',message:error.message},error.message.includes('CONFLICT_REVISION')||error.message.includes('bản ghi mới')?409:400);

  return c.json({ record: updated });
});
