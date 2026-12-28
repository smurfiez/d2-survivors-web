/**
 * A replay kit as one file (players' apps replaying other builds' runs, online/src/playerKits.ts): the kit's folder
 * (kit.ts makeKit) packed into one gzipped JSON of its files, which kitPut.ts puts in the server's RUNS bucket as
 * `kits/<build>.json.gz`, and the desktop app (desktop/replayKits.ts) fetches, checks against the SHA-256 its lease
 * named, and unpacks into a folder of its own. Node's own modules alone, as the app bundles it.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

export const KIT_FORMAT = 'd2s-replay-kit/1';

/** A packed kit: its build and commit (its kit.json's) and every file, path to base64. */
export interface PackedKit {
  format: typeof KIT_FORMAT;
  build: string;
  commit: string;
  files: Record<string, string>;
}

/** The most a kit's files may be unpacked to, all told: a kit is about 11 MB. */
export const KIT_UNPACKED_MOST = 256 * 1024 * 1024;

/** The SHA-256 of a packed kit's bytes, hex: what its manifest names and the app checks. */
export const kitSha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** Every file under `dir`, relative, with forward slashes, in order. */
function filesIn(dir: string, base = dir): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => {
      const full = join(dir, e.name);
      if (e.isDirectory()) return filesIn(full, base);
      if (!e.isFile()) throw new Error(`${full} is neither a file nor a folder: a kit holds no links`);
      return [relative(base, full).split('\\').join('/')];
    })
    .sort();
}

/** The kit in `dir` packed (the same folder packs to the same bytes). */
export function packKit(dir: string): Uint8Array {
  const kit = JSON.parse(readFileSync(join(dir, 'kit.json'), 'utf8')) as { build: string; commit?: string };
  const files: Record<string, string> = {};
  for (const path of filesIn(dir)) files[path] = readFileSync(join(dir, path)).toString('base64');
  const packed: PackedKit = { format: KIT_FORMAT, build: kit.build, commit: kit.commit ?? 'unknown', files };
  return gzipSync(JSON.stringify(packed), { level: 9 });
}

/** Whether `path` is a plain relative path inside its folder: no `..`, no root, no drive, no backslash, no empty part. */
export function safeKitPath(path: string): boolean {
  if (!path || path.length > 200 || path.startsWith('/') || path.includes('\\') || /^[A-Za-z]:/.test(path)) return false;
  return path.split('/').every((part) => part !== '' && part !== '.' && part !== '..' && !/[\0:*?"<>|]/.test(part));
}

/** A packed kit read and checked: its format, its build, every path a plain one inside its folder, its kit.json there. */
export function readKit(bytes: Uint8Array): PackedKit {
  const kit = JSON.parse(gunzipSync(bytes, { maxOutputLength: KIT_UNPACKED_MOST * 2 }).toString('utf8')) as PackedKit;
  if (kit.format !== KIT_FORMAT || typeof kit.build !== 'string' || !/^(\d{8}\.\d{1,4}|dev)$/.test(kit.build) || !kit.files || typeof kit.files !== 'object') throw new Error('not a replay kit');
  for (const path of Object.keys(kit.files)) if (!safeKitPath(path)) throw new Error(`a kit's path leaves its folder: ${JSON.stringify(path)}`);
  for (const needed of ['kit.json', 'modules.json.gz', 'tools/replay/worker.cjs']) if (typeof kit.files[needed] !== 'string') throw new Error('the kit lacks its worker, its modules or its kit.json');
  const named = JSON.parse(Buffer.from(kit.files['kit.json'], 'base64').toString('utf8')) as { build?: string };
  if (named.build !== kit.build) throw new Error(`the kit says build ${kit.build}, its kit.json ${named.build}`);
  return kit;
}

/** A packed kit's files written into `dir` (a new, empty folder of the caller's): regular files alone, nothing linked. */
export function unpackKit(kit: PackedKit, dir: string) {
  let total = 0;
  for (const [path, b64] of Object.entries(kit.files)) {
    const bytes = Buffer.from(b64, 'base64');
    total += bytes.length;
    if (total > KIT_UNPACKED_MOST) throw new Error('the kit unpacks past its most');
    const full = join(dir, ...path.split('/'));
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, bytes, { flag: 'wx' });
  }
}
