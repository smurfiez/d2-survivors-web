# D2 Survivors Browser Port Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run D2 Survivors in a browser only - setup extraction in the browser gating play, the full Electron bridge shimmed, client-side replay verification against the private server, touch-optimized on phones/tablets, with static hosting on Cloudflare Pages and dynamic JS on the user's Linux server.

**Architecture:** The shipped web frontend (`extracted/desktop/dist/web/`) is served untouched except two serve-time transforms (boot-wrapper injection, API-base rewrite). A browser shim implements `d2desktop`/`d2update`/`d2app` over IndexedDB and OPFS; a service worker serves `/d2/*` from OPFS; the shipped `extract-worker.cjs` runs in a Web Worker over a synchronous-FS broker; the replay kit runs in a Web Worker for lease-based verification.

**Tech Stack:** Node 26 (dev harness, tests), vanilla ESM, Web Workers (module), OPFS + `FileSystemSyncAccessHandle`, SharedArrayBuffer/Atomics, service worker, IndexedDB, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-24-browser-port-design.md` (build pin 2026.1222.1 - the plan argues from the spec, read both).

## Global Constraints

- **Exclusively browser runtime.** No Electron main, Node, native binary or local helper process for game logic. Node is only the static origin, dev proxy and test runner.
- **Never edit the shipped game files on disk.** Only serve-time transforms of the served copy (boot wrapper, API base). Each transform throws if its anchor is missing (a game update must fail loudly, not serve a broken page).
- **Fork.** The fork owns its build id, protocol and auth; stock build 2026.1222.1 is only the starting point (`extracted/` stays the unmodified reference). Version matching is an online-only concern: offline play runs whatever data the player has; online requires the client's fork build to equal the server's accepted build.
- **COOP/COEP only on `/setup.html`** (SharedArrayBuffer for extraction). Never on `/play/` - Turnstile and third-party scripts break under COEP.
- **Data kinds.** `d2/*.json` always comes from the server (never stored in or read from local storage). Assets (bin/png/audio/fonts) are local-first: OPFS when present, else the account's server copy, and only for an account that extracted once (legal requirement).
- **Account file archive is shared and content-addressed** by manifest hash; an account holds a reference, not a copy.
- **Touch is injected, never bundled:** `shim/touch.css` + `shim/touch.js` from the shim.
- **No `afconvert` anywhere.** Browser audio is WAV or WebCodecs.
- **Deployment split:** Cloudflare Pages serves all static files (client origin); the Linux server runs only dynamic JS (private server: auth, replay leases, file endpoints, CORS). No impersonation of the stock API.
- **Repo rules:** no CI/lint; JS tests with `node --test`; bot stays unittest; commit prefixes `feat(browser):`/`fix(browser):`/`docs:`; stage only the task's paths.
- **TDD override (AGENTS.md):** this repo skips TDD. Each task implements first, then writes and runs its tests.
- **macOS dev machine, Node 26.** Chromium primary; Safari/Firefox best-effort; iOS has no directory picker (import path).

## Review Focus

Each line is the failure mode most likely to bite a user, and the task whose tests pin it:

1. **A game update moves the script tag or the API constant** → the transform must throw, not silently serve the old behavior (Tasks 2, 14).
2. **The game reads a save before the IndexedDB mirror is ready** (sync-shaped `saveCopy`/`saveCopies`/`graves`) → boot awaits `initShim()` before the game module loads (Tasks 4, 5, 6).
3. **`/d2/*` served from a half-written OPFS tree after a re-extract** → manifest-versioned tree, activated atomically, service worker serves only the active manifest (Tasks 3, 17, 19).
4. **A replay lease is taken and the worker dies without a verdict** → lease always dropped on exit/timeout with `again` backoff (Tasks 11, 12).
5. **COOP/COEP leaks onto the game page** → Turnstile and third-party scripts break (Task 19).
6. **Cross-origin API calls without CORS/credentials** → 401 loop; proxy sets the headers, shim sends credentials (Tasks 14, 15).

## File Structure

All new code lives under `tools/browser/`; the private-server additions under `d2s/`.

```
tools/browser/
  serve.mjs                     # dev harness: routes, transforms, dev proxy, replay fixture
  lib/
    routes.mjs                  # pathname -> served file + content type
    transform.mjs               # transformPlayHtml, rewriteApiBase
    proxy.mjs                   # dev proxy to the private server
    zip.mjs                     # stored/deflate zip read/write (DecompressionStream)
  shim/
    boot.js                     # await initShim(); gate; import the game module
    index.js                    # initShim(): storage mirror, OPFS marker, bridges, touch, replays
    storage.js                  # IndexedDB backend + memory mirror
    idb.js                      # tiny IndexedDB promise wrapper
    bridge-app.js               # d2app
    bridge-update.js            # d2update
    bridge-desktop.js           # d2desktop (setup)
    online.js                   # online / sign-in / token
    signin.html                 # OAuth return page (reads #d2s-signin hash)
    replay.worker.js            # module worker running the kit
    replay-manager.js           # lease/kit/run/submit/drop/again state machine
    kit-vfs.js                  # kit pack parse + in-memory VFS
    opfs.js                     # OPFS helpers + manifest
    files.js                    # manifest build/hash, archive export/import, local-first choice
    sw.js                       # service worker: /d2/* from OPFS
    seed.html / seed.js         # dev-only OPFS import (zip)
    touch.css / touch.js        # touch layer
    node/                       # fs, path, url, zlib, timers, os, worker_threads, child_process, readline, crypto, process
    extract/
      broker.worker.js          # async directory source <-> SharedArrayBuffer
      protocol.js               # request/response codec
      extractor.worker.js       # runs the shipped extract-worker.cjs
      opfs-writer.js            # sync writes to OPFS
      dir-source.js             # FileSystemDirectoryHandle / webkitdirectory input
  test/                         # node --test files, one per lib unit
d2s/                            # private-server additions (replay lease, file archive, CORS)
```

`node --test tools/browser/test/` runs the JS suite. Browser checks are named per task and use agent-browser or the browser tool.

## Swarm Execution

Every task is self-contained: dispatch a fresh subagent with (a) its task section, (b) the Global Constraints, (c) the spec path, (d) its mailboard name (`mailboard.join("<name>", "<role>")`), and nothing else. The task's **Files** list is its write scope; everything else is read-only.

Rules:
- Run a task only when its **Depends on** line is done.
- Tasks in the same wave have disjoint file sets and run in parallel.
- No two live tasks share a file; where integration would force a shared file, exactly one task owns it (`shim/index.js` is Task 4's, `serve.mjs` is edited by one task per wave).
- Each task ends with its tests passing and a path-scoped commit; a subagent that cannot finish reports the failing command and its output instead of guessing.

| Wave | Tasks (parallel) |
|---|---|
| 1 | 1, 3, 5, 9, 10, 12, 16, 17, 20 |
| 2 | 2, 6, 11, 18, 21 |
| 3 | 4, 7, 13, 15 |
| 4 | 14, 19 |
| 5 | 8 |
| 6 | 22 |

---

### Task 1: Static dev harness

**Depends on:** none.

**Files:**
- Create: `tools/browser/lib/routes.mjs`
- Create: `tools/browser/serve.mjs`
- Test: `tools/browser/test/routes.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `resolveRoute(pathname: string): { file: string, type: string } | null`; `serve.mjs` CLI `node tools/browser/serve.mjs [--port 5299]`.

- [ ] **Step 1: Implement `tools/browser/lib/routes.mjs`**

Prefix table (repo root = `process.cwd()`, all under it):

| pathname | file |
|---|---|
| `/`, `/play`, `/play/`, `/play/*` | `extracted/desktop/dist/web/play/` (`/` -> `index.html`, dirs -> `index.html`) |
| `/assets/*` | `extracted/desktop/dist/web/assets/` |
| `/download/*`, `/wiki/*` | same under `web/` |
| `/favicon-32.png`, `/favicon-48.png`, `/icon-512.png`, `/apple-touch-icon.png`, `/manifest.json`, `/changelog.json`, `/site.json`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/fonts-ko/*`, `/fonts-zh/*`, `/fonts-zh-tw/*` | `extracted/desktop/dist/web/` |
| `/kit/*` | `extracted/desktop/dist/replay-kit/` |
| `/extract-worker.cjs` | `extracted/desktop/dist/extract-worker.cjs` |
| `/shim/*`, `/boot.js`, `/sw.js` | `tools/browser/shim/` (`/boot.js` -> `boot.js`, `/sw.js` -> `sw.js`) |

Content types: `.html` text/html, `.js`/`.mjs` text/javascript, `.css` text/css, `.json` application/json, `.png` image/png, `.woff2` font/woff2, `.gz` application/gzip, `.otf` font/otf, else `application/octet-stream`. Reject any path containing `..` or NUL, and any resolved path outside the root (`null`).

- [ ] **Step 2: Write `tools/browser/test/routes.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { resolveRoute } from "../lib/routes.mjs";

test("maps the game page and assets", () => {
  assert.equal(resolveRoute("/play/index.html").file, "extracted/desktop/dist/web/play/index.html");
  assert.equal(resolveRoute("/play/").file, "extracted/desktop/dist/web/play/index.html");
  assert.equal(resolveRoute("/assets/game-CDVx6gyk.js").type, "text/javascript");
  assert.equal(resolveRoute("/kit/kit.json").file, "extracted/desktop/dist/replay-kit/kit.json");
  assert.equal(resolveRoute("/boot.js").file, "tools/browser/shim/boot.js");
});
test("refuses traversal and unknown paths", () => {
  assert.equal(resolveRoute("/../etc/passwd"), null);
  assert.equal(resolveRoute("/assets/../../etc/passwd"), null);
  assert.equal(resolveRoute("/nope"), null);
});
```

- [ ] **Step 3: Implement `tools/browser/serve.mjs`**

Zero-dep `node:http` server: parse `--port`, call `resolveRoute`, `fs.readFile`, 200 with the content type or 404. Log the URL. SIGINT exits.

- [ ] **Step 4: Run the tests and the server**

Run: `node --test tools/browser/test/routes.test.mjs` → PASS.
Run: `node tools/browser/serve.mjs &` then `curl -sI http://127.0.0.1:5299/play/index.html` → `200` and `content-type: text/html`.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/lib/routes.mjs tools/browser/serve.mjs tools/browser/test/routes.test.mjs
git commit -m "feat(browser): static dev harness for the web bundle"
```

---

### Task 2: Serve-time HTML transform

**Depends on:** Task 1 (serve.mjs).

**Files:**
- Create: `tools/browser/lib/transform.mjs`
- Modify: `tools/browser/serve.mjs` (apply the transform to `/play/index.html`)
- Test: `tools/browser/test/transform.test.mjs`

**Interfaces:**
- Consumes: `resolveRoute` (Task 1).
- Produces: `transformPlayHtml(html: string): string`.

- [ ] **Step 1: Implement `transformPlayHtml(html)`**

Match `/<script type="module" crossorigin src="(\.\.\/assets\/game-[A-Za-z0-9_-]+\.js)"><\/script>/`. Replace it with:

```html
<script>window.__d2GameModule = "/assets/game-<hash>.js";</script>
<script type="module" src="/boot.js"></script>
```

(`../assets/...` -> `/assets/...`.) If the pattern is not found exactly once, `throw new Error("transformPlayHtml: game script tag not found - game build changed")`.

- [ ] **Step 2: Write `tools/browser/test/transform.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformPlayHtml } from "../lib/transform.mjs";

const REAL = "extracted/desktop/dist/web/play/index.html";

test("wraps the real game page", () => {
  const out = transformPlayHtml(readFileSync(REAL, "utf8"));
  assert.match(out, /window\.__d2GameModule = "\/assets\/game-[A-Za-z0-9_-]+\.js"/);
  assert.match(out, /<script type="module" src="\/boot\.js"><\/script>/);
  assert.ok(!out.includes('src="../assets/game-'));
});
test("throws when the anchor is missing", () => {
  assert.throws(() => transformPlayHtml("<html></html>"), /game script tag not found/);
});
```

- [ ] **Step 3: Wire into `serve.mjs`** - for `/play/index.html`, read the file, apply the transform, send `text/html`.

- [ ] **Step 4: Run**

Run: `node --test tools/browser/test/transform.test.mjs` → PASS.
Run: `curl -s http://127.0.0.1:5299/play/` with the server up → contains `/boot.js`, not `../assets/game-`.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/lib/transform.mjs tools/browser/serve.mjs tools/browser/test/transform.test.mjs
git commit -m "feat(browser): inject the boot wrapper into the served game page"
```

---

### Task 3: Service worker `/d2/*` (JSON from server, assets from OPFS), zip helper, seed page

**Depends on:** none (its browser check uses the Task 1 server).

**Files:**
- Create: `tools/browser/lib/zip.mjs`
- Create: `tools/browser/shim/opfs.js`
- Create: `tools/browser/shim/sw.js`
- Create: `tools/browser/shim/seed.html`
- Create: `tools/browser/shim/seed.js`
- Test: `tools/browser/test/zip.test.mjs`
- Test: `tools/browser/test/opfs-paths.test.mjs`

**Interfaces:**
- Consumes: routes (Task 1).
- Produces: `readZip(bytes: Uint8Array): Promise<Array<{ name: string, data: Uint8Array }>>`, `writeZip(entries): Uint8Array`; `d2OpfsPath(urlPath: string): string` (`/d2/items.json` -> `d2/items.json`); `isDataJson(urlPath: string): boolean` (pathname ends in `.json`); `MANIFEST_PATH = "d2/.d2s-manifest.json"`; `readManifest(root)` / `writeManifest(root, { build, manifestHash, at })` (atomic: write temp handle then rename not possible in OPFS - write the manifest last, after all data files, so a half tree has no marker).

- [ ] **Step 1: Implement `lib/zip.mjs`**

Parse the end-of-central-directory, central directory and local headers; support method 0 (stored) and 8 (deflate) via `DecompressionStream("deflate-raw")`. `writeZip` writes stored entries only (dev/fixtures).

- [ ] **Step 2: Implement `shim/opfs.js`**

`d2OpfsPath`: strip a leading `/d2/`, prefix `d2/`, reject `..`. `isDataJson`: true for any `/d2/*.json` URL. `readManifest(root)`: `root.getFileHandle(MANIFEST_PATH).getFile()` -> JSON or null. `writeManifest(root, m)`: write the marker LAST.

- [ ] **Step 3: Implement `shim/sw.js`**

Install/activate skip waiting + claim. On `fetch` for same-origin `/d2/*`:
- if `isDataJson(path)` -> `return` (let the network/server answer; never read from or write to local storage);
- else read the manifest; if absent respond `404`; else map `d2OpfsPath` to OPFS and serve with the content type by extension; miss -> if an account manifest is configured (Task 8), `fetch` the server URL with the token, else `404`.

Everything else: `return` (network).

- [ ] **Step 4: Implement the seed page**

`seed.html`: `<input type="file" accept=".zip">` + status text. `seed.js`: read the zip, get the OPFS root, write each entry under `d2/`, then write the manifest `{build: "dev", manifestHash: "seed", at: Date.now()}` last (via `navigator.serviceWorker` not needed - just OPFS). This is the dev-only file source.

- [ ] **Step 5: Write the tests**

```js
// zip.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readZip, writeZip } from "../lib/zip.mjs";

test("round-trips stored entries", async () => {
  const entries = [{ name: "a/b.json", data: new TextEncoder().encode("{\"x\":1}") }];
  const parsed = await readZip(writeZip(entries));
  assert.deepEqual(parsed.map((e) => e.name), ["a/b.json"]);
  assert.equal(new TextDecoder().decode(parsed[0].data), "{\"x\":1}");
});
```

```js
// opfs-paths.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { d2OpfsPath } from "../shim/opfs.js";

test("maps /d2 urls into the OPFS tree", () => {
  assert.equal(d2OpfsPath("/d2/items.json"), "d2/items.json");
  assert.equal(d2OpfsPath("/d2/a/b.png"), "d2/a/b.png");
  assert.throws(() => d2OpfsPath("/d2/../x"));
});
```

- [ ] **Step 6: Run**

Run: `node --test tools/browser/test/zip.test.mjs tools/browser/test/opfs-paths.test.mjs` → PASS.

- [ ] **Step 7: Commit**

```bash
git add tools/browser/lib/zip.mjs tools/browser/shim/opfs.js tools/browser/shim/sw.js tools/browser/shim/seed.html tools/browser/shim/seed.js tools/browser/test/zip.test.mjs tools/browser/test/opfs-paths.test.mjs
git commit -m "feat(browser): OPFS-backed /d2 service worker with a dev seed page"
```

---

### Task 4: Boot wrapper and the first browser boot

**Depends on:** Tasks 2 and 3.

**Files:**
- Create: `tools/browser/shim/boot.js`
- Create: `tools/browser/shim/index.js` (skeleton in this task; filled by Tasks 5-7)
- Modify: `tools/browser/shim/sw.js`? no.
- Test: `tools/browser/test/gate.test.mjs`

**Interfaces:**
- Consumes: `transformPlayHtml` (Task 2), `readManifest` (Task 3).
- Produces: `initShim(): Promise<boolean>` (true = files present, false = gate); `shouldGate(manifest: unknown): boolean`.

- [ ] **Step 1: Implement `shim/index.js`**

```js
import { readManifest } from "./opfs.js";
export const shouldGate = (manifest) => !manifest || !manifest.manifestHash;
export async function initShim() {
  const root = await navigator.storage.getDirectory();
  const manifest = await readManifest(root);
  // Task 5 fills the storage mirror here; Task 6/7 install the bridges.
  return !shouldGate(manifest);
}
```

- [ ] **Step 2: Implement `shim/boot.js`**

```js
import { initShim } from "/shim/index.js";
const ok = await initShim();
if (!ok) location.replace("/setup.html");
else import(window.__d2GameModule);
```

- [ ] **Step 3: Write `tools/browser/test/gate.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { shouldGate } from "../shim/index.js";

test("gates until a manifest exists", () => {
  assert.equal(shouldGate(null), true);
  assert.equal(shouldGate({}), true);
  assert.equal(shouldGate({ manifestHash: "abc" }), false);
});
```

- [ ] **Step 4: Run the unit test and the browser boot**

Run: `node --test tools/browser/test/gate.test.mjs` → PASS.
Browser check (agent-browser or the browser tool), server up:
1. Open `http://127.0.0.1:5299/play/` -> redirected to `/setup.html` (until Task 17 serves it, expect a 404 page - the redirect itself is the pass).
2. Open `http://127.0.0.1:5299/shim/seed.html`, upload a zip made from a real `d2/` data dir, seed.
3. Reload `/play/` -> the game boots to the main menu (console shows no shim errors).

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/boot.js tools/browser/shim/index.js tools/browser/test/gate.test.mjs
git commit -m "feat(browser): boot wrapper with the extraction gate"
```

### Task 5: Storage mirror (IndexedDB backend + synchronous mirror)

**Depends on:** none.

**Files:**
- Create: `tools/browser/shim/storage.js`
- Create: `tools/browser/shim/idb.js`
- Test: `tools/browser/test/storage.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `createMirror(backend, timers = { set: setTimeout, clear: clearTimeout })` -> `{ load(): Promise<void>, get(key: string): string | undefined, set(key: string, value: string, urgent?: boolean): void, flush(): Promise<void> }`; `createIdbBackend(dbName = "d2s-web")` -> `{ loadAll(): Promise<Record<string, string>>, put(key: string, value: string): Promise<void> }`.

- [ ] **Step 1: Implement `shim/storage.js`**

`createMirror`: `load()` awaits `backend.loadAll()` into a `Map`; `get` reads the map synchronously; `set` updates the map immediately and queues a `backend.put` per key (coalesced; flushed after 250 ms unless `urgent`, which flushes now); `flush()` awaits all queued puts. This is what makes the sync-shaped bridge methods (`saveCopy`, `saveCopies`, `graves`) answer without awaiting IndexedDB.

- [ ] **Step 2: Implement `shim/idb.js`**

Promise wrapper for `indexedDB.open(dbName)`, one object store `kv`; `loadAll` -> `getAllKeys` + `getAll`; `put` -> a readwrite transaction. Export `createIdbBackend`.

- [ ] **Step 3: Write `tools/browser/test/storage.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { createMirror } from "../shim/storage.js";

function fakeBackend() {
  const puts = [];
  return { puts, loadAll: async () => ({ save: "old" }), put: async (k, v) => { puts.push([k, v]); } };
}
test("loads, coalesces writes, flushes urgently", async () => {
  const timers = { set: (fn) => { timers.fn = fn; return 1; }, clear: () => {} };
  const backend = fakeBackend();
  const mirror = createMirror(backend, timers);
  await mirror.load();
  assert.equal(mirror.get("save"), "old");
  mirror.set("save", "a");
  mirror.set("save", "b");
  assert.equal(mirror.get("save"), "b");
  await mirror.flush();
  assert.deepEqual(backend.puts, [["save", "b"]]);
  mirror.set("save", "c", true);
  await mirror.flush();
  assert.deepEqual(backend.puts.at(-1), ["save", "c"]);
});
```

- [ ] **Step 4: Run**

Run: `node --test tools/browser/test/storage.test.mjs` → PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/storage.js tools/browser/shim/idb.js tools/browser/test/storage.test.mjs
git commit -m "feat(browser): synchronous storage mirror over IndexedDB"
```

---

### Task 6: The `d2app` bridge

**Depends on:** Task 5 (storage interfaces).

**Files:**
- Create: `tools/browser/shim/bridge-app.js`
- Test: `tools/browser/test/bridge-app.test.mjs`

**Interfaces:**
- Consumes: `createMirror` (Task 5).
- Produces: `installAppBridge(target: Window, deps: AppDeps): void` with `AppDeps = { mirror, locale: () => string, fullscreen: { is(): boolean, set(on: boolean): void, on(fn: (on: boolean) => void): void }, online: { request(base: string, build: string, method: string, path: string, body: unknown): Promise<unknown>, signIn(base: string, build: string, provider: string, lang: string): Promise<void>, cancel(): void }, replays: (state: unknown) => void, facts: () => object, report: (body: unknown) => void }`.

- [ ] **Step 1: Implement `installAppBridge`**

Set `target.d2app` to exactly these methods (behavior per the design's table):
`saveCopy()`, `saveCopies()`, `persist(urgent, text)`, `graves()`, `keepGraves(text)`, `font()`, `fontFailed()`, `systemLocale()`, `fullScreen()`, `setFullScreen(on)`, `onFullScreen(fn)`, `online(base, build, method, path, body)`, `onlineSignIn(base, build, provider, lang)`, `onlineSignInCancel()`, `replays(state)`, `quit()`, `reextract()`, `facts()`, `report(body)`.

Storage keys: `saveCopy`, `saveCopies`, `save`, `graves`, `font`, `session`. `saveCopies()` returns `JSON.parse(mirror.get("saveCopies") ?? "[]")`; `persist(urgent, text)` stores `save` (or flushes when `text` is undefined); `quit()` calls `target.close()`; `reextract()` calls `target.location.assign("/setup.html")`.

- [ ] **Step 2: Write `tools/browser/test/bridge-app.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { createMirror } from "../shim/storage.js";
import { installAppBridge } from "../shim/bridge-app.js";

const fakeTarget = () => ({ closeCalled: false, close() { this.closeCalled = true; },
  location: { assigned: null, assign(p) { this.assigned = p; } } });
const fakeDeps = (mirror) => ({ mirror, locale: () => "en-US",
  fullscreen: { is: () => false, set() {}, on() {} },
  online: { request: async () => ({ ok: true }), signIn: async () => {}, cancel() {} },
  replays() {}, facts: () => ({ platform: "web" }), report() {} });

test("persist is answered synchronously from the mirror", async () => {
  const backend = { loadAll: async () => ({}), put: async () => {} };
  const mirror = createMirror(backend); await mirror.load();
  const target = fakeTarget();
  installAppBridge(target, fakeDeps(mirror));
  target.d2app.persist(true, "SAVE");
  assert.equal(target.d2app.saveCopy(), "SAVE");
  target.d2app.keepGraves("g");
  assert.equal(target.d2app.graves(), "g");
  assert.equal(target.d2app.systemLocale(), "en-US");
  target.d2app.reextract();
  assert.equal(target.location.assigned, "/setup.html");
});
```

- [ ] **Step 3: Run**

Run: `node --test tools/browser/test/bridge-app.test.mjs` → PASS.

- [ ] **Step 4: Commit**

```bash
git add tools/browser/shim/bridge-app.js tools/browser/test/bridge-app.test.mjs
git commit -m "feat(browser): d2app bridge over the storage mirror"
```

---

### Task 7: `d2update` and `d2desktop` bridges

**Depends on:** Task 5 (storage interfaces).

**Files:**
- Create: `tools/browser/shim/bridge-update.js`
- Create: `tools/browser/shim/bridge-desktop.js`
- Test: `tools/browser/test/bridge-desktop.test.mjs`

**Interfaces:**
- Consumes: nothing beyond injected deps.
- Produces: `installUpdateBridge(target: Window): void`; `installDesktopBridge(target: Window, deps: DesktopDeps): void` with `DesktopDeps = { state(): object, pickFolder(): Promise<unknown>, prepare(dir: string): Promise<boolean>, extract(dir: string, onProgress: (p: unknown) => void): Promise<void>, cancel(): Promise<void>, play(): void, report(body: unknown): void, navigate(path: string): void }`.

- [ ] **Step 1: Implement `installUpdateBridge`**

`target.d2update = { state, setCheck, restart, onStatus }`. Read the `update:state` handler in `extracted/desktop/dist/main.cjs` and return the same keys with up-to-date values; `restart` reloads; `onStatus` stores the listener and never fires.

- [ ] **Step 2: Implement `installDesktopBridge`**

`target.d2desktop = { state, pickFolder, prepare, extract, cancel, play, onProgress, report }`: `state`/`pickFolder`/`prepare`/`cancel`/`report` delegate to deps; `extract(dir)` delegates with the registered progress listener; `onProgress(fn)` registers it; `play()` calls `deps.play()`.

- [ ] **Step 3: Write `tools/browser/test/bridge-desktop.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { installDesktopBridge } from "../shim/bridge-desktop.js";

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
```

- [ ] **Step 4: Run**

Run: `node --test tools/browser/test/bridge-desktop.test.mjs` → PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/bridge-update.js tools/browser/shim/bridge-desktop.js tools/browser/test/bridge-desktop.test.mjs
git commit -m "feat(browser): d2update and d2desktop bridges"
```

---

### Task 8: Final integration (bridges, serve wiring) and smoke checks

**Depends on:** Tasks 4, 6, 7, 12, 13, 14, 18, 19 and 20.

**Files:**
- Modify: `tools/browser/shim/index.js` and `tools/browser/serve.mjs` (owned by this task from here on)
- Test: `tools/browser/test/init-shim.test.mjs`

**Interfaces:**
- Consumes: `createMirror`/`createIdbBackend` (Task 5), `installAppBridge` (Task 6), `installUpdateBridge`/`installDesktopBridge` (Task 7), `createReplayManager` (Task 12), `createReplayFixture` (Task 13), `rewriteApiBase`/`handleProxy` (Task 14), `createSetupDeps`/`headersFor`/`resolveSetupRoute` (Task 19), `installTouch` (Task 20).
- Produces: `initShim(options = {}): Promise<boolean>`, where `options = { root?: FileSystemDirectoryHandle, target?: Window, installers?: object, backend?: object }` (defaults resolve the real OPFS root, `window`, and the real installers) - the injection seams exist so this function is unit-testable without a browser.

- [ ] **Step 1: Rewire `shim/index.js`**

Load the manifest from OPFS; if gated return false; else build the mirror from the backend (`await mirror.load()`), then install the update/app/desktop bridges and the touch layer (installed only when `shouldEnableTouch`), and start the replay manager (Task 12) with the real transport. All through `options` seams.

- [ ] **Step 2: Wire `serve.mjs`**

Apply `rewriteApiBase` to every served `.js` under `/assets/` with the `--api-base` value; apply `injectBuild` with the `--build` fork id to the transformed play HTML; serve `/setup.html` and `/setup/*` through `resolveSetupRoute` with `headersFor`; route `/v1/*` and `/auth/*` through `handleProxy` when `--api-base` is set; feed `/v1/replays/*` to `createReplayFixture` when `--replay-fixture <dir>` is set; serve `/extract-worker.cjs` per Task 1's table.

- [ ] **Step 3: Write `tools/browser/test/init-shim.test.mjs`**

Use a fake root (`getFileHandle` returning a JSON manifest), a fake backend, and recording installers; assert `initShim(...)` returns true with a manifest, false without, and that the bridge installers ran only when not gated.

- [ ] **Step 4: Run the unit test and the browser smokes**

Run: `node --test tools/browser/test/init-shim.test.mjs` → PASS.
Browser checks, server up:
1. Seed data, open `/play/`, start a run, close the tab, reopen - the save is offered (IndexedDB mirror persisted). No console errors from the shim.
2. With `--replay-fixture`, the replay line leases the fixture job, the worker returns a verdict and the fixture records it (check the server log).
3. With touch emulation, `/play/` has the `d2s-touch` class and the injected stylesheet.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/index.js tools/browser/serve.mjs tools/browser/test/init-shim.test.mjs
git commit -m "feat(browser): final integration of bridges, replay line and serve wiring"
```

---

### Task 9: Kit pack parsing and the in-memory VFS

**Depends on:** none.

**Files:**
- Create: `tools/browser/shim/kit-vfs.js`
- Test: `tools/browser/test/kit-vfs.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `parseKitPack(bytes: Uint8Array): { format: string, build: string, files: Map<string, Uint8Array> }`; `createVfs(files: Map<string, Uint8Array>): { readFileSync(path: string): Uint8Array, existsSync(path: string): boolean, readdirSync(path: string): string[], statSync(path: string): { isFile(): boolean, isDirectory(): boolean, size: number } }`.

- [ ] **Step 1: Read the pack format**

`extracted/desktop/dist/main.cjs` around lines 30824-30973 (`desktop/replayKits.ts`, `tools/replay/kitPack.ts`; search `KIT_FORMAT` / `d2s-replay-kit/1`) defines the pack layout. Parse exactly that; throw `not a replay kit` on a bad header (the game's own message).

- [ ] **Step 2: Implement `shim/kit-vfs.js`**

`parseKitPack` reads the header + file table and returns the files by their kit-relative paths (e.g. `tools/replay/worker.mjs`, `modules.json.gz`, `kit.json`). `createVfs` normalizes paths (leading `/`, POSIX), and serves file reads, directory listings and stats from the same map.

- [ ] **Step 3: Write `tools/browser/test/kit-vfs.test.mjs`**

Build a pack fixture with the header format from Step 1 containing `kit.json` and `tools/replay/worker.mjs`; assert `parseKitPack` round-trips both, and `createVfs` answers `readFileSync("/kit.json")`, `existsSync`, `readdirSync("/tools/replay") === ["worker.mjs"]`, and `statSync("/kit.json").isFile()`.

- [ ] **Step 4: Run**

Run: `node --test tools/browser/test/kit-vfs.test.mjs` → PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/kit-vfs.js tools/browser/test/kit-vfs.test.mjs
git commit -m "feat(browser): replay kit pack parsing and in-memory VFS"
```

---

### Task 10: Browser node shims and the import rewrite

**Depends on:** none.

**Files:**
- Create: `tools/browser/shim/node/fs.js`, `path.js`, `url.js`, `zlib.js`, `timers.js`, `os.js`, `worker_threads.js`, `child_process.js`, `readline.js`, `crypto.js`
- Create: `tools/browser/shim/vendor/fflate.js` (vendored MIT build, kept verbatim with its license header)
- Create: `tools/browser/lib/import-rewrite.mjs`
- Test: `tools/browser/test/import-rewrite.test.mjs`
- Test: `tools/browser/test/node-shims.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `rewriteNodeImports(source: string): string` (maps `from "node:<name>"` and `from "<name>"` for the shimmed names to `/shim/node/<name>.js`; unknown names are left alone); `createFs(vfs): object` (Task 9 VFS -> the fs subset); shims for `path` (POSIX), `url` (`fileURLToPath`, `pathToFileURL`, `URL`), `zlib` (`inflateSync`, `deflateSync`, `gunzipSync` via fflate), `timers`, `os` (`availableParallelism`), `worker_threads` (`parentPort` connected to the worker's message channel, `Worker`), `child_process`/`readline` (throw `not available in the browser`), `crypto` (`createHash("md5"|"sha1"|"sha256")` with sync `update`/`digest`).

- [ ] **Step 1: Vendor fflate**

Copy the MIT single-file build to `shim/vendor/fflate.js` with its license header intact. Nothing else is vendored.

- [ ] **Step 2: Implement the shims and `rewriteNodeImports`**

`rewriteNodeImports` is a pure string transform over `from "<spec>"` / `from "<spec>"` occurrences for the names above; it is applied to the kit worker source before it is imported (Task 11).

- [ ] **Step 3: Write the tests**

```js
// import-rewrite.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { rewriteNodeImports } from "../lib/import-rewrite.mjs";

test("maps node builtins to browser shims", () => {
  const src = 'import { readFileSync } from "node:fs";\nimport path from "path";';
  const out = rewriteNodeImports(src);
  assert.match(out, /from "\/shim\/node\/fs\.js"/);
  assert.match(out, /from "\/shim\/node\/path\.js"/);
});
```

```js
// node-shims.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { gunzipSync } from "../shim/node/zlib.js";
import { createHash } from "../shim/node/crypto.js";
import posix from "../shim/node/path.js";

test("zlib, crypto and path behave like their node counterparts", () => {
  const round = gunzipSync(gzipSync(Buffer.from("hello")));
  assert.equal(Buffer.from(round).toString(), "hello");
  assert.equal(createHash("md5").update("abc").digest("hex"), "900150983cd24fb0d6963f7d28e17f72");
  assert.equal(posix.join("/a", "../b"), "/b");
  assert.equal(posix.posix ? posix.posix.join("/a", "b") : undefined, "/a/b");
});
```

- [ ] **Step 4: Run**

Run: `node --test tools/browser/test/import-rewrite.test.mjs tools/browser/test/node-shims.test.mjs` → PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/node tools/browser/shim/vendor/fflate.js tools/browser/lib/import-rewrite.mjs tools/browser/test/import-rewrite.test.mjs tools/browser/test/node-shims.test.mjs
git commit -m "feat(browser): node builtin shims and import rewrite for the kit"
```

---

### Task 11: The replay worker

**Depends on:** Tasks 9 and 10.

**Files:**
- Create: `tools/browser/shim/replay.worker.js`
- Test: `tools/browser/test/replay-protocol.test.mjs`

**Interfaces:**
- Consumes: `createVfs`/`parseKitPack` (Task 9), `rewriteNodeImports` (Task 10).
- Produces: the module worker protocol - in: `{ type: "run", job: unknown, publicDir: string, d2Dir: string, due: number }`; out: `{ type: "progress", done: number, total: number }`, `{ type: "verdict", verdict: unknown }`, `{ type: "error", message: string }`.

- [ ] **Step 1: Implement `shim/replay.worker.js`**

On `run`: fetch the kit files, build the VFS, install the fs shim, fetch `/kit/tools/replay/worker.mjs`, rewrite its imports, import it from a blob URL, and deliver the job through the `parentPort` shim; forward progress; post the verdict or the error. If the kit never answers by `due`, post an error and exit.

- [ ] **Step 2: Write `tools/browser/test/replay-protocol.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { encodeRun, decodeMessage } from "../shim/replay.worker.js";

test("run envelope round-trips", () => {
  const msg = { type: "run", job: { turns: [] }, publicDir: "/kit/public", d2Dir: "/d2", due: 123 };
  assert.deepEqual(decodeMessage(encodeRun(msg)), msg);
});
```

Export `encodeRun`/`decodeMessage` from the worker file as pure helpers (guarded so importing in Node does not start the worker: only start when `globalThis.postMessage` exists).

- [ ] **Step 3: Run**

Run: `node --test tools/browser/test/replay-protocol.test.mjs` → PASS.

- [ ] **Step 4: Commit**

```bash
git add tools/browser/shim/replay.worker.js tools/browser/test/replay-protocol.test.mjs
git commit -m "feat(browser): replay kit module worker with a fixed message protocol"
```

### Task 12: Replay manager state machine

**Depends on:** none (the worker protocol is fixed in Task 11; this task's tests use fakes).

**Files:**
- Create: `tools/browser/shim/replay-manager.js`
- Test: `tools/browser/test/replay-manager.test.mjs`

**Interfaces:**
- Consumes: nothing at runtime beyond injected deps.
- Produces: `createReplayManager(deps)` -> `{ setState(state: ReplayState): void, stop(): void, pending(): number }`; `ReplayState = { on: boolean, free: boolean, server: string | null, build: string, frameP95: number | null }`; `deps = { transport: { kit(build): Promise<Uint8Array>, lease(): Promise<{ lease: string, job: unknown, due: number }>, verdict(lease: string, verdict: unknown): Promise<{ again?: number }>, drop(lease: string): Promise<void> }, spawn(handlers: { onMessage(m: unknown): void, onExit(): void }): { postMessage(m: unknown): void, terminate(): void }, gate: { ok(frameP95: number | null): boolean }, now(): number, timers: { set(fn, ms): unknown, clear(t): void }, log(line: string): void }`.

- [ ] **Step 1: Read the constants**

`extracted/desktop/dist/main.cjs` lines 30739-31110 (`desktop/replays.ts`): copy the same `ASK_LEAST_MS`, `ASK_AGAIN_ERROR_MS`, `SLOW_RATIO`, `SLOW_MS` values, and the FrameGate behavior.

- [ ] **Step 2: Implement `shim/replay-manager.js`**

Behavior, in order:
1. `setState(state)` merges into the current state and calls `maybeAsk()`.
2. `maybeAsk()` returns unless `on && free && server && !asking && now() >= nextAsk && gate.ok(frameP95)`; otherwise sets `asking`, calls `transport.lease()`.
3. On a lease `{ lease, job, due }`: `spawn()` a worker, `postMessage({ type: "run", job, publicDir, d2Dir, due })`, and set a timer `max(60000, due - now())` that terminates it and drops the lease. One job at a time: `asking` stays true until the job ends (verdict or drop), then `nextAsk` is set before it clears.
4. On a worker verdict: `transport.verdict(lease, verdict)`, then `nextAsk = now() + max(ASK_LEAST_MS, (again ?? 0) * 1000)`.
5. On worker error or exit without a verdict: `transport.drop(lease)`, `nextAsk = now() + ASK_AGAIN_ERROR_MS`.
6. `stop()` terminates workers, drops live leases, clears timers.

- [ ] **Step 3: Write `tools/browser/test/replay-manager.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { createReplayManager } from "../shim/replay-manager.js";

function harness(overrides = {}) {
  const calls = []; let handlers; let clock = 0;
  const transport = { kit: async () => new Uint8Array(), lease: async () => { calls.push("lease"); return { lease: "L1", job: {}, due: 1e9 }; },
    verdict: async (id, v) => { calls.push(["verdict", id, v]); return { again: 5 }; }, drop: async (id) => calls.push(["drop", id]) };
  const mgr = createReplayManager({ transport, spawn: (h) => { handlers = h; return { postMessage() {}, terminate() {} }; },
    gate: { ok: () => true }, now: () => clock, timers: { set: () => 1, clear() {} }, log() {}, ...overrides });
  return { mgr, calls, handlers: () => handlers };
}
test("leases only when on, free and gated", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: false, server: "s", build: "b", frameP95: 16 });
  await Promise.resolve();
  assert.deepEqual(h.calls, []);
  h.mgr.setState({ free: true });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(h.calls, ["lease"]);
});
test("submits a verdict", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await new Promise((r) => setTimeout(r, 0));
  h.handlers().onMessage({ type: "verdict", verdict: { ok: true } });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(h.calls[1], ["verdict", "L1", { ok: true }]);
});
test("drops a lease when the worker exits without a verdict", async () => {
  const h = harness();
  h.mgr.setState({ on: true, free: true, server: "s", build: "b", frameP95: 16 });
  await new Promise((r) => setTimeout(r, 0));
  h.handlers().onExit();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(h.calls.at(-1), ["drop", "L1"]);
});
```

- [ ] **Step 4: Run**

Run: `node --test tools/browser/test/replay-manager.test.mjs` → PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/replay-manager.js tools/browser/test/replay-manager.test.mjs
git commit -m "feat(browser): replay lease manager state machine"
```

---

### Task 13: Replay fixture endpoints (dev harness module)

**Depends on:** Tasks 1, 11, 12.

**Files:**
- Create: `tools/browser/lib/replay-fixture.mjs`
- Test: `tools/browser/test/replay-fixture.test.mjs`

**Interfaces:**
- Consumes: the worker protocol (Task 11).
- Produces: `createReplayFixture(dir: string)` -> `{ handle(req: { method: string, url: string, body?: string }, res): boolean, verdicts: Array<{ lease: string, verdict: unknown }> }` implementing the four endpoints from `main.cjs` (31043-31110) against a fixture dir: `GET /v1/replays/kit/:build` (kit pack bytes), `POST /v1/replays/lease` (`{ lease, job, due }` from `job.json`), `POST /v1/replays/lease/:id` (`{ verdict }` -> record, answer `{ again: 5 }`), `POST /v1/replays/lease/:id/drop`.

- [ ] **Step 1: Implement `lib/replay-fixture.mjs`**

Read `job.json` from the fixture dir at start; lease ids are `1`, `2`, ...; `due` is now + 60 s. `handle` returns `true` when it answered a `/v1/replays/*` request, `false` otherwise. The fixture kit pack is whatever bytes are in `dir/kit.pack`.

- [ ] **Step 2: Write `tools/browser/test/replay-fixture.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createReplayFixture } from "../lib/replay-fixture.mjs";

const res = () => ({ status: 0, body: "", writeHead(s) { this.status = s; }, end(b = "") { this.body = b; } });
test("leases a job and records its verdict", () => {
  const dir = mkdtempSync(join(tmpdir(), "fix-"));
  writeFileSync(join(dir, "job.json"), JSON.stringify({ turns: [] }));
  writeFileSync(join(dir, "kit.pack"), "KIT");
  const fx = createReplayFixture(dir);
  const r1 = res(); assert.equal(fx.handle({ method: "POST", url: "/v1/replays/lease" }, r1), true);
  const lease = JSON.parse(r1.body);
  assert.equal(lease.lease, "1");
  const r2 = res(); fx.handle({ method: "POST", url: "/v1/replays/lease/1" , body: JSON.stringify({ verdict: { ok: true } }) }, r2);
  assert.deepEqual(fx.verdicts[0], { lease: "1", verdict: { ok: true } });
  assert.deepEqual(JSON.parse(r2.body), { again: 5 });
});
```

- [ ] **Step 3: Run**

Run: `node --test tools/browser/test/replay-fixture.test.mjs` → PASS.

- [ ] **Step 4: Commit**

```bash
git add tools/browser/lib/replay-fixture.mjs tools/browser/test/replay-fixture.test.mjs
git commit -m "feat(browser): dev replay lease fixture endpoints"
```

---

### Task 14: API base rewrite and dev proxy

**Depends on:** Tasks 1 and 2.

**Files:**
- Modify: `tools/browser/lib/transform.mjs`
- Modify: `tools/browser/test/transform.test.mjs`
- Create: `tools/browser/lib/proxy.mjs`
- Test: `tools/browser/test/proxy.test.mjs`

**Interfaces:**
- Consumes: the served JS sources (Task 1), `transformPlayHtml` (Task 2).
- Produces: `rewriteApiBase(source: string, base: string): string`; `injectBuild(html: string, build: string): string` (inserts `<script>window.__d2Build = "<build>";</script>` before the boot script tag; throws if the boot tag is absent); `handleProxy(req, res, options: { upstream: string, corsOrigin: string }): Promise<void>`.

- [ ] **Step 1: Implement `rewriteApiBase`**

Replace every `https://api.d2survivors.lol` in `source` with `base` (trimmed trailing slash). If `base` differs from the stock constant and the source contains no occurrence, throw `Error("rewriteApiBase: API constant not found - game build changed")`. Applied by serve.mjs to every served `.js` from `web/assets/` (wired in Task 8).

- [ ] **Step 2: Extend `tools/browser/test/transform.test.mjs`**

```js
import { rewriteApiBase, injectBuild } from "../lib/transform.mjs";
test("rewrites the API base and throws when the anchor is gone", () => {
  const src = 'const a = "https://api.d2survivors.lol/v1/x"; const b = "https://api.d2survivors.lol";';
  assert.equal((rewriteApiBase(src, "https://play.example.com").match(/https:\/\/play\.example\.com/g) ?? []).length, 2);
  assert.throws(() => rewriteApiBase("no constant", "https://play.example.com"), /API constant not found/);
});
test("injects the fork build id before the boot script", () => {
  const out = injectBuild('<script type="module" src="/boot.js"></script>', "1.0.0");
  assert.match(out, /window\.__d2Build = "1\.0\.0"/);
  assert.ok(out.indexOf("__d2Build") < out.indexOf("/boot.js"));
  assert.throws(() => injectBuild("<html></html>", "1.0.0"));
});
```

- [ ] **Step 3: Implement `lib/proxy.mjs`**

Forward the method, path, query, headers (minus `host`), and body to `upstream` with `http.request`, add `Access-Control-Allow-Origin: corsOrigin`, `Access-Control-Allow-Credentials: true`, `Access-Control-Allow-Headers: authorization, content-type, x-d2s-build`, answer `OPTIONS` with `204`, and pass the upstream status, headers (minus hop-by-hop and CORS duplicates) and body back.

- [ ] **Step 4: Write `tools/browser/test/proxy.test.mjs`**

Start a local upstream `http.createServer` that echoes `{ method, url, auth: req.headers.authorization }`; start the proxy's own server around `handleProxy`; fetch through it; assert the echo and the CORS headers.

- [ ] **Step 5: Run**

Run: `node --test tools/browser/test/transform.test.mjs tools/browser/test/proxy.test.mjs` → PASS.

- [ ] **Step 6: Commit**

```bash
git add tools/browser/lib/transform.mjs tools/browser/lib/proxy.mjs tools/browser/test/transform.test.mjs tools/browser/test/proxy.test.mjs
git commit -m "feat(browser): API base rewrite and CORS dev proxy"
```

---

### Task 15: Sign-in and session token (the d2s web sign-in contract)

**Depends on:** Task 5 (storage interfaces).

**Files:**
- Create: `tools/browser/shim/online.js`
- Test: `tools/browser/test/online.test.mjs`

**Interfaces:**
- Consumes: `mirror` (Task 5). Reads the private server's contract in the `feat/private-server` worktree: `d2s/src/auth/oauth.mjs`, `d2s/src/auth/codes.mjs`, `d2s/src/api/account.mjs`.
- Produces: `createOnline(deps)` -> the `AppDeps.online` object (`request`, `signIn`, `cancel`); `parseSignInHash(hash: string): { code: string } | { error: string } | null`; `createVerifier(): string`; `challenge(verifier: string): Promise<string>` (SHA-256 of the verifier, base64url); `exchangeCode({ fetch, base, code, verifier }): Promise<{ token: string }>` (POST `/v1/auth/handoff` `{code, verifier, session: "bearer"}`); `onlineBuildState(clientBuild: string, serverBuild: string | null): "ok" | "mismatch"` (online-only check: callers disable online and prompt a `d2update.restart()` reload on mismatch; offline ignores it).

The private server's browser flow (already implemented): `GET ${base}/auth/${provider}/start?to=${encodeURIComponent(pageUrl)}&app=${challenge}` (the page origin must be in the server's `D2S_WEB_ORIGINS`; `to` is the signed-in return page, e.g. `https://<client-origin>/shim/signin.html`); the server redirects back to that page with the result in the URL **fragment** (`#d2s-signin=<code>` or `#d2s-signin-error=<error>`); the client then POSTs the code and its PKCE verifier to `/v1/auth/handoff` and stores the returned bearer token.

- [ ] **Step 1: Implement `shim/online.js`**

`createVerifier()`: 32 random bytes base64url. `challenge(verifier)`: `crypto.subtle.digest("SHA-256", utf8(verifier))` base64url. `parseSignInHash`: read `location.hash`, `#d2s-signin=<code>` -> `{code}`, `#d2s-signin-error=<e>` -> `{error}`, else null. `signIn(base, build, provider)`: store `verifier` in sessionStorage, build the page URL as `origin + "/shim/signin.html"`, `location.assign(base + "/auth/" + provider + "/start?to=" + encodeURIComponent(page) + "&app=" + await challenge(verifier))`. `request(base, build, method, path, body)`: `fetch(base + path, {...})` with `Authorization: Bearer <token>`, `x-d2s-build: build`, JSON body; on `401` clear the stored token. `cancel()`: clears the pending verifier. `signin.html` (a tiny page under `/shim/`): `parseSignInHash(location.hash)` -> on code, `exchangeCode` -> store `session.token` in the mirror -> `location.replace("/play/")`; on error, show it and link back.

- [ ] **Step 2: Write `tools/browser/test/online.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { parseSignInHash, challenge, onlineBuildState } from "../shim/online.js";

test("parses the sign-in hash the d2s server returns", () => {
  assert.deepEqual(parseSignInHash("#d2s-signin=abc"), { code: "abc" });
  assert.deepEqual(parseSignInHash("#d2s-signin-error=cancelled"), { error: "cancelled" });
  assert.equal(parseSignInHash(""), null);
});
test("the challenge is the base64url SHA-256 of the verifier", async () => {
  assert.equal(await challenge("hello"), "LPJNul-wow4m6DsqxbninhsWHlwfp0JecwQzYpOLmCQ");
});
test("build matching is online-only", () => {
  assert.equal(onlineBuildState("1.0.0", "1.0.0"), "ok");
  assert.equal(onlineBuildState("1.0.0", "1.0.1"), "mismatch");
});
```

Plus a `request` test with a fake fetch: assert the headers, and that a `401` clears the stored token.

- [ ] **Step 3: Run**

Run: `node --test tools/browser/test/online.test.mjs` → PASS.

- [ ] **Step 4: Commit**

```bash
git add tools/browser/shim/online.js tools/browser/shim/signin.html tools/browser/test/online.test.mjs
git commit -m "feat(browser): online session and d2s web sign-in"
```

### Task 16: Sync-FS broker protocol (extraction input)

**Depends on:** none.

**Files:**
- Create: `tools/browser/shim/extract/protocol.js`
- Test: `tools/browser/test/broker-protocol.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: a fixed SharedArrayBuffer layout and codec - `createView(sab)` -> `{ i32: Int32Array, u8: Uint8Array }`; `encodeRequest(view, { op, path, offset, length })`; `decodeRequest(view)`; `encodeResponse(view, { status, data })`; `decodeResponse(view)`; ops `READ = 1`, `STAT = 2`, `READDIR = 3`.

Layout (bytes): 32-byte Int32 header `[state, op, status, pathLen, offsetLo, offsetHi, length, dataLen]`, then the path bytes, then the payload region. `state` is 0 idle, 1 request, 2 response - the extractor worker polls it through `Atomics.wait`.

- [ ] **Step 1: Implement `shim/extract/protocol.js`**

UTF-8 path encode/decode via `TextEncoder`/`TextDecoder`; 64-bit offset as `offsetLo`/`offsetHi`; bounds-check every field against the SAB length and throw on overflow.

- [ ] **Step 2: Write `tools/browser/test/broker-protocol.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { createView, encodeRequest, decodeRequest, encodeResponse, decodeResponse, READ } from "../shim/extract/protocol.js";

test("requests and responses round-trip in the shared buffer", () => {
  const view = createView(new SharedArrayBuffer(1024));
  encodeRequest(view, { op: READ, path: "/Data/a.data", offset: 2 ** 33, length: 4096 });
  assert.deepEqual(decodeRequest(view), { op: READ, path: "/Data/a.data", offset: 2 ** 33, length: 4096 });
  encodeResponse(view, { status: 0, data: new Uint8Array([1, 2, 3]) });
  assert.deepEqual([...decodeResponse(view).data], [1, 2, 3]);
});
```

- [ ] **Step 3: Run**

Run: `node --test tools/browser/test/broker-protocol.test.mjs` → PASS.

- [ ] **Step 4: Commit**

```bash
git add tools/browser/shim/extract/protocol.js tools/browser/test/broker-protocol.test.mjs
git commit -m "feat(browser): shared-buffer protocol for the extraction broker"
```

---

### Task 17: OPFS extraction writer

**Depends on:** none.

**Files:**
- Create: `tools/browser/shim/extract/opfs-writer.js`
- Test: `tools/browser/test/opfs-writer.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `createOpfsWriter(rootDirHandle)` -> `{ mkdir(path: string): Promise<void>, writeFile(path: string, bytes: Uint8Array): Promise<void>, exists(path: string): Promise<boolean>, readdir(path: string): Promise<string[]> }`.

Writes go through `FileSystemFileHandle.createSyncAccessHandle()` (synchronous inside a worker): write at offset 0, `truncate(bytes.length)`, `close()`. Directory handles are created with `{ create: true }`, one segment at a time.

- [ ] **Step 1: Implement `shim/extract/opfs-writer.js`**

- [ ] **Step 2: Write `tools/browser/test/opfs-writer.test.mjs`**

A fake root handle backed by a `Map<string, Uint8Array>`:
`getDirectoryHandle(name, {create})`, `getFileHandle(name, {create})`, and a file handle whose `createSyncAccessHandle()` returns `{ write(buf, {at}) {...}, truncate(n) {...}, close() {...} }`.

```js
import test from "node:test";
import assert from "node:assert/strict";
import { createOpfsWriter } from "../shim/extract/opfs-writer.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

test("writes nested files and overwrites with truncation", async () => {
  const root = fakeDirHandle();
  const w = createOpfsWriter(root);
  await w.writeFile("a/b.txt", new TextEncoder().encode("hello"));
  await w.writeFile("a/b.txt", new TextEncoder().encode("hi"));
  assert.equal(new TextDecoder().decode(root.files.get("a/b.txt")), "hi");
  assert.deepEqual(await w.readdir("a"), ["b.txt"]);
});
```

(`helpers/fake-opfs.mjs` is a small shared fake; create it in this task.)

- [ ] **Step 3: Run**

Run: `node --test tools/browser/test/opfs-writer.test.mjs` → PASS.

- [ ] **Step 4: Commit**

```bash
git add tools/browser/shim/extract/opfs-writer.js tools/browser/test/opfs-writer.test.mjs tools/browser/test/helpers/fake-opfs.mjs
git commit -m "feat(browser): synchronous OPFS writer for extraction output"
```

---

### Task 18: Extraction directory source and extractor worker

**Depends on:** Tasks 10 (node shims), 16 (broker protocol) and 17 (OPFS writer).

**Files:**
- Create: `tools/browser/shim/extract/dir-source.js`
- Create: `tools/browser/shim/extract/extractor.worker.js`
- Test: `tools/browser/test/dir-source.test.mjs`

**Interfaces:**
- Consumes: `createView`/`decodeRequest`/`encodeResponse` (Task 16), `createOpfsWriter` (Task 17), node shims (Task 10).
- Produces: `createDirectorySource(handle)` and `openFromInput(fileList)` -> `{ read(path: string, offset: number, length: number): Promise<Uint8Array>, stat(path: string): Promise<{ size: number }>, readdir(path: string): Promise<string[]> }`. Worker protocol: in `{ type: "start", source: "dir" | "input", names: string[], options: { audio: "wav" } }`; out `{ type: "progress", message: unknown }`, `{ type: "done", count: number }`, `{ type: "error", message: string }`.

- [ ] **Step 1: Implement `shim/extract/dir-source.js`**

`createDirectorySource`: walk a `FileSystemDirectoryHandle` segment by segment (`getDirectoryHandle`, `getFileHandle`), `read` = `file.slice(offset, offset + length).arrayBuffer()`, `stat` = `file.size`, `readdir` = `for await (const [name] of dirHandle)`. `openFromInput(fileList)`: build the same tree from `File.webkitRelativePath`.

- [ ] **Step 2: Implement `shim/extract/extractor.worker.js`**

On `start`: fetch `/extract-worker.cjs` (route added in Task 1's table), evaluate it as CommonJS via `new Function("require", "module", "exports", "__dirname", "process", source)` with a require map: `fs` (synchronous reads through the broker SAB, writes through the OPFS writer), `path`/`url`/`zlib`/`timers`/`os`/`worker_threads`/`crypto` from the node shims, `child_process`/`readline` from the throwing stubs. Force `D2_AUDIO=wav` in the process shim. Forward the worker's `progress`/`at`/`done` IPC messages as the protocol above. Threading: the extractor worker blocks on `Atomics.wait`, so the broker that performs the async directory reads runs in the setup page (main thread), which holds the directory handle; the worker only blocks, reads and writes.

- [ ] **Step 3: Write `tools/browser/test/dir-source.test.mjs`**

Build a fake directory handle tree with two files; assert `readdir`, `stat` and exact-slice `read` results, and the same for `openFromInput` with `webkitRelativePath`-carrying File-like objects.

- [ ] **Step 4: Run**

Run: `node --test tools/browser/test/dir-source.test.mjs` → PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/browser/shim/extract/dir-source.js tools/browser/shim/extract/extractor.worker.js tools/browser/test/dir-source.test.mjs
git commit -m "feat(browser): in-browser extractor over the sync-fs broker"
```

---

### Task 19: Setup routes, headers and setup deps

**Depends on:** Tasks 4, 7 and 18.

**Files:**
- Create: `tools/browser/lib/setup-routes.mjs`
- Create: `tools/browser/shim/extract/setup-deps.js`
- Test: `tools/browser/test/setup-routes.test.mjs`

**Interfaces:**
- Consumes: `installDesktopBridge` deps shape (Task 7), the extractor worker protocol (Task 18).
- Produces: `resolveSetupRoute(pathname: string): { file: string, type: string } | null` (under `extracted/desktop/dist/setup/`); `headersFor(pathname: string): Record<string, string>` (`Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy: require-corp` for `/setup.html` and `/setup/*` only); `createSetupDeps(deps)` -> `DesktopDeps` for `installDesktopBridge` with `pickFolder` (`showDirectoryPicker` else `<input webkitdirectory>`), `extract` (spawns the extractor worker, forwards progress), `play` (`navigate("/play/")`), `state` (`{ reason: null, install: null, art: true, canReturn: false, platform: "web", version: <build>, home: "/" }`).

- [ ] **Step 1: Implement `lib/setup-routes.mjs` and `shim/extract/setup-deps.js`**

- [ ] **Step 2: Write `tools/browser/test/setup-routes.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { headersFor, resolveSetupRoute } from "../lib/setup-routes.mjs";

test("COOP/COEP only on setup", () => {
  assert.equal(headersFor("/setup.html")["Cross-Origin-Embedder-Policy"], "require-corp");
  assert.equal(headersFor("/play/index.html")["Cross-Origin-Embedder-Policy"], undefined);
  assert.match(resolveSetupRoute("/setup.html").file, /desktop\/dist\/setup\//);
});
```

- [ ] **Step 3: Run**

Run: `node --test tools/browser/test/setup-routes.test.mjs` → PASS.

- [ ] **Step 4: Commit**

```bash
git add tools/browser/lib/setup-routes.mjs tools/browser/shim/extract/setup-deps.js tools/browser/test/setup-routes.test.mjs
git commit -m "feat(browser): setup UI routes, isolation headers and setup deps"
```

---

### Task 20: Touch layer

**Depends on:** none.

**Files:**
- Create: `tools/browser/shim/touch.css`
- Create: `tools/browser/shim/touch.js`
- Test: `tools/browser/test/touch.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `shouldEnableTouch(matchMedia: (q: string) => { matches: boolean }, search: string): boolean` (`(pointer: coarse)` or `?touch=1`); `installTouch(doc: Document): void` (adds `class="d2s-touch"` to the root and a `<link>` to `/shim/touch.css` if absent).

- [ ] **Step 1: Implement `shim/touch.js` and `shim/touch.css`**

The CSS covers the design's §7.10: `viewport-fit=cover` safe-area padding, `touch-action: none` on the stage canvas, no text selection/context menu, landscape rotate hint (a `body.d2s-portrait::before` overlay), larger `touch-only` hit areas and hidden keyboard hints.

- [ ] **Step 2: Write `tools/browser/test/touch.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { shouldEnableTouch } from "../shim/touch.js";

const mm = (coarse) => () => ({ matches: coarse });
test("enables on coarse pointers or ?touch=1", () => {
  assert.equal(shouldEnableTouch(mm(true), ""), true);
  assert.equal(shouldEnableTouch(mm(false), "?touch=1"), true);
  assert.equal(shouldEnableTouch(mm(false), ""), false);
});
```

- [ ] **Step 3: Run**

Run: `node --test tools/browser/test/touch.test.mjs` → PASS.

- [ ] **Step 4: Commit**

```bash
git add tools/browser/shim/touch.css tools/browser/shim/touch.js tools/browser/test/touch.test.mjs
git commit -m "feat(browser): injected touch optimization layer"
```

---

### Task 21: Account file sync (manifest, archive, local-first)

**Depends on:** Tasks 3 (zip/OPFS) and 5 (storage).

**Files:**
- Create: `tools/browser/shim/files.js`
- Test: `tools/browser/test/files.test.mjs`

**Interfaces:**
- Consumes: `readZip`/`writeZip` (Task 3).
- Produces: `buildManifest(files: Map<string, Uint8Array>): Promise<{ entries: Array<{ path: string, size: number, sha256: string }>, hash: string }>`; `verifyArchive(manifest, files: Map<string, Uint8Array>): Promise<boolean>`; `chooseDataSource(local: { manifestHash: string } | null, account: { manifestHash: string } | null): "local" | "account" | "none"` (asset source: local OPFS wins, always; JSONs are never local); `isAssetPath(path: string): boolean` (not `.json`); `exportArchive(files): Uint8Array`; `importArchive(bytes): Promise<Map<string, Uint8Array>>`.

The server half (`/v1/files/<manifestHash>`, proof-linked account reference) is companion work to the private-server plan (`d2s/`) - not in this task.

- [ ] **Step 1: Implement `shim/files.js`**

sha256 via `crypto.subtle.digest` (async is fine - this is setup-page code, not a sync bridge method); the manifest hash is sha256 over the sorted `path\0size\0sha256` lines; `chooseDataSource` prefers `local`; `isAssetPath(path)` is `!/\.json$/i.test(path)`.

- [ ] **Step 2: Write `tools/browser/test/files.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { buildManifest, verifyArchive, chooseDataSource } from "../shim/files.js";

test("manifest is order-independent and verifies", async () => {
  const a = new Map([["b.json", new TextEncoder().encode("b")], ["a.json", new TextEncoder().encode("a")]]);
  const b = new Map([["a.json", new TextEncoder().encode("a")], ["b.json", new TextEncoder().encode("b")]]);
  const ma = await buildManifest(a); const mb = await buildManifest(b);
  assert.equal(ma.hash, mb.hash);
  assert.equal(await verifyArchive(ma, a), true);
  assert.equal(await verifyArchive(ma, new Map([["b.json", new TextEncoder().encode("x")]])), false);
});
test("local data always wins", () => {
  assert.equal(chooseDataSource({ manifestHash: "l" }, { manifestHash: "a" }), "local");
  assert.equal(chooseDataSource(null, { manifestHash: "a" }), "account");
  assert.equal(chooseDataSource(null, null), "none");
});
```

- [ ] **Step 3: Run**

Run: `node --test tools/browser/test/files.test.mjs` → PASS.

- [ ] **Step 4: Commit**

```bash
git add tools/browser/shim/files.js tools/browser/test/files.test.mjs
git commit -m "feat(browser): file manifest, archive export and local-first choice"
```

---

### Task 22: Deployment configs and docs

**Depends on:** all preceding tasks.

**Files:**
- Create: `tools/browser/deploy/pages/_headers`
- Create: `tools/browser/deploy/pages/deploy.sh`
- Create: `tools/browser/deploy/linux/README.md`
- Create: `tools/browser/README.md`
- Create: a brain note under `brain/00-Inbox/` linked from the right MOC
- Test: none (shell + docs); verify with `bash -n` and the brain checker.

**Interfaces:**
- Consumes: the finished static tree and the private server's deploy docs (`docs/superpowers/plans/2026-12-24-private-server.md`).
- Produces: a repeatable static deploy and the operator docs.

- [ ] **Step 1: Write `deploy/pages/_headers`**

```
/setup.html
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
/play/*
  Cache-Control: no-cache
```

(Cloudflare Pages `_headers` syntax; COOP/COEP on setup only.)

- [ ] **Step 2: Write `deploy/pages/deploy.sh`**

`set -euo pipefail`; asserts `node tools/browser/serve.mjs --check` (a `--check` flag added by Task 1? no - use existing flags); materializes the static tree into `.wrangler/pages/` by copying `extracted/desktop/dist/web`, `replay-kit`, and `tools/browser/shim`, applying the two transforms (boot wrapper, API base) with a small node one-liner importing `lib/transform.mjs`; then `wrangler pages deploy .wrangler/pages --project-name <name>`. Mention that the API base is a deploy-time argument.

- [ ] **Step 3: Write `deploy/linux/README.md`**

Points at the private-server plan's `deploy/d2s.service` and adds what this port needs there: CORS for the Pages origin, the replay lease endpoints, the file archive endpoints (companion tasks), and the `D2S_ONLINE_URL` environment.

- [ ] **Step 4: Write `tools/browser/README.md`**

How to run (`node tools/browser/serve.mjs`), the browser matrix, the Pages/Linux split, the browser-only rule, and where the design/plan live.

- [ ] **Step 5: Write the brain note and verify**

Create `brain/00-Inbox/browser-port-2026-12-24.md` (typed frontmatter, linked from the Dashboard's MOC), then run `python3 tools/check_brain.py` → PASS.

- [ ] **Step 6: Verify and commit**

Run: `bash -n tools/browser/deploy/pages/deploy.sh` → no output (syntax ok).
Run: `node --test tools/browser/test/` → all PASS.

```bash
git add tools/browser/deploy tools/browser/README.md brain/00-Inbox/browser-port-2026-12-24.md
git commit -m "docs(browser): deployment configs and operator docs"
```

---

## Companion server tasks (d2s)

These extend the existing private server in the `feat/private-server` worktree (`d2s/src`, ~2000 lines, 14 test files). Not part of the browser waves; they run against that branch and the browser halves stay testable on fixtures until they land. `node --test d2s/test/` runs them.

### S1: CORS and preflight

**Files:** Modify `d2s/src/http.mjs`, `d2s/src/app.mjs`; Test `d2s/test/cors.test.mjs`

Add `D2S_CORS_ORIGINS` (comma list, default empty = no CORS headers). For a request whose `Origin` is in the list: every response gets `Access-Control-Allow-Origin: <origin>`, `Access-Control-Allow-Credentials: true`, `Vary: Origin`. `OPTIONS` requests answer `204` with `Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS` and `Access-Control-Allow-Headers: authorization, content-type, x-d2s-build`. Test: an allowed origin gets the headers; a foreign origin gets none; preflight answers `204`.

### S2: Fork build id

**Files:** Modify `d2s/src/config.mjs`, `d2s/.env.example`, `d2s/test/health.test.mjs`

`export const BUILD = process.env.D2S_BUILD ?? '20261222.1-fork.1'`; `ACCEPT` default stays `${BUILD},dev`. The existing 426 gate in `app.mjs` is unchanged. Test: the default fork build passes; a stock `20261222.1` is refused once the default no longer lists it.

### S3: Account file record and the shared archive (the "files uploaded?" flag)

**Files:** Modify `d2s/src/db.mjs`, `d2s/src/auth/session.mjs` (`accountJson`), `d2s/src/api/account.mjs` (`/v1/me`), `d2s/src/config.mjs`; Create `d2s/src/api/files.mjs`; Test `d2s/test/files.test.mjs`

- **Schema** (add to `SCHEMA` in `db.mjs`):
  `account_files (account_id TEXT PRIMARY KEY REFERENCES accounts(id), manifest_hash TEXT NOT NULL, build TEXT, install_kind TEXT, attested_at INTEGER NOT NULL)` and `file_archives (manifest_hash TEXT PRIMARY KEY, created_at INTEGER NOT NULL, bytes INTEGER NOT NULL)`.
- **The flag on the account:** `accountJson(row)` gains `files: row.files_manifest_hash ? { manifestHash: row.files_manifest_hash, at: row.files_attested_at } : null` (SELECT the join in `requireSession`/`/v1/me`). This is the "has this account uploaded the files" flag the browser reads after login.
- **Routes** (all `requireSession`):
  - `POST /v1/files/attest` body `{manifestHash, build, installKind, at}` -> upserts `account_files` for the account; response `{linked: true, upload: !archiveExists}` (`upload` tells the client whether it must send the archive or another account already stored it).
  - `PUT /v1/files/:manifestHash` body: the zip archive (streamed to `data/files/<manifestHash>.zip`, cap `D2S_FILE_CAP` default 2 GiB); `409 {error:'exists'}` if the archive is already present; on success records `file_archives` and unpacks into `data/files/<manifestHash>/`.
  - `GET /v1/files/:manifestHash/status` -> `{exists: true|false}`.
  - `GET /v1/files/:manifestHash/*` -> serve the asset under the unpacked dir, path-traversal guarded, `Cache-Control: private, max-age=31536000, immutable`; `403` unless the account is linked to `manifestHash`; `404` for a missing file.
- Tests: attest sets the flag visible in `/v1/me`; a second account attesting the same manifest gets `upload: false`; per-file GET works only for a linked account; traversal is refused.

### S4: Real replay leases (replaces the quiet no-op)

**Files:** Modify `d2s/src/api/replays.mjs`, `d2s/src/db.mjs`; Test `d2s/test/replays.test.mjs`

`replay_leases (lease TEXT PRIMARY KEY, run_id TEXT, job_json TEXT, due_at INTEGER, created_at INTEGER)` and `replay_kits (build TEXT PRIMARY KEY, path TEXT, bytes INTEGER)`. `POST /v1/replays/lease` -> the oldest open run needing a verdict, or `{none: true}`; returns `{lease, job, due}`. `POST /v1/replays/lease/:id` accepts `{verdict}` -> stores it, returns `{again: <seconds>}`. `POST /v1/replays/lease/:id/drop` frees the lease. `GET /v1/replays/kit/:build` serves the kit pack stored for that build (404 `no_kit` if absent). Keep the existing no-op body tolerance on renew.

## Execution Notes

- Waves from the Swarm Execution table; a task's commit lands before its dependents start.
- Browser checks are the only non-automated gates; run them once per wave, not per task.
- If a game update lands mid-project, stop and re-run the transform tests (they fail loudly by design) before continuing.
- Server halves in `d2s/` (replay lease/kit/verdict, file archive, CORS) are companion tasks scheduled after the private-server plan is implemented; every browser half here is testable against the dev fixtures meanwhile.

