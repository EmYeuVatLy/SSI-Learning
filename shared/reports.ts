export interface ReportSummary {
  intakes:Array<{id:string;code:string;name:string;status:string}>;
  summaryRows:Array<{intakeId:string;intakeCode:string;intakeName:string;intakeStatus:string;activeLearners:number|null;totalLearners:number|null;attendanceConfirmedOnTime:number|null;attendanceConfirmedLate:number|null;avgPublishedKpiPercent:number|null}>;
  asOf:string;
  historical:boolean;
  limitations:string;
}
export interface ReportFilters {from?:string;to?:string;asOf?:string}
export function reportQuery(intakeId?:string,filters:ReportFilters={}){
 const q=new URLSearchParams();if(intakeId)q.set('intakeId',intakeId);
 for(const key of ['from','to','asOf'] as const)if(filters[key])q.set(key,filters[key]);
 const value=q.toString();return value?'?'+value:'';
}
