import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {apiApp} from '../../server/app.ts';
import {DEFAULT_PROGRAM_CONFIG} from '../../shared/templates.ts';
import {getVnNow} from '../../shared/time.ts';

export const rootDb=createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
export interface QaUser {id:string;username:string;password:string;token:string;cookie:string;csrf:string;db:SupabaseClient}
export function api(user:QaUser,path:string,method='GET',body?:unknown){return apiApp.request('http://localhost:3000/api'+path,{method,headers:{host:'localhost:3000',origin:'http://localhost:3000',cookie:user.cookie,'x-csrf-token':user.csrf,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});}
export async function row<T>(result:PromiseLike<{data:T|null;error:{message:string}|null}>):Promise<NonNullable<T>>{const r=await result;if(r.error)throw new Error(r.error.message);assert(r.data);return r.data as NonNullable<T>;}
export async function qaUser(role:'admin'|'learner'|'mentor'|'manager'):Promise<QaUser>{
 const tag=randomUUID();const username=`qa.${tag}`;const password=randomBytes(24).toString('base64url');const email=`${tag}@qa.ssi.invalid`;
 const auth=await rootDb.auth.admin.createUser({email,password,email_confirm:true});assert(auth.data.user);assert.equal(auth.error,null);const id=auth.data.user.id;
 await row(rootDb.from('profiles').insert({id,code:username,full_name:'QA '+role,role,must_change_password:false}).select('id').single());
 await row(rootDb.from('auth_login_aliases').insert({username,user_id:id,technical_email:email}).select('user_id').single());
 const anon=createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_ANON_KEY!,{auth:{persistSession:false}});const signed=await anon.auth.signInWithPassword({email,password});assert(signed.data.session);assert.equal(signed.error,null);
 const token=signed.data.session.access_token;const csrf=randomUUID();
 const db=createClient(process.env.SUPABASE_URL!,process.env.SUPABASE_ANON_KEY!,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false}});
 return {id,username,password,token,csrf,cookie:`ssi_access=${token}; ssi_csrf=${csrf}`,db};
}
export async function createFixture(options:{withWorkSchedule?:boolean}={}){
 const users:QaUser[]=[];const programId=randomUUID();const versionId=randomUUID();let intakeId='';let courseId='';const storagePaths:string[]=[];
 async function cleanup(){
   if(users.length){
     const requests=await rootDb.from('work_schedule_requests').select('id').in('learner_id',users.map(u=>u.id));
     const scheduleKeys=(requests.data??[]).flatMap(r=>['pending','approved','rejected'].map(status=>'work-schedule:'+r.id+':'+status));
     if(scheduleKeys.length)await rootDb.from('notifications').delete().in('event_key',scheduleKeys);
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
     await rootDb.from('mentor_work_tasks').delete().eq('intake_id',intakeId);
     const records=await rootDb.from('attendance_records').select('id').eq('intake_id',intakeId);
     const keys=(records.data??[]).flatMap(r=>['clock-in:'+r.id,'clock-out:'+r.id]);
     if(keys.length)await rootDb.from('notifications').delete().in('event_key',keys);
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
   for(const u of users){const deleted=await rootDb.auth.admin.deleteUser(u.id);if(deleted.error)throw new Error('Không dọn được identity QA: '+deleted.error.message);}
 }
 try{
  for(const role of ['admin','learner','learner','mentor','manager'] as const)users.push(await qaUser(role));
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
  const addLearner=async()=>{const u=await qaUser('learner');users.push(u);return u;};
  return {admin,learner,peer,mentor,manager,programId,versionId,intakeId,courseId,memberships,storagePaths,addLearner,cleanup};
 }catch(error){await cleanup();throw error;}
}
