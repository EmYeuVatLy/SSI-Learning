// Disposable LOCAL Supabase QA only. Never writes .env or accesses hosted Supabase.
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
const cli=path.resolve(process.platform==='win32'?'node_modules/@supabase/cli-windows-x64/bin/supabase.exe':'node_modules/.bin/supabase');
const env={...process.env};
delete env.SUPABASE_STACK;
delete env.SUPABASE_ACCESS_TOKEN;
const fail=msg=>{console.error(msg);process.exit(1);};
let values;
try{
 const raw=execFileSync(cli,['status','--output','env','--agent','no','--workdir',process.cwd()],{encoding:'utf8',env,stdio:['ignore','pipe','pipe']});
 values=Object.fromEntries(raw.split(/\r?\n/).filter(l=>/^\w+=/.test(l)).map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1).replace(/^"|"$/g,'')];}));
 const loopback=x=>['127.0.0.1','localhost','[::1]'].includes(new URL(x).hostname);
 if(!loopback(values.API_URL)||!loopback(values.DB_URL)||!values.ANON_KEY||!values.SERVICE_ROLE_KEY)throw Error('Not a local stack');
}catch{fail('Local Supabase is unavailable. Open Docker Desktop, start a disposable local Supabase stack, then rerun. No production database was contacted.');}
Object.assign(env,{SUPABASE_URL:values.API_URL,SUPABASE_ANON_KEY:values.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:values.SERVICE_ROLE_KEY,SESSION_SECRET:randomBytes(32).toString('hex'),APP_URL:'http://localhost:3000',E2E_BASE_URL:'http://localhost:3000',HOST:'127.0.0.1',NODE_ENV:'test'});
const run=(cmd,args,label)=>{
 console.log(label);
 const r=spawnSync(cmd,args,{env,stdio:'inherit',windowsHide:true});
 if(r.status!==0)fail(label+' failed. Do not merge/deploy.');
};
// CLI v3: migration up targets the local database by default; never pass --remote.
run(cli,['migration','up','--agent','no','--workdir',process.cwd()],'Apply local migrations');
run(process.execPath,['--import','tsx','scripts/generate-db-types.ts'],'Generate database types from local schema');
const scripts=JSON.parse(readFileSync('package.json','utf8')).scripts;
for(const name of ['test:integration','test:vercel']){
 const args=scripts[name].trim().split(/\s+/);
 if(args.shift()!=='node')fail('Unexpected test command');
 run(process.execPath,args.filter(x=>!x.startsWith('--env-file=')),name+' (local only)');
}
console.log('PASS local database migration and integration gates.');
