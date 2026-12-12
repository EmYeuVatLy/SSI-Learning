import type { Context, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { UserRole } from '../../shared/rbac.ts';
import { getBackendStatus, resolveEnv, type AppEnvBindings } from '../env.ts';
import { createAnonClient, createAdminClient,createUserClient } from '../supabase.ts';

export const COOKIE_ACCESS = 'ssi_access';
export const COOKIE_REFRESH = 'ssi_refresh';
export const COOKIE_CSRF = 'ssi_csrf';

export interface SessionContextUser {
  id: string;
  code: string;
  username: string;
  fullName: string;
  displayEmail: string | null;
  role: UserRole;
  accountStatus: 'active' | 'locked';
  mustChangePassword: boolean;
  department: string;
  assignedIntakeIds: string[];
  accessToken: string;
}

export type AppHonoEnv = {
  Bindings: AppEnvBindings;
  Variables: {
    env: AppEnvBindings;
    user: SessionContextUser;
  };
};

export function isHttpsRequest(c: Context): boolean {
  if(resolveEnv(c.env).APP_URL?.startsWith('https://'))return true;
  try {
    return new URL(c.req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function setAuthCookies(
  c: Context,
  tokens: { accessToken: string; refreshToken: string; csrfToken: string }
): void {
  const secure = isHttpsRequest(c);
  setCookie(c, COOKIE_ACCESS, tokens.accessToken, {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/',
    maxAge: 60 * 60 * 8,
  });
  setCookie(c, COOKIE_REFRESH, tokens.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/api/auth',
    maxAge: 60 * 60 * 24 * 14,
  });
  setCookie(c, COOKIE_CSRF, tokens.csrfToken, {
    httpOnly: false,
    secure,
    sameSite: 'Lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 14,
  });
}

export function clearAuthCookies(c: Context): void {
  deleteCookie(c, COOKIE_ACCESS, { path: '/' });
  deleteCookie(c, COOKIE_REFRESH, { path: '/api/auth' });
  deleteCookie(c, COOKIE_CSRF, { path: '/' });
}

export async function requireConfiguredBackend(c: Context<AppHonoEnv>, next: Next) {
  const env = resolveEnv(c.env);
  c.set('env', env);
  const status = getBackendStatus(env);
  if (!status.configured) {
    return c.json(
      {
        error: 'BACKEND_NOT_CONFIGURED',
        message: 'Hệ thống backend Supabase chưa được cấu hình biến môi trường.',
        missingVars: status.missingVars,
      },
      503
    );
  }
  await next();
}

export async function verifyOriginAndCsrf(c: Context<AppHonoEnv>, next: Next) {
  const method = c.req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    await next();
    return;
  }

  const origin = c.req.header('origin');
  if(!origin)return c.json({error:'ORIGIN_REQUIRED',message:'Thiếu nguồn gửi yêu cầu.'},403);
  {
    try {
      const expected=new URL((c.get('env')??resolveEnv(c.env)).APP_URL || c.req.url).origin;
      if (new URL(origin).origin !== expected) {
        return c.json({ error: 'ORIGIN_MISMATCH', message: 'Nguồn gửi yêu cầu không hợp lệ (CSRF).' }, 403);
      }
    } catch {
      return c.json({ error: 'INVALID_ORIGIN', message: 'Origin header không hợp lệ.' }, 403);
    }
  }

  // Login endpoint is exempt from double-submit cookie check before first session cookie exists,
  // unless csrf cookie is already set.
  const path = new URL(c.req.url).pathname;
  if (path === '/api/auth/login') {
    if(!c.req.header('content-type')?.toLowerCase().startsWith('application/json'))return c.json({error:'JSON_REQUIRED',message:'Yêu cầu cần định dạng JSON.'},415);
    await next();
    return;
  }

  const cookieCsrf = getCookie(c, COOKIE_CSRF);
  const headerCsrf = c.req.header('x-csrf-token');
  if (!cookieCsrf || !headerCsrf || cookieCsrf !== headerCsrf) {
    return c.json({ error: 'CSRF_INVALID', message: 'Thiếu hoặc sai mã bảo vệ CSRF.' }, 403);
  }

  await next();
}

async function resolvePrincipal(env: AppEnvBindings, userId: string, accessToken: string): Promise<SessionContextUser | null> {
  const admin = createAdminClient(env);
  const { data: profile } = await admin
    .from('profiles')
    .select('id, code, full_name, display_email, role, account_status, must_change_password, department')
    .eq('id', userId)
    .maybeSingle();

  if (!profile) return null;

  const { data: alias } = await admin
    .from('auth_login_aliases')
    .select('username')
    .eq('user_id', userId)
    .maybeSingle();

  const scopeResult = profile.role==='manager'
    ? await admin.from('manager_scopes').select('intake_id').eq('manager_id',userId).eq('is_active',true)
    : await admin.from('intake_mentors').select('intake_id').eq('mentor_id',userId).eq('is_active',true);
  if(scopeResult.error)throw new Error(scopeResult.error.message);
  const mentorRows=scopeResult.data;

  return {
    id: profile.id,
    code: profile.code,
    username: alias?.username ?? profile.code,
    fullName: profile.full_name,
    displayEmail: profile.display_email,
    role: profile.role as UserRole,
    accountStatus: profile.account_status as 'active' | 'locked',
    mustChangePassword: Boolean(profile.must_change_password),
    department: profile.department,
    assignedIntakeIds: (mentorRows ?? []).map((r: { intake_id: string }) => r.intake_id),
    accessToken,
  };
}

export async function requireAuth(c: Context<AppHonoEnv>, next: Next) {
  const env = c.get('env') ?? resolveEnv(c.env);
  let accessToken = getCookie(c, COOKIE_ACCESS);
  const refreshToken = getCookie(c, COOKIE_REFRESH);

  if (!accessToken && !refreshToken) {
    return c.json({ error: 'UNAUTHORIZED', message: 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập.' }, 401);
  }

  const anon = createAnonClient(env);
  let authUserId: string | null = null;

  if (accessToken) {
    const { data, error } = await anon.auth.getUser(accessToken);
    if (!error && data.user) {
      authUserId = data.user.id;
    }
  }

  if (!authUserId && refreshToken) {
    const { data: refreshed, error: refreshErr } = await anon.auth.refreshSession({
      refresh_token: refreshToken,
    });
    if (!refreshErr && refreshed.session && refreshed.user) {
      accessToken = refreshed.session.access_token;
      authUserId = refreshed.user.id;
      const csrfToken = getCookie(c, COOKIE_CSRF) || crypto.randomUUID();
      setAuthCookies(c, {
        accessToken: refreshed.session.access_token,
        refreshToken: refreshed.session.refresh_token,
        csrfToken,
      });
    }
  }

  if (!authUserId || !accessToken) {
    clearAuthCookies(c);
    return c.json({ error: 'SESSION_EXPIRED', message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' }, 401);
  }

  const principal = await resolvePrincipal(env, authUserId, accessToken);
  if (!principal) {
    clearAuthCookies(c);
    return c.json({ error: 'PROFILE_NOT_FOUND', message: 'Không tìm thấy hồ sơ người dùng hợp lệ.' }, 403);
  }

  if (principal.accountStatus !== 'active') {
    clearAuthCookies(c);
    return c.json({ error: 'ACCOUNT_LOCKED', message: 'Tài khoản của bạn đang bị khóa. Vui lòng liên hệ quản trị đào tạo.' }, 403);
  }
  const liveSession=await createUserClient(env,accessToken).rpc('app_has_live_session');
  if(liveSession.error || liveSession.data!==true){clearAuthCookies(c);return c.json({error:'SESSION_REVOKED',message:'Phiên đã được thu hồi; vui lòng đăng nhập lại.'},401);}
  if(principal.mustChangePassword && !['/api/auth/me','/api/auth/change-password','/api/auth/logout','/api/auth/refresh','/api/workspace','/api/workspace/'].includes(c.req.path)) {
    return c.json({error:'PASSWORD_CHANGE_REQUIRED',message:'Vui lòng đổi mật khẩu khởi tạo trước khi sử dụng hệ thống.'},403);
  }

  c.set('user', principal);
  await next();
}

export function requireRoles(...allowed: UserRole[]) {
  return async (c: Context<AppHonoEnv>, next: Next) => {
    const user = c.get('user');
    if (!user || !allowed.includes(user.role)) {
      return c.json({ error: 'FORBIDDEN', message: 'Bạn không có quyền thực hiện thao tác này.' }, 403);
    }
    await next();
  };
}
