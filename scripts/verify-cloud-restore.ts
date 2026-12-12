import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import {
  cloudAdmin,
  exportCloudBackup,
  decryptCloudBackup,
  cli,
  digest,
  privateDirectory,
  type BackupProbe,
} from "./lib/cloud-backup.ts";
const exec = promisify(execFile),
  lab = path.resolve(".cache/cloud-restore-lab"),
  project = "ssi-cloud-restore-lab",
  container = "supabase_db_" + project,
  started = Date.now();
assert(lab.startsWith(path.resolve(".cache") + path.sep));
assert(container === "supabase_db_ssi-cloud-restore-lab");
await privateDirectory(lab);
const { db } = await cloudAdmin();
let probe: BackupProbe | undefined;
let stage = "create isolated QA proof";
let startedLab = false;
let createdSourceProbe = false;
let backup: { directory: string };
const archiveIndex = process.argv.indexOf("--backup");
const reuseDirectory =
  archiveIndex >= 0 ? process.argv[archiveIndex + 1] : undefined;
try {
  if (!reuseDirectory) {
    const email = `${randomUUID()}@qa.ssi.invalid`,
      password = randomBytes(24).toString("base64url");
    const auth = await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert(auth.data.user && !auth.error);
    createdSourceProbe = true;
    probe = {
      userId: auth.data.user.id,
      email,
      password,
      bucket: "ssi-private-files",
      storagePath: `${auth.data.user.id}/backup-proof/${randomUUID()}.txt`,
      fileId: randomUUID(),
      sha256: "",
    };
    const profile = await db
      .from("profiles")
      .insert({
        id: probe.userId,
        code: "backup-qa." + randomUUID(),
        full_name: "Backup restore verification",
        role: "learner",
        must_change_password: false,
      });
    assert.equal(profile.error, null);
    const bytes = Buffer.from("Private cloud restore proof " + randomUUID());
    probe.sha256 = digest(bytes);
    const upload = await db.storage
      .from(probe.bucket)
      .upload(probe.storagePath, bytes, { contentType: "text/plain" });
    assert.equal(upload.error, null);
    const metadata = await db
      .from("file_objects")
      .insert({
        id: probe.fileId,
        bucket_name: probe.bucket,
        storage_path: probe.storagePath,
        original_name: "backup-proof.txt",
        mime_type: "text/plain",
        size_bytes: bytes.length,
        entity_type: "material",
        entity_id: randomUUID(),
        owner_id: probe.userId,
        uploaded_at: new Date().toISOString(),
      });
    assert.equal(metadata.error, null);
    stage = "encrypted cloud backup";
    backup = await exportCloudBackup(db, undefined, probe);
    await writeFile(
      ".review/latest-cloud-backup.json",
      JSON.stringify(backup, null, 2),
    );
    console.log(
      "Encrypted cloud snapshot created; restoring into a fixed local lab.",
    );
  } else {
    backup = { directory: path.resolve(reuseDirectory) };
  }
  stage = "start isolated restore stack";
  await mkdir(path.join(lab, "supabase"), { recursive: true });
  const config = await readFile("supabase/config.jsonc", "utf8");
  await writeFile(
    path.join(lab, "supabase/config.jsonc"),
    config
      .replace('"ssi-training-web"', JSON.stringify(project))
      .replaceAll("543", "573"),
  );
  await exec(
    cli,
    [
      "start",
      "--workdir",
      lab,
      "--exclude",
      "studio,realtime,edge-runtime,logflare,vector,imgproxy,supavisor",
    ],
    { maxBuffer: 10 * 1024 * 1024 },
  );
  startedLab = true;
  const raw = await exec(cli, ["status", "--workdir", lab, "--output", "env"]);
  const env = Object.fromEntries(
    raw.stdout
      .split(/\r?\n/)
      .filter((l) => /^\w+=/.test(l))
      .map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
      }),
  );
  assert.equal(new URL(env.API_URL).hostname, "127.0.0.1");
  assert.equal(new URL(env.API_URL).port, "57321");
  const staging = path.join(lab, "private-restore");
  stage = "decrypt and verify checksums";
  const manifest = await decryptCloudBackup(backup.directory, staging);
  probe ||= manifest.verificationProbe;
  assert(
    probe,
    "Archive requires a QA verification identity for the sign-in drill",
  );
  stage = "restore schema and Auth/business data";
  await exec("docker", [
    "cp",
    path.join(staging, "schema.sql"),
    container + ":/tmp/ssi-cloud-schema.sql",
  ]);
  await exec("docker", [
    "cp",
    path.join(staging, "data.sql"),
    container + ":/tmp/ssi-cloud-data.sql",
  ]);
  // Only the exact local lab container is accepted. Production receives no restore SQL.
  await exec("docker", [
    "exec",
    container,
    "psql",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    "DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS ssi_operations CASCADE; TRUNCATE auth.users CASCADE;",
  ]);
  await exec(
    "docker",
    [
      "exec",
      container,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-f",
      "/tmp/ssi-cloud-schema.sql",
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  await exec(
    "docker",
    [
      "exec",
      container,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-f",
      "/tmp/ssi-cloud-data.sql",
    ],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  stage = "verify restored table counts";
  for (const [table, total] of Object.entries(manifest.counts)) {
    assert(/^(public|auth)\.[a-z_]+$/.test(table));
    const countResult: { stdout: string; stderr: string } = await exec(
      "docker",
      [
        "exec",
        container,
        "psql",
        "-U",
        "postgres",
        "-d",
        "postgres",
        "-Atc",
        `SELECT count(*) FROM ${table}`,
      ],
    );
    assert.equal(
      Number(countResult.stdout.trim()),
      total,
      "Restored table count mismatch: " + table,
    );
  }
  stage = "restore storage policies and bytes";
  const q = (s: string) => '"' + s.replaceAll('"', '""') + '"';
  for (const policy of manifest.storagePolicies as Array<{
    tablename: string;
    policyname: string;
    roles: string[];
    cmd: string;
    permissive: string;
    qual: string | null;
    with_check: string | null;
  }>) {
    assert(/^[a-z_]+$/.test(policy.tablename));
    assert(
      ["SELECT", "INSERT", "UPDATE", "DELETE", "ALL"].includes(policy.cmd),
    );
    const statement = `DROP POLICY IF EXISTS ${q(policy.policyname)} ON storage.${q(policy.tablename)}; CREATE POLICY ${q(policy.policyname)} ON storage.${q(policy.tablename)} AS ${policy.permissive === "RESTRICTIVE" ? "RESTRICTIVE" : "PERMISSIVE"} FOR ${policy.cmd} TO ${(Array.isArray(policy.roles) ? policy.roles : String(policy.roles).replace(/[{}]/g, "").split(",")).map((r) => (r === "public" ? "PUBLIC" : q(r))).join(",")}${policy.qual ? " USING (" + policy.qual + ")" : ""}${policy.with_check ? " WITH CHECK (" + policy.with_check + ")" : ""};`;
    await exec("docker", [
      "exec",
      container,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      statement,
    ]);
  }
  const restored = createClient(env.API_URL, env.SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  for (const bucket of manifest.buckets) {
    const made = await restored.storage.createBucket(bucket.id, {
      public: bucket.public,
      fileSizeLimit: bucket.fileSizeLimit || undefined,
      allowedMimeTypes: bucket.allowedMimeTypes || undefined,
    });
    if (
      made.error &&
      !made.error.message.toLowerCase().includes("already exists")
    )
      throw new Error("Bucket recreation failed");
  }
  for (const file of manifest.files) {
    const saved = await restored.storage
      .from(file.bucket)
      .upload(
        file.storagePath,
        await readFile(path.join(staging, file.archivePath)),
        { contentType: file.mime, upsert: true },
      );
    assert.equal(saved.error, null);
    const downloaded = await restored.storage
      .from(file.bucket)
      .download(file.storagePath);
    assert(downloaded.data && !downloaded.error);
    assert.equal(
      digest(new Uint8Array(await downloaded.data.arrayBuffer())),
      file.sha256,
    );
  }
  stage = "restart and verify QA Auth/RLS/private storage";
  await exec("docker", [
    "restart",
    container,
    "supabase_auth_" + project,
    "supabase_rest_" + project,
    "supabase_storage_" + project,
  ]);
  let signed;
  const anon = createClient(env.API_URL, env.ANON_KEY, {
    auth: { persistSession: false },
  });
  for (let attempt = 0; attempt < 25; attempt++) {
    signed = await anon.auth.signInWithPassword({
      email: probe.email,
      password: probe.password,
    });
    if (signed.data.session) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  assert(signed?.data.session, "Restored QA identity could not sign in");
  const token = signed.data.session.access_token,
    user = createClient(env.API_URL, env.ANON_KEY, {
      auth: { persistSession: false },
      global: { headers: { Authorization: "Bearer " + token } },
    });
  const principal = await user.rpc("rpc_request_principal");
  assert.equal((principal.data as { id?: string })?.id, probe.userId);
  let file = await user.storage.from(probe.bucket).download(probe.storagePath);
  for (let attempt = 0; file.error && attempt < 20; attempt++) {
    await new Promise((r) => setTimeout(r, 1000));
    file = await user.storage.from(probe.bucket).download(probe.storagePath);
  }
  if (file.error || !file.data)
    throw new Error(
      "Restored private storage read failed: " + JSON.stringify(file.error),
    );
  assert.equal(
    digest(new Uint8Array(await file.data.arrayBuffer())),
    probe.sha256,
  );
  const anonymous = createClient(env.API_URL, env.ANON_KEY, {
    auth: { persistSession: false },
  });
  assert(
    (await anonymous.storage.from(probe.bucket).download(probe.storagePath))
      .error,
  );
  const report = {
    verifiedAt: new Date().toISOString(),
    source: "Supabase cloud " + manifest.project,
    target: "isolated local Supabase restore lab",
    backupDirectory: backup.directory,
    encrypted: true,
    checksumVerified: true,
    restoredTables: Object.keys(manifest.counts).length,
    verifiedFiles: manifest.files.length,
    qaLoginAfterRestart: true,
    privateFileThroughRls: true,
    anonymousFileDenied: true,
    elapsedSeconds: Math.round((Date.now() - started) / 1000),
    limitations: manifest.limitations,
  };
  await writeFile(
    ".review/cloud-restore-result.json",
    JSON.stringify(report, null, 2),
  );
  await rm(path.join(lab, "private-error.log"), { force: true });
  console.log(JSON.stringify(report));
} catch (error) {
  await writeFile(
    path.join(lab, "private-error.log"),
    String((error as { stack?: string }).stack || error) +
      "\n" +
      String((error as { stderr?: string }).stderr || ""),
  );
  console.error(
    "Cloud restore drill failed at stage: " +
      stage +
      ". Private diagnostics saved under .cache/cloud-restore-lab.",
  );
  process.exitCode = 1;
} finally {
  if (probe && createdSourceProbe) {
    await db.storage.from(probe.bucket).remove([probe.storagePath]);
    await db.from("file_objects").delete().eq("id", probe.fileId);
    const removed = await db.auth.admin.deleteUser(probe.userId);
    if (removed.error) {
      console.error("QA backup identity cleanup needs operator attention.");
      process.exitCode = 1;
    }
  }
  if (startedLab) {
    assert(container === "supabase_db_ssi-cloud-restore-lab");
    await exec(cli, ["stop", "--workdir", lab, "--no-backup"]);
  }
  const restorePath = path.resolve(lab, "private-restore");
  assert(restorePath.startsWith(lab + path.sep));
  await rm(restorePath, { recursive: true, force: true });
}
