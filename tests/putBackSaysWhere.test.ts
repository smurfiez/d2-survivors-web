// HOR-5694: a two-hander worn over two weapons with a full inventory stows the off-hand into the cells it left and puts
// the main hand in the hand; Esc then put it back into the first stash tab with room (or, with every grid full, into
// no cell at all) without a word, and the player read their Azurewrath as deleted. Where it went is said now.
import { describe, expect, test } from 'vitest';
import { INVENTORY, settle, SHARED_TABS, STASH } from '../src/game/itemGrid.ts';
import type { Item } from '../src/game/items.ts';
import { putBackLine, putBackTo, type Save } from '../src/game/meta.ts';

let ids = 0;
const item = (base: string, type: string, name = `Fine ${base}`) =>
  ({ id: `item${++ids}`, base, type, rarity: 'magic', name, level: 3, mods: [] }) as unknown as Item;
const ring = () => item('Ring', 'ring');
const filled = (count: number, size: typeof INVENTORY) => {
  const items = Array.from({ length: count }, ring);
  settle(items, size);
  return items;
};
const save = (changes: Partial<Save> = {}): Save =>
  ({ version: 11, gold: 0, ranks: {}, unlocked: {}, inventoryByClass: {}, equippedByClass: {}, stashTabs: {}, stockByClass: {}, gambleByClass: {}, ...changes }) as unknown as Save;

describe('putting back an item that lost its place (HOR-5694)', () => {
  test('a main hand lifted for a two-hander, with the inventory full, goes to the stash, and the line names the tab', () => {
    const azurewrath = item('Crystal Sword', 'weapon', 'Azurewrath');
    const twoHander = item('Highland Blade', 'weapon');
    const s = save({
      inventoryByClass: { barbarian: filled(40, INVENTORY) },
      equippedByClass: { barbarian: { weapon: twoHander } },
      cursor: { item: azurewrath, cls: 'barbarian', from: { slot: 'weapon' } },
    });
    const back = putBackTo(s);
    expect(back).toEqual({ worn: false, aside: 'personal' });
    expect(s.stashTabs.barbarian).toContain(azurewrath);
    expect(putBackLine('Azurewrath', back.aside!)).toBe('Azurewrath went to your personal stash tab');
  });

  test('a shared tab is named by the number its button shows (HOR-7065)', () => {
    const r = ring();
    const s = save({
      inventoryByClass: { druid: filled(40, INVENTORY) },
      stashTabs: { druid: filled(120, STASH) },
      cursor: { item: r, cls: 'druid', from: { grid: 'inventory', x: 0, y: 0 } },
    });
    const back = putBackTo(s);
    expect(back.aside).toBe('shared1');
    expect(putBackLine('Fine Ring', back.aside!)).toBe('Fine Ring went to the stash, shared tab 1');
  });

  test('from a slot into the inventory, the line says so', () => {
    const helm = item('Cap', 'head');
    const s = save({ equippedByClass: { barbarian: { head: item('Cap', 'head') } }, cursor: { item: helm, cls: 'barbarian', from: { slot: 'head' } } });
    const back = putBackTo(s);
    expect(back.aside).toBe('inventory');
    expect(putBackLine('Fine Cap', back.aside!)).toBe('Fine Cap went to your inventory');
  });

  test('with no room anywhere, the line says it waits for room', () => {
    const r = ring();
    const s = save({
      inventoryByClass: { druid: filled(40, INVENTORY) },
      stashTabs: { druid: filled(120, STASH), ...Object.fromEntries(SHARED_TABS.map((tab) => [tab, filled(120, STASH)])) },
      cursor: { item: r, cls: 'druid', from: { grid: 'inventory', x: 0, y: 0 } },
    });
    const back = putBackTo(s);
    expect(back.aside).toBeNull();
    expect(s.inventoryByClass.druid).toContain(r);
    expect(putBackLine('Fine Ring', back.aside!)).toBe("No room anywhere for Fine Ring: it shows up once there's room");
  });

  test('back on its slot or its own cells, nothing is said', () => {
    const helm = item('Cap', 'head');
    const s = save({ cursor: { item: helm, cls: 'barbarian', from: { slot: 'head' } } });
    expect(putBackTo(s)).toEqual({ worn: true });
    const r = ring();
    s.cursor = { item: r, cls: 'barbarian', from: { grid: 'inventory', x: 3, y: 2 } };
    expect(putBackTo(s)).toEqual({ worn: false });
  });
});
