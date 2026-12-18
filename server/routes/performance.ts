import {Hono}from'hono';import{z}from'zod';
import{requireConfiguredBackend,requireAuth,requireRoles,verifyOriginAndCsrf,type AppHonoEnv}from'../middleware/auth.ts';
import{createUserClient}from'../supabase.ts';
import{PERFORMANCE_STATUSES,validatePeriod}from'../../shared/performance.ts';
const schema=z.object({from:z.iso.date(),to:z.iso.date(),intakeId:z.uuid().optional(),courseId:z.uuid().optional(),mentorId:z.uuid().optional(),learnerId:z.uuid().optional(),status:z.enum(PERFORMANCE_STATUSES).optional(),page:z.coerce.number().int().min(1).max(100000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(20)}).refine(x=>validatePeriod(x.from,x.to));
export const performanceRoutes=new Hono<AppHonoEnv>();
performanceRoutes.use('*',requireConfiguredBackend,verifyOriginAndCsrf,requireAuth,requireRoles('admin','mentor','learner'));
performanceRoutes.get('/',async c=>{
 const parsed=schema.safeParse(c.req.query());if(!parsed.success)return c.json({error:'INVALID_FILTER',message:'Chọn khoảng ngày hợp lệ không quá 366 ngày.'},400);
 const f=parsed.data,db=createUserClient(c.get('env'),c.get('user').accessToken);
 const result=await db.rpc('rpc_performance_dashboard',{p_from:f.from,p_to:f.to,p_intake:f.intakeId??null,p_course:f.courseId??null,p_mentor:f.mentorId??null,p_learner:f.learnerId??null,p_status:f.status??null,p_page:f.page,p_size:f.pageSize});
 if(result.error)return c.json({error:'PERFORMANCE_UNAVAILABLE',message:result.error.message.startsWith('FORBIDDEN')?'Bạn không có quyền xem phạm vi này.':'Chưa đọc được dashboard. Hãy thử lại.'},result.error.message.startsWith('FORBIDDEN')?403:503);
 return c.json(result.data);
});
