import { cloudAdmin, exportCloudBackup } from "./lib/cloud-backup.ts";
const { db } = await cloudAdmin();
try {
  console.log(JSON.stringify(await exportCloudBackup(db)));
} catch {
  console.error(
    "Cloud backup failed. No successful backup was declared; inspect operator connectivity/permissions and retry.",
  );
  process.exitCode = 1;
}
