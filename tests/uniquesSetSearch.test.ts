// HOR-3362: a player asked to see a set's pieces together in the stash. The Uniques tab keeps a set item in its
// slot's category (HOR-174, the user's call), and has no sort to add a set's to; its search finds a set's pieces by the
// set's name, all of them and only those, but its box said "Search uniques", nothing of sets. It says so now
// (uniquesTab.ts UNIQUES_SEARCH_HINT), and every set's name is held to finding its own pieces alone, head to foot.
import { describe, expect, test } from 'vitest';
import { setOf } from '../src/game/items.ts';
import { matches, UNIQUE_SLOTS, UNIQUES_SEARCH_HINT } from '../src/game/uniquesTab.ts';

const sets = [...new Set(UNIQUE_SLOTS.flatMap((s) => (s.set ? [s.set] : [])))];

describe("the Uniques tab's search shows a set whole (HOR-3362)", () => {
  test('its box says a set is searched by name', () => {
    expect(UNIQUES_SEARCH_HINT).toBe('Search by name or set');
  });

  test("every set's name finds every piece of that set and nothing else, in the tab's order", () => {
    // 1.14's 32 and D2R's Bane's Garments (HOR-9458).
    expect(sets).toHaveLength(33);
    for (const set of sets) {
      const found = UNIQUE_SLOTS.filter((s) => matches(s, set));
      const pieces = setOf({ rarity: 'set', name: found[0].name })!.pieces;
      expect(found.map((s) => s.name).sort(), set).toEqual([...pieces].sort());
      // As the tab's categories go: by slot as the paper doll does, then the weapons.
      expect(found, set).toEqual(UNIQUE_SLOTS.filter((s) => s.set === set));
    }
  });

  test("a set's name in part finds it too: \"tal rasha\", \"sigon\"", () => {
    expect(UNIQUE_SLOTS.filter((s) => matches(s, 'tal rasha')).map((s) => s.set)).toEqual(Array(5).fill("Tal Rasha's Wrappings"));
    expect(UNIQUE_SLOTS.filter((s) => matches(s, 'sigon')).map((s) => s.set)).toEqual(Array(6).fill("Sigon's Complete Steel"));
  });
});
