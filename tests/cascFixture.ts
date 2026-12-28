// A tiny synthetic CASC storage, built in memory for tests/casc.test.ts (HOR-492): `.build.info`, a build config, the
// version 7 `.idx` files, one `data.000`, an encoding table and a TVFS root that mounts a sub-VFS as "data:", the way
// D2R's storage is laid out. Every byte is made here; no Blizzard file is involved.
//
// And Steam's (HOR-916, tests/steamD2R.test.ts): the same TVFS in a static storage, buildStaticFixture.
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';

const md5 = (data: Uint8Array) => new Uint8Array(Buffer.from(createHash('md5').update(data).digest('hex'), 'hex'));
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const cat = (...parts: ArrayLike<number>[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

/** How a blob's BLTE is cut: one plain chunk, one zlib chunk, several chunks, or an encrypted one. */
export type Blte = 'plain' | 'zlib' | 'chunks' | 'nested' | 'encrypted';

/** Encodes `content` as BLTE. */
export function blte(content: Uint8Array, kind: Blte): Uint8Array {
  const chunk = (mode: string, body: Uint8Array) => cat([mode.charCodeAt(0)], body);
  if (kind === 'plain') return cat(ascii('BLTE'), be32(0), chunk('N', content));
  if (kind === 'zlib') return cat(ascii('BLTE'), be32(0), chunk('Z', deflateSync(content)));
  if (kind === 'encrypted') return cat(ascii('BLTE'), be32(0), chunk('E', content));
  // A chunk table: the content in up to three pieces, alternately zlib and plain (or a nested BLTE).
  const third = Math.ceil(content.length / 3) || 1;
  const pieces: Uint8Array[] = [];
  for (let at = 0; at < content.length || !pieces.length; at += third) pieces.push(content.subarray(at, at + third));
  const bodies = pieces.map((p, i) => (kind === 'nested' && i === 0 ? chunk('F', blte(p, 'zlib')) : i % 2 ? chunk('N', p) : chunk('Z', deflateSync(p))));
  const table = pieces.flatMap((p, i) => [...be32(bodies[i].length), ...be32(p.length), ...md5(bodies[i])]);
  const headerSize = 12 + 24 * pieces.length;
  return cat(ascii('BLTE'), be32(headerSize), [0x0f, 0, 0, pieces.length], table, ...bodies);
}

export interface FixtureFile {
  /**
   * The path inside the mount, '/'-separated, e.g. `data/global/palette/act1/pal.dat`. '/' makes folders; '|' in the
   * last part makes value-less path fragments instead, the TVFS's other way to write a path (read back as '\').
   */
  path: string;
  content: Uint8Array;
  blte?: Blte;
  /** Left out of the local storage (like D2R's undownloaded locales). */
  remote?: boolean;
  /** Stored as two spans, each its own blob. */
  twoSpans?: boolean;
}

/** The storage as files by path, e.g. `Data/data/data.000`. */
export type Fixture = Map<string, Uint8Array>;

interface Node {
  name: string;
  children?: Node[];
  vfs?: number;
}

/**
 * A TVFS directory: the path table holds folders (shared prefixes) down to the files' VFS entries. Its container file
 * table keys each span by `ekeySize` bytes of its EKey: Battle.net's 9, Steam's static storage's 16.
 */
function tvfs(entries: { path: string; spans: { ekey: Uint8Array; size: number; encoded: number }[] }[], ekeySize = 9): Uint8Array {
  const cft: number[] = [];
  const vfs: number[][] = [];
  const cftOffsets: number[][] = [];
  for (const entry of entries)
    cftOffsets.push(
      entry.spans.map((span) => {
        const at = cft.length;
        cft.push(...span.ekey.subarray(0, ekeySize), ...be32(span.encoded));
        return at;
      }),
    );
  const cftBytes = cft.length > 0xffffff ? 4 : cft.length > 0xffff ? 3 : cft.length > 0xff ? 2 : 1;
  const vfsOffsets: number[] = [];
  let vfsLength = 0;
  entries.forEach((entry, i) => {
    vfsOffsets.push(vfsLength);
    const row = [entry.spans.length];
    entry.spans.forEach((span, s) => {
      const off = cftOffsets[i][s];
      row.push(...be32(0), ...be32(span.size), ...be32(off).slice(4 - cftBytes));
    });
    vfs.push(row);
    vfsLength += row.length;
  });
  // The tree of path components.
  const root: Node = { name: '', children: [] };
  entries.forEach((entry, i) => {
    const parts = entry.path.split('/');
    let node = root;
    for (const part of parts.slice(0, -1)) {
      let next = node.children!.find((c) => c.name === part && c.children);
      if (!next) node.children!.push((next = { name: part, children: [] }));
      node = next;
    }
    node.children!.push({ name: parts[parts.length - 1], vfs: vfsOffsets[i] });
  });
  const encode = (node: Node): number[] => {
    // A folder: its name, a separator after it, then its value (top bit, length) and its entries.
    if (node.children) {
      const body = node.children.flatMap(encode);
      return [node.name.length, ...ascii(node.name), 0, 0xff, ...be32(0x80000000 | (4 + body.length)), ...body];
    }
    // A file. A '|' in its name stands for components written as value-less fragments, which imply a separator.
    const parts = node.name.split('|');
    return [...parts.flatMap((part) => [part.length, ...ascii(part)]), 0xff, ...be32(node.vfs!)];
  };
  const body = root.children!.flatMap(encode);
  const pathTable = [0xff, ...be32(0x80000000 | (4 + body.length)), ...body];
  const headerSize = 38;
  const pathAt = headerSize;
  const vfsAt = pathAt + pathTable.length;
  const cftAt = vfsAt + vfsLength;
  const header = [...ascii('TVFS'), 1, headerSize, ekeySize, ekeySize, ...be32(0), ...be32(pathAt), ...be32(pathTable.length), ...be32(vfsAt), ...be32(vfsLength), ...be32(cftAt), ...be32(cft.length), 0, 4];
  return cat(header, pathTable, vfs.flat(), cft);
}

/** Builds the storage: `files` under the "data" mount, plus `loose` files in the root VFS (like D2R's binaries). */
export function buildFixture(files: FixtureFile[], loose: FixtureFile[] = []): Fixture {
  let seed = 1;
  const randomKey = () => {
    const key = new Uint8Array(16);
    for (let i = 0; i < 16; i++) key[i] = (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24;
    return key;
  };
  const data: number[] = [];
  const index: { ekey: Uint8Array; offset: number; size: number }[] = [];
  const encoding: { ckey: Uint8Array; ekey: Uint8Array; size: number }[] = [];
  /**
   * Stores a blob: the 30-byte header (the EKey reversed, the size, flags, checksums), then its BLTE. Its EKey is
   * CASC's: the MD5 of the BLTE's header with its chunk table, or of the whole stream when it has none (HOR-2247).
   */
  const store = (content: Uint8Array, kind: Blte, local = true) => {
    const body = blte(content, kind);
    const headerSize = (body[4] << 24) | (body[5] << 16) | (body[6] << 8) | body[7];
    const ekey = md5(headerSize ? body.subarray(0, headerSize) : body);
    const size = 30 + body.length;
    if (local) {
      index.push({ ekey, offset: data.length, size });
      data.push(...[...ekey].reverse(), ...le32(size), 0, 0, ...le32(0), ...le32(0), ...body);
    }
    encoding.push({ ckey: md5(content), ekey, size: content.length });
    return { ekey, size: content.length, encoded: size };
  };
  const spansOf = (file: FixtureFile) => {
    if (!file.twoSpans) return [store(file.content, file.blte ?? 'zlib', !file.remote)];
    const half = file.content.length >> 1;
    return [store(file.content.subarray(0, half), file.blte ?? 'zlib', !file.remote), store(file.content.subarray(half), 'plain', !file.remote)];
  };
  const sub = tvfs(files.map((file) => ({ path: file.path, spans: spansOf(file) })));
  const subBlob = store(sub, 'zlib');
  const looseEntries = loose.map((file) => ({ path: file.path, spans: spansOf(file) }));
  const root = tvfs([{ path: 'data', spans: [subBlob] }, ...looseEntries]);
  const rootBlob = store(root, 'plain');

  // The encoding table: one 1 KB page of CKey entries, sorted by CKey; written last, so it can't list itself.
  encoding.sort((a, b) => hex(a.ckey).localeCompare(hex(b.ckey)));
  const pages: number[][] = [[]];
  for (const e of encoding) {
    const row = [1, 0, ...be32(e.size), ...e.ckey, ...e.ekey];
    if (pages[pages.length - 1].length + row.length > 1024) pages.push([]);
    pages[pages.length - 1].push(...row);
  }
  const pageIndex = pages.flatMap((p) => [...p.slice(6, 22), ...new Uint8Array(16)]);
  const encodingFile = cat(
    [0x45, 0x4e, 1, 16, 16, 0, 1, 0, 1, ...be32(pages.length), ...be32(0), 0, ...be32(0)],
    pageIndex,
    ...pages.map((p) => cat(p, new Uint8Array(1024 - p.length))),
  );
  const encodingBlob = store(encodingFile, 'zlib');

  const buildConfig = [
    '# Build Configuration',
    '',
    `root = ${hex(randomKey())}`,
    `encoding = ${hex(md5(encodingFile))} ${hex(encodingBlob.ekey)}`,
    `build-name = 1234`,
    `vfs-root = ${hex(md5(root))} ${hex(rootBlob.ekey)}`,
    `vfs-1 = ${hex(md5(root))} ${hex(rootBlob.ekey)}`,
    `vfs-2 = ${hex(md5(sub))} ${hex(subBlob.ekey)}`,
  ].join('\n');
  const buildKey = hex(randomKey());

  // Two index files: bucket 00's entries, and an older bucket 00 version pointing every key at nonsense, which the
  // reader must skip for the newer one.
  const idx = (entries: typeof index, scramble: boolean) => {
    const rows = entries.flatMap((e) => {
      const location = scramble ? e.offset + 7 : e.offset;
      return [...e.ekey.subarray(0, 9), 0, ...be32(location), ...le32(e.size)];
    });
    const header = [...le32(16), ...le32(0), 7, 0, 0, 0, 4, 5, 9, 30, ...new Array(8).fill(0)];
    return cat(header, new Uint8Array(8), le32(rows.length), le32(0), rows);
  };
  const half = Math.ceil(index.length / 2);
  return new Map<string, Uint8Array>([
    [
      '.build.info',
      new TextEncoder().encode(
        `Branch!STRING:0|Active!DEC:1|Build Key!HEX:16|CDN Key!HEX:16|Version!STRING:0\neu|0|${hex(randomKey())}|00|0.0.1\neu|1|${buildKey}|00|3.3.12345\n`,
      ),
    ],
    [`Data/config/${buildKey.slice(0, 2)}/${buildKey.slice(2, 4)}/${buildKey}`, new TextEncoder().encode(buildConfig)],
    ['Data/data/0000000001.idx', idx(index.slice(0, half), true)],
    ['Data/data/0000000002.idx', idx(index.slice(0, half), false)],
    ['Data/data/0100000003.idx', idx(index.slice(half), false)],
    ['Data/data/data.000', new Uint8Array(data)],
  ]);
}

/** A file of Steam's static storage: how its blob is stored, and in which archive group (two decimal digits). */
export interface StaticFixtureFile extends FixtureFile {
  /** Its bytes as they are, with no BLTE: the storage reads them so when the encoded size is the content's. */
  raw?: boolean;
  group?: number;
}

/** The static storage's text ROOT (HOR-9488): its `index` file's lines, and the build config's `root` if not its MD5. */
export interface StaticRoot {
  text: string;
  rootKey?: string;
}

/**
 * Builds Steam's static storage (tools/casc/static.ts): Data/.build.config, and the blobs in Data/NN-XXXXXXXX.data,
 * each where its 16-byte EKey says (byte 9 the group, 10 the part, 11..15 the offset). The root TVFS (vfs-root, a plain
 * zlib stream) mounts the files' TVFS (vfs-1, BLTE) as "data:", beside the `loose` files. A `remote` file's blob is in
 * an archive left out. With a `textRoot`, the root VFS holds it as `index` too, and the build config's `root` is its MD5
 * (HOR-9488: Steam's TVFS drops separators, which a file's path without one stands for, and the text ROOT keeps them).
 */
export function buildStaticFixture(files: StaticFixtureFile[], loose: StaticFixtureFile[] = [], textRoot?: StaticRoot): Fixture {
  if (textRoot) loose = [...loose, { path: 'index', content: new TextEncoder().encode(textRoot.text), raw: true }];
  let seed = 7;
  const archives = new Map<string, number[]>();
  const left = new Set<string>();
  const store = (content: Uint8Array, how: Blte | 'raw' | 'deflate', group: number, local = true) => {
    const body = how === 'raw' ? content : how === 'deflate' ? new Uint8Array(deflateSync(content)) : blte(content, how);
    // A remote blob goes in a part of its own, which isn't written.
    const part = local ? 0x2a : 0x99;
    const name = `Data/${String(group).padStart(2, '0')}-${part.toString(16).padStart(8, '0')}.data`;
    if (!local) left.add(name);
    let bytes = archives.get(name);
    if (!bytes) archives.set(name, (bytes = [...new Uint8Array(group + 3)]));
    const offset = bytes.length;
    bytes.push(...body);
    const ekey = new Uint8Array(16);
    for (let i = 0; i < 9; i++) ekey[i] = (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24;
    ekey[9] = group;
    ekey[10] = part;
    for (let i = 0; i < 5; i++) ekey[15 - i] = Math.floor(offset / 256 ** i) & 255;
    return { ekey, size: content.length, encoded: body.length };
  };
  const spansOf = (file: StaticFixtureFile) => {
    const how = file.raw ? 'raw' : (file.blte ?? 'zlib');
    const group = file.group ?? 0;
    if (!file.twoSpans) return [store(file.content, how, group, !file.remote)];
    const half = file.content.length >> 1;
    return [store(file.content.subarray(0, half), how, group, !file.remote), store(file.content.subarray(half), 'plain', group, !file.remote)];
  };
  const sub = tvfs(files.map((file) => ({ path: file.path, spans: spansOf(file) })), 16);
  const subBlob = store(sub, 'chunks', 1);
  const root = tvfs([{ path: 'data', spans: [subBlob] }, ...loose.map((file) => ({ path: file.path, spans: spansOf(file) }))], 16);
  const rootBlob = store(root, 'deflate', 0);
  const vfs = (name: string, content: Uint8Array, blob: { ekey: Uint8Array; encoded: number }, espec: string) => [
    `${name} = ${hex(md5(content))} ${hex(blob.ekey)}`,
    `${name}-size = ${content.length} ${blob.encoded}`,
    `${name}-espec = ${espec}`,
  ];
  const buildConfig = [
    '# Build Configuration',
    '',
    'build-name = 1234',
    ...(textRoot ? [`root = ${textRoot.rootKey ?? hex(md5(new TextEncoder().encode(textRoot.text)))}`] : []),
    'key-layout-index-bits = 0',
    'key-layout-0 = 8 8 40 1',
    // As a Steam player's of 16 Dec (HOR-9488): vfs-1 the files' directory, vfs-2 the root's again, one blob two names.
    ...vfs('vfs-root', root, rootBlob, 'z'),
    ...vfs('vfs-1', sub, subBlob, 'b:{256K*=z}'),
    ...vfs('vfs-2', root, rootBlob, 'z'),
  ].join('\n');
  return new Map<string, Uint8Array>([
    ['Data/.build.config', new TextEncoder().encode(buildConfig)],
    ...[...archives].filter(([name]) => !left.has(name)).map(([name, bytes]) => [name, new Uint8Array(bytes)] as [string, Uint8Array]),
  ]);
}
