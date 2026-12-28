// HOR-9230: a worn item's picture bigger than its slot (a ring's 28 px in its 23 × 24 socket) hung 5 px right and 4 px
// down of it, on the mercenary's panel and in the inventory: the tile's grid track grew to the picture and started at
// the slot's corner. Node has no layout to measure, so the rule that keeps it centred is read from style.css.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The declarations of the rule whose selector is exactly `selector`. */
const rule = (selector: string) => {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].trim() === selector);
  return Object.fromEntries((found?.[2] ?? '').split(';').map((d) => d.split(':').map((s) => s.trim())).filter((d) => d.length === 2));
};

describe("a worn item's picture bigger than its slot", () => {
  test('is centred by the tile: a grid that centres what it holds', () => {
    expect(rule('.item')).toMatchObject({ display: 'grid', 'place-items': 'center' });
    // The picture may run past the tile on every side.
    expect(rule('.item.art')).toMatchObject({ overflow: 'visible' });
  });

  test("the tile keeps its slot's size and its one track the tile's, so the picture overflows every side alike", () => {
    expect(rule('.slot')).toMatchObject({ display: 'flex' });
    expect(rule('.slot > .item.art')).toEqual({ 'min-width': '0', 'min-height': '0', 'grid-template': 'minmax(0, 1fr) / minmax(0, 1fr)' });
  });
});
