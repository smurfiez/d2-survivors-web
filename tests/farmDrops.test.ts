// What drops in the Moo Moo Farm (HOR-215) rolls at the farm's monster level (levels.txt MonLvlEx: 28, 64, 81), as
// D2's drops go by the monster's level; elsewhere at the act's area's (items.ts dropItemLevel). items.ts is stood in
// for here, so what pickups.ts asks it for is what's checked.
import { Container, Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { FARM_LEVEL } from '../src/game/acts/cows.ts';
import type { World } from '../src/game/types.ts';

const rolls = vi.hoisted(() => [] as Record<string, unknown>[]);
// pickups.ts's own imports of items.ts, nothing else in its graph reads it. The area's item level (HOR-220's
// dropItemLevel) is a stand-in: 40 plus the act's minutes.
vi.mock('../src/game/items.ts', () => ({
  dropItemLevel: (_act: number, actTime: number) => 40 + Math.floor(actTime / 60),
  priceLevel: (_difficulty: string, ilvl: number) => ilvl,
  // Its floor art's alpha (HOR-5972): none of these is ethereal.
  isEthereal: () => false,
  // The stray Burning Essence beside a Terror drop (HOR-8852): never, so the drops counted are the gear's.
  TERROR_ESSENCE_ODDS: 0,
  // Larzuk's Essence's own roll (HOR-4663): never, so the drops counted are the gear's.
  rollItem: (_level: number, _magicFind: number, options: Record<string, unknown>) => {
    rolls.push(options);
    return { id: 'ring', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 1, mods: [] };
  },
}));
// A floor label draws on a canvas, which Node hasn't got.
// worldTextScale: the floor labels' scale, which HOR-236's stacking asks for.
vi.mock('../src/game/worldText.ts', () => ({ itemLabel: () => new Container(), worldTextScale: () => 1 }));

const { dropItem } = await import('../src/game/pickups.ts');

const world = (difficulty: World['difficulty'], farm: boolean) =>
  ({
    difficulty,
    time: 19 * 60,
    act: 0,
    actStart: 0,
    ...(farm && { farm: true, itemLevel: FARM_LEVEL[difficulty] }),
    player: { magicFind: 0, cls: 'sorceress' },
    pickups: [],
    layer: new Container(),
    art: { items: null, pickups: { item: Texture.EMPTY } },
  }) as unknown as World;

beforeEach(() => {
  rolls.length = 0;
});

describe("the farm's drops", () => {
  test("roll at the farm's level on every difficulty, and at the area's elsewhere", () => {
    for (const d of ['normal', 'nightmare', 'hell'] as const) {
      dropItem(world(d, true), 0, 0);
      dropItem(world(d, false), 0, 0);
    }
    expect(rolls.map((o) => o.itemLevel)).toEqual([28, 59, 64, 59, 81, 59]);
  });

  test("an act boss's own level still wins (combat.ts passes it)", () => {
    dropItem(world('normal', true), 0, 0, { itemLevel: 40 });
    expect(rolls[0].itemLevel).toBe(40);
  });
});

// HOR-262: an elite's drop is its D2 monster level, `levels` (experience.ts eliteLevels) above the area's.
describe("an elite's drops", () => {
  test("roll the levels above the area's, for item level and (rollItem's default) treasure level alike", () => {
    dropItem(world('nightmare', false), 0, 0, {}, 2);
    dropItem(world('hell', true), 0, 0, {}, 3);
    expect(rolls.map((o) => o.itemLevel)).toEqual([61, 84]);
    // No treasure level of its own: rollItem upgrades the treasure class to the item level, as D2 does to the monster's.
    expect(rolls.every((o) => o.treasureLevel === undefined)).toBe(true);
  });

  test('stop at 99, Baal on Hell (monstats.txt baalcrab Level(H))', () => {
    dropItem({ ...world('hell', false), itemLevel: 98 } as World, 0, 0, {}, 3);
    expect(rolls[0].itemLevel).toBe(99);
  });

  test("an own level passed in (an act boss's, the Cow King's) wins over the levels", () => {
    dropItem(world('hell', true), 0, 0, { itemLevel: 84 }, 3);
    expect(rolls[0].itemLevel).toBe(84);
  });
});

// HOR-8322: a Cow tier's drop asks for The Stone of Jordan COW_TIER_SOJ times as often (items.ts sojBoost), where its
// Magic Find is (dropFind.ts); the plain Moo Moo Farm and a Terror tier's act ask for no boost.
describe("the Cow tier's Stone of Jordan", () => {
  test('a Cow tier drop rolls with the boost; the plain farm and an act of a tier without', async () => {
    const { COW_TIER_SOJ } = await import('../src/game/config.ts');
    const tier = { tier: 10, level: 70, affixes: [] };
    dropItem({ ...world('hell', true), terror: { ...tier, cow: true } } as unknown as World, 0, 0);
    dropItem(world('hell', true), 0, 0);
    dropItem({ ...world('hell', false), terror: tier } as unknown as World, 0, 0);
    expect(rolls.map((o) => o.sojBoost)).toEqual([COW_TIER_SOJ, undefined, undefined]);
  });
});
