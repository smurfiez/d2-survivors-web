// Buying back from Charsi (HOR-261): what a hero sells stays on a page of her store, at her price, until that hero's
// next run, as many as her 10×10 page holds; saved, and read strictly from a save code.
import { describe, expect, test } from 'vitest';
import { INVENTORY, put, roomFor, SHARED_TABS, STASH } from '../src/game/itemGrid.ts';
import { readItem, sellPrice, wirtsLeg, type Item } from '../src/game/items.ts';
import {
  buyBack,
  buybackRoom,
  buyPrice,
  expireSold,
  loadSave,
  readSaveCode,
  saveCode,
  sellHeld,
  sellTo,
  soldItems,
  writeSave,
  type Save,
} from '../src/game/meta.ts';

const KEY = 'd2-survivors/save/v1';
const stored = () => JSON.parse(localStorage.getItem(KEY)!);
const store = (raw: unknown) => localStorage.setItem(KEY, JSON.stringify(raw));

let ids = 0;
const item = (base: string, type: string, extra: Partial<Item> = {}) =>
  ({ id: `sold${++ids}`, base, type, rarity: 'magic', name: `Fine ${base}`, level: 7, mods: [{ stat: 'life', value: 10 }], ...extra }) as Item;
const ring = (extra: Partial<Item> = {}) => item('Ring', 'ring', { name: 'Ring of the Fox', ...extra });
/** 2×3, as body armour lies in D2's grids. */
const armor = (extra: Partial<Item> = {}) => item('Quilted Armor', 'body', { name: 'Quilted Armor of the Whale', ...extra });
/** A unique with its D2 properties rolled, which buying back has to keep, as the game reads it. */
const soj = () =>
  readItem(ring({
    rarity: 'unique',
    name: 'The Stone of Jordan',
    level: 40,
    mods: [{ stat: 'allSkills', value: 1 }],
    stats: [
      { stat: 'item_allskills', value: 1 },
      { stat: 'item_maxmana_percent', value: 25 },
    ],
  }))!;

const save = (changes: Partial<Save> = {}): Save => ({
  version: 8,
  gold: 0,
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

/** A grid filled with rings to its last cell. */
const full = (size: typeof INVENTORY) => {
  const items: Item[] = [];
  for (let x = 0; x < size.columns; x++) for (let y = 0; y < size.rows; y++) put(items, ring(), { x, y });
  return items;
};

describe('selling to Charsi and buying back', () => {
  test('sold: its gold, and it lies on her Buy Back page with its hero, the newest first and on no grid cell', () => {
    const s = save({ gold: 10 });
    const a = ring({ at: { x: 3, y: 1 } });
    const b = armor();
    expect(sellTo(s, 'amazon', a)).toBe(sellPrice(a));
    sellTo(s, 'sorceress', b);
    expect(s.gold).toBe(10 + sellPrice(a) + sellPrice(b));
    expect(soldItems(s)).toEqual([
      { item: b, cls: 'sorceress' },
      { item: a, cls: 'amazon' },
    ]);
    expect(a.at).toBeUndefined();
  });

  test("the item in hand sold (her panel, or the touch Sell button, HOR-393): its price, off the hand, on her page", () => {
    const s = save({ gold: 10 });
    const a = armor();
    s.cursor = { item: a, cls: 'barbarian', from: { grid: 'inventory', x: 2, y: 0 } };
    expect(sellHeld(s)).toEqual({ item: a, cls: 'barbarian', price: sellPrice(a) });
    expect(s.gold).toBe(10 + sellPrice(a));
    expect(s.cursor).toBeUndefined();
    expect(soldItems(s)).toEqual([{ item: a, cls: 'barbarian' }]);
    // Nothing in hand sells nothing.
    expect(sellHeld(s)).toBeNull();
    expect(s.gold).toBe(10 + sellPrice(a));
  });

  test("Wirt's Leg in hand is refused and stays there (HOR-376), off her page, for no gold", () => {
    const s = save({ gold: 10 });
    const leg = wirtsLeg();
    const held = { item: leg, cls: 'sorceress' as const, from: { grid: 'inventory' as const, x: 0, y: 0 } };
    s.cursor = held;
    expect(sellHeld(s)).toBe('refused');
    expect(s.cursor).toBe(held);
    expect(s.gold).toBe(10);
    expect(soldItems(s)).toEqual([]);
  });

  test('bought back at her price, into the hero she trades with, as it was sold: mods, and a unique its stats', () => {
    const s = save({ gold: 0 });
    const unique = soj();
    const before = structuredClone(unique);
    sellTo(s, 'sorceress', unique);
    const price = buyPrice(unique);
    expect(price).toBeGreaterThan(sellPrice(unique));
    s.gold = price + 5;
    const [entry] = soldItems(s);
    const back = buyBack(s, entry, 'sorceress');
    expect(back).toBe(unique);
    expect(s.gold).toBe(5);
    expect(s.sold).toBeUndefined();
    const bag = s.inventoryByClass.sorceress!;
    // With what it cost (HOR-4744's follow-up): Charsi pays no more for it again (charsiPays).
    expect(bag).toEqual([{ ...before, at: { x: 0, y: 0 }, paid: price }]);
    expect(bag[0].stats).toEqual(before.stats);
    expect(bag[0].mods).toEqual(before.mods);
  });

  test("bought back in another hero's window it goes to that hero; from the menu, back to whoever sold it", () => {
    const s = save({ gold: 10_000 });
    sellTo(s, 'amazon', ring());
    sellTo(s, 'barbarian', ring());
    const [barbarians, amazons] = soldItems(s);
    buyBack(s, amazons, 'necromancer');
    expect(s.inventoryByClass.necromancer).toEqual([amazons.item]);
    buyBack(s, barbarians, null);
    expect(s.inventoryByClass.barbarian).toEqual([barbarians.item]);
    expect(s.sold).toBeUndefined();
  });

  test("from the menu, a seller with no room gets it in the stash; with no room anywhere it isn't sold back", () => {
    const s = save({ gold: 10_000, inventoryByClass: { druid: full(INVENTORY) } });
    sellTo(s, 'druid', ring());
    const [first] = soldItems(s);
    // The seller's personal tab first (HOR-405), then the shared ones.
    expect(buybackRoom(s, first, null)?.items).toBe(s.stashTabs.druid);
    buyBack(s, first, null);
    expect(s.stashTabs.druid).toEqual([first.item]);
    s.stashTabs.druid = full(STASH);
    sellTo(s, 'druid', ring());
    const [next] = soldItems(s);
    buyBack(s, next, null);
    expect(s.stashTabs.shared1).toEqual([next.item]);
    // The stash full too: refused, nothing paid, still hers.
    s.stashTabs = { druid: full(STASH), ...Object.fromEntries(SHARED_TABS.map((tab) => [tab, full(STASH)])) };
    sellTo(s, 'druid', ring());
    const [second] = soldItems(s);
    const gold = s.gold;
    expect(buybackRoom(s, second, null)).toBeNull();
    expect(buyBack(s, second, null)).toBeNull();
    expect(s.gold).toBe(gold);
    expect(soldItems(s)).toEqual([second]);
    // In a hero's window only that hero's inventory counts.
    expect(buyBack(s, second, 'druid')).toBeNull();
  });

  test("without the gold, or for an item she doesn't have, nothing changes", () => {
    const s = save();
    sellTo(s, 'paladin', armor());
    const [entry] = soldItems(s);
    s.gold = buyPrice(entry.item) - 1;
    expect(buyBack(s, entry, 'paladin')).toBeNull();
    expect(soldItems(s)).toEqual([entry]);
    s.gold = 1_000_000;
    expect(buyBack(s, { item: armor(), cls: 'paladin' }, 'paladin')).toBeNull();
    expect(roomFor(s.inventoryByClass.paladin ?? [], entry.item, INVENTORY)).not.toBeNull();
  });

  test('she keeps as many as her 10×10 page holds, the oldest going first', () => {
    const s = save();
    const rings = Array.from({ length: 101 }, () => ring());
    for (const r of rings) sellTo(s, 'assassin', r);
    expect(soldItems(s).map((e) => e.item)).toEqual(rings.slice(1).reverse());
    // Body armour is 2×3: five a row and three rows of them, 15; a ring still fits in the last row.
    const t = save();
    const armors = Array.from({ length: 16 }, () => armor());
    for (const a of armors) sellTo(t, 'barbarian', a);
    expect(soldItems(t).map((e) => e.item)).toEqual(armors.slice(1).reverse());
    // A ring sold now lies first, top left, and leaves room for four armours in the top row: the oldest goes.
    const last = ring();
    sellTo(t, 'barbarian', last);
    expect(soldItems(t).map((e) => e.item)).toEqual([last, ...armors.slice(2).reverse()]);
  });

  test("a hero's next run takes what it sold off her page, and only that", () => {
    const s = save();
    sellTo(s, 'amazon', ring());
    sellTo(s, 'sorceress', ring());
    sellTo(s, 'amazon', armor());
    expireSold(s, 'amazon');
    expect(soldItems(s).map((e) => e.cls)).toEqual(['sorceress']);
    expireSold(s, 'sorceress');
    expect(s.sold).toBeUndefined();
    expireSold(s, 'sorceress');
    expect(s.sold).toBeUndefined();
  });
});

describe('her Buy Back page in the save', () => {
  test('kept through a reload as it was, and an old save has none', () => {
    const s = save({ gold: 50 });
    sellTo(s, 'amazon', soj());
    sellTo(s, 'necromancer', armor());
    writeSave(s);
    expect(stored().sold).toHaveLength(2);
    const loaded = loadSave('amazon');
    expect(loaded.sold).toEqual(s.sold);
    store(save());
    expect(loadSave('amazon').sold).toBeUndefined();
  });

  test('a stored save keeps what makes sense of it: items readItem takes, of known heroes, as many as her page holds', () => {
    const good = ring();
    store({
      ...save(),
      sold: [
        { item: good, cls: 'paladin' },
        { item: ring(), cls: 'necromancer-of-the-east' },
        { item: { ...ring(), base: 'Ring of Power' }, cls: 'paladin' },
        'junk',
        { item: ring({ at: { x: 4, y: 2 } }), cls: 'druid' },
      ],
    });
    const loaded = loadSave('paladin');
    expect(loaded.sold?.map((e) => e.cls)).toEqual(['paladin', 'druid']);
    expect(loaded.sold?.[0].item).toEqual(good);
    expect(loaded.sold?.[1].item.at).toBeUndefined();
    store({ ...save(), sold: Array.from({ length: 250 }, () => ({ item: ring(), cls: 'amazon' })) });
    expect(loadSave('amazon').sold).toHaveLength(100);
    store({ ...save(), sold: { amazon: [ring()] } });
    expect(loadSave('amazon').sold).toBeUndefined();
  });

  describe('save codes', () => {
    const NOT_A_SAVE = "That code doesn't hold a save D2 Survivors can use.";
    const UNKNOWN_GEAR = "That code holds gear this version of D2 Survivors doesn't know. Reload this page to update, then try again.";
    const code = (raw: unknown) => saveCode(raw as Save);
    const error = async (raw: unknown) => {
      const result = await readSaveCode(await code(raw));
      return 'error' in result ? result.error : null;
    };
    const withSold = (sold: unknown) => ({ ...save({ gold: 100 }), sold });

    test('a code carries it, and one from before HOR-261 has none', async () => {
      const s = save({ gold: 100 });
      sellTo(s, 'amazon', soj());
      sellTo(s, 'sorceress', armor());
      const read = (await readSaveCode(await code(s))) as { save: Save };
      expect(read.save.sold).toEqual(s.sold);
      const old = (await readSaveCode(await code(save({ gold: 100 })))) as { save: Save };
      expect(old.save.sold).toBeUndefined();
    });

    test("refused: anything this version wouldn't have written", async () => {
      expect(await error(withSold({ amazon: [ring()] }))).toBe(NOT_A_SAVE);
      expect(await error(withSold(['junk']))).toBe(NOT_A_SAVE);
      expect(await error(withSold([{ item: ring(), cls: 'cow-king' }]))).toBe(NOT_A_SAVE);
      expect(await error(withSold([{ item: ring(), cls: '__proto__' }]))).toBe(NOT_A_SAVE);
      expect(await error(withSold(Array.from({ length: 101 }, () => ({ item: ring(), cls: 'amazon' }))))).toBe(NOT_A_SAVE);
      expect(await error(withSold([{ item: ring({ name: '<img src=x onerror=alert(1)>' }), cls: 'amazon' }]))).toBe(UNKNOWN_GEAR);
      expect(await error(withSold([{ item: { ...ring(), base: 'Ring of Power' }, cls: 'amazon' }]))).toBe(UNKNOWN_GEAR);
      expect(await error(withSold([{ cls: 'amazon' }]))).toBe(UNKNOWN_GEAR);
    });

    test('only an item and its hero reach the game, a clean copy on no cell, packed onto her page', async () => {
      const raw = JSON.parse(
        JSON.stringify(withSold([{ item: { ...ring({ at: { x: 1, y: 1 } }), extra: '<script>' }, cls: 'amazon', price: -5 }])).replace(
          '"cls"',
          '"__proto__":{"polluted":true},"cls"',
        ),
      );
      const read = (await readSaveCode(await code(raw))) as { save: Save };
      const [entry] = read.save.sold!;
      expect(Object.keys(entry).sort()).toEqual(['cls', 'item']);
      expect(entry.item).not.toHaveProperty('extra');
      expect(entry.item.at).toBeUndefined();
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      // As many as the page holds: 100 rings fit; 20 armours, five short.
      const armors = Array.from({ length: 20 }, () => ({ item: armor(), cls: 'amazon' }));
      const packed = (await readSaveCode(await code(withSold(armors)))) as { save: Save };
      expect(packed.save.sold).toHaveLength(15);
    });
  });
});
