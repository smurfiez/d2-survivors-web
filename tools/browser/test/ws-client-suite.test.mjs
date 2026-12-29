import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { createWsTransport, decodeFrameBytes, encodeFrame } from "../shim/ws-transport.js";
import { createWsRunClient } from "../shim/ws-run-client.js";
import { WS_GZIP_PREFIX, WS_MAX_DECOMPRESSED_BYTES } from "../shim/ws-game-protocol.js";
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
    await client.finishRun("won", { gold: 12, xp: 3, level: 2, tier: 0, items: [] }, { runId: "r1" });
    assert.equal(sent.find((m) => m.type === "run_finish").tamperSignals.foreignScript, "https://evil.example/x.js");
  } finally { delete globalThis.__d2DiagTamper; }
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
