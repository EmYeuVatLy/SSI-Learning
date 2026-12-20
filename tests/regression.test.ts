import test from 'node:test';
import {stableShuffle} from '../shared/shuffle.ts';
import assert from 'node:assert/strict';
import {orderCourses} from '../shared/course-order.ts';

test('Numbered learner courses retain learning order despite database UUID order',()=>{
 const input=[6,3,5,1,4,2,10].map(n=>({id:'id-'+n,name:`${String(n).padStart(2,'0')}. Khóa học`,code:`SSI-${n}`}));
 assert.deepEqual(orderCourses(input).map(c=>c.id),[1,2,3,4,5,6,10].map(n=>'id-'+n));
 assert.deepEqual(input.map(c=>c.id),[6,3,5,1,4,2,10].map(n=>'id-'+n));
});
test('Shuffled question order stays stable when resuming the same server attempt',()=>{
 const input=[1,2,3,4,5,6,7,8];const order=stableShuffle(input,'attempt-alpha');assert.deepEqual(order,stableShuffle(input,'attempt-alpha'));assert.notDeepEqual(order,stableShuffle(input,'attempt-beta'));assert.deepEqual([...order].sort(),input);assert.deepEqual(input,[1,2,3,4,5,6,7,8]);
});
import {aggregateMultiPeriodKpi, evaluateSingleWeekKpi} from '../shared/kpi.ts';
import {evaluateCourseGrades,evaluateCourseCompletion} from '../shared/grading.ts';
test('Watching all materials cannot complete a course that has no assessed academic results',()=>{
 const summary=evaluateCourseGrades({courseId:'c',coursePassScore:70,viewerRole:'learner',components:[]});
 const result=evaluateCourseCompletion({materialCompleted:1,materialRequiredTotal:1,minMaterialPercent:80,sessionsAttendedOrMakeup:0,sessionsTotal:0,minAttendancePercent:85,checklistApprovedCount:0,checklistTotalCount:0,requireChecklistApproved:true,gradeSummary:summary});
 assert.equal(result.isCompleted,false);assert(result.blockers.some(b=>b.includes('Chưa có điểm học tập')));
});
import {getVnNow, computeLateMinutes, validateClockVerificationInput} from '../shared/time.ts';
test('Minute-resolution clock approvals allow checkout in the same minute and reject reversed times',()=>{
 const input={workDate:'2026-12-10',checkInStatus:'Đã xác nhận',checkOutStatus:'Đã xác nhận',verifiedIn:'08:00',verifiedOut:'08:00',now:new Date('2026-12-12T00:00:00Z')};
 assert.equal(validateClockVerificationInput(input).ok,true);
 assert.equal(validateClockVerificationInput({...input,verifiedOut:'07:59'}).ok,false);
});

test('KPI flow sums events, stock uses the final period', () => {
  const x = aggregateMultiPeriodKpi([{video:{value:3},end_follower:{value:120}},{video:{value:2},end_follower:{value:140}}]);
  assert.equal(x.video?.value,5); assert.equal(x.end_follower?.value,140);
});
test('KPI uses weighted means and summed ratio components', () => {
  const x = aggregateMultiPeriodKpi([{avg_duration:{value:20,weightCount:1},activity_ratio:{numerator:1,denominator:2}},{avg_duration:{value:60,weightCount:3},activity_ratio:{numerator:9,denominator:10}}]);
  assert.equal(x.avg_duration?.value,50); assert.equal(x.activity_ratio?.numerator,10); assert.equal(x.activity_ratio?.denominator,12);
});
test('Missing period cannot silently become complete flow data', () => {
  const x=aggregateMultiPeriodKpi([{video:{value:3}},{}]); assert.equal(x.video?.value,null);
});
test('Missing final stock cannot silently carry forward an earlier snapshot', () => {
  const x=aggregateMultiPeriodKpi([{end_follower:{value:120}},{}]); assert.equal(x.end_follower?.value,null);
});
test('Zero stays zero; missing and zero denominators stay missing', () => {
  const x=evaluateSingleWeekKpi({input:{video:{value:0},activity_ratio:{numerator:0,denominator:0}},checklistApprovedCount:0,checklistTotalApplicable:20,approvedByMentor:true});
  assert.equal(x.metrics.find(x=>x.key==='video')?.rawValue,0);
  assert.equal(x.metrics.find(x=>x.key==='activity_ratio')?.status,'Thiếu dữ liệu'); assert.equal(x.overallPercent,null);
});
const component={id:'a',title:'Bài tập',type:'assignment' as const,maxScore:10,passThreshold:5,weight:50,score:8,isHiddenScore:false};
test('Grades normalize scales per course',()=>{
  const x=evaluateCourseGrades({courseId:'c',coursePassScore:60,viewerRole:'learner',components:[component,{...component,id:'b',maxScore:100,score:60}]});
  assert.equal(x.visibleWeightedPercent,70); assert.equal(x.isProvisional,false);
});
test('Hidden score and feedback cannot be deduced from the total',()=>{
  const calc=(score:number)=>evaluateCourseGrades({courseId:'c',coursePassScore:60,viewerRole:'learner',components:[component,{...component,id:'b',isHiddenScore:true,score,feedback:'Private'}]});
  assert.deepEqual(calc(0),calc(10)); assert.equal(calc(10).components[1].feedback,null); assert.equal(calc(10).isProvisional,true);
});
test('Vietnam midnight uses the next local day',()=>{
  assert.equal(getVnNow(new Date('2026-12-10T17:01:00Z')).date,'2026-12-11'); assert.equal(computeLateMinutes('08:05'),0); assert.equal(computeLateMinutes('08:06'),1);
});
test('Future and reversed attendance times are rejected',()=>{
  const x={workDate:'2026-12-11',checkInStatus:'Đã xác nhận',checkOutStatus:'Đã xác nhận',verifiedIn:'08:00',verifiedOut:'07:59',now:new Date('2026-12-11T08:00:00Z')};
  assert.equal(validateClockVerificationInput(x).ok,false); assert.equal(validateClockVerificationInput({...x,verifiedOut:'16:00'}).ok,false);
});

import {officialHolidays,upcomingHolidays} from '../src/utils/holidays.ts';
test('holiday reminders span 31 December and do not count regular weekends',()=>{
 assert.deepEqual(upcomingHolidays('2026-12-29'),[]);
 for(const date of ['2026-12-30','2026-12-31'])assert.deepEqual(upcomingHolidays(date).map(x=>x.startsOn),['2027-01-01']);
 assert.deepEqual(upcomingHolidays('2027-01-01'),[]);
 assert.equal(officialHolidays(2026).some(d=>d.startsOn.endsWith('-07-27')),false);
 assert(officialHolidays(2027).some(d=>d.startsOn==='2027-07-27'));
 assert(officialHolidays(2027).some(d=>d.startsOn==='2027-04-16'));
});
