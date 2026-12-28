import { describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { classSkillStat, treeStat } from '../src/game/classes/trees.ts';
import { DROPS } from '../src/game/combat.ts';
import { ITEM_RATIOS_114, itemRatios, useItemStats, type ItemRatio } from '../src/game/itemStats.ts';
import {
  actBossItemLevel,
  canEquip,
  DIFFICULTY_ITEM_LEVELS,
  diminishedMagicFind,
  itemRatioOf,
  itemAffixes,
  itemClasses,
  itemLevelAt,
  MF_FACTOR,
  qualityChance,
  readItem,
  rollBase,
  rollItem,
  tcQuality,
  uniqueList,
  uniqueMinute,
  upgradeItem,
  type Difficulty,
  type DropOptions,
  type Item,
} from '../src/game/items.ts';
import { ADDED_MIN, affixMods } from './affixMods.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

const CLASSES: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
const DIFFICULTIES: Difficulty[] = ['normal', 'nightmare', 'hell'];

/** Drops from seeds 1 to `count`, across a run's minutes and past them, Magic Find, classes and difficulties. */
function drops(count: number, options: DropOptions = {}) {
  return Array.from({ length: count }, (_, i) => {
    const seed = i + 1;
    seedRandom(seed);
    const minute = seed % 41;
    const dropOptions: DropOptions = { cls: CLASSES[seed % 7], difficulty: DIFFICULTIES[seed % 3], ...options };
    return { item: rollItem(minute, (seed * 37) % 400, dropOptions), minute, options: dropOptions };
  });
}

/** What the game rolls: plain drops, bosses' and Charsi's. */
const everything = () => [...drops(1500), ...drops(500, { minRarity: 'rare' }), ...drops(500, { uniqueBoost: 20 })];

const affixesOf = affixMods;
// Stats two D2 groups of prefixes give: an element's damage (a prefix and a suffix), fire resistance (res-all and
// Crimson to Ruby) and Attack Rating (Bronze to Weird, and Sharp to Grandmaster's); since HOR-313 Light Radius
// (Glimmering and of Light) and Magic Find (Felicitous and of Chance), a prefix's and a suffix's; and Maximum Damage
// per Level on a striking weapon (Gritty's group 105 and Trump's 111) and a jewel's Minimum and Maximum Damage (prefix
// groups 103 and 104, suffix groups 15 and 14), which HOR-715's drops first brought here.
const TWO_GROUPS = new Set([...ADDED_MIN, 'fireResist', 'attackRatingPoints', 'lightRadius', 'magicFind', 'maxDamagePerLevel', 'minDamage', 'maxDamage']);

describe('item levels', () => {
  test("a run's minutes walk through each difficulty's monster levels", () => {
    expect(itemLevelAt(0)).toBe(1);
    expect(itemLevelAt(15)).toBe(22);
    expect(itemLevelAt(30)).toBe(43);
    expect(itemLevelAt(45)).toBe(43);
    expect(itemLevelAt(-1)).toBe(1);
    expect(DIFFICULTIES.map((d) => [itemLevelAt(0, d), itemLevelAt(30, d)])).toEqual(DIFFICULTIES.map((d) => DIFFICULTY_ITEM_LEVELS[d]));
  });

  test("act bosses drop at their own monster level, Andariel's to Baal's", () => {
    expect([0, 1, 2, 3, 4].map((act) => actBossItemLevel(act))).toEqual([12, 22, 26, 40, 60]);
    expect(actBossItemLevel(4, 'hell')).toBe(99);
    expect(actBossItemLevel(9, 'nightmare')).toBe(75);
    expect(actBossItemLevel(-1)).toBe(12);
  });

  test("the first minute a unique can drop in, or null if the run's monsters never reach it", () => {
    expect(uniqueMinute(1)).toBe(0);
    expect(uniqueMinute(22)).toBe(15);
    expect(uniqueMinute(43)).toBe(30);
    expect(uniqueMinute(44)).toBeNull();
    expect(uniqueMinute(85, 'hell')).toBe(30);
    expect(uniqueMinute(87, 'hell')).toBeNull();
  });

  test('uniques list lowest level first, with their class where their base has one', () => {
    const list = uniqueList();
    for (let i = 1; i < list.length; i++) expect(list[i].lvl).toBeGreaterThanOrEqual(list[i - 1].lvl);
    expect(list.find((u) => u.name === 'The Oculus')).toEqual({ name: 'The Oculus', base: 'Swirling Crystal', type: 'weapon', lvl: 50, cls: 'sorceress', kind: 'orb' });
    expect(list.find((u) => u.name === 'Nagelring')).toEqual({ name: 'Nagelring', base: 'Ring', type: 'ring', lvl: 10 });
  });
});

describe('rollItem', () => {
  test('the same seed rolls the same item', () => {
    seedRandom(9);
    const first = rollItem(20, 100, { cls: 'paladin' });
    seedRandom(9);
    expect({ ...rollItem(20, 100, { cls: 'paladin' }), id: '' }).toEqual({ ...first, id: '' });
  });

  test('every item the game rolls is one a save code can carry back', () => {
    for (const { item } of everything()) expect(readItem(JSON.parse(JSON.stringify(item))), item.name).toEqual(item);
  });

  test("so are uniques with all their D2 properties", () => {
    useItemStats(ITEM_STATS);
    try {
      const uniques = drops(400, { minRarity: 'unique' }).map(({ item }) => item);
      expect(uniques.some((item) => item.stats)).toBe(true);
      for (const item of uniques) expect(readItem(JSON.parse(JSON.stringify(item))), item.name).toEqual(item);
    } finally {
      useItemStats(null);
    }
  });

  test('a magic item always has a prefix or a suffix, or both', () => {
    for (const { item, minute } of everything()) {
      if (item.rarity !== 'magic') continue;
      // As the game reads them (itemAffixes): one affix can carry two stats, a charm's Sharp its Attack Rating and
      // Maximum Damage (HOR-1367), which the charms' larger share (HOR-3137) brought into these drops.
      const names = itemAffixes(item);
      expect(names.length, `${item.name} at minute ${minute}`).toBeGreaterThanOrEqual(1);
      expect(names.length).toBeLessThanOrEqual(2);
      expect(affixesOf(item).length).toBeGreaterThanOrEqual(names.length);
      // Its name says which: prefix, base, suffix. (A name can be two affixes': Master's is a weapon's Attack Rating with
      // Enhanced Damage and the Barbarian's +3 Combat Skills.)
      expect(item.name).toContain(item.base);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  test("a rare's affixes are six at most, each on its own stat and in its affix's range", () => {
    let rares = 0;
    for (const { item } of everything()) {
      if (item.rarity !== 'rare') continue;
      rares++;
      const affixes = affixesOf(item);
      expect(affixes.length).toBeLessThanOrEqual(6);
      // But a stat two D2 groups give: D2's groups are each table's own.
      const stats = affixes.map((mod) => mod.stat);
      for (const stat of new Set(stats)) expect(stats.filter((s) => s === stat).length, `${item.name}: ${stat}`).toBeLessThanOrEqual(TWO_GROUPS.has(stat) ? 2 : 1);
      expect(itemAffixes(item), item.name).toHaveLength(affixes.length);
      expect(item.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    }
    expect(rares).toBeGreaterThan(500);
  });

  test("a rare has D2 1.14's 3 to 6 affixes: 3, 4, 4, 5, 5, 5, 6 or 6, each in turn a prefix or a suffix (HOR-922)", () => {
    // D2MOO ItemsMagic.cpp D2GAME_RollRareItem_6FC53360, on bases whose item level opens plenty of both.
    const expected: Record<number, number> = { 3: 1 / 8, 4: 2 / 8, 5: 3 / 8, 6: 2 / 8 };
    for (const [base, ilvl, cls] of [
      ['Amulet', 85, 'sorceress'],
      ['Long Sword', 60, 'barbarian'],
      ['Gargoyle Head', 28, 'necromancer'],
    ] as const) {
      seedRandom(922);
      const counts: Record<number, number> = {};
      const ROLLS = 4000;
      for (let i = 0; i < ROLLS; i++) {
        const n = itemAffixes(rollBase(base, 'rare', 30, ilvl, cls)).length;
        counts[n] = (counts[n] ?? 0) + 1;
      }
      expect(Object.keys(counts).map(Number).sort(), base).toEqual([3, 4, 5, 6]);
      for (const n of [3, 4, 5, 6]) expect(Math.abs(counts[n] / ROLLS - expected[n]), `${base}: ${n}`).toBeLessThan(0.03);
    }
  });

  test('rings and amulets are never white', () => {
    for (const { item } of drops(1500)) if (item.type === 'ring' || item.type === 'amulet') expect(item.rarity).not.toBe('normal');
  });

  test("a drop's +skills are the playing class's, unless it's another class's own base", () => {
    for (const { item, options } of everything()) {
      if (item.rarity === 'unique' || !CLASSES.every((cls) => canEquip(item, cls))) continue;
      expect(itemClasses(item).every((cls) => cls === options.cls), item.name).toBe(true);
    }
  });

  test('a unique needs the item level its uniqueitems.txt lvl asks', () => {
    const lvl = new Map(uniqueList().map((u) => [u.name, u.lvl]));
    let uniques = 0;
    for (const { item, minute, options } of [...drops(1000, { minRarity: 'unique' }), ...drops(300, { minRarity: 'unique', itemLevel: 12 })]) {
      if (item.rarity !== 'unique') continue;
      uniques++;
      expect(lvl.get(item.name)!, item.name).toBeLessThanOrEqual(options.itemLevel ?? itemLevelAt(minute, options.difficulty));
    }
    // Every one a unique roll; a base with none of its own in reach makes a rare instead (HOR-973).
    expect(uniques).toBeGreaterThan(400);
  });

  test("before any unique's level a unique roll is a rare, as D2 falls back", () => {
    // A charm's rare is magic (HOR-1367), as D2's charm types are never rare.
    for (const { item } of drops(200, { minRarity: 'unique', itemLevel: 1 })) expect(item.rarity, item.name).toBe(item.type === 'charm' ? 'magic' : 'rare');
  });

  test('minRarity sets the floor, and uniqueBoost 0 rules uniques out', () => {
    for (const { item } of drops(300, { minRarity: 'rare', uniqueBoost: 0 })) expect(item.rarity).toBe(item.type === 'charm' ? 'magic' : 'rare');
  });

  test('Magic Find makes uniques likelier by D2\'s diminishing: 300% about 2.3 times as many ((100 + 136) / 100)', () => {
    // A super unique's drops at Hell's item level 85: about 1 in 50 a unique without Magic Find. 30,000 drops each give
    // some 580 and 1,330 uniques, so the ratio is good to about ±0.1 (2.3 for seed 973).
    const uniques = (mf: number) => {
      seedRandom(973);
      let n = 0;
      for (let i = 0; i < 30_000; i++) n += rollItem(30, mf, { ...DROPS.superUnique, cls: CLASSES[i % 7], itemLevel: 85 }).rarity === 'unique' ? 1 : 0;
      return n;
    };
    const ratio = uniques(300) / uniques(0);
    expect(ratio).toBeGreaterThan(2.0);
    expect(ratio).toBeLessThan(2.8);
  });
});

/** itemratio.txt's quality roll, D2 1.14's (HOR-973; D2MOO ITEMS_RollQuality), against numbers worked by hand. */
describe("D2's item quality", () => {
  // Shako (armor.txt uap, level 58), the Harlequin Crest's base; Ring (misc.txt rin, level 1); Eagle Orb (weapons.txt
  // ob1, level 1, the Sorceress's own) and Dimensional Shard (obf, level 85, elite).
  const SHAKO = { code: 'uap' };
  const RING = { code: 'rin' };
  const EAGLE_ORB = { code: 'ob1', cls: 'sorceress' as const };
  const SHARD = { code: 'obf', cls: 'sorceress' as const };

  test("1.14's itemratio.txt: Lord of Destruction's rows, written from the table", () => {
    const lod = ITEM_RATIOS_114.filter((row) => row.version === 1);
    expect(lod.map((row) => [row.uber, row.classSpecific])).toEqual([[false, false], [true, false], [false, true], [true, true]]);
    expect(lod[0]).toEqual({
      ...{ version: 1, uber: false, classSpecific: false },
      unique: { ratio: 400, divisor: 1, min: 6400 },
      rare: { ratio: 100, divisor: 2, min: 3200 },
      set: { ratio: 160, divisor: 2, min: 5600 },
      magic: { ratio: 34, divisor: 3, min: 192 },
    });
    expect(lod[2]).toEqual({
      ...{ version: 1, uber: false, classSpecific: true },
      unique: { ratio: 240, divisor: 3, min: 6400 },
      rare: { ratio: 80, divisor: 3, min: 3200 },
      set: { ratio: 120, divisor: 3, min: 5600 },
      magic: { ratio: 17, divisor: 6, min: 192 },
    });
  });

  test('each base rolls on its row: Uber for an exceptional or elite one, Class Specific for a class\'s own', () => {
    const flags = (row: ItemRatio) => [row.version, row.uber, row.classSpecific];
    expect(flags(itemRatioOf(SHAKO))).toEqual([1, true, false]);
    expect(flags(itemRatioOf(RING))).toEqual([1, false, false]);
    expect(flags(itemRatioOf(EAGLE_ORB))).toEqual([1, false, true]);
    expect(flags(itemRatioOf(SHARD))).toEqual([1, true, true]);
  });

  test("the extraction's table when it has one, 1.14's own without (an extraction from before HOR-973)", () => {
    expect(itemRatios()).toBe(ITEM_RATIOS_114);
    const mine = ITEM_RATIOS_114.map((row) => ({ ...row, unique: { ratio: 1, divisor: 1, min: 0 } }));
    useItemStats({ ...ITEM_STATS, itemRatio: mine });
    try {
      expect(itemRatioOf(SHAKO).unique.ratio).toBe(1);
    } finally {
      useItemStats(null);
    }
    useItemStats(ITEM_STATS);
    try {
      expect(itemRatios()).toBe(ITEM_RATIOS_114);
    } finally {
      useItemStats(null);
    }
  });

  test('Magic Find diminishes as D2\'s: MF × k / (MF + k), k 250 for uniques and 600 for rares, whole for magic', () => {
    expect(diminishedMagicFind(300, MF_FACTOR.unique)).toBe(136); // 75000 / 550
    expect(diminishedMagicFind(300, MF_FACTOR.rare)).toBe(200); // 180000 / 900
    expect(diminishedMagicFind(100, MF_FACTOR.unique)).toBe(71); // 25000 / 350
    expect(diminishedMagicFind(300)).toBe(300);
    expect(diminishedMagicFind(0, MF_FACTOR.unique)).toBe(0);
    expect(diminishedMagicFind(-20, MF_FACTOR.unique)).toBe(0);
  });

  test('the boosts are the treasure classes\' columns they stand for: 1024 / (1024 - column)', () => {
    expect(tcQuality(1024 / (1024 - 800))).toBe(800); // a champion's (Act 1 Citem A)
    expect(tcQuality(1024 / (1024 - 995))).toBe(995); // Andariel's quest drop (Andarielq)
    expect(tcQuality(8)).toBe(896); // a super unique's
    expect(tcQuality(3)).toBe(683); // the horde's rare (682.67)
    expect(tcQuality(1)).toBe(0);
  });

  test("a Harlequin Crest's roll: a Shako at item level 85 is unique 1 in 373, at 300% Magic Find 1 in 158", () => {
    const unique = itemRatioOf(SHAKO).unique;
    // (400 - (85 - 58) / 1) × 128 = 47744.
    expect(qualityChance(unique, 85, 58, 0)).toBe(47744);
    // × 100 / (100 + 136) = 20230.5 → 20230.
    expect(qualityChance(unique, 85, 58, diminishedMagicFind(300, MF_FACTOR.unique))).toBe(20230);
    // A champion's (800): 20230 - 20230 × 800 / 1024 (15804.7 → 15804) = 4426, 1 in 34.6.
    expect(qualityChance(unique, 85, 58, 136, 800)).toBe(4426);
    // Andariel's quest drop on Hell (995) at 99: (400 - 41) × 128 = 45952, less 44650 = 1302, 1 in 10.2.
    expect(qualityChance(unique, 99, 58, 0, 995)).toBe(1302);
  });

  test('a rare ring at item level 85, and the min that holds a chance up', () => {
    // (100 - (85 - 1) / 2) × 128 = 58 × 128 = 7424; at 300% (200 on rares): 742400 / 300 = 2474.7, held at RareMin's
    // 3200 (HOR-1061: D2 floors it after Magic Find), so 1 in 25 at best.
    expect(qualityChance(itemRatioOf(RING).rare, 85, 1, 0)).toBe(7424);
    expect(qualityChance(itemRatioOf(RING).rare, 85, 1, 200)).toBe(3200);
    // A champion's Rare column comes after the min, as D2's: 3200 - 3200 × 800 / 1024 = 700.
    expect(qualityChance(itemRatioOf(RING).rare, 85, 1, 200, 800)).toBe(700);
    // An Eagle Orb's magic at 99: 17 - (99 - 1) / 6 = 17 - 16 = 1, × 128 = 128, below MagicMin's 192.
    expect(qualityChance(itemRatioOf(EAGLE_ORB).magic, 99, 1, 0)).toBe(192);
    // The class's own row: its unique 240 - (99 - 1) / 3 = 208, × 128.
    expect(qualityChance(itemRatioOf(EAGLE_ORB).unique, 99, 1, 0)).toBe(208 * 128);
  });

  test("which unique a drop is goes by HOR-866's softened weights: a Nagelring about 4 times for each Stone of Jordan", () => {
    seedRandom(15);
    const rings: Record<string, number> = {};
    for (let i = 0; i < 60_000; i++) {
      const item = rollItem(30, 0, { minRarity: 'unique', cls: CLASSES[i % 7], itemLevel: 85 });
      if (item.rarity === 'unique' && item.base === 'Ring') rings[item.name] = (rings[item.name] ?? 0) + 1;
    }
    // uniqueitems.txt's Nagelring 15 and Stone of Jordan 1 softened to their square roots (UNIQUE_WEIGHT): 3.9 to 1.
    const ratio = rings.Nagelring / rings['The Stone of Jordan'];
    expect(ratio).toBeGreaterThan(2.5);
    expect(ratio).toBeLessThan(6);
  });
});

describe('readItem', () => {
  const ring = { id: 'k3j2h1g0lmn', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level: 4, mods: [{ stat: 'life', value: 15 }] };
  const unique = { id: 'q9w8e7r6', base: 'Ring', type: 'ring', rarity: 'unique', name: 'Nagelring', level: 12, mods: [], stats: [{ stat: 'item_magicbonus', value: 20 }] };
  const read = (changes: Record<string, unknown>, from: object = ring) => readItem({ ...from, ...changes });

  test('a clean copy of an item this version could have made, with nothing else in it', () => {
    expect(readItem({ ...ring, onclick: 'alert(1)', mods: [{ stat: 'life', value: 15, extra: 1 }] })).toEqual(ring);
    expect(read({ mods: [{ stat: 'damageReduction', value: 2, implicit: true }] })?.mods).toEqual([{ stat: 'damageReduction', value: 2, implicit: true }]);
    expect(read({ mods: [{ stat: treeStat('paladin', 2), value: 2 }, { stat: classSkillStat('druid'), value: 1 }] })).not.toBeNull();
  });

  test('anything but an object is no item', () => {
    for (const value of [null, undefined, 'Ring', 42, [], [ring]]) expect(readItem(value)).toBeNull();
  });

  test("refused: a base it doesn't know, or one not of its type, or a rarity that isn't one", () => {
    expect(read({ base: 'Ring of Power' })).toBeNull();
    expect(read({ base: 'toString' })).toBeNull();
    expect(read({ type: 'amulet' })).toBeNull();
    expect(read({ rarity: 'crafted' })).toBeNull();
    expect(read({ rarity: undefined })).toBeNull();
  });

  test('refused: an id or a name that could carry anything', () => {
    for (const id of ['', 'a b', '<b>', 'x'.repeat(33), 42]) expect(read({ id }), String(id)).toBeNull();
    for (const name of ['', '<img src=x onerror=alert(1)>', 'Ring 2', 'Ring&amp;', 'a'.repeat(65), 42]) expect(read({ name }), String(name)).toBeNull();
    expect(read({ name: "Arch-Angel's Amulet" })).not.toBeNull();
  });

  test('refused: a level out of range', () => {
    for (const level of [-1, Number.NaN, Infinity, '4', undefined]) expect(read({ level }), String(level)).toBeNull();
    expect(read({ level: 1_000_001 })?.level).toBe(1_000_000);
  });

  test('refused: mods that are no affix of this game', () => {
    expect(read({ mods: undefined })).toBeNull();
    expect(read({ mods: 'life' })).toBeNull();
    // More affix mods than six affixes make (res-all's four and five pairs, HOR-693).
    expect(read({ mods: Array.from({ length: 15 }, () => ({ stat: 'life', value: 1 })) })).toBeNull();
    for (const mod of [
      null,
      { stat: 'flying', value: 1 },
      { stat: 'toString', value: 1 },
      { stat: '__proto__', value: 1 },
      { stat: 'skill:fireBolt', value: 1 },
      { stat: 'skilltab007', value: 1 },
      { stat: 'skilltab21', value: 1 },
      { stat: 'classskills7', value: 1 },
      { stat: 'life', value: '15' },
      { stat: 'life', value: 1001 },
      { stat: 'life', value: -1001 },
      { stat: 'life', value: Number.NaN },
      { stat: 'life', value: 1, implicit: 'yes' },
    ]) {
      expect(read({ mods: [mod] }), JSON.stringify(mod)).toBeNull();
    }
  });

  test("refused: D2 stats on anything but a unique, or that aren't stats with sane numbers", () => {
    expect(read({ stats: [{ stat: 'item_magicbonus', value: 20 }] })).toBeNull();
    for (const stats of [
      'item_magicbonus',
      [null],
      Array.from({ length: 49 }, () => ({ stat: 'item_magicbonus', value: 1 })),
      [{ stat: 'Item-MagicBonus', value: 1 }],
      [{ stat: 'x'.repeat(49), value: 1 }],
      [{ stat: 'item_magicbonus', value: 1.5 }],
      [{ stat: 'item_magicbonus', value: 1001 }],
      [{ stat: 'item_magicbonus', value: 1, param: -1 }],
      [{ stat: 'item_magicbonus', value: 1, level: 2.5 }],
    ]) {
      expect(read({ stats }, unique), JSON.stringify(stats).slice(0, 80)).toBeNull();
    }
    for (const defense of [-1, 1.5, '10', 1001]) expect(read({ defense }), String(defense)).toBeNull();
  });

  test("a unique's mods are worked out from its stats, whatever the code says they are", () => {
    const junk = Array.from({ length: 20 }, () => ({ stat: 'flying', value: 9999 }));
    expect(read({ mods: junk }, unique)).toEqual({ ...unique, mods: [{ stat: 'magicFind', value: 20 }] });
  });
});

describe('upgradeItem', () => {
  const old = (name: string, base: string, type: string, mods: Item['mods'] = []) =>
    ({ id: 'old1', base, type, rarity: 'unique', name, level: 10, mods }) as Item;

  test("uniques saved under this game's old names take D2's", () => {
    const renamed = [
      old('Stone of Jordan', 'Ring', 'ring'),
      old('Lazarus Spire', 'Gnarled Staff', 'weapon'),
      old('Piercerib', 'Composite Bow', 'weapon'),
      old("Iro's Torch", 'Wand', 'weapon'),
    ];
    for (const item of renamed) upgradeItem(item);
    expect(renamed.map((item) => item.name)).toEqual(['The Stone of Jordan', 'Spire of Lazarus', "Rogue's Bow", 'Torch of Iro']);
  });

  test('a unique from before HOR-164 rolls its D2 properties once the tables are in, and keeps its mods until then', () => {
    const before = old('Stone of Jordan', 'Ring', 'ring', [{ stat: 'allSkills', value: 1 }]);
    expect(upgradeItem(before)).toBe(false);
    expect(before.mods).toEqual([{ stat: 'allSkills', value: 1 }]);
    expect(before.stats).toBeUndefined();
    useItemStats(ITEM_STATS);
    try {
      seedRandom(5);
      expect(upgradeItem(before)).toBe(true);
      expect(before.stats?.map((s) => s.stat)).toContain('item_allskills');
      expect(before.mods).toContainEqual({ stat: 'allSkills', value: 1 });
      // Rolled once: from now on its mods only follow its stats.
      before.mods = [];
      expect(upgradeItem(before)).toBe(false);
      expect(before.mods).toContainEqual({ stat: 'allSkills', value: 1 });
    } finally {
      useItemStats(null);
    }
  });

  test('an armour rolls its base defense with them', () => {
    useItemStats(ITEM_STATS);
    try {
      seedRandom(5);
      const robes = old("Ormus' Robes", 'Dusk Shroud', 'body');
      upgradeItem(robes);
      // Enhanced Defense: the base's most plus one.
      expect(robes.defense).toBe(468);
      expect(robes.mods[0]).toEqual({ stat: 'damageReduction', value: 11, implicit: true });
    } finally {
      useItemStats(null);
    }
  });

  test('anything else is left as it is', () => {
    const magic = { ...old('Ring of the Fox', 'Ring', 'ring', [{ stat: 'life', value: 15 }]), rarity: 'magic' } as Item;
    expect(upgradeItem(magic)).toBe(false);
    expect(magic.mods).toEqual([{ stat: 'life', value: 15 }]);
    const unknown = old("Tyrael's Might", 'Ring', 'ring', [{ stat: 'life', value: 15 }]);
    expect(upgradeItem(unknown)).toBe(false);
    expect(unknown.mods).toEqual([{ stat: 'life', value: 15 }]);
  });
});
