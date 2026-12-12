import { remoteQuery } from "./lib/cloud-backup.ts";
try {
  const rows = await remoteQuery(
    `SELECT j.jobname,j.schedule,j.active,d.status,d.end_time FROM cron.job j LEFT JOIN LATERAL(SELECT status,end_time FROM cron.job_run_details WHERE jobid=j.jobid ORDER BY start_time DESC LIMIT 1)d ON true WHERE j.jobname='ssi-training-maintenance';`,
  );
  const storage = await remoteQuery(
    `SELECT (SELECT pg_database_size(current_database())) AS database_bytes,(SELECT coalesce(sum((metadata->>'size')::bigint),0) FROM storage.objects) AS storage_bytes,(SELECT count(*) FROM storage.objects) AS storage_objects;`,
  );
  const latest = rows[0] as
    | { active?: boolean; status?: string; end_time?: string }
    | undefined;
  const cronOk =
    !!latest?.active &&
    latest.status === "succeeded" &&
    !!latest.end_time &&
    Date.now() - Date.parse(latest.end_time) < 15 * 60 * 1000;
  console.log(
    JSON.stringify({
      checkedAt: new Date().toISOString(),
      cronOk,
      cron: rows,
      usage: storage,
    }),
  );
  if (!cronOk) process.exitCode = 1;
} catch {
  console.error(
    "Could not verify cloud operations; check operator CLI access and connectivity.",
  );
  process.exitCode = 1;
}
