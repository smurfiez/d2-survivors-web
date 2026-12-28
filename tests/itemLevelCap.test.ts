// An item's level is its run's minutes plus the difficulty's price minutes (pickups.ts dropItem), and a Terror climb
// keeps one world's minutes growing: players' items reached 1,007, past the 1,000 readItem held them to, and a stored
// save dropped them from the stash as it loaded (HOR-2879). Every item the game makes reads back.
import { describe, expect, test } from 'vitest';
import { type Item, readItem, rollItem } from '../src/game/items.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { itemFault } from '../src/game/saveCheck.ts';
import { ITEM_STATS } from './fixtures.ts';
import { loadSave, readSaveCode, saveCode, writeSave, type Save } from '../src/game/meta.ts';

const KEY = 'd2-survivors/save/v1';
const store = (raw: unknown) => localStorage.setItem(KEY, JSON.stringify(raw));

const ring = (level: number, id = `lvl${level}`) =>
  ({ id, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Fine Ring', level, mods: [{ stat: 'fireResist', value: 10 }], at: { x: 0, y: 0 } }) as Item;

const current = (changes: Partial<Save> = {}): Save => ({
  version: 13,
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

describe('an item from late in a long Terror climb (HOR-2879)', () => {
  test('reads back at the levels players reached, and far past them', () => {
    for (const level of [1003, 1007, 5000, 50_000]) expect(readItem(ring(level))?.level).toBe(level);
  });

  test('drops past minute 1,000 are not marked not legit (players saw every Terror drop in red)', () => {
    useItemStats(ITEM_STATS);
    try {
      for (let i = 0; i < 40; i++) expect(itemFault(rollItem(1100 + i, 300, { minRarity: 'magic', difficulty: 'hell', itemLevel: 99 }))).toBeNull();
    } finally {
      useItemStats(null);
    }
  });

  test('a drop at any clock, however long, is made within the most and never marked', () => {
    useItemStats(ITEM_STATS);
    try {
      for (const minute of [1e6, 5e6, 1e9]) {
        const item = rollItem(minute, 300, { minRarity: 'magic', difficulty: 'hell', itemLevel: 99 });
        expect(item.level).toBe(1_000_000);
        expect(itemFault(item)).toBeNull();
      }
    } finally {
      useItemStats(null);
    }
  });

  test('still refuses a level no play gives', () => {
    for (const level of [-1, Infinity, NaN]) expect(readItem(ring(level))).toBeNull();
    // A level past any clock is held to the most, never refused: it only prices the item.
    expect(readItem(ring(1e12))?.level).toBe(1_000_000);
  });

  test('stays in a stored save’s stash as it loads', () => {
    store(current({ stashTabs: { shared1: [ring(1007)] } }));
    expect(loadSave('amazon').stashTabs.shared1?.map((item) => item.level)).toEqual([1007]);
  });

  test('comes over in a save code', async () => {
    const result = await readSaveCode(await saveCode(current({ stashTabs: { shared1: [ring(1003)] } })));
    expect('error' in result ? result.error : result.save.stashTabs.shared1?.[0]?.level).toBe(1003);
  });

  test('a save an older build marked edited for one worn is legit again as it loads, once', () => {
    writeSave(current({ equippedByClass: { amazon: { ring1: ring(1007) } }, leaderboard: { edited: true } }));
    const read = loadSave('amazon');
    expect(read.leaderboard?.edited).toBeUndefined();
    expect(read.leaderboard?.rechecked).toBe(true);
  });

  test('a mark with a worn item no play gives stays, and a fresh mark is never undone by a later load', () => {
    const edited = { ...ring(7, 'str'), mods: [{ stat: 'strength', value: 999 }] } as Item;
    writeSave(current({ equippedByClass: { amazon: { ring1: edited } }, leaderboard: { edited: true } }));
    expect(loadSave('amazon').leaderboard).toMatchObject({ edited: true, rechecked: true });
    // Changed outside the game (its gold): its seal broken, marked on this load, and still marked on the next.
    writeSave(current({ equippedByClass: { amazon: { ring1: ring(20) } } }));
    const raw = JSON.parse(localStorage.getItem(KEY)!);
    raw.gold = 123_456;
    localStorage.setItem(KEY, JSON.stringify(raw));
    expect(loadSave('amazon').leaderboard?.edited).toBe(true);
    expect(loadSave('amazon').leaderboard?.edited).toBe(true);
  });
});
