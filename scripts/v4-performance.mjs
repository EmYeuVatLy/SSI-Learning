import { isoWeekMonday } from '../shared/internship-policy.ts';
import { PERFORMANCE_STATUSES } from '../shared/performance.ts';

const day = time => new Date(Date.parse(time) + 7*3600000).toISOString().slice(0,10);
const sum = values => values.reduce((a,b)=>a+b,0);
const avg = values => values.length ? sum(values)/values.length : null;

export function previewPerformance(data, query) {
  const {currentUser:me, serverVnNow:now, courses, intakes} = data;
  const from=query.get('from') || now.date.slice(0,7)+'-01', to=query.get('to') || now.date;
  const inRange = date => date>=from && date<=to;
  const matches = (key,id) => !query.get(key) || query.get(key)===id;
  const members = data.memberships.filter(m => matches('intakeId',m.intake_id) && matches('learnerId',m.user_id)
    && m.internship_start_date<=to && (!m.end_date || m.end_date>=from)
    && (me.role==='learner' ? m.user_id===me.id : data.intakeMentors.some(link=>link.intake_id===m.intake_id && matches('mentorId',link.mentor_id)) || !query.get('mentorId')));
  const details = new Map();
  for (const m of members) {
    const user = data.users.find(u=>u.id===m.user_id);
    const enrolled = data.enrollments.filter(e=>e.user_id===m.user_id && e.status==='active' && matches('courseId',e.course_id)).map(e=>e.course_id);
    if (!user || !enrolled.length) continue;
    const mine = row => row.learner_id===user.id && enrolled.includes(row.course_id);
    const weekly = data.weeklyJournals.filter(mine).map(j=>{
      const start = isoWeekMonday(j.period_code);
      return {id:j.id, course_id:j.course_id, period_label:j.period_label, period_code:j.period_code, period_start:start,
        period_end:new Date(Date.parse(start)+6*86400000).toISOString().slice(0,10), due_at:j.due_at, status:j.status,
        kpi_published:j.kpi_published, published_summary:j.kpi_published ? j.kpi_summary : null};
    }).sort((a,b)=>a.period_start.localeCompare(b.period_start));
    const journals = weekly.filter(j=>j.period_start<=to && j.period_end>=from);
    const published = j => j.published_summary?.overallPercent != null;
    const current = journals.filter(published).at(-1), kpi=current?.published_summary ?? null;
    const outside = weekly.filter(j=>published(j) && !journals.includes(j));
    const attendance = data.attendanceRecords.filter(a=>a.user_id===user.id && !a.archived_at && inRange(a.work_date));
    const checklist = data.checklistItems.filter(mine);
    const assignments = data.assignments.filter(a=>enrolled.includes(a.course_id) && inRange(day(a.due_at))).map(a=>{
      const sub = data.submissions.find(s=>s.learner_id===user.id && s.assignment_id===a.id);
      return {id:a.id,course_id:a.course_id,title:a.title,due_at:a.due_at,status:sub?.status??'Chưa nộp',submitted_at:sub?.submitted_at??null,
        is_late:sub?.is_late??null,score_hidden:!!a.is_hidden_score,score:a.is_hidden_score?null:sub?.score??null,max_score:a.max_score,feedback:a.is_hidden_score?null:sub?.feedback??null};
    });
    const due = assignments.filter(a=>Date.parse(a.due_at)<Date.parse(now.isoUtc));
    const quizzes = data.attempts.filter(a=>a.learner_id===user.id && a.submitted_at && inRange(day(a.submitted_at))).flatMap(a=>{
      const q = data.quizzes.find(q=>q.id===a.quiz_id && enrolled.includes(q.course_id));
      return q ? [{quiz_id:q.id,attempt_id:a.id,course_id:q.course_id,title:q.title,total_score:q.is_hidden_score?null:a.total_score,
        max_score:q.max_score??100,status:a.status,score_hidden:!!q.is_hidden_score,submitted_at:a.submitted_at}] : [];
    });
    const journals_pending = journals.filter(j=>j.status==='Đã gửi').length;
    const pending = rows => rows.filter(r=>r.learner_id===user.id && r.status==='pending').length;
    const learner = {id:user.id,name:user.full_name,code:user.code,kpi:kpi?.overallPercent??null,classification:kpi?.classification??null,
      period_label:current?.period_label??null,status:kpi?.classification??(journals_pending?'Chờ duyệt':'Thiếu dữ liệu'),
      checklist_done:checklist.filter(c=>c.status==='Đã duyệt').length,checklist_total:checklist.length,
      attendance_confirmed:attendance.filter(a=>a.check_in_status==='Đã xác nhận'&&a.check_out_status==='Đã xác nhận').length,
      attendance_pending:attendance.filter(a=>a.check_in_status==='Chờ duyệt'||a.check_out_status==='Chờ duyệt').length,
      assignments_due:due.length,assignments_on_time:due.filter(a=>a.submitted_at && Date.parse(a.submitted_at)<=Date.parse(a.due_at)).length,
      assignments_overdue:due.filter(a=>!a.submitted_at).length,tasks_overdue:0,journals_pending,
      submissions_pending:assignments.filter(a=>a.status==='Đã nộp').length,quizzes_pending:quizzes.filter(q=>q.status==='Đã nộp' && q.total_score==null).length,
      schedules_pending:pending(data.workSchedules),exceptions_pending:pending(data.workExceptions)};
    details.set(user.id,{learner,kpi,kpiSource:current?.id??null,period:current?.period_label??null,courseId:current?.course_id??null,
      courseName:courses.find(c=>c.id===current?.course_id)?.name??null,periodCode:current?.period_code??null,
      periodStart:current?.period_start??null,periodEnd:current?.period_end??null,outsidePeriod:{published:outside.length,latestStart:outside.at(-1)?.period_start??null},
      journals,assignments,quizzes,feedback:[],todo:assignments.filter(a=>!a.submitted_at).map(({id,title,course_id,due_at})=>({id,title,course_id,due_at,kind:'Bài tập'}))});
  }
  const all = Array.from(details.values(),d=>d.learner);
  const selected = all.filter(p=>matches('status',p.status));
  const scores = selected.flatMap(p=>p.kpi==null?[]:[p.kpi]);
  const weeks = new Map();
  for (const p of selected) for (const j of details.get(p.id).journals) {
    const value=j.published_summary?.overallPercent;
    if(value==null) continue;
    if(!weeks.has(j.period_code)) weeks.set(j.period_code,{label:j.period_label,due:j.period_start,values:new Map()});
    weeks.get(j.period_code).values.set(p.id,value);
  }
  const mentors = me.role==='admin' ? data.users.filter(u=>u.role==='mentor' && matches('mentorId',u.id)
    && data.intakeMentors.some(a=>a.mentor_id===u.id && matches('intakeId',a.intake_id))).map(u=>({
    id:u.id,code:u.code,name:u.full_name,learners:all.filter(p=>members.some(m=>m.user_id===p.id &&
      data.intakeMentors.some(a=>a.mentor_id===u.id && a.intake_id===m.intake_id))).length,
    assigned:0,due:0,reported_on_time:0,approved:0,pending:0,overdue:0,reviews:0,
    meetings:data.mentoringMeetings.filter(m=>m.mentor_id===u.id && matches('courseId',m.course_id) && inRange(day(m.meeting_at))).length,
  })) : [];
  const page=Number(query.get('page'))||1,pageSize=Number(query.get('pageSize'))||20;
  const slice = rows => rows.slice((page-1)*pageSize,page*pageSize);
  return {asOf:now.isoUtc,trackingSince:intakes[0].start_date,from,to,role:me.role,scopeModel:'intake-assignment',
    summary:{learners:selected.length,published:scores.length,kpiAverage:avg(scores),overdue:sum(selected.map(x=>x.assignments_overdue)),
      pending:sum(selected.map(x=>x.journals_pending+x.submissions_pending+x.quizzes_pending+x.attendance_pending+x.schedules_pending+x.exceptions_pending))},
    statuses:PERFORMANCE_STATUSES.map(status=>({status,count:all.filter(x=>x.status===status).length})),
    trend:Array.from(weeks,([period_code,w])=>({period_code,label:w.label,due:w.due,count:w.values.size,value:avg([...w.values.values()])})),
    rows:slice(selected),total:selected.length,page,pageSize,mentors:slice(mentors),mentorTotal:mentors.length,
    mentorSummary:{count:mentors.length,assigned:0,due:0,onTime:0,approved:0,pending:0,overdue:0,reviews:0,meetings:sum(mentors.map(m=>m.meetings))},
    intakes,courses:courses.map(({id,code,name})=>({id,code,name})),
    detail:details.get(me.role==='learner'?me.id:query.get('learnerId'))??null};
}
