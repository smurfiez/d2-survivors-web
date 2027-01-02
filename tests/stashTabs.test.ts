// The stash's tabs (HOR-405): a 10×12 personal tab for each hero and three shared ones (D2R's 10×10 two rows taller,
// HOR-6177). An old save's 6×8 stash
// is the first shared tab, its items on the same cells; the save and a save code read the tabs strictly.
import { describe, expect, test } from 'vitest';
import { laysOut, STASH } from '../src/game/itemGrid.ts';
import { type Item } from '../src/game/items.ts';
import { loadSave, readSaveCode, saveCode, stashItems, stashTab, stashTabOf, type Save } from '../src/game/meta.ts';

const KEY = 'd2-survivors/save/v1';
const stored = () => JSON.parse(localStorage.getItem(KEY)!);
const store = (raw: unknown) => localStorage.setItem(KEY, typeof raw === 'string' ? raw : JSON.stringify(raw));

let ids = 0;
type At = { x: number; y: number };
const item = (base: string, type: string, at?: At) =>
  ({ id: `tab${++ids}`, base, type, rarity: 'magic', name: `Fine ${base}`, level: 3, mods: [{ stat: 'fireResist', value: 10 }], ...(at && { at }) }) as Item;
// D2's sizes: a ring 1×1, a cap 2×2, a short bow 2×3.
const ring = (at?: At) => item('Ring', 'ring', at);
const cap = (at?: At) => item('Cap', 'head', at);
const bow = (at?: At) => item('Short Bow', 'weapon', at);

/** A save as this version writes it. */
const current = (changes: Partial<Save> = {}): Save => ({
  version: 27,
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
/** A version 5 save: one 6×8 stash every hero shared. */
const v5 = (stash: unknown[], changes: Record<string, unknown> = {}) => {
  const { stashTabs: _, ...rest } = current();
  return { ...rest, version: 5, stash, ...changes };
};

const NOT_A_SAVE = "That code doesn't hold a save D2 Survivors can use.";
const UNKNOWN_GEAR = "That code holds gear this version of D2 Survivors doesn't know. Reload this page to update, then try again.";
const code = (raw: unknown) => saveCode(raw as Save);
/** A code of `raw`'s JSON text as it is, for keys an object literal can't hold (`__proto__`). */
async function codeOfText(text: string) {
  const deflated = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  const bytes = new Uint8Array(deflated);
  return `D2S1:${btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}
const error = async (raw: unknown) => {
  const result = await readSaveCode(typeof raw === 'string' ? await codeOfText(raw) : await code(raw));
  return 'error' in result ? result.error : null;
};
const cells = (items: Item[] | undefined) => (items ?? []).map((i) => [i.id, i.at]);
const full = () => Array.from({ length: 120 }, (_, i) => ring({ x: Math.floor(i / 12), y: i % 12 }));

describe('the tabs', () => {
  test('each hero sees its own personal tab and the three shared ones', () => {
    const s = current({ stashTabs: { amazon: [ring({ x: 0, y: 0 })], shared2: [cap({ x: 4, y: 4 })] } });
    expect(stashTab(s, 'amazon', 'personal')).toHaveLength(1);
    expect(stashTab(s, 'sorceress', 'personal')).toHaveLength(0);
    expect(stashTab(s, 'sorceress', 'shared2')).toBe(s.stashTabs.shared2);
    expect(stashTabOf(s, 'amazon', s.stashTabs.amazon![0])).toBe('personal');
    expect(stashTabOf(s, 'druid', s.stashTabs.amazon![0])).toBeNull();
    expect(stashTabOf(s, 'druid', s.stashTabs.shared2![0])).toBe('shared2');
    expect(stashItems(s)).toHaveLength(2);
    expect(STASH).toEqual({ columns: 10, rows: 12 });
  });
});

describe('an old save (HOR-405)', () => {
  test("its 6×8 stash is the first shared tab, every item on the cell it had", () => {
    const stash = [bow({ x: 0, y: 0 }), ring({ x: 5, y: 7 }), cap({ x: 2, y: 3 }), ring({ x: 4, y: 0 })];
    store(v5(stash));
    const save = loadSave('amazon');
    expect(cells(save.stashTabs.shared1)).toEqual(cells(stash));
    expect(save.stashTabs).toEqual({ shared1: stash });
    // Written back as version 9, without the old field.
    expect(stored().version).toBe(27);
    expect(stored().stash).toBeUndefined();
    expect(stored().stashTabs.shared1).toEqual(stash);
  });

  test('a cell the 6×8 had no room for, or one another item had, takes the first free one as it did then', () => {
    // A ring at column 7 was off the 6×8, so it went to its first free cell; a second ring on (0, 0) moved too.
    const [a, b, c] = [ring({ x: 0, y: 0 }), ring({ x: 7, y: 0 }), ring({ x: 0, y: 0 })];
    store(v5([a, b, c]));
    expect(cells(loadSave('amazon').stashTabs.shared1)).toEqual([
      [a.id, { x: 0, y: 0 }],
      [b.id, { x: 0, y: 1 }],
      [c.id, { x: 0, y: 2 }],
    ]);
  });

  test('an item in the hand from the old stash goes back to the first shared tab', () => {
    const r = ring();
    store(v5([], { cursor: { item: r, cls: 'paladin', from: { grid: 'stash', x: 3, y: 2 } } }));
    expect(cells(loadSave('paladin').stashTabs.shared1)).toEqual([[r.id, { x: 3, y: 2 }]]);
  });

  test("an old code's stash comes in the same way", async () => {
    const stash = [bow({ x: 4, y: 5 }), ring({ x: 1, y: 1 })];
    const read = (await readSaveCode(await code(v5(stash)))) as { save: Save };
    expect(read.save.stashTabs).toEqual({ shared1: stash });
    // Version 4 codes too, and version 3's shared inventory.
    const read4 = (await readSaveCode(await code(v5(stash, { version: 4 })))) as { save: Save };
    expect(read4.save.stashTabs).toEqual({ shared1: stash });
  });
});

describe('save codes (HOR-405)', () => {
  test('a code carries every tab, each item on its cell', async () => {
    const save = current({
      stashTabs: {
        sorceress: [bow({ x: 8, y: 7 }), ring({ x: 0, y: 0 })],
        barbarian: [cap({ x: 3, y: 3 })],
        shared1: full(),
        shared3: [ring({ x: 9, y: 9 })],
      },
    });
    expect(await readSaveCode(await code(save))).toEqual({ save });
    // And back again, the same.
    const again = (await readSaveCode(await code(save))) as { save: Save };
    expect(await readSaveCode(await code(again.save))).toEqual({ save });
  });

  test('an item without a cell takes the first free one, if the tab has room', async () => {
    const r = ring();
    const read = (await readSaveCode(await code(current({ stashTabs: { shared2: [ring({ x: 0, y: 0 }), r] } })))) as { save: Save };
    expect(read.save.stashTabs.shared2![1].at).toEqual({ x: 0, y: 1 });
    // A tab with no room left for it (HOR-902): the save comes over, the item kept loose as the game keeps it.
    const crowded = (await readSaveCode(await code(current({ stashTabs: { shared2: [...full(), ring()] } })))) as { save: Save };
    expect(crowded.save.stashTabs.shared2!.length).toBe(121);
    expect(crowded.save.stashTabs.shared2![120].at).toBeUndefined();
  });

  test('refused: a tab id this version does not know', async () => {
    for (const id of ['shared0', 'shared7', 'personal', 'tyrael', 'Shared1', 'stash', '0', 'constructor', 'prototype', 'hasOwnProperty', 'toString']) {
      expect(await error(current({ stashTabs: { shared1: [ring({ x: 0, y: 0 })], [id]: [] } })), id).toBe(NOT_A_SAVE);
    }
    // __proto__ as a key of its own, as JSON.parse makes it: refused, and nothing polluted.
    const text = JSON.stringify(current({ stashTabs: { shared1: [] } })).replace('"stashTabs":{', '"stashTabs":{"__proto__":{"polluted":[]},');
    expect(text).toContain('"__proto__"');
    expect(await error(text)).toBe(NOT_A_SAVE);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test('refused: tabs and items of the wrong kind', async () => {
    for (const stashTabs of [undefined, null, [], 'shared1', 5, true, [[ring({ x: 0, y: 0 })]]]) {
      expect(await error({ ...current(), stashTabs }), JSON.stringify(stashTabs)).toBe(NOT_A_SAVE);
    }
    for (const tab of [null, {}, 'Ring', 7, { 0: ring({ x: 0, y: 0 }), length: 1 }]) {
      expect(await error({ ...current(), stashTabs: { shared1: tab } }), JSON.stringify(tab)).toBe(NOT_A_SAVE);
    }
    for (const value of [null, 'Ring', 7, [], [ring({ x: 0, y: 0 })], { base: 'Ring' }, { ...ring(), base: 'Ring of Power' }, { ...ring(), mods: 'x' }]) {
      expect(await error({ ...current(), stashTabs: { shared1: [value] } }), JSON.stringify(value)).toBe(UNKNOWN_GEAR);
    }
  });

  test('refused: deep nesting, wherever it is', async () => {
    // As JSON text: JSON.stringify of 5,000 levels overflows Node 22's stack in the test, before the game sees it
    // (HOR-445). JSON.parse reads it without recursing.
    const deep = `${'['.repeat(5000)}${JSON.stringify(ring({ x: 0, y: 0 }))}${']'.repeat(5000)}`;
    const nested = `${'{"shared1":'.repeat(5000)}{}${'}'.repeat(5000)}`;
    const withTabs = (tabs: string) => JSON.stringify({ ...current(), stashTabs: '@' }).replace('"@"', tabs);
    expect(await error(withTabs(`{"shared1":[${deep}]}`))).toBe(UNKNOWN_GEAR);
    expect(await error(withTabs(`{"shared1":${deep}}`))).toBe(UNKNOWN_GEAR);
    expect(await error(withTabs(deep))).toBe(NOT_A_SAVE);
    expect(await error(withTabs(nested))).toBe(NOT_A_SAVE);
  });

  test('refused: huge counts', async () => {
    expect(await error(current({ stashTabs: { shared1: Array.from({ length: 131 }, () => ring()) } }))).toBe(NOT_A_SAVE);
    expect(await error(current({ stashTabs: { shared1: Array.from({ length: 100_000 }, () => null) as unknown as Item[] } }))).not.toBeNull();
    // An old code's stash is held to the 6×8's count.
    expect(await error(v5(Array.from({ length: 59 }, () => ring())))).toBe(NOT_A_SAVE);
  });

  test('refused: a cell that is not one (off the 10×12 grid, negative, not whole)', async () => {
    const refused = [[ring({ x: 10, y: 0 })], [ring({ x: 0, y: 12 })], [ring({ x: -1, y: 0 })], [ring({ x: 1.5, y: 0 })]];
    for (const tab of refused) expect(await error(current({ stashTabs: { shared2: tab } })), JSON.stringify(cells(tab))).toBe(NOT_A_SAVE);
  });

  // HOR-902: a tab that doesn't lay out is settled as a stored save's is, not refused: a player's code was refused whole
  // over one item kept loose on a crowded tab.
  test('settled, not refused: items over one another, or past the edge, each moved to a free cell', async () => {
    const tabs = [
      [bow({ x: 9, y: 0 })],
      [bow({ x: 0, y: 8 })],
      [cap({ x: 0, y: 0 }), ring({ x: 1, y: 1 })],
      [ring({ x: 4, y: 4 }), ring({ x: 4, y: 4 })],
      [bow({ x: 3, y: 3 }), bow({ x: 4, y: 5 })],
    ];
    for (const tab of tabs) {
      const read = await readSaveCode(await code(current({ stashTabs: { shared2: tab } })));
      expect('save' in read, JSON.stringify(cells(tab))).toBe(true);
      const items = (read as { save: Save }).save.stashTabs.shared2!;
      expect(items.length).toBe(tab.length);
      expect(laysOut(items, STASH)).toBe(true);
    }
  });

  test('refused: a version 6 code with the old stash beside its tabs', async () => {
    expect(await error({ ...current(), stash: [] })).toBe(NOT_A_SAVE);
    expect(await error({ ...current(), stash: [ring()] })).toBe(NOT_A_SAVE);
  });

  test('only clean copies reach the game: an item keeps its fields and nothing else', async () => {
    const text = JSON.stringify(current({ stashTabs: { shared1: [ring({ x: 0, y: 0 })] } })).replace(
      '"base":"Ring"',
      '"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"onclick":"alert(1)","base":"Ring"',
    );
    const result = await readSaveCode(await codeOfText(text));
    const [read] = (result as { save: Save }).save.stashTabs.shared1!;
    expect(Object.keys(read).sort()).toEqual(['at', 'base', 'id', 'level', 'mods', 'name', 'rarity', 'type']);
    expect(Object.getPrototypeOf(read)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('the stored save (HOR-405)', () => {
  test('reads its tabs strictly too, keeping what makes sense: no unknown tab, no item readItem refuses, none on another', () => {
    const [a, b, c] = [cap({ x: 0, y: 0 }), ring({ x: 1, y: 1 }), ring({ x: 12, y: 0 })];
    const text = JSON.stringify(
      current({ stashTabs: { shared1: [a, b, c, null, 'Ring', { base: 'Ring' }] as Item[], tyrael: [ring()], shared2: 'x' as unknown as Item[] } as Save['stashTabs'] }),
    ).replace('"stashTabs":{', '"stashTabs":{"__proto__":{"shared3":[{"id":"x"}]},"constructor":[],');
    store(text);
    const save = loadSave('amazon');
    expect(Object.keys(save.stashTabs)).toEqual(['shared1']);
    // The ring under the cap and the one off the grid take the first free cells.
    expect(cells(save.stashTabs.shared1)).toEqual([
      [a.id, { x: 0, y: 0 }],
      [b.id, { x: 0, y: 2 }],
      [c.id, { x: 0, y: 3 }],
    ]);
    expect(({} as Record<string, unknown>).shared3).toBeUndefined();
    expect(Object.keys(stored().stashTabs)).toEqual(['shared1']);
  });

  test('a tab listing too many keeps a full tab of them', () => {
    store(current({ stashTabs: { shared1: Array.from({ length: 500 }, () => ring()) } }));
    expect(loadSave('amazon').stashTabs.shared1).toHaveLength(130);
  });
});
