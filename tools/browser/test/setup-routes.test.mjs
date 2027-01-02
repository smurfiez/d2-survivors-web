import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { headersFor, resolveSetupRoute } from "../lib/setup-routes.mjs";
import {
  createSetupDeps,
  finalizeGeneration,
  handleBrokerRequest,
  hashGeneration,
  inspectInstallNames,
} from "../shim/extract/setup-deps.js";
import {
  createView,
  decodeResponse,
  encodeRequest,
  HEADER_BYTES,
  READ,
  READDIR,
  STAT,
  STATE_IDLE,
  STATE_REQUEST,
  STATE_RESPONSE,
} from "../shim/extract/protocol.js";
import { openFromInput } from "../shim/extract/dir-source.js";
import { createOpfsWriter } from "../shim/extract/opfs-writer.js";
import { manifestHash } from "../shim/asset-pack.mjs";
import { activate, readActive, writeOpfsFile } from "../shim/opfs.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

const setupPresent = existsSync(path.resolve("work/dist/setup/index.html"));

const enc = new TextEncoder();
const dec = new TextDecoder();

const ALL_CLASSIC_MPQS = [
  "d2data.mpq",
  "d2char.mpq",
  "d2sfx.mpq",
  "d2exp.mpq",
  "patch_d2.mpq",
  "d2music.mpq",
  "d2xmusic.mpq",
  "d2speech.mpq",
  "d2xtalk.mpq",
];

function handleWithName(root, name) {
  const handle = fakeDirHandle(root);
  Object.defineProperty(handle, "name", { value: name, configurable: true });
  return handle;
}

// fake-opfs.mjs has no createWritable(); opfs.writeOpfsFile (activation) needs
// it. Wrap its handles the same way asset-pack.test.mjs does.
function wrapFile(raw, state, path) {
  return {
    kind: "file",
    get name() {
      return raw.name;
    },
    getFile() {
      return raw.getFile();
    },
    createSyncAccessHandle() {
      return raw.createSyncAccessHandle();
    },
    async createWritable() {
      let buf = new Uint8Array(0);
      return {
        async write(data) {
          if (typeof data === "string") buf = enc.encode(data);
          else if (data instanceof Uint8Array) buf = data.slice();
          else buf = new Uint8Array(data).slice();
        },
        async close() {
          state.files.set(path, buf.slice());
        },
      };
    },
  };
}

function wrapDir(raw, state, prefix = "") {
  const childPath = (name) => (prefix ? `${prefix}/${name}` : name);
  const wrapped = {
    kind: "directory",
    get name() {
      return raw.name;
    },
    get files() {
      return state.files;
    },
    get dirs() {
      return state.dirs;
    },
    async getDirectoryHandle(name, opts) {
      return wrapDir(await raw.getDirectoryHandle(name, opts), state, childPath(name));
    },
    async getFileHandle(name, opts) {
      return wrapFile(await raw.getFileHandle(name, opts), state, childPath(name));
    },
    removeEntry(name, opts) {
      return raw.removeEntry(name, opts);
    },
    async *entries() {
      for await (const [name, handle] of raw.entries()) {
        const rel = childPath(name);
        yield [name, handle.kind === "directory" ? wrapDir(handle, state, rel) : wrapFile(handle, state, rel)];
      }
    },
    async *keys() {
      for await (const name of raw.keys()) yield name;
    },
    async *values() {
      for await (const [, handle] of wrapped.entries()) yield handle;
    },
    [Symbol.asyncIterator]() {
      return wrapped.entries();
    },
  };
  return wrapped;
}

function makeOpfsRoot() {
  const state = { files: new Map(), dirs: new Set([""]) };
  return { root: wrapDir(fakeDirHandle(state), state), state };
}

function fileLike(relativePath, data) {
  return {
    name: relativePath.split("/").pop(),
    webkitRelativePath: relativePath,
    size: data.length,
    slice(start = 0, end = data.length) {
      const s = Math.max(0, Math.min(start ?? 0, data.length));
      const e = Math.max(s, Math.min(end ?? data.length, data.length));
      return {
        async arrayBuffer() {
          return data.slice(s, e).buffer;
        },
      };
    },
  };
}

function createFakeWorkerHarness(behavior) {
  const instances = [];
  function createWorker(url, options) {
    const listeners = { message: [], error: [] };
    const worker = {
      url,
      options,
      posted: [],
      terminated: false,
      addEventListener(type, fn) {
        (listeners[type] ??= []).push(fn);
      },
      postMessage(message) {
        this.posted.push(message);
        if (behavior) {
          behavior({
            worker: this,
            message,
            emit: (data) => {
              for (const fn of listeners.message) fn({ data });
            },
            emitError: (error) => {
              for (const fn of listeners.error) fn(error);
            },
          });
        }
      },
      terminate() {
        this.terminated = true;
      },
    };
    instances.push(worker);
    return worker;
  }
  return { createWorker, instances };
}

function fakeSource() {
  return {
    kind: "dir",
    dir: "Diablo II",
    names: ["d2data.mpq"],
    dirSource: {
      async read() {
        return new Uint8Array(0);
      },
      async stat() {
        return { size: 0 };
      },
      async readdir() {
        return [];
      },
    },
  };
}

function inputFiles(extra = {}) {
  const names = ["d2data.mpq", "d2char.mpq", "d2sfx.mpq", "d2exp.mpq", "patch_d2.mpq", ...Object.keys(extra)];
  return names.map((name) => ({
    name,
    webkitRelativePath: `D2/${name}`,
    size: extra[name]?.length ?? 1,
  }));
}

// --- setup routes / headers -------------------------------------------------

test("COOP/COEP on setup and the setup extractor worker only", () => {
  assert.equal(headersFor("/setup.html")["Cross-Origin-Embedder-Policy"], "require-corp");
  assert.equal(
    headersFor("/shim/extract/extractor.worker.js")["Cross-Origin-Embedder-Policy"],
    "require-corp",
  );
  assert.equal(headersFor("/play/index.html")["Cross-Origin-Embedder-Policy"], undefined);
  if (setupPresent) assert.match(resolveSetupRoute("/setup.html").file, /work\/dist\/setup\//);
});

test("headersFor adds both isolation headers to setup routes and extractor worker only", () => {
  const isolation = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
  };
  for (const pathname of [
    "/setup",
    "/setup?mode=receive",
    "/setup.html",
    "/setup/",
    "/setup/setup.js",
    "/setup/setup.css",
    "/setup.html?reason=first",
    "/shim/extract/extractor.worker.js",
    "/shim/extract/extractor.worker.js?v=1",
  ]) {
    assert.deepEqual(headersFor(pathname), isolation, pathname);
  }
  for (const pathname of [
    "/",
    "/play/",
    "/play/index.html",
    "/shim/boot.js",
    "/shim/extract/protocol.js",
    "/shim/extract/opfs-writer.js",
    "/shim/extract/extractor.worker.js/",
    "/setup-evil.html",
    "/setupx/a.js",
    "/setup/../play/index.html",
    null,
    42,
  ]) {
    assert.deepEqual(headersFor(pathname), {}, String(pathname));
    assert.equal(headersFor(pathname)["Cross-Origin-opener-Policy"], undefined);
    assert.equal(headersFor(pathname)["Cross-Origin-Embedder-Policy"], undefined);
  }
});

test("clean /setup resolves with COOP/COEP and the setup index", () => {
  const isolation = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
  };
  assert.deepEqual(headersFor("/setup"), isolation);
  assert.deepEqual(headersFor("/setup?mode=receive"), isolation);
  if (setupPresent) {
    const resolved = resolveSetupRoute("/setup");
    assert.match(resolved.file, /work\/dist\/setup\/index\.html$/);
    assert.equal(resolved.type, "text/html; charset=utf-8");
  }
});

test("asset-pack worker and module carry COEP only, without COOP", () => {
  for (const pathname of ["/shim/asset-pack.worker.js", "/shim/asset-pack.mjs"]) {
    assert.deepEqual(headersFor(pathname), { "Cross-Origin-Embedder-Policy": "require-corp" }, pathname);
    assert.equal(headersFor(pathname)["Cross-Origin-Opener-Policy"], undefined, pathname);
  }
  assert.deepEqual(headersFor("/play/"), {});
});

test("resolveSetupRoute serves the desktop setup page and assets", () => {
  if (!setupPresent) return;
  const index = resolveSetupRoute("/setup.html");
  assert.match(index.file, /work\/dist\/setup\/index\.html$/);
  assert.equal(index.type, "text/html; charset=utf-8");
  assert.deepEqual(resolveSetupRoute("/setup/"), index);
  assert.deepEqual(resolveSetupRoute("/setup/index.html"), index);

  const js = resolveSetupRoute("/setup/setup.js");
  assert.match(js.file, /work\/dist\/setup\/setup\.js$/);
  assert.match(js.type, /javascript/);

  const css = resolveSetupRoute("/setup/setup.css");
  assert.match(css.type, /text\/css/);

  const font = resolveSetupRoute("/setup/Galmuri11-Bold-DIZAWR6A.woff2");
  assert.equal(font.type, "font/woff2");

  assert.equal(resolveSetupRoute("/setup/missing.js"), null);
  assert.equal(resolveSetupRoute("/play/index.html"), null);
  assert.equal(resolveSetupRoute("/"), null);
  assert.deepEqual(resolveSetupRoute("/setup"), index);
});

test("resolveSetupRoute rejects traversal and unsafe paths", () => {
  for (const pathname of [
    "/setup/../main.cjs",
    "/setup/../../web/index.html",
    "/setup/%2e%2e/main.cjs",
    "/setup/%2e%2e%2fmain.cjs",
    "/setup/..%5cmain.cjs",
    "/setup/a%00b.js",
    "/setup/./setup.js",
    "/setup//setup.js",
    "/setup/%zz",
    null,
    42,
    "",
  ]) {
    assert.equal(resolveSetupRoute(pathname), null, String(pathname));
  }
});

// --- install inspection -----------------------------------------------------

test("inspectInstallNames matches checkInstall verdicts", () => {
  const ok = inspectInstallNames("Diablo II", ALL_CLASSIC_MPQS);
  assert.deepEqual(ok, { dir: "Diablo II", ok: true, kind: "classic", message: null, warning: null });

  // Case-insensitive names and optional music/speech warning.
  const noOptional = inspectInstallNames("Diablo II", ["D2DATA.MPQ", "D2CHAR.MPQ", "D2SFX.MPQ", "D2EXP.MPQ", "PATCH_D2.MPQ"]);
  assert.equal(noOptional.ok, true);
  assert.equal(noOptional.kind, "classic");
  assert.match(noOptional.warning, /d2music\.mpq, d2xmusic\.mpq, d2speech\.mpq, d2xtalk\.mpq are missing/);

  const noExpansion = inspectInstallNames("D2", ["d2data.mpq", "d2char.mpq", "d2sfx.mpq", "patch_d2.mpq"]);
  assert.equal(noExpansion.ok, false);
  assert.equal(noExpansion.dir, "D2");
  assert.match(noExpansion.message, /d2exp\.mpq is missing/);
  assert.equal("kind" in noExpansion, false);

  const noPatch = inspectInstallNames("D2", ["d2data.mpq", "d2char.mpq", "d2sfx.mpq", "d2exp.mpq"]);
  assert.equal(noPatch.ok, false);
  assert.match(noPatch.message, /patch_d2\.mpq is missing/);

  const noBase = inspectInstallNames("D2", ["d2data.mpq", "d2exp.mpq", "patch_d2.mpq"]);
  assert.equal(noBase.ok, false);
  assert.match(noBase.message, /d2char\.mpq, d2sfx\.mpq are missing from that folder/);

  const d2r = inspectInstallNames("D2R", ["Data", "D2R.exe"]);
  assert.deepEqual(d2r, { dir: "D2R", ok: true, kind: "d2r", message: null, warning: null });

  const wrong = inspectInstallNames("Other", ["readme.txt", "diablo iii.exe"]);
  assert.equal(wrong.ok, false);
  assert.match(wrong.message, /Diablo III/);

  const none = inspectInstallNames("Other", ["readme.txt"]);
  assert.equal(none.ok, false);
  assert.match(none.message, /isn.t a Diablo II install/);
});

// --- sync-FS broker (setup page side) --------------------------------------

test("handleBrokerRequest answers READ/STAT/READDIR and errors over the SAB protocol", async () => {
  const bytes = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const source = openFromInput([fileLike("D2/Data/a.data", bytes)]);
  const view = createView(new SharedArrayBuffer(4096));
  const reset = () => Atomics.store(view.i32, 0, STATE_IDLE);

  assert.equal(await handleBrokerRequest(view, source), false);

  encodeRequest(view, { op: READ, path: "/Data/a.data", offset: 2, length: 4 });
  assert.equal(Atomics.load(view.i32, 0), STATE_REQUEST);
  assert.equal(await handleBrokerRequest(view, source), true);
  // The page leaves STATE_RESPONSE in place; the worker resets it to IDLE after decoding.
  assert.equal(Atomics.load(view.i32, 0), STATE_RESPONSE);
  let response = decodeResponse(view);
  assert.equal(response.status, 0);
  assert.deepEqual([...response.data], [2, 3, 4, 5]);
  reset();

  encodeRequest(view, { op: STAT, path: "/Data/a.data" });
  assert.equal(await handleBrokerRequest(view, source), true);
  response = decodeResponse(view);
  assert.equal(response.status, 0);
  assert.deepEqual(JSON.parse(dec.decode(response.data)), { size: 10 });
  reset();

  encodeRequest(view, { op: READDIR, path: "/" });
  assert.equal(await handleBrokerRequest(view, source), true);
  response = decodeResponse(view);
  assert.equal(response.status, 0);
  assert.deepEqual(JSON.parse(dec.decode(response.data)), ["Data"]);
  reset();

  encodeRequest(view, { op: READ, path: "/Data/missing", offset: 0, length: 4 });
  assert.equal(await handleBrokerRequest(view, source), true);
  response = decodeResponse(view);
  assert.equal(response.status, 1);
  assert.match(dec.decode(response.data), /no such file or directory/);
  reset();

  // The pending request is refused with an error status when the source throws.
  encodeRequest(view, { op: READ, path: "/Data/a.data", offset: 0, length: 1 });
  const failing = { async read() { throw new Error("boom"); }, async stat() {}, async readdir() {} };
  assert.equal(await handleBrokerRequest(view, failing), true);
  response = decodeResponse(view);
  assert.equal(response.status, 3);
  assert.match(dec.decode(response.data), /boom/);

  // Responses are clamped to the payload region so encodeResponse never overflows.
  const small = createView(new SharedArrayBuffer(HEADER_BYTES + 8));
  encodeRequest(small, { op: READ, path: "/a", offset: 0, length: 10 });
  const big = {
    async read() {
      return Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    },
    async stat() {
      return { size: 10 };
    },
    async readdir() {
      return [];
    },
  };
  assert.equal(await handleBrokerRequest(small, big), true);
  response = decodeResponse(small);
  assert.equal(response.status, 0);
  assert.deepEqual([...response.data], [0, 1, 2, 3, 4, 5, 6, 7]);
});

// --- generation hashing / activation ---------------------------------------

test("hashGeneration hashes d2/<gen> files and finalizeGeneration activates last", async () => {
  const root = makeOpfsRoot().root;
  const writer = createOpfsWriter(root, "g-1");
  await writer.writeFile("items.json", enc.encode('{"a":1}'));
  await writer.writeFile("sounds/foo.m4a", enc.encode("audio-bytes"));

  const { files, manifestHash: hash } = await hashGeneration(root, "g-1");
  assert.deepEqual(files.map((file) => file.path), ["items.json", "sounds/foo.m4a"]);
  assert.deepEqual(files.map((file) => file.size), [7, 11]);
  assert.equal(files[0].sha256, createHash("sha256").update(enc.encode('{"a":1}')).digest("hex"));
  assert.equal(files[1].sha256, createHash("sha256").update(enc.encode("audio-bytes")).digest("hex"));
  assert.equal(hash, await manifestHash({ files }));
  // Hashing alone never activates.
  assert.equal(root.files.has("d2/active.json"), false);

  const finalized = await finalizeGeneration(root, { gen: "g-1", build: "b1" });
  assert.equal(finalized.manifestHash, hash);
  const active = await readActive(root);
  assert.equal(active.build, "b1");
  assert.equal(active.gen, "g-1");
  assert.equal(active.manifestHash, hash);
  assert.equal(typeof active.at, "number");
});

test("finalizeGeneration failure leaves the previous generation active", async () => {
  const root = makeOpfsRoot().root;
  const oldPointer = { build: "old", manifestHash: "old-hash", gen: "g-old", at: 123 };
  root.files.set("d2/active.json", enc.encode(JSON.stringify(oldPointer)));
  root.dirs.add("d2");
  root.dirs.add("d2/g-old");
  root.files.set("d2/g-old/keep.txt", enc.encode("old"));
  const writer = createOpfsWriter(root, "g-new");
  await writer.writeFile("partial.bin", enc.encode("partial"));

  await assert.rejects(
    () =>
      finalizeGeneration(root, {
        gen: "g-new",
        build: "b2",
        sha256: async () => {
          throw new Error("hash failed");
        },
      }),
    /hash failed/,
  );
  assert.deepEqual(JSON.parse(dec.decode(root.files.get("d2/active.json"))), oldPointer);
  assert.equal(dec.decode(root.files.get("d2/g-old/keep.txt")), "old");
});

// --- setup deps -------------------------------------------------------------

test("createSetupDeps state, play/navigate, report and shape", async () => {
  const calls = [];
  const posts = [];
  const { root } = makeOpfsRoot();
  const deps = createSetupDeps({
    build: "20261224.1",
    root,
    navigate: (path) => {
      calls.push(path);
      return "navigated";
    },
    fetch: async (url, init) => {
      posts.push({ url, init });
      return new Response('{"ok":true}', { status: 202, headers: { "Content-Type": "application/json" } });
    },
  });
  assert.deepEqual(Object.keys(deps).sort(), [
    "cancel",
    "extract",
    "navigate",
    "pickFolder",
    "play",
    "prepare",
    "report",
    "state",
  ]);
  assert.deepEqual(await deps.state(), {
    reason: null,
    install: null,
    art: false,
    canReturn: false,
    platform: "web",
    version: "20261224.1",
    home: "/",
  });
  assert.equal(deps.play(), "navigated");
  assert.deepEqual(calls, ["/play/"]);
  assert.equal(deps.navigate("/other"), "navigated");
  assert.deepEqual(calls, ["/play/", "/other"]);
  assert.deepEqual(await deps.report('{"text":"x"}'), { status: 202, error: null });
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, "/api/report");
  assert.equal(posts[0].init.method, "POST");
  assert.equal(posts[0].init.headers["Content-Type"], "application/json");
  assert.equal(posts[0].init.body, '{"text":"x"}');
  assert.equal(posts[0].init.credentials, "omit");

  const custom = { status: 200, error: null };
  const delegated = createSetupDeps({
    build: "b",
    report: (body) => {
      calls.push(body);
      return custom;
    },
  });
  assert.equal(await delegated.report("body"), custom);
  assert.equal(calls.at(-1), "body");

  const refused = createSetupDeps({
    fetch: async () => new Response('{"error":"text"}', { status: 400 }),
  });
  assert.deepEqual(await refused.report("{}"), { status: 400, error: "text" });
  const offline = createSetupDeps({
    fetch: async () => {
      throw new TypeError("Failed to fetch");
    },
  });
  assert.deepEqual(await offline.report("{}"), { status: null, error: null });
});

test("state version uses deps.build, then globalThis.__d2Build, then dev", async () => {
  const had = Object.prototype.hasOwnProperty.call(globalThis, "__d2Build");
  const previous = globalThis.__d2Build;
  try {
    delete globalThis.__d2Build;
    assert.equal((await createSetupDeps({ root: makeOpfsRoot().root }).state()).version, "dev");
    globalThis.__d2Build = "fork-123";
    assert.equal((await createSetupDeps({ root: makeOpfsRoot().root }).state()).version, "fork-123");
    assert.equal((await createSetupDeps({ build: "explicit", root: makeOpfsRoot().root }).state()).version, "explicit");
  } finally {
    if (had) globalThis.__d2Build = previous;
    else delete globalThis.__d2Build;
  }
});

test("state always reports art false and canReturn only for an active generation", async () => {
  const empty = makeOpfsRoot().root;
  assert.deepEqual(await createSetupDeps({ build: "20261224.1", root: empty }).state(), {
    reason: null,
    install: null,
    art: false,
    canReturn: false,
    platform: "web",
    version: "20261224.1",
    home: "/",
  });

  const had = makeOpfsRoot();
  await writeOpfsFile(had.root, "d2/g-1/items.json", "{}");
  const manifest = (await hashGeneration(had.root, "g-1")).manifestHash;
  await activate(had.root, { gen: "g-1", build: "b1", manifestHash: manifest });
  const opfsState = await createSetupDeps({ build: "b1", root: had.root }).state();
  assert.equal(opfsState.art, false);
  assert.equal(opfsState.canReturn, true);

  const previous = globalThis.__d2sAndroidAssets;
  try {
    globalThis.__d2sAndroidAssets = {
      readActive: async () => ({ gen: "g-1", build: "b1", manifestHash: "android-hash" }),
    };
    const androidState = await createSetupDeps({ build: "b1", root: empty }).state();
    assert.equal(androidState.art, false);
    assert.equal(androidState.canReturn, true);
  } finally {
    if (previous === undefined) delete globalThis.__d2sAndroidAssets;
    else globalThis.__d2sAndroidAssets = previous;
  }
});

test("pickFolder inspects a picked directory handle like checkInstall", async () => {
  const root = { files: new Map(), dirs: new Set([""]) };
  for (const name of ALL_CLASSIC_MPQS) root.files.set(name, new Uint8Array(1));
  root.dirs.add("sub");
  const deps = createSetupDeps({
    isWindows: false,
    showDirectoryPicker: async () => handleWithName(root, "Diablo II"),
  });
  const check = await deps.pickFolder();
  assert.equal(check.ok, true);
  assert.equal(check.dir, "Diablo II");
  assert.equal(check.kind, "classic");
  assert.equal(check.message, null);
  assert.equal(check.warning, null);
  assert.ok(check.files.includes("d2data.mpq"));
  assert.equal(await deps.prepare("Diablo II"), false);
  assert.equal(await deps.prepare("Other"), false);

  const seamCalls = [];
  const seam = createSetupDeps({
    prepare: async (dir) => {
      seamCalls.push(dir);
      return "seam-result";
    },
  });
  assert.equal(await seam.prepare("anything"), "seam-result");
  assert.deepEqual(seamCalls, ["anything"]);
});

test("pickFolder returns null on cancel and falls back to webkitdirectory input", async () => {
  const abort = createSetupDeps({
    showDirectoryPicker: async () => {
      const err = new Error("cancel");
      err.name = "AbortError";
      throw err;
    },
  });
  assert.equal(await abort.pickFolder(), null);

  const files = inputFiles({ "readme.txt": "hi" });
  const fallback = createSetupDeps({
    showDirectoryPicker: async () => {
      const err = new Error("no picker");
      err.name = "SecurityError";
      throw err;
    },
    pickInputFiles: async () => files,
  });
  const check = await fallback.pickFolder();
  assert.equal(check.ok, true);
  assert.equal(check.dir, "D2");
  assert.equal(check.kind, "classic");
  assert.match(check.warning, /missing: the game plays without that music or speech/);

  const empty = createSetupDeps({ pickInputFiles: async () => [] });
  assert.equal(await empty.pickFolder(), null);

  const noPicker = createSetupDeps({ pickInputFiles: async () => files });
  assert.equal((await noPicker.pickFolder()).dir, "D2");

  const custom = { ok: true, dir: "x", kind: "d2r", message: null, warning: null };
  const seam = createSetupDeps({ pickFolder: async () => custom });
  assert.equal(await seam.pickFolder(), custom);
});

test("pickFolder uses the webkitdirectory input on Windows browsers", async () => {
  let pickerCalls = 0;
  const files = inputFiles({ "readme.txt": "hi" });
  const deps = createSetupDeps({
    isWindows: true,
    showDirectoryPicker: async () => {
      pickerCalls += 1;
      throw Object.assign(new Error("should not be called"), { name: "AbortError" });
    },
    pickInputFiles: async () => files,
  });
  const check = await deps.pickFolder();
  assert.equal(pickerCalls, 0);
  assert.equal(check.ok, true);
  assert.equal(check.kind, "classic");

  // Electrobun's preload owns the picker; keep using it rather than the file input.
  const root = { files: new Map(), dirs: new Set([""]) };
  for (const name of ALL_CLASSIC_MPQS) root.files.set(name, new Uint8Array(1));
  const had = Object.prototype.hasOwnProperty.call(globalThis, "__d2sElectrobunReplay");
  const previous = globalThis.__d2sElectrobunReplay;
  globalThis.__d2sElectrobunReplay = { run() {} };
  try {
    const native = createSetupDeps({
      showDirectoryPicker: async () => handleWithName(root, "Diablo II"),
      pickInputFiles: async () => assert.fail("input fallback must not open under Electrobun"),
    });
    const picked = await native.pickFolder();
    assert.equal(picked.ok, true);
    assert.equal(picked.kind, "classic");
  } finally {
    if (had) globalThis.__d2sElectrobunReplay = previous;
    else delete globalThis.__d2sElectrobunReplay;
  }
});

test("extract runs the module worker, forwards progress, hashes and activates on done", async () => {
  const root = makeOpfsRoot().root;
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      await writer.writeFile("items.json", enc.encode('{"ok":true}'));
      emit({
        type: "progress",
        message: { type: "progress", steps: [{ name: "d2data", state: "running" }] },
      });
      await writer.writeFile("sounds/foo.m4a", enc.encode("abc"));
      emit({ type: "done", count: 2, gen: message.gen, audio: "m4a", includeMusic: true });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
  const deps = createSetupDeps({
    build: "b1",
    root,
    gen: "g-1",
    source: fakeSource(),
    createWorker: harness.createWorker,
    brokerIntervalMs: 5,
  });
  const progress = [];
  const result = await deps.extract("Diablo II", (event) => progress.push(event));

  assert.equal(harness.instances.length, 1);
  const worker = harness.instances[0];
  assert.equal(worker.url, "/shim/extract/extractor.worker.js?v=3");
  assert.deepEqual(worker.options, { type: "module" });
  const start = worker.posted[0];
  assert.equal(start.type, "start");
  assert.equal(start.source, "dir");
  assert.deepEqual(start.names, []);
  assert.equal(start.gen, "g-1");
  assert.deepEqual(start.options, {
    gen: "g-1",
    includeMusic: true,
    compression: "fast",
    workers: true,
    lanes: 4,
  });
  assert.ok(start.sab instanceof SharedArrayBuffer);
  assert.ok(start.sab.byteLength >= 1024 * 1024 + HEADER_BYTES);
  assert.equal(worker.terminated, true);

  assert.equal(progress.length, 3);
  assert.deepEqual(progress[0], {
    type: "progress",
    steps: [{ name: "d2data", state: "running" }],
  });
  assert.deepEqual(progress[1], { type: "finalizing" });
  assert.deepEqual(Object.keys(progress[2]).sort(), ["seconds", "type"]);
  assert.equal(progress[2].type, "done");
  assert.equal(typeof progress[2].seconds, "number");

  const { files, manifestHash: expected } = await hashGeneration(root, "g-1");
  assert.deepEqual(files.map((file) => file.path), ["items.json", "sounds/foo.m4a"]);
  const active = await readActive(root);
  assert.equal(active.build, "b1");
  assert.equal(active.gen, "g-1");
  assert.equal(active.manifestHash, expected);
  assert.equal(result.gen, "g-1");
  assert.equal(result.count, 2);
  assert.equal(result.audio, "m4a");
  assert.equal(result.includeMusic, true);
  assert.equal(result.manifestHash, expected);
  assert.equal(result.active.manifestHash, expected);
  assert.equal(result.active.gen, "g-1");
});

test("extract without SharedArrayBuffer sends picked files and runs the worker single-threaded", async () => {
  const root = makeOpfsRoot().root;
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      await writer.writeFile("items.json", enc.encode("{}"));
      emit({ type: "done", count: 1, gen: message.gen, audio: "wav", includeMusic: true });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
  const files = ALL_CLASSIC_MPQS.map((name) => fileLike(`Diablo II/${name}`, new Uint8Array([1, 2, 3])));
  const deps = createSetupDeps({
    build: "b-direct",
    root,
    gen: "g-direct",
    source: { kind: "input", dir: "Diablo II", names: ALL_CLASSIC_MPQS, files },
    direct: true,
    createWorker: harness.createWorker,
  });
  const result = await deps.extract("Diablo II");
  assert.equal(harness.instances.length, 1);
  const start = harness.instances[0].posted[0];
  assert.equal("sab" in start, false);
  assert.deepEqual(start.options, {
    gen: "g-direct",
    includeMusic: true,
    compression: "fast",
    workers: false,
    lanes: 0,
  });
  assert.deepEqual(start.files.map(([name]) => name), ALL_CLASSIC_MPQS);
  assert.equal(start.files[0][1].webkitRelativePath, "Diablo II/d2data.mpq");
  assert.equal(result.gen, "g-direct");
  assert.equal((await readActive(root)).gen, "g-direct");
});

test("extract without SharedArrayBuffer collects files by walking the picked directory handle", async () => {
  const files = new Map([
    ["Data/data/data.001", new Uint8Array([7, 8, 9])],
    ["d2data.mpq", new Uint8Array([1])],
  ]);
  const dirs = new Set(["", "Data", "Data/data"]);
  const handle = handleWithName(fakeDirHandle({ files, dirs }), "Diablo II Resurrected Infernal Edition");
  const root = makeOpfsRoot().root;
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      await writer.writeFile("items.json", enc.encode("{}"));
      emit({ type: "done", count: 1, gen: message.gen, audio: "wav", includeMusic: true });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
  const deps = createSetupDeps({
    build: "b-handle",
    root,
    gen: "g-handle",
    source: { kind: "dir", dir: handle.name, names: ["Data", "d2data.mpq"], handle },
    direct: true,
    createWorker: harness.createWorker,
  });
  await deps.extract(handle.name);
  const start = harness.instances[0].posted[0];
  assert.equal("sab" in start, false);
  assert.equal(start.options.workers, false);
  assert.deepEqual(
    start.files.map(([name]) => name).sort(),
    ["Data/data/data.001", "d2data.mpq"],
  );
  assert.equal(typeof start.files[0][1].size, "number");
});

test("extract without SharedArrayBuffer names the browser limit when no files can be read", async () => {
  const harness = createFakeWorkerHarness(() => {});
  const deps = createSetupDeps({
    root: makeOpfsRoot().root,
    gen: "g-none",
    source: fakeSource(),
    direct: true,
    createWorker: harness.createWorker,
  });
  await assert.rejects(() => deps.extract("Diablo II"), /SharedArrayBuffer is not available/);
  assert.equal(harness.instances.length, 0);
});

test("extract allocates a generation when deps.gen is absent", async () => {
  const root = makeOpfsRoot().root;
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      await writer.writeFile("audio.json", enc.encode("{}"));
      emit({ type: "done", count: 1, gen: message.gen, audio: "wav", warning: "wav fallback", includeMusic: false });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
  const deps = createSetupDeps({
    build: "b2",
    root,
    source: fakeSource(),
    includeMusic: false,
    createWorker: harness.createWorker,
    brokerIntervalMs: 5,
  });
  const result = await deps.extract("Diablo II");
  assert.match(result.gen, /^g-\d+$/);
  assert.equal(result.warning, "wav fallback");
  const start = harness.instances[0].posted[0];
  assert.equal(start.gen, result.gen);
  assert.equal(start.options.includeMusic, false);
  const active = await readActive(root);
  assert.equal(active.gen, result.gen);
  assert.equal(active.build, "b2");
  assert.equal(active.manifestHash, result.manifestHash);
});

test("extract starts a new generation when a part fingerprint changed instead of patching the active one", async () => {
  const { root } = makeOpfsRoot();
  await writeOpfsFile(root, "d2/g-old/items.json", '{"old":true}');
  await writeOpfsFile(root, "d2/g-old/monsters.json", '{"keep":true}');
  const oldHash = (await hashGeneration(root, "g-old")).manifestHash;
  await activate(root, {
    gen: "g-old",
    build: "old-build",
    manifestHash: oldHash,
    extractor: "ext-old",
    parts: { Items: "fp-old", Monsters: "fp-ok" },
  });
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      await writer.writeFile("items.json", enc.encode('{"new":true}'));
      await writer.writeFile("monsters.json", enc.encode('{"new":true}'));
      emit({ type: "done", count: 1, gen: message.gen, audio: "m4a", includeMusic: true });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
  const deps = createSetupDeps({
    build: "new-build",
    root,
    source: fakeSource(),
    extractor: "ext-new",
    extractParts: {
      parts: {
        Items: { fingerprint: "fp-new", manifests: ["items.json"] },
        Monsters: { fingerprint: "fp-ok", manifests: ["monsters.json"] },
      },
      frontEnd: ["Interface"],
    },
    createWorker: harness.createWorker,
    brokerIntervalMs: 5,
  });
  const result = await deps.extract("Diablo II");
  assert.equal(harness.instances.length, 1);
  const start = harness.instances[0].posted[0];
  assert.notEqual(start.gen, "g-old", "never patches the active generation in place");
  assert.deepEqual(start.names, [], "runs every step, not only the outdated ones");
  assert.equal(result.gen, start.gen);
  assert.equal(result.unchanged, undefined);
  const active = await readActive(root);
  assert.equal(active.gen, start.gen);
  assert.equal(active.build, "new-build");
  assert.equal(active.extractor, "ext-new");
  assert.deepEqual(active.parts, { Items: "fp-new", Monsters: "fp-ok" });
  assert.equal(root.files.has("d2/g-old/items.json"), false);
  assert.equal(active.manifestHash, (await hashGeneration(root, start.gen)).manifestHash);
});

test("extract with current parts still re-extracts from the picked install and replaces a Warlock-less generation", async () => {
  const { root } = makeOpfsRoot();
  await writeOpfsFile(root, "d2/g-old/warlock.json", '{"installed":false}');
  const oldHash = (await hashGeneration(root, "g-old")).manifestHash;
  await activate(root, {
    gen: "g-old",
    build: "old-build",
    manifestHash: oldHash,
    extractor: "ext-old",
    parts: { Warlock: "fp-same" },
  });
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      await writer.writeFile("warlock.json", enc.encode('{"installed":true,"rows":{}}'));
      emit({ type: "done", count: 1, gen: message.gen, audio: "m4a", includeMusic: true });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
  const deps = createSetupDeps({
    build: "new-build",
    root,
    source: fakeSource(),
    extractor: "ext-new",
    extractParts: { parts: { Warlock: { fingerprint: "fp-same", manifests: ["warlock.json"] } }, frontEnd: [] },
    createWorker: harness.createWorker,
    brokerIntervalMs: 5,
  });
  const progress = [];
  const result = await deps.extract("Diablo II", (event) => progress.push(event));
  assert.equal(harness.instances.length, 1);
  assert.equal(result.unchanged, undefined);
  assert.notEqual(result.gen, "g-old");
  assert.equal(progress.at(-1).type, "done");
  const active = await readActive(root);
  assert.equal(active.gen, result.gen);
  assert.equal(active.extractor, "ext-new");
  assert.equal(active.manifestHash, result.manifestHash);
  assert.deepEqual(active.parts, { Warlock: "fp-same" });
  assert.equal(dec.decode(root.files.get(`d2/${result.gen}/warlock.json`)), '{"installed":true,"rows":{}}');
  assert.equal(root.files.has("d2/g-old/warlock.json"), false);
});

test("setup-deps state reports the ?reason= query for outdated extraction warnings", async () => {
  const previous = globalThis.location;
  try {
    globalThis.location = { search: "?reason=outdated" };
    assert.equal((await createSetupDeps({ build: "b", root: makeOpfsRoot().root }).state()).reason, "outdated");
    globalThis.location = { search: "?reason=bogus" };
    assert.equal((await createSetupDeps({ build: "b", root: makeOpfsRoot().root }).state()).reason, null);
  } finally {
    if (previous === undefined) delete globalThis.location;
    else globalThis.location = previous;
  }
});

test("extract rejects worker errors without activating a generation", async () => {
  const root = makeOpfsRoot().root;
  const oldPointer = { build: "old", manifestHash: "old-hash", gen: "g-old", at: 123 };
  root.files.set("d2/active.json", enc.encode(JSON.stringify(oldPointer)));
  root.dirs.add("d2");
  root.dirs.add("d2/g-old");
  root.files.set("d2/g-old/keep.txt", enc.encode("old"));
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      await writer.writeFile("partial.bin", enc.encode("partial"));
      emit({ type: "progress", message: { type: "progress", steps: [{ name: "d2data", state: "running" }] } });
      emit({ type: "error", message: "extraction exploded" });
    })();
  });
  const deps = createSetupDeps({
    build: "b2",
    root,
    gen: "g-new",
    source: fakeSource(),
    createWorker: harness.createWorker,
    brokerIntervalMs: 5,
  });
  const progress = [];
  await assert.rejects(
    () => deps.extract("Diablo II", (event) => progress.push(event)),
    /extraction exploded/,
  );
  assert.deepEqual(JSON.parse(dec.decode(root.files.get("d2/active.json"))), oldPointer);
  assert.equal(dec.decode(root.files.get("d2/g-old/keep.txt")), "old");
  assert.equal(root.files.has("d2/g-new/active.json"), false);
  assert.equal(harness.instances[0].terminated, true);
  assert.equal(progress.some((event) => event.type === "done"), false);
});

test("extract rejects if hashing fails after done and does not activate", async () => {
  const root = makeOpfsRoot().root;
  const oldPointer = { build: "old", manifestHash: "old-hash", gen: "g-old", at: 123 };
  root.files.set("d2/active.json", enc.encode(JSON.stringify(oldPointer)));
  root.dirs.add("d2");
  root.dirs.add("d2/g-old");
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      await writer.writeFile("items.json", enc.encode("{}"));
      emit({ type: "done", count: 1, gen: message.gen, audio: "m4a", includeMusic: true });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
  const deps = createSetupDeps({
    build: "b2",
    root,
    gen: "g-new",
    source: fakeSource(),
    createWorker: harness.createWorker,
    brokerIntervalMs: 5,
    sha256: async () => {
      throw new Error("hash boom");
    },
  });
  const progress = [];
  await assert.rejects(
    () => deps.extract("Diablo II", (event) => progress.push(event)),
    /hash boom/,
  );
  assert.deepEqual(JSON.parse(dec.decode(root.files.get("d2/active.json"))), oldPointer);
  assert.equal(progress.some((event) => event.type === "done"), false);
});

test("cancel terminates the worker, emits cancelled and leaves active untouched", async () => {
  const root = makeOpfsRoot().root;
  const harness = createFakeWorkerHarness(({ message }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      await writer.writeFile("partial.bin", enc.encode("partial"));
    })();
  });
  const deps = createSetupDeps({
    root,
    gen: "g-1",
    source: fakeSource(),
    createWorker: harness.createWorker,
    brokerIntervalMs: 5,
  });
  const progress = [];
  const pending = deps.extract("Diablo II", (event) => progress.push(event));
  await new Promise((resolve) => setTimeout(resolve, 10));
  deps.cancel();
  assert.deepEqual(await pending, { cancelled: true });
  assert.deepEqual(progress, [{ type: "cancelled" }]);
  assert.equal(harness.instances.length, 1);
  assert.equal(harness.instances[0].terminated, true);
  assert.equal(root.files.has("d2/active.json"), false);
  deps.cancel();
});

test("extract broker loop answers worker SAB requests from the input directory source", async () => {
  const inputBytes = enc.encode("hello input");
  const inputHandle = openFromInput([fileLike("D2/d2data.mpq", inputBytes)]);
  const outRoot = makeOpfsRoot().root;
  const seen = [];
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const view = createView(message.sab);
      async function call(op, path, offset, length) {
        encodeRequest(view, { op, path, offset, length });
        const deadline = Date.now() + 2000;
        while (Atomics.load(view.i32, 0) !== STATE_RESPONSE) {
          if (Date.now() > deadline) throw new Error(`broker timeout for ${path}`);
          await new Promise((resolve) => setTimeout(resolve, 1));
        }
        const response = decodeResponse(view);
        Atomics.store(view.i32, 0, STATE_IDLE);
        Atomics.notify(view.i32, 0, 1);
        return response;
      }
      const stat = await call(STAT, "/d2data.mpq", 0, 0);
      seen.push(["stat", stat.status, JSON.parse(dec.decode(stat.data))]);
      const read = await call(READ, "/d2data.mpq", 6, 5);
      seen.push(["read", read.status, dec.decode(read.data)]);
      const list = await call(READDIR, "/", 0, 0);
      seen.push(["readdir", list.status, JSON.parse(dec.decode(list.data))]);
      const writer = createOpfsWriter(outRoot, message.gen);
      await writer.writeFile("items.json", enc.encode("{}"));
      emit({ type: "done", count: 1, gen: message.gen, audio: "wav" });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
  const deps = createSetupDeps({
    build: "b1",
    root: outRoot,
    gen: "g-1",
    source: { kind: "dir", dir: "D2", dirSource: inputHandle },
    includeMusic: false,
    createWorker: harness.createWorker,
    brokerIntervalMs: 2,
  });
  const result = await deps.extract("D2");
  assert.deepEqual(seen, [
    ["stat", 0, { size: inputBytes.length }],
    ["read", 0, "input"],
    ["readdir", 0, ["d2data.mpq"]],
  ]);
  assert.deepEqual(harness.instances[0].posted[0].options, {
    gen: "g-1",
    includeMusic: false,
    compression: "fast",
    workers: true,
    lanes: 4,
  });
  assert.equal(result.gen, "g-1");
  const active = await readActive(outRoot);
  assert.equal(active.gen, "g-1");
  assert.equal(active.build, "b1");
});

test("extract broker loop answers without polling when Atomics.waitAsync is available", async () => {
  const inputBytes = enc.encode("event driven");
  const outRoot = makeOpfsRoot().root;
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const view = createView(message.sab);
      encodeRequest(view, { op: READ, path: "/d2data.mpq", offset: 0, length: inputBytes.length });
      Atomics.notify(view.i32, 0, 1);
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
  const origSetInterval = globalThis.setInterval;
  let pollingStarted = 0;
  globalThis.setInterval = (...args) => {
    pollingStarted++;
    return origSetInterval(...args);
  };
  try {
    const result = await deps.extract("D2");
    assert.equal(result.gen, "g-1");
  } finally {
    globalThis.setInterval = origSetInterval;
  }
  assert.equal(pollingStarted, 0);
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
      Atomics.notify(nestedView.i32, 0, 1);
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
  Atomics.notify(nestedView.i32, 0, 1);
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(Atomics.load(nestedView.i32, 0), STATE_REQUEST);
});

test("extract lane options default to 4 and cap mobile/low-memory runs at 2", async () => {
  const run = async (extra) => {
    const root = makeOpfsRoot().root;
    const harness = createFakeWorkerHarness(({ message, emit }) => {
      if (message.type !== "start") return;
      void (async () => {
        const writer = createOpfsWriter(root, message.gen);
        await writer.writeFile("items.json", enc.encode("{}"));
        emit({ type: "done", count: 0, gen: message.gen, audio: "wav" });
      })().catch((err) => emit({ type: "error", message: String(err) }));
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

function simpleExtractionHarness(root) {
  return createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      await writer.writeFile("items.json", enc.encode("{}"));
      emit({ type: "done", count: 1, gen: message.gen, audio: "m4a", includeMusic: true });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
}

test("extract requests persistent storage best-effort before extraction", async () => {
  for (const mode of ["resolve", "reject", "absent"]) {
    const root = makeOpfsRoot().root;
    const events = [];
    const harness = createFakeWorkerHarness(({ message, emit }) => {
      if (message.type !== "start") return;
      events.push("start");
      void (async () => {
        const writer = createOpfsWriter(root, message.gen);
        await writer.writeFile("items.json", enc.encode("{}"));
        emit({ type: "done", count: 1, gen: message.gen, audio: "m4a", includeMusic: true });
      })().catch((err) => emit({ type: "error", message: String(err) }));
    });
    const navigator =
      mode === "absent"
        ? {}
        : {
            storage: {
              async persist() {
                events.push("persist");
                if (mode === "reject") throw new Error("persist denied");
                return true;
              },
            },
          };
    const deps = createSetupDeps({
      build: "b",
      root,
      gen: "g-1",
      source: fakeSource(),
      createWorker: harness.createWorker,
      brokerIntervalMs: 5,
      navigator,
    });
    const result = await deps.extract("Diablo II");
    assert.equal(result.gen, "g-1", mode);
    if (mode !== "absent") {
      assert.equal(events[0], "persist", `${mode}: storage.persist runs before the worker starts`);
    }
    assert.equal((await readActive(root)).gen, "g-1", mode);
  }
});

test("extract emits finalizing, ignores cancel once worker done, and completes activation", async () => {
  const root = makeOpfsRoot().root;
  let releaseHash;
  const hashGate = new Promise((resolve) => {
    releaseHash = resolve;
  });
  let hashStarted = false;
  let sawFinalizingBeforeHash = false;
  const progress = [];
  const harness = createFakeWorkerHarness(({ message, emit }) => {
    if (message.type !== "start") return;
    void (async () => {
      const writer = createOpfsWriter(root, message.gen);
      await writer.writeFile("items.json", enc.encode('{"ok":true}'));
      emit({ type: "done", count: 1, gen: message.gen, audio: "m4a", includeMusic: true });
    })().catch((err) => emit({ type: "error", message: String(err) }));
  });
  const deps = createSetupDeps({
    build: "b",
    root,
    gen: "g-final",
    source: fakeSource(),
    createWorker: harness.createWorker,
    brokerIntervalMs: 5,
    sha256: async (bytes) => {
      hashStarted = true;
      sawFinalizingBeforeHash = progress.some((event) => event.type === "finalizing");
      await hashGate;
      return createHash("sha256").update(bytes).digest("hex");
    },
  });
  const pending = deps.extract("Diablo II", (event) => progress.push(event));
  const deadline = Date.now() + 2000;
  while (!hashStarted) {
    if (Date.now() > deadline) throw new Error("hashGeneration never started");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(sawFinalizingBeforeHash, true, "finalizing is emitted before hashing starts");
  deps.cancel();
  releaseHash();
  const result = await pending;
  assert.equal(result.cancelled, undefined);
  assert.equal(result.gen, "g-final");
  assert.equal(progress.some((event) => event.type === "cancelled"), false);
  const finalizingIndex = progress.findIndex((event) => event.type === "finalizing");
  const doneIndex = progress.findIndex((event) => event.type === "done");
  assert.ok(finalizingIndex >= 0, "finalizing progress emitted");
  assert.ok(doneIndex > finalizingIndex, "done progress emitted after finalizing");
  assert.equal((await readActive(root)).gen, "g-final");
});

test("extract notifies the Service Worker of OPFS changes without stalling", async () => {
  const run = async (navigator) => {
    const root = makeOpfsRoot().root;
    const harness = simpleExtractionHarness(root);
    const deps = createSetupDeps({
      build: "b",
      root,
      gen: "g-1",
      source: fakeSource(),
      createWorker: harness.createWorker,
      brokerIntervalMs: 5,
      navigator,
    });
    return await deps.extract("Diablo II");
  };

  const controllerMessages = [];
  const activeMessages = [];
  const controller = { postMessage: (message) => controllerMessages.push(message) };
  const active = { postMessage: (message) => activeMessages.push(message) };
  await run({
    storage: { persist: async () => true },
    serviceWorker: { controller, ready: Promise.resolve({ active }) },
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(controllerMessages, ["d2s-opfs-changed"]);
  assert.deepEqual(activeMessages, ["d2s-opfs-changed"]);

  const sameMessages = [];
  const same = { postMessage: (message) => sameMessages.push(message) };
  await run({
    storage: { persist: async () => true },
    serviceWorker: { controller: same, ready: Promise.resolve({ active: same }) },
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(sameMessages, ["d2s-opfs-changed"], "distinct targets only are notified");

  const readyOnlyMessages = [];
  const readyOnly = { postMessage: (message) => readyOnlyMessages.push(message) };
  await run({
    storage: { persist: async () => true },
    serviceWorker: { controller: null, ready: Promise.resolve({ active: readyOnly }) },
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(readyOnlyMessages, ["d2s-opfs-changed"]);

  const absentResult = await run({ storage: { persist: async () => true } });
  assert.equal(absentResult.gen, "g-1");

  const pendingControllerMessages = [];
  const pendingController = { postMessage: (message) => pendingControllerMessages.push(message) };
  const startedAt = Date.now();
  const result = await run({
    storage: { persist: async () => true },
    serviceWorker: { controller: pendingController, ready: new Promise(() => {}) },
  });
  assert.equal(result.gen, "g-1");
  assert.ok(Date.now() - startedAt < 400, "extraction does not wait for serviceWorker.ready");
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(pendingControllerMessages, ["d2s-opfs-changed"]);
});
