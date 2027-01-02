import test from "node:test";
import assert from "node:assert/strict";
import { createMirror } from "../shim/storage.js";
import { installAppBridge, isCoarseOnlyPointer, isHandheldTarget } from "../shim/bridge-app.js";

const fakeTarget = () => ({
  closeCalled: false,
  close() {
    this.closeCalled = true;
  },
  location: {
    assigned: null,
    assign(p) {
      this.assigned = p;
    },
  },
});

const fakeDeps = (mirror, overrides = {}) => ({
  mirror,
  locale: () => "en-US",
  fullscreen: { is: () => false, set() {}, on() {} },
  online: {
    request: async () => ({ status: 200, body: "{}" }),
    signIn: async () => ({ status: 200, body: "{}" }),
    cancel() {},
  },
  replays() {},
  facts: () => ({ platform: "web" }),
  report() {},
  ...overrides,
});

function makeMirror(initial = {}) {
  const puts = [];
  const backend = {
    puts,
    loadAll: async () => initial,
    put: async (k, v) => {
      puts.push([k, v]);
    },
  };
  const pending = [];
  const timers = {
    set(fn, ms) {
      pending.push({ fn, ms, cleared: false });
      return pending.length;
    },
    clear(id) {
      if (pending[id - 1]) pending[id - 1].cleared = true;
    },
  };
  return { mirror: createMirror(backend, timers), backend, pending, timers };
}

test("A Windows touchscreen desktop is never handheld even when its pointer reads coarse-only", () => {
  const mm = (coarse) => (query) => ({ matches: query === "(pointer: coarse)" ? coarse : false });
  const windows = {
    navigator: {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
      platform: "Win32",
      maxTouchPoints: 10,
    },
    matchMedia: mm(true),
  };
  assert.equal(isCoarseOnlyPointer(windows), false);
  assert.equal(isHandheldTarget(windows), false);
  const phone = {
    navigator: { userAgent: "Mozilla/5.0 (Linux; Android 15) Mobile", maxTouchPoints: 5 },
    matchMedia: mm(true),
  };
  assert.equal(isCoarseOnlyPointer(phone), true);
  assert.equal(isHandheldTarget(phone), true);
});

test("persist is answered synchronously from the mirror", async () => {
  const backend = { loadAll: async () => ({}), put: async () => {} };
  const mirror = createMirror(backend);
  await mirror.load();
  const target = fakeTarget();
  installAppBridge(target, fakeDeps(mirror));
  target.d2app.persist(true, "SAVE");
  assert.equal(target.d2app.saveCopy(), "SAVE");
  target.d2app.keepGraves("g");
  assert.equal(target.d2app.graves(), "g");
  assert.equal(target.d2app.systemLocale(), "en-US");
  target.d2app.reextract();
  assert.equal(target.location.assigned, "/setup");
});

test("exposes exactly the d2app methods", () => {
  const { mirror } = makeMirror();
  const target = fakeTarget();
  installAppBridge(target, fakeDeps(mirror));
  assert.deepEqual(Object.keys(target.d2app).sort(), [
    "facts",
    "font",
    "fontFailed",
    "fullScreen",
    "graves",
    "keepGraves",
    "onFullScreen",
    "online",
    "onlineSignIn",
    "onlineSignInCancel",
    "persist",
    "quit",
    "reextract",
    "replays",
    "report",
    "saveCopies",
    "saveCopy",
    "setFullScreen",
    "systemLocale",
  ]);
});

test("save copies keep last first and survive from the mirror", async () => {
  const { mirror, backend } = makeMirror({ saveCopy: "OLD", save: "OLD" });
  await mirror.load();
  const target = fakeTarget();
  installAppBridge(target, fakeDeps(mirror));

  assert.equal(target.d2app.saveCopy(), "OLD");
  target.d2app.persist(false, "ONE");
  assert.equal(target.d2app.saveCopy(), "ONE");
  assert.deepEqual(target.d2app.saveCopies(), ["ONE", "OLD"]);
  target.d2app.persist(true, "TWO");
  await mirror.flush();
  assert.equal(target.d2app.saveCopy(), "TWO");
  assert.deepEqual(target.d2app.saveCopies(), ["TWO", "ONE"]);
  assert.deepEqual(backend.puts.at(-1), ["saveCopies", JSON.stringify(["TWO", "ONE"])]);

  // Undefined text flushes the held save without replacing it.
  const putsBefore = backend.puts.length;
  target.d2app.persist(true, undefined);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(target.d2app.saveCopy(), "TWO");
  assert.ok(backend.puts.length >= putsBefore);
});

test("saveCopy/graves/systemLocale return null when the mirror is empty", () => {
  const { mirror } = makeMirror();
  const target = fakeTarget();
  installAppBridge(target, fakeDeps(mirror, { locale: () => "" }));
  assert.equal(target.d2app.saveCopy(), null);
  assert.deepEqual(target.d2app.saveCopies(), []);
  assert.equal(target.d2app.graves(), null);
  assert.equal(target.d2app.systemLocale(), null);
  assert.equal(target.d2app.keepGraves(42), false);
  assert.equal(target.d2app.keepGraves(""), true);
  assert.equal(target.d2app.graves(), "");
});

test("saveCopies reads the mirror key and tolerates bad JSON", async () => {
  const { mirror } = makeMirror();
  await mirror.load();
  const target = fakeTarget();
  installAppBridge(target, fakeDeps(mirror));
  mirror.set("saveCopies", JSON.stringify(["A", "B"]));
  assert.deepEqual(target.d2app.saveCopies(), ["A", "B"]);
  assert.equal(target.d2app.saveCopy(), "A");
  mirror.set("saveCopies", "not json");
  assert.deepEqual(target.d2app.saveCopies(), []);
});

test("font, fontFailed and fullscreen delegate", async () => {
  const { mirror } = makeMirror({ font: "font-data" });
  await mirror.load();
  const calls = [];
  let listener = null;
  const deps = fakeDeps(mirror, {
    fullscreen: {
      is: () => true,
      set(on) {
        calls.push(["set", on]);
      },
      on(fn) {
        calls.push(["on"]);
        listener = fn;
      },
    },
  });
  const target = fakeTarget();
  installAppBridge(target, deps);

  assert.equal(await target.d2app.font(), "font-data");
  target.d2app.fontFailed();
  assert.equal(await target.d2app.font(), "font-data");

  assert.equal(await target.d2app.fullScreen(), true);
  await target.d2app.setFullScreen(true);
  await target.d2app.setFullScreen("yes");
  const seen = [];
  target.d2app.onFullScreen((on) => seen.push(on));
  listener(true);
  listener(1);
  listener(0);
  assert.deepEqual(calls, [
    ["set", true],
    ["set", false],
    ["on"],
  ]);
  assert.deepEqual(seen, [true, false, false]);
});

test("font is null when none is kept", async () => {
  const { mirror } = makeMirror();
  const target = fakeTarget();
  installAppBridge(target, fakeDeps(mirror));
  assert.equal(await target.d2app.font(), null);
});

test("online and sign-in delegate to deps", async () => {
  const { mirror } = makeMirror();
  const log = [];
  const requestResult = { status: 200, body: '{"ok":true}' };
  const signInResult = { status: 200, body: '{"signedIn":true}' };
  const deps = fakeDeps(mirror, {
    online: {
      async request(...args) {
        log.push(["request", ...args]);
        return requestResult;
      },
      async signIn(...args) {
        log.push(["signIn", ...args]);
        return signInResult;
      },
      cancel() {
        log.push(["cancel"]);
      },
    },
  });
  const target = fakeTarget();
  installAppBridge(target, deps);

  const got = await target.d2app.online(
    "https://play.example.com",
    "20261224.1",
    "POST",
    "/v1/me",
    '{"a":1}',
  );
  assert.equal(got, requestResult);
  const signed = await target.d2app.onlineSignIn(
    "https://play.example.com",
    "20261224.1",
    "google",
    "en",
  );
  assert.equal(signed, signInResult);
  await target.d2app.onlineSignInCancel();

  assert.deepEqual(log, [
    ["request", "https://play.example.com", "20261224.1", "POST", "/v1/me", '{"a":1}'],
    ["signIn", "https://play.example.com", "20261224.1", "google", "en"],
    ["cancel"],
  ]);
});

test("replays normalizes state like main.cjs", () => {
  const { mirror } = makeMirror();
  const seen = [];
  const target = fakeTarget();
  installAppBridge(target, fakeDeps(mirror, { replays: (state) => seen.push(state) }));

  target.d2app.replays(null);
  target.d2app.replays("nope");
  assert.deepEqual(seen, []);
  target.d2app.replays({ on: true, free: 1, server: 5, build: "b", frameP95: Infinity });
  target.d2app.replays({ on: true, free: true, server: "s", build: "b", frameP95: 16.5 });
  target.d2app.replays({ on: false, free: true, server: "s", build: "b", frameP95: 12 });
  assert.deepEqual(seen, [
    { on: true, free: false, server: null, build: "b", frameP95: null },
    { on: true, free: true, server: "s", build: "b", frameP95: 16.5 },
    { on: true, free: true, server: "s", build: "b", frameP95: 12 },
  ]);
});

test("quit closes the window", () => {
  const { mirror } = makeMirror();
  const target = fakeTarget();
  installAppBridge(target, fakeDeps(mirror));
  target.d2app.quit();
  assert.equal(target.closeCalled, true);
});

test("facts returns deps.facts()", async () => {
  const { mirror } = makeMirror();
  const facts = { platform: "web", asar: "?", data: null };
  const target = fakeTarget();
  installAppBridge(target, fakeDeps(mirror, { facts: () => facts }));
  assert.deepEqual(await target.d2app.facts(), facts);
});

test("report logs through deps and returns the main.cjs shape", async () => {
  const { mirror } = makeMirror();
  const sent = [];
  const target = fakeTarget();
  installAppBridge(target, fakeDeps(mirror, { report: (body) => sent.push(body) }));

  const ok = await target.d2app.report('{"text":"bug"}');
  assert.deepEqual(ok, { status: 200, error: null });
  assert.deepEqual(sent, ['{"text":"bug"}']);

  const tooBig = await target.d2app.report("x".repeat(1_500_001));
  assert.deepEqual(tooBig, { status: 413, error: "too_large" });
  const notString = await target.d2app.report({ text: "bug" });
  assert.deepEqual(notString, { status: 413, error: "too_large" });
  assert.equal(sent.length, 1);
});
