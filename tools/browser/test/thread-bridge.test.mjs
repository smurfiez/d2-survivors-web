import test from "node:test";
import assert from "node:assert/strict";
import {
  createLaneParentPort,
  createWorkerThreadsShim,
} from "../shim/extract/thread-bridge.js";

class FakeWebWorker {
  constructor(url, options) {
    this.url = url;
    this.options = options;
    this.sent = [];
    this.terminated = false;
  }
  postMessage(message) {
    this.sent.push(message);
  }
  terminate() {
    this.terminated = true;
  }
}

test("host Worker opens a broker, posts thread-init, and forwards events", async () => {
  const host = [];
  const made = [];
  const shim = createWorkerThreadsShim({
    parentPort: { posted: [] },
    postHost: (message) => host.push(message),
    workerUrl: "http://x/shim/extract/extractor.worker.js?v=3",
    sabSize: 4096,
    init: { gen: "g-1", includeMusic: true, compression: "fast", aac: true },
    createWorker: (url, options) => {
      const child = new FakeWebWorker(url, options);
      made.push(child);
      return child;
    },
  });
  const worker = new shim.Worker("/extract-worker.cjs", {
    workerData: { extractLane: { installDir: "/in", kind: "classic", out: "/out" } },
    transferList: [],
  });
  assert.equal(host.length, 1);
  assert.equal(host[0].type, "broker-open");
  assert.ok(host[0].sab instanceof SharedArrayBuffer);
  assert.equal(host[0].sab.byteLength, 4096);
  assert.equal(made.length, 1);
  assert.equal(made[0].url, "http://x/shim/extract/extractor.worker.js?v=3");
  const init = made[0].sent[0];
  assert.equal(init.type, "thread-init");
  assert.equal(init.gen, "g-1");
  assert.equal(init.sab, host[0].sab);
  assert.deepEqual(init.workerData.extractLane, { installDir: "/in", kind: "classic", out: "/out" });
  const messages = [];
  const errors = [];
  worker.on("message", (m) => messages.push(m)).on("error", (e) => errors.push(e));
  made[0].onmessage({ data: { type: "ready" } });
  made[0].onerror({ message: "boom" });
  assert.deepEqual(messages, [{ type: "ready" }]);
  assert.equal(errors[0].message, "boom");
  worker.postMessage({ type: "run", name: "Items" });
  assert.deepEqual(made[0].sent.at(-1), { type: "run", name: "Items" });
  worker.unref();
  assert.equal(await worker.terminate(), 0);
  assert.equal(made[0].terminated, true);
});

test("Worker retries thread-init without rootHandle on clone failure", () => {
  const child = new FakeWebWorker();
  let calls = 0;
  const origPost = child.postMessage.bind(child);
  child.postMessage = (message) => {
    calls++;
    if (message.rootHandle) throw new DOMException("clone", "DataCloneError");
    origPost(message);
  };
  const shim = createWorkerThreadsShim({
    parentPort: {},
    postHost: () => {},
    workerUrl: "w",
    sabSize: 64,
    init: { gen: "g-1", rootHandle: { handle: true } },
    createWorker: () => child,
  });
  new shim.Worker("x", { workerData: {} });
  assert.equal(calls, 2);
  assert.equal(child.sent.length, 1);
  assert.equal(child.sent[0].rootHandle, null);
});

test("lane parent port flushes writes before done and reports flush errors", async () => {
  const posted = [];
  let release;
  const port = createLaneParentPort({
    post: (m) => posted.push(m),
    flushWrites: () => new Promise((resolve) => { release = resolve; }),
  });
  port.postMessage({ type: "share", name: "items", data: { x: 1 } });
  port.postMessage({ type: "done", name: "Items", seconds: 1 });
  assert.deepEqual(posted, [{ type: "share", name: "items", data: { x: 1 } }]);
  release();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(posted[1], { type: "done", name: "Items", seconds: 1 });

  const errors = [];
  const failing = createLaneParentPort({
    post: (m) => errors.push(m),
    flushWrites: async () => { throw new Error("disk full"); },
  });
  failing.postMessage({ type: "done", name: "Items" });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(errors, [{ type: "error", error: { message: "disk full" } }]);
});

test("lane parent port dispatches messages and supports once/off", () => {
  const port = createLaneParentPort({ post: () => {} });
  const seen = [];
  const onMessage = (m) => seen.push(m);
  port.on("message", onMessage);
  port.once("message", () => seen.push("once"));
  port._dispatch({ type: "run", name: "Items" });
  port.off("message", onMessage);
  port._dispatch({ type: "run", name: "Gear" });
  assert.deepEqual(seen, [{ type: "run", name: "Items" }, "once"]);
});

test("thread primitives expose clone-safe stubs for browser lanes", () => {
  const host = createWorkerThreadsShim({ parentPort: {}, postHost: () => {}, workerUrl: "w", sabSize: 64, createWorker: () => new FakeWebWorker() });
  const channel = new host.MessageChannel();
  assert.equal(channel.port2, null);
  assert.doesNotThrow(() => channel.port1.on("message", () => {}));
  assert.doesNotThrow(() => channel.port1.close());
  assert.equal(host.receiveMessageOnPort(channel.port1), undefined);
  const nested = createWorkerThreadsShim({ parentPort: { x: 1 }, isMainThread: false, workerData: { extractLane: { kind: "d2r" } } });
  assert.equal(nested.isMainThread, false);
  assert.deepEqual(nested.workerData, { extractLane: { kind: "d2r" } });
  assert.throws(() => new nested.Worker("x"), /cannot spawn workers/);
});

test("host Worker spawn failures propagate so startLanes can fall back", () => {
  const shim = createWorkerThreadsShim({
    parentPort: {},
    postHost: () => {},
    workerUrl: "w",
    sabSize: 64,
    init: { gen: "g-1" },
    createWorker: () => {
      throw new Error("spawn failed");
    },
  });
  assert.throws(() => new shim.Worker("x", { workerData: {} }), /spawn failed/);
});

test("host Worker startup errors before ready reject the handshake", async () => {
  for (const fail of [
    (child) => child.onerror({ message: "startup failed" }),
    (child) => child.onmessage({ data: { type: "error", error: { message: "init failed" } } }),
  ]) {
    const child = new FakeWebWorker();
    const shim = createWorkerThreadsShim({
      parentPort: {},
      postHost: () => {},
      workerUrl: "w",
      sabSize: 64,
      init: { gen: "g-1" },
      createWorker: () => child,
    });
    const worker = new shim.Worker("x", { workerData: {} });
    const ready = new Promise((resolve, reject) => {
      worker.on("message", (message) => {
        if (message?.type === "ready") resolve();
        else if (message?.type === "error") reject(new Error(message.error?.message ?? "error"));
      });
      worker.on("error", reject);
    });
    fail(child);
    await assert.rejects(ready, /startup failed|init failed/);
  }
});

test("host Worker forwards errors after ready for mid-run lane rejection", async () => {
  const child = new FakeWebWorker();
  const shim = createWorkerThreadsShim({
    parentPort: {},
    postHost: () => {},
    workerUrl: "w",
    sabSize: 64,
    init: { gen: "g-1" },
    createWorker: () => child,
  });
  const worker = new shim.Worker("x", { workerData: {} });
  const messages = [];
  const errors = [];
  worker.on("message", (m) => messages.push(m)).on("error", (e) => errors.push(e));
  child.onmessage({ data: { type: "ready" } });
  child.onmessage({ data: { type: "error", error: { message: "step failed" } } });
  child.onerror({ message: "thread crashed" });
  assert.deepEqual(messages, [
    { type: "ready" },
    { type: "error", error: { message: "step failed" } },
  ]);
  assert.equal(errors[0].message, "thread crashed");
});
