import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { startMockApi } from "./mock-api.mjs";
import { smallWorld } from "./fixtures.mjs";
import { decodeDetail } from "../details.mjs";

const execFileAsync = promisify(execFile);
const SCRIPT = path.resolve(import.meta.dirname, "..", "snapshot.mjs");
const ALL_RUN_IDS = [
  "r_sc_1",
  "r_sc_2",
  "p_sc_1",
  "r_sc_101_1",
  "r_sc_101_2",
  "r_sc_101_3",
  "r_sc_101_4",
  "p_sc_101_1",
  "r_hc_1",
  "r_hc_2",
];

async function runCli(args, baseUrl) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [SCRIPT, ...args], {
      env: { ...process.env, LEADERBOARD_API_BASE: baseUrl },
      timeout: 30000,
    });
    return { code: 0, stdout, stderr };
  } catch (err) {
    return {
      code: typeof err.code === "number" ? err.code : 1,
      stdout: err.stdout ?? "",
      stderr: err.stderr ?? "",
    };
  }
}

function tmpDbPath(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-details-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, "leaderboards.sqlite");
}

function queryAll(dbPath, sql, ...params) {
  const db = new DatabaseSync(dbPath);
  try {
    return db.prepare(sql).all(...params).map((row) => ({ ...row }));
  } finally {
    db.close();
  }
}

async function baseline(t, mockOptions = {}, sweepArgs = []) {
  const world = smallWorld();
  const mock = await startMockApi({ fixtures: world, ...mockOptions });
  t.after(() => mock.close());
  const dbPath = tmpDbPath(t);
  const sweep = await runCli(["sweep", "--db", dbPath, "--concurrency", "1", ...sweepArgs], mock.url);
  assert.equal(sweep.code, 0, sweep.stderr + sweep.stdout);
  return { world, mock, dbPath };
}

test("details backfills every run once and rerun fetches nothing", async (t) => {
  const { world, mock, dbPath } = await baseline(t);
  const before = mock.requests.length;

  const res = await runCli(["details", "--db", dbPath], mock.url);
  assert.equal(res.code, 0, res.stderr + res.stdout);
  assert.match(res.stdout, /details complete/);
  const runRequests = mock.requests.slice(before).map((r) => r.path).filter((p) => p.startsWith("/runs/"));
  assert.equal(runRequests.length, ALL_RUN_IDS.length);
  assert.deepEqual(new Set(runRequests), new Set(ALL_RUN_IDS.map((id) => `/runs/${id}`)));

  const rows = queryAll(dbPath, "SELECT * FROM run_details ORDER BY run_id");
  assert.equal(rows.length, ALL_RUN_IDS.length);
  for (const row of rows) {
    assert.equal(row.state, "fetched");
    assert.equal(typeof row.fetched_at, "string");
    assert.ok(row.payload instanceof Uint8Array);
    assert.deepEqual(decodeDetail(row.payload), world.details.get(`/runs/${row.run_id}`));
  }

  const status = await runCli(["status", "--db", dbPath]);
  assert.equal(status.code, 0, status.stderr);
  assert.match(status.stdout, /run details: 10 fetched, 0 gone, 0 pending/);

  const afterFirst = mock.requests.length;
  const again = await runCli(["details", "--db", dbPath], mock.url);
  assert.equal(again.code, 0, again.stderr + again.stdout);
  assert.match(again.stdout, /no runs need details/);
  assert.equal(mock.requests.length, afterFirst);
});

test("details --limit processes a chunk and rerun continues with the next chunk", async (t) => {
  const { mock, dbPath } = await baseline(t);
  const before = mock.requests.length;

  const first = await runCli(["details", "--db", dbPath, "--limit", "3"], mock.url);
  assert.equal(first.code, 0, first.stderr + first.stdout);
  const firstIds = mock.requests.slice(before).map((r) => r.path).filter((p) => p.startsWith("/runs/"));
  assert.equal(firstIds.length, 3);
  assert.equal(queryAll(dbPath, "SELECT COUNT(*) AS n FROM run_details")[0].n, 3);

  const second = await runCli(["details", "--db", dbPath, "--limit", "3"], mock.url);
  assert.equal(second.code, 0, second.stderr + second.stdout);
  const allIds = queryAll(dbPath, "SELECT run_id FROM run_details").map((r) => r.run_id);
  assert.equal(allIds.length, 6);
  assert.equal(new Set(allIds).size, 6);
});

test("details marks 404 runs as gone and does not refetch them", async (t) => {
  const { world, mock, dbPath } = await baseline(t);
  world.details.delete("/runs/r_sc_2");
  const before = mock.requests.length;

  const res = await runCli(["details", "--db", dbPath], mock.url);
  assert.equal(res.code, 0, res.stderr + res.stdout);
  const goneRequests = mock.requests
    .slice(before)
    .map((r) => r.path)
    .filter((p) => p === "/runs/r_sc_2");
  assert.equal(goneRequests.length, 1);

  const gone = queryAll(dbPath, "SELECT * FROM run_details WHERE run_id = 'r_sc_2'");
  assert.equal(gone.length, 1);
  assert.equal(gone[0].state, "gone");
  assert.equal(gone[0].payload, null);
  assert.equal(queryAll(dbPath, "SELECT COUNT(*) AS n FROM run_details WHERE state = 'fetched'")[0].n, 9);

  const status = await runCli(["status", "--db", dbPath]);
  assert.match(status.stdout, /run details: 9 fetched, 1 gone, 0 pending/);

  const afterFirst = mock.requests.length;
  const again = await runCli(["details", "--db", dbPath], mock.url);
  assert.equal(again.code, 0, again.stderr + again.stdout);
  assert.equal(mock.requests.length, afterFirst);
});

test("details failure exits 1, keeps finished rows, and rerun resumes without refetching", async (t) => {
  const failPath = "/runs/r_sc_1";
  const { mock, dbPath } = await baseline(t);
  mock.failPaths.set(failPath, 500);

  const failed = await runCli(["details", "--db", dbPath, "--concurrency", "1"], mock.url);
  assert.equal(failed.code, 1);
  assert.match(failed.stdout, /details incomplete/);
  const storedIds = queryAll(dbPath, "SELECT run_id FROM run_details").map((r) => r.run_id);
  assert.ok(storedIds.length < ALL_RUN_IDS.length);
  assert.ok(!storedIds.includes("r_sc_1"));

  mock.failPaths.clear();
  const beforeResume = mock.requests.length;
  const resumed = await runCli(["details", "--db", dbPath, "--concurrency", "1"], mock.url);
  assert.equal(resumed.code, 0, resumed.stderr + resumed.stdout);
  const resumedPaths = mock.requests.slice(beforeResume).map((r) => r.path);
  for (const id of storedIds) {
    assert.ok(!resumedPaths.includes(`/runs/${id}`), `refetched ${id}`);
  }
  assert.equal(queryAll(dbPath, "SELECT COUNT(*) AS n FROM run_details")[0].n, ALL_RUN_IDS.length);
});

test("details respects --concurrency", async (t) => {
  const world = smallWorld();
  const mock = await startMockApi({ fixtures: world, delayMs: 40 });
  t.after(() => mock.close());
  const dbPath = tmpDbPath(t);
  const sweep = await runCli(["sweep", "--db", dbPath, "--concurrency", "1"], mock.url);
  assert.equal(sweep.code, 0, sweep.stderr + sweep.stdout);

  const res = await runCli(["details", "--db", dbPath, "--concurrency", "2"], mock.url);
  assert.equal(res.code, 0, res.stderr + res.stdout);
  assert.ok(mock.maxInFlight <= 2, `maxInFlight ${mock.maxInFlight}`);
  assert.ok(mock.maxInFlight >= 2, `maxInFlight ${mock.maxInFlight}`);
});

test("details --shard splits pending runs into disjoint shards covering everything", async (t) => {
  const { world, mock, dbPath } = await baseline(t);
  const before = mock.requests.length;

  const a = await runCli(["details", "--db", dbPath, "--shard", "0/2"], mock.url);
  assert.equal(a.code, 0, a.stderr + a.stdout);
  const aIds = mock.requests
    .slice(before)
    .map((r) => r.path)
    .filter((p) => p.startsWith("/runs/"))
    .map((p) => p.slice("/runs/".length))
    .sort();
  assert.ok(aIds.length > 0 && aIds.length < ALL_RUN_IDS.length);

  const b = await runCli(["details", "--db", dbPath, "--shard", "1/2"], mock.url);
  assert.equal(b.code, 0, b.stderr + b.stdout);
  const bIds = mock.requests
    .slice(before + aIds.length)
    .map((r) => r.path)
    .filter((p) => p.startsWith("/runs/"))
    .map((p) => p.slice("/runs/".length))
    .sort();
  assert.equal(aIds.length + bIds.length, ALL_RUN_IDS.length);
  assert.deepEqual([...new Set([...aIds, ...bIds])].sort(), [...ALL_RUN_IDS].sort());
  assert.equal(queryAll(dbPath, "SELECT COUNT(*) AS n FROM run_details")[0].n, ALL_RUN_IDS.length);
});

test("details --shard validates its value", async (t) => {
  const dbPath = tmpDbPath(t);
  for (const bad of ["2/2", "0/0", "x/y", "0", "-1/2", "1/2/3"]) {
    const res = await runCli(["details", "--db", dbPath, "--shard", bad], "http://127.0.0.1:1");
    assert.equal(res.code, 2, `${bad} => ${res.code} ${res.stderr}`);
    assert.match(res.stderr, /usage:/);
  }
});

test("details works on an empty database and reports no pending runs", async (t) => {
  const world = smallWorld();
  const mock = await startMockApi({ fixtures: world });
  t.after(() => mock.close());
  const dbPath = tmpDbPath(t);

  const res = await runCli(["details", "--db", dbPath], mock.url);
  assert.equal(res.code, 0, res.stderr + res.stdout);
  assert.match(res.stdout, /no runs need details/);
  assert.equal(mock.requests.length, 0);
});

test("details usage errors exit 2", async (t) => {
  const dbPath = tmpDbPath(t);
  for (const args of [
    ["details", "--bogus"],
    ["details", "--db"],
    ["details", "--db", dbPath, "--concurrency", "0"],
    ["details", "--db", dbPath, "--limit", "0"],
    ["details", "--db", dbPath, "--order", "sideways"],
  ]) {
    const res = await runCli(args, "http://127.0.0.1:1");
    assert.equal(res.code, 2, `${args.join(" ")} => ${res.code} ${res.stderr}`);
    assert.match(res.stderr, /usage:/);
    assert.equal(res.stdout, "");
  }
});
