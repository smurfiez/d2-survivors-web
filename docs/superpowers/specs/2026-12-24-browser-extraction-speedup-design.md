# Browser extraction speedup - design

Status: **proposed** (2026-12-24). User picked **quick broker wakeup + parallel
browser extraction lanes** after profiling the in-browser extraction.

## 1. Intent and why

In-browser extraction of a classic Diablo II install was still on step 7/16 after
four minutes in a local run; the extractor runs one CPU-bound step at a time in
one Web Worker. The desktop extractor already has two thread-based mechanisms
(`runInLanes` and a PNG worker pool) but the browser sets `D2_WORKERS=0` and
`D2_LANES=0` because the `worker_threads` browser shim cannot start threads.

Profiling found two independent costs:

- **Broker round-trip latency.** The setup page polls the sync-FS shared buffer
  with a 4 ms interval (`startBrokerLoop` in `shim/extract/setup-deps.js`). A
  prototype replacing polling with `Atomics.waitAsync` cut the read-heavy first
  two D2R steps from **11.1 s to 4.6 s** locally (1,837 requests).
- **No CPU parallelism.** The browser extractor runs every step sequentially on
  one worker. Classic timings observed locally: Monsters 77 s, Heroes 42 s,
  Sounds and music 34 s, Gear still running at 32 s when the 4-minute capture
  stopped. The desktop lane scheduler distributes independent steps across up to
  four worker threads.

Goal: make first-time extraction noticeably faster while keeping the shipped
`extract-worker.cjs` unmodified on disk, the output identical (same generation
contents/manifest hash), and the single-thread path as a safe fallback.

## 2. Goals and non-goals

**Goals**

- Replace the 4 ms broker polling with an event-driven `Atomics.waitAsync` loop
  (with the current polling loop as fallback for older runtimes/tests).
- Run extraction steps concurrently in browser Web Workers using the shipped
  extractor's existing `runInLanes` scheduler, with up to four lanes on desktop
  and at most two on coarse/mobile or low-memory devices.
- Keep one worker path when lanes cannot start or are disabled; preserve
  cancel, error, activation-last and generation-hash behavior.
- Verify output equivalence against the single-thread run and measure the
  wall-clock improvement.

**Non-goals**

- Rewriting step algorithms or PNG/audio compression.
- Enabling the extractor's PNG worker pool in the browser (kept on each lane;
  see section 5.3).
- Caching assets across generations or adding a "skip music" UI.
- Changing the server, OPFS generation layout, service worker or game runtime.

## 3. Approaches considered

1. **Broker wakeup only** - small, measured win on read-heavy steps, but the
   CPU-heavy steps (Monsters, Heroes, Gear, Sounds) still run serially.
2. **Broker wakeup + browser extraction lanes** (chosen) - the wakeup removes
   synchronous round-trip stalls; lanes parallelize independent steps using the
   shipped scheduler. Larger change, bounded by a clean single-thread fallback.
3. **Lanes only** - skips the easy broker win and leaves lane workers polling
   their input brokers at 4 ms per request.
4. **PNG worker pool too** - would add a second pool of nested workers; rejected
   for this pass because its Fire-and-forget output queue has no flush point in
   the shipped PNG worker protocol, and lane-level parallelism already spreads
   step work across cores.

## 4. Part A - Event-driven broker wakeup

`startBrokerLoop(view, source)` currently calls `handleBrokerRequest` -> async
source read -> shared-buffer response.

With `Atomics.waitAsync` available (default path):

```
while (!stopped) {
  state = Atomics.load(view.i32, 0)
  if (state === STATE_REQUEST) { await tick(); continue }
  const wait = Atomics.waitAsync(view.i32, 0, state)
  if (wait.async) await wait.value
}
```

- The worker already calls `Atomics.notify(view.i32, 0, 1)` after setting
  `STATE_REQUEST` and after resetting to `STATE_IDLE`; waiting on the current
  state wakes immediately on either transition.
- If the state changes between load and `waitAsync`, `waitAsync` returns
  `{ async: false }` and the loop re-checks.
- `stop()` sets `stopped` and notifies the buffer to release a pending waiter.
- Keep the existing `setInterval` polling loop for runtimes without
  `Atomics.waitAsync` and for tests that inject `setInterval`/`brokerIntervalMs`;
  add a test seam/option so both paths are covered without timing flakes.

This part also becomes the broker implementation used by every lane worker's
shared buffer in Part B.

## 5. Part B - Browser extraction lanes

### 5.1 Runtime roles

`shim/extract/extractor.worker.js` becomes able to run three roles with the same
shipped source:

- **host worker** (existing top-level `start` message): probes AAC, resolves the
  output root/generation, owns the host message port to the setup page, and
  runs `extractAll` with browsers' `worker_threads` shim enabled.
- **lane worker** (initialized by a `thread-init` message from the host worker):
  `isMainThread: false`, `workerData.extractLane = { installDir: "/in", kind,
  out: "/out", budget, png: null, encoder: null }`, its own broker SAB and OPFS
  writer for the same generation, and its own audio seam. The shipped code's
  `if (!isMainThread && workerData?.extractLane) void lane(...)` branch runs it.
- **PNG worker** is not started in this pass (PNG pool disabled by the browser
  seam), so its role is unused.

All roles build the same sync-FS + OPFS-writer runtime from a shared helper;
only the host port, `isMainThread`/`workerData`, broker SAB and output root
differ. Nested workers receive the same `gen`, `includeMusic`, `compression`,
`aac` result and root handle (FileSystemDirectoryHandle is structured-cloneable;
otherwise they call `navigator.storage.getDirectory()`).

### 5.2 Host broker registry and nested worker bridge

- Host worker's `worker_threads.Worker` shim spawns a nested
  `new Worker(nestedWorkerUrl, { type: "module" })` (same `extractor.worker.js`,
  preserving the `?v=` cache-busting query), allocates a fresh 1 MiB + header
  `SharedArrayBuffer` per child, and posts `{ type: "broker-open", id, sab }` to
  the setup page before posting `thread-init` to the child.
- `setup-deps.js` handles `broker-open` by registering a broker loop for that
  SAB against the same picked input source. `extract()` tracks all broker loops
  for the run and stops them on done/error/cancel.
- The nested `Worker` wrapper exposes Node-style `on/once/off`,
  `postMessage`, `terminate()`, `unref()` and emits `message`, `error` and
  `exit`; a child load/init error makes the shipped `startLanes` handshake fail
  and fall back to the single-thread path.
- Because the PNG pool is disabled and the audio seam replaces
  `serveEncodes`/`useEncoderThread` with no-ops, `worker_threads.MessageChannel`
  only needs a lightweight stub (`port1: { on, close }`, `port2: null`); no
  browser MessagePort transfer plumbing is required. `workerData` is plain
  structured-cloneable data plus shared Int32Array budget.

### 5.3 In-memory browser lane seam (shipped file stays untouched)

Extend the existing anchor-checked source transform in `extractor.worker.js`
(same pattern as `applyAudioSeam`, fails loudly if an anchor moves):

1. **Disable the PNG worker pool without disabling lanes.** Replace the PNG pool
   count expression in `start2()` with `0`, so `shareWorkers()` returns `null`,
   `handOver()` falls back to `write(job)` on the current thread, and each lane
   encodes and writes its own PNGs.
2. **Share manifest data across workers.** In the lane exchange, change
   `wrote: (name) => post({ type: "share", name, data: void 0 })` to forward the
   manifest data, and `exchange?.wrote(name)` in `writeManifest` to pass `data`.
   Inputs waiting on another lane then receive the manifest object via the
   existing `share`/`shared` message path instead of calling `readManifest` on a
   local virtual output map that only contains that lane's writes.
3. **Reject on a mid-run lane crash instead of falling back on the main
   worker.** Change the `stopped` handler in `schedule` to reject with the
   thread error. Startup failures still fall back through `startLanes` returning
   `null`; a crash after steps started must not call `inOrder` on a main worker
   that cannot read files written by lanes. The failed generation is never
   activated.
4. **Keep D2R Warlock on the Missiles lane.** Warlock's only cross-lane
   non-manifest reads are missile PNGs through
   `classicFile: (path) => fs.readFileSync(join(ctx.out, path))` in
   `extract-warlock.ts`; each lane's `/out` map only holds its own writes, so
   Warlock must run on the lane that produced the `missiles` manifest. Add an
   anchor-checked seam that marks the Warlock step as following the Missiles
   lane (`after: "Missiles"`), records which lane started each step, and makes
   `nextStep`/`schedule` skip a lane-affine step on other lanes (picking the
   next eligible step for that lane instead). Manifests still arrive via the
   share-message patch in item 2. Warlock then sees the missile PNGs in its own
   lane's `/out` map and produces the same D2R output as the single-thread run.
   This also preserves Warlock's normal "not installed" path on classic data.

### 5.4 Flush and ordering

Each worker's sync FS has an asynchronous OPFS write queue. To avoid marking a
step done (or terminating a lane) before its writes land:

- In the lane parent-port wrapper, intercept outgoing `done` messages: await
  that worker's `flushWrites()` first, then post `done`; on flush failure post
  the extractor's error message shape instead.
- `error`/cancel does not need a flush: no generation is activated.
- The host worker's existing `done` hook already flushes its own queue before
  forwarding `done` to the page (manifest/hash/activation flow unchanged).
- Lanes write distinct files. Concurrent directory creation uses
  `getDirectoryHandle({ create: true })`; fresh generations start empty, so the
  `rmSync(sprites)` cleanup does not race with lane writes.

### 5.5 Scheduling, limits and fallback

- Host worker sets `D2_WORKERS=1` when nested `Worker` is available, and passes
  a lane cap via `D2_LANES`/options. Default cap: up to 4 lanes on desktop, at
  most 2 on coarse/mobile pointers or `navigator.deviceMemory <= 4`, and 0 when
  a `workers: false` option is injected for tests/users.
- The extractor runtime provides an `os` wrapper to the shipped code:
  `availableParallelism = navigator.hardwareConcurrency` (at least 1) and an
  estimated `freemem`/`totalmem` from `navigator.deviceMemory` (fallback 4 GiB)
  so the shipped `laneCount`/budget math selects lanes instead of seeing 0
  memory. The shipped cap (`MAX_LANES=4`, `floor(cores/2)`, memory formula) and
  lane dependencies still apply.
- If fewer than 2 lanes qualify, startup fails/times out (10 s handshake), or
  nested workers are unavailable, `runInLanes` returns `null` and the existing
  `inOrder` single-thread path runs unchanged.
- Progress messages already carry multiple running steps; setup UI continues to
  show the running steps and completed count.

## 6. Testing and verification

- Unit tests (`node --test tools/browser/test/`):
  - waitAsync broker loop handles requests/responses and stop wakes cleanly;
    polling fallback remains covered.
  - `setup-deps` handles `broker-open`, serves a second SAB concurrently from
    the same source, and stops all brokers on done/error/cancel.
  - anchor tests for the lane seam; fail loudly when an anchor is missing;
    verify manifest-data sharing, PNG pool disable, phase rejection and the
    Warlock-on-Missiles-lane affinity, including a case where the Missiles lane
    is not the first free lane.
  - worker_threads shim: spawns/initializes, forwards messages/error/exit, and
    rejects mid-run failures; startup failure yields single-thread fallback.
  - existing suite (306 tests) stays green.
- Headless browser verification on the real local classic and D2R folders:
  - two or more steps show `running` simultaneously (lanes actually active),
    no uncaught errors, extraction reaches `done`.
  - output equivalence: compare generation file list + `manifestHash` from a
    single-thread run and a lanes run for the same input (and audio mode),
    including D2R where Warlock must be `installed: true` with the same
    `warlock/` PNGs.
  - cancel and forced worker-failure paths leave active generation untouched.
- Timing: record total extraction and per-step times with lanes disabled vs
  enabled on the same machine; prototype target is the measured broker wakeup
  win plus clear wall-clock reduction on CPU-heavy steps.

## 7. Files likely touched

- `tools/browser/shim/extract/setup-deps.js` (waitAsync broker loop, broker
  registry, options/broker-open handling)
- `tools/browser/shim/extract/extractor.worker.js` (runtime split for host/lane,
  nested worker bridge, lane seam transform, host broker-open post, lane flush)
- `tools/browser/shim/extract/protocol.js` only if broker-open needs helpers
- tests under `tools/browser/test/` (`setup-routes`, new broker/worker tests)
- docs/README notes if behavior/options are exposed.
