import type { AppEnvBindings } from './server/env.ts';
import { apiApp } from './server/app.ts';
import { runScheduledMaintenance } from './server/jobs/scheduledJobs.ts';

export default {
  scheduled(_event: unknown, env: AppEnvBindings, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduledMaintenance(env));
  },
  async fetch(request: Request, env: AppEnvBindings, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api')) {
      return apiApp.fetch(request, env, ctx);
    }

    if (env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.status !== 404) {
        return assetRes;
      }
      // SPA deep-link fallback to /index.html
      const accept = request.headers.get('accept') || '';
      if (accept.includes('text/html')) {
        const indexReq = new Request(new URL('/index.html', url.origin).toString(), request);
        return env.ASSETS.fetch(indexReq);
      }
      return assetRes;
    }

    return new Response('Static assets binding (ASSETS) not configured.', { status: 404 });
  },
};
