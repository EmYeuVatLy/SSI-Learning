import { test } from "node:test";
import assert from "node:assert/strict";
import { createFixture, api } from "./helpers/qa.ts";
import { apiApp } from "../server/app.ts";
import { assertIsolatedTestTarget } from "./helpers/safety.ts";
test("test safety rejects production URLs before any writes", () => {
  assert.throws(() =>
    assertIsolatedTestTarget("https://faednefckmaiitumokki.supabase.co"),
  );
  assert.throws(() =>
    assertIsolatedTestTarget(
      "http://127.0.0.1:54321",
      "https://ssi-training.vercel.app",
    ),
  );
  assert.doesNotThrow(() => assertIsolatedTestTarget("http://127.0.0.1:54321"));
});
test("liveness and bounded readiness report real service availability without exposing credentials", async () => {
  const live = await apiApp.request("http://localhost:3000/api/live");
  assert.equal(live.status, 200);
  const ready = await apiApp.request("http://localhost:3000/api/ready");
  assert.equal(ready.status, 200, JSON.stringify(await ready.clone().json()));
  const body = await ready.json();
  assert.deepEqual(body.checks, {
    configuration: true,
    database: true,
    storage: true,
  });
  assert(
    !JSON.stringify(body).includes(process.env.SUPABASE_SERVICE_ROLE_KEY!),
  );
  const begin = performance.now();
  const bad = await apiApp.request(
    "http://localhost:3000/api/ready",
    {},
    { ...process.env, SUPABASE_URL: "http://127.0.0.1:1" },
  );
  assert.equal(bad.status, 503);
  assert(performance.now() - begin < 5000);
});
test("idle updates are small, revisions change after writes and revoked sessions cannot poll", async () => {
  const f = await createFixture();
  try {
    const full = await (await api(f.learner, "/workspace")).json();
    assert.match(full.syncToken, /^[a-f0-9]{32}$/);
    const poll = await api(
      f.learner,
      "/workspace/updates?since=" + full.syncToken,
    );
    assert.equal(poll.status, 200);
    const text = await poll.text();
    assert.equal(JSON.parse(text).changed, false);
    assert(text.length < 500);
    assert(!text.includes("profiles"));
    assert.equal(
      (await api(f.learner, "/attendance/clock-in", "POST")).status,
      200,
    );
    assert.equal(
      (
        await (
          await api(f.learner, "/workspace/updates?since=" + full.syncToken)
        ).json()
      ).changed,
      true,
    );
    assert.equal((await api(f.learner, "/auth/logout", "POST")).status, 200);
    assert.equal(
      (await api(f.learner, "/workspace/updates?since=" + full.syncToken))
        .status,
      401,
    );
  } finally {
    await f.cleanup();
  }
});
