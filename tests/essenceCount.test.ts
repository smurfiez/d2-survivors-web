// HOR-8315: the essences kept in a count of their own off the grids (essences.ts), as the keys are: a save from before
// has its stacks moved in once (SAVE_VERSION 21), nothing lost or made; the camp's actions, the Forge and Tools of the
// Trade read and spend the count; online, a run writes it and the server holds it to essences alone, 99 a stack, and
// the refused run's takeback finds it.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { DESTRUCTION_ESSENCE, ESSENCE, HATRED_ESSENCE, makeEssence, rollBase, stackCount, TERROR_ESSENCE, type Item } from '../src/game/items.ts';
import { buyBack, buryHero, ESSENCE_COUNT_VERSION, freshSave, putBack, readSaveCode, SAVE_VERSION, saveCode, sellTo, soldItems, upgradeSave, type Save } from '../src/game/meta.ts';
import { essenceCount, essenceRow, intoCount, moveEssencesIn, readEssences, spendFromCount } from '../src/game/essences.ts';
import { commit as apply } from '../src/game/saveActions.ts';
import { essencesOf, giveEssences, spendEssences } from '../src/game/forgeAnvil.ts';
import { craftEssences, spendCraftEssence } from '../src/game/craftSave.ts';
import { essencesIn, forbidden, gainsOf } from '../src/game/online/runPatch.ts';
import { countFault, runWriteFault, serverRules } from '../src/game/online/serverRules.ts';
import { giveEssencesBack, takeEssences } from '../src/game/online/refusedItems.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;
beforeAll(() => useItemStats(tables));
afterAll(() => useItemStats(null));

const stack = (base: Parameters<typeof makeEssence>[2], count: number, id: string, at?: { x: number; y: number }): Item => ({ ...makeEssence(60, count, base), id, ...(at && { at }) });
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const sums = (save: unknown) => essencesIn(save);
const fresh = () => freshSave(false, 1);

/** A version 20 save: essence stacks in two heroes' bags, the personal and a shared tab, the hand, and gear beside them. */
function oldSave(): Record<string, unknown> {
  const save = fresh();
  save.inventoryByClass = {
    amazon: [stack(TERROR_ESSENCE, 40, 'a1', { x: 0, y: 0 }), stack(ESSENCE, 3, 'a2', { x: 1, y: 0 }), { ...rollBase('Cap', 'rare', 60, 90), id: 'cap1', at: { x: 2, y: 0 } }],
    sorceress: [stack(TERROR_ESSENCE, 99, 's1', { x: 0, y: 0 }), stack(HATRED_ESSENCE, 2, 's2', { x: 1, y: 0 })],
  };
  save.stashTabs = { amazon: [stack(DESTRUCTION_ESSENCE, 5, 'p1', { x: 0, y: 0 })], shared2: [stack(TERROR_ESSENCE, 7, 'h1', { x: 4, y: 4 })] };
  save.cursor = { item: stack(ESSENCE, 1, 'c1'), cls: 'amazon', from: { grid: 'inventory', x: 5, y: 0 } };
  return { ...json(save), version: 20 };
}

describe.skipIf(!tables)('a save from before the count (SAVE_VERSION 21)', () => {
  it('has every essence stack on its grids and in the hand moved in once: the same sums, ids and counts, the grids holding none', () => {
    const raw = oldSave();
    const before = sums(raw);
    const { save, changed } = upgradeSave(json(raw), { lastClass: 'amazon', hc: false });
    expect(changed).toBe(true);
    expect(save.version).toBe(SAVE_VERSION);
    expect(ESSENCE_COUNT_VERSION).toBe(21);
    expect(sums(save)).toEqual(before);
    expect(sums(save)).toEqual({ [TERROR_ESSENCE]: 146, [ESSENCE]: 4, [HATRED_ESSENCE]: 2, [DESTRUCTION_ESSENCE]: 5 });
    expect(save.essences!.map((s) => [s.id, stackCount(s)]).sort()).toEqual([['a1', 40], ['a2', 3], ['c1', 1], ['h1', 7], ['p1', 5], ['s1', 99], ['s2', 2]]);
    expect(save.essences!.every((s) => s.at === undefined)).toBe(true);
    const onGrids = [...Object.values(save.inventoryByClass), ...Object.values(save.stashTabs)].flat().filter((it) => it?.type === 'essence');
    expect(onGrids).toEqual([]);
    expect(save.cursor).toBeUndefined();
    // The gear stays where it lay.
    expect(save.inventoryByClass.amazon!.map((it) => it.id)).toEqual(['cap1']);
  });

  it('moves nothing again once at version 21: a second read is the same save, and the device and the server make the same count', () => {
    const first = upgradeSave(json(oldSave()), { lastClass: 'amazon', hc: false }).save;
    const again = upgradeSave(json(first) as unknown as Record<string, unknown>, { lastClass: 'amazon', hc: false });
    expect(again.save.essences).toEqual(first.essences);
    const other = upgradeSave(json(oldSave()), { lastClass: 'sorceress', hc: false }).save;
    expect(other.essences).toEqual(first.essences);
  });

  it("keeps an older build's grid stacks and the count it kept as it was (a rollback): both into one count, nothing doubled", () => {
    const first = upgradeSave(json(oldSave()), { lastClass: 'amazon', hc: false }).save;
    // A build before plays it: the count is a field it keeps as it is; what it finds goes on her grid, and it writes 20.
    const played = { ...json(first), version: 20 } as unknown as Save;
    played.inventoryByClass.amazon!.push(stack(TERROR_ESSENCE, 6, 'n1', { x: 5, y: 1 }));
    const back = upgradeSave(json(played) as unknown as Record<string, unknown>, { lastClass: 'amazon', hc: false }).save;
    expect(sums(back)).toEqual({ ...sums(first), [TERROR_ESSENCE]: 152 });
    expect(back.inventoryByClass.amazon!.some((it) => it.type === 'essence')).toBe(false);
  });

  it("puts anything in the count that isn't an essence on the shared stash, never lost", () => {
    const raw = { ...json(fresh()), version: SAVE_VERSION, essences: [stack(TERROR_ESSENCE, 3, 'e1'), { ...rollBase('Cap', 'rare', 60, 90), id: 'cap2' }] };
    const { save } = upgradeSave(raw as unknown as Record<string, unknown>, { lastClass: 'amazon', hc: false });
    expect(save.essences!.map((s) => s.id)).toEqual(['e1']);
    expect(Object.values(save.stashTabs).flat().some((it) => it?.id === 'cap2')).toBe(true);
    expect(readEssences('nonsense').essences).toBeUndefined();
  });

  it("a save code carries the count, and an older code's stacks on its grids come in to it", async () => {
    const save = upgradeSave(json(oldSave()), { lastClass: 'amazon', hc: false }).save;
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && sums(read.save)).toEqual(sums(save));
    expect('save' in read && read.save.essences?.length).toBe(save.essences!.length);
  });
});

describe('the count', () => {
  it('takes a pickup onto a stack with room first, then a stack of its own; a stack past 99 is laid as stacks of 99', () => {
    const save = fresh();
    intoCount(save, stack(TERROR_ESSENCE, 98, 't1'));
    intoCount(save, stack(TERROR_ESSENCE, 3, 't2'));
    expect(save.essences!.map((s) => [s.id, stackCount(s)])).toEqual([['t1', 99], ['t2', 2]]);
    intoCount(save, stack(TERROR_ESSENCE, 250, 't3'));
    expect(essenceCount(save, TERROR_ESSENCE)).toBe(351);
    expect(save.essences!.every((s) => stackCount(s) <= 99)).toBe(true);
    expect(intoCount(save, { ...rollBase('Cap', 'rare', 60, 90), id: 'cap' })).toBe(false);
  });

  it('spends from its stacks, an emptied one gone, and refuses more than it holds', () => {
    const save = fresh();
    intoCount(save, stack(HATRED_ESSENCE, 2, 'h1'));
    expect(spendFromCount(save, HATRED_ESSENCE, 3)).toBe(false);
    expect(essenceCount(save, HATRED_ESSENCE)).toBe(2);
    expect(spendFromCount(save, HATRED_ESSENCE, 2)).toBe(true);
    expect(save.essences).toBeUndefined();
  });

  it('shows the four kinds beside the keys, each with its count, its box D2 Quantity line', () => {
    const save = fresh();
    intoCount(save, stack(ESSENCE, 4, 'l1'));
    const row = essenceRow(save);
    expect(row.map((r) => [r.base, r.count])).toEqual([[TERROR_ESSENCE, 0], [ESSENCE, 4], [HATRED_ESSENCE, 0], [DESTRUCTION_ESSENCE, 0]]);
    expect(row[1].stack?.id).toBe('l1');
    expect(row[0].stack).toBeNull();
    expect(row[1].lines.map((l) => l.text)).toContain('Quantity: 4');
  });
});

describe("the Forge and Tools of the Trade pay from the count", () => {
  it('the Forge counts and spends the Burning Essences, and its undo puts them back exactly', () => {
    const save = fresh();
    intoCount(save, stack(TERROR_ESSENCE, 5, 't1'));
    // One left on a grid by a forged batch is no essence of the Forge's.
    save.inventoryByClass.amazon = [stack(TERROR_ESSENCE, 50, 'g1', { x: 0, y: 0 })];
    expect(essencesOf(save, 'amazon')).toBe(5);
    const undo = spendEssences(save, 'amazon', 5)!;
    expect(essenceCount(save, TERROR_ESSENCE)).toBe(0);
    expect(spendEssences(save, 'amazon', 1)).toBeNull();
    undo();
    expect(save.essences!.map((s) => [s.id, stackCount(s)])).toEqual([['t1', 5]]);
  });

  it("a refund goes into the count whole: there's always room", () => {
    const save = fresh();
    expect(giveEssences(save, 'amazon', 120, true)).toBe(0);
    expect(essenceCount(save, TERROR_ESSENCE)).toBe(120);
  });

  it('Tools of the Trade counts and spends its two essences from the count', () => {
    const save = fresh();
    intoCount(save, stack(HATRED_ESSENCE, 3, 'h1'));
    intoCount(save, stack(DESTRUCTION_ESSENCE, 1, 'd1'));
    expect(craftEssences(save, 'barbarian')).toEqual({ hatred: 3, destruction: 1 });
    expect(spendCraftEssence(save, 'barbarian', DESTRUCTION_ESSENCE, 2)).toBe(false);
    expect(spendCraftEssence(save, 'barbarian', HATRED_ESSENCE, 2)).toBe(true);
    expect(craftEssences(save, 'barbarian')).toEqual({ hatred: 1, destruction: 1 });
  });
});

describe.skipIf(!tables)("Larzuk's Essence off the count (saveActions.ts)", () => {
  const act = (save: Save, body: Parameters<typeof apply>[1]) => apply(save, body);
  const withPlate = () => {
    const save = fresh();
    intoCount(save, stack(ESSENCE, 3, 'l1'));
    const plate: Item = { ...rollBase('Mage Plate', 'rare', 60, 90), id: 'plate', at: { x: 3, y: 0 } };
    save.inventoryByClass.amazon = [plate];
    return { save, plate };
  };

  it('lifted to use, one comes off the stack; put down on the plate it sockets it, one spent', () => {
    const { save, plate } = withPlate();
    expect(act(save, { kind: 'liftToUse', cls: 'amazon', item: 'l1', stash: false, seed: 1 }).ok).toBe(true);
    expect(save.cursor).toMatchObject({ from: { essences: true }, use: true });
    expect(essenceCount(save, ESSENCE)).toBe(2);
    expect(act(save, { kind: 'putDown', cls: 'amazon', grid: 'inventory', cell: { x: 3, y: 0 }, seed: 2 }).ok).toBe(true);
    expect(plate.sockets).toBeGreaterThan(0);
    expect(save.cursor).toBeUndefined();
    expect(essenceCount(save, ESSENCE)).toBe(2);
  });

  it('put down on empty cells, the Stash button or put back, it goes back into the count, never onto a grid', () => {
    const { save } = withPlate();
    for (const body of [
      { kind: 'putDown', cls: 'amazon', grid: 'inventory', cell: { x: 0, y: 0 } },
      { kind: 'putDown', cls: 'amazon', grid: 'shared1', cell: { x: 0, y: 0 } },
      { kind: 'moveHeld', cls: 'amazon', page: 'shared1' },
      { kind: 'putBack' },
    ] as const) {
      expect(act(save, { kind: 'liftToUse', cls: 'amazon', item: 'l1', stash: true, seed: 1 }).ok).toBe(true);
      expect(act(save, { ...body, seed: 3 } as Parameters<typeof apply>[1]).ok).toBe(true);
      expect(save.cursor).toBeUndefined();
      expect(essenceCount(save, ESSENCE)).toBe(3);
      expect([...save.inventoryByClass.amazon!, ...(save.stashTabs.shared1 ?? [])].some((it) => it.type === 'essence')).toBe(false);
    }
  });

  it('the stack of one is lifted whole; a Burning Essence is never lifted; a plain pick-up off the count is refused', () => {
    const save = fresh();
    intoCount(save, stack(ESSENCE, 1, 'l1'));
    intoCount(save, stack(TERROR_ESSENCE, 4, 't1'));
    expect(act(save, { kind: 'liftToUse', cls: 'amazon', item: 't1', stash: false, seed: 1 }).ok).toBe(false);
    expect(act(save, { kind: 'pickUp', cls: 'amazon', item: 'l1', from: { essences: true }, seed: 1 }).ok).toBe(false);
    expect(act(save, { kind: 'liftToUse', cls: 'amazon', item: 'l1', stash: false, seed: 1 }).ok).toBe(true);
    expect(save.cursor?.item.id).toBe('l1');
    expect(essenceCount(save, ESSENCE)).toBe(0);
    putBack(save);
    expect(essenceCount(save, ESSENCE)).toBe(1);
  });

  it("one in her hand from the count goes back to it as a Hardcore hero is buried, and one sold comes back into it", () => {
    const save = fresh();
    intoCount(save, stack(ESSENCE, 2, 'l1'));
    expect(act(save, { kind: 'liftToUse', cls: 'amazon', item: 'l1', stash: false, seed: 1 }).ok).toBe(true);
    buryHero(save, 'amazon');
    expect(essenceCount(save, ESSENCE)).toBe(2);
    save.gold = 1e6;
    const sold = stack(ESSENCE, 1, 'l9');
    sellTo(save, 'amazon', sold);
    const entry = soldItems(save).find((e) => e.item.id === 'l9')!;
    expect(buyBack(save, entry, 'amazon')).not.toBeNull();
    expect(essenceCount(save, ESSENCE)).toBe(3);
    expect(save.inventoryByClass.amazon?.some((it) => it.type === 'essence') ?? false).toBe(false);
  });
});

describe('online: a run writes the count, held to what play makes (HOR-8315)', () => {
  const rules = serverRules;
  it('any run may write the count, as the shared tabs', () => {
    expect(forbidden({ path: ['essences'], value: [] }, 'amazon')).toBeNull();
    expect(forbidden({ path: ['essences', '0', 'count'], value: 5 }, 'necromancer')).toBeNull();
  });

  it('an honest pickup into the count is a stack grown or one added, counted as items found and in the essences bound', () => {
    const before = fresh();
    intoCount(before, stack(TERROR_ESSENCE, 4, 't1'));
    const after = json(before);
    intoCount(after, stack(TERROR_ESSENCE, 2, 'drop1'));
    intoCount(after, stack(ESSENCE, 1, 'drop2'));
    expect(runWriteFault(before, after, 'amazon')).toBeNull();
    const gains = gainsOf(before, after, 'amazon');
    expect(gains.added.map((it) => it.id)).toEqual(['drop2']);
    expect(gains.stacked).toBe(2);
    expect(sums(after)).toEqual({ [TERROR_ESSENCE]: 6, [ESSENCE]: 1 });
  });

  it('refuses gear parked in the count, a stack past 99, and anything but a list', () => {
    const before = fresh();
    const gear = { ...json(before), essences: [{ ...rollBase('Cap', 'rare', 60, 90), id: 'cap' }] } as Save;
    expect(runWriteFault(before, gear, 'amazon')).toMatch(/^essences \(cap is no essence\)/);
    const big = { ...json(before), essences: [{ ...stack(TERROR_ESSENCE, 2, 't1'), count: 500 }] } as Save;
    expect(runWriteFault(before, big, 'amazon')).toMatch(/^essences \(t1: a stack of 500\)/);
    expect(countFault({})).toBe('not a list');
    expect(countFault(undefined)).toBeNull();
    // A save that already held one isn't the batch's doing.
    expect(runWriteFault(gear, gear, 'amazon')).toBeNull();
  });

  it("a forged count past what the run's bosses drop is a rise essencesIn reads, wherever it lies", () => {
    const before = fresh();
    const forged = json(before);
    intoCount(forged, stack(TERROR_ESSENCE, 99, 'f1'));
    expect(sums(forged)[TERROR_ESSENCE] - (sums(before)[TERROR_ESSENCE] ?? 0)).toBe(99);
    // A tier 10 Pit boss gives a handful, never 99.
    expect(rules.essencesMost(10, 1, 5)[TERROR_ESSENCE]).toBeLessThan(99);
  });

  it("the refused run's takeback finds its stack in the count, and gives back into it", () => {
    const save = { ...fresh(), version: SAVE_VERSION } as Save;
    intoCount(save, stack(TERROR_ESSENCE, 99, 'f1'));
    intoCount(save, stack(TERROR_ESSENCE, 10, 'h1'));
    const took = takeEssences(save, 'amazon', { base: TERROR_ESSENCE, id: 'f1', made: 2, want: 97 });
    expect(took.short).toBe(0);
    expect(essenceCount(took.save, TERROR_ESSENCE)).toBe(12);
    const back = giveEssencesBack(took.save, 'amazon', took.taken);
    expect(back.left).toEqual([]);
    expect(essenceCount(back.save, TERROR_ESSENCE)).toBe(109);
    expect(back.save.inventoryByClass.amazon ?? []).toEqual([]);
  });
});

describe('moveEssencesIn', () => {
  it('moves stacks from the Charms window and the Uniques tab too, and reports how many', () => {
    const save = fresh();
    save.charmsByClass = { amazon: [stack(ESSENCE, 1, 'x1', { x: 0, y: 0 })] };
    save.uniques = [stack(TERROR_ESSENCE, 2, 'x2')];
    expect(moveEssencesIn(save)).toBe(2);
    expect(moveEssencesIn(save)).toBe(0);
    expect(essenceCount(save, TERROR_ESSENCE)).toBe(2);
  });
});
