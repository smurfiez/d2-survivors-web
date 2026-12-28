// HOR-1252: an older build read a newer build's save as its own and wrote it straight back at its own version, dropping
// what it didn't know (an item's new fields: readItem keeps only its own). A rollback past a SAVE_VERSION bump, or an
// older desktop app, rewrote every returning player's save that way. The newer save is now kept aside whole first, the
// main menu says so, and a version that reads it brings back what the older one dropped from the items still there.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { baseList, makeSetItem, rollBase, rollItem, type Item } from '../src/game/items.ts';
import { loadSave, stashItems, writeSave } from '../src/game/meta.ts';
import { resetSaveTrouble, takeSaveNote } from '../src/game/saveTrouble.ts';
import { SET_ITEMS } from '../src/game/setList.ts';

const KEY = 'd2-survivors/save/v1';
const ASIDE = `${KEY}/newer`;
/** This build's SAVE_VERSION, as meta.ts has it. */
const VERSION = Number(/const SAVE_VERSION = (\d+);/.exec(readFileSync('src/game/meta.ts', 'utf8'))![1]);

/** A save as this build writes it, with `items` on the shared stash tab, as JSON. */
function stored(items: Item[]) {
  const save = loadSave('sorceress');
  save.stashTabs.shared1 = items;
  writeSave(save);
  return JSON.parse(localStorage.getItem(KEY)!) as Record<string, unknown> & { version: number; stashTabs: { shared1: Record<string, unknown>[] } };
}

beforeEach(() => {
  resetSaveTrouble();
  diagnostics.log.clear();
});

describe('a save from a newer version (HOR-1252)', () => {
  test('is kept aside whole before this version writes it back as its own, and the main menu says so once', () => {
    const newer = stored([rollItem(20, 0)]);
    newer.version = VERSION + 1;
    newer.stashTabs.shared1[0].futureMod = { stat: 'somethingNew', value: 3 };
    newer.futureTopLevel = 'kept';
    const text = JSON.stringify(newer);
    localStorage.setItem(KEY, text);

    const save = loadSave('sorceress');
    // Played as far as this version can: written back at its own version, without what it doesn't know.
    const written = JSON.parse(localStorage.getItem(KEY)!);
    expect(written.version).toBe(VERSION);
    expect(written.stashTabs.shared1[0].futureMod).toBeUndefined();
    expect(stashItems(save)).toHaveLength(1);
    // But the newer save is aside as it was, to the character.
    expect(localStorage.getItem(ASIDE)).toBe(text);
    const note = takeSaveNote();
    expect(note?.title).toBe('Your save is from a newer version');
    expect(note?.text).toContain('kept aside, untouched');
    expect(diagnostics.log.entries.some((e) => e.text.includes(`is from a newer version (${VERSION} here); kept aside`))).toBe(true);
    // Read again: still aside, not said twice; no newer version came, so it waits.
    loadSave('sorceress');
    expect(takeSaveNote()).toBeNull();
    expect(localStorage.getItem(ASIDE)).toBe(text);
  });

  test("a version that reads it brings back what the older one dropped, keeping the older one's play", () => {
    // What this version keeps on an item (its rolled defense) stands for a newer version's field an older one dropped.
    const kept = rollItem(20, 0);
    // Never a set item, which a build from before them drops whole and this one brings back (below).
    const sold = rollBase('Cap', 'magic', 20, 30);
    const newer = stored([{ ...kept, defense: 77 }, { ...sold, defense: 12 }]);
    // What the older version wrote over it as it played: a version behind, the field gone from the item, one item sold,
    // one found, and gold won.
    const found = rollItem(20, 0);
    const older = stored([kept, found]);
    older.version = VERSION - 1;
    older.gold = 999;
    localStorage.setItem(ASIDE, JSON.stringify(newer));
    localStorage.setItem(KEY, JSON.stringify(older));

    const save = loadSave('sorceress');
    const items = stashItems(save);
    expect(items.map((item) => item.id).sort()).toEqual([kept.id, found.id].sort());
    expect(items.find((item) => item.id === kept.id)?.defense).toBe(77);
    expect(items.find((item) => item.id === found.id)?.defense).toBeUndefined();
    expect(save.gold).toBe(999);
    // Written with it at once, and the aside gone.
    expect(JSON.parse(localStorage.getItem(KEY)!).stashTabs.shared1.find((item: Item) => item.id === kept.id).defense).toBe(77);
    expect(localStorage.getItem(ASIDE)).toBeNull();
    expect(takeSaveNote()?.title).toBe('Back in your save');
  });

  test('a build from before set items drops each one whole; this one puts each back where it was, or in the stash (HOR-2987)', () => {
    const ofType = (type: string, skip = 0) => makeSetItem(SET_ITEMS.filter((s) => baseList().find((b) => b.name === s.base)?.type === type)[skip], 10, 30);
    const [stashed, carried, ring1, ring2, mercHead, held, kept] = [ofType('ring'), ofType('amulet'), ofType('ring'), ofType('ring', 1), ofType('head'), ofType('gloves'), ofType('belt')];
    const newer = stored([stashed]);
    expect(newer.version).toBeGreaterThanOrEqual(12);
    const json = <T>(value: T): T => JSON.parse(JSON.stringify(value));
    newer.inventoryByClass = { sorceress: [json(carried)] };
    newer.equippedByClass = { sorceress: { ring1: json(ring1), ring2: json(ring2) } };
    newer.mercs = { sorceress: { hired: { rogue: { name: 3, picks: ['a', 'b'], worn: { head: json(mercHead) } } }, active: 'rogue' } };
    newer.cursor = { item: json(held), cls: 'sorceress', from: { grid: 'inventory', x: 4, y: 1 } };
    newer.uniques = [json(kept)];
    // What a version 11 build wrote over it: every set item gone but the Uniques tab's (a field it keeps as it is), and
    // another ring found and worn where one was.
    const found = rollBase('Ring', 'magic', 20, 30);
    const older = json(newer) as typeof newer;
    older.version = 11;
    older.stashTabs.shared1 = [];
    older.inventoryByClass = { sorceress: [] };
    older.equippedByClass = { sorceress: { ring2: json(found) } };
    older.mercs = { sorceress: { hired: { rogue: { name: 3, picks: ['a', 'b'] } }, active: 'rogue' } };
    delete older.cursor;
    localStorage.setItem(ASIDE, JSON.stringify(newer));
    localStorage.setItem(KEY, JSON.stringify(older));

    const save = loadSave('sorceress');
    expect(save.equippedByClass.sorceress?.ring1?.id).toBe(ring1.id);
    expect(save.equippedByClass.sorceress?.ring2?.id).toBe(found.id);
    expect(save.mercs?.sorceress?.hired.rogue?.worn?.head?.id).toBe(mercHead.id);
    expect(save.mercs?.sorceress?.hired.rogue?.name).toBe(3);
    expect(save.inventoryByClass.sorceress?.map((item) => item.id)).toContain(carried.id);
    // The hand's goes back where it was picked up from, as any hand's does as a save loads.
    expect(save.cursor).toBeUndefined();
    expect(save.inventoryByClass.sorceress?.map((item) => item.id)).toContain(held.id);
    // Its own stash tab's back on it, and the ring whose slot was taken goes to the shared stash.
    expect(stashItems(save).map((item) => item.id).sort()).toEqual([stashed.id, ring2.id, kept.id].sort());
    expect(save.uniques?.map((item) => item.id)).toEqual([kept.id]);
    expect(localStorage.getItem(ASIDE)).toBeNull();
    expect(takeSaveNote()?.title).toBe('Back in your save');
  });

  test("a build from before charms drops each one it reads whole; this one puts each back, the Charms window kept as it was (HOR-1367)", () => {
    const json = <T>(value: T): T => JSON.parse(JSON.stringify(value));
    const charm = (id: string, base: string, name = base, rarity: Item['rarity'] = 'magic'): Item => ({ id, base, type: 'charm', rarity, name, level: 30, mods: [] });
    const [stashed, carried, gheed, inWindow] = [charm('stashed', 'Small Charm'), charm('carried', 'Large Charm'), charm('gheed', 'Grand Charm', "Gheed's Fortune", 'unique'), { ...charm('window', 'Grand Charm'), at: { x: 0, y: 0 } }];
    const newer = stored([stashed]);
    expect(newer.version).toBeGreaterThanOrEqual(13);
    newer.inventoryByClass = { sorceress: [json(carried)] };
    newer.uniques = [json(gheed)];
    newer.charmsByClass = { sorceress: [json(inWindow)] };
    // What a version 12 build wrote over it: every charm its reader met gone, its Uniques tab's Gheed's Fortune too, the
    // Charms window (a field it doesn't know) kept as it is.
    const older = json(newer) as typeof newer;
    older.version = 12;
    older.stashTabs.shared1 = [];
    older.inventoryByClass = { sorceress: [] };
    older.uniques = [];
    localStorage.setItem(ASIDE, JSON.stringify(newer));
    localStorage.setItem(KEY, JSON.stringify(older));

    const save = loadSave('sorceress');
    expect(save.inventoryByClass.sorceress?.map((item) => item.id)).toEqual([carried.id]);
    expect(stashItems(save).map((item) => item.id).sort()).toEqual([stashed.id, gheed.id].sort());
    expect(save.uniques?.map((item) => item.id)).toEqual([gheed.id]);
    expect(save.charmsByClass?.sorceress?.map((item) => item.id)).toEqual([inWindow.id]);
    expect(localStorage.getItem(ASIDE)).toBeNull();
  });

  test("what the older version changed stays as it left it", () => {
    const item = rollItem(20, 0);
    const newer = stored([{ ...item, defense: 77 }]);
    const older = stored([{ ...item, defense: 40 }]);
    older.version = VERSION - 1;
    localStorage.setItem(ASIDE, JSON.stringify(newer));
    localStorage.setItem(KEY, JSON.stringify(older));
    expect(stashItems(loadSave('sorceress'))[0].defense).toBe(40);
    expect(localStorage.getItem(ASIDE)).toBeNull();
  });

  test('an aside still newer than this version waits for one that reads it', () => {
    const newer = stored([rollItem(20, 0)]);
    newer.version = VERSION + 1;
    const text = JSON.stringify(newer);
    stored([]);
    localStorage.setItem(ASIDE, text);
    loadSave('sorceress');
    expect(localStorage.getItem(ASIDE)).toBe(text);
  });

  test("docs/release.md's rollback says a SAVE_VERSION bump can't be rolled back safely", () => {
    const release = readFileSync('docs/release.md', 'utf8');
    expect(release).toMatch(/SAVE_VERSION/);
    expect(release).toContain('HOR-1252');
  });
});

// HOR-8244: the build before the endgame (SAVE_VERSION 19) keeps the endgame's save aside whole, then writes it back as
// its own, its saved run of The Siege a plain continued Hell run: its readSavedRun knew no `siege` (what batch/next
// e870bd96 wrote from tests/fixtures/rollback/endgame-save.json, 18 Nov: the run's `siege` gone, the version 19, nothing
// else of the run changed). The endgame's next load brings the Siege back from the aside, where the run is untouched.
describe("a saved run of The Siege an older build dropped the Siege from (HOR-8244)", () => {
  const ENDGAME = JSON.parse(readFileSync('tests/fixtures/rollback/endgame-save.json', 'utf8'));
  /** What the build before wrote back from the endgame's save, its run `played` on (CONTINUE) or not. */
  const before = (played: boolean) => {
    const save = structuredClone(ENDGAME);
    save.version = 19;
    delete save.heroes.sorceress.run.run.siege;
    if (played) save.heroes.sorceress.run.time += 30;
    return save;
  };

  test('gets its Siege back from the newer save kept aside, its clock, acts, depth and boons', () => {
    expect(ENDGAME.version).toBe(VERSION);
    localStorage.setItem(ASIDE, JSON.stringify(ENDGAME));
    localStorage.setItem(KEY, JSON.stringify(before(false)));
    const save = loadSave('sorceress');
    expect(save.heroes?.sorceress?.run?.run.siege).toEqual(ENDGAME.heroes.sorceress.run.run.siege);
    expect(JSON.parse(localStorage.getItem(KEY)!).heroes.sorceress.run.run.siege).toEqual(ENDGAME.heroes.sorceress.run.run.siege);
    expect(localStorage.getItem(ASIDE)).toBeNull();
  });

  test('keeps a run the older build played on as its play left it', () => {
    localStorage.setItem(ASIDE, JSON.stringify(ENDGAME));
    localStorage.setItem(KEY, JSON.stringify(before(true)));
    const save = loadSave('sorceress');
    expect(save.heroes?.sorceress?.run?.run.siege).toBeUndefined();
    expect(save.heroes?.sorceress?.run?.time).toBe(ENDGAME.heroes.sorceress.run.time + 30);
  });
});
