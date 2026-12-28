// The Cow King's drop (HOR-215): his own treasure class (TreasureClassEx.txt Cow King) in place of a super unique's
// usual drop, as combat.ts rolls it. The item roll itself is items.ts's (its tests); pickups.ts is stood in for here,
// so what's asked of it is what's checked.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { cowKingTreasure, FARM_LEVEL } from '../src/game/acts/cows.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { drawFrom } from './random.ts';

const drops = vi.hoisted(() => [] as Record<string, unknown>[]);
const burning = vi.hoisted(() => [] as number[]);
// Everything that imports pickups.ts gets these (combat.ts, shrines.ts, the classes); only the drops are looked at.
vi.mock('../src/game/pickups.ts', () => ({
  dropItem: (_world: unknown, _x: number, _y: number, options: Record<string, unknown> = {}) => void drops.push(options),
  dropLoot: () => {},
  dropTerrorEssences: (_world: unknown, _x: number, _y: number, _magicFind: number, level: number) => void burning.push(level),
  dropPotion: () => {},
  spawnGem: () => {},
  spawnPickup: () => {},
  drink: () => {},
  landItems: () => {},
  layItem: () => {},
  updatePickups: () => 0,
}));

const { damageEnemy } = await import('../src/game/combat.ts');

/** A world in the Moo Moo Farm, with what a kill touches. */
const world = (difficulty: World['difficulty'] = 'normal') =>
  ({
    difficulty,
    element: null,
    time: 19 * 60,
    act: 2,
    actStart: 18 * 60,
    farm: true,
    itemLevel: FARM_LEVEL[difficulty],
    kills: 0,
    remains: [],
    corpses: [],
    pickups: [],
    events: [],
    player: { level: 30, life: 100, maxLife: 100 },
    art: { anims: {} },
  }) as unknown as World;

/** A super unique of the herd, with or without its own treasure class. */
const boss = (treasure?: Enemy['treasure']) =>
  ({
    kind: 'hellbovine',
    type: { level: 28, immune: [], name: 'Hell Bovine', art: 'skeleton' },
    rank: 'boss',
    name: 'The Cow King',
    mods: [],
    x: 0,
    y: 0,
    life: 1,
    maxLife: 1,
    resist: 1,
    xp: 10,
    leader: null,
    anims: null,
    dead: false,
    sprite: { destroy: () => {} },
    ...(treasure && { treasure }),
  }) as unknown as Enemy;

beforeEach(() => {
  drops.length = 0;
  burning.length = 0;
});

describe("the Cow King's treasure class", () => {
  test('he always drops, by his own Unique and Rare columns, at his level', () => {
    // A roll a super unique's one-in-two (combat.ts ITEM_CHANCE.boss) misses: TC Cow King has no NoDrop.
    drawFrom(() => 0.9);
    damageEnemy(world(), boss(cowKingTreasure('normal')), Infinity);
    expect(drops).toEqual([{ uniqueBoost: 1024 / (1024 - 850), rareBoost: 1024 / (1024 - 983), itemLevel: 31 }]);
    drops.length = 0;
    damageEnemy(world('hell'), boss(cowKingTreasure('hell')), Infinity);
    expect(drops[0].itemLevel).toBe(84);
  });

  test("another super unique keeps its usual drop, one time in two", () => {
    drawFrom(() => 0.9);
    damageEnemy(world(), boss(), Infinity);
    expect(drops).toEqual([]);
    drawFrom(() => 0.1);
    damageEnemy(world(), boss(), Infinity);
    expect(drops).toEqual([{ source: 'superUnique', minRarity: 'magic', uniqueBoost: 8, rareBoost: 1024 / (1024 - 800) }]);
  });
});

describe("the Cow tier's King and Charsi's Burning Essence of Terror (HOR-7013)", () => {
  test("in the Cow tier he is the tier's boss and drops one as an act boss does, at his treasure's level", () => {
    drawFrom(Math.random).mockReturnValue(0.9);
    const w = { ...world('hell'), terror: { tier: 103, affixes: [], cow: true } } as unknown as World;
    const king = boss(cowKingTreasure('hell', 95));
    w.cowKing = king;
    damageEnemy(w, king, Infinity);
    // His treasure's item level: the tier's 95, +3 as a unique's (cows.ts cowKingTreasure).
    expect(burning).toEqual([98]);
  });

  test("none on the Moo Moo Farm outside Terror, and none from another super unique of a tier", () => {
    drawFrom(Math.random).mockReturnValue(0.9);
    const farm = world('hell');
    const king = boss(cowKingTreasure('hell'));
    farm.cowKing = king;
    damageEnemy(farm, king, Infinity);
    const tier = { ...world('hell'), terror: { tier: 103, affixes: [], cow: true } } as unknown as World;
    tier.cowKing = boss(cowKingTreasure('hell', 95));
    damageEnemy(tier, boss(), Infinity);
    expect(burning).toEqual([]);
  });
});
