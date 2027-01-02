// The Gems stash tab (2027-01-02): a 10×12 account-wide tab after the numbered shared tabs and before Uniques that
// holds jewels only, save version 27, rollback recovery, and the layout rule for runs.
// (docs/reference/items.md, docs/reference/saves.md, docs/superpowers/specs/2027-01-02-codex-stack-gems-tab-design.md §B)
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { INVENTORY, put, laysOut, SHARED_TABS, STASH, STASH_PAGES, STASH_TABS, GEMS_TAB, stashTabAccepts } from '../src/game/itemGrid.ts';
import { intoCount } from '../src/game/essences.ts';
import { JEWEL, makeEssence, makeUnique, uniqueList, type Item } from '../src/game/items.ts';
import { codexItem, searchItem } from '../src/game/questItems.ts';
import {
  buybackRoom,
  freshSave,
  gridItems,
  keepGear,
  loadSave,
  putBackLine,
  putBackTo,
  readSaveCode,
  SAVE_VERSION,
  saveCode,
  stashTab,
  stashTabOf,
  type Save,
} from '../src/game/meta.ts';
import { resetSaveTrouble } from '../src/game/saveTrouble.ts';
import { runWriteFault } from '../src/game/online/serverRules.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { SCREEN_CALLS } from '../src/game/commands.ts';
import { commit as apply, type ActionBody } from '../src/game/saveActions.ts';
import { collectedGemsLine, collectGemsLine, collectGemsTapAgain, COLLECT_GEMS_BUTTON, GEMS_NONE, GEMS_TAB_FULL, GEMS_TAB_NOTE } from '../src/game/gemsTab.ts';

const KEY = 'd2-survivors/save/v1';
const ASIDE = `${KEY}/newer`;
type Raw = Record<string, unknown> & { version: number; stashTabs: Record<string, Record<string, unknown>[]> };

let ids = 0;
const jewel = (at?: { x: number; y: number }): Item =>
  ({ id: `gem${++ids}`, base: JEWEL, type: 'jewel', rarity: 'magic', name: 'Jewel of the Fox', level: 30, mods: [{ stat: 'strength', value: 5 }], ...(at && { at }) }) as Item;
const ring = (at?: { x: number; y: number }): Item =>
  ({ id: `ring${++ids}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Fine Ring', level: 3, mods: [{ stat: 'fireResist', value: 10 }], ...(at && { at }) }) as Item;
const cells = (items: Item[] | undefined) => (items ?? []).map((item) => [item.id, item.at]);
const store = (raw: unknown) => localStorage.setItem(KEY, JSON.stringify(raw));
const stored = () => JSON.parse(localStorage.getItem(KEY)!) as Raw;
const filler = (items: Item[], size: { columns: number; rows: number }) => {
  for (let y = 0; y < size.rows; y++) for (let x = 0; x < size.columns; x++) if (!items.some((it) => it.at?.x === x && it.at?.y === y)) put(items, ring({ x, y }), { x, y });
};
const NOT_A_SAVE = "That code doesn't hold a save D2 Survivors can use.";
async function codeJson(code: string): Promise<Raw> {
  const bytes = Uint8Array.from(atob(code.slice('D2S1:'.length).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text()) as Raw;
}

beforeEach(() => {
  localStorage.clear();
  resetSaveTrouble();
});

describe('Gems tab model and save schema', () => {
  test('the Gems tab sits after shared6 and before Uniques, and accepts jewels only', () => {
    expect(GEMS_TAB).toBe('gems');
    expect(STASH_TABS).toEqual(['personal', ...SHARED_TABS, 'gems']);
    expect(STASH_PAGES).toEqual(['personal', ...SHARED_TABS, 'gems', 'uniques']);
    expect(stashTabAccepts('gems', jewel())).toBe(true);
    expect(stashTabAccepts('gems', ring())).toBe(false);
    expect(stashTabAccepts('gems', { type: 'charm' } as Pick<Item, 'type'>)).toBe(false);
    for (const tab of ['personal', ...SHARED_TABS] as const) {
      expect(stashTabAccepts(tab, jewel()), tab).toBe(true);
      expect(stashTabAccepts(tab, ring()), tab).toBe(true);
    }
    expect(SAVE_VERSION).toBe(27);
  });

  test('a save with jewels on the Gems tab round-trips at version 27, in storage and in a save code', async () => {
    const save = freshSave(false, 1);
    const jewels = [jewel({ x: 0, y: 0 }), jewel({ x: 4, y: 7 })];
    save.stashTabs.gems = structuredClone(jewels);
    store(save);
    const loaded = loadSave('sorceress');
    expect(cells(loaded.stashTabs.gems)).toEqual(cells(jewels));
    expect(stored().version).toBe(27);
    const code = await saveCode(loaded);
    expect((await codeJson(code)).version).toBe(27);
    const read = await readSaveCode(code);
    if (!('save' in read)) throw new Error(read.error);
    expect(cells(read.save.stashTabs.gems)).toEqual(cells(jewels));
  });

  test('a strict import refuses a non-jewel on the Gems tab', async () => {
    const save = freshSave(false, 1);
    save.stashTabs.gems = [jewel({ x: 0, y: 0 }), ring({ x: 2, y: 0 })];
    const read = await readSaveCode(await saveCode(save));
    expect(read).toEqual({ error: NOT_A_SAVE });
    // A code with a clean Gems tab imports.
    const clean = freshSave(false, 1);
    clean.stashTabs.gems = [jewel({ x: 0, y: 0 })];
    expect('save' in (await readSaveCode(await saveCode(clean)))).toBe(true);
  });

  test('a stored save moves a stray non-jewel out of Gems into the first shared tab with room, keeping the jewels', () => {
    const save = freshSave(false, 1);
    const jewels = [jewel({ x: 0, y: 0 })];
    const stray = ring({ x: 2, y: 0 });
    const raw = { ...save, stashTabs: { gems: [...structuredClone(jewels), structuredClone(stray)] } };
    store(raw);
    const loaded = loadSave('sorceress');
    expect(cells(loaded.stashTabs.gems)).toEqual(cells(jewels));
    expect(loaded.stashTabs.shared1?.map((it) => it.id)).toContain(stray.id);
    expect(loaded.stashTabs.gems?.some((it) => it.type !== 'jewel')).toBe(false);
    expect(stored().stashTabs.gems).toHaveLength(1);
  });

  test('with every shared tab full, a stray non-jewel waits loose on shared1, never on Gems', () => {
    const save = freshSave(false, 1);
    const stray = ring({ x: 0, y: 0 });
    const tabs: Record<string, Item[]> = { gems: [structuredClone(stray)] };
    for (const tab of SHARED_TABS) {
      const list: Item[] = [];
      filler(list, STASH);
      tabs[tab] = list;
    }
    store({ ...save, stashTabs: { ...structuredClone(tabs), gems: [structuredClone(stray)] } });
    const loaded = loadSave('sorceress');
    expect(loaded.stashTabs.gems ?? []).toEqual([]);
    const everywhere = Object.values(loaded.stashTabs).flat().filter((it) => it.id === stray.id);
    expect(everywhere).toHaveLength(1);
    expect(loaded.stashTabs.shared1?.filter((it) => it.id === stray.id)).toHaveLength(1);
  });

  test('a version 26 build that drops the Gems tab leaves the newer save aside, and this build brings its jewels back', () => {
    const save = freshSave(false, 1);
    const jewels = [jewel({ x: 1, y: 2 }), jewel({ x: 3, y: 4 })];
    save.stashTabs.shared2 = [ring({ x: 0, y: 0 })];
    save.stashTabs.gems = structuredClone(jewels);
    store(save);
    writeStored();
    const newer = JSON.parse(localStorage.getItem(KEY)!) as Raw;
    expect(newer.version).toBe(27);
    expect(newer.stashTabs.gems).toHaveLength(2);
    // The old build: version 26, gems dropped as an unknown tab, and it moved a ring on shared2.
    const older = structuredClone(newer);
    older.version = 26;
    delete older.stashTabs.gems;
    older.stashTabs.shared2.push({ ...ring({ x: 9, y: 9 }), id: 'oldfound' });
    localStorage.setItem(ASIDE, JSON.stringify(newer));
    store(older);

    const loaded = loadSave('sorceress');
    expect(cells(loaded.stashTabs.gems)).toEqual(cells(jewels));
    expect(loaded.stashTabs.shared2?.some((it) => it.id === 'oldfound')).toBe(true);

    const back = stored();
    expect(back.stashTabs.gems).toHaveLength(2);
    expect(localStorage.getItem(ASIDE)).toBeNull();

    // A codex stack's count comes back on the surviving item from the aside as well.
    const withCodex = freshSave(false, 1);
    const codex: Item = { id: 'codexstack000001', base: 'hcx', type: 'quest', rarity: 'unique', name: 'Horadric Codex', level: 0, mods: [], count: 4, at: { x: 0, y: 0 } };
    withCodex.inventoryByClass = { sorceress: [codex] };
    store(withCodex);
    writeStored();
    const newerCodex = JSON.parse(localStorage.getItem(KEY)!) as Raw;
    const olderCodex = structuredClone(newerCodex);
    olderCodex.version = 26;
    delete (olderCodex.inventoryByClass as Record<string, Record<string, unknown>[]>)!.sorceress[0].count;
    localStorage.setItem(ASIDE, JSON.stringify(newerCodex));
    store(olderCodex);
    const loadedCodex = loadSave('sorceress');
    expect(loadedCodex.inventoryByClass.sorceress?.[0]?.count).toBe(4);
  });
});

/** Writes the save in memory the way the game does (sealed, at this version), for the rollback tests. */
function writeStored() {
  const save = loadSave('sorceress');
  store(save);
}

describe('Gems tab placement rules in meta', () => {
  test('putBackTo never lands a non-jewel on the Gems tab, even when it is the only tab with room', () => {
    const save = freshSave(false, 1);
    const item = ring();
    save.inventoryByClass.sorceress = [];
    filler(save.inventoryByClass.sorceress, INVENTORY);
    for (const tab of ['personal', ...SHARED_TABS] as const) {
      const list = stashTab(save, 'sorceress', tab);
      filler(list, STASH);
    }
    save.stashTabs.gems = [];
    save.cursor = { item, cls: 'sorceress', from: { grid: 'inventory', x: 0, y: 0 } };
    const back = putBackTo(save);
    expect(back.aside).toBeNull();
    expect(save.stashTabs.gems).toEqual([]);
    expect(save.inventoryByClass.sorceress?.some((it) => it.id === item.id)).toBe(true);

    const gem = jewel();
    delete save.cursor;
    save.cursor = { item: gem, cls: 'sorceress', from: { grid: 'inventory', x: 0, y: 0 } };
    const gemBack = putBackTo(save);
    expect(gemBack.aside).toBe('gems');
    expect(save.stashTabs.gems?.map((it) => it.id)).toEqual([gem.id]);
    expect(putBackLine('X', 'gems')).toBe('X went to the Gems tab');
  });

  test('stashTabOf finds an item on the Gems tab', () => {
    const save = freshSave(false, 1);
    const gem = jewel({ x: 0, y: 0 });
    save.stashTabs.gems = [gem];
    expect(stashTabOf(save, 'sorceress', gem)).toBe('gems');
  });

  test('buybackRoom and keepGear skip the Gems tab for non-jewels, so a ring waits loose rather than landing there', () => {
    const save = freshSave(false, 1);
    filler(gridItems(save, 'sorceress', 'inventory'), INVENTORY);
    for (const tab of ['personal', ...SHARED_TABS] as const) filler(stashTab(save, 'sorceress', tab), STASH);
    save.stashTabs.gems = [];
    expect(buybackRoom(save, { item: ring(), cls: 'sorceress' }, null)).toBeNull();
    // A jewel may still use the Gems tab.
    const room = buybackRoom(save, { item: jewel(), cls: 'sorceress' }, null);
    expect(room?.items).toBe(save.stashTabs.gems);
    // keepGear: non-jewel goes loose on the personal tab, not Gems.
    const gearRing = ring();
    expect(keepGear(save, 'sorceress', [gearRing])).toBe('stash');
    expect(save.stashTabs.gems).toEqual([]);
    expect(save.stashTabs.sorceress?.some((it) => it.id === gearRing.id)).toBe(true);
  });

  test('the online layout rule accepts a valid Gems tab and refuses a non-jewel or overlapping cells', () => {
    const base = (): Save => {
      const save = freshSave(false, 1);
      save.stashTabs = {};
      return save;
    };
    const withGems = (items: Item[]): Save => {
      const save = base();
      save.stashTabs = { gems: items };
      return save;
    };
    const before = base();
    expect(runWriteFault(before, withGems([jewel({ x: 0, y: 0 })]), 'sorceress')).toBeNull();
    expect(runWriteFault(before, withGems([ring({ x: 0, y: 0 })]), 'sorceress')).toMatch(/^stashTabs\.gems/);
    expect(runWriteFault(before, withGems([jewel({ x: 0, y: 0 }), jewel({ x: 0, y: 0 })]), 'sorceress')).toMatch(/^stashTabs\.gems/);
    expect(laysOut([jewel()], STASH)).toBe(true);
  });
});


describe('Gems tab save actions and collectGems', () => {
  let seedN = 1;
  const act = (save: Save, body: ActionBody) => apply(save, { ...body, seed: seedN++ } as Parameters<typeof apply>[1]);
  const bag = (save: Save) => (save.inventoryByClass.sorceress ??= []);
  const fillGrid = (items: Item[], size: { columns: number; rows: number }) => {
    for (let y = 0; y < size.rows; y++) for (let x = 0; x < size.columns; x++) if (!items.some((it) => it.at?.x === x && it.at?.y === y)) put(items, ring({ x, y }), { x, y });
  };
  const cl = 'sorceress' as const;

  test('toStash routes a jewel to the Gems tab from any open page, falling back to the open tab when Gems is full, and refusing when neither fits', () => {
    for (const page of ['shared2', 'uniques'] as const) {
      const save = freshSave(false, 1);
      const gem = jewel({ x: 0, y: 0 });
      bag(save).push(gem);
      const r = act(save, { kind: 'toStash', cls: cl, item: gem.id, page });
      expect(r.ok).toBe(true);
      expect(cells(save.stashTabs.gems)).toEqual([[gem.id, { x: 0, y: 0 }]]);
      expect(bag(save)).toEqual([]);
    }
    // Gems full: a jewel falls back to the open tab shared2.
    {
      const save = freshSave(false, 1);
      const full: Item[] = [];
      for (let i = 0; i < 120; i++) full.push(jewel({ x: Math.floor(i / 12), y: i % 12 }));
      save.stashTabs.gems = full;
      const gem = jewel();
      bag(save).push(gem);
      const r = act(save, { kind: 'toStash', cls: cl, item: gem.id, page: 'shared2' });
      expect(r.ok).toBe(true);
      expect(save.stashTabs.shared2?.some((it) => it.id === gem.id)).toBe(true);
      expect(save.stashTabs.gems).toHaveLength(120);
    }
    // Gems full and the open tab full: refused tabRoom, save unchanged.
    {
      const save = freshSave(false, 1);
      const full: Item[] = [];
      for (let i = 0; i < 120; i++) full.push(jewel({ x: Math.floor(i / 12), y: i % 12 }));
      save.stashTabs.gems = full;
      const tab: Item[] = [];
      fillGrid(tab, STASH);
      save.stashTabs.shared2 = tab;
      const gem = jewel();
      bag(save).push(gem);
      const before = JSON.stringify(save);
      const r = act(save, { kind: 'toStash', cls: cl, item: gem.id, page: 'shared2' });
      expect(r).toMatchObject({ ok: false, error: 'tabRoom' });
      expect(JSON.stringify(save)).toBe(before);
    }
  });

  test('toStash of a non-jewel with the Gems page open goes to the first numbered shared tab with room, refusing when all are full', () => {
    const save = freshSave(false, 1);
    const item = ring({ x: 0, y: 0 });
    bag(save).push(item);
    const tab1: Item[] = [];
    fillGrid(tab1, STASH);
    save.stashTabs.shared1 = tab1;
    const r = act(save, { kind: 'toStash', cls: cl, item: item.id, page: 'gems' });
    expect(r.ok).toBe(true);
    expect(save.stashTabs.shared2?.some((it) => it.id === item.id)).toBe(true);
    expect(save.stashTabs.gems ?? []).toEqual([]);

    const save2 = freshSave(false, 1);
    const item2 = ring({ x: 0, y: 0 });
    bag(save2).push(item2);
    for (const tab of SHARED_TABS) {
      const list: Item[] = [];
      fillGrid(list, STASH);
      save2.stashTabs[tab] = list;
    }
    const before = JSON.stringify(save2);
    expect(act(save2, { kind: 'toStash', cls: cl, item: item2.id, page: 'gems' })).toMatchObject({ ok: false, error: 'tabRoom' });
    expect(JSON.stringify(save2)).toBe(before);
  });

  test('putDown refuses a non-jewel on the Gems tab, allows a jewel, and sends an essence back to its count', () => {
    for (const item of [ring({ x: 0, y: 0 }), jewel({ x: 0, y: 0 })]) {
      const save = freshSave(false, 1);
      bag(save).push(item);
      const lifted = act(save, { kind: 'pickUp', cls: cl, item: item.id, from: { grid: 'inventory', x: 0, y: 0 } });
      expect(lifted.ok).toBe(true);
      const before = JSON.stringify(save);
      const r = act(save, { kind: 'putDown', cls: cl, grid: 'gems', cell: { x: 0, y: 0 } });
      if (item.type === 'jewel') {
        expect(r.ok).toBe(true);
        expect(savedGemIds(save)).toEqual([item.id]);
      } else {
        expect(r).toMatchObject({ ok: false, error: 'jewels' });
        expect(JSON.stringify(save)).toBe(before);
      }
    }
    const save = freshSave(false, 1);
    bag(save).push(ring({ x: 0, y: 0 }));
    const essence = Object.assign(makeEssence(60, 2), { id: 'e1' });
    intoCount(save, essence);
    expect(act(save, { kind: 'liftToUse', cls: cl, item: 'e1', stash: false }).ok).toBe(true);
    const r = act(save, { kind: 'putDown', cls: cl, grid: 'gems', cell: { x: 2, y: 0 } });
    expect(r.ok).toBe(true);
    expect(save.stashTabs.gems ?? []).toEqual([]);
    expect(save.essences?.[0].count).toBe(2);
  });

  test('moveHeld routes jewels to Gems, non-jewels off the Gems page to the first shared tab, and keeps uniques on Uniques', () => {
    // jewel from inventory -> gems
    {
      const save = freshSave(false, 1);
      const gem = jewel({ x: 0, y: 0 });
      bag(save).push(gem);
      expect(act(save, { kind: 'pickUp', cls: cl, item: gem.id, from: { grid: 'inventory', x: 0, y: 0 } }).ok).toBe(true);
      expect(act(save, { kind: 'moveHeld', cls: cl, page: 'shared1' }).ok).toBe(true);
      expect(savedGemIds(save)).toEqual([gem.id]);
    }
    // non-jewel with page gems -> first numbered shared tab
    {
      const save = freshSave(false, 1);
      const item = ring({ x: 0, y: 0 });
      bag(save).push(item);
      expect(act(save, { kind: 'pickUp', cls: cl, item: item.id, from: { grid: 'inventory', x: 0, y: 0 } }).ok).toBe(true);
      const r = act(save, { kind: 'moveHeld', cls: cl, page: 'gems' });
      expect(r.ok).toBe(true);
      expect(save.stashTabs.shared1?.some((it) => it.id === item.id)).toBe(true);
      expect(save.stashTabs.gems ?? []).toEqual([]);
    }
    // jewel with page uniques -> gems
    {
      const save = freshSave(false, 1);
      const gem = jewel({ x: 0, y: 0 });
      bag(save).push(gem);
      expect(act(save, { kind: 'pickUp', cls: cl, item: gem.id, from: { grid: 'inventory', x: 0, y: 0 } }).ok).toBe(true);
      const r = act(save, { kind: 'moveHeld', cls: cl, page: 'uniques' });
      expect(r.ok).toBe(true);
      expect(savedGemIds(save)).toEqual([gem.id]);
    }
    // unique with page uniques -> keepHeld (Uniques tab)
    {
      const save = freshSave(false, 1);
      const uniq: Item = { ...makeUnique(uniqueList().find((u) => u.name === 'Harlequin Crest')!, 40, 85), id: 'uniq000000000001', at: { x: 0, y: 0 } };
      bag(save).push(uniq);
      expect(act(save, { kind: 'pickUp', cls: cl, item: uniq.id, from: { grid: 'inventory', x: 0, y: 0 } }).ok).toBe(true);
      const r = act(save, { kind: 'moveHeld', cls: cl, page: 'uniques' });
      expect(r.ok).toBe(true);
      expect(save.uniques?.some((it) => it.id === uniq.id)).toBe(true);
    }
    // gems full + jewel + page uniques -> tabRoom, jewel stays in hand
    {
      const save = freshSave(false, 1);
      const full: Item[] = [];
      for (let i = 0; i < 120; i++) full.push(jewel({ x: Math.floor(i / 12), y: i % 12 }));
      save.stashTabs.gems = full;
      const gem = jewel({ x: 0, y: 0 });
      bag(save).push(gem);
      expect(act(save, { kind: 'pickUp', cls: cl, item: gem.id, from: { grid: 'inventory', x: 0, y: 0 } }).ok).toBe(true);
      expect(act(save, { kind: 'moveHeld', cls: cl, page: 'uniques' })).toMatchObject({ ok: false, error: 'tabRoom' });
      expect(save.cursor?.item.id).toBe(gem.id);
    }
  });

  test('a bound quest item sent from the Gems page routes to the personal tab, not a shared one it cannot lie on', () => {
    for (const kind of ['moveHeld', 'toStash'] as const) {
      const save = freshSave(false, 1);
      const item = searchItem('inifuss');
      item.at = { x: 0, y: 0 };
      bag(save).push(item);
      expect(act(save, { kind: 'pickUp', cls: cl, item: item.id, from: { grid: 'inventory', x: 0, y: 0 } }).ok).toBe(true);
      const action: ActionBody = kind === 'moveHeld' ? { kind: 'moveHeld', cls: cl, page: 'gems' } : { kind: 'toStash', cls: cl, item: item.id, page: 'gems' };
      if (kind === 'toStash') {
        expect(act(save, { kind: 'putDown', cls: cl, grid: 'inventory', cell: { x: 0, y: 0 } }).ok).toBe(true);
      }
      expect(act(save, action).ok).toBe(true);
      expect(save.stashTabs[cl]?.some((it) => it.id === item.id)).toBe(true);
      expect(save.stashTabs.gems ?? []).toEqual([]);
      expect(SHARED_TABS.some((tab) => save.stashTabs[tab]?.some((it) => it.id === item.id))).toBe(false);
    }
  });

  test('moveHeld joins Codex stacks: no free cell needed when the stack has room; a non-jewel sent from Gems may route to a shared tab only for stack room too', () => {
    // shared1 is full except for a Codex stack with room for 2 more; inventory Codex moves in without a 2×2 cell.
    {
      const save = freshSave(false, 1);
      const stack: Item = { ...codexItem(), id: 'codexstack000001', count: 2, at: { x: 0, y: 0 } };
      const filled: Item[] = [stack];
      for (let x = 0; x < 10; x++) for (let y = 0; y < 12; y++) {
        if (x < 2 && y < 2) continue;
        filled.push(ring({ x, y }));
      }
      save.stashTabs.shared1 = filled;
      const moved: Item = { ...codexItem(), id: 'codexmove0000001', count: 1, at: { x: 0, y: 0 } };
      bag(save).push(moved);
      expect(act(save, { kind: 'pickUp', cls: cl, item: moved.id, from: { grid: 'inventory', x: 0, y: 0 } }).ok).toBe(true);
      expect(act(save, { kind: 'moveHeld', cls: cl, page: 'shared1' }).ok).toBe(true);
      expect(save.stashTabs.shared1?.filter((it) => it.base === codexItem().base)).toHaveLength(1);
      expect(save.stashTabs.shared1?.find((it) => it.id === stack.id)?.count).toBe(3);
      expect(save.cursor).toBeUndefined();
    }
    // From the Gems page with shared1 full but stack-room only: a Codex routes to shared1 and joins its stack.
    {
      const save = freshSave(false, 1);
      const stack: Item = { ...codexItem(), id: 'codexstack000002', count: 5, at: { x: 0, y: 0 } };
      const filled: Item[] = [stack];
      for (let x = 0; x < 10; x++) for (let y = 0; y < 12; y++) {
        if (x < 2 && y < 2) continue;
        filled.push(ring({ x, y }));
      }
      save.stashTabs.shared1 = filled;
      save.stashTabs.shared2 = [];
      const moved: Item = { ...codexItem(), id: 'codexmove0000002', count: 1, at: { x: 0, y: 0 } };
      bag(save).push(moved);
      expect(act(save, { kind: 'pickUp', cls: cl, item: moved.id, from: { grid: 'inventory', x: 0, y: 0 } }).ok).toBe(true);
      expect(act(save, { kind: 'moveHeld', cls: cl, page: 'gems' }).ok).toBe(true);
      expect(save.stashTabs.shared1?.find((it) => it.id === stack.id)?.count).toBe(6);
      expect(save.stashTabs.shared2 ?? []).toEqual([]);
    }
  });

  test('collectGems moves every jewel in inventory order until the tab is full, leaving the rest and counting what moved', () => {
    const save = freshSave(false, 1);
    const items = [jewel(), ring(), jewel(), jewel(), ring()];
    items.forEach((item, i) => {
      item.at = { x: i % 4, y: Math.floor(i / 4) };
      bag(save).push(item);
    });
    const jewels = items.filter((it) => it.type === 'jewel');
    const r = act(save, { kind: 'collectGems', cls: cl });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.done.count).toBe(3);
      expect(r.done.item?.id).toBe(jewels[0].id);
    }
    expect(savedGemIds(save)).toEqual(jewels.map((it) => it.id));
    expect(bag(save).filter((it) => it.type === 'jewel')).toEqual([]);
    expect(bag(save).filter((it) => it.type === 'ring')).toHaveLength(2);
    expect(collectedGemsLine(3)).toBe('3 jewels put in the Gems tab');
    expect(collectedGemsLine(1)).toBe('1 jewel put in the Gems tab');

    // 118 cells used (2 free), 4 jewels in the bag: only 2 move, 2 stay in the inventory.
    const partial = freshSave(false, 1);
    const almost: Item[] = [];
    for (let i = 0; i < 118; i++) almost.push(jewel({ x: i % 10, y: Math.floor(i / 10) }));
    partial.stashTabs.gems = almost;
    const four = [jewel(), jewel(), jewel(), jewel()];
    four.forEach((item, i) => {
      item.at = { x: i, y: 0 };
      bag(partial).push(item);
    });
    const pr = act(partial, { kind: 'collectGems', cls: cl });
    expect(pr.ok && pr.done.count).toBe(2);
    expect(savedGemIds(partial)).toHaveLength(120);
    expect(bag(partial).filter((it) => it.type === 'jewel')).toHaveLength(2);
  });

  test('collectGems refuses nothing with no jewels, and tabRoom when the tab is full, moving nothing', () => {
    const empty = freshSave(false, 1);
    bag(empty).push(ring({ x: 0, y: 0 }));
    const before = JSON.stringify(empty);
    expect(act(empty, { kind: 'collectGems', cls: cl })).toMatchObject({ ok: false, error: 'nothing' });
    expect(JSON.stringify(empty)).toBe(before);

    const full = freshSave(false, 1);
    const gems: Item[] = [];
    for (let i = 0; i < 120; i++) gems.push(jewel({ x: Math.floor(i / 12), y: i % 12 }));
    full.stashTabs.gems = gems;
    const stayed = jewel({ x: 0, y: 0 });
    bag(full).push(stayed);
    const fullBefore = JSON.stringify(full);
    expect(act(full, { kind: 'collectGems', cls: cl })).toMatchObject({ ok: false, error: 'tabRoom' });
    expect(JSON.stringify(full)).toBe(fullBefore);
    expect(GEMS_NONE).toBe('No jewels to collect');
    expect(GEMS_TAB_FULL).toBe('No room in the Gems tab');
    expect(GEMS_TAB_NOTE).toBe('Only jewels go here');
    expect(COLLECT_GEMS_BUTTON).toBe('Put every jewel from your inventory in the Gems tab');
    expect(collectGemsLine(0)).toBe('No jewels to collect');
    expect(collectGemsLine(1)).toBe('1 jewel to collect');
    expect(collectGemsLine(4)).toBe('4 jewels to collect');
    expect(collectGemsTapAgain(0)).toBeUndefined();
    expect(collectGemsTapAgain(2)).toBe('Tap again to collect them');
  });

  test('collectGems is a logged gear command and a strict action reader entry', () => {
    expect(SCREEN_CALLS.gear).toContain('collectGems');
    expect(readAction({ kind: 'collectGems', cls: 'sorceress' })).toEqual({ kind: 'collectGems', cls: 'sorceress' });
    expect(readAction({ kind: 'collectGems' })).toBeNull();
    expect(readAction({ kind: 'collectGems', cls: 'cow' })).toBeNull();
  });
});

/** The ids of the jewels on the save's Gems tab, in order. */
function savedGemIds(save: Save): string[] {
  return (save.stashTabs.gems ?? []).map((item) => item.id);
}
