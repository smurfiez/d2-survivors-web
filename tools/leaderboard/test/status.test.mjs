import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { startMockApi } from "./mock-api.mjs";
import { smallWorld } from "./fixtures.mjs";
import { openStore } from "../store.mjs";

const execFileAsync = promisify(execFile);
const SCRIPT = path.resolve(import.meta.dirname, "..", "snapshot.mjs");

async function runCli(args, baseUrl = "http://127.0.0.1:1") {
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-status-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, "leaderboards.sqlite");
}

test("status on an empty database prints none lines, zero counts, and database size", async (t) => {
  const dbPath = tmpDbPath(t);
  const res = await runCli(["status", "--db", dbPath]);
  assert.equal(res.code, 0, res.stderr);
  const lines = res.stdout.trimEnd().split("\n");
  assert.equal(lines[0], "last complete sweep: none");
  assert.equal(lines[1], "open sweep: none");
  assert.equal(lines[2], "runs: 0");
  assert.equal(lines[3], "board snapshots: 0");
  assert.equal(lines[4], "board changes: 0 (last sweep: 0)");
  assert.equal(lines[5], "ladder snapshots: 0");
  assert.equal(lines[6], "top snapshots: 0");
  assert.equal(lines[7], "run details: 0 fetched, 0 gone, 0 pending");
  const bytes = fs.statSync(dbPath).size;
  assert.equal(lines[8], `database: ${dbPath} (${bytes} bytes)`);
  assert.equal(lines.length, 9);
});

test("status after a baseline reports sweep, counts, and zero last-sweep changes", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-status-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, "leaderboards.sqlite");
  const world = smallWorld();
  const mock = await startMockApi({ fixtures: world });
  t.after(() => mock.close());

  const sweep = await runCli(["sweep", "--db", dbPath], mock.url);
  assert.equal(sweep.code, 0, sweep.stderr + sweep.stdout);

  const res = await runCli(["status", "--db", dbPath]);
  assert.equal(res.code, 0, res.stderr);
  const lines = res.stdout.trimEnd().split("\n");
  assert.match(
    lines[0],
    /^last complete sweep: #1 baseline finished \d{4}-\d{2}-\d{2}T[\d:.]+Z$/,
  );
  assert.equal(lines[1], "open sweep: none");
  assert.equal(lines[2], "runs: 10");
  assert.equal(lines[3], "board snapshots: 5");
  assert.equal(lines[4], "board changes: 0 (last sweep: 0)");
  assert.equal(lines[5], "ladder snapshots: 9");
  assert.equal(lines[6], "top snapshots: 2");
  assert.equal(lines[7], "run details: 0 fetched, 0 gone, 10 pending");
  const bytes = fs.statSync(dbPath).size;
  assert.equal(lines[8], `database: ${dbPath} (${bytes} bytes)`);
});

test("status during an open sweep reports done/total and pending", async (t) => {
  const dbPath = tmpDbPath(t);
  const store = openStore(dbPath);
  const sweepId = store.createSweepWithPlan({
    kind: "baseline",
    observations: [
      {
        mode: "sc",
        tier: 1,
        runs: 50,
        players: 20,
        bestTime: 300,
        bestName: "Runner r_sc_1",
        bestClass: "amazon",
        classes: ["amazon"],
      },
    ],
    tasks: [
      { kind: "top", key: "top:sc" },
      { kind: "top", key: "top:hc" },
      { kind: "ladder", key: "hc-ladder:all" },
    ],
  });
  store.commitTopTask(sweepId, "top:sc", "2026-12-28T10:00:00Z", {
    mode: "softcore",
    computed: "2026-12-28T10:00:00Z",
    classes: {},
  });
  store.close();

  const res = await runCli(["status", "--db", dbPath]);
  assert.equal(res.code, 0, res.stderr);
  const lines = res.stdout.trimEnd().split("\n");
  assert.equal(lines[0], "last complete sweep: none");
  assert.equal(lines[1], "open sweep: #1 baseline 1/3 tasks, 2 pending");
  assert.equal(lines[6], "top snapshots: 1");
});

test("usage errors exit 2 with usage on stderr", async (t) => {
  const dbPath = tmpDbPath(t);

  let res = await runCli(["status", "--bogus", "--db", dbPath]);
  assert.equal(res.code, 2);
  assert.match(res.stderr, /usage:/);
  assert.equal(res.stdout, "");

  res = await runCli(["sweep", "--bogus", "--db", dbPath]);
  assert.equal(res.code, 2);
  assert.match(res.stderr, /usage:/);
  assert.equal(res.stdout, "");

  res = await runCli(["status", "--db"]);
  assert.equal(res.code, 2);
  assert.match(res.stderr, /usage:/);

  res = await runCli(["sweep", "--db"]);
  assert.equal(res.code, 2);
  assert.match(res.stderr, /usage:/);

  res = await runCli(["sweep", "--db", dbPath, "--concurrency", "0"]);
  assert.equal(res.code, 2);
  assert.match(res.stderr, /usage:/);
});
