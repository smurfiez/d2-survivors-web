import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  CLASSES,
  contentHash,
  topContentHash,
  parseBoardKey,
  computeBoardDelta,
} from "./diff.mjs";

const CLASS_SET = new Set(CLASSES);
const SCHEMA_VERSION = "2";
const DETAIL_STATES = new Set(["fetched", "gone"]);
const SWEEP_KINDS = new Set(["baseline", "incremental", "full"]);
const TASK_KINDS = new Set(["board", "ladder", "top"]);
const LADDER_KEY_RE = /^hc-ladder:(all|[a-z]+)$/;
const TOP_KEY_RE = /^top:(sc|hc)$/;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sweeps (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE TABLE IF NOT EXISTS sweep_tasks (
  sweep_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  task_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  fetched_at TEXT,
  last_error TEXT,
  PRIMARY KEY (sweep_id, task_key)
);
CREATE TABLE IF NOT EXISTS tier_summary (
  mode TEXT NOT NULL,
  tier INTEGER NOT NULL,
  runs INTEGER NOT NULL,
  players INTEGER NOT NULL,
  best_time REAL,
  best_name TEXT,
  best_class TEXT,
  classes TEXT NOT NULL,
  PRIMARY KEY (mode, tier)
);
CREATE TABLE IF NOT EXISTS tier_observations (
  sweep_id INTEGER NOT NULL,
  mode TEXT NOT NULL,
  tier INTEGER NOT NULL,
  runs INTEGER NOT NULL,
  players INTEGER NOT NULL,
  best_time REAL,
  best_name TEXT,
  best_class TEXT,
  classes TEXT NOT NULL,
  PRIMARY KEY (sweep_id, mode, tier)
);
CREATE TABLE IF NOT EXISTS boards (
  board_key TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  tier INTEGER NOT NULL,
  class TEXT
);
CREATE TABLE IF NOT EXISTS board_state (
  board_key TEXT PRIMARY KEY,
  snapshot_id INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS board_snapshots (
  id INTEGER PRIMARY KEY,
  sweep_id INTEGER NOT NULL,
  board_key TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  total INTEGER NOT NULL,
  content_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS board_entries (
  snapshot_id INTEGER NOT NULL,
  rank INTEGER NOT NULL,
  run_id TEXT NOT NULL,
  PRIMARY KEY (snapshot_id, rank)
);
CREATE TABLE IF NOT EXISTS board_pending (
  snapshot_id INTEGER NOT NULL,
  pos INTEGER NOT NULL,
  run_id TEXT NOT NULL,
  PRIMARY KEY (snapshot_id, pos)
);
CREATE TABLE IF NOT EXISTS board_changes (
  sweep_id INTEGER NOT NULL,
  board_key TEXT NOT NULL,
  run_id TEXT NOT NULL,
  change TEXT NOT NULL,
  old_rank INTEGER,
  new_rank INTEGER
);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  player_id TEXT,
  name TEXT,
  class TEXT,
  level INTEGER,
  time REAL,
  ended_at TEXT,
  flags TEXT,
  continued INTEGER,
  glow INTEGER,
  replay INTEGER,
  act INTEGER,
  build TEXT,
  first_seen_sweep INTEGER,
  last_seen_sweep INTEGER
);
CREATE TABLE IF NOT EXISTS hc_ladder_snapshots (
  id INTEGER PRIMARY KEY,
  sweep_id INTEGER NOT NULL,
  class TEXT,
  fetched_at TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS top_snapshots (
  id INTEGER PRIMARY KEY,
  sweep_id INTEGER NOT NULL,
  mode TEXT NOT NULL,
  computed TEXT,
  fetched_at TEXT NOT NULL,
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS run_details (
  run_id TEXT PRIMARY KEY REFERENCES runs(id),
  state TEXT NOT NULL CHECK (state IN ('fetched', 'gone')),
  fetched_at TEXT NOT NULL,
  payload BLOB
) WITHOUT ROWID;
`;

function parseLadderKey(key) {
  const match = typeof key === "string" ? LADDER_KEY_RE.exec(key) : null;
  if (!match) throw new TypeError(`malformed ladder key: ${key}`);
  if (match[1] === "all") return { cls: null };
  if (!CLASS_SET.has(match[1])) throw new TypeError(`unknown class in ladder key: ${key}`);
  return { cls: match[1] };
}

function parseTopKey(key) {
  const match = typeof key === "string" ? TOP_KEY_RE.exec(key) : null;
  if (!match) throw new TypeError(`malformed top key: ${key}`);
  return { mode: match[1] };
}

function intOrNull(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function openStore(dbPath) {
  const dir = path.dirname(dbPath);
  if (dir && dir !== ".") fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA busy_timeout = 10000");
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(SCHEMA_SQL);

  const existingVersion = db
    .prepare("SELECT value FROM meta WHERE key = 'schema_version'")
    .get();
  if (existingVersion && existingVersion.value !== SCHEMA_VERSION) {
    // v1 -> v2 only adds run_details, which the schema above created already.
    if (existingVersion.value === "1") {
      db.prepare("UPDATE meta SET value = ? WHERE key = 'schema_version'").run(SCHEMA_VERSION);
    } else {
      db.close();
      throw new Error("unsupported schema_version " + existingVersion.value);
    }
  }
  if (!existingVersion) {
    db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?)").run(
      SCHEMA_VERSION,
    );
  }

  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch (rollbackErr) {
        err.rollbackError = rollbackErr;
      }
      throw err;
    }
  }

  function requirePendingTask(sweepId, key, expectedKind) {
    const task = db
      .prepare("SELECT kind, status FROM sweep_tasks WHERE sweep_id = ? AND task_key = ?")
      .get(sweepId, key);
    if (!task) throw new Error("task not found for sweep " + sweepId + ": " + key);
    if (task.status !== "pending") {
      throw new Error("task is not pending for sweep " + sweepId + ": " + key);
    }
    if (task.kind !== expectedKind) {
      throw new Error("task " + key + " has kind " + task.kind + ", expected " + expectedKind);
    }
  }

  function markDone(sweepId, key, fetchedAt) {
    db.prepare(
      "UPDATE sweep_tasks SET status = 'done', fetched_at = ?, last_error = NULL WHERE sweep_id = ? AND task_key = ?",
    ).run(fetchedAt, sweepId, key);
  }

  const RUN_COLUMNS = [
    "id", "player_id", "name", "class", "level", "time", "ended_at",
    "flags", "continued", "glow", "replay", "act", "build",
    "first_seen_sweep", "last_seen_sweep",
  ];
  const RUN_PLACEHOLDERS = RUN_COLUMNS.map(() => "?").join(", ");
  const RUN_UPSERT_SQL =
    "INSERT INTO runs (" + RUN_COLUMNS.join(", ") + ") VALUES (" +
    RUN_PLACEHOLDERS + ") ON CONFLICT(id) DO UPDATE SET " +
    "player_id = excluded.player_id, name = excluded.name, " +
    "class = excluded.class, level = excluded.level, time = excluded.time, " +
    "ended_at = excluded.ended_at, flags = excluded.flags, " +
    "continued = excluded.continued, glow = excluded.glow, " +
    "replay = excluded.replay, act = excluded.act, build = excluded.build, " +
    "last_seen_sweep = excluded.last_seen_sweep";

  function upsertRun(row, sweepId) {
    db.prepare(RUN_UPSERT_SQL).run(
      row.id,
      row.player ?? null,
      row.name ?? null,
      row.class ?? null,
      intOrNull(row.level),
      typeof row.time === "number" ? row.time : null,
      row.endedAt ?? null,
      JSON.stringify(row.flags ?? []),
      intOrNull(row.continued),
      intOrNull(row.glow),
      intOrNull(row.replay),
      intOrNull(row.act),
      JSON.stringify(row.build ?? []),
      sweepId,
      sweepId,
    );
  }

  function getOpenSweep() {
    const row = db
      .prepare("SELECT id, kind FROM sweeps WHERE status = 'open' ORDER BY id DESC LIMIT 1")
      .get();
    return row ? { id: row.id, kind: row.kind } : null;
  }

  function getTierSummary() {
    return db
      .prepare(
        "SELECT mode, tier, runs, players, best_time, best_name, best_class, classes " +
          "FROM tier_summary ORDER BY mode, tier",
      )
      .all()
      .map((row) => ({
        mode: row.mode,
        tier: row.tier,
        runs: row.runs,
        players: row.players,
        bestTime: row.best_time,
        bestName: row.best_name,
        bestClass: row.best_class,
        classes: JSON.parse(row.classes),
      }));
  }

  function createSweepWithPlan({ kind, observations = [], tasks = [] }) {
    if (!SWEEP_KINDS.has(kind)) throw new TypeError("invalid sweep kind: " + kind);
    if (!Array.isArray(observations)) throw new TypeError("observations must be an array");
    if (!Array.isArray(tasks)) throw new TypeError("tasks must be an array");
    for (const task of tasks) {
      if (!TASK_KINDS.has(task.kind)) throw new TypeError("invalid task kind: " + task.kind);
      if (task.kind === "board") parseBoardKey(task.key);
      else if (task.kind === "ladder") parseLadderKey(task.key);
      else parseTopKey(task.key);
    }
    return transaction(() => {
      const startedAt = new Date().toISOString();
      const info = db
        .prepare("INSERT INTO sweeps (kind, status, started_at) VALUES (?, 'open', ?)")
        .run(kind, startedAt);
      const sweepId = Number(info.lastInsertRowid);
      const insertObs = db.prepare(
        "INSERT INTO tier_observations (sweep_id, mode, tier, runs, players, best_time, best_name, best_class, classes) " +
          "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      );
      for (const o of observations) {
        insertObs.run(
          sweepId, o.mode, o.tier, o.runs, o.players,
          o.bestTime ?? null, o.bestName ?? null, o.bestClass ?? null,
          JSON.stringify(o.classes ?? []),
        );
      }
      const insertTask = db.prepare(
        "INSERT INTO sweep_tasks (sweep_id, kind, task_key, status) VALUES (?, ?, ?, 'pending')",
      );
      for (const task of tasks) {
        insertTask.run(sweepId, task.kind, task.key);
      }
      return sweepId;
    });
  }

  function pendingTasks(sweepId) {
    return db
      .prepare(
        "SELECT kind, task_key FROM sweep_tasks WHERE sweep_id = ? AND status = 'pending' ORDER BY rowid",
      )
      .all(sweepId)
      .map((row) => ({ kind: row.kind, key: row.task_key }));
  }

  function markTaskFailed(sweepId, key, message) {
    const info = db
      .prepare("UPDATE sweep_tasks SET last_error = ? WHERE sweep_id = ? AND task_key = ?")
      .run(String(message), sweepId, key);
    if (Number(info.changes) === 0) {
      throw new Error("task not found for sweep " + sweepId + ": " + key);
    }
  }

  function commitBoardTask(sweepId, key, fetchedAt, response) {
    const { mode, tier, cls } = parseBoardKey(key);
    return transaction(() => {
      requirePendingTask(sweepId, key, "board");
      db.prepare(
        "INSERT INTO boards (board_key, mode, tier, class) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT(board_key) DO NOTHING",
      ).run(key, mode, tier, cls);

      const hash = contentHash({
        total: response.total,
        rows: response.rows,
        checking: response.checking,
      });
      const prev = db
        .prepare(
          "SELECT bs.id, bs.content_hash FROM board_state st " +
            "JOIN board_snapshots bs ON bs.id = st.snapshot_id WHERE st.board_key = ?",
        )
        .get(key);

      if (prev && prev.content_hash === hash) {
        for (const row of response.rows) upsertRun(row, sweepId);
        for (const row of response.checking) upsertRun(row, sweepId);
        markDone(sweepId, key, fetchedAt);
        return { snapshotStored: false, changes: 0 };
      }

      const snapInfo = db
        .prepare(
          "INSERT INTO board_snapshots (sweep_id, board_key, fetched_at, total, content_hash) " +
            "VALUES (?, ?, ?, ?, ?)",
        )
        .run(sweepId, key, fetchedAt, response.total, hash);
      const snapshotId = Number(snapInfo.lastInsertRowid);

      const insertEntry = db.prepare(
        "INSERT INTO board_entries (snapshot_id, rank, run_id) VALUES (?, ?, ?)",
      );
      for (const row of response.rows) insertEntry.run(snapshotId, row.rank, row.id);
      const insertPending = db.prepare(
        "INSERT INTO board_pending (snapshot_id, pos, run_id) VALUES (?, ?, ?)",
      );
      response.checking.forEach((row, pos) => insertPending.run(snapshotId, pos, row.id));

      let changes = 0;
      if (prev) {
        const prevRows = db
          .prepare("SELECT rank, run_id FROM board_entries WHERE snapshot_id = ? ORDER BY rank")
          .all(prev.id)
          .map((row) => ({ rank: row.rank, id: row.run_id }));
        const prevChecking = db
          .prepare("SELECT run_id FROM board_pending WHERE snapshot_id = ? ORDER BY pos")
          .all(prev.id)
          .map((row) => ({ id: row.run_id }));
        const deltas = computeBoardDelta(
          { rows: prevRows, checking: prevChecking },
          { rows: response.rows, checking: response.checking },
        );
        const insertChange = db.prepare(
          "INSERT INTO board_changes (sweep_id, board_key, run_id, change, old_rank, new_rank) " +
            "VALUES (?, ?, ?, ?, ?, ?)",
        );
        for (const delta of deltas) {
          insertChange.run(
            sweepId, key, delta.runId, delta.change, delta.oldRank, delta.newRank,
          );
        }
        changes = deltas.length;
      }

      for (const row of response.rows) upsertRun(row, sweepId);
      for (const row of response.checking) upsertRun(row, sweepId);
      db.prepare(
        "INSERT INTO board_state (board_key, snapshot_id) VALUES (?, ?) " +
          "ON CONFLICT(board_key) DO UPDATE SET snapshot_id = excluded.snapshot_id",
      ).run(key, snapshotId);
      markDone(sweepId, key, fetchedAt);
      return { snapshotStored: true, changes };
    });
  }

  function commitLadderTask(sweepId, key, fetchedAt, response) {
    const { cls } = parseLadderKey(key);
    return transaction(() => {
      requirePendingTask(sweepId, key, "ladder");
      const hash = contentHash(response);
      const latest = db
        .prepare(
          "SELECT content_hash FROM hc_ladder_snapshots WHERE class IS ? ORDER BY id DESC LIMIT 1",
        )
        .get(cls);
      if (latest && latest.content_hash === hash) {
        markDone(sweepId, key, fetchedAt);
        return { stored: false };
      }
      db.prepare(
        "INSERT INTO hc_ladder_snapshots (sweep_id, class, fetched_at, content_hash, json) " +
          "VALUES (?, ?, ?, ?, ?)",
      ).run(sweepId, cls, fetchedAt, hash, JSON.stringify(response));
      markDone(sweepId, key, fetchedAt);
      return { stored: true };
    });
  }

  function commitTopTask(sweepId, key, fetchedAt, response) {
    const { mode } = parseTopKey(key);
    return transaction(() => {
      requirePendingTask(sweepId, key, "top");
      const hash = topContentHash(response);
      const latest = db
        .prepare("SELECT json FROM top_snapshots WHERE mode = ? ORDER BY id DESC LIMIT 1")
        .get(mode);
      if (latest && topContentHash(JSON.parse(latest.json)) === hash) {
        markDone(sweepId, key, fetchedAt);
        return { stored: false };
      }
      db.prepare(
        "INSERT INTO top_snapshots (sweep_id, mode, computed, fetched_at, json) " +
          "VALUES (?, ?, ?, ?, ?)",
      ).run(sweepId, mode, response.computed ?? null, fetchedAt, JSON.stringify(response));
      markDone(sweepId, key, fetchedAt);
      return { stored: true };
    });
  }

  function completeSweep(sweepId) {
    return transaction(() => {
      const sweep = db.prepare("SELECT id, status FROM sweeps WHERE id = ?").get(sweepId);
      if (!sweep) throw new Error("sweep not found: " + sweepId);
      if (sweep.status !== "open") throw new Error("sweep is not open: " + sweepId);
      const observations = db
        .prepare(
          "SELECT mode, tier, runs, players, best_time, best_name, best_class, classes " +
            "FROM tier_observations WHERE sweep_id = ?",
        )
        .all(sweepId);
      const upsert = db.prepare(
        "INSERT INTO tier_summary (mode, tier, runs, players, best_time, best_name, best_class, classes) " +
          "VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
          "ON CONFLICT(mode, tier) DO UPDATE SET runs = excluded.runs, players = excluded.players, " +
          "best_time = excluded.best_time, best_name = excluded.best_name, " +
          "best_class = excluded.best_class, classes = excluded.classes",
      );
      for (const o of observations) {
        upsert.run(o.mode, o.tier, o.runs, o.players, o.best_time, o.best_name, o.best_class, o.classes);
      }
      db.prepare(
        "DELETE FROM tier_summary WHERE NOT EXISTS (" +
          "SELECT 1 FROM tier_observations o WHERE o.sweep_id = ? " +
          "AND o.mode = tier_summary.mode AND o.tier = tier_summary.tier)",
      ).run(sweepId);
      db.prepare("UPDATE sweeps SET status = 'complete', finished_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        sweepId,
      );
    });
  }

  function selectPendingDetailIds({ limit = null, order = "newest", shard = null } = {}) {
    if (order !== "newest" && order !== "oldest") {
      throw new TypeError("invalid detail order: " + order);
    }
    if (limit !== null && (!Number.isInteger(limit) || limit < 0)) {
      throw new TypeError("invalid detail limit: " + limit);
    }
    let shardSql = "";
    const params = [];
    if (shard !== null) {
      if (
        typeof shard !== "object" ||
        !Number.isInteger(shard.index) ||
        !Number.isInteger(shard.count) ||
        shard.count < 1 ||
        shard.index < 0 ||
        shard.index >= shard.count
      ) {
        throw new TypeError("invalid shard");
      }
      shardSql = " AND (r.rowid % ?) = ?";
      params.push(shard.count, shard.index);
    }
    if (limit === 0) return [];
    const direction = order === "newest" ? "DESC" : "ASC";
    const limitSql = limit === null ? "" : " LIMIT ?";
    if (limit !== null) params.push(limit);
    return db
      .prepare(
        "SELECT r.id FROM runs r LEFT JOIN run_details d ON d.run_id = r.id " +
          "WHERE d.run_id IS NULL" + shardSql + " " +
          "ORDER BY (r.ended_at IS NULL), r.ended_at " + direction + ", r.id ASC" +
          limitSql,
      )
      .all(...params)
      .map((row) => row.id);
  }

  function commitRunDetail(runId, { state, payload = null, fetchedAt }) {
    if (typeof runId !== "string" || runId.length === 0) {
      throw new TypeError("invalid run id: " + runId);
    }
    if (!DETAIL_STATES.has(state)) throw new TypeError("invalid detail state: " + state);
    if (typeof fetchedAt !== "string" || fetchedAt.length === 0) {
      throw new TypeError("invalid fetchedAt");
    }
    let blob = null;
    if (state === "fetched") {
      if (!(payload instanceof Uint8Array)) {
        throw new TypeError("fetched detail requires a byte payload");
      }
      blob = payload;
    }
    const info = db
      .prepare(
        "INSERT INTO run_details (run_id, state, fetched_at, payload) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT(run_id) DO NOTHING",
      )
      .run(runId, state, fetchedAt, blob);
    return { stored: Number(info.changes) > 0 };
  }

  function status() {
    const lastRow = db
      .prepare(
        "SELECT id, kind, started_at, finished_at FROM sweeps " +
          "WHERE status = 'complete' ORDER BY id DESC LIMIT 1",
      )
      .get();
    const lastCompleteSweep = lastRow
      ? {
          id: lastRow.id,
          kind: lastRow.kind,
          startedAt: lastRow.started_at,
          finishedAt: lastRow.finished_at,
        }
      : null;
    const openRow = db
      .prepare("SELECT id, kind FROM sweeps WHERE status = 'open' ORDER BY id DESC LIMIT 1")
      .get();
    let openSweep = null;
    if (openRow) {
      const row = db
        .prepare(
          "SELECT COUNT(*) AS total, " +
            "SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done " +
            "FROM sweep_tasks WHERE sweep_id = ?",
        )
        .get(openRow.id);
      openSweep = {
        id: openRow.id,
        kind: openRow.kind,
        done: Number(row.done ?? 0),
        total: Number(row.total),
      };
    }
    const count = (table) => Number(db.prepare("SELECT COUNT(*) AS n FROM " + table).get().n);
    const lastSweepChanges = lastCompleteSweep
      ? Number(
          db
            .prepare("SELECT COUNT(*) AS n FROM board_changes WHERE sweep_id = ?")
            .get(lastCompleteSweep.id).n,
        )
      : 0;
    const detailsFetched = Number(
      db.prepare("SELECT COUNT(*) AS n FROM run_details WHERE state = 'fetched'").get().n,
    );
    const detailsGone = Number(
      db.prepare("SELECT COUNT(*) AS n FROM run_details WHERE state = 'gone'").get().n,
    );
    const detailsPending = Number(
      db
        .prepare(
          "SELECT COUNT(*) AS n FROM runs r LEFT JOIN run_details d ON d.run_id = r.id " +
            "WHERE d.run_id IS NULL",
        )
        .get().n,
    );
    return {
      lastCompleteSweep,
      openSweep,
      counts: {
        runs: count("runs"),
        boardSnapshots: count("board_snapshots"),
        boardChanges: count("board_changes"),
        ladderSnapshots: count("hc_ladder_snapshots"),
        topSnapshots: count("top_snapshots"),
        detailsFetched,
        detailsGone,
        detailsPending,
      },
      lastSweepChanges,
    };
  }

  return {
    close() {
      db.close();
    },
    getOpenSweep,
    getTierSummary,
    createSweepWithPlan,
    pendingTasks,
    markTaskFailed,
    commitBoardTask,
    commitLadderTask,
    commitTopTask,
    completeSweep,
    selectPendingDetailIds,
    commitRunDetail,
    status,
  };
}
