// HOR-7065: the owner's call, 8 Nov: six shared stash tabs instead of D2R's three, each still 10×12. A save from before
// loads with its three tabs where they were and three more empty; a six-tab save round-trips, from the browser and in
// a code; and a build from before (a rollback, an older desktop app) that plays it loses nothing: it keeps the save
// aside, and this build brings back the tabs it dropped. The stash still opens on the first tab with something on it.
import { beforeEach, describe, expect, test } from 'vitest';
import { NEW_SHARED_TABS, SHARED_TABS, STASH, STASH_PAGES, STASH_TABS } from '../src/game/itemGrid.ts';
import { STASH_TAB_LABELS } from '../src/game/character.ts';
import { type Item } from '../src/game/items.ts';
import { firstStashTab, loadSave, putBackLine, readSaveCode, saveCode, writeSave } from '../src/game/meta.ts';
import { resetSaveTrouble } from '../src/game/saveTrouble.ts';

const KEY = 'd2-survivors/save/v1';
const ASIDE = `${KEY}/newer`;

let ids = 0;
const ring = (x: number, y: number) =>
  ({ id: `six${++ids}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Fine Ring', level: 3, mods: [{ stat: 'fireResist', value: 10 }], at: { x, y } }) as Item;
const cells = (items: Item[] | undefined) => (items ?? []).map((item) => [item.id, item.at]);
type Raw = Record<string, unknown> & { version: number; stashTabs: Record<string, Record<string, unknown>[]> };
/** A save as this build writes it, with `tabs` laid on its stash, as JSON. */
function stored(tabs: Record<string, Item[]>): Raw {
  const save = loadSave('sorceress');
  Object.assign(save.stashTabs, structuredClone(tabs));
  writeSave(save);
  return JSON.parse(localStorage.getItem(KEY)!) as Raw;
}
/** A code's JSON, as an older build's import reads it. */
async function codeJson(code: string): Promise<Raw> {
  const bytes = Uint8Array.from(atob(code.slice('D2S1:'.length).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text());
}
/** A ring on each of the six shared tabs, in a corner of its own. */
const sixTabs = () => Object.fromEntries(SHARED_TABS.map((tab, i) => [tab, [ring(i, i)]])) as Record<string, Item[]>;

beforeEach(() => {
  localStorage.clear();
  resetSaveTrouble();
});

describe('six shared tabs', () => {
  test("the personal tab, six shared ones and the Uniques tab, each shared one 10×12 and numbered on its button", () => {
    expect(SHARED_TABS).toEqual(['shared1', 'shared2', 'shared3', 'shared4', 'shared5', 'shared6']);
    expect(STASH_TABS).toEqual(['personal', ...SHARED_TABS, 'gems']);
    expect(STASH_PAGES).toEqual(['personal', ...SHARED_TABS, 'gems', 'uniques']);
    expect([STASH.columns, STASH.rows]).toEqual([10, 12]);
    expect(SHARED_TABS.map((tab) => STASH_TAB_LABELS[tab])).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(putBackLine('Fine Ring', 'shared6')).toBe('Fine Ring went to the stash, shared tab 6');
  });

  test('an old save (version 16, three shared tabs) loads with its items where they were and three empty tabs', () => {
    const old = { sorceress: [ring(0, 0)], shared1: [ring(1, 1)], shared2: [ring(2, 2), ring(9, 11)], shared3: [ring(3, 3)] };
    const raw = stored(old);
    raw.version = 16;
    localStorage.setItem(KEY, JSON.stringify(raw));
    const save = loadSave('sorceress');
    for (const [tab, items] of Object.entries(old)) expect(cells(save.stashTabs[tab as keyof typeof save.stashTabs]), tab).toEqual(cells(items));
    for (const tab of NEW_SHARED_TABS) expect(save.stashTabs[tab] ?? [], tab).toEqual([]);
    // Written back as this version, nothing moved.
    const back = JSON.parse(localStorage.getItem(KEY)!) as Raw;
    expect(back.version).toBe(27);
    expect(Object.keys(back.stashTabs).sort()).toEqual(['shared1', 'shared2', 'shared3', 'sorceress']);
  });

  test('a six-tab save round-trips: from the browser, and in a save code (Saves → Export/Import)', async () => {
    const tabs = sixTabs();
    stored(tabs);
    const loaded = loadSave('sorceress');
    for (const tab of SHARED_TABS) expect(cells(loaded.stashTabs[tab]), tab).toEqual(cells(tabs[tab]));
    const code = await saveCode(loaded);
    expect((await codeJson(code)).version).toBe(27);
    const read = await readSaveCode(code);
    if (!('save' in read)) throw new Error(read.error);
    for (const tab of SHARED_TABS) expect(cells(read.save.stashTabs[tab]), tab).toEqual(cells(tabs[tab]));
  });

  test("a code an older build made, with three shared tabs, imports with them where they were", async () => {
    const old = { shared1: [ring(0, 0)], shared3: [ring(4, 4)] };
    stored(old);
    const json = await codeJson(await saveCode(loadSave('sorceress')));
    expect(Object.keys(json.stashTabs).sort()).toEqual(['shared1', 'shared3']);
  });

  test('the stash opens on the personal tab, else the first shared tab with something on it, the new ones too', () => {
    stored({ shared5: [ring(0, 0)], shared6: [ring(1, 1)] });
    expect(firstStashTab(loadSave('sorceress'), 'sorceress')).toBe('shared5');
    localStorage.clear();
    stored({ shared2: [ring(0, 0)], shared4: [ring(1, 1)] });
    expect(firstStashTab(loadSave('sorceress'), 'sorceress')).toBe('shared2');
    localStorage.clear();
    stored({ sorceress: [ring(0, 0)], shared4: [ring(1, 1)] });
    expect(firstStashTab(loadSave('sorceress'), 'sorceress')).toBe('personal');
    localStorage.clear();
    expect(firstStashTab(loadSave('sorceress'), 'sorceress')).toBe('personal');
  });
});

describe('played by a build from before (a rollback, an older desktop app)', () => {
  test('loses nothing: the three tabs it dropped come back, and what it did on the others stands', () => {
    const tabs = sixTabs();
    const newer = stored(tabs);
    expect(newer.version).toBe(27);
    // What a version 16 build wrote back: shared4-6 dropped as tab ids it doesn't know. It moved shared1's ring to
    // shared2 and found one of its own.
    const older = structuredClone(newer);
    older.version = 16;
    for (const tab of NEW_SHARED_TABS) delete older.stashTabs[tab];
    older.stashTabs.shared2.push({ ...older.stashTabs.shared1.pop()!, at: { x: 5, y: 5 } });
    delete older.stashTabs.shared1;
    older.stashTabs.shared3.push({ ...ring(8, 8), id: 'found' });
    localStorage.setItem(ASIDE, JSON.stringify(newer));
    localStorage.setItem(KEY, JSON.stringify(older));

    const save = loadSave('sorceress');
    for (const tab of NEW_SHARED_TABS) expect(cells(save.stashTabs[tab]), tab).toEqual(cells(tabs[tab]));
    expect(save.stashTabs.shared1 ?? []).toEqual([]);
    expect(save.stashTabs.shared2!.map((item) => item.id)).toEqual([tabs.shared2[0].id, tabs.shared1[0].id]);
    expect(save.stashTabs.shared3!.map((item) => item.id)).toEqual([tabs.shared3[0].id, 'found']);
    expect(localStorage.getItem(ASIDE)).toBeNull();
  });

  test("its import refuses a code from here, as a newer version's, rather than drop three tabs", async () => {
    stored(sixTabs());
    const raw = await codeJson(await saveCode(loadSave('sorceress')));
    // Every build before reads up to 17 (15 with a weapon set put away, 17 with a runeword on two kinds of base).
    expect(raw.version).toBeGreaterThan(17);
  });
});
