import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { api, createFixture, rootDb, row } from './helpers/qa.ts';

test('fullscreen exits are deduped, scored from saved answers and visible only to allowed users', async () => {
  const f = await createFixture();
  try {
    const created = await api(f.admin, `/courses/${f.courseId}/quizzes`, 'POST', {
      title: 'QA toàn màn hình', dueAt: new Date(Date.now() + 86400000).toISOString(),
      durationMinutes: 15, maxAttempts: 2, isHiddenScore: true,
      questions: [{questionType:'single_choice',prompt:'Chọn A',options:['A','B'],correctIndices:[0],points:1}],
    });
    assert.equal(created.status, 201);
    const quizId = (await created.json()).quiz.id;
    const start = await api(f.learner, `/quizzes/${quizId}/start`, 'POST');
    assert.equal(start.status, 201);
    const id = (await start.json()).attempt.id;
    const questions = await row(rootDb.from('quiz_questions').select('id').eq('quiz_id', quizId));
    const saved = await api(f.learner, `/quiz-attempts/${id}/answer`, 'POST', {
      questionId:questions[0].id,selectedIndices:[0],expectedRevision:0,requestId:randomUUID(),
    });
    assert.equal(saved.status, 200);
    const exitPath = `/quiz-attempts/${id}/fullscreen-exit`;
    const first = randomUUID();
    const peer = await api(f.peer, exitPath, 'POST', {eventId:first});
    assert.ok(peer.status >= 400);
    const mentor = await api(f.mentor, exitPath, 'POST', {eventId:first});
    assert.ok(mentor.status >= 400);
    for(const eventId of [first,first,randomUUID(),randomUUID(),randomUUID(),randomUUID()]) {
      const result = await api(f.learner, exitPath, 'POST', {eventId});
      assert.equal(result.status,200,JSON.stringify(await result.clone().json()));
    }
    const again = await api(f.learner, exitPath, 'POST', {eventId:first});
    const receipt = await again.json();
    assert.equal(receipt.exitCount,4);assert.equal(receipt.needsReview,true);
    assert.ok(receipt.submittedAt);assert.equal(receipt.total_score,undefined);
    const attempt = await row(rootDb.from('quiz_attempts').select('total_score,status').eq('id',id).single()) as {total_score:number;status:string};
    assert.equal(attempt.total_score,100);assert.equal(attempt.status,'Đã nộp');
    const submit = await api(f.learner, `/quiz-attempts/${id}/submit`, 'POST');
    assert.equal(submit.status,200);
    const after = (await submit.json()).attempt;
    assert.equal(after.submitted_at,receipt.submittedAt);assert.equal(after.total_score,null);
    const staff = await (await api(f.mentor, '/workspace')).json();
    assert.ok(staff.quizFullscreenStates.some((s:any)=>s.attempt_id===id&&s.exit_count===4));
    const other = await (await api(f.peer, '/workspace')).json();
    assert.ok(!other.quizFullscreenStates.some((s:any)=>s.attempt_id===id));

    const secondStart = await api(f.learner, `/quizzes/${quizId}/start`, 'POST');
    assert.equal(secondStart.status, 201);
    const secondId = (await secondStart.json()).attempt.id;
    const expired = await rootDb.from('quiz_attempts')
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq('id', secondId);
    assert.equal(expired.error, null);
    const late = await api(f.learner, `/quiz-attempts/${secondId}/fullscreen-exit`, 'POST', {eventId:randomUUID()});
    assert.equal(late.status, 200);
    const lateReceipt = await late.json();
    assert.equal(lateReceipt.exitCount, 0);
    assert.equal(lateReceipt.needsReview, false);
    assert.notEqual(lateReceipt.status, 'Đang làm');
    assert.ok(lateReceipt.submittedAt);
  } finally { await f.cleanup(); }
});
