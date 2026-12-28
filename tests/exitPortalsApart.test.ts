// HOR-9068 (a player's photo, Discord 3 Dec): at Uber Tristram's end the blue Town Portal and a red one ("Replay Terror
// N") opened on one spot, their labels over each other. exitSpots lays them apart, but on D2's map of Tristram each
// portal then moves on its own to ground the hero walks straight to (portal.ts openInView): next to a wall two wanted
// spots came to the same street point. Each now keeps clear of the portals laid before it (exitPortals.ts standsApart),
// the blue one first, so it stays the nearest.
import { existsSync, readFileSync } from 'node:fs';
import { Container } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { subtileCentre, type CampGrid } from '../src/game/camp.ts';
import { tierRun } from '../src/game/terror.ts';
import { MapWalls } from '../src/game/tristramMap.ts';
import type { World } from '../src/game/types.ts';

// The labels as a box of the text's own width (8 a letter, a 16-high line): Node has no canvas to draw font16 on.
vi.mock('../src/game/worldText.ts', () => ({
  worldTextScale: () => 1,
  worldLabel: (words: string, _color: string, maxWidth?: number) => {
    const label = new Container() as Container & { width: number; height: number };
    Object.defineProperty(label, 'width', { value: Math.min(words.length * 8, maxWidth ?? Infinity) });
    Object.defineProperty(label, 'height', { value: 16 });
    return label;
  },
}));
// The blue one's hue filter is a WebGL program Node can't build.
vi.mock('pixi.js', async (actual) => ({
  ...(await actual<typeof import('pixi.js')>()),
  ColorMatrixFilter: class {
    hue() {}
  },
}));
const { ExitPortalsView, BLUE_NEAR } = await import('../src/game/exitPortals.ts');

type Point = { x: number; y: number };
type Box = { left: number; right: number; top: number; bottom: number };
const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/** The red gate's sheet (scenery.json redportal: 46×90, its foot at 23, 85) and a tap's slack round it (portal.ts TAP_SLACK). */
const gate = (p: Point): Box => ({ left: p.x - 23 - 12, right: p.x + 23 + 12, top: p.y - 85 - 12, bottom: p.y + 5 + 12 });

/** A grid `size` cells square, blocked where `wall(sx, sy)` says. */
function grid(size: number, wall: (sx: number, sy: number) => boolean): CampGrid {
  const w = size * 5;
  const blocked = new Uint8Array(Math.ceil((w * w) / 8));
  for (let sy = 0; sy < w; sy++) for (let sx = 0; sx < w; sx++) if (wall(sx, sy)) blocked[(sy * w + sx) >> 3] |= 1 << ((sy * w + sx) & 7);
  return { width: size, height: size, blocked };
}

/** Uber Tristram's world round the hero at `hero`, on an 800 by 600 screen, on `walls`. */
function finaleWorld(hero: Point, walls: MapWalls): World {
  return {
    act: 0,
    time: 0,
    layer: new Container(),
    player: { ...hero, radius: 12 },
    view: { halfW: 400, halfH: 300 },
    events: [],
    timers: [],
    missiles: [],
    pickups: [],
    art: { missiles: {} },
    terror: tierRun(90, [], false, false, undefined, true),
    walls,
  } as unknown as World;
}

const REDS = ['Terror 91', 'Replay Terror 90', 'Terror 92'].map((text) => ({ text, color: 'white' as const }));

/**
 * The end's portals opened round the hero, the end's spot `at` (Game.openExits: where she came in), each spot cleared to
 * the street as Game.clearSpot does on the map: what stands where, and whether anything of one (its gate, its label)
 * stands over another's.
 */
function openAt(walls: MapWalls, hero: Point, at: Point, reds: number) {
  const world = finaleWorld(hero, walls);
  const view = new ExitPortalsView(world, REDS.slice(0, reds), at, (p) => walls.nearestOpen(p.x, p.y));
  const things = view.portals.map((p, i) => {
    const label = view.labels[i];
    return { at: { x: p.x, y: p.y }, gate: gate(p), label: { left: label.x - label.width / 2, right: label.x + label.width / 2, top: label.y - label.height, bottom: label.y } };
  });
  const clashes: string[] = [];
  for (let i = 0; i < things.length; i++) {
    for (let j = i + 1; j < things.length; j++) {
      const [a, b] = [things[i], things[j]];
      for (const [what, x, y] of [
        ['gates', a.gate, b.gate],
        ['labels', a.label, b.label],
        ['label over gate', a.label, b.gate],
        ['gate under label', a.gate, b.label],
      ] as const) {
        if (overlap(x, y)) clashes.push(`${i}-${j} ${what}`);
      }
    }
  }
  const near = things.map((t) => Math.hypot(t.at.x - hero.x, t.at.y - hero.y));
  view.remove();
  return { things, clashes, blueNearest: near.every((d) => d >= near[0]), blueDistance: near[0] };
}

describe("the end's portals on Tristram's map stand apart, their labels too (HOR-9068)", () => {
  test('her back to a wall, the end below her: the red one no longer opens on the blue one', () => {
    // A wall 20 units down the screen from her: the red ones' wanted spots below her lie in it, and their nearest street
    // in plain sight was the blue one's spot over her.
    const hero = subtileCentre(50, 50);
    const walls = new MapWalls(grid(20, (sx, sy) => subtileCentre(sx, sy).y - hero.y > 20), { x: 0, y: 0 }, hero);
    for (const reds of [1, 2, 3]) {
      const end = openAt(walls, hero, { x: hero.x - 64, y: hero.y + 100 }, reds);
      expect(end.clashes, `${reds} red`).toEqual([]);
      for (const { at } of end.things) expect(walls.blocked(at.x, at.y)).toBe(false);
      // The blue one picks first: still the nearest, where it stood before.
      expect(end.blueNearest).toBe(true);
      expect(end.blueDistance).toBeLessThanOrEqual(BLUE_NEAR + 20);
    }
  });

  test('in a narrow street: the red one moves along it, clear of the blue one; with no room for every label, gates apart', () => {
    // A street 40 units high across the screen: the red one's spot and the blue one's came to its edges, one over the other.
    const hero = subtileCentre(50, 50);
    const walls = new MapWalls(grid(20, (sx, sy) => Math.abs(subtileCentre(sx, sy).y - hero.y) > 20), { x: 0, y: 0 }, hero);
    for (const atDy of [-100, 100]) {
      expect(openAt(walls, hero, { x: hero.x - 64, y: hero.y + atDy }, 1).clashes, `1 red, ${atDy}`).toEqual([]);
      // Three labels a row's width each find no room on it in her screen: the gates still stand apart, each its own.
      expect(openAt(walls, hero, { x: hero.x - 64, y: hero.y + atDy }, 2).clashes.filter((c) => c.endsWith(' gates')), `2 red, ${atDy}`).toEqual([]);
    }
  });

  // D2's own map, where the checkout has it (not a cloud session's): the town swept, the end's spot over her and under her,
  // the Pit's two red ones (the next tier, the replay). Before, about one end in six had something over another, one in
  // twenty two portals on one point. Now none on one point, and what's left is the hero in a pocket of street (a burnt
  // house's room, a cone between walls) where three portals and their labels find no room on her screen: the strictest
  // rule each can keep, its gate apart at the least, and in the tightest pocket not that.
  const TRISTRAM = 'public/d2/tristram.json';
  test.skipIf(!existsSync(TRISTRAM))('on D2’s map of Tristram, round the town', () => {
    const [map] = JSON.parse(readFileSync(TRISTRAM, 'utf8')).maps;
    const walls = MapWalls.of(map, { x: 0, y: 0 });
    let ends = 0;
    const clashed: string[] = [];
    const onePoint: string[] = [];
    for (let x = -2000; x <= 4000; x += 97) {
      for (let y = 0; y <= 4000; y += 61) {
        if (walls.blocked(x, y)) continue;
        for (const atDy of [-100, 100]) {
          ends++;
          const end = openAt(walls, { x, y }, { x: x - 64, y: y + atDy }, 2);
          if (end.clashes.length) clashed.push(`${x},${y},${atDy}: ${end.clashes.join('; ')}`);
          const [a, ...rest] = end.things.map((t) => t.at);
          for (const [i, p] of [a, ...rest].entries()) for (const q of [a, ...rest].slice(i + 1)) if (Math.hypot(p.x - q.x, p.y - q.y) < 8) onePoint.push(`${x},${y},${atDy}`);
        }
      }
    }
    expect(ends).toBeGreaterThan(1500);
    expect(onePoint).toEqual([]);
    expect(clashed.length / ends, clashed.join('\n')).toBeLessThan(0.02);
  }, 120_000);
});
