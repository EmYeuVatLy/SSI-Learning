import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth, requireConfiguredBackend, verifyOriginAndCsrf, type AppHonoEnv } from '../middleware/auth.ts';
import { createAdminClient, createUserClient } from '../supabase.ts';
import { materialModes } from '../../shared/material-access.ts';

export const fileRoutes = new Hono<AppHonoEnv>();

fileRoutes.use('*', requireConfiguredBackend, verifyOriginAndCsrf, requireAuth);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
  'image/png',
  'image/jpeg',
]);

const MAX_BYTES = 15 * 1024 * 1024; // 15 MB

const uploadIntentSchema = z.object({
  originalName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim(),
  sizeBytes: z.number().int().positive().max(MAX_BYTES, 'Dung lượng tệp vượt quá 15 MB.'),
  entityType: z.enum([
    'material',
    'assignment_prompt',
    'assignment_submission',
    'checklist_evidence',
    'supplemental_evidence',
    'journal_evidence',
    'task_evidence',
    'roadmap_evidence',
    'discussion',
  ]),
  entityId: z.string().uuid(),
  courseId: z.string().uuid().optional().nullable(),
  materialAccess: z.enum(materialModes).default('download'),
});

fileRoutes.post('/upload-url', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = uploadIntentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Tệp không hợp lệ.' }, 400);
  }
  const forumMedia=parsed.data.entityType==='discussion'&&['audio/mpeg','audio/mp4','audio/wav','audio/webm','audio/ogg','audio/x-m4a','video/mp4','video/webm','video/quicktime'].includes(parsed.data.mimeType);
  if (!forumMedia && parsed.data.entityType !== 'roadmap_evidence' && !ALLOWED_MIME_TYPES.has(parsed.data.mimeType)) {
    return c.json({ error: 'INVALID_MIME', message: parsed.data.entityType==='discussion'?'Định dạng không được hỗ trợ. Chọn tài liệu, PNG, JPG, MP3, M4A, WAV, WebM, MP4 hoặc MOV.':'Định dạng tệp không được phép (chỉ nhận PDF, Word, Excel, TXT, CSV, PNG, JPG).' }, 400);
  }

  if (parsed.data.materialAccess !== 'download' && parsed.data.entityType !== 'material') {
    return c.json({error:'INVALID_ACCESS',message:'Quyền này chỉ áp dụng cho học liệu.'},400);
  }
  if (parsed.data.materialAccess === 'view' && parsed.data.mimeType === 'application/msword') {
    return c.json({error:'INVALID_ACCESS',message:'Hãy chuyển tệp DOC sang PDF hoặc DOCX để chỉ cho xem.'},400);
  }
  const safeName = parsed.data.originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${actor.id}/${parsed.data.entityType}/${crypto.randomUUID()}-${safeName}`;
  const admin = createAdminClient(env);
  const db = createUserClient(env, actor.accessToken);
  const permission = await db.rpc('app_can_upload_file', {p_type: parsed.data.entityType, p_entity: parsed.data.entityId, p_course: parsed.data.courseId ?? null});
  if (permission.error || !permission.data) return c.json({error:'FILE_SCOPE_DENIED',message:'Bạn không có quyền tải tệp cho đối tượng này.'},403);

  const { data: signed, error: signErr } = await admin.storage
    .from('ssi-private-files')
    .createSignedUploadUrl(storagePath);

  if (signErr || !signed) {
    return c.json({ error: 'SIGN_UPLOAD_FAILED', message: signErr?.message || 'Không tạo được URL tải tệp lên.' }, 500);
  }

  const { data: fileRecord, error: dbErr } = await db
    .from('file_objects')
    .insert({
      bucket_name: 'ssi-private-files',
      storage_path: storagePath,
      original_name: parsed.data.originalName,
      mime_type: parsed.data.mimeType,
      size_bytes: parsed.data.sizeBytes,
      entity_type: parsed.data.entityType,
      entity_id: parsed.data.entityId,
      course_id: parsed.data.courseId ?? null,
      owner_id: actor.id,
      material_access: parsed.data.materialAccess,
    })
    .select()
    .single();

  if (dbErr) {
    return c.json({ error: 'FILE_METADATA_FAILED', message: dbErr.message }, 400);
  }

  return c.json({
    file: fileRecord,
    signedUrl: signed.signedUrl,
    token: signed.token,
  });
});

fileRoutes.post('/:fileId/complete', async c => {
  const actor=c.get('user'), env=c.get('env');
  const db=createUserClient(env,actor.accessToken);
  const {data:file,error}=await db.from('file_objects').select('*').eq('id',c.req.param('fileId')).eq('owner_id',actor.id).maybeSingle();
  if(error || !file)return c.json({error:'FILE_ACCESS_DENIED',message:'Không tìm thấy tệp tải lên của bạn.'},403);
  const admin=createAdminClient(env);
  const info=await admin.storage.from(file.bucket_name).info(file.storage_path);
  if(info.error || !info.data)return c.json({error:'UPLOAD_INCOMPLETE',message:'Tệp chưa có trong kho lưu trữ.'},409);
  if(Number(info.data.size)!==Number(file.size_bytes) || info.data.contentType!==file.mime_type){
    await admin.storage.from(file.bucket_name).remove([file.storage_path]);
    return c.json({error:'FILE_METADATA_MISMATCH',message:'Dung lượng hoặc định dạng thực tế không khớp thông tin tải lên.'},400);
  }
  const done=await admin.from('file_objects').update({uploaded_at:new Date().toISOString()}).eq('id',file.id);
  if(done.error)throw new Error(done.error.message);
  return c.json({ok:true});
});

fileRoutes.patch('/material-access', async c => {
  const parsed = z.object({
    access: z.enum(materialModes),
    files: z.array(z.object({id:z.string().uuid(), expected:z.enum(materialModes)}).strict()).min(1),
  }).strict().safeParse(await c.req.json().catch(() => null));
  if (!parsed.success || new Set(parsed.data.files.map(f => f.id)).size !== parsed.data.files.length) {
    return c.json({error:'VALIDATION_ERROR',message:'Danh sách tài liệu không hợp lệ.'},400);
  }
  const db = createUserClient(c.get('env'),c.get('user').accessToken);
  const {data,error} = await db.rpc('rpc_set_material_access_bulk',{
    p_files:parsed.data.files, p_access:parsed.data.access,
  });
  if (error) return c.json({error:'ACCESS_UPDATE_FAILED',message:error.message},
    error.code==='42501' ? 403 : error.code==='40001' ? 409 : 400);
  return c.json({changed:data});
});

fileRoutes.patch('/:fileId/access', async c => {
  const parsed = z.object({access:z.enum(materialModes), expected:z.enum(materialModes)}).strict()
    .safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({error:'VALIDATION_ERROR',message:'Quyền tệp không hợp lệ.'},400);
  const db = createUserClient(c.get('env'),c.get('user').accessToken);
  const {error} = await db.rpc('rpc_set_material_access',{
    p_file:c.req.param('fileId'), p_access:parsed.data.access, p_expected:parsed.data.expected,
  });
  if (error) return c.json({error:'ACCESS_UPDATE_FAILED',message:error.message},
    error.code==='42501' ? 403 : error.code==='40001' ? 409 : 400);
  return c.json({ok:true});
});

fileRoutes.get('/:fileId/preview', async c => {
  c.header('Cache-Control','private, no-store');
  const page = Number(c.req.query('page') ?? '1');
  if (!Number.isSafeInteger(page) || page<1) return c.json({error:'INVALID_PAGE',message:'Trang không hợp lệ.'},400);
  const db = createUserClient(c.get('env'),c.get('user').accessToken);
  // RLS checks the current enrollment, publication and visibility on each page.
  const {data:file} = await db.from('file_objects').select('storage_path, mime_type, size_bytes')
    .eq('id',c.req.param('fileId')).eq('bucket_name','ssi-private-files').eq('entity_type','material')
    .not('uploaded_at','is',null).maybeSingle();
  if (!file) return c.json({error:'FILE_ACCESS_DENIED',message:'Bạn không có quyền xem tệp này.'},403);
  const {data:blob} = await createAdminClient(c.get('env')).storage.from('ssi-private-files').download(file.storage_path);
  if (!blob || blob.size > MAX_BYTES || blob.size !== Number(file.size_bytes)) {
    return c.json({error:'PREVIEW_UNAVAILABLE',message:'Không đọc được tệp học liệu.'},422);
  }
  try {
    const {renderMaterial} = await import('../material-preview.ts');
    return c.json(await renderMaterial(Buffer.from(await blob.arrayBuffer()),file.mime_type,page));
  } catch {
    return c.json({error:'PREVIEW_UNAVAILABLE',message:'Không thể hiển thị trang này. Hãy liên hệ người đăng để nhận bản PDF.'},422);
  }
});

fileRoutes.get('/:fileId/download-url', async (c) => {
  const env = c.get('env');
  const actor = c.get('user');
  const fileId = c.req.param('fileId')!;

  // Query via RLS-bound user client so unauthorized learners/managers/non-assigned mentors are blocked!
  const db = createUserClient(env, actor.accessToken);
  const { data: fileObj, error } = await db
    .from('file_objects')
    .select('*')
    .eq('id', fileId)
    .maybeSingle();

  if (error || !fileObj) {
    return c.json({ error: 'FILE_ACCESS_DENIED', message: 'Không tìm thấy tệp hoặc bạn không có quyền tải tệp này.' }, 403);
  }
  if(!fileObj.uploaded_at)return c.json({error:'UPLOAD_INCOMPLETE',message:'Tệp chưa tải lên hoàn chỉnh.'},409);
  if (fileObj.entity_type==='material' && fileObj.material_access!=='download') {
    const review = fileObj.course_id && await db.rpc('app_can_review_course',{target_course_id:fileObj.course_id});
    if (!review || !review.data) return c.json({error:'VIEW_ONLY',message:'Học liệu chỉ cho phép xem. Hãy mở khóa học trên web để xem tài liệu.'},403);
  }

  const admin = createAdminClient(env);
  const { data: signed, error: signErr } = await admin.storage
    .from(fileObj.bucket_name)
    .createSignedUrl(fileObj.storage_path, fileObj.entity_type==='material' ? 60 : 60 * 5, { download: fileObj.original_name });

  if (signErr || !signed) {
    return c.json({ error: 'SIGN_DOWNLOAD_FAILED', message: 'Không tạo được liên kết tải tệp.' }, 500);
  }

  return c.json({
    downloadUrl: signed.signedUrl,
    originalName: fileObj.original_name,
    mimeType: fileObj.mime_type,
  });
});
