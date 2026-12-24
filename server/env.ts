export interface AppEnvBindings {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SESSION_SECRET?: string;
  SSI_WEB_PUSH_KEYS?: string;
  SSI_FCM_ANDROID?: string;
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
  APP_URL?: string;
  NODE_ENV?: string;
  ASSETS?: { fetch: (req: Request) => Promise<Response> };
}

export interface BackendConfigStatus {
  configured: boolean;
  missingVars: string[];
  googleOAuthConfigured: boolean;
  supabaseUrlHost: string | null;
}

function isRealValue(val: string | undefined): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (trimmed.includes('YOUR_') || trimmed.includes('your-') || trimmed === 'undefined') return false;
  return true;
}

export function resolveEnv(cEnv?: Partial<AppEnvBindings>): AppEnvBindings {
  const proc = typeof process !== 'undefined' && process.env ? process.env : {};
  return {
    SUPABASE_URL: cEnv?.SUPABASE_URL ?? proc.SUPABASE_URL,
    SUPABASE_ANON_KEY: cEnv?.SUPABASE_ANON_KEY ?? proc.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: cEnv?.SUPABASE_SERVICE_ROLE_KEY ?? proc.SUPABASE_SERVICE_ROLE_KEY,
    SSI_FCM_ANDROID: cEnv?.SSI_FCM_ANDROID ?? proc.SSI_FCM_ANDROID,
    SSI_WEB_PUSH_KEYS: cEnv?.SSI_WEB_PUSH_KEYS ?? proc.SSI_WEB_PUSH_KEYS,
    SESSION_SECRET: cEnv?.SESSION_SECRET ?? proc.SESSION_SECRET,
    GOOGLE_OAUTH_CLIENT_ID: cEnv?.GOOGLE_OAUTH_CLIENT_ID ?? proc.GOOGLE_OAUTH_CLIENT_ID,
    GOOGLE_OAUTH_CLIENT_SECRET: cEnv?.GOOGLE_OAUTH_CLIENT_SECRET ?? proc.GOOGLE_OAUTH_CLIENT_SECRET,
    APP_URL: cEnv?.APP_URL ?? proc.APP_URL ?? (proc.VERCEL==='1' && proc.VERCEL_URL ? `https://${proc.VERCEL_URL}` : undefined),
    NODE_ENV: cEnv?.NODE_ENV ?? proc.NODE_ENV,
    ASSETS: cEnv?.ASSETS,
  };
}

export function getBackendStatus(env: AppEnvBindings): BackendConfigStatus {
  const missingVars: string[] = [];
  if (!isRealValue(env.SUPABASE_URL)) missingVars.push('SUPABASE_URL');
  if (!isRealValue(env.SUPABASE_ANON_KEY)) missingVars.push('SUPABASE_ANON_KEY');
  if (!isRealValue(env.SUPABASE_SERVICE_ROLE_KEY)) missingVars.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!isRealValue(env.SESSION_SECRET)) missingVars.push('SESSION_SECRET');

  let supabaseUrlHost: string | null = null;
  if (isRealValue(env.SUPABASE_URL)) {
    try {
      supabaseUrlHost = new URL(env.SUPABASE_URL!).host;
    } catch {
      missingVars.push('SUPABASE_URL (định dạng URL không hợp lệ)');
    }
  }

  return {
    configured: missingVars.length === 0,
    missingVars,
    googleOAuthConfigured:
      isRealValue(env.GOOGLE_OAUTH_CLIENT_ID) && isRealValue(env.GOOGLE_OAUTH_CLIENT_SECRET),
    supabaseUrlHost,
  };
}
