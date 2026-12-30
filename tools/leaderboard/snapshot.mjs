import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient, DEFAULT_BASE_URL } from "./api.mjs";
import { openStore } from "./store.mjs";
import { planSweep } from "./plan.mjs";
import { encodeDetail } from "./details.mjs";

const DEFAULT_DB_PATH = path.join("work", "leaderboard", "leaderboards.sqlite");
const USAGE = [
  "usage: node tools/leaderboard/snapshot.mjs sweep [--full] [--db <path>] [--concurrency <n>]",
  "       node tools/leaderboard/snapshot.mjs details [--db <path>] [--concurrency <n>] [--limit <n>] [--order newest|oldest] [--shard <k>/<n>]",
  "       node tools/leaderboard/snapshot.mjs status [--db <path>]",
].join("\n");

function parseArgs(args) {
  if (args.length === 0) return { error: "missing command" };
  const command = args[0];
  if (command === "sweep") {
    const opts = { full: false, db: null, concurrency: 4 };
    for (let i = 1; i < args.length; i += 1) {
      const arg = args[i];
      if (arg === "--full") {
        opts.full = true;
      } else if (arg === "--db") {
        const value = args[i + 1];
        if (value === undefined || value.startsWith("--")) {
          return { error: "--db requires a path" };
        }
        opts.db = value;
        i += 1;
      } else if (arg === "--concurrency") {
        const value = args[i + 1];
        if (value === undefined || value.startsWith("--")) {
          return { error: "--concurrency requires a value" };
        }
        if (!/^[1-9][0-9]*$/.test(value)) {
          return { error: "--concurrency must be a positive integer" };
        }
        opts.concurrency = Number(value);
        i += 1;
      } else {
        return { error: "unknown argument: " + arg };
      }
    }
    return { command, opts };
  }
  if (command === "details") {
    const opts = { db: null, concurrency: 4, limit: null, order: "newest", shard: null };
    for (let i = 1; i < args.length; i += 1) {
      const arg = args[i];
      if (arg === "--db") {
        const value = args[i + 1];
        if (value === undefined || value.startsWith("--")) {
          return { error: "--db requires a path" };
        }
        opts.db = value;
        i += 1;
      } else if (arg === "--concurrency") {
        const value = args[i + 1];
        if (value === undefined || value.startsWith("--")) {
          return { error: "--concurrency requires a value" };
        }
        if (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
          return { error: "--concurrency must be a positive integer" };
        }
        opts.concurrency = Number(value);
        i += 1;
      } else if (arg === "--limit") {
        const value = args[i + 1];
        if (value === undefined || value.startsWith("--")) {
          return { error: "--limit requires a value" };
        }
        if (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
          return { error: "--limit must be a positive integer" };
        }
        opts.limit = Number(value);
        i += 1;
      } else if (arg === "--order") {
        const value = args[i + 1];
        if (value !== "newest" && value !== "oldest") {
          return { error: "--order must be newest or oldest" };
        }
        opts.order = value;
        i += 1;
      } else if (arg === "--shard") {
        const value = args[i + 1];
        const match = typeof value === "string" ? /^([0-9]+)\/([1-9][0-9]*)$/.exec(value) : null;
        if (!match) return { error: "--shard must be <index>/<count>" };
        const index = Number(match[1]);
        const count = Number(match[2]);
        if (!Number.isSafeInteger(index) || !Number.isSafeInteger(count) || index >= count) {
          return { error: "--shard must be <index>/<count> with 0 <= index < count" };
        }
        opts.shard = { index, count };
        i += 1;
      } else {
        return { error: "unknown argument: " + arg };
      }
    }
    return { command, opts };
  }
  if (command === "status") {
    const opts = { db: null };
    for (let i = 1; i < args.length; i += 1) {
      const arg = args[i];
      if (arg === "--db") {
        const value = args[i + 1];
        if (value === undefined || value.startsWith("--")) {
          return { error: "--db requires a path" };
        }
        opts.db = value;
        i += 1;
      } else {
        return { error: "unknown argument: " + arg };
      }
    }
    return { command, opts };
  }
  return { error: "unknown command: " + command };
}

function fetchTask(client, task) {
  if (task.kind === "board") return client.board(task.key);
  if (task.kind === "ladder") {
    const match = /^hc-ladder:(.+)$/.exec(task.key);
    if (!match) throw new Error("malformed ladder key: " + task.key);
    const cls = match[1] === "all" ? null : match[1];
    return client.hcLadder(cls);
  }
  if (task.kind === "top") {
    const match = /^top:(sc|hc)$/.exec(task.key);
    if (!match) throw new Error("malformed top key: " + task.key);
    return client.top(match[1]);
  }
  throw new Error("unknown task kind: " + task.kind);
}

export async function runSweep({ store, client, full = false, concurrency = 4, log = () => {} }) {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError("concurrency must be a positive integer");
  }

  const open = store.getOpenSweep();
  let sweepId;
  let kind;

  if (open) {
    if (full) {
      const progress = store.status().openSweep;
      return {
        exitCode: 2,
        sweepId: open.id,
        tasksTotal: progress?.total ?? 0,
        tasksDone: progress?.done ?? 0,
      };
    }
    sweepId = open.id;
    kind = open.kind;
    log("resuming " + kind + " sweep #" + sweepId);
  } else {
    let tiersSc;
    let tiersHc;
    try {
      tiersSc = await client.tiers("sc");
      tiersHc = await client.tiers("hc");
    } catch (err) {
      log("failed to fetch /tiers: " + (err?.message ?? err));
      return { exitCode: 1, sweepId: null, tasksTotal: 0, tasksDone: 0 };
    }
    const prevSummary = store.getTierSummary();
    const fresh = store.status().lastCompleteSweep === null && prevSummary.length === 0;
    kind = full ? "full" : fresh ? "baseline" : "incremental";
    const plan = planSweep({ kind, tiersByMode: { sc: tiersSc, hc: tiersHc }, prevSummary });
    sweepId = store.createSweepWithPlan({
      kind,
      observations: plan.observations,
      tasks: plan.tasks,
    });
    log("started " + kind + " sweep #" + sweepId + ": " + plan.tasks.length + " tasks");
  }

  const queue = store.pendingTasks(sweepId);
  let nextIndex = 0;
  let failed = false;
  let failureKey = null;
  let failureMessage = null;
  const stats = { boardSnapshots: 0, boardChanges: 0, ladderSnapshots: 0, topSnapshots: 0 };

  const worker = async () => {
    while (!failed) {
      const index = nextIndex;
      if (index >= queue.length) return;
      nextIndex += 1;
      const task = queue[index];
      try {
        const data = await fetchTask(client, task);
        const fetchedAt = new Date().toISOString();
        if (task.kind === "board") {
          const result = store.commitBoardTask(sweepId, task.key, fetchedAt, data);
          if (result.snapshotStored) stats.boardSnapshots += 1;
          stats.boardChanges += result.changes;
        } else if (task.kind === "ladder") {
          const result = store.commitLadderTask(sweepId, task.key, fetchedAt, data);
          if (result.stored) stats.ladderSnapshots += 1;
        } else if (task.kind === "top") {
          const result = store.commitTopTask(sweepId, task.key, fetchedAt, data);
          if (result.stored) stats.topSnapshots += 1;
        }
      } catch (err) {
        const message = err?.message ?? String(err);
        try {
          store.markTaskFailed(sweepId, task.key, message);
        } catch (markErr) {
          log("failed to record error for task " + task.key + ": " + markErr?.message);
        }
        if (!failed) {
          failed = true;
          failureKey = task.key;
          failureMessage = message;
        }
        return;
      }
    }
  };

  const workerCount = Math.min(concurrency, Math.max(1, queue.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const progress = store.status().openSweep;
  const tasksTotal = progress?.total ?? queue.length;
  const tasksDone = progress?.done ?? queue.length;

  if (failed) {
    log("sweep #" + sweepId + " incomplete: task " + failureKey + " failed: " + failureMessage);
    return { exitCode: 1, sweepId, tasksTotal, tasksDone };
  }

  store.completeSweep(sweepId);
  log(
    kind + " sweep #" + sweepId + " complete: tasks " + tasksDone + "/" + tasksTotal +
      ", board snapshots +" + stats.boardSnapshots +
      ", board changes " + stats.boardChanges +
      ", ladder snapshots +" + stats.ladderSnapshots +
      ", top snapshots +" + stats.topSnapshots,
  );
  return { exitCode: 0, sweepId, tasksTotal, tasksDone };
}

export async function runDetails({
  store,
  client,
  concurrency = 4,
  limit = null,
  order = "newest",
  shard = null,
  log = () => {},
}) {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError("concurrency must be a positive integer");
  }
  const queue = store.selectPendingDetailIds({ limit, order, shard });
  if (queue.length === 0) {
    log("no runs need details");
    return { exitCode: 0, processed: 0, fetched: 0, gone: 0 };
  }
  log(
    "backfilling run details: " + queue.length + " pending" +
      (shard ? " (shard " + shard.index + "/" + shard.count + ")" : ""),
  );
  let nextIndex = 0;
  let failed = false;
  let failureId = null;
  let failureMessage = null;
  const stats = { fetched: 0, gone: 0 };

  const worker = async () => {
    while (!failed) {
      const index = nextIndex;
      if (index >= queue.length) return;
      nextIndex += 1;
      const runId = queue[index];
      try {
        const result = await client.runDetail(runId);
        const fetchedAt = new Date().toISOString();
        if (result.state === "fetched") {
          const outcome = store.commitRunDetail(runId, {
            state: "fetched",
            payload: encodeDetail(result.detail),
            fetchedAt,
          });
          if (outcome.stored) stats.fetched += 1;
        } else {
          const outcome = store.commitRunDetail(runId, {
            state: "gone",
            payload: null,
            fetchedAt,
          });
          if (outcome.stored) stats.gone += 1;
        }
      } catch (err) {
        if (!failed) {
          failed = true;
          failureId = runId;
          failureMessage = err?.message ?? String(err);
        }
        return;
      }
      const processed = stats.fetched + stats.gone;
      if (processed % 1000 === 0) {
        log("details progress: " + processed + "/" + queue.length);
      }
    }
  };

  const workerCount = Math.min(concurrency, queue.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const processed = stats.fetched + stats.gone;
  if (failed) {
    log("details incomplete: " + failureId + " failed: " + failureMessage);
    return { exitCode: 1, processed, ...stats };
  }
  const pending = store.status().counts.detailsPending;
  log(
    "details complete: fetched +" + stats.fetched + ", gone +" + stats.gone +
      ", pending left " + pending,
  );
  return { exitCode: 0, processed, ...stats };
}

export async function main(argv, deps = {}) {
  const stdout = deps.stdout ?? process.stdout;
  const stderr = deps.stderr ?? process.stderr;
  const writeOut = (stream, text) => {
    if (typeof stream === "function") stream(text);
    else if (stream && typeof stream.write === "function") stream.write(text);
  };

  const parsed = parseArgs(argv.slice(2));
  if (parsed.error) {
    writeOut(stderr, parsed.error + "\n" + USAGE + "\n");
    return 2;
  }

  if (parsed.command === "sweep") {
    const dbPath = parsed.opts.db ?? DEFAULT_DB_PATH;
    let store;
    try {
      store = openStore(dbPath);
    } catch (err) {
      writeOut(stderr, "failed to open database: " + (err?.message ?? err) + "\n");
      return 1;
    }
    try {
      const client =
        deps.client ??
        createClient({ baseUrl: process.env.LEADERBOARD_API_BASE || DEFAULT_BASE_URL });
      const result = await runSweep({
        store,
        client,
        full: parsed.opts.full,
        concurrency: parsed.opts.concurrency,
        log: (line) => writeOut(stdout, line + "\n"),
      });
      if (result.exitCode === 2) {
        writeOut(
          stderr,
          "--full cannot be used while a sweep is open; resume it or let it finish\n",
        );
      }
      return result.exitCode;
    } catch (err) {
      writeOut(stderr, "sweep error: " + (err?.message ?? err) + "\n");
      return 1;
    } finally {
      store.close();
    }
  }

  if (parsed.command === "details") {
    const dbPath = parsed.opts.db ?? DEFAULT_DB_PATH;
    let store;
    try {
      store = openStore(dbPath);
    } catch (err) {
      writeOut(stderr, "failed to open database: " + (err?.message ?? err) + "\n");
      return 1;
    }
    try {
      const client =
        deps.client ??
        createClient({ baseUrl: process.env.LEADERBOARD_API_BASE || DEFAULT_BASE_URL });
      const result = await runDetails({
        store,
        client,
        concurrency: parsed.opts.concurrency,
        limit: parsed.opts.limit,
        order: parsed.opts.order,
        shard: parsed.opts.shard,
        log: (line) => writeOut(stdout, line + "\n"),
      });
      return result.exitCode;
    } catch (err) {
      writeOut(stderr, "details error: " + (err?.message ?? err) + "\n");
      return 1;
    } finally {
      store.close();
    }
  }

  if (parsed.command === "status") {
    const dbPath = path.resolve(parsed.opts.db ?? DEFAULT_DB_PATH);
    let store;
    try {
      store = openStore(dbPath);
    } catch (err) {
      writeOut(stderr, "failed to open database: " + (err?.message ?? err) + "\n");
      return 1;
    }
    let st;
    try {
      st = store.status();
    } catch (err) {
      writeOut(stderr, "status error: " + (err?.message ?? err) + "\n");
      store.close();
      return 1;
    }
    // Close first so SQLite checkpoints the WAL and the reported size is final.
    store.close();
    {
      const lines = [];
      lines.push(
        st.lastCompleteSweep
          ? "last complete sweep: #" + st.lastCompleteSweep.id + " " +
            st.lastCompleteSweep.kind + " finished " + st.lastCompleteSweep.finishedAt
          : "last complete sweep: none",
      );
      if (st.openSweep) {
        const pending = st.openSweep.total - st.openSweep.done;
        lines.push(
          "open sweep: #" + st.openSweep.id + " " + st.openSweep.kind + " " +
            st.openSweep.done + "/" + st.openSweep.total + " tasks, " + pending + " pending",
        );
      } else {
        lines.push("open sweep: none");
      }
      lines.push("runs: " + st.counts.runs);
      lines.push("board snapshots: " + st.counts.boardSnapshots);
      lines.push(
        "board changes: " + st.counts.boardChanges + " (last sweep: " + st.lastSweepChanges + ")",
      );
      lines.push("ladder snapshots: " + st.counts.ladderSnapshots);
      lines.push("top snapshots: " + st.counts.topSnapshots);
      lines.push(
        "run details: " + st.counts.detailsFetched + " fetched, " +
          st.counts.detailsGone + " gone, " + st.counts.detailsPending + " pending",
      );
      const bytes = fs.statSync(dbPath).size;
      lines.push("database: " + dbPath + " (" + bytes + " bytes)");
      writeOut(stdout, lines.join("\n") + "\n");
      return 0;
    }
  }

  writeOut(stderr, "unknown command\n" + USAGE + "\n");
  return 2;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main(process.argv)
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      process.stderr.write("fatal: " + (err?.stack ?? err) + "\n");
      process.exitCode = 1;
    });
}
