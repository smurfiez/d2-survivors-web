// HOR-9009 (a player on Discord, 1 Dec): the loot filter had one JEWELS line, so a
// jewel was picked up, hidden or sold whatever it rolled. The owner, 3 Dec, on its pick C: "do". A jewel that rolls one of
// the lines players chase (this game's caster rows, +% Skill Damage and -% Enemy Resistance, and Increased Attack Speed
// and Enhanced Damage) is always picked up, under a CHASED JEWELS switch below JEWELS, ON until the player sets it: JEWELS
// at HIDDEN or SELL clears the rest of them and keeps those. The switch's OFF is kept on the save and read back.
import { describe, expect, test } from 'vitest';
import type { Item, StatId } from '../src/game/items.ts';
import {
  CHASED_JEWEL_STATS,
  CHASED_JEWELS_NAME,
  chasesJewels,
  lootAction,
  oddLootValues,
  readLootFilter,
  setAway,
  withChaseJewels,
  withRule,
  type LootFilter,
} from '../src/game/lootFilter.ts';

const jewel = (rarity: 'magic' | 'rare', ...stats: string[]): Item => ({
  id: `${rarity} ${stats.join(' ')}`,
  base: 'Jewel',
  type: 'jewel',
  rarity,
  name: 'Jewel',
  level: 70,
  mods: stats.map((stat) => ({ stat: stat as StatId, value: 5 })),
});

const CHASED = ['fireMastery', 'coldMastery', 'lightningMastery', 'poisonMastery', 'magicMastery', 'firePierce', 'coldPierce', 'lightningPierce', 'poisonPierce', 'attackSpeed', 'enhancedDamage'];

describe('jewels with the lines players chase are always picked up (HOR-9009)', () => {
  test("the chased lines: +% Skill Damage of each element and magic, -% each element's Enemy Resistance, Increased Attack Speed, Enhanced Damage", () => {
    expect([...CHASED_JEWEL_STATS].sort()).toEqual([...CHASED].sort());
  });

  test('JEWELS at SELL, HIDDEN or HIDE AND SELL: a jewel with a chased line is picked up, magic or rare, the rest go by the line', () => {
    for (const action of ['sell', 'hide', 'hidesell'] as const) {
      const filter = withRule({}, 'jewel', action);
      for (const stat of CHASED) {
        expect(lootAction(filter, jewel('magic', stat), true), `${action} ${stat}`).toBe('pick');
        expect(lootAction(filter, jewel('rare', 'defense', stat, 'minDamage'), false), `${action} rare ${stat}`).toBe('pick');
      }
      expect(lootAction(filter, jewel('magic', 'defense'), true)).toBe(action);
      expect(lootAction(filter, jewel('rare', 'defense', 'minDamage'), true)).toBe(action);
    }
  });

  test('MAGIC ITEMS or RARE ITEMS at SELL, JEWELS left at its KEEP: still picked up, as every jewel is', () => {
    const filter: LootFilter = { magic: 'sell', rare: 'sell' };
    expect(lootAction(filter, jewel('magic', 'firePierce'), true)).toBe('pick');
    expect(lootAction(withRule(filter, 'jewel', 'pick'), jewel('rare', 'coldMastery'), true)).toBe('pick');
    expect(lootAction(withRule(filter, 'jewel', 'pick'), jewel('rare', 'defense'), true)).toBe('sell');
  });

  test('CHASED JEWELS at OFF: every jewel goes by JEWELS again', () => {
    const filter = withChaseJewels(withRule({}, 'jewel', 'sell'), false);
    expect(chasesJewels(filter)).toBe(false);
    expect(lootAction(filter, jewel('magic', 'firePierce'), true)).toBe('sell');
    expect(chasesJewels(withChaseJewels(filter, true))).toBe(true);
    expect(withChaseJewels(filter, true)).toEqual({ jewel: 'sell' });
  });

  test("it's ON until set: no filter, an old save's filter, a preset's", () => {
    expect(chasesJewels(undefined)).toBe(true);
    expect(chasesJewels({})).toBe(true);
    expect(chasesJewels(readLootFilter({ jewel: 'sell' }))).toBe(true);
    expect(CHASED_JEWELS_NAME).toBe('CHASED JEWELS');
  });

  test("its OFF is kept on the save and read back, and is no modified client's value", () => {
    const off = withChaseJewels({}, false);
    expect(setAway(off)).toBe(true);
    expect(readLootFilter(JSON.parse(JSON.stringify(off)))).toEqual({ chaseJewels: false });
    expect(readLootFilter({ chaseJewels: true })).toBeUndefined();
    expect(readLootFilter({ chaseJewels: 'no' })).toBeUndefined();
    expect(oddLootValues({ jewel: 'sell', chaseJewels: false })).toEqual([]);
  });

  test("never more than picking up: a chased line on a ring or a charm isn't a jewel, and a unique jewel goes by IN MY COLLECTION", () => {
    const filter: LootFilter = { ring: 'sell', charm: 'sell' };
    expect(lootAction(filter, { ...jewel('magic', 'attackSpeed'), type: 'ring', base: 'Ring' }, true)).toBe('sell');
    expect(lootAction(filter, { ...jewel('magic', 'attackSpeed'), type: 'charm', base: 'Grand Charm' }, true)).toBe('sell');
    expect(lootAction({ collected: 'sell', jewel: 'sell' }, { ...jewel('magic', 'attackSpeed'), rarity: 'unique', name: 'Rainbow Facet' }, true, true)).toBe('sell');
  });
});
