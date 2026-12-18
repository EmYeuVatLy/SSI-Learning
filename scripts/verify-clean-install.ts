import 'dotenv/config';import assert from 'node:assert/strict';import {mkdir,readFile,writeFile,cp,readdir} from 'node:fs/promises';import path from 'node:path';import {randomUUID} from 'node:crypto';
import {exec} from './lib/local-backup.ts';
const project='ssi-install-'+randomUUID().slice(0,8),lab=path.resolve('.review/migration-lab',project),cli=path.resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
const migrationCount=(await readdir('supabase/migrations')).filter(name=>name.endsWith('.sql')).length;
await mkdir(path.join(lab,'supabase'),{recursive:true});
const config=await readFile('supabase/config.jsonc','utf8');await writeFile(path.join(lab,'supabase/config.jsonc'),config.replace('"ssi-training-web"',JSON.stringify(project)).replaceAll('543','563'));
await cp('supabase/migrations',path.join(lab,'supabase/migrations'),{recursive:true});
await exec(cli,['start','--workdir',lab,'--exclude','studio,realtime,edge-runtime,logflare,vector,imgproxy,supavisor'],{maxBuffer:8*1024*1024});
try{
 const applied=await exec(cli,['migration','up','--workdir',lab],{maxBuffer:8*1024*1024});
 await writeFile('.review/clean-install-migrations.log',applied.stdout);
 const status=await exec(cli,['status','--workdir',lab,'--output','env']);const values=Object.fromEntries(status.stdout.split(/\r?\n/).filter(l=>/^\w+=/.test(l)).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1).replace(/^"|"$/g,'')];}));
 assert.equal(new URL(values.API_URL).port,'56321');
 process.env.SUPABASE_URL=values.API_URL;process.env.SUPABASE_ANON_KEY=values.ANON_KEY;process.env.SUPABASE_SERVICE_ROLE_KEY=values.SERVICE_ROLE_KEY;
 const {createFixture,api,row,rootDb}=await import('../tests/helpers/qa.ts');const f=await createFixture();
 try{
  const workspace=await api(f.learner,'/workspace');const body=await workspace.json();assert.equal(workspace.status,200,JSON.stringify(body));assert.equal(body.checklistItems.length,20);assert.equal(body.users.length,1);
  const assignment=await row<{id:string}>(rootDb.from('assignments').insert({course_id:f.courseId,title:'QA cài mới',due_at:new Date(Date.now()+86400000).toISOString()}).select('id').single());
  const intent=await api(f.learner,'/files/upload-url','POST',{originalName:'fresh.txt',mimeType:'text/plain',sizeBytes:5,entityType:'assignment_submission',entityId:assignment.id,courseId:f.courseId});const upload=await intent.json();assert.equal(intent.status,200,JSON.stringify(upload));f.storagePaths.push(upload.file.storage_path);
  assert((await fetch(upload.signedUrl,{method:'PUT',headers:{'content-type':'text/plain'},body:'fresh'})).ok);assert.equal((await api(f.learner,`/files/${upload.file.id}/complete`,'POST')).status,200);
  const sent=await api(f.learner,`/assignments/${assignment.id}/submit`,'POST',{text:'Bài nộp trên cài đặt mới',attachments:[{fileId:upload.file.id,name:'fresh.txt'}]});const submitted=await sent.json();assert.equal(sent.status,200,JSON.stringify(submitted));
  const graded=await api(f.mentor,`/submissions/${submitted.submission.id}/grade`,'POST',{score:0,feedback:'QA cài mới'});assert.equal(graded.status,200,JSON.stringify(await graded.json()));
  const today=(await import('../shared/time.ts')).getVnNow().date;
  const perf=await api(f.learner,'/performance?from='+today+'&to='+today);const perfBody=await perf.json();assert.equal(perf.status,200,JSON.stringify(perfBody));assert.equal(perfBody.detail.learner.id,f.learner.id);assert(perfBody.trackingSince);
  const history=await exec('docker',['exec','supabase_db_'+project,'psql','-U','postgres','-d','postgres','-Atc','SELECT count(*) FROM supabase_migrations.schema_migrations']);assert.equal(Number(history.stdout.trim()),migrationCount);
  const result={verifiedAt:new Date().toISOString(),freshStack:true,migrationsApplied:migrationCount,realAuth:true,rlsIsolation:true,privateStorageUpload:true,submissionAndGrading:true,performanceReport:true};await writeFile('.review/clean-install-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{await f.cleanup();}
}finally{await exec(cli,['stop','--workdir',lab]);}
