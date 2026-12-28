// HOR-8199: an ethereal runeword with the same rolls as the copy on the stash's Uniques tab is the better twin. Its
// base's damage or defense is half again (items.md, Ethereal) and this game has no durability to lose, so the tab
// swaps it in, BETTER ONLY picks it up, and a plain twin with the same rolls is never better than an ethereal kept one.
import { describe, expect, test } from 'vitest';
import type { Item } from '../src/game/items.ts';
import { betterTwin, keepsTwin, rollsBetter, swapTwin, toCollect } from '../src/game/uniquesTab.ts';
import type { Save } from '../src/game/meta.ts';

let next = 1;
const twin = (base: string, type: string, extra: Partial<Item> = {}): Item =>
  ({ id: next++, base, type, rarity: 'runeword', name: 'Spirit', level: 60, mods: [], stats: [{ stat: 'maxmana', value: 100 }], ...extra }) as Item;
const save = (kept: Item[]): Save =>
  ({ version: 20, gold: 0, ranks: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, stashTabs: {}, inventoryByClass: {}, equippedByClass: {}, stockByClass: {}, gambleByClass: {}, uniques: kept }) as Save;

describe('an ethereal twin with the same rolls', () => {
  test('a weapon: the ethereal copy is better than the plain one kept, and the tab swaps it in', () => {
    const plain = twin('Crystal Sword', 'sword');
    const eth = twin('Crystal Sword', 'sword', { ethereal: true });
    expect(rollsBetter(eth, plain)).toBe(true);
    expect(rollsBetter(plain, eth)).toBe(false);
    const s = save([plain]);
    expect(betterTwin(s, eth)).toBe(true);
    expect(keepsTwin(s, eth)).toBe(true);
    expect(swapTwin(s, eth)).toBe(plain);
    expect(s.uniques).toEqual([eth]);
  });

  test('an armour whose defense ties: the ethereal copy is still the better one', () => {
    const plain = twin('Monarch', 'shie', { defense: 150 });
    const eth = twin('Monarch', 'shie', { ethereal: true, defense: 150 });
    expect(rollsBetter(eth, plain)).toBe(true);
    expect(rollsBetter(plain, eth)).toBe(false);
  });

  test('a plain twin is never better than an ethereal copy kept, and Collect takes the ethereal one of two', () => {
    const eth = twin('Crystal Sword', 'sword', { ethereal: true });
    const plain = twin('Crystal Sword', 'sword');
    expect(betterTwin(save([eth]), plain)).toBe(false);
    expect(keepsTwin(save([eth]), plain)).toBe(false);
    expect(toCollect(save([]), [plain, eth])).toEqual([eth]);
  });

  test('a plain twin that rolls higher still beats the ethereal one: the rolls come first', () => {
    const eth = twin('Monarch', 'shie', { ethereal: true, defense: 150 });
    const plain = twin('Monarch', 'shie', { defense: 160 });
    expect(rollsBetter(plain, eth)).toBe(true);
    expect(rollsBetter(eth, plain)).toBe(false);
  });
});
