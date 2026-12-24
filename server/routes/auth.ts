import { Hono } from 'hono';
import { getCookie,getSignedCookie,setSignedCookie,deleteCookie } from 'hono/cookie';
import {createRemoteJWKSet,jwtVerify,base64url} from 'jose';
import { z } from 'zod';
import {
  clearAuthCookies,
  COOKIE_CSRF,
  COOKIE_ACCESS,
  COOKIE_REFRESH,
  requireAuth,
  requireConfiguredBackend,
  setAuthCookies,
  verifyOriginAndCsrf,
  isHttpsRequest,
  type AppHonoEnv,
} from '../middleware/auth.ts';
import { appendAuditLog, createAdminClient, createAnonClient, createUserClient } from '../supabase.ts';

export const authRoutes = new Hono<AppHonoEnv>();
const googleKeys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

const loginSchema = z.object({
  username: z.string().trim().min(3).max(80),
  password: z.string().min(1).max(200),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'Mật khẩu mới cần ít nhất 8 ký tự.').max(200),
});

async function loginKey(value:string):Promise<string>{
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
async function consumeLoginAttempt(env:AppHonoEnv['Variables']['env'],key:string,limit:number){
 const result=await createAdminClient(env).rpc('rpc_consume_login_attempt',{p_key:key,p_limit:limit});
 if(result.error)throw new Error('LOGIN_LIMITER_UNAVAILABLE');return result.data===true;
}
async function resetRateLimit(env:AppHonoEnv['Variables']['env'],key:string){
 await createAdminClient(env).from('auth_rate_limits').delete().eq('rate_key',key);
}

authRoutes.use('*', requireConfiguredBackend, verifyOriginAndCsrf);

// Use the normal /auth cookie scope so session renewal remains in the encrypted native transport.
authRoutes.get('/phone-notifications', requireAuth, async c => {
  const user = c.get('user');
  const db = createUserClient(c.get('env'), user.accessToken);
  c.header('Cache-Control','private, no-store');
  const result = await db.from('notifications').select('id,title,detail,created_at')
    .eq('recipient_id',user.id).eq('target_space',user.role==='learner'?'learner':'admin')
    .is('read_at',null).order('created_at',{ascending:false}).limit(50);
  if (result.error) return c.json({error:'INBOX_UNAVAILABLE'},503);
  const hidden = new Set<string>();
  if (result.data.length) {
    const states = await db.from('inbox_states').select('item_id').eq('user_id',user.id)
      .eq('kind','notification').in('item_id',result.data.map(item=>item.id));
    if (states.error) return c.json({error:'INBOX_UNAVAILABLE'},503);
    for (const state of states.data) hidden.add(state.item_id);
  }
  return c.json({userId:user.id,items:result.data.filter(item=>!hidden.has(item.id)).map(item=>({
    id:item.id, title:item.title.slice(0,120), detail:item.detail.slice(0,240), time:Date.parse(item.created_at),
  }))});
});

authRoutes.post('/login', async (c) => {
  const env = c.get('env');
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_INPUT', message: 'Vui lòng nhập tên đăng nhập và mật khẩu hợp lệ.' }, 400);
  }

  const username = parsed.data.username.toLowerCase();
  const ip=env.ASSETS ? c.req.header('cf-connecting-ip')||'unknown' : c.req.header('x-ssi-client-ip')||'local';
  const rateKey=await loginKey('username:'+username);
  const ipKey=await loginKey('ip:'+ip);
  const rate=await consumeLoginAttempt(env,rateKey,5);
  const ipAllowed=await consumeLoginAttempt(env,ipKey,200);
  if (!rate || !ipAllowed) {
    return c.json(
      { error: 'TOO_MANY_ATTEMPTS', message: 'Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.' },
      429
    );
  }

  const admin = createAdminClient(env);
  const { data: alias } = await admin
    .from('auth_login_aliases')
    .select('username, user_id, technical_email')
    .eq('username', username)
    .maybeSingle();

  if (!alias) {
    // Generic message — do not leak account existence
    return c.json({ error: 'INVALID_CREDENTIALS', message: 'Tên đăng nhập hoặc mật khẩu chưa chính xác.' }, 401);
  }

  const { data: profile } = await admin
    .from('profiles')
    .select('id, code, full_name, display_email, role, account_status, must_change_password, department')
    .eq('id', alias.user_id)
    .maybeSingle();

  if (!profile || profile.account_status !== 'active') {
    return c.json({ error: 'INVALID_CREDENTIALS', message: 'Tên đăng nhập hoặc mật khẩu chưa chính xác.' }, 401);
  }

  const anon = createAnonClient(env);
  const { data: signed, error: signErr } = await anon.auth.signInWithPassword({
    email: alias.technical_email,
    password: parsed.data.password,
  });

  if (signErr || !signed.session) {
    return c.json({ error: 'INVALID_CREDENTIALS', message: 'Tên đăng nhập hoặc mật khẩu chưa chính xác.' }, 401);
  }

  await resetRateLimit(env, rateKey);

  const csrfToken = crypto.randomUUID();
  setAuthCookies(c, {
    accessToken: signed.session.access_token,
    refreshToken: signed.session.refresh_token,
    csrfToken,
  });

  await appendAuditLog(env, {
    actorId: profile.id,
    action: 'AUTH_LOGIN',
    entityType: 'auth',
    entityId: profile.id,
    reason: 'Đăng nhập bằng tài khoản nội bộ',
  });

  return c.json({
    user: {
      id: profile.id,
      code: profile.code,
      username: alias.username,
      fullName: profile.full_name,
      displayEmail: profile.display_email,
      role: profile.role,
      mustChangePassword: profile.must_change_password,
      department: profile.department,
    },
  });
});

authRoutes.post('/refresh', async (c) => {
  const env = c.get('env');
  const refreshToken = getCookie(c, COOKIE_REFRESH);
  if (!refreshToken) {
    return c.json({ error: 'NO_REFRESH', message: 'Không có phiên để làm mới.' }, 401);
  }

  const anon = createAnonClient(env);
  const { data, error } = await anon.auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session || !data.user) {
    clearAuthCookies(c);
    return c.json({ error: 'REFRESH_FAILED', message: 'Phiên đăng nhập đã hết hạn.' }, 401);
  }

  const admin = createAdminClient(env);
  const { data: profile } = await admin
    .from('profiles')
    .select('account_status')
    .eq('id', data.user.id)
    .maybeSingle();

  if (!profile || profile.account_status !== 'active') {
    clearAuthCookies(c);
    return c.json({ error: 'ACCOUNT_LOCKED', message: 'Tài khoản đã bị khóa.' }, 403);
  }

  const csrfToken = getCookie(c, COOKIE_CSRF) || crypto.randomUUID();
  setAuthCookies(c, {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    csrfToken,
  });

  return c.json({ ok: true });
});

authRoutes.post('/logout', async (c) => {
  const token=getCookie(c,COOKIE_ACCESS);
  if(token){const revoked=await createAdminClient(c.get('env')).auth.admin.signOut(token,'local');if(revoked.error && revoked.error.status!==401 && revoked.error.status!==403)return c.json({error:'LOGOUT_REVOKE_FAILED',message:'Chưa thu hồi được phiên ở máy chủ; vui lòng thử lại.'},503);}
  clearAuthCookies(c);
  return c.json({ ok: true });
});

authRoutes.get('/me', requireAuth, async (c) => {
  const user = c.get('user');
  return c.json({
    user: {
      id: user.id,
      code: user.code,
      username: user.username,
      fullName: user.fullName,
      displayEmail: user.displayEmail,
      role: user.role,
      accountStatus: user.accountStatus,
      mustChangePassword: user.mustChangePassword,
      department: user.department,
      assignedIntakeIds: user.assignedIntakeIds,
    },
  });
});

authRoutes.post('/change-password', requireAuth, async (c) => {
  const env = c.get('env');
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Mật khẩu mới không hợp lệ.' },
      400
    );
  }

  const admin = createAdminClient(env);
  const { data: alias } = await admin
    .from('auth_login_aliases')
    .select('technical_email')
    .eq('user_id', user.id)
    .single();

  const anon = createAnonClient(env);
  const { error: verifyErr } = await anon.auth.signInWithPassword({
    email: alias?.technical_email ?? '',
    password: parsed.data.currentPassword,
  });
  if (verifyErr) {
    return c.json({ error: 'INVALID_CURRENT_PASSWORD', message: 'Mật khẩu hiện tại không đúng.' }, 400);
  }

  const { error: updateErr } = await admin.auth.admin.updateUserById(user.id, {
    password: parsed.data.newPassword,
  });
  if (updateErr) {
    return c.json({ error: 'PASSWORD_UPDATE_FAILED', message: 'Không thể cập nhật mật khẩu.' }, 500);
  }

  await admin.from('profiles').update({ must_change_password: false }).eq('id', user.id);
  const revoked=await admin.rpc('rpc_revoke_user_sessions',{p_user_id:user.id});
  if(revoked.error)return c.json({error:'REVOKE_FAILED',message:'Đã đổi mật khẩu nhưng chưa thu hồi được phiên cũ; vui lòng đăng xuất và liên hệ quản trị.'},503);
  clearAuthCookies(c);

  await appendAuditLog(env, {
    actorId: user.id,
    action: 'CHANGE_PASSWORD',
    entityType: 'profile',
    entityId: user.id,
    reason: 'Người dùng tự đổi mật khẩu',
  });

  return c.json({ ok: true });
});

authRoutes.get('/google/start', async (c) => {
  const env = c.get('env');
  if (!env.GOOGLE_OAUTH_CLIENT_ID || !env.GOOGLE_OAUTH_CLIENT_SECRET) {
    return c.json(
      {
        error: 'GOOGLE_OAUTH_NOT_CONFIGURED',
        message: 'Đăng nhập Google OAuth chưa được cấu hình (thiếu GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET).',
      },
      501
    );
  }
  const appUrl = env.APP_URL || new URL(c.req.url).origin;
  const redirectUri = `${appUrl.replace(/\/$/, '')}/api/auth/google/callback`;
  const state = crypto.randomUUID();
  const nonce=crypto.randomUUID();
  const verifier=base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
  const challenge=base64url.encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  await setSignedCookie(c,'ssi_google_flow',JSON.stringify({state,nonce,verifier,expiresAt:Date.now()+600000}),env.SESSION_SECRET!,{httpOnly:true,secure:isHttpsRequest(c),sameSite:'Lax',path:'/api/auth/google',maxAge:600});
  const params = new URLSearchParams({
    client_id: env.GOOGLE_OAUTH_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge:challenge,
    code_challenge_method:'S256',
    prompt: 'select_account',
  });
  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

authRoutes.get('/google/callback', async (c) => {
  const env = c.get('env');
  if (!env.GOOGLE_OAUTH_CLIENT_ID || !env.GOOGLE_OAUTH_CLIENT_SECRET) {
    return c.json({ error: 'GOOGLE_OAUTH_NOT_CONFIGURED', message: 'Google OAuth chưa cấu hình.' }, 501);
  }
  const signedFlow=await getSignedCookie(c,env.SESSION_SECRET!,'ssi_google_flow');
  deleteCookie(c,'ssi_google_flow',{path:'/api/auth/google'});
  let rawFlow:unknown=null;try{rawFlow=signedFlow?JSON.parse(signedFlow):null;}catch{}
  const flow=z.object({state:z.string(),nonce:z.string(),verifier:z.string(),expiresAt:z.number()}).safeParse(rawFlow);
  if(!flow.success || flow.data.state!==c.req.query('state') || flow.data.expiresAt<Date.now())return c.redirect('/login?oauth_error=invalid_state');
  const code = c.req.query('code');
  if (!code) {
    return c.redirect('/login?oauth_error=missing_code');
  }
  const appUrl = env.APP_URL || new URL(c.req.url).origin;
  const redirectUri = `${appUrl.replace(/\/$/, '')}/api/auth/google/callback`;

  // Exchange authorization code with Google token endpoint & verify verified_email
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_OAUTH_CLIENT_ID,
      client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier:flow.data.verifier,
    }),
  });
  if (!tokenRes.ok) {
    return c.redirect('/login?oauth_error=token_exchange_failed');
  }
  const tokenJson = (await tokenRes.json()) as { id_token?: string; access_token?: string };
  if (!tokenJson.id_token) {
    return c.redirect('/login?oauth_error=missing_id_token');
  }

  let info: {sub:string;email:string};
  try{
    const verified=await jwtVerify(tokenJson.id_token,googleKeys,{audience:env.GOOGLE_OAUTH_CLIENT_ID,issuer:['https://accounts.google.com','accounts.google.com']});
    const payload=verified.payload;
    if(payload.nonce!==flow.data.nonce || payload.email_verified!==true || typeof payload.email!=='string' || !payload.sub)throw Error('Invalid verified identity');
    info={sub:payload.sub,email:payload.email};
  }catch{return c.redirect('/login?oauth_error=unverified_identity');}

  // Strict allowlist check: only pre-approved & explicitly linked Google identities may log in;
  // never auto-create admin or auto-link solely by untrusted email!
  const admin = createAdminClient(env);
  const { data: alias } = await admin
    .from('auth_login_aliases')
    .select('user_id, technical_email, google_sub, google_email, google_approved')
    .eq('google_email', info.email.toLowerCase())
    .eq('google_approved', true)
    .maybeSingle();

  if (!alias || (alias.google_sub && alias.google_sub !== info.sub)) {
    return c.redirect('/login?oauth_error=not_allowlisted');
  }

  const account=await admin.from('profiles').select('account_status').eq('id',alias.user_id).maybeSingle();
  if(account.error || account.data?.account_status!=='active')return c.redirect('/login?oauth_error=not_allowlisted');

  if (!alias.google_sub) {
    await admin.from('auth_login_aliases').update({ google_sub: info.sub }).eq('user_id', alias.user_id);
  }

  // Generate Supabase magiclink session server-side via admin API for the verified internal user
  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email: alias.technical_email,
  });
  if (linkErr || !linkData?.properties?.hashed_token) {
    return c.redirect('/login?oauth_error=session_issue_failed');
  }
  const anon = createAnonClient(env);
  const { data: otpData, error: otpErr } = await anon.auth.verifyOtp({
    token_hash: linkData.properties.hashed_token,
    type: 'email',
  });
  if (otpErr || !otpData.session) {
    return c.redirect('/login?oauth_error=session_verify_failed');
  }

  setAuthCookies(c, {
    accessToken: otpData.session.access_token,
    refreshToken: otpData.session.refresh_token,
    csrfToken: crypto.randomUUID(),
  });

  return c.redirect('/');
});
