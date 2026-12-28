// HOR-3505: a small charm couldn't go into the Charms window's bottom row, under a Grand Charm. The window grew from 5×3
// to 5×4 (HOR-1367, the owner's), but its grid's CSS kept three rows: the fourth was an implicit row a border high, so
// the grid's box ended above the bottom row D2's art draws, and a click there (character.ts cellAt) was off the grid.
// A small charm could go anywhere above, so only one with a Grand Charm over it found the row wouldn't take it.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CHARMS, dropAt } from '../src/game/itemGrid.ts';
import type { Item } from '../src/game/items.ts';

const css = new TextDecoder().decode(readFileSync('src/style.css'));
const html = new TextDecoder().decode(readFileSync('play/index.html'));

/** The declarations of the first rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf('}', at));
}

const count = (declaration: string, block: string) => Number(new RegExp(`${declaration}: repeat\\((\\d+), var\\(--cell\\)\\)`).exec(block)?.[1]);

describe("the Charms window's grid on the screen is the game's, 5×4 (HOR-3505)", () => {
  test("its CSS lays out the game's columns and rows", () => {
    const block = rule('#charms');
    expect(count('grid-template-columns', block)).toBe(CHARMS.columns);
    expect(count('grid-template-rows', block)).toBe(CHARMS.rows);
    expect(html).toContain(`Charms window (HOR-1367): her ${CHARMS.columns}×${CHARMS.rows} grid`);
  });

  test('a Small Charm goes into the bottom row under a Grand Charm', () => {
    const grand = { id: 'g', base: 'Grand Charm', type: 'charm', rarity: 'magic', name: 'g', level: 1, mods: [], at: { x: 0, y: 0 } } as unknown as Item;
    const small = { id: 's', base: 'Small Charm', type: 'charm', rarity: 'magic', name: 's', level: 1, mods: [] } as unknown as Item;
    expect(dropAt([grand], small, { x: 0, y: CHARMS.rows - 1 }, CHARMS)).toEqual({ fits: true, swap: null });
  });
});
