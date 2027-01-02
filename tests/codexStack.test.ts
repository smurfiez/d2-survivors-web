// Stackable Horadric Codex: Codexes stack to 99 like essences, read one at a time, sell as a stack, and pickup/toStash
// merge them (docs/reference/items.md, docs/superpowers/specs/2027-01-02-codex-stack-gems-tab-design.md §A).
import { describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { INVENTORY, roomFor, STASH } from '../src/game/itemGrid.ts';
import { describeItem, fillStacks, isStackable, makeEssence, readItem, sameStack, sellPrice, STACK_MOST, stackCount, type Item } from '../src/game/items.ts';
import { freshSave, useSaveStore, type Save } from '../src/game/meta.ts';
import { codexItem, isCodex, standardItem } from '../src/game/questItems.ts';
import { commit as apply } from '../src/game/saveActions.ts';

vi.mock('../src/game/audio.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/audio.ts')>()), speak: () => {}, itemSound: () => {} }));

const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const at = (item: Item, x = 0, y = 0): Item => ({ ...item, at: { x, y } });
const stackOf = (count: number, id = 'c1'): Item => ({ ...codexItem(), id, count });

describe('Codex stack item model', () => {
  test('readItem reads a Codex count: whole 2..99, capped at STACK_MOST, ignored below 2 or malformed', () => {
    expect(readItem(json({ ...codexItem(), count: 7 }))?.count).toBe(7);
    expect(readItem(json({ ...codexItem(), count: 100 }))?.count).toBe(STACK_MOST);
    for (const count of [1, 0, 1.5, '3']) {
      const read = readItem(json({ ...codexItem(), count }));
      expect(read, String(count)).not.toBeNull();
      expect('count' in (read as Item), String(count)).toBe(false);
    }
    expect('count' in (readItem(json({ ...standardItem(), count: 7 })) as Item)).toBe(false);
  });

  test('sameStack and isStackable: Codexes stack with Codexes, essences by base, never across kinds', () => {
    expect(sameStack(codexItem(), codexItem())).toBe(true);
    expect(sameStack(codexItem(), standardItem())).toBe(false);
    expect(sameStack(codexItem(), makeEssence(1))).toBe(false);
    expect(sameStack(makeEssence(1), makeEssence(1))).toBe(true);
    expect(isStackable(codexItem())).toBe(true);
    expect(isStackable(makeEssence(1))).toBe(true);
    expect(isStackable(standardItem())).toBe(false);
    expect(isStackable({ base: 'Cap', type: 'head' } as Pick<Item, 'type' | 'base'>)).toBe(false);
  });

  test('fillStacks merges into stacks with room in order and leaves the remainder on the incoming item', () => {
    const target = stackOf(95, 'c1');
    const incoming = stackOf(10, 'c2');
    expect(fillStacks([target], incoming)).toBe(6);
    expect(stackCount(target)).toBe(99);
    expect(stackCount(incoming)).toBe(6);

    const first = stackOf(90, 'c1');
    const second = stackOf(90, 'c2');
    const third = stackOf(18, 'c3');
    expect(fillStacks([first, second], third)).toBe(0);
    expect(stackCount(first)).toBe(99);
    expect(stackCount(second)).toBe(99);
    expect('count' in third).toBe(false);
  });

  test('describeItem shows the Codex Quantity line always, and at 1 too', () => {
    const three = describeItem(stackOf(3));
    expect(three.lines).toContainEqual({ text: 'Quantity: 3', implicit: true, unusable: false });
    const one = describeItem(at(codexItem()));
    expect(one.lines).toContainEqual({ text: 'Quantity: 1', implicit: true, unusable: false });
    expect(isCodex(codexItem())).toBe(true);
  });

  test('sellPrice multiplies a Codex stack by its count', () => {
    expect(sellPrice(stackOf(3))).toBe(sellPrice(codexItem()) * 3);
  });
});

describe('Codex reading, pickup merge and stash transfer', () => {
  const fresh = (): Save => freshSave(false, 1);
  const bagOf = (save: Save) => (save.inventoryByClass.sorceress ??= []);
  const points = (save: Save) => save.skillMods?.sorceress?.points ?? 0;

  test('readCodex reads one off a stack, removes the last, and refuses at the most points leaving the stack', () => {
    const save = fresh();
    const codex = at(stackOf(3, 'c1'));
    bagOf(save).push(codex);
    let r = apply(save, { kind: 'readCodex', cls: 'sorceress', item: 'c1', seed: 1 });
    expect(r.ok).toBe(true);
    expect(points(save)).toBe(1);
    const after = bagOf(save).find((it) => it.id === 'c1')!;
    expect(after.count).toBe(2);

    r = apply(save, { kind: 'readCodex', cls: 'sorceress', item: 'c1', seed: 2 });
    expect(r.ok).toBe(true);
    expect(points(save)).toBe(2);
    expect('count' in bagOf(save).find((it) => it.id === 'c1')!).toBe(false);

    r = apply(save, { kind: 'readCodex', cls: 'sorceress', item: 'c1', seed: 3 });
    expect(r.ok).toBe(true);
    expect(points(save)).toBe(3);
    expect(bagOf(save).some((it) => it.id === 'c1')).toBe(false);

    const full = fresh();
    const kept = at(stackOf(4, 'c2'));
    bagOf(full).push(kept);
    full.skillMods = { sorceress: { points: 10, on: {} } };
    r = apply(full, { kind: 'readCodex', cls: 'sorceress', item: 'c2', seed: 4 });
    expect(r).toMatchObject({ ok: false, error: 'rule' });
    expect(bagOf(full)[0].count).toBe(4);
  });

  test('toStash joins a Codex stack with room first, even when no cell is free, and places a partial remainder in a cell', () => {
    const save = fresh();
    const bag = bagOf(save);
    bag.push(at(stackOf(2, 'c1'), 0, 0));
    const tab: Item[] = [];
    for (let y = 0; y < STASH.rows; y++) for (let x = 0; x < STASH.columns; x++) {
      if (x === 0 && y === 0) continue;
      tab.push({ id: `r${x}-${y}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level: 1, mods: [], at: { x, y } });
    }
    tab.push(at(stackOf(97, 's1'), 0, 0));
    save.stashTabs.shared1 = tab;
    let r = apply(save, { kind: 'toStash', cls: 'sorceress', item: 'c1', page: 'shared1', seed: 1 });
    expect(r.ok).toBe(true);
    expect(tab.find((it) => it.id === 's1')!.count).toBe(99);
    expect(bag.some((it) => it.id === 'c1')).toBe(false);
    expect(tab.some((it) => it.id === 'c1')).toBe(false);

    const partial = fresh();
    const pbag = bagOf(partial);
    pbag.push(at(stackOf(3, 'c2'), 0, 0));
    partial.stashTabs.shared1 = [at(stackOf(98, 's2'), 0, 0)];
    r = apply(partial, { kind: 'toStash', cls: 'sorceress', item: 'c2', page: 'shared1', seed: 2 });
    expect(r.ok).toBe(true);
    expect(partial.stashTabs.shared1![0].count).toBe(99);
    expect(pbag).toEqual([]);
    const placed = partial.stashTabs.shared1!.find((it) => it.id === 'c2')!;
    expect(placed.count).toBe(2);
    expect(placed.at).toBeDefined();
  });
});

describe('Game.carry merges a Codex pickup into a stack', () => {
  const fresh = (): Save => freshSave(false, 1);

  test('joins a stack, fills to 99 and places a new stack, or refuses with no room leaving the save unchanged', async () => {
    const writes: Save[] = [];
    const save = fresh();
    const bag = (save.inventoryByClass.sorceress ??= []);
    bag.push(at(stackOf(2, 'c1'), 0, 0));
    let game: Record<string, any>;
    try {
      useSaveStore({ load: () => save, write: (s) => writes.push(s) });
      (globalThis as Record<string, unknown>).window ??= globalThis;
      const mod = await import('../src/game/Game.ts');
      const banners: string[] = [];
      // The dynamic import in the setup test only runs with the tables present; build the bare game here too.
      game = Object.create(mod.Game.prototype) as Record<string, any>;
      Object.assign(game, {
        save,
        art: {},
        world: { player: { cls: 'sorceress' } },
        hud: { banner: (text: string) => banners.push(text), hintInventory: () => {}, charLine: () => {}, refuse: () => {} },
        refilter: () => {},
      });
      expect(game.carry(codexItem())).toBe(true);
      expect(bag).toHaveLength(1);
      expect(bag[0].count).toBe(3);
      expect(writes.length).toBeGreaterThan(0);
      // A Codex that joins a stack still announces itself once, as a fresh stack does.
      expect(banners).toHaveLength(1);
      expect(banners[0]).toContain('Horadric Codex');

      bag[0].count = 99;
      expect(game.carry(codexItem())).toBe(true);
      expect(bag).toHaveLength(2);
      expect(bag[1].base).toBe(codexItem().base);
      expect('count' in bag[1]).toBe(false);
    } finally {
      useSaveStore(null);
    }
  });

  test('no room returns false and leaves the save unchanged', async () => {
    const save = fresh();
    (globalThis as Record<string, unknown>).window ??= globalThis;
    const mod = await import('../src/game/Game.ts');
    const bag = (save.inventoryByClass.sorceress ??= []);
    for (let y = 0; y < INVENTORY.rows; y++) for (let x = 0; x < INVENTORY.columns; x++) bag.push({ id: `r${x}-${y}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of the Fox', level: 1, mods: [], at: { x, y } });
    expect(roomFor(bag, codexItem(), INVENTORY)).toBeNull();
    const game = Object.create(mod.Game.prototype) as Record<string, any>;
    Object.assign(game, {
      save,
      art: {},
      world: { player: { cls: 'sorceress' } },
      hud: { banner: () => {}, hintInventory: () => {}, charLine: () => {}, refuse: () => {} },
      refilter: () => {},
    });
    const before = JSON.stringify(save);
    try {
      useSaveStore({ load: () => save, write: () => {} });
      expect(game.carry(codexItem())).toBe(false);
    } finally {
      useSaveStore(null);
    }
    expect(JSON.stringify(save)).toBe(before);
  });
});

describe('Online codex stack rules', () => {
  test('countFault allows a Codex count 2..99 only, and a non-stackable count is still refused', async () => {
    const { countFault, onlineItemFault } = await import('../src/game/online/itemCheck.ts');
    for (const count of [2, 99]) expect(countFault({ ...codexItem(), count }), String(count)).toBeNull();
    for (const count of [1, 0, 100, 2.5]) expect(countFault({ ...codexItem(), count }), String(count)).toBe('count');
    expect(countFault({ ...standardItem(), count: 2 })).toBe('count');
    expect(countFault({ ...makeEssence(1), count: 2 })).toBeNull();
    expect(countFault({ ...makeEssence(1), count: 1 })).toBe('count');
    // The full online item check accepts an honest Codex stack.
    expect(onlineItemFault({ ...codexItem(), id: 'cstack0000000001', count: 3 })).toBeNull();
  });

  test('runWriteFault accepts reading one off a stack, refuses a point with no stack decrease, and honours the run found Codex', async () => {
    const { runWriteFault } = await import('../src/game/online/serverRules.ts');
    const base = (): Save => {
      const save = freshSave(false, 1);
      save.inventoryByClass = { sorceress: [at(stackOf(3, 'c1'))] };
      return save;
    };
    const withPoints = (save: Save, points: number): Save => {
      const after = structuredClone(save);
      after.skillMods = { sorceress: { points, on: {} } };
      return after;
    };
    // One read off the stack: count 3 -> 2, one point.
    {
      const before = base();
      const after = withPoints(before, 1);
      after.inventoryByClass.sorceress![0].count = 2;
      expect(runWriteFault(before, after, 'sorceress')).toBeNull();
    }
    // One point with the stack unchanged: refused.
    {
      const before = base();
      const after = withPoints(before, 1);
      expect(runWriteFault(before, after, 'sorceress')).toMatch(/Codex read/);
    }
    // A stack split into a new item id changes no total Codex count: no read credited.
    {
      const before = base();
      const after = withPoints(before, 1);
      after.inventoryByClass.sorceress = [at(stackOf(2, 'c1')), at({ ...codexItem(), id: 'c2' }, 4, 0)];
      expect(runWriteFault(before, after, 'sorceress')).toMatch(/Codex read/);
    }
    // The last book removed, one point.
    {
      const before = base();
      before.inventoryByClass.sorceress![0].count = 1;
      const after = withPoints(before, 1);
      after.inventoryByClass.sorceress = [];
      expect(runWriteFault(before, after, 'sorceress')).toBeNull();
    }
    // Two points from one book: refused.
    {
      const before = base();
      before.inventoryByClass.sorceress = [at(stackOf(1, 'c1'))];
      const after = withPoints(before, 2);
      after.inventoryByClass.sorceress = [];
      expect(runWriteFault(before, after, 'sorceress')).toMatch(/Codex read/);
    }
    // A run that found one: start stack 1 removed and a new Codex held, or the found one read too.
    {
      const before = base();
      before.inventoryByClass.sorceress = [at(stackOf(1, 'c1'))];
      const after = withPoints(before, 1);
      after.inventoryByClass.sorceress = [];
      expect(runWriteFault(before, after, 'sorceress', { start: before, found: 1 })).toBeNull();
      const afterHeld = withPoints(before, 0);
      afterHeld.inventoryByClass.sorceress = [at(stackOf(1, 'new-codex'), 2, 2)];
      expect(runWriteFault(before, afterHeld, 'sorceress', { start: before, found: 1 })).toBeNull();
    }
  });
});
