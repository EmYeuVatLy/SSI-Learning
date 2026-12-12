import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createFixture, api, row, rootDb } from './helpers/qa.ts';
import { computeRoadmapWeekInfo, getVnNow } from '../shared/time.ts';

let fixture: Awaited<ReturnType<typeof createFixture>>;
before(async () => { fixture = await createFixture(); });
after(async () => { if (fixture) await fixture.cleanup(); });

test('admin enters a learner journal with revision history; review cannot alter content', async () => {
  const f = fixture;
  const today = getVnNow().date;
  const periodCode = computeRoadmapWeekInfo(today, today).calendarWeekCode;
  const input = { courseId: f.courseId, learnerId: f.learner.id, periodCode, periodLabel: 'Tuần QA', roadmapPhase: 'GĐ 1' };

  assert.equal((await api(f.learner, '/practice/journals', 'POST', { ...input, learnerId: f.peer.id })).status, 403);
  assert.equal((await api(f.mentor, '/practice/journals', 'POST', input)).status, 403);
  assert.equal((await api(f.admin, '/practice/journals', 'POST', { ...input, learnerId: f.manager.id })).status, 400);

  const created = await api(f.admin, '/practice/journals', 'POST', input);
  const body = await created.json();
  assert.equal(created.status, 201, JSON.stringify(body));
  assert.equal(body.journal.learner_id, f.learner.id);
  assert.equal(body.journal.status, 'Nháp');
  const id: string = body.journal.id;

  const missingReason = await api(f.admin, `/practice/journals/${id}/transition`, 'POST', {
    expectedRevision: 1, nextStatus: 'Đã gửi', reason: '', workSummary: 'Admin nhập số liệu QA',
  });
  assert.equal(missingReason.status, 400);

  const submitted = await api(f.admin, `/practice/journals/${id}/transition`, 'POST', {
    expectedRevision: 1, nextStatus: 'Đã gửi', reason: 'Admin nhập thay theo minh chứng QA',
    workSummary: 'Admin nhập số liệu QA', resultsSummary: 'Đã ghi nhận kết quả QA',
    kpiMetrics: { video: { value: 1 } },
  });
  const sent = await submitted.json();
  assert.equal(submitted.status, 200, JSON.stringify(sent));
  assert.equal(sent.journal.status, 'Đã gửi');
  assert.equal(sent.journal.revision, 2);
  assert.equal(sent.journal.kpi_published, false);

  assert.equal((await api(f.mentor, `/practice/journals/${id}/transition`, 'POST', {
    expectedRevision: 2, nextStatus: 'Đã duyệt', reason: 'Đã đối chiếu minh chứng',
    workSummary: 'Tráo nội dung khi duyệt',
  })).status, 400);
  assert.equal((await api(f.peer, `/practice/journals/${id}/transition`, 'POST', {
    expectedRevision: 2, nextStatus: 'Nháp', reason: 'Sửa hồ sơ khác',
  })).status, 400);

  const reviewed = await api(f.admin, `/practice/journals/${id}/transition`, 'POST', {
    expectedRevision: 2, nextStatus: 'Đã duyệt', reason: 'Đã đối chiếu minh chứng',
  });
  const decision = await reviewed.json();
  assert.equal(reviewed.status, 200, JSON.stringify(decision));
  assert.equal(decision.journal.status, 'Đã duyệt');
  assert.equal(decision.journal.work_summary, 'Admin nhập số liệu QA');
  assert.equal((await api(f.admin, `/practice/journals/${id}/transition`, 'POST', {
    expectedRevision: 3, nextStatus: 'Nháp', reason: 'Thử sửa nhật ký đã duyệt',
  })).status, 400);

  const history = await row<{ actor_id: string; revision_number: number; reason: string }[]>(
    rootDb.from('weekly_journal_revisions').select('actor_id,revision_number,reason').eq('journal_id', id).order('revision_number')
  );
  assert.deepEqual(history.map(h => h.revision_number), [1, 2, 3]);
  assert(history.every(h => h.actor_id === f.admin.id));
});
