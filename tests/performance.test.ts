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
