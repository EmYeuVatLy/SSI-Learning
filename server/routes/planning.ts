import { Hono } from "hono";
import { z } from "zod";
import {
  requireAuth,
  requireConfiguredBackend,
  verifyOriginAndCsrf,
  requireRoles,
  type AppHonoEnv,
} from "../middleware/auth.ts";
import { createUserClient, appendAuditLog } from "../supabase.ts";

export const planningRoutes = new Hono<AppHonoEnv>();
planningRoutes.use(
  "*",
  requireConfiguredBackend,
  verifyOriginAndCsrf,
  requireAuth,
);
const phase = z.object({
  id: z.string().min(1).max(100),
  weekLabel: z.string().trim().min(1).max(100),
  title: z.string().trim().min(2).max(160),
  targetOutcome: z.string().max(5000),
  status: z.enum(["Hoàn thành", "Đang thực hiện", "Sắp tới"]),
});
planningRoutes.put("/courses/:id/roadmap", requireRoles("admin"), async (c) => {
  const parsed = z
    .object({ phases: z.array(phase).min(1).max(50) })
    .safeParse(await c.req.json().catch(() => null));
  if (
    !parsed.success ||
    new Set(parsed.data.phases.map((p) => p.id)).size !==
      parsed.data.phases.length
  )
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Lộ trình cần các giai đoạn hợp lệ, mã không trùng.",
      },
      400,
    );
  const db = createUserClient(c.get("env"), c.get("user").accessToken),
    id = c.req.param("id")!;
  const existing = await db
    .from("roadmap_submissions")
    .select("phase_id")
    .eq("course_id", id);
  if (
    (existing.data || []).some(
      (s) => !parsed.data.phases.some((p) => p.id === s.phase_id),
    )
  )
    return c.json(
      {
        error: "HAS_SUBMISSIONS",
        message: "Giai đoạn có bài nộp cần được giữ để đối chiếu.",
      },
      409,
    );
  const result = await db
    .from("courses")
    .update({
      roadmap: parsed.data.phases,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("id")
    .single();
  if (result.error)
    return c.json(
      { error: "ROADMAP_FAILED", message: result.error.message },
      400,
    );
  await appendAuditLog(c.get("env"), {
    actorId: c.get("user").id,
    action: "UPDATE_COURSE_ROADMAP",
    entityType: "course",
    entityId: id,
    afterData: parsed.data.phases,
    reason: "Chỉnh lộ trình trực tiếp trong khóa",
  });
  return c.json({ ok: true });
});
planningRoutes.post(
  "/courses/:id/roadmap-submissions",
  requireRoles("learner"),
  async (c) => {
    const parsed = z
      .object({
        phaseId: z.string().min(1).max(100),
        content: z.string().max(50000).default(""),
        attachments: z
          .array(
            z.object({ fileId: z.string().uuid(), name: z.string().max(200) }),
          )
          .max(10)
          .default([]),
      })
      .safeParse(await c.req.json().catch(() => null));
    if (
      !parsed.success ||
      (!parsed.data.content.trim() && !parsed.data.attachments.length)
    )
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Nhập nội dung hoặc tải tệp bài nộp.",
        },
        400,
      );
    const actor = c.get("user"),
      db = createUserClient(c.get("env"), actor.accessToken),
      courseId = c.req.param("id")!;
    const before = await db
      .from("roadmap_submissions")
      .select("id")
      .eq("course_id", courseId)
      .eq("phase_id", parsed.data.phaseId)
      .eq("learner_id", actor.id)
      .maybeSingle();
    const values = {
      course_id: courseId,
      phase_id: parsed.data.phaseId,
      learner_id: actor.id,
      content: parsed.data.content,
      attachments: parsed.data.attachments,
      status: "Đã nộp",
      feedback: "",
      reviewed_by: null,
    };
    const result = before.data
      ? await db
          .from("roadmap_submissions")
          .update(values)
          .eq("id", before.data.id)
          .select()
          .single()
      : await db.from("roadmap_submissions").insert(values).select().single();
    if (result.error)
      return c.json(
        { error: "SUBMISSION_FAILED", message: result.error.message },
        400,
      );
    return c.json({ submission: result.data }, 201);
  },
);
planningRoutes.post(
  "/roadmap-submissions/:id/review",
  requireRoles("admin", "mentor"),
  async (c) => {
    const parsed = z
      .object({
        status: z.enum(["Đã duyệt", "Yêu cầu sửa"]),
        feedback: z.string().trim().min(2).max(5000),
      })
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        { error: "VALIDATION_ERROR", message: "Cần trạng thái và nhận xét." },
        400,
      );
    const db = createUserClient(c.get("env"), c.get("user").accessToken);
    const result = await db
      .from("roadmap_submissions")
      .update(parsed.data)
      .eq("id", c.req.param("id")!)
      .select()
      .single();
    if (result.error)
      return c.json(
        { error: "REVIEW_FAILED", message: result.error.message },
        400,
      );
    return c.json({ submission: result.data });
  },
);
const calendar = z.object({
  courseId: z.string().uuid().nullable(),
  visibility: z.enum(["course", "personal"]),
  kind: z.enum(["Lịch học", "Hoạt động", "Ghi chú"]),
  title: z.string().trim().min(2).max(160),
  content: z.string().max(10000).default(""),
  startsAt: z.iso.datetime({ offset: true }).nullable(),
  pinned:z.boolean().default(false),
  completed:z.boolean().default(false),
  category:z.enum(["Ghi chú","Lịch học","Bài tập","Lịch thi"]).default("Ghi chú"),
  remindMinutes:z.number().int().refine(n=>[5,15,30,60].includes(n)).nullable().optional(),
  location: z.string().max(500).default(""),
}).refine(p=>p.visibility==="personal"||!!p.startsAt);
for(const method of ["POST","PATCH"] as const){
planningRoutes.on(method,method==="POST"?"/calendar-entries":"/calendar-entries/:id", async (c) => {
  const parsed = calendar.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success)
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Cần tên sự kiện, ngày giờ và phạm vi hợp lệ.",
      },
      400,
    );
  const p = parsed.data,
    db = createUserClient(c.get("env"), c.get("user").accessToken);
  const own=p.visibility==="personal";
  const row={
      owner_id:c.get("user").id, course_id:p.courseId,visibility:p.visibility,kind:p.kind,
      title:p.title,content:p.content,scheduled:!!p.startsAt,starts_at:p.startsAt??new Date().toISOString(),
      location:p.startsAt?p.location:"",pinned:own&&p.pinned,completed:own&&p.completed,
      category:p.category,remind_minutes:own&&p.startsAt?p.remindMinutes??null:null
  };
  if(method==="PATCH"&&!own)return c.json({error:'PRIVATE_ONLY'},403);
  const table=db.from("calendar_entries");
  const op=method==="POST"?table.insert(row):table.update(row).eq("id",c.req.param("id")!).eq("owner_id",row.owner_id).eq("visibility","personal");
  const result=await op.select().single();
  if (result.error)
    return c.json(
      { error: "CALENDAR_FAILED", message: result.error.message },
      400,
    );
  return c.json({ entry: result.data }, method==="POST"?201:200);
});
}
planningRoutes.delete("/calendar-entries/:id", async (c) => {
  const db = createUserClient(c.get("env"), c.get("user").accessToken);
  const result = await db
    .from("calendar_entries")
    .delete()
    .eq("id", c.req.param("id")!)
    .select("id")
    .single();
  if (result.error)
    return c.json(
      { error: "DELETE_FAILED", message: "Không có quyền xóa sự kiện này." },
      403,
    );
  return c.json({ ok: true });
});

planningRoutes.post('/calendar-holidays',requireRoles('admin'),async c=>{
 const parsed=z.object({title:z.string().trim().min(2).max(160),startsOn:z.iso.date(),endsOn:z.iso.date(),note:z.string().max(5000).default('')}).safeParse(await c.req.json().catch(()=>null));
 if(!parsed.success||parsed.data.endsOn<parsed.data.startsOn)return c.json({error:'VALIDATION_ERROR',message:'Cần tên ngày nghỉ và khoảng ngày hợp lệ.'},400);
 const p=parsed.data,db=createUserClient(c.get('env'),c.get('user').accessToken);
 const result=await db.from('calendar_holidays').insert({title:p.title,starts_on:p.startsOn,ends_on:p.endsOn,note:p.note,created_by:c.get('user').id}).select().single();
 if(result.error)return c.json({error:'HOLIDAY_FAILED',message:result.error.message},400);
 return c.json({holiday:result.data},201);
});
planningRoutes.delete('/calendar-holidays/:id',requireRoles('admin'),async c=>{
 const db=createUserClient(c.get('env'),c.get('user').accessToken),result=await db.from('calendar_holidays').delete().eq('id',c.req.param('id')!).select('id').single();
 if(result.error)return c.json({error:'DELETE_FAILED',message:result.error.message},400);
 return c.json({ok:true});
});
