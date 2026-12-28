import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { startMockApi } from "./mock-api.mjs";
import {
  smallWorld,
  boardResponse,
  boardRow,
} from "./fixtures.mjs";
import { CLASSES, boardApiPath } from "../diff.mjs";
import { openStore } from "../store.mjs";

const execFileAsync = promisify(execFile);
const SCRIPT = path.resolve(import.meta.dirname, "..", "snapshot.mjs");

const ALL_BOARD_PATHS = [
  "/boards/tier-1",
  "/boards/tier-101",
  "/boards/tier-101?class=amazon",
  "/boards/tier-101?class=barbarian",
  "/boards/hc-tier-1",
];
const LADDER_PATHS = ["/hc/ladder", ...CLASSES.map((c) => `/hc/ladder?class=${c}`)];
const TIER_PATHS = ["/tiers", "/tiers?mode=hc"];
const TOP_PATHS = ["/top", "/top?mode=hc"];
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

async function setup(t, mockOptions = {}) {
  const world = smallWorld();
  const mock = await startMockApi({ fixtures: world, ...mockOptions });
  t.after(() => mock.close());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-sweep-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbPath = path.join(dir, "leaderboards.sqlite");
  return { world, mock, dbPath };
}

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

function queryAll(dbPath, sql, ...params) {
  const db = new DatabaseSync(dbPath);
  try {
    return db.prepare(sql).all(...params).map((r) => ({ ...r }));
  } finally {
    db.close();
  }
}

function count(dbPath, table) {
  return queryAll(dbPath, `SELECT COUNT(*) AS n FROM ${table}`)[0].n;
}

function sorted(paths) {
  return [...paths].sort();
}

test("baseline populates runs, snapshots, ladders, and tops", async (t) => {
  const { mock, dbPath } = await setup(t);
  const res = await runCli(["sweep", "--db", dbPath], mock.url);
  assert.equal(res.code, 0, res.stderr + res.stdout);

  const seen = mock.requests.map((r) => r.path);
  assert.ok(seen.some((p) => p.startsWith("/boards/")));
  assert.ok(seen.some((p) => p === "/hc/ladder"));
  assert.ok(seen.some((p) => p === "/top"));
  assert.ok(seen.some((p) => p === "/top?mode=hc"));

  const sweeps = queryAll(dbPath, "SELECT * FROM sweeps");
  assert.equal(sweeps.length, 1);
  assert.equal(sweeps[0].kind, "baseline");
  assert.equal(sweeps[0].status, "complete");
  assert.equal(typeof sweeps[0].finished_at, "string");

  const runIds = sorted(queryAll(dbPath, "SELECT id FROM runs").map((r) => r.id));
  assert.deepEqual(runIds, sorted(ALL_RUN_IDS));
  assert.equal(count(dbPath, "board_snapshots"), 5);
  assert.equal(count(dbPath, "board_changes"), 0);
  assert.equal(count(dbPath, "hc_ladder_snapshots"), 9);
  assert.equal(count(dbPath, "top_snapshots"), 2);
  assert.equal(count(dbPath, "sweep_tasks"), 16);
  assert.equal(
    queryAll(dbPath, "SELECT COUNT(*) AS n FROM sweep_tasks WHERE status = 'done'")[0].n,
    16,
  );
});

test("unchanged second sweep only fetches tiers, ladder, and top", async (t) => {
  const { mock, dbPath } = await setup(t);
  assert.equal((await runCli(["sweep", "--db", dbPath], mock.url)).code, 0);
  mock.requests.length = 0;

  const res = await runCli(["sweep", "--db", dbPath], mock.url);
  assert.equal(res.code, 0, res.stderr + res.stdout);
  const paths = mock.requests.map((r) => r.path);
  assert.equal(paths.some((p) => p.includes("/boards/")), false);
  assert.deepEqual(sorted(paths), sorted([...TIER_PATHS, ...LADDER_PATHS, ...TOP_PATHS]));

  const sweeps = queryAll(dbPath, "SELECT kind, status FROM sweeps ORDER BY id");
  assert.deepEqual(sweeps, [
    { kind: "baseline", status: "complete" },
    { kind: "incremental", status: "complete" },
  ]);
  assert.equal(count(dbPath, "board_snapshots"), 5);
  assert.equal(count(dbPath, "board_changes"), 0);
  assert.equal(count(dbPath, "hc_ladder_snapshots"), 9);
  assert.equal(count(dbPath, "top_snapshots"), 2);
});

test("changed tier fetches only its boards and records entered/exited deltas", async (t) => {
  const { world, mock, dbPath } = await setup(t);
  assert.equal((await runCli(["sweep", "--db", dbPath], mock.url)).code, 0);
  mock.requests.length = 0;

  const tier101 = world.tiers.sc.tiers.find((tier) => tier.tier === 101);
  tier101.runs = 151;
  tier101.best = { time: 199, name: "New Best", class: "amazon" };
  world.boards.set(
    "/boards/tier-101",
    boardResponse("tier-101", [
      boardRow(1, "r_sc_101_5", "amazon"),
      boardRow(2, "r_sc_101_1", "amazon"),
    ]),
  );

  const res = await runCli(["sweep", "--db", dbPath], mock.url);
  assert.equal(res.code, 0, res.stderr + res.stdout);

  const boardRequests = mock.requests
    .map((r) => r.path)
    .filter((p) => p.startsWith("/boards/"));
  assert.deepEqual(
    sorted(boardRequests),
    sorted([
      "/boards/tier-101",
      "/boards/tier-101?class=amazon",
      "/boards/tier-101?class=barbarian",
    ]),
  );

  const changes = queryAll(
    dbPath,
    "SELECT run_id, change FROM board_changes WHERE board_key = 'sc:tier-101' ORDER BY change, run_id",
  );
  assert.deepEqual(changes, [
    { run_id: "r_sc_101_5", change: "entered" },
    { run_id: "r_sc_101_2", change: "exited" },
    { run_id: "r_sc_101_1", change: "moved" },
  ]);
  assert.equal(count(dbPath, "board_snapshots"), 6);

  const runIds = queryAll(dbPath, "SELECT id FROM runs").map((r) => r.id);
  assert.ok(runIds.includes("r_sc_101_2"), "dropped run must be retained");
  assert.ok(runIds.includes("r_sc_101_5"), "new run must be stored");
});

test("vanished tier is swept once, records exits, is removed, and reappears as changed", async (t) => {
  const { world, mock, dbPath } = await setup(t);
  assert.equal((await runCli(["sweep", "--db", dbPath], mock.url)).code, 0);
  mock.requests.length = 0;

  const originalHcTier = world.tiers.hc.tiers[0];
  world.tiers.hc.tiers = [];
  world.tiers.hc.highest = 0;
  world.boards.set(
    "/boards/hc-tier-1",
    boardResponse("hc-tier-1", [boardRow(1, "r_hc_1", "amazon")]),
  );

  let res = await runCli(["sweep", "--db", dbPath], mock.url);
  assert.equal(res.code, 0, res.stderr + res.stdout);
  let boardRequests = mock.requests.map((r) => r.path).filter((p) => p.startsWith("/boards/"));
  assert.deepEqual(boardRequests, ["/boards/hc-tier-1"]);
  assert.deepEqual(
    queryAll(
      dbPath,
      "SELECT run_id, change FROM board_changes WHERE board_key = 'hc:tier-1' AND sweep_id = 2",
    ),
    [{ run_id: "r_hc_2", change: "exited" }],
  );
  assert.equal(
    queryAll(dbPath, "SELECT COUNT(*) AS n FROM tier_summary WHERE mode = 'hc' AND tier = 1")[0].n,
    0,
  );

  // Reappearing tier is planned as changed (new relative to summary).
  world.tiers.hc.tiers = [originalHcTier];
  world.tiers.hc.highest = 1;
  world.boards.set(
    "/boards/hc-tier-1",
    boardResponse("hc-tier-1", [
      boardRow(1, "r_hc_1", "amazon"),
      boardRow(2, "r_hc_2", "amazon"),
    ]),
  );
  mock.requests.length = 0;
  res = await runCli(["sweep", "--db", dbPath], mock.url);
  assert.equal(res.code, 0, res.stderr + res.stdout);
  boardRequests = mock.requests.map((r) => r.path).filter((p) => p.startsWith("/boards/"));
  assert.deepEqual(boardRequests, ["/boards/hc-tier-1"]);
  assert.deepEqual(
    queryAll(
      dbPath,
      "SELECT run_id, change FROM board_changes WHERE board_key = 'hc:tier-1' AND sweep_id = 3",
    ),
    [{ run_id: "r_hc_2", change: "entered" }],
  );
  assert.equal(
    queryAll(dbPath, "SELECT COUNT(*) AS n FROM tier_summary WHERE mode = 'hc' AND tier = 1")[0].n,
    1,
  );
});

test("/tiers failure exits 1 and leaves the database untouched", async (t) => {
  const { mock, dbPath } = await setup(t, { failPaths: new Map([["/tiers", 500]]) });
  const res = await runCli(["sweep", "--db", dbPath], mock.url);
  assert.equal(res.code, 1);
  assert.equal(count(dbPath, "sweeps"), 0);
});

test("mid-sweep failure leaves an open sweep and rerun resumes without refetching done boards", async (t) => {
  const failedPath = "/boards/tier-101?class=barbarian";
  const { mock, dbPath } = await setup(t, { failPaths: new Map([[failedPath, 503]]) });

  const first = await runCli(["sweep", "--db", dbPath], mock.url);
  assert.equal(first.code, 1);

  const openSweeps = queryAll(dbPath, "SELECT * FROM sweeps WHERE status = 'open'");
  assert.equal(openSweeps.length, 1);
  assert.equal(openSweeps[0].kind, "baseline");
  const failedTask = queryAll(
    dbPath,
    "SELECT * FROM sweep_tasks WHERE sweep_id = ? AND task_key = 'sc:tier-101:barbarian'",
    openSweeps[0].id,
  )[0];
  assert.equal(failedTask.status, "pending");
  assert.ok(failedTask.last_error && failedTask.last_error.length > 0);
  assert.ok(count(dbPath, "sweep_tasks") > 0);

  const doneBoardKeys = queryAll(
    dbPath,
    "SELECT task_key FROM sweep_tasks WHERE status = 'done' AND kind = 'board'",
  ).map((r) => r.task_key);
  const doneBoardPaths = doneBoardKeys.map((key) => "/" + boardApiPath(key));

  mock.failPaths.delete(failedPath);
  mock.requests.length = 0;
  const second = await runCli(["sweep", "--db", dbPath], mock.url);
  assert.equal(second.code, 0, second.stderr + second.stdout);

  const rerunPaths = mock.requests.map((r) => r.path);
  for (const donePath of doneBoardPaths) {
    assert.equal(
      rerunPaths.includes(donePath),
      false,
      `completed board ${donePath} must not be refetched on resume`,
    );
  }
  assert.ok(rerunPaths.includes(failedPath));
  const finalSweeps = queryAll(dbPath, "SELECT kind, status FROM sweeps");
  assert.deepEqual(finalSweeps, [{ kind: "baseline", status: "complete" }]);
  assert.equal(count(dbPath, "board_changes"), 0);
  assert.equal(count(dbPath, "board_snapshots"), 5);
  assert.equal(count(dbPath, "runs"), ALL_RUN_IDS.length);

  // Compare with an uninterrupted baseline run.
  const clean = await setup(t);
  assert.equal((await runCli(["sweep", "--db", clean.dbPath], clean.mock.url)).code, 0);
  const tables = [
    "sweeps",
    "sweep_tasks",
    "boards",
    "board_snapshots",
    "board_entries",
    "board_pending",
    "board_changes",
    "runs",
    "hc_ladder_snapshots",
    "top_snapshots",
    "tier_summary",
    "tier_observations",
  ];
  for (const table of tables) {
    assert.equal(count(dbPath, table), count(clean.dbPath, table), `counts differ for ${table}`);
  }
});

test("--full with an open sweep exits 2 and leaves the open sweep untouched", async (t) => {
  const { mock, dbPath } = await setup(t);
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
        classes: ["amazon", "druid"],
      },
    ],
    tasks: [
      { kind: "board", key: "sc:tier-1" },
      { kind: "top", key: "top:sc" },
    ],
  });
  store.close();

  const res = await runCli(["sweep", "--full", "--db", dbPath], mock.url);
  assert.equal(res.code, 2, res.stderr + res.stdout);
  assert.equal(mock.requests.length, 0);
  assert.deepEqual(
    queryAll(dbPath, "SELECT id, kind, status FROM sweeps"),
    [{ id: sweepId, kind: "baseline", status: "open" }],
  );
  assert.deepEqual(
    queryAll(dbPath, "SELECT task_key, status FROM sweep_tasks ORDER BY rowid"),
    [
      { task_key: "sc:tier-1", status: "pending" },
      { task_key: "top:sc", status: "pending" },
    ],
  );
});

test("--full on a complete database refetches all boards without duplicating runs", async (t) => {
  const { mock, dbPath } = await setup(t);
  assert.equal((await runCli(["sweep", "--db", dbPath], mock.url)).code, 0);
  mock.requests.length = 0;

  const res = await runCli(["sweep", "--full", "--db", dbPath], mock.url);
  assert.equal(res.code, 0, res.stderr + res.stdout);
  const boardRequests = mock.requests
    .map((r) => r.path)
    .filter((p) => p.startsWith("/boards/"));
  assert.deepEqual(sorted(boardRequests), sorted(ALL_BOARD_PATHS));

  const sweeps = queryAll(dbPath, "SELECT kind, status FROM sweeps ORDER BY id");
  assert.deepEqual(sweeps, [
    { kind: "baseline", status: "complete" },
    { kind: "full", status: "complete" },
  ]);
  assert.equal(count(dbPath, "runs"), ALL_RUN_IDS.length);
  assert.equal(count(dbPath, "board_snapshots"), 5);
});

test("concurrency limits in-flight board requests", async (t) => {
  const { mock, dbPath } = await setup(t, { delayMs: 50 });
  const res = await runCli(["sweep", "--db", dbPath, "--concurrency", "2"], mock.url);
  assert.equal(res.code, 0, res.stderr + res.stdout);
  assert.ok(mock.maxInFlight <= 2, `maxInFlight was ${mock.maxInFlight}`);
  assert.ok(mock.maxInFlight >= 1, `maxInFlight was ${mock.maxInFlight}`);
});

test("malformed board JSON fails the task with no partial snapshot", async (t) => {
  const { world, mock, dbPath } = await setup(t);
  world.boards.set("/boards/hc-tier-1", "<html>cloudflare challenge</html>");

  const res = await runCli(["sweep", "--db", dbPath], mock.url);
  assert.equal(res.code, 1);
  const sweep = queryAll(dbPath, "SELECT * FROM sweeps")[0];
  assert.equal(sweep.status, "open");
  const task = queryAll(
    dbPath,
    "SELECT * FROM sweep_tasks WHERE sweep_id = ? AND task_key = 'hc:tier-1'",
    sweep.id,
  )[0];
  assert.equal(task.status, "pending");
  assert.ok(task.last_error && task.last_error.length > 0);
  assert.equal(
    queryAll(dbPath, "SELECT COUNT(*) AS n FROM board_snapshots WHERE board_key = 'hc:tier-1'")[0].n,
    0,
  );
  assert.equal(
    queryAll(dbPath, "SELECT COUNT(*) AS n FROM runs WHERE id IN ('r_hc_1', 'r_hc_2')")[0].n,
    0,
  );
});
