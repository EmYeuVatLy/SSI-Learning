import test from 'node:test';import assert from 'node:assert/strict';
import {evaluatePeriodKpi,isoWeekMonday,journalPeriod} from '../shared/internship-policy.ts';
import {TEMPLATE_TRAINING_SESSIONS,TEMPLATE_ROADMAP_PHASES,TEMPLATE_CHECKLIST_ITEMS} from '../shared/templates.ts';
test('Reference program retains seven sessions, nine correct stages and twenty checks',()=>{
 assert.deepEqual(TEMPLATE_TRAINING_SESSIONS.map(x=>x.title),['Hội nhập SSI','Kinh tế vĩ mô','Đầu tư và đầu cơ','Phân tích kỹ thuật 1','Phân tích kỹ thuật 2','Sản phẩm SSI','Khởi động livestream']);
 assert.deepEqual(TEMPLATE_ROADMAP_PHASES.map(x=>[x.weekFrom,x.weekTo]),[[1,2],[3,4],[5,6],[7,10],[11,14],[15,18],[19,22],[23,26],[27,5200]]);assert.equal(TEMPLATE_CHECKLIST_ITEMS.length,20);
});
test('ISO periods handle year boundaries, partial first week and Vietnam deadlines',()=>{
 assert.equal(isoWeekMonday('2026-W01'),'2025-12-29');assert.throws(()=>isoWeekMonday('2025-W53'));
 const period=journalPeriod('2026-W50','2026-12-10','2026-12-12');assert.equal(period.roadmapWeekIndex,1);assert.equal(period.isPartialFirstWeek,true);assert.equal(period.dueAt,'2026-12-13T13:00:00.000Z');
 assert.throws(()=>journalPeriod('2027-W01','2026-12-10','2026-12-12'));
});
test('Phase scoring uses only applicable targets and learners cannot remove a required KPI with N/A',()=>{
 const args={week:1,checklistApprovedCount:6,checklistTotalApplicable:6,approvedByMentor:true};
 const good=evaluatePeriodKpi({...args,input:{video:{value:5},end_follower:{value:50}}});assert.equal(good.overallPercent,100);assert.equal(good.classification,'Đạt');
 const bypass=evaluatePeriodKpi({...args,input:{video:{value:5},end_follower:{notApplicable:true}}});assert.equal(bypass.overallPercent,null);
});
test('Stage totals use elapsed stage weeks and require approved prior periods',()=>{
 const args={week:16,checklistApprovedCount:0,checklistTotalApplicable:20,approvedByMentor:true,input:{livestream:{value:5},avg_duration:{value:90,weightCount:5},new_vips:{value:2}}};
 const result=evaluatePeriodKpi({...args,priorPeriods:[{week:15,approved:true,input:{new_vips:{value:3}}}]});
 const vip=result.metrics.find(x=>x.key==='new_vips');assert.equal(vip?.rawValue,5);assert.equal(vip?.target,5);assert.equal(result.overallPercent,100);
 const missing=evaluatePeriodKpi({...args,priorPeriods:[{week:15,approved:false,input:{new_vips:{value:3}}}]});assert.equal(missing.overallPercent,null);
});
