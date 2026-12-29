/* In-memory attendance endpoints used ONLY by the local V4 preview server. */
import { randomUUID } from 'node:crypto';
const nowVN = () => {
  const now = new Date();
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23',
  }).formatToParts(now).map(p => [p.type,p.value]));
  return {date:parts.year+'-'+parts.month+'-'+parts.day,time:parts.hour+':'+parts.minute,isoUtc:now.toISOString()};
};
const defaultShift = {shiftName:'Ca hành chính chi nhánh',shiftStart:'08:00',shiftEnd:'17:00',lateThreshold:'08:05',minAttendancePercent:85};
export { nowVN as previewVietnamNow };

export function createAttendancePreview(attendanceRecords, intakeId, profiles) {
  const shift={...defaultShift};
  const base = { learner_id:'learner-1',intake_id:intakeId,membership_id:'membership-0',status:'approved',reviewed_by:'mentor-1',
    reviewed_at:'2026-12-13T04:00:00Z',review_note:'',revision:2,created_at:'2026-12-13T01:00:00Z' };
  const workSchedules = [{...base,id:'qa-schedule-1',weekdays:[1,2,3,4,5],effective_from:'2026-12-13',approved_from:'2026-12-13',note:''}];
  const workExceptions = [{...base,id:'qa-exception-1',work_date:'2026-12-16',reason:'Hỗ trợ hoạt động đào tạo tại chi nhánh.',created_at:'2026-12-15T04:00:00Z',reviewed_at:'2026-12-15T07:00:00Z'}];
  const attendanceCorrections = [];
  const attendanceAuditLogs = [];
  const reply = (body,status=200,changed=true) => ({body,status,changed});
  const fail = (message,status=400) => ({body:{error:'PREVIEW_ATTENDANCE',message},status,changed:false});
  const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(String(date)) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
  const validTime = time => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(time));
  const scheduled = (userId,date) => {
    if(workExceptions.some(x=>x.learner_id===userId&&x.work_date===date&&x.status==='approved'))return true;
    const active = workSchedules.filter(x=>x.learner_id===userId&&x.status==='approved'&&x.approved_from<=date)
      .sort((a,b)=>b.approved_from.localeCompare(a.approved_from)||String(b.reviewed_at).localeCompare(String(a.reviewed_at)))[0];
    return (active?.weekdays||[1,2,3,4,5]).includes(new Date(date+'T12:00:00Z').getUTCDay()||7);
  };
  const scope = (role,userId) => ({
    workSchedules:workSchedules.filter(row=>role==='admin'||row.learner_id===userId),
    workExceptions:workExceptions.filter(row=>role==='admin'||row.learner_id===userId),
    attendanceCorrections:attendanceCorrections.filter(row=>role==='admin'||row.requester_id===userId),
    attendanceAuditLogs:attendanceAuditLogs.filter(row=>role==='admin'||attendanceRecords.some(r=>r.id===row.attendance_id&&r.user_id===userId)),
    systemSettings:[{key:'attendance_shift',value:shift}],
  });
  function handle(role,userId,path,method,data) {
    if(method!=='POST'||!path.startsWith('/api/attendance/'))return null;
    const {date,time,isoUtc}=nowVN();
    const learner=role==='learner';
    const newRequest={learner_id:userId,intake_id:null,membership_id:null,status:'pending',reviewed_by:null,reviewed_at:null,review_note:'',revision:1,created_at:isoUtc};
    if(path==='/api/attendance/work-schedules'&&learner){
      const d=data.weekdays, note=String(data.note||'').trim();
      if(!Array.isArray(d)||!d.length||d.some(n=>!Number.isInteger(n)||n<1||n>7)||new Set(d).size!==d.length||!validDate(data.effectiveFrom)||data.effectiveFrom<date||note.length>1000)return fail('Kiểm tra các thứ đi làm, ngày bắt đầu và ghi chú.');
      if(workSchedules.some(r=>r.learner_id===userId&&r.status==='pending'))return fail('Đang có đề xuất lịch chờ duyệt.',409);
      const schedule={...newRequest,id:randomUUID(),weekdays:[...d].sort(),effective_from:data.effectiveFrom,approved_from:null,note};
      workSchedules.push(schedule);return reply({schedule},201);
    }
    if(path==='/api/attendance/work-exceptions'&&learner){
      const reason=String(data.reason||'').trim();
      if(!validDate(data.date)||data.date<date||reason.length<5||reason.length>1000)return fail('Kiểm tra ngày và lý do ngoại lệ.');
      if(workExceptions.some(r=>r.learner_id===userId&&r.work_date===data.date&&['pending','approved'].includes(r.status)))return fail('Ngày này đã có yêu cầu ngoại lệ.',409);
      const exception={...newRequest,id:randomUUID(),work_date:data.date,reason};
      workExceptions.push(exception);return reply({exception},201);
    }
    const schedulePath=path.match(/^\/api\/attendance\/work-schedules\/([^/]+)\/(withdraw|review)$/);
    if(schedulePath){
      const schedule=workSchedules.find(r=>r.id===schedulePath[1]);
      if(!schedule)return fail('Không tìm thấy lịch.',404);
      const withdrawing=schedulePath[2]==='withdraw';
      if(withdrawing?(!learner||schedule.learner_id!==userId):role!=='admin')return fail('Không có quyền.',403);
      if(schedule.status!=='pending'||schedule.revision!==data.expectedRevision)return fail('Đề xuất đã thay đổi.',409);
      if(!withdrawing&&!['approved','rejected'].includes(data.decision))return fail('Quyết định không hợp lệ.');
      if(!withdrawing&&data.decision==='rejected'&&String(data.reviewNote||'').trim().length<3)return fail('Cần lý do từ chối.');
      Object.assign(schedule,{status:withdrawing?'withdrawn':data.decision,revision:schedule.revision+1,
        reviewed_at:isoUtc,reviewed_by:withdrawing?null:userId,review_note:data.reviewNote||'',
        approved_from:!withdrawing&&data.decision==='approved'?[date,schedule.effective_from].sort().at(-1):null});
      return reply({schedule});
    }
    const exceptionPath=path.match(/^\/api\/attendance\/work-exceptions\/([^/]+)\/decision$/);
    if(exceptionPath){
      const exception=workExceptions.find(r=>r.id===exceptionPath[1]);
      if(!exception)return fail('Không tìm thấy ngoại lệ.',404);
      const withdrawing=data.status==='withdrawn';
      if(withdrawing?(!learner||exception.learner_id!==userId):role!=='admin')return fail('Không có quyền.',403);
      if(exception.status!=='pending'||exception.revision!==data.expectedRevision)return fail('Đề xuất đã thay đổi.',409);
      if(!['withdrawn','approved','rejected'].includes(data.status)||data.status==='rejected'&&String(data.note||'').trim().length<3)return fail('Quyết định không hợp lệ.');
      Object.assign(exception,{status:data.status,revision:exception.revision+1,reviewed_at:isoUtc,reviewed_by:withdrawing?null:userId,review_note:data.note||''});
      return reply({exception});
    }
    if(learner&&(path==='/api/attendance/clock-in'||path==='/api/attendance/clock-out')){
      let record=attendanceRecords.find(r=>r.user_id===userId&&r.work_date===date&&!r.archived);
      if(path.endsWith('/clock-in')){
        if(record)return reply({record},200,false);
        if(!scheduled(userId,date))return fail('Hôm nay nằm ngoài lịch đi làm đã duyệt.');
        record={id:randomUUID(),user_id:userId,intake_id:null,work_date:date,shift_name:shift.shiftName,shift_start:shift.shiftStart,
          shift_end:shift.shiftEnd,late_threshold:shift.lateThreshold,self_clock_in:time,self_clock_out:null,verified_clock_in:null,verified_clock_out:null,
          check_in_status:'Chờ duyệt',check_out_status:'Chưa bấm',conclusion:'Chưa xác nhận',late_minutes:0,archived:false,revision:1};
        attendanceRecords.push(record);return reply({record});
      }
      if(!record)return fail('Bạn chưa bắt đầu ca.');
      if(record.self_clock_out)return reply({record},200,false);
      Object.assign(record,{self_clock_out:time,check_out_status:'Chờ duyệt',revision:record.revision+1});
      return reply({record});
    }
    function log(record, action, before, reason) {
      record.updated_at = isoUtc;
      attendanceAuditLogs.unshift({
        id:randomUUID(), attendance_id:record.id, actor_id:userId, actor_name:'Quản trị SSI',
        action, before_state:before, after_state:JSON.stringify(record), reason, created_at:isoUtc
      });
    }
    if (path === '/api/attendance/manual') {
      const {userId:person, workDate, clockIn, clockOut} = data;
      const reason = String(data.reason || '').trim();
      const evidence = String(data.evidence || '').trim();
      if (role !== 'admin' || person === userId) return fail('Không được bổ sung công.',403);
      if (!profiles.some(p => p.id === person && p.role === 'learner')) return fail('Không tìm thấy học viên.',404);
      if (!validDate(workDate) || workDate > date || !validTime(clockIn)
        || (clockOut != null && (!validTime(clockOut) || clockOut < clockIn))
        || (workDate === date && (clockIn > time || clockOut > time))
        || reason.length < 3 || evidence.length < 3) return fail('Kiểm tra ngày, giờ, căn cứ và lý do bổ sung.');
      if (attendanceRecords.some(r => r.user_id === person && r.work_date === workDate && !r.archived))
        return fail('Ngày này đã có công.',409);
      const record = {
        id:randomUUID(), user_id:person, intake_id:null, work_date:workDate, shift_name:shift.shiftName,
        shift_start:shift.shiftStart, shift_end:shift.shiftEnd, late_threshold:shift.lateThreshold,
        self_clock_in:clockIn, self_clock_out:clockOut ?? null, verified_clock_in:null, verified_clock_out:null,
        check_in_status:'Chờ duyệt', check_out_status:clockOut ? 'Chờ duyệt' : 'Chưa bấm',
        conclusion:'Chưa xác nhận', late_minutes:0, evidence, decision_reason:reason,
        archived:false, revision:1, created_at:isoUtc
      };
      attendanceRecords.push(record);
      log(record, 'Bổ sung công, chưa xác nhận', 'Chưa có', reason);
      return reply({record},201);
    }
    const archive = path.match(/^\/api\/attendance\/([^/]+)\/archive$/);
    if (archive) {
      const record = attendanceRecords.find(r => r.id === archive[1]);
      if (role !== 'admin' || record?.user_id === userId) return fail('Không được xử lý bản ghi này.',403);
      if (!record) return fail('Không tìm thấy bản ghi.',404);
      if (record.revision !== data.expectedRevision) return fail('Bản ghi đã thay đổi.',409);
      if (typeof data.archived !== 'boolean' || String(data.reason || '').trim().length < 3) return fail('Cần lý do.');
      if (!data.archived && attendanceRecords.some(r => r.id !== record.id && !r.archived
        && r.user_id === record.user_id && r.work_date === record.work_date)) return fail('Đã có bản ghi mới.',409);
      const before = JSON.stringify(record);
      Object.assign(record, {
        archived:data.archived, archived_at:data.archived ? isoUtc : null, archived_by:data.archived ? userId : null,
        verified_clock_in:null, verified_clock_out:null, check_in_status:record.self_clock_in ? 'Chờ duyệt' : 'Chưa bấm',
        check_out_status:record.self_clock_out ? 'Chờ duyệt' : 'Chưa bấm', conclusion:'Chưa xác nhận',
        revision:record.revision + 1
      });
      log(record, data.archived ? 'Lưu trữ' : 'Khôi phục, cần duyệt lại', before, data.reason);
      return reply({record});
    }
    const verify=path.match(/^\/api\/attendance\/([^/]+)\/verify$/);
    if(verify){
      if(role!=='admin')return fail('Không có quyền xác nhận.',403);
      const record=attendanceRecords.find(r=>r.id===verify[1]&&!r.archived);
      if(!record)return fail('Không tìm thấy bản ghi.',404);
      if(record.user_id===userId)return fail('Không thể tự xác nhận công.',403);
      if(record.revision!==data.expectedRevision)return fail('Bản ghi đã thay đổi.',409);
      const validStatuses=['Chờ duyệt','Đã xác nhận','Từ chối','Chưa bấm'];
      const inTime=data.verifiedClockIn||null,outTime=data.verifiedClockOut||null;
      if(!validStatuses.includes(data.checkInStatus)||!validStatuses.includes(data.checkOutStatus)||!['schedule','admin_ontime','admin_late'].includes(data.conclusionMode)||
      (data.checkInStatus==='Đã xác nhận'&&!validTime(inTime))||(data.checkOutStatus==='Đã xác nhận'&&(!record.self_clock_out||!validTime(outTime)))||(inTime&&outTime&&inTime>outTime)||
      record.work_date>date||(record.work_date===date&&(inTime>time||outTime>time))||String(data.evidence||'').trim().length<3||String(data.reason||'').trim().length<3||
      (data.checkInStatus==='Đã xác nhận'&&data.conclusionMode==='admin_late'&&(!Number.isInteger(data.lateMinutesOverride)||data.lateMinutesOverride<1)))return fail('Kiểm tra dữ liệu xác nhận.');
      const before=JSON.stringify(record),minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
      const acceptedIn=data.checkInStatus==='Đã xác nhận'&&data.checkOutStatus!=='Từ chối';
      const late=!acceptedIn?0:data.conclusionMode==='admin_late'?data.lateMinutesOverride:data.conclusionMode==='admin_ontime'?0:Math.max(0,minutes(inTime)-minutes(record.late_threshold));
      Object.assign(record,{check_in_status:data.checkInStatus,check_out_status:data.checkOutStatus,verified_clock_in:data.checkInStatus==='Đã xác nhận'?inTime:null,verified_clock_out:data.checkOutStatus==='Đã xác nhận'?outTime:null,check_in_conclusion_mode:data.conclusionMode,late_minutes:late,conclusion:acceptedIn?(late?'Trễ':'Đúng giờ'):'Chưa xác nhận',evidence:data.evidence,decision_reason:data.reason,revision:record.revision+1});
      log(record, 'Xác nhận / Điều chỉnh bảng công', before, data.reason);
      for (const request of attendanceCorrections) {
        if (request.attendance_id !== record.id || request.status !== 'Chờ xử lý') continue;
        const statuses = [request.requested_in && record.check_in_status, request.requested_out && record.check_out_status].filter(Boolean);
        if (statuses.some(s => s === 'Từ chối') || statuses.every(s => s === 'Đã xác nhận')) {
          request.status = statuses.includes('Từ chối') ? 'Từ chối' : 'Đã xử lý';
          request.handled_by = userId;
          request.handled_at = isoUtc;
        }
      }
      return reply({record});
    }
    const direct=path.match(/^\/api\/attendance\/([^/]+)\/correct$/);
    if(direct){
      if(role!=='admin')return fail('Chỉ quản trị được phép sửa bản khai.',403);
      const record=attendanceRecords.find(r=>r.id===direct[1]&&!r.archived);
      if(!record)return fail('Không tìm thấy bản ghi.',404);
      if(record.user_id===userId)return fail('Không thể tự xử lý công của mình.',403);
      if(record.revision!==data.expectedRevision)return fail('Bản ghi đã thay đổi.',409);
      if(!validTime(data.clockIn)||(data.clockOut&&(!validTime(data.clockOut)||data.clockOut<data.clockIn))||record.work_date>date||(record.work_date===date&&(data.clockIn>time||data.clockOut>time))||String(data.reason||'').trim().length<3)return fail('Kiểm tra giờ và lý do.');
      const before=JSON.stringify({clockIn:record.self_clock_in,clockOut:record.self_clock_out,conclusion:record.conclusion});
      Object.assign(record,{self_clock_in:data.clockIn,self_clock_out:data.clockOut||null,verified_clock_in:null,verified_clock_out:null,check_in_status:'Chờ duyệt',check_out_status:data.clockOut?'Chờ duyệt':'Chưa bấm',conclusion:'Chưa xác nhận',revision:record.revision+1});
      attendanceAuditLogs.unshift({id:randomUUID(),attendance_id:record.id,actor_id:userId,actor_name:'Quản trị SSI',action:'Sửa bản khai',before_state:before,after_state:JSON.stringify({clockIn:record.self_clock_in,clockOut:record.self_clock_out,conclusion:record.conclusion}),reason:data.reason.trim(),created_at:isoUtc});
      return reply({record});
    }
    const correctionPath=path.match(/^\/api\/attendance\/([^/]+)\/correction-request$/);
    if(learner&&correctionPath){
      const record=attendanceRecords.find(r=>r.id===correctionPath[1]&&r.user_id===userId&&!r.archived);
      if(!record)return fail('Không tìm thấy bản ghi chấm công.',404);
      const reason=String(data.reason||'').trim(), start=data.requestedIn||record.self_clock_in;
      if(reason.length<5||(!data.requestedIn&&!data.requestedOut)||[data.requestedIn,data.requestedOut].some(t=>t&&!validTime(t))||
        (data.requestedOut&&start&&data.requestedOut<start))return fail('Kiểm tra giờ và lý do điều chỉnh.');
      const correction={id:randomUUID(),attendance_id:record.id,requester_id:userId,requested_in:data.requestedIn||null,requested_out:data.requestedOut||null,reason,status:'Chờ xử lý',created_at:isoUtc};
      record.revision++;
      record.updated_at = isoUtc;
      attendanceCorrections.unshift(correction);return reply({correction},201);
    }
    return null;
  }
  return {scope,handle,shift};
}
