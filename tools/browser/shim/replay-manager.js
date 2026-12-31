// Lease/kit/run/submit/drop/again state machine for client-side replay checks.
// Browser port of extracted/desktop/dist/main.cjs's startReplays + FrameGate
// (desktop/replays.ts). All runtime deps are injected (transport, worker spawn,
// gate, clock, timers, log).
import { computeProof, signatureMessage } from "./verdict-proof.js";
import { signPayload as signWithValidatorKey } from "./validator-key.js";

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

/** Classify the browser engine from a user-agent string (or navigator-like). */
export function detectEngineFamily(source) {
  let ua = "";
  if (typeof source === "string") {
    ua = source;
  } else if (source && typeof source === "object") {
    if (typeof source.userAgent === "string") ua = source.userAgent;
    else if (typeof source.navigator?.userAgent === "string") ua = source.navigator.userAgent;
  }
  if (!ua) return "other";
  if (/Firefox\/|FxiOS\/|Gecko\/\d/i.test(ua)) return "gecko";
  if (/Chrome\/|Chromium\/|CriOS\/|Edg\/|EdgA\/|EdgiOS\/|OPR\/|SamsungBrowser\//i.test(ua)) {
    return "chromium";
  }
  if (/Safari\/|AppleWebKit\//i.test(ua)) return "webkit";
  return "other";
}

export function createReplayManager(deps) {
  const { transport, spawn, now, timers, log } = deps;
  const pollLeases = deps.pollLeases !== false;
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

  function currentUserAgent() {
    if (typeof deps.userAgent === "string") return deps.userAgent;
    if (deps.userAgent && typeof deps.userAgent === "object" && typeof deps.userAgent.userAgent === "string") {
      return deps.userAgent.userAgent;
    }
    const nav = deps.navigator ?? null;
    if (nav && typeof nav.userAgent === "string") return nav.userAgent;
    try {
      const targetNav = deps.target?.navigator;
      if (targetNav && typeof targetNav.userAgent === "string") return targetNav.userAgent;
    } catch {
      // Ignore blocked target accessors.
    }
    try {
      return typeof globalThis.navigator?.userAgent === "string" ? globalThis.navigator.userAgent : "";
    } catch {
      return "";
    }
  }

  function engineFamily() {
    if (typeof deps.engineFamily === "function") {
      try {
        const value = deps.engineFamily();
        if (typeof value === "string" && value) return value;
      } catch {
        // Fall back to user-agent detection.
      }
    } else if (typeof deps.engineFamily === "string" && deps.engineFamily) {
      return deps.engineFamily;
    }
    return detectEngineFamily(currentUserAgent());
  }

  function kitIdForRun() {
    let fromDep = deps.kitId;
    if (typeof fromDep === "function") {
      try {
        fromDep = fromDep();
      } catch {
        fromDep = null;
      }
    }
    if (typeof fromDep === "string" && fromDep.trim()) return fromDep.trim();
    try {
      const targetKit = deps.target?.__d2KitId ?? deps.target?.__d2LockId;
      if (typeof targetKit === "string" && targetKit.trim()) return targetKit.trim();
    } catch {
      // Ignore blocked target accessors.
    }
    try {
      const globalKit = globalThis.__d2KitId ?? globalThis.__d2LockId;
      if (typeof globalKit === "string" && globalKit.trim()) return globalKit.trim();
    } catch {
      // No global kit id available.
    }
    return null;
  }

  async function signVerdict(message) {
    const candidate = deps.validatorKey;
    if (!candidate) return null;
    try {
      let key = candidate;
      if (key && typeof key.then === "function") key = await key;
      if (!key) return null;
      const sig =
        typeof key.signPayload === "function"
          ? await key.signPayload(message)
          : await signWithValidatorKey(message, key);
      return typeof sig === "string" && sig ? sig : null;
    } catch {
      return null;
    }
  }

  function scheduleNextFromAnswer(answer) {
    const again = Number(answer?.again);
    const wait = Number.isFinite(again) ? Math.max(ASK_LEAST_MS, again * 1000) : ASK_LEAST_MS;
    nextAsk = now() + wait;
  }

  function finishSubmission() {
    asking = false;
    if (stopped) return;
    const wait = nextAsk - now();
    if (wait > 0) schedule(wait);
    else void maybeAsk();
  }

  function schedule(ms) {
    if (stopped) return;
    if (timer !== null) { timers.clear(timer); timer = null; }
    timer = timers.set(() => { timer = null; void maybeAsk(); }, Math.max(1, ms));
  }

  function clearJobTimer(job) {
    if (job.limit !== null) { timers.clear(job.limit); job.limit = null; }
  }

  function detachJob(job) {
    job.settled = true;
    clearJobTimer(job);
    if (current === job) current = null;
    try { job.worker.terminate(); } catch {}
  }

  function finishJob(job, why, { drop = true, backoff = ASK_AGAIN_ERROR_MS } = {}) {
    if (job.settled) return;
    detachJob(job);
    if (why) log(why);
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
    const nonce = typeof lease.nonce === "string" && lease.nonce ? lease.nonce : null;
    const jobHash = typeof lease.jobHash === "string" && lease.jobHash ? lease.jobHash : null;
    let runnerJob = null;
    const runner = spawn({
      onMessage: (m) => runnerJob && onMessage(runnerJob, m),
      onExit: () => runnerJob && onExit(runnerJob),
    });
    runnerJob = {
      lease: id,
      nonce,
      jobHash,
      job,
      due,
      server,
      build,
      worker: runner,
      limit: null,
      settled: false,
    };
    current = runnerJob;
    const limitMs = Number.isFinite(due) ? Math.max(60000, due - now()) : 60000;
    runnerJob.limit = timers.set(() => {
      if (runnerJob.settled) return;
      finishJob(runnerJob, "past its lease");
    }, limitMs);
    const kitId = kitIdForRun();
    runner.postMessage({
      type: "run",
      job,
      publicDir: deps.publicDir ?? "/",
      d2Dir: deps.d2Dir ?? "/d2",
      due,
      ...(kitId ? { kitId } : {}),
    });
  }

  function submitVerdict(job, verdict) {
    detachJob(job);
    if (stopped) return;
    const hasEnvelope = Boolean(job.nonce && job.jobHash);
    const family = engineFamily();
    let send;
    if (!hasEnvelope) {
      // Minimal pre-hardening lease (no nonce/jobHash): keep the legacy wire
      // shape so old fixtures/tests keep working.
      send = () => {
        if (stopped) return;
        return transport.verdict(job.lease, verdict);
      };
    } else {
      send = async () => {
        if (stopped) return;
        const proof = await computeProof(job.nonce, verdict);
        if (stopped) return;
        const message = signatureMessage({
          leaseId: job.lease,
          jobHash: job.jobHash,
          nonce: job.nonce,
          proof,
        });
        const sig = await signVerdict(message);
        if (stopped) return;
        const payload = {
          status: "ok",
          leaseId: job.lease,
          jobHash: job.jobHash,
          proof,
          engineFamily: family,
          ...(sig ? { sig } : {}),
          verdict,
        };
        return transport.verdict(payload);
      };
    }
    Promise.resolve()
      .then(send)
      .then((answer) => {
        if (stopped) return;
        scheduleNextFromAnswer(answer);
      })
      .catch((error) => {
        if (stopped) return;
        log(`verdict failed: ${String(error)}`);
        Promise.resolve().then(() => transport.drop(job.lease)).catch(() => {});
        nextAsk = now() + ASK_AGAIN_ERROR_MS;
      })
      .finally(finishSubmission);
  }

  function submitTimeout(job) {
    detachJob(job);
    if (stopped) return;
    const payload = {
      status: "timeout",
      leaseId: job.lease,
      ...(job.jobHash ? { jobHash: job.jobHash } : {}),
      engineFamily: engineFamily(),
    };
    Promise.resolve()
      .then(() => {
        if (stopped) return;
        return transport.verdict(payload);
      })
      .then((answer) => {
        if (stopped) return;
        scheduleNextFromAnswer(answer);
      })
      .catch((error) => {
        if (stopped) return;
        // A timeout is not a dropped/failed lease; never call transport.drop.
        log(`timeout failed: ${String(error)}`);
        nextAsk = now() + ASK_AGAIN_ERROR_MS;
      })
      .finally(finishSubmission);
  }

  function onMessage(job, message) {
    if (job.settled || current !== job) return;
    if (!message || typeof message !== "object") return;
    if (message.type === "error") {
      finishJob(job, `worker error: ${message.message ?? ""}`);
      return;
    }
    if (message.type === "timeout") {
      submitTimeout(job, message.message);
      return;
    }
    if (message.type !== "verdict") return;
    submitVerdict(job, message.verdict);
  }

  function onExit(job) {
    if (job.settled || current !== job) return;
    finishJob(job, "the replay ended without a verdict");
  }

  async function maybeAsk() {
    if (stopped || !pollLeases) return;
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

  function handlePushedLease(lease) {
    if (stopped || !lease || !lease.lease || !lease.job) return false;
    if (!state.on || !state.free || !state.server || current) { maybeDropLate(lease); return false; }
    if (!gate.ok(state.frameP95)) { maybeDropLate(lease); return false; }
    startJob(lease, state.server, state.build);
    return true;
  }

  return {
    handlePushedLease,
    setState(next) {
      const merged = { ...state, ...next };
      state = merged;
      if (stopped) return;
      if (state.free !== true && current) {
        const job = current;
        detachJob(job);
        asking = false;
        Promise.resolve()
          .then(() => transport.drop(job.lease))
          .catch((error) => log(`drop failed: ${String(error)}`));
      }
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
