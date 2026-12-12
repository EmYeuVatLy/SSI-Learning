import 'dotenv/config';
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createClient} from '@supabase/supabase-js';
import {createFixture,api,row,rootDb} from '../tests/helpers/qa.ts';
import {backupLocal,verifyBackup,exec,tableCounts,within,sha} from './lib/local-backup.ts';

// Only this named disposable lab may be restored. No caller-supplied container or DB URL.
const lab=path.resolve('.review/restore-lab');
const target='supabase_db_ssi-training-restore-lab';
const cli=path.resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
const exclude='studio,realtime,edge-runtime,logflare,vector,imgproxy,supavisor';
await mkdir(path.join(lab,'supabase'),{recursive:true});
const sourceConfig=await readFile('supabase/config.jsonc','utf8');
await writeFile(path.join(lab,'supabase/config.jsonc'),sourceConfig.replace('"ssi-training-web"','"ssi-training-restore-lab"').replaceAll('543','553'));
console.log('Khởi động môi trường phục hồi cô lập ở cổng 55321/55322.');
await exec(cli,['start','--workdir',lab,'--exclude',exclude],{maxBuffer:10*1024*1024});
const rawEnv=await exec(cli,['status','--workdir',lab,'--output','env']);
const values=Object.fromEntries(rawEnv.stdout.split(/\r?\n/).filter(l=>/^\w+=/.test(l)).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1).replace(/^"|"$/g,'')];}));
const labUrl=values.API_URL;
assert(new URL(labUrl).port==='55321');
const restoredAdmin=createClient(labUrl,values.SERVICE_ROLE_KEY,{auth:{persistSession:false}});
const f=await createFixture();let directory='';
try{
 const assignment=await row<{id:string}>(rootDb.from('assignments').insert({course_id:f.courseId,title:'QA phục hồi',due_at:new Date(Date.now()+86400000).toISOString()}).select('id').single());
 const bytes=Buffer.from('SSI restore verification '+crypto.randomUUID());
 const intent=await api(f.learner,'/files/upload-url','POST',{originalName:'restore-proof.txt',mimeType:'text/plain',sizeBytes:bytes.length,entityType:'assignment_submission',entityId:assignment.id,courseId:f.courseId});const upload=await intent.json();assert.equal(intent.status,200);f.storagePaths.push(upload.file.storage_path);
 assert((await fetch(upload.signedUrl,{method:'PUT',headers:{'content-type':'text/plain'},body:bytes})).ok);
 assert.equal((await api(f.learner,`/files/${upload.file.id}/complete`,'POST')).status,200);
 assert.equal((await api(f.learner,`/assignments/${assignment.id}/submit`,'POST',{text:'Bài nộp kiểm tra phục hồi',attachments:[{fileId:upload.file.id,name:'restore-proof.txt'}]})).status,200);
 const alias=await row<{technical_email:string}>(rootDb.from('auth_login_aliases').select('technical_email').eq('user_id',f.learner.id).single());
 directory=path.resolve('backups','restore-drill-'+new Date().toISOString().replaceAll(':','-'));
 const manifest=await backupLocal(rootDb,directory);await verifyBackup(directory);
 console.log('Đã kiểm tra checksum nguồn; bắt đầu phục hồi vào lab riêng.');
 assert(target.endsWith('-restore-lab'));
 await exec('docker',['cp',within(directory,'database.dump'),target+':/tmp/ssi-restore.dump']);
 // Restore into an empty database. Template databases and source containers are untouched.
 // --clean is only permitted in the fixed disposable target above.
 const restored=await exec('docker',['exec',target,'pg_restore','-U','supabase_admin','-d','postgres','--clean','--if-exists','--exit-on-error','/tmp/ssi-restore.dump'],{maxBuffer:10*1024*1024});
 assert(!restored.stderr.includes('ERROR:'));
 const actual=await tableCounts(target);assert.deepEqual(actual,manifest.counts,'Table counts must match before making new Auth sessions');
 for(const file of manifest.files){
   const body=await readFile(within(directory,file.localPath));
   const uploaded=await restoredAdmin.storage.from('ssi-private-files').upload(file.storagePath,body,{contentType:file.mime,upsert:true});
   if(uploaded.error)throw new Error(uploaded.error.message);
 }
 // A real container restart prevents a warm cache from masquerading as persistent data.
 await exec('docker',['restart',target,'supabase_auth_ssi-training-restore-lab','supabase_rest_ssi-training-restore-lab','supabase_storage_ssi-training-restore-lab']);
 let signed;
 for(let n=0;n<20;n++){
   const client=createClient(labUrl,values.ANON_KEY,{auth:{persistSession:false}});
   signed=await client.auth.signInWithPassword({email:alias.technical_email,password:f.learner.password});
   if(signed.data.session)break;
   await new Promise(resolve=>setTimeout(resolve,1000));
 }
 assert(signed?.data.session,'Restored Auth must sign in after restart');
 const jwt=signed.data.session.access_token;
 const userDb=createClient(labUrl,values.ANON_KEY,{global:{headers:{Authorization:'Bearer '+jwt}},auth:{persistSession:false}});
 const profile=await userDb.from('profiles').select('id,role').eq('id',f.learner.id).single();assert.equal(profile.data?.role,'learner');
 let stored=await userDb.storage.from('ssi-private-files').download(upload.file.storage_path);
 for(let n=0;stored.error && n<20;n++){await new Promise(resolve=>setTimeout(resolve,1000));stored=await userDb.storage.from('ssi-private-files').download(upload.file.storage_path);}
 if(stored.error)throw new Error(stored.error.message);
 assert.equal(sha(new Uint8Array(await stored.data.arrayBuffer())),sha(bytes),'Restored signed-in user must read identical private file bytes');
 const result={verifiedAt:new Date().toISOString(),sourceUntouched:true,restoredTables:Object.keys(actual).length,verifiedFiles:manifest.files.length,dumpSha256:manifest.dumpSha256,authLoginAfterRestart:true,privateFileAfterRestart:true};
 await writeFile('.review/restore-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await f.cleanup();await exec(cli,['stop','--workdir',lab]);}
