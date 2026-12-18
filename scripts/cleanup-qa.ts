import "dotenv/config";
import { readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { rootDb, row } from "../tests/helpers/qa.ts";
// The imported harness refuses hosted databases. Only exact, recorded IDs whose
// profiles and program are verifiably QA-owned may be removed.
const folder = path.resolve(".cache/qa-registry");
let files: string[] = [];
try {
  files = await readdir(folder);
} catch {}
for (const file of files.filter((f) => /^[a-f0-9-]+\.json$/.test(f))) {
  const journal = JSON.parse(
    await readFile(path.join(folder, file), "utf8"),
  ) as {
    format: number;
    programId: string;
    versionId: string;
    userIds: string[];
  };
  assert.equal(journal.format, 1);
  assert(
    Array.isArray(journal.userIds) &&
      journal.userIds.every((id) => /^[a-f0-9-]{36}$/.test(id)),
  );
  assert(
    /^[a-f0-9-]{36}$/.test(journal.programId) &&
      /^[a-f0-9-]{36}$/.test(journal.versionId),
  );
  const ids = journal.userIds,
    users = ids.length
      ? await row(rootDb.from("profiles").select("id,code").in("id", ids))
      : [];
  assert(
    users.every((u) => u.code.startsWith("qa.")),
    "Refusing non-QA identity cleanup",
  );
  for (const id of ids) {
    const auth = await rootDb.auth.admin.getUserById(id);
    if (auth.data.user)
      assert(
        auth.data.user.email?.endsWith("@qa.ssi.invalid"),
        "Refusing non-QA Auth cleanup",
      );
  }
  const program = await rootDb
    .from("programs")
    .select("code,created_by")
    .eq("id", journal.programId)
    .maybeSingle();
  if (program.error) throw program.error;
  if (program.data)
    assert(
      program.data.code.startsWith("QA-") &&
        ids.includes(program.data.created_by),
      "Refusing non-QA program cleanup",
    );
  const version = await rootDb
    .from("program_versions")
    .select("program_id,created_by")
    .eq("id", journal.versionId)
    .maybeSingle();
  if (version.error) throw version.error;
  if (version.data)
    assert(
      version.data.program_id === journal.programId &&
        ids.includes(version.data.created_by),
    );
  const intakes = await row(
    rootDb
      .from("intakes")
      .select("id,code,created_by")
      .eq("program_version_id", journal.versionId),
  );
  assert(
    intakes.every(
      (i) => i.code.startsWith("QA-") && ids.includes(i.created_by),
    ),
  );
  const filesToRemove = ids.length
    ? await row(
        rootDb
          .from("file_objects")
          .select("bucket_name,storage_path")
          .in("owner_id", ids),
      )
    : [];
  for (const file of filesToRemove) {
    assert(ids.some((id) => file.storage_path.startsWith(id + "/")));
    const removed = await rootDb.storage
      .from(file.bucket_name)
      .remove([file.storage_path]);
    if (removed.error) throw removed.error;
  }
  for (const i of intakes) {
    const sessions = await row(rootDb.from("training_sessions").select("id").eq("intake_id", i.id).is("course_id", null));
    if (sessions.length) {
      await rootDb.from("notifications").delete().in("event_key", sessions.map(session => "training-registration:" + session.id));
      const removed = await rootDb.from("training_sessions").delete().in("id", sessions.map(session => session.id));
      if (removed.error) throw removed.error;
    }
    const records = await row(
      rootDb.from("attendance_records").select("id").eq("intake_id", i.id),
    );
    const schedules = await row(
      rootDb.from("work_schedule_requests").select("id").eq("intake_id", i.id),
    );
    const exceptions = await row(
      rootDb.from("work_day_exceptions").select("id").eq("intake_id", i.id),
    );
    const noticeKeys = [
      ...records.flatMap((r) => ["clock-in:" + r.id, "clock-out:" + r.id]),
      ...schedules.flatMap((r) =>
        ["pending", "approved", "rejected"].map(
          (s) => "work-schedule:" + r.id + ":" + s,
        ),
      ),
      ...exceptions.flatMap((r) =>
        ["pending", "approved", "rejected"].map(
          (s) => "work-exception:" + r.id + ":" + s,
        ),
      ),
    ];
    if (noticeKeys.length) {
      const deleted = await rootDb
        .from("notifications")
        .delete()
        .in("event_key", noticeKeys);
      if (deleted.error) throw deleted.error;
    }
    for (const table of [
      "mentor_work_tasks",
      "attendance_records",
      "courses",
      "intake_memberships",
      "intake_mentors",
    ] as const) {
      const deleted = await rootDb.from(table).delete().eq("intake_id", i.id);
      if (deleted.error) throw deleted.error;
    }
    const deleted = await rootDb.from("intakes").delete().eq("id", i.id);
    if (deleted.error) throw deleted.error;
  }
  if (ids.length) {
    for (const [table, column] of [
      ["calendar_holidays", "created_by"],
      ["calendar_entries", "owner_id"],
      ["lifecycle_history", "user_id"],
      ["practice_event_history", "learner_id"],
      ["audit_logs", "actor_id"],
      ["file_objects", "owner_id"],
    ] as const) {
      const deleted = await rootDb.from(table).delete().in(column, ids);
      if (deleted.error) throw deleted.error;
    }
  }
  for (const [table, id] of [
    ["program_versions", journal.versionId],
    ["programs", journal.programId],
  ] as const) {
    const deleted = await rootDb.from(table).delete().eq("id", id);
    if (deleted.error) throw deleted.error;
  }
  if (ids.length) {
    const records = await row(rootDb.from("attendance_records").select("id").in("user_id", ids));
    const keys = records.flatMap(record => ["clock-in:" + record.id, "clock-out:" + record.id]);
    if (keys.length) {
      const removedNotices = await rootDb.from("notifications").delete().in("event_key", keys);
      if (removedNotices.error) throw removedNotices.error;
    }
    const removedAttendance = await rootDb.from("attendance_records").delete().in("user_id", ids);
    if (removedAttendance.error) throw removedAttendance.error;
  }
  for (const id of ids) {
    await rootDb
      .from("notification_delivery_ledger")
      .delete()
      .like("job_key", id + ":%");
    const result = await rootDb.auth.admin.deleteUser(id);
    if (result.error && result.error.status !== 404) throw result.error;
  }
  if (ids.length)
    assert.equal(
      (await row(rootDb.from("profiles").select("id").in("id", ids))).length,
      0,
    );
  await rm(path.join(folder, file));
  console.log("Cleaned one recorded, isolated QA fixture.");
}
let userFiles: string[] = [];
try {
  userFiles = await readdir(".cache/qa-users");
} catch {}
for (const file of userFiles.filter((f) => /^[a-f0-9-]{36}\.json$/.test(f))) {
  const record = JSON.parse(
    await readFile(path.join(".cache/qa-users", file), "utf8"),
  ) as { format: number; id: string; email: string; username: string };
  assert.equal(record.format, 1);
  assert.equal(file, record.id + ".json");
  assert(
    record.email.endsWith("@qa.ssi.invalid") &&
      record.username.startsWith("qa."),
  );
  const auth = await rootDb.auth.admin.getUserById(record.id);
  if (auth.data.user) {
    assert.equal(auth.data.user.email, record.email);
    const profile = await rootDb
      .from("profiles")
      .select("code")
      .eq("id", record.id)
      .maybeSingle();
    if (profile.error) throw profile.error;
    if (profile.data) assert.equal(profile.data.code, record.username);
    const programs = await row(
      rootDb.from("programs").select("id").eq("created_by", record.id),
    );
    assert.equal(
      programs.length,
      0,
      "Run recorded fixture cleanup before orphan identity cleanup",
    );
    await rootDb
      .from("notification_delivery_ledger")
      .delete()
      .like("job_key", record.id + ":%");
    await rootDb.from("audit_logs").delete().eq("actor_id", record.id);
    const deleted = await rootDb.auth.admin.deleteUser(record.id);
    if (deleted.error) throw deleted.error;
  }
  await rm(path.join(".cache/qa-users", file));
}
