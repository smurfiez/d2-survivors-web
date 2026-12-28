// The stash's Uniques tab (HOR-846): a place of its own for each of D2's uniques, one of each, every hero's. Its
// categories and search, what it takes, and the save and save codes reading it as strictly as the stash's tabs.
import { describe, expect, test } from 'vitest';
import { makeRuneword, makeSetItem, makeUnique, runewordList, setItemList, uniqueList, wirtsLeg, type Item } from '../src/game/items.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { standardItem } from '../src/game/questItems.ts';
import { loadSave, putBack, readSaveCode, saveCode, saveSummary, stashItems, type Save } from '../src/game/meta.ts';
import { saveItems } from '../src/game/saveCheck.ts';
import { categoryOf, isKept, keepUnique, matches, placeFree, slotKey, takeUnique, UNIQUE_CATEGORIES, UNIQUE_SLOTS, uniqueSlot } from '../src/game/uniquesTab.ts';

const KEY = 'd2-survivors/save/v1';
const stored = () => JSON.parse(localStorage.getItem(KEY)!);
const store = (raw: unknown) => localStorage.setItem(KEY, JSON.stringify(raw));

const current = (changes: Partial<Save> = {}): Save => ({
  version: 11,
  gold: 10,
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

const info = (name: string) => uniqueList().find((u) => u.name === name)!;
const unique = (name: string) => makeUnique(info(name), 20, 85);
const magic = { id: 'magic1', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Fine Ring', level: 3, mods: [{ stat: 'fireResist', value: 10 }] } as Item;

const NOT_A_SAVE = "That code doesn't hold a save D2 Survivors can use.";
const UNKNOWN_GEAR = "That code holds gear this version of D2 Survivors doesn't know. Reload this page to update, then try again.";
const error = async (save: unknown) => {
  const read = await readSaveCode(await saveCode(save as Save));
  return 'error' in read ? read.error : null;
};
const names = (items: Item[] | undefined) => (items ?? []).map((i) => i.name).sort();

describe('the categories', () => {
  test('every unique, set item and runeword in one category, none twice, each category in name order with "The" set aside', () => {
    // And the Standard of Heroes' (HOR-8678).
    expect(UNIQUE_SLOTS).toHaveLength(uniqueList().length + setItemList().length + runewordList().length + 1);
    expect(new Set(UNIQUE_SLOTS.map(slotKey)).size).toBe(UNIQUE_SLOTS.length);
    for (const category of UNIQUE_CATEGORIES) {
      expect(category.uniques.length, category.id).toBeGreaterThan(0);
      for (const s of category.uniques) expect(s.category).toBe(category.id);
      const sorted = category.uniques.map((s) => s.name.replace(/^The /, ''));
      expect(sorted).toEqual([...sorted].sort((x, y) => x.localeCompare(y)));
    }
  });

  test("a set item in its slot's category among the uniques, by name: a set helm is a helm (HOR-174)", () => {
    expect(UNIQUE_CATEGORIES.some((c) => c.id === 'sets')).toBe(false);
    const set = (name: string) => UNIQUE_SLOTS.find((s) => s.name === name)!;
    expect([set("Tal Rasha's Horadric Crest").category, set('Angelic Halo').category, set('Angelic Sickle').category]).toEqual(['head', 'ring', 'sword']);
    const helms = UNIQUE_CATEGORIES.find((c) => c.id === 'head')!.uniques;
    expect(helms.filter((s) => s.rarity === 'set').length).toBeGreaterThan(10);
    expect(helms.some((s) => s.rarity === 'unique')).toBe(true);
    // 1.14's 127 and Bane's Garments' 3 (HOR-9458).
    expect(UNIQUE_SLOTS.filter((s) => s.rarity === 'set')).toHaveLength(130);
    // A set item goes in its place, and the same name as a unique in none.
    const halo = makeSetItem({ name: 'Angelic Halo', base: 'Ring' }, 10, 20);
    expect(uniqueSlot(halo)?.category).toBe('ring');
    expect(uniqueSlot({ ...halo, rarity: 'unique' })).toBeNull();
    expect(matches(set('Angelic Halo'), 'angelic raiment')).toBe(true);
  });

  test('by slot, as the paper doll goes, then the weapons kind by kind: every kind has its name, and fits two rows of 13', () => {
    expect(UNIQUE_CATEGORIES.map((c) => c.id).slice(0, 8)).toEqual(['head', 'amulet', 'body', 'shield', 'gloves', 'belt', 'boots', 'ring']);
    for (const c of UNIQUE_CATEGORIES) expect(c.label, c.id).not.toBe(c.id);
    expect(UNIQUE_CATEGORIES.length).toBeLessThanOrEqual(26);
    expect(UNIQUE_CATEGORIES.find((c) => c.id === 'orb')!.uniques.map((s) => s.name)).toEqual(["Death's Fathom", "Eschuta's Temper", 'The Oculus', "Tal Rasha's Lidless Eye"]);
  });

  test('a search names uniques by their name or base, every word of it', () => {
    const crest = UNIQUE_SLOTS.find((s) => s.name === 'Harlequin Crest')!;
    expect(matches(crest, 'shako')).toBe(true);
    expect(matches(crest, 'HARLE crest')).toBe(true);
    expect(matches(crest, 'crest windforce')).toBe(false);
    expect(matches(crest, '투구', () => ['샤코 투구'])).toBe(true);
    expect(UNIQUE_SLOTS.filter((s) => matches(s, 'stone of jordan')).map((s) => s.name)).toEqual(['The Stone of Jordan']);
  });
});

describe('what the tab takes', () => {
  test("one of D2's uniques on its own base; nothing else", () => {
    expect(uniqueSlot(unique('Windforce'))?.name).toBe('Windforce');
    expect(uniqueSlot({ ...unique('Windforce'), base: 'Short Bow' })).toBeNull();
    expect(uniqueSlot(magic)).toBeNull();
    expect(uniqueSlot(wirtsLeg())).toBeNull();
    expect(categoryOf(unique('Windforce'))).toBe('bow');
  });

  test('a second of a unique is refused, the first kept, never swapped (HOR-3135)', () => {
    const save = current();
    const [first, second] = [unique('Harlequin Crest'), unique('Harlequin Crest')];
    second.at = { x: 2, y: 1 };
    expect(keepUnique(save, magic)).toBe(false);
    expect(keepUnique(save, first)).toBeNull();
    expect(placeFree(save, second)).toBe(false);
    expect(keepUnique(save, second)).toBe('taken');
    expect(save.uniques).toEqual([first]);
    expect(second.at).toEqual({ x: 2, y: 1 });
    expect(isKept(save, first) && !isKept(save, second)).toBe(true);
    expect(takeUnique(save, second)).toBe(false);
    expect(takeUnique(save, first)).toBe(true);
    expect(save.uniques).toBeUndefined();
    expect(keepUnique(save, second)).toBeNull();
    expect(save.uniques).toEqual([second]);
  });

  test('its items count as the stash: the save summary, every item for the rule checks', () => {
    const save = current({ uniques: [unique('Harlequin Crest'), unique('Nagelring')] });
    expect(stashItems(save)).toHaveLength(2);
    expect(saveItems(save)).toHaveLength(2);
    expect(saveSummary(save).gear).toBe(2);
  });

  test('an item in the hand off the tab goes back to its place, else to the inventory', () => {
    const crest = unique('Harlequin Crest');
    const save = current({ cursor: { item: crest, cls: 'sorceress', from: { uniques: true } } });
    putBack(save);
    expect(save.uniques).toEqual([crest]);
    const other = unique('Harlequin Crest');
    const taken = current({ uniques: [crest], cursor: { item: other, cls: 'sorceress', from: { uniques: true } } });
    putBack(taken);
    expect(taken.uniques).toEqual([crest]);
    expect(taken.inventoryByClass.sorceress).toEqual([other]);
  });
});

describe('the stored save', () => {
  test('keeps the tab, written back as it was', () => {
    const kept = [unique('Harlequin Crest'), unique('Windforce')];
    store(current({ uniques: kept }));
    const save = loadSave('amazon');
    expect(names(save.uniques)).toEqual(['Harlequin Crest', 'Windforce']);
    expect(save.uniques!.every((i) => i.at === undefined)).toBe(true);
  });

  test('a second copy, or what is no unique of the tab, goes to the shared tabs, never lost', () => {
    const [crest, again] = [unique('Harlequin Crest'), unique('Harlequin Crest')];
    store(current({ uniques: [crest, again, magic] }));
    const save = loadSave('amazon');
    expect(save.uniques!.map((i) => i.id)).toEqual([crest.id]);
    expect(save.stashTabs.shared1!.map((i) => i.id)).toEqual([again.id, magic.id]);
    expect(stored().uniques.map((i: Item) => i.id)).toEqual([crest.id]);
  });

  test('an item in the hand off the tab goes back to it as the save is read', () => {
    const crest = unique('Harlequin Crest');
    store(current({ cursor: { item: crest, cls: 'necromancer', from: { uniques: true } } }));
    const save = loadSave('necromancer');
    expect(save.cursor).toBeUndefined();
    expect(save.uniques!.map((i) => i.id)).toEqual([crest.id]);
  });
});

describe('save codes', () => {
  test('carry the tab', async () => {
    const save = current({ uniques: [unique('Harlequin Crest'), unique('Windforce'), unique('Nagelring')] });
    const read = (await readSaveCode(await saveCode(save))) as { save: Save };
    expect(read.save.uniques).toEqual(save.uniques);
  });

  test('refused: a second copy, an item that is no unique of the tab, gear it does not know, no list', async () => {
    expect(await error(current({ uniques: [unique('Harlequin Crest'), unique('Harlequin Crest')] }))).toBe(NOT_A_SAVE);
    expect(await error(current({ uniques: [magic] }))).toBe(NOT_A_SAVE);
    expect(await error(current({ uniques: [{ ...unique('Harlequin Crest'), base: 'Tyrael Hat' }] }))).toBe(UNKNOWN_GEAR);
    expect(await error({ ...current(), uniques: { crest: unique('Harlequin Crest') } })).toBe(NOT_A_SAVE);
    expect(await error({ ...current(), uniques: Array.from({ length: UNIQUE_SLOTS.length + 1 }, () => unique('Harlequin Crest')) })).toBe(NOT_A_SAVE);
  });

  test('a full tab fits in a code', async () => {
    const runewords = runewordList().map((r) => makeRuneword(RUNEWORDS.find((d) => d.name === r.name)!, r.base, false, 30, 99));
    const save = current({ uniques: [...uniqueList().map((u) => makeUnique(u, 30, 99)), ...setItemList().map((s) => makeSetItem(s, 30, 99)), ...runewords, standardItem()] });
    const read = (await readSaveCode(await saveCode(save))) as { save: Save };
    expect(read.save.uniques).toHaveLength(UNIQUE_SLOTS.length);
  });
});
