import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createFixture, api, rootDb, row } from './helpers/qa.ts';
import { getVnNow,computeRoadmapWeekInfo } from '../shared/time.ts';

test('parallel modules preserve the primary internship, per-course checklists, scope and atomic enrollment', async () => {
  const f = await createFixture(),
    g = await createFixture();
  try {
    const r = await api(f.admin, '/courses', 'POST', {
      code: 'QA-' + randomUUID().slice(0, 8),
      name: 'QA Module 2',
      intakeId: f.intakeId,
      startDate: getVnNow().date,
      endDate: '2027-12-31',
    });
    const c = (await r.json()).course;
    assert.equal(r.status, 201);
    for (const course of [c.id, g.courseId, g.courseId]) {
      const x = await api(f.admin, '/courses/' + course + '/enroll-bulk', 'POST', {
        userIds: [f.learner.id, f.peer.id],
      });
      assert.equal(x.status, 200, JSON.stringify(await x.json()));
    }
    const memberships = await row(rootDb.from('intake_memberships').select('*').eq('user_id', f.learner.id));
    assert.equal(memberships.length, 2);
    assert.equal(memberships.filter((m) => m.is_current).length, 1);
    assert.equal(memberships.find((m) => m.is_current)?.intake_id, f.intakeId);
    for (const id of [f.courseId, c.id, g.courseId]) {
      const rows = await row(
        rootDb.from('checklist_items').select('id').eq('course_id', id).eq('learner_id', f.learner.id),
      );
      assert.equal(rows.length, 20);
    }
    const w = await (await api(f.learner, '/workspace')).json();
    for (const id of [f.courseId, c.id, g.courseId]) assert(w.courses.some((c: { id: string }) => c.id === id));
    const j = await api(f.learner, '/practice/journals', 'POST', {
      courseId: g.courseId,
      periodCode: computeRoadmapWeekInfo(getVnNow().date,getVnNow().date).calendarWeekCode,
      periodLabel: 'QA module khác',
    });
    assert.equal(j.status, 201, JSON.stringify(await j.json()));
    assert(
      (await (await api(g.mentor, '/workspace')).json()).users.some((p: { id: string }) => p.id === f.learner.id),
    );
    const outsider = await g.addLearner();
    assert.notEqual(
      (
        await api(f.admin, '/courses/' + f.courseId + '/enroll-bulk', 'POST', {
          userIds: [outsider.id, g.mentor.id],
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await row(
          rootDb.from('course_enrollments').select('id').eq('course_id', f.courseId).eq('user_id', outsider.id),
        )
      ).length,
      0,
    );
  } finally {
    await g.cleanup();
    await f.cleanup();
  }
});

test('personal archive and trash retain reports, enforce scope, restore and reopen changed approvals', async () => {
  const f = await createFixture(),
    g = await createFixture();
  try {
    const create = await api(f.learner, '/practice/journals', 'POST', {
      courseId: f.courseId,
      periodCode: computeRoadmapWeekInfo(getVnNow().date,getVnNow().date).calendarWeekCode,
      periodLabel: 'QA Inbox',
    });
    const journal = (await create.json()).journal;
    assert.equal(create.status, 201, JSON.stringify(journal));
    const move = async (user: typeof f.admin, kind: string, id: string, state: string) =>
      api(user, '/reports/inbox/state', 'POST', { kind, id, state });
    const query =
      '/performance?' + new URLSearchParams({ from: getVnNow().date, to: getVnNow().date, intakeId: f.intakeId });
    const before = await (await api(f.admin, query)).json();
    for (const state of ['archive', 'trash', 'active', 'archive']) {
      const r = await move(f.admin, 'journal', journal.id, state);
      assert.equal(r.status, 200, JSON.stringify(await r.json()));
    }
    assert(
      (await (await api(f.admin, '/workspace')).json()).inboxStates.some(
        (s: { item_id: string }) => s.item_id === journal.id,
      ),
    );
    assert.equal((await (await api(f.mentor, '/workspace')).json()).inboxStates.length, 0);
    for (const user of [f.learner, g.mentor])
      assert.notEqual((await move(user, 'journal', journal.id, 'trash')).status, 200);
    assert.deepEqual((await (await api(f.admin, query)).json()).summary, before.summary);
    assert.equal((await row(rootDb.from('weekly_journals').select('id').eq('id', journal.id))).length, 1);
    await row(
      rootDb.from('weekly_journals').update({ period_label: 'QA được gửi lại' }).eq('id', journal.id).select('id'),
    );
    assert.equal((await (await api(f.admin, '/workspace')).json()).inboxStates.length, 0);
    const task=await api(f.mentor,'/practice/mentoring/tasks','POST',{intakeId:f.intakeId,learnerId:f.learner.id,title:'QA Việc theo đợt',description:'Nhiệm vụ không thuộc riêng khóa nào',dueAt:new Date(Date.now()+86400000).toISOString()});
    const tb=await task.json();assert.equal(task.status,201,JSON.stringify(tb));
    assert.equal((await move(f.mentor,'mentoring_task',tb.task.id,'archive')).status,200);
    await row(rootDb.from('intake_mentors').delete().eq('intake_id',f.intakeId).eq('mentor_id',f.mentor.id).select('id'));
    assert.notEqual((await move(f.mentor,'mentoring_task',tb.task.id,'active')).status,200);
    const n: {id:string} = await row(
      rootDb.from('notifications').select('id').eq('recipient_id', f.learner.id).limit(1).single(),
    );
    assert.equal((await move(f.learner, 'notification', n.id, 'trash')).status, 200);
    assert.notEqual((await move(f.admin, 'notification', n.id, 'trash')).status, 200);
    assert.equal((await move(f.learner, 'notification', n.id, 'active')).status, 200);
    assert.equal((await row(rootDb.from('notifications').select('id').eq('id', n.id))).length, 1);
  } finally {
    await g.cleanup();
    await f.cleanup();
  }
});
