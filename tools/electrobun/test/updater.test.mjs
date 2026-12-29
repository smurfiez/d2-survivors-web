import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createShellUpdater } from "../src/bun/updater.ts";

const flush = () => new Promise((resolve) => setImmediate(resolve));

function statusFromReply(script) {
  const match =
    /^window\.__d2sShellUpdateStatus && window\.__d2sShellUpdateStatus\((.*)\)$/.exec(script);
  assert.ok(match, `unexpected reply script: ${script}`);
  return JSON.parse(match[1]);
}

function makeHarness(overrides = {}) {
  const replies = [];
  const dialogs = [];
  const calls = { check: 0, download: 0, apply: 0 };
  const state = {
    checkResult: { updateAvailable: false, version: "0.2.1", error: null },
    updateReady: false,
    dialogResponse: 0,
  };
  const updater = {
    async checkForUpdate() {
      calls.check += 1;
      if (state.checkResult instanceof Error) throw state.checkResult;
      return state.checkResult;
    },
    async downloadUpdate() {
      calls.download += 1;
      state.updateReady = true;
    },
    updateInfo() {
      return { updateReady: state.updateReady };
    },
    async applyUpdate() {
      calls.apply += 1;
    },
  };
  const shell = createShellUpdater({
    updater,
    reply: (script) => replies.push(script),
    showMessageBox: async (options) => {
      dialogs.push(options);
      return { response: state.dialogResponse };
    },
    windowTitle: "D2 Survivors",
    isPackaged: false,
    ...overrides,
  });
  const statuses = () => replies.map(statusFromReply);
  return { shell, replies, dialogs, calls, state, statuses };
}

test("silent background check ignores thrown and reported network errors without dialogs", async () => {
  const h = makeHarness();
  h.state.checkResult = new Error("offline");
  await h.shell.check({ interactive: false });
  assert.deepEqual(h.dialogs, []);
  assert.deepEqual(h.replies, []);
  assert.equal(h.calls.download, 0);

  h.state.checkResult = { updateAvailable: false, error: "network unreachable" };
  await h.shell.check();
  assert.deepEqual(h.dialogs, []);
  assert.deepEqual(h.replies, []);
});

test("silent background check downloads automatically and pushes downloading then ready", async () => {
  const h = makeHarness();
  h.state.checkResult = { updateAvailable: true, version: "0.3.0" };
  await h.shell.check();
  assert.equal(h.calls.download, 1);
  assert.deepEqual(h.dialogs, [], "no modal dialog in the background");
  const statuses = h.statuses();
  assert.equal(statuses.length, 2);
  assert.equal(statuses[0].kind, "downloading");
  assert.equal(statuses[0].percent, 0);
  assert.equal(typeof statuses[0].at, "number");
  assert.equal(statuses[1].kind, "ready");
  assert.equal(statuses[1].build, "0.3.0");
  assert.equal(typeof statuses[1].at, "number");
});

test("silent check does not push ready when the download is not ready", async () => {
  const h = makeHarness();
  h.state.checkResult = { updateAvailable: true, version: "0.3.0" };
  const updater = {
    checkForUpdate: async () => ({ updateAvailable: true, version: "0.3.0" }),
    downloadUpdate: async () => {},
    updateInfo: () => ({ updateReady: false }),
    applyUpdate: async () => {},
  };
  const shell = createShellUpdater({
    updater,
    reply: (script) => h.replies.push(script),
    showMessageBox: async (options) => {
      h.dialogs.push(options);
      return { response: 0 };
    },
    windowTitle: "D2 Survivors",
    isPackaged: false,
  });
  await shell.check();
  assert.deepEqual(h.statuses().map((status) => status.kind), ["downloading", "error"]);
  assert.equal(h.dialogs.length, 0);
});

test("silent background download failure clears the downloading status without a dialog", async () => {
  const h = makeHarness();
  const updater = {
    checkForUpdate: async () => ({ updateAvailable: true, version: "0.3.0" }),
    downloadUpdate: async () => {
      throw new Error("connection reset");
    },
    updateInfo: () => ({ updateReady: false }),
    applyUpdate: async () => {},
  };
  const shell = createShellUpdater({
    updater,
    reply: (script) => h.replies.push(script),
    showMessageBox: async (options) => {
      h.dialogs.push(options);
      return { response: 0 };
    },
    windowTitle: "D2 Survivors",
    isPackaged: false,
  });
  await shell.check();
  assert.equal(h.dialogs.length, 0, "background failure never shows a dialog");
  assert.deepEqual(h.statuses().map((status) => status.kind), ["downloading", "error"]);
  assert.equal(typeof h.statuses()[1].at, "number");
});

test("handleMessage apply pushes installing and calls applyUpdate", async () => {
  const h = makeHarness();
  h.state.updateReady = true;
  assert.equal(h.shell.handleMessage({ type: "d2s:update:apply" }), true);
  await flush();
  assert.equal(h.calls.apply, 1);
  assert.equal(h.statuses().at(-1).kind, "installing");

  // Not ready -> apply() refuses, reports an error status, and does not call applyUpdate.
  const h2 = makeHarness();
  assert.equal(await h2.shell.apply(), false);
  assert.equal(h2.calls.apply, 0);
  assert.deepEqual(h2.statuses().map((status) => status.kind), ["error"]);
});

test("apply failure reports error status and concurrent applies are guarded", async () => {
  const h = makeHarness();
  const updater = {
    checkForUpdate: async () => ({ updateAvailable: false }),
    downloadUpdate: async () => {},
    updateInfo: () => ({ updateReady: true }),
    applyUpdate: async () => {
      throw new Error("installer refused");
    },
  };
  const shell = createShellUpdater({
    updater,
    reply: (script) => h.replies.push(script),
    showMessageBox: async (options) => {
      h.dialogs.push(options);
      return { response: 0 };
    },
    windowTitle: "D2 Survivors",
    isPackaged: false,
  });
  assert.equal(await shell.apply(), false);
  assert.deepEqual(h.statuses().map((status) => status.kind), ["installing", "error"]);
  assert.equal(h.dialogs.length, 0, "page-triggered apply failure does not pop a dialog");

  let releaseApply;
  let applyCalls = 0;
  const pendingUpdater = {
    checkForUpdate: async () => ({ updateAvailable: false }),
    downloadUpdate: async () => {},
    updateInfo: () => ({ updateReady: true }),
    applyUpdate: () => {
      applyCalls += 1;
      return new Promise((resolve) => {
        releaseApply = resolve;
      });
    },
  };
  const replies = [];
  const guarded = createShellUpdater({
    updater: pendingUpdater,
    reply: (script) => replies.push(script),
    showMessageBox: async () => ({ response: 0 }),
    windowTitle: "D2 Survivors",
    isPackaged: false,
  });
  const first = guarded.apply();
  const second = guarded.apply();
  guarded.handleMessage({ type: "d2s:update:apply" });
  guarded.handleMessage({ type: "d2s:update:apply" });
  assert.equal(await second, false, "second apply is ignored while the first runs");
  releaseApply();
  assert.equal(await first, true);
  await flush();
  assert.equal(applyCalls, 1, "double apply message while applying is ignored");
  guarded.handleMessage({ type: "d2s:update:apply" });
  await flush();
  assert.equal(applyCalls, 2, "handled apply runs again only after the guard cleared");
});

test("handleMessage state replays the last ready status after a page reload", async () => {
  const h = makeHarness();
  h.state.checkResult = { updateAvailable: true, version: "0.3.0" };
  await h.shell.check();
  const ready = h.statuses().find((status) => status.kind === "ready");
  h.replies.length = 0;

  assert.equal(h.shell.handleMessage({ type: "d2s:update:state" }), true);
  assert.equal(h.replies.length, 1);
  assert.deepEqual(statusFromReply(h.replies[0]), ready);
  assert.equal(h.shell.handleMessage({ type: "unrelated" }), false);
  assert.equal(h.shell.handleMessage({ type: "d2s:update:check" }), true);
  await flush();
  assert.equal(h.calls.check, 2, "host message triggers a background check");
});

test("interactive menu check shows the up-to-date dialog and pushes current", async () => {
  const h = makeHarness();
  h.state.checkResult = { updateAvailable: false, version: "0.2.1" };
  await h.shell.check({ interactive: true });
  assert.equal(h.dialogs.length, 1);
  assert.equal(h.dialogs[0].type, "info");
  assert.equal(h.dialogs[0].message, "You're up to date.");
  assert.equal(h.dialogs[0].title, "D2 Survivors");
  assert.deepEqual(h.dialogs[0].buttons, ["OK"]);
  const statuses = h.statuses();
  assert.equal(statuses.length, 1);
  assert.equal(statuses[0].kind, "current");
});

test("interactive menu check shows the error dialog", async () => {
  const h = makeHarness();
  h.state.checkResult = new Error("offline");
  await h.shell.check({ interactive: true });
  assert.equal(h.dialogs.length, 1);
  assert.equal(h.dialogs[0].type, "error");
  assert.match(h.dialogs[0].message, /Update failed/);
  assert.match(h.dialogs[0].detail, /offline/);
  assert.deepEqual(h.replies, []);
});

test("interactive download-confirmed check asks to restart and applies on confirm", async () => {
  const h = makeHarness();
  h.state.checkResult = { updateAvailable: true, version: "0.3.0" };
  h.state.dialogResponse = 0;
  await h.shell.check({ interactive: true });
  assert.equal(h.dialogs.length, 1);
  assert.equal(h.dialogs[0].type, "question");
  assert.equal(h.dialogs[0].message, "Version 0.3.0 is ready. Restart now?");
  assert.equal(h.calls.apply, 1);
  assert.deepEqual(
    h.statuses().map((status) => status.kind),
    ["downloading", "ready", "installing"],
  );

  const declined = makeHarness();
  declined.state.checkResult = { updateAvailable: true, version: "0.3.0" };
  declined.state.dialogResponse = 1;
  await declined.shell.check({ interactive: true });
  assert.equal(declined.calls.apply, 0);
  assert.deepEqual(declined.statuses().map((status) => status.kind), ["downloading", "ready"]);
});

test("concurrent checks are guarded by the running flag", async () => {
  let resolveCheck;
  let checks = 0;
  const updater = {
    checkForUpdate() {
      checks += 1;
      return new Promise((resolve) => {
        resolveCheck = resolve;
      });
    },
    async downloadUpdate() {},
    updateInfo: () => ({ updateReady: false }),
    async applyUpdate() {},
  };
  const shell = createShellUpdater({
    updater,
    reply: () => {},
    showMessageBox: async () => ({ response: 0 }),
    windowTitle: "D2 Survivors",
    isPackaged: false,
  });
  const first = shell.check();
  const second = shell.check();
  assert.equal(checks, 1);
  resolveCheck({ updateAvailable: false });
  await Promise.all([first, second]);
  assert.equal(checks, 1);
});

test("start schedules startup and recurring checks only when packaged, dispose stops them", async () => {
  let checks = 0;
  const makeShell = (isPackaged, extra = {}) => {
    const updater = {
      async checkForUpdate() {
        checks += 1;
        return { updateAvailable: false };
      },
      async downloadUpdate() {},
      updateInfo: () => ({ updateReady: false }),
      async applyUpdate() {},
    };
    return createShellUpdater({
      updater,
      reply: () => {},
      showMessageBox: async () => ({ response: 0 }),
      windowTitle: "D2 Survivors",
      isPackaged,
      startupDelayMs: 5,
      intervalMs: 20,
      ...extra,
    });
  };

  const dev = makeShell(false);
  dev.start();
  await delay(35);
  assert.equal(checks, 0);
  dev.dispose();

  const packaged = makeShell(true);
  packaged.start();
  await delay(35);
  assert.ok(checks >= 2, `expected startup + interval checks, got ${checks}`);
  packaged.dispose();
  const stoppedAt = checks;
  await delay(35);
  assert.equal(checks, stoppedAt, "interval is cleared on dispose");
});
