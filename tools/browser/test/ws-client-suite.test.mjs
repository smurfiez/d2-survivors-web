import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { createWsTransport, decodeFrameBytes, encodeFrame } from "../shim/ws-transport.js";
import { createWsRunClient, detectClientTamper } from "../shim/ws-run-client.js";
import { WS_GZIP_PREFIX, WS_MAX_DECOMPRESSED_BYTES, validateClientEnvelope } from "../shim/ws-game-protocol.js";
import { DATA_FILES, HASHED_FILES, computeClientDataHash, fnv1a64, hashTexts } from "../shim/data-hash.js";
import { initShim } from "../shim/index.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";
class FakeWebSocket {
  static instances = [];
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; FakeWebSocket.instances.push(this); }
  open() { this.readyState = 1; this.onopen?.(); }
  send(data) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    this.sent.push(bytes);
    decodeFrameBytes(bytes).then((msg) => {
      const reply = msg.type === "auth" ? { v: 1, type: "auth_ok", accountId: "acc", build: msg.build, lockId: msg.lockId, serverTime: 1 } : { v: 1, type: "echo", reqId: msg.reqId, got: msg };
      const raw = new TextEncoder().encode(JSON.stringify(reply));
      queueMicrotask(() => this.onmessage?.({ data: raw }));
    }).catch(() => {});
  }
  close(code = 1000, reason = "") { this.readyState = 3; this.onclose?.({ code, reason }); }
}
test("ws transport sends auth first and gzips payloads over 4 KiB", async () => {
  FakeWebSocket.instances = [];
  const pushes = [];
  const ws = createWsTransport({ wsUrl: "ws://test/ws-game", WebSocket: FakeWebSocket, getAuth: () => ({ token: "tok", build: "b", lockId: "l", engineFamily: "browser" }), onPush: (m) => pushes.push(m), schedule: (fn) => { fn(); return 1; }, clearSchedule: () => {} });
  const p = ws.connect(); const sock = FakeWebSocket.instances.at(-1); sock.open(); await p;
  const first = await decodeFrameBytes(sock.sent[0]); assert.equal(first.type, "auth"); assert.equal(first.token, "tok");
  const big = await encodeFrame({ v: 1, type: "epoch_commit", turnsB64: "A".repeat(8000) });
  assert.equal(big[0], WS_GZIP_PREFIX);
  assert.deepEqual(await decodeFrameBytes(big), { v: 1, type: "epoch_commit", turnsB64: "A".repeat(8000) });
  const small = await encodeFrame({ v: 1, type: "pause_end", runId: "r1" });
  assert.notEqual(small[0], WS_GZIP_PREFIX);
  await ws.send({ v: 1, type: "pause_end", runId: "r1" });
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(pushes.length >= 1);
  ws.close();
});
test("decodeFrameBytes rejects zip bombs above 1 MiB", async () => {
  const zip = gzipSync(Buffer.alloc(WS_MAX_DECOMPRESSED_BYTES + 1024, 0x41));
  const framed = new Uint8Array(zip.length + 1); framed[0] = WS_GZIP_PREFIX; framed.set(zip, 1);
  await assert.rejects(() => decodeFrameBytes(framed), /decompressed_too_large/);
});
test("ws run client sends pause start/end and attaches silent tamper signals", async () => {
  const sent = [];
  const transport = {
    async request(msg) { sent.push(msg); return msg.type === "run_start" ? { v: 1, type: "run_start_ack", runId: "r1", seed0: 1, saveRev: 0, epochTicks: 300 } : { v: 1, type: "auth_ok" }; },
    async send(msg) { sent.push(msg); },
  };
  globalThis.__d2DiagTamper = () => ({ raf: "non_native", foreignScript: "https://evil.example/x.js" });
  try {
    const client = createWsRunClient(transport);
    await client.startRun({ mode: "softcore", cls: "amazon", dataHash: "abc", build: "web-build-1" });
    assert.equal(sent.find((m) => m.type === "run_start").build, "web-build-1");
    await client.commitEpoch({ epochIdx: 0, act: 1, tickStart: 0, tickEnd: 300, turns: "AA==", turnsHash: "h" });
    const commit = sent.find((m) => m.type === "epoch_commit");
    assert.equal(commit.tickEnd, 300); assert.equal(commit.tamperSignals.raf, "non_native");
    await client.pauseStart("hidden", "r1"); await client.pauseEnd("r1");
    assert.equal(sent.filter((m) => m.type === "pause_start")[0].reason, "hidden");
    await client.requestOfferSeed({ runId: "r1", seq: 0, tick: 30, turnsHash: "h" });
    assert.equal(sent.find((m) => m.type === "offer_commit").seq, 0);
    const record = { v: 6, runId: "r1" };
    await client.finishRun("won", { gold: 12, xp: 3, level: 2, tier: 0, items: [] }, { runId: "r1", record });
    const finished = sent.find((m) => m.type === "run_finish");
    assert.equal(finished.tamperSignals.foreignScript, "https://evil.example/x.js");
    assert.deepEqual(finished.record, record);
  } finally { delete globalThis.__d2DiagTamper; }
});

test("ws run client defaults claimedSummary level to 0 when no level delta is supplied", async () => {
  const sent = [];
  const transport = {
    async request(msg) { sent.push(msg); return { v: 1, type: "auth_ok" }; },
    async send(msg) { sent.push(msg); },
  };
  const client = createWsRunClient(transport);
  await client.finishRun("quit", {}, { runId: "r2" });
  const finished = sent.find((m) => m.type === "run_finish");
  assert.equal(finished.claimedSummary.level, 0);
});

test("ws run client keeps offer seq on failure and advances only on success", async () => {
  const sent = [];
  let failOffer = true;
  const transport = {
    async request(msg) {
      sent.push(msg);
      if (msg.type === "run_start") return { v: 1, type: "run_start_ack", runId: "r2", seed0: 1, saveRev: 0, epochTicks: 300 };
      if (msg.type === "offer_commit") {
        if (failOffer) { failOffer = false; throw Object.assign(new Error("ws_timeout"), { code: "ws_timeout" }); }
        return { v: 1, type: "offer_seed", runId: msg.runId, seq: msg.seq, seed: 50 + msg.seq };
      }
      return { v: 1, type: "auth_ok" };
    },
    async send(msg) { sent.push(msg); },
  };
  const client = createWsRunClient(transport);
  await client.startRun({ mode: "softcore", cls: "amazon", dataHash: "abc", build: "b" });
  await assert.rejects(() => client.requestOfferSeed({ runId: "r2", seq: 1, tick: 0, turnsHash: "h" }), /ws_timeout/);
  const ok = await client.requestOfferSeed({ runId: "r2", seq: 1, tick: 0, turnsHash: "h" });
  assert.equal(ok.seed, 51);
  const next = await client.requestOfferSeed({ runId: "r2", tick: 0, turnsHash: "h" });
  assert.equal(next.seed, 52);
  assert.deepEqual(sent.filter((m) => m.type === "offer_commit").map((m) => m.seq), [1, 1, 2]);
});
test("replay manager handles pushed leases without HTTP polling", async () => {
  const { createReplayManager } = await import("../shim/replay-manager.js");
  let handlers = null; const posted = []; const calls = []; let clock = 0;
  const mgr = createReplayManager({
    transport: { verdict: async (id, v) => { calls.push(["verdict", id, v]); return {}; }, drop: async (id) => { calls.push(["drop", id]); } },
    spawn: (h) => { handlers = h; return { postMessage: (m) => posted.push(m), terminate() {} }; },
    gate: { ok: () => true }, now: () => clock, timers: { set: () => 1, clear: () => {} }, log: () => {},
  });
  assert.equal(typeof mgr.handlePushedLease, "function");
  mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  mgr.handlePushedLease({ lease: "L9", job: { id: "L9" }, due: 1e9 });
  assert.equal(posted.length, 1); assert.equal(posted[0].type, "run");
  assert.equal(calls.some((c) => c[0] === "lease"), false);
});

test("ws run client sends worker_ready and CAS fields through the transport", async () => {
  const sent = []; const requested = [];
  const transport = {
    async request(msg) {
      requested.push(msg);
      if (msg.type === "run_start") return { v: 1, type: "run_start_ack", runId: "r9", seed0: 1, saveRev: 0, epochTicks: 300 };
      return { v: 1, type: "auth_ok" };
    },
    async send(msg) { sent.push(msg); return "r1"; },
  };
  const client = createWsRunClient(transport);
  await client.workerReady(2, "electrobun");
  assert.equal(sent.at(-1).type, "worker_ready");
  assert.equal(sent.at(-1).engineFamily, "electrobun");
  assert.equal(requested.some((m) => m.type === "worker_ready"), false);
  await client.startRun({ mode: "hardcore", cls: "amazon", dataHash: "d", build: "b", version: 4, hash: "h4", key: "k4" });
  const start = requested.find((m) => m.type === "run_start");
  assert.equal(start.version, 4); assert.equal(start.hash, "h4"); assert.equal(start.key, "k4");
});

test("ws transport sendNow sends a frame synchronously without waiting for a reply", () => {
  FakeWebSocket.instances = [];
  const ws = createWsTransport({ wsUrl: "ws://test/ws-game", WebSocket: FakeWebSocket, getAuth: () => ({ token: "tok", build: "b", lockId: "l", engineFamily: "browser" }), schedule: (fn) => { fn(); return 1; }, clearSchedule: () => {} });
  const p = ws.connect(); const sock = FakeWebSocket.instances.at(-1); sock.open();
  return p.then(() => {
    const before = sock.sent.length;
    assert.equal(ws.sendNow({ type: "run_finish", runId: "r1" }), true);
    assert.equal(sock.sent.length, before + 1);
    ws.close();
  });
});

test("run bridge translates HTTP run calls to the WS protocol and only pauses on visibilitychange", async () => {
  const { createRunBridge } = await import("../shim/ws-run-adapter.js");
  const { TurnWriter } = await import("../shim/ws-turn-codec.js");
  const calls = [];
  const wsRun = {
    async startRun(ask) {
      calls.push(["start", ask]);
      return { type: "run_start_ack", runId: "r1", save: { version: 26, gold: 10, heroes: {}, inventoryByClass: {} }, saveVersion: 26, seed0: 7, pauseBudgetMs: 600000 };
    },
    async requestOfferSeed(m) { calls.push(["offer", m]); return { seed: 99 }; },
    async commitEpoch(m) { calls.push(["epoch", m]); return { type: "epoch_seed", nextSeed: 1, ...(m.actCompleted ? { nextActSeed: 8 } : {}) }; },
    async pauseStart(reason) { calls.push(["pauseStart", reason]); return { paused: true }; },
    async pauseEnd() { calls.push(["pauseEnd"]); return { paused: false }; },
    async finishRun(end, summary, opts) { calls.push(["finish", end, summary, opts]); return { type: "run_queued", saveVersion: 27 }; },
    async sendNow() { return false; },
  };
  let onVisibilityChange = null;
  const fakeDoc = {
    hidden: false,
    addEventListener(type, fn) { if (type === "visibilitychange") onVisibilityChange = fn; },
  };
  const prevDoc = globalThis.document;
  globalThis.document = fakeDoc;
  try {
    const bridge = createRunBridge({ getWsRun: () => wsRun });
    const w = new TurnWriter();
    for (let i = 0; i < 10; i++) w.write({ move: { x: 0, y: 0.5 } });
    const turns = Buffer.from(w.bytes()).toString("base64");
    const start = await bridge.call({ wsRun, method: "POST", path: "/v1/run/softcore/start", body: JSON.stringify({ cls: "amazon", kind: "run", difficulty: "normal", tier: 0, data: "d", version: 26, hash: "h", key: "k" }), build: "b" });
    assert.equal(start.status, 200);
    assert.equal(start.body.run, "r1");
    assert.equal(calls.find((c) => c[0] === "start")[1].version, 26);
    assert.equal(typeof onVisibilityChange, "function");

    // Continue act-advance batch (count: 0, next: true) must NOT start a pause.
    const actAdvance = await bridge.call({ wsRun, method: "POST", path: "/v1/run/softcore/batch", build: "b", body: JSON.stringify({ run: "r1", n: 1, prev: "", ticks: 0, count: 0, act: 1, next: true, turns: "", patch: { base: "h", ops: [] }, hash: "h0", builtOn: 26, sum: 1, log: null, events: [] }) });
    assert.equal(actAdvance.status, 200);
    assert.equal(actAdvance.body.next?.n, 2);
    assert.equal(calls.some((c) => c[0] === "pauseStart"), false);

    const batch = await bridge.call({ wsRun, method: "POST", path: "/v1/run/softcore/batch", build: "b", body: JSON.stringify({ run: "r1", n: 2, prev: "", ticks: 10, count: 10, act: 2, turns, patch: { base: "h0", ops: [] }, hash: "h1", builtOn: 26, sum: 1, log: null, events: [] }) });
    assert.equal(batch.status, 200);
    assert.equal(batch.body.ticks, 10);
    assert.equal(calls.filter((c) => c[0] === "epoch").length, 2);
    assert.equal(calls.filter((c) => c[0] === "epoch").at(-1)[1].tickEnd, 10);

    // Zero-turn idle batch must NOT start a pause either.
    await bridge.call({ wsRun, method: "POST", path: "/v1/run/softcore/batch", build: "b", body: JSON.stringify({ run: "r1", n: 3, prev: "", ticks: 10, count: 0, act: 2, turns: "", patch: { base: "h1", ops: [] }, hash: "h2", builtOn: 26, sum: 1, log: null, events: [] }) });
    assert.equal(calls.some((c) => c[0] === "pauseStart"), false);

    // Real visibilitychange still pauses with "hidden" and resumes on visible or next commit/end.
    fakeDoc.hidden = true;
    onVisibilityChange();
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(calls.filter((c) => c[0] === "pauseStart"), [["pauseStart", "hidden"]]);
    fakeDoc.hidden = false;
    onVisibilityChange();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(calls.filter((c) => c[0] === "pauseEnd").length, 1);

    // If hidden when finish batch arrives, endPause flushes pauseEnd before finishing.
    fakeDoc.hidden = true;
    onVisibilityChange();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(calls.filter((c) => c[0] === "pauseStart").length, 2);
    await bridge.call({ wsRun, method: "POST", path: "/v1/run/softcore/batch", build: "b", body: JSON.stringify({ run: "r1", n: 4, prev: "", ticks: 10, count: 0, act: 2, end: "quit", turns: "", patch: { base: "h1", ops: [] }, hash: "h2", builtOn: 26, sum: 1, log: null, events: [] }) });
    assert.equal(calls.filter((c) => c[0] === "pauseEnd").length, 2);
    assert.equal(calls.some((c) => c[0] === "finish"), true);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

test("Continue-run sequence commits all epochs contiguously with zero pauseStart calls", async () => {
  const { createRunBridge } = await import("../shim/ws-run-adapter.js");
  const { TurnWriter } = await import("../shim/ws-turn-codec.js");
  const calls = [];
  const wsRun = {
    async startRun(ask) {
      calls.push(["start", ask]);
      return { type: "run_start_ack", runId: "r-cont", save: { version: 26, gold: 10, heroes: {}, inventoryByClass: {} }, saveVersion: 26, seed0: 7, pauseBudgetMs: 600000 };
    },
    async requestOfferSeed(m) { calls.push(["offer", m]); return { seed: 99 }; },
    async commitEpoch(m) {
      calls.push(["epoch", m]);
      return { type: "epoch_seed", nextSeed: 1, ...(m.actCompleted ? { nextActSeed: 8 } : {}) };
    },
    async pauseStart(reason) { calls.push(["pauseStart", reason]); return { paused: true }; },
    async pauseEnd() { calls.push(["pauseEnd"]); return { paused: false }; },
    async finishRun(end, summary, opts) { calls.push(["finish", end, summary, opts]); return { type: "run_queued", saveVersion: 27 }; },
    async sendNow() { return false; },
  };
  const encodeTurns = (count) => {
    const w = new TurnWriter();
    for (let i = 0; i < count; i++) w.write({ move: { x: 0.25, y: 0.5 } });
    return Buffer.from(w.bytes()).toString("base64");
  };
  const prevDoc = globalThis.document;
  globalThis.document = { hidden: false, addEventListener() {} };
  try {
    const bridge = createRunBridge({ getWsRun: () => wsRun });
    const start = await bridge.call({
      wsRun,
      method: "POST",
      path: "/v1/run/softcore/start",
      build: "b",
      body: JSON.stringify({ cls: "amazon", kind: "run", difficulty: "normal", tier: 0, data: "d", version: 26, hash: "h", key: "k" }),
    });
    assert.equal(start.status, 200);

    const b0 = await bridge.call({
      wsRun,
      method: "POST",
      path: "/v1/run/softcore/batch",
      build: "b",
      body: JSON.stringify({ run: "r-cont", n: 0, prev: "", ticks: 0, count: 0, act: 1, next: true, turns: "", patch: { base: "h", ops: [] }, hash: "h0", builtOn: 26, sum: 1, log: null, events: [] }),
    });
    assert.equal(b0.status, 200);
    assert.equal(b0.body.next?.n, 2);

    const b1 = await bridge.call({
      wsRun,
      method: "POST",
      path: "/v1/run/softcore/batch",
      build: "b",
      body: JSON.stringify({ run: "r-cont", n: 1, prev: "h0", ticks: 269, count: 269, act: 2, turns: encodeTurns(269), patch: { base: "h0", ops: [] }, hash: "h1", builtOn: 26, sum: 1, log: null, events: [] }),
    });
    assert.equal(b1.status, 200);
    assert.equal(b1.body.ticks, 269);

    const b2 = await bridge.call({
      wsRun,
      method: "POST",
      path: "/v1/run/softcore/batch",
      build: "b",
      body: JSON.stringify({ run: "r-cont", n: 2, prev: "h1", ticks: 569, count: 300, act: 2, turns: encodeTurns(300), patch: { base: "h1", ops: [] }, hash: "h2", builtOn: 26, sum: 1, log: null, events: [] }),
    });
    assert.equal(b2.status, 200);
    assert.equal(b2.body.ticks, 569);

    const record = { v: 6, runId: "r-cont" };
    const b3 = await bridge.call({
      wsRun,
      method: "POST",
      path: "/v1/run/softcore/batch",
      build: "b",
      body: JSON.stringify({ run: "r-cont", n: 3, prev: "h2", ticks: 869, count: 300, act: 2, end: "won", record, turns: encodeTurns(300), patch: { base: "h2", ops: [] }, hash: "h3", builtOn: 26, sum: 1, log: null, events: [] }),
    });
    assert.equal(b3.status, 200);
    assert.equal(b3.body.ticks, 869);
    assert.equal(b3.body.ended?.reason, "won");

    assert.equal(calls.filter((c) => c[0] === "pauseStart").length, 0);
    const epochs = calls.filter((c) => c[0] === "epoch").map((c) => c[1]);
    assert.equal(epochs.length, 4);
    assert.deepEqual(
      epochs.map((e) => ({ epochIdx: e.epochIdx, act: e.act, tickStart: e.tickStart, tickEnd: e.tickEnd })),
      [
        { epochIdx: 0, act: 1, tickStart: 0, tickEnd: 0 },
        { epochIdx: 1, act: 2, tickStart: 0, tickEnd: 269 },
        { epochIdx: 2, act: 2, tickStart: 269, tickEnd: 569 },
        { epochIdx: 3, act: 2, tickStart: 569, tickEnd: 869 },
      ],
    );
    assert.equal(epochs[0].actCompleted, true);
    assert.equal(calls.some((c) => c[0] === "finish" && c[1] === "won"), true);
    const finished = calls.find((c) => c[0] === "finish" && c[1] === "won");
    assert.deepEqual(finished[3].record, record);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

test("detectClientTamper is silent when clean and detects patched globals, __D2ZH, and foreign scripts", () => {
  const cleanEnv = {
    location: { origin: "https://play.d2s.example" },
    WeakMap,
  };
  const cleanDoc = {
    scripts: [
      { src: "" },
      { src: "/assets/game-123.js" },
      { src: "/shim/index.js?v=4" },
      { src: "/setup/setup.js" },
      { src: "/boot.js?v=1" },
      { src: "https://play.d2s.example/assets/extra.js" },
      { src: "https://challenges.cloudflare.com/turnstile/v0/api.js" },
      { src: "https://static.cloudflareinsights.com/beacon.min.js/v123" },
    ],
  };
  assert.equal(detectClientTamper(cleanEnv, cleanDoc), undefined);

  const patchedEnv = {
    requestAnimationFrame: () => 1,
    performance: { now: () => 0 },
  };
  assert.deepEqual(detectClientTamper(patchedEnv, { scripts: [] }), {
    patched: ["requestAnimationFrame", "performance.now"],
  });

  assert.deepEqual(detectClientTamper({ __D2ZH: {} }, { scripts: [] }), {
    d2zh: true,
  });

  const foreignDoc = {
    scripts: [
      { src: "https://play.d2s.example/assets/ok.js" },
      { src: "https://challenges.cloudflare.com/turnstile/v0/api.js" },
      { src: "https://evil.example/cheat.js" },
      { src: "chrome-extension://abcdef/inject.js" },
    ],
  };
  assert.deepEqual(detectClientTamper({ location: { origin: "https://play.d2s.example" } }, foreignDoc), {
    foreignScripts: ["https://evil.example/cheat.js", "chrome-extension://abcdef/inject.js"],
  });

  // Electrobun desktop preload wraps requestAnimationFrame with a 60 Hz keep-alive pump.
  assert.equal(
    detectClientTamper(
      { __d2sKeepAlive: true, __d2sElectrobunReplay: { run: () => {} }, requestAnimationFrame: () => 1 },
      { scripts: [] },
    ),
    undefined,
  );
  assert.equal(
    detectClientTamper(
      { __d2sKeepAlive: true, __d2sElectrobunReplay: () => {}, requestAnimationFrame: () => 1 },
      { scripts: [] },
    ),
    undefined,
  );
  assert.equal(
    detectClientTamper(
      { __d2sKeepAlive: true, __d2sElectrobunSignIn: () => {}, requestAnimationFrame: () => 1 },
      { scripts: [] },
    ),
    undefined,
  );
  assert.deepEqual(
    detectClientTamper(
      {
        __d2sKeepAlive: true,
        __d2sElectrobunReplay: { run: () => {} },
        requestAnimationFrame: () => 1,
        performance: { now: () => 0 },
      },
      { scripts: [] },
    ),
    { patched: ["performance.now"] },
  );
});

test("run bridge flushes zero-turn batches with non-empty patch.ops without ending pause, keeps idle batches as no-ops, and preserves noteSaveVersion", async () => {
  const { createRunBridge } = await import("../shim/ws-run-adapter.js");
  const calls = [];
  const wsRun = {
    async startRun(ask) {
      calls.push(["start", ask]);
      return { type: "run_start_ack", runId: "r-zero-patch", save: { version: 26, gold: 10, heroes: {}, inventoryByClass: {} }, saveVersion: 26, seed0: 7, pauseBudgetMs: 600000 };
    },
    async requestOfferSeed() { return { seed: 99 }; },
    async commitEpoch(m) {
      calls.push(["epoch", m]);
      return { type: "epoch_seed", nextSeed: 1 };
    },
    async pauseStart(reason) { calls.push(["pauseStart", reason]); return { paused: true }; },
    async pauseEnd() { calls.push(["pauseEnd"]); return { paused: false }; },
    async finishRun(end, summary, opts) { calls.push(["finish", end, summary, opts]); return { type: "run_queued", saveVersion: 28 }; },
    async sendNow() { return false; },
  };
  let onVisibilityChange = null;
  const fakeDoc = {
    hidden: false,
    addEventListener(type, fn) { if (type === "visibilitychange") onVisibilityChange = fn; },
  };
  const prevDoc = globalThis.document;
  globalThis.document = fakeDoc;
  try {
    const bridge = createRunBridge({ getWsRun: () => wsRun });
    const start = await bridge.call({
      wsRun,
      method: "POST",
      path: "/v1/run/softcore/start",
      build: "b",
      body: JSON.stringify({ cls: "amazon", kind: "run", difficulty: "normal", tier: 0, data: "d", version: 26, hash: "h", key: "k" }),
    });
    assert.equal(start.status, 200);

    // Pause the run via visibilitychange.
    fakeDoc.hidden = true;
    onVisibilityChange();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(calls.filter((c) => c[0] === "pauseStart").length, 1);

    // Zero-turn idle batch (empty ops) emits no epoch_commit and does not call pauseEnd.
    const idle = await bridge.call({
      wsRun,
      method: "POST",
      path: "/v1/run/softcore/batch",
      build: "b",
      body: JSON.stringify({ run: "r-zero-patch", n: 1, prev: "", ticks: 0, count: 0, act: 1, turns: "", patch: { base: "h", ops: [] }, hash: "h", builtOn: 26, sum: 1, log: null, events: [] }),
    });
    assert.equal(idle.status, 200);
    assert.equal(idle.body.version, 26);
    assert.equal(calls.filter((c) => c[0] === "epoch").length, 0);
    assert.equal(calls.filter((c) => c[0] === "pauseEnd").length, 0);

    // Zero-turn batch with non-empty patch.ops emits a zero-span epoch_commit without calling pauseEnd.
    const patchOps = [{ path: ["inventoryByClass", "amazon"], value: [{ id: "loot1", base: "sword" }] }];
    const withPatch = await bridge.call({
      wsRun,
      method: "POST",
      path: "/v1/run/softcore/batch",
      build: "b",
      body: JSON.stringify({ run: "r-zero-patch", n: 2, prev: "", ticks: 0, count: 0, act: 1, turns: "", patch: { base: "h", ops: patchOps }, hash: "h1", builtOn: 26, sum: 1, log: null, events: [] }),
    });
    assert.equal(withPatch.status, 200);
    assert.equal(calls.filter((c) => c[0] === "pauseEnd").length, 0);
    const epochs = calls.filter((c) => c[0] === "epoch").map((c) => c[1]);
    assert.equal(epochs.length, 1);
    assert.equal(epochs[0].tickStart, 0);
    assert.equal(epochs[0].tickEnd, 0);
    assert.equal(epochs[0].turnsB64, "");
    assert.deepEqual(epochs[0].checkpoints[0].segments.at(-1).patch.ops, patchOps);

    // Advance bridge version via noteSaveVersion (as after POST /v1/save/:mode/actions) and ensure idle batches keep it.
    bridge.noteSaveVersion("softcore", 27);
    bridge.noteSaveVersion("hardcore", 99); // wrong mode ignored
    bridge.noteSaveVersion("softcore", 25); // lower version never regresses
    const afterAction = await bridge.call({
      wsRun,
      method: "POST",
      path: "/v1/run/softcore/batch",
      build: "b",
      body: JSON.stringify({ run: "r-zero-patch", n: 3, prev: "", ticks: 0, count: 0, act: 1, turns: "", patch: { base: "h1", ops: [] }, hash: "h1", builtOn: 27, sum: 1, log: null, events: [] }),
    });
    assert.equal(afterAction.status, 200);
    assert.equal(afterAction.body.version, 27);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

const DATA_FIXTURE = {
  "monster-catalog.json": '{"monsters":[]}',
  "monsters.json": '{"a":1}',
  "missiles.json": "[]",
  "monster-missiles.json": "[]",
  "items.json": '{"items":[]}',
  "itemstats.json": "{}",
  "classes.json": '{"amazon":{"name":"Amazon"}}',
  "hirelings.json": '{"sounds":{"hit":"x.wav"},"types":{"act2hire":{"name":"Desert","sounds":{"hit":"y.wav"}}}}',
  "timings.json": '{"tick":1}',
  "scenery.json": "{}",
  "tristram.json": '{"x":1}',
};
const CLASSIC_FIXTURE_HASH = "b5f64172b8eb7d72";
const WARLOCK_FIXTURE_HASH = "fc249ed92902a4bc";
const ACTIVE_FIXTURE = { build: "build-1", manifestHash: "hash-1", gen: "g-1", at: 123 };

function makeDataRoot(extra = {}, omit = []) {
  const enc = new TextEncoder();
  const state = { files: new Map(), dirs: new Set([""]) };
  state.dirs.add("d2");
  state.dirs.add("d2/g-1");
  state.files.set("d2/active.json", enc.encode(JSON.stringify(ACTIVE_FIXTURE)));
  const files = { ...DATA_FIXTURE, "warlock.json": '{"installed":false}', ...extra };
  for (const [name, text] of Object.entries(files)) {
    if (text === null || omit.includes(name)) continue;
    state.files.set(`d2/g-1/${name}`, enc.encode(text));
  }
  return fakeDirHandle(state);
}

test("protocol validates optional worker_ready dataHash", () => {
  const base = { v: 1, type: "worker_ready", maxConcurrent: 1, engineFamily: "browser" };
  assert.equal(validateClientEnvelope(base).ok, true);
  assert.equal(validateClientEnvelope({ ...base, dataHash: "9d340dac2885685e" }).ok, true);
  assert.equal(validateClientEnvelope({ ...base, dataHash: "a".repeat(64) }).ok, true);
  for (const bad of ["", "a".repeat(65), 123, null, {}, ["a"]]) {
    assert.equal(validateClientEnvelope({ ...base, dataHash: bad }).ok, false, JSON.stringify(bad));
  }
});

test("ws run client sends worker_ready dataHash only when non-empty", async () => {
  const sent = [];
  const transport = {
    async request(msg) { sent.push(msg); return { v: 1, type: "auth_ok" }; },
    async send(msg) { sent.push(msg); },
  };
  const client = createWsRunClient(transport);
  await client.workerReady(1, "browser", CLASSIC_FIXTURE_HASH);
  assert.deepEqual(sent.at(-1), {
    v: 1,
    type: "worker_ready",
    maxConcurrent: 1,
    engineFamily: "browser",
    dataHash: CLASSIC_FIXTURE_HASH,
  });
  for (const empty of [undefined, null, ""]) {
    await client.workerReady(2, "electrobun", empty);
    const msg = sent.at(-1);
    assert.equal(msg.type, "worker_ready");
    assert.equal(msg.engineFamily, "electrobun");
    assert.equal("dataHash" in msg, false);
  }
});

test("client data hash matches replay kit FNV-1a 64 reference values", () => {
  assert.deepEqual([...DATA_FILES].length, 11);
  assert.deepEqual([...HASHED_FILES], [...DATA_FILES, "warlock.json"]);
  assert.equal(fnv1a64(""), "cbf29ce484222325");
  assert.equal(fnv1a64("abc"), "e71fa2190541574b");
  assert.equal(fnv1a64("hello world"), "779a65e7023cd2e7");
  assert.equal(
    hashTexts(HASHED_FILES.map((n) => [n, n === "warlock.json" ? '{"installed":false}' : DATA_FIXTURE[n]])),
    CLASSIC_FIXTURE_HASH,
  );
  assert.equal(
    hashTexts(HASHED_FILES.map((n) => [n, n === "warlock.json" ? '{"installed":true,"rows":["classes"]}' : DATA_FIXTURE[n]])),
    WARLOCK_FIXTURE_HASH,
  );
});

test("computeClientDataHash reads OPFS, handles warlock install, and returns null when data is unreadable", async () => {
  const classic = await computeClientDataHash({
    root: makeDataRoot(),
    active: ACTIVE_FIXTURE,
    target: {},
  });
  assert.equal(classic, CLASSIC_FIXTURE_HASH);

  const missingWarlock = await computeClientDataHash({
    root: makeDataRoot({ "warlock.json": null }),
    active: ACTIVE_FIXTURE,
    target: {},
  });
  assert.equal(missingWarlock, CLASSIC_FIXTURE_HASH);

  const warlock = await computeClientDataHash({
    root: makeDataRoot({ "warlock.json": '{"installed":true,"rows":["classes"]}' }),
    active: ACTIVE_FIXTURE,
    target: {},
  });
  assert.equal(warlock, WARLOCK_FIXTURE_HASH);

  const soundsChanged = await computeClientDataHash({
    root: makeDataRoot({
      "hirelings.json": '{"sounds":{"hit":"other.wav"},"types":{"act2hire":{"name":"Desert","sounds":{"hit":"z.wav"}}}}',
    }),
    active: ACTIVE_FIXTURE,
    target: {},
  });
  assert.equal(soundsChanged, CLASSIC_FIXTURE_HASH);

  const none = await computeClientDataHash({
    root: makeDataRoot({}, [...DATA_FILES]),
    active: ACTIVE_FIXTURE,
    target: {},
  });
  assert.equal(none, null);
  assert.equal(await computeClientDataHash({ root: null, active: ACTIVE_FIXTURE, target: {} }), null);
});

test("computeClientDataHash falls back to /d2 fetches when OPFS has no files", async () => {
  const requested = [];
  const target = {
    async fetch(url) {
      requested.push(url);
      if (url === "/d2/warlock.json") return { ok: false, status: 404, text: async () => "" };
      const name = url.slice("/d2/".length);
      if (!(name in DATA_FIXTURE)) return { ok: false, status: 404, text: async () => "" };
      return { ok: true, status: 200, text: async () => DATA_FIXTURE[name] };
    },
  };
  const hash = await computeClientDataHash({ root: null, active: ACTIVE_FIXTURE, target });
  assert.equal(hash, CLASSIC_FIXTURE_HASH);
  assert.deepEqual(requested, [...DATA_FILES, "warlock.json"].map((n) => `/d2/${n}`));
});

function makeAuthOkSocketClass() {
  class AuthOkWebSocket {
    static instances = [];
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      this.closed = false;
      AuthOkWebSocket.instances.push(this);
      queueMicrotask(() => {
        if (this.closed) return;
        this.readyState = 1;
        this.onopen?.();
      });
    }
    send(data) {
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      this.sent.push(bytes);
      decodeFrameBytes(bytes)
        .then((msg) => {
          if (!msg || msg.type !== "auth") return;
          const reply = new TextEncoder().encode(
            JSON.stringify({
              v: 1,
              type: "auth_ok",
              accountId: "acc",
              build: msg.build,
              lockId: msg.lockId,
              serverTime: 1,
            }),
          );
          queueMicrotask(() => this.onmessage?.({ data: reply }));
        })
        .catch(() => {});
    }
    close(code = 1000, reason = "") {
      this.closed = true;
      this.readyState = 3;
      this.onclose?.({ code, reason });
    }
  }
  return AuthOkWebSocket;
}

async function waitForWorkerReady(socket, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const raw of socket.sent) {
      try {
        const frame = await decodeFrameBytes(raw);
        if (frame?.type === "worker_ready") return frame;
      } catch {
        // Ignore undecodable frames.
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return null;
}

function makeInitTarget() {
  return {
    __d2Build: "build-1",
    __d2ApiBase: "https://api.example",
    matchMedia: () => ({ matches: false }),
    location: { search: "", origin: "http://127.0.0.1:5299", assign() {} },
    document: { fakeDocument: true },
    navigator: { language: "en-US", languages: ["en-US"] },
    performance: { memory: { usedJSHeapSize: 1234 } },
  };
}

test("initShim announces worker_ready with computed dataHash when D2 JSONs are readable", async () => {
  const AuthOkWebSocket = makeAuthOkSocketClass();
  const target = makeInitTarget();
  const ok = await initShim({
    root: makeDataRoot(),
    target,
    backend: { loadAll: async () => ({}), put: async () => {} },
    WebSocket: AuthOkWebSocket,
    replay: { setState() {}, stop() {}, pending() { return 0; } },
  });
  assert.equal(ok, true);
  const socket = AuthOkWebSocket.instances.at(-1);
  const frame = await waitForWorkerReady(socket);
  assert.ok(frame, "worker_ready frame was sent");
  assert.equal(frame.dataHash, CLASSIC_FIXTURE_HASH);
  try { target.d2app?.wsTransport?.close?.(); } catch {}
});

test("initShim still sends worker_ready without dataHash when no D2 files are readable", async () => {
  const AuthOkWebSocket = makeAuthOkSocketClass();
  const target = makeInitTarget();
  const ok = await initShim({
    root: makeDataRoot({}, [...HASHED_FILES]),
    target,
    backend: { loadAll: async () => ({}), put: async () => {} },
    WebSocket: AuthOkWebSocket,
    replay: { setState() {}, stop() {}, pending() { return 0; } },
  });
  assert.equal(ok, true);
  const socket = AuthOkWebSocket.instances.at(-1);
  const frame = await waitForWorkerReady(socket);
  assert.ok(frame, "worker_ready frame was sent");
  assert.equal("dataHash" in frame, false);
  try { target.d2app?.wsTransport?.close?.(); } catch {}
});

test("ws transport wraps ws.send DOMException as transient ws_not_open and drops timed-out requests from retry", async () => {
  const scheduled = [];
  let failSend = false;
  class FlakySocket {
    static instances = [];
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      FlakySocket.instances.push(this);
    }
    open() { this.readyState = 1; this.onopen?.(); }
    send(data) {
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      if (failSend) throw new Error("Failed to execute 'send' on 'WebSocket': Still in CLOSING state.");
      this.sent.push(bytes);
      decodeFrameBytes(bytes).then((msg) => {
        if (msg?.type === "auth") {
          const reply = new TextEncoder().encode(JSON.stringify({ v: 1, type: "auth_ok", accountId: "acc", build: msg.build, lockId: msg.lockId, serverTime: 1 }));
          queueMicrotask(() => this.onmessage?.({ data: reply }));
        }
      }).catch(() => {});
    }
    close(code = 1000, reason = "") { this.readyState = 3; this.onclose?.({ code, reason }); }
  }
  const ws = createWsTransport({
    wsUrl: "ws://test/ws-game",
    WebSocket: FlakySocket,
    getAuth: () => ({ token: "tok", build: "b", lockId: "l", engineFamily: "browser" }),
    schedule: (fn, ms) => { const id = scheduled.length + 1; scheduled.push({ id, fn, ms, cleared: false }); return id; },
    clearSchedule: (id) => { const s = scheduled.find((x) => x.id === id); if (s) s.cleared = true; },
  });
  const p = ws.connect();
  const sock1 = FlakySocket.instances.at(-1);
  sock1.open();
  await p;

  // 1) A >4KiB frame whose ws.send throws a DOMException must reject with code "ws_not_open" and not stay in retry.
  failSend = true;
  await assert.rejects(
    () => ws.request({ v: 1, type: "epoch_commit", runId: "r1", turnsB64: "A".repeat(6000) }),
    (err) => err?.code === "ws_not_open",
  );
  assert.equal(ws.state.retry, 0);
  failSend = false;

  // 2) A request that times out must be removed from retry so reconnecting never replays it invisibly.
  const timedOut = ws.request({ v: 1, type: "pause_start", runId: "r1", reason: "hidden" }, { timeoutMs: 30_000 });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(ws.state.retry, 1);
  const timeoutTimer = scheduled.findLast((s) => !s.cleared && s.ms === 30_000);
  assert.ok(timeoutTimer, "timeout timer scheduled");
  timeoutTimer.fn();
  await assert.rejects(() => timedOut, (err) => err?.code === "ws_timeout");
  assert.equal(ws.state.retry, 0);

  // Reconnect and confirm pause_start is NOT replayed.
  sock1.close(1006, "dropped");
  const reconnectTimer = scheduled.findLast((s) => !s.cleared);
  assert.ok(reconnectTimer);
  reconnectTimer.fn();
  const sock2 = FlakySocket.instances.at(-1);
  assert.notEqual(sock2, sock1);
  sock2.open();
  await new Promise((r) => setTimeout(r, 10));
  const replayed = await Promise.all(sock2.sent.map((b) => decodeFrameBytes(b)));
  assert.equal(replayed.some((m) => m.type === "pause_start"), false);
  ws.close();
});

test("encodeFrame falls back to uncompressed bytes when CompressionStream throws", async () => {
  const prev = globalThis.CompressionStream;
  globalThis.CompressionStream = class BrokenCompressionStream {
    constructor() { throw new Error("gzip broken"); }
  };
  try {
    const msg = { v: 1, type: "epoch_commit", turnsB64: "B".repeat(6000) };
    const encoded = await encodeFrame(msg);
    assert.notEqual(encoded[0], WS_GZIP_PREFIX);
    assert.deepEqual(await decodeFrameBytes(encoded), msg);
  } finally {
    globalThis.CompressionStream = prev;
  }
});

test("ws transport cancels timed-out request awaiting connect and handles sendRaw failure asynchronously on auth_ok replay", async () => {
  const scheduled = [];
  const pushes = [];
  let failReplaySend = false;
  class DelayedConnectSocket {
    static instances = [];
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      DelayedConnectSocket.instances.push(this);
    }
    open() { this.readyState = 1; this.onopen?.(); }
    send(data) {
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      if (failReplaySend) throw new Error("socket closed mid-replay");
      this.sent.push(bytes);
      decodeFrameBytes(bytes).then((msg) => {
        if (msg?.type === "auth") {
          const reply = new TextEncoder().encode(JSON.stringify({ v: 1, type: "auth_ok", accountId: "acc", build: msg.build, lockId: msg.lockId, serverTime: 1 }));
          queueMicrotask(() => this.onmessage?.({ data: reply }));
        }
      }).catch(() => {});
    }
    close(code = 1000, reason = "") { this.readyState = 3; this.onclose?.({ code, reason }); }
  }
  const ws = createWsTransport({
    wsUrl: "ws://test/ws-game",
    WebSocket: DelayedConnectSocket,
    getAuth: () => ({ token: "tok", build: "b", lockId: "l", engineFamily: "browser" }),
    onPush: (m) => pushes.push(m),
    schedule: (fn, ms) => { const id = scheduled.length + 1; scheduled.push({ id, fn, ms, cleared: false }); return id; },
    clearSchedule: (id) => { const s = scheduled.find((x) => x.id === id); if (s) s.cleared = true; },
  });

  // Start request while disconnected (connect stays pending).
  const req = ws.request({ v: 1, type: "pause_start", runId: "r1", reason: "hidden" }, { timeoutMs: 30_000 });
  const sock1 = DelayedConnectSocket.instances.at(-1);
  assert.ok(sock1);
  const timeoutTimer = scheduled.find((s) => !s.cleared && s.ms === 30_000);
  assert.ok(timeoutTimer);
  // Time out BEFORE sock1 opens/authenticates.
  timeoutTimer.fn();
  await assert.rejects(() => req, (err) => err?.code === "ws_timeout");

  // Now sock1 opens and authenticates: the timed-out pause_start must NOT be sent or queued in retry.
  sock1.open();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(ws.state.retry, 0);
  const sentMsgs = await Promise.all(sock1.sent.map((b) => decodeFrameBytes(b)));
  assert.equal(sentMsgs.some((m) => m.type === "pause_start"), false);

  // Queue a live small message in retry, then trigger auth_ok while send() throws synchronously: onPush(auth_ok) must still run.
  const liveReq = ws.request({ v: 1, type: "pause_end", runId: "r1" }, { timeoutMs: 30_000 });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(ws.state.retry, 1);
  const pushesBefore = pushes.length;
  failReplaySend = true;
  await ws.handleMessage({ data: new TextEncoder().encode(JSON.stringify({ v: 1, type: "auth_ok", accountId: "acc", build: "b", lockId: "l", serverTime: 2 })) });
  failReplaySend = false;
  assert.equal(pushes.length, pushesBefore + 1);
  assert.equal(pushes.at(-1).type, "auth_ok");

  ws.close();
  await assert.rejects(() => liveReq, (err) => err?.code === "ws_closed");
});
