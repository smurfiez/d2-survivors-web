// Feature #13: deterministic rollPerfection and isEthUpgrade helpers for uniques, set items and runewords.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import type { Item } from '../src/game/items.ts';
import type { Save } from '../src/game/meta.ts';
import { isEthUpgrade, rollPerfection } from '../src/game/uniquesTab.ts';
import { ITEM_STATS } from './fixtures.ts';

beforeEach(() => useItemStats(ITEM_STATS));
afterEach(() => useItemStats(null));

const item = (over: Partial<Item> & Pick<Item, 'rarity' | 'name' | 'base' | 'type'>): Item => ({
  id: 'test',
  level: 1,
  mods: [],
  ...over,
});

const soj = (value: number): Item =>
  item({
    rarity: 'unique',
    name: 'The Stone of Jordan',
    base: 'Ring',
    type: 'ring',
    stats: ['fireresist', 'lightresist', 'coldresist', 'poisonresist'].map((stat) => ({ stat, value })),
  });

const saveWith = (uniques: Item[]): Save =>
  ({
    version: 20,
    gold: 10,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: {},
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass: {},
    stockByClass: {},
    gambleByClass: {},
    uniques,
  }) as Save;

describe('rollPerfection', () => {
  test('min roll is 0, mid is 50, max is 100', () => {
    expect(rollPerfection(soj(10))).toBe(0);
    expect(rollPerfection(soj(15))).toBe(50);
    expect(rollPerfection(soj(20))).toBe(100);
  });

  test('clamps values past either end of the range', () => {
    expect(rollPerfection(soj(0))).toBe(0);
    expect(rollPerfection(soj(99))).toBe(100);
  });

  test('averages across every ranged stat, ignoring fixed lines', () => {
    // Nagelring: only item_magicbonus 15-30 is ranged (15 here -> 0); its other two lines are fixed.
    const low = item({
      rarity: 'unique',
      name: 'Nagelring',
      base: 'Ring',
      type: 'ring',
      stats: [
        { stat: 'item_magicbonus', value: 15 },
        { stat: 'item_attackertakesdamage', value: 3 },
        { stat: 'item_maxmana_percent', value: 25 },
      ],
    });
    expect(rollPerfection(low)).toBe(0);
    // Civerb's Cudgel: set item, maxdamage 17-23, mid 20 -> 50.
    const cudgel = item({
      rarity: 'set',
      name: "Civerb's Cudgel",
      base: 'Grand Scepter',
      type: 'weapon',
      stats: [
        { stat: 'tohit', value: 75 },
        { stat: 'maxdamage', value: 20 },
      ],
    });
    expect(rollPerfection(cudgel)).toBe(50);
  });

  test('a fixed-stat item has no roll perfection: null', () => {
    const fixed = item({
      rarity: 'set',
      name: "Civerb's Icon",
      base: 'Large Shield',
      type: 'shield',
      stats: [
        { stat: 'manarecoverybonus', value: 40 },
        { stat: 'hpregen', value: 4 },
      ],
    });
    expect(rollPerfection(fixed)).toBeNull();
  });

  test('null without tables, or for an item the tables lack', () => {
    useItemStats(null);
    expect(rollPerfection(soj(15))).toBeNull();
    useItemStats(ITEM_STATS);
    expect(rollPerfection(item({ rarity: 'unique', name: 'No Such Unique', base: 'Ring', type: 'ring', stats: [] }))).toBeNull();
  });

  test("a runeword reads its runes' fixed stats on its base's slot, as the item box does", () => {
    const tables: ItemStatData = {
      ...ITEM_STATS,
      runewords: {
        Spirit: { name: 'Spirit', props: [{ stats: [{ stat: 'item_magicbonus', func: 1 }], min: 10, max: 20 }] },
      },
      runes: {
        Tal: {
          weapon: [{ stats: [{ stat: 'item_magicbonus', func: 1 }], min: 5, max: 5 }],
          helm: [],
          shield: [],
        },
      },
    };
    useItemStats(tables);
    const spirit = (base: string, type: Item['type'], value: number): Item =>
      item({
        rarity: 'runeword',
        name: 'Spirit',
        base,
        type,
        stats: [{ stat: 'item_magicbonus', value }],
      });
    // On a Crystal Sword: Tal's +5 widens the range to 15-25, so 20 is the middle.
    expect(rollPerfection(spirit('Crystal Sword', 'weapon', 20))).toBe(50);
    // On a Monarch (shield) and a helm Tal adds nothing there: the range stays 10-20.
    expect(rollPerfection(spirit('Monarch', 'shield', 20))).toBe(100);
    expect(rollPerfection(spirit('Bone Visage', 'head', 15))).toBe(50);
  });
});

describe('isEthUpgrade', () => {
  const spirit = (over: Partial<Item> = {}): Item =>
    item({ rarity: 'runeword', name: 'Spirit', base: 'Crystal Sword', type: 'weapon', ...over });

  test('plain kept + ethereal drop -> true', () => {
    expect(isEthUpgrade(saveWith([spirit()]), spirit({ ethereal: true }))).toBe(true);
  });

  test('ethereal kept + ethereal drop -> false', () => {
    expect(isEthUpgrade(saveWith([spirit({ ethereal: true })]), spirit({ ethereal: true }))).toBe(false);
  });

  test('plain drop, empty collection, or another base kind -> false', () => {
    expect(isEthUpgrade(saveWith([spirit()]), spirit())).toBe(false);
    expect(isEthUpgrade(saveWith([]), spirit({ ethereal: true }))).toBe(false);
    expect(isEthUpgrade(saveWith([spirit()]), spirit({ base: 'Monarch', type: 'shield', ethereal: true }))).toBe(false);
  });
});
