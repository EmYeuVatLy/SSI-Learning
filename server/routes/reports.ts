import type {ReportSummary} from '../../shared/reports.ts';
import { Hono } from 'hono';
import { z } from 'zod';
import { buildSafeCsv } from '../../shared/csv.ts';
import { requireAuth, requireConfiguredBackend, requireRoles, verifyOriginAndCsrf, type AppHonoEnv } from '../middleware/auth.ts';
import { appendAuditLog, createAdminClient, createUserClient } from '../supabase.ts';

export const reportRoutes = new Hono<AppHonoEnv>();

reportRoutes.use('*', requireConfiguredBackend, verifyOriginAndCsrf, requireAuth);

const reportFilterSchema=z.object({intakeId:z.string().uuid().optional(),from:z.iso.date().optional(),to:z.iso.date().optional(),asOf:z.iso.datetime({offset:true}).optional()});
function reportInput(c:{req:{query:(name:string)=>string|undefined}}){return reportFilterSchema.safeParse({intakeId:c.req.query('intakeId'),from:c.req.query('from'),to:c.req.query('to'),asOf:c.req.query('asOf')});}
reportRoutes.get('/summary',requireRoles('admin','mentor','manager'),async c=>{
 const parsed=reportInput(c);if(!parsed.success)return c.json({error:'INVALID_FILTER',message:'Bộ lọc đợt/ngày không hợp lệ.'},400);
 const x=parsed.data;const db=createUserClient(c.get('env'),c.get('user').accessToken);
 const result=await db.rpc('rpc_report_summary',{p_intake_id:x.intakeId??null,p_from:x.from??null,p_to:x.to??null,p_as_of:x.asOf??null});
 if(result.error)return c.json({error:'REPORT_FAILED',message:result.error.message},400);
 return c.json(result.data as unknown as ReportSummary);
});
reportRoutes.get('/export.csv',requireRoles('admin','mentor','manager'),async c=>{
 const parsed=reportInput(c);if(!parsed.success)return c.json({error:'INVALID_FILTER',message:'Bộ lọc đợt/ngày không hợp lệ.'},400);
 const x=parsed.data;const db=createUserClient(c.get('env'),c.get('user').accessToken);
 const result=await db.rpc('rpc_report_summary',{p_intake_id:x.intakeId??null,p_from:x.from??null,p_to:x.to??null,p_as_of:x.asOf??null});
 if(result.error)return c.json({error:'REPORT_FAILED',message:result.error.message},400);
 const report=result.data as unknown as ReportSummary;
 const csv=buildSafeCsv(['Mã đợt','Tên đợt','Trạng thái','Đang tham gia','Tổng học viên','Công đúng giờ','Công đi trễ','KPI công bố TB','Thời điểm báo cáo','Giới hạn dữ liệu'],report.summaryRows.map(r=>[r.intakeCode,r.intakeName,r.intakeStatus,r.activeLearners,r.totalLearners,r.attendanceConfirmedOnTime,r.attendanceConfirmedLate,r.avgPublishedKpiPercent,report.asOf,report.limitations]));
 return c.text(csv,200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="ssi-bao-cao-tong-hop.csv"'});
});

reportRoutes.post('/notifications/:id/:status{read|unread}', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const id = c.req.param('id')!;
  const db = createUserClient(env, actor.accessToken);
  const readAt = c.req.param('status') === 'read' ? new Date().toISOString() : null;
  const { error } = await db.from('notifications').update({ read_at: readAt }).eq('id', id).eq('recipient_id', actor.id);
  if (error) return c.json({ error: 'NOTIFICATION_UPDATE_FAILED', message: 'Không thể cập nhật thông báo.' }, 400);
  return c.json({ ok: true });
});

reportRoutes.post('/notifications/mark-all-read', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const db = createUserClient(env, actor.accessToken);
  const { error } = await db
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('recipient_id', actor.id)
    .is('read_at', null);
  if (error) return c.json({ error: 'NOTIFICATION_UPDATE_FAILED', message: 'Không thể cập nhật thông báo.' }, 400);
  return c.json({ ok: true });
});

reportRoutes.post('/discussions', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    courseId: z.string().uuid(),
    title: z.string().trim().min(3).max(160),
    body: z.string().trim().min(2).max(4000),
    attachmentId:z.string().uuid().optional(),
  }).safeParse(body);
  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Nội dung thảo luận chưa đầy đủ.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const {data:thread,error}=await db.rpc('rpc_post_discussion',{
    p_course:parsed.data.courseId,p_title:parsed.data.title,p_body:parsed.data.body,p_file:parsed.data.attachmentId??null
  });
  if(error)return c.json({error:'THREAD_FAILED',message:'Không thể đăng bài. Kiểm tra quyền khóa học và tệp đính kèm.'},400);
  return c.json({ thread }, 201);
});

reportRoutes.post('/discussions/:threadId/reply', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const threadId = c.req.param('threadId')!;
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({ body: z.string().trim().min(1).max(4000),parentId:z.string().uuid().optional(),title:z.string().trim().min(1).max(160).optional(),attachmentId:z.string().uuid().optional() }).safeParse(body);
  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Cần nhập nội dung phản hồi.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const { data, error } = await db
    .from('discussion_posts')
    .insert({ thread_id: threadId, author_id: actor.id, body: parsed.data.body, parent_id:parsed.data.parentId,reply_title:parsed.data.title,attachment_id:parsed.data.attachmentId })
    .select()
    .single();

  if (error) return c.json({ error: 'REPLY_FAILED', message: 'Kiểm tra lại bài gốc, quyền phản hồi và tệp đính kèm.' }, 400);
  return c.json({ post: data }, 201);
});

reportRoutes.post('/support-tickets', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = z.object({
    category: z.string().trim().min(2).max(80),
    subject: z.string().trim().min(3).max(160),
    message: z.string().trim().min(5).max(3000),
  }).safeParse(body);

  if (!parsed.success) return c.json({ error: 'VALIDATION_ERROR', message: 'Vui lòng nhập tiêu đề và mô tả hỗ trợ.' }, 400);

  const db = createUserClient(env, actor.accessToken);
  const { data, error } = await db
    .from('support_tickets')
    .insert({
      user_id: actor.id,
      category: parsed.data.category,
      subject: parsed.data.subject,
      message: parsed.data.message,
      status: 'Đã tiếp nhận',
    })
    .select()
    .single();

  if (error) return c.json({ error: 'TICKET_FAILED', message: error.message }, 400);
  return c.json({ ticket: data }, 201);
});

reportRoutes.post('/run-reminders', requireRoles('admin', 'mentor'), async (c) => {
  const env = c.get('env');
  const db = createUserClient(env, c.get('user').accessToken);
  const {data, error} = await db.rpc('rpc_send_due_reminders');
  if (error) return c.json({error: 'REMINDERS_FAILED', message: error.message},400);
  await appendAuditLog(env, {
    actorId:c.get('user').id, action:'SEND_DUE_REMINDERS', entityType:'notifications', entityId:'due',
    afterData:{remindersCreated:data ?? 0}, reason:'Gửi '+(data ?? 0)+' nhắc hạn mới',
  });
  return c.json({ ok: true, remindersCreated: data ?? 0 });
});

reportRoutes.post('/discussions/:threadId/star',async c=>{
 const value=z.object({starred:z.boolean()}).safeParse(await c.req.json().catch(()=>null));
 if(!value.success)return c.json({error:'INVALID_STAR'},400);
 const db=createUserClient(c.get('env'),c.get('user').accessToken);
 const row={user_id:c.get('user').id,thread_id:c.req.param('threadId')!};
 const result=value.data.starred?await db.from('discussion_stars').upsert(row,{ignoreDuplicates:true}):await db.from('discussion_stars').delete().match(row);
 if(result.error)return c.json({error:'STAR_FAILED',message:'Không thể đổi đánh dấu chủ đề.'},400);
 return c.json({ok:true});
});

reportRoutes.post('/inbox/state',async c=>{
 const parsed=z.object({kind:z.enum(['notification','journal','checklist','mentoring_task','makeup']),id:z.string().uuid(),state:z.enum(['active','archive','trash'])}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success)return c.json({error:'INVALID_INBOX_STATE'},400);
 const db=createUserClient(c.get('env'),c.get('user').accessToken);
 const r=await db.rpc('rpc_set_inbox',{p_kind:parsed.data.kind,p_id:parsed.data.id,p_state:parsed.data.state});
 if(r.error)return c.json({error:'INBOX_FAILED',message:r.error.message},400);
 return c.json({ok:true});
});

function supportWorkflowError(message:string) {
  const status=message.includes('CONFLICT_REVISION')?409:message.includes('FORBIDDEN')?403:message.includes('NOT_FOUND')?404:400;
  return {status:status as 400|403|404|409,body:{error:status===409?'CONFLICT_REVISION':'SUPPORT_WORKFLOW_FAILED',message:status===409?'Yêu cầu đã thay đổi. Hãy tải lại trước khi phản hồi.':status===404?'Không tìm thấy yêu cầu.':status===403?'Bạn không có quyền thao tác.':'Kiểm tra trạng thái và nội dung phản hồi.'}};
}
reportRoutes.get('/support-tickets/:id',requireRoles('admin','learner'),async c=>{
  const id=z.string().uuid().safeParse(c.req.param('id'));
  if(!id.success)return c.json({error:'VALIDATION_ERROR',message:'Mã yêu cầu không hợp lệ.'},400);
  const r=await createUserClient(c.get('env'),c.get('user').accessToken).rpc('rpc_get_support_ticket',{p_id:id.data});
  if(r.error){const e=supportWorkflowError(r.error.message);return c.json(e.body,e.status);}
  return c.json(r.data);
});
reportRoutes.post('/support-tickets/:id/transition',requireRoles('admin'),async c=>{
  const id=z.string().uuid().safeParse(c.req.param('id'));
  const v=z.object({expectedRevision:z.number().int().positive(),status:z.enum(['Đang xử lý','Đã đóng']),message:z.string().trim().min(3).max(3000)}).safeParse(await c.req.json().catch(()=>null));
  if(!id.success||!v.success)return c.json({error:'VALIDATION_ERROR',message:'Cần trạng thái và nội dung phản hồi hợp lệ.'},400);
  const r=await createUserClient(c.get('env'),c.get('user').accessToken).rpc('rpc_transition_support_ticket',{p_id:id.data,p_expected:v.data.expectedRevision,p_status:v.data.status,p_message:v.data.message});
  if(r.error){const e=supportWorkflowError(r.error.message);return c.json(e.body,e.status);}
  return c.json({ticket:r.data});
});
