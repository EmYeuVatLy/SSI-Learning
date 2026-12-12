import { createClient } from "@supabase/supabase-js";
import type { AppEnvBindings } from "./env.ts";
import { getBackendStatus } from "./env.ts";
type Result = {
  ok: boolean;
  checks: { configuration: boolean; database: boolean; storage: boolean };
};
let cached: { identity: string; until: number; result: Result } | null = null;
let inFlight: { identity: string; promise: Promise<Result> } | null = null;
export async function checkReadiness(env: AppEnvBindings): Promise<Result> {
  const configured = getBackendStatus(env).configured;
  if (!configured)
    return {
      ok: false,
      checks: { configuration: false, database: false, storage: false },
    };
  const identity = env.SUPABASE_URL + "|" + env.SUPABASE_SERVICE_ROLE_KEY;
  if (cached?.identity === identity && cached.until > Date.now())
    return cached.result;
  if (inFlight?.identity === identity) return inFlight.promise;
  const promise = (async () => {
    const deadline = AbortSignal.timeout(4000);
    const db = createClient(env.SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) =>
          fetch(input, {
            ...init,
            signal: init?.signal
              ? AbortSignal.any([deadline, init.signal])
              : deadline,
          }),
      },
    });
    const results = await Promise.race([
      Promise.allSettled([
        db
          .from("system_settings")
          .select("key", { head: true, count: "exact" })
          .limit(1),
        db.storage.getBucket("ssi-private-files"),
      ]),
      new Promise<null>((resolve) =>
        deadline.addEventListener("abort", () => resolve(null), { once: true }),
      ),
    ]);
    if (!results)
      return {
        ok: false,
        checks: { configuration: true, database: false, storage: false },
      };
    const [database, storage] = results;
    const checks = {
      configuration: true,
      database: database.status === "fulfilled" && !database.value.error,
      storage: storage.status === "fulfilled" && !storage.value.error,
    };
    const result = { ok: checks.database && checks.storage, checks };
    cached = {
      identity,
      until: Date.now() + (result.ok ? 10000 : 2000),
      result,
    };
    return result;
  })().catch(() => ({
    ok: false,
    checks: { configuration: true, database: false, storage: false },
  }));
  inFlight = { identity, promise };
  try {
    return await promise;
  } finally {
    if (inFlight?.promise === promise) inFlight = null;
  }
}
