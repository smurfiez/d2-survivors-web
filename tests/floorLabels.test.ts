// The names of gear on the floor never print over each other (HOR-236): where two would collide, one climbs straight
// up over the other, as D2 stacks its ground labels, and names far from each other stay over their own items.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { stackLabels, type LabelBox, type LabelGaps } from '../src/game/floorLabels.ts';

// Font16's names at a landscape screen's scale, and a small view's (HOR-214), where they're drawn half again larger.
const LANDSCAPE: LabelGaps = { across: 4, down: 1 };
const HEIGHT = 17;

/** mulberry32, for piles that come out the same every run. */
function generator(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `n` names round (x, y), within `spread` units of it: a boss's or a chest's pile. */
function pile(n: number, x: number, y: number, spread: number, seed: number, scale = 1): LabelBox[] {
  const random = generator(seed);
  return Array.from({ length: n }, () => ({
    x: x + (random() - 0.5) * 2 * spread,
    bottom: y + (random() - 0.5) * 2 * spread,
    width: (40 + Math.floor(random() * 160)) * scale,
    height: HEIGHT * scale,
  }));
}

/** The pairs of names (by index) whose boxes, with the gaps round them, cover each other once at `bottoms`. */
function overlaps(boxes: LabelBox[], bottoms: number[], gaps: LabelGaps) {
  const rects = boxes.map((b, i) => ({
    left: b.x - b.width / 2 - gaps.across / 2,
    right: b.x + b.width / 2 + gaps.across / 2,
    top: bottoms[i] - b.height - gaps.down,
    bottom: bottoms[i],
  }));
  const pairs: [number, number][] = [];
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      if (a.left < b.right - 1e-6 && b.left < a.right - 1e-6 && a.top < b.bottom - 1e-6 && b.top < a.bottom - 1e-6) pairs.push([i, j]);
    }
  return pairs;
}

describe('names on the floor stack as D2 stacks them (HOR-236)', () => {
  test('a lone name stays over its item', () => {
    expect(stackLabels([{ x: 10, bottom: 20, width: 60, height: HEIGHT }], LANDSCAPE)).toEqual([20]);
  });

  test("the issue's row: four items 40 units apart, whose names ran into each other, read one over the next", () => {
    const names = ['Wraith Strap', 'The Face of Horror', 'Bone Needle', 'Dragon Coil'];
    const boxes = names.map((name, i) => ({ x: i * 40, bottom: 0, width: name.length * 7, height: HEIGHT }));
    const bottoms = stackLabels(boxes, LANDSCAPE);
    expect(overlaps(boxes, bottoms, LANDSCAPE)).toEqual([]);
    // The leftmost keeps its place; the rest climb a line at a time, none farther than it has to.
    expect(bottoms[0]).toBe(0);
    for (const b of bottoms) expect(b).toBeLessThanOrEqual(0);
    expect(Math.min(...bottoms)).toBeGreaterThanOrEqual(-3 * (HEIGHT + LANDSCAPE.down));
  });

  for (const n of [2, 5, 12, 30, 60])
    test(`a pile of ${n} items: no two names cover each other, at either size, and each only moves up`, () => {
      for (const scale of [1, 1.54]) {
        const gaps = { across: LANDSCAPE.across * scale, down: LANDSCAPE.down * scale };
        for (let seed = 1; seed <= 20; seed++) {
          const boxes = pile(n, 100, 100, 25, seed * 7 + n, scale);
          const bottoms = stackLabels(boxes, gaps);
          expect(overlaps(boxes, bottoms, gaps)).toEqual([]);
          bottoms.forEach((b, i) => expect(b).toBeLessThanOrEqual(boxes[i].bottom));
          // The name lowest on the screen stays over its item.
          const lowest = boxes.reduce((best, b, i) => (b.bottom > boxes[best].bottom ? i : best), 0);
          expect(bottoms[lowest]).toBe(boxes[lowest].bottom);
        }
      }
    });

  test('every name of a pile right on one spot reads in a column over it, packed a line apart', () => {
    const boxes = Array.from({ length: 8 }, (_, i) => ({ x: 0, bottom: 0, width: 50 + i * 10, height: HEIGHT }));
    const bottoms = stackLabels(boxes, LANDSCAPE);
    expect([...bottoms].sort((a, b) => b - a)).toEqual(boxes.map((_, i) => (i ? -i * (HEIGHT + LANDSCAPE.down) : 0)));
  });

  test('taking one item from a pile: the names above it drop into its place, in the same order, and none collide', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const boxes = pile(10, 0, 0, 20, seed);
      const before = stackLabels(boxes, LANDSCAPE);
      const taken = seed % boxes.length;
      const rest = boxes.filter((_, i) => i !== taken);
      const after = stackLabels(rest, LANDSCAPE);
      const kept = before.filter((_, i) => i !== taken);
      expect(overlaps(rest, after, LANDSCAPE)).toEqual([]);
      // Nothing climbs higher for it, and none drops more than the taken name's line.
      after.forEach((b, i) => {
        expect(b).toBeGreaterThanOrEqual(kept[i] - 1e-9);
        expect(b - kept[i]).toBeLessThanOrEqual(boxes[taken].height + LANDSCAPE.down + 1e-9);
      });
      // Read top to bottom, the names keep their order.
      const order = (bottoms: number[]) => bottoms.map((b, i) => [b, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i);
      expect(order(after)).toEqual(order(kept));
    }
  });

  test("a pile doesn't move names lying elsewhere, and a far one doesn't move the pile's", () => {
    const here = pile(12, 0, 0, 25, 3);
    const far = [
      { x: 600, bottom: 0, width: 120, height: HEIGHT },
      { x: 0, bottom: 500, width: 120, height: HEIGHT },
      { x: 400, bottom: -300, width: 90, height: HEIGHT },
    ];
    const alone = stackLabels(here, LANDSCAPE);
    const together = stackLabels([...here, ...far], LANDSCAPE);
    expect(together.slice(0, here.length)).toEqual(alone);
    expect(together.slice(here.length)).toEqual(far.map((b) => b.bottom));
  });

  test('names side by side with room between them stay on their own lines', () => {
    const boxes = [
      { x: 0, bottom: 0, width: 60, height: HEIGHT },
      { x: 70, bottom: 3, width: 60, height: HEIGHT },
    ];
    expect(stackLabels(boxes, LANDSCAPE)).toEqual([0, 3]);
  });

  test('the same pile stacks the same way whatever order its items are listed in', () => {
    const boxes = pile(15, 0, 0, 30, 9);
    const bottoms = stackLabels(boxes, LANDSCAPE);
    const reversed = stackLabels([...boxes].reverse(), LANDSCAPE).reverse();
    expect(reversed).toEqual(bottoms);
  });
});

describe("the end's portals' names stay put and the pile's climb clear of them (HOR-8682)", () => {
  test('a pile under three portal labels: none of its names covers a portal\'s, nor another', () => {
    const portals: LabelBox[] = [-320, 0, 320].map((x) => ({ x, bottom: -100, width: 300, height: HEIGHT * 2 }));
    const boxes = pile(40, 0, -60, 160, 8682);
    const bottoms = stackLabels(boxes, LANDSCAPE, portals);
    const all = [...portals, ...boxes];
    expect(overlaps(all, [...portals.map((p) => p.bottom), ...bottoms], LANDSCAPE)).toEqual([]);
    // Each only climbs.
    bottoms.forEach((b, i) => expect(b).toBeLessThanOrEqual(boxes[i].bottom));
  });
  test('with none fixed it stacks as before', () => {
    const boxes = pile(30, 0, 0, 120, 236);
    expect(stackLabels(boxes, LANDSCAPE, [])).toEqual(stackLabels(boxes, LANDSCAPE));
  });
  test('Game wires them: the exit portals block their labels as they open and free them as they go', () => {
    const exits = readFileSync('src/game/exitPortals.ts', 'utf8');
    // Theirs and any name standing by them (HOR-8700: the Siege's stash chest's, keepClear).
    expect(exits).toMatch(/const names = \[\.\.\.this\.labels, \.\.\.this\.others\]\.map/);
    expect(exits).toMatch(/blockLabels\(this\.world, \[\.\.\.names, \.\.\.gates\]\)/);
    expect(exits).toMatch(/blockLabels\(this\.world, \[\]\)/);
    expect(readFileSync('src/game/pickups.ts', 'utf8')).toMatch(/stackLabels\(boxes, \{[^}]*\}, world\.labelBlocks \?\? \[\]\)/);
  });
});
