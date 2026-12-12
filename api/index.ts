import {apiApp} from '../server/app.ts';

/** Vercel Node function: shared API, no process listener or in-memory business state. */
export default {
  fetch(request:Request) {
    const headers=new Headers(request.headers);
    // Ignore caller-supplied internal headers. Vercel owns this forwarded IP header.
    headers.set('x-ssi-client-ip',process.env.VERCEL==='1' ? headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || 'unknown' : 'local-vercel-test');
    return apiApp.fetch(new Request(request,{headers}));
  },
};
