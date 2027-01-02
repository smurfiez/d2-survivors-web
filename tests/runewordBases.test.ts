// HOR-6356: the stash's Uniques tab keeps one of a runeword on each kind of base it comes on (items.ts
// runewordBaseType: a one-hand or two-hand weapon, a shield, a helm, a body armour), not one a name: Spirit on a sword
// and on a shield, Dream on a helm and on a shield. Everything that reads "already kept" agrees: the LOOT FILTER's
// RUNEWORDS line, the item box's and the floor's "Not in your collection", BETTER ONLY's compare, Collect and its swap.
// Old saves read as they are; a code keeping two of a name says a version older builds refuse as newer.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { makeRuneword, makeUnique, runewordBaseType, runewordBaseTypes, runewordList, uniqueList, type Item } from '../src/game/items.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { lootAction, withRule } from '../src/game/lootFilter.ts';
import { loadSave, readSaveCode, saveCode, type Save } from '../src/game/meta.ts';
import { collectionToCompare } from '../src/game/itemCompare.ts';
import ko from '../src/game/lang/ko.json';
import {
  BASE_TYPE_LABELS,
  basesLine,
  betterTwin,
  collectAll,
  collectionLine,
  keepKey,
  keepUnique,
  keptCopy,
  keptOn,
  keptOne,
  lacks,
  MOST_KEPT,
  NOT_IN_COLLECTION,
  placeFree,
  runewordBases,
  swapTwin,
  toCollect,
  UNIQUE_SLOTS,
  uniquesKept,
} from '../src/game/uniquesTab.ts';

const KEY = 'd2-survivors/save/v1';
const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES);
// D2's own rows where the checkout has them (skipped without, as a cloud session's): a runeword's kinds and ranges.
beforeAll(() => useItemStats(tables ? JSON.parse(readFileSync(TABLES, 'utf8')) : null));
afterAll(() => useItemStats(null));

const def = (name: string) => RUNEWORDS.find((d) => d.name === name)!;
const rw = (name: string, base: string) => makeRuneword(def(name), base, false, 60, 80);
/** `item` rolling `value` on its first stat: a twin that rolls higher or lower. */
const rolled = (item: Item, value: number): Item => ({ ...item, stats: [{ stat: 'maxmana', value }] as Item['stats'], mods: [] });
const current = (changes: Partial<Save> = {}): Save => ({
  version: 20,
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

describe('a kind of base', () => {
  test("a weapon's hands, or the slot an armour fills", () => {
    expect(runewordBaseType('Crystal Sword')).toBe('one-hand');
    expect(runewordBaseType('Phase Blade')).toBe('one-hand');
    expect(runewordBaseType('Flamberge')).toBe('two-hand');
    expect(runewordBaseType('Giant Thresher')).toBe('two-hand');
    expect(runewordBaseType('Monarch')).toBe('shield');
    expect(runewordBaseType('Bone Visage')).toBe('head');
    expect(runewordBaseType('Archon Plate')).toBe('body');
    expect(runewordBaseType('Ring')).toBeNull();
    expect(runewordBaseType('Tyrael Hat')).toBeNull();
  });

  test.skipIf(!tables)("each runeword's kinds are those its drops come on, read from the tables", () => {
    expect(runewordBaseTypes('Spirit')).toEqual(['one-hand', 'two-hand', 'shield']);
    expect(runewordBaseTypes('Dream')).toEqual(['shield', 'head']);
    expect(runewordBaseTypes('Fortitude')).toEqual(['one-hand', 'two-hand', 'body']);
    expect(runewordBaseTypes('Enigma')).toEqual(['body']);
    expect(runewordBaseTypes('Insight')).toEqual(['two-hand']);
    // Every runeword comes on one kind at least, and on no more than a card's row of cells holds (style.css .uq-bases).
    for (const r of runewordList()) expect(runewordBaseTypes(r.name).length, r.name).toBeGreaterThanOrEqual(1);
    expect(Math.max(...runewordList().map((r) => runewordBaseTypes(r.name).length))).toBe(3);
    // The Bases count: every kind of every runeword, and those kept.
    const kept = uniquesKept({ uniques: [rw('Spirit', 'Crystal Sword'), rw('Spirit', 'Monarch'), rw('Enigma', 'Archon Plate')] });
    const { have, total } = runewordBases(kept);
    expect(have).toBe(3);
    expect(total).toBe(runewordList().reduce((sum, r) => sum + runewordBaseTypes(r.name).length, 0));
    expect(basesLine({ have, total })).toBe(`Bases 3 / ${total}`);
  });
});

describe('the tab keeps one on each kind', () => {
  test('Spirit on a sword, a two-handed sword and a shield are three; a second on one of them is a twin', () => {
    const save = {} as Save;
    const sword = rw('Spirit', 'Crystal Sword');
    expect(keepUnique(save, sword)).toBe(null);
    expect(placeFree(save, rw('Spirit', 'Monarch'))).toBe(true);
    expect(keepUnique(save, rw('Spirit', 'Monarch'))).toBe(null);
    expect(keepUnique(save, rw('Spirit', 'Flamberge'))).toBe(null);
    // Another one-hand sword is Spirit on a one-hand weapon again: refused, as a unique's twin is (HOR-3135).
    expect(placeFree(save, rw('Spirit', 'Phase Blade'))).toBe(false);
    expect(keepUnique(save, rw('Spirit', 'Phase Blade'))).toBe('taken');
    expect(save.uniques).toHaveLength(3);
    // A unique keeps its one place still.
    const shako = makeUnique(uniqueList().find((u) => u.name === 'Harlequin Crest')!, 60, 80);
    expect(keepUnique(save, shako)).toBe(null);
    expect(keepUnique(save, makeUnique(uniqueList().find((u) => u.name === 'Harlequin Crest')!, 60, 80))).toBe('taken');
    expect(keepKey(shako)).toBe('Harlequin Crest');
    expect(keepKey(sword)).toBe('runeword:Spirit/one-hand');
  });

  test("the screen's map: a runeword's copies together under its place, a unique's alone", () => {
    const shield = rw('Dream', 'Monarch');
    const helm = rw('Dream', 'Bone Visage');
    const kept = uniquesKept({ uniques: [shield, helm, rw('Spirit', 'Monarch')] });
    expect(kept.size).toBe(2);
    expect(kept.get('runeword:Dream')).toHaveLength(2);
    expect(keptOn(kept, rw('Dream', 'Shako'))).toBe(true);
    expect(keptOn(kept, rw('Spirit', 'Crystal Sword'))).toBe(false);
  });
});

describe('everything that reads "already kept" agrees', () => {
  const save = () => {
    const s = {} as Save;
    keepUnique(s, rolled(rw('Spirit', 'Crystal Sword'), 100));
    return s;
  };

  test("the item box's and the floor's mark: a Spirit shield is not in the collection while only a sword is", () => {
    const s = save();
    const shield = rw('Spirit', 'Monarch');
    expect(keptOne(s, shield)).toBe(false);
    expect(lacks(s, shield)).toBe(true);
    expect(collectionLine(s, shield)).toEqual({ text: NOT_IN_COLLECTION, kept: false });
    expect(keptOne(s, rw('Spirit', 'Phase Blade'))).toBe(true);
    expect(lacks(s, rw('Spirit', 'Phase Blade'))).toBe(false);
  });

  test('RUNEWORDS sells a twin on the kind kept, and picks up one on a kind not kept', () => {
    const s = save();
    const filter = withRule({}, 'runeword', 'sell');
    const shield = rw('Spirit', 'Monarch');
    const blade = rw('Spirit', 'Phase Blade');
    expect(lootAction(filter, shield, true, keptOne(s, shield), betterTwin(s, shield))).toBe('pick');
    expect(lootAction(filter, blade, true, keptOne(s, blade), betterTwin(s, blade))).toBe('sell');
  });

  test.skipIf(!tables)("BETTER ONLY and the compare hold a twin up against the copy on its own kind of base", () => {
    const s = save();
    keepUnique(s, rolled(rw('Spirit', 'Monarch'), 50));
    const blade = rolled(rw('Spirit', 'Phase Blade'), 80);
    const kite = rolled(rw('Spirit', 'Kite Shield'), 80);
    expect(keptCopy(s, blade)?.base).toBe('Crystal Sword');
    expect(keptCopy(s, kite)?.base).toBe('Monarch');
    // 80 is under the sword's 100, over the shield's 50.
    expect(betterTwin(s, blade)).toBe(false);
    expect(betterTwin(s, kite)).toBe(true);
    const filter = withRule({}, 'runeword', 'better');
    expect(lootAction(filter, blade, true, true, betterTwin(s, blade))).toBe('sell');
    expect(lootAction(filter, kite, true, true, betterTwin(s, kite))).toBe('pick');
    expect(collectionToCompare(kite, uniquesKept(s))?.base).toBe('Monarch');
    // Swapped in, the shield's place takes it and the old shield comes back; the sword stays.
    expect(swapTwin(s, kite)?.base).toBe('Monarch');
    expect(s.uniques!.map((i) => i.base).sort()).toEqual(['Crystal Sword', 'Kite Shield']);
  });

  test('Collect puts in one of each kind not kept, one of two on one kind (the first, where neither rolls better)', () => {
    const s = save();
    const visage = rw('Dream', 'Bone Visage');
    const shako = rw('Dream', 'Shako');
    const shield = rw('Dream', 'Monarch');
    const blade = rw('Spirit', 'Phase Blade');
    const bag = [visage, shako, shield, blade];
    expect(toCollect(s, bag)).toEqual([visage, shield]);
    expect(collectAll(s, [bag])).toEqual([visage, shield]);
    expect(bag).toEqual([shako, blade]);
    expect(s.uniques).toHaveLength(3);
  });
});

describe('saves', () => {
  test('an old save\'s runewords read as they are, each on its own kind; two on one kind keep the first, the other to the shared tabs', () => {
    const sword = rw('Spirit', 'Crystal Sword');
    const blade = rw('Spirit', 'Phase Blade');
    const helm = rw('Dream', 'Bone Visage');
    localStorage.setItem(KEY, JSON.stringify(current({ uniques: [sword, helm, blade] })));
    const save = loadSave('sorceress');
    expect(save.uniques!.map((i) => i.id)).toEqual([sword.id, helm.id]);
    expect(save.stashTabs.shared1!.map((i) => i.id)).toEqual([blade.id]);
  });

  test('a runeword kept on two kinds survives storage, and a code of it says a version older builds refuse as newer', async () => {
    const both = [rw('Spirit', 'Crystal Sword'), rw('Spirit', 'Monarch'), rw('Dream', 'Bone Visage'), rw('Dream', 'Monarch')];
    localStorage.setItem(KEY, JSON.stringify(current({ uniques: both })));
    expect(loadSave('sorceress').uniques!.map((i) => i.id)).toEqual(both.map((i) => i.id));
    const code = await saveCode(current({ uniques: both }));
    const read = (await readSaveCode(code)) as { save: Save };
    expect(read.save.uniques!.map((i) => i.id)).toEqual(both.map((i) => i.id));
    // Every build before this one reads no code past 16 (meta.ts BASES_CODE_VERSION): it asks to update, never loses them.
    const json = JSON.parse(new TextDecoder().decode(await inflate(code)));
    expect(json.version).toBe(27); // 2027-01-02: SAVE_VERSION 27, past it
    // A code keeping one of each says what it always did.
    const one = JSON.parse(new TextDecoder().decode(await inflate(await saveCode(current({ uniques: [both[0], both[2]] })))));
    expect(one.version).toBe(20);
  });

  test("an import is refused only past the most the tab can keep, or over a twin on one kind", async () => {
    const error = async (save: Save) => {
      const read = await readSaveCode(await saveCode(save));
      return 'error' in read ? read.error : null;
    };
    expect(await error(current({ uniques: [rw('Spirit', 'Crystal Sword'), rw('Spirit', 'Phase Blade')] }))).toBe("That code doesn't hold a save D2 Survivors can use.");
    expect(MOST_KEPT).toBe(UNIQUE_SLOTS.length + 4 * runewordList().length);
  });
});

describe('the words', () => {
  test('the kinds and the Bases count read in Korean', () => {
    const korean = ko as Record<string, string>;
    for (const label of Object.values(BASE_TYPE_LABELS)) expect(korean[label], label).toBeTruthy();
    expect(korean['Bases # / #']).toBeTruthy();
  });

  test('the cells: square, shown while the mouse is on it and always on a touch screen', () => {
    const css = readFileSync('src/style.css', 'utf8');
    expect(css).toMatch(/#stash \.uq-bases \.uq-base \{\s*flex: none;[^}]*width: 24px;\s*height: 24px;/);
    expect(css).toMatch(/#stash \.item\.uq-slot:hover \.uq-bases \{\s*display: flex;/);
    expect(css).toMatch(/@media \(pointer: coarse\) \{\s*#stash \.uq-bases \{\s*display: flex;\s*\}\s*#stash \.uq-pips \{\s*display: none;/);
  });
});

/** A save code's JSON, as readSaveCode reads it. */
async function inflate(code: string) {
  const body = code.slice(code.indexOf(':') + 1).replaceAll('-', '+').replaceAll('_', '/');
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
