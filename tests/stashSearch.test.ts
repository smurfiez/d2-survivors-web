// HOR-3188 (Discord): a search on the stash that finds items by name, base or any line of their box, every word of it,
// as the Uniques tab's search finds uniques by name (HOR-846).
import { readFileSync } from 'node:fs';
import { beforeEach, afterEach, describe, expect, test } from 'vitest';
import { useItemStats } from '../src/game/itemStats.ts';
import type { Item } from '../src/game/items.ts';
import { itemText, searchWords, tabItems, textMatches } from '../src/game/stashSearch.ts';
import { ITEM_STATS } from './fixtures.ts';

const ring: Item = {
  id: 'r',
  base: 'Ring',
  type: 'ring',
  rarity: 'rare',
  name: 'Storm Loop',
  level: 30,
  mods: [
    { stat: 'lifeLeech', value: 5 },
    { stat: 'fireResist', value: 20 },
  ],
};

describe("the stash's search (HOR-3188)", () => {
  beforeEach(() => useItemStats(ITEM_STATS));
  afterEach(() => useItemStats(null));

  test('words, lower case; an empty box none', () => {
    expect(searchWords('  Life  STOLEN ')).toEqual(['life', 'stolen']);
    expect(searchWords('   ')).toEqual([]);
  });

  test("an item is found by its name, its base and its box's lines, every word anywhere in them", () => {
    const text = itemText(ring, 'sorceress', 30);
    expect(text).toContain('storm loop');
    for (const query of ['storm', 'ring', 'fire resist', 'life stolen', 'Fire loop']) expect(textMatches(text, searchWords(query)), query).toBe(true);
    for (const query of ['cold', 'shako', 'fire cold']) expect(textMatches(text, searchWords(query)), query).toBe(false);
  });

  test('the box is drawn as the screen draws it: a search box under the grid, matches kept, the rest dimmed, tabs marked', () => {
    // character.ts can't run under Node: its wiring is read as written.
    const screen = readFileSync('src/game/character.ts', 'utf8');
    expect(screen).toContain("tile.classList.toggle('dim'");
    expect(screen).toContain("button.classList.toggle('search-match'");
    expect(screen).toMatch(/stashUi\.query = '';\n\s+showStashSearch\(nodes\.stash, false/);
  });

  test("a search marks the Uniques tab's button when a kept unique matches (HOR-5756)", () => {
    const shako: Item = { id: 'h', base: 'Shako', type: 'head', rarity: 'unique', name: 'Harlequin Crest', level: 62, mods: [] };
    const stash = { tabs: { personal: [{ item: ring, x: 0, y: 0 }], shared1: [], shared2: [], shared3: [] }, uniques: new Map([['Harlequin Crest', [shako]]]) };
    const found = (item: Item) => textMatches(itemText(item, 'sorceress', 30), searchWords('harlequin'));
    expect(tabItems(stash, 'uniques').some(found)).toBe(true);
    expect(tabItems(stash, 'personal').some(found)).toBe(false);
    expect(tabItems(stash, 'shared1')).toEqual([]);
    // The screen marks each tab's button from tabItems, the Uniques tab's too.
    expect(readFileSync('src/game/character.ts', 'utf8')).toContain('tabItems(stash, tab).some(found)');
  });
});
