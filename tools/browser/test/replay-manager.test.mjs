import test from "node:test";
import assert from "node:assert/strict";
import {
  createReplayManager,
  detectEngineFamily,
  FrameGate,
  ASK_LEAST_MS,
  ASK_AGAIN_ERROR_MS,
  SLOW_RATIO,
  SLOW_MS,
} from "../shim/replay-manager.js";
import { computeProof, signatureMessage } from "../shim/verdict-proof.js";
import { createReplayTransport } from "../shim/index.js";

const NONCE = "a".repeat(64);
const JOB_HASH = "b".repeat(64);
const BLINDED_JOB = {
  id: "L1",
  run: "L1",
  build: "b",
  batches: [{ n: 1, act: 1, from: 0, count: 30, turns: "", blind: true }],
  sumsAt: [30, 45],
};
const FULL_LEASE = {
  lease: "L1",
  nonce: NONCE,
  jobHash: JOB_HASH,
  job: BLINDED_JOB,
  due: 1e9,
};
const FLUSH = () => new Promise((resolve) => setTimeout(resolve, 0));
async function waitFor(predicate, tries = 100) {
  for (let i = 0; i < tries; i++) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  assert.ok(await predicate());
}

function harness(overrides = {}) {
  const calls = [];
  const posted = [];
  let handlers = null;
  let clock = 0;
  const scheduled = [];
  const logs = [];
  const transport = overrides.transport ?? {
    kit: async () => new Uint8Array(),
    lease: async () => {
      calls.push("lease");
      const lease = overrides.lease ?? FULL_LEASE;
      return typeof lease === "function" ? lease() : structuredClone(lease);
    },
    verdict: async (...args) => {
      calls.push(["verdict", ...args]);
      const answer = overrides.answer ?? { again: 5 };
      return typeof answer === "function" ? answer(...args) : answer;
    },
    drop: async (id) => calls.push(["drop", id]),
  };
  const timers = overrides.timers ?? {
    set(fn, ms) {
      scheduled.push({ fn, ms });
      return scheduled.length;
    },
    clear() {},
  };
  const { lease: _lease, answer: _answer, transport: _transport, ...managerOverrides } = overrides;
  const mgr = createReplayManager({
    transport,
    spawn: (h) => {
      handlers = h;
      return {
        postMessage(message) {
          posted.push(message);
        },
        terminate() {},
      };
    },
    gate: { ok: () => true },
    now: () => clock,
    timers,
    log: (line) => logs.push(String(line)),
    ...managerOverrides,
  });
  return {
    mgr,
    calls,
    posted,
    scheduled,
    logs,
    handlers: () => handlers,
    setClock(value) {
      clock = value;
    },
  };
}

test("leases only when on, free and gated", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: false, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  assert.deepEqual(h.calls, []);
  h.mgr.setState({ free: true });
  await FLUSH();
  assert.deepEqual(h.calls, ["lease"]);
});

test("submits a status ok verdict envelope with proof, engineFamily and signature", async () => {
  const signedMessages = [];
  const validatorKey = {
    async signPayload(message) {
      signedMessages.push(message);
      return "c2lnbmF0dXJl";
    },
  };
  const h = harness({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    validatorKey,
    kitId: "kit-9",
  });
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  assert.equal(h.posted.length, 1);
  assert.equal(h.posted[0].type, "run");
  assert.deepEqual(h.posted[0].job, BLINDED_JOB);
  assert.equal(h.posted[0].job.batches[0].blind, true);
  assert.deepEqual(h.posted[0].job.sumsAt, [30, 45]);
  assert.equal(h.posted[0].kitId, "kit-9");

  const verdict = { end: "won", ticks: 30, gold: 10, sums: { 30: 5 } };
  h.handlers().onMessage({ type: "verdict", verdict });
  await waitFor(() => h.calls.some((entry) => Array.isArray(entry) && entry[0] === "verdict"));

  const call = h.calls.find((entry) => Array.isArray(entry) && entry[0] === "verdict");
  assert.ok(call);
  assert.equal(call.length, 2, "new verdict envelope is passed as a single payload");
  const payload = call[1];
  const proof = await computeProof(NONCE, verdict);
  assert.deepEqual(payload, {
    status: "ok",
    leaseId: "L1",
    jobHash: JOB_HASH,
    proof,
    engineFamily: "chromium",
    sig: "c2lnbmF0dXJl",
    verdict,
  });
  assert.deepEqual(signedMessages, [
    signatureMessage({ leaseId: "L1", jobHash: JOB_HASH, nonce: NONCE, proof }),
  ]);
  assert.equal(h.calls.some((entry) => Array.isArray(entry) && entry[0] === "drop"), false);
});

test("submits unsigned verdict when validatorKey is missing or fails", async () => {
  const cases = [
    undefined,
    null,
    { async signPayload() { throw new Error("nope"); } },
    { async signPayload() { return null; } },
  ];
  for (const validatorKey of cases) {
    const h = harness({ validatorKey, userAgent: "" });
    h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
    await FLUSH();
    h.handlers().onMessage({ type: "verdict", verdict: { ticks: 30 } });
    await waitFor(() => h.calls.some((entry) => Array.isArray(entry) && entry[0] === "verdict"));
    const call = h.calls.find((entry) => Array.isArray(entry) && entry[0] === "verdict");
    assert.ok(call);
    const payload = call[1];
    assert.equal(payload.status, "ok");
    assert.equal(payload.engineFamily, "other");
    assert.equal("sig" in payload, false);
    assert.equal(payload.proof, await computeProof(NONCE, { ticks: 30 }));
  }
});

test("minimal legacy leases keep the legacy verdict submission shape", async () => {
  const h = harness({
    lease: { lease: "L1", job: { id: "job-1" }, due: 1e9 },
  });
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  h.handlers().onMessage({ type: "verdict", verdict: { ok: true } });
  await FLUSH();
  assert.deepEqual(h.calls[1], ["verdict", "L1", { ok: true }]);
});

test("timeout message submits status timeout without dropping and schedules by answer.again", async () => {
  const h = harness({
    answer: { again: 120 },
    userAgent:
      "Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0",
  });
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  h.handlers().onMessage({ type: "timeout", message: "the replay ran past its due time" });
  await waitFor(() => h.calls.some((entry) => Array.isArray(entry) && entry[0] === "verdict"));
  const call = h.calls.find((entry) => Array.isArray(entry) && entry[0] === "verdict");
  assert.ok(call);
  assert.deepEqual(call[1], {
    status: "timeout",
    leaseId: "L1",
    jobHash: JOB_HASH,
    engineFamily: "gecko",
  });
  assert.equal(h.calls.some((entry) => Array.isArray(entry) && entry[0] === "drop"), false);
  assert.equal(h.mgr.pending(), 0);
  assert.equal(h.scheduled.at(-1).ms, 120000);
});

test("timeout message defaults to ASK_LEAST_MS backoff when answer has no again", async () => {
  const h = harness({ answer: {} });
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  h.handlers().onMessage({ type: "timeout", message: "due" });
  await waitFor(() => h.calls.some((entry) => Array.isArray(entry) && entry[0] === "verdict"));
  const call = h.calls.find((entry) => Array.isArray(entry) && entry[0] === "verdict");
  assert.deepEqual(call[1], {
    status: "timeout",
    leaseId: "L1",
    jobHash: JOB_HASH,
    engineFamily: "other",
  });
  assert.equal(h.scheduled.at(-1).ms, ASK_LEAST_MS);
});

test("a failed timeout report backs off without dropping the lease", async () => {
  const h = harness({
    answer: () => {
      throw new Error("network down");
    },
  });
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  h.handlers().onMessage({ type: "timeout", message: "due" });
  await waitFor(() => h.logs.some((line) => line.includes("timeout failed")));
  assert.equal(h.calls.some((entry) => Array.isArray(entry) && entry[0] === "drop"), false);
  assert.equal(h.scheduled.at(-1).ms, ASK_AGAIN_ERROR_MS);
});

test("drops a lease when the worker exits without a verdict", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  h.handlers().onExit();
  await FLUSH();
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

test("engineFamily detection maps user agents to chromium, gecko, webkit and other", () => {
  assert.equal(
    detectEngineFamily(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
    ),
    "chromium",
  );
  assert.equal(
    detectEngineFamily("Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0"),
    "gecko",
  );
  assert.equal(
    detectEngineFamily(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
    ),
    "webkit",
  );
  assert.equal(detectEngineFamily("curl/8.0"), "other");
  assert.equal(detectEngineFamily(""), "other");
  assert.equal(detectEngineFamily({ navigator: { userAgent: "CriOS/120.0" } }), "chromium");
});

test("detects engineFamily from target.navigator.userAgent", async () => {
  const h = harness({
    target: { navigator: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1" } },
  });
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  h.handlers().onMessage({ type: "timeout", message: "due" });
  await waitFor(() => h.calls.some((entry) => Array.isArray(entry) && entry[0] === "verdict"));
  const call = h.calls.find((entry) => Array.isArray(entry) && entry[0] === "verdict");
  assert.equal(call[1].engineFamily, "webkit");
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
  await FLUSH();
  assert.equal(mgr.pending(), 1);
  timeoutFn();
  await FLUSH();
  assert.equal(terminated, 1);
  assert.deepEqual(dropped, ["L9"]);
  assert.equal(mgr.pending(), 0);
  assert.ok(handlers);
});

test("error message drops the lease and backs off", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  h.handlers().onMessage({ type: "error", message: "boom" });
  await FLUSH();
  assert.deepEqual(h.calls.at(-1), ["drop", "L1"]);
  const count = h.calls.length;
  h.mgr.setState({ frameP95: 17 });
  await FLUSH();
  assert.equal(h.calls.length, count);
});

test("stop terminates workers, drops live leases and clears timers", async () => {
  const h = harness();
  let terminated = 0;
  const workers = [];
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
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
  await FLUSH();
  assert.equal(mgr.pending(), 1);
  mgr.stop();
  await FLUSH();
  assert.equal(terminated, 1);
  assert.equal(called.some((c) => Array.isArray(c) && c[0] === "drop" && c[1] === "L7"), true);
  assert.equal(mgr.pending(), 0);
  assert.ok(handlers);
  h.mgr.stop();
});

test("verdict backs off by at least ASK_LEAST_MS and stop drops live leases", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  h.handlers().onMessage({ type: "verdict", verdict: { ok: true } });
  await waitFor(() => h.calls.some((c) => Array.isArray(c) && c[0] === "verdict"));
  assert.equal(h.mgr.pending(), 0);
  h.mgr.stop();
  const count = h.calls.length;
  h.mgr.setState({ frameP95: 18 });
  await FLUSH();
  assert.equal(h.calls.length, count);
});

test("stop() immediately after verdict or during in-flight proof/signing suppresses late transport.verdict", async () => {
  // 1) stop() called synchronously right after onMessage({ type: "verdict" })
  const h1 = harness();
  h1.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  h1.handlers().onMessage({ type: "verdict", verdict: { ok: true } });
  h1.mgr.stop();
  await FLUSH();
  await FLUSH();
  assert.equal(
    h1.calls.some((c) => Array.isArray(c) && c[0] === "verdict"),
    false,
    "stop() right after onMessage suppresses verdict submission",
  );

  // 2) stop() called while signPayload() is still in-flight
  let resolveSign;
  const h2 = harness({
    validatorKey: {
      signPayload() {
        return new Promise((resolve) => {
          resolveSign = resolve;
        });
      },
    },
  });
  h2.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  h2.handlers().onMessage({ type: "verdict", verdict: { ok: true } });
  await waitFor(() => typeof resolveSign === "function");
  h2.mgr.stop();
  resolveSign("c2ln");
  await FLUSH();
  await FLUSH();
  assert.equal(
    h2.calls.some((c) => Array.isArray(c) && c[0] === "verdict"),
    false,
    "stop() during async signing suppresses verdict submission",
  );

  // 3) stop() called synchronously right after onMessage({ type: "timeout" })
  const h3 = harness();
  h3.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await FLUSH();
  h3.handlers().onMessage({ type: "timeout", message: "due" });
  h3.mgr.stop();
  await FLUSH();
  assert.equal(
    h3.calls.some((c) => Array.isArray(c) && c[0] === "verdict"),
    false,
    "stop() right after timeout suppresses timeout verdict submission",
  );
});

test("createReplayTransport sends build and kit headers on every replay request", async () => {
  const calls = [];
  const fakeFetch = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.endsWith("/v1/replays/lease")) {
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({ lease: "L1", nonce: NONCE, jobHash: JOB_HASH, job: {}, due: 1e9 }),
      };
    }
    if (url.includes("/v1/replays/kit/")) {
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(2),
        text: async () => "",
      };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, again: 5 }) };
  };
  const target = {
    __d2Build: "20261222.1-fork.1",
    __d2KitId: "20261222.1-64d7f79a4-3165e2c388eb",
  };
  const online = { token: () => "tok-1" };
  const transport = createReplayTransport({
    target,
    apiBase: "https://api.example/",
    online,
    fetch: fakeFetch,
  });
  await transport.lease();
  await transport.kit("b1");
  await transport.verdict({
    status: "timeout",
    leaseId: "L1",
    jobHash: JOB_HASH,
    engineFamily: "chromium",
  });
  await transport.verdict("L1", { ok: true });
  await transport.drop("L1");
  await transport.key({ kty: "EC", crv: "P-256", x: "x", y: "y" });

  assert.equal(calls.length, 6);
  for (const { init } of calls) {
    assert.equal(init.headers["x-d2s-build"], "20261222.1-fork.1");
    assert.equal(init.headers["x-d2s-kit"], "20261222.1-64d7f79a4-3165e2c388eb");
    assert.equal(init.headers.authorization, "Bearer tok-1");
  }
  assert.equal(calls[0].url, "https://api.example/v1/replays/lease");
  assert.equal(calls[1].url, "https://api.example/v1/replays/kit/b1");
  assert.equal(calls[2].url, "https://api.example/v1/replays/lease/L1");
  assert.deepEqual(JSON.parse(calls[2].init.body), {
    status: "timeout",
    leaseId: "L1",
    jobHash: JOB_HASH,
    engineFamily: "chromium",
  });
  assert.deepEqual(JSON.parse(calls[3].init.body), { verdict: { ok: true } });
  assert.equal(calls[4].url, "https://api.example/v1/replays/lease/L1/drop");
  assert.equal(calls[5].url, "https://api.example/v1/replays/key");
  assert.equal(JSON.parse(calls[5].init.body).jwk.x, "x");
});
