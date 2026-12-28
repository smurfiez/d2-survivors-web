// HOR-2773: a player's tab was killed every time a level-up offered the Necromancer Poison Nova. Its missiles.json sheet
// is uniform cells, 32 directions of 30 frames at 236x118: 7080x3776, 107 MB decoded and held twice as it's cut, on top
// of a horde's art. Monsters fire the same DCC (the skeletal mages' poison bolt), packed tight in monster-missiles.json,
// so the class's art takes that copy: 10 MB. The class lets it go as it lets its uniform sheets go.
import { existsSync, readFileSync } from 'node:fs';
import { Container } from 'pixi.js';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Art } from '../src/game/art.ts';
import { useMonsterData } from '../src/game/bestiary.ts';
import type { D2MonsterData, MonsterMissileInfo } from '../src/game/catalog.ts';
import { ClassArtBank } from '../src/game/classes/art.ts';
import { necromancer } from '../src/game/classes/necromancer.ts';
import { packedCopy, type MissileInfo } from '../src/game/missiles.ts';
import { packedPageBytes } from '../src/game/sprites.ts';
import type { World } from '../src/game/types.ts';

const NOVA: MissileInfo = {
  file: 'sprites/missiles/poisonnova.png',
  directions: 32,
  framesPerDirection: 30,
  frameWidth: 236,
  frameHeight: 118,
  originX: 118,
  originY: 110,
  fps: 25,
  blend: 'add',
  classes: ['necromancer'],
};
const COPY = {
  pages: ['sprites/monster-missiles/missiles-poisonnova.png'],
  directions: 32,
  framesPerDirection: 30,
  frameWidth: 236,
  frameHeight: 118,
  originX: 118,
  originY: 110,
  frames: Array.from({ length: 32 * 30 }, () => [0, 0, 0, 1, 1, 0, 0]).flat(),
  fps: 25,
  blend: 'add',
  velocity: 10,
  range: 40,
  srcDamage: 0,
} as MonsterMissileInfo;

afterEach(() => {
  vi.unstubAllGlobals();
  useMonsterData(null);
});

test('Poison Nova loads from its packed copy, not the 107 MB uniform sheet, and goes with the build', async () => {
  const fetched: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url);
    if (url.endsWith('missiles.json')) return { ok: true, json: async () => ({ poisonnova: NOVA }) };
    if (url.endsWith('.json')) return { ok: true, json: async () => ({}) };
    return { ok: true, body: null, blob: async () => new Blob([url]), headers: new Headers() };
  });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1591, height: 1605, close() {} }));
  useMonsterData({ catalog: {}, index: {}, missiles: { skmage1: COPY } } as unknown as D2MonsterData);
  const art = { missiles: {}, summons: {} } as unknown as Art;
  const bank = new ClassArtBank(art, { wantsMissile: () => false });

  await bank.start(necromancer, ['poisonNova']);
  expect(art.missiles.poisonnova?.pages).toHaveLength(1);
  expect(fetched.some((url) => url.includes('sprites/monster-missiles/missiles-poisonnova.png'))).toBe(true);
  expect(fetched.some((url) => url.includes('sprites/missiles/poisonnova.png'))).toBe(false);
  expect(packedPageBytes()).toBe(1591 * 1605 * 4);

  // Dropped from the build: its page is let go once nothing shows it.
  const world = { time: 0, stage: new Container() } as unknown as World;
  bank.keep([], world, 0);
  expect(art.missiles.poisonnova).toBeUndefined();
  await vi.waitFor(() => expect(packedPageBytes()).toBe(0));
});

test('a copy cut to another length or cell is not taken', () => {
  const monsters = { skmage1: COPY };
  expect(packedCopy(NOVA, monsters)).toBe(COPY);
  expect(packedCopy({ ...NOVA, framesPerDirection: 20 }, monsters)).toBeNull();
  expect(packedCopy({ ...NOVA, file: 'sprites/missiles/teeth.png' }, monsters)).toBeNull();
  expect(packedCopy(NOVA, null)).toBeNull();
});

const MISSILES = 'public/d2/missiles.json';
const MONSTER_MISSILES = 'public/d2/monster-missiles.json';
const extracted = existsSync(MISSILES) && existsSync(MONSTER_MISSILES);

/** A PNG's decoded RGBA bytes, from its IHDR. */
const pngBytes = (file: string) => {
  const png = readFileSync(`public/d2/${file}`);
  const ihdr = new DataView(png.buffer, png.byteOffset + 16, 8);
  return ihdr.getUint32(0) * ihdr.getUint32(4) * 4;
};

describe.skipIf(!extracted)('the extracted Poison Nova', () => {
  test('has a packed copy a tenth the size of its uniform sheet', () => {
    const missiles = JSON.parse(readFileSync(MISSILES, 'utf8')) as Record<string, MissileInfo>;
    const monsters = JSON.parse(readFileSync(MONSTER_MISSILES, 'utf8')) as Record<string, MonsterMissileInfo>;
    const copy = packedCopy(missiles.poisonnova, monsters);
    expect(copy).not.toBeNull();
    const packed = copy!.pages.reduce((n, page) => n + pngBytes(page), 0);
    expect(pngBytes(missiles.poisonnova.file)).toBeGreaterThan(100e6);
    expect(packed).toBeLessThan(16e6);
  });
});
