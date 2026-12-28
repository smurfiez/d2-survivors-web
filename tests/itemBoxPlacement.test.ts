// HOR-5017: an item's box in the inventory went centred above its item, as D2's, and over the stats panel beside it for
// an item in the grid's left columns, hiding the numbers that preview what the item changes (HOR-222). It goes in the
// room on the inventory's side of the panel now (itemCompare.ts placeItemBox), and Shift's compare boxes with it
// (layoutCompare's `avoid`). Checked on the character screen as it's laid out at a 1080p desktop and a 1280×720
// window: style.css's 800×600 frame and its panels and D2's inventory grid.
import { describe, expect, test } from 'vitest';
import { CLEAR_SHRINK, layoutCompare, overlaps, placeItemBox, type Area, type Size } from '../src/game/itemCompare.ts';

// style.css: the panels in the 800×600 frame (.d2ui #character-panels .panel, #char-stats, #inventory-panel).
const PANEL_TOP = 60;
const PANEL = { width: 320, height: 432 };
const STATS_LEFT = 80;
const INVENTORY_LEFT = 400;
// D2's inventory grid on its panel (the extraction's ui.json inventory.grid), 10×4 cells.
const GRID = { x: 19, y: 255, cell: 29, columns: 10, rows: 4 };
// character.ts's EDGE and GAP.
const EDGE = 8;
const GAP = 8;
// A long unique's box in D2 pixels (Saracen's Chance in the player's screenshot is about this): drawn at the frame's
// scale.
const UNIQUE = { width: 240, height: 200 };

interface Layout {
  name: string;
  room: Area;
  stats: Area;
  /** A cell's area on the screen, `w`×`h` cells from column `x`, row `y`. */
  cell: (x: number, y: number, w?: number, h?: number) => Area;
  /** A box of `size` D2 pixels as drawn there. */
  box: (size: Size) => Size;
}

/** The character screen at `width`×`height`: the frame bottom-centred at its scale. */
function layout(name: string, width: number, height: number): Layout {
  const scale = Math.min(width / 800, height / 600);
  const left = width / 2 - 400 * scale;
  const top = height - 600 * scale;
  const at = (x: number, y: number, w: number, h: number): Area => ({ left: left + x * scale, top: top + y * scale, right: left + (x + w) * scale, bottom: top + (y + h) * scale });
  return {
    name,
    room: { left: EDGE, top: EDGE, right: width - EDGE, bottom: height - EDGE },
    stats: at(STATS_LEFT, PANEL_TOP, PANEL.width, PANEL.height),
    cell: (x, y, w = 1, h = 1) => at(INVENTORY_LEFT + GRID.x + x * GRID.cell, PANEL_TOP + GRID.y + y * GRID.cell, w * GRID.cell, h * GRID.cell),
    box: (size) => ({ width: size.width * scale, height: size.height * scale }),
  };
}

const SCREENS = [
  layout('1080p desktop (the report: 1920×1032)', 1920, 1032),
  layout('1280×720 window', 1280, 720),
];

const areaOf = (at: { left: number; top: number }, size: Size, scale = 1): Area => ({ left: at.left, top: at.top, right: at.left + size.width * scale, bottom: at.top + size.height * scale });
const inside = (a: Area, room: Area) => a.left >= room.left - 1e-6 && a.right <= room.right + 1e-6 && a.top >= room.top - 1e-6 && a.bottom <= room.bottom + 1e-6;

describe("an item's box clear of the stats panel (HOR-5017)", () => {
  for (const screen of SCREENS) {
    describe(screen.name, () => {
      const box = screen.box(UNIQUE);
      const items: Record<string, Area> = {
        "the grid's left edge, top row": screen.cell(0, 0),
        "the grid's left edge, bottom row": screen.cell(0, 3),
        "the grid's right edge": screen.cell(9, 1),
        'the bottom row, middle': screen.cell(4, 3),
        'an armour at the left edge (2×3)': screen.cell(0, 1, 2, 3),
      };

      test("D2's own place, centred above, went over the panel at the grid's left edge", () => {
        const d2 = areaOf(placeItemBox(screen.cell(0, 0), box, screen.room, GAP), box);
        expect(overlaps(d2, screen.stats)).toBe(true);
      });

      for (const [where, item] of Object.entries(items)) {
        test(`${where}: on the screen, off the stats panel and off its item`, () => {
          const placed = areaOf(placeItemBox(item, box, screen.room, GAP, screen.stats), box);
          expect(inside(placed, screen.room)).toBe(true);
          expect(overlaps(placed, screen.stats)).toBe(false);
          expect(overlaps(placed, item)).toBe(false);
        });
      }

      test('a box too tall for above or below its item still keeps off the panel', () => {
        const tall = { width: box.width, height: (screen.room.bottom - screen.room.top) * 0.8 };
        for (const item of Object.values(items)) {
          const placed = areaOf(placeItemBox(item, tall, screen.room, GAP, screen.stats), tall);
          expect(inside(placed, screen.room)).toBe(true);
          expect(overlaps(placed, screen.stats)).toBe(false);
        }
      });

      test('with Shift, the item and the worn boxes beside it keep off the panel, a ring’s three too', () => {
        for (const count of [2, 3]) {
          const boxes = Array.from({ length: count }, () => box);
          for (const item of Object.values(items)) {
            const full = layoutCompare(item, boxes, screen.room, GAP);
            const clear = layoutCompare(item, boxes, screen.room, GAP, screen.stats);
            expect(clear.scale).toBeGreaterThanOrEqual(full.scale * CLEAR_SHRINK);
            for (const at of clear.at) {
              const placed = areaOf(at, box, clear.scale);
              expect(inside(placed, screen.room)).toBe(true);
              expect(overlaps(placed, screen.stats)).toBe(false);
            }
          }
        }
      });
    });
  }

  test('with no stats panel up (the stash, a trade window), the box goes where D2’s does', () => {
    const screen = SCREENS[0];
    const box = screen.box(UNIQUE);
    const item = screen.cell(0, 0);
    expect(placeItemBox(item, box, screen.room, GAP, null)).toEqual(placeItemBox(item, box, screen.room, GAP));
    expect(layoutCompare(item, [box, box], screen.room, GAP, null)).toEqual(layoutCompare(item, [box, box], screen.room, GAP));
  });

  test("a box D2's place already keeps off the panel stays there", () => {
    const screen = SCREENS[0];
    const box = screen.box(UNIQUE);
    const item = screen.cell(9, 1);
    const d2 = placeItemBox(item, box, screen.room, GAP);
    expect(overlaps(areaOf(d2, box), screen.stats)).toBe(false);
    expect(placeItemBox(item, box, screen.room, GAP, screen.stats)).toEqual(d2);
  });
});
