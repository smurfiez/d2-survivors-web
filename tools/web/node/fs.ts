// node:fs for the extraction's browser workers (HOR-491): what the extractors (tools/extract-*.ts) write goes to a
// sink, the import worker, which stores it in the Origin Private File System (tools/web/storage.ts). What they read
// back comes from what this worker knows without asking: the files it has written, the stored files' index it was
// given (paths and sizes), and the manifests (.json) among them, kept whole. The extractors only ever read back
// manifests (lib.ts readManifest), sizes (extract-audio.ts) and a folder's listing (extract-monsters.ts).
//
// Synchronous like Node's: a write is handed over and the extractor goes on; the sink takes the bytes.

/** Where the written files go. */
export interface FsSink {
  write(path: string, bytes: Uint8Array): void;
  /** Removes `path`, a file or a folder with everything under it. */
  remove(path: string): void;
}

const sizes = new Map<string, number>();
const texts = new Map<string, Uint8Array>();
let sink: FsSink | null = null;

const clean = (path: string) => `/${path.split('/').filter((part) => part && part !== '.').join('/')}`;
const fileNotFound = (path: string) => Object.assign(new Error(`ENOENT: no such file or directory, '${path}'`), { code: 'ENOENT' });

/**
 * Sets where writes go, and what's stored already: each file's size by its path (as the extractors name it, under
 * their `out`), and the contents of the manifests they may read.
 */
export function useFs(next: FsSink | null, stored: Iterable<[string, number]> = [], manifests: Iterable<[string, Uint8Array]> = []) {
  sink = next;
  sizes.clear();
  texts.clear();
  for (const [path, size] of stored) sizes.set(clean(path), size);
  for (const [path, bytes] of manifests) addManifest(path, bytes);
}

/** A manifest another worker wrote, to read back as if this one had. */
export function addManifest(path: string, bytes: Uint8Array) {
  const at = clean(path);
  texts.set(at, bytes);
  sizes.set(at, bytes.length);
}

export function writeFileSync(path: string, data: string | Uint8Array) {
  const at = clean(path);
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data.slice();
  sizes.set(at, bytes.length);
  // A copy of its own: the sink may take the bytes (a worker transfers them).
  if (at.endsWith('.json')) texts.set(at, bytes.slice());
  if (!sink) throw new Error('No storage to write to');
  sink.write(at, bytes);
}

export function readFileSync(path: string, encoding?: string | { encoding?: string }) {
  const bytes = texts.get(clean(path));
  if (!bytes) throw fileNotFound(path);
  const enc = typeof encoding === 'string' ? encoding : encoding?.encoding;
  return enc ? new TextDecoder().decode(bytes) : bytes.slice();
}

/** Under `dir`, the names directly in it (files and folders). */
function children(dir: string) {
  const prefix = dir === '/' ? '/' : `${dir}/`;
  const names = new Set<string>();
  for (const path of sizes.keys()) if (path.startsWith(prefix)) names.add(path.slice(prefix.length).split('/')[0]);
  return names;
}

export function existsSync(path: string) {
  const at = clean(path);
  return sizes.has(at) || children(at).size > 0;
}

export function statSync(path: string) {
  const at = clean(path);
  const size = sizes.get(at);
  const dir = size === undefined && children(at).size > 0;
  if (size === undefined && !dir) throw fileNotFound(path);
  return { size: size ?? 0, mtimeMs: 0, isFile: () => !dir, isDirectory: () => dir };
}

export function readdirSync(path: string) {
  return [...children(clean(path))].sort();
}

/** Folders come with the files written into them. */
export function mkdirSync() {}

export function rmSync(path: string) {
  const at = clean(path);
  for (const map of [sizes, texts]) for (const key of [...map.keys()]) if (key === at || key.startsWith(`${at}/`)) map.delete(key);
  sink?.remove(at);
}

export function copyFileSync(from: string) {
  throw new Error(`Copying files isn't done in the browser (${from})`);
}

/**
 * Reading the install's own folder by descriptor (tools/casc/node.ts, Node's D2R reader): the browser reads the
 * picked files through tools/casc/source.ts instead, so these are never reached there.
 */
const noFolder = () => {
  throw new Error('The browser reads the picked files, not a folder on disk');
};
export const openSync = noFolder;
export const readSync = noFolder;
export const fstatSync = noFolder;
export const closeSync = noFolder;

export default { writeFileSync, readFileSync, existsSync, statSync, readdirSync, mkdirSync, rmSync, copyFileSync };
