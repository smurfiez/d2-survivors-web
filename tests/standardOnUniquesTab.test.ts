// HOR-8678: the Standard of Heroes has a place on the stash's Uniques tab, among the charms beside the Hellfire Torch and
// Annihilus. Without one, IN MY COLLECTION never named it and its copies piled up in the bag (a suggestion on Discord,
// 26 Nov). Its first copy goes in by hand or by Collect, and the
// LOOT FILTER's IN MY COLLECTION then hides or sells the rest, unless its card is at KEEP (HOR-5272). The tab's contents
// are save actions, so the page and the server end with the same save.
import { describe, expect, test } from 'vitest';
import { sellPrice, type Item } from '../src/game/items.ts';
import { lootAction, STANDARD_BASE, withKeepAll, type LootFilter } from '../src/game/lootFilter.ts';
import { loadSave, readSaveCode, saveCode, soldOff, type Save } from '../src/game/meta.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { QUEST_ITEMS, standardItem } from '../src/game/questItems.ts';
import { commit } from '../src/game/saveActions.ts';
import { categoryOf, collectAll, collectionLine, IN_COLLECTION, keepsTwin, keepUnique, keptOne, lacks, MOST_KEPT, NOT_IN_COLLECTION, STANDARD_SLOT, UNIQUE_CATEGORIES, UNIQUE_SLOTS, uniqueSlot } from '../src/game/uniquesTab.ts';
import { saveHash } from '../online/src/saveHash.ts';

const CLS = 'sorceress' as const;
const KEY = 'd2-survivors/save/v1';

function freshSave(): Save {
  localStorage.removeItem(KEY);
  return loadSave(CLS);
}

/** What the filter does with `item`, as Game.ts loot asks it: kept when one lies on the tab, BETTER ONLY by keepsTwin. */
const act = (filter: LootFilter, save: Pick<Save, 'uniques'>, item: Item) => lootAction(filter, item, true, keptOne(save, item), keepsTwin(save, item), false);

/** A Standard lying in the inventory at (x, 0). */
const standardAt = (x: number) => ({ ...standardItem(), at: { x, y: 0 } });

describe("the Standard of Heroes' place on the Uniques tab", () => {
  test("is the quest item's own name and code, among the charms by its name", () => {
    expect(STANDARD_SLOT.name).toBe(QUEST_ITEMS.standard.name);
    expect(STANDARD_SLOT.base).toBe(QUEST_ITEMS.standard.code);
    expect(STANDARD_BASE).toBe(QUEST_ITEMS.standard.code);
    expect(uniqueSlot(standardItem())).toBe(STANDARD_SLOT);
    expect(categoryOf(standardItem())).toBe('charm');
    const charms = UNIQUE_CATEGORIES.find((c) => c.id === 'charm')!.uniques.map((s) => s.name);
    // By name, as the tab sorts: D2R's Rotting Fissure (HOR-9458) falls between them.
    expect(charms.slice(-3)).toEqual(['Hellfire Torch', 'Rotting Fissure', 'Standard of Heroes']);
    expect(charms).toContain('Annihilus');
    expect(UNIQUE_SLOTS.filter((s) => s.quest)).toEqual([STANDARD_SLOT]);
    expect(MOST_KEPT).toBeGreaterThanOrEqual(UNIQUE_SLOTS.length);
  });

  test('takes one copy; a second is a twin; its box says which, and its name is marked on the floor while the place is empty', () => {
    const save = freshSave();
    const first = standardItem();
    expect(lacks(save, first)).toBe(true);
    expect(collectionLine(save, first)).toEqual({ text: NOT_IN_COLLECTION, kept: false });
    expect(keepUnique(save, first)).toBeNull();
    const second = standardItem();
    expect(keepUnique(save, second)).toBe('taken');
    expect(lacks(save, second)).toBe(false);
    expect(collectionLine(save, second)).toEqual({ text: IN_COLLECTION, kept: true });
    expect(collectionLine(save, first)).toBeNull();
  });

  test('IN MY COLLECTION hides or sells its twins once one is kept; none kept, or its card at KEEP, it is picked up', () => {
    const empty: Pick<Save, 'uniques'> = {};
    const kept: Pick<Save, 'uniques'> = { uniques: [standardItem()] };
    const drop = standardItem();
    for (const action of ['hide', 'sell', 'hidesell'] as const) {
      expect(act({ collected: action }, empty, drop), action).toBe('pick');
      expect(act({ collected: action }, kept, drop), action).toBe(action);
      expect(act(withKeepAll({ collected: action }, drop, true), kept, drop), action).toBe('pick');
    }
    // Every copy is alike, so BETTER ONLY sells each twin.
    expect(act({ collected: 'better' }, kept, drop)).toBe('sell');
    expect(act({ collected: 'keep' }, kept, drop)).toBe('pick');
    expect(act({}, kept, drop)).toBe('pick');
    // No other line names it, kept or not.
    for (const rule of ['magic', 'rare', 'other', 'codex', 'charm'] as const) expect(act({ [rule]: 'hidesell' }, kept, drop), rule).toBe('pick');
  });

  test('a twin the filter sells goes to Charsi at her price, as at her window', () => {
    const save = freshSave();
    const twin = standardItem();
    expect(sellPrice(twin)).toBeGreaterThan(0);
    expect(soldOff(save, CLS, twin)).toBe(sellPrice(twin));
  });
});

describe('old saves and a save code', () => {
  test('a Standard set apart in a stash tab, from before its place, stays where it lies', () => {
    const save = freshSave();
    const apart = { ...standardItem(), at: { x: 0, y: 0 } };
    save.stashTabs = { ...save.stashTabs, shared1: [apart] };
    localStorage.setItem(KEY, JSON.stringify(save));
    const read = loadSave(CLS);
    expect(read.uniques).toBeUndefined();
    expect(read.stashTabs.shared1).toEqual([apart]);
    localStorage.removeItem(KEY);
  });

  test('one on the tab is kept on the save and carried by a save code', async () => {
    const save = freshSave();
    keepUnique(save, standardItem());
    localStorage.setItem(KEY, JSON.stringify(save));
    const read = loadSave(CLS);
    expect(read.uniques).toEqual(save.uniques);
    const coded = await readSaveCode(await saveCode(read));
    expect('save' in coded && coded.save.uniques).toEqual(save.uniques);
    localStorage.removeItem(KEY);
  });
});

describe('Collect and the server (saveActions.ts collectAll, toStash)', () => {
  test("Collect puts the inventory's first Standard in and leaves the second; the server's save ends the same", async () => {
    const page = freshSave();
    page.inventoryByClass = { ...page.inventoryByClass, [CLS]: [standardAt(0), standardAt(1)] };
    const server = JSON.parse(JSON.stringify(page)) as Save;
    expect(collectAll(JSON.parse(JSON.stringify(page)) as Save, [JSON.parse(JSON.stringify(page.inventoryByClass![CLS]))])).toHaveLength(1);

    expect(commit(page, { kind: 'collectAll', cls: CLS, seed: 1 }).ok).toBe(true);
    expect(page.uniques?.map((item) => item.base)).toEqual(['std']);
    expect(page.inventoryByClass![CLS]).toHaveLength(1);

    const sent = serverRules.readAction(JSON.parse(JSON.stringify({ kind: 'collectAll', cls: CLS })));
    expect(sent).not.toBeNull();
    const applied = serverRules.apply(server as never, sent!, 1, 1_700_000_000_000);
    expect(applied.ok).toBe(true);
    const serverSave = (applied.ok ? applied.save : server) as unknown as Save;
    expect(await saveHash(serverSave)).toBe(await saveHash(page));
    // Each then sells the twin walked onto by IN MY COLLECTION.
    for (const save of [page, serverSave]) expect(act({ collected: 'sell' }, save, standardItem())).toBe('sell');
  });

  test("a Ctrl-click puts it in from the inventory, and a twin is refused, on the page and the server alike", async () => {
    const page = freshSave();
    const [one, two] = [standardAt(0), standardAt(1)];
    page.inventoryByClass = { ...page.inventoryByClass, [CLS]: [one, two] };
    const server = JSON.parse(JSON.stringify(page)) as Save;
    for (const [id, ok] of [[one.id, true], [two.id, false]] as const) {
      const action = { kind: 'toStash', cls: CLS, item: id, page: 'uniques' };
      expect(commit(page, { ...action, seed: 1 } as never).ok, id).toBe(ok);
      const applied = serverRules.apply(server as never, serverRules.readAction(JSON.parse(JSON.stringify(action)))!, 1, 1_700_000_000_000);
      expect(applied.ok, id).toBe(ok);
      if (applied.ok) Object.assign(server, applied.save);
    }
    expect(page.uniques?.map((item) => item.id)).toEqual([one.id]);
    expect(await saveHash(server)).toBe(await saveHash(page));
  });
});
