import "dotenv/config";
import { createFixture, api } from "../tests/helpers/qa.ts";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const f = await createFixture();
try {
  const initial = await (await api(f.learner, "/workspace")).json();
  assert(initial.syncToken);
  const measure = async (path: string) => {
    const samples: number[] = [],
      sizes: number[] = [];
    for (let n = 0; n < 20; n++) {
      const start = performance.now(),
        r = await api(f.learner, path),
        body = await r.text();
      assert.equal(r.status, 200);
      samples.push(performance.now() - start);
      sizes.push(Buffer.byteLength(body));
    }
    samples.sort((a, b) => a - b);
    return {
      requests: 20,
      p50Ms: Math.round(samples[9]),
      p95Ms: Math.round(samples[18]),
      responseBytes: Math.round(
        sizes.reduce((a, b) => a + b, 0) / sizes.length,
      ),
      errors: 0,
    };
  };
  const full = await measure("/workspace"),
    idle = await measure("/workspace/updates?since=" + initial.syncToken);
  const report = {
    measuredAt: new Date().toISOString(),
    environment:
      "isolated local Supabase; authenticated learner; 20 sequential reads per route",
    fullWorkspace: full,
    idleChangeProbe: idle,
    bodyReductionPercent: Number(
      (100 * (1 - idle.responseBytes / full.responseBytes)).toFixed(1),
    ),
    note: "Compares old full-poll behavior with the new idle probe on the same updated backend. Hosted latency is measured separately; no production load test.",
  };
  await writeFile(
    ".review/workspace-performance.json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report));
} finally {
  await f.cleanup();
}
