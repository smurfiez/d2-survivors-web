import test from "node:test";
import assert from "node:assert/strict";
import { installDesktopBridge } from "../shim/bridge-desktop.js";
import { installUpdateBridge } from "../shim/bridge-update.js";

test("desktop bridge delegates and forwards progress", async () => {
  const seen = [];
  const target = {};
  const deps = { state: () => ({ reason: null }), pickFolder: async () => ({ ok: true }),
    prepare: async () => true, extract: async (dir, onProgress) => { onProgress({ pct: 50 }); },
    cancel: async () => {}, play: () => seen.push("play"), report() {}, navigate: (p) => seen.push(p) };
  installDesktopBridge(target, deps);
  target.d2desktop.onProgress((p) => seen.push(p.pct));
  await target.d2desktop.extract("/install");
  target.d2desktop.play();
  assert.deepEqual(seen, [50, "play"]);
});

test("desktop bridge exposes exactly the d2desktop methods", () => {
  const target = {};
  installDesktopBridge(target, {});
  assert.deepEqual(Object.keys(target.d2desktop).sort(), [
    "cancel",
    "extract",
    "onProgress",
    "pickFolder",
    "play",
    "prepare",
    "report",
    "state",
  ]);
});

test("desktop bridge delegates every call to deps", async () => {
  const calls = [];
  const target = {};
  const stateValue = {
    reason: null,
    install: null,
    art: true,
    canReturn: false,
    platform: "web",
    version: "20261224.1",
    home: "/",
  };
  const folder = { ok: true, dir: "/d2", kind: "classic", message: null, warning: null };
  const reportResult = { status: 200, error: null };
  const deps = {
    state: () => {
      calls.push(["state"]);
      return stateValue;
    },
    pickFolder: async () => {
      calls.push(["pickFolder"]);
      return folder;
    },
    prepare: async (dir) => {
      calls.push(["prepare", dir]);
      return true;
    },
    extract: async (dir, onProgress) => {
      calls.push(["extract", dir]);
      onProgress({ type: "progress", steps: [{ name: "d2data", state: "running" }] });
      onProgress({ type: "done", seconds: 12 });
    },
    cancel: async () => {
      calls.push(["cancel"]);
    },
    play: () => {
      calls.push(["play"]);
    },
    report: (body) => {
      calls.push(["report", body]);
      return reportResult;
    },
    navigate: (path) => {
      calls.push(["navigate", path]);
    },
  };
  installDesktopBridge(target, deps);

  assert.deepEqual(await target.d2desktop.state(), stateValue);
  assert.deepEqual(await target.d2desktop.pickFolder(), folder);
  assert.equal(await target.d2desktop.prepare("/d2"), true);

  const progress = [];
  target.d2desktop.onProgress((p) => progress.push(p));
  await target.d2desktop.extract("/d2");
  await target.d2desktop.cancel();
  target.d2desktop.play();
  assert.deepEqual(await target.d2desktop.report('{"text":"bug"}'), reportResult);

  assert.deepEqual(progress, [
    { type: "progress", steps: [{ name: "d2data", state: "running" }] },
    { type: "done", seconds: 12 },
  ]);
  assert.deepEqual(calls, [
    ["state"],
    ["pickFolder"],
    ["prepare", "/d2"],
    ["extract", "/d2"],
    ["cancel"],
    ["play"],
    ["report", '{"text":"bug"}'],
  ]);
});

test("desktop bridge tolerates a missing progress listener and rejects async failures", async () => {
  const target = {};
  const deps = {
    state: () => ({ reason: null }),
    pickFolder: async () => null,
    prepare: async () => false,
    extract: async () => {
      throw new Error("extraction stopped");
    },
    cancel: async () => {},
    play() {},
    report() {},
    navigate() {},
  };
  installDesktopBridge(target, deps);
  target.d2desktop.onProgress("not a function");
  await assert.rejects(() => target.d2desktop.extract("/x"), /extraction stopped/);
  assert.equal(await target.d2desktop.pickFolder(), null);
  assert.equal(await target.d2desktop.prepare("/x"), false);
});

test("update bridge exposes exactly the d2update methods", () => {
  const target = { location: { reload() {} } };
  installUpdateBridge(target);
  assert.deepEqual(Object.keys(target.d2update).sort(), [
    "onStatus",
    "restart",
    "setCheck",
    "state",
  ]);
});

test("update bridge reports browser state as up to date", async () => {
  const target = { location: { reload() {} } };
  installUpdateBridge(target);
  const before = Date.now();
  const state = await target.d2update.state();
  const after = Date.now();

  assert.deepEqual(Object.keys(state).sort(), ["active", "check", "ready", "status"]);
  assert.equal(state.active, false);
  assert.equal(state.check, true);
  assert.equal(state.ready, null);
  assert.equal(state.status.kind, "current");
  assert.equal(typeof state.status.at, "number");
  assert.ok(state.status.at >= before && state.status.at <= after);

  // setCheck persists the AUTO UPDATE preference and reflects it in state.
  await target.d2update.setCheck(false);
  const again = await target.d2update.state();
  assert.equal(again.active, false);
  assert.equal(again.check, false);
  assert.equal(again.ready, null);
  assert.equal(again.status.kind, "current");
  assert.ok(again.status.at >= state.status.at);
});

test("update bridge restart reloads and onStatus stores a listener that never fires", async () => {
  let reloads = 0;
  const target = {
    location: {
      reload() {
        reloads += 1;
      },
    },
  };
  installUpdateBridge(target);
  let fired = 0;
  target.d2update.onStatus(() => {
    fired += 1;
  });
  target.d2update.onStatus("ignored");
  await target.d2update.restart();
  await Promise.resolve();
  assert.equal(reloads, 1);
  assert.equal(fired, 0);
});
