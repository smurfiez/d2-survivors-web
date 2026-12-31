// Browser module Web Worker that runs the shipped /extract-worker.cjs with the
// browser audio/fs seam applied in memory (the file on disk is never edited).
// Input reads go through the synchronous-FS broker shared buffer (the async
// directory source lives on the setup page); output writes go through the OPFS
// writer into a generation directory d2/<gen>/ (never d2/active.json: the
// caller activates the generation when it receives done).
//
// Host protocol (Incoming/Outgoing):
//   in : { type: "start", source: "dir" | "input", names: string[], gen?, includeMusic?,
//          options: { gen?, includeMusic?, compression?, sab?, root? } }
//        (a SharedArrayBuffer may also be passed as sab/shared/buffer on the
//         message or in options; a directory handle as root/outputRoot on the
//         message or in options; otherwise navigator.storage.getDirectory() is used;
//         gen is allocated via newGeneration() when absent; includeMusic defaults true)
//   out: { type: "progress", message: unknown }   (forwarded progress/at IPC)
//        { type: "done", count: number, gen: string, audio: "m4a" | "wav", warning?, includeMusic }
//        { type: "error", message: string }
//
// Broker response convention (client side, permissive where it can be):
//   status 0 = ok, 1 = ENOENT, anything else = error.
//   READ  -> raw bytes
//   STAT  -> {size:N} JSON, decimal string, or little-endian 64-bit integer
//   READDIR -> JSON array of names (fallback: newline/NUL separated)

import {
  createView,
  encodeRequest,
  decodeResponse,
  READ,
  STAT,
  READDIR,
  STATE_IDLE,
  STATE_RESPONSE,
  HEADER_BYTES,
} from "./protocol.js?v=3";
import { createOpfsWriter } from "./opfs-writer.js";
import { newGeneration } from "../opfs.js";
import {
  MUSIC_BITRATE,
  SOUND_BITRATE_PER_CHANNEL,
  probeAudioFormat,
  encodeAacM4a,
  encodeOpusMp4,
  encodeWavFallback,
} from "../audio-aac.js";
import pathShim from "../node/path.js";
import urlShim from "../node/url.js";
import zlibShim from "../node/zlib.js";
import timersShim from "../node/timers.js";
import osShim from "../node/os.js";
import cryptoShim from "../node/crypto.js";
import childProcessShim from "../node/child_process.js";
import readlineShim from "../node/readline.js";
import { applyLaneSeam } from "./lane-seam.js";
import { createLaneParentPort, createWorkerThreadsShim } from "./thread-bridge.js";

const INSTALL_ROOT = "/in";
const OUT_ROOT = "/out";
const WORKER_FILE = "/extract-worker.cjs";
const NESTED_SAB_SIZE = 1024 * 1024 + HEADER_BYTES;
const ONE_GIB = 1024 * 1024 * 1024;
const FOUR_GIB = 4 * ONE_GIB;

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: false });

function postToHost(message) {
  const post = globalThis.postMessage;
  if (typeof post === "function") post.call(globalThis, message);
}

function errorMessage(err) {
  if (err && typeof err === "object" && "message" in err) return String(err.message);
  return String(err);
}

function browserOs() {
  const hardware = Number(globalThis.navigator?.hardwareConcurrency);
  const cores = Number.isFinite(hardware) && hardware > 0 ? Math.floor(hardware) : 1;
  const deviceMemory = Number(globalThis.navigator?.deviceMemory);
  const memoryBytes =
    Number.isFinite(deviceMemory) && deviceMemory > 0 ? deviceMemory * ONE_GIB : FOUR_GIB;
  return {
    ...osShim,
    availableParallelism: () => Math.max(1, cores),
    totalmem: () => memoryBytes,
    freemem: () => memoryBytes,
  };
}

function nestedWorkerUrl() {
  const base = new URL(import.meta.url);
  const url = new URL("./extractor.worker.js", base);
  url.search = base.search;
  return url.href;
}

// --- audio seam -------------------------------------------------------------
//
// The shipped extract-worker.cjs encodes audio in its tools/encode.ts section
// by spawning afconvert/ffmpeg. Browsers have no system encoder, so the worker
// replaces that section in the fetched source (in memory only) with a seam
// that calls writeAudio() here: WebCodecs AAC-LC or Opus .m4a via
// encodeAacM4a/encodeOpusMp4 (music 72000 bit/s, sfx 64000 bit/s per channel)
// or the existing PCM WAV encoder when neither codec can be encoded and
// decoded. Names and audio.json entry shapes stay those of the desktop
// extract; only the extension follows the encoder.

export const AUDIO_WAV_SIZE_WARNING =
  "AAC and Opus audio are unavailable in this browser: audio is written as PCM WAV, about eight times larger (~2.1 GB).";

const AUDIO_SEAM_PARAM = "__audioSeam";
const AUDIO_SEAM_START = /\/\/ tools\/encode\.ts\r?\nvar MUSIC_BITRATE/;
const AUDIO_SEAM_END = "// tools/extract-all.ts";

/**
 * Audio extension for the probed audio format: "m4a" for AAC or Opus (MP4
 * container) and "wav" for the PCM fallback. Boolean input is kept for older
 * callers/tests (true = compressed).
 */
export function audioExtension(format) {
  return format === false || format === "wav" ? "wav" : "m4a";
}

/** Desktop encode.ts bitrate rule: 72000 for music, 64000 per channel for sfx. */
export function audioBitrate(kind, channels) {
  return kind === "music" ? MUSIC_BITRATE : SOUND_BITRATE_PER_CHANNEL * channels;
}

/** Relative audio manifest file name (`<base>.<ext>`), e.g. "sounds/foo.m4a". */
export function audioManifestFile(base, ext) {
  return `${base}.${ext}`;
}

/**
 * Desktop-shaped audio.json entry for a written file: `{ file: "<base>.<ext>", ...extra }`
 * (extract-worker.cjs adds optional `loop` on variants and `volume` on music).
 */
export function audioManifestEntry(base, ext, extra = {}) {
  if (extra === null || typeof extra !== "object" || Array.isArray(extra)) {
    throw new TypeError("audioManifestEntry: extra must be an object");
  }
  return { file: audioManifestFile(base, ext), ...extra };
}

/**
 * Remove music entries from an audio manifest when includeMusic is false:
 * `music` becomes `{}` and ambience `song` references (which point at music
 * entries) are dropped. With includeMusic true the manifest passes through.
 */
export function filterAudioManifest(manifest, includeMusic = true) {
  if (!manifest || typeof manifest !== "object") {
    throw new TypeError("filterAudioManifest: manifest must be an object");
  }
  if (includeMusic) return manifest;
  const next = { ...manifest, music: {} };
  if (next.ambience && typeof next.ambience === "object" && next.ambience.environs) {
    const environs = {};
    for (const [id, env] of Object.entries(next.ambience.environs)) {
      if (env && typeof env === "object") {
        const { song, ...rest } = env;
        environs[id] = rest;
      } else {
        environs[id] = env;
      }
    }
    next.ambience = { ...next.ambience, environs };
  }
  return next;
}

/** True for output paths inside the extractor's music/ folder. */
export function isMusicOutputPath(relPath) {
  const p = String(relPath).replace(/^\/+/, "");
  return p === "music" || p.startsWith("music/");
}

/**
 * Wrap the sync-FS shim so writes to /out/audio.json pass through
 * filterAudioManifest(manifest, false) when includeMusic is false. Keeps the
 * desktop writer's JSON formatting (JSON.stringify(data, null, 2)).
 */
function audioManifestFilteredFs(fs) {
  return {
    ...fs,
    writeFileSync(file, data, options) {
      if (typeof data === "string" && /(^|\/)audio\.json$/.test(String(file).replace(/\\/g, "/"))) {
        try {
          const filtered = filterAudioManifest(JSON.parse(data), false);
          data = JSON.stringify(filtered, null, 2);
        } catch {
          // Leave malformed data untouched; the extractor/fs reports it.
        }
      }
      return fs.writeFileSync(file, data, options);
    },
  };
}

/** OPFS writer wrapper that drops music writes when includeMusic is false. */
export function createMusicFilteredWriter(writer, includeMusic = true) {
  if (includeMusic) return writer;
  return {
    ...writer,
    async mkdir(path) {
      if (!isMusicOutputPath(path)) await writer.mkdir(path);
    },
    async writeFile(path, bytes) {
      if (!isMusicOutputPath(path)) await writer.writeFile(path, bytes);
    },
  };
}

/**
 * Replace the bundled tools/encode.ts section of extract-worker.cjs with the
 * browser seam. The workspace's original section probes afconvert/ffmpeg via
 * spawnSync and encodes via execFile; the replacement keeps the same
 * names/contract (audioEncoder, writeAudio, audioWritten, serveEncodes,
 * useEncoderThread, stopEncodes) and delegates to the seam object passed as an
 * extra factory parameter. Never modifies the file on disk.
 */
export function applyAudioSeam(source, seamParam = AUDIO_SEAM_PARAM) {
  if (typeof source !== "string") throw new TypeError("applyAudioSeam: source must be a string");
  const match = AUDIO_SEAM_START.exec(source);
  if (!match) throw new Error("extract-worker.cjs audio seam: tools/encode.ts anchor not found");
  const start = match.index;
  const end = source.indexOf(AUDIO_SEAM_END, start + match[0].length);
  if (end < 0) throw new Error("extract-worker.cjs audio seam: tools/extract-all.ts anchor not found");
  const block =
    "// tools/encode.ts (browser audio seam: WebCodecs AAC/Opus .m4a / PCM .wav fallback, no spawn)\n" +
    `var audioEncoder = () => ${seamParam}.aac ? { name: "m4a", ext: "m4a" } : null;\n` +
    `function writeAudio(pcm, base, kind) {\n  return ${seamParam}.writeAudio(pcm, base, kind);\n}\n` +
    `async function audioWritten() {\n  return ${seamParam}.audioWritten();\n}\n` +
    "function serveEncodes() {}\n" +
    "function useEncoderThread() {}\n" +
    "function stopEncodes() {}\n\n";
  return source.slice(0, start) + block + source.slice(end);
}

/**
 * Create the headless-testable audio seam for one extraction run.
 *
 * writeAudio(pcm, base, kind) follows the desktop contract: it returns the
 * extension synchronously ("m4a" when AAC is enabled, else "wav", with the WAV
 * bytes written immediately via encodeWavFallback). In the AAC path the encode
 * job is started immediately and awaited by audioWritten() (called by the
 * extractor after every step and by its completed-message path). With
 * includeMusic false, kind === "music" throws so the extractor's own
 * try/catch skips the entry and no music file or audio.json music entry is
 * produced.
 */
export function createAudioSeam(options = {}) {
  const format =
    options.format ?? (options.aac === false ? "wav" : options.aac === true ? "aac" : "aac");
  if (format !== "aac" && format !== "opus" && format !== "wav") {
    throw new TypeError(`createAudioSeam: invalid audio format ${format}`);
  }
  const aac = format !== "wav";
  const includeMusic = options.includeMusic !== false;
  const writeFile = options.writeFile;
  if (typeof writeFile !== "function") {
    throw new TypeError("createAudioSeam: writeFile is required");
  }
  const encodeAac = options.encodeAac ?? encodeAacM4a;
  const encodeOpus = options.encodeOpus ?? encodeOpusMp4;
  const encodeCompressed = format === "opus" ? encodeOpus : encodeAac;
  const encodeWav = options.encodeWav ?? encodeWavFallback;
  const warn = options.warn ?? ((message) => console.warn(message));

  const ext = audioExtension(format);
  let pending = [];
  // Bounded like the desktop extractor's encoder pool (tools/encode.ts):
  // every WebCodecs encode holds its PCM and resampled Float32 copy, so
  // starting every sound and music track at once exhausted memory and
  // crashed the tab near the end of a classic 1.14 extraction.
  const concurrency = Math.max(1, Math.floor(Number(options.concurrency) || 2));
  const queue = [];
  let running = 0;

  function startNext() {
    while (running < concurrency && queue.length > 0) {
      const task = queue.shift();
      running++;
      Promise.resolve()
        .then(task)
        .catch(() => {})
        .then(() => {
          running--;
          startNext();
        });
    }
  }

  function writeAudio(pcm, base, kind) {
    if (!includeMusic && kind === "music") {
      throw new Error("music excluded (includeMusic=false)");
    }
    if (!aac) {
      const wav = encodeWav(pcm);
      writeFile(`${base}.wav`, wav);
      return "wav";
    }
    const bitrate = audioBitrate(kind, pcm.channels);
    const job = new Promise((resolve) => {
      queue.push(() =>
        encodeCompressed({
          samples: pcm.data,
          sampleRate: pcm.sampleRate,
          channels: pcm.channels,
          bitrate,
          bitsPerSample: pcm.bitsPerSample,
        })
          .then((bytes) => {
            if (!bytes) throw new Error(`${format} encoder is not supported`);
            writeFile(`${base}.${ext}`, bytes);
          })
          .catch((err) => {
            warn(`${base}.${ext}: ${errorMessage(err)}`);
          })
          .then(resolve),
      );
    });
    pending.push(job);
    startNext();
    return ext;
  }

  async function audioWritten() {
    const jobs = pending;
    pending = [];
    await Promise.all(jobs);
  }

  return {
    aac,
    format,
    includeMusic,
    ext,
    writeAudio,
    audioWritten,
    pendingCount: () => pending.length,
  };
}

/**
 * Use the caller-provided generation name or allocate a new empty generation
 * directory via newGeneration(). Never writes d2/active.json (activation is the
 * setup-deps caller's job after done).
 */
export async function resolveGeneration(rootHandle, supplied) {
  if (supplied === undefined || supplied === null) return await newGeneration(rootHandle);
  if (typeof supplied !== "string") throw new TypeError("extractor: gen must be a string");
  return supplied;
}

// --- Minimal Buffer for the bundled extractor (Buffer.from/alloc/toString) ---

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64.length; i++) B64_LOOKUP[B64.charCodeAt(i)] = i;

function encodeBase64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64[(triple >> 18) & 63] + B64[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(triple >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? B64[triple & 63] : "=";
  }
  return out;
}

function decodeBase64(text) {
  const clean = text.replace(/[^A-Za-z0-9+/=]/g, "").replace(/=+$/, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let n = 0;
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const digit = code < 128 ? B64_LOOKUP[code] : -1;
    if (digit < 0) continue;
    value = (value << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = (value >> bits) & 0xff;
    }
  }
  return out.subarray(0, n);
}

function encodeHex(bytes) {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

function decodeHex(text) {
  const clean = text.replace(/[^0-9a-fA-F]/g, "");
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function fromString(text, encoding) {
  const enc = String(encoding ?? "utf8").toLowerCase();
  let bytes;
  if (enc === "base64" || enc === "base64url") bytes = decodeBase64(text);
  else if (enc === "hex") bytes = decodeHex(text);
  else if (enc === "latin1" || enc === "binary" || enc === "ascii") {
    bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
  } else bytes = encoder.encode(text);
  const buf = new BrowserBuffer(bytes.length);
  buf.set(bytes);
  return buf;
}

class BrowserBuffer extends Uint8Array {
  static alloc(size, fill) {
    const buf = new BrowserBuffer(size);
    if (fill !== undefined) buf.fill(typeof fill === "string" ? fill.charCodeAt(0) : fill);
    return buf;
  }

  static from(value, encodingOrOffset, length) {
    if (typeof value === "string") return fromString(value, encodingOrOffset);
    if (value instanceof Uint8Array) return new BrowserBuffer(value);
    if (ArrayBuffer.isView(value)) {
      return new BrowserBuffer(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    }
    if (value instanceof ArrayBuffer) {
      const bytes = new Uint8Array(value, encodingOrOffset ?? 0, length);
      return new BrowserBuffer(bytes);
    }
    return new BrowserBuffer(value);
  }

  static isBuffer(value) {
    return value instanceof Uint8Array;
  }

  toString(encoding = "utf8", start = 0, end = this.length) {
    const bytes = this.subarray(start, end);
    const enc = String(encoding).toLowerCase();
    if (enc === "base64") return encodeBase64(bytes);
    if (enc === "hex") return encodeHex(bytes);
    if (enc === "latin1" || enc === "binary" || enc === "ascii") {
      let out = "";
      for (const b of bytes) out += String.fromCharCode(b);
      return out;
    }
    return decoder.decode(bytes);
  }
}

// --- zlib wrapper: the node shim plus crc32/constants used by the extractor ---

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(data, value = 0) {
  let c = (value ^ 0xffffffff) >>> 0;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const zlib = {
  ...zlibShim,
  crc32,
  constants: {
    Z_NO_COMPRESSION: 0,
    Z_BEST_SPEED: 1,
    Z_BEST_COMPRESSION: 9,
    Z_DEFAULT_COMPRESSION: -1,
    Z_FILTERED: 1,
    Z_HUFFMAN_ONLY: 2,
    Z_RLE: 3,
    Z_FIXED: 4,
    Z_DEFAULT_STRATEGY: 0,
  },
};

// --- Minimal stream stub so stormjs' Readable subclass evaluates ---

class StreamBase {
  constructor(options = {}) {
    this.options = options;
    this.destroyed = false;
    this.readable = true;
  }
  on() {
    return this;
  }
  once() {
    return this;
  }
  off() {
    return this;
  }
  removeListener() {
    return this;
  }
  addListener() {
    return this;
  }
  emit() {
    return false;
  }
  pipe(dest) {
    return dest;
  }
  pause() {
    return this;
  }
  resume() {
    return this;
  }
  push() {
    return true;
  }
  read() {
    return null;
  }
  destroy() {
    this.destroyed = true;
    return this;
  }
}

const stream = {
  Stream: StreamBase,
  Readable: StreamBase,
  Writable: StreamBase,
  Duplex: StreamBase,
  Transform: StreamBase,
  PassThrough: StreamBase,
  pipeline() {},
  finished() {},
};

// --- fs helpers ---

function fsError(code, syscall, path, message) {
  const err = new Error(`${code}: ${message ?? code}, ${syscall} '${path}'`);
  err.code = code;
  err.syscall = syscall;
  err.path = path;
  return err;
}

function isNotFound(err) {
  return Boolean(err) && (err.name === "NotFoundError" || err.code === "ENOENT");
}

function relUnder(p, root) {
  const s = String(p).replace(/\\/g, "/");
  if (s === root) return "";
  if (s.startsWith(`${root}/`)) return s.slice(root.length + 1);
  return null;
}

function cleanRel(rel, original) {
  const parts = [];
  for (const part of String(rel).split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      const err = fsError("EACCES", "open", original, "path escapes root");
      throw err;
    }
    parts.push(part);
  }
  return parts.join("/");
}

function parseStat(data) {
  if (!data || data.length === 0) return { size: 0 };
  const text = decoder.decode(data);
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === "object" && typeof obj.size === "number") return { size: obj.size };
    } catch {
      // fall through
    }
  }
  if (/^\d+$/.test(trimmed)) return { size: Number(trimmed) };
  if (data.length === 8) {
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const little = Number(dv.getBigUint64(0, true));
    if (little < 1e15) return { size: little };
    return { size: Number(dv.getBigUint64(0, false)) };
  }
  if (data.length === 4) {
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return { size: dv.getUint32(0, true) };
  }
  throw new Error("extract broker: malformed STAT response");
}

function parseReaddir(data) {
  if (!data || data.length === 0) return [];
  const text = decoder.decode(data);
  if (!text.trim()) return [];
  if (text.trim().startsWith("[")) {
    try {
      const arr = JSON.parse(text);
      if (Array.isArray(arr)) return arr.map((name) => String(name));
    } catch {
      // fall through
    }
  }
  const sep = text.includes("\0") ? "\0" : /\r?\n/;
  return text.split(sep).filter((name) => name.length > 0);
}

function decodeText(bytes, options) {
  const encoding = typeof options === "string" ? options : options?.encoding;
  if (!encoding) return bytes;
  const enc = String(encoding).toLowerCase();
  if (enc === "utf8" || enc === "utf-8") return decoder.decode(bytes);
  if (enc === "base64") return encodeBase64(bytes);
  if (enc === "hex") return encodeHex(bytes);
  if (enc === "latin1" || enc === "binary") {
    let out = "";
    for (const b of bytes) out += String.fromCharCode(b);
    return out;
  }
  throw new Error(`fs shim: unsupported encoding ${encoding}`);
}

function toBytesOrString(data, options) {
  if (typeof data === "string") return encoder.encode(data);
  if (data instanceof Uint8Array) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
  if (data instanceof ArrayBuffer) return new Uint8Array(data).slice();
  if (Array.isArray(data)) return new Uint8Array(data);
  throw new TypeError(`writeFileSync: unsupported data (encoding ${options?.encoding ?? "none"})`);
}

/**
 * Synchronous install-file source over picked File/Blob entries, read in this
 * worker with FileReaderSync. Used when SharedArrayBuffer is unavailable, so
 * no broker or cross-origin isolation is needed.
 */
export function createDirectFileSource(entries) {
  const files = new Map();
  const dirs = new Set([""]);
  for (const entry of Array.from(entries ?? [])) {
    if (!entry) continue;
    const [rawPath, file] = entry;
    const parts = String(rawPath ?? "")
      .replace(/\\/g, "/")
      .split("/")
      .filter((part) => part !== "" && part !== "." && part !== "..");
    if (!parts.length || !file) continue;
    const key = parts.join("/");
    files.set(key, file);
    let cur = "";
    for (let i = 0; i < parts.length - 1; i++) {
      cur = cur ? `${cur}/${parts[i]}` : parts[i];
      dirs.add(cur);
    }
  }

  let reader = null;
  function fileReader() {
    if (!reader) {
      const Ctor = globalThis.FileReaderSync;
      if (typeof Ctor !== "function") throw new Error("extractor: FileReaderSync is not available in this worker");
      reader = new Ctor();
    }
    return reader;
  }

  function children(rel) {
    if (!dirs.has(rel)) throw fsError("ENOENT", "readdir", rel);
    const prefix = rel ? `${rel}/` : "";
    const names = new Set();
    for (const key of files.keys()) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      if (rest && !rest.includes("/")) names.add(rest);
    }
    for (const dir of dirs) {
      if (!dir || !dir.startsWith(prefix)) continue;
      const rest = dir.slice(prefix.length);
      if (rest && !rest.includes("/")) names.add(rest);
    }
    return [...names].sort();
  }

  return {
    isFile(rel) {
      return files.has(rel);
    },
    isDirectory(rel) {
      return dirs.has(rel);
    },
    exists(rel) {
      return files.has(rel) || dirs.has(rel);
    },
    stat(rel) {
      if (files.has(rel)) {
        return {
          size: Number(files.get(rel).size) || 0,
          isFile: () => true,
          isDirectory: () => false,
          isSymbolicLink: () => false,
        };
      }
      if (dirs.has(rel)) {
        return {
          size: 0,
          isFile: () => false,
          isDirectory: () => true,
          isSymbolicLink: () => false,
        };
      }
      throw fsError("ENOENT", "stat", rel);
    },
    readdir(rel) {
      return children(rel);
    },
    read(rel, offset, length) {
      if (!files.has(rel)) {
        if (dirs.has(rel)) throw fsError("EISDIR", "read", rel);
        throw fsError("ENOENT", "read", rel);
      }
      const file = files.get(rel);
      const size = Number(file.size) || 0;
      const start = Math.max(0, Number.isFinite(offset) ? Math.trunc(offset) : 0);
      const want = Math.max(0, Number.isFinite(length) ? Math.trunc(length) : 0);
      const end = Math.min(size, start + want);
      if (end <= start) return new Uint8Array(0);
      const blob = file.slice(start, end);
      return new Uint8Array(fileReader().readAsArrayBuffer(blob));
    },
  };
}

export function createSyncFs(sab, writer, rootHandle, directEntries = null) {
  const direct = Array.isArray(directEntries) ? createDirectFileSource(directEntries) : null;
  const view = direct ? null : createView(sab);
  const maxPayload = view ? view.u8.length - HEADER_BYTES : 0;
  if (!direct && maxPayload < 1) throw new RangeError("extract broker shared buffer is too small");

  const opName = (op) => (op === READ ? "read" : op === STAT ? "stat" : "readdir");

  function broker(op, path, offset = 0, length = 0) {
    if (direct) throw new Error("extract: broker request in direct mode");
    encodeRequest(view, { op, path, offset, length });
    Atomics.notify(view.i32, 0, 1);
    const deadline = Date.now() + 120000;
    for (;;) {
      const state = Atomics.load(view.i32, 0);
      if (state === STATE_RESPONSE) break;
      const remain = deadline - Date.now();
      if (remain <= 0) {
        throw new Error(`extract broker timed out on ${opName(op)} ${path}`);
      }
      const result = Atomics.wait(view.i32, 0, state, remain);
      if (result === "timed-out") {
        throw new Error(`extract broker timed out on ${opName(op)} ${path}`);
      }
    }
    const { status, data } = decodeResponse(view);
    Atomics.store(view.i32, 0, STATE_IDLE);
    Atomics.notify(view.i32, 0, 1);
    if (status !== 0) {
      let detail = "";
      try {
        detail = decoder.decode(data);
      } catch {
        // ignore
      }
      if (status === 1) {
        throw fsError("ENOENT", opName(op), path, detail.trim() || "no such file or directory");
      }
      const err = new Error(detail.trim() || `extract broker ${opName(op)} failed with status ${status}`);
      err.code = status === 2 ? "EISDIR" : "EIO";
      err.syscall = opName(op);
      err.path = path;
      throw err;
    }
    return data;
  }

  function inputRel(p) {
    let s = String(p).replace(/\\/g, "/");
    const r = relUnder(s, INSTALL_ROOT);
    if (r !== null) return r;
    s = s.replace(/^\.\/+/, "").replace(/^\/+/, "");
    return s === "." ? "" : s;
  }

  function brokerPath(p) {
    const rel = inputRel(p);
    return rel ? `/${rel}` : "/";
  }

  function inputStat(path) {
    if (direct) return direct.stat(inputRel(path));
    const stat = parseStat(broker(STAT, brokerPath(path)));
    return {
      size: stat.size,
      isFile: () => true,
      isDirectory: () => false,
      isSymbolicLink: () => false,
    };
  }

  function inputReaddir(path, withFileTypes) {
    if (direct) {
      const rel = inputRel(path);
      const names = direct.readdir(rel);
      if (!withFileTypes) return names;
      return names.map((name) => {
        const child = rel ? `${rel}/${name}` : name;
        return {
          name,
          isFile: () => direct.isFile(child),
          isDirectory: () => direct.isDirectory(child),
          isSymbolicLink: () => false,
        };
      });
    }
    const names = parseReaddir(broker(READDIR, brokerPath(path)));
    if (!withFileTypes) return names;
    const base = brokerPath(path);
    return names.map((name) => {
      const child = base === "/" ? `/${name}` : `${base}/${name}`;
      let kind;
      return {
        name,
        isFile() {
          if (!kind) {
            try {
              parseStat(broker(STAT, child));
              kind = "file";
            } catch {
              kind = "dir";
            }
          }
          return kind === "file";
        },
        isDirectory() {
          return !this.isFile();
        },
        isSymbolicLink: () => false,
      };
    });
  }

  function inputRead(path, offset, length) {
    if (length <= 0) return new Uint8Array(0);
    if (direct) return direct.read(inputRel(path), offset, length);
    const out = new Uint8Array(length);
    let got = 0;
    while (got < length) {
      const want = Math.min(length - got, maxPayload);
      const data = broker(READ, brokerPath(path), offset + got, want);
      if (data.length === 0) break;
      const take = Math.min(data.length, want);
      out.set(data.subarray(0, take), got);
      got += take;
      if (take < want) break;
    }
    return got === length ? out : out.subarray(0, got);
  }

  // --- output tree (virtual cache + serialized OPFS writer queue) ---

  // Relative path -> bytes while they are still needed for read-back, else
  // null once written to OPFS. Keeping every output's bytes in every lane held
  // the whole extraction in renderer memory on top of the page's own reading.
  const files = new Map();
  const sizes = new Map(); // relative path -> byte length, kept after bytes are released
  const dirs = new Set([""]);
  const queue = [];
  let pumping = false;
  let queueError = null;
  const drainWaiters = [];

  function pump() {
    if (pumping || queueError) return;
    if (queue.length === 0) {
      for (const waiter of drainWaiters.splice(0)) waiter.resolve();
      return;
    }
    const task = queue.shift();
    pumping = true;
    Promise.resolve()
      .then(task)
      .catch((err) => {
        if (!queueError) queueError = err;
        for (const waiter of drainWaiters.splice(0)) waiter.reject(err);
      })
      .finally(() => {
        pumping = false;
        pump();
      });
  }

  function enqueue(task) {
    if (queueError) throw queueError;
    queue.push(task);
    pump();
  }

  function flushWrites() {
    if (queueError) return Promise.reject(queueError);
    if (!pumping && queue.length === 0) return Promise.resolve();
    return new Promise((resolve, reject) => drainWaiters.push({ resolve, reject }));
  }

  function outRel(p) {
    const r = relUnder(p, OUT_ROOT);
    return r === null ? null : cleanRel(r, p);
  }

  function ensureDirs(rel) {
    if (!rel) return;
    const parts = rel.split("/");
    let cur = "";
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      dirs.add(cur);
    }
  }

  async function removeOpfs(rel, recursive) {
    if (!rel) return;
    const parts = rel.split("/");
    const name = parts.pop();
    let dir = rootHandle;
    try {
      for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: false });
      await dir.removeEntry(name, recursive ? { recursive: true } : undefined);
    } catch (err) {
      if (isNotFound(err)) return;
      throw err;
    }
  }

  function outputEntries(rel, original) {
    if (!dirs.has(rel)) {
      if (files.has(rel)) throw fsError("ENOTDIR", "scandir", original);
      throw fsError("ENOENT", "scandir", original);
    }
    const prefix = rel ? `${rel}/` : "";
    const names = new Set();
    for (const fileKey of files.keys()) {
      if (!fileKey.startsWith(prefix)) continue;
      const rest = fileKey.slice(prefix.length);
      if (rest && !rest.includes("/")) names.add(rest);
    }
    for (const dirKey of dirs) {
      if (!dirKey || !dirKey.startsWith(prefix)) continue;
      const rest = dirKey.slice(prefix.length);
      if (rest && !rest.includes("/")) names.add(rest);
    }
    return [...names].sort();
  }

  function outputWireReaddir(rel, original, withFileTypes) {
    const names = outputEntries(rel, original);
    if (!withFileTypes) return names;
    return names.map((name) => {
      const child = rel ? `${rel}/${name}` : name;
      return {
        name,
        isFile: () => files.has(child),
        isDirectory: () => dirs.has(child),
        isSymbolicLink: () => false,
      };
    });
  }

  function route(file) {
    const out = relUnder(file, OUT_ROOT);
    if (out !== null) return { kind: "out", rel: cleanRel(out, file) };
    return { kind: "in", path: String(file) };
  }

  // Steps read back manifests (all JSON) and, for D2R's Warlock, the classic
  // missile/overlay sheets it recolours. Everything else is only written.
  function keepsBytes(rel) {
    return rel.endsWith(".json") || rel.startsWith("sprites/missiles/") || rel.startsWith("sprites/overlays/");
  }

  function writeAndMaybeRelease(rel, bytes, stored = bytes) {
    enqueue(() =>
      Promise.resolve(writer.writeFile(rel, bytes)).then(() => {
        if (!keepsBytes(rel) && files.get(rel) === stored) files.set(rel, null);
      }),
    );
  }

  const fds = new Map();
  let nextFd = 3;

  function createOpenHandle(file, flags = "r") {
    const where = route(file);
    if (where.kind === "out") {
      const rel = where.rel;
      if (flags.includes("w") || flags.includes("a")) {
        ensureDirs(rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "");
        const bytes = new Uint8Array(0);
        files.set(rel, bytes);
        sizes.set(rel, 0);
        writeAndMaybeRelease(rel, bytes);
      }
      if (dirs.has(rel)) throw fsError("EISDIR", "open", file);
      if (!files.has(rel)) throw fsError("ENOENT", "open", file);
      const bytes = files.get(rel);
      if (!bytes) throw fsError("EIO", "open", file, "file bytes were released");
      return { kind: "out", path: file, bytes, size: sizes.get(rel) ?? bytes.length, offset: 0 };
    }
    const st = inputStat(file);
    if (typeof st.isDirectory === "function" && st.isDirectory()) throw fsError("EISDIR", "open", file);
    return { kind: "in", path: file, size: st.size, offset: 0 };
  }

  const fs = {
    constants: {},

    readFileSync(file, options) {
      const where = route(file);
      let bytes;
      if (where.kind === "out") {
        const rel = where.rel;
        if (dirs.has(rel)) throw fsError("EISDIR", "read", file);
        if (!files.has(rel)) throw fsError("ENOENT", "open", file);
        const stored = files.get(rel);
        if (!stored) throw fsError("EIO", "read", file, "file bytes were released");
        bytes = stored;
      } else {
        const st = inputStat(file);
        if (typeof st.isDirectory === "function" && st.isDirectory()) throw fsError("EISDIR", "read", file);
        bytes = inputRead(file, 0, st.size);
      }
      return decodeText(bytes, options);
    },

    writeFileSync(file, data, options) {
      const rel = outRel(file);
      if (rel === null) throw fsError("EACCES", "open", file, "output must be under /out");
      if (!rel) throw fsError("EISDIR", "open", file);
      if (dirs.has(rel)) throw fsError("EISDIR", "open", file);
      const bytes = toBytesOrString(data, options);
      const parent = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
      ensureDirs(parent);
      files.set(rel, bytes);
      sizes.set(rel, bytes.length);
      writeAndMaybeRelease(rel, bytes);
    },

    appendFileSync(file, data, options) {
      let existing;
      try {
        existing = fs.readFileSync(file);
      } catch (err) {
        if (!isNotFound(err)) throw err;
        existing = new Uint8Array(0);
      }
      const extra = toBytesOrString(data, options);
      const merged = new Uint8Array(existing.length + extra.length);
      merged.set(existing, 0);
      merged.set(extra, existing.length);
      fs.writeFileSync(file, merged);
    },

    existsSync(file) {
      const where = route(file);
      if (where.kind === "out") return files.has(where.rel) || dirs.has(where.rel);
      if (direct) return direct.exists(inputRel(file));
      try {
        parseStat(broker(STAT, brokerPath(file)));
        return true;
      } catch (err) {
        if (err.code !== "ENOENT") {
          try {
            broker(READDIR, brokerPath(file));
            return true;
          } catch {
            return false;
          }
        }
        return false;
      }
    },

    statSync(file) {
      const where = route(file);
      if (where.kind === "out") {
        const rel = where.rel;
        if (files.has(rel)) {
          return {
            size: sizes.get(rel) ?? 0,
            isFile: () => true,
            isDirectory: () => false,
            isSymbolicLink: () => false,
          };
        }
        if (dirs.has(rel)) {
          return {
            size: 0,
            isFile: () => false,
            isDirectory: () => true,
            isSymbolicLink: () => false,
          };
        }
        throw fsError("ENOENT", "stat", file);
      }
      return inputStat(file);
    },

    lstatSync(file) {
      return fs.statSync(file);
    },

    mkdirSync(dir, options) {
      const rel = outRel(dir);
      if (rel === null) throw fsError("EACCES", "mkdir", dir, "output must be under /out");
      if (files.has(rel)) throw fsError("EEXIST", "mkdir", dir);
      ensureDirs(rel);
      if (rel) enqueue(() => writer.mkdir(rel));
      return options?.recursive ? rel : undefined;
    },

    rmSync(target, options = {}) {
      const rel = outRel(target);
      if (rel === null) throw fsError("EACCES", "rm", target, "output must be under /out");
      const recursive = Boolean(options.recursive);
      const force = Boolean(options.force);
      if (!rel) {
        if (!recursive) throw fsError("EPERM", "rm", target);
        const allFiles = [...files.keys()];
        const allDirs = [...dirs].filter(Boolean).sort((a, b) => b.length - a.length);
        files.clear();
        sizes.clear();
        dirs.clear();
        dirs.add("");
        for (const f of allFiles) enqueue(() => removeOpfs(f, false));
        for (const d of allDirs) enqueue(() => removeOpfs(d, true));
        return;
      }
      if (files.has(rel)) {
        files.delete(rel);
        sizes.delete(rel);
        enqueue(() => removeOpfs(rel, false));
        return;
      }
      if (dirs.has(rel)) {
        const prefix = `${rel}/`;
        const childFiles = [...files.keys()].filter((f) => f.startsWith(prefix));
        const childDirs = [...dirs].filter((d) => d !== rel && d.startsWith(prefix));
        if ((childFiles.length || childDirs.length) && !recursive) {
          throw fsError("ENOTEMPTY", "rm", target);
        }
        for (const f of childFiles) {
          files.delete(f);
          sizes.delete(f);
        }
        for (const d of childDirs) dirs.delete(d);
        dirs.delete(rel);
        enqueue(() => removeOpfs(rel, true));
        return;
      }
      if (!force) throw fsError("ENOENT", "stat", target);
    },

    copyFileSync(source, destination) {
      const bytes = fs.readFileSync(source);
      fs.writeFileSync(destination, bytes);
    },

    readdirSync(dir, options = {}) {
      const withFileTypes = Boolean(options?.withFileTypes);
      const where = route(dir);
      if (where.kind === "out") return outputWireReaddir(where.rel, dir, withFileTypes);
      return inputReaddir(dir, withFileTypes);
    },

    openSync(file, flags = "r") {
      const fd = nextFd++;
      fds.set(fd, createOpenHandle(file, String(flags)));
      return fd;
    },

    fstatSync(fd) {
      const handle = fds.get(fd);
      if (!handle) throw fsError("EBADF", "fstat", String(fd));
      return {
        size: handle.size,
        isFile: () => true,
        isDirectory: () => false,
        isSymbolicLink: () => false,
      };
    },

    readSync(fd, buffer, offset = 0, length, position = null) {
      const handle = fds.get(fd);
      if (!handle) throw fsError("EBADF", "read", String(fd));
      const target =
        buffer instanceof Uint8Array
          ? buffer
          : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
      const len = length === undefined ? target.length - offset : length;
      const start = position === null || position === undefined ? handle.offset : Number(position);
      const available = Math.max(0, handle.size - start);
      const n = Math.min(len, available, target.length - offset);
      if (n <= 0) return 0;
      let got;
      if (handle.kind === "out") {
        target.set(handle.bytes.subarray(start, start + n), offset);
        got = n;
      } else {
        const data = inputRead(handle.path, start, n);
        target.set(data, offset);
        got = data.length;
      }
      if (position === null || position === undefined) handle.offset = start + got;
      return got;
    },

    closeSync(fd) {
      fds.delete(fd);
    },

    fsyncSync(fd) {
      if (!fds.has(fd)) throw fsError("EBADF", "fsync", String(fd));
    },

    writeSync(fd, buffer, offset = 0, length, position = null) {
      const handle = fds.get(fd);
      if (!handle || handle.kind !== "out") throw fsError("EBADF", "write", String(fd));
      const target =
        buffer instanceof Uint8Array
          ? buffer
          : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
      const len = length === undefined ? target.length - offset : length;
      const start = position === null || position === undefined ? handle.offset : Number(position);
      const end = start + len;
      const next = new Uint8Array(Math.max(handle.size, end));
      next.set(handle.bytes, 0);
      next.set(target.subarray(offset, offset + len), start);
      handle.bytes = next;
      handle.size = next.length;
      if (position === null || position === undefined) handle.offset = end;
      const rel = outRel(handle.path);
      files.set(rel, next);
      sizes.set(rel, next.length);
      const copy = next.slice();
      writeAndMaybeRelease(rel, copy, next);
      return len;
    },
  };

  return { fs, flushWrites };
}

// --- process / parentPort shim ---

function createProcessShim(port, argv, env) {
  const messageListeners = [];
  const exitListeners = [];

  const processShim = {
    env,
    argv,
    platform: "browser",
    version: "v0.0.0-browser",
    versions: {},
    browser: true,
    pid: 0,
    cwd: () => "/",
    chdir() {},
    parentPort: port,
    send(message) {
      port.postMessage(message);
    },
    on(event, fn) {
      if (event === "message") messageListeners.push(fn);
      else if (event === "exit") exitListeners.push(fn);
      return processShim;
    },
    addListener(event, fn) {
      return processShim.on(event, fn);
    },
    once(event, fn) {
      const wrap = (...args) => {
        processShim.off(event, wrap);
        fn(...args);
      };
      return processShim.on(event, wrap);
    },
    off(event, fn) {
      const list = event === "message" ? messageListeners : event === "exit" ? exitListeners : [];
      const index = list.indexOf(fn);
      if (index >= 0) list.splice(index, 1);
      return processShim;
    },
    removeListener(event, fn) {
      return processShim.off(event, fn);
    },
    emit(event, ...args) {
      const list = event === "message" ? [...messageListeners] : event === "exit" ? [...exitListeners] : [];
      for (const fn of list) fn(...args);
      return list.length > 0;
    },
    nextTick(fn, ...args) {
      queueMicrotask(() => fn(...args));
    },
    exit(code = 0) {
      for (const fn of [...exitListeners]) fn(code);
      if (typeof globalThis.close === "function") globalThis.close();
    },
    stdout: { write() {} },
    stderr: { write() {} },
    memoryUsage: () => ({ heapUsed: 0, rss: 0 }),
    cpuUsage: () => ({ user: 0, system: 0 }),
    hrtime: Object.assign(() => [0, 0], { bigint: () => 0n }),
  };

  return { processShim, messageListeners };
}

function makeRequire(modules) {
  return function require(specifier) {
    const key = String(specifier).replace(/^node:/, "");
    if (Object.prototype.hasOwnProperty.call(modules, key)) return modules[key];
    throw new Error(`Cannot find module '${specifier}' in the browser extractor`);
  };
}

function createHostPort(doneInfo = {}) {
  const incoming = [];
  let onDone = null;

  const port = {
    postMessage(message) {
      if (!message || typeof message !== "object") return;
      if (message.type === "progress" || message.type === "at") {
        postToHost({ type: "progress", message });
      } else if (message.type === "done") {
        const count = Array.isArray(message.steps) ? message.steps.length : 0;
        const finish = () => postToHost({ type: "done", count, ...doneInfo });
        if (onDone) Promise.resolve().then(onDone).then(finish, (err) => postToHost({ type: "error", message: errorMessage(err) }));
        else finish();
      } else if (message.type === "error") {
        postToHost({ type: "error", message: errorMessage(message) });
      } else if (message.type === "ready" || message.type === "share") {
        postToHost({ type: "progress", message });
      }
    },
    on(event, fn) {
      if (event === "message") incoming.push(fn);
      return port;
    },
    addListener(event, fn) {
      return port.on(event, fn);
    },
    once(event, fn) {
      const wrap = (data) => {
        port.off(event, wrap);
        fn(data);
      };
      return port.on(event, wrap);
    },
    off(event, fn) {
      const index = incoming.indexOf(fn);
      if (index >= 0) incoming.splice(index, 1);
      return port;
    },
    removeListener(event, fn) {
      return port.off(event, fn);
    },
    start() {},
    close() {},
    _dispatch(data) {
      for (const fn of [...incoming]) fn(data);
    },
    _setOnDone(fn) {
      onDone = fn;
    },
  };
  return port;
}

function createSyncRuntime({ sab, directEntries = null, rootHandle, gen, includeMusic, format }) {
  const opfsWriter = createOpfsWriter(rootHandle, gen);
  const writer = createMusicFilteredWriter(opfsWriter, includeMusic);
  const createFs = createSyncFs(sab, writer, rootHandle, directEntries);
  const fs = includeMusic ? createFs.fs : audioManifestFilteredFs(createFs.fs);
  const { flushWrites } = createFs;
  const audioSeam = createAudioSeam({
    format,
    includeMusic,
    writeFile: (file, bytes) => fs.writeFileSync(file, bytes),
  });
  return { fs, flushWrites, audioSeam };
}

async function resolveOutputRoot(options) {
  const supplied =
    options.root ??
    options.outputRoot ??
    options.rootHandle ??
    options.outputRootHandle ??
    options.dir ??
    null;
  if (supplied) return supplied;
  if (globalThis.navigator?.storage?.getDirectory) {
    return await globalThis.navigator.storage.getDirectory();
  }
  throw new Error("extractor: no OPFS output root (pass root or enable navigator.storage)");
}

async function runExtractor(message) {
  const options = message.options ?? {};
  const names = Array.isArray(message.names) ? message.names.map((name) => String(name)) : [];
  const mode = message.mode ?? options.mode ?? (names.length > 0 ? "parts" : "all");
  const includeMusicOption = message.includeMusic ?? options.includeMusic;
  const includeMusic = includeMusicOption === undefined ? true : Boolean(includeMusicOption);

  const sab =
    message.sab ??
    message.shared ??
    message.buffer ??
    options.sab ??
    options.shared ??
    options.buffer ??
    options.sharedBuffer;
  const directEntries = Array.isArray(message.files) ? message.files : null;
  if (!sab && !directEntries) {
    throw new Error("extractor: start message is missing the broker SharedArrayBuffer");
  }

  // Probe before extraction: the runtime must both encode and decode the
  // codec, otherwise its audio files would be silent on playback. Pick AAC
  // when available, then Opus (Chromium/CEF encodes and decodes Opus but not
  // AAC), then PCM .wav only when neither codec works; never spawns a system
  // converter.
  const format = await probeAudioFormat();
  if (format === "wav") console.warn(AUDIO_WAV_SIZE_WARNING);

  const rootHandle = await resolveOutputRoot({
    root: message.root ?? message.outputRoot ?? message.rootHandle ?? options.root ?? options.outputRoot ?? options.rootHandle,
  });
  const gen = await resolveGeneration(rootHandle, message.gen ?? options.gen);
  const { fs, flushWrites, audioSeam } = createSyncRuntime({
    sab,
    directEntries,
    rootHandle,
    gen,
    includeMusic,
    format,
  });

  if (typeof globalThis.Buffer === "undefined") globalThis.Buffer = BrowserBuffer;

  const port = createHostPort({
    gen,
    audio: audioExtension(format),
    includeMusic,
    ...(format === "wav" ? { warning: AUDIO_WAV_SIZE_WARNING } : {}),
  });
  port._setOnDone(flushWrites);

  const useWorkers = Boolean(sab) && options.workers !== false && typeof globalThis.Worker === "function";
  const lanes = Math.min(4, Math.max(1, Math.round(Number(options.lanes) || 4)));
  const env = {
    D2_AUDIO: audioExtension(format),
    D2_COMPRESSION: options.compression ?? "fast",
    NODE_ENV: "production",
    D2_WORKERS: useWorkers ? "1" : "0",
    D2_LANES: useWorkers ? String(lanes) : "0",
  };
  const argv = ["node", WORKER_FILE, mode, INSTALL_ROOT, OUT_ROOT, ...names];
  const { processShim, messageListeners } = createProcessShim(port, argv, env);
  processShim._dispatchMessage = (data) => {
    for (const fn of [...messageListeners]) fn(data);
    port._dispatch(data);
  };

  const workerThreads = createWorkerThreadsShim({
    parentPort: port,
    postHost: (msg) => postToHost(msg),
    workerUrl: nestedWorkerUrl(),
    sabSize: NESTED_SAB_SIZE,
    init: {
      gen,
      includeMusic,
      compression: options.compression ?? "fast",
      audioFormat: format,
      aac: format !== "wav",
      rootHandle,
    },
  });

  const modules = {
    fs,
    path: pathShim,
    url: urlShim,
    zlib,
    timers: timersShim,
    os: browserOs(),
    worker_threads: workerThreads,
    crypto: cryptoShim,
    child_process: childProcessShim,
    readline: readlineShim,
    stream,
  };
  const require = makeRequire(modules);

  const response = await fetch(WORKER_FILE);
  if (!response.ok) throw new Error(`extractor: failed to fetch ${WORKER_FILE}: HTTP ${response.status}`);
  const source = applyLaneSeam(applyAudioSeam(await response.text()));

  const moduleObject = { exports: {} };
  const factory = new Function(
    "require",
    "module",
    "exports",
    "__dirname",
    "__filename",
    "process",
    AUDIO_SEAM_PARAM,
    `${source}\n//# sourceURL=${WORKER_FILE}`,
  );
  factory(require, moduleObject, moduleObject.exports, "/", WORKER_FILE, processShim, audioSeam);
  return processShim;
}

async function runThreadWorker(message) {
  if (!message.workerData?.extractLane) throw new Error("extractor: unsupported thread role");
  const rootHandle = await resolveOutputRoot({ rootHandle: message.rootHandle });
  const gen = await resolveGeneration(rootHandle, message.gen);

  let runtimeFlush = null;
  const lanePort = createLaneParentPort({
    post: (msg) => postToHost(msg),
    flushWrites: () => (runtimeFlush ? runtimeFlush() : undefined),
  });

  const includeMusic = message.includeMusic !== false;
  const compression = message.compression ?? "fast";
  const format =
    message.audioFormat ?? (message.aac === false ? "wav" : message.aac === true ? "aac" : "aac");
  if (format !== "aac" && format !== "opus" && format !== "wav") {
    throw new Error(`extractor lane: invalid audio format ${format}`);
  }
  const runtime = createSyncRuntime({
    sab: message.sab,
    rootHandle,
    gen,
    includeMusic,
    format,
  });
  runtimeFlush = runtime.flushWrites;

  if (typeof globalThis.Buffer === "undefined") globalThis.Buffer = BrowserBuffer;

  const env = {
    D2_AUDIO: audioExtension(format),
    D2_COMPRESSION: compression,
    NODE_ENV: "production",
    D2_WORKERS: "1",
    D2_LANES: "0",
  };
  const argv = ["node", WORKER_FILE, "all", INSTALL_ROOT, OUT_ROOT];
  const { processShim } = createProcessShim(lanePort, argv, env);

  const workerThreads = createWorkerThreadsShim({
    parentPort: lanePort,
    isMainThread: false,
    workerData: message.workerData,
  });

  const modules = {
    fs: runtime.fs,
    path: pathShim,
    url: urlShim,
    zlib,
    timers: timersShim,
    os: browserOs(),
    worker_threads: workerThreads,
    crypto: cryptoShim,
    child_process: childProcessShim,
    readline: readlineShim,
    stream,
  };
  const require = makeRequire(modules);

  const response = await fetch(WORKER_FILE);
  if (!response.ok) throw new Error(`extractor: failed to fetch ${WORKER_FILE}: HTTP ${response.status}`);
  const source = applyLaneSeam(applyAudioSeam(await response.text()));

  const moduleObject = { exports: {} };
  const factory = new Function(
    "require",
    "module",
    "exports",
    "__dirname",
    "__filename",
    "process",
    AUDIO_SEAM_PARAM,
    `${source}\n//# sourceURL=${WORKER_FILE}`,
  );
  activeThreadPort = lanePort;
  try {
    factory(require, moduleObject, moduleObject.exports, "/", WORKER_FILE, processShim, runtime.audioSeam);
  } catch (err) {
    activeThreadPort = null;
    throw err;
  }
  return processShim;
}

let started = false;
let threadStarted = false;
let activeProcess = null;
let activeThreadPort = null;

async function handleHostMessage(data) {
  if (!data || typeof data !== "object") return;
  if (data.type === "thread-init") {
    if (threadStarted) return;
    threadStarted = true;
    try {
      await runThreadWorker(data);
    } catch (err) {
      postToHost({ type: "error", error: { message: errorMessage(err) } });
    }
    return;
  }
  if (data.type === "start") {
    if (started) return;
    started = true;
    try {
      activeProcess = await runExtractor(data);
    } catch (err) {
      postToHost({ type: "error", message: errorMessage(err) });
    }
    return;
  }
  if (activeProcess?._dispatchMessage) activeProcess._dispatchMessage(data);
  else activeThreadPort?._dispatch(data);
}

// Only start listening when this module actually runs as a worker (browser
// Worker/SharedWorker); importing it in Node for tests stays side-effect free.
if (typeof globalThis.addEventListener === "function") {
  globalThis.addEventListener("message", (event) => {
    void handleHostMessage(event.data);
  });
} else if (typeof globalThis.postMessage === "function" && "onmessage" in globalThis) {
  globalThis.onmessage = (event) => {
    void handleHostMessage(event.data);
  };
}
