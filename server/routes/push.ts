import {androidOptions,fcmRegistration,sendFcm} from '../fcm.ts';
import {Hono} from 'hono';
import {decodeJwt} from 'jose';
import {z} from 'zod';
import {requireAuth,requireConfiguredBackend,verifyOriginAndCsrf,type AppHonoEnv} from '../middleware/auth.ts';
import {createAdminClient} from '../supabase.ts';
import type {AppEnvBindings} from '../env.ts';
import type {Json} from '../database.types.ts';

export const pushRoutes=new Hono<AppHonoEnv>();
pushRoutes.use('*',requireConfiguredBackend);

export function trustedEndpoint(value:string) {
  try {
    const u=new URL(value);
    if (u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.search||value!==u.href) return false;
    if(u.hostname==='fcm.googleapis.com') return /^\/(fcm\/send|wp)\/[\w:.-]+$/.test(u.pathname);
    if(u.hostname==='web.push.apple.com'||u.hostname==='updates.push.services.mozilla.com')
      return u.pathname.length>1 && /^\/[\w/.:=%-]+$/.test(u.pathname);
  } catch {return false;}
  return false;
}
const endpoint=z.string().max(2048).refine(trustedEndpoint);
const subscription=z.object({
  endpoint,
  keys:z.object({p256dh:z.string().regex(/^B[A-Za-z0-9_-]{86}$/),auth:z.string().regex(/^[A-Za-z0-9_-]{22}$/)}),
});
const ticket=z.object({ticket:z.uuid()}).strict();
type Target=z.infer<typeof subscription>&{android:boolean;id?:string;path?:string};
function keys(env:AppEnvBindings) {
  if(!env.SSI_WEB_PUSH_KEYS) return null;
  return z.object({publicKey:z.string().length(87),privateKey:z.string().length(43)}).parse(JSON.parse(env.SSI_WEB_PUSH_KEYS));
}
async function rpc(env:AppEnvBindings,action:string,input:Json) {
  const result=await createAdminClient(env).rpc('rpc_phone_push',{p_action:action,p_input:input});
  if(result.error) throw new Error('Push storage unavailable');
  return result.data;
}
function category(path='') {
  if(path.includes('cham-cong')) return 'Có cập nhật về chấm công.';
  if(path.includes('khoa-hoc')) return 'Có cập nhật trong khóa học.';
  if(path.includes('lich-')) return 'Có cập nhật lịch hoạt động.';
  return 'Bạn có thông báo mới. Chạm để mở hộp thông báo.';
}
async function send(env:AppEnvBindings,target:Target) {
  if(target.endpoint.startsWith('fcm:')) {
    return sendFcm(env,target.endpoint.slice(4),(target.keys as {binding?:string}).binding??'',
      target.id?category(target.path):'Đã kết nối thông báo trực tiếp trên Android.',target.id||'test');
  }
  const pair=keys(env);
  if(!pair || !subscription.safeParse(target).success) throw new Error('Invalid push target');
  const {generateRequestDetails}=await import('web-push');
  const payload=JSON.stringify({title:'SSI Training',body:target.id?category(target.path):'Đã kết nối thông báo tức thời.',
    android:target.android,tag:target.id||'test'});
  const request=generateRequestDetails(target,payload,{TTL:1200,urgency:'high',
    vapidDetails:{subject:'https://ssi-training.vercel.app',...pair}});
  const response=await fetch(target.endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:request.headers as Record<string,string>,body:new Uint8Array(request.body!)});
  await response.body?.cancel();
  return response.status;
}

pushRoutes.get('/key',c=>{
  const pair=keys(c.get('env'));
  return c.json({publicKey:pair?.publicKey??null});
});

// A one-time, per-device queue ticket is the only input accepted from the database webhook.
pushRoutes.post('/deliver',async c=>{
  const parsed=ticket.safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success) return c.json({ok:false},400);
  const env=c.get('env');
  const target=await rpc(env,'claim',parsed.data) as Target|null;
  if(!target) return c.json({ok:false},404);
  try {
    const status=await send(env,target);
    const gone=status===404||status===410;
    if(!gone && (status<200||status>=300)) return c.json({ok:false},503);
    await rpc(env,'finish',{...parsed.data,gone});
    return c.json({ok:true});
  } catch {return c.json({ok:false},503);}
});

// The APK hands the system browser a short-lived capability, never an auth cookie.
pushRoutes.post('/complete',async c=>{
  const env=c.get('env');
  if(!keys(env)||c.req.header('origin')!==new URL(env.APP_URL||c.req.url).origin ||
     !c.req.header('content-type')?.startsWith('application/json')) return c.json({ok:false},403);
  const parsed=subscription.extend({ticket:z.uuid()}).safeParse(await c.req.json().catch(()=>null));
  if(!parsed.success) return c.json({ok:false},400);
  if(!await rpc(env,'complete',parsed.data)) return c.json({ok:false},410);
  return c.json({ok:true});
});

pushRoutes.post('/device/:action',verifyOriginAndCsrf,requireAuth,async c=>{
  const env=c.get('env'),user=c.get('user');
  const session=z.uuid().safeParse(decodeJwt(user.accessToken).session_id);
  if(!session.success || (!keys(env)&&!androidOptions(env))) return c.json({message:'Chưa thể bật thông báo tức thời.'},503);
  if(c.req.param('action')==='android'){
    return c.json({options:androidOptions(env)});
  }
  if(c.req.param('action')==='fcm'){
    if(!androidOptions(env))return c.json({message:'Máy chủ chưa cấu hình Firebase.'},503);
    const input=fcmRegistration.safeParse(await c.req.json().catch(()=>null));
    if(!input.success || input.data.userId!==user.id)return c.json({message:'Đăng ký không hợp lệ.'},400);
    const registered=await rpc(env,'subscribe',{endpoint:'fcm:'+input.data.token,keys:{binding:input.data.binding},
      session:session.data,user:user.id});
    if(!registered)return c.json({message:'Hãy đăng nhập lại.'},403);
    return c.json({enabled:true});
  }
  const action=z.enum(['status','subscribe','disable','pair','test']).safeParse(c.req.param('action'));
  if(!action.success) return c.json({message:'Thao tác không hợp lệ.'},400);
  const body=await c.req.json().catch(()=>null);
  const input=(action.data==='subscribe'?subscription:action.data==='status'?z.object({endpoint:endpoint.optional()}):z.object({})).safeParse(body);
  if(!input.success) return c.json({message:'Trình duyệt chưa hỗ trợ kết nối này.'},400);
  const data=await rpc(env,action.data,{...input.data,user:user.id,session:session.data});
  if(action.data==='test'){
    if(!data) return c.json({message:'Kiểm tra kết nối hoặc chờ 20 giây trước khi gửi lại.'},429);
    const status=await send(env,data as Target).catch(()=>0);
    if(status===410||status===404) {
      await rpc(env,'disable',{user:user.id,session:session.data});
      return c.json({message:'Đăng ký đã hết hạn. Hãy bật lại thông báo.'},410);
    }
    if(status<200||status>=300) return c.json({message:'Chưa gửi được tin thử. Vui lòng thử lại.'},503);
    return c.json({ok:true});
  }
  if(data===null) return c.json({message:'Hãy đăng nhập lại.'},403);
  return c.json(data);
});
