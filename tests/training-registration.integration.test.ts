import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api, createFixture, rootDb, row } from './helpers/qa.ts';

test('training registration and attendance are scoped, revisioned and independent from daily shifts', async () => {
  const fixture = await createFixture();
  const other = await createFixture();
  try {
    const created = await api(fixture.mentor, '/practice/training-registrations', 'POST', {
      intakeId: fixture.intakeId, title: 'QA talkshow có đăng ký', eventKind: 'talkshow',
      scheduledStart: new Date(Date.now() + 3600000).toISOString(),
      scheduledEnd: new Date(Date.now() + 7200000).toISOString(),
      registrationClosesAt: new Date(Date.now() + 1800000).toISOString(),
      locationOrLink: 'Phòng training QA',
    });
    assert.equal(created.status, 201, JSON.stringify(await created.clone().json()));
    const { session } = await created.json();
    assert.equal(session.course_id, null);
    assert.equal(session.registration_enabled, true);
    const path = '/practice/training-registrations/' + session.id;
    assert.equal((await api(other.learner, path + '/vote', 'POST', { attending: true, note: '' })).status, 403);
    const forged = await fixture.learner.db.from('training_registrations').insert({
      session_id: session.id, learner_id: fixture.learner.id, attending: true,
    });
    assert.ok(forged.error);
    const vote = await api(fixture.learner, path + '/vote', 'POST', { attending: true, note: 'QA lên tham gia', expectedRevision: 0 });
    assert.equal(vote.status, 200);
    const replay = await api(fixture.learner, path + '/vote', 'POST', { attending: true, note: 'QA lên tham gia', expectedRevision: 0 });
    assert.equal((await replay.json()).registration.revision, 1);
    assert.equal((await api(fixture.learner, path + '/vote', 'POST', { attending: false, note: '', expectedRevision: 0 })).status, 409);
    assert.equal((await api(fixture.peer, path + '/vote', 'POST', { attending: false, note: 'QA không tham gia', expectedRevision: 0 })).status, 200);
    const own = await (await api(fixture.learner, '/workspace')).json();
    assert.equal(own.trainingRegistrations.length, 1);
    assert.equal(own.trainingRegistrations[0].learner_id, fixture.learner.id);
    const staff = await (await api(fixture.mentor, '/workspace')).json();
    assert.equal(staff.trainingRegistrations.filter((registration: { session_id: string }) => registration.session_id === session.id).length, 2);
    const outsiders = await (await api(other.mentor, '/workspace')).json();
    assert.ok(!outsiders.trainingSessions.some((item: { id: string }) => item.id === session.id));

    const attendancePath = '/practice/sessions/' + session.id + '/attendance';
    const attendance = { learnerId: fixture.learner.id, status: 'Có mặt', note: 'QA có mặt thực tế', expectedRevision: 0 };
    assert.equal((await api(fixture.mentor, attendancePath, 'POST', attendance)).status, 400);
    assert.equal((await api(fixture.learner, attendancePath, 'POST', attendance)).status, 403);
    assert.equal((await api(other.mentor, attendancePath, 'POST', attendance)).status, 403);
    assert.equal((await api(fixture.mentor, path + '/open', 'PATCH', { open: false, expectedRevision: session.revision })).status, 200);
    assert.equal((await api(fixture.learner, path + '/vote', 'POST', { attending: false, note: '', expectedRevision: 1 })).status, 400);
    const afterClose = await row<{ revision: number }>(rootDb.from('training_sessions').select('revision').eq('id', session.id).single());
    assert.equal((await api(fixture.admin, path + '/open', 'PATCH', { open: true, expectedRevision: afterClose.revision })).status, 200);

    // Advance this exact QA event, keeping the registration window valid.
    const passedStart = new Date(Date.now() - 60000).toISOString();
    await row(rootDb.from('training_sessions').update({
      scheduled_start: passedStart, registration_closes_at: passedStart, registration_open: false,
    }).eq('id', session.id).select('id'));
    assert.equal((await api(fixture.mentor, attendancePath, 'POST', { ...attendance, learnerId: fixture.peer.id })).status, 400);
    const present = await api(fixture.mentor, attendancePath, 'POST', attendance);
    assert.equal(present.status, 200, JSON.stringify(await present.clone().json()));
    const saved = (await present.json()).attendance;
    assert.equal(saved.status, 'Có mặt');
    assert.equal(saved.verified_by, fixture.mentor.id);
    assert.equal((await api(fixture.mentor, attendancePath, 'POST', { ...attendance, status: 'Vắng', expectedRevision: 0 })).status, 409);
    const confirmed = await (await api(fixture.learner, '/workspace')).json();
    assert.equal(confirmed.attendanceRecords.length, 0);
    assert.ok(confirmed.sessionAttendance.some((item: { id: string; status: string }) => item.id === saved.id && item.status === 'Có mặt'));
    const history = await row(rootDb.from('session_attendance_history').select('after_status').eq('attendance_id', saved.id));
    assert.deepEqual(history.map(item => item.after_status), ['Có mặt']);
    await row(rootDb.from('intake_mentors').update({ is_active: false }).eq('intake_id', fixture.intakeId).select('id'));
    assert.equal((await api(fixture.mentor, attendancePath, 'POST', { ...attendance, status: 'Vắng', expectedRevision: saved.revision })).status, 403);
  } finally {
    await fixture.cleanup();
    await other.cleanup();
  }
});
