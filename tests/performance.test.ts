import{test}from'node:test';import assert from'node:assert/strict';import{performanceQuery,safePercent,validatePeriod,performancePeriod,missingKpiReason}from'../shared/performance.ts';import{performanceCsv}from'../shared/performanceCsv.ts';import type{PerformanceReport}from'../shared/performance.ts';
test('performance ratios preserve missing denominator and Vietnamese midnight interval',()=>{assert.equal(safePercent(0,0),null);assert.equal(safePercent(0,3),0);assert.equal(safePercent(2,3),66.7);assert(validatePeriod('2026-12-31','2027-01-01'));assert(!validatePeriod('2026-12-13','2026-12-12'));assert(!validatePeriod('2020-01-01','2026-12-13'));assert(performanceQuery({from:'2026-12-13',to:'2026-12-13',status:'Chờ duyệt'}).includes('status='))});
test('snapshot CSV keeps zero and null distinct and neutralizes formula identifiers',()=>{const r={from:'2026-12-13',to:'2026-12-13',asOf:'2026-12-13T00:00:00Z',page:1,summary:{published:1,learners:2},rows:[{code:'=HYPERLINK("x")',name:'@unsafe',kpi:0,status:'Cần hỗ trợ',checklist_done:0,checklist_total:0,assignments_due:0,assignments_on_time:0,assignments_overdue:0,tasks_overdue:0,attendance_confirmed:0,attendance_pending:1}]}as PerformanceReport;const csv=performanceCsv(r,{from:r.from,to:r.to});assert(csv.startsWith('\uFEFF'));assert(csv.includes("'=HYPERLINK"));assert(csv.includes("'@unsafe"));assert(csv.includes('"0"'));assert(!csv.includes('private_notes'))});
test('date presets handle year boundary and leap month without client timezone arithmetic',()=>{
 assert.deepEqual(performancePeriod('2027-01-01','month'),{from:'2027-01-01',to:'2027-01-01'});
 assert.deepEqual(performancePeriod('2027-01-01','previous-month'),{from:'2026-12-01',to:'2026-12-31'});
 assert.deepEqual(performancePeriod('2028-03-31','previous-month'),{from:'2028-02-01',to:'2028-02-29'});
 assert.deepEqual(performancePeriod('2027-01-01','30-days'),{from:'2026-12-03',to:'2027-01-01'});
});
test('missing KPI copy separates pending review, incomplete publication, draft and a different period',()=>{
 const d={journals:[],outsidePeriod:{published:0,latestStart:null}} as unknown as NonNullable<PerformanceReport['detail']>;
 assert.match(missingKpiReason(d),/Chưa có nhật ký/);
 d.outsidePeriod!.published=1;assert.match(missingKpiReason(d),/kỳ khác/);
 d.journals=[{status:'Nháp',kpi_published:false}] as typeof d.journals;assert.match(missingKpiReason(d),/nháp hoặc cần sửa/);
 d.journals[0].status='Đã gửi';assert.match(missingKpiReason(d),/chờ người phụ trách duyệt/);
 d.journals[0].status='Đã duyệt';d.journals[0].kpi_published=true;assert.match(missingKpiReason(d),/chưa có điểm KPI hợp lệ/);
});

import { adminReport } from '../src/components/performance/adminReport.ts';
import type { LmsStoreState } from '../src/types/lms.ts';

const period = {from:'2026-12-01', to:'2026-12-25', pageSize:1};
const membershipPeriods = [{intakeId:'a', start:'2026-12-01', end:null}];
const workspace = {
  courses:[], programVersions:[{id:'v',rawConfig:{kpi:{passPercent:92}}}],
  cohorts:[{id:'a',code:'K01',mentorIds:['m'],endDate:'2027-03-31',programVersionId:'v'}],
  users:[{id:'1',membershipPeriods},{id:'2',membershipPeriods},{id:'m',name:'Mentor A'}],
  mentorWorkTasks:[
    {mentorId:'m',intakeId:'a',dueAt:'2026-12-13T17:30:00Z',submittedAt:'2026-12-13T17:00:00Z'},
    {mentorId:'m',intakeId:'a',dueAt:'2026-12-15T17:30:00Z',submittedAt:null},
    {mentorId:'m',intakeId:'a',dueAt:'2026-12-25T10:00:00Z',submittedAt:null},
  ],
} as unknown as LmsStoreState;
const counts = {assignments_overdue:0,tasks_overdue:0,journals_pending:0,submissions_pending:0,
  attendance_pending:0,schedules_pending:0,exceptions_pending:0,checklist_total:10};
const report = {asOf:'2026-12-25T06:00:00Z',rows:[
  {...counts,id:'1',name:'Đỗ An',code:'TTS01',kpi:0,status:'Cần hỗ trợ',checklist_done:5,attendance_pending:2},
  {...counts,id:'2',name:'Bảo Linh',code:'TTS02',kpi:null,status:'Thiếu dữ liệu',checklist_done:1}],
  mentors:[{id:'m',name:'Mentor A',code:'HD01',reported_on_time:1,due:2,assigned:3,overdue:1,reviews:4}],
} as unknown as PerformanceReport;

test('admin aggregates all pages, keeps a zero score and searches Vietnamese names without accents',()=>{
  const view = adminReport(report,workspace,{...period,page:2},false,'','');
  assert.equal(view.pages,2);
  assert.equal(view.report.rows[0].code,'TTS02');
  assert.deepEqual(view.report.summary,{learners:2,published:1,kpiAverage:0,overdue:0,pending:2});
  assert.deepEqual(view.checklist,[6,20]);
  assert.equal(view.bars[0].target,92);
  assert.equal(view.bars[0].value,0);
  const filtered = adminReport(report,workspace,period,false,'do an','');
  assert.equal(filtered.total,1);
  assert.equal(filtered.report.rows[0].mentorNames,'Mentor A');
  const unpublished = adminReport(report,workspace,{...period,status:'Thiếu dữ liệu'},false,'','');
  assert.equal(unpublished.report.summary.kpiAverage,null);
  assert.equal(unpublished.report.statuses.reduce((n,s)=>n+s.count,0),2);
  assert.deepEqual(unpublished.checklist,[1,10]);
});

test('mentor chart uses Vietnamese Monday and excludes future deadlines and unassigned learners',()=>{
  const view = adminReport(report,workspace,period,true,'HD01','');
  assert.equal(view.report.summary.learners,2);
  assert.equal(view.report.mentors[0].activity,'Có việc quá hạn');
  assert.deepEqual(view.bars,[{label:'Tuần 14/12',target:100,value:50,note:'1/2 báo cáo đúng hạn'}]);
  assert.equal(adminReport(report,workspace,period,true,'','Hoạt động').total,0);
  assert.deepEqual(adminReport(report,{...workspace,mentorWorkTasks:[]},period,true,'','').bars,[]);
});
