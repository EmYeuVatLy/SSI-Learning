import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createFixture, api, rootDb, row } from "./helpers/qa.ts";
import { getVnNow } from "../shared/time.ts";
let f: Awaited<ReturnType<typeof createFixture>>;
before(async () => {
  f = await createFixture({ withWorkSchedule: false });
});
after(async () => {
  if (f) await f.cleanup();
});
const submit = async (
  user: typeof f.learner,
  days: number[],
  from = getVnNow().date,
) => {
  const membership = f.memberships.find((m) => m.user_id === user.id)!;
  const response = await api(user, "/attendance/work-schedules", "POST", {
    membershipId: membership.id,
    weekdays: days,
    effectiveFrom: from,
    note: "Lịch học tại trường",
  });
  const body = await response.json();
  assert.equal(response.status, 201, JSON.stringify(body));
  return body.schedule;
};
const approve = async (id: string, reviewer = f.admin) =>
  api(reviewer, `/attendance/work-schedules/${id}/review`, "POST", {
    expectedRevision: 1,
    decision: "approved",
    reviewNote: "Đồng ý lịch đăng ký",
  });

test("Monday-Friday is the default; pending votes cannot grant days or bypass RLS", async () => {
  for (const [date, expected] of [
    ["2027-01-04", true],
    ["2027-01-09", false],
    ["2027-01-10", false],
  ] as const) {
    const result = await rootDb.rpc("app_is_scheduled_workday", {
      p_user_id: f.learner.id,
      p_intake_id: f.intakeId,
      p_date: date,
    });
    assert.equal(result.error, null);
    assert.equal(result.data, expected);
  }
  const deniedInsert = await rootDb.from("attendance_records").insert({
    user_id: f.peer.id,
    intake_id: f.intakeId,
    work_date: "2027-01-10",
    self_clock_in: "08:00",
  });
  assert(deniedInsert.error?.message.includes("tương lai"));
  const req = await submit(f.learner, [1, 3, 5, 7]);
  const sunday = await rootDb.rpc("app_is_scheduled_workday", {
    p_user_id: f.learner.id,
    p_intake_id: f.intakeId,
    p_date: "2027-01-10",
  });
  assert.equal(sunday.data, false);
  assert.equal(
    (
      await api(f.learner, "/attendance/work-schedules", "POST", {
        membershipId: req.membership_id!,
        weekdays: [1],
        effectiveFrom: getVnNow().date,
      })
    ).status,
    409,
  );
  assert.equal((await approve(req.id, f.learner)).status, 403);
  assert.equal((await approve(req.id, f.manager)).status, 403);
  assert(
    (
      await f.learner.db.rpc("rpc_review_work_schedule", {
        p_id: req.id,
        p_expected_revision: 1,
        p_decision: "approved",
      })
    ).error,
  );
  const forged = await f.learner.db
    .from("work_schedule_requests")
    .update({ status: "approved", approved_from: getVnNow().date })
    .eq("id", req.id);
  assert(forged.error);
  const peerRead = await f.peer.db.from("work_schedule_requests").select("id");
  assert.equal(peerRead.error, null);
  assert.equal(peerRead.data?.length, 0);
  const managerRead = await f.manager.db
    .from("work_schedule_requests")
    .select("id");
  assert.equal(managerRead.data?.length, 0);
  const workspace = await (await api(f.learner, "/workspace")).json();
  assert.equal(workspace.workSchedules.length, 1);
  assert.equal(workspace.workSchedules[0].status, "pending");
  const withdrawn = await api(
    f.learner,
    `/attendance/work-schedules/${req.id}/withdraw`,
    "POST",
    { expectedRevision: 1 },
  );
  assert.equal(withdrawn.status, 200);
  assert.equal((await approve(req.id)).status, 409);
  const declined = await submit(f.learner, [2, 4]);
  const noReason = await api(
    f.admin,
    `/attendance/work-schedules/${declined.id}/review`,
    "POST",
    { expectedRevision: 1, decision: "rejected" },
  );
  assert.equal(noReason.status, 400);
  const rejected = await api(
    f.admin,
    `/attendance/work-schedules/${declined.id}/review`,
    "POST",
    {
      expectedRevision: 1,
      decision: "rejected",
      reviewNote: "Cần bổ sung ngày tại chi nhánh",
    },
  );
  assert.equal(rejected.status, 200);
});

test("mentor scope is checked at review time; approved changes apply to clock-in while an open shift can finish", async () => {
  const req = await submit(f.learner, [1, 2, 3, 4, 5, 6, 7]);
  await row(
    rootDb
      .from("intake_mentors")
      .update({ is_active: false })
      .eq("intake_id", f.intakeId)
      .eq("mentor_id", f.mentor.id)
      .select("id"),
  );
  assert.equal((await approve(req.id, f.mentor)).status, 403);
  const hidden = await f.mentor.db.from("work_schedule_requests").select("id");
  assert.equal(hidden.data?.length, 0);
  await row(
    rootDb
      .from("intake_mentors")
      .update({ is_active: true })
      .eq("intake_id", f.intakeId)
      .eq("mentor_id", f.mentor.id)
      .select("id"),
  );
  const approved = await approve(req.id, f.mentor);
  assert.equal(
    approved.status,
    200,
    JSON.stringify(await approved.clone().json()),
  );
  const clock = await api(f.learner, "/attendance/clock-in", "POST");
  assert.equal(clock.status, 200, JSON.stringify(await clock.clone().json()));
  const today = getVnNow().date,
    todayDay = new Date(today + "T00:00:00Z").getUTCDay() || 7;
  const changed = await submit(
    f.learner,
    [1, 2, 3, 4, 5, 6, 7].filter((d) => d !== todayDay),
  );
  assert.equal((await approve(changed.id)).status, 200);
  const day = await rootDb.rpc("app_is_scheduled_workday", {
    p_user_id: f.learner.id,
    p_intake_id: f.intakeId,
    p_date: today,
  });
  assert.equal(day.data, false);
  const checkout = await api(f.learner, "/attendance/clock-out", "POST");
  assert.equal(
    checkout.status,
    200,
    JSON.stringify(await checkout.clone().json()),
  );
  const adminWorkspace = await (await api(f.admin, "/workspace")).json();
  assert(
    adminWorkspace.workSchedules.some(
      (r: { id: string; status: string }) =>
        r.id === changed.id && r.status === "approved",
    ),
  );
  const notices = await row(
    rootDb
      .from("notifications")
      .select("id")
      .eq("recipient_id", f.learner.id)
      .eq("event_key", `work-schedule:${req.id}:approved`),
  );
  assert.equal(notices.length, 1);
});

test("future approval preserves earlier days; concurrent reviewers cannot overwrite a decision or self-approve", async () => {
  const date = new Date(getVnNow().date + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + 7);
  const future = date.toISOString().slice(0, 10);
  const req = await submit(f.peer, [6, 7], future);
  const results = await Promise.all([
    approve(req.id),
    approve(req.id, f.mentor),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const today = await rootDb.rpc("app_is_scheduled_workday", {
    p_user_id: f.peer.id,
    p_intake_id: f.intakeId,
    p_date: getVnNow().date,
  });
  assert.equal(
    today.data,
    (new Date(getVnNow().date + "T00:00:00Z").getUTCDay() || 7) <= 5,
  );
  const futureResult = await rootDb.rpc("app_is_scheduled_workday", {
    p_user_id: f.peer.id,
    p_intake_id: f.intakeId,
    p_date: future,
  });
  assert.equal(
    futureResult.data,
    [6, 7].includes(new Date(future + "T00:00:00Z").getUTCDay() || 7),
  );
  const self = await submit(f.peer, [1]);
  await row(
    rootDb
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", f.peer.id)
      .select("id"),
  );
  try {
    assert.equal((await approve(self.id, f.peer)).status, 403);
  } finally {
    await rootDb
      .from("profiles")
      .update({ role: "learner" })
      .eq("id", f.peer.id);
  }
  const independent = await api(f.learner, "/attendance/work-schedules", "POST", {
    membershipId: self.membership_id,
    weekdays: [1], effectiveFrom: getVnNow().date,
  });
  assert.equal(independent.status, 201);
  const ownedSchedule = (await independent.json()).schedule;
  assert.equal(ownedSchedule.learner_id, f.learner.id);
  assert.equal(ownedSchedule.membership_id, null);
  assert.equal(
    (
      await api(f.peer, "/attendance/work-schedules", "POST", {
        membershipId: self.membership_id!,
        weekdays: [1, 1],
        effectiveFrom: getVnNow().date,
      })
    ).status,
    400,
  );
  // Model a proposal submitted yesterday and only reviewed today.
  const prior = new Date(getVnNow().date + "T00:00:00Z");
  prior.setUTCDate(prior.getUTCDate() - 1);
  const yesterday = prior.toISOString().slice(0, 10);
  const before = await rootDb.rpc("app_is_scheduled_workday", {
    p_user_id: f.peer.id,
    p_intake_id: f.intakeId,
    p_date: yesterday,
  });
  await row(
    rootDb
      .from("work_schedule_requests")
      .update({ effective_from: yesterday, weekdays: [1, 2, 3, 4, 5, 6, 7] })
      .eq("id", self.id)
      .select("id"),
  );
  const lateReview = await approve(self.id);
  assert.equal(lateReview.status, 200);
  assert.equal(
    (await lateReview.json()).schedule.approved_from,
    getVnNow().date,
  );
  const after = await rootDb.rpc("app_is_scheduled_workday", {
    p_user_id: f.peer.id,
    p_intake_id: f.intakeId,
    p_date: yesterday,
  });
  assert.equal(after.data, before.data);
});
