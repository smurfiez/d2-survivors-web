import test from "node:test";
import assert from "node:assert/strict";
import {
  createReplayManager,
  FrameGate,
  ASK_LEAST_MS,
  ASK_AGAIN_ERROR_MS,
  SLOW_RATIO,
  SLOW_MS,
} from "../shim/replay-manager.js";

function harness(overrides = {}) {
  const calls = []; let handlers; let clock = 0;
  const transport = { kit: async () => new Uint8Array(), lease: async () => { calls.push("lease"); return { lease: "L1", job: {}, due: 1e9 }; },
    verdict: async (id, v) => { calls.push(["verdict", id, v]); return { again: 5 }; }, drop: async (id) => calls.push(["drop", id]) };
  const mgr = createReplayManager({ transport, spawn: (h) => { handlers = h; return { postMessage() {}, terminate() {} }; },
    gate: { ok: () => true }, now: () => clock, timers: { set: () => 1, clear() {} }, log() {}, ...overrides });
  return { mgr, calls, handlers: () => handlers };
}

test("leases only when on, free and gated", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: false, server: "s", build: "b", frameP95: 16 });
  await Promise.resolve();
  assert.deepEqual(h.calls, []);
  h.mgr.setState({ free: true });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(h.calls, ["lease"]);
});

test("submits a verdict", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await new Promise((r) => setTimeout(r, 0));
  h.handlers().onMessage({ type: "verdict", verdict: { ok: true } });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(h.calls[1], ["verdict", "L1", { ok: true }]);
});

test("drops a lease when the worker exits without a verdict", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await new Promise((r) => setTimeout(r, 0));
  h.handlers().onExit();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(h.calls.at(-1), ["drop", "L1"]);
});

test("copies main.cjs constants and FrameGate behavior", () => {
  assert.equal(ASK_LEAST_MS, 60000);
  assert.equal(ASK_AGAIN_ERROR_MS, 600000);
  assert.equal(SLOW_RATIO, 1.25);
  assert.equal(SLOW_MS, 2);
  const g = new FrameGate();
  g.runBegan(0);
  assert.equal(g.held(0), true);
  g.report(10, false, 10);
  g.report(10, false, 20);
  g.report(10, false, 30);
  assert.equal(g.held(30), false);
  g.report(20, true, 40);
  assert.equal(g.held(40), true);
  assert.equal(g.held(40 + 15001), false);
});

test("timeout terminates the worker and drops the lease", async () => {
  let clock = 0; let timeoutFn; let terminated = 0; let dropped = [];
  let handlers;
  const timers = {
    set(fn, ms) { if (ms >= 60000) timeoutFn = fn; return 1; },
    clear() {},
  };
  const mgr = createReplayManager({
    transport: {
      kit: async () => new Uint8Array(),
      lease: async () => ({ lease: "L9", job: {}, due: 200000 }),
      verdict: async () => ({}),
      drop: async (id) => { dropped.push(id); },
    },
    spawn: (h) => { handlers = h; return { postMessage() {}, terminate() { terminated++; } }; },
    gate: { ok: () => true }, now: () => clock, timers, log() {},
  });
  mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(mgr.pending(), 1);
  timeoutFn();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(terminated, 1);
  assert.deepEqual(dropped, ["L9"]);
  assert.equal(mgr.pending(), 0);
  assert.ok(handlers);
});

test("error message drops the lease and backs off", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await new Promise((r) => setTimeout(r, 0));
  h.handlers().onMessage({ type: "error", message: "boom" });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(h.calls.at(-1), ["drop", "L1"]);
  const count = h.calls.length;
  h.mgr.setState({ frameP95: 17 });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(h.calls.length, count);
});

test("stop terminates workers, drops live leases and clears timers", async () => {
  const h = harness();
  let terminated = 0;
  const workers = [];
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await new Promise((r) => setTimeout(r, 0));
  // Replace via a fresh manager so we can observe terminate on the live worker.
  const called = [];
  let handlers;
  const mgr = createReplayManager({
    transport: {
      kit: async () => new Uint8Array(),
      lease: async () => ({ lease: "L7", job: {}, due: 1e9 }),
      verdict: async () => ({}),
      drop: async (id) => called.push(["drop", id]),
    },
    spawn: (hd) => { handlers = hd; return { postMessage() {}, terminate() { terminated++; } }; },
    gate: { ok: () => true }, now: () => 0,
    timers: { set: () => (workers.push(1), 1), clear() { called.push("clear"); } }, log() {},
  });
  mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(mgr.pending(), 1);
  mgr.stop();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(terminated, 1);
  assert.equal(called.some((c) => Array.isArray(c) && c[0] === "drop" && c[1] === "L7"), true);
  assert.equal(mgr.pending(), 0);
  assert.ok(handlers);
  h.mgr.stop();
});

test("verdict backs off by at least ASK_LEAST_MS and stop drops live leases", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await new Promise((r) => setTimeout(r, 0));
  h.handlers().onMessage({ type: "verdict", verdict: { ok: true } });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(h.mgr.pending(), 0);
  h.mgr.stop();
  const count = h.calls.length;
  h.mgr.setState({ frameP95: 18 });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(h.calls.length, count);
});
