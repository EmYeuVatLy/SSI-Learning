import {KPI_DEFINITIONS,evaluateSingleWeekKpi,type KpiMetricsInput,type KpiTypeKey,type KpiThresholds} from './kpi.ts';
import {TEMPLATE_ROADMAP_PHASES,type TemplateRoadmapPhase} from './templates.ts';
import {computeRoadmapWeekInfo,getVnSundayDeadlineIso} from './time.ts';
export const WEEK_DAYS=['Thứ hai','Thứ ba','Thứ tư','Thứ năm','Thứ sáu','Thứ bảy','Chủ nhật'] as const;
const DAY_MS=86400000;
export function isoWeekMonday(code:string):string{
 const match=/^(20\d{2}|21\d{2})-W(0[1-9]|[1-4]\d|5[0-3])$/.exec(code);if(!match)throw Error('Mã tuần cần đúng YYYY-Www, ví dụ 2026-W50.');
 const year=Number(match[1]);const week=Number(match[2]);const jan4=new Date(Date.UTC(year,0,4));
 const monday=new Date(jan4.getTime()-((jan4.getUTCDay()+6)%7)*DAY_MS+(week-1)*7*DAY_MS).toISOString().slice(0,10);
 if(computeRoadmapWeekInfo(monday,monday).calendarWeekCode!==code)throw Error('Tuần ISO không tồn tại trong năm đã chọn.');
 return monday;
}
export function journalPeriod(code:string,startDate:string,today:string,deadline:{dayOfWeek?:string;hour?:number;minute?:number}={}){
 const monday=isoWeekMonday(code);const end=new Date(monday+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+6);
 if(monday>today || end.toISOString().slice(0,10)<startDate)throw Error('Tuần nhật ký nằm ngoài thời gian lộ trình đã bắt đầu.');
 const day=deadline.dayOfWeek??'Chủ nhật';const index=WEEK_DAYS.indexOf(day as typeof WEEK_DAYS[number]);if(index<0)throw Error('Thứ của hạn nhật ký không hợp lệ.');
 const due=new Date(monday+'T00:00:00Z');due.setUTCDate(due.getUTCDate()+(index===6?6:7+index));
 const info=computeRoadmapWeekInfo(startDate,monday);
 return {...info,monday,sunday:end.toISOString().slice(0,10),dueAt:getVnSundayDeadlineIso(due.toISOString().slice(0,10),deadline.hour??20,deadline.minute??0)};
}
export function evaluatePeriodKpi(params:{input:KpiMetricsInput;week:number;priorPeriods?:Array<{week:number;input:KpiMetricsInput;approved:boolean}>;checklistApprovedCount:number;checklistTotalApplicable:number;approvedByMentor:boolean;thresholds?:KpiThresholds;phases?:TemplateRoadmapPhase[]}){
 const phase=(params.phases??TEMPLATE_ROADMAP_PHASES).find(x=>params.week>=x.weekFrom&&params.week<=x.weekTo);if(!phase)throw Error('Chưa có giai đoạn áp dụng cho tuần này.');
 const input:KpiMetricsInput={};const targets:Partial<Record<KpiTypeKey,number>>={};
 for(const def of KPI_DEFINITIONS){
  const target=phase.targets[def.key];const entry=params.input[def.key];
  if(target===undefined){input[def.key]={notApplicable:true};continue;}
  targets[def.key]=target;
  if(def.key==='new_vips'||def.key==='new_accounts'){
   const periods=Array.from({length:params.week-phase.weekFrom+1},(_,i)=>i+phase.weekFrom).map(week=>week===params.week?params.input:params.priorPeriods?.find(p=>p.week===week&&p.approved)?.input);
   const values=periods.map(p=>p?.[def.key]);const complete=values.every(e=>e && !e.notApplicable && e.value!=null && Number.isFinite(e.value));
   input[def.key]={value:complete?values.reduce((s,e)=>s+e!.value!,0):null};
   targets[def.key]=target*(params.week-phase.weekFrom+1)/(phase.weekTo-phase.weekFrom+1);
  }else if(entry?.notApplicable){input[def.key]={value:null,rangeText:entry.rangeText};}
  else if(def.rule==='weighted_avg'){
   const weight=entry?.weightCount;
   input[def.key]={...entry,value:entry?.numerator!=null&&entry.denominator!=null&&entry.denominator>0?entry.numerator/entry.denominator:weight!=null&&weight>0?entry?.value??null:null};
  }else if(def.rule==='ratio'){
   input[def.key]={...entry,value:null};
  }else input[def.key]=entry??{value:null};
 }
 const result=evaluateSingleWeekKpi({...params,input,targets});
 return {...result,phase:{order:phase.order,title:phase.title,weekFrom:phase.weekFrom,weekTo:phase.weekTo},roadmapWeek:params.week,scoringRule:'Trung bình bằng nhau của các tỷ lệ mục tiêu áp dụng, giới hạn 100%; thiếu số liệu hoặc tuần chưa duyệt không công bố.'};
}
