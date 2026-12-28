// Steam's Diablo II: Resurrected (HOR-916): the same TVFS as Battle.net's (tools/casc/storage.ts), kept in CASC's
// static storage. HOR-865 took it for Battle.net's storage without its .build.info; it isn't. This follows a player's
// patch, written against 2026.1018.7 and checked on their own Steam install (every one of its 175,809 files local),
// and CascLib's (github.com/ladislav-zezula/CascLib issue 289, pull 290).
//
// How a name becomes bytes, in Steam's D2R:
//   Data/.build.config, a build config, in place of .build.info and Data/config. It names no indices: there are none.
//   `key-layout-index-bits = 0` and `key-layout-0 = 8 8 40 1`: a blob's location is in its own 16-byte EKey. Byte 9 is
//   its archive's group, byte 10 the part, bytes 11..15 the offset (big-endian) into Data/<group>-<part>.data, the
//   group two decimal digits and the part eight hex ones (Data/10-0000002a.data).
//   No header before a blob: its bytes are BLTE, a plain zlib stream (espec `z`) or, at its content's size, raw.
//   The TVFS directories are the build config's `vfs-root`, `vfs-1`, ...: `<ckey> <ekey>`, with `<name>-size` its
//   content and encoded sizes and `<name>-espec` its encoding. Their EKeys are 16 bytes; a span's encoded size is in
//   the container file table (storage.ts Span). A file whose one span is a directory is mounted as "<name>:".
//   Some of its paths have lost a separator (HOR-9488: `data:data/hd/character/player/warlock/...` may read
//   `data:data/hd/character/playerwarlock/...`), so a file is under a name no one asks for. Beside "data:" the root
//   VFS holds a loose `index`: the classic text ROOT, `name|md5|plugin` a line, its names whole, its CKey (MD5) the
//   build config's `root`. As CascLib does (CascRootFile_TVFS.cpp, LoadRootFileNameMap and GetRootFileName), a file
//   whose name without separators is one ROOT name's takes that name; and any name asked for that isn't there is looked
//   up without its separators too, for a storage whose `index` is missing or another build's.
import { inflateZlib } from './inflate.ts';
import { STATIC_ARCHIVE } from './locate.ts';
import { md5 as md5Ts } from './md5.ts';
import type { ByteSource, FileSource } from './source.ts';
import { decodeBlte, fromHex, lookupName, parseConfig, parseTvfsHeader, toHex, walkTvfs, type Casc, type CascFile, type CascOptions } from './storage.ts';

/** The static storage's build config. */
export const STATIC_CONFIG = 'Data/.build.config';

/** Whether a folder holds a static storage: Data/.build.config and an archive beside it (a player's patch). */
export function isStaticStorage(source: FileSource): boolean {
  return source.open(STATIC_CONFIG) !== null && source.list('Data').some((name) => STATIC_ARCHIVE.test(name));
}

/** An encoded blob of the static storage: its EKey (which holds its location) and both its sizes. */
interface Stored {
  ekey: Uint8Array;
  contentSize: number;
  encodedSize: number;
  espec?: string;
}

/** Directories inside directories, at most: a storage that loops is refused, not followed. */
const MAX_DEPTH = 8;

const beN = (b: Uint8Array, at: number, n: number) => {
  let v = 0;
  for (let i = 0; i < n; i++) v = v * 256 + b[at + i];
  return v;
};
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
/** Blobs are known by their EKey's first 9 bytes, as Battle.net's index knows them. */
const blobKey = (ekey: Uint8Array) => toHex(ekey, 9);

/** A name as Steam's TVFS may spell it (HOR-9488): lowercased, '/' and '\\' dropped, so names apart only by those match. */
export const unseparated = (name: string) => lookupName(name).replace(/\\/g, '');

/**
 * The text ROOT's names (`name|md5|plugin` lines; a line without a name or a '|' is skipped, as CascLib skips it), '\\'
 * separated, by their unseparated names. A name two different names share is null: neither is taken for it.
 */
export function rootNames(root: string): Map<string, string | null> {
  const names = new Map<string, string | null>();
  for (const line of root.split(/[\r\n]+/)) {
    const bar = line.indexOf('|');
    if (bar <= 0) continue;
    const name = line.slice(0, bar).replace(/\//g, '\\');
    const key = unseparated(name);
    const known = names.get(key);
    names.set(key, known === undefined || (known !== null && lookupName(known) === lookupName(name)) ? name : null);
  }
  return names;
}

/** Where a blob is: the archive its EKey names (key-layout `8 8 40 1`), and the offset in it. */
export function staticLocation(ekey: Uint8Array): { archive: string; offset: number } {
  if (ekey.length !== 16) throw new Error('CASC: a static storage EKey is 16 bytes');
  return { archive: `Data/${String(ekey[9]).padStart(2, '0')}-${ekey[10].toString(16).padStart(8, '0')}.data`, offset: beN(ekey, 11, 5) };
}

/** Opens a static storage (isStaticStorage): the install folder holding Data/.build.config and its archives. */
export function openStaticCasc(source: FileSource, options: CascOptions = {}): Casc {
  const inflate = options.inflate ?? inflateZlib;
  const config = source.open(STATIC_CONFIG);
  if (!config) throw new Error(`CASC: ${STATIC_CONFIG} is missing`);
  const buildConfig = parseConfig(text(config.read(0, config.size)));
  if (buildConfig['key-layout-index-bits'] !== '0' || buildConfig['key-layout-0']?.replace(/\s+/g, ' ') !== '8 8 40 1') {
    throw new Error(`CASC: static storage key layout ${buildConfig['key-layout-0'] ?? '(none)'} not supported`);
  }

  const archives = new Map<string, ByteSource | null>();
  const archive = (path: string) => {
    if (!archives.has(path)) archives.set(path, source.open(path));
    return archives.get(path)!;
  };
  const isLocal = (blob: Stored) => {
    const at = staticLocation(blob.ekey);
    const file = archive(at.archive);
    return !!file && at.offset + blob.encodedSize <= file.size;
  };
  const readBlob = (blob: Stored): Uint8Array | null => {
    if (!isLocal(blob)) return null;
    if (!blob.encodedSize && !blob.contentSize) return new Uint8Array(0);
    const at = staticLocation(blob.ekey);
    const raw = archive(at.archive)!.read(at.offset, blob.encodedSize);
    if (raw.length !== blob.encodedSize) throw new Error(`CASC: ${at.archive} truncated`);
    let data: Uint8Array;
    if (blob.espec === 'z') data = inflate(raw, blob.contentSize);
    else if (raw[0] === 0x42 && raw[1] === 0x4c && raw[2] === 0x54 && raw[3] === 0x45) data = decodeBlte(raw, inflate, blob.contentSize);
    else if (blob.encodedSize === blob.contentSize) data = raw;
    else throw new Error(`CASC: unknown encoding for ${toHex(blob.ekey)}`);
    if (data.length !== blob.contentSize) throw new Error(`CASC: ${toHex(blob.ekey)} decoded to ${data.length}, expected ${blob.contentSize}`);
    return data;
  };

  // The TVFS directories, from the build config: vfs-root, and the vfs-N it mounts.
  const blobs = new Map<string, Stored>();
  const directories = new Map<string, Stored>();
  for (const [name, value] of Object.entries(buildConfig)) {
    if (!/^vfs-(root|\d+)$/.test(name)) continue;
    const ekey = value.split(/\s+/)[1] ?? '';
    const sizes = (buildConfig[`${name}-size`] ?? '').split(/\s+/).filter(Boolean).map(Number);
    if (!/^[0-9a-f]{32}$/i.test(ekey) || sizes.length !== 2 || !sizes.every((n) => Number.isSafeInteger(n) && n >= 0)) {
      throw new Error(`CASC: the build config's ${name} is malformed`);
    }
    const blob: Stored = { ekey: fromHex(ekey), contentSize: sizes[0], encodedSize: sizes[1], espec: buildConfig[`${name}-espec`] };
    blobs.set(blobKey(blob.ekey), blob);
    directories.set(blobKey(blob.ekey), blob);
  }
  const root = directories.get((buildConfig['vfs-root']?.split(/\s+/)[1] ?? '').slice(0, 18).toLowerCase());
  if (!root) throw new Error('CASC: the build config has no vfs-root');

  const files = new Map<string, CascFile>();
  const loadTvfs = (directory: Stored, prefix: string, depth: number) => {
    if (depth > MAX_DEPTH) throw new Error('CASC: TVFS directories nested too deep');
    const data = readBlob(directory);
    if (!data) throw new Error(`CASC: TVFS directory ${toHex(directory.ekey)} isn't local`);
    const tvfs = parseTvfsHeader(data);
    if (tvfs.ekeySize !== 16) throw new Error(`CASC: static storage TVFS with ${tvfs.ekeySize}-byte EKeys`);
    walkTvfs(tvfs, prefix, (node) => {
      const first = node.spans[0];
      if (!first) return;
      // One span whose EKey is a VFS of the build config is a sub-directory: mount it as "<name>:".
      const sub = node.spans.length === 1 ? directories.get(blobKey(first.ekey)) : undefined;
      if (sub) {
        loadTvfs(sub, `${node.path}:`, depth + 1);
        return;
      }
      for (const span of node.spans) blobs.set(blobKey(span.ekey), span);
      const name = node.path.replace(/\//g, '\\');
      const size = node.spans.reduce((sum, span) => sum + span.contentSize, 0);
      files.set(lookupName(name), { name, size, spans: node.spans, local: node.spans.every(isLocal) });
    });
  };
  loadTvfs(root, '', 0);

  // The names Steam's TVFS lost a separator of (HOR-9488), from the text ROOT beside "data:" when its MD5 is the build
  // config's `root` (CascLib's check). A file keeps its name unless the ROOT spells it with other separators, and
  // never takes the name of another file there.
  const md5 = options.md5 ?? md5Ts;
  const textRoot = files.get('index');
  const rootKey = (buildConfig.root ?? '').split(/\s+/)[0].toLowerCase();
  const rootBytes = textRoot?.local && rootKey ? readFile(textRoot) : null;
  const names = rootBytes && toHex(md5(rootBytes)) === rootKey ? rootNames(text(rootBytes)) : null;
  if (names) {
    for (const [key, file] of [...files]) {
      const name = names.get(unseparated(file.name));
      if (!name || lookupName(name) === key || files.has(lookupName(name))) continue;
      files.delete(key);
      files.set(lookupName(name), { ...file, name });
    }
  }
  // And every file by its unseparated name, for a name still not found as asked (no `index`, or not this build's): one
  // two files share, or two of the ROOT's names, finds neither.
  const loose = new Map<string, CascFile | null>();
  for (const file of files.values()) {
    const key = unseparated(file.name);
    loose.set(key, loose.has(key) || names?.get(key) === null ? null : file);
  }
  const find = (name: string): CascFile | undefined => files.get(lookupName(name)) ?? loose.get(unseparated(name)) ?? undefined;

  const read = (name: string): Uint8Array | null => {
    const file = find(name);
    return file ? readFile(file) : null;
  };
  function readFile(file: CascFile): Uint8Array | null {
    if (!file.local) return null;
    if (file.spans.length === 1) return readBlob(file.spans[0]);
    const out = new Uint8Array(file.size);
    let pos = 0;
    for (const span of file.spans) {
      const part = readBlob(span);
      if (!part) return null;
      out.set(part, pos);
      pos += part.length;
    }
    return out;
  }

  return {
    buildInfo: {},
    buildConfig,
    version: buildConfig['build-name'] ?? '',
    files: () => files.values(),
    file: find,
    has: (name) => find(name)?.local ?? false,
    read,
    readEKey(ekey) {
      const blob = blobs.get(blobKey(ekey));
      return blob ? readBlob(blob) : null;
    },
    encoding() {
      throw new Error('CASC: a static storage has no encoding table to read');
    },
    indexCount: blobs.size,
    close: () => source.close(),
  };
}
