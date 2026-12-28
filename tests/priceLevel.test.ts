// An item's price level is where it dropped, never how long its hero has played (HOR-3051): items.ts priceLevel, from
// the difficulty and the drop's D2 item level, and in Terror from the tier. It was the world's minute, which a career
// and a Terror climb keep growing, so the same drop sold for more the longer a hero had played (HOR-2879).
import { Container, Texture } from 'pixi.js';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

// A floor label draws on a canvas, which Node hasn't got (tests/farmDrops.test.ts).
vi.mock('../src/game/worldText.ts', () => ({ itemLabel: () => new Container(), worldLabel: () => new Container(), worldTextScale: () => 1 }));

import { DROPS } from '../src/game/combat.ts';
import { priceLevel, sellPrice, TERROR_PRICE_TOP, type Difficulty, type Item } from '../src/game/items.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { dropItem } from '../src/game/pickups.ts';
import { tierRun } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

beforeAll(() => useItemStats(ITEM_STATS));
afterAll(() => useItemStats(null));

/** A world `minutes` into its clock, its act begun two minutes before, so the area (and its item level) stays one. */
const world = (difficulty: Difficulty, minutes: number, tier = 0) =>
  ({
    difficulty,
    time: minutes * 60 + 120,
    act: 2,
    actStart: minutes * 60,
    ...(tier && { terror: tierRun(tier), itemLevel: 99 }),
    player: { magicFind: 0, cls: 'sorceress' },
    pickups: [],
    layer: new Container(),
    art: { items: null, pickups: { item: Texture.EMPTY } },
  }) as unknown as World;

/** The same seeded drop at a world clock of `minutes`: its rarity, name, level and price. */
function dropAt(difficulty: Difficulty, minutes: number, tier = 0, seed = 7) {
  seedRandom(seed);
  const item = dropItem(world(difficulty, minutes, tier), 0, 0, DROPS.champion, 2);
  return { rarity: item.rarity, name: item.name, level: item.level, price: sellPrice(item) };
}

describe("a drop's price (HOR-3051)", () => {
  test('is the same at any world clock, on every difficulty and in Terror', () => {
    for (const [difficulty, tier] of [['normal', 0], ['nightmare', 0], ['hell', 0], ['hell', 10], ['hell', 90]] as const)
      for (const seed of [1, 2, 3]) {
        const first = dropAt(difficulty, 0, tier, seed);
        for (const minutes of [30, 95, 781, 50_000]) expect(dropAt(difficulty, minutes, tier, seed)).toEqual(first);
      }
  });

  test('goes by the drop\'s item level on Normal, Nightmare and Hell, never below 0', () => {
    expect(priceLevel('normal', 1)).toBe(0);
    expect(priceLevel('normal', 43)).toBe(33);
    expect(priceLevel('nightmare', 36)).toBe(39);
    expect(priceLevel('hell', 85)).toBe(105);
    for (const d of ['normal', 'nightmare', 'hell'] as const)
      for (let ilvl = 1; ilvl < 99; ilvl++) expect(priceLevel(d, ilvl + 1)).toBeGreaterThanOrEqual(priceLevel(d, ilvl));
  });

  test('grows with the Terror tier, from past Hell\'s, to tier 100', () => {
    expect(priceLevel('hell', 99, 1)).toBeGreaterThan(priceLevel('hell', 85));
    for (const tier of [1, 10, 40, 90, 99]) expect(priceLevel('hell', 99, tier + 1)).toBeGreaterThan(priceLevel('hell', 99, tier));
    expect(priceLevel('hell', 99, 50)).toBe(105 + 8 * 50);
  });
});

describe("a Terror drop's price stops rising past tier 100 (HOR-5676)", () => {
  test('tier 100, 190, 300 and 9999 price a drop alike, at 905', () => {
    expect(TERROR_PRICE_TOP).toBe(100);
    for (const tier of [100, 101, 190, 300, 9999]) expect(priceLevel('hell', 99, tier)).toBe(905);
    for (const tier of [190, 300]) expect(priceLevel('hell', 85, tier)).toBe(priceLevel('hell', 85, 100));
  });

  test("a tier-300 drop sells for a tier-100 drop's gold, rarity for rarity; a tier-50 drop's price is as before", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const deep = dropAt('hell', 0, 300, seed);
      expect(deep.level).toBe(905);
      expect(deep.price).toBe(sellPrice({ rarity: deep.rarity, level: priceLevel('hell', 99, 100) } as Item));
      expect(dropAt('hell', 0, 50, seed).level).toBe(105 + 8 * 50);
    }
  });
});
