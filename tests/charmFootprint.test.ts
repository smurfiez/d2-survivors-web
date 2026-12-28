// HOR-6129: an item held over free cells of the Charms window lit them green (D2's "it goes here"), and the drop then
// refused it with "I can't": a ring, or a second Gheed's Fortune. The tint asked only whether the item fit the cells;
// the drop also asks charmRefusal. Both now ask it, and the cells light red, as D2 lights a grid where an item can't go.
import { beforeEach, describe, expect, test } from 'vitest';
import { footprintBlocked } from '../src/game/character.ts';
import { CHARMS, dropAt } from '../src/game/itemGrid.ts';
import type { Item } from '../src/game/items.ts';
import { charmRefusal, gridItems, loadSave, type Save } from '../src/game/meta.ts';

const KEY = 'd2-survivors/save/v1';
let ids = 0;
const charm = (base: 'Small Charm' | 'Grand Charm', extra: Partial<Item> = {}): Item => ({ id: `fp${++ids}`, base, type: 'charm', rarity: 'magic', name: base, level: 30, mods: [], ...extra });
const gheed = () => charm('Grand Charm', { rarity: 'unique', name: "Gheed's Fortune", mods: [{ stat: 'magicFind', value: 30 }] });
const ring = (): Item => ({ id: `fp${++ids}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 3, mods: [] });

let save: Save;
beforeEach(() => {
  localStorage.removeItem(KEY);
  save = loadSave('barbarian');
  // The reporter's window: Gheed's Fortune in its first column.
  gridItems(save, 'barbarian', 'charms').push({ ...gheed(), at: { x: 0, y: 0 } });
});

/** Whether the Charms window's cells at `cell` light red under `item`, as the screen asks it. */
const blocked = (item: Item, cell: { x: number; y: number }) => {
  const drop = dropAt(gridItems(save, 'barbarian', 'charms'), item, cell, CHARMS);
  return footprintBlocked(drop.fits, () => !!charmRefusal(save, 'barbarian', item, drop.fits ? drop.swap : null));
};

describe("the Charms window's tint under the item in hand", () => {
  test('lights red under a ring over free cells, which the drop refuses', () => {
    expect(blocked(ring(), { x: 3, y: 0 })).toBe(true);
  });

  test("lights red under a second Gheed's Fortune over free cells, and green over the first, which it swaps", () => {
    expect(blocked(gheed(), { x: 2, y: 0 })).toBe(true);
    expect(blocked(gheed(), { x: 0, y: 0 })).toBe(false);
  });

  test('lights green under a small charm over free cells, or over the one charm it swaps', () => {
    expect(blocked(charm('Small Charm'), { x: 4, y: 3 })).toBe(false);
    gridItems(save, 'barbarian', 'charms').push({ ...charm('Small Charm'), at: { x: 1, y: 0 } });
    expect(blocked(charm('Grand Charm'), { x: 1, y: 0 })).toBe(false);
  });

  test('the old rule, the cells alone, lit the ring and the second Gheed green: they fit', () => {
    const items = gridItems(save, 'barbarian', 'charms');
    expect(dropAt(items, ring(), { x: 3, y: 0 }, CHARMS).fits).toBe(true);
    expect(dropAt(items, gheed(), { x: 2, y: 0 }, CHARMS).fits).toBe(true);
  });

  test("a grid with no charm rule lights red only where the item doesn't fit", () => {
    expect(footprintBlocked(true)).toBe(false);
    expect(footprintBlocked(false)).toBe(true);
  });
});
