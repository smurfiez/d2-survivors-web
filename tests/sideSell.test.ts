// The Sell button on a touch screen (HOR-692, HOR-600): it keeps the desktop's panels, Charsi's store
// beside the inventory, where a finger has no Shift-click. It
// now stands where the inventory panel's hint box is while an item is in hand, at D2's own button size.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { sideSellBox } from '../src/game/character.ts';

describe('the touch Sell button', () => {
  test("stands on the hint's box at D2's own button size, centred, never stretched to it", () => {
    // 1180×820: the hint box at the panels' scale; the button is D2's 128×35 panel button, as Close and Drop.
    expect(sideSellBox({ left: 870, top: 600, width: 146, height: 60 }, false)).toEqual({ left: 879, top: 613 });
    expect(sideSellBox({ left: 700, top: 500, width: 100, height: 40 }, false)).toEqual({ left: 686, top: 503 });
  });

  test("there's none with no hint on screen", () => {
    expect(sideSellBox(null, false)).toBeNull();
    expect(sideSellBox({ left: 0, top: 0, width: 0, height: 0 }, false)).toBeNull();
  });

  test('style.css shows it on a touch screen while an item is in hand where she buys', () => {
    const css = new TextDecoder().decode(readFileSync('src/style.css'));
    expect(css).toContain('html:not(.portrait) body.holding #character #sell-held.can-sell {');
  });
});
