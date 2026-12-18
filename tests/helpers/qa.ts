import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {apiApp} from '../../server/app.ts';
import {DEFAULT_PROGRAM_CONFIG} from '../../shared/templates.ts';
import {getVnNow} from '../../shared/time.ts';
import {assertIsolatedTestTarget} from './safety.ts';
import {mkdir,writeFile,rm} from 'node:fs/promises';
assertIsolatedTestTarget();

export const rootDb=createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
export interface QaUser {id:string;username:string;password:string;token:string;cookie:string;csrf:string;db:SupabaseClient}
export async function api(user:QaUser,path:string,method='GET',body?:unknown){
 if(!['GET','HEAD'].includes(method)){
  assert(user.username.startsWith('qa.'),'Test writes require a generated QA actor');
  const course=/^\/courses\/([a-f0-9-]{36})/.exec(path),intake=/^\/(?:admin\/)?intakes\/([a-f0-9-]{36})/.exec(path),targetUser=/^\/admin\/users\/([a-f0-9-]{36})/.exec(path);
  for(const [table,id,column]of [['courses',course?.[1],'code'],['intakes',intake?.[1],'code'],['profiles',targetUser?.[1],'code']] as const){if(id){const r=await rootDb.from(table).select(column).eq('id',id).maybeSingle();if(r.error)throw r.error;if(r.data)assert(/^(QA-|qa\.)/.test(String((r.data as {code:string}).code)),'Blocked write to a non-QA entity');}}
 }
 return apiApp.request('http://localhost:3000/api'+path,{method,headers:{host:'localhost:3000',origin:'http://localhost:3000',cookie:user.cookie,'x-csrf-token':user.csrf,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
}
export async function row<T>(result:PromiseLike<{data:T|null;error:{message:string}|null}>):Promise<NonNullable<T>>{const r=await result;if(r.error)throw new Error(r.error.message);assert(r.data);return r.data as NonNullable<T>;}
export async function qaUser(role:'admin'|'learner'|'mentor'|'manager'):Promise<QaUser>{
 const tag=randomUUID();const username=`qa.${tag}`;const password=randomBytes(24).toString('base64url');const email=`${tag}@qa.ssi.invalid`;
 const auth=await rootDb.auth.admin.createUser({email,password,email_confirm:true});assert(auth.data.user);assert.equal(auth.error,null);const id=auth.data.user.id;
 await mkdir('.cache/qa-users',{recursive:true});await writeFile(`.cache/qa-users/${id}.json`,JSON.stringify({format:1,id,email,username}));
 await row(rootDb.from('profiles').insert({id,code:username,full_name:'QA '+role,role,must_change_password:false}).select('id').single());
 await row(rootDb.from('auth_login_aliases').insert({username,user_id:id,technical_email:email}).select('user_id').single());
 const anon=createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_ANON_KEY!,{auth:{persistSession:false}});const signed=await anon.auth.signInWithPassword({email,password});assert(signed.data.session);assert.equal(signed.error,null);
 const token=signed.data.session.access_token;const csrf=randomUUID();
 const db=createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_ANON_KEY!,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false}});
 return {id,username,password,token,csrf,cookie:`ssi_access=${token}; ssi_csrf=${csrf}`,db};
}
export async function createFixture(options:{withWorkSchedule?:boolean}={}){
 const users:QaUser[]=[];const programId=randomUUID();const versionId=randomUUID();let intakeId='';let courseId='';const storagePaths:string[]=[];
 const journalPath=`.cache/qa-registry/${programId}.json`;
 const saveJournal=async()=>{await mkdir('.cache/qa-registry',{recursive:true});await writeFile(journalPath,JSON.stringify({format:1,programId,versionId,intakeId,courseId,userIds:users.map(u=>u.id),createdAt:new Date().toISOString()}));};
 await saveJournal();
 async function cleanup(){
   // Fail closed if a journal or in-memory fixture ever points at real data.
   if(users.length){const identities=await row(rootDb.from('profiles').select('id,code').in('id',users.map(u=>u.id)));assert(identities.every(u=>u.code.startsWith('qa.')),'Refusing cleanup of non-QA identity');}
   const ownProgram=await rootDb.from('programs').select('code,created_by').eq('id',programId).maybeSingle();if(ownProgram.error)throw ownProgram.error;if(ownProgram.data)assert(ownProgram.data.code.startsWith('QA-')&&users.some(u=>u.id===ownProgram.data!.created_by),'Refusing cleanup of non-QA program');
   if(users.length){
     const requests=await rootDb.from('work_schedule_requests').select('id').in('learner_id',users.map(u=>u.id));
     const scheduleKeys=(requests.data??[]).flatMap(r=>['pending','approved','rejected'].map(status=>'work-schedule:'+r.id+':'+status));
     if(scheduleKeys.length)await rootDb.from('notifications').delete().in('event_key',scheduleKeys);
     const exceptions=await rootDb.from('work_day_exceptions').select('id').in('learner_id',users.map(u=>u.id));
     const exceptionKeys=(exceptions.data??[]).flatMap(e=>['pending','approved','rejected'].map(status=>'work-exception:'+e.id+':'+status));
     if(exceptionKeys.length)await rootDb.from('notifications').delete().in('event_key',exceptionKeys);
   }
   if(users.length)await rootDb.from('calendar_holidays').delete().in('created_by',users.map(u=>u.id));
   if(users.length)await rootDb.from('calendar_entries').delete().in('owner_id',users.map(u=>u.id));
   if(users.length)await rootDb.from('lifecycle_history').delete().in('user_id',users.map(u=>u.id));
   // A UI test may create extra intakes before failing. All belong to this unique QA version.
   const extra=await row(rootDb.from('intakes').select('id').eq('program_version_id',versionId));
   for(const item of extra.filter(x=>x.id!==intakeId)){
     await rootDb.from('mentor_work_tasks').delete().eq('intake_id',item.id);
     await rootDb.from('attendance_records').delete().eq('intake_id',item.id);
     await rootDb.from('courses').delete().eq('intake_id',item.id);
     await rootDb.from('intake_memberships').delete().eq('intake_id',item.id);
     await rootDb.from('intake_mentors').delete().eq('intake_id',item.id);
     await rootDb.from('intakes').delete().eq('id',item.id);
   }
   if(intakeId){
     const sessions=await rootDb.from('training_sessions').select('id').eq('intake_id',intakeId);
     const registrationKeys=(sessions.data??[]).map(s=>'training-registration:'+s.id);
     if(registrationKeys.length)await rootDb.from('notifications').delete().in('event_key',registrationKeys);
     await rootDb.from('training_sessions').delete().eq('intake_id',intakeId).is('course_id',null);
     await rootDb.from('mentor_work_tasks').delete().eq('intake_id',intakeId);
     const records=await rootDb.from('attendance_records').select('id').in('user_id',users.map(u=>u.id));
     const keys=(records.data??[]).flatMap(r=>['clock-in:'+r.id,'clock-out:'+r.id]);
     if(keys.length)await rootDb.from('notifications').delete().in('event_key',keys);
     await rootDb.from('attendance_records').delete().in('user_id',users.map(u=>u.id));
     await rootDb.from('attendance_records').delete().eq('intake_id',intakeId);
     await rootDb.from('courses').delete().eq('intake_id',intakeId);
     await rootDb.from('intake_memberships').delete().eq('intake_id',intakeId);
     await rootDb.from('intake_mentors').delete().eq('intake_id',intakeId);
     await rootDb.from('intakes').delete().eq('id',intakeId);
   }
   if(storagePaths.length)await rootDb.storage.from('ssi-private-files').remove(storagePaths);
   for(const u of users)await rootDb.from('notification_delivery_ledger').delete().like('job_key',u.id+':%');
   await rootDb.from('program_versions').delete().eq('id',versionId);
   await rootDb.from('programs').delete().eq('id',programId);
   if(users.length){await rootDb.from('practice_event_history').delete().in('learner_id',users.map(x=>x.id));await rootDb.from('audit_logs').delete().in('actor_id',users.map(x=>x.id));await rootDb.from('file_objects').delete().in('owner_id',users.map(x=>x.id));}
   for(const u of users){const deleted=await rootDb.auth.admin.deleteUser(u.id);if(deleted.error)throw new Error('Không dọn được identity QA: '+deleted.error.message);await rm(`.cache/qa-users/${u.id}.json`,{force:true});}
   if(users.length)assert.equal((await row(rootDb.from('profiles').select('id').in('id',users.map(u=>u.id)))).length,0,'QA identities must be removed');
   assert.equal((await row(rootDb.from('intakes').select('id').eq('program_version_id',versionId))).length,0,'QA intakes must be removed');
   await rm(journalPath,{force:true});
 }
 try{
  for(const role of ['admin','learner','learner','mentor','manager'] as const){users.push(await qaUser(role));await saveJournal();}
  const [admin,learner,peer,mentor,manager]=users;const today=getVnNow().date;
  await row(rootDb.from('programs').insert({id:programId,code:'QA-'+randomUUID(),name:'Chương trình QA',created_by:admin.id}).select('id').single());
  await row(rootDb.from('program_versions').insert({id:versionId,program_id:programId,version_code:'QA-v1',title:'Chương trình kiểm thử',effective_from:today,status:'Đang áp dụng',config:DEFAULT_PROGRAM_CONFIG,created_by:admin.id}).select('id').single());
  const intakeRes=await api(admin,'/intakes','POST',{code:'QA-'+randomUUID().slice(0,8),name:'Đợt kiểm thử tự động',programVersionId:versionId,startDate:today,endDate:'2027-12-31',status:'Đang diễn ra'});
  const intakeBody=await intakeRes.json();assert.equal(intakeRes.status,201,JSON.stringify(intakeBody));intakeId=intakeBody.intake.id;
  const courseRes=await api(admin,'/courses','POST',{code:'QA-'+randomUUID().slice(0,8),name:'Khóa kiểm thử tự động',intakeId,startDate:today,endDate:'2027-12-31'});const courseBody=await courseRes.json();assert.equal(courseRes.status,201,JSON.stringify(courseBody));courseId=courseBody.course.id;
  const memberships=await row(rootDb.from('intake_memberships').insert([learner,peer].map(u=>({user_id:u.id,intake_id:intakeId,program_version_id:versionId,internship_start_date:today,training_start_date:today,roadmap_start_date:today}))).select());
  // Workflow fixtures explicitly approve all weekdays, so real-clock tests can
  // run on weekends. Production users retain the Monday-Friday default.
  if(options.withWorkSchedule!==false)await row(rootDb.from('work_schedule_requests').insert(memberships.map(m=>({membership_id:m.id,learner_id:m.user_id,intake_id:intakeId,weekdays:[1,2,3,4,5,6,7],effective_from:today,approved_from:today,status:'approved',reviewed_by:admin.id,reviewed_at:new Date().toISOString(),review_note:'QA: lịch đã được admin chấp thuận'}))).select('id'));
  await row(rootDb.from('intake_mentors').insert({intake_id:intakeId,mentor_id:mentor.id,assigned_by:admin.id}).select('id').single());
  const enroll=await api(admin,`/courses/${courseId}/enroll-bulk`,'POST',{userIds:[learner.id,peer.id]});assert.equal(enroll.status,200,JSON.stringify(await enroll.json()));
  await saveJournal();
  const addLearner=async()=>{const u=await qaUser('learner');users.push(u);await saveJournal();return u;};
  return {admin,learner,peer,mentor,manager,programId,versionId,intakeId,courseId,memberships,storagePaths,addLearner,cleanup};
 }catch(error){await cleanup();throw error;}
}
