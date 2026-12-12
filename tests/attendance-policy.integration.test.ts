import { test } from "node:test";
import assert from "node:assert/strict";
import { createFixture, api, rootDb, row } from "./helpers/qa.ts";
import { getVnNow } from "../shared/time.ts";
const shiftDate = (offset: number) => {
  const d = new Date(getVnNow().date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

test('daily exception decisions observe mentor revocation, private writes and the no-backdating rule',async()=>{
 const f=await createFixture();try{
  const m=f.memberships.find(x=>x.user_id===f.peer.id)!;
  const requested=await api(f.peer,'/attendance/work-exceptions','POST',{membershipId:m.id,date:getVnNow().date,reason:'QA kiểm tra thu hồi quyền duyệt'});assert.equal(requested.status,201);const r=(await requested.json()).exception;
  assert((await f.peer.db.from('work_day_exceptions').update({status:'approved'}).eq('id',r.id)).error);
  await row(rootDb.from('intake_mentors').update({is_active:false}).eq('intake_id',f.intakeId).eq('mentor_id',f.mentor.id).select('id'));
  assert.equal((await api(f.mentor,`/attendance/work-exceptions/${r.id}/decision`,'POST',{expectedRevision:1,status:'approved',note:'QA revoked mentor'})).status,403);
  await row(rootDb.from('work_day_exceptions').update({work_date:shiftDate(-1)}).eq('id',r.id).select('id'));
  assert.equal((await api(f.admin,`/attendance/work-exceptions/${r.id}/decision`,'POST',{expectedRevision:1,status:'approved',note:'QA no backdating'})).status,400);
  assert.equal((await api(f.peer,`/attendance/work-exceptions/${r.id}/decision`,'POST',{expectedRevision:1,status:'withdrawn',note:''})).status,200);
 }finally{await f.cleanup();}
});

test("assigned mentor confirms attendance; scope revocation and self approval remain blocked", async () => {
  const f = await createFixture();
  try {
    const clock = await api(f.learner, "/attendance/clock-in", "POST");
    assert.equal(clock.status, 200);
    const rec = (await clock.json()).record;
    const payload = {
      expectedRevision: rec.revision,
      checkInStatus: "Đã xác nhận",
      checkOutStatus: "Chưa bấm",
      conclusionMode: "schedule",
      lateMinutesOverride: 0,
      verifiedClockIn: rec.self_clock_in,
      verifiedClockOut: "",
      evidence: "Đối chiếu tại chi nhánh QA",
      reason: "Mentor xác nhận công QA",
    };
    const success = await api(
      f.mentor,
      `/attendance/${rec.id}/verify`,
      "POST",
      payload,
    );
    assert.equal(
      success.status,
      200,
      JSON.stringify(await success.clone().json()),
    );
    assert.equal(
      (await success.json()).record.check_in_verified_by,
      f.mentor.id,
    );
    await row(
      rootDb
        .from("intake_mentors")
        .update({ is_active: false })
        .eq("intake_id", f.intakeId)
        .eq("mentor_id", f.mentor.id)
        .select("id"),
    );
    const denied = await f.mentor.db.rpc("rpc_verify_attendance", {
      p_record_id: rec.id,
      p_expected_revision: rec.revision + 1,
      p_check_in_status: "Đã xác nhận",
      p_check_out_status: "Chưa bấm",
      p_conclusion_mode: "schedule",
      p_late_minutes_override: 0,
      p_verified_in: rec.self_clock_in,
      p_verified_out: "",
      p_evidence: "QA evidence",
      p_reason: "QA revoked mentor",
    });
    assert(denied.error);
    assert.equal(
      (await api(f.learner, `/attendance/${rec.id}/verify`, "POST", payload))
        .status,
      403,
    );
    assert.equal(
      (
        await api(f.mentor, "/attendance/manual", "POST", {
          userId: f.learner.id,
          workDate: getVnNow().date,
          clockIn: "00:00",
          evidence: "QA evidence",
          reason: "QA manual",
        })
      ).status,
      403,
    );
  } finally {
    await f.cleanup();
  }
});
test("work dates respect membership and intake boundaries, current lifecycle and active account at the database", async () => {
  const f = await createFixture();
  try {
    const m = f.memberships.find((x) => x.user_id === f.learner.id)!;
    const valid = () =>
      rootDb.rpc("app_valid_work_period", {
        p_user: f.learner.id,
        p_intake: f.intakeId,
        p_date: getVnNow().date,
      });
    assert.equal((await valid()).data, true);
    await row(
      rootDb
        .from("intake_memberships")
        .update({ end_date: shiftDate(-1) })
        .eq("id", m.id)
        .select("id"),
    );
    assert.equal((await valid()).data, false);
    assert.equal(
      (await api(f.learner, "/attendance/clock-in", "POST")).status,
      400,
    );
    const direct = await rootDb
      .from("attendance_records")
      .insert({
        user_id: f.learner.id,
        intake_id: f.intakeId,
        work_date: getVnNow().date,
        self_clock_in: "00:00",
      });
    assert(direct.error?.message.includes("ngoài thời gian"));
    assert.equal(
      (
        await api(f.admin, "/attendance/manual", "POST", {
          userId: f.learner.id,
          workDate: getVnNow().date,
          clockIn: "00:00",
          evidence: "QA evidence",
          reason: "QA outside dates",
        })
      ).status,
      400,
    );
    await row(
      rootDb
        .from("intake_memberships")
        .update({ end_date: null, internship_start_date: shiftDate(1) })
        .eq("id", m.id)
        .select("id"),
    );
    assert.equal((await valid()).data, false);
    await row(
      rootDb
        .from("intake_memberships")
        .update({ internship_start_date: getVnNow().date })
        .eq("id", m.id)
        .select("id"),
    );
    await row(
      rootDb
        .from("intakes")
        .update({ start_date: shiftDate(1) })
        .eq("id", f.intakeId)
        .select("id"),
    );
    assert.equal((await valid()).data, false);
    await row(
      rootDb
        .from("intakes")
        .update({ start_date: getVnNow().date })
        .eq("id", f.intakeId)
        .select("id"),
    );
    assert.equal((await valid()).data, true);
    await row(
      rootDb
        .from("intake_memberships")
        .update({ status: "Tạm dừng" })
        .eq("id", m.id)
        .select("id"),
    );
    assert.equal((await valid()).data, false);
  } finally {
    await f.cleanup();
  }
});
test("holiday overrides approved week; only an approved scoped daily exception grants access", async () => {
  const f = await createFixture();
  try {
    const date = getVnNow().date,
      m = f.memberships.find((x) => x.user_id === f.learner.id)!;
    assert.equal(
      (
        await api(f.admin, "/calendar-holidays", "POST", {
          title: "QA ngày nghỉ chính thức",
          startsOn: date,
          endsOn: date,
          note: "QA holiday priority",
        })
      ).status,
      201,
    );
    assert.equal(
      (await api(f.learner, "/attendance/clock-in", "POST")).status,
      400,
    );
    const req = await api(f.learner, "/attendance/work-exceptions", "POST", {
      membershipId: m.id,
      date,
      reason: "Chi nhánh cần hỗ trợ sự kiện QA",
    });
    assert.equal(req.status, 201, JSON.stringify(await req.clone().json()));
    const r = (await req.json()).exception;
    assert.equal(
      (await api(f.learner, "/attendance/clock-in", "POST")).status,
      400,
    );
    const self = await f.learner.db.rpc("rpc_decide_work_exception", {
      p_id: r.id,
      p_expected_revision: 1,
      p_status: "approved",
      p_note: "QA self approve",
    });
    assert(self.error);
    assert.deepEqual(
      (await f.peer.db.from("work_day_exceptions").select("id")).data,
      [],
    );
    const decisions = await Promise.all([
      api(f.mentor, `/attendance/work-exceptions/${r.id}/decision`, "POST", {
        expectedRevision: 1,
        status: "approved",
        note: "Đồng ý hỗ trợ QA",
      }),
      api(f.admin, `/attendance/work-exceptions/${r.id}/decision`, "POST", {
        expectedRevision: 1,
        status: "approved",
        note: "Đồng ý hỗ trợ QA",
      }),
    ]);
    assert.deepEqual(decisions.map((x) => x.status).sort(), [200, 409]);
    assert.equal(
      (await api(f.learner, "/attendance/clock-in", "POST")).status,
      200,
    );
    const workspace = await (await api(f.learner, "/workspace")).json();
    assert.equal(workspace.workExceptions[0].status, "approved");
  } finally {
    await f.cleanup();
  }
});
test("an existing open shift may finish after membership ends; exceptions cannot authorize past days", async () => {
  const f = await createFixture();
  try {
    assert.equal(
      (await api(f.learner, "/attendance/clock-in", "POST")).status,
      200,
    );
    const m = f.memberships.find((x) => x.user_id === f.learner.id)!;
    await row(
      rootDb
        .from("intake_memberships")
        .update({ end_date: shiftDate(-1), status: "Hoàn thành" })
        .eq("id", m.id)
        .select("id"),
    );
    assert.equal(
      (await api(f.learner, "/attendance/clock-out", "POST")).status,
      200,
    );
    const denied = await api(f.peer, "/attendance/work-exceptions", "POST", {
      membershipId: f.memberships.find((x) => x.user_id === f.peer.id)!.id,
      date: shiftDate(-1),
      reason: "Không được đề xuất ngược ngày",
    });
    assert.equal(denied.status, 400);
  } finally {
    await f.cleanup();
  }
});
