// Item seeds (HOR-2866, items.ts RollStamp, rollMatches): every item the game rolls keeps the seed its numbers came
// from, rolled again it's the same item, and an edited one isn't. The rolls' fingerprint holds ROLL_VERSION: a change
// that makes a seed roll another item must raise it, or every stamped item in players' saves would read as edited.
import { createHash } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { gamble, gambleOffer, makeUnique, readItem, rollBase, rollItem, rollMatches, ROLL_VERSION, uniqueList, type Item } from '../src/game/items.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { ITEM_STATS, WITH_STAFF_MODS } from './fixtures.ts';
import { seedRandom } from './random.ts';

afterAll(() => useItemStats(null));
// The game's rolls, each from a seed of its own (tests/setup.ts turns them off for every other test).
beforeEach(() => {
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
});

const CLASSES = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const;
const copy = (item: Item): Item => JSON.parse(JSON.stringify(item));

describe('every item the game rolls keeps its seed and rolls again the same', () => {
  test('drops of every rarity, Charsi and Gheed, for every class', () => {
    useItemStats(WITH_STAFF_MODS);
    let checked = 0;
    for (const cls of CLASSES) {
      for (const difficulty of ['normal', 'nightmare', 'hell'] as const) {
        for (let i = 0; i < 60; i++) {
          const item = rollItem(30, 300, { cls, difficulty, minRarity: i % 3 ? 'magic' : 'rare' });
          if (!item.roll) continue;
          expect(item.roll[0]).toBe(ROLL_VERSION);
          expect([item.name, rollMatches(item)]).toEqual([item.name, true]);
          checked++;
        }
      }
      const sold = rollBase('Amulet', 'rare', 60, 85, cls);
      expect(rollMatches(sold)).toBe(true);
      for (const offered of gambleOffer(60, 85, cls, 4)) expect(rollMatches(gamble(offered, 85, 60, cls))).not.toBe(false);
    }
    expect(checked).toBeGreaterThan(1000);
  });

  test("a unique's D2 stats, with the tables; without them it has no seed", () => {
    useItemStats(ITEM_STATS);
    for (const u of uniqueList().filter((u) => u.name in ITEM_STATS.uniques)) {
      const item = makeUnique(u, 70, 90);
      expect(item.roll).toEqual([ROLL_VERSION, expect.any(Number), 90]);
      expect(rollMatches(item)).toBe(true);
    }
    useItemStats(null);
    expect(makeUnique({ name: 'Nagelring', base: 'Ring' }, 7, 20).roll).toBeUndefined();
  });

  test('the save reads the stamp back as it was; one that makes no sense is dropped', () => {
    const item = rollBase('Long Sword', 'rare', 20, 40, 'barbarian');
    expect(readItem(copy(item))).toEqual(item);
    expect(rollMatches(readItem(copy(item))!)).toBe(true);
    for (const roll of [[1, -1, 40], [1, 2 ** 32, 40], [1, 5], [1, 5, 40, 'warlock'], 'seed'])
      expect(readItem({ ...copy(item), roll })!.roll, JSON.stringify(roll)).toBeUndefined();
  });

  // HOR-5878: an item rolled before StaffMods (stamped 1, as one rolled where the tables have none is) rolls again as it
  // did, with none, once the tables have them.
  test('an item stamped before StaffMods still rolls again the same', () => {
    useItemStats(ITEM_STATS);
    const before = ['Fury Visor', 'Lion Helm', 'War Staff', 'Dimensional Shard'].flatMap((base) => [rollBase(base, 'normal', 60, 85), rollBase(base, 'magic', 60, 85), rollBase(base, 'rare', 60, 85)]);
    for (const item of before) expect(item.roll![0]).toBe(1);
    useItemStats(WITH_STAFF_MODS);
    for (const item of before) expect([item.name, rollMatches(readItem(copy(item))!)]).toEqual([item.name, true]);
    const after = rollBase('Fury Visor', 'magic', 60, 85);
    expect(after.roll![0]).toBe(ROLL_VERSION);
    expect(rollMatches(after)).toBe(true);
  });

  test("an item's id is its own: two rolls from one game never share one", () => {
    const ids = new Set(Array.from({ length: 200 }, () => rollBase('Ring', 'magic', 10, 20).id));
    expect(ids.size).toBe(200);
  });
});

describe('an edited item is not what its roll makes', () => {
  const rare = () => rollBase('Diadem', 'rare', 60, 85, 'sorceress');

  test('a mod changed, a mod added or taken away, another name or rarity', () => {
    const item = rare();
    const changed = copy(item);
    changed.mods[changed.mods.length - 1].value += 1;
    expect(rollMatches(changed)).toBe(false);
    expect(rollMatches({ ...copy(item), mods: [...item.mods, { stat: 'magicFind', value: 20 }] })).toBe(false);
    expect(rollMatches({ ...copy(item), mods: item.mods.slice(1) })).toBe(false);
    // Another name than its own: a rare's rolled name can itself be Doom Mask.
    expect(rollMatches({ ...copy(item), name: item.name === 'Doom Mask' ? 'Grim Crown' : 'Doom Mask' })).toBe(false);
    expect(rollMatches({ ...copy(item), rarity: 'magic' })).toBe(false);
  });

  test("a unique's stat changed, or its seed moved to another unique", () => {
    useItemStats(ITEM_STATS);
    const soj = makeUnique({ name: 'The Stone of Jordan', base: 'Ring' }, 40, 60);
    const edited = copy(soj);
    edited.stats![0].value += 5;
    expect(rollMatches(edited)).toBe(false);
    expect(rollMatches({ ...copy(soj), name: 'Nagelring' })).toBe(false);
  });

  test("no stamp, or another version's, can't be told: the rule checks hold it instead", () => {
    const item = rare();
    expect(rollMatches({ ...copy(item), roll: undefined })).toBeNull();
    expect(rollMatches({ ...copy(item), roll: [ROLL_VERSION + 1, item.roll![1], item.roll![2]] })).toBeNull();
  });
});

describe('the rolls as of ROLL_VERSION', () => {
  test("seeds 1 to 200 roll the same items: if this fails, the rolls changed: raise items.ts ROLL_VERSION and this fingerprint", () => {
    useItemStats(WITH_STAFF_MODS);
    const rolled: unknown[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      seedRandom(seed);
      const cls = CLASSES[seed % CLASSES.length];
      const item = seed % 10 === 0 ? makeUnique({ name: 'The Stone of Jordan', base: 'Ring' }, 40, 60) : rollItem(20 + (seed % 15), 200, { cls, difficulty: (['normal', 'nightmare', 'hell'] as const)[seed % 3] });
      const { id: _, ...rest } = item;
      rolled.push(rest);
    }
    const fingerprint = createHash('sha256').update(JSON.stringify(rolled)).digest('hex').slice(0, 16);
    expect([ROLL_VERSION, fingerprint]).toEqual([2, FINGERPRINT]);
  });
});

/**
 * The rolls' fingerprint at ROLL_VERSION 2 (HOR-5878: a class base's StaffMods, drawn last), with the StaffMods tables.
 * At ROLL_VERSION 1 it was d7241feab1d8f3ba. HOR-174 moved it without raising the version: a drop's quality roll, drawn
 * before its item's seed, makes D2's set roll after the unique's, so the same game draws give other drops, while every
 * seed still rolls the same item (4,000 stamped items rolled before it all matched after). HOR-1367 moved it the same way:
 * the charms' type weight and Gheed's Fortune change which base and which unique a game's draws pick, before the seed;
 * 6,308 seeded rolls of every gear base, rarity and item level and of every other unique were the same before and after.
 * HOR-3090 moved it the same way: the set roll's chance (items.ts SET_SHARE) is drawn before the seed, and no seed's roll
 * reads it.
 * HOR-3105 moved it the same way: which set item a set roll makes (items.ts pickSetItem, any in reach) is drawn before its
 * seed, and a set item's seed rolls only its own name's row (rolledSetItemOf, unchanged).
 * HOR-3137 moved it too: a drop's type (a charm's CHARM_WEIGHT among the gear's) is picked before its base's seed.
 * HOR-3731 moved it the same way as HOR-3105: each set item's weight in that pick (items.ts setPool, rarity alone) is
 * drawn before its seed, and rolledSetItemOf is unchanged.
 * HOR-4663 moved it as HOR-3137 did: a jewel's JEWEL_WEIGHT among the drops' types is picked before its base's seed (at a
 * weight of 0 the fingerprint is ef508a1f0525631e again), and the jewels' affixes come after every other row.
 * HOR-715 moved it the same way: a quiver's QUIVER_WEIGHT among the drops' types, picked before its base's seed (at a
 * weight of 0 the fingerprint is d32e60cee793c857 again); the quivers are the last bases and roll rows already there.
 * HOR-9458 moved it as HOR-3105 did: D2R's shared uniques and Bane's Garments join the unique and set picks, drawn before
 * the seed, and each seed rolls only its own name's row (without them in the pools the fingerprint is b0d0358adf1e893e
 * again).
 */
const FINGERPRINT = 'bf55bdadc875b7b1';
