// The level-up's slot bar fits the cards' column (HOR-1080): laid out for 6/6, it ran out of the column at Nightmare's
// 8/8 and Hell's 10/10, its passives' count under the skill tree. Its rows' zoom now comes from the slot count. The
// counts are measured in D2's font16 from the extracted public/d2/ui.json, or from its glyphs' widths below without it
// (CI, a fresh worktree).
import { describe, expect, test } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LEVEL_UP_COLUMN, SLOT_ROW_ZOOM, slotBarWidth, slotBarZoom } from '../src/game/cardLayout.ts';
import { BitmapFont, type FontInfo } from '../src/game/ui.ts';

const UI_JSON = fileURLToPath(new URL('../public/d2/ui.json', import.meta.url));
const info: FontInfo | undefined = existsSync(UI_JSON) ? JSON.parse(new TextDecoder().decode(readFileSync(UI_JSON))).fonts?.font16 : undefined;
const font = info && new BitmapFont(info, {} as ImageData);
// font16's widths of the counts' glyphs: "10/10" is 43 px. A flat 10 px a glyph made "6/6" 30 px against its 25, and
// the 6/6 bar no longer fit at SLOT_ROW_ZOOM.
const GLYPHS: Record<string, number> = { 0: 12, 1: 5, 2: 9, 3: 8, 4: 9, 5: 9, 6: 8, 7: 8, 8: 7, 9: 8, '/': 9 };
const glyphWidth = (text: string) => [...text].reduce((sum, c) => sum + GLYPHS[c], 0);
const width = (text: string) => (font ? font.width(text) : glyphWidth(text));

describe('the level-up slot bar', () => {
  test.skipIf(!font)("the glyphs' widths are font16's", () => {
    for (const c of Object.keys(GLYPHS)) expect(glyphWidth(c), c).toBe(font!.width(c));
  });

  for (const slots of [6, 8, 10]) {
    test(`${slots}/${slots}, every slot filled, fits the cards' column`, () => {
      const counts = 2 * width(`${slots}/${slots}`);
      const zoom = slotBarZoom(2 * slots, counts);
      expect(slotBarWidth(2 * slots, counts, zoom)).toBeLessThanOrEqual(LEVEL_UP_COLUMN);
    });
  }

  test("6/6 keeps the icons at their size; Nightmare's and Hell's go smaller in turn", () => {
    const zoom = (slots: number) => slotBarZoom(2 * slots, 2 * width(`${slots}/${slots}`));
    expect(zoom(6)).toBe(SLOT_ROW_ZOOM);
    expect(zoom(8)).toBeLessThan(zoom(6));
    expect(zoom(10)).toBeLessThan(zoom(8));
    // Still an icon: over 10 px of D2's 48.
    expect(zoom(10) * 48).toBeGreaterThan(10);
  });

  test('the bar at 10/10 at the old zoom ran out of the column', () => {
    expect(slotBarWidth(20, 2 * width('10/10'), SLOT_ROW_ZOOM)).toBeGreaterThan(LEVEL_UP_COLUMN);
  });
});
