// HOR-7273: the wiki's automap legend draws every mark from the map's own pictures and colours, once each, so the two
// can't drift apart.
import { describe, expect, test } from 'vitest';
import { MARK_STYLE } from '../src/game/automap.ts';
import { GLYPHS, glyphCells } from '../src/game/mapGlyphs.ts';
import { MAP_LEGEND } from '../src/wiki/pages/gettingStarted.ts';

describe("the wiki's map legend (HOR-7273)", () => {
  test('has the hero and every mark the map draws, once each, in both languages', () => {
    expect(MAP_LEGEND.rows).toHaveLength(1 + Object.keys(MARK_STYLE).length);
    for (const [picture, what] of MAP_LEGEND.rows as { en: string; ko: string }[][]) {
      expect(picture.en).toMatch(/^<svg /);
      expect(picture.ko).toBe(picture.en);
      expect(what.en.length).toBeGreaterThan(0);
      expect(what.ko.length).toBeGreaterThan(0);
    }
  });

  test("each mark's picture is its glyph's pixels in its colour", () => {
    const pictures = (MAP_LEGEND.rows as { en: string }[][]).slice(1).map(([picture]) => picture.en);
    const kinds = Object.keys(MARK_STYLE) as (keyof typeof MARK_STYLE)[];
    for (const kind of kinds) {
      const { glyph, color } = MARK_STYLE[kind];
      const fill = `fill="#${color.toString(16).padStart(6, '0')}"`;
      const drawn = pictures.filter((svg) => svg.includes(fill) && (svg.match(/<rect x=/g) ?? []).length === glyphCells(glyph).length);
      expect(drawn.length, kind).toBeGreaterThan(0);
    }
  });

  test('every glyph is drawn by some mark', () => {
    expect(new Set(Object.values(MARK_STYLE).map((style) => style.glyph))).toEqual(new Set(Object.keys(GLYPHS)));
  });
});
