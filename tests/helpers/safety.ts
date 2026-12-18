import assert from "node:assert/strict";
export function assertIsolatedTestTarget(
  url = process.env.SUPABASE_URL || "",
  baseUrl = process.env.E2E_BASE_URL || "http://localhost:3000",
) {
  for (const target of [url, baseUrl]) {
    const parsed = new URL(target);
    assert(
      ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname),
      "QA writes/load tests require an isolated local stack. Hosted/production targets are blocked.",
    );
  }
}
