import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createFixture, api, row, rootDb } from './helpers/qa.ts';
import { getVnNow } from '../shared/time.ts';

test('an active account without enrollment can request a schedule, clock in/out and be reviewed by admin', async () => {
  const fixture = await createFixture();
  try {
    const learner = await fixture.addLearner();
    const today = getVnNow().date;
    const request = await api(learner, '/attendance/work-schedules', 'POST', {
      weekdays: [1,2,3,4,5,6,7], effectiveFrom: today, note: 'QA tài khoản chưa có đợt',
    });
    assert.equal(request.status, 201, JSON.stringify(await request.clone().json()));
    const { schedule } = await request.json();
    assert.equal(schedule.membership_id, null);
    assert.equal(schedule.intake_id, null);
    assert.equal((await api(fixture.mentor, `/attendance/work-schedules/${schedule.id}/review`, 'POST', {
      expectedRevision: 1, decision: 'approved', reviewNote: 'QA ngoài phạm vi',
    })).status, 403);
    assert.equal((await api(fixture.admin, `/attendance/work-schedules/${schedule.id}/review`, 'POST', {
      expectedRevision: 1, decision: 'approved', reviewNote: 'QA lịch tài khoản',
    })).status, 200);
    const started = await api(learner, '/attendance/clock-in', 'POST');
    assert.equal(started.status, 200, JSON.stringify(await started.clone().json()));
    const { record } = await started.json();
    assert.equal(record.intake_id, null);
    assert.equal((await api(learner, '/attendance/clock-out', 'POST')).status, 200);
    const final = await row<{ revision: number; self_clock_in: string; self_clock_out: string }>(
      rootDb.from('attendance_records').select('revision,self_clock_in,self_clock_out').eq('id', record.id).single(),
    );
    const adjustment = await api(learner, '/attendance/' + record.id + '/correction-request', 'POST', {
      requestedIn: final.self_clock_in, requestedOut: final.self_clock_out, reason: 'QA đối chiếu giờ thực tế',
    });
    assert.equal(adjustment.status, 201);
    const {correction} = await adjustment.json();
    const verify = { expectedRevision: final.revision + 1, checkInStatus: 'Đã xác nhận', checkOutStatus: 'Đã xác nhận',
      conclusionMode: 'schedule', verifiedClockIn: final.self_clock_in, verifiedClockOut: final.self_clock_out,
      evidence: 'QA đối soát tài khoản', reason: 'QA chấm công độc lập' };
    assert.equal((await api(fixture.mentor, `/attendance/${record.id}/verify`, 'POST', verify)).status, 404);
    assert.equal((await api(fixture.admin, '/attendance/' + record.id + '/verify', 'POST', {
      ...verify, expectedRevision: final.revision,
    })).status, 409);
    assert.equal((await api(fixture.admin, '/attendance/' + record.id + '/verify', 'POST', verify)).status, 200);
    const handled = await row<{status: string; handled_by: string}>(
      rootDb.from('attendance_correction_requests').select('status,handled_by').eq('id', correction.id).single(),
    );
    assert.equal(handled.status, 'Đã xử lý');
    assert.equal(handled.handled_by, fixture.admin.id);
    const workspace = await (await api(learner, '/workspace')).json();
    assert.equal(workspace.memberships.length, 0);
    assert.equal(workspace.enrollments.length, 0);
    assert.ok(workspace.attendanceRecords.some((value: { id: string }) => value.id === record.id));
  } finally {
    await fixture.cleanup();
  }
});

test('archiving the primary intake does not block daily attendance and assigned mentors keep scoped review', async () => {
  const fixture = await createFixture();
  try {
    assert.equal((await api(fixture.admin, '/training-shelf', 'POST', {
      kind: 'intake', id: fixture.intakeId, from: 'active', to: 'archive',
    })).status, 200);
    const response = await api(fixture.learner, '/attendance/clock-in', 'POST');
    assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
    const { record } = await response.json();
    const payload = { expectedRevision: record.revision, checkInStatus: 'Đã xác nhận', checkOutStatus: 'Chưa bấm',
      conclusionMode: 'schedule', verifiedClockIn: record.self_clock_in, verifiedClockOut: null,
      evidence: 'QA đợt được lưu trữ', reason: 'Chấm công theo tài khoản' };
    assert.equal((await api(fixture.mentor, `/attendance/${record.id}/verify`, 'POST', payload)).status, 200);
    await row(rootDb.from('intake_mentors').update({ is_active: false }).eq('intake_id', fixture.intakeId).select('id'));
    const hidden = await (await api(fixture.mentor, '/workspace')).json();
    assert.ok(!hidden.attendanceRecords.some((value: { id: string }) => value.id === record.id));
  } finally {
    await fixture.cleanup();
  }
});

test('changing the internship intake does not require closing an independent daily shift', async () => {
  const fixture = await createFixture();
  try {
    const created = await api(fixture.admin, '/intakes', 'POST', {
      code: 'QA-' + randomUUID().slice(0, 8), name: 'QA chuyển đợt độc lập công',
      programVersionId: fixture.versionId, startDate: getVnNow().date,
      endDate: '2027-12-31', status: 'Đang diễn ra',
    });
    assert.equal(created.status, 201);
    const { intake } = await created.json();
    const started = await api(fixture.learner, '/attendance/clock-in', 'POST');
    assert.equal(started.status, 200);
    const { record } = await started.json();
    const membership = fixture.memberships.find(item => item.user_id === fixture.learner.id)!;
    const transferred = await api(fixture.admin, '/admin/memberships/' + membership.id + '/transfer', 'POST', {
      expectedRevision: membership.revision, intakeId: intake.id,
      internshipStartDate: getVnNow().date, trainingStartDate: getVnNow().date,
      roadmapStartDate: getVnNow().date, reason: 'QA chuyển hồ sơ không phụ thuộc giờ công',
    });
    assert.equal(transferred.status, 200, JSON.stringify(await transferred.clone().json()));
    assert.equal((await api(fixture.learner, '/attendance/clock-out', 'POST')).status, 200);
    const preserved = await row<{ id: string; intake_id: string | null }>(
      rootDb.from('attendance_records').select('id,intake_id').eq('id', record.id).single(),
    );
    assert.equal(preserved.intake_id, null);
  } finally {
    await fixture.cleanup();
  }
});
