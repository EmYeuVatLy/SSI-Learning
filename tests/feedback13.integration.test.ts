import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createFixture, api, row, rootDb } from "./helpers/qa.ts";
let f: Awaited<ReturnType<typeof createFixture>>;
before(async () => {
  f = await createFixture();
});
after(async () => {
  if (f) await f.cleanup();
});
test("final assignment requires both content and a real file; partial drafts remain valid", async () => {
  const a = await api(f.admin, "/assignments", "POST", {
    courseId: f.courseId,
    title: "Bài yêu cầu nội dung và tệp",
    dueAt: new Date(Date.now() + 86400000).toISOString(),
  });
  const assignment = (await a.json()).assignment;
  assert.equal(a.status, 201);
  const textOnly = await api(
    f.learner,
    `/assignments/${assignment.id}/submit`,
    "POST",
    { text: "Nội dung có sẵn", attachments: [] },
  );
  assert.equal(textOnly.status, 400);
  assert.equal((await textOnly.json()).error, "FILE_REQUIRED");
  const missingText = await api(
    f.learner,
    `/assignments/${assignment.id}/submit`,
    "POST",
    { text: " ", attachments: [] },
  );
  assert.equal(missingText.status, 400);
  assert.equal((await missingText.json()).error, "TEXT_REQUIRED");
  const bypass = await f.learner.db.rpc("rpc_save_submission", {
    p_assignment: assignment.id,
    p_input: { text: "Không có tệp", mode: "submit", attachments: [] },
  });
  assert(bypass.error);
  const draft = await api(
    f.learner,
    `/assignments/${assignment.id}/submit`,
    "POST",
    { mode: "draft", text: "Nội dung nháp", attachments: [] },
  );
  assert.equal(draft.status, 200, JSON.stringify(await draft.clone().json()));
  assert.equal((await draft.json()).submission.status, "Nháp");
});
test("quiz opening date is persisted, rejects early starts and survives cloning", async () => {
  const opensAt = new Date(Date.now() + 3600000).toISOString(),
    dueAt = new Date(Date.now() + 86400000).toISOString();
  const created = await api(f.admin, `/courses/${f.courseId}/quizzes`, "POST", {
    title: "Kiểm tra có lịch mở",
    opensAt,
    dueAt,
    durationMinutes: 15,
    maxAttempts: 2,
    maxScore: 100,
    passThreshold: 70,
    weight: 20,
    questions: [
      {
        questionType: "single_choice",
        prompt: "1+1 bằng mấy?",
        options: ["2", "3"],
        correctIndices: [0],
        points: 1,
      },
    ],
  });
  const q = await created.json();
  assert.equal(created.status, 201, JSON.stringify(q));
  assert.equal(Date.parse(q.quiz.opens_at), Date.parse(opensAt));
  const denied = await api(f.learner, `/quizzes/${q.quiz.id}/start`, "POST");
  assert.equal(denied.status, 400);
  assert.match((await denied.json()).message, /Chưa đến thời gian/);
  const raw = await f.learner.db
    .from("quiz_attempts")
    .insert({
      quiz_id: q.quiz.id,
      learner_id: f.learner.id,
      attempt_number: 1,
    });
  assert(raw.error);
  const invalid = await api(
    f.admin,
    `/quizzes/${q.quiz.id}/schedule`,
    "PATCH",
    { opensAt: dueAt, dueAt: opensAt },
  );
  assert.equal(invalid.status, 400);
  const opened = await api(f.admin, `/quizzes/${q.quiz.id}/schedule`, "PATCH", {
    opensAt: new Date(Date.now() - 60000).toISOString(),
    dueAt,
  });
  assert.equal(opened.status, 200);
  assert.equal(
    (await api(f.learner, `/quizzes/${q.quiz.id}/start`, "POST")).status,
    201,
  );
  const clone = await api(f.admin, `/intakes/${f.intakeId}/clone`, "POST", {
    code: "QA-HOL-" + Date.now(),
    name: "Đợt lịch mở QA",
    startDate: "2027-01-01",
    endDate: "2028-12-31",
  });
  const c = await clone.json();
  assert.equal(clone.status, 201, JSON.stringify(c));
  const courses = await row<{ id: string }[]>(
    rootDb.from("courses").select("id").eq("intake_id", c.result.intakeId),
  );
  const copied = await row<{ opens_at: string | null }[]>(
    rootDb.from("quizzes").select("opens_at").eq("course_id", courses[0].id),
  );
  assert(copied[0].opens_at);
});
test("only admins publish holiday ranges; learners see each published range", async () => {
  const input = {
    title: "Lịch nghỉ Tết QA",
    startsOn: "2027-02-04",
    endsOn: "2027-02-10",
    note: "Lịch nghỉ do quản trị cấu hình",
  };
  assert.equal(
    (await api(f.learner, "/calendar-holidays", "POST", input)).status,
    403,
  );
  assert.equal(
    (await api(f.mentor, "/calendar-holidays", "POST", input)).status,
    403,
  );
  const saved = await api(f.admin, "/calendar-holidays", "POST", input);
  const body = await saved.json();
  assert.equal(saved.status, 201, JSON.stringify(body));
  const workspace = await (await api(f.learner, "/workspace")).json();
  assert(
    workspace.calendarHolidays.some(
      (h: { id: string }) => h.id === body.holiday.id,
    ),
  );
  const direct = await f.learner.db
    .from("calendar_holidays")
    .delete()
    .eq("id", body.holiday.id)
    .select("id");
  assert.equal(direct.data?.length, 0);
  assert.equal(
    (
      await api(f.admin, "/calendar-holidays", "POST", {
        ...input,
        endsOn: "2027-02-01",
      })
    ).status,
    400,
  );
  assert.equal(
    (await api(f.admin, `/calendar-holidays/${body.holiday.id}`, "DELETE"))
      .status,
    200,
  );
});
