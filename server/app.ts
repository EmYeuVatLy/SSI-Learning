import { Hono } from 'hono';
import {bodyLimit} from 'hono/body-limit';
import {secureHeaders} from 'hono/secure-headers';
import type { AppHonoEnv } from './middleware/auth.ts';
import { adminRoutes } from './routes/admin.ts';
import { attendanceRoutes } from './routes/attendance.ts';
import { pushRoutes } from './routes/push.ts';
import { authRoutes } from './routes/auth.ts';
import { courseRoutes } from './routes/courses.ts';
import { fileRoutes } from './routes/files.ts';
import { healthRoutes } from './routes/health.ts';
import { practiceRoutes } from './routes/practice.ts';
import {performanceRoutes} from './routes/performance.ts';
import { reportRoutes } from './routes/reports.ts';
import { workspaceRoutes } from './routes/workspace.ts';
import { planningRoutes } from './routes/planning.ts';
import {recordApiFailure} from './observability.ts';

export const apiApp = new Hono<AppHonoEnv>().basePath('/api');
apiApp.use('*',secureHeaders(),bodyLimit({maxSize:2*1024*1024,onError:c=>c.json({error:'BODY_TOO_LARGE',message:'Nội dung yêu cầu vượt quá 2 MB.'},413)}));
apiApp.use('*',async(c,next)=>{await next();c.header('Cache-Control','no-store');c.header('X-Server-Time',new Date().toISOString());});
apiApp.use('*',async(c,next)=>{const started=performance.now(),requestId=crypto.randomUUID();await next();const duration=Math.round(performance.now()-started);c.header('X-Request-Id',requestId);c.header('Server-Timing',`api;dur=${duration}`);if(c.res.status>=500){recordApiFailure();console.error(JSON.stringify({event:'api_failure',requestId,method:c.req.method,path:c.req.path,status:c.res.status,durationMs:duration}));}});

apiApp.route('/', healthRoutes);
apiApp.route('/auth', authRoutes);
apiApp.route('/push', pushRoutes);
apiApp.route('/workspace', workspaceRoutes);
apiApp.route('/admin', adminRoutes);
apiApp.route('/', courseRoutes);
apiApp.route('/', planningRoutes);
apiApp.route('/attendance', attendanceRoutes);
apiApp.route('/practice', practiceRoutes);
apiApp.route('/files', fileRoutes);
apiApp.route('/reports', reportRoutes);
apiApp.route('/performance',performanceRoutes);

apiApp.notFound((c) => c.json({ error: 'NOT_FOUND', message: 'Endpoint API không tồn tại.' }, 404));

apiApp.onError((err, c) => {
  console.error('[SSI Training API Error]', err.name);
  return c.json({ error: 'INTERNAL_ERROR', message: 'Lỗi xử lý máy chủ.' }, 500);
});
