import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, createFixture, row, rootDb, type QaUser } from './helpers/qa.ts';

const workspace = async (u: QaUser) => {
  const response = await api(u, '/workspace');
  assert.equal(response.status, 200);
  return response.json();
};

test('reply parent and stars stay within their thread and viewer', async () => {
  const f = await createFixture();
  try {
    const path = '/reports/discussions';
    const make = async (title: string) => {
      const r = await api(f.learner, path, 'POST', { courseId: f.courseId, title, body: 'QA first post' });
      assert.equal(r.status, 201);
      return (await r.json()).thread.id;
    };
    const one = await make('QA topic A'),
      two = await make('QA topic B');
    const parent = (await workspace(f.peer)).discussionPosts.find(
      (p: { thread_id: string }) => p.thread_id === one,
    );
    assert.ok(parent.author_name);
    const reply = { parentId: parent.id, title: 'QA title', body: 'QA content' };
    assert.equal((await api(f.peer, path + '/' + two + '/reply', 'POST', reply)).status, 400);
    assert.equal((await api(f.peer, path + '/' + one + '/reply', 'POST', reply)).status, 201);
    assert.equal((await api(f.peer, path + '/' + one + '/star', 'POST', { starred: true })).status, 200);
    const w = await workspace(f.peer);
    assert.ok(
      w.discussionPosts.some(
        (p: { parent_id: string; reply_title: string }) =>
          p.parent_id === parent.id && p.reply_title === reply.title,
      ),
    );
    const starred = (t: { id: string; starred: boolean }) => t.id === one && t.starred;
    assert.ok(w.discussionThreads.some(starred));
    assert.ok(!(await workspace(f.learner)).discussionThreads.some(starred));
  } finally {
    await f.cleanup();
  }
});
test('private unscheduled notes support scheduling and only the owner can edit', async () => {
  const f = await createFixture();
  try {
    const entry = {
      courseId: f.courseId,
      title: 'QA unscheduled',
      content: 'private QA',
      kind: 'Ghi chú',
      startsAt: null,
      visibility: 'personal',
      pinned: true,
    };
    const r = await api(f.learner, '/calendar-entries', 'POST', entry);
    assert.equal(r.status, 201);
    const { entry: created } = await r.json();
    assert.equal(created.scheduled, false);
    const path = '/calendar-entries/' + created.id;
    for (const actor of [f.peer, f.admin, f.mentor]) {
      assert.ok((await api(actor, path, 'PATCH', entry)).status >= 400);
      assert.ok(!(await workspace(actor)).calendarEntries.some((x: { id: string }) => x.id === created.id));
    }
    const changed = await api(f.learner, path, 'PATCH', {
      ...entry,
      startsAt: new Date().toISOString(),
      completed: true,
      remindMinutes: 15,
    });
    assert.equal(changed.status, 200);
    assert.equal((await changed.json()).entry.completed, true);
    assert.equal((await api(f.learner, path, 'DELETE')).status, 200);
  } finally {
    await f.cleanup();
  }
});
test('archive and trash preserve the course, deny non-admin changes and respect parent recovery order', async () => {
  const f = await createFixture();
  try {
    for (const [table, id] of [
      ['courses', f.courseId],
      ['intakes', f.intakeId],
    ] as const) {
      const item = await row<{ code: string; created_by: string }>(
        rootDb.from(table).select('code,created_by').eq('id', id).single(),
      );
      assert.ok(item.code.startsWith('QA-') && item.created_by === f.admin.id);
    }
    const move = async (kind: string, from: string, to: string, actor = f.admin) =>
      (
        await api(actor, '/training-shelf', 'POST', {
          kind,
          from,
          to,
          id: kind === 'course' ? f.courseId : f.intakeId,
        })
      ).status;
    for (const actor of [f.learner, f.mentor, f.manager])
      assert.equal(await move('course', 'active', 'trash', actor), 403);
    const hasCourse = async () =>
      (await workspace(f.learner)).courses.some((c: { id: string }) => c.id === f.courseId);
    assert.ok(await hasCourse());
    assert.equal(await move('course', 'active', 'trash'), 200);
    assert.equal(await move('course', 'active', 'archive'), 409);
    assert.equal(await move('intake', 'active', 'archive'), 200);
    assert.equal(await move('course', 'trash', 'active'), 409);
    assert.equal((await workspace(f.learner)).shelf.length, 0);
    assert.ok(
      (await workspace(f.admin)).shelf.some(
        (x: { id: string; blocked: boolean }) => x.id === f.courseId && x.blocked,
      ),
    );
    assert.equal(await move('intake', 'archive', 'active'), 200);
    assert.ok(!(await hasCourse()));
    assert.equal(await move('course', 'trash', 'active'), 200);
    assert.ok(await hasCourse());
    assert.equal(await move('intake', 'active', 'trash'), 200);
    assert.ok(!(await hasCourse()));
    assert.equal(await move('intake', 'trash', 'active'), 200);
    assert.ok(await hasCourse());
  } finally {
    await f.cleanup();
  }
});
