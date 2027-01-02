// HOR-7713: an item sent to the stash was in neither the stash nor the collection (and HOR-7955, a charm in
// neither the bag nor the stash). Every path an item takes between the inventory, the stash's tabs and the Uniques tab
// (the Collection) on a touch screen, and with a mouse, ends with the item in exactly one place a player can find: a
// grid (the inventory, a stash tab), the Uniques tab, or the hand. Never nowhere, never twice, and the same once the
// save is written and read back.
//
// The touch paths (character.ts, Game.gearActions): a tap picks an item up into the hand, then the Stash button
// (moveHeld), a tap on the stash's grid (putDown) or on the Uniques list (keepHeld) puts it down; Collect (collectAll);
// a kept card's Swap (swapTwin); closing the stash puts the hand back (putBack). A mouse's Ctrl-click is toStash and
// fromStash. Each is a save action (saveActions.ts): the pure tests below drive them, and the Game's own handlers once
// each, as the screen calls them.
import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { CharacterActions } from '../src/game/character.ts';
import { GEMS_TAB, INVENTORY, roomFor, settle, SHARED_TABS, STASH, STASH_PAGES, STASH_TABS, stashTabAccepts, stow, type Cell, type GridName, type StashPage } from '../src/game/itemGrid.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { isJewel, itemSize, JEWEL, makeRuneword, makeSetItem, makeUnique, setItemList, uniqueList, type Item } from '../src/game/items.ts';
import { gridItems, importSave, loadSave, readSaveCode, saveCode, stashTab, writeSave, type Save } from '../src/game/meta.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { commit, type ActionBody, type ActionResult } from '../src/game/saveActions.ts';
import { keepUnique, uniquesKept, uniqueSlot, slotKey } from '../src/game/uniquesTab.ts';
import { SimRandom } from '../src/game/simRandom.ts';

vi.mock('../src/game/audio.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/audio.ts')>()),
  speak: () => {},
  itemSound: () => {},
}));

/** D2's item tables where the files are here (public/d2): runewords and uniques roll their stats with them. */
const TABLES = existsSync('public/d2/itemstats.json') ? (JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData) : null;
beforeAll(() => {
  if (TABLES) useItemStats(TABLES);
});

const CLS: ClassName = 'sorceress';
let ids = 0;
const fresh = <T extends Item>(item: T): T => Object.assign(item, { id: `t${++ids}` });
const def = (name: string) => RUNEWORDS.find((d) => d.name === name)!;

/** A runeword on each kind of base the Uniques tab keeps one on (HOR-6356), Infinity on its polearm first. */
const RUNEWORD_MAKERS: (() => Item)[] = [
  () => makeRuneword(def('Infinity'), 'Giant Thresher', false, 63, 85), // two-hand (the report's)
  () => makeRuneword(def('Infinity'), 'Thresher', true, 63, 85), // two-hand, ethereal: a twin of the first
  () => makeRuneword(def('Spirit'), 'Crystal Sword', false, 25, 40), // one-hand
  () => makeRuneword(def('Spirit'), 'Monarch', false, 25, 72), // shield
  () => makeRuneword(def('Dream'), 'Bone Visage', false, 65, 84), // head
  () => makeRuneword(def('Enigma'), 'Archon Plate', false, 65, 84), // body
  () => makeRuneword(def('Insight'), 'Giant Thresher', false, 27, 85), // two-hand
];
const uniqueOf = (name: string) => makeUnique(uniqueList().find((u) => u.name === name)!, 40, 85);
const setOf = (name: string) => makeSetItem(setItemList().find((s) => s.name === name)!, 40, 85);
const OTHER_MAKERS: (() => Item)[] = [
  () => uniqueOf('Harlequin Crest'),
  () => uniqueOf("The Reaper's Toll"),
  () => uniqueOf('Windforce'),
  () => uniqueOf("Gheed's Fortune"), // a unique charm: the Collection's Charms
  () => setOf("Tal Rasha's Guardianship"),
  () => setOf("Sigon's Visor"),
  () => ({ id: '', base: 'Grand Charm', type: 'charm', rarity: 'magic', name: 'Grand Charm', level: 40, mods: [{ stat: 'life', value: 20 }] }) as Item,
  () => ({ id: '', base: 'Small Charm', type: 'charm', rarity: 'magic', name: 'Small Charm', level: 40, mods: [{ stat: 'life', value: 5 }] }) as Item,
  () => ({ id: '', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 3, mods: [] }) as Item,
  () => ({ id: '', base: JEWEL, type: 'jewel', rarity: 'magic', name: 'Jewel', level: 40, mods: [{ stat: 'strength', value: 5 }] }) as Item,
];
const MAKERS = [...RUNEWORD_MAKERS, ...OTHER_MAKERS];
const filler = () => fresh({ id: '', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 3, mods: [] } as Item);
const gemFiller = () => fresh({ id: '', base: JEWEL, type: 'jewel', rarity: 'magic', name: 'Jewel', level: 40, mods: [{ stat: 'strength', value: 5 }] } as Item);

// ——— Where every item is ———

/** Every item the save holds where a player looks, each with where: every grid, the Uniques tab, the dolls, the hand. */
function placesOf(save: Save): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const add = (item: Item | undefined, where: string) => item && found.set(item.id, [...(found.get(item.id) ?? []), where]);
  for (const [cls, list] of Object.entries(save.inventoryByClass)) for (const item of list ?? []) add(item, `inventory:${cls}`);
  for (const [cls, list] of Object.entries(save.charmsByClass ?? {})) for (const item of list ?? []) add(item, `charms:${cls}`);
  for (const [tab, list] of Object.entries(save.stashTabs)) for (const item of list ?? []) add(item, `stash:${tab}`);
  for (const item of save.uniques ?? []) add(item, 'uniques');
  for (const [cls, worn] of Object.entries(save.equippedByClass)) for (const item of Object.values(worn ?? {})) add(item, `worn:${cls}`);
  add(save.cursor?.item, 'hand');
  return found;
}

/**
 * That every one of `ids` lies in exactly one place, and nothing else came or went; and that a player finds it there:
 * on its grid's cells as the screen settles them (itemGrid.ts settle, what character.ts draws), or on its place of the
 * Uniques tab as uniquesKept draws it, or in the hand. `loose`: ids allowed to wait loose on a full grid, as putBack
 * says ("it shows up once there's room").
 */
function holdsAll(save: Save, ids: ReadonlySet<string>, why: string, loose: ReadonlySet<string> = new Set()) {
  const places = placesOf(save);
  const twice = [...places].filter(([, where]) => where.length > 1);
  expect(twice, `${why}: an item in two places`).toEqual([]);
  expect([...ids].filter((id) => !places.has(id)), `${why}: an item gone`).toEqual([]);
  expect([...places.keys()].filter((id) => !ids.has(id)), `${why}: an item from nowhere`).toEqual([]);
  // Shown: each grid as the screen lays it out (a copy, so the test changes nothing), and the Uniques tab's places.
  const unshown: string[] = [];
  const grids: [Item[], typeof STASH][] = [
    ...Object.values(save.inventoryByClass).map((l) => [l ?? [], INVENTORY] as [Item[], typeof STASH]),
    ...Object.values(save.stashTabs).map((l) => [l ?? [], STASH] as [Item[], typeof STASH]),
  ];
  for (const [list, size] of grids) {
    const copy = structuredClone(list);
    const shown = new Set(settle(copy, size).placements.map((p) => p.item.id));
    for (const item of list) if (!shown.has(item.id) && !loose.has(item.id)) unshown.push(item.id);
  }
  const kept = uniquesKept(save);
  for (const item of save.uniques ?? []) if (!uniqueSlot(item) || !kept.get(slotKey(item))?.includes(item)) unshown.push(item.id);
  expect(unshown, `${why}: an item no screen shows`).toEqual([]);
}

/** The save written as the game writes it and read back as a page opening reads it. */
function reread(save: Save): Save {
  expect(writeSave(save)).toBe(true);
  return loadSave(CLS);
}

/** `body` committed as offline play does (Game.act), with a seed. */
let seedN = 1;
const run = (save: Save, body: ActionBody): ActionResult => commit(save, { ...body, seed: seedN++ });
const ok = (r: ActionResult) => {
  if (!r.ok) throw new Error(`refused: ${r.error}`);
  return r;
};

/** A camp's save: an empty one for CLS. */
function emptyCamp(): Save {
  localStorage.clear();
  const save = loadSave(CLS);
  save.inventoryByClass[CLS] = [];
  save.stashTabs = {};
  delete save.uniques;
  delete save.cursor;
  return save;
}

/** `list` (a grid of `size`) filled with rings (or `make`'s items) till no cell is free. */
function fill(list: Item[], size: typeof STASH, make: () => Item = filler) {
  for (let item = make(); roomFor(list, item, size); item = make()) stow(list, [item], size);
}

const idsOf = (save: Save) => new Set(placesOf(save).keys());

beforeEach(() => {
  ids = 0;
});

describe('each path from the inventory to the stash or the Collection (HOR-7713)', () => {
  const infinity = () => fresh(RUNEWORD_MAKERS[0]());

  test('Ctrl-click (toStash) into each tab, the Uniques tab too: there, once, and after the save is read back', () => {
    for (const page of STASH_PAGES) {
      const save = emptyCamp();
      const item = infinity();
      stow(gridItems(save, CLS, 'inventory'), [item], INVENTORY);
      const all = idsOf(save);
      ok(run(save, { kind: 'toStash', cls: CLS, item: item.id, page }));
      expect(placesOf(save).get(item.id)).toEqual([page === 'uniques' ? 'uniques' : `stash:${page === 'personal' ? CLS : page === 'gems' ? 'shared1' : page}`]);
      holdsAll(save, all, page);
      holdsAll(reread(save), all, `${page}, read back`);
    }
  });

  test('a tap and the Stash button (pickUp, moveHeld) into each tab and the Uniques tab', () => {
    for (const page of STASH_PAGES) {
      const save = emptyCamp();
      const item = infinity();
      stow(gridItems(save, CLS, 'inventory'), [item], INVENTORY);
      const all = idsOf(save);
      ok(run(save, { kind: 'pickUp', cls: CLS, item: item.id, from: { grid: 'inventory', ...item.at! } }));
      holdsAll(save, all, `${page}: in the hand`);
      ok(run(save, { kind: 'moveHeld', cls: CLS, page }));
      expect(save.cursor).toBeUndefined();
      expect(placesOf(save).get(item.id)).toEqual([page === 'uniques' ? 'uniques' : `stash:${page === 'personal' ? CLS : page === 'gems' ? 'shared1' : page}`]);
      holdsAll(reread(save), all, `${page}, read back`);
    }
  });

  test('a tap on the stash grid (putDown), on free cells and on an item, which comes up into the hand', () => {
    const save = emptyCamp();
    const item = infinity();
    const ring = filler();
    stow(gridItems(save, CLS, 'inventory'), [item], INVENTORY);
    stow(stashTab(save, CLS, 'shared1'), [ring], STASH);
    const all = idsOf(save);
    ok(run(save, { kind: 'pickUp', cls: CLS, item: item.id, from: { grid: 'inventory', ...item.at! } }));
    // On the ring at (0, 0): the polearm goes down over it and the ring comes up into the hand.
    ok(run(save, { kind: 'putDown', cls: CLS, grid: 'shared1', cell: { x: 0, y: 0 } }));
    expect(save.cursor?.item).toBe(ring);
    holdsAll(save, all, 'swapped');
    // Closing the stash puts the ring back where it came from, its cells now the polearm's: the tab's first free cell.
    ok(run(save, { kind: 'putBack' }));
    holdsAll(reread(save), all, 'put back, read back');
  });

  test('the Uniques tab full for its kind (a twin): refused on every path, the item stays where it was', () => {
    const save = emptyCamp();
    const kept = infinity();
    const twin = fresh(RUNEWORD_MAKERS[1]()); // Infinity on a Thresher, two-handed too: a twin of the kept one
    expect(keepUnique(save, kept)).toBeNull();
    stow(gridItems(save, CLS, 'inventory'), [twin], INVENTORY);
    const all = idsOf(save);
    const r = run(save, { kind: 'toStash', cls: CLS, item: twin.id, page: 'uniques' });
    expect(r.ok).toBe(false);
    expect(placesOf(save).get(twin.id)).toEqual([`inventory:${CLS}`]);
    ok(run(save, { kind: 'pickUp', cls: CLS, item: twin.id, from: { grid: 'inventory', ...twin.at! } }));
    const held = run(save, { kind: 'moveHeld', cls: CLS, page: 'uniques' });
    // A twin no better is refused into the hand; a better one swaps, the kept one up into the hand.
    if (held.ok) expect(save.cursor?.item).toBe(kept);
    else expect(save.cursor?.item).toBe(twin);
    holdsAll(save, all, 'twin');
    ok(run(save, { kind: 'putBack' }));
    holdsAll(reread(save), all, 'twin put back, read back');
  });

  test('a better twin (swapTwin, the kept card\'s Swap): the kept one lands in the cell the twin left, or nothing moves', () => {
    for (const full of [false, true]) {
      const save = emptyCamp();
      const kept = Object.assign(fresh(uniqueOf('Harlequin Crest')), { defense: 100 });
      const twin = Object.assign(fresh(uniqueOf('Harlequin Crest')), { defense: 140 });
      expect(keepUnique(save, kept)).toBeNull();
      const bag = gridItems(save, CLS, 'inventory');
      stow(bag, [twin], INVENTORY);
      if (full) fill(bag, INVENTORY);
      const all = idsOf(save);
      ok(run(save, { kind: 'swapTwin', cls: CLS, item: twin.id }));
      expect(save.uniques).toEqual([twin]);
      expect(placesOf(save).get(kept.id)).toEqual([`inventory:${CLS}`]);
      holdsAll(reread(save), all, `swap, full ${full}`);
    }
  });

  test("a runeword's better twin on another base, in a full bag: swapped into its cell, or refused with nothing moved", () => {
    const save = emptyCamp();
    // Infinity kept on a Giant Thresher, its better twin (a Forge upgrade) on a Thresher in a full bag: both two-handed.
    const kept = Object.assign(fresh(makeRuneword(def('Infinity'), 'Giant Thresher', false, 63, 85)), { defense: 1 });
    const twin = Object.assign(fresh(makeRuneword(def('Infinity'), 'Thresher', false, 63, 85)), { forge: { up: 1 } });
    expect(keepUnique(save, kept)).toBeNull();
    const bag = gridItems(save, CLS, 'inventory');
    stow(bag, [twin], INVENTORY);
    fill(bag, INVENTORY);
    const all = idsOf(save);
    const r = run(save, { kind: 'swapTwin', cls: CLS, item: twin.id });
    // Both are 2×4: the kept one fits where the twin lay. Either way, never lost.
    if (r.ok) expect(save.uniques).toEqual([twin]);
    else expect(save.uniques).toEqual([kept]);
    holdsAll(reread(save), all, 'runeword swap');
  });

  test('Collect (collectAll): what the Uniques tab lacks goes in from the bag, a twin and what lies on a full tab stay where they lay', () => {
    const save = emptyCamp();
    const items = MAKERS.map((make) => fresh(make()));
    const bag = gridItems(save, CLS, 'inventory');
    const tab = stashTab(save, CLS, 'shared2');
    items.forEach((item, i) => expect(stow(i % 3 ? tab : bag, [item], i % 3 ? STASH : INVENTORY), item.name).toBe(true));
    fill(tab, STASH);
    const all = idsOf(save);
    ok(run(save, { kind: 'collectAll', cls: CLS }));
    for (const item of items) expect(placesOf(save).get(item.id)?.length, item.name).toBe(1);
    // From the bag alone (HOR-8407): the tab's are where they lay.
    items.forEach((item, i) => i % 3 && expect(tab.includes(item), item.name).toBe(true));
    // Infinity on a Thresher is the Giant Thresher's twin (both two-handed): one of them went in, the other stayed.
    holdsAll(reread(save), all, 'collect');
  });

  test('a full tab refuses, by Ctrl-click and the Stash button alike, and the item stays in the bag or the hand', () => {
    const save = emptyCamp();
    const item = infinity();
    stow(gridItems(save, CLS, 'inventory'), [item], INVENTORY);
    fill(stashTab(save, CLS, 'personal'), STASH);
    const all = idsOf(save);
    expect(run(save, { kind: 'toStash', cls: CLS, item: item.id, page: 'personal' })).toMatchObject({ ok: false, error: 'tabRoom' });
    ok(run(save, { kind: 'pickUp', cls: CLS, item: item.id, from: { grid: 'inventory', ...item.at! } }));
    expect(run(save, { kind: 'moveHeld', cls: CLS, page: 'personal' })).toMatchObject({ ok: false, error: 'tabRoom' });
    expect(save.cursor?.item).toBe(item);
    ok(run(save, { kind: 'putBack' }));
    expect(placesOf(save).get(item.id)).toEqual([`inventory:${CLS}`]);
    holdsAll(reread(save), all, 'full tab');
  });

  test('a runeword on a base the tab knows no kind of goes in as a kind of its own, shown, and comes back out', () => {
    const save = emptyCamp();
    // Each kind of base, a weapon's hands too: Infinity on its polearm is two-handed, never a slot of its own.
    for (const make of RUNEWORD_MAKERS) {
      const item = fresh(make());
      stow(gridItems(save, CLS, 'inventory'), [item], INVENTORY);
    }
    const all = idsOf(save);
    for (const item of [...gridItems(save, CLS, 'inventory')]) run(save, { kind: 'toStash', cls: CLS, item: item.id, page: 'uniques' });
    holdsAll(save, all, 'every runeword');
    const back = reread(save);
    holdsAll(back, all, 'every runeword, read back');
    for (const item of [...(back.uniques ?? [])]) ok(run(back, { kind: 'fromStash', cls: CLS, item: item.id }));
    expect(back.uniques).toBeUndefined();
    holdsAll(back, all, 'every runeword out again');
  });
});

describe('random items through every path, full tabs and empty (HOR-7713)', () => {
  /** A random camp: some items kept, the bag and tabs part filled with test items, some tabs full of rings. */
  function randomCamp(random: SimRandom): Save {
    const save = emptyCamp();
    const pick = <T>(list: readonly T[]) => list[Math.floor(random.next() * list.length)];
    for (let i = 0; i < 3; i++) {
      const item = fresh(pick(MAKERS)());
      if (random.next() < 0.5) Object.assign(item, { defense: Math.floor(random.next() * 50) + 1 });
      keepUnique(save, item);
    }
    const bag = gridItems(save, CLS, 'inventory');
    for (let i = 0; i < 6; i++) {
      const item = fresh(pick(MAKERS)());
      if (random.next() < 0.5) Object.assign(item, { defense: Math.floor(random.next() * 80) + 1 });
      if (random.next() < 0.2) Object.assign(item, { forge: { up: 1 } });
      stow(bag, [item], INVENTORY);
    }
    for (const tab of STASH_TABS) {
      const list = stashTab(save, CLS, tab);
      const r = random.next();
      const make = tab === GEMS_TAB ? gemFiller : () => fresh(pick(MAKERS)());
      if (r < 0.3) fill(list, STASH, make);
      else if (r < 0.6) for (let i = 0; i < 3; i++) stow(list, [make()], STASH);
    }
    if (random.next() < 0.3) fill(bag, INVENTORY);
    return save;
  }

  /** Every item in a grid `cls` reaches with the stash open, with its grid and cell. */
  function reachable(save: Save): { item: Item; grid: Exclude<GridName, 'charms'> }[] {
    const grids: Exclude<GridName, 'charms'>[] = ['inventory', ...STASH_TABS];
    return grids.flatMap((grid) => gridItems(save, CLS, grid).map((item) => ({ item, grid })));
  }

  test('300 camps of 25 random moves: after every move, every item lies in exactly one place shown; read back, the same', () => {
    let refusedTotal = 0;
    let movedTotal = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const random = new SimRandom(seed);
      const pick = <T>(list: readonly T[]) => list[Math.floor(random.next() * list.length)];
      let save = randomCamp(random);
      const all = idsOf(save);
      const loose = new Set<string>();
      for (let step = 0; step < 25; step++) {
        const reach = reachable(save);
        const one = pick(reach);
        const page = pick(STASH_PAGES.filter((p) => p !== 'gems' || isJewel(one?.item ?? filler())));
        const roll = random.next();
        let body: ActionBody;
        if (save.cursor) {
          // In the hand: the Stash button, a tap on a tab's cell or the Uniques list, or the stash closed.
          const cell: Cell = { x: Math.floor(random.next() * STASH.columns), y: Math.floor(random.next() * STASH.rows) };
          const grid = pick(STASH_TABS.filter((tab) => stashTabAccepts(tab, save.cursor!.item)));
          body =
            roll < 0.3
              ? { kind: 'moveHeld', cls: CLS, page: isJewel(save.cursor!.item) || page !== 'gems' ? page : 'shared1' }
              : roll < 0.55
                ? { kind: 'putDown', cls: CLS, grid, cell }
                : roll < 0.7
                  ? { kind: 'keepHeld', cls: CLS }
                  : { kind: 'putBack' };
        } else if (roll < 0.25 && one?.grid === 'inventory') body = { kind: 'toStash', cls: CLS, item: one.item.id, page };
        else if (roll < 0.5 && one) body = { kind: 'pickUp', cls: CLS, item: one.item.id, from: { grid: one.grid, ...one.item.at! } };
        else if (roll < 0.6 && save.uniques?.length) {
          const kept = pick(save.uniques);
          body = random.next() < 0.5 ? { kind: 'pickUp', cls: CLS, item: kept.id, from: { uniques: true } } : { kind: 'fromStash', cls: CLS, item: kept.id };
        } else if (roll < 0.75 && one) body = { kind: 'swapTwin', cls: CLS, item: one.item.id };
        else if (roll < 0.85) body = { kind: 'collectAll', cls: CLS };
        else if (one && one.grid !== 'inventory') body = { kind: 'fromStash', cls: CLS, item: one.item.id };
        else continue;
        const held = save.cursor?.item.id;
        const r = run(save, body);
        if (r.ok) movedTotal++;
        else refusedTotal++;
        if (r.ok && body.kind === 'putBack' && r.done.aside === null && held) loose.add(held);
        holdsAll(save, all, `seed ${seed} step ${step} ${body.kind}${'page' in body ? ` ${body.page}` : ''}`, loose);
        if (step % 5 === 4) {
          save = reread(save);
          holdsAll(save, all, `seed ${seed} step ${step}, read back`, loose);
        }
      }
      // The stash closed: the hand put back, and the save read back.
      if (save.cursor) run(save, { kind: 'putBack' });
      holdsAll(reread(save), all, `seed ${seed}, closed and read back`, new Set([...loose, ...all]));
    }
    // The walk does move things, and is refused too (full tabs, twins).
    expect(movedTotal).toBeGreaterThan(2000);
    expect(refusedTotal).toBeGreaterThan(100);
  }, 600_000);
});

describe('a save code carries every item, the Charms window too (HOR-7955: an imported save, a charm gone)', () => {
  test('every test item in the bag, a tab, the Collection and the Charms window comes back from the code, each once', async () => {
    const save = emptyCamp();
    const bag = gridItems(save, CLS, 'inventory');
    for (const make of MAKERS) {
      const item = fresh(make());
      if (!stow(bag, [item], INVENTORY)) stow(stashTab(save, CLS, 'shared3'), [item], STASH);
      const kept = fresh(make());
      if (keepUnique(save, kept) !== null) stow(stashTab(save, CLS, 'personal'), [kept], STASH);
    }
    const charms = gridItems(save, CLS, 'charms');
    stow(charms, [fresh(OTHER_MAKERS[6]()), fresh(OTHER_MAKERS[7]())], { columns: 5, rows: 4 });
    const all = idsOf(save);
    holdsAll(save, all, 'made');
    const read = await readSaveCode(await saveCode(save));
    if ('error' in read) throw new Error(read.error);
    holdsAll(read.save, all, 'read from its code');
    localStorage.clear();
    expect(importSave(read.save)).toBe(true);
    holdsAll(loadSave(CLS), all, 'imported and read back');
  });
});

// ——— The Game's own handlers, as the screen calls them on a touch screen ———

type Bare = Record<string, unknown> & { gearActions: (cls: ClassName, refresh: () => void, stash?: boolean) => CharacterActions; putBack: () => boolean };
let make: (save: Save, tab: StashPage) => { game: Bare; actions: CharacterActions; notices: string[] };
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  const { Game } = await import('../src/game/Game.ts');
  make = (save, tab) => {
    const notices: string[] = [];
    const game = Object.create(Game.prototype) as Bare;
    const note = (t: string) => void notices.push(t);
    Object.assign(game, { save, camp: true, stashTab: tab, hud: { banner: note, refuse: note, charLine: note, note } });
    return { game, actions: game.gearActions(CLS, () => {}, true), notices };
  };
});

describe("the Game's touch handlers (HOR-7713)", () => {
  test('a tap then the Stash button with the Uniques tab open: Infinity lands on its place, and is there read back', () => {
    const save = emptyCamp();
    const item = fresh(RUNEWORD_MAKERS[0]());
    stow(gridItems(save, CLS, 'inventory'), [item], INVENTORY);
    const all = idsOf(save);
    const { actions } = make(save, 'uniques');
    actions.pickUp(item, { grid: 'inventory', ...item.at! });
    expect(save.cursor?.item).toBe(item);
    actions.moveHeld!();
    expect(save.uniques).toEqual([item]);
    holdsAll(save, all, 'kept');
    const back = loadSave(CLS);
    expect(back.uniques?.map((i) => i.id)).toEqual([item.id]);
    holdsAll(back, all, 'kept, read back as the page opens');
  });

  test('a tap then the Stash button on each shared tab, and on a full one (refused, put back as the stash closes)', () => {
    for (const tab of [...SHARED_TABS, 'personal'] as const) {
      for (const full of [false, true]) {
        const save = emptyCamp();
        const item = fresh(RUNEWORD_MAKERS[0]());
        stow(gridItems(save, CLS, 'inventory'), [item], INVENTORY);
        if (full) fill(stashTab(save, CLS, tab), STASH);
        const all = idsOf(save);
        const { game, actions, notices } = make(save, tab);
        actions.pickUp(item, { grid: 'inventory', ...item.at! });
        actions.moveHeld!();
        if (full) expect(notices).toContain('No room in this tab');
        game.putBack();
        expect(placesOf(save).get(item.id)).toEqual([full ? `inventory:${CLS}` : `stash:${tab === 'personal' ? CLS : tab}`]);
        holdsAll(loadSave(CLS), all, `${tab}, full ${full}, read back`);
      }
    }
  });

  test('Ctrl-click of a better twin onto the Uniques tab swaps through Game.swapIn: both found', () => {
    const save = emptyCamp();
    const kept = Object.assign(fresh(uniqueOf('Harlequin Crest')), { defense: 100 });
    const twin = Object.assign(fresh(uniqueOf('Harlequin Crest')), { defense: 140 });
    keepUnique(save, kept);
    stow(gridItems(save, CLS, 'inventory'), [twin], INVENTORY);
    const all = idsOf(save);
    const { actions } = make(save, 'uniques');
    actions.toStash!(twin);
    expect(save.uniques).toEqual([twin]);
    holdsAll(loadSave(CLS), all, 'swapped, read back');
  });

  test('Collect, then the stash closed: every item once, read back', () => {
    const save = emptyCamp();
    for (const make of MAKERS) stow(gridItems(save, CLS, 'inventory'), [fresh(make())], INVENTORY);
    const all = idsOf(save);
    const { game, actions } = make(save, 'shared1');
    actions.collectAll!();
    game.putBack();
    holdsAll(loadSave(CLS), all, 'collected, read back');
  });
});

// Items of every size: the Giant Thresher (2×4) the report's runeword is on fits a tab the rings left room on.
test('the test items are of the sizes the paths need', () => {
  expect(itemSize(RUNEWORD_MAKERS[0]())).toEqual([2, 4]);
});
