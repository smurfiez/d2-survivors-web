// An install whose tables won't do fails its extraction, naming the table and the install (HOR-845, tools/game-tables.ts),
// rather than every part reading them as empty: two players' setups "finished" with no monster in the catalog, no
// skill icons and no unique items. Over classic installs built here from hand-made MPQs (tests/mpqFixture.ts) and read
// as the extraction reads them (tools/install.ts, tools/mpq.ts).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { checkData, wholeManifest, type PartInfo } from '../tools/extract/parts.ts';
import { adviceFor, GAME_DATA_PROBLEM } from '../src/setup/failure.ts';
import { GAME_DATA, GameDataError, requireTables } from '../tools/game-tables.ts';
import { openInstall } from '../tools/install.ts';
import { createContext } from '../tools/lib.ts';
import { buildMpq } from './mpqFixture.ts';

const root = mkdtempSync(join(tmpdir(), 'd2s-tables-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const excel = (name: string) => `data\\global\\excel\\${name}.txt`;
/** A table: its header, then its rows, tab-separated, as D2's are. */
const table = (...lines: string[][]) => lines.map((line) => line.join('\t')).join('\r\n') + '\r\n';

/** LoD's own tables, as d2exp.mpq has them: 1.07's, monstats.txt keyed by Class, no monstats2.txt nor skilldesc.txt. */
const LOD_TABLES = {
  [excel('monstats')]: table(['Class', 'namco', 'Code'], ['fallen1', 'Fallen', 'fa']),
  [excel('levels')]: table(['Name', 'Id', 'Act'], ['Blood Moor', '2', '0']),
  [excel('lvltypes')]: table(['Name', 'Id'], ['Act 1 - Wilderness', '2']),
  [excel('objects')]: table(['Name', 'Id', 'Token'], ['Barrel', '1', 'BR']),
};
/** 1.14's, as its patch_d2.mpq has them: those patch 1.10 brought, and monstats.txt keyed by Id. */
const PATCH_TABLES = {
  [excel('monstats')]: table(['Id', 'hcIdx', 'Code'], ['fallen1', '19', 'fa']),
  [excel('monstats2')]: table(['Id', 'Height'], ['fallen1', '2']),
  [excel('skilldesc')]: table(['skilldesc', 'IconCel'], ['fire bolt', '0']),
  [excel('monlvl')]: table(['Level', 'AC'], ['1', '1']),
  [excel('monseq')]: table(['sequence', 'mode'], ['', '']),
  [excel('levels')]: table(['Name', 'Id', 'Act'], ['Blood Moor', '2', '0']),
  [excel('lvltypes')]: table(['Name', 'Id'], ['Act 1 - Wilderness', '2']),
  [excel('objects')]: table(['Name', 'Id', 'Token'], ['Barrel', '1', 'BR']),
  [excel('shrines')]: table(['Code', 'Shrine Type']),
};
/** A mod's patch_d2.mpq: the tables compiled, as the game reads them, with no .txt beside them. */
const MOD_PATCH = { 'data\\global\\excel\\monstats.bin': new Uint8Array(64), 'data\\global\\excel\\monstats2.bin': new Uint8Array(64) };

let installs = 0;
/** A classic install folder of these MPQs (null: left out; bytes: written as they are, not an MPQ). */
function install(mpqs: Record<string, Record<string, Uint8Array | string> | Uint8Array | null>) {
  const dir = join(root, `install-${installs++}`);
  mkdirSync(dir, { recursive: true });
  const all: typeof mpqs = { 'd2data.mpq': LOD_TABLES, 'd2char.mpq': { 'data\\char.bin': 'c' }, 'd2sfx.mpq': { 'data\\sfx.bin': 's' }, 'd2exp.mpq': LOD_TABLES, 'patch_d2.mpq': PATCH_TABLES, ...mpqs };
  for (const [name, files] of Object.entries(all)) {
    if (files) writeFileSync(join(dir, name), files instanceof Uint8Array ? files : buildMpq(files));
  }
  return dir;
}

async function failure(dir: string) {
  try {
    (await openInstall(dir, 'classic')).close();
  } catch (error) {
    return error as GameDataError;
  }
  throw new Error(`${dir} opened`);
}

describe('a classic install whose patch_d2.mpq has no 1.14 tables', () => {
  test('a mod’s patch_d2.mpq, its tables only compiled: the install fails to open, naming monstats2.txt and itself', async () => {
    const dir = install({ 'patch_d2.mpq': MOD_PATCH });
    const error = await failure(dir);
    expect(error).toBeInstanceOf(GameDataError);
    expect(error.code).toBe(GAME_DATA);
    expect(error.path).toBe(excel('monstats2'));
    expect(error.message).toContain(dir);
    expect(error.message).toContain('monstats2.txt');
  });

  test('a patch_d2.mpq that isn’t an MPQ: the install fails to open, naming it', async () => {
    const error = await failure(install({ 'patch_d2.mpq': new Uint8Array(4096).fill(7) }));
    expect(error.code).toBe(GAME_DATA);
    expect(error.path).toBe('patch_d2.mpq');
  });

  test('LoD’s own monstats.txt, with no Id column, even beside monstats2.txt: it fails, naming monstats.txt', async () => {
    const { [excel('monstats')]: _, ...rest } = PATCH_TABLES;
    const error = await failure(install({ 'patch_d2.mpq': rest }));
    expect(error.path).toBe(excel('monstats'));
    expect(error.message).toContain('Id column');
  });
});

describe('a whole classic install', () => {
  test('opens, and reads its tables with the patch’s winning', async () => {
    const archives = await openInstall(install({}), 'classic');
    try {
      const ctx = createContext(archives, root);
      expect(ctx.readTable(excel('monstats'))).toEqual([{ Id: 'fallen1', hcIdx: '19', Code: 'fa' }]);
      expect(ctx.readTable(excel('monstats2'))).toEqual([{ Id: 'fallen1', Height: '2' }]);
    } finally {
      archives.close();
    }
  });

  test('a table it lacks, or one with no rows, fails the read naming the table and the install; AutoMap.txt may be missing', async () => {
    const dir = install({});
    const archives = await openInstall(dir, 'classic');
    try {
      const ctx = createContext(archives, root);
      expect(() => ctx.readTable(excel('uniqueitems'))).toThrow(GameDataError);
      expect(() => ctx.readTable(excel('uniqueitems'))).toThrow(`${dir} has no uniqueitems.txt`);
      expect(() => ctx.readTable(excel('shrines'))).toThrow(`${dir}'s shrines.txt is empty`);
      expect(ctx.readTable(excel('AutoMap'))).toEqual([]);
    } finally {
      archives.close();
    }
  });

  test('an archive missing after another one is missing leaves the one between them as it is (StormJS)', async () => {
    // d2music.mpq and d2speech.mpq left out: asking StormJS for both closed d2xmusic.mpq, which then read d2xtalk.mpq.
    const archives = await openInstall(install({ 'd2xmusic.mpq': { 'data\\music.wav': 'xmusic' }, 'd2xtalk.mpq': { 'data\\talk.wav': 'xtalk' } }), 'classic');
    try {
      expect(new TextDecoder().decode(archives.read('data\\music.wav')!)).toBe('xmusic');
      expect(new TextDecoder().decode(archives.read('data\\talk.wav')!)).toBe('xtalk');
    } finally {
      archives.close();
    }
  });
});

test('requireTables holds any install to its tables, D2R’s too', () => {
  const tables: Record<string, string> = { [excel('skills')]: table(['skill', 'Id'], ['Fire Bolt', '36']) };
  const archives = requireTables({ read: (path) => (tables[path] ? new TextEncoder().encode(tables[path]) : null), has: (path) => path in tables, close() {} }, 'D:\\Games\\Diablo II Resurrected');
  const ctx = createContext(archives, root);
  expect(ctx.readTable(excel('skills'))).toEqual([{ skill: 'Fire Bolt', Id: '36' }]);
  expect(() => ctx.readTable(excel('monstats'))).toThrow('D:\\Games\\Diablo II Resurrected has no monstats.txt');
  // What isn't a table reads as it did.
  expect(archives.read('data\\global\\palette\\act1\\pal.dat')).toBeNull();
});

describe('a data folder extracted from no tables', () => {
  const parts: Record<string, PartInfo> = { Monsters: { fingerprint: 'm', manifests: ['monster-catalog.json', 'monsters.json'] }, Units: { fingerprint: 'u', manifests: ['units.json'] } };
  const stamp = { parts: { Monsters: 'm', Units: 'u' } };

  test('isn’t whole: a monster index with no monster in it counts as missing, so the app extracts it again', () => {
    const sizes: Record<string, number> = { 'monster-catalog.json': 120, 'monsters.json': 2, 'units.json': 9000 };
    expect(wholeManifest('monsters.json', 2)).toBe(false);
    expect(wholeManifest('monsters.json', 250_000)).toBe(true);
    expect(wholeManifest('units.json', 2)).toBe(true);
    expect(checkData(stamp, true, parts, (file) => wholeManifest(file, sizes[file]))).toEqual({ state: 'missing', outdated: ['Monsters', 'Units'] });
    expect(checkData(stamp, true, parts, (file) => wholeManifest(file, sizes[file] * 1000))).toEqual({ state: 'ok', outdated: [] });
  });

  test('the setup screen says what to do, in one line', () => {
    expect(adviceFor({ message: 'x', code: GAME_DATA, path: excel('monstats2') })).toEqual({ problem: GAME_DATA_PROBLEM, tips: [] });
  });
});
