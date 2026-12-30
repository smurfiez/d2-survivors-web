import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openStore } from "../store.mjs";
import { contentHash } from "../diff.mjs";

function tmpDb(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lb-store-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, dbPath: path.join(dir, "nested", "deep", "leaderboards.sqlite") };
}

function row(rank, id, overrides = {}) {
  return {
    rank,
    id,
    player: `p_${id}`,
    name: `Name ${id}`,
    class: "amazon",
    level: 30,
    time: 100 + rank,
    endedAt: "2026-12-28T00:00:00Z",
    flags: [],
    continued: false,
    glow: true,
    replay: false,
    act: 3,
    build: [{ skill: "jab", rank: 5 }],
    ...overrides,
  };
}

function boardResponse(rows, checking = [], total = rows.length) {
  return { total, rows, checking };
}

function obs(overrides = {}) {
  return {
    mode: "sc",
    tier: 1,
    runs: 50,
    players: 10,
    bestTime: 99.5,
    bestName: "Alice",
    bestClass: "amazon",
    classes: ["amazon"],
    ...overrides,
  };
}

function queryAll(dbPath, sql, ...params) {
  const db = new DatabaseSync(dbPath);
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}

function queryGet(dbPath, sql, ...params) {
  const db = new DatabaseSync(dbPath);
  try {
    return db.prepare(sql).get(...params);
  } finally {
    db.close();
  }
}

test("openStore creates missing parent directories and schema, and reopening preserves data", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  assert.ok(fs.existsSync(dbPath));

  const version = queryGet(dbPath, "SELECT value FROM meta WHERE key = 'schema_version'");
  assert.equal(version.value, "2");
  const tables = queryAll(
    dbPath,
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
  ).map((r) => r.name);
  for (const name of [
    "meta",
    "sweeps",
    "sweep_tasks",
    "tier_summary",
    "tier_observations",
    "boards",
    "board_state",
    "board_snapshots",
    "board_entries",
    "board_pending",
    "board_changes",
    "runs",
    "run_details",
    "hc_ladder_snapshots",
    "top_snapshots",
  ]) {
    assert.ok(tables.includes(name), `missing table ${name}`);
  }

  const id = store.createSweepWithPlan({
    kind: "baseline",
    observations: [obs()],
    tasks: [{ kind: "top", key: "top:sc" }],
  });
  store.close();

  const reopened = openStore(dbPath);
  assert.deepEqual(reopened.getOpenSweep(), { id, kind: "baseline" });
  assert.deepEqual(reopened.pendingTasks(id), [{ kind: "top", key: "top:sc" }]);
  reopened.close();
});

test("createSweepWithPlan writes sweep, observations, tasks; pendingTasks preserves insertion order", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  const tasks = [
    { kind: "board", key: "sc:tier-2" },
    { kind: "ladder", key: "hc-ladder:all" },
    { kind: "board", key: "sc:tier-1" },
    { kind: "top", key: "top:sc" },
  ];
  const observations = [obs({ mode: "sc", tier: 1 }), obs({ mode: "hc", tier: 5, runs: 10 })];
  const id = store.createSweepWithPlan({ kind: "baseline", observations, tasks });
  assert.equal(id, 1);
  assert.deepEqual(store.getOpenSweep(), { id, kind: "baseline" });
  assert.deepEqual(store.pendingTasks(id), tasks);

  const sweepRow = queryGet(dbPath, "SELECT * FROM sweeps WHERE id = ?", id);
  assert.equal(sweepRow.status, "open");
  assert.equal(sweepRow.kind, "baseline");
  assert.equal(typeof sweepRow.started_at, "string");
  assert.equal(sweepRow.finished_at, null);
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM tier_observations WHERE sweep_id = ?", id).n, 2);
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM sweep_tasks WHERE sweep_id = ?", id).n, 4);
  const taskRow = queryGet(
    dbPath,
    "SELECT * FROM sweep_tasks WHERE sweep_id = ? AND task_key = ?",
    id,
    "sc:tier-2",
  );
  assert.equal(taskRow.status, "pending");
  assert.equal(taskRow.last_error, null);

  // Store itself allows a second open sweep; the CLI guards against it.
  const second = store.createSweepWithPlan({
    kind: "incremental",
    observations: [],
    tasks: [{ kind: "top", key: "top:hc" }],
  });
  assert.equal(second, 2);
  assert.deepEqual(store.pendingTasks(second), [{ kind: "top", key: "top:hc" }]);
  store.close();
});

test("commitBoardTask first capture stores snapshot, entries, pending rows, runs, and state", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  const key = "sc:tier-1";
  const sweepId = store.createSweepWithPlan({
    kind: "baseline",
    observations: [obs()],
    tasks: [{ kind: "board", key }],
  });
  const response = boardResponse(
    [row(1, "a"), row(2, "b")],
    [row(0, "p", { id: "p", class: "druid" })],
    250,
  );
  const result = store.commitBoardTask(sweepId, key, "2026-12-28T10:00:00Z", response);
  assert.deepEqual(result, { snapshotStored: true, changes: 0 });

  const board = queryGet(dbPath, "SELECT * FROM boards WHERE board_key = ?", key);
  assert.deepEqual({ ...board }, { board_key: key, mode: "sc", tier: 1, class: null });
  const snapshot = queryGet(dbPath, "SELECT * FROM board_snapshots");
  assert.equal(snapshot.sweep_id, sweepId);
  assert.equal(snapshot.board_key, key);
  assert.equal(snapshot.fetched_at, "2026-12-28T10:00:00Z");
  assert.equal(snapshot.total, 250);
  assert.equal(snapshot.content_hash, contentHash({ total: 250, rows: response.rows, checking: response.checking }));
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM board_entries").n, 2);
  assert.deepEqual(
    queryAll(dbPath, "SELECT rank, run_id FROM board_entries ORDER BY rank").map((r) => ({ ...r })),
    [
      { rank: 1, run_id: "a" },
      { rank: 2, run_id: "b" },
    ],
  );
  assert.deepEqual(
    queryAll(dbPath, "SELECT pos, run_id FROM board_pending").map((r) => ({ ...r })),
    [{ pos: 0, run_id: "p" }],
  );
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM board_changes").n, 0);
  const state = queryGet(dbPath, "SELECT * FROM board_state WHERE board_key = ?", key);
  assert.equal(state.snapshot_id, snapshot.id);

  const runs = queryAll(dbPath, "SELECT * FROM runs ORDER BY id");
  assert.equal(runs.length, 3);
  const runA = runs.find((r) => r.id === "a");
  assert.equal(runA.player_id, "p_a");
  assert.equal(runA.name, "Name a");
  assert.equal(runA.class, "amazon");
  assert.equal(runA.level, 30);
  assert.equal(runA.time, 101);
  assert.equal(runA.ended_at, "2026-12-28T00:00:00Z");
  assert.deepEqual(JSON.parse(runA.flags), []);
  assert.deepEqual(JSON.parse(runA.build), [{ skill: "jab", rank: 5 }]);
  assert.equal(runA.continued, 0);
  assert.equal(runA.glow, 1);
  assert.equal(runA.replay, 0);
  assert.equal(runA.act, 3);
  assert.equal(runA.first_seen_sweep, sweepId);
  assert.equal(runA.last_seen_sweep, sweepId);
  assert.equal(runs.find((r) => r.id === "p").class, "druid");

  const task = queryGet(
    dbPath,
    "SELECT * FROM sweep_tasks WHERE sweep_id = ? AND task_key = ?",
    sweepId,
    key,
  );
  assert.equal(task.status, "done");
  assert.equal(task.fetched_at, "2026-12-28T10:00:00Z");
  assert.deepEqual(store.pendingTasks(sweepId), []);
  store.close();
});

test("re-commit of identical response stores no snapshot, zero changes, and bumps last_seen_sweep", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  const key = "sc:tier-1";
  const response = boardResponse([row(1, "a"), row(2, "b")], [row(0, "p")]);
  const sweep1 = store.createSweepWithPlan({
    kind: "baseline",
    observations: [obs()],
    tasks: [{ kind: "board", key }],
  });
  store.commitBoardTask(sweep1, key, "2026-12-28T10:00:00Z", response);
  store.completeSweep(sweep1);

  const sweep2 = store.createSweepWithPlan({
    kind: "incremental",
    observations: [obs()],
    tasks: [{ kind: "board", key }],
  });
  const result = store.commitBoardTask(sweep2, key, "2026-12-29T10:00:00Z", response);
  assert.deepEqual(result, { snapshotStored: false, changes: 0 });

  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM board_snapshots").n, 1);
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM board_changes").n, 0);
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM runs").n, 3);
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM board_entries").n, 2);
  for (const run of queryAll(dbPath, "SELECT * FROM runs")) {
    assert.equal(run.first_seen_sweep, sweep1);
    assert.equal(run.last_seen_sweep, sweep2);
  }
  const state = queryGet(dbPath, "SELECT * FROM board_state WHERE board_key = ?", key);
  const snapshot = queryGet(dbPath, "SELECT * FROM board_snapshots");
  assert.equal(state.snapshot_id, snapshot.id);
  store.completeSweep(sweep2);
  store.close();
});

test("changed board response stores a new snapshot and records deltas, preserving first_seen_sweep", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  const key = "sc:tier-1";
  const sweep1 = store.createSweepWithPlan({
    kind: "baseline",
    observations: [obs()],
    tasks: [{ kind: "board", key }],
  });
  store.commitBoardTask(
    sweep1,
    key,
    "2026-12-28T10:00:00Z",
    boardResponse(
      [row(1, "a"), row(2, "b"), row(3, "c")],
      [row(0, "p"), row(0, "x")],
      300,
    ),
  );
  store.completeSweep(sweep1);

  const sweep2 = store.createSweepWithPlan({
    kind: "incremental",
    observations: [obs()],
    tasks: [{ kind: "board", key }],
  });
  const next = boardResponse(
    [
      row(1, "b"),
      row(2, "a", { name: "Alice2", level: 41, time: 77, class: "druid" }),
      row(3, "new"),
      row(4, "x"),
    ],
    [row(0, "q")],
    301,
  );
  const result = store.commitBoardTask(sweep2, key, "2026-12-29T10:00:00Z", next);
  assert.deepEqual(result, { snapshotStored: true, changes: 7 });

  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM board_snapshots").n, 2);
  assert.equal(queryGet(dbPath, "SELECT total FROM board_snapshots ORDER BY id DESC LIMIT 1").total, 301);
  const newState = queryGet(dbPath, "SELECT * FROM board_state WHERE board_key = ?", key);
  const latestSnapshot = queryGet(dbPath, "SELECT * FROM board_snapshots ORDER BY id DESC LIMIT 1");
  assert.equal(newState.snapshot_id, latestSnapshot.id);
  assert.deepEqual(
    queryAll(
      dbPath,
      "SELECT rank, run_id FROM board_entries WHERE snapshot_id = ? ORDER BY rank",
      latestSnapshot.id,
    ).map((r) => ({ ...r })),
    [
      { rank: 1, run_id: "b" },
      { rank: 2, run_id: "a" },
      { rank: 3, run_id: "new" },
      { rank: 4, run_id: "x" },
    ],
  );
  assert.deepEqual(
    queryAll(
      dbPath,
      "SELECT pos, run_id FROM board_pending WHERE snapshot_id = ?",
      latestSnapshot.id,
    ).map((r) => ({ ...r })),
    [{ pos: 0, run_id: "q" }],
  );

  const changes = queryAll(
    dbPath,
    "SELECT board_key, run_id, change, old_rank, new_rank FROM board_changes WHERE sweep_id = ? ORDER BY change, run_id",
    sweep2,
  ).map((r) => ({ ...r }));
  assert.deepEqual(
    changes.map((c) => ({ runId: c.run_id, change: c.change, oldRank: c.old_rank, newRank: c.new_rank })),
    [
      { runId: "new", change: "entered", oldRank: null, newRank: 3 },
      { runId: "c", change: "exited", oldRank: 3, newRank: null },
      { runId: "a", change: "moved", oldRank: 1, newRank: 2 },
      { runId: "b", change: "moved", oldRank: 2, newRank: 1 },
      { runId: "q", change: "pending_entered", oldRank: null, newRank: null },
      { runId: "p", change: "pending_exited", oldRank: null, newRank: null },
      { runId: "x", change: "promoted", oldRank: null, newRank: 4 },
    ],
  );
  assert.ok(changes.every((c) => c.board_key === key));

  const runA = queryGet(dbPath, "SELECT * FROM runs WHERE id = 'a'");
  assert.equal(runA.name, "Alice2");
  assert.equal(runA.level, 41);
  assert.equal(runA.time, 77);
  assert.equal(runA.class, "druid");
  assert.equal(runA.first_seen_sweep, sweep1);
  assert.equal(runA.last_seen_sweep, sweep2);
  const runC = queryGet(dbPath, "SELECT * FROM runs WHERE id = 'c'");
  assert.equal(runC.first_seen_sweep, sweep1);
  assert.equal(runC.last_seen_sweep, sweep1);
  store.completeSweep(sweep2);
  store.close();
});

test("committing a task that is not pending for that sweep throws with no partial writes", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  const key = "sc:tier-1";
  const sweepId = store.createSweepWithPlan({
    kind: "baseline",
    observations: [obs()],
    tasks: [
      { kind: "board", key },
      { kind: "ladder", key: "hc-ladder:all" },
    ],
  });
  const response = boardResponse([row(1, "a")]);
  const now = "2026-12-28T10:00:00Z";

  assert.throws(() => store.commitBoardTask(sweepId, "sc:tier-999", now, response));
  assert.throws(() => store.commitBoardTask(999, key, now, response));
  assert.throws(() => store.commitBoardTask(sweepId, "hc-ladder:all", now, response));
  assert.throws(() => store.commitLadderTask(sweepId, key, now, { total: 0, rows: [] }));
  assert.throws(() => store.commitTopTask(sweepId, "top:sc", now, { classes: {} }));
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM board_snapshots").n, 0);

  store.markTaskFailed(sweepId, key, "network boom");
  assert.deepEqual(store.pendingTasks(sweepId), [
    { kind: "board", key },
    { kind: "ladder", key: "hc-ladder:all" },
  ]);
  const failedRow = queryGet(
    dbPath,
    "SELECT * FROM sweep_tasks WHERE sweep_id = ? AND task_key = ?",
    sweepId,
    key,
  );
  assert.equal(failedRow.status, "pending");
  assert.equal(failedRow.last_error, "network boom");
  assert.throws(() => store.markTaskFailed(sweepId, "no-such-key", "nope"));

  assert.deepEqual(store.commitBoardTask(sweepId, key, now, response), {
    snapshotStored: true,
    changes: 0,
  });
  assert.throws(() => store.commitBoardTask(sweepId, key, now, response));
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM board_snapshots").n, 1);
  store.close();
});

test("commitTopTask ignores computed for change detection and stores changed classes", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  const base = {
    mode: "softcore",
    computed: "2026-12-28T15:00:00Z",
    most: { runs: [] },
    classes: { amazon: { runs: [1], skills: [], items: [], passives: [] } },
  };
  const sweep1 = store.createSweepWithPlan({
    kind: "baseline",
    observations: [],
    tasks: [{ kind: "top", key: "top:sc" }],
  });
  assert.deepEqual(store.commitTopTask(sweep1, "top:sc", "2026-12-28T16:00:00Z", base), {
    stored: true,
  });
  const first = queryGet(dbPath, "SELECT * FROM top_snapshots");
  assert.equal(first.mode, "sc");
  assert.equal(first.sweep_id, sweep1);
  assert.equal(first.computed, base.computed);
  assert.equal(first.fetched_at, "2026-12-28T16:00:00Z");
  assert.deepEqual(JSON.parse(first.json), base);
  store.completeSweep(sweep1);

  const sweep2 = store.createSweepWithPlan({
    kind: "incremental",
    observations: [],
    tasks: [{ kind: "top", key: "top:sc" }],
  });
  const sameContent = { ...base, computed: "2026-12-29T15:00:00Z" };
  assert.deepEqual(store.commitTopTask(sweep2, "top:sc", "2026-12-29T16:00:00Z", sameContent), {
    stored: false,
  });
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM top_snapshots").n, 1);
  store.completeSweep(sweep2);

  const sweep3 = store.createSweepWithPlan({
    kind: "incremental",
    observations: [],
    tasks: [{ kind: "top", key: "top:sc" }],
  });
  const changed = {
    ...base,
    computed: "2026-12-30T15:00:00Z",
    classes: { amazon: { runs: [2], skills: [], items: [], passives: [] } },
  };
  assert.deepEqual(store.commitTopTask(sweep3, "top:sc", "2026-12-30T16:00:00Z", changed), {
    stored: true,
  });
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM top_snapshots").n, 2);
  const latest = queryGet(dbPath, "SELECT * FROM top_snapshots ORDER BY id DESC LIMIT 1");
  assert.equal(latest.computed, changed.computed);
  assert.deepEqual(JSON.parse(latest.json), changed);
  store.completeSweep(sweep3);
  store.close();
});

test("commitLadderTask stores all/class keys, skips identical, stores changed", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  const ladder = { total: 1, rows: [{ rank: 1, player: "p1", name: "A", class: "amazon", level: 40 }] };

  const sweep1 = store.createSweepWithPlan({
    kind: "baseline",
    observations: [],
    tasks: [
      { kind: "ladder", key: "hc-ladder:all" },
      { kind: "ladder", key: "hc-ladder:amazon" },
    ],
  });
  assert.deepEqual(store.commitLadderTask(sweep1, "hc-ladder:all", "2026-12-28T16:00:00Z", ladder), {
    stored: true,
  });
  assert.deepEqual(
    store.commitLadderTask(sweep1, "hc-ladder:amazon", "2026-12-28T16:00:00Z", ladder),
    { stored: true },
  );
  const rows = queryAll(dbPath, "SELECT * FROM hc_ladder_snapshots ORDER BY id");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].class, null);
  assert.equal(rows[1].class, "amazon");
  assert.equal(rows[0].content_hash, contentHash(ladder));
  assert.deepEqual(JSON.parse(rows[0].json), ladder);
  store.completeSweep(sweep1);

  const sweep2 = store.createSweepWithPlan({
    kind: "incremental",
    observations: [],
    tasks: [
      { kind: "ladder", key: "hc-ladder:all" },
      { kind: "ladder", key: "hc-ladder:amazon" },
    ],
  });
  assert.deepEqual(store.commitLadderTask(sweep2, "hc-ladder:all", "2026-12-29T16:00:00Z", ladder), {
    stored: false,
  });
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM hc_ladder_snapshots").n, 2);
  store.completeSweep(sweep2);

  const sweep3 = store.createSweepWithPlan({
    kind: "incremental",
    observations: [],
    tasks: [{ kind: "ladder", key: "hc-ladder:all" }],
  });
  const changed = { total: 1, rows: [{ ...ladder.rows[0], level: 41 }] };
  assert.deepEqual(store.commitLadderTask(sweep3, "hc-ladder:all", "2026-12-30T16:00:00Z", changed), {
    stored: true,
  });
  assert.equal(queryGet(dbPath, "SELECT COUNT(*) AS n FROM hc_ladder_snapshots").n, 3);
  const latest = queryGet(dbPath, "SELECT * FROM hc_ladder_snapshots ORDER BY id DESC LIMIT 1");
  assert.equal(latest.class, null);
  assert.equal(latest.content_hash, contentHash(changed));
  assert.deepEqual(JSON.parse(latest.json), changed);
  store.completeSweep(sweep3);
  store.close();
});

test("completeSweep upserts summary, deletes absent tiers, and closes the sweep", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  const sweep1 = store.createSweepWithPlan({
    kind: "baseline",
    observations: [
      obs({ mode: "sc", tier: 1, runs: 50, bestTime: 90, classes: ["amazon", "druid"] }),
      obs({ mode: "sc", tier: 2, runs: 150, bestName: "Bob", bestClass: "druid" }),
      obs({ mode: "hc", tier: 5, runs: 20, bestClass: "warlock", classes: ["warlock"] }),
    ],
    tasks: [],
  });
  store.completeSweep(sweep1);
  assert.equal(store.getOpenSweep(), null);
  const sweepRow = queryGet(dbPath, "SELECT * FROM sweeps WHERE id = ?", sweep1);
  assert.equal(sweepRow.status, "complete");
  assert.equal(typeof sweepRow.finished_at, "string");

  let summary = store.getTierSummary();
  assert.equal(summary.length, 3);
  const sc1 = summary.find((s) => s.mode === "sc" && s.tier === 1);
  assert.deepEqual(sc1, {
    mode: "sc",
    tier: 1,
    runs: 50,
    players: 10,
    bestTime: 90,
    bestName: "Alice",
    bestClass: "amazon",
    classes: ["amazon", "druid"],
  });
  const hc5 = summary.find((s) => s.mode === "hc" && s.tier === 5);
  assert.equal(hc5.bestClass, "warlock");
  assert.deepEqual(hc5.classes, ["warlock"]);

  const sweep2 = store.createSweepWithPlan({
    kind: "incremental",
    observations: [
      obs({ mode: "sc", tier: 1, runs: 55, players: 12, bestTime: 88 }),
      obs({ mode: "sc", tier: 2, runs: 151 }),
    ],
    tasks: [],
  });
  store.completeSweep(sweep2);
  summary = store.getTierSummary();
  assert.equal(summary.length, 2);
  assert.equal(summary.find((s) => s.mode === "hc" && s.tier === 5), undefined);
  assert.equal(summary.find((s) => s.mode === "sc" && s.tier === 1).runs, 55);
  assert.equal(summary.find((s) => s.mode === "sc" && s.tier === 1).players, 12);
  assert.equal(summary.find((s) => s.mode === "sc" && s.tier === 2).runs, 151);
  store.close();
});

test("status reports empty database, open sweep progress, and counts", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  assert.deepEqual(store.status(), {
    lastCompleteSweep: null,
    openSweep: null,
    counts: {
      runs: 0,
      boardSnapshots: 0,
      boardChanges: 0,
      ladderSnapshots: 0,
      topSnapshots: 0,
      detailsFetched: 0,
      detailsGone: 0,
      detailsPending: 0,
    },
    lastSweepChanges: 0,
  });

  const key = "sc:tier-1";
  const sweep1 = store.createSweepWithPlan({
    kind: "baseline",
    observations: [obs()],
    tasks: [
      { kind: "board", key },
      { kind: "ladder", key: "hc-ladder:all" },
      { kind: "top", key: "top:sc" },
    ],
  });
  store.commitBoardTask(sweep1, key, "2026-12-28T10:00:00Z", boardResponse([row(1, "a")]));
  let status = store.status();
  assert.deepEqual(status.openSweep, { id: sweep1, kind: "baseline", done: 1, total: 3 });
  assert.equal(status.counts.runs, 1);
  assert.equal(status.counts.boardSnapshots, 1);
  assert.equal(status.lastCompleteSweep, null);

  store.commitLadderTask(sweep1, "hc-ladder:all", "2026-12-28T10:00:00Z", { total: 0, rows: [] });
  store.commitTopTask(sweep1, "top:sc", "2026-12-28T10:00:00Z", { mode: "softcore", classes: {} });
  store.completeSweep(sweep1);
  status = store.status();
  assert.equal(status.openSweep, null);
  assert.equal(status.lastCompleteSweep.id, sweep1);
  assert.equal(status.lastCompleteSweep.kind, "baseline");
  assert.equal(typeof status.lastCompleteSweep.startedAt, "string");
  assert.equal(typeof status.lastCompleteSweep.finishedAt, "string");
  assert.equal(status.counts.boardSnapshots, 1);
  assert.equal(status.counts.ladderSnapshots, 1);
  assert.equal(status.counts.topSnapshots, 1);
  assert.equal(status.lastSweepChanges, 0);

  const sweep2 = store.createSweepWithPlan({
    kind: "incremental",
    observations: [obs()],
    tasks: [{ kind: "board", key }],
  });
  store.commitBoardTask(sweep2, key, "2026-12-29T10:00:00Z", boardResponse([row(1, "b")]));
  store.completeSweep(sweep2);
  status = store.status();
  assert.equal(status.lastCompleteSweep.id, sweep2);
  assert.equal(status.lastCompleteSweep.kind, "incremental");
  assert.equal(status.counts.runs, 2);
  assert.equal(status.counts.boardSnapshots, 2);
  assert.equal(status.counts.boardChanges, 2);
  assert.equal(status.lastSweepChanges, 2);
  store.close();
});

test("schema migration upgrades a v1 database to v2 with run_details", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  const sweep = store.createSweepWithPlan({
    kind: "baseline",
    observations: [obs()],
    tasks: [{ kind: "board", key: "sc:tier-1" }],
  });
  store.commitBoardTask(sweep, "sc:tier-1", "2026-12-28T10:00:00Z", boardResponse([row(1, "a")]));
  store.completeSweep(sweep);
  store.close();

  const db = new DatabaseSync(dbPath);
  db.exec("DROP TABLE run_details");
  db.prepare("UPDATE meta SET value = '1' WHERE key = 'schema_version'").run();
  db.close();

  const migrated = openStore(dbPath);
  assert.equal(
    queryGet(dbPath, "SELECT value FROM meta WHERE key = 'schema_version'").value,
    "2",
  );
  const tables = queryAll(
    dbPath,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'run_details'",
  );
  assert.equal(tables.length, 1);
  assert.equal(migrated.status().counts.runs, 1);
  migrated.close();

  const future = new DatabaseSync(dbPath);
  future.prepare("UPDATE meta SET value = '99' WHERE key = 'schema_version'").run();
  future.close();
  assert.throws(() => openStore(dbPath), /unsupported schema_version/);
});

test("pending detail ids follow order and limit, and exclude committed details", (t) => {
  const { dbPath } = tmpDb(t);
  const store = openStore(dbPath);
  const sweep = store.createSweepWithPlan({
    kind: "baseline",
    observations: [obs()],
    tasks: [{ kind: "board", key: "sc:tier-1" }],
  });
  store.commitBoardTask(
    sweep,
    "sc:tier-1",
    "2026-12-28T10:00:00Z",
    boardResponse([
      row(1, "a", { endedAt: "2026-12-20T00:00:00Z" }),
      row(2, "b", { endedAt: "2026-12-28T00:00:00Z" }),
      row(3, "c", { endedAt: "2026-12-24T00:00:00Z" }),
    ]),
  );
  store.completeSweep(sweep);

  assert.deepEqual(store.selectPendingDetailIds({ order: "newest" }), ["b", "c", "a"]);
  assert.deepEqual(store.selectPendingDetailIds({ order: "oldest" }), ["a", "c", "b"]);
  assert.deepEqual(store.selectPendingDetailIds({ order: "newest", limit: 2 }), ["b", "c"]);
  assert.deepEqual(store.selectPendingDetailIds({ order: "newest", limit: 0 }), []);

  const shard0 = store.selectPendingDetailIds({ order: "newest", shard: { index: 0, count: 2 } });
  const shard1 = store.selectPendingDetailIds({ order: "newest", shard: { index: 1, count: 2 } });
  assert.equal(shard0.length + shard1.length, 3);
  assert.equal(new Set([...shard0, ...shard1]).size, 3);
  assert.deepEqual(new Set(shard0), new Set(["b"]));
  assert.deepEqual(new Set(shard1), new Set(["a", "c"]));
  assert.throws(() => store.selectPendingDetailIds({ shard: { index: 2, count: 2 } }));
  assert.throws(() => store.selectPendingDetailIds({ shard: { index: 0, count: 0 } }));

  assert.deepEqual(
    store.commitRunDetail("b", {
      state: "fetched",
      payload: Buffer.from("blob-b"),
      fetchedAt: "2026-12-29T00:00:00Z",
    }),
    { stored: true },
  );
  // A second commit for the same run never overwrites the stored payload.
  assert.deepEqual(
    store.commitRunDetail("b", {
      state: "gone",
      payload: null,
      fetchedAt: "2026-12-29T01:00:00Z",
    }),
    { stored: false },
  );
  store.commitRunDetail("a", {
    state: "gone",
    payload: null,
    fetchedAt: "2026-12-29T00:00:00Z",
  });
  assert.deepEqual(store.selectPendingDetailIds({ order: "newest" }), ["c"]);

  const storedB = queryGet(dbPath, "SELECT * FROM run_details WHERE run_id = 'b'");
  assert.equal(storedB.state, "fetched");
  assert.equal(Buffer.from(storedB.payload).toString(), "blob-b");
  assert.equal(storedB.fetched_at, "2026-12-29T00:00:00Z");
  const storedA = queryGet(dbPath, "SELECT * FROM run_details WHERE run_id = 'a'");
  assert.equal(storedA.state, "gone");
  assert.equal(storedA.payload, null);

  assert.throws(() =>
    store.commitRunDetail("c", { state: "bogus", payload: null, fetchedAt: "x" }),
  );
  assert.throws(() =>
    store.commitRunDetail("missing", { state: "gone", payload: null, fetchedAt: "x" }),
  );
  assert.throws(() => store.selectPendingDetailIds({ order: "sideways" }));

  const counts = store.status().counts;
  assert.equal(counts.detailsFetched, 1);
  assert.equal(counts.detailsGone, 1);
  assert.equal(counts.detailsPending, 1);
  store.close();
});
