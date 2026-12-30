import test from "node:test";
import assert from "node:assert/strict";
import { initShim } from "../shim/index.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

const enc = new TextEncoder();
const ACTIVE = { build: "build-1", manifestHash: "hash-1", gen: "g-1", at: 123 };

function makeRoot() {
  const state = { files: new Map([["d2/active.json", enc.encode(JSON.stringify(ACTIVE))]]), dirs: new Set(["", "d2"]) };
  return fakeDirHandle(state);
}

class FakeWebSocket {
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; FakeWebSocket.instances.push(this); }
  open() { this.readyState = 1; this.onopen?.(); }
  send(data) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    this.sent.push(bytes);
    const msg = JSON.parse(new TextDecoder().decode(bytes));
    assert.equal(msg.type, "auth");
    queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ v: 1, type: "auth_ok", accountId: "acc1", build: "b", lockId: "l", serverTime: 1 }) }));
  }
  close() { this.readyState = 3; this.onclose?.({ code: 1000, reason: "client_close" }); }
}

function makeTarget(events) {
  return {
    __d2Build: "build-1",
    __d2ApiBase: "https://api.example",
    matchMedia: () => ({ matches: false }),
    location: { search: "", origin: "https://d2s.smurfiez.com", href: "https://d2s.smurfiez.com/play/" },
    document: {},
    navigator: { language: "en-US", languages: ["en-US"] },
    performance: { memory: { usedJSHeapSize: 1 } },
    CustomEvent,
    addEventListener(type, fn) { events.push([type, fn]); },
    removeEventListener() {},
    dispatchEvent(ev) { events.push(["dispatched", ev.type, ev.detail]); return true; },
  };
}

test("a pushed save_restored frame dispatches d2s:save-restored for the game", async () => {
  FakeWebSocket.instances = [];
  const events = [];
  const target = makeTarget(events);
  assert.equal(await initShim({
    root: makeRoot(),
    target,
    backend: { loadAll: async () => ({}), put: async () => {} },
    online: { token: () => "tok" },
    WebSocket: FakeWebSocket,
    replay: { validatorKey: false },
  }), true);
  const ws = target.d2app.wsTransport;
  const connecting = ws.connect();
  const sock = FakeWebSocket.instances.at(-1);
  sock.open();
  await connecting;
  await new Promise((r) => setTimeout(r, 10));

  const msg = { v: 1, type: "save_restored", accountId: "acc1", mode: "softcore", saveRev: 201, reason: "admin_import", save: { version: 26, gold: 947888 } };
  await ws.handleMessage({ data: JSON.stringify(msg) });
  assert.deepEqual(target.__d2sLastPush, msg);
  assert.ok(events.some((e) => e[0] === "dispatched" && e[1] === "d2s:save-restored" && e[2]?.saveRev === 201));
  ws.close();
});
