// HOR-6177: the stash's tabs are 12 rows tall, where D2R's 10 were. A save from before keeps every item on its cell; a
// save with items on the new rows reads back whole; and a build from before (a rollback, an older desktop app) that
// plays it loses nothing: it keeps the save aside, and this build brings back the cells it couldn't hold and the items
// past the 110 it lists. The panel's art and CSS follow the rows.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { STASH_MORE } from '../src/game/d2hud.ts';
import { laysOut, STASH } from '../src/game/itemGrid.ts';
import { STASH_COLS, STASH_ROWS, STASH_ROWS_BEFORE, type Item } from '../src/game/items.ts';
import { loadSave, readSaveCode, saveCode, writeSave } from '../src/game/meta.ts';
import { resetSaveTrouble } from '../src/game/saveTrouble.ts';

const KEY = 'd2-survivors/save/v1';
const ASIDE = `${KEY}/newer`;
const CSS = readFileSync('src/style.css', 'utf8');
/** What a build from before HOR-6177 lists of a tab: its 10 rows, and a set's worth past them. */
const OLD_MOST = STASH_COLS * STASH_ROWS_BEFORE + 10;

let ids = 0;
const ring = (x: number, y: number) =>
  ({ id: `tall${++ids}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Fine Ring', level: 3, mods: [{ stat: 'fireResist', value: 10 }], at: { x, y } }) as Item;
/** A tab of rings on every cell of the first `rows` rows. */
const rings = (rows: number) => Array.from({ length: STASH_COLS * rows }, (_, i) => ring(i % STASH_COLS, Math.floor(i / STASH_COLS)));
const cells = (items: Item[] | undefined) => (items ?? []).map((item) => [item.id, item.at]);
/** A save as this build writes it, with `items` on the hero's personal tab, as JSON. */
function stored(items: Item[]) {
  const save = loadSave('sorceress');
  save.stashTabs.sorceress = items;
  writeSave(save);
  return JSON.parse(localStorage.getItem(KEY)!) as Record<string, unknown> & { version: number; stashTabs: { sorceress: Record<string, unknown>[] } };
}

beforeEach(() => {
  localStorage.clear();
  resetSaveTrouble();
});

describe('a tab 12 rows tall', () => {
  test('10 wide and 12 tall, every cell one a ring takes', () => {
    expect([STASH.columns, STASH.rows]).toEqual([10, 12]);
    expect(laysOut(rings(STASH_ROWS), STASH)).toBe(true);
  });

  test("a save from before keeps every item on its cell, and the new rows are free", () => {
    const tab = rings(STASH_ROWS_BEFORE);
    const before = stored(tab);
    before.version = 14;
    localStorage.setItem(KEY, JSON.stringify(before));
    const save = loadSave('sorceress');
    expect(cells(save.stashTabs.sorceress)).toEqual(cells(tab));
    expect(laysOut([...save.stashTabs.sorceress!, ...Array.from({ length: 20 }, (_, i) => ring(i % 10, 10 + Math.floor(i / 10)))], STASH)).toBe(true);
  });

  test('items on the new rows read back on their cells, from the browser and from a code', async () => {
    const tab = rings(STASH_ROWS);
    stored(tab);
    expect(cells(loadSave('sorceress').stashTabs.sorceress)).toEqual(cells(tab));
    const read = await readSaveCode(await saveCode(loadSave('sorceress')));
    if (!('save' in read)) throw new Error(read.error);
    expect(cells(read.save.stashTabs.sorceress)).toEqual(cells(tab));
  });
});

describe('played by a build from before (a rollback)', () => {
  test("loses nothing: the cells it couldn't hold and the items it cut come back", () => {
    const tab = rings(STASH_ROWS);
    const newer = stored(tab);
    expect(newer.version).toBeGreaterThanOrEqual(16);
    // What a version 14 build wrote back: its 110, the 10 on the 11th row loose with no cell (its grid was full), and
    // the last 10 cut. It found a ring of its own in a run, kept too.
    const older = structuredClone(newer);
    older.version = 14;
    older.stashTabs.sorceress = older.stashTabs.sorceress.slice(0, OLD_MOST).map((item, i) => {
      if (i < STASH_COLS * STASH_ROWS_BEFORE) return item;
      const { at: _, ...loose } = item;
      return loose;
    });
    const found = { ...ring(0, 0), id: 'found' };
    delete (found as Partial<Item>).at;
    (older as Record<string, unknown>).inventoryByClass = { sorceress: [{ ...found, at: { x: 0, y: 0 } }] };
    localStorage.setItem(ASIDE, JSON.stringify(newer));
    localStorage.setItem(KEY, JSON.stringify(older));

    const save = loadSave('sorceress');
    expect(cells(save.stashTabs.sorceress)).toEqual(cells(tab));
    expect(save.inventoryByClass.sorceress?.map((item) => item.id)).toEqual(['found']);
    expect(localStorage.getItem(ASIDE)).toBeNull();
  });

  test("an item it moved out of the stash stays where it went, never twice", () => {
    const tab = rings(STASH_ROWS);
    const newer = stored(tab);
    const older = structuredClone(newer);
    older.version = 14;
    const moved = older.stashTabs.sorceress.pop()!;
    older.stashTabs.sorceress = older.stashTabs.sorceress.slice(0, OLD_MOST);
    (older as Record<string, unknown>).inventoryByClass = { sorceress: [{ ...moved, at: { x: 0, y: 0 } }] };
    localStorage.setItem(ASIDE, JSON.stringify(newer));
    localStorage.setItem(KEY, JSON.stringify(older));

    const save = loadSave('sorceress');
    const ids = [...save.stashTabs.sorceress!, ...(save.inventoryByClass.sorceress ?? [])].map((item) => item.id);
    expect(ids.filter((id) => id === moved.id)).toHaveLength(1);
    expect(save.inventoryByClass.sorceress?.[0].id).toBe(moved.id);
  });

  test('its import refuses a code from here, as a newer version\'s', async () => {
    stored(rings(STASH_ROWS));
    const code = await saveCode(loadSave('sorceress'));
    const bytes = Uint8Array.from(atob(code.slice('D2S1:'.length).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const raw = JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text());
    // Every build before reads up to 14 (15 with a weapon set put away).
    expect(raw.version).toBeGreaterThan(15);
  });
});

describe('the panel', () => {
  test("style.css draws as many rows as the code, and the panel as much taller", () => {
    expect(Number(/--stash-rows:\s*(\d+);/.exec(CSS)![1])).toBe(STASH_ROWS);
    expect(Number(/--stash-more:\s*(\d+)px;/.exec(CSS)![1])).toBe(STASH_MORE);
    expect(STASH_MORE).toBe((STASH_ROWS - STASH_ROWS_BEFORE) * 29);
  });

  test("its foot level with the inventory's and its top on the screen: 60 + 432 at most, from 0 at least", () => {
    expect(60 - STASH_MORE).toBeGreaterThanOrEqual(0);
  });
});
