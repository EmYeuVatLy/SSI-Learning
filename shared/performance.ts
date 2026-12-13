import type {KpiEvaluationSummary} from './kpi';
export const PERFORMANCE_STATUSES=['Đạt','Cần cải thiện','Cần hỗ trợ','Chờ duyệt','Thiếu dữ liệu'] as const;
export interface PerformanceFilters {from:string;to:string;intakeId?:string;courseId?:string;mentorId?:string;learnerId?:string;status?:string;page?:number;pageSize?:number}
export interface PerformanceLearner {id:string;code:string;name:string;kpi:number|null;classification:string|null;period_label:string|null;status:string;checklist_done:number;checklist_total:number;attendance_confirmed:number;attendance_pending:number;assignments_due:number;assignments_on_time:number;assignments_overdue:number;tasks_overdue:number;journals_pending:number;submissions_pending:number;schedules_pending:number;exceptions_pending:number}
export interface PerformanceMentor {id:string;code:string;name:string;learners:number;assigned:number;due:number;reported_on_time:number;approved:number;pending:number;overdue:number;reviews:number;meetings:number}
export interface PerformanceReport {
 asOf:string;trackingSince:string;from:string;to:string;role:string;scopeModel:string;
 summary:{learners:number;published:number;kpiAverage:number|null;overdue:number;pending:number};
 statuses:Array<{status:string;count:number}>;
 trend:Array<{period_code:string;label:string;due:string;count:number;value:number|null}>;
 rows:PerformanceLearner[];total:number;page:number;pageSize:number;mentors:PerformanceMentor[];mentorTotal:number;mentorSummary:{count:number;assigned:number;due:number;onTime:number;approved:number;pending:number;overdue:number;reviews:number;meetings:number};
 intakes:Array<{id:string;code:string;name:string}>;courses:Array<{id:string;code:string;name:string}>;
 detail:null|{learner:PerformanceLearner;kpi:KpiEvaluationSummary|null;kpiSource:string|null;period:string|null;courseId:string|null;
 journals:Array<{id:string;course_id:string;period_label:string;due_at:string;status:string;kpi_published:boolean;published_summary:KpiEvaluationSummary|null}>;
 todo:Array<{id:string;course_id:string|null;title:string;due_at:string;kind:string}>;feedback:Array<{title:string;feedback:string;score:number;max_score:number}>;quizzes:Array<{title:string;total_score:number;max_score:number;status:string}>};
}
export function performanceQuery(filters:PerformanceFilters){const q=new URLSearchParams();for(const [key,value]of Object.entries(filters))if(value!==undefined&&value!=='')q.set(key,String(value));return'?'+q;}
export function safePercent(numerator:number,denominator:number){return denominator>0?Math.round(numerator/denominator*1000)/10:null;}
export function validatePeriod(from:string,to:string){const a=Date.parse(from+'T00:00:00+07:00'),b=Date.parse(to+'T00:00:00+07:00');return Number.isFinite(a)&&Number.isFinite(b)&&a<=b&&b-a<=366*86400000;}
