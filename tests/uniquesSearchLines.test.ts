// HOR-3642 (a player's idea): the Uniques tab's search should find a unique by its properties, "barbarian" the ones with
// Barbarian skills and "+1 skill" the ones with a skill level. It read only names, bases and sets (HOR-846, HOR-3362),
// while the stash's other tabs searched every line of an item's box (HOR-3188). A kept unique answers by its box's lines
// now, in English or as the game reads it; a missing one's box shows only its name, so it answers by that alone.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import { ITEM_STATS } from './fixtures.ts';

// The game read in Korean, as a Korean player's is.
const korean = new Translator([ko as Record<string, string>]);
let reading: 'en' | 'ko' = 'en';
vi.mock('../src/game/lang/index.ts', async (original) => {
  const lang = await original<typeof import('../src/game/lang/index.ts')>();
  return { ...lang, tr: (text: string) => (reading === 'ko' ? korean.translate(text) : lang.tr(text)) };
});

const { useItemStats } = await import('../src/game/itemStats.ts');
const { makeUnique } = await import('../src/game/items.ts');
const { itemText } = await import('../src/game/stashSearch.ts');
const { matches, UNIQUE_SLOTS } = await import('../src/game/uniquesTab.ts');

const slot = (name: string) => UNIQUE_SLOTS.find((s) => s.name === name)!;

describe("the Uniques tab's search reads a kept unique's box (HOR-3642)", () => {
  beforeEach(() => useItemStats(ITEM_STATS));
  afterEach(() => {
    useItemStats(null);
    reading = 'en';
  });

  test('"+1 skill" finds a kept Stone of Jordan by its +1 to All Skills, and a class\'s name a kept Bane Ash by its skills', () => {
    const soj = slot('The Stone of Jordan');
    const box = itemText(makeUnique(soj, 29, 29), 'sorceress', 30);
    expect(box).toContain('+1 to all skills');
    expect(matches(soj, '+1 skill', () => [], box)).toBe(true);
    // Missing, its card names it and no more: it answers by name alone, as before.
    expect(matches(soj, '+1 skill')).toBe(false);
    expect(matches(soj, 'jordan')).toBe(true);
    // "+5 to Fire Bolt (Sorceress Only)", as "barbarian" finds Arreat's Face's Barbarian skill levels.
    const ash = slot('Bane Ash');
    const ashBox = itemText(makeUnique(ash, 5, 5), 'barbarian', 30);
    expect(matches(ash, 'sorceress', () => [], ashBox)).toBe(true);
    expect(matches(ash, 'barbarian', () => [], ashBox)).toBe(false);
    expect(matches(ash, 'sorceress')).toBe(false);
  });

  test('in Korean too: "모든 기술" finds the kept Stone of Jordan', () => {
    reading = 'ko';
    const soj = slot('The Stone of Jordan');
    const box = itemText(makeUnique(soj, 29, 29), 'sorceress', 30);
    expect(matches(soj, '모든 기술', () => [], box)).toBe(true);
    expect(matches(soj, '모든 기술')).toBe(false);
  });

  test('the tab hands its search each kept unique\'s box, as the stash\'s tabs do', () => {
    // character.ts can't run under Node: its wiring is read as written.
    const screen = readFileSync('src/game/character.ts', 'utf8');
    expect(screen).toContain("return matches(slot, uniquesUi.query, shownNames, copies.map((item) => searchText(item, view)).join(' '));");
    expect(screen).toContain('UNIQUE_SLOTS.filter(found)');
  });
});
