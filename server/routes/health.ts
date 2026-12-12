import { Hono } from 'hono';
import { getVnNow } from '../../shared/time.ts';
import { getBackendStatus, resolveEnv, type AppEnvBindings } from '../env.ts';

export const healthRoutes = new Hono<{ Bindings: AppEnvBindings }>();

healthRoutes.get('/health', (c) => {
  const env = resolveEnv(c.env);
  const status = getBackendStatus(env);
  const vn = getVnNow();

  return c.json({
    ok: status.configured,
    configured: status.configured,
    missingVars: status.missingVars,
    googleOAuthConfigured: status.googleOAuthConfigured,
    supabaseHost: status.supabaseUrlHost,
    serverVnDate: vn.date,
    serverVnTime: vn.time,
    serverUtcIso: vn.isoUtc,
  });
});
