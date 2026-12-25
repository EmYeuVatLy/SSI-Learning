import type {KpiEvaluationSummary} from './kpi';
export const PERFORMANCE_STATUSES=['Đạt','Cần cải thiện','Cần hỗ trợ','Chờ duyệt','Thiếu dữ liệu'] as const;
export interface PerformanceFilters {from:string;to:string;intakeId?:string;courseId?:string;mentorId?:string;learnerId?:string;status?:string;page?:number;pageSize?:number}
export interface PerformanceLearner {intakeCodes?:string;mentorNames?:string;id:string;code:string;name:string;kpi:number|null;classification:string|null;period_label:string|null;status:string;checklist_done:number;checklist_total:number;attendance_confirmed:number;attendance_pending:number;assignments_due:number;assignments_on_time:number;assignments_overdue:number;tasks_overdue:number;journals_pending:number;submissions_pending:number;quizzes_pending?:number;schedules_pending:number;exceptions_pending:number}
export interface PerformanceMentor {activity?:string;id:string;code:string;name:string;learners:number;assigned:number;due:number;reported_on_time:number;approved:number;pending:number;overdue:number;reviews:number;meetings:number}
export interface PerformanceReport {
 asOf:string;trackingSince:string;from:string;to:string;role:string;scopeModel:string;journalPeriodBasis?:string;
 summary:{learners:number;published:number;kpiAverage:number|null;overdue:number;pending:number};
 statuses:Array<{status:string;count:number}>;
 trend:Array<{period_code:string;label:string;due:string;count:number;value:number|null}>;
 rows:PerformanceLearner[];total:number;page:number;pageSize:number;mentors:PerformanceMentor[];mentorTotal:number;mentorSummary:{count:number;assigned:number;due:number;onTime:number;approved:number;pending:number;overdue:number;reviews:number;meetings:number};
 intakes:Array<{id:string;code:string;name:string}>;courses:Array<{id:string;code:string;name:string}>;
 detail:null|{learner:PerformanceLearner;kpi:KpiEvaluationSummary|null;kpiSource:string|null;period:string|null;courseId:string|null;courseName?:string|null;periodCode?:string|null;periodStart?:string|null;periodEnd?:string|null;kpiDemo?:boolean;
 outsidePeriod?:{published:number;latestStart:string|null};
 assignments?:Array<{id:string;course_id:string;title:string;due_at:string;status:string;submitted_at:string|null;is_late:boolean|null;score_hidden:boolean;score:number|null;max_score:number;feedback:string|null}>;
 journals:Array<{id:string;course_id:string;period_label:string;period_code?:string;period_start?:string;period_end?:string;due_at:string;status:string;kpi_published:boolean;published_summary:KpiEvaluationSummary|null}>;
 todo:Array<{id:string;course_id:string|null;title:string;due_at:string;kind:string}>;feedback:Array<{title:string;feedback:string;score:number;max_score:number}>;quizzes:Array<{quiz_id?:string;attempt_id?:string;course_id?:string;title:string;total_score:number|null;max_score:number;status:string;score_hidden?:boolean;submitted_at?:string}>};
}
export function performanceQuery(filters:PerformanceFilters){const q=new URLSearchParams();for(const [key,value]of Object.entries(filters))if(value!==undefined&&value!=='')q.set(key,String(value));return'?'+q;}
export function safePercent(numerator:number,denominator:number){return denominator>0?Math.round(numerator/denominator*1000)/10:null;}
export function validatePeriod(from:string,to:string){const a=Date.parse(from+'T00:00:00+07:00'),b=Date.parse(to+'T00:00:00+07:00');return Number.isFinite(a)&&Number.isFinite(b)&&a<=b&&b-a<=366*86400000;}
export function performancePeriod(today:string,preset:'month'|'previous-month'|'30-days'){
 const end=new Date(today+'T12:00:00Z'),start=new Date(end);
 if(preset==='month')return{from:today.slice(0,7)+'-01',to:today};
 if(preset==='30-days'){start.setUTCDate(start.getUTCDate()-29);return{from:start.toISOString().slice(0,10),to:today};}
 start.setUTCDate(1);end.setUTCDate(0);start.setUTCMonth(start.getUTCMonth()-1);return{from:start.toISOString().slice(0,10),to:end.toISOString().slice(0,10)};
}
export function missingKpiReason(d:NonNullable<PerformanceReport['detail']>){
 if(d.journals.some(j=>j.status==='Đã gửi'||j.status==='Chờ duyệt'))return'Nhật ký đã gửi, đang chờ người phụ trách duyệt và công bố KPI.';
 if(d.journals.some(j=>j.kpi_published))return'Nhật ký đã công bố nhưng chưa có điểm KPI hợp lệ. Người phụ trách cần kiểm tra các chỉ số còn thiếu.';
 if(d.journals.length)return'Nhật ký trong kỳ còn ở trạng thái nháp hoặc cần sửa. Hoàn thiện và gửi duyệt để có KPI công bố.';
 if(d.outsidePeriod?.published)return'Có KPI đã công bố ở kỳ khác, ngoài khoảng ngày đang chọn.';
 return'Chưa có nhật ký cho các tuần trong khoảng ngày này. Tạo và gửi nhật ký trong khóa học để người phụ trách duyệt.';
}
