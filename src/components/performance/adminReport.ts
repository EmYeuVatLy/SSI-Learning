import { parseProgramConfig } from '../../../shared/program-config';
import {
  PERFORMANCE_STATUSES, safePercent, type PerformanceReport, type PerformanceFilters, type PerformanceMentor,
} from '../../../shared/performance';
import type { LmsStoreState } from '../../types/lms';

export const mentorStates = ['Hoạt động', 'Có việc quá hạn', 'Chờ duyệt', 'Chưa phân công'];
export const statusLabel = (value: string) => value === 'Thiếu dữ liệu' ? 'Chưa công bố' : value;
const normalize = (text: string) => text.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
const vnDay = (time: string) => new Date(Date.parse(time) + 7 * 3600000).toISOString().slice(0, 10);
export type Comparison = { label: string; target: number | null; value: number | null; note: string };

function weeklyReports(state: LmsStoreState, filters: PerformanceFilters, mentors: PerformanceMentor[], asOf: string) {
  const weeks = new Map<string, {due: number; onTime: number}>();
  const ids = new Set(mentors.map(m => m.id));
  for (const t of state.mentorWorkTasks) {
    if (!ids.has(t.mentorId) || (filters.intakeId && filters.intakeId !== t.intakeId)
      || (filters.courseId && filters.courseId !== t.courseId) || Date.parse(t.dueAt) >= Date.parse(asOf)) continue;
    const day = vnDay(t.dueAt);
    if (day < filters.from || day > filters.to) continue;
    const monday = new Date(day);
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    const key = monday.toISOString().slice(0, 10);
    const week = weeks.get(key) ?? {due: 0, onTime: 0};
    week.due++;
    if (t.submittedAt && Date.parse(t.submittedAt) <= Date.parse(t.dueAt)) week.onTime++;
    weeks.set(key, week);
  }
  const totals = [...weeks.values()];
  if (totals.reduce((n,w)=>n+w.due,0) !== mentors.reduce((n,m)=>n+m.due,0)
    || totals.reduce((n,w)=>n+w.onTime,0) !== mentors.reduce((n,m)=>n+m.reported_on_time,0)) return [];
  return Array.from(weeks).sort(([a],[b]) => a.localeCompare(b)).map(([day,w]) => ({
    label: 'Tuần ' + day.slice(8) + '/' + day.slice(5,7), target: 100, value: safePercent(w.onTime, w.due),
    note: w.onTime + '/' + w.due + ' báo cáo đúng hạn',
  }));
}

// Keep filters, cards, chart and export tied to the same authorized set of people.
export function adminReport(source: PerformanceReport, state: LmsStoreState, filters: PerformanceFilters,
  mentorTab: boolean, search: string, activity: string) {
  const term = normalize(search);
  const users = new Map(state.users.map(u => [u.id, u]));
  const course = state.courses.find(c => c.id === filters.courseId);
  const cohorts = state.cohorts.filter(c => (!filters.intakeId || c.id === filters.intakeId)
    && (!course || course.cohortId === c.id) && (!filters.mentorId || c.mentorIds.includes(filters.mentorId)));
  const assignments = new Map<string, typeof cohorts>();
  const people = source.rows.flatMap(p => {
    const user = users.get(p.id);
    const groups = cohorts.filter(c => user?.membershipPeriods?.some(m => m.intakeId === c.id
      && m.start <= filters.to && (m.end || c.endDate) >= filters.from));
    if (source.scopeModel === 'QA' && !groups.length) return [];
    assignments.set(p.id, groups);
    const intakeCodes = groups.map(c => c.code).join(', ');
    const mentorNames = Array.from(new Set(groups.flatMap(c => c.mentorIds))).map(id => users.get(id)?.name).filter(Boolean).join(', ');
    return [{...p, intakeCodes, mentorNames}];
  });
  // Older local preview servers only return intake assignments, without mentor aggregates.
  const mentors = source.scopeModel === 'QA' && !source.mentors.length
    ? state.users.filter(u => u.role === 'mentor' && cohorts.some(c => c.mentorIds.includes(u.id))).map(u => ({
        id: u.id, name: u.name, code: u.code, learners: people.filter(p => assignments.get(p.id)?.some(c => c.mentorIds.includes(u.id))).length,
        assigned: 0, due: 0, reported_on_time: 0, approved: 0, pending: 0, overdue: 0, reviews: 0,
        meetings: state.mentoringMeetings.filter(m => m.mentorId === u.id && vnDay(m.meetingAt) >= filters.from && vnDay(m.meetingAt) <= filters.to
          && cohorts.some(c => c.id === m.intakeId) && (!course || course.id === m.courseId)).length,
      }))
    : source.mentors;
  const selectedMentors = mentors.map(m => ({...m, activity: m.overdue ? mentorStates[1] : m.pending ? mentorStates[2]
    : cohorts.some(c => c.mentorIds.includes(m.id)) ? mentorStates[0] : mentorStates[3]}))
    .filter(m => !mentorTab || ((!activity || activity === m.activity) && normalize(m.name + ' ' + m.code).includes(term)));
  const ids = new Set(selectedMentors.map(m => m.id));
  const searched = people.filter(p => mentorTab
    ? assignments.get(p.id)?.some(c => c.mentorIds.some(id => ids.has(id)))
    : normalize([p.name, p.code, p.intakeCodes, p.mentorNames].join(' ')).includes(term));
  const rows = searched.filter(p => mentorTab || !filters.status || p.status === filters.status);
  const statuses = PERFORMANCE_STATUSES.map(status => ({status, count: searched.filter(p => p.status === status).length}));
  const scores = rows.flatMap(p => p.kpi == null ? [] : [p.kpi]);
  const sum = (values: number[]) => values.reduce((a,b) => a+b, 0);
  const average = (values: number[]) => values.length ? sum(values)/values.length : null;
  const summary = { learners: rows.length, published: scores.length, kpiAverage: average(scores),
    overdue: sum(rows.map(p => p.assignments_overdue + p.tasks_overdue)),
    pending: sum(rows.map(p => p.journals_pending + p.submissions_pending + (p.quizzes_pending ?? 0)
      + p.attendance_pending + p.schedules_pending + p.exceptions_pending)) };
  const checklist = [sum(rows.map(p => p.checklist_done)), sum(rows.map(p => p.checklist_total))];
  const onTime = sum(selectedMentors.map(m => m.reported_on_time));
  const due = sum(selectedMentors.map(m => m.due));
  const reviews = sum(selectedMentors.map(m => m.reviews));
  const bars: Comparison[] = mentorTab ? weeklyReports(state, filters, selectedMentors, source.asOf) : cohorts.flatMap(c => {
    const group = rows.filter(p => assignments.get(p.id)?.some(a => a.id === c.id));
    if (!group.length) return [];
    // Do not attribute an overall result to the wrong intake for people with multiple memberships.
    const values = group.flatMap(p => p.kpi == null || assignments.get(p.id)?.length !== 1 ? [] : [p.kpi]);
    const version = state.programVersions.find(v => v.id === c.programVersionId);
    let target = null;
    if (version) {
      try { target = parseProgramConfig(version.rawConfig).kpi.passPercent; } catch { /* No valid program threshold. */ }
    }
    return [{label:c.code, target, value:average(values), note:values.length + '/' + group.length + ' học viên có KPI xác định theo đợt'}];
  });
  const size = filters.pageSize ?? 20;
  const total = mentorTab ? selectedMentors.length : rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(filters.page ?? 1, pages);
  const start = (page - 1) * size;
  const report = {...source, summary, statuses, page, pageSize:size, total:rows.length, rows:rows.slice(start,start+size),
    mentors:selectedMentors.slice(start,start+size), mentorTotal:selectedMentors.length};
  const multiIntake = !mentorTab && rows.some(p=>p.kpi!=null && (assignments.get(p.id)?.length ?? 0)>1);
  return { report, bars, checklist, onTime, due, reviews, total, pages, multiIntake };
}
