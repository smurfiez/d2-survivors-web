import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { deflateSync, unzipSync, zipSync } from "../shim/vendor/fflate.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";
import {
  activate,
  genPath,
  newGeneration,
  readActive,
  readOpfsFile,
  writeOpfsFile,
} from "../shim/opfs.js";
import {
  PACK_FORMAT,
  buildManifest,
  classifyCompression,
  exportPack,
  importPack,
  manifestHash,
  validateEntryPath,
} from "../shim/asset-pack.mjs";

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

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function bytesOf(value) {
  return typeof value === "string" ? enc.encode(value) : value;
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

function streamOf(bytes, chunkSize = 7) {
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += chunkSize) {
        controller.enqueue(bytes.slice(i, i + chunkSize));
      }
      controller.close();
    },
  });
}

function pullStream(bytes, chunkSize) {
  const tracker = { pulls: 0, consumed: 0, offset: 0 };
  tracker.stream = new ReadableStream(
    {
      pull(controller) {
        if (tracker.offset >= bytes.length) {
          controller.close();
          return;
        }
        const end = Math.min(bytes.length, tracker.offset + chunkSize);
        const chunk = bytes.slice(tracker.offset, end);
        tracker.offset = end;
        tracker.pulls++;
        tracker.consumed += chunk.length;
        controller.enqueue(chunk);
      },
    },
    { highWaterMark: 0 },
  );
  return tracker;
}

async function seedActive(root, files, build = "build-1") {
  const gen = await newGeneration(root, { build });
  const map = new Map();
  for (const [path, value] of Object.entries(files)) {
    const bytes = bytesOf(value);
    map.set(path, bytes);
    await writeOpfsFile(root, `${genPath(gen)}/${path}`, bytes);
  }
  const { manifest, manifestHash: hash } = await buildManifest(map, { build });
  const pointer = await activate(root, { gen, build, manifestHash: hash });
  return { gen, map, manifest, manifestHash: hash, pointer };
}

async function exportBytes(root) {
  const chunks = [];
  const result = await exportPack(root, async (chunk) => {
    chunks.push(chunk.slice());
  });
  return { ...result, chunks, bytes: concat(chunks) };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function putU16(bytes, off, value) {
  bytes[off] = value & 0xff;
  bytes[off + 1] = (value >>> 8) & 0xff;
}

function putU32(bytes, off, value) {
  bytes[off] = value & 0xff;
  bytes[off + 1] = (value >>> 8) & 0xff;
  bytes[off + 2] = (value >>> 16) & 0xff;
  bytes[off + 3] = (value >>> 24) & 0xff;
}

// Test-side standard ZIP writer matching the pack container: local headers
// with flag 0 and known sizes/CRC, then central directory + EOCD. Allows
// arbitrary/duplicate/bad names for rejection tests.
function makeZip(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const data = bytesOf(entry.data);
    const level = entry.level ?? 0;
    const method = level > 0 ? 8 : 0;
    const payload = method === 8 ? deflateSync(data, { level }) : data;
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length);
    putU32(local, 0, 0x04034b50);
    putU16(local, 4, 20);
    putU16(local, 6, 0);
    putU16(local, 8, method);
    putU16(local, 10, 0);
    putU16(local, 12, 0);
    putU32(local, 14, crc);
    putU32(local, 18, payload.length);
    putU32(local, 22, data.length);
    putU16(local, 26, nameBytes.length);
    putU16(local, 28, 0);
    local.set(nameBytes, 30);
    parts.push(local, payload);
    central.push({
      nameBytes,
      method,
      crc,
      compSize: payload.length,
      uncompSize: data.length,
      localOffset: offset,
    });
    offset += local.length + payload.length;
  }
  let centralSize = 0;
  for (const meta of central) centralSize += 46 + meta.nameBytes.length;
  const cd = new Uint8Array(centralSize);
  let pos = 0;
  for (const meta of central) {
    putU32(cd, pos, 0x02014b50);
    putU16(cd, pos + 4, 20);
    putU16(cd, pos + 6, 20);
    putU16(cd, pos + 8, 0);
    putU16(cd, pos + 10, meta.method);
    putU16(cd, pos + 12, 0);
    putU16(cd, pos + 14, 0);
    putU32(cd, pos + 16, meta.crc);
    putU32(cd, pos + 20, meta.compSize);
    putU32(cd, pos + 24, meta.uncompSize);
    putU16(cd, pos + 28, meta.nameBytes.length);
    putU16(cd, pos + 30, 0);
    putU16(cd, pos + 32, 0);
    putU16(cd, pos + 34, 0);
    putU16(cd, pos + 36, 0);
    putU32(cd, pos + 38, 0);
    putU32(cd, pos + 42, meta.localOffset);
    cd.set(meta.nameBytes, pos + 46);
    pos += 46 + meta.nameBytes.length;
  }
  const eocd = new Uint8Array(22);
  putU32(eocd, 0, 0x06054b50);
  putU16(eocd, 4, 0);
  putU16(eocd, 6, 0);
  putU16(eocd, 8, central.length);
  putU16(eocd, 10, central.length);
  putU32(eocd, 12, centralSize);
  putU32(eocd, 16, offset);
  putU16(eocd, 20, 0);
  parts.push(cd, eocd);
  return concat(parts);
}

function rawManifest(files, { build = "build-1", totalBytes } = {}) {
  const entries = files.map((file) => {
    const bytes = bytesOf(file.data);
    return { path: file.path, size: bytes.length, sha256: sha256(bytes) };
  });
  return {
    format: PACK_FORMAT,
    build,
    totalBytes: totalBytes ?? entries.reduce((sum, file) => sum + file.size, 0),
    files: entries,
  };
}

function packFrom(entries, manifest) {
  return makeZip([
    { name: "manifest.json", data: JSON.stringify(manifest), level: 6 },
    ...entries.map((entry) => {
      const name = entry.name ?? entry.path;
      return {
        name,
        data: entry.data,
        level: entry.level ?? classifyCompression(name),
      };
    }),
  ]);
}

function u16(bytes, off) {
  return bytes[off] | (bytes[off + 1] << 8);
}

function u32(bytes, off) {
  return (
    (bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16) | (bytes[off + 3] << 24)) >>> 0
  );
}

function centralEntries(bytes) {
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (u32(bytes, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  assert.notEqual(eocd, -1, "missing end-of-central-directory record");
  const count = u16(bytes, eocd + 10);
  let off = u32(bytes, eocd + 16);
  const entries = [];
  for (let i = 0; i < count; i++) {
    assert.equal(u32(bytes, off), 0x02014b50, "expected central directory header");
    const flags = u16(bytes, off + 8);
    const method = u16(bytes, off + 10);
    const dosTime = u16(bytes, off + 12);
    const dosDate = u16(bytes, off + 14);
    const nameLen = u16(bytes, off + 28);
    const extraLen = u16(bytes, off + 30);
    const commentLen = u16(bytes, off + 32);
    const crc = u32(bytes, off + 16);
    const compSize = u32(bytes, off + 20);
    const uncompSize = u32(bytes, off + 24);
    const localOff = u32(bytes, off + 42);
    const name = dec.decode(bytes.subarray(off + 46, off + 46 + nameLen));
    entries.push({
      name,
      method,
      flags,
      dosTime,
      dosDate,
      crc,
      compSize,
      uncompSize,
      localOff,
      localMethod: u16(bytes, localOff + 8),
      localFlags: u16(bytes, localOff + 6),
      localDosTime: u16(bytes, localOff + 10),
      localDosDate: u16(bytes, localOff + 12),
      localCrc: u32(bytes, localOff + 14),
      localCompSize: u32(bytes, localOff + 18),
      localUncompSize: u32(bytes, localOff + 22),
      localNameLen: u16(bytes, localOff + 26),
      localExtraLen: u16(bytes, localOff + 28),
    });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

test("validateEntryPath accepts safe relative paths and rejects unsafe ones", () => {
  for (const ok of ["a", "items.json", "a/b/c.png", "a..b", "..a", "dir/a.b-c_d", "sp ace.txt"]) {
    assert.equal(validateEntryPath(ok), true, `expected valid: ${ok}`);
  }
  const bad = [
    42,
    null,
    undefined,
    {},
    "",
    "/",
    "/d2/items.json",
    "\\",
    "a\\b",
    "a\0b",
    "..",
    "../x",
    "a/../b",
    "a/..",
    ".",
    "./a",
    "a/./b",
    "a//b",
    "a/",
    "a/b/",
  ];
  for (const path of bad) {
    assert.equal(validateEntryPath(path), false, `expected invalid: ${String(path)}`);
  }
});

test("classifyCompression returns 6 only for .json paths", () => {
  assert.equal(classifyCompression("items.json"), 6);
  assert.equal(classifyCompression("data/units.JSON"), 6);
  assert.equal(classifyCompression("manifest.json"), 6);
  assert.equal(classifyCompression("sheet.png"), 0);
  assert.equal(classifyCompression("audio/music.m4a"), 0);
  assert.equal(classifyCompression("bin.dat"), 0);
  assert.equal(classifyCompression("json"), 0);
  assert.equal(classifyCompression("items.json.bak"), 0);
});

test("manifestHash hashes sorted path/size/sha lines", async () => {
  const manifest = {
    files: [
      { path: "b.bin", size: 3, sha256: "b".repeat(64) },
      { path: "a/items.json", size: 12, sha256: "a".repeat(64) },
    ],
  };
  const expectedText =
    `a/items.json\0${12}\0${"a".repeat(64)}\n` + `b.bin\0${3}\0${"b".repeat(64)}\n`;
  const expected = createHash("sha256").update(expectedText, "utf8").digest("hex");
  assert.equal(await manifestHash(manifest), expected);

  const reversed = { files: [...manifest.files].reverse() };
  assert.equal(await manifestHash(reversed), expected);
  await assert.rejects(() => manifestHash(null), TypeError);
  await assert.rejects(() => manifestHash({}), TypeError);
  await assert.rejects(() => manifestHash({ files: [{ path: "a" }] }), TypeError);
});

test("buildManifest sorts files, sums totalBytes and hashes content", async () => {
  const json = enc.encode('{"a":1}');
  const bin = new Uint8Array([0, 1, 2, 3]);
  const files = new Map([
    ["z/last.bin", bin],
    ["items.json", json],
    ["a/first.txt", enc.encode("hi")],
  ]);
  const { manifest, manifestHash: hash } = await buildManifest(files, { build: "b-42" });

  assert.equal(manifest.format, PACK_FORMAT);
  assert.equal(manifest.build, "b-42");
  assert.deepEqual(
    manifest.files.map((file) => file.path),
    ["a/first.txt", "items.json", "z/last.bin"],
  );
  assert.equal(manifest.totalBytes, 2 + json.length + bin.length);
  for (const file of manifest.files) {
    assert.equal(file.size, files.get(file.path).length);
    assert.equal(file.sha256, sha256(files.get(file.path)));
  }
  assert.equal(hash, await manifestHash(manifest));

  await assert.rejects(() => buildManifest(files, {}), TypeError);
  await assert.rejects(() => buildManifest(files, { build: 7 }), TypeError);
  await assert.rejects(() => buildManifest("nope", { build: "x" }), TypeError);
  await assert.rejects(
    () => buildManifest(new Map([["../x", bin]]), { build: "x" }),
    /invalid path/,
  );
  await assert.rejects(
    () => buildManifest(new Map([["manifest.json", bin]]), { build: "x" }),
    /reserved/,
  );
  await assert.rejects(
    () => buildManifest(new Map([["x.bin", "string"]]), { build: "x" }),
    TypeError,
  );
});

test("round-trip streams pack into a new active generation and reports progress", async () => {
  const { root: src } = makeRoot();
  const files = {
    "items.json": '{"items":[1,2,3]}',
    "config/deep/data.JSON": '{"nested":true}',
    "assets/hero.bin": new Uint8Array(Array.from({ length: 256 }, (_, i) => i)),
    "audio/theme.m4a": new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x00, 0xff]),
    "empty.txt": new Uint8Array(0),
  };
  const seeded = await seedActive(src, files, "build-roundtrip");
  const exported = await exportBytes(src);

  assert.equal(exported.manifestHash, seeded.manifestHash);
  assert.equal(exported.totalBytes, seeded.manifest.totalBytes);
  assert.equal(
    exported.totalBytes,
    Object.values(files).reduce((sum, value) => sum + bytesOf(value).length, 0),
  );
  assert.ok(exported.chunks.length > 1, "exportPack should stream multiple chunks");

  const unzipped = unzipSync(exported.bytes);
  assert.ok(unzipped["manifest.json"]);
  const parsedManifest = JSON.parse(dec.decode(unzipped["manifest.json"]));
  assert.deepEqual(parsedManifest, seeded.manifest);
  assert.deepEqual(
    Object.keys(unzipped).sort(),
    ["manifest.json", ...Object.keys(files)].sort(),
  );

  const { root: dst, state: dstState } = makeRoot();
  const old = await seedActive(dst, { "old.json": '{"old":true}' }, "old-build");
  const progress = [];
  const result = await importPack(streamOf(exported.bytes, 5), dst, (event) => {
    progress.push(event);
  });

  assert.equal(result.manifestHash, exported.manifestHash);
  const active = await readActive(dst);
  assert.ok(active);
  assert.notEqual(active.gen, old.gen);
  assert.match(active.gen, /^g-/);
  assert.equal(active.build, "build-roundtrip");
  assert.equal(active.manifestHash, exported.manifestHash);

  // Old generation was retired and no manifest.json file was written into the gen.
  assert.equal([...dstState.dirs].some((dir) => dir === genPath(old.gen)), false);
  assert.equal(dstState.files.has(`${genPath(active.gen)}/manifest.json`), false);

  for (const [path, value] of Object.entries(files)) {
    const expected = bytesOf(value);
    const stored = new Uint8Array(
      await (await readOpfsFile(dst, `${genPath(active.gen)}/${path}`)).arrayBuffer(),
    );
    assert.deepEqual(stored, expected, `file ${path}`);
  }

  assert.ok(progress.length >= 2, "progress should be reported repeatedly");
  assert.deepEqual(progress[0], { bytes: 0, total: exported.totalBytes });
  for (let i = 1; i < progress.length; i++) {
    assert.equal(progress[i].total, exported.totalBytes);
    assert.ok(progress[i].bytes >= progress[i - 1].bytes, "progress bytes monotonic");
  }
  assert.deepEqual(progress.at(-1), {
    bytes: exported.totalBytes,
    total: exported.totalBytes,
  });

  // A pack delivered in a single stream chunk still starts progress at zero.
  const { root: single } = makeRoot();
  const singleProgress = [];
  await importPack(streamOf(exported.bytes, exported.bytes.length), single, (event) => {
    singleProgress.push(event);
  });
  assert.deepEqual(singleProgress[0], { bytes: 0, total: exported.totalBytes });
  assert.deepEqual(singleProgress.at(-1), {
    bytes: exported.totalBytes,
    total: exported.totalBytes,
  });
});

test("round-trip works with a single-byte-chunk stream and with empty packs", async () => {
  const { root: src } = makeRoot();
  await seedActive(src, { "a.json": '{"ok":1}', "b.bin": new Uint8Array([1, 2, 3]) }, "tiny");
  const exported = await exportBytes(src);

  const { root: dst } = makeRoot();
  const result = await importPack(streamOf(exported.bytes, 1), dst);
  assert.equal(result.manifestHash, exported.manifestHash);
  assert.equal((await readActive(dst)).build, "tiny");

  // Empty active generation exports a manifest-only pack and imports cleanly.
  const { root: emptySrc } = makeRoot();
  const gen = await newGeneration(emptySrc, { build: "empty-build" });
  const built = await buildManifest(new Map(), { build: "empty-build" });
  await activate(emptySrc, { gen, build: "empty-build", manifestHash: built.manifestHash });
  const emptyExport = await exportBytes(emptySrc);
  assert.equal(emptyExport.totalBytes, 0);
  assert.deepEqual(Object.keys(unzipSync(emptyExport.bytes)), ["manifest.json"]);

  const { root: emptyDst } = makeRoot();
  const progress = [];
  const emptyResult = await importPack(streamOf(emptyExport.bytes, 3), emptyDst, (p) =>
    progress.push(p),
  );
  assert.equal(emptyResult.manifestHash, built.manifestHash);
  const active = await readActive(emptyDst);
  assert.equal(active.build, "empty-build");
  assert.equal(active.manifestHash, built.manifestHash);
  assert.deepEqual(progress.at(-1), { bytes: 0, total: 0 });
});

test("exportPack is deterministic and uses level 6 for .json and 0 for binaries", async () => {
  const files = {
    "b.bin": new Uint8Array([9, 8, 7, 6, 5]),
    "a.json": enc.encode('{"hello":"world"}'.repeat(20)),
    "c.txt": enc.encode("plain text"),
    "nested/d.json": enc.encode('{"nested":1}'),
  };
  const { root: rootA } = makeRoot();
  await seedActive(rootA, files, "det-build");
  const first = await exportBytes(rootA);
  const second = await exportBytes(rootA);
  assert.deepEqual(first.bytes, second.bytes);
  assert.equal(first.manifestHash, second.manifestHash);

  // Different insertion order, different root / generation: same bytes.
  const { root: rootB } = makeRoot();
  const reversed = Object.fromEntries(Object.entries(files).reverse());
  await seedActive(rootB, reversed, "det-build");
  const third = await exportBytes(rootB);
  assert.deepEqual(third.bytes, first.bytes);
  assert.equal(third.manifestHash, first.manifestHash);

  const entries = centralEntries(first.bytes);
  assert.deepEqual(
    entries.map((entry) => entry.name),
    ["manifest.json", "a.json", "b.bin", "c.txt", "nested/d.json"],
  );
  for (const entry of entries) {
    const expectedMethod = entry.name === "manifest.json" || entry.name.endsWith(".json") ? 8 : 0;
    assert.equal(entry.method, expectedMethod, `central method for ${entry.name}`);
    assert.equal(entry.localMethod, expectedMethod, `local method for ${entry.name}`);
    assert.equal(entry.flags, 0, `central flags for ${entry.name}`);
    assert.equal(entry.localFlags, 0, `local flags for ${entry.name}`);
    assert.equal(entry.localCompSize, entry.compSize, `local compressed size for ${entry.name}`);
    assert.equal(entry.localUncompSize, entry.uncompSize, `local size for ${entry.name}`);
    assert.equal(entry.localCrc, entry.crc, `local crc for ${entry.name}`);
    assert.equal(entry.dosTime, 0, `central DOS time for ${entry.name}`);
    assert.equal(entry.dosDate, 0, `central DOS date for ${entry.name}`);
    assert.equal(entry.localDosTime, 0, `local DOS time for ${entry.name}`);
    assert.equal(entry.localDosDate, 0, `local DOS date for ${entry.name}`);
  }
  // Deflate .json entries should actually round-trip through unzipSync.
  const parsed = unzipSync(first.bytes);
  assert.deepEqual(parsed["b.bin"], files["b.bin"]);
  assert.equal(dec.decode(parsed["a.json"]), dec.decode(files["a.json"]));
  assert.equal(dec.decode(parsed["nested/d.json"]), dec.decode(files["nested/d.json"]));
});

test("exportPack streams stored binaries in bounded slices without retaining the tree", async () => {
  const { root } = makeRoot();
  const bigA = new Uint8Array(700000);
  const bigB = new Uint8Array(300000);
  for (let i = 0; i < bigA.length; i++) bigA[i] = (i * 13 + 5) & 0xff;
  for (let i = 0; i < bigB.length; i++) bigB[i] = (i * 7 + 3) & 0xff;
  const seeded = await seedActive(
    root,
    {
      "a-big.bin": bigA,
      "b-big.bin": bigB,
      "c.json": '{"stream":true}',
    },
    "stream-build",
  );

  const stats = { files: {}, maxChunk: 0, chunks: 0 };
  const trackedFile = (handle, rel) => ({
    kind: "file",
    get name() {
      return handle.name;
    },
    async getFile() {
      const file = await handle.getFile();
      const stat = (stats.files[rel.split("/").at(-1)] ??= {
        arrayBuffers: 0,
        arrayBufferBytes: 0,
        sliceCalls: 0,
        sliceBytes: 0,
        inFlight: 0,
        maxInFlight: 0,
      });
      return {
        get size() {
          return file.size;
        },
        async arrayBuffer() {
          stat.arrayBuffers++;
          stat.inFlight++;
          stat.maxInFlight = Math.max(stat.maxInFlight, stat.inFlight);
          try {
            const buf = await file.arrayBuffer();
            stat.arrayBufferBytes += buf.byteLength;
            return buf;
          } finally {
            stat.inFlight--;
          }
        },
        slice(start, end) {
          stat.sliceCalls++;
          const part = file.slice(start, end);
          return {
            get size() {
              return part.size;
            },
            async arrayBuffer() {
              stat.inFlight++;
              stat.maxInFlight = Math.max(stat.maxInFlight, stat.inFlight);
              try {
                const buf = await part.arrayBuffer();
                stat.sliceBytes += buf.byteLength;
                return buf;
              } finally {
                stat.inFlight--;
              }
            },
          };
        },
        async text() {
          return file.text();
        },
      };
    },
  });
  const trackedDir = (dir, prefix = "") => ({
    kind: "directory",
    async getDirectoryHandle(name, opts) {
      const child = await dir.getDirectoryHandle(name, opts);
      return trackedDir(child, prefix ? `${prefix}/${name}` : name);
    },
    async getFileHandle(name, opts) {
      const handle = await dir.getFileHandle(name, opts);
      return trackedFile(handle, prefix ? `${prefix}/${name}` : name);
    },
    removeEntry(name, opts) {
      return dir.removeEntry(name, opts);
    },
    async *entries() {
      yield* dir.entries();
    },
    async *keys() {
      yield* dir.keys();
    },
    async *values() {
      yield* dir.values();
    },
  });

  const chunks = [];
  const result = await exportPack(trackedDir(root), async (chunk) => {
    stats.chunks++;
    stats.maxChunk = Math.max(stats.maxChunk, chunk.length);
    chunks.push(chunk.slice());
  });
  assert.equal(result.manifestHash, seeded.manifestHash);
  assert.ok(stats.maxChunk <= 256 * 1024, `max emitted chunk ${stats.maxChunk}`);
  for (const [rel, size] of [
    ["a-big.bin", bigA.length],
    ["b-big.bin", bigB.length],
  ]) {
    const stat = stats.files[rel];
    assert.ok(stat, `stats for ${rel}`);
    assert.equal(stat.arrayBuffers, 1, `${rel}: full read only for hashing`);
    assert.ok(
      stat.sliceCalls >= Math.ceil(size / (256 * 1024)),
      `${rel}: streamed ${stat.sliceCalls} slices`,
    );
    assert.equal(stat.maxInFlight, 1, `${rel}: reads are sequential`);
    assert.ok(stat.sliceBytes >= size, `${rel}: full payload streamed via slices`);
  }
  const bytes = concat(chunks);
  const unzipped = unzipSync(bytes);
  assert.deepEqual(unzipped["a-big.bin"], bigA);
  assert.deepEqual(unzipped["b-big.bin"], bigB);
  assert.equal(dec.decode(unzipped["c.json"]), '{"stream":true}');
});

test("stored entries containing zip magic bytes round-trip deterministically", async () => {
  const magic = new Uint8Array([
    0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00,
    0x50, 0x4b, 0x07, 0x08, 0xde, 0xad, 0xbe, 0xef,
    0x50, 0x4b, 0x01, 0x02, 0x00, 0x00, 0x00, 0x00,
    0x50, 0x4b, 0x05, 0x06, 0x00, 0x00,
  ]);
  const files = {
    "a-magic.bin": magic,
    "z-follow.json": enc.encode('{"follow":true}'),
  };
  const { root: rootA } = makeRoot();
  await seedActive(rootA, files, "magic-build");
  const first = await exportBytes(rootA);
  const second = await exportBytes(rootA);
  assert.deepEqual(first.bytes, second.bytes);

  const { root: rootB } = makeRoot();
  await seedActive(rootB, { "z-follow.json": files["z-follow.json"], "a-magic.bin": magic }, "magic-build");
  const other = await exportBytes(rootB);
  assert.deepEqual(other.bytes, first.bytes);
  assert.equal(other.manifestHash, first.manifestHash);

  const entries = centralEntries(first.bytes);
  assert.deepEqual(
    entries.map((entry) => entry.name),
    ["manifest.json", "a-magic.bin", "z-follow.json"],
  );
  assert.equal(entries[1].method, 0);
  assert.equal(entries[1].compSize, magic.length);

  const unzipped = unzipSync(first.bytes);
  assert.deepEqual(unzipped["a-magic.bin"], magic);
  assert.equal(dec.decode(unzipped["z-follow.json"]), dec.decode(files["z-follow.json"]));

  const { root: dst } = makeRoot();
  const result = await importPack(streamOf(first.bytes, 3), dst);
  assert.equal(result.manifestHash, first.manifestHash);
  const active = await readActive(dst);
  const storedMagic = new Uint8Array(
    await (await readOpfsFile(dst, `${genPath(active.gen)}/a-magic.bin`)).arrayBuffer(),
  );
  const storedFollow = new Uint8Array(
    await (await readOpfsFile(dst, `${genPath(active.gen)}/z-follow.json`)).arrayBuffer(),
  );
  assert.deepEqual(storedMagic, magic);
  assert.deepEqual(storedFollow, files["z-follow.json"]);
});

test("exported zip uses standard local headers, CRC-32 and is readable by fflate unzipSync", async () => {
  const { root } = makeRoot();
  await seedActive(root, { "crc.txt": "123456789", "data.json": '{"x":1}' }, "crc-build");
  const exported = await exportBytes(root);
  const entries = centralEntries(exported.bytes);
  const crcEntry = entries.find((entry) => entry.name === "crc.txt");
  assert.ok(crcEntry);
  assert.equal(crcEntry.method, 0);
  assert.equal(crcEntry.compSize, 9);
  assert.equal(crcEntry.uncompSize, 9);
  assert.equal(crcEntry.crc, 0xcbf43926);
  assert.equal(crcEntry.localCrc, 0xcbf43926);
  const parsed = unzipSync(exported.bytes);
  assert.equal(dec.decode(parsed["crc.txt"]), "123456789");
  assert.equal(dec.decode(parsed["data.json"]), '{"x":1}');
});

test("importPack reads a standard flag-0 zip created by fflate zipSync", async () => {
  const { root } = makeRoot();
  const file = { path: "items.json", data: '{"ok":1}' };
  const manifest = rawManifest([file]);
  const zip = zipSync({
    "manifest.json": [enc.encode(JSON.stringify(manifest)), { level: 6 }],
    "items.json": [bytesOf(file.data), { level: 6 }],
  });
  const result = await importPack(streamOf(zip, 13), root);
  assert.equal(result.manifestHash, await manifestHash(manifest));
  const active = await readActive(root);
  assert.equal(active.build, "build-1");
  assert.equal(active.manifestHash, result.manifestHash);
  const stored = new Uint8Array(
    await (await readOpfsFile(root, `${genPath(active.gen)}/items.json`)).arrayBuffer(),
  );
  assert.deepEqual(stored, bytesOf(file.data));
});

test("round-trip of directory walk reads nested files from fake OPFS", async () => {
  const { root } = makeRoot();
  await seedActive(
    root,
    {
      "deep/a/b/c.txt": "c",
      "deep/a/x.bin": new Uint8Array([1]),
      "deep/z.json": "{}",
    },
    "walk",
  );
  const exported = await exportBytes(root);
  const entries = centralEntries(exported.bytes);
  assert.deepEqual(
    entries.map((entry) => entry.name),
    ["manifest.json", "deep/a/b/c.txt", "deep/a/x.bin", "deep/z.json"],
  );
});

// --- Rejection paths: every failure keeps the old active generation intact. ---

async function withOldActive(fn) {
  const { root, state } = makeRoot();
  const old = await seedActive(root, { "items.json": '{"old":true}', "bin.dat": new Uint8Array([7, 7, 7]) }, "old-build");
  const oldActive = await readActive(root);
  await fn({ root, state, old, oldActive });
}

async function expectFailure(root, state, old, oldActive, bytes, pattern, opts = {}) {
  await assert.rejects(() => importPack(streamOf(bytes, opts.chunkSize ?? 11), root), pattern);
  assert.deepEqual(await readActive(root), oldActive, "old active pointer must be intact");
  const oldFile = new Uint8Array(
    await (await readOpfsFile(root, `${genPath(old.gen)}/items.json`)).arrayBuffer(),
  );
  assert.equal(dec.decode(oldFile), '{"old":true}');
  const gens = [...state.dirs].filter((dir) => /^d2\/g-[A-Za-z0-9]+$/.test(dir));
  assert.deepEqual(gens, [genPath(old.gen)], "failed import cleans up its new generation");
}

test("importPack rejects traversal and invalid entry paths", async () => {
  await withOldActive(async ({ root, state, old, oldActive }) => {
    const ok = { path: "items.json", data: '{"new":true}' };
    const manifest = rawManifest([ok]);

    // Manifest path traversal.
    const badManifest = rawManifest([{ path: "../evil.txt", data: "x" }]);
    await expectFailure(
      root,
      state,
      old,
      oldActive,
      packFrom([], badManifest),
      /traversal|invalid.*path/i,
    );

    // Entry path traversal as an extra zip entry.
    const traversalPack = packFrom(
      [ok, { name: "../evil.txt", data: "evil" }],
      manifest,
    );
    await expectFailure(root, state, old, oldActive, traversalPack, /traversal|invalid.*path/i);

    for (const badName of ["/abs.txt", "a\\b.txt", "a\0b.txt", "sub/../../x.txt", "./x.txt"]) {
      const pack = packFrom([ok, { name: badName, data: "evil" }], manifest);
      await expectFailure(root, state, old, oldActive, pack, /traversal|invalid.*path/i);
    }
  });
});

test("importPack rejects duplicate entries, duplicate manifest and duplicate manifest paths", async () => {
  await withOldActive(async ({ root, state, old, oldActive }) => {
    const file = { path: "items.json", data: '{"new":true}' };
    const manifest = rawManifest([file]);

    const dup = packFrom([file, file], manifest);
    await expectFailure(root, state, old, oldActive, dup, /duplicate/i);

    const dupManifest = makeZip([
      { name: "manifest.json", data: JSON.stringify(manifest), level: 6 },
      { name: "manifest.json", data: JSON.stringify(manifest), level: 6 },
      { name: "items.json", data: file.data, level: 0 },
    ]);
    await expectFailure(root, state, old, oldActive, dupManifest, /duplicate/i);

    const badManifest = {
      format: PACK_FORMAT,
      build: "x",
      totalBytes: file.data.length * 2,
      files: [
        { path: "items.json", size: file.data.length, sha256: sha256(bytesOf(file.data)) },
        { path: "items.json", size: file.data.length, sha256: sha256(bytesOf(file.data)) },
      ],
    };
    await expectFailure(root, state, old, oldActive, packFrom([], badManifest), /duplicate/i);
  });
});

test("importPack rejects missing and extra entries", async () => {
  await withOldActive(async ({ root, state, old, oldActive }) => {
    const a = { path: "a.json", data: '{"a":1}' };
    const b = { path: "b.bin", data: new Uint8Array([1, 2, 3]) };
    const manifest = rawManifest([a, b]);

    const missing = packFrom([a], manifest);
    await expectFailure(root, state, old, oldActive, missing, /missing/i);

    const extraManifest = rawManifest([a]);
    const extra = packFrom([a, { name: "extra.bin", data: "surprise" }], extraManifest);
    await expectFailure(root, state, old, oldActive, extra, /extra/i);
  });
});

test("importPack rejects size and SHA-256 mismatches", async () => {
  await withOldActive(async ({ root, state, old, oldActive }) => {
    const file = { path: "items.json", data: "hello" };
    const manifest = rawManifest([file]);

    const short = packFrom([{ name: "items.json", data: "hell" }], manifest);
    await expectFailure(root, state, old, oldActive, short, /size mismatch/i);

    const long = packFrom([{ name: "items.json", data: "hello!" }], manifest);
    await expectFailure(root, state, old, oldActive, long, /size mismatch/i);

    const wrongHash = packFrom([{ name: "items.json", data: "HELLO" }], manifest);
    await expectFailure(root, state, old, oldActive, wrongHash, /sha256 mismatch|hash mismatch/i);
  });
});

test("importPack rejects manifest-first violations, missing manifest and bad manifests", async () => {
  await withOldActive(async ({ root, state, old, oldActive }) => {
    const file = { path: "items.json", data: '{"n":1}' };
    const manifest = rawManifest([file]);

    // Data entry before manifest.json.
    const late = makeZip([
      { name: "items.json", data: file.data, level: 0 },
      { name: "manifest.json", data: JSON.stringify(manifest), level: 6 },
    ]);
    await expectFailure(root, state, old, oldActive, late, /first entry|manifest/i);

    // Empty zip / empty stream: no manifest at all.
    await expectFailure(root, state, old, oldActive, makeZip([]), /missing manifest/i);
    await expectFailure(root, state, old, oldActive, new Uint8Array(0), /missing manifest/i);

    // Invalid JSON.
    await expectFailure(
      root,
      state,
      old,
      oldActive,
      makeZip([{ name: "manifest.json", data: "{not json", level: 6 }]),
      /invalid manifest/i,
    );

    // Wrong format.
    const wrongFormat = { ...manifest, format: "d2s-asset-pack/999" };
    await expectFailure(
      root,
      state,
      old,
      oldActive,
      packFrom([file], wrongFormat),
      /format/i,
    );

    // totalBytes inconsistent with file sizes.
    const badTotal = { ...manifest, totalBytes: manifest.totalBytes + 1 };
    await expectFailure(root, state, old, oldActive, packFrom([file], badTotal), /totalBytes/i);

    // Manifest listing the reserved manifest.json path or a malformed sha.
    const reserved = {
      ...manifest,
      files: [{ ...manifest.files[0], path: "manifest.json" }],
    };
    await expectFailure(root, state, old, oldActive, packFrom([], reserved), /manifest\.json/i);
    const badSha = {
      ...manifest,
      files: [{ ...manifest.files[0], sha256: "not-a-sha" }],
    };
    await expectFailure(root, state, old, oldActive, packFrom([], badSha), /sha256/i);

    // Malformed entry in manifest files array.
    const badFiles = { ...manifest, files: "nope" };
    await expectFailure(root, state, old, oldActive, packFrom([], badFiles), /files/i);
  });
});

test("tampered and truncated streams leave the old generation active", async () => {
  await withOldActive(async ({ root, state, old, oldActive }) => {
    const { root: src } = makeRoot();
    await seedActive(
      src,
      {
        "items.json": '{"fresh":true,"padding":"' + "x".repeat(200) + '"}',
        "bin.dat": new Uint8Array(512).fill(0x5a),
      },
      "fresh-build",
    );
    const exported = await exportBytes(src);

    // Flip one stored payload byte: CRC-32 must reject.
    const entries = centralEntries(exported.bytes);
    const binEntry = entries.find((entry) => entry.name === "bin.dat");
    assert.ok(binEntry);
    const dataOff = binEntry.localOff + 30 + binEntry.localNameLen + binEntry.localExtraLen;
    const flipped = exported.bytes.slice();
    flipped[dataOff + 10] ^= 0xff;
    await expectFailure(root, state, old, oldActive, flipped, /crc32 mismatch|sha256 mismatch/i);

    // Truncated mid-entry (cuts off the stored bin.dat payload).
    const midEntry = exported.bytes.slice(0, dataOff + 5);
    await expectFailure(root, state, old, oldActive, midEntry, /.*/);

    // Truncated half-way through the archive.
    const half = exported.bytes.slice(0, Math.floor(exported.bytes.length / 2));
    await expectFailure(root, state, old, oldActive, half, /.*/);

    // Truncated EOCD / central directory tail.
    const noEocd = exported.bytes.slice(0, exported.bytes.length - 12);
    await expectFailure(root, state, old, oldActive, noEocd, /.*/);

    // Trailing bytes after the EOCD are rejected.
    const trailing = concat([exported.bytes, new Uint8Array([1, 2, 3])]);
    await expectFailure(root, state, old, oldActive, trailing, /trailing|end of zip/i);
  });
});

test("importPack rejects a pack whose manifest arrives late without buffering the stream", async () => {
  const { root } = makeRoot();
  const manifest = rawManifest([{ path: "items.json", data: "x" }]);
  const big = new Uint8Array(200000).fill(1);
  const zip = makeZip([
    { name: "big.bin", data: big, level: 0 },
    { name: "manifest.json", data: JSON.stringify(manifest), level: 6 },
  ]);
  const chunks = [];
  for (let i = 0; i < zip.length; i += 80) chunks.push(zip.subarray(i, i + 80));
  let pulls = 0;
  let consumed = 0;
  const stream = new ReadableStream(
    {
      pull(controller) {
        pulls++;
        if (chunks.length === 0) {
          controller.close();
          return;
        }
        const next = chunks.shift();
        consumed += next.length;
        controller.enqueue(next);
      },
    },
    { highWaterMark: 0 },
  );
  await assert.rejects(() => importPack(stream, root), /first entry|manifest/i);
  assert.ok(pulls <= 2, `must fail promptly, pulled ${pulls} chunks`);
  assert.ok(consumed < zip.length / 4, "must not buffer the whole stream");
  assert.equal(await readActive(root), null);
});

test("importPack rejects extra or oversized first data entries sharing the manifest chunk without reading their payload", async () => {
  await withOldActive(async ({ root, state, old, oldActive }) => {
    const listed = { path: "items.bin", data: new Uint8Array([1, 2, 3]) };
    const manifest = rawManifest([listed]);
    const listedJson = { path: "items.json", data: '{"ok":1}' };
    const manifestJson = rawManifest([listedJson]);
    const assertIntact = async () => {
      assert.deepEqual(await readActive(root), oldActive);
      assert.deepEqual(
        [...state.dirs].filter((dir) => /^d2\/g-[A-Za-z0-9]+$/.test(dir)),
        [genPath(old.gen)],
      );
    };
    const assertHeaderInFirstChunk = (pack, index) => {
      const entries = centralEntries(pack);
      const previous = entries[index - 1];
      const current = entries[index];
      const previousEnd =
        previous.localOff +
        30 +
        previous.localNameLen +
        previous.localExtraLen +
        previous.localCompSize;
      const currentHeaderEnd =
        current.localOff + 30 + current.localNameLen + current.localExtraLen;
      assert.ok(previousEnd < 65536, "manifest entry ends inside first 64KiB chunk");
      assert.ok(currentHeaderEnd < 65536, "next entry header is in the same first chunk");
      assert.ok(pack.length > 250000, "payload spans several chunks");
    };

    // Extra entry immediately following manifest.json.
    const extraPayload = new Uint8Array(300000).fill(0x41);
    const extraPack = packFrom([{ name: "extra.bin", data: extraPayload }, listed], manifest);
    assert.deepEqual(
      centralEntries(extraPack).map((entry) => entry.name),
      ["manifest.json", "extra.bin", "items.bin"],
    );
    assertHeaderInFirstChunk(extraPack, 1);
    const extraTracker = pullStream(extraPack, 65536);
    await assert.rejects(() => importPack(extraTracker.stream, root), /extra entry/i);
    assert.equal(extraTracker.pulls, 1, "extra entry rejected without pulling payload chunks");
    assert.equal(extraTracker.consumed, 65536);
    await assertIntact();

    // Listed entry whose declared uncompressed size exceeds the manifest size.
    const oversizedPack = packFrom(
      [{ name: "items.bin", data: new Uint8Array(300000).fill(0x42) }],
      manifest,
    );
    assertHeaderInFirstChunk(oversizedPack, 1);
    const oversizedTracker = pullStream(oversizedPack, 65536);
    await assert.rejects(() => importPack(oversizedTracker.stream, root), /size mismatch/i);
    assert.equal(oversizedTracker.pulls, 1);
    assert.equal(oversizedTracker.consumed, 65536);
    await assertIntact();

    // Deflated listed entry whose header declares an absurd compressed size.
    const boundedPack = packFrom(
      [listedJson, { name: "trailing.bin", data: new Uint8Array(300000).fill(0x43) }],
      manifestJson,
    );
    const boundedEntries = centralEntries(boundedPack);
    const listedEntry = boundedEntries.find((entry) => entry.name === "items.json");
    assert.ok(listedEntry);
    assert.equal(listedEntry.method, 8);
    assertHeaderInFirstChunk(boundedPack, 1);
    const patched = boundedPack.slice();
    putU32(patched, listedEntry.localOff + 18, 500000);
    const boundedTracker = pullStream(patched, 65536);
    await assert.rejects(
      () => importPack(boundedTracker.stream, root),
      /compressed size exceeds bound/i,
    );
    assert.equal(boundedTracker.pulls, 1);
    assert.equal(boundedTracker.consumed, 65536);
    await assertIntact();
  });
});

test("argument validation for exportPack and importPack", async () => {
  const { root } = makeRoot();
  await assert.rejects(() => exportPack(root, () => {}), /no active generation/);
  await assert.rejects(() => exportPack(root, null), TypeError);

  await seedActive(root, { "items.json": "{}" }, "b");
  await assert.rejects(() => importPack({}, root), TypeError);
  await assert.rejects(() => importPack(streamOf(new Uint8Array(0)), root, "nope"), TypeError);
});
