// HOR-8811: Charsi hands a crafted item over as soon as its run ended won and isn't refused; a later refusal takes it
// back off the server's save, wherever it lies (craftTakeBack.ts takeCraftedItem), and a cleared run gives it back
// (giveCraftedItemBack). The pure halves; online/test/craft.test.ts plays the server's.
import { describe, expect, it } from 'vitest';
import { freshSave, type Save } from '../src/game/meta.ts';
import type { Item } from '../src/game/items.ts';
import { giveCraftedItemBack, takeCraftedItem } from '../src/game/online/craftTakeBack.ts';
import { itemsOf } from '../src/game/online/runPatch.ts';

const CLS = 'sorceress';
const crafted = (extra: Partial<Item> = {}): Item => ({ id: 'craftedaaaaaaaaa', base: 'Cap', type: 'helm', rarity: 'crafted', name: 'Cap', level: 905, mods: [], ...extra }) as Item;
const jewel = (id: string): Item => ({ id, base: 'Jewel', type: 'jewel', rarity: 'magic', name: 'Ruby Jewel', level: 30, mods: [{ stat: 'strength', value: 5 }] }) as unknown as Item;
const other = (id: string, at = { x: 4, y: 0 }): Item => ({ id, base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [], at }) as Item;
const fresh = () => freshSave(false, 1) as Save;
const holds = (save: Save, id: string) => itemsOf(save).has(id);

describe('takeCraftedItem (HOR-8811)', () => {
  it('takes it from her inventory, leaving the rest, on a copy', () => {
    const save = fresh();
    save.inventoryByClass = { [CLS]: [crafted({ at: { x: 0, y: 0 } }), other('swordaaaaaaaaaaa')] };
    const out = takeCraftedItem(save, CLS, 'craftedaaaaaaaaa');
    expect(out.item).toMatchObject({ id: 'craftedaaaaaaaaa', rarity: 'crafted' });
    expect(out.where).toEqual(['inventoryByClass.sorceress']);
    expect(holds(out.save, 'craftedaaaaaaaaa')).toBe(false);
    expect(holds(out.save, 'swordaaaaaaaaaaa')).toBe(true);
    // The save handed in is never changed.
    expect(holds(save, 'craftedaaaaaaaaa')).toBe(true);
  });

  it.each([
    ['her personal stash tab', (s: Save, it: Item) => (s.stashTabs = { ...s.stashTabs, [CLS]: [it] }), `stashTabs.${CLS}`],
    ['a shared tab, as another hero moved it', (s: Save, it: Item) => (s.stashTabs = { ...s.stashTabs, shared3: [it] }), 'stashTabs.shared3'],
    ['another hero inventory', (s: Save, it: Item) => (s.inventoryByClass = { barbarian: [it] }), 'inventoryByClass.barbarian'],
    ['worn', (s: Save, it: Item) => (s.equippedByClass = { [CLS]: { head: it } }), `equippedByClass.${CLS}.head`],
    ['a weapon set put away', (s: Save, it: Item) => (s.weaponSets = { [CLS]: { active: 1, other: { weapon: it } } } as unknown as Save['weaponSets']), `weaponSets.${CLS}.other.weapon`],
    ["her mercenary's", (s: Save, it: Item) => (s.mercs = { [CLS]: { active: 'rogue', hired: { rogue: { gear: { head: it } } } } } as unknown as Save['mercs']), `mercs.${CLS}.hired.rogue.gear.head`],
    ['in the hand', (s: Save, it: Item) => (s.cursor = { item: it, cls: CLS, from: { grid: 'inventory', x: 0, y: 0 } } as unknown as Save['cursor']), 'the hand'],
    ["Charsi's Buy Back", (s: Save, it: Item) => (s.sold = [{ item: other('soldaaaaaaaaaaaa'), cls: CLS }, { item: it, cls: CLS }]), "Charsi's Buy Back"],
  ])('takes it from %s', (_name, place, where) => {
    const save = fresh();
    place(save, crafted({ forge: undefined }));
    const out = takeCraftedItem(save, CLS, 'craftedaaaaaaaaa');
    expect(out.item).toMatchObject({ id: 'craftedaaaaaaaaa' });
    expect(out.where).toEqual([where]);
    expect(holds(out.save, 'craftedaaaaaaaaa')).toBe(false);
    if (where === 'the hand') expect(out.save.cursor).toBeUndefined();
    if (where === "Charsi's Buy Back") expect(out.save.sold).toEqual([{ item: other('soldaaaaaaaaaaaa'), cls: CLS }]);
  });

  it('takes a tempered, socketed one by its id, and gives her its jewels where there is room', () => {
    const save = fresh();
    save.equippedByClass = { [CLS]: { head: crafted({ sockets: 2, socketed: [jewel('jewelaaaaaaaaaaa'), jewel('jewelbbbbbbbbbbb')], forge: { tries: 3 } } as Partial<Item>) } };
    const out = takeCraftedItem(save, CLS, 'craftedaaaaaaaaa');
    expect(out.jewels).toBe(2);
    expect(out.item).not.toHaveProperty('socketed');
    expect(out.item).toMatchObject({ forge: { tries: 3 } });
    expect((out.save.inventoryByClass[CLS] ?? []).map((i) => i.id).sort()).toEqual(['jewelaaaaaaaaaaa', 'jewelbbbbbbbbbbb']);
    expect(out.save.equippedByClass[CLS]?.head).toBeUndefined();
  });

  it('is nowhere once salvaged or sold off the Buy Back page: nothing changes', () => {
    const save = fresh();
    save.inventoryByClass = { [CLS]: [other('swordaaaaaaaaaaa')] };
    const out = takeCraftedItem(save, CLS, 'craftedaaaaaaaaa');
    expect(out).toMatchObject({ item: null, where: [], jewels: 0 });
    expect(out.save).toEqual(save);
  });

  it("never touches the craft record's id or the shops' wares", () => {
    const save = fresh();
    save.crafts = { [CLS]: { seed: 1, magicFind: 0, steps: [], claimed: 'craftedaaaaaaaaa', at: 5 } };
    const out = takeCraftedItem(save, CLS, 'craftedaaaaaaaaa');
    expect(out.item).toBeNull();
    expect(out.save.crafts).toEqual(save.crafts);
  });
});

describe('giveCraftedItemBack (HOR-8811)', () => {
  it('puts it back in her inventory, then her stash; once only', () => {
    const save = fresh();
    save.inventoryByClass = { [CLS]: [crafted({ at: { x: 0, y: 0 } })] };
    const took = takeCraftedItem(save, CLS, 'craftedaaaaaaaaa');
    const back = giveCraftedItemBack(took.save, CLS, took.item!);
    expect(back.placed).toBe(true);
    expect(back.save.inventoryByClass[CLS]?.map((i) => i.id)).toEqual(['craftedaaaaaaaaa']);
    // Given back again (a retry): never made twice.
    const again = giveCraftedItemBack(back.save, CLS, took.item!);
    expect([...itemsOf(again.save).values()].filter((x) => x.item.id === 'craftedaaaaaaaaa').map((x) => x.count)).toEqual([1]);
  });

  // HOR-9278: an item taken off Charsi's Buy Back was sold, its gold paid. Back in the stash it sold again for 2010.
  it("an item taken off Charsi's Buy Back goes back on Buy Back, never into her inventory or stash (HOR-9278)", () => {
    const save = fresh();
    save.inventoryByClass = { [CLS]: [other('swordaaaaaaaaaaa')] };
    save.sold = [{ item: other('soldaaaaaaaaaaaa'), cls: CLS }, { item: crafted(), cls: 'barbarian' }];
    const took = takeCraftedItem(save, CLS, 'craftedaaaaaaaaa');
    expect(took.where).toEqual(["Charsi's Buy Back"]);
    expect(took.soldBy).toBe('barbarian');
    const back = giveCraftedItemBack(took.save, CLS, took.item!, took.soldBy);
    expect(back.placed).toBe(true);
    expect(back.save.sold?.map((s) => [s.item.id, s.cls])).toEqual([['craftedaaaaaaaaa', 'barbarian'], ['soldaaaaaaaaaaaa', CLS]]);
    expect(back.save.inventoryByClass[CLS]?.map((i) => i.id)).toEqual(['swordaaaaaaaaaaa']);
    expect(Object.values(back.save.stashTabs ?? {}).flat().some((i) => (i as Item).id === 'craftedaaaaaaaaa')).toBe(false);
    expect(back.save.gold).toBe(save.gold);
    // Given back again (a retry): never twice.
    const again = giveCraftedItemBack(back.save, CLS, took.item!, took.soldBy);
    expect([...itemsOf(again.save).values()].filter((x) => x.item.id === 'craftedaaaaaaaaa').map((x) => x.count)).toEqual([1]);
  });

  it('one found on Buy Back and elsewhere too goes back the usual way: the copy elsewhere was never sold', () => {
    const save = fresh();
    save.inventoryByClass = { [CLS]: [crafted({ at: { x: 0, y: 0 } })] };
    save.sold = [{ item: crafted(), cls: CLS }];
    const took = takeCraftedItem(save, CLS, 'craftedaaaaaaaaa');
    expect(took.soldBy).toBeNull();
    const back = giveCraftedItemBack(took.save, CLS, took.item!, took.soldBy);
    expect(back.save.sold).toBeUndefined();
    expect(back.save.inventoryByClass[CLS]?.map((i) => i.id)).toEqual(['craftedaaaaaaaaa']);
  });

  it('waits where neither her inventory nor any stash tab has room', () => {
    const save = fresh();
    // Every cell filled, an item of a cell each (INVENTORY 10×4, each tab 10×12).
    let n = 0;
    const fill = (columns: number, rows: number) =>
      Array.from({ length: columns * rows }, (_, i) => ({ ...other(`fill${String(n++).padStart(12, '0')}`), base: 'Fill', at: { x: i % columns, y: Math.floor(i / columns) } }) as Item);
    save.inventoryByClass = { [CLS]: fill(10, 4) };
    save.stashTabs = Object.fromEntries([CLS, 'shared1', 'shared2', 'shared3', 'shared4', 'shared5', 'shared6'].map((tab) => [tab, fill(10, 12)])) as Save['stashTabs'];
    const back = giveCraftedItemBack(save, CLS, crafted() as unknown as Record<string, unknown>);
    expect(back.placed).toBe(false);
    expect(holds(back.save, 'craftedaaaaaaaaa')).toBe(false);
  });
});
