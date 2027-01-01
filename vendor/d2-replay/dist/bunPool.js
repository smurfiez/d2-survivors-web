// @bun
// src/runtimes/bunPool.ts
import { cpus } from "os";
function createBunReplayPool(opts = {}) {
  const concurrency = Math.max(1, Math.floor(opts.concurrency ?? Math.max(1, Math.min(4, cpus().length - 1))));
  const maxJobsPerWorker = Math.max(1, Math.floor(opts.maxJobsPerWorker ?? 100));
  const maxHeapMB = Math.max(16, Number(opts.maxHeapMB ?? 512));
  const idleMs = Math.max(0, Number(opts.idleMs ?? 600000));
  const frameGate = opts.frameGate ?? (() => false);
  const queue = [];
  const slots = [];
  const intervals = [];
  const activeIntervals = new Map;
  let nextId = 1;
  let spawns = 0;
  let jobs = 0;
  let kills = 0;
  let closed = false;
  const idleTimers = new Map;
  const waiterTimers = [];
  const now = () => Date.now();
  function recordInterval(start, end) {
    intervals.push({ start, end });
    const cutoff = now() - 60000;
    while (intervals.length && intervals[0].end !== null && intervals[0].end < cutoff)
      intervals.shift();
  }
  function duty60s() {
    const t = now();
    const from = t - 60000;
    let busy = 0;
    for (const iv of intervals) {
      if (iv.end !== null && iv.end <= from)
        continue;
      const s = Math.max(from, iv.start);
      const e = iv.end === null ? t : Math.min(t, iv.end);
      if (e > s)
        busy += e - s;
    }
    return Math.min(1, Math.max(0, busy / (60000 * concurrency)));
  }
  function spawn() {
    const WorkerCtor = globalThis.Worker;
    const workerScript = import.meta.url.endsWith(".js") ? "./bunPoolWorker.js" : "./bunPoolWorker.ts";
    const worker = new WorkerCtor(new URL(workerScript, import.meta.url), { smol: false });
    spawns++;
    const slot = { worker, busy: false, job: null, jobsDone: 0, startedAt: now() };
    worker.onmessage = (ev) => {
      const msg = ev.data;
      if (!slot.job || slot.job.id !== msg.id)
        return;
      const job = slot.job;
      finishJob(slot, job, msg.error !== undefined ? { error: msg.error } : msg.result !== undefined ? { result: msg.result } : { verdict: msg.verdict });
    };
    worker.onerror = (err) => {
      const job = slot.job;
      if (job) {
        finishJob(slot, job, { error: err?.message ?? "worker error" });
        kills++;
        killSlot(slot);
      } else
        killSlot(slot);
    };
    slots.push(slot);
    return slot;
  }
  function killSlot(slot) {
    const i = slots.indexOf(slot);
    if (i >= 0)
      slots.splice(i, 1);
    const idle = idleTimers.get(slot);
    if (idle) {
      clearTimeout(idle);
      idleTimers.delete(slot);
    }
    try {
      slot.worker.terminate();
    } catch {}
  }
  function recycle(slot) {
    kills++;
    const oldJob = slot.job;
    killSlot(slot);
    if (!closed && queue.length) {
      const next = queue.shift();
      const ns = spawn();
      const idle = idleTimers.get(ns);
      if (idle) {
        clearTimeout(idle);
        idleTimers.delete(ns);
      }
      ns.busy = true;
      ns.job = next;
      const iv = { start: now(), end: null };
      recordInterval(iv.start, null);
      const liveIv = intervals[intervals.length - 1] === iv ? iv : intervals.find((x) => x.end === null && x.start === iv.start) ?? iv;
      activeIntervals.set(next, liveIv);
      next.timer = setTimeout(() => {
        if (ns.job !== next)
          return;
        kills++;
        try {
          ns.worker.terminate();
        } catch {}
        const idx = slots.indexOf(ns);
        if (idx >= 0)
          slots.splice(idx, 1);
        if (next.timer)
          clearTimeout(next.timer);
        liveIv.end = now();
        activeIntervals.delete(next);
        jobs++;
        ns.busy = false;
        ns.job = null;
        next.resolve({ error: "timeout" });
        if (!closed)
          pump();
      }, next.timeoutMs);
      ns.worker.postMessage({ ...toMessage(next), d2Dir: opts.d2Dir, publicDir: opts.publicDir });
    } else if (!closed)
      scheduleIdle();
  }
  function scheduleIdle() {
    if (closed || !slots.length)
      return;
    const slot = slots.find((s) => !s.busy);
    if (!slot)
      return;
    const old = idleTimers.get(slot);
    if (old)
      clearTimeout(old);
    const timer = setTimeout(() => {
      if (!slot.busy) {
        kills++;
        killSlot(slot);
      }
    }, idleMs);
    timer.unref?.();
    idleTimers.set(slot, timer);
  }
  function toMessage(job) {
    return { id: job.id, type: job.type, job: job.job, idleTicks: job.idleTicks };
  }
  function finishJob(slot, job, value) {
    if (job.timer)
      clearTimeout(job.timer);
    const iv = activeIntervals.get(job);
    if (iv) {
      iv.end = now();
      activeIntervals.delete(job);
    }
    slot.busy = false;
    slot.job = null;
    slot.jobsDone++;
    jobs++;
    const out = { ...value };
    job.resolve(out);
    if (slot.jobsDone >= maxJobsPerWorker)
      return recycle(slot);
    scheduleIdle();
    pump();
  }
  const waiterInterval = setInterval(() => {
    if (closed)
      return;
    if (!frameGate())
      pump();
  }, 25);
  waiterInterval.unref?.();
  function pump() {
    if (closed || frameGate())
      return;
    while (queue.length) {
      let slot = slots.find((s) => !s.busy);
      if (!slot) {
        if (slots.length >= concurrency)
          return;
        slot = spawn();
      }
      const job = queue.shift();
      if (!slot.startedAt || slot.startedAt <= 0)
        slot.startedAt = now();
      const idle = idleTimers.get(slot);
      if (idle) {
        clearTimeout(idle);
        idleTimers.delete(slot);
      }
      slot.busy = true;
      slot.job = job;
      const iv = { start: now(), end: null };
      activeIntervals.set(job, iv);
      recordInterval(iv.start, null);
      const liveIv = intervals[intervals.length - 1] === iv ? iv : intervals.find((x) => x.end === null && x.start === iv.start) ?? iv;
      activeIntervals.set(job, liveIv);
      job.timer = setTimeout(() => {
        if (slot.job !== job)
          return;
        kills++;
        try {
          slot.worker.terminate();
        } catch {}
        const idx = slots.indexOf(slot);
        if (idx >= 0)
          slots.splice(idx, 1);
        if (job.timer)
          clearTimeout(job.timer);
        liveIv.end = now();
        activeIntervals.delete(job);
        jobs++;
        slot.busy = false;
        slot.job = null;
        job.resolve({ error: "timeout" });
        if (!closed)
          pump();
      }, job.timeoutMs);
      slot.worker.postMessage({ ...toMessage(job), d2Dir: opts.d2Dir, publicDir: opts.publicDir });
    }
  }
  function enqueue(job, type, idleTicks, timeoutMs) {
    if (closed)
      return Promise.resolve({ error: "pool_closed" });
    return new Promise((resolve) => {
      queue.push({ id: nextId++, job, type, idleTicks, timeoutMs, resolve, timer: null });
      pump();
    });
  }
  function stats() {
    return {
      spawns,
      jobs,
      alive: slots.length,
      active: slots.filter((s) => s.busy).length,
      duty60s: duty60s(),
      heapMB: Math.min(maxHeapMB, Math.round(process.memoryUsage().rss / 1024 / 1024)),
      kills
    };
  }
  async function shutdown() {
    closed = true;
    clearInterval(waiterInterval);
    for (const t of waiterTimers)
      clearTimeout(t);
    for (const t of idleTimers.values())
      clearTimeout(t);
    idleTimers.clear();
    for (const job of queue.splice(0))
      job.resolve({ error: "pool_shutdown" });
    for (const slot of [...slots]) {
      if (slot.job) {
        const job = slot.job;
        if (job.timer)
          clearTimeout(job.timer);
        const iv = activeIntervals.get(job);
        if (iv)
          iv.end = now();
        job.resolve({ error: "pool_shutdown" });
      }
      killSlot(slot);
    }
  }
  return {
    run: (job, o = {}) => enqueue(job, "run", undefined, o.timeoutMs ?? job.timeout ?? 600000),
    runIdleTail: (job, idleTicks, o = {}) => enqueue(job, "idleTail", idleTicks, o.timeoutMs ?? 600000).then((r) => r.result ?? r),
    stats,
    shutdown
  };
}
export {
  createBunReplayPool
};
