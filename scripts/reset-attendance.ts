import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

// One-off maintenance command, never run by migrations, builds or the web API.
// The user explicitly requested deleting all existing daily clock records.
if (!process.argv.includes("--execute"))
  throw new Error(
    "Run with --execute only for an explicitly authorized attendance reset.",
  );
const project = "faednefckmaiitumokki",
  cli = path.resolve("node_modules/@supabase/cli-windows-x64/bin/supabase.exe");
const exec = promisify(execFile),
  stamp = new Date().toISOString().replace(/[:.]/g, "-");
const directory = path.resolve(".cache/attendance-resets", stamp);
await mkdir(directory, { recursive: true });
let sequence = 0;
async function query(sql: string, readOnly = false) {
  const file = path.join(
    directory,
    `${sequence++}-${readOnly ? "read" : "write"}.sql`,
  );
  await writeFile(file, sql);
  const result = await exec(
    cli,
    [
      "db",
      "query",
      `--remote=${project}`,
      "--file",
      file,
      "--output",
      "json",
      "--agent",
      "no",
      ...(readOnly ? ["--read-only"] : ["--yes"]),
    ],
    { maxBuffer: 32 * 1024 * 1024 },
  );
  if (!readOnly && result.stdout.trim() === "DO") return { rows: [] };
  const parsed = JSON.parse(result.stdout);
  if (Array.isArray(parsed))
    return { rows: parsed as Array<Record<string, unknown>> };
  assert(Array.isArray(parsed.rows), "Unexpected database query result");
  return parsed as { rows: Array<Record<string, unknown>> };
}
const payload = await query(
  `SELECT jsonb_build_object(
 'project','${project}','exported_at',now(),
 'attendance_records',(SELECT coalesce(jsonb_agg(to_jsonb(a)),'[]') FROM public.attendance_records a),
 'attendance_correction_requests',(SELECT coalesce(jsonb_agg(to_jsonb(a)),'[]') FROM public.attendance_correction_requests a),
 'attendance_audit_logs',(SELECT coalesce(jsonb_agg(to_jsonb(a)),'[]') FROM public.attendance_audit_logs a),
 'notifications',(SELECT coalesce(jsonb_agg(to_jsonb(n)),'[]') FROM public.notifications n WHERE event_key LIKE 'clock-in:%' OR event_key LIKE 'clock-out:%' OR link_path LIKE '%/cham-cong?record=%'),
 'audit_logs',(SELECT coalesce(jsonb_agg(to_jsonb(a)),'[]') FROM public.audit_logs a WHERE entity_id IN(SELECT id::text FROM public.attendance_records))
) AS backup;`,
  true,
);
const backup = payload.rows[0]?.backup as Record<string, unknown>;
assert.equal(backup.project, project);
const records = backup.attendance_records as Array<{ id: string }>;
assert(Array.isArray(records));
const ids = records.map((r) => r.id);
assert(
  ids.every((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id),
  ),
);
const backupFile = path.join(directory, "attendance-backup.json");
await writeFile(backupFile, JSON.stringify(backup, null, 2), { flag: "wx" });
if (!ids.length) {
  console.log(JSON.stringify({ project, deleted: 0, backupFile }));
  process.exit(0);
}
const sqlIds = `ARRAY[${ids.map((id) => `'${id}'::uuid`).join(",")}]`;
await query(`DO $reset$ BEGIN
 LOCK TABLE public.attendance_records IN SHARE ROW EXCLUSIVE MODE;
  IF (SELECT count(*) FROM public.attendance_records)<>${ids.length} OR EXISTS(SELECT 1 FROM public.attendance_records WHERE NOT(id=ANY(${sqlIds}))) THEN
   RAISE EXCEPTION 'Attendance changed since backup; aborting without deleting. Create a new backup and retry.';
  END IF;
 DELETE FROM public.notifications WHERE event_key LIKE 'clock-in:%' OR event_key LIKE 'clock-out:%' OR link_path LIKE '%/cham-cong?record=%';
 DELETE FROM public.audit_logs WHERE entity_id=ANY(${sqlIds}::text[]);
 DELETE FROM public.attendance_records WHERE id=ANY(${sqlIds});
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_data,reason)
 VALUES(NULL,'RESET_ATTENDANCE','attendance_reset',gen_random_uuid(),jsonb_build_object('deleted_records',${ids.length},'remaining_records',0),'User authorized removing all existing daily attendance before adopting approved weekly schedules');
 END $reset$;`);
const result = await query(
  `SELECT (SELECT count(*) FROM public.attendance_records) AS remaining_records,
 (SELECT count(*) FROM public.attendance_correction_requests) AS remaining_corrections,
 (SELECT count(*) FROM public.attendance_audit_logs) AS remaining_attendance_audits;`,
  true,
);
assert.equal(Number(result.rows[0]?.remaining_records), 0);
assert.equal(Number(result.rows[0]?.remaining_corrections), 0);
assert.equal(Number(result.rows[0]?.remaining_attendance_audits), 0);
const summary = { project, deleted: ids.length, backupFile, ...result.rows[0] };
await writeFile(
  path.join(directory, "result.json"),
  JSON.stringify(summary, null, 2),
);
console.log(JSON.stringify(summary));
