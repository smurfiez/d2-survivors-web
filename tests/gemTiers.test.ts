// HOR-410: an experience gem looks the kill's worth on its difficulty, so Nightmare and Hell never drop the smallest
// gems, even for a hero so far above them that D2's level-difference penalty leaves her little of it.
import { existsSync, readFileSync } from 'node:fs';
import { Container, Texture } from 'pixi.js';
import { afterEach, describe, expect, test } from 'vitest';
import { monsterData, monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import { MAX_GEMS, MAX_LEVEL } from '../src/game/config.ts';
import { DIFFICULTIES, phaseMonsters } from '../src/game/difficulty.ts';
import { killExperience } from '../src/game/experience.ts';
import { ACTS } from '../src/game/acts/index.ts';
import { GEM_TIERS, gemTier, spawnGem, worthOf } from '../src/game/pickups.ts';
import type { Enemy, Pickup, World } from '../src/game/types.ts';
import { fileURLToPath } from 'node:url';

/** One texture a tier, to tell which a gem wears. */
const TIERS: Texture[] = [0, 1, 2, 3].map(() => new Texture({ source: Texture.WHITE.source }));
const worn = (gem: Pickup) => TIERS.indexOf(gem.sprite.texture);

function makeWorld(): World {
  return {
    difficulty: 'hell',
    time: 0,
    act: 0,
    player: { x: 0, y: 0, level: 1 },
    pickups: [],
    gemCount: 0,
    layer: new Container(),
    art: { gems: TIERS, pickups: {}, items: null },
  } as unknown as World;
}

const gems = (world: World) => world.pickups.filter((p) => !p.dead && p.kind === 'xp');

// HOR-2432: at level 99 D2 gives no more experience, so no gems drop to clutter the floor.
describe('a hero at level 99', () => {
  test('gets no experience gems; one level below still does', () => {
    const world = makeWorld();
    world.player.level = MAX_LEVEL;
    spawnGem(world, 0, 0, 400);
    expect(gems(world)).toHaveLength(0);
    expect(world.gemCount).toBe(0);
    world.player.level = MAX_LEVEL - 1;
    spawnGem(world, 0, 0, 400);
    expect(gems(world)).toHaveLength(1);
  });
});

// HOR-893: past the perfect diamond, D2's other perfect gems, in doubling steps.
describe("D2's perfect gems past the diamond", () => {
  /** One texture for each of the nine tiers an extraction since HOR-893 has. */
  const NINE: Texture[] = GEM_TIERS.map(() => new Texture({ source: Texture.WHITE.source }));

  test('each worth shows its gem: diamond at 50, then amethyst, topaz, emerald, ruby and the skull at 1600', () => {
    expect(GEM_TIERS).toEqual([1, 3, 10, 50, 100, 200, 400, 800, 1600]);
    const tiers = [1, 2, 3, 9, 10, 49, 50, 99, 100, 199, 200, 399, 400, 799, 800, 1599, 1600, 50000].map(gemTier);
    expect(tiers).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8]);
  });

  test('with nine gems extracted, a gem wears its own tier', () => {
    const world = { ...makeWorld(), art: { gems: NINE, pickups: {}, items: null } } as unknown as World;
    GEM_TIERS.forEach((worth, i) => spawnGem(world, i * 40, 0, worth));
    expect(gems(world).map((g) => NINE.indexOf(g.sprite.texture))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  test('an extraction from before HOR-893, with four gems, shows the perfect diamond past 50 as before', () => {
    const world = makeWorld();
    for (const worth of [50, 100, 400, 1600, 9000]) spawnGem(world, worth, 0, worth);
    expect(gems(world).map(worn)).toEqual([3, 3, 3, 3, 3]);
  });

  test("the experience a gem holds doesn't change, only its look", () => {
    const world = { ...makeWorld(), art: { gems: NINE, pickups: {}, items: null } } as unknown as World;
    spawnGem(world, 0, 0, 277);
    const [gem] = gems(world);
    expect(gem.value).toBe(277);
    expect(NINE.indexOf(gem.sprite.texture)).toBe(5);
  });
});

describe('a gem looks its worth', () => {
  test('a kill the hero is far above gives her what D2 leaves her, in the gem its experience is worth', () => {
    const world = makeWorld();
    spawnGem(world, 10, 0, 0.5, 14);
    const [gem] = gems(world);
    expect(gem.value).toBe(0.5);
    expect(worthOf(gem)).toBe(14);
    expect(worn(gem)).toBe(gemTier(14));
    expect(worn(gem)).toBe(2);
  });

  test('without a penalty it looks what it holds, as before', () => {
    const world = makeWorld();
    for (const value of [1, 3, 10, 50]) spawnGem(world, value, 0, value);
    expect(gems(world).map(worn)).toEqual([0, 1, 2, 3]);
    expect(gems(world).every((g) => g.worth === undefined)).toBe(true);
  });

  test('gems folded together past the cap add their worth as their experience', () => {
    const world = makeWorld();
    for (let i = 0; i < MAX_GEMS; i++) spawnGem(world, 3000 + (i % 2), 0, 0.1, 2);
    spawnGem(world, 0, 0, 0.1, 2);
    const folded = gems(world).find((g) => g.value > 0.15)!;
    expect(folded.value).toBeCloseTo(0.2);
    expect(worthOf(folded)).toBe(4);
    expect(worn(folded)).toBe(1);
    expect(gems(world).length).toBe(MAX_GEMS);
  });
});

const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const extracted = existsSync(`${D2}monster-catalog.json`) && existsSync(`${D2}monsters.json`);
const read = (file: string) => JSON.parse(new TextDecoder().decode(readFileSync(`${D2}${file}`)));

describe.skipIf(!extracted)('the extracted items', () => {
  test("carry D2's nine gems, smallest first, the perfect skull last", () => {
    const files = read('items.json').gems.map((g: { inv: { file: string }[] }) => g.inv[0]?.file);
    // An extraction from before HOR-893 has the first four only, which the game still takes.
    if (files.length === 4) return;
    expect(files).toEqual(['invgsba', 'invgsgb', 'invgsrc', 'invgswe', 'invgsve', 'invgsye', 'invgsge', 'invgsre', 'invskz'].map((f) => `items/${f}.png`));
  });
});

describe.skipIf(!extracted)("Act I's gems on each difficulty, from the extracted catalog", () => {
  afterEach(() => {
    useDifficulty('normal');
    useMonsterData(null);
  });

  /** Act I's field monsters on `difficulty`: their experience, the least first. */
  function actOne(difficulty: (typeof DIFFICULTIES)[number]) {
    useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
    useDifficulty(difficulty);
    const catalog = monsterData()!.catalog;
    const ids = ACTS[0].phases.flatMap((phase) => phaseMonsters(phase, catalog.acts[0], difficulty).map((entry) => (typeof entry === 'string' ? entry : entry.id)));
    return ids.map((id) => ({ id, xp: monsterType(id).xp })).sort((a, b) => a.xp - b.xp);
  }

  test("Normal's weakest drop the chipped gem; no Nightmare or Hell monster does", () => {
    expect(gemTier(actOne('normal')[0].xp)).toBe(0);
    for (const difficulty of ['nightmare', 'hell'] as const) for (const { id, xp } of actOne(difficulty)) expect(gemTier(xp), `${difficulty} ${id}: ${xp}`).toBeGreaterThan(0);
  });

  test("a hero continued into Hell at level 72 gets little of a Fallen's experience, but its gem still looks Hell's", () => {
    const fallen = actOne('hell').find((m) => m.id === 'fallen1')!;
    const world = { ...makeWorld(), time: 62 * 60, player: { x: 0, y: 0, level: 72 } } as unknown as World;
    const e = { rank: 'normal', xp: fallen.xp, type: monsterType('fallen1'), x: 10, y: 0 } as unknown as Enemy;
    const given = killExperience(world, e);
    expect(given).toBeLessThan(1);
    spawnGem(world, e.x, e.y, given, e.xp);
    const [gem] = gems(world);
    expect(gem.value).toBe(given);
    expect(worn(gem)).toBe(gemTier(fallen.xp));
    expect(worn(gem)).toBeGreaterThan(0);
  });
});
