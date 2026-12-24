# Browser Extraction Speedup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make browser extraction faster by replacing the 4 ms broker polling with an event-driven `Atomics.waitAsync` loop and running extractor steps concurrently in Web Workers through the shipped extractor's lane scheduler.

**Architecture:** Part A makes `setup-deps.js` serve multiple sync-FS broker SABs via `Atomics.waitAsync` (polling fallback). Part B adds an anchor-checked in-memory lane seam, a `thread-bridge.js` for nested extractor workers, and host/lane roles in `extractor.worker.js`; the shipped `extract-worker.cjs` stays unmodified on disk and the existing single-thread path remains the fallback.

**Tech Stack:** Node 26 test runner, vanilla ESM, Web Workers, SharedArrayBuffer/`Atomics.waitAsync`, OPFS sync access handles, in-memory transforms over the shipped extractor bundle.

**Spec:** `docs/superpowers/specs/2026-12-24-browser-extraction-speedup-design.md`

## Global Constraints

- Never edit `extracted/desktop/dist/extract-worker.cjs` on disk. Browser patches are anchor-checked in-memory transforms that fail loudly when an anchor moves.
- Everything runs in the browser; no game files in the repo or on a server. OPFS generations activate last; failures/cancel never activate or replace the active generation.
- Keep the `?v=2` cache-busting querystring on the setup module graph and preserve it on nested worker URLs.
- Lane caps: up to 4 lanes on desktop; at most 2 when coarse/mobile or `navigator.deviceMemory <= 4`; single-thread fallback when fewer than 2 lanes qualify, workers are disabled, or lane startup fails.
- Do not stage or modify untracked `docs/game-inventory/` or any `work/`/`extracted/` files.
- Run tests with `node --test tools/browser/test/` (306 tests pass before this plan).

## Review Focus

- D2R Warlock reads missile PNGs from the `missiles` manifest through `classicFile`; it must run on the Missiles lane so `warlock.json` is `installed: true` with matching assets (Task 2 seam, Task 5 D2R equivalence).
- A lane crash after steps started must reject cleanly instead of falling back to a main worker that cannot read other lanes' `/out` files (Task 2 reject seam, Task 3 error forwarding, Task 5 forced-failure check).
- Lane OPFS writes must be flushed before a lane reports a step `done` and before lanes are terminated; manifests must be shared as data across lanes (Task 2 seam, Task 3 done-flush, Task 5 output-hash equivalence).
- Cancel/error with several active broker loops must stop all loops, terminate the worker tree, and leave the active generation untouched (Task 1 cleanup test, Task 5 cancel check).
- Browsers/devices with few cores, low memory, no `Atomics.waitAsync`, or disabled/failed nested workers must fall back to polling/single-thread extraction (Task 1 fallback test, Task 4 options tests, Task 5 baseline/fallback check).

---

### Task 1: Event-driven broker wakeup and multiple broker registry

**Files:**
- Modify: `tools/browser/shim/extract/setup-deps.js`
- Test: `tools/browser/test/setup-routes.test.mjs`

**Interfaces:**
- Consumes: existing `createView`, `decodeRequest`, `encodeResponse`, `STATE_IDLE`, `STATE_REQUEST`, `STATE_RESPONSE` from `protocol.js`.
- Produces: `startBrokerLoop(view, source)` defaulting to an `Atomics.waitAsync` pump (polling fallback when `deps.brokerIntervalMs` is defined or a custom `deps.setInterval`/`deps.clearInterval` is injected); `extract()` registers additional broker loops when the extractor worker posts `{ type: "broker-open", id, sab }`, and stops every loop on cleanup/done/error/cancel.

- [ ] **Step 1: Write failing tests for the event-driven broker and broker-open handling**

Add to `tools/browser/test/setup-routes.test.mjs`:

```js
test("extract broker loop answers without polling when Atomics.waitAsync is available", async () => {
  const inputBytes = enc.encode("event driven");
  const outRoot = makeOpfsRoot().root;
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const view = createView(message.sab);
      encodeRequest(view, { op: READ, path: "/d2data.mpq", offset: 0, length: inputBytes.length });
      const deadline = Date.now() + 2000;
      while (Atomics.load(view.i32, 0) !== STATE_RESPONSE) {
        if (Date.now() > deadline) throw new Error("broker timeout");
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      const response = decodeResponse(view);
      Atomics.store(view.i32, 0, STATE_IDLE);
      Atomics.notify(view.i32, 0, 1);
      assert.equal(dec.decode(response.data), "event driven");
      const writer = createOpfsWriter(outRoot, message.gen);
      await writer.writeFile("items.json", enc.encode("{}"));
      emit({ type: "done", count: 1, gen: message.gen, audio: "wav" });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
  const deps = createSetupDeps({
    root: outRoot,
    gen: "g-1",
    source: { kind: "dir", dir: "D2", dirSource: openFromInput([fileLike("D2/d2data.mpq", inputBytes)]) },
    createWorker: harness.createWorker,
  });
  const result = await deps.extract("D2");
  assert.equal(result.gen, "g-1");
});

test("extract opens and later stops broker loops requested by nested workers", async () => {
  const outRoot = makeOpfsRoot().root;
  const input = openFromInput([fileLike("D2/d2data.mpq", enc.encode("nested"))]);
  let nestedView = null;
  const seen = [];
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const sab = new SharedArrayBuffer(1024 * 64 + HEADER_BYTES);
      nestedView = createView(sab);
      emit({ type: "broker-open", id: "nested-1", sab });
      encodeRequest(nestedView, { op: READ, path: "/d2data.mpq", offset: 0, length: 6 });
      const deadline = Date.now() + 2000;
      while (Atomics.load(nestedView.i32, 0) !== STATE_RESPONSE) {
        if (Date.now() > deadline) throw new Error("nested broker timeout");
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      const response = decodeResponse(nestedView);
      seen.push(dec.decode(response.data));
      Atomics.store(nestedView.i32, 0, STATE_IDLE);
      Atomics.notify(nestedView.i32, 0, 1);
      const writer = createOpfsWriter(outRoot, message.gen);
      await writer.writeFile("items.json", enc.encode("{}"));
      emit({ type: "done", count: 1, gen: message.gen, audio: "wav" });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
  const deps = createSetupDeps({
    root: outRoot,
    gen: "g-1",
    source: { kind: "dir", dir: "D2", dirSource: input },
    createWorker: harness.createWorker,
  });
  await deps.extract("D2");
  assert.deepEqual(seen, ["nested"]);
  // After done, the nested broker loop is stopped: a new request is not answered.
  encodeRequest(nestedView, { op: READ, path: "/d2data.mpq", offset: 0, length: 1 });
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(Atomics.load(nestedView.i32, 0), STATE_REQUEST);
});
```

- [ ] **Step 2: Run the focused test to verify it fails**

Run: `node --test tools/browser/test/setup-routes.test.mjs`
Expected: new tests fail (`broker-open` request times out or `nested broker timeout`; existing polling tests still pass).

- [ ] **Step 3: Implement the wakeup pump and broker registry in `tools/browser/shim/extract/setup-deps.js`**

In `startBrokerLoop(view, source)`:

- Keep `tick` (`if (stopped || busy) return; if Atomics.load(...) !== STATE_REQUEST return; busy=true; try { await handleBrokerRequest(view, source); } finally { busy=false; }`).
- Treat polling as forced when `deps.brokerIntervalMs !== undefined || typeof deps.setInterval === "function" || typeof deps.clearInterval === "function"`; otherwise when `typeof Atomics.waitAsync === "function"` use:

```js
let closed = false;
const pump = async () => {
  while (!closed) {
    const state = Atomics.load(view.i32, 0);
    if (state === STATE_REQUEST) {
      await tick();
      continue;
    }
    const wait = Atomics.waitAsync(view.i32, 0, state);
    if (wait.async) await wait.value;
    else await Promise.resolve();
  }
};
void pump();
return {
  tick,
  stop() {
    if (stopped) return;
    stopped = true;
    closed = true;
    Atomics.notify(view.i32, 0);
  },
};
```

- Otherwise keep the existing `setIntervalFn(() => void tick(), intervalMs)` fallback and its `stop()` clearing the timer.

In `extract()`:

- Replace the single `const broker = startBrokerLoop(view, source.dirSource)` with a `brokers` set plus:
  `function openBroker(sab) { const loop = startBrokerLoop(createView(sab), source.dirSource); brokers.add(loop); return loop; }`
  and open the main broker with `openBroker(sab)`.
- Make `cleanup()` stop every loop in `brokers` (and clear the set).
- In `handleMessage(raw)`, before the progress/done branches:

```js
if (raw.type === "broker-open") {
  if (!raw.sab) {
    rejectOnce(new Error("setup-deps: broker-open message is missing sab"));
    return;
  }
  try {
    openBroker(raw.sab);
  } catch (err) {
    rejectOnce(err);
  }
  return;
}
```

- On worker creation failure, stop all already-opened brokers before throwing.

- [ ] **Step 4: Run the focused tests and then the full suite**

Run: `node --test tools/browser/test/setup-routes.test.mjs tools/browser/test/attest.test.mjs`
Expected: PASS.
Run: `node --test tools/browser/test/`
Expected: 308 tests pass (306 + 2 new), 0 fail.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/extract/setup-deps.js tools/browser/test/setup-routes.test.mjs
git commit -m "perf(browser): wake extraction broker with Atomics.waitAsync"
```

---

### Task 2: Anchor-checked browser lane seam

**Files:**
- Create: `tools/browser/shim/extract/lane-seam.js`
- Create: `tools/browser/test/lane-seam.test.mjs`

**Interfaces:**
- Produces: `export function applyLaneSeam(source)` -> patched extractor source; throws `Error("extract-worker.cjs lane seam: <name> anchor not found")` (or `anchor matched N times`) when an anchor does not match exactly once.

- [ ] **Step 1: Write the failing seam tests**

Create `tools/browser/test/lane-seam.test.mjs` that reads
`extracted/desktop/dist/extract-worker.cjs` and tests `applyLaneSeam`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyLaneSeam } from "../shim/extract/lane-seam.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(
  path.join(here, "../../../extracted/desktop/dist/extract-worker.cjs"),
  "utf8",
);

test("lane seam disables the PNG pool but keeps lane scheduling", () => {
  const out = applyLaneSeam(source);
  assert.match(out, /  const count = 0;/);
  assert.doesNotMatch(out, /const count = Math\.floor\(\(0, import_node_os2\.availableParallelism\)\(\) \/ 2\) - 1;/);
});

test("lane seam shares manifest data between lanes", () => {
  const out = applyLaneSeam(source);
  assert.match(out, /exchange\?\.wrote\(name, data\);/);
  assert.match(out, /wrote: \(name, data\) => post\(\{ type: "share", name, data \}\)/);
});

test("lane seam rejects on mid-run lane interruption and keeps Warlock on Missiles lane", () => {
  const out = applyLaneSeam(source);
  assert.match(out, /manifests: \["warlock"\], laneOf: "Missiles" \}/);
  assert.match(out, /function nextStep\(steps2, started, finished, freeLanes, lane2, ranOn\)/);
  assert.match(out, /if \(step\.laneOf && steps2\.some\(\(s\) => s\.name === step\.laneOf\) && ranOn\.get\(step\.laneOf\) !== lane2\) continue;/);
  assert.match(out, /const ranOn = new Map\(\);/);
  assert.match(out, /nextStep\(steps2, started, finished, lanes\.length - busy\.size, lane2, ranOn\)/);
  assert.match(out, /ranOn\.set\(step\.name, lane2\);/);
  assert.match(out, /if \(!step\) continue;/);
  assert.match(out, /reject\(error\);/);
  assert.doesNotMatch(out, /resolve2\(\{ timings: timings\(\), left \}\);/);
});

test("lane seam fails loudly when an anchor is missing", () => {
  assert.throws(() => applyLaneSeam("const x = 1;"), /lane seam: .* anchor not found/);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tools/browser/test/lane-seam.test.mjs`
Expected: fail with module-not-found for `lane-seam.js`.

- [ ] **Step 3: Implement `tools/browser/shim/extract/lane-seam.js`**

Implement a helper `replaceOnce(source, name, anchor, replacement)` that counts exact occurrences and throws `extract-worker.cjs lane seam: ${name} anchor not found` when count is 0 and `... anchor matched ${count} times` when >1. `applyLaneSeam` returns the source after these exact replacements (anchors are copied from the current shipped bundle; keep indentation and quotes exact):

1. `png-pool`: replace
   `  const count = Math.floor((0, import_node_os2.availableParallelism)() / 2) - 1;`
   with `  const count = 0;`.
2. `write-manifest-share`: replace `      exchange?.wrote(name);` with `      exchange?.wrote(name, data);`.
3. `lane-wrote-share`: replace
   `        wrote: (name) => post({ type: "share", name, data: void 0 })`
   with `        wrote: (name, data) => post({ type: "share", name, data })`.
4. `warlock-lane`: replace
   `  { name: "Warlock", run: extractWarlock, weight: 10, reads: ["Heroes", "Interface", "Items", "Missiles", "Title and menus"], manifests: ["warlock"] }`
   with the same object plus `, laneOf: "Missiles"` before ` }`.
5. `next-step-signature`: replace
   `function nextStep(steps2, started, finished, freeLanes) {
  let next;
  let best = -Infinity;
  for (const step of steps2) {
    if (started.has(step.name)) continue;`
   with the same lines changing the signature to `(steps2, started, finished, freeLanes, lane2, ranOn)` and adding
   `    if (step.laneOf && steps2.some((s) => s.name === step.laneOf) && ranOn.get(step.laneOf) !== lane2) continue;` after the `started` check.
6. `schedule-lane-map`: replace
   `    const unlisten = onPngWorkerStop((error) => stopped("A PNG worker", error));
    const assign = () => {`
   with the same lines plus `    const ranOn = new Map();` between them.
7. `schedule-assignment`: replace
   `        const step = nextStep(steps2, started, finished, lanes.length - busy.size);
        if (!step) break;
        started.add(step.name);
        busy.set(lane2, step.name);`
   with `        const step = nextStep(steps2, started, finished, lanes.length - busy.size, lane2, ranOn);
        if (!step) continue;
        started.add(step.name);
        ranOn.set(step.name, lane2);
        busy.set(lane2, step.name);` (keep the existing `lane2` loop variable name unchanged everywhere else; `continue` is required so an earlier free lane that cannot take a lane-affine step does not stop later free lanes from being assigned).
8. `lane-stop-reject`: replace `        resolve2({ timings: timings(), left });` with `        reject(error);` (leave the preceding `console.warn` line intact).

Make sure the generated JS stays valid; no other code in the bundle may be changed.

- [ ] **Step 4: Run the seam tests and syntax-check the patched bundle**

Run: `node --test tools/browser/test/lane-seam.test.mjs`
Expected: 4 tests pass, 0 fail.
Also verify `applyLaneSeam` output parses via `new Function("require","module","exports","__dirname","__filename","process","__audioSeam", out)`; add this assertion to the test.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/extract/lane-seam.js tools/browser/test/lane-seam.test.mjs
git commit -m "feat(browser): add anchor-checked lane seam for extractor"
```

---

### Task 3: Nested extractor thread bridge

**Files:**
- Create: `tools/browser/shim/extract/thread-bridge.js`
- Create: `tools/browser/test/thread-bridge.test.mjs`

**Interfaces:**
- Produces:
  - `createWorkerThreadsShim({ parentPort, isMainThread = true, workerData, postHost = null, workerUrl = null, sabSize = 0, init = {}, createWorker = null, makeSab = null })` -> `{ isMainThread, workerData, parentPort, Worker, MessageChannel, receiveMessageOnPort }`.
  - `createLaneParentPort({ post, flushWrites = null })` -> port with Node-style `on/addListener/once/off/removeListener/start/close/postMessage`, plus `_dispatch(data)`.
- Details pinned:
  - Host `Worker` constructor allocates `sab = makeSab(sabSize)`, calls `postHost({ type: "broker-open", id, sab })` (`id` increments from 1), creates the child via `createWorker(workerUrl, { type: "module" })`, and posts one message `{ type: "thread-init", workerData: options.workerData, sab, ...init }`. If that `postMessage` throws and `init.rootHandle` is present, retry with `rootHandle: null`; otherwise rethrow.
  - Child events map to `message` (data), `error` (`Error(event?.message || "extractor thread failed")`), `exit` (optional); methods `on/once/off/removeListener/addListener/postMessage/terminate/unref`; `terminate()` calls child.terminate(), resolves `0`, and does not emit a synthetic error. Methods return `this` where Node does.
  - Default `createWorker` uses `new globalThis.Worker(url, options)` and throws `"worker_threads shim: Worker is not available"` when absent. `makeSab` defaults to `new SharedArrayBuffer(size)`.
  - `MessageChannel` returns `{ port1, port2: null }` where `port1` has no-op `on/addListener/once/off/removeListener/start/close/postMessage`; `receiveMessageOnPort` returns `undefined`; `isMainThread: false` returns the given `workerData`/`parentPort` and a `Worker` constructor that throws `"extractor lane thread cannot spawn workers"`.
  - `createLaneParentPort.postMessage({ type: "done", ... })` waits for `flushWrites()` before `post(message)`; a flush rejection posts `{ type: "error", error: { message: String(err?.message ?? err) } }` instead. All other messages post immediately. Listeners support `once` and `_dispatch` calls current message listeners.

- [ ] **Step 1: Write the failing thread-bridge tests**

Define `FakeWebWorker` above the tests with `constructor(url, options) { this.url = url; this.options = options; this.sent = []; this.terminated = false; }` and a `terminate()` setting `this.terminated = true`; create `tools/browser/test/thread-bridge.test.mjs` with tests:

```js
test("host Worker opens a broker, posts thread-init, and forwards events", async () => {
  const host = [];
  const made = [];
  const shim = createWorkerThreadsShim({
    parentPort: { posted: [] },
    postHost: (message) => host.push(message),
    workerUrl: "http://x/shim/extract/extractor.worker.js?v=2",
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
  assert.equal(made[0].url, "http://x/shim/extract/extractor.worker.js?v=2");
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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tools/browser/test/thread-bridge.test.mjs`
Expected: fail with module-not-found for `thread-bridge.js`.

- [ ] **Step 3: Implement `tools/browser/shim/extract/thread-bridge.js`**

Implement the exact interface and behavior from the Interfaces block. Use small helpers for the event emitter and the no-op port; keep all data passed through `postMessage` structured-clone-compatible (the only ports are the stub port1 on the parent side and `null` for port2).

- [ ] **Step 4: Run the tests**

Run: `node --test tools/browser/test/thread-bridge.test.mjs`
Expected: 5 tests pass, 0 fail.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/extract/thread-bridge.js tools/browser/test/thread-bridge.test.mjs
git commit -m "feat(browser): add nested worker bridge for extractor lanes"
```

---

### Task 4: Runtime split, lane options, and host/lane wiring

**Files:**
- Modify: `tools/browser/shim/extract/extractor.worker.js`
- Modify: `tools/browser/shim/extract/setup-deps.js`
- Test: `tools/browser/test/setup-routes.test.mjs`, `tools/browser/test/extractor-audio.test.mjs` (smoke import)

**Interfaces:**
- Consumes: `applyLaneSeam` (Task 2), `createWorkerThreadsShim`/`createLaneParentPort` (Task 3), broker-open host handling (Task 1).
- Produces in `setup-deps.js`: start options gain `workers: boolean` and `lanes: number` (1..4); helper `resolveExtractionParallelism(deps)` returns `{ workers, lanes }` using `deps.workers`, `deps.lanes`, `deps.isMobile`, `navigator.userAgentData.mobile`, `matchMedia("(pointer: coarse)")`, and `navigator.deviceMemory <= 4` (defaults: workers true, lanes 2 mobile/low-memory else 4).
- Produces in `extractor.worker.js`: host `start` role enables `D2_WORKERS=1` / `D2_LANES=<cap>` when `options.workers !== false && typeof Worker === "function"` and applies `applyLaneSeam(applyAudioSeam(source))`; nested `thread-init` role runs `workerData.extractLane` with its own broker SAB/OPFS writer/audio seam and a done-flushing lane parent port; host and nested workers both use `createSyncRuntime({ sab, rootHandle, gen, includeMusic, aac })` and a browser `os` wrapper (`availableParallelism` from `navigator.hardwareConcurrency`, `totalmem`/`freemem` from `navigator.deviceMemory` or 4 GiB).

- [ ] **Step 1: Add failing tests for lane options in `setup-routes.test.mjs`**

Update existing expected `start.options` objects to include `workers` and `lanes` (`workers: true, lanes: 4` in Node tests where navigator has no `deviceMemory`/mobile hints), and add:

```js
test("extract lane options default to 4 and cap mobile/low-memory runs at 2", async () => {
  const run = async (extra) => {
    const root = makeOpfsRoot().root;
    const harness = createFakeWorkerHarness(({ message, emit }) => {
      if (message.type !== "start") return;
      emit({ type: "done", count: 0, gen: message.gen, audio: "wav" });
    });
    const deps = createSetupDeps({
      root,
      gen: "g-1",
      source: fakeSource(),
      createWorker: harness.createWorker,
      ...extra,
    });
    await deps.extract("D2");
    return harness.instances[0].posted[0].options;
  };
  assert.deepEqual((await run({})).lanes, 4);
  assert.deepEqual((await run({ isMobile: true })).lanes, 2);
  assert.deepEqual((await run({ lanes: 2 })).lanes, 2);
  assert.deepEqual((await run({ lanes: 99 })).lanes, 4);
  assert.deepEqual((await run({ workers: false })).workers, false);
});
```

- [ ] **Step 2: Run focused tests to verify they fail**

Run: `node --test tools/browser/test/setup-routes.test.mjs`
Expected: new test fails (`lanes` undefined / expected 2).

- [ ] **Step 3: Implement option resolution and runtime split**

In `setup-deps.js`:
- Add `resolveExtractionParallelism(deps)` as defined above.
- In `extract()`, build `const laneOptions = resolveExtractionParallelism(deps)` and post `options: { gen, includeMusic, compression, ...laneOptions }`.

In `extractor.worker.js`:
- Import `applyLaneSeam` and `{ createLaneParentPort, createWorkerThreadsShim }`.
- Add `const NESTED_SAB_SIZE = 1024 * 1024 + HEADER_BYTES`.
- Add `browserOs()` and `nestedWorkerUrl()` helpers (`new URL("./extractor.worker.js", new URL(import.meta.url))` with `search` copied from `import.meta.url`).
- Factor `createSyncRuntime({ sab, rootHandle, gen, includeMusic, aac })` returning `{ fs, flushWrites, audioSeam }` (creates opfs writer, music-filtered writer, sync fs, optional audio manifest filter, audio seam).
- In `runExtractor(message)`:
  - keep AAC probe, root/gen resolution, host port + `_setOnDone(flushWrites)`;
  - compute `useWorkers = options.workers !== false && typeof globalThis.Worker === "function"` and `lanes = Math.min(4, Math.max(1, Math.round(Number(options.lanes) || 4)))`;
  - env: `D2_AUDIO`, `D2_COMPRESSION`, `NODE_ENV`, `D2_WORKERS: useWorkers ? "1" : "0"`, `D2_LANES: useWorkers ? String(lanes) : "0"`;
  - modules.os = `browserOs()`;
  - workerThreads = `createWorkerThreadsShim({ parentPort: port, postHost: (msg) => postToHost(msg), workerUrl: nestedWorkerUrl(), sabSize: NESTED_SAB_SIZE, init: { gen, includeMusic, compression: options.compression ?? "fast", aac, rootHandle } })`;
  - source = `applyLaneSeam(applyAudioSeam(await response.text()))`.
- Add `async function runThreadWorker(message)`:
  - validate `message.workerData?.extractLane` (throw `extractor: unsupported thread role` otherwise; posting this as an error message is handled by the outer catch);
  - resolve root from `message.rootHandle` (only if present) else `navigator.storage.getDirectory()`, resolve gen with `message.gen`;
  - create `lanePort` with `post: (msg) => postToHost(msg)` and a lazy `flushWrites` function set from the sync runtime;
  - build sync runtime with `aac: Boolean(message.aac)`, `includeMusic: message.includeMusic !== false`, `compression: message.compression ?? "fast"`;
  - build `processShim` with env `D2_AUDIO: message.aac ? "m4a" : "wav"`, `D2_COMPRESSION`, `D2_WORKERS: "1"`, `D2_LANES: "0"`, argv `["node", WORKER_FILE, "all", INSTALL_ROOT, OUT_ROOT]`;
  - `workerThreads = createWorkerThreadsShim({ parentPort: lanePort, isMainThread: false, workerData: message.workerData })`;
  - load/apply seams/factory as in the host, with `activeThreadPort = lanePort` before invoking the factory, and let the shipped `lane()` branch run.
- Update `handleHostMessage(data)` to handle `thread-init` (guard `threadStarted`, await `runThreadWorker`, on error `postToHost({ type: "error", error: { message: errorMessage(err) } })`) before the host `start` branch, and route later messages to `activeThreadPort?._dispatch(data)` when there is no `activeProcess`.
- Keep all existing exported audio/helper functions unchanged.

- [ ] **Step 4: Run the full unit suite**

Run: `node --test tools/browser/test/`
Expected: all tests pass (318 expected: 306 + 2 + 4 + 5 + 1), 0 fail.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/extract/extractor.worker.js tools/browser/shim/extract/setup-deps.js tools/browser/test/setup-routes.test.mjs
git commit -m "perf(browser): run extraction steps in nested worker lanes"
```

---

### Task 5: End-to-end browser verification, fixes, and docs

**Files:**
- Modify: `tools/browser/README.md` (document lanes/wakeup and fallback/caps)
- Possibly fix files from Tasks 1–4 based on browser results

**Interfaces:**
- Consumes: everything from Tasks 1–4.

- [ ] **Step 1: Run browser extraction on the local D2R folder and verify lanes are active**

Start `node tools/browser/serve.mjs --port 5299` in the background. Using a headless Chrome Playwright script (same pattern as earlier: override `showDirectoryPicker` to `undefined`, click Locate, set the file chooser to `/Users/smurf/Downloads/Compressed/Diablo II Resurrected`, click Extract), record:
- at least two step names appearing together in the progress caption (e.g. `runningCaption` lists multiple steps) while extraction runs;
- extraction reaching heading `Ready` with no uncaught/worker errors;
- the final OPFS pointer `d2/active.json` and its `manifestHash`, plus the elapsed time.

If extraction fails, fix the wiring in Tasks 1–4 and re-run before continuing.

- [ ] **Step 2: Compare against a single-thread baseline**

Run the same browser extraction with `workers: false` (either temporary local change to `resolveExtractionParallelism` reverted afterwards, or intercept `/shim/extract/setup-deps.js` in Playwright to force `workers:false`). Assert:
- same `manifestHash` and file list in the active generation as the lanes run (D2R `warlock.json` must be `installed: true`);
- lanes run faster than the single-thread baseline; record both durations and note them in the final report.

Repeat at least the lanes run on the classic folder `/Users/smurf/Downloads/Diablo-II/Diablo II Complete Edition` if time permits (or run it to `Ready` to verify classic path and Warlock's not-installed branch).

- [ ] **Step 3: Verify fallback and cancel**

- With lanes capped to 1 / workers disabled, extraction progresses via the single-thread path (no nested worker errors).
- Start an extraction, click Cancel after a few seconds: UI returns to setup ready state, `d2/active.json` is absent/unchanged, no uncaught errors remain, and no worker loop continues answering requests.
- Optionally simulate nested-worker startup failure (override `window.Worker` before starting extraction to throw) and confirm extraction falls back to single-thread instead of failing.

- [ ] **Step 4: Update docs and run the full suite**

Add a short note to `tools/browser/README.md` describing the event-driven broker, browser lanes/caps, and fallback behavior. Run:

`node --test tools/browser/test/`
Expected: all tests pass, 0 fail. `git status --short` should show only the README/fix files (never `docs/game-inventory/`, `work/`, or `extracted/`).

- [ ] **Step 5: Commit**

```bash
git add tools/browser/README.md
# plus any fix files modified in this task
git commit -m "docs: document browser extraction lanes and verify speedup"
```
