// Other builds' replay kits in the desktop app (desktop/replayKits.ts, tools/replay/kitPack.ts): a lease for a run of
// another build names its kit, which the app fetches, checks against the lease's SHA-256 and size, unpacks into a folder
// of its own and keeps, the last few used alone. Nothing it unpacks leaves that folder, nothing is run that wasn't
// checked, and its removals never go through a link (HOR-8447's review: a junction took the player's extraction).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

// replayKits.ts and kitPack.ts by names the type-check doesn't follow (their Node file system calls are typed past
// vite-node.d.ts's).
type LeaseKit = { build: string; sha256: string; bytes: number };
type PackedKit = { format: string; build: string; commit: string; files: Record<string, string> };
type KitCache = { kitFor(kit: LeaseKit): Promise<string> };
const { kitCache, kitFolder, KITS_KEPT, readLeaseKit, removeKit } = (await import('../desktop/replayKits.ts' as string)) as {
  kitCache(o: { dir: string; fetchKit: (build: string) => Promise<Uint8Array | null>; inUse?: () => Set<string> }): KitCache;
  kitFolder(kit: LeaseKit): string;
  KITS_KEPT: number;
  readLeaseKit(kit: unknown): LeaseKit | null;
  removeKit(dir: string): boolean;
};
const { KIT_FORMAT, kitSha, packKit, readKit, safeKitPath, unpackKit } = (await import('../tools/replay/kitPack.ts' as string)) as {
  KIT_FORMAT: string;
  kitSha(bytes: Uint8Array): string;
  packKit(dir: string): Uint8Array;
  readKit(bytes: Uint8Array): PackedKit;
  safeKitPath(path: string): boolean;
  unpackKit(kit: PackedKit, dir: string): void;
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'd2s-kits-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/**
 * A small kit folder of `build`, as kit.ts makes one (its kit.json, modules, worker and public files); `extra` goes in its
 * modules alone, never its folder's name (HOR-8578: Windows forbids its `"` in a name).
 */
function kitDir(build: string, extra = ''): string {
  const at = join(dir, `src-${build}${extra ? '-other' : ''}`);
  mkdirSync(join(at, 'tools', 'replay'), { recursive: true });
  mkdirSync(join(at, 'public'), { recursive: true });
  writeFileSync(join(at, 'kit.json'), JSON.stringify({ build, commit: 'c5eee10c6', modules: 1, hooked: true }));
  writeFileSync(join(at, 'modules.json.gz'), gzipSync(`{"v":1,"build":"${build}"${extra}}`));
  writeFileSync(join(at, 'tools', 'replay', 'worker.cjs'), "'use strict';\n");
  writeFileSync(join(at, 'tools', 'replay', 'worker.mjs'), 'export {};\n');
  writeFileSync(join(at, 'public', 'site.json'), '{}');
  return at;
}

/** A kit packed, and what a lease names of it. */
function packed(build: string, extra = ''): { bytes: Uint8Array; kit: LeaseKit } {
  const bytes = packKit(kitDir(build, extra));
  return { bytes, kit: { build, sha256: kitSha(bytes), bytes: bytes.length } };
}

describe('a packed kit (tools/replay/kitPack.ts)', () => {
  test('packs every file and unpacks the same; the same folder packs to the same bytes', () => {
    const src = kitDir('20261120.1');
    const bytes = packKit(src);
    expect(kitSha(packKit(src))).toBe(kitSha(bytes));
    const kit = readKit(bytes);
    expect(kit).toMatchObject({ format: KIT_FORMAT, build: '20261120.1', commit: 'c5eee10c6' });
    expect(Object.keys(kit.files)).toEqual(['kit.json', 'modules.json.gz', 'public/site.json', 'tools/replay/worker.cjs', 'tools/replay/worker.mjs']);
    const out = join(dir, 'out');
    mkdirSync(out, { recursive: true });
    unpackKit(kit, out);
    for (const f of Object.keys(kit.files)) expect(readFileSync(join(out, f))).toEqual(readFileSync(join(src, f)));
    // Into a folder already holding its files: refused, nothing overwritten.
    expect(() => unpackKit(kit, out)).toThrow();
  });

  test('a path that leaves its folder, or a kit without its worker, is no kit', () => {
    for (const bad of ['../x', '/etc/x', 'C:/x', 'a\\b', 'a//b', './a', 'a/../b', '', 'a/b:c']) expect(safeKitPath(bad), bad).toBe(false);
    expect(safeKitPath('tools/replay/worker.cjs')).toBe(true);
    const good = readKit(packKit(kitDir('20261120.1')));
    const repack = (files: Record<string, string>, build = good.build) => gzipSync(JSON.stringify({ ...good, build, files }));
    expect(() => readKit(repack({ ...good.files, '../../evil.js': 'eA==' }))).toThrow(/leaves its folder/);
    const { 'tools/replay/worker.cjs': _w, ...noWorker } = good.files;
    expect(() => readKit(repack(noWorker))).toThrow(/lacks/);
    expect(() => readKit(repack(good.files, '20261122.1'))).toThrow(/kit.json/);
    expect(() => readKit(gzipSync('{"format":"d2s-replay-bundle/1"}'))).toThrow(/not a replay kit/);
  });

  test('a kit folder holding a link is never packed', () => {
    const src = kitDir('20261120.1');
    // A junction on Windows, as HOR-8447's hazard was there: a plain link needs admin or Developer Mode (HOR-8578).
    symlinkSync(dir, join(src, 'public', 'd2'), process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => packKit(src)).toThrow(/no links/);
  });
});

describe("the app's other builds' kits (desktop/replayKits.ts)", () => {
  test("a lease's kit reads as a build, a SHA-256 and a size within reason", () => {
    const sha = 'a'.repeat(64);
    expect(readLeaseKit({ build: '20261120.1', sha256: sha, bytes: 9e6 })).toEqual({ build: '20261120.1', sha256: sha, bytes: 9e6 });
    for (const bad of [null, {}, { build: '../x', sha256: sha, bytes: 1 }, { build: '20261120.1', sha256: 'zz', bytes: 1 }, { build: '20261120.1', sha256: sha, bytes: 1e9 }]) expect(readLeaseKit(bad)).toBeNull();
  });

  test('fetched once, checked, unpacked into its own folder and kept; the next lease of its build fetches nothing', async () => {
    const { bytes, kit } = packed('20261120.1');
    const fetched: string[] = [];
    const cache = kitCache({ dir: join(dir, 'kits'), fetchKit: async (b) => (fetched.push(b), bytes) });
    // Two leases at once wait on one fetch.
    const [a, b] = await Promise.all([cache.kitFor(kit), cache.kitFor(kit)]);
    expect(a).toBe(join(dir, 'kits', kitFolder(kit)));
    expect(b).toBe(a);
    expect(fetched).toEqual(['20261120.1']);
    expect(readFileSync(join(a, 'tools', 'replay', 'worker.cjs'), 'utf8')).toBe("'use strict';\n");
    expect(await cache.kitFor(kit)).toBe(a);
    expect(fetched).toHaveLength(1);
  });

  test("bytes that aren't the lease's kit are never unpacked: the lease is given up", async () => {
    const { kit } = packed('20261120.1');
    const other = packed('20261120.1', ',"x":1');
    for (const answer of [other.bytes, null, new Uint8Array(kit.bytes)]) {
      const cache = kitCache({ dir: join(dir, 'kits'), fetchKit: async () => answer });
      await expect(cache.kitFor(kit)).rejects.toThrow();
    }
    expect(existsSync(join(dir, 'kits')) ? readdirSync(join(dir, 'kits')).filter((n) => !n.startsWith('.partial')) : []).toEqual([]);
  });

  test('the last few used are kept, the rest removed; one being played never', async () => {
    const kits = ['20261118.1', '20261120.1', '20261122.1', '20261124.1'].map((b) => packed(b));
    const byBuild = new Map(kits.map((k) => [k.kit.build, k.bytes]));
    const busy = new Set<string>();
    const cache = kitCache({ dir: join(dir, 'kits'), fetchKit: async (b) => byBuild.get(b)!, inUse: () => busy });
    busy.add(await cache.kitFor(kits[0].kit));
    // Each used a few ms after the one before: the cache orders kits by their mark's time, and two marks set in the same
    // millisecond tie (a real app uses its kits minutes apart), which left the order, and so the test, to chance.
    for (const k of kits.slice(1)) {
      await new Promise((r) => setTimeout(r, 5));
      await cache.kitFor(k.kit);
    }
    // The one in play stays beside the KITS_KEPT used last.
    expect(readdirSync(join(dir, 'kits')).sort()).toEqual([kits[0], ...kits.slice(-KITS_KEPT)].map((k) => kitFolder(k.kit)).sort());
  });

  test("a folder holding a link is never removed, and the link's target is left whole", () => {
    const target = join(dir, 'Diablo II', 'd2');
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, 'units.json'), '{"kept":true}');
    const kit = join(dir, 'kits', '20261120.1-0123456789abcdef');
    mkdirSync(join(kit, 'public'), { recursive: true });
    writeFileSync(join(kit, 'kit.json'), '{}');
    symlinkSync(target, join(kit, 'public', 'd2'), 'junction');
    expect(removeKit(kit)).toBe(false);
    expect(readFileSync(join(target, 'units.json'), 'utf8')).toBe('{"kept":true}');
    expect(existsSync(join(kit, 'kit.json'))).toBe(true);
    // A folder of regular files alone goes whole.
    rmSync(join(kit, 'public', 'd2'));
    expect(removeKit(kit)).toBe(true);
    expect(existsSync(kit)).toBe(false);
  });
});
