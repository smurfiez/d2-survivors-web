import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createReplayFixture } from "../lib/replay-fixture.mjs";

const res = () => ({ status: 0, body: "", writeHead(s) { this.status = s; }, end(b = "") { this.body = b; } });
test("leases a job and records its verdict", () => {
  const dir = mkdtempSync(join(tmpdir(), "fix-"));
  writeFileSync(join(dir, "job.json"), JSON.stringify({ turns: [] }));
  writeFileSync(join(dir, "kit.pack"), "KIT");
  const fx = createReplayFixture(dir);
  const r1 = res(); assert.equal(fx.handle({ method: "POST", url: "/v1/replays/lease" }, r1), true);
  const lease = JSON.parse(r1.body);
  assert.equal(lease.lease, "1");
  const r2 = res(); fx.handle({ method: "POST", url: "/v1/replays/lease/1" , body: JSON.stringify({ verdict: { ok: true } }) }, r2);
  assert.deepEqual(fx.verdicts[0], { lease: "1", verdict: { ok: true } });
  assert.deepEqual(JSON.parse(r2.body), { again: 5 });
});

test("serves the kit pack bytes for any build", () => {
  const dir = mkdtempSync(join(tmpdir(), "fix-"));
  writeFileSync(join(dir, "job.json"), JSON.stringify({ turns: [] }));
  writeFileSync(join(dir, "kit.pack"), Buffer.from([0, 1, 2, 255]));
  const fx = createReplayFixture(dir);
  const r = res();
  assert.equal(fx.handle({ method: "GET", url: "/v1/replays/kit/20261222.1" }, r), true);
  assert.equal(r.status, 200);
  assert.deepEqual(Buffer.from(r.body), Buffer.from([0, 1, 2, 255]));
});

test("answers no_kit when the fixture has no kit.pack", () => {
  const dir = mkdtempSync(join(tmpdir(), "fix-"));
  writeFileSync(join(dir, "job.json"), JSON.stringify({ turns: [] }));
  const fx = createReplayFixture(dir);
  const r = res();
  assert.equal(fx.handle({ method: "GET", url: "/v1/replays/kit/b1" }, r), true);
  assert.equal(r.status, 404);
  assert.deepEqual(JSON.parse(r.body), { error: "no_kit" });
});

test("lease ids increment and due is now plus 60 s", () => {
  const dir = mkdtempSync(join(tmpdir(), "fix-"));
  const job = { turns: [{ n: 1 }], build: "b1" };
  writeFileSync(join(dir, "job.json"), JSON.stringify(job));
  writeFileSync(join(dir, "kit.pack"), "KIT");
  const fx = createReplayFixture(dir);
  const before = Date.now();
  const r1 = res();
  assert.equal(fx.handle({ method: "POST", url: "/v1/replays/lease", body: JSON.stringify({ slots: 1 }) }, r1), true);
  const r2 = res();
  assert.equal(fx.handle({ method: "POST", url: "/v1/replays/lease" }, r2), true);
  const after = Date.now();
  const a = JSON.parse(r1.body);
  const b = JSON.parse(r2.body);
  assert.deepEqual(Object.keys(a).sort(), ["due", "job", "lease"]);
  assert.equal(a.lease, "1");
  assert.equal(b.lease, "2");
  assert.deepEqual(a.job, job);
  assert.deepEqual(b.job, job);
  assert.ok(a.due >= before + 60000 && a.due <= after + 60000);
  assert.ok(b.due >= before + 60000 && b.due <= after + 60000);
});

test("records multiple verdicts and answers drop without recording", () => {
  const dir = mkdtempSync(join(tmpdir(), "fix-"));
  writeFileSync(join(dir, "job.json"), JSON.stringify({}));
  writeFileSync(join(dir, "kit.pack"), "KIT");
  const fx = createReplayFixture(dir);
  const r = res();
  assert.equal(fx.handle({ method: "POST", url: "/v1/replays/lease/7/drop", body: "{}" }, r), true);
  assert.equal(r.status, 200);
  const v = res();
  assert.equal(fx.handle({ method: "POST", url: "/v1/replays/lease/2", body: JSON.stringify({ verdict: { slow: false } }) }, v), true);
  assert.deepEqual(fx.verdicts, [{ lease: "2", verdict: { slow: false } }]);
  assert.deepEqual(JSON.parse(v.body), { again: 5 });
});

test("falls through non-replay paths and 404s unknown replay paths", () => {
  const dir = mkdtempSync(join(tmpdir(), "fix-"));
  writeFileSync(join(dir, "job.json"), JSON.stringify({}));
  writeFileSync(join(dir, "kit.pack"), "KIT");
  const fx = createReplayFixture(dir);
  assert.equal(fx.handle({ method: "GET", url: "/play/index.html" }, res()), false);
  assert.equal(fx.handle({ method: "POST", url: "/v1/other" }, res()), false);
  const r = res();
  assert.equal(fx.handle({ method: "GET", url: "/v1/replays/nope?x=1" }, r), true);
  assert.equal(r.status, 404);
});
