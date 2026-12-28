// A mercenary's gear is never lost (HOR-2347): a new hire of the type a class keeps hands back what the old one wore,
// to the hero's inventory, else the stash, else waiting on the personal tab; a dismissal, a fall and a resurrection
// keep it on him.
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { activeMerc, gearOf, hire, mercFell, resurrect, takeBack, type MercRecord } from '../src/game/hire.ts';
import { INVENTORY, settle, SHARED_TABS, STASH } from '../src/game/itemGrid.ts';
import type { Item } from '../src/game/items.ts';
import { keepGear, stashItems, type Save } from '../src/game/meta.ts';

const emptySave = (changes: Partial<Save> = {}): Save => ({
  version: 10,
  gold: 100_000,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  ...changes,
});

let next = 0;
const gearPiece = (base: string, type: Item['type']): Item => ({ id: `g${next++}`, base, type, rarity: 'unique', name: base, level: 10, mods: [] });

/** A Rogue's four slots, each worn. */
const geared = (): MercRecord['worn'] => ({
  weapon: gearPiece('Long Bow', 'weapon'),
  head: gearPiece('Cap', 'head'),
  body: gearPiece('Quilted Armor', 'body'),
  shield: gearPiece('Buckler', 'shield'),
});

/** Every item the save holds anywhere: inventories, the stash, worn by heroes and by mercenaries. */
function everyItem(save: Save): Item[] {
  const bags = Object.values(save.inventoryByClass).flat();
  const worn = Object.values(save.equippedByClass).flatMap((set) => Object.values(set ?? {}));
  const mercs = Object.values(save.mercs ?? {}).flatMap((m) => Object.values(m?.hired ?? {}).flatMap((r) => gearOf(r)));
  return [...bags, ...stashItems(save), ...worn, ...mercs] as Item[];
}

/** A grid filled with 1×1 rings, every cell taken. */
const full = (columns: number, rows: number) =>
  Array.from({ length: columns * rows }, (_, i) => ({ ...gearPiece('Ring', 'ring'), at: { x: i % columns, y: Math.floor(i / columns) } }));

describe('a new hire of the type a class keeps (HOR-2347)', () => {
  test('hands back every item the old one wore, into the inventory', () => {
    const save = emptySave();
    hire(save, 'amazon', 'rogue', 3, (gear) => keepGear(save, 'amazon', gear));
    const worn = geared()!;
    activeMerc(save, 'amazon')!.record.worn = worn;
    const before = Object.values(worn);
    let place: string | null = null;
    expect(hire(save, 'amazon', 'rogue', 5, (gear) => (place = keepGear(save, 'amazon', gear)))).toBe(true);
    expect(place).toBe('inventory');
    expect(activeMerc(save, 'amazon')!.record).toEqual({ name: 5, picks: ['fireArrow', 'innerSight'] });
    const bag = save.inventoryByClass.amazon!;
    for (const item of before) expect(bag).toContain(item);
    // Each on a cell of its own, all shown.
    expect(settle(bag, INVENTORY).fits).toBe(true);
    expect(everyItem(save)).toHaveLength(4);
  });

  test('with the inventory full it goes to the stash, and with that full too it waits there, still kept', () => {
    const save = emptySave();
    save.inventoryByClass.amazon = full(INVENTORY.columns, INVENTORY.rows);
    hire(save, 'amazon', 'rogue', 3, () => {});
    activeMerc(save, 'amazon')!.record.worn = geared();
    let place: string | null = null;
    hire(save, 'amazon', 'rogue', 4, (gear) => (place = keepGear(save, 'amazon', gear)));
    expect(place).toBe('stash');
    expect(save.stashTabs.amazon).toHaveLength(4);

    // Every tab full as well: the gear still lands in the save, on the personal tab, shown once there's room.
    const crammed = emptySave();
    crammed.inventoryByClass.amazon = full(INVENTORY.columns, INVENTORY.rows);
    for (const tab of ['amazon', ...SHARED_TABS] as const) crammed.stashTabs[tab] = full(STASH.columns, STASH.rows);
    hire(crammed, 'amazon', 'rogue', 3, () => {});
    const worn = geared()!;
    activeMerc(crammed, 'amazon')!.record.worn = worn;
    const items = everyItem(crammed).length;
    hire(crammed, 'amazon', 'rogue', 4, (gear) => keepGear(crammed, 'amazon', gear));
    expect(everyItem(crammed)).toHaveLength(items);
    for (const item of Object.values(worn)) expect(crammed.stashTabs.amazon).toContain(item);
  });

  test('a mixed hand-back says both', () => {
    const save = emptySave();
    // A 2×3 hole in the bag: the Cap fits (it's the first that does), the rest goes to the stash.
    save.inventoryByClass.amazon = full(INVENTORY.columns, INVENTORY.rows).filter((r) => !(r.at.x < 2 && r.at.y < 3));
    hire(save, 'amazon', 'rogue', 3, () => {});
    activeMerc(save, 'amazon')!.record.worn = geared();
    let place: string | null = null;
    hire(save, 'amazon', 'rogue', 4, (gear) => (place = keepGear(save, 'amazon', gear)));
    expect(place).toBe('both');
    expect(everyItem(save).filter((i) => i.base !== 'Ring')).toHaveLength(4);
  });

  test('a hire with nothing worn hands nothing back; a hire the bank can’t pay keeps him, gear and all', () => {
    const save = emptySave();
    hire(save, 'amazon', 'rogue', 3, () => {});
    let called = false;
    hire(save, 'amazon', 'rogue', 4, () => (called = true));
    expect(called).toBe(false);
    activeMerc(save, 'amazon')!.record.worn = geared();
    save.gold = 0;
    expect(hire(save, 'amazon', 'rogue', 5, () => (called = true))).toBe(false);
    expect(called).toBe(false);
    expect(gearOf(activeMerc(save, 'amazon')!.record)).toHaveLength(4);
  });
});

describe('a dismissal, a fall and a resurrection keep his gear on him', () => {
  test('dismissed for another type, he waits with Kashya in his gear and comes back in it', () => {
    const save = emptySave();
    save.hireOpen = 2;
    hire(save, 'paladin', 'rogue', 3, () => {});
    const worn = geared()!;
    activeMerc(save, 'paladin')!.record.worn = worn;
    hire(save, 'paladin', 'desert', 1, () => {
      throw new Error('another type hands nothing back');
    });
    expect(save.mercs!.paladin!.hired.rogue!.worn).toBe(worn);
    expect(takeBack(save, 'paladin', 'rogue')).toBe(true);
    expect(activeMerc(save, 'paladin')!.record.worn).toEqual(worn);
    expect(everyItem(save)).toHaveLength(4);
  });

  test('fallen, and resurrected at Kashya’s, he still wears all of it', () => {
    const save = emptySave();
    hire(save, 'necromancer', 'rogue', 3, () => {});
    const worn = geared()!;
    activeMerc(save, 'necromancer')!.record.worn = worn;
    mercFell(save, 'necromancer');
    expect(gearOf(activeMerc(save, 'necromancer')!.record)).toEqual(Object.values(worn));
    expect(resurrect(save, 'necromancer', 30)).toBe(true);
    expect(activeMerc(save, 'necromancer')!.record).toMatchObject({ worn });
    expect(everyItem(save)).toHaveLength(4);
  });
});
