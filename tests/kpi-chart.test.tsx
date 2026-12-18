import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { KpiChart } from '../src/components/performance/KpiChart.tsx';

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
