import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import {
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import {
  mkdir,
  readFile,
  writeFile,
  readdir,
  rm,
  stat,
} from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { setDefaultCACertificates, getCACertificates } from "node:tls";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
export const cloudProject = "faednefckmaiitumokki";
if (process.platform === "win32")
  setDefaultCACertificates([
    ...getCACertificates("default"),
    ...getCACertificates("system"),
  ]);
if (!process.env.SSL_CERT_FILE && existsSync(".cache/windows-roots.pem"))
  process.env.SSL_CERT_FILE = path.resolve(".cache/windows-roots.pem");
export const cli = path.resolve(
  "node_modules/@supabase/cli-windows-x64/bin/supabase.exe",
);
const exec = promisify(execFile);
export const digest = (b: Uint8Array) =>
  createHash("sha256").update(b).digest("hex");
export async function fileDigest(file: string) {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}
export async function privateDirectory(directory: string) {
  await mkdir(directory, { recursive: true });
  if (process.platform === "win32") {
    const sid = (
      await exec("powershell.exe", [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "[Security.Principal.WindowsIdentity]::GetCurrent().User.Value",
      ])
    ).stdout.trim();
    assert(/^S-1-/.test(sid));
    await exec("icacls.exe", [
      path.resolve(directory),
      "/inheritance:r",
      "/grant:r",
      `*${sid}:(OI)(CI)F`,
    ]);
  }
}
async function dpapi(input: string, protect: boolean): Promise<string> {
  assert.equal(
    process.platform,
    "win32",
    "DPAPI key management is supported on the operator Windows machine",
  );
  const method = protect ? "Protect" : "Unprotect";
  const script = `Add-Type -AssemblyName System.Security; $value=[Console]::In.ReadToEnd().Trim(); $bytes=[Convert]::FromBase64String($value); $result=[Security.Cryptography.ProtectedData]::${method}($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($result));`;
  return new Promise((resolve, reject) => {
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
    );
    let output = "",
      error = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (error += d));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(output.trim())
        : reject(new Error("DPAPI operation failed")),
    );
    child.stdin.end(input);
  });
}
const keyDir = path.join(
  os.homedir(),
  ".codex",
  "secrets",
  "ssi-training-backup",
);
const keyPath = path.join(keyDir, "master-key.dpapi");
export async function backupKey() {
  await privateDirectory(keyDir);
  try {
    return Buffer.from(
      await dpapi(await readFile(keyPath, "utf8"), false),
      "base64",
    );
  } catch (e) {
    try {
      await stat(keyPath);
      throw new Error(
        "Existing backup key could not be decrypted; do not overwrite it.",
      );
    } catch (s) {
      if ((s as NodeJS.ErrnoException).code !== "ENOENT") throw s;
    }
  }
  const key = randomBytes(32);
  await writeFile(keyPath, await dpapi(key.toString("base64"), true), {
    flag: "wx",
  });
  return key;
}
export async function cloudAdmin() {
  const result = await exec(
    cli,
    [
      "projects",
      "api-keys",
      `--remote=${cloudProject}`,
      "--reveal",
      "--output",
      "json",
      "--agent",
      "no",
    ],
    { maxBuffer: 1024 * 1024 },
  );
  const keys = JSON.parse(result.stdout),
    service = keys.find((k: { name: string }) => k.name === "service_role"),
    anon = keys.find((k: { name: string }) => k.name === "anon");
  assert(service?.api_key && anon?.api_key, "Project keys unavailable");
  return {
    db: createClient(`https://${cloudProject}.supabase.co`, service.api_key, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    anonKey: anon.api_key as string,
  };
}
export async function remoteQuery<T = Record<string, unknown>>(
  sql: string,
): Promise<T[]> {
  const dir = path.resolve(".cache/cloud-query");
  await privateDirectory(dir);
  const file = path.join(dir, randomBytes(8).toString("hex") + ".sql");
  await writeFile(file, sql);
  try {
    const r = await exec(
      cli,
      [
        "db",
        "query",
        `--remote=${cloudProject}`,
        "--read-only",
        "--output",
        "json",
        "--agent",
        "no",
        "--file",
        file,
      ],
      { maxBuffer: 16 * 1024 * 1024 },
    );
    const value = JSON.parse(r.stdout);
    return Array.isArray(value) ? value : value.rows;
  } finally {
    await rm(file, { force: true });
  }
}
export interface BackupProbe {
  userId: string;
  email: string;
  password: string;
  bucket: string;
  storagePath: string;
  fileId: string;
  sha256: string;
}
export interface CloudManifest {
  format: 1;
  project: string;
  createdAt: string;
  startedAt: string;
  operatorKey: "Windows DPAPI CurrentUser";
  counts: Record<string, number>;
  files: Array<{
    bucket: string;
    storagePath: string;
    archivePath: string;
    mime: string;
    size: number;
    sha256: string;
  }>;
  buckets: Array<{
    id: string;
    name: string;
    public: boolean;
    fileSizeLimit: number | null;
    allowedMimeTypes: string[] | null;
  }>;
  storagePolicies: unknown[];
  database: { schemaSha256: string; dataSha256: string };
  limitations: string[];
  verificationProbe?: BackupProbe;
}
export async function exportCloudBackup(
  db: SupabaseClient,
  destination?: string,
  verificationProbe?: BackupProbe,
) {
  const startedAt = new Date().toISOString(),
    root = path.resolve(
      destination ||
        path.join("backups", "cloud-" + startedAt.replace(/[:.]/g, "-")),
    );
  assert(
    root.startsWith(path.resolve("backups") + path.sep),
    "Cloud backups must stay inside the workspace backups folder",
  );
  await privateDirectory(root);
  const staging = path.join(root, "private-staging");
  await privateDirectory(staging);
  try {
    // pg_dump holds one consistent database snapshot. Ephemeral auth sessions are
    // intentionally excluded; restored users must create new sessions.
    await exec(
      cli,
      [
        "db",
        "dump",
        `--remote=${cloudProject}`,
        "--schema",
        "public,ssi_operations",
        "--file",
        path.join(staging, "schema.sql"),
        "--yes",
        "--agent",
        "no",
      ],
      { maxBuffer: 1024 * 1024 },
    );
    await exec(
      cli,
      [
        "db",
        "dump",
        `--remote=${cloudProject}`,
        "--schema",
        "public,auth",
        "--data-only",
        "--use-copy",
        "--exclude",
        "auth.schema_migrations,auth.sessions,auth.refresh_tokens,auth.one_time_tokens,auth.audit_log_entries,auth.flow_state",
        "--file",
        path.join(staging, "data.sql"),
        "--yes",
        "--agent",
        "no",
      ],
      { maxBuffer: 1024 * 1024 },
    );
    const countsRows = await remoteQuery<{ sql: string }>(
      `SELECT string_agg(format('SELECT %L AS name,count(*) AS total FROM %I.%I',schemaname||'.'||tablename,schemaname,tablename),' UNION ALL ') AS sql FROM pg_tables WHERE schemaname='public' OR (schemaname='auth' AND tablename IN ('users','identities','mfa_factors'));`,
    );
    const counts = Object.fromEntries(
      (
        await remoteQuery<{ name: string; total: number }>(countsRows[0].sql)
      ).map((r) => [r.name, Number(r.total)]),
    );
    const policies = await remoteQuery(
      `SELECT tablename,policyname,permissive,to_jsonb(roles) AS roles,cmd,qual,with_check FROM pg_policies WHERE schemaname='storage';`,
    );
    const bucketResult = await db.storage.listBuckets();
    if (bucketResult.error)
      throw new Error("Could not list source storage buckets");
    const manifest: CloudManifest = {
      format: 1,
      project: cloudProject,
      createdAt: "",
      startedAt,
      operatorKey: "Windows DPAPI CurrentUser",
      counts,
      files: [],
      buckets: bucketResult.data.map((b) => ({
        id: b.id,
        name: b.name,
        public: b.public,
        fileSizeLimit: b.file_size_limit ?? null,
        allowedMimeTypes: b.allowed_mime_types ?? null,
      })),
      storagePolicies: policies,
      database: {
        schemaSha256: await fileDigest(path.join(staging, "schema.sql")),
        dataSha256: await fileDigest(path.join(staging, "data.sql")),
      },
      limitations: [
        "Ephemeral Auth sessions are excluded; users sign in again.",
        "Provider OAuth secrets, JWT signing keys, MFA encryption keys, SMTP, Vercel environment variables, database login roles and platform settings must be restored separately.",
        "Database snapshot and Storage bytes are captured separately; per-object metadata is checked for changes. Schedule a quiet maintenance window for strict cross-service consistency.",
        "DPAPI master key requires this Windows user profile; arrange an encrypted off-machine recovery copy before relying on this machine as the only backup.",
      ],
    };
    for (const bucket of bucketResult.data) {
      const walk = async (prefix: string) => {
        for (let offset = 0; ; offset += 100) {
          const listed = await db.storage
            .from(bucket.id)
            .list(prefix, {
              limit: 100,
              offset,
              sortBy: { column: "name", order: "asc" },
            });
          if (listed.error) throw new Error("Storage listing failed");
          for (const item of listed.data) {
            const storagePath = prefix ? prefix + "/" + item.name : item.name;
            if (!item.id) {
              await walk(storagePath);
              continue;
            }
            const before = await db.storage.from(bucket.id).info(storagePath);
            if (before.error || !before.data)
              throw new Error("Storage metadata failed");
            const download = await db.storage
              .from(bucket.id)
              .download(storagePath);
            if (download.error) throw new Error("Storage download failed");
            const bytes = new Uint8Array(await download.data.arrayBuffer());
            const after = await db.storage.from(bucket.id).info(storagePath);
            if (
              after.error ||
              JSON.stringify(before.data) !== JSON.stringify(after.data) ||
              bytes.length !== Number(before.data.size)
            )
              throw new Error(
                "Storage changed during backup; retry in a quiet window",
              );
            const archivePath =
              "storage/" +
              digest(Buffer.from(bucket.id + "/" + storagePath)) +
              ".bin";
            await mkdir(path.join(staging, "storage"), { recursive: true });
            await writeFile(path.join(staging, archivePath), bytes);
            manifest.files.push({
              bucket: bucket.id,
              storagePath,
              archivePath,
              mime: before.data.contentType || "application/octet-stream",
              size: bytes.length,
              sha256: digest(bytes),
            });
          }
          if (listed.data.length < 100) break;
        }
      };
      await walk("");
    }
    manifest.verificationProbe = verificationProbe;
    manifest.createdAt = new Date().toISOString();
    await writeFile(
      path.join(staging, "manifest.json"),
      JSON.stringify(manifest, null, 2),
    );
    const zip = new JSZip();
    for (const name of [
      "schema.sql",
      "data.sql",
      "manifest.json",
      ...manifest.files.map((f) => f.archivePath),
    ])
      zip.file(name, createReadStream(path.join(staging, name)));
    const nonce = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", await backupKey(), nonce),
      archive = path.join(root, "backup.zip.enc");
    await pipeline(
      zip.generateNodeStream({
        streamFiles: true,
        compression: "DEFLATE",
        compressionOptions: { level: 6 },
      }),
      cipher,
      createWriteStream(archive),
    );
    const envelope = {
      format: 1,
      project: cloudProject,
      createdAt: manifest.createdAt,
      algorithm: "AES-256-GCM",
      nonce: nonce.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
      sha256: await fileDigest(archive),
      keyLocation:
        "Windows user DPAPI key under .codex/secrets/ssi-training-backup",
    };
    await writeFile(
      path.join(root, "envelope.json"),
      JSON.stringify(envelope, null, 2),
    );
    // Declare success only after the encrypted archive can be opened and every
    // SQL/object checksum matches the manifest. Plain verification stays in the
    // same protected staging directory and is removed by the finally block.
    await decryptCloudBackup(root, path.join(staging, "verify"));
    return {
      directory: root,
      createdAt: manifest.createdAt,
      fileCount: manifest.files.length,
      tableCount: Object.keys(counts).length,
      encrypted: true,
      elapsedSeconds: Math.round((Date.now() - Date.parse(startedAt)) / 1000),
    };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
export async function decryptCloudBackup(directory: string, target: string) {
  const source = path.resolve(directory),
    envelope = JSON.parse(
      await readFile(path.join(source, "envelope.json"), "utf8"),
    );
  assert.equal(envelope.project, cloudProject);
  assert.equal(envelope.algorithm, "AES-256-GCM");
  assert.equal(
    await fileDigest(path.join(source, "backup.zip.enc")),
    envelope.sha256,
    "Encrypted archive checksum mismatch",
  );
  await privateDirectory(target);
  const decipher = createDecipheriv(
    "aes-256-gcm",
    await backupKey(),
    Buffer.from(envelope.nonce, "base64"),
  );
  decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
  const zipPath = path.join(target, "archive.zip");
  await pipeline(
    createReadStream(path.join(source, "backup.zip.enc")),
    decipher,
    createWriteStream(zipPath),
  );
  const zip = await JSZip.loadAsync(await readFile(zipPath));
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const resolved = path.resolve(target, entry.name);
    assert(
      resolved.startsWith(path.resolve(target) + path.sep) &&
        !path.isAbsolute(entry.name),
      "Invalid archive entry",
    );
    await mkdir(path.dirname(resolved), { recursive: true });
    await writeFile(resolved, await entry.async("nodebuffer"));
  }
  await rm(zipPath, { force: true });
  const m = JSON.parse(
    await readFile(path.join(target, "manifest.json"), "utf8"),
  ) as CloudManifest;
  assert.equal(
    await fileDigest(path.join(target, "schema.sql")),
    m.database.schemaSha256,
  );
  assert.equal(
    await fileDigest(path.join(target, "data.sql")),
    m.database.dataSha256,
  );
  for (const file of m.files)
    assert.equal(
      await fileDigest(path.join(target, file.archivePath)),
      file.sha256,
    );
  return m;
}
