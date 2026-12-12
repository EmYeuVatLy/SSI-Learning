import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createFixture, api, row, rootDb } from "./helpers/qa.ts";
import { mapWorkspacePayload } from "../src/services/workspaceMapper.ts";
let f: Awaited<ReturnType<typeof createFixture>>;
before(async () => {
  f = await createFixture();
});
after(async () => {
  if (f) await f.cleanup();
});
test("course roadmap edits, private arbitrary file submission and mentor review persist", async () => {
  const phases = [
    {
      id: "phase-qa",
      weekLabel: "Tuần 1",
      title: "Xây kênh QA",
      targetOutcome: "Nộp bản kế hoạch",
      status: "Đang thực hiện",
    },
  ];
  assert.equal(
    (await api(f.learner, `/courses/${f.courseId}/roadmap`, "PUT", { phases }))
      .status,
    403,
  );
  const saved = await api(f.admin, `/courses/${f.courseId}/roadmap`, "PUT", {
    phases,
  });
  assert.equal(saved.status, 200, JSON.stringify(await saved.clone().json()));
  const intent = await api(f.learner, "/files/upload-url", "POST", {
    originalName: "bai-nop.custom",
    mimeType: "application/octet-stream",
    sizeBytes: 5,
    entityType: "roadmap_evidence",
    entityId: f.courseId,
    courseId: f.courseId,
  });
  const upload = await intent.json();
  assert.equal(intent.status, 200, JSON.stringify(upload));
  f.storagePaths.push(upload.file.storage_path);
  assert(
    (
      await fetch(upload.signedUrl, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: "hello",
      })
    ).ok,
  );
  assert.equal(
    (await api(f.learner, `/files/${upload.file.id}/complete`, "POST")).status,
    200,
  );
  const submitted = await api(
    f.learner,
    `/courses/${f.courseId}/roadmap-submissions`,
    "POST",
    {
      phaseId: "phase-qa",
      content: "Kết quả thực hiện",
      attachments: [{ fileId: upload.file.id, name: "bai-nop.custom" }],
    },
  );
  const body = await submitted.json();
  assert.equal(submitted.status, 201, JSON.stringify(body));
  assert.equal(
    (await api(f.peer, `/files/${upload.file.id}/download-url`)).status,
    403,
  );
  const rawPeer = await (await api(f.peer, "/workspace")).json();
  assert.equal(rawPeer.roadmapSubmissions.length, 0);
  assert.equal(
    (
      await api(
        f.learner,
        `/roadmap-submissions/${body.submission.id}/review`,
        "POST",
        { status: "Đã duyệt", feedback: "Tự duyệt" },
      )
    ).status,
    403,
  );
  const tamper = await f.learner.db
    .from("roadmap_submissions")
    .update({ status: "Đã duyệt" })
    .eq("id", body.submission.id);
  assert(tamper.error);
  const reviewed = await api(
    f.mentor,
    `/roadmap-submissions/${body.submission.id}/review`,
    "POST",
    { status: "Yêu cầu sửa", feedback: "Bổ sung căn cứ" },
  );
  assert.equal(
    reviewed.status,
    200,
    JSON.stringify(await reviewed.clone().json()),
  );
  const retry = await api(
    f.learner,
    `/courses/${f.courseId}/roadmap-submissions`,
    "POST",
    { phaseId: "phase-qa", content: "Bản bổ sung QA", attachments: [] },
  );
  assert.equal(retry.status, 201, JSON.stringify(await retry.clone().json()));
  assert.equal(
    (
      await api(f.admin, `/courses/${f.courseId}/roadmap`, "PUT", {
        phases: [{ ...phases[0], id: "other" }],
      })
    ).status,
    409,
  );
  const mapped = mapWorkspacePayload(
    await (await api(f.learner, "/workspace")).json(),
  );
  assert.equal(
    mapped.state.courses.find((c) => c.id === f.courseId)?.roadmap[0].title,
    "Xây kênh QA",
  );
  assert.equal(mapped.state.roadmapSubmissions[0].content, "Bản bổ sung QA");
});
test("course calendar reaches learners; personal notes stay private even from admins", async () => {
  const common = {
    courseId: f.courseId,
    kind: "Hoạt động",
    title: "Buổi tham quan QA",
    content: "Gặp tại sảnh",
    startsAt: new Date(Date.now() + 86400000).toISOString(),
    location: "Chi nhánh",
  };
  assert.equal(
    (
      await api(f.learner, "/calendar-entries", "POST", {
        ...common,
        visibility: "course",
      })
    ).status,
    400,
  );
  const shared = await api(f.admin, "/calendar-entries", "POST", {
    ...common,
    visibility: "course",
  });
  const data = await shared.json();
  assert.equal(shared.status, 201, JSON.stringify(data));
  const personal = await api(f.learner, "/calendar-entries", "POST", {
    ...common,
    visibility: "personal",
    title: "Ghi chú riêng QA",
  });
  const p = await personal.json();
  assert.equal(personal.status, 201, JSON.stringify(p));
  const learner = await (await api(f.learner, "/workspace")).json();
  assert(
    learner.calendarEntries.some((e: { id: string }) => e.id === data.entry.id),
  );
  assert(
    learner.calendarEntries.some((e: { id: string }) => e.id === p.entry.id),
  );
  for (const user of [f.peer, f.admin]) {
    const workspace = await (await api(user, "/workspace")).json();
    assert(
      !workspace.calendarEntries.some(
        (e: { id: string }) => e.id === p.entry.id,
      ),
    );
  }
  assert.equal(
    (await api(f.peer, `/calendar-entries/${p.entry.id}`, "DELETE")).status,
    403,
  );
  assert.equal(
    (await api(f.learner, `/calendar-entries/${p.entry.id}`, "DELETE")).status,
    200,
  );
});
test("admin can mentor an intake; only admins promote learners while keeping history", async () => {
  const assigned = await api(
    f.admin,
    `/admin/intakes/${f.intakeId}/mentors`,
    "POST",
    { mentorId: f.admin.id, action: "assign", reason: "Admin kèm cặp QA" },
  );
  assert.equal(
    assigned.status,
    200,
    JSON.stringify(await assigned.clone().json()),
  );
  const work=await api(f.admin,'/practice/mentoring/mentor-work','POST',{courseId:f.courseId,mentorId:f.admin.id,title:'Nhiệm vụ admin kèm cặp',description:'Đối chiếu nhật ký',dueAt:new Date(Date.now()+86400000).toISOString()});
  const task=await work.json();assert.equal(work.status,201,JSON.stringify(task));
  const report=await api(f.admin,`/practice/mentoring/mentor-work/${task.task.id}/report`,'POST',{evidenceText:'Đã hoàn thành đối chiếu'});const reported=await report.json();assert.equal(report.status,200,JSON.stringify(reported));assert(reported.task.submitted_at);
  assert.equal((await api(f.admin,`/practice/mentoring/mentor-work/${task.task.id}/review`,'POST',{status:'Đã duyệt',reviewNote:'Tự duyệt'})).status,403);
  assert.equal(
    (
      await api(f.mentor, `/admin/users/${f.peer.id}/role`, "POST", {
        role: "mentor",
        reason: "Kết thúc thực tập QA",
      })
    ).status,
    403,
  );
  const promoted = await api(
    f.admin,
    `/admin/users/${f.peer.id}/role`,
    "POST",
    { role: "mentor", reason: "Kết thúc thực tập QA" },
  );
  assert.equal(
    promoted.status,
    200,
    JSON.stringify(await promoted.clone().json()),
  );
  assert.equal((await api(f.peer, "/workspace")).status, 401);
  const profile = await row<{ role: string }>(
    rootDb.from("profiles").select("role").eq("id", f.peer.id).single(),
  );
  assert.equal(profile.role, "mentor");
  assert(
    (
      await row(
        rootDb.from("intake_memberships").select("id").eq("user_id", f.peer.id),
      )
    ).length > 0,
  );
  const mentor = await api(
    f.admin,
    `/admin/intakes/${f.intakeId}/mentors`,
    "POST",
    {
      mentorId: f.peer.id,
      action: "assign",
      reason: "Phân công sau chuyển vai trò",
    },
  );
  assert.equal(mentor.status, 200, JSON.stringify(await mentor.clone().json()));
});
test("quiz close date is distinct from attempt duration and can be extended", async () => {
  const input = {
    title: "Kỳ kiểm tra QA",
    dueAt: new Date(Date.now() + 86400000).toISOString(),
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
  };
  assert.equal(
    (
      await api(f.admin, `/courses/${f.courseId}/quizzes`, "POST", {
        ...input,
        dueAt: "2020-01-01T00:00:00Z",
      })
    ).status,
    400,
  );
  const created = await api(
    f.admin,
    `/courses/${f.courseId}/quizzes`,
    "POST",
    input,
  );
  const q = await created.json();
  assert.equal(created.status, 201, JSON.stringify(q));
  const changed = await api(
    f.admin,
    `/quizzes/${q.quiz.id}/schedule`,
    "PATCH",
    { dueAt: new Date(Date.now() + 2 * 86400000).toISOString() },
  );
  assert.equal(
    changed.status,
    200,
    JSON.stringify(await changed.clone().json()),
  );
  const attempt = await api(f.learner, `/quizzes/${q.quiz.id}/start`, "POST");
  const body = await attempt.json();
  assert.equal(attempt.status, 201, JSON.stringify(body));
  assert(Date.parse(body.attempt.expires_at) - Date.now() <= 15 * 60000);
});
