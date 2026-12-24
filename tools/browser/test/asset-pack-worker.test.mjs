import test from "node:test";
import assert from "node:assert/strict";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";
import {
  activate,
  genPath,
  newGeneration,
  readActive,
  readOpfsFile,
  writeOpfsFile,
} from "../shim/opfs.js";
import { buildManifest, exportPack, importPack } from "../shim/asset-pack.mjs";
import {
  createPackWorker,
  decodeMessage,
  encodeMessage,
  errorMessage,
} from "../shim/asset-pack.worker.js";

const enc = new TextEncoder();
const dec = new TextDecoder();

// fake-opfs.mjs exposes SyncAccessHandle but not createWritable(), which
// writeOpfsFile (R1) uses. Wrap its handles with a minimal createWritable.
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

function makeRoot() {
  const state = { files: new Map(), dirs: new Set([""]) };
  const root = wrapDir(fakeDirHandle(state), state);
  return { root, state };
}

function concat(list) {
  const out = new Uint8Array(list.reduce((n, part) => n + part.length, 0));
  let off = 0;
  for (const part of list) {
    out.set(part, off);
    off += part.length;
  }
  return out;
}

async function seedActive(root, files, build = "build-n3") {
  const gen = await newGeneration(root, { build });
  const map = new Map();
  for (const [path, value] of Object.entries(files)) {
    const bytes = typeof value === "string" ? enc.encode(value) : value;
    map.set(path, bytes);
    await writeOpfsFile(root, `${genPath(gen)}/${path}`, bytes);
  }
  const { manifest, manifestHash: hash } = await buildManifest(map, { build });
  await activate(root, { gen, build, manifestHash: hash });
  return { gen, map, manifest, manifestHash: hash };
}

function makeWorker(options = {}) {
  const messages = [];
  const transfers = [];
  const worker = createPackWorker({
    ...options,
    post(message, transfer) {
      messages.push(message);
      transfers.push(transfer ?? []);
    },
  });
  return { worker, messages, transfers };
}

test("decodeMessage validates and normalizes inbound protocol messages", () => {
  assert.deepEqual(decodeMessage({ type: "export-start", extra: true }), { type: "export-start" });
  assert.deepEqual(decodeMessage({ type: "import-begin", totalBytes: 0 }), {
    type: "import-begin",
    totalBytes: 0,
  });
  assert.deepEqual(decodeMessage({ type: "import-begin", totalBytes: 1234 }), {
    type: "import-begin",
    totalBytes: 1234,
  });
  assert.deepEqual(decodeMessage({ type: "import-end" }), { type: "import-end" });
  assert.deepEqual(decodeMessage({ type: "cancel" }), { type: "cancel" });

  const buffer = new Uint8Array([1, 2, 3]).buffer;
  assert.equal(decodeMessage({ type: "import-chunk", data: buffer }).data, buffer);

  const fullView = new Uint8Array([4, 5, 6]);
  assert.equal(decodeMessage({ type: "import-chunk", data: fullView }).data, fullView.buffer);

  const backing = new Uint8Array([9, 8, 7, 6, 5]);
  const partial = decodeMessage({ type: "import-chunk", data: backing.subarray(1, 4) });
  assert.ok(partial.data instanceof ArrayBuffer);
  assert.deepEqual([...new Uint8Array(partial.data)], [8, 7, 6]);

  assert.throws(() => decodeMessage(null), /must be an object/);
  assert.throws(() => decodeMessage([]), /must be an object/);
  assert.throws(() => decodeMessage("export-start"), /must be an object/);
  assert.throws(() => decodeMessage({ type: "nope" }), /unknown message type/);
  assert.throws(() => decodeMessage({ type: "import-begin" }), /totalBytes/);
  assert.throws(() => decodeMessage({ type: "import-begin", totalBytes: -1 }), /totalBytes/);
  assert.throws(() => decodeMessage({ type: "import-begin", totalBytes: 1.5 }), /totalBytes/);
  assert.throws(() => decodeMessage({ type: "import-begin", totalBytes: "3" }), /totalBytes/);
  assert.throws(() => decodeMessage({ type: "import-chunk" }), /ArrayBuffer/);
  assert.throws(() => decodeMessage({ type: "import-chunk", data: "abc" }), /ArrayBuffer/);
  assert.throws(() => decodeMessage({ type: "import-chunk", data: null }), /ArrayBuffer/);
});

test("encodeMessage validates outbound messages and copies chunk buffers", () => {
  assert.equal(errorMessage(new Error("boom")), "boom");
  assert.equal(errorMessage("plain"), "plain");

  const backing = new Uint8Array([1, 2, 3, 4, 5]);
  const chunk = encodeMessage({ type: "chunk", data: backing.subarray(1, 4) });
  assert.equal(chunk.type, "chunk");
  assert.ok(chunk.data instanceof ArrayBuffer);
  assert.deepEqual([...new Uint8Array(chunk.data)], [2, 3, 4]);
  assert.notEqual(chunk.data, backing.buffer);
  assert.deepEqual([...backing], [1, 2, 3, 4, 5]);

  const source = new Uint8Array([7, 8]).buffer;
  const copied = encodeMessage({ type: "chunk", data: source });
  assert.notEqual(copied.data, source);
  assert.deepEqual([...new Uint8Array(copied.data)], [7, 8]);
  assert.equal(source.byteLength, 2);

  assert.deepEqual(
    encodeMessage({ type: "export-done", manifestHash: "abc", totalBytes: 5 }),
    { type: "export-done", manifestHash: "abc", totalBytes: 5 },
  );
  assert.deepEqual(encodeMessage({ type: "progress", bytes: 1, total: 4 }), {
    type: "progress",
    bytes: 1,
    total: 4,
  });
  assert.deepEqual(encodeMessage({ type: "pack-done", manifestHash: "abc" }), {
    type: "pack-done",
    manifestHash: "abc",
  });
  assert.deepEqual(encodeMessage({ type: "error", message: "boom" }), {
    type: "error",
    message: "boom",
  });

  assert.throws(() => encodeMessage(null), /must be an object/);
  assert.throws(() => encodeMessage({ type: "other" }), /unknown message type/);
  assert.throws(() => encodeMessage({ type: "chunk", data: "x" }), /chunk data/);
  assert.throws(
    () => encodeMessage({ type: "export-done", manifestHash: "", totalBytes: 0 }),
    /manifestHash/,
  );
  assert.throws(
    () => encodeMessage({ type: "export-done", manifestHash: "a", totalBytes: -1 }),
    /totalBytes/,
  );
  assert.throws(
    () => encodeMessage({ type: "export-done", manifestHash: "a" }),
    /totalBytes/,
  );
  assert.throws(() => encodeMessage({ type: "progress", bytes: -1, total: 2 }), /bytes/);
  assert.throws(() => encodeMessage({ type: "progress", bytes: 1, total: "2" }), /total/);
  assert.throws(() => encodeMessage({ type: "pack-done" }), /manifestHash/);
  assert.throws(() => encodeMessage({ type: "error", message: 5 }), /error message/);

  assert.throws(() => createPackWorker(), /post must be a function/);
  assert.throws(() => createPackWorker({ post() {}, getRoot: 1 }), /getRoot must be a function/);
});

test("worker exports the active generation as transferable chunks", async () => {
  const binary = new Uint8Array(300 * 1024);
  for (let i = 0; i < binary.length; i++) binary[i] = (i * 31 + 7) & 0xff;
  const files = {
    "units/a.json": JSON.stringify({ units: [{ id: "u1", name: "grunt" }] }),
    "img/b.bin": binary,
    "nested/dir/c.json": JSON.stringify({ ok: true }),
  };
  const { root } = makeRoot();
  const seeded = await seedActive(root, files, "build-export");

  const { worker, messages, transfers } = makeWorker({ root });
  worker.handleMessage({ type: "export-start" });
  await worker.whenIdle();

  assert.equal(messages.at(-1).type, "export-done");
  assert.equal(messages.filter((m) => m.type === "error").length, 0);
  assert.equal(messages.filter((m) => m.type === "export-done").length, 1);
  const done = messages.at(-1);
  assert.deepEqual(done, {
    type: "export-done",
    manifestHash: seeded.manifestHash,
    totalBytes: seeded.manifest.totalBytes,
  });

  const chunkMessages = messages.filter((m) => m.type === "chunk");
  assert.ok(chunkMessages.length >= 3);
  const parts = [];
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    if (message.type === "chunk") {
      assert.ok(message.data instanceof ArrayBuffer);
      assert.ok(message.data.byteLength > 0);
      assert.deepEqual(transfers[i], [message.data]);
      parts.push(new Uint8Array(message.data).slice());
    } else {
      assert.deepEqual(transfers[i], []);
    }
  }
  const packBytes = concat(parts);
  assert.deepEqual([...packBytes.subarray(0, 4)], [0x50, 0x4b, 0x03, 0x04]);

  // The worker's chunk stream is a valid pack per the codec.
  const dest = makeRoot();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(packBytes);
      controller.close();
    },
  });
  const imported = await importPack(stream, dest.root);
  assert.equal(imported.manifestHash, seeded.manifestHash);
  const active = await readActive(dest.root);
  assert.equal(active.manifestHash, seeded.manifestHash);
  assert.equal(active.build, "build-export");
  const exportedJson = await readOpfsFile(dest.root, `${genPath(active.gen)}/units/a.json`);
  assert.equal(await exportedJson.text(), files["units/a.json"]);
  const exportedBin = await readOpfsFile(dest.root, `${genPath(active.gen)}/img/b.bin`);
  assert.ok(Buffer.from(await exportedBin.arrayBuffer()).equals(Buffer.from(binary)));
});

test("worker imports a streamed pack, reports progress and activates it", async () => {
  const files = {
    "units/a.json": JSON.stringify({ units: [1, 2, 3] }),
    "img/b.bin": new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
  };
  const source = makeRoot();
  const seeded = await seedActive(source.root, files, "build-import");
  const parts = [];
  await exportPack(source.root, (chunk) => {
    parts.push(chunk.slice());
  });
  const packBytes = concat(parts);

  const dest = makeRoot();
  const { worker, messages, transfers } = makeWorker({ root: dest.root });
  worker.handleMessage({ type: "import-begin", totalBytes: packBytes.length });
  const stepSizes = [1, 7, 64, 1024];
  let offset = 0;
  let index = 0;
  while (offset < packBytes.length) {
    const size = stepSizes[Math.min(index, stepSizes.length - 1)];
    const part = packBytes.slice(offset, Math.min(offset + size, packBytes.length));
    worker.handleMessage({ type: "import-chunk", data: part.buffer });
    offset += part.length;
    index++;
  }
  worker.handleMessage({ type: "import-end" });
  await worker.whenIdle();

  assert.equal(messages.filter((m) => m.type === "error").length, 0);
  assert.equal(messages.at(-1).type, "pack-done");
  assert.equal(messages.at(-1).manifestHash, seeded.manifestHash);
  assert.ok(transfers.every((list) => Array.isArray(list) && list.length === 0));

  const progress = messages.filter((m) => m.type === "progress");
  assert.ok(progress.length >= 2);
  for (const event of progress) {
    assert.equal(event.total, seeded.manifest.totalBytes);
    assert.ok(event.bytes >= 0 && event.bytes <= event.total);
  }
  assert.ok(progress.some((event) => event.bytes === 0));
  assert.equal(progress.at(-1).bytes, seeded.manifest.totalBytes);
  assert.equal(progress.at(-1).total, seeded.manifest.totalBytes);

  const active = await readActive(dest.root);
  assert.equal(active.manifestHash, seeded.manifestHash);
  assert.equal(active.build, "build-import");
  const jsonFile = await readOpfsFile(dest.root, `${genPath(active.gen)}/units/a.json`);
  assert.equal(await jsonFile.text(), files["units/a.json"]);
  const binFile = await readOpfsFile(dest.root, `${genPath(active.gen)}/img/b.bin`);
  assert.deepEqual([...new Uint8Array(await binFile.arrayBuffer())], [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("failed import leaves the active generation intact and the worker usable", async () => {
  const files = {
    "units/a.json": JSON.stringify({ units: [] }),
    "img/b.bin": new Uint8Array(64).fill(7),
  };
  const { root, state } = makeRoot();
  const seeded = await seedActive(root, files, "build-old");
  const parts = [];
  await exportPack(root, (chunk) => {
    parts.push(chunk.slice());
  });
  const packBytes = concat(parts);
  const truncated = packBytes.slice(0, packBytes.length - 12);
  const activeBefore = state.files.get("d2/active.json").slice();
  const gensBefore = [...state.dirs].filter((dir) => /^d2\/g-[^/]+$/.test(dir)).sort();
  assert.deepEqual(gensBefore, [`d2/${seeded.gen}`]);

  const { worker, messages } = makeWorker({ root });
  worker.handleMessage({ type: "import-begin", totalBytes: truncated.length });
  for (let off = 0; off < truncated.length; off += 97) {
    const part = truncated.slice(off, Math.min(off + 97, truncated.length));
    worker.handleMessage({ type: "import-chunk", data: part.buffer });
  }
  worker.handleMessage({ type: "import-end" });
  await worker.whenIdle();

  assert.equal(messages.filter((m) => m.type === "pack-done").length, 0);
  const errors = messages.filter((m) => m.type === "error");
  assert.equal(errors.length, 1);
  assert.equal(typeof errors[0].message, "string");
  assert.ok(errors[0].message.length > 0);

  assert.deepEqual(state.files.get("d2/active.json"), activeBefore);
  assert.equal(dec.decode(state.files.get(`d2/${seeded.gen}/units/a.json`)), files["units/a.json"]);
  assert.deepEqual(
    [...state.dirs].filter((dir) => /^d2\/g-[^/]+$/.test(dir)).sort(),
    gensBefore,
  );
  assert.equal((await readActive(root)).manifestHash, seeded.manifestHash);

  // The same worker accepts a complete pack afterwards.
  messages.length = 0;
  worker.handleMessage({ type: "import-begin", totalBytes: packBytes.length });
  worker.handleMessage({ type: "import-chunk", data: packBytes.slice().buffer });
  worker.handleMessage({ type: "import-end" });
  await worker.whenIdle();
  assert.equal(messages.at(-1).type, "pack-done");
  assert.equal(messages.at(-1).manifestHash, seeded.manifestHash);
});

test("worker reports protocol errors, aborts a bad import and guards busy state", async () => {
  const { root } = makeRoot();
  const { worker, messages } = makeWorker({ root });

  worker.handleMessage({ type: "import-chunk", data: new ArrayBuffer(1) });
  assert.deepEqual(messages.at(-1), {
    type: "error",
    message: "asset-pack worker: import-chunk before import-begin",
  });
  worker.handleMessage({ type: "import-end" });
  assert.deepEqual(messages.at(-1), {
    type: "error",
    message: "asset-pack worker: import-end before import-begin",
  });
  worker.handleMessage({ type: "nope" });
  assert.match(messages.at(-1).message, /unknown message type/);
  worker.handleMessage({ type: "import-begin", totalBytes: -1 });
  assert.match(messages.at(-1).message, /totalBytes/);
  worker.handleMessage(null);
  assert.match(messages.at(-1).message, /must be an object/);
  assert.ok(messages.every((m) => m.type === "error"));

  const beforeBadImport = messages.length;
  worker.handleMessage({ type: "import-begin", totalBytes: 20 });
  worker.handleMessage({ type: "import-chunk", data: 42 });
  await worker.whenIdle();
  const badImportMessages = messages.slice(beforeBadImport);
  assert.equal(badImportMessages.length, 1);
  assert.equal(badImportMessages[0].type, "error");
  assert.ok(badImportMessages[0].message.length > 0);
  assert.equal(await readActive(root), null);

  const beforeEmptyExport = messages.length;
  worker.handleMessage({ type: "export-start" });
  await worker.whenIdle();
  assert.equal(messages.slice(beforeEmptyExport).length, 1);
  assert.equal(messages.at(-1).type, "error");
  assert.match(messages.at(-1).message, /no active generation/);

  const seededRoot = makeRoot();
  await seedActive(seededRoot.root, { "a.json": "{}" }, "build-busy");
  const busy = makeWorker({ root: seededRoot.root });
  busy.worker.handleMessage({ type: "export-start" });
  busy.worker.handleMessage({ type: "export-start" });
  await busy.worker.whenIdle();
  const busyErrors = busy.messages.filter((m) => m.type === "error");
  assert.equal(busyErrors.length, 1);
  assert.match(busyErrors[0].message, /busy/);
  assert.equal(busy.messages.filter((m) => m.type === "export-done").length, 1);
  assert.ok(busy.messages.filter((m) => m.type === "chunk").length >= 1);
  assert.equal(busy.messages.at(-1).type, "export-done");
});

test("worker cancel aborts an active import, cleans its staging generation and stays usable", async () => {
  const source = makeRoot();
  const seeded = await seedActive(
    source.root,
    {
      "units/a.json": '{"units":[1,2,3]}',
      "big.bin": new Uint8Array(200000).fill(7),
    },
    "build-cancel-src",
  );
  const parts = [];
  await exportPack(source.root, (chunk) => parts.push(chunk.slice()));
  const packBytes = concat(parts);

  const dest = makeRoot();
  const old = await seedActive(dest.root, { "old.json": '{"old":true}' }, "build-cancel-old");
  const activeBefore = dest.state.files.get("d2/active.json").slice();
  const gensBefore = [...dest.state.dirs].filter((dir) => /^d2\/g-[^/]+$/.test(dir)).sort();

  const { worker, messages } = makeWorker({ root: dest.root });
  worker.handleMessage({ type: "import-begin", totalBytes: packBytes.length });
  worker.handleMessage({ type: "import-chunk", data: packBytes.slice().buffer });
  // Let the worker create the unactivated staging generation (it waits for
  // more stream input before central-directory completion/activation).
  const deadline = Date.now() + 1000;
  while (
    Date.now() < deadline &&
    ![...dest.state.dirs].some(
      (dir) => /^d2\/g-[^/]+$/.test(dir) && !gensBefore.includes(dir),
    )
  ) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.ok(
    [...dest.state.dirs].some((dir) => /^d2\/g-[^/]+$/.test(dir) && !gensBefore.includes(dir)),
    "staging generation created before cancel",
  );
  assert.deepEqual(dest.state.files.get("d2/active.json"), activeBefore);

  worker.handleMessage({ type: "cancel" });
  await worker.whenIdle();

  const errors = messages.filter((m) => m.type === "error");
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /cancel/i);
  assert.deepEqual(dest.state.files.get("d2/active.json"), activeBefore);
  const gensAfter = [...dest.state.dirs].filter((dir) => /^d2\/g-[^/]+$/.test(dir)).sort();
  assert.deepEqual(gensAfter, gensBefore, "unactivated staging generation removed");
  assert.equal((await readActive(dest.root)).gen, old.gen);

  // Worker is idle again and can import a complete pack.
  messages.length = 0;
  worker.handleMessage({ type: "import-begin", totalBytes: packBytes.length });
  worker.handleMessage({ type: "import-chunk", data: packBytes.slice().buffer });
  worker.handleMessage({ type: "import-end" });
  await worker.whenIdle();
  assert.equal(messages.at(-1).type, "pack-done");
  assert.equal(messages.at(-1).manifestHash, seeded.manifestHash);

  // Cancel with no active import reports an error instead of crashing.
  messages.length = 0;
  worker.handleMessage({ type: "cancel" });
  await worker.whenIdle();
  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, "error");
  assert.match(messages[0].message, /no active import/i);
});

test("worker resolves root through getRoot and navigator.storage.getDirectory", async () => {
  const { root } = makeRoot();
  await seedActive(root, { "a.json": "{}" }, "build-root");

  let getRootCalls = 0;
  const viaGetRoot = makeWorker({
    getRoot: async () => {
      getRootCalls++;
      return root;
    },
  });
  viaGetRoot.worker.handleMessage({ type: "export-start" });
  await viaGetRoot.worker.whenIdle();
  assert.equal(getRootCalls, 1);
  assert.equal(viaGetRoot.messages.at(-1).type, "export-done");

  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let navigatorCalls = 0;
  try {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        storage: {
          async getDirectory() {
            navigatorCalls++;
            return root;
          },
        },
      },
    });
    const viaNavigator = makeWorker();
    viaNavigator.worker.handleMessage({ type: "export-start" });
    await viaNavigator.worker.whenIdle();
    assert.equal(navigatorCalls, 1);
    assert.equal(viaNavigator.messages.at(-1).type, "export-done");
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else delete globalThis.navigator;
  }

  const noSeam = makeWorker();
  noSeam.worker.handleMessage({ type: "export-start" });
  await noSeam.worker.whenIdle();
  assert.equal(noSeam.messages.length, 1);
  assert.equal(noSeam.messages[0].type, "error");
  assert.match(noSeam.messages[0].message, /navigator\.storage\.getDirectory/);
});
