import 'dotenv/config';
import {runScheduledMaintenance} from '../server/jobs/scheduledJobs.ts';
import {resolveEnv} from '../server/env.ts';

async function run() { console.log(JSON.stringify(await runScheduledMaintenance(resolveEnv()))); }
await run();
if (process.argv.includes('--watch')) {
  // Keep a local job runner alive while the pilot is running. No browser is required.
  let busy=false;
  setInterval(async()=>{if(busy)return;busy=true;try{await run();}catch{console.error('Tác vụ nền lỗi; sẽ thử lại chu kỳ sau.');}finally{busy=false;}},5*60*1000);
}
