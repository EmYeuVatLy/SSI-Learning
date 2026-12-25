import { randomUUID } from 'node:crypto';
import { trainingSettingsSchema } from '../shared/program-config.ts';

// These records live only for the lifetime of the two local preview portals.
export function createSettingsPreview({shift,profiles,intake,storage}) {
  const auditLogs=[], managerScopes=[], deliveries=new Map();
  const deadline={dayOfWeek:'Thứ sáu',hour:20,minute:0};
  let failures=0, lastFailureAt=null;
  const log=(actor_id,action,entity_type,entity_id,reason,after_data)=>{
    auditLogs.unshift({id:randomUUID(),actor_id,action,entity_type,entity_id,reason,after_data,server_time:new Date().toISOString()});
  };
  const scope=role=>({
    systemSettings:[{key:'attendance_shift',value:shift},{key:'journal_deadline',value:deadline}],
    ...(role==='admin'?{auditLogs:auditLogs.slice(0,150),managerScopes}:{}),
  });
  function inbox(id,notices) {
    const sent=[...deliveries.values()].filter(n=>n.recipient_id===id).reverse();
    const keys=new Set(sent.map(n=>n.source));
    return [...sent,...notices.filter(n=>!keys.has(n.event_key))];
  }
  function send(w) {
    const {isoUtc,date}=w.serverVnNow;
    const now=Date.parse(isoUtc);
    let remindersCreated=0;
    for(const e of w.enrollments) {
      if(e.status!=='active'||!w.memberships.some(m=>m.user_id===e.user_id && m.status==='Đang tham gia')
        || !profiles.some(p=>p.id===e.user_id && p.account_status==='active')
        || !w.courses.some(c=>c.id===e.course_id && c.status==='Đang mở')) continue;
      function remind(kind,item) {
        const delta=Date.parse(item.due_at)-now;
        if(!Number.isFinite(delta)||delta< -7*86400000||delta>86400000) return;
        const source='due:'+kind+':'+item.id;
        const event_key=source+(kind==='journal'?':'+item.status:'')+':'+date;
        const key=e.user_id+':'+event_key;
        if(deliveries.has(key)) return;
        const due=new Date(item.due_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'});
        deliveries.set(key,{id:randomUUID(),event_key,source,recipient_id:e.user_id,created_at:isoUtc,read_at:null,target_space:'learner',
          title:'Nhắc hạn: '+(item.title||item.period_label),detail:'Hạn nộp: '+due,link_path:'/hoc-vien/khoa-hoc/'+e.course_id});
        remindersCreated++;
      }
      for(const j of w.weeklyJournals) if(j.course_id===e.course_id && j.learner_id===e.user_id && ['Nháp','Mở lại','Yêu cầu sửa'].includes(j.status)) remind('journal',j);
      for(const a of w.assignments) if(a.course_id===e.course_id && !w.submissions.some(s=>s.assignment_id===a.id && s.learner_id===e.user_id && ['Đã nộp','Đã chấm'].includes(s.status))) remind('assignment',a);
      for(const q of w.quizzes) if(q.course_id===e.course_id && !w.attempts.some(a=>a.quiz_id===q.id && a.learner_id===e.user_id && a.status!=='Đang làm')) remind('quiz',q);
    }
    return remindersCreated;
  }
  function handle(role,id,path,method,data,workspace) {
    const operations=path==='/api/admin/operations' && method==='GET';
    const save=path==='/api/admin/settings' && method==='PUT';
    const assign=path==='/api/admin/intakes/'+intake.id+'/managers' && method==='POST';
    const notify=path==='/api/reports/run-reminders' && method==='POST';
    if(!operations && !save && !assign && !notify) return null;
    const fail=(message,status=400)=>({status,body:{message},changed:false});
    if(role!=='admin') return fail('Chỉ quản trị viên được phép thực hiện.',403);
    if(operations) return {status:200,changed:false,body:{
      readiness:{ok:true,checks:{database:true,storage:true}},
      metrics:{databaseBytes:null,...storage(),cron:null,checkedAt:new Date().toISOString()},
      api:{failures,lastFailureAt,scope:'local'},
    }};
    if(save) {
      const validated=trainingSettingsSchema.safeParse(data);
      if(!validated.success) return fail('Cấu hình đào tạo không hợp lệ.');
      for(const [key,value] of Object.entries(validated.data)) {
        Object.assign(key==='attendance_shift'?shift:deadline,value);
        log(id,'UPDATE_SYSTEM_SETTING','system_setting',key,'Cập nhật cấu hình đào tạo',value);
      }
    }
    if(assign) {
      const manager=profiles.find(p=>p.id===data.managerId && p.role==='manager');
      if(!manager || typeof data.isActive!=='boolean' || (data.isActive && manager.account_status!=='active')) return fail('Tài khoản quản lý không hợp lệ.');
      const row=managerScopes.find(m=>m.manager_id===manager.id && m.intake_id===intake.id);
      if(row) row.is_active=data.isActive;
      else managerScopes.push({intake_id:intake.id, manager_id:manager.id,is_active:data.isActive});
      log(id,data.isActive?'ASSIGN_MANAGER':'REVOKE_MANAGER','intake',intake.id,'Cập nhật phạm vi báo cáo tổng hợp',{managerId:manager.id});
    }
    if(notify) {
      const remindersCreated=send(workspace());
      log(id,'SEND_DUE_REMINDERS','notifications','due','Gửi '+remindersCreated+' nhắc hạn mới',{remindersCreated});
      return {status:200,body:{ok:true,remindersCreated},changed:true};
    }
    return {status:200,body:{ok:true},changed:true};
  }
  return {scope,inbox,handle,failure:()=>{failures++;lastFailureAt=new Date().toISOString();}};
}
