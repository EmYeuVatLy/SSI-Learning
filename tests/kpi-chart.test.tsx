import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { KpiChart } from '../src/components/performance/KpiChart.tsx';
import { LearnerPerformanceDetail } from '../src/components/performance/LearnerPerformanceDetail.tsx';
import type { PerformanceReport } from '../shared/performance.ts';
import type { LmsStoreState } from '../src/types/lms.ts';

test('KPI chart preserves zero, missing periods and values above 100 with an accessible data table', () => {
  const rows = [0, null, 125].map((value, i) => ({ period_code: `w${i}`, label: `Tuần ${i}`, due: '2026-12-18', count: value == null ? 0 : 1, value }));
  const html = renderToStaticMarkup(createElement(KpiChart, { rows, mode: 'line' }));
  assert.match(html, /125%/);
  assert.match(html, /Tuần 1: Chưa công bố/);
  assert.match(html, /Tuần 0: 0%/);
  assert.equal((html.match(/<circle /g) ?? []).length, 2);
  // No line segment bridges the unpublished middle period.
  assert.doesNotMatch(html, /stroke-width="3"/);
  assert.match(html, /Số liệu KPI theo kỳ/);
  assert.match(html, /tabindex="0"/);
});

test('an empty KPI chart explains missing data without inventing a zero score', () => {
  const html = renderToStaticMarkup(createElement(KpiChart, { rows: [] }));
  assert.match(html, /Chưa có KPI công bố/);
  assert.doesNotMatch(html, /class="perf-chart-point"/);
});

test('weeks with only unpublished journals have a visible explanation and no plotted zeros', () => {
  const rows = [{ period_code: 'w1', label: 'Tuần đầu', due: '2026-12-18', count: 0, value: null }];
  const html = renderToStaticMarkup(createElement(KpiChart, { rows, mode: 'line' }));
  assert.match(html, /Chưa có KPI công bố/);
  assert.match(html, /Tuần đầu/);
  assert.doesNotMatch(html, /class="perf-chart-point"/);
});

test('personal chart only draws a supplied program target and retains the underlying KPI values', () => {
  const rows = [{ period_code: 'w1', label: 'Tuần 1', due: '2026-12-18', count: 1, value: 82 }];
  const html = renderToStaticMarkup(createElement(KpiChart, { rows, mode: 'line', personal: true, target: 90 }));
  assert.match(html, /Mục tiêu 90%/);
  assert.match(html, /Tuần 1: 82%/);
  assert.doesNotMatch(html, /Xem số liệu biểu đồ/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(KpiChart, { rows, mode: 'line', personal: true })), /Mục tiêu/);
});

test('personal dashboard keeps report scores, hides unpublished scores and consolidates duplicate todo rows', () => {
  const detail = {
    learner: { id: 'p', name: 'Learner', code: 'TTS', kpi: 0, classification: 'Cần hỗ trợ', period_label: 'Tuần 1', status: 'Cần hỗ trợ', checklist_done: 17, checklist_total: 20, attendance_confirmed: 1, attendance_pending: 2, assignments_due: 2, assignments_on_time: 1, assignments_overdue: 1, tasks_overdue: 0, journals_pending: 0, submissions_pending: 0, schedules_pending: 0, exceptions_pending: 0 },
    kpi: { overallPercent: 0, classification: 'Cần hỗ trợ', missingKeys: [], metrics: [] }, kpiSource: 'j', period: 'Tuần 1', courseId: 'c',
    journals: [{ id: 'j', course_id: 'c', period_label: 'Tuần 1', period_code: '2026-W50', due_at: '2026-12-18T13:00:00Z', status: 'Đã duyệt', kpi_published: true, published_summary: null }],
    assignments: [{ id: 'a', course_id: 'c', title: 'Bài tập duy nhất', due_at: '2026-12-20T10:00:00Z', status: 'Chưa nộp', submitted_at: null, is_late: null, score_hidden: false, score: null, max_score: 100, feedback: null }],
    todo: [{ id: 'a', course_id: 'c', title: 'Bài tập duy nhất', due_at: '2026-12-20T10:00:00Z', kind: 'assignment' }],
    quizzes: [{ quiz_id: 'q', attempt_id: 'a1', course_id: 'c', title: 'Bài kiểm tra ẩn điểm', total_score: 99, max_score: 100, status: 'Đã chấm', score_hidden: true }], feedback: [],
  } satisfies NonNullable<PerformanceReport['detail']>;
  const workspace = { courses: [], cohorts: [], weeklyJournals: [], checklistItems: [], programVersions: [] } as unknown as LmsStoreState;
  const html = renderToStaticMarkup(createElement(LearnerPerformanceDetail, { detail, workspace, courses: [{ id: 'c', code: 'M01', name: 'Module 1' }], onPeriod: () => {}, onOpenCourse: () => {}, onNavigate: () => {} }));
  assert.match(html, /0<small> \/100<\/small>/);
  assert.match(html, /85% hoàn thành/);
  assert.match(html, /Điểm đang ẩn/);
  assert.doesNotMatch(html, /99\/100/);
  // Once in the upcoming panel and once in the activities table, not twice in the table.
  assert.equal((html.match(/Bài tập duy nhất/g) ?? []).length, 2);
  assert.match(html, /07\/12 – 13\/12/);
});
