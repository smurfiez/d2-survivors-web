// A save code holds the biggest save a player can have (HOR-2987): a collector's full Uniques tab (a full tab alone was
// 57.7k characters with the real tables, past half the 100,000 import took), every stash tab and inventory full of rare
// rings, every hero dressed. What SAVES exports, it imports, and a save file that holds it is read.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, expect, test } from 'vitest';
import { INVENTORY_COLS, INVENTORY_ROWS, makeSetItem, makeUnique, rollBase, setItemList, STASH_COLS, STASH_ROWS, uniqueList, type Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { loadSave, MAX_CODE_LENGTH, MAX_SAVE_BYTES, readSaveCode, saveCode, type Save } from '../src/game/meta.ts';
import { MAX_SAVE_FILE_BYTES } from '../src/game/saveTransfer.ts';
import { ITEM_STATS } from './fixtures.ts';

const CLASSES = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'] as const;
const REAL_TABLES = 'public/d2/itemstats.json';
afterAll(() => useItemStats(null));

test("the biggest save's code is within what import takes, and reads back whole", async () => {
  // The real tables give uniques and set items all their stats, the most a code carries.
  useItemStats(existsSync(REAL_TABLES) ? (JSON.parse(readFileSync(REAL_TABLES, 'utf8')) as ItemStatData) : ITEM_STATS);
  const save: Save = loadSave('sorceress');
  const rings = (n: number, cls: (typeof CLASSES)[number]) => Array.from({ length: n }, (_, i): Item => ({ ...rollBase('Ring', 'rare', 99, 99, cls), at: { x: i % STASH_COLS, y: Math.floor(i / STASH_COLS) } }));
  save.uniques = [...uniqueList().map((u) => makeUnique(u, 99, 99)), ...setItemList().map((s) => makeSetItem(s, 99, 99))];
  for (const tab of ['shared1', 'shared2', 'shared3', ...CLASSES] as const) save.stashTabs[tab] = rings(STASH_COLS * STASH_ROWS, 'sorceress');
  for (const cls of CLASSES) {
    save.inventoryByClass[cls] = rings(INVENTORY_COLS * INVENTORY_ROWS, cls).map((ring, i) => ({ ...ring, at: { x: i % INVENTORY_COLS, y: Math.floor(i / INVENTORY_COLS) } }));
    save.equippedByClass[cls] = { ring1: rollBase('Ring', 'rare', 99, 99, cls), ring2: rollBase('Ring', 'rare', 99, 99, cls), amulet: rollBase('Amulet', 'rare', 99, 99, cls) };
  }
  const code = await saveCode(save);
  // Room to spare: a quarter of each limit at most, for gear and fields to come.
  expect(code.length).toBeLessThan(MAX_CODE_LENGTH / 4);
  expect(JSON.stringify(save).length).toBeLessThan(MAX_SAVE_BYTES / 4);
  expect(MAX_SAVE_FILE_BYTES).toBeGreaterThan(MAX_CODE_LENGTH);
  const read = await readSaveCode(code);
  expect('error' in read ? read.error : null).toBeNull();
  expect((read as { save: Save }).save.uniques).toHaveLength(save.uniques.length);
  expect((read as { save: Save }).save.stashTabs.shared3).toHaveLength(STASH_COLS * STASH_ROWS);
});
