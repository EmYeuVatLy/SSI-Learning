import 'dotenv/config';
import { getRequestListener } from '@hono/node-server';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiApp } from './server/app.ts';
import {runScheduledMaintenance} from './server/jobs/scheduledJobs.ts';
import {resolveEnv,getBackendStatus} from './server/env.ts';
import {frontendSecurityHeaders} from './shared/security-headers.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  if(isProduction)app.use((_req,res,next)=>{for(const [key,value] of Object.entries(frontendSecurityHeaders(process.env.SUPABASE_URL)))res.setHeader(key,value);next();});

  const honoListener = getRequestListener(apiApp.fetch);
  app.use((req, res, next) => {
    if (req.url === '/api' || req.url.startsWith('/api/')) {
      req.headers['x-ssi-client-ip']=req.socket.remoteAddress || 'local';
      return honoListener(req, res);
    }
    return next();
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found. Run npm run build first.');
      }
    });
  }

  const host=process.env.HOST || '127.0.0.1';
  app.listen(port, host, () => {
    console.log(`[SSI Training] Server running on http://${host}:${port} (${isProduction ? 'production' : 'development'})`);
  });
  let jobRunning=false;
  const maintain=async()=>{if(jobRunning || !getBackendStatus(resolveEnv()).configured)return;jobRunning=true;try{await runScheduledMaintenance(resolveEnv());}catch{console.error('[SSI Training] Tác vụ nền lỗi, sẽ thử lại sau 5 phút.');}finally{jobRunning=false;}};
  void maintain();setInterval(()=>void maintain(),5*60*1000).unref();
}

startServer().catch((err) => {
  console.error('Failed to start SSI Training server:', err);
  process.exit(1);
});
