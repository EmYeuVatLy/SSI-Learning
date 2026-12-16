import {androidRelease} from '../../shared/mobile-release.ts';
import { Hono } from 'hono';
import { getVnNow } from '../../shared/time.ts';
import { getBackendStatus, resolveEnv, type AppEnvBindings } from '../env.ts';
import {checkReadiness} from '../readiness.ts';

export const healthRoutes = new Hono<{ Bindings: AppEnvBindings }>();
healthRoutes.get('/live',c=>c.json({ok:true}));
healthRoutes.get('/time',c=>c.json({serverUtcIso:new Date().toISOString()}));
healthRoutes.get('/ready',async c=>{const result=await checkReadiness(resolveEnv(c.env));return c.json(result,result.ok?200:503);});

healthRoutes.get('/health', (c) => {
  const env = resolveEnv(c.env);
  const status = getBackendStatus(env);
  const vn = getVnNow();

  return c.json({
    androidRelease,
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
