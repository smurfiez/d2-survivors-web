// Lease/kit/run/submit/drop/again state machine for client-side replay checks.
// Browser port of extracted/desktop/dist/main.cjs's startReplays + FrameGate
// (desktop/replays.ts). All runtime deps are injected (transport, worker spawn,
// gate, clock, timers, log).

export const ASK_AGAIN_ERROR_MS = 10 * 6e4;
export const ASK_LEAST_MS = 6e4;
export const SLOW_RATIO = 1.25;
export const SLOW_MS = 2;
export const HOLD_LEAST_MS = 15e3;
export const HOLD_MOST_MS = 12e4;
export const RESLOW_MS = 6e4;
export const FRAMES_STALE_MS = 15e3;
export const BASELINE_KEPT = 5;

export class FrameGate {
  baseline = [];
  holdUntil = 0;
  holdMs = HOLD_LEAST_MS;
  releasedAt = -Infinity;
  heldNow = false;
  lastReport = -Infinity;
  needBaseline = true;

  runBegan(now) {
    this.baseline = [];
    this.needBaseline = true;
    this.lastReport = now;
  }

  report(p95, replaying, now) {
    this.lastReport = now;
    if (!replaying && !this.heldNow) {
      this.baseline.push(p95);
      if (this.baseline.length > BASELINE_KEPT) this.baseline.shift();
      this.needBaseline = false;
    }
    const base = this.base();
    if (base === null) return;
    if (replaying && !this.heldNow && p95 > base * SLOW_RATIO && p95 - base > SLOW_MS) {
      this.holdMs = now - this.releasedAt < RESLOW_MS ? Math.min(HOLD_MOST_MS, this.holdMs * 2) : HOLD_LEAST_MS;
      this.holdUntil = now + this.holdMs;
      this.heldNow = true;
    } else if (this.heldNow && now >= this.holdUntil && p95 <= base * 1.1 + 1) {
      this.heldNow = false;
      this.releasedAt = now;
    }
  }

  base() {
    if (!this.baseline.length) return null;
    const sorted = [...this.baseline].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  held(now) {
    if (now - this.lastReport > FRAMES_STALE_MS) return false;
    return this.heldNow || this.needBaseline;
  }
}

export function createReplayManager(deps) {
  const { transport, spawn, now, timers, log } = deps;
  const gate = deps.gate ?? {
    ok(frameP95) {
      if (typeof frameP95 === "number" && frameP95 > 0) gateState.report(frameP95, true, now());
      return !gateState.held(now());
    },
  };
  const gateState = new FrameGate();

  let state = { on: false, free: false, server: null, build: "", frameP95: null };
  let nextAsk = 0;
  let asking = false;
  let stopped = false;
  let current = null;
  let timer = null;

  function schedule(ms) {
    if (stopped) return;
    if (timer !== null) { timers.clear(timer); timer = null; }
    timer = timers.set(() => { timer = null; void maybeAsk(); }, Math.max(1, ms));
  }

  function clearJobTimer(job) {
    if (job.limit !== null) { timers.clear(job.limit); job.limit = null; }
  }

  function finishJob(job, why, { drop = true, backoff = ASK_AGAIN_ERROR_MS } = {}) {
    if (job.settled) return;
    job.settled = true;
    clearJobTimer(job);
    if (current === job) current = null;
    if (why) log(why);
    try { job.worker.terminate(); } catch {}
    if (drop) {
      Promise.resolve()
        .then(() => transport.drop(job.lease))
        .catch((error) => log(`drop failed: ${String(error)}`));
    }
    nextAsk = now() + backoff;
    asking = false;
    schedule(backoff);
  }

  function startJob(lease, server, build) {
    const { lease: id, job, due } = lease;
    let runnerJob = null;
    const runner = spawn({
      onMessage: (m) => runnerJob && onMessage(runnerJob, m),
      onExit: () => runnerJob && onExit(runnerJob),
    });
    runnerJob = {
      lease: id,
      server,
      build,
      worker: runner,
      limit: null,
      settled: false,
    };
    current = runnerJob;
    runnerJob.limit = timers.set(() => {
      if (runnerJob.settled) return;
      finishJob(runnerJob, "past its lease");
    }, Math.max(60000, due - now()));
    runner.postMessage({
      type: "run",
      job,
      publicDir: deps.publicDir ?? "/kit/public",
      d2Dir: deps.d2Dir ?? "/d2",
      due,
    });
  }

  function onMessage(job, message) {
    if (job.settled || current !== job) return;
    if (message && message.type === "error") {
      finishJob(job, `worker error: ${message.message ?? ""}`);
      return;
    }
    if (!message || message.type !== "verdict") return;
    const verdict = message.verdict;
    job.settled = true;
    clearJobTimer(job);
    if (current === job) current = null;
    try { job.worker.terminate(); } catch {}
    Promise.resolve()
      .then(() => transport.verdict(job.lease, verdict))
      .then((answer) => {
        const again = Number(answer?.again);
        const wait = Number.isFinite(again) ? Math.max(ASK_LEAST_MS, again * 1000) : ASK_LEAST_MS;
        nextAsk = now() + wait;
      })
      .catch((error) => {
        log(`verdict failed: ${String(error)}`);
        Promise.resolve().then(() => transport.drop(job.lease)).catch(() => {});
        nextAsk = now() + ASK_AGAIN_ERROR_MS;
      })
      .finally(() => {
        asking = false;
        if (stopped) return;
        const wait = nextAsk - now();
        if (wait > 0) schedule(wait);
        else void maybeAsk();
      });
  }

  function onExit(job) {
    if (job.settled || current !== job) return;
    finishJob(job, "the replay ended without a verdict");
  }

  async function maybeAsk() {
    if (stopped) return;
    if (!state.on || !state.free || !state.server || asking) return;
    const t = now();
    if (t < nextAsk) return schedule(nextAsk - t);
    if (!gate.ok(state.frameP95)) return;
    asking = true;
    const server = state.server;
    const build = state.build;
    let lease;
    try {
      lease = await transport.lease();
    } catch (error) {
      log(`couldn't ask for a run to check: ${String(error)}`);
      nextAsk = now() + ASK_AGAIN_ERROR_MS;
      asking = false;
      return schedule(ASK_AGAIN_ERROR_MS);
    }
    if (stopped) {
      maybeDropLate(lease);
      asking = false;
      return;
    }
    if (lease && lease.lease && lease.job) {
      try {
        await transport.kit(build);
      } catch (error) {
        log(`couldn't fetch the replay kit: ${String(error)}`);
        maybeDropLate(lease);
        nextAsk = now() + ASK_AGAIN_ERROR_MS;
        asking = false;
        return schedule(ASK_AGAIN_ERROR_MS);
      }
    }
    if (stopped) {
      maybeDropLate(lease);
      asking = false;
      return;
    }
    if (!lease || !lease.lease || !lease.job || !state.on || !state.free || !state.server) {
      maybeDropLate(lease);
      asking = false;
      nextAsk = now() + ASK_LEAST_MS;
      return schedule(ASK_LEAST_MS);
    }
    startJob(lease, server, build);
  }

  function maybeDropLate(lease) {
    if (lease && lease.lease) {
      Promise.resolve().then(() => transport.drop(lease.lease)).catch(() => {});
    }
  }

  return {
    setState(next) {
      const merged = { ...state, ...next };
      state = merged;
      if (stopped) return;
      void maybeAsk();
    },
    stop() {
      stopped = true;
      if (timer !== null) { timers.clear(timer); timer = null; }
      if (current) finishJob(current, null);
      asking = false;
    },
    pending() {
      return current ? 1 : 0;
    },
  };
}
