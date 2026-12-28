// The portals at an endgame level's end (HOR-8286, exitPortals.ts exitSpots; The Siege's four first, HOR-8155): the blue
// one nearest the hero and 1-4 red ones in a row on the far side, each label over its portal, on desktop
// screens. Nothing overlaps, nothing leaves the screen, and the row stands where the portals do: portal.ts
// keeps a portal PORTAL_MARGIN inside the screen, and the row keeps the same margin, so none is pulled in over its
// neighbour (the row kept 40 units, the portal 60: its outer ones drifted 20 units in).
import { describe, expect, it } from 'vitest';
import { BLUE_NEAR, exitSpots, LABEL_DROP, LABEL_RISE, LABEL_SPARE, labelSide, SMITH_CLEAR } from '../src/game/exitPortals.ts';
import { PORTAL_MARGIN, portalInView } from '../src/game/portal.ts';
import { viewScale } from '../src/game/renderScale.ts';

type Point = { x: number; y: number };
type Box = { left: number; right: number; top: number; bottom: number };

const hypot = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** The red gate's sheet (scenery.json redportal: 46×90, its foot at 23, 85) and a tap's slack round it (portal.ts TAP_SLACK). */
const GATE = { w: 46, h: 90, originX: 23, originY: 85, slack: 12 };
const gate = (p: Point): Box => ({ left: p.x - GATE.originX - GATE.slack, right: p.x - GATE.originX + GATE.w + GATE.slack, top: p.y - GATE.originY - GATE.slack, bottom: p.y - GATE.originY + GATE.h + GATE.slack });
/** font16's line at the labels' scale (worldText.ts setWorldTextScale), and the lines a label may wrap to at most here. */
const LINE = 16;
const label = (p: Point, width: number, scale: number, lines: number): Box => ({ left: p.x - width / 2, right: p.x + width / 2, top: p.y - LABEL_RISE - lines * LINE * scale, bottom: p.y - LABEL_RISE });

/** The screens: a small laptop, a desktop window and a wide one (CSS pixels). */
const SCREENS = [
  { name: 'laptop 1280×720', w: 1280, h: 720 },
  { name: 'desktop 1920×1080', w: 1920, h: 1080 },
  { name: 'window 800×600', w: 800, h: 600 },
];

describe("the portals' row", () => {
  for (const screen of SCREENS) {
    const scale = viewScale(screen.w, screen.h);
    const view = { halfW: screen.w / scale / 2, halfH: screen.h / scale / 2 };
    // World units per font pixel (worldText.ts setWorldTextScale).
    const text = Math.max(1, 1 / scale);
    // A label wraps to more lines the narrower its room: the Siege's longest, "Act V · Nihlathak · Key of Destruction", at
    // about 8 font pixels a letter.
    const lines = (width: number) => Math.ceil((38 * 8 * text) / width);
    for (const reds of [1, 2, 3, 4]) {
      for (const smith of [false, true]) {
        it(`${reds + 1} portals${smith ? ' and the smith' : ''} on a ${screen.name} stand apart, in view`, () => {
          const hero = { x: 1000, y: 500 };
          for (const at of [
            { x: 1100, y: 300 },
            { x: 900, y: 700 },
            { x: 1000, y: 500 },
          ]) {
            const spots = exitSpots(at, hero, view, reds, smith);
            const { blue, red, gap, blueWidth } = spots;
            expect(red).toHaveLength(reds);
            // The blue one nearest her, the red ones on the side `at` is on.
            expect(hypot(blue, hero)).toBe(BLUE_NEAR);
            for (const r of red) {
              expect(hypot(r, hero)).toBeGreaterThan(BLUE_NEAR);
              expect(Math.sign(r.y - hero.y)).toBe(at.y < hero.y ? -1 : 1);
            }
            // Where portal.ts puts each: the row's spot is the portal's, none pulled in.
            for (const p of [blue, ...red]) expect(portalInView(p, hero, view)).toEqual(p);
            // An even row, a label's room apart.
            for (let i = 1; i < red.length; i++) expect(red[i].x - red[i - 1].x).toBeCloseTo(gap, 9);
            const boxes: { name: string; box: Box }[] = [
              { name: 'blue gate', box: gate(blue) },
              { name: 'blue label', box: label(blue, blueWidth, text, lines(blueWidth)) },
              ...red.flatMap((r, i) => [
                { name: `red ${i} gate`, box: gate(r) },
                { name: `red ${i} label`, box: label(r, gap - LABEL_SPARE, text, lines(gap - LABEL_SPARE)) },
              ]),
            ];
            if (spots.smith) {
              // The smith (smithView.ts: about 60 wide, 100 tall over her feet) beside the blue one, clear of its label.
              const s = spots.smith;
              expect(Math.abs(s.x - blue.x)).toBe(blueWidth / 2 + SMITH_CLEAR);
              boxes.push({ name: 'smith', box: { left: s.x - 28, right: s.x + 28, top: s.y - 100, bottom: s.y } });
            }
            const screenBox = { left: hero.x - view.halfW, right: hero.x + view.halfW, top: hero.y - view.halfH, bottom: hero.y + view.halfH };
            for (const { name, box } of boxes) {
              expect(box.left, `${name} off the left`).toBeGreaterThanOrEqual(screenBox.left);
              expect(box.right, `${name} off the right`).toBeLessThanOrEqual(screenBox.right);
              expect(box.top, `${name} off the top`).toBeGreaterThanOrEqual(screenBox.top);
              expect(box.bottom, `${name} off the bottom`).toBeLessThanOrEqual(screenBox.bottom);
            }
            // A label's own portal's gate stands under it; any other two never meet.
            for (let i = 0; i < boxes.length; i++)
              for (let j = i + 1; j < boxes.length; j++) {
                const same = boxes[i].name.split(' ').slice(0, -1).join(' ') === boxes[j].name.split(' ').slice(0, -1).join(' ');
                if (!same) expect(overlap(boxes[i].box, boxes[j].box), `${boxes[i].name} on ${boxes[j].name}`).toBe(false);
              }
          }
        });
      }
    }
  }

  it('keeps the reds as far as the screen allows, the blue one on her other side, the row inside the portals’ margin', () => {
    const { blue, red, gap } = exitSpots({ x: 0, y: -50 }, { x: 0, y: 0 }, { halfW: 640, halfH: 360 }, 3);
    expect(red.every((r) => r.y === -190)).toBe(true);
    // A short screen brings the row in, its labels in view.
    expect(exitSpots({ x: 0, y: -50 }, { x: 0, y: 0 }, { halfW: 400, halfH: 300 }, 3).red[0].y).toBe(-144);
    expect(blue.y).toBe(BLUE_NEAR);
    expect(red[2].x + gap / 2).toBeLessThanOrEqual(640 - PORTAL_MARGIN.x);
  });
});

// HOR-9240, the lead's review: with a red portal by each act, the outer names stood under the HUD's top corners (the
// skill grid, the run's rows) whenever the row opened over her, and a name is all that says where a portal leads.
describe("a portal's name and the HUD's panels over the field", () => {
  const portal = { x: 200, y: 160 };
  const [w, h] = [150, 16];
  // The skill grid at the top left, in world units, as Game.ts hudPanels reads it.
  const grid = { left: 0, right: 160, top: 0, bottom: 70 };

  it('stands over its portal, as D2 names things, where no panel covers it', () => {
    expect(labelSide(portal, w, h, [])).toBe('above');
    expect(labelSide(portal, w, h, [{ left: 600, right: 900, top: 0, bottom: 200 }])).toBe('above');
  });

  it('goes under its portal where a panel covers it over it, clear of the gate', () => {
    // The name over it spans y 52-68: the grid's bottom at 70 covers it.
    expect(labelSide(portal, w, h, [grid])).toBe('below');
    expect(LABEL_DROP).toBeGreaterThan(17);
  });

  it('stays over it where a panel covers it under it too: no better place', () => {
    expect(labelSide(portal, w, h, [grid, { left: 0, right: 400, top: portal.y + LABEL_DROP, bottom: portal.y + LABEL_DROP + 40 }])).toBe('above');
  });

  it('on every screen, a row over her under a panel along the top has every name read under its portal', () => {
    for (const screen of SCREENS) {
      const scale = viewScale(screen.w, screen.h);
      const view = { halfW: screen.w / scale / 2, halfH: screen.h / scale / 2 };
      const hero = { x: 1000, y: 500 };
      const { red, gap } = exitSpots({ x: 1000, y: 300 }, hero, view, 4);
      // A band of panels across the top as tall as the names over the row reach.
      const top = hero.y - view.halfH;
      const band = { left: hero.x - view.halfW, right: hero.x + view.halfW, top, bottom: red[0].y - LABEL_RISE };
      for (const r of red) {
        expect(labelSide(r, gap - LABEL_SPARE, h, [band])).toBe('below');
        // Under its portal it stays on the screen.
        expect(r.y + LABEL_DROP + h).toBeLessThanOrEqual(hero.y + view.halfH);
      }
    }
  });
});
