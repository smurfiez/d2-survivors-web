// Diablo II: Resurrected from Steam (HOR-865, HOR-916). Steam keeps D2R in CASC's static storage: Data/.build.config
// in place of .build.info, no indices, and the blobs in Data/NN-XXXXXXXX.data where their 16-byte EKeys say
// (tools/casc/static.ts, after a player's patch). HOR-865 took it for Battle.net's storage without its .build.info,
// and the folder still wouldn't do. The install is found below a picked Steam library or steamapps/common
// (tools/casc/locate.ts). Hand-made storage (cascFixture.ts), no game files.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { cascName, isD2RFolder, openD2RArchives, openD2RCasc } from '../tools/casc/archives.ts';
import { installRoot, underRoot } from '../tools/casc/locate.ts';
import { findInstallDir, nodeFileSource, openCascFolder } from '../tools/casc/node.ts';
import { filesFromDirectoryHandle, type DirectoryHandleLike, type FileHandleLike, type FileSource } from '../tools/casc/source.ts';
import { isStaticStorage, openStaticCasc, staticLocation } from '../tools/casc/static.ts';
import { detectInstall, installReads } from '../tools/install-check.ts';
import { WARLOCK_SKELETON } from '../tools/warlock/build.ts';
import { buildFixture, buildStaticFixture, type Fixture, type StaticRoot } from './cascFixture.ts';

const sample = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed * 17) & 255);
const md5 = (data: Uint8Array | null) => createHash('md5').update(data ?? new Uint8Array(0)).digest('hex');

const PALETTE = sample(768, 1);
const DC6 = sample(2000, 2);
const RAW = sample(300, 3);
const LATER = sample(900, 4);
const SPLIT = sample(1500, 5);
const REMOTE = sample(100, 6);
const EXE = sample(64, 7);
const steam = buildStaticFixture(
  [
    { path: 'data/global/palette/act1/pal.dat', content: PALETTE, blte: 'zlib' },
    { path: 'data/global/items/invfoo.dc6', content: DC6, blte: 'chunks' },
    { path: 'data/global/ui/raw.bin', content: RAW, raw: true },
    { path: 'data/global/tiles/act1/later.dt1', content: LATER, blte: 'plain', group: 12 },
    { path: 'data/global/sfx/split.flac', content: SPLIT, twoSpans: true },
    { path: 'locales/audio/kokr/data/local/sfx/remote.flac', content: REMOTE, remote: true },
  ],
  [{ path: 'D2R.exe', content: EXE, raw: true }],
);
/** Battle.net's, as before HOR-865: .build.info, Data/config, Data/data's indices and data.000. */
const battleNet = buildFixture([{ path: 'data/global/palette/act1/pal.dat', content: PALETTE }]);

function memorySource(files: Fixture): FileSource {
  const lower = new Map([...files].map(([path, data]) => [path.toLowerCase(), data]));
  return {
    open(path) {
      const data = lower.get(path.toLowerCase());
      return data ? { size: data.length, read: (offset, length) => data.slice(offset, offset + length) } : null;
    },
    list: (dir) => {
      const prefix = dir ? `${dir.toLowerCase()}/` : '';
      const names = new Set<string>();
      for (const path of files.keys()) if (path.toLowerCase().startsWith(prefix)) names.add(path.slice(prefix.length).split('/')[0]);
      return [...names];
    },
    close() {},
  };
}

describe("Steam's static storage", () => {
  test('is laid out as Steam keeps it: a build config and NN-XXXXXXXX.data archives, no .build.info nor indices', () => {
    const paths = [...steam.keys()].sort();
    expect(paths).toEqual(['Data/.build.config', 'Data/00-0000002a.data', 'Data/01-0000002a.data', 'Data/12-0000002a.data']);
    // The location is in the EKey: group (decimal), part (hex), offset.
    const ekey = Uint8Array.from([...new Uint8Array(9), 12, 0x2a, 0, 0, 0, 1, 2]);
    expect(staticLocation(ekey)).toEqual({ archive: 'Data/12-0000002a.data', offset: 258 });
  });

  test('is a D2R folder; Battle.net\'s still is, and neither half of the static storage alone is', () => {
    expect(isStaticStorage(memorySource(steam))).toBe(true);
    expect(isD2RFolder(memorySource(steam))).toBe(true);
    expect(isStaticStorage(memorySource(battleNet))).toBe(false);
    expect(isD2RFolder(memorySource(battleNet))).toBe(true);
    const configOnly: Fixture = new Map([...steam].filter(([path]) => !path.endsWith('.data')));
    const archivesOnly: Fixture = new Map([...steam].filter(([path]) => path.endsWith('.data')));
    expect(isD2RFolder(memorySource(configOnly))).toBe(false);
    expect(isD2RFolder(memorySource(archivesOnly))).toBe(false);
    expect(isD2RFolder(memorySource(new Map([['Data/readme.txt', new Uint8Array(1)]])))).toBe(false);
  });

  test('reads every file: BLTE (zlib, chunked, plain), raw, two spans, a later group; the directories zlib and BLTE', () => {
    const casc = openD2RCasc(memorySource(steam));
    expect(casc.version).toBe('1234');
    const read = (name: string) => md5(casc.read(name));
    expect(read('data:data\\global\\palette\\act1\\pal.dat')).toBe(md5(PALETTE));
    expect(read('data:data/global/items/INVFOO.dc6')).toBe(md5(DC6));
    expect(read('data:data\\global\\ui\\raw.bin')).toBe(md5(RAW));
    expect(read('data:data\\global\\tiles\\act1\\later.dt1')).toBe(md5(LATER));
    expect(casc.file('data:data\\global\\tiles\\act1\\later.dt1')!.spans[0].ekey[9]).toBe(12);
    expect(read('data:data\\global\\sfx\\split.flac')).toBe(md5(SPLIT));
    expect(read('d2r.exe')).toBe(md5(EXE));
    // A locale that isn't downloaded is named but not local.
    expect(casc.file('data:locales\\audio\\kokr\\data\\local\\sfx\\remote.flac')?.local).toBe(false);
    expect(casc.has('data:locales\\audio\\kokr\\data\\local\\sfx\\remote.flac')).toBe(false);
    expect(casc.read('data:locales\\audio\\kokr\\data\\local\\sfx\\remote.flac')).toBeNull();
    expect(casc.read('data:no-such-file')).toBeNull();
    expect([...casc.files()]).toHaveLength(7);
    casc.close();
  });

  // As tools/open-install.ts (the website's lanes) and tools/install.ts (Node) open a folder isD2RFolder takes: they
  // load StormLib, so they aren't imported here (casc.test.ts).
  test('through the archive layer, by 1.14 paths, as the extraction reads it', () => {
    const archives = openD2RArchives(memorySource(steam));
    expect(md5(archives.read('data\\global\\palette\\ACT1\\pal.dat'))).toBe(md5(PALETTE));
    expect(archives.has('data\\global\\items\\invfoo.dc6')).toBe(true);
    expect(md5(archives.read('data\\global\\tiles\\act1\\later.dt1'))).toBe(md5(LATER));
    expect(archives.read('data\\global\\items\\missing.dc6')).toBeNull();
    archives.close();
  });

  test("opens with a .build.info and Battle.net's storage left beside it, in a lowercase data/ (HOR-2600)", () => {
    // Steam's install as players had it: 3.1.2's .build.info, config and indices left over from before the static
    // storage, all under data/ as Steam on Linux and Proton spell it. The static storage is the one read.
    const leftover = [...battleNet].map(([path, bytes]): [string, Uint8Array] => [path.replace(/^Data\//, 'data/'), bytes]);
    const both: Fixture = new Map([...leftover, ...[...steam].map(([path, bytes]): [string, Uint8Array] => [path.replace(/^Data\//, 'data/'), bytes])]);
    expect([...both.keys()]).toContain('.build.info');
    expect([...both.keys()].filter((path) => path.startsWith('Data/'))).toEqual([]);
    expect(isStaticStorage(memorySource(both))).toBe(true);
    const casc = openD2RCasc(memorySource(both));
    expect(casc.version).toBe('1234');
    expect(md5(casc.read('data:data\\global\\tiles\\act1\\later.dt1'))).toBe(md5(LATER));
    casc.close();
  });

  test('refuses a key layout it doesn\'t know rather than reading the wrong bytes', () => {
    const config = new TextDecoder().decode(steam.get('Data/.build.config')).replace('key-layout-0 = 8 8 40 1', 'key-layout-0 = 8 8 32 1');
    const changed: Fixture = new Map([...steam, ['Data/.build.config', new TextEncoder().encode(config)]]);
    expect(() => openStaticCasc(memorySource(changed))).toThrow(/key layout/);
  });

  test("Battle.net's storage still opens as it did", () => {
    const casc = openD2RCasc(memorySource(battleNet));
    expect(casc.version).toBe('3.3.12345');
    expect(casc.indexCount).toBeGreaterThan(0);
    expect(md5(casc.read(cascName('data\\global\\palette\\act1\\pal.dat')))).toBe(md5(PALETTE));
    casc.close();
  });

  test("the setup's checks: what's read, and that it's D2R", () => {
    const paths = [...steam.keys()];
    expect(paths.every(installReads)).toBe(true);
    expect(installReads('Data/indices/foo.index')).toBe(false);
    expect(installReads('Data/1-0000002a.data')).toBe(false);
    expect(detectInstall(paths)).toMatchObject({ kind: 'd2r', ok: true, problem: null });
    expect(detectInstall(paths.filter((path) => path.endsWith('.data')))).toMatchObject({ kind: null, ok: false });
    expect(detectInstall([...battleNet.keys()])).toMatchObject({ kind: 'd2r', ok: true });
  });

  test("the website's folder walk keeps the build config and the archives, and nothing else of Data", async () => {
    const file = (name: string): FileHandleLike => ({ kind: 'file', name, getFile: async () => new File([], name) });
    const dir = (name: string, entries: (DirectoryHandleLike | FileHandleLike)[]): DirectoryHandleLike => ({
      kind: 'directory',
      name,
      async *values() {
        yield* entries;
      },
    });
    const game = dir('Diablo II Resurrected', [file('D2R.exe'), dir('Data', [file('.build.config'), file('00-0000002a.data'), file('12-0000002a.data'), file('shmem'), dir('indices', [file('x.index')])])]);
    expect((await filesFromDirectoryHandle(game)).map(([path]) => path).sort()).toEqual(['Data/.build.config', 'Data/00-0000002a.data', 'Data/12-0000002a.data']);
  });
});

// HOR-9488: Steam's TVFS loses a separator in some paths (CascLib issue 289, pull 290), the Warlock's among them, and
// every Steam player extracted without him. The text ROOT beside "data:" (`index`) keeps them.
describe("Steam's paths without a separator", () => {
  const SKELETON = sample(400, 8);
  const OTHER = sample(50, 9);
  /** The Warlock's skeleton, its '/' between player and warlock dropped, as Steam's TVFS may write it. */
  const glued = (textRoot?: StaticRoot) =>
    buildStaticFixture(
      [
        { path: 'data/global/palette/act1/pal.dat', content: PALETTE },
        { path: 'data/hd/character/playerwarlock/skeleton/warlock.skeleton', content: SKELETON, blte: 'plain' },
      ],
      [],
      textRoot,
    );
  const line = (name: string, data: Uint8Array) => `${name}|${md5(data)}|0`;
  const ROOT = [line('data:data/global/palette/act1/pal.dat', PALETTE), line('data:data/hd/character/player/warlock/skeleton/warlock.skeleton', SKELETON), ''].join('\r\n');

  test('the text ROOT gives the file its name, and the extraction finds the Warlock', () => {
    const storage = glued({ text: ROOT });
    expect([...storage.keys()].length).toBeGreaterThan(0);
    const casc = openStaticCasc(memorySource(storage));
    expect([...casc.files()].map((file) => file.name)).toContain('data:data\\hd\\character\\player\\warlock\\skeleton\\warlock.skeleton');
    expect([...casc.files()].map((file) => file.name)).not.toContain('data:data\\hd\\character\\playerwarlock\\skeleton\\warlock.skeleton');
    casc.close();
    const archives = openD2RArchives(memorySource(storage));
    expect(md5(archives.raw!(WARLOCK_SKELETON))).toBe(md5(SKELETON));
    expect(md5(archives.read('data\\global\\palette\\act1\\pal.dat'))).toBe(md5(PALETTE));
    archives.close();
  });

  test('with no text ROOT, or one not the build config\'s, a name is found without its separators', () => {
    for (const storage of [glued(), glued({ text: ROOT, rootKey: '0'.repeat(32) })]) {
      const casc = openStaticCasc(memorySource(storage));
      // The ROOT isn't taken: the file keeps the name the TVFS gives it, and is found by its own.
      expect([...casc.files()].map((file) => file.name)).toContain('data:data\\hd\\character\\playerwarlock\\skeleton\\warlock.skeleton');
      expect(md5(casc.read(WARLOCK_SKELETON))).toBe(md5(SKELETON));
      expect(casc.has(WARLOCK_SKELETON)).toBe(true);
      expect(casc.read('data:data/hd/character/player/warlock/skeleton/missing.skeleton')).toBeNull();
      casc.close();
      expect(md5(openD2RArchives(memorySource(storage)).raw!(WARLOCK_SKELETON))).toBe(md5(SKELETON));
    }
  });

  test('a name without separators that two names share finds neither', () => {
    // Two files of the TVFS that read the same without separators: neither is found by a third spelling.
    const twins = buildStaticFixture([
      { path: 'data/global/ab/c.bin', content: OTHER },
      { path: 'data/global/a/bc.bin', content: SKELETON },
    ]);
    const casc = openStaticCasc(memorySource(twins));
    expect(md5(casc.read('data:data/global/ab/c.bin'))).toBe(md5(OTHER));
    expect(md5(casc.read('data:data/global/a/bc.bin'))).toBe(md5(SKELETON));
    expect(casc.read('data:data/global/abc.bin')).toBeNull();
    casc.close();
    // Two names of the text ROOT that read the same: the glued file takes neither, and is found by neither.
    const ambiguous = [line('data:data/hd/character/player/warlock/skeleton/warlock.skeleton', SKELETON), line('data:data/hd/character/playerwar/lock/skeleton/warlock.skeleton', OTHER)].join('\n');
    const steamCasc = openStaticCasc(memorySource(glued({ text: ambiguous })));
    expect([...steamCasc.files()].map((file) => file.name)).toContain('data:data\\hd\\character\\playerwarlock\\skeleton\\warlock.skeleton');
    expect(steamCasc.read(WARLOCK_SKELETON)).toBeNull();
    expect(steamCasc.read('data:data/hd/character/playerwar/lock/skeleton/warlock.skeleton')).toBeNull();
    steamCasc.close();
  });

  test("a Steam player's build config: no build-name, vfs-2 the root's blob again, `root` the text ROOT's CKey", () => {
    const storage = glued({ text: ROOT });
    const config = new TextDecoder().decode(storage.get('Data/.build.config'));
    expect(config).toMatch(/^root = [0-9a-f]{32}$/m);
    const vfs = (name: string) => new RegExp(`^${name} = (.*)$`, 'm').exec(config)?.[1];
    expect(vfs('vfs-2')).toBe(vfs('vfs-root'));
    expect(vfs('vfs-1')).not.toBe(vfs('vfs-root'));
    const real: Fixture = new Map([...storage, ['Data/.build.config', new TextEncoder().encode(config.replace(/^build-name = .*\n/m, ''))]]);
    const casc = openStaticCasc(memorySource(real));
    expect(casc.version).toBe('');
    expect(md5(casc.read(WARLOCK_SKELETON))).toBe(md5(SKELETON));
    expect(md5(casc.read('data:data\\global\\palette\\act1\\pal.dat'))).toBe(md5(PALETTE));
    casc.close();
  });
});

describe('the install below the picked folder', () => {
  test("a picked tree's install: at its top, or under Steam's or Blizzard's folders, the shallowest, as spelled on disk", () => {
    const steamTree = [...steam.keys()].map((p) => `steamapps/common/Diablo II Resurrected/${p}`);
    expect(installRoot([...steam.keys()])).toBe('');
    expect(installRoot(steamTree)).toBe('steamapps/common/Diablo II Resurrected');
    expect(installRoot(['common/Diablo II Resurrected/Data/.build.config'])).toBeNull();
    // Battle.net's, picked from the folder above it.
    expect(installRoot([...battleNet.keys()].map((p) => `Games/Diablo II Resurrected/${p}`))).toBe('Games/Diablo II Resurrected');
    expect(installRoot(['Diablo II/d2data.mpq', 'Diablo II/d2exp.mpq'])).toBe('Diablo II');
    expect(installRoot(['Some Game/data.pak', 'notes.txt'])).toBeNull();
    // Deeper than three folders down isn't searched.
    expect(installRoot(['a/b/c/d/d2data.mpq'])).toBeNull();
    const files = steamTree.map((p) => [p, p] as const);
    expect(underRoot(files, 'steamapps/common/Diablo II Resurrected').map(([p]) => p).sort()).toEqual([...steam.keys()].sort());
  });

  const dirs: string[] = [];
  afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
  const write = (root: string, files: Fixture) => {
    for (const [path, data] of files) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), data);
    }
  };

  test('on disk: a picked Steam library finds the game in steamapps/common, and it opens as D2R', () => {
    const library = mkdtempSync(join(tmpdir(), 'steam-library-'));
    dirs.push(library);
    const game = join(library, 'steamapps', 'common', 'Diablo II Resurrected');
    write(game, steam);
    // Another game beside it, which the search passes over.
    mkdirSync(join(library, 'steamapps', 'common', 'Portal 2'), { recursive: true });
    expect(findInstallDir(library)).toBe(game);
    expect(findInstallDir(join(library, 'steamapps', 'common'))).toBe(game);
    expect(isD2RFolder(nodeFileSource(game))).toBe(true);
    expect(isD2RFolder(nodeFileSource(library))).toBe(false);
    const casc = openCascFolder(game);
    expect(md5(casc.read('data:data\\global\\palette\\act1\\pal.dat'))).toBe(md5(PALETTE));
    expect(md5(casc.read('data:data\\global\\tiles\\act1\\later.dt1'))).toBe(md5(LATER));
    casc.close();
  });

  test("on disk: Battle.net's install, picked from the folder above it, is found and opens as before", () => {
    const games = mkdtempSync(join(tmpdir(), 'games-'));
    dirs.push(games);
    const game = join(games, 'Diablo II Resurrected');
    write(game, battleNet);
    expect(findInstallDir(games)).toBe(game);
    expect(isD2RFolder(nodeFileSource(game))).toBe(true);
    const casc = openCascFolder(game);
    expect(md5(casc.read('data:data\\global\\palette\\act1\\pal.dat'))).toBe(md5(PALETTE));
    casc.close();
  });
});
