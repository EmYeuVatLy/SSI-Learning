import {asJson} from '../json.ts';
import { Hono } from 'hono';
import {parseProgramConfig,shiftSchema,journalDeadlineSchema,trainingSettingsSchema} from '../../shared/program-config.ts';
import { z } from 'zod';
import { DEFAULT_PROGRAM_CONFIG, TEMPLATE_CHECKLIST_ITEMS } from '../../shared/templates.ts';
import { requireAuth, requireConfiguredBackend, requireRoles, verifyOriginAndCsrf, type AppHonoEnv } from '../middleware/auth.ts';
import { appendAuditLog, createAdminClient, createUserClient } from '../supabase.ts';
import {checkReadiness} from '../readiness.ts';
import {instanceObservability} from '../observability.ts';

export const adminRoutes = new Hono<AppHonoEnv>();

adminRoutes.use('*', requireConfiguredBackend, verifyOriginAndCsrf, requireAuth, requireRoles('admin'));
adminRoutes.get('/operations',async c=>{const env=c.get('env');const [readiness,result]=await Promise.all([checkReadiness(env),createAdminClient(env).rpc('rpc_operator_health')]);if(result.error)return c.json({error:'OPERATIONS_UNAVAILABLE',message:'Chưa đọc được trạng thái vận hành. Kiểm tra kết nối và migration.'},503);return c.json({readiness,metrics:result.data,api:instanceObservability()});});

const createUserSchema = z.object({
  username: z.string().trim().min(3).max(64).regex(/^[a-zA-Z0-9._@-]+$/),
  code: z.string().trim().min(2).max(32),
  fullName: z.string().trim().min(2).max(120),
  displayEmail: z.string().email().optional().nullable(),
  role: z.enum(['admin', 'mentor', 'manager', 'learner']),
  department: z.string().trim().min(2).max(120).default('Chi nhánh SSI'),
  password: z.string().min(8).max(200),
  intakeId: z.string().uuid().optional().nullable(),
  internshipStartDate: z.iso.date().optional(),
  trainingStartDate: z.iso.date().optional(),
  roadmapStartDate: z.iso.date().optional(),
  googleEmail: z.string().email().optional().nullable(),
  googleApproved: z.boolean().optional(),
});

adminRoutes.post('/users', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Dữ liệu tài khoản không hợp lệ.' }, 400);
  }

  const d = parsed.data;
  const normalizedUsername = d.username.toLowerCase();
  const technicalEmail = `u-${crypto.randomUUID()}@accounts.ssi.invalid`;
  const admin = createAdminClient(env);

  const intake = d.role==='learner' && d.intakeId
    ? await admin.from('intakes').select('id,start_date,program_version_id').eq('id',d.intakeId).maybeSingle()
    : null;
  if(d.role==='learner' && d.intakeId && !intake?.data)return c.json({error:'INVALID_INTAKE',message:'Đợt được chọn không tồn tại.'},400);
  const { data: existingAlias } = await admin
    .from('auth_login_aliases')
    .select('username')
    .eq('username', normalizedUsername)
    .maybeSingle();
  if (existingAlias) {
    return c.json({ error: 'DUPLICATE_USERNAME', message: 'Tên đăng nhập đã tồn tại trong hệ thống.' }, 409);
  }

  const { data: createdAuth, error: authErr } = await admin.auth.admin.createUser({
    email: technicalEmail,
    password: d.password,
    email_confirm: true,
    user_metadata: { code: d.code },
  });
  if (authErr || !createdAuth.user) {
    return c.json({ error: 'AUTH_CREATE_FAILED', message: authErr?.message || 'Không thể tạo tài khoản Auth.' }, 400);
  }

  const userId = createdAuth.user.id;
  const { error: profileErr } = await admin.from('profiles').insert({
    id: userId,
    code: d.code.trim().toUpperCase(),
    full_name: d.fullName.trim(),
    display_email: d.displayEmail ?? null,
    role: d.role,
    account_status: 'active',
    must_change_password: true,
    department: d.department.trim(),
  });

  if (profileErr) {
    await admin.auth.admin.deleteUser(userId);
    return c.json({ error: 'PROFILE_CREATE_FAILED', message: 'Mã nhân sự hoặc hồ sơ bị trùng.' }, 409);
  }

  const aliasInsert = await admin.from('auth_login_aliases').insert({
    username: normalizedUsername,
    user_id: userId,
    technical_email: technicalEmail,
    google_email: d.googleEmail ? d.googleEmail.toLowerCase() : null,
    google_approved: Boolean(d.googleApproved && d.googleEmail),
  });

  if(aliasInsert.error){
    const rollback=await admin.auth.admin.deleteUser(userId);if(rollback.error)throw new Error('Không hoàn tác được tài khoản tạo dở');
    return c.json({error:'ALIAS_CREATE_FAILED',message:'Không tạo được tên đăng nhập; tài khoản đã được hoàn tác.'},409);
  }
  if(intake?.data){
    const cohort=intake.data,baseDate=d.internshipStartDate ?? cohort.start_date;
    const membership=await admin.from('intake_memberships').insert({user_id:userId,intake_id:cohort.id,program_version_id:cohort.program_version_id,internship_start_date:d.internshipStartDate??baseDate,training_start_date:d.trainingStartDate??baseDate,roadmap_start_date:d.roadmapStartDate??baseDate,status:'Đang tham gia',is_current:true});
    if(membership.error){
      const rollback=await admin.auth.admin.deleteUser(userId);if(rollback.error)throw new Error('Không hoàn tác được hồ sơ tạo dở');
      return c.json({error:'MEMBERSHIP_CREATE_FAILED',message:'Không tạo được hồ sơ đợt; tài khoản đã được hoàn tác.'},400);
    }
  }

  await appendAuditLog(env, {
    actorId: actor.id,
    action: 'CREATE_USER',
    entityType: 'profile',
    entityId: userId,
    afterData: { code: d.code, username: normalizedUsername, role: d.role },
    reason: 'Quản trị viên tạo tài khoản mới',
  });

  return c.json({ ok: true, userId }, 201);
});

adminRoutes.patch('/users/:id/status', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const targetId = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    accountStatus: z.enum(['active', 'locked']),
    reason: z.string().trim().min(2),
  }).safeParse(body);

  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'Cần trạng thái và lý do hợp lệ.' }, 400);
  }
  if (targetId === actor.id && parsed.data.accountStatus === 'locked') {
    return c.json({ error: 'SELF_LOCK_BLOCKED', message: 'Không thể tự khóa tài khoản của chính mình.' }, 400);
  }

  const admin = createAdminClient(env);
  const { data: before } = await admin.from('profiles').select('account_status,archived_at').eq('id', targetId).single();
  if(!before)return c.json({error:'NOT_FOUND',message:'Không tìm thấy tài khoản.'},404);
  if(before.archived_at)return c.json({error:'ARCHIVED_ACCOUNT',message:'Tài khoản đã ẩn. Khôi phục tài khoản trước khi thay đổi trạng thái.'},400);
  const changed=await admin.from('profiles').update({ account_status: parsed.data.accountStatus, updated_at: new Date().toISOString() }).eq('id', targetId);
  if(changed.error)return c.json({error:'UPDATE_FAILED',message:'Không đổi được trạng thái.'},500);
  if(parsed.data.accountStatus==='locked'){const revoked=await admin.rpc('rpc_revoke_user_sessions',{p_user_id:targetId});if(revoked.error)return c.json({error:'REVOKE_FAILED',message:'Đã khóa tài khoản nhưng chưa thu hồi được phiên; vui lòng thử lại.'},503);}

  await appendAuditLog(env, {
    actorId: actor.id,
    action: 'TOGGLE_USER_LOCK',
    entityType: 'profile',
    entityId: targetId,
    beforeData: before,
    afterData: { account_status: parsed.data.accountStatus },
    reason: parsed.data.reason,
  });

  return c.json({ ok: true });
});

adminRoutes.post('/users/:id/archive', async c => {
  const env=c.get('env'),actor=c.get('user'),targetId=c.req.param('id')!;
  const parsed=z.object({reason:z.string().trim().min(3)}).safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Cần ghi lý do ẩn tài khoản.'},400);
  if(targetId===actor.id)return c.json({error:'SELF_ARCHIVE_BLOCKED',message:'Không thể tự ẩn tài khoản quản trị đang dùng.'},400);
  const admin=createAdminClient(env);
  const before=await admin.from('profiles').select('id,role,account_status,archived_at').eq('id',targetId).maybeSingle();
  if(!before.data)return c.json({error:'NOT_FOUND',message:'Không tìm thấy tài khoản.'},404);
  if(before.data.archived_at)return c.json({error:'ALREADY_ARCHIVED',message:'Tài khoản đã được ẩn.'},409);
  const now=new Date().toISOString();
  const changed=await admin.from('profiles').update({account_status:'locked',archived_at:now,updated_at:now}).eq('id',targetId).is('archived_at',null);
  if(changed.error)return c.json({error:'ARCHIVE_FAILED',message:changed.error.message},400);
  const revoked=await admin.rpc('rpc_revoke_user_sessions',{p_user_id:targetId});
  if(revoked.error)return c.json({error:'REVOKE_FAILED',message:'Đã khóa tài khoản nhưng chưa thu hồi được phiên; vui lòng thử lại.'},503);
  await appendAuditLog(env,{actorId:actor.id,action:'ARCHIVE_USER',entityType:'profile',entityId:targetId,beforeData:before.data,afterData:{account_status:'locked',archived_at:now},reason:parsed.data.reason});
  return c.json({ok:true});
});

adminRoutes.post('/users/:id/delete', async c => {
  const actor = c.get('user');
  const parsed = z.object({
    code: z.string().trim().min(1).max(64),
    reason: z.string().trim().min(3).max(500),
  }).safeParse(await c.req.json().catch(() => null));
  const id = z.uuid().safeParse(c.req.param('id'));
  if (!parsed.success || !id.success) {
    return c.json({error:'VALIDATION_ERROR', message:'Cần mã nhân sự và lý do từ 3 đến 500 ký tự.'}, 400);
  }
  const db = createUserClient(c.get('env'), actor.accessToken);
  const {data, error} = await db.rpc('rpc_delete_archived_user', {
    p_target: id.data, p_code: parsed.data.code, p_reason: parsed.data.reason,
  });
  if (error) return c.json({error:'DELETE_FAILED',message:'Chưa xác nhận được kết quả xóa. Hãy tải lại danh sách.'}, 503);
  switch (data) {
    case 'DELETED': return c.json({ok:true});
    case 'SELF': return c.json({error:data,message:'Không thể tự xóa tài khoản đang dùng.'}, 400);
    case 'MISSING': return c.json({error:data,message:'Tài khoản không còn tồn tại.'}, 404);
    case 'ACTIVE': return c.json({error:data,message:'Chỉ xóa được tài khoản đã ẩn và khóa.'}, 409);
    case 'CODE': return c.json({error:data,message:'Mã nhân sự không khớp.'}, 400);
    case 'SHARED': return c.json({error:data,message:'Tài khoản còn tệp, bài thảo luận hoặc lịch hẹn của mentor. Cần xử lý chúng trước khi xóa.'}, 409);
    case 'LINKED': return c.json({error:data,message:'Tài khoản còn liên kết với dữ liệu khác. Hệ thống đã giữ nguyên tài khoản và dữ liệu.'}, 409);
    default: return c.json({error:'DELETE_FAILED',message:'Không thể xóa tài khoản.'}, 400);
  }
});

adminRoutes.post('/users/:id/restore', async c => {
  const env=c.get('env'),actor=c.get('user'),targetId=c.req.param('id')!;
  const parsed=z.object({reason:z.string().trim().min(3)}).safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Cần ghi lý do khôi phục tài khoản.'},400);
  const admin=createAdminClient(env);
  const before=await admin.from('profiles').select('id,account_status,archived_at').eq('id',targetId).maybeSingle();
  if(!before.data?.archived_at)return c.json({error:'NOT_ARCHIVED',message:'Tài khoản chưa được ẩn.'},400);
  const changed=await admin.from('profiles').update({archived_at:null,updated_at:new Date().toISOString()}).eq('id',targetId);
  if(changed.error)return c.json({error:'RESTORE_FAILED',message:changed.error.message},400);
  await appendAuditLog(env,{actorId:actor.id,action:'RESTORE_USER',entityType:'profile',entityId:targetId,beforeData:before.data,afterData:{account_status:'locked',archived_at:null},reason:parsed.data.reason});
  return c.json({ok:true});
});

adminRoutes.post('/users/:id/role',async c=>{
 const parsed=z.object({role:z.enum(['learner','mentor','manager','admin']),reason:z.string().trim().min(3).max(1000)}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Cần vai trò và lý do thay đổi.'},400);
 const actor=c.get('user'),id=c.req.param('id')!;
 if(actor.id===id)return c.json({error:'SELF_ROLE_BLOCKED',message:'Không đổi vai trò tài khoản quản trị đang sử dụng.'},400);
 const db=createAdminClient(c.get('env')),before=await db.from('profiles').select('role,archived_at').eq('id',id).single();
 if(!before.data||before.data.archived_at)return c.json({error:'NOT_FOUND',message:'Tài khoản không tồn tại hoặc đã ẩn.'},404);
 const result=await db.from('profiles').update({role:parsed.data.role,updated_at:new Date().toISOString()}).eq('id',id);
 if(result.error)return c.json({error:'ROLE_FAILED',message:result.error.message},400);
 const revoked=await db.rpc('rpc_revoke_user_sessions',{p_user_id:id});
 if(revoked.error)return c.json({error:'REVOKE_FAILED',message:'Đã đổi vai trò; chưa thu hồi được phiên cũ, vui lòng thử lại.'},503);
 await appendAuditLog(c.get('env'),{actorId:actor.id,action:'CHANGE_USER_ROLE',entityType:'profile',entityId:id,beforeData:before.data,afterData:{role:parsed.data.role},reason:parsed.data.reason});
 return c.json({ok:true});
});

adminRoutes.post('/users/:id/reset-password', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const targetId = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({ newPassword: z.string().min(8).max(200), reason: z.string().trim().min(2), requirePasswordChange: z.boolean().default(true) }).safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'Mật khẩu mới cần tối thiểu 8 ký tự và có lý do.' }, 400);
  }

  const admin = createAdminClient(env);
  const { error } = await admin.auth.admin.updateUserById(targetId, { password: parsed.data.newPassword });
  if (error) {
    return c.json({ error: 'RESET_FAILED', message: error.message }, 400);
  }
  const profileUpdate = await admin.from('profiles').update({ must_change_password: parsed.data.requirePasswordChange }).eq('id', targetId);
  if(profileUpdate.error)return c.json({error:'RESET_POLICY_FAILED',message:'Đã đặt lại mật khẩu nhưng chưa lưu được yêu cầu đổi mật khẩu; vui lòng thử lại.'},503);
  const revoked=await admin.rpc('rpc_revoke_user_sessions',{p_user_id:targetId});
  if(revoked.error)return c.json({error:'REVOKE_FAILED',message:'Đã đặt lại mật khẩu nhưng chưa thu hồi được phiên cũ; vui lòng thử lại.'},503);

  await appendAuditLog(env, {
    actorId: actor.id,
    action: 'ADMIN_RESET_PASSWORD',
    entityType: 'profile',
    entityId: targetId,
    afterData: { must_change_password: parsed.data.requirePasswordChange },
    reason: parsed.data.reason,
  });

  return c.json({ ok: true });
});

adminRoutes.patch('/users/:id/google-link', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const targetId = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    googleEmail: z.string().email().nullable(),
    googleApproved: z.boolean(),
    reason: z.string().trim().min(2),
  }).safeParse(body);

  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'Email Google hoặc lý do không hợp lệ.' }, 400);
  }

  const admin = createAdminClient(env);
  const { data: before } = await admin
    .from('auth_login_aliases')
    .select('google_email, google_approved')
    .eq('user_id', targetId)
    .maybeSingle();
  if (!before) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy tài khoản.' }, 404);

  const normalizedEmail = parsed.data.googleEmail ? parsed.data.googleEmail.toLowerCase() : null;
  const emailChanged = before.google_email !== normalizedEmail;

  await admin
    .from('auth_login_aliases')
    .update({
      google_email: normalizedEmail,
      google_approved: parsed.data.googleApproved && Boolean(normalizedEmail),
      ...(emailChanged ? { google_sub: null } : {}),
    })
    .eq('user_id', targetId);

  await appendAuditLog(env, {
    actorId: actor.id,
    action: 'UPDATE_GOOGLE_ALLOWLIST',
    entityType: 'auth_login_alias',
    entityId: targetId,
    beforeData: before,
    afterData: { google_email: normalizedEmail, google_approved: parsed.data.googleApproved },
    reason: parsed.data.reason,
  });

  return c.json({ ok: true });
});

adminRoutes.post('/intakes/:intakeId/mentors', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const intakeId = c.req.param('intakeId')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    mentorId: z.string().uuid(),
    action: z.enum(['assign', 'revoke']),
    reason: z.string().trim().min(2),
  }).safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'Thông tin phân công mentor không hợp lệ.' }, 400);
  }

  const db=createUserClient(env,actor.accessToken);
  const changed=await db.rpc('rpc_set_intake_mentor',{p_intake:intakeId,p_mentor:parsed.data.mentorId,p_active:parsed.data.action==='assign',p_reason:parsed.data.reason});
  if(changed.error)return c.json({error:'MENTOR_ASSIGN_FAILED',message:changed.error.message},400);
  return c.json({ok:true});
});

adminRoutes.post('/intakes/:intakeId/managers',async c=>{
 const parsed=z.object({managerId:z.string().uuid(),isActive:z.boolean()}).safeParse(await c.req.json().catch(()=>null));
 const intake=z.string().uuid().safeParse(c.req.param('intakeId'));
 if(!parsed.success||!intake.success)return c.json({error:'VALIDATION_ERROR',message:'Cần đợt và tài khoản quản lý hợp lệ.'},400);
 const actor=c.get('user');const db=createUserClient(c.get('env'),actor.accessToken);
 const manager=await db.from('profiles').select('role,account_status').eq('id',parsed.data.managerId).maybeSingle();
 if(parsed.data.isActive && manager.data?.account_status!=='active')return c.json({error:'INACTIVE_MANAGER',message:'Tài khoản quản lý chưa hoạt động.'},400);
 if(manager.data?.role!=='manager')return c.json({error:'INVALID_ROLE',message:'Tài khoản chưa có vai trò quản lý tổng hợp.'},400);
 const result=await db.from('manager_scopes').upsert({intake_id:intake.data,manager_id:parsed.data.managerId,is_active:parsed.data.isActive,assigned_by:actor.id});
 if(result.error)return c.json({error:'ASSIGNMENT_FAILED',message:'Không lưu được phân công quản lý.'},400);
 await appendAuditLog(c.get('env'),{actorId:actor.id,action:parsed.data.isActive?'ASSIGN_MANAGER':'REVOKE_MANAGER',entityType:'intake',entityId:intake.data,afterData:{managerId:parsed.data.managerId},reason:'Cập nhật phạm vi báo cáo tổng hợp'});
 return c.json({ok:true});
});

adminRoutes.patch('/memberships/:id', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const id = c.req.param('id')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    expectedRevision: z.number().int().positive(),
    status: z.enum(['Đang tham gia', 'Tạm dừng', 'Hoàn thành', 'Rút khỏi đợt']).optional(),
    internshipStartDate: z.iso.date().optional(),
    trainingStartDate: z.iso.date().optional(),
    roadmapStartDate: z.iso.date().optional(),
    endDate: z.iso.date().optional().nullable(),
    privateNote: z.string().optional(),
    reason: z.string().trim().min(2),
  }).safeParse(body);

  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'Dữ liệu cập nhật thành viên không hợp lệ.' }, 400);
  }

  const db = createUserClient(env, actor.accessToken);
  const changed=await db.rpc('rpc_update_membership',{p_id:id,p_expected:parsed.data.expectedRevision,p_input:parsed.data});
  if(changed.error)return c.json({error:'UPDATE_FAILED',message:changed.error.message},changed.error.message.includes('CONFLICT_REVISION')?409:400);
  return c.json({membership:changed.data});
});

adminRoutes.post('/memberships/:id/transfer',async c=>{
 const parsed=z.object({expectedRevision:z.number().int().positive(),intakeId:z.string().uuid(),internshipStartDate:z.iso.date(),trainingStartDate:z.iso.date(),roadmapStartDate:z.iso.date(),endDate:z.iso.date().nullable().optional(),reason:z.string().trim().min(2)}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:'VALIDATION_ERROR',message:'Cần đợt mới, các mốc thời gian và lý do chuyển.'},400);
 const actor=c.get('user'),db=createUserClient(c.get('env'),actor.accessToken);
 const changed=await db.rpc('rpc_transfer_membership',{p_id:c.req.param('id'),p_expected:parsed.data.expectedRevision,p_intake:parsed.data.intakeId,p_input:parsed.data});
 if(changed.error)return c.json({error:'TRANSFER_FAILED',message:changed.error.message},changed.error.message.includes('CONFLICT_REVISION')?409:400);
 return c.json({membership:changed.data});
});

adminRoutes.post('/program-versions', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    programId: z.string().uuid().optional(),
    versionCode: z.string().trim().min(2).max(32),
    title: z.string().trim().min(3).max(160),
    effectiveFrom: z.iso.date(),
    status: z.enum(['Bản nháp', 'Đang áp dụng', 'Hiệu lực tương lai', 'Đã lưu trữ']),
    note: z.string().default(''),
    config: z.record(z.string(), z.unknown()).optional(),
  }).safeParse(body);

  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'Dữ liệu phiên bản chương trình không hợp lệ.' }, 400);
  }
  let configuration;try{configuration=parseProgramConfig(parsed.data.config);}catch(error){return c.json({error:'INVALID_PROGRAM',message:error instanceof z.ZodError?error.issues[0]?.message:'Cấu hình chương trình không hợp lệ.'},400);}

  const db = createUserClient(env, actor.accessToken);
  let programId = parsed.data.programId;
  if (!programId) {
    const { data: prog } = await db.from('programs').select('id').limit(1).maybeSingle();
    if (prog) {
      programId = prog.id;
    } else {
      const { data: createdProg, error: pErr } = await db
        .from('programs')
        .insert({ code: 'SSI-BRANCH-TRAIN', name: 'Chương trình Đào tạo & Thực tập Chi nhánh SSI', created_by: actor.id })
        .select('id')
        .single();
      if (pErr) return c.json({ error: 'PROGRAM_CREATE_FAILED', message: pErr.message }, 400);
      programId = createdProg.id;
    }
  }

  const { data: created, error } = await db
    .from('program_versions')
    .insert({
      program_id: programId,
      version_code: parsed.data.versionCode,
      title: parsed.data.title,
      effective_from: parsed.data.effectiveFrom,
      status: parsed.data.status,
      is_locked: parsed.data.status === 'Đang áp dụng',
      approved_by: parsed.data.status === 'Đang áp dụng' ? actor.id : null,
      approved_at: parsed.data.status === 'Đang áp dụng' ? new Date().toISOString() : null,
      created_by: actor.id,
      note: parsed.data.note,
      config: asJson(configuration),
    })
    .select()
    .single();

  if (error) {
    return c.json({ error: 'VERSION_CREATE_FAILED', message: error.message }, 400);
  }

  await appendAuditLog(env, {
    actorId: actor.id,
    action: 'CREATE_PROGRAM_VERSION',
    entityType: 'program_version',
    entityId: created.id,
    afterData: { versionCode: created.version_code, status: created.status },
    reason: parsed.data.note || 'Tạo phiên bản chương trình',
  });

  return c.json({ version: created }, 201);
});

// Save the changed defaults together so a rejected deadline cannot leave a new shift behind.
adminRoutes.put('/settings', async c => {
  const parsed = trainingSettingsSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({error:'VALIDATION_ERROR', message:'Kiểm tra ca chấm công và hạn nhật ký.'},400);
  const env = c.get('env'), actor = c.get('user');
  const db = createUserClient(env, actor.accessToken);
  const updated_at = new Date().toISOString();
  const rows = Object.entries(parsed.data).map(([key,value]) => ({
    key, value:asJson(value), updated_by:actor.id, updated_at,
  }));
  const {error} = await db.from('system_settings').upsert(rows,{onConflict:'key'});
  if (error) return c.json({error:'SETTINGS_UPDATE_FAILED',message:'Không lưu được cấu hình hệ thống.'},400);
  await Promise.all(rows.map(row => appendAuditLog(env, {
    actorId:actor.id, action:'UPDATE_SYSTEM_SETTING', entityType:'system_setting',
    entityId:row.key, afterData:row.value, reason:'Cập nhật cấu hình đào tạo',
  })));
  return c.json({ok:true});
});

adminRoutes.put('/settings/:key', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const key = c.req.param('key')!;
  const input = z.object({value:z.record(z.string(),z.unknown())}).safeParse(await c.req.json().catch(() => null));
  if (!input.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: 'Giá trị cấu hình phải là JSON hợp lệ.' }, 400);
  }
  const body=input.data;
  const settingSchema=key==='attendance_shift'?shiftSchema:key==='journal_deadline'?journalDeadlineSchema:null;
  if(!settingSchema)return c.json({error:'INVALID_SETTING',message:'Chỉ cập nhật ca làm và hạn nhật ký tại đây.'},400);
  const validated=settingSchema.safeParse(body.value);if(!validated.success)return c.json({error:'VALIDATION_ERROR',message:validated.error.issues[0]?.message??'Cấu hình không hợp lệ.'},400);

  const db = createUserClient(env, actor.accessToken);
  const { data, error } = await db
    .from('system_settings')
    .upsert({
      key,
      value: asJson(body.value),
      updated_by: actor.id,
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) return c.json({ error: 'SETTINGS_UPDATE_FAILED', message: error.message }, 400);

  await appendAuditLog(env, {
    actorId: actor.id,
    action: 'UPDATE_SYSTEM_SETTING',
    entityType: 'system_setting',
    entityId: key,
    afterData: body.value,
    reason: 'Cập nhật cấu hình hệ thống',
  });

  return c.json({ setting: data });
});

// Helper used internally when initializing checklist items for a course enrollment
export async function ensureLearnerCourseChecklistAndSessions(
  env: AppHonoEnv['Variables']['env'],
  params: { courseId: string; intakeId: string; userId: string; membershipId: string | null }
) {
  if (!params.membershipId) return;
  const admin = createAdminClient(env);
  const { count } = await admin
    .from('checklist_items')
    .select('id', { count: 'exact', head: true })
    .eq('membership_id', params.membershipId);

  if ((count ?? 0) === 0) {
    const rows = TEMPLATE_CHECKLIST_ITEMS.map((item) => ({
      membership_id: params.membershipId!,
      course_id: params.courseId,
      learner_id: params.userId,
      item_order: item.order,
      title: item.title,
      phase_label: item.phaseLabel,
      due_week_label: item.dueWeekLabel,
      status: 'Nháp',
    }));
    await admin.from('checklist_items').insert(rows);
  }
}
