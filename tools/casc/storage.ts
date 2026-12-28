// A reader for Blizzard's CASC local storage, the way Diablo II: Resurrected keeps its files (HOR-492). Synchronous
// over a `FileSource` (tools/casc/source.ts), so it runs the same in Node and in a Web Worker, and imports nothing
// from Node.
//
// The formats follow CascLib's (MIT, Ladislav Zezula, github.com/ladislav-zezula/CascLib), as documented in its
// source and on wowdev.wiki: CascOpenStorage.cpp (.build.info, the build config), CascIndexFiles.cpp (the version 7
// .idx files), CascReadFile.cpp (the data.### header, BLTE), CascRootFile_TVFS.cpp (the TVFS root) and the encoding
// file. This is a port of the parts D2R's local storage needs, not of CascLib as a whole: no online storage, no
// CDN indices, no other games' root formats, no writing.
//
// How a name becomes bytes, in D2R:
//   .build.info → the active build's key → Data/config/xx/yy/<key>, the build config
//   build config `vfs-root` → its EKey → Data/data/*.idx → (data.NNN, offset, size) → BLTE → the TVFS root
//   TVFS: the path table names each file, its VFS entry gives its spans, each span's EKey (9 bytes) is an index key.
//   D2R's root holds one sub-VFS, `data`, mounted as "data:" (vfs-2 in the build config), and some loose files.
//   build config `encoding` → the encoding table: CKey (the content's MD5) ↔ EKey. Optional for reading by name; used
//   to read by CKey, to verify, and to find a TVFS directory stored under another EKey than its build config names.
//   When .build.info's build config isn't there or its root isn't in the indices, the reader tries every other build
//   config in Data/config before giving up (HOR-2600: players' installs, Battle.net's and Steam's, stopped there).
//
// That is Battle.net's storage. Steam's D2R keeps the same TVFS in a static storage, with no .build.info and no
// indices (HOR-916): tools/casc/static.ts reads it with this file's TVFS and BLTE.

import { inflateZlib } from './inflate.ts';
import { md5 as md5Ts } from './md5.ts';
import type { FileSource, ByteSource } from './source.ts';

/** Decodes a zlib stream. Defaults to the pure-TypeScript inflate; Node passes node:zlib's for speed. */
export type Inflate = (data: Uint8Array, sizeHint: number) => Uint8Array;

/** MD5 of some bytes. Defaults to the pure-TypeScript one; Node passes node:crypto's. */
export type Md5 = (data: Uint8Array) => Uint8Array;

export interface CascOptions {
  inflate?: Inflate;
  md5?: Md5;
}

/** Where an encoded file sits in the local storage. */
export interface Location {
  archive: number;
  offset: number;
  /** The bytes there: the 30-byte header, then the BLTE stream. */
  size: number;
  /** The .idx file that says so, for a failure's diagnostics. */
  index?: string;
}

/** One span of a file: the bytes of one encoded blob. Nearly every file has a single span. */
export interface Span {
  ekey: Uint8Array;
  contentSize: number;
  /** The encoded blob's size, from the container file table: Steam's static storage reads by it (static.ts). */
  encodedSize: number;
}

/** A named file of the storage. */
export interface CascFile {
  /** The name as CascLib gives it, e.g. `data:data\global\palette\act1\pal.dat`. */
  name: string;
  size: number;
  spans: Span[];
  /** Whether every span is in the local storage (D2R doesn't download every locale, or the binaries, there). */
  local: boolean;
}

/** A BLTE chunk the reader can't decode: encrypted ('E') or a mode it doesn't know. */
export class UnsupportedChunkError extends Error {
  readonly mode: string;
  constructor(mode: string) {
    super(mode === 'E' ? 'CASC: encrypted BLTE chunk (no key)' : `CASC: unsupported BLTE chunk mode '${mode}'`);
    this.mode = mode;
  }
}

export const toHex = (bytes: Uint8Array, length = bytes.length) => {
  let s = '';
  for (let i = 0; i < length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
  return s;
};
export const fromHex = (hex: string) => {
  const out = new Uint8Array(hex.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
};
const be32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const le32 = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;
const beN = (b: Uint8Array, at: number, n: number) => {
  let v = 0;
  for (let i = 0; i < n; i++) v = v * 256 + b[at + i];
  return v;
};
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/** `.build.info`: a `|`-separated table whose header names each column `Name!TYPE:size`. */
export function parseBuildInfo(src: string): Record<string, string>[] {
  const lines = src.split(/\r?\n/).filter((line) => line && !line.startsWith('#'));
  if (!lines.length) return [];
  const names = lines[0].split('|').map((col) => col.split('!')[0]);
  return lines.slice(1).map((line) => {
    const cells = line.split('|');
    return Object.fromEntries(names.map((name, i) => [name, cells[i] ?? '']));
  });
}

/** A build config: `key = value` lines. */
export function parseConfig(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of src.split(/\r?\n/)) {
    const m = /^\s*([^#=][^=]*?)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/** The index key of an EKey: its first 9 bytes, as hex. */
const indexKey = (ekey: Uint8Array) => toHex(ekey, 9);
const sameLocation = (a: Location, b: Location) => a.archive === b.archive && a.offset === b.offset && a.size === b.size;

/**
 * Parses one version 7 `.idx` file (CascIndexFiles.cpp, FILE_INDEX_HEADER_V2) into `into`: a guarded block holding
 * the 16-byte header, padding to 0x20, then a guarded block of 18-byte entries: 9-byte EKey, 5-byte big-endian
 * location (the archive above `segmentBits`, the offset below) and a 4-byte little-endian size. The Jenkins hashes
 * that guard the blocks aren't checked: a wrong entry fails at its data header instead.
 *
 * Every entry for a key is kept, in the order read, the first the one read first (as CascLib's map keeps the first).
 * Battle.net's agent can leave a key a stale entry, beside the one it rewrote, in one .idx or an older one of the
 * bucket (HOR-2063): readEKey tries each in turn until the data header holds the key.
 */
export function parseIndex(data: Uint8Array, into: Map<string, Location[]>, name?: string): number {
  if (data.length < 0x28) throw new Error('CASC: index file too short');
  const headerSize = le32(data, 0);
  const version = data[8] | (data[9] << 8);
  if (version !== 7 || headerSize < 16) throw new Error(`CASC: index version ${version} not supported`);
  const sizeBytes = data[12];
  const offsetBytes = data[13];
  const keyBytes = data[14];
  const segmentBits = data[15];
  if (sizeBytes !== 4 || offsetBytes !== 5 || keyBytes !== 9) throw new Error('CASC: unexpected index entry layout');
  // The entries' block follows the header block, aligned to 16.
  const blockAt = (8 + headerSize + 15) & ~15;
  const entriesSize = le32(data, blockAt);
  const entryLength = keyBytes + offsetBytes + sizeBytes;
  const start = blockAt + 8;
  const end = Math.min(data.length, start + entriesSize);
  const segment = 2 ** segmentBits;
  let count = 0;
  for (let at = start; at + entryLength <= end; at += entryLength) {
    const key = toHex(data.subarray(at, at + keyBytes));
    const location = beN(data, at + keyBytes, offsetBytes);
    const size = le32(data, at + keyBytes + offsetBytes);
    const entry: Location = { archive: Math.floor(location / segment), offset: location % segment, size, index: name };
    const known = into.get(key);
    if (!known) into.set(key, [entry]);
    else if (!known.some((k) => sameLocation(k, entry))) known.push(entry);
    count++;
  }
  return count;
}

/**
 * The index versions Battle.net's agent has in use, from `Data/data/shmem` (HOR-2063): bucket (two hex digits) →
 * version (eight). Its first block: the block type (4 or 5), the block's size, the data path (0x100 bytes), the free
 * space table's (size, offset) pairs, then the sixteen buckets' versions (LE 32). Null for a file that isn't one.
 */
export function parseShmem(data: Uint8Array): Map<string, string> | null {
  if (data.length < 0x108 + 64) return null;
  const type = le32(data, 0);
  const blockSize = le32(data, 4);
  if ((type !== 4 && type !== 5) || blockSize < 0x108 + 64 || blockSize > data.length) return null;
  const at = 0x108 + Math.floor((blockSize - 0x108 - 64) / 8) * 8;
  const out = new Map<string, string>();
  for (let bucket = 0; bucket < 16; bucket++) out.set(bucket.toString(16).padStart(2, '0'), le32(data, at + bucket * 4).toString(16).padStart(8, '0'));
  return out;
}

/**
 * The .idx files to read: each bucket's active one, by bucket, and each bucket's older ones, the newest first. The
 * active one is the version `versions` (shmem's) names when that file is there, else the highest.
 */
export function indexFiles(names: string[], versions: Map<string, string> | null = null): { active: string[]; older: string[] } {
  const buckets = new Map<string, { version: string; name: string }[]>();
  for (const name of names) {
    const m = /^([0-9a-f]{2})([0-9a-f]{8})\.idx$/i.exec(name);
    if (!m) continue;
    const bucket = m[1].toLowerCase();
    (buckets.get(bucket) ?? buckets.set(bucket, []).get(bucket)!).push({ version: m[2].toLowerCase(), name });
  }
  const first: string[] = [];
  const rest: string[] = [];
  for (const bucket of [...buckets.keys()].sort()) {
    const files = buckets.get(bucket)!.sort((a, b) => (a.version < b.version ? 1 : a.version > b.version ? -1 : 0));
    const want = versions?.get(bucket);
    const lead = files.find((f) => f.version === want) ?? files[0];
    first.push(lead.name);
    rest.push(...files.filter((f) => f !== lead).map((f) => f.name));
  }
  return { active: first, older: rest };
}

/**
 * Decodes a BLTE stream (CascReadFile.cpp): 'BLTE', a big-endian header size, then either one chunk (size 0) or a
 * chunk table (flags byte, 24-bit count, per chunk: encoded size, decoded size, MD5). Each chunk starts with its mode:
 * 'N' plain, 'Z' zlib, 'F' a nested BLTE, 'E' encrypted.
 */
export function decodeBlte(blte: Uint8Array, inflate: Inflate = inflateZlib, sizeHint = 0): Uint8Array {
  if (blte.length < 8 || blte[0] !== 0x42 || blte[1] !== 0x4c || blte[2] !== 0x54 || blte[3] !== 0x45) throw new Error('CASC: not a BLTE stream');
  const headerSize = be32(blte, 4);
  const chunks: { encoded: number; decoded: number }[] = [];
  let at: number;
  if (headerSize === 0) {
    chunks.push({ encoded: blte.length - 8, decoded: sizeHint });
    at = 8;
  } else {
    const count = beN(blte, 9, 3);
    const entrySize = count ? (headerSize - 12) / count : 24;
    if (blte[8] !== 0x0f && blte[8] !== 0x10) throw new Error(`CASC: BLTE table flags ${blte[8]}`);
    for (let i = 0; i < count; i++) {
      const e = 12 + i * entrySize;
      chunks.push({ encoded: be32(blte, e), decoded: be32(blte, e + 4) });
    }
    at = headerSize;
  }
  const parts: Uint8Array[] = [];
  let total = 0;
  for (const chunk of chunks) {
    if (at + chunk.encoded > blte.length) throw new Error('CASC: BLTE chunk past the end');
    const body = blte.subarray(at + 1, at + chunk.encoded);
    const mode = String.fromCharCode(blte[at]);
    let out: Uint8Array;
    if (mode === 'N') out = body;
    else if (mode === 'Z') out = inflate(body, chunk.decoded);
    else if (mode === 'F') out = decodeBlte(body, inflate, chunk.decoded);
    else throw new UnsupportedChunkError(mode);
    if (chunk.decoded && out.length !== chunk.decoded) throw new Error(`CASC: BLTE chunk decoded to ${out.length}, expected ${chunk.decoded}`);
    parts.push(out);
    total += out.length;
    at += chunk.encoded;
  }
  if (parts.length === 1) return parts[0].byteOffset === 0 && parts[0].length === parts[0].buffer.byteLength ? parts[0] : parts[0].slice();
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

const isBlte = (b: Uint8Array, at: number) => b.length >= at + 8 && b[at] === 0x42 && b[at + 1] === 0x4c && b[at + 2] === 0x54 && b[at + 3] === 0x45;

/**
 * Whether a BLTE stream is an EKey's, whole (HOR-2247): an EKey is the MD5 of the stream's header with its chunk table
 * (of the whole stream when it has none), and each table entry holds its chunk's MD5. 'another' when it's another
 * blob's, 'incomplete' when a chunk doesn't match its MD5 or is cut short (a download Battle.net hasn't finished),
 * null when it's the key's. `key` is the index key, the EKey's first 9 bytes as hex.
 */
export function checkBlte(blte: Uint8Array, key: string, md5: Md5 = md5Ts): 'another' | 'incomplete' | null {
  if (!isBlte(blte, 0)) return 'another';
  const headerSize = be32(blte, 4);
  if (headerSize === 0) return toHex(md5(blte), 9) === key ? null : 'another';
  if (headerSize < 12 || headerSize > blte.length || toHex(md5(blte.subarray(0, headerSize)), 9) !== key) return 'another';
  const count = beN(blte, 9, 3);
  const entrySize = count ? (headerSize - 12) / count : 24;
  let at = headerSize;
  for (let i = 0; i < count; i++) {
    const e = 12 + i * entrySize;
    const encoded = be32(blte, e);
    if (at + encoded > blte.length) return 'incomplete';
    if (entrySize >= 24 && toHex(md5(blte.subarray(at, at + encoded))) !== toHex(blte.subarray(e + 8, e + 24))) return 'incomplete';
    at += encoded;
  }
  return null;
}

/** The encoding table, CKey ↔ EKey (the 'EN' file). Only its CKey pages are read. */
export interface Encoding {
  /** The first EKey of a CKey, and the content size. */
  byCKey(ckey: string): { ekey: string; size: number } | undefined;
  /** Every EKey a CKey is encoded as, the first first: a storage may hold another encoding than the build config's. */
  ekeysOf(ckey: string): string[];
  /** The CKey of an EKey (its first 9 bytes are enough). */
  ckeyOf(ekey: Uint8Array): string | undefined;
  readonly count: number;
}

export function parseEncoding(data: Uint8Array): Encoding {
  if (data[0] !== 0x45 || data[1] !== 0x4e || data[2] !== 1) throw new Error('CASC: not an encoding file');
  const ckeySize = data[3];
  const ekeySize = data[4];
  const pageSize = ((data[5] << 8) | data[6]) * 1024;
  const pageCount = be32(data, 9);
  const especSize = be32(data, 18);
  const pagesAt = 22 + especSize + pageCount * (ckeySize + 16);
  const byCKey = new Map<string, { ekey: string; size: number }>();
  /** The EKeys after the first, of the few CKeys that have more than one. */
  const more = new Map<string, string[]>();
  const byEKey = new Map<string, string>();
  for (let p = 0; p < pageCount; p++) {
    const pageEnd = pagesAt + (p + 1) * pageSize;
    let at = pagesAt + p * pageSize;
    while (at + 6 + ckeySize <= pageEnd) {
      const keys = data[at];
      if (!keys) break;
      const size = beN(data, at + 1, 5);
      const ckey = toHex(data.subarray(at + 6, at + 6 + ckeySize));
      const first = at + 6 + ckeySize;
      byCKey.set(ckey, { ekey: toHex(data.subarray(first, first + ekeySize)), size });
      for (let k = 0; k < keys; k++) {
        const e = first + k * ekeySize;
        byEKey.set(toHex(data.subarray(e, e + 9)), ckey);
        if (k) (more.get(ckey) ?? more.set(ckey, []).get(ckey)!).push(toHex(data.subarray(e, e + ekeySize)));
      }
      at = first + keys * ekeySize;
    }
  }
  return {
    byCKey: (ckey) => byCKey.get(ckey.toLowerCase()),
    ekeysOf: (ckey) => {
      const first = byCKey.get(ckey.toLowerCase());
      return first ? [first.ekey, ...(more.get(ckey.toLowerCase()) ?? [])] : [];
    },
    ckeyOf: (ekey) => byEKey.get(indexKey(ekey)),
    count: byCKey.size,
  };
}

/** A parsed TVFS directory (CascRootFile_TVFS.cpp, TVFS_DIRECTORY_HEADER). */
export interface Tvfs {
  data: Uint8Array;
  ekeySize: number;
  pathAt: number;
  pathSize: number;
  vfsAt: number;
  vfsSize: number;
  cftAt: number;
  cftSize: number;
  cftOffsetBytes: number;
}

export function parseTvfsHeader(data: Uint8Array): Tvfs {
  if (data[0] !== 0x54 || data[1] !== 0x56 || data[2] !== 0x46 || data[3] !== 0x53) throw new Error('CASC: not a TVFS directory');
  if (data[4] !== 1) throw new Error(`CASC: TVFS version ${data[4]}`);
  const ekeySize = data[6];
  const cftSize = be32(data, 32);
  return {
    data,
    ekeySize,
    pathAt: be32(data, 12),
    pathSize: be32(data, 16),
    vfsAt: be32(data, 20),
    vfsSize: be32(data, 24),
    cftAt: be32(data, 28),
    cftSize,
    // The width of a container-file-table offset grows with the table.
    cftOffsetBytes: cftSize > 0xffffff ? 4 : cftSize > 0xffff ? 3 : cftSize > 0xff ? 2 : 1,
  };
}

/** A file node of a TVFS path table: its path ('/'-separated, with ':' after a mount) and its spans. */
export interface TvfsNode {
  path: string;
  spans: Span[];
}

/**
 * Walks a TVFS path table. Each entry is: an optional 0 (a separator before), a length-prefixed name fragment, an
 * optional 0 (a separator after), then optionally 0xFF and a big-endian node value. A value with the top bit set is a
 * folder whose entries follow (its length, counting the value, in the low 31 bits); otherwise it's the file's offset
 * in the VFS table. Fragments without a value are prefixes shared by the entries after them.
 */
export function walkTvfs(tvfs: Tvfs, prefix: string, visit: (node: TvfsNode) => void) {
  const d = tvfs.data;
  const walk = (start: number, end: number, base: string) => {
    let path = base;
    let at = start;
    while (at < end) {
      let pre = false;
      let post = false;
      let name = '';
      let value = -1;
      if (d[at] === 0) {
        pre = true;
        at++;
      }
      if (at < end && d[at] !== 0xff) {
        const len = d[at++];
        if (at + len > end) throw new Error('CASC: TVFS path entry past the end');
        for (let i = 0; i < len; i++) name += String.fromCharCode(d[at + i]);
        at += len;
      }
      if (at < end && d[at] === 0) {
        post = true;
        at++;
      }
      if (at < end) {
        if (d[at] === 0xff) {
          value = be32(d, at + 1);
          at += 5;
        } else post = true;
      }
      path += (pre ? '/' : '') + name + (post ? '/' : '');
      if (value < 0) continue;
      if (value & 0x80000000) {
        const folderEnd = at + (value & 0x7fffffff) - 4;
        walk(at, folderEnd, path);
        at = folderEnd;
      } else visit({ path, spans: vfsSpans(tvfs, value) });
      path = base;
    }
  };
  let start = tvfs.pathAt;
  let end = tvfs.pathAt + tvfs.pathSize;
  // The path table usually opens with the root folder's own node value.
  if (d[start] === 0xff && be32(d, start + 1) & 0x80000000) {
    end = start + 1 + (be32(d, start + 1) & 0x7fffffff);
    start += 5;
  }
  walk(start, end, prefix);
}

/**
 * A VFS entry: a span count, then per span its offset in the file, its size and its container-file-table offset. The
 * container file table's entry is the span's EKey, then its encoded size (big-endian 32).
 */
function vfsSpans(tvfs: Tvfs, offset: number): Span[] {
  const d = tvfs.data;
  let at = tvfs.vfsAt + offset;
  const count = d[at++];
  // 1..224 a file; above that, deleted or other kinds.
  if (count < 1 || count > 224) return [];
  const spans: Span[] = [];
  for (let i = 0; i < count; i++) {
    const contentSize = be32(d, at + 4);
    const cft = tvfs.cftAt + beN(d, at + 8, tvfs.cftOffsetBytes);
    spans.push({ ekey: d.slice(cft, cft + tvfs.ekeySize), contentSize, encodedSize: be32(d, cft + tvfs.ekeySize) });
    at += 8 + tvfs.cftOffsetBytes;
  }
  return spans;
}

/** A D2R (or any TVFS) CASC storage, opened. */
export interface Casc {
  readonly buildInfo: Record<string, string>;
  readonly buildConfig: Record<string, string>;
  /** The storage's version, from `.build.info`, e.g. `3.3.93847`. */
  readonly version: string;
  /** Every named file, in the root's order. */
  files(): IterableIterator<CascFile>;
  /** A file by name: case-insensitive, '/' or '\'. */
  file(name: string): CascFile | undefined;
  has(name: string): boolean;
  read(name: string): Uint8Array | null;
  /** Reads an encoded blob by its EKey (all 16 bytes or the first 9), decoded. */
  readEKey(ekey: Uint8Array, sizeHint?: number): Uint8Array | null;
  /** The encoding table, parsed on first use (about 10 MB in D2R). */
  encoding(): Encoding;
  /** How many local index entries were loaded. */
  readonly indexCount: number;
  /** The .idx files read, in the order they were (Battle.net's storage). */
  readonly indexFiles?: string[];
  close(): void;
}

export const lookupName = (name: string) => name.replace(/\//g, '\\').toLowerCase();

/**
 * Opens Battle.net's CASC storage of an install folder (the folder holding `.build.info` and `Data/`). archives.ts
 * openD2RCasc opens Steam's static storage too.
 */
export function openCasc(source: FileSource, options: CascOptions = {}): Casc {
  const inflate = options.inflate ?? inflateZlib;
  const md5 = options.md5 ?? md5Ts;
  const readAll = (path: string): Uint8Array => {
    const file = source.open(path);
    if (!file) throw new Error(`CASC: ${path} is missing`);
    return file.read(0, file.size);
  };

  const infos = parseBuildInfo(text(readAll('.build.info')));
  // A .build.info naming no build (HOR-2822, HOR-3981: a Battle.net install's, its Build Key empty) leaves the build
  // configs in Data/config to try, as one naming a config that isn't there does (HOR-2600).
  const active: Record<string, string> = infos.find((row) => row.Active === '1') ?? infos[0] ?? {};

  // The local indices: each bucket's active .idx (the version shmem names, else the highest). Any older ones left
  // behind add their locations to the keys the active ones have, tried only when those fail (HOR-2063); a key only
  // they have isn't local, but is a TVFS directory's last chance (olderOnly, HOR-2600).
  const shmem = source.open('Data/data/shmem');
  let versions: Map<string, string> | null = null;
  try {
    versions = shmem ? parseShmem(shmem.read(0, Math.min(shmem.size, 0x10000))) : null;
  } catch {
    // An unreadable shmem leaves the highest versions.
  }
  const { active: current, older } = indexFiles(source.list('Data/data'), versions);
  if (!current.length) throw new Error('CASC: no index files in Data/data');
  const index = new Map<string, Location[]>();
  const olderOnly = new Map<string, Location[]>();
  // A damaged .idx (HOR-8673: a player's held the text "-1" where its version goes) costs only itself: an older one
  // left behind is skipped, and a bucket's active one gives way to that bucket's newest readable older one. A bucket
  // with none readable stops the reader with each file's fault (failure.ts's DAMAGED advice: Scan and Repair).
  // parseIndex refuses a file at its header, before it adds an entry.
  const unreadable: string[] = [];
  const readIndex = (name: string, into: Map<string, Location[]>) => {
    try {
      parseIndex(readAll(`Data/data/${name}`), into, name);
      return true;
    } catch (error) {
      unreadable.push(`${name}: ${error instanceof Error ? error.message.replace(/^CASC: /, '') : String(error)}`);
      return false;
    }
  };
  const left = [...older];
  for (const name of current) {
    if (readIndex(name, index)) continue;
    const bucket = name.slice(0, 2).toLowerCase();
    const stand = left.find((o) => o.slice(0, 2).toLowerCase() === bucket && readIndex(o, index));
    if (!stand) throw new Error(`CASC: index damaged (${unreadable.join('; ')})`);
    left.splice(left.indexOf(stand), 1);
  }
  for (const name of left) {
    const old = new Map<string, Location[]>();
    if (!readIndex(name, old)) continue;
    for (const [key, locations] of old) {
      const known = index.get(key) ?? olderOnly.get(key) ?? olderOnly.set(key, []).get(key)!;
      for (const at of locations) if (!known.some((k) => sameLocation(k, at))) known.push(at);
    }
  }
  const indexNames = [...current, ...older].join(' ');

  /** A data.### file, opened once; null when it isn't there. */
  const archives = new Map<number, ByteSource | null>();
  const archive = (n: number) => {
    if (!archives.has(n)) archives.set(n, source.open(`Data/data/data.${String(n).padStart(3, '0')}`));
    return archives.get(n)!;
  };

  /**
   * Why a location isn't the EKey's: the error to throw, what the location held, and whether it looks like data
   * Battle.net hasn't finished writing (zeros, or a chunk that doesn't match its MD5).
   */
  interface Failure {
    error: string;
    held: string;
    incomplete?: boolean;
  }
  const incomplete = (key: string, held: string): Failure => ({ error: `CASC: data of ${key} is incomplete`, held, incomplete: true });

  /** One location's blob, decoded; or why it isn't the EKey's. */
  const readAt = (ekey: Uint8Array, at: Location, sizeHint: number): Uint8Array | Failure => {
    const key = indexKey(ekey);
    const name = `data.${String(at.archive).padStart(3, '0')}`;
    const where = `${name} at ${at.offset} (${at.size} bytes, ${at.index ?? 'index'})`;
    const file = archive(at.archive);
    if (!file) return { error: `CASC: ${name} is missing`, held: `${where}: no such file` };
    const raw = file.read(at.offset, at.size);
    if (raw.length < at.size) return { error: 'CASC: data file truncated', held: `${where} is cut short at ${raw.length} bytes` };
    const decode = (blte: Uint8Array, checked: boolean): Uint8Array | Failure => {
      try {
        return decodeBlte(blte, inflate, sizeHint);
      } catch (error) {
        // An encrypted chunk is the blob's own: no other location reads it either.
        if (error instanceof UnsupportedChunkError && error.mode === 'E') throw error;
        const message = error instanceof Error ? error.message : String(error);
        if (!checked && checkBlte(blte, key, md5) === 'incomplete') return incomplete(key, `${where}: a BLTE chunk doesn't match its MD5`);
        return { error: `CASC: BLTE of ${key} doesn't decode: ${message}`, held: `${where} doesn't decode: ${message}` };
      }
    };
    // The 30-byte data header: the EKey byte-reversed (16), the size with the header (LE 32), flags (2), checksums (8).
    const found = new Uint8Array(9);
    for (let i = 0; i < 9; i++) found[i] = raw[15 - i];
    if (toHex(found) === key && le32(raw, 16) === at.size) return decode(raw.subarray(30), false);
    // A header that doesn't hold the key (HOR-2247). Battle.net's agent has left it zeros or garbage since July 2023,
    // over the blob's BLTE, and indexes a key at its BLTE too, past the header: CascLib reads on when the BLTE signature
    // is there. So does this, once the BLTE's own MD5s say it's the key's and whole, not a stale entry's other blob.
    const zeros = raw.subarray(0, Math.min(30, raw.length)).every((b) => b === 0);
    const held = zeros ? '000000000000000000' : toHex(found);
    const blteAt = isBlte(raw, 0) ? 0 : isBlte(raw, 30) ? 30 : -1;
    if (blteAt < 0) return zeros ? incomplete(key, `${where} holds zeros`) : { error: `CASC: data header doesn't match ${key}`, held: `${where} holds ${held}` };
    const blte = raw.subarray(blteAt);
    const check = checkBlte(blte, key, md5);
    if (check === 'another') return { error: `CASC: data header doesn't match ${key}`, held: `${where} holds ${held}, over another blob's BLTE` };
    if (check === 'incomplete') return incomplete(key, `${where} holds ${held}, over a BLTE whose chunks don't match their MD5s`);
    return decode(blte, true);
  };

  /** The build being read: .build.info's, until another build config is picked below (HOR-2600). */
  let version = active.Version || '?';

  /**
   * Reads an EKey's blob from each of its index entries in turn until one is the key's and its BLTE decodes (HOR-2063,
   * HOR-2247): a sound storage reads the first, as it always did. When none does, the failure thrown is the first
   * that looks unfinished, else the first, with what each location held, the build's version and the .idx files read.
   */
  const readFrom = (locations: Location[], ekey: Uint8Array, sizeHint: number): Uint8Array => {
    const failures: Failure[] = [];
    for (const at of locations) {
      const got = readAt(ekey, at, sizeHint);
      if (got instanceof Uint8Array) return got;
      failures.push(got);
    }
    const lead = failures.find((f) => f.incomplete) ?? failures[0];
    throw new Error(`${lead.error} (D2R ${version}; index ${indexNames}; ${failures.map((f) => f.held).join('; ')})`);
  };
  const readEKey = (ekey: Uint8Array, sizeHint = 0): Uint8Array | null => {
    const locations = index.get(indexKey(ekey));
    return locations ? readFrom(locations, ekey, sizeHint) : null;
  };
  const isLocal = (ekey: Uint8Array) => index.has(indexKey(ekey));

  /**
   * A TVFS directory's blob: by its index entries, else by an older .idx's alone (a key the current ones dropped,
   * HOR-2600), whose location only counts if its header or BLTE says it's the key's. Null when neither has it.
   */
  const readDirectory = (ekey: Uint8Array): Uint8Array | null => {
    const local = readEKey(ekey);
    if (local) return local;
    const stale = olderOnly.get(indexKey(ekey));
    if (!stale) return null;
    try {
      return readFrom(stale, ekey, 0);
    } catch {
      return null;
    }
  };

  // The build config. .build.info's active row names it; but an install can keep its TVFS root under another build's
  // config, or under another encoding than its config names (HOR-2600: players' Battle.net and Steam installs whose
  // root wasn't in the indices, where CascLib, finding the root by its CKey through the encoding table, opens them).
  // So the build configs are tried in turn, .build.info's rows first, then any other in Data/config (the newest build
  // first); each one's root by its own EKey, then by any EKey the encoding table gives its CKey.
  const ekeyOf = (value: string | undefined) => value?.split(/\s+/)[1];
  const ckeyOf = (value: string | undefined) => value?.split(/\s+/)[0];
  const configPath = (key: string) => `Data/config/${key.slice(0, 2)}/${key.slice(2, 4)}/${key}`;
  const encodings = new Map<string, Encoding | null>();
  /** A build config's encoding table, when it's local and parses; null when not. */
  const encodingOf = (config: Record<string, string>): Encoding | null => {
    const ekey = ekeyOf(config.encoding)?.toLowerCase();
    if (!ekey) return null;
    if (!encodings.has(ekey)) {
      let parsed: Encoding | null = null;
      try {
        const data = readEKey(fromHex(ekey));
        parsed = data && parseEncoding(data);
      } catch {
        // An encoding table that won't read is no help here: the root stays not found.
      }
      encodings.set(ekey, parsed);
    }
    return encodings.get(ekey)!;
  };
  /** The local EKey of a TVFS directory a build config names (`<ckey> <ekey>`), or null. */
  const directoryKey = (value: string | undefined, config: Record<string, string>): Uint8Array | null => {
    const ekey = ekeyOf(value);
    if (ekey && isLocal(fromHex(ekey))) return fromHex(ekey);
    const ckey = ckeyOf(value);
    for (const other of (ckey && encodingOf(config)?.ekeysOf(ckey)) || []) if (isLocal(fromHex(other))) return fromHex(other);
    // Last, an older .idx's location, when it reads as the key's.
    return ekey && olderOnly.has(indexKey(fromHex(ekey))) && readDirectory(fromHex(ekey)) ? fromHex(ekey) : null;
  };
  const HEX_KEY = /^[0-9a-f]{32}$/i;
  /** Every build config in Data/config, the newest build first. */
  const configsOnDisk = () => {
    const found: { key: string; build: number }[] = [];
    for (const a of source.list('Data/config').filter((n) => /^[0-9a-f]{2}$/i.test(n)))
      for (const b of source.list(`Data/config/${a}`).filter((n) => /^[0-9a-f]{2}$/i.test(n)))
        for (const key of source.list(`Data/config/${a}/${b}`).filter((n) => HEX_KEY.test(n))) {
          const file = source.open(`Data/config/${a}/${b}/${key}`);
          // A build config is a few KB; a CDN config's archive list is far longer, and isn't one.
          if (!file || file.size > 64 * 1024) continue;
          const config = parseConfig(text(file.read(0, file.size)));
          if (config['vfs-root']) found.push({ key: key.toLowerCase(), build: Number(config['build-name']) || 0 });
        }
    return found.sort((x, y) => y.build - x.build).map((c) => c.key);
  };
  function* buildKeys() {
    const seen = new Set<string>();
    const rows = [active, ...infos.filter((row) => row !== active)];
    for (const key of [...rows.map((row) => row['Build Key']?.toLowerCase() ?? ''), ...configsOnDisk()]) {
      if (!HEX_KEY.test(key) || seen.has(key)) continue;
      seen.add(key);
      yield key;
    }
  }
  let buildInfo = active;
  let buildConfig: Record<string, string> | null = null;
  let rootKey: Uint8Array | null = null;
  /** Why each build config tried didn't do, the active one's first: its message leads the error. */
  const refused: { lead: string; note: string }[] = [];
  for (const key of buildKeys()) {
    const file = source.open(configPath(key));
    if (!file) {
      refused.push({ lead: `CASC: ${configPath(key)} is missing`, note: `${key.slice(0, 8)}: no config` });
      continue;
    }
    const config = parseConfig(text(file.read(0, file.size)));
    const build = config['build-name'] ?? '?';
    if (!ekeyOf(config['vfs-root'])) {
      refused.push({ lead: 'CASC: the build config has no vfs-root (not a TVFS storage)', note: `${key.slice(0, 8)} (build ${build}): no vfs-root` });
      continue;
    }
    const root = directoryKey(config['vfs-root'], config);
    if (!root) {
      const encoding = encodingOf(config) ? 'encoding local' : 'encoding not local';
      refused.push({ lead: `CASC: TVFS directory ${ekeyOf(config['vfs-root'])} isn't local`, note: `${key.slice(0, 8)} (build ${build}): root not local, ${encoding}` });
      continue;
    }
    buildConfig = config;
    rootKey = root;
    buildInfo = infos.find((row) => row['Build Key']?.toLowerCase() === key) ?? { ...active, 'Build Key': key, Version: `build ${build}` };
    version = buildInfo.Version || `build ${build}`;
    break;
  }
  if (!buildConfig || !rootKey) {
    const lead = refused[0]?.lead ?? (active['Build Key'] ? 'CASC: no build config in Data/config' : 'CASC: .build.info names no build');
    throw new Error(`${lead} (D2R ${active.Version || '?'}; ${refused.map((r) => r.note).join('; ')}; ${index.size} keys in ${current.length + older.length} .idx)`);
  }
  const config = buildConfig;

  // The TVFS roots: vfs-root, which mounts the others (vfs-1, vfs-2, ...) by their EKeys.
  const vfsByEKey = new Map<string, string>();
  for (const [name, value] of Object.entries(config)) {
    const ekey = /^vfs-\d+$/.test(name) ? ekeyOf(value) : undefined;
    if (ekey) vfsByEKey.set(ekey.slice(0, 18).toLowerCase(), name);
  }

  const files = new Map<string, CascFile>();
  const loadTvfs = (ekey: Uint8Array, prefix: string, depth: number) => {
    const data = readDirectory(ekey);
    if (!data) throw new Error(`CASC: TVFS directory ${toHex(ekey)} isn't local (D2R ${version}; ${index.size} keys in ${current.length + older.length} .idx)`);
    walkTvfs(parseTvfsHeader(data), prefix, (node) => {
      const first = node.spans[0];
      if (!first) return;
      // One span whose EKey is a VFS of the build config is a sub-directory: mount it as "<name>:", read by its own
      // EKey or another the encoding table gives its content (HOR-2600).
      const vfs = node.spans.length === 1 && depth < 4 ? vfsByEKey.get(indexKey(first.ekey)) : undefined;
      const mounted = vfs && directoryKey(config[vfs], config);
      if (mounted) {
        loadTvfs(mounted, `${node.path}:`, depth + 1);
        return;
      }
      const name = node.path.replace(/\//g, '\\');
      const size = node.spans.reduce((sum, span) => sum + span.contentSize, 0);
      files.set(lookupName(name), { name, size, spans: node.spans, local: node.spans.every((span) => isLocal(span.ekey)) });
    });
  };
  loadTvfs(rootKey, '', 0);

  const read = (name: string): Uint8Array | null => {
    const file = files.get(lookupName(name));
    if (!file || !file.local) return null;
    if (file.spans.length === 1) return readEKey(file.spans[0].ekey, file.spans[0].contentSize);
    const out = new Uint8Array(file.size);
    let pos = 0;
    for (const span of file.spans) {
      const part = readEKey(span.ekey, span.contentSize);
      if (!part) return null;
      out.set(part, pos);
      pos += part.length;
    }
    return out;
  };

  return {
    buildInfo,
    buildConfig: config,
    version: buildInfo.Version ?? '',
    files: () => files.values(),
    file: (name) => files.get(lookupName(name)),
    has: (name) => files.get(lookupName(name))?.local ?? false,
    read,
    readEKey,
    encoding() {
      const encoding = encodingOf(config);
      if (!encoding) throw new Error('CASC: the encoding file isn\'t local');
      return encoding;
    },
    indexCount: index.size,
    indexFiles: [...current, ...older],
    close: () => source.close(),
  };
}
