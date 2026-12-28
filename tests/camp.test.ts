// The Rogue Encampment's walking (HOR-1129, src/game/camp.ts): what blocks, how a step slides along a wall, where the
// hero comes in, taking the waypoint, which pages go through the camp, what its people do (HOR-1130), and its closed
// ways out and its camera (HOR-1222).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { arrivalSpot, blockedAt, CAMP_ROLES, campEye, closeWaysOut, EYE_LEASH, HERO_RING, heroSpots, campChosen, decodeBlocked, inTalkReach, nearestSpot, slide, subtileAt, subtileCentre, voiceOf, walkable, WaypointWalkUp, type CampGrid } from '../src/game/camp.ts';
import { floorDistance } from '../src/game/actPortal.ts';

/** A map `cells` wide and tall whose blocked subtiles are `blocked` ([sx, sy]). */
function grid(cells: number, blocked: [number, number][] = []): CampGrid {
  const w = cells * 5;
  const bits = new Uint8Array(Math.ceil((w * w) / 8));
  for (const [sx, sy] of blocked) {
    const i = sy * w + sx;
    bits[i >> 3] |= 1 << (i & 7);
  }
  return { width: cells, height: cells, blocked: bits };
}

describe('the camp map', () => {
  test('a subtile’s middle lies on it, cell (0, 0)’s centre at the world’s origin', () => {
    for (const [sx, sy] of [
      [0, 0],
      [2, 2],
      [7, 3],
      [12, 40],
    ]) {
      const { x, y } = subtileCentre(sx, sy);
      expect(subtileAt(x, y)).toEqual({ sx, sy });
    }
    // The centre of cell (0, 0) is its middle subtile's middle.
    expect(subtileCentre(2, 2)).toEqual({ x: 0, y: 0 });
  });

  test('reads town.json’s bitset, lowest bit first', () => {
    const bits = decodeBlocked(btoa(String.fromCharCode(0b101, 0x80)));
    const g = { width: 1, height: 1, blocked: bits } as CampGrid;
    const at = (sx: number, sy: number) => blockedAt(g, subtileCentre(sx, sy).x, subtileCentre(sx, sy).y);
    expect([at(0, 0), at(1, 0), at(2, 0), at(0, 3)]).toEqual([true, false, true, true]);
  });

  test('off the map blocks', () => {
    const g = grid(4);
    expect(blockedAt(g, 0, 0)).toBe(false);
    expect(blockedAt(g, subtileCentre(-1, 3).x, subtileCentre(-1, 3).y)).toBe(true);
    expect(blockedAt(g, subtileCentre(3, 20).x, subtileCentre(3, 20).y)).toBe(true);
  });

  test('an NPC stands in the way', () => {
    const g = grid(4);
    const npc = { x: 0, y: 0, room: 1.5 };
    expect(walkable(g, 8, 0, [npc])).toBe(false);
    expect(walkable(g, 80, 0, [npc])).toBe(true);
  });
});

describe('walking into a wall', () => {
  // A wall down one side of the floor: subtile column sx = 10, every row.
  const wall = grid(4, Array.from({ length: 20 }, (_, sy): [number, number] => [10, sy]));
  const from = subtileCentre(8, 8);

  test('stops her where it stands', () => {
    // Straight along +sx (down-right on screen) into it, a subtile at a time.
    let at = from;
    for (let i = 0; i < 10; i++) at = slide(wall, at.x, at.y, 16, 8);
    expect(subtileAt(at.x, at.y).sx).toBe(9);
  });

  test('slides her along it when she walks into it at a slant', () => {
    // Down the screen: half into the wall, half along it.
    let at = from;
    for (let i = 0; i < 20; i++) at = slide(wall, at.x, at.y, 0, 6);
    const { sx, sy } = subtileAt(at.x, at.y);
    expect(sx).toBeLessThan(10);
    expect(sy).toBeGreaterThan(12);
  });

  test('a free step goes all the way', () => {
    expect(slide(wall, from.x, from.y, -10, 4)).toEqual({ x: from.x - 10, y: from.y + 4 });
  });
});

describe('the waypoint', () => {
  test('she comes in off its stones, somewhere she can walk', () => {
    const g = grid(8, [[27, 27]]);
    const waypoint = subtileCentre(20, 20);
    const spot = arrivalSpot(g, waypoint);
    expect(walkable(g, spot.x, spot.y)).toBe(true);
    expect(Math.hypot(spot.x - waypoint.x, spot.y - waypoint.y)).toBeGreaterThan(60);
  });

  test('walking over it takes it only at its middle; sent to it, at its stones', () => {
    const walk = new WaypointWalkUp();
    // Two subtiles off its middle, crossing the camp: nothing.
    expect(walk.step(32, 0)).toBe(false);
    expect(walk.step(0, 0)).toBe(true);
    // Away and back, sent to it: from two subtiles off.
    expect(walk.step(200, 0)).toBe(false);
    walk.call();
    expect(walk.step(32, 0)).toBe(true);
  });

  test('a hero who comes in by it must walk off before it opens', () => {
    const walk = new WaypointWalkUp(false);
    expect(walk.step(0, 0)).toBe(false);
    expect(walk.step(200, 0)).toBe(false);
    expect(walk.step(0, 0)).toBe(true);
  });

  test('sent elsewhere, she no longer takes it from its stones', () => {
    const walk = new WaypointWalkUp();
    walk.call();
    walk.cancel();
    expect(walk.step(32, 0)).toBe(false);
  });
});

describe('which pages go through the camp', () => {
  const q = (s: string) => new URLSearchParams(s);
  test('a player’s does', () => {
    expect(campChosen(q(''), false)).toBe(true);
  });
  test('the tools’ keep the campfire: a run from the URL, an automated browser, ?campfire', () => {
    expect(campChosen(q('?class=amazon&god&smoke'), false)).toBe(false);
    expect(campChosen(q(''), true)).toBe(false);
    expect(campChosen(q('?campfire'), false)).toBe(false);
  });
  test('?camp forces it, for testing it in a driven browser', () => {
    expect(campChosen(q('?camp'), true)).toBe(true);
    expect(campChosen(q('?camp&campfire'), false)).toBe(false);
  });
});

describe('the camp’s people (HOR-1130)', () => {
  test('each does what she does in D2’s camp: Charsi trades, Gheed gambles, the chest is the stash', () => {
    expect(CAMP_ROLES.charsi).toBe('store');
    expect(CAMP_ROLES.gheed).toBe('gamble');
    expect(CAMP_ROLES.stash).toBe('stash');
    expect(CAMP_ROLES.akara).toBe('reset');
    expect(CAMP_ROLES.warriv1).toBe('greet');
  });
  test('Kashya hires out her mercenaries (HOR-1680)', () => {
    expect(CAMP_ROLES.kashya).toBe('hire');
  });
  test('the rogues on guard aren’t anyone’s to talk to', () => {
    expect(CAMP_ROLES.rogue1).toBeUndefined();
  });
  test('a voice is the person’s, Warriv’s for warriv1', () => {
    expect(voiceOf('warriv1')).toBe('warriv');
    expect(voiceOf('gheed')).toBe('gheed');
  });
  test('she talks from three subtiles off, as near as the act’s smith', () => {
    // A subtile down-right on the floor is (16, 8) world units.
    expect(inTalkReach(16 * 3, 8 * 3)).toBe(true);
    expect(inTalkReach(16 * 3.2, 8 * 3.2)).toBe(false);
  });
  test('the pad goes to whoever is nearest on the floor', () => {
    const spots = [
      { id: 'charsi', x: 300, y: 0 },
      { id: 'gheed', x: 0, y: 160 },
      { id: 'stash', x: -500, y: 0 },
    ];
    // 160 down the screen is farther on the floor than 300 across it.
    expect(floorDistance(0, 160)).toBeGreaterThan(floorDistance(300, 0));
    expect(nearestSpot({ x: 0, y: 0 }, spots)?.id).toBe('charsi');
    expect(nearestSpot({ x: -400, y: 0 }, spots)?.id).toBe('stash');
    expect(nearestSpot({ x: 0, y: 0 }, [])).toBeNull();
  });
});

describe('the heroes round the bonfire (HOR-1132)', () => {
  test('seven places on a ring round it, each walkable and apart, the first behind the fire', () => {
    const map = grid(12);
    const fire = subtileCentre(30, 30);
    const spots = heroSpots(map, fire, 7);
    expect(spots).toHaveLength(7);
    for (const spot of spots) {
      expect(walkable(map, spot.x, spot.y)).toBe(true);
      expect(Math.abs(floorDistance(spot.x - fire.x, spot.y - fire.y) - HERO_RING)).toBeLessThan(1.5);
    }
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) expect(floorDistance(spots[i].x - spots[j].x, spots[i].y - spots[j].y)).toBeGreaterThanOrEqual(3);
    // North of the fire on the screen: up from it.
    expect(spots[0].y).toBeLessThan(fire.y);
    expect(Math.abs(spots[0].x - fire.x)).toBeLessThan(20);
  });
  test('a place on a wall moves to the nearest clear one, and clear of the camp’s people', () => {
    const fire = subtileCentre(30, 30);
    const target = { sx: Math.round(30 + HERO_RING * Math.cos(-Math.PI * 0.75)), sy: Math.round(30 + HERO_RING * Math.sin(-Math.PI * 0.75)) };
    const map = grid(12, [[target.sx, target.sy]]);
    const person = subtileCentre(target.sx + 1, target.sy);
    const [first] = heroSpots(map, fire, 7, [{ ...person, room: 1.5 }]);
    expect(walkable(map, first.x, first.y, [{ ...person, room: 1.5 }])).toBe(true);
    expect(subtileAt(first.x, first.y)).not.toEqual({ sx: target.sx, sy: target.sy });
  });
});

/** A map `width` × `height` cells, nothing blocked. */
function open(width: number, height: number): CampGrid {
  return { width, height, blocked: new Uint8Array(Math.ceil((width * 5 * height * 5) / 8)) };
}

/** Where a world point lies in tile space (cell (0, 0) spans [0, 1) each way). */
const tile = (x: number, y: number) => ({ u: (x / 80 + y / 40) / 2 + 0.5, v: (y / 40 - x / 80) / 2 + 0.5 });

/** Whether a view `hw` × `hh` either side of `eye` lies on the map: its four corners do. */
function viewOnMap(map: CampGrid, eye: { x: number; y: number }, hw: number, hh: number) {
  return [-1, 1].every((kx) =>
    [-1, 1].every((ky) => {
      const { u, v } = tile(eye.x + kx * hw, eye.y + ky * hh);
      return u >= 0 && v >= 0 && u <= map.width && v <= map.height;
    }),
  );
}

describe('the camp’s ways out, closed (HOR-1222)', () => {
  test('TownE1’s bridge is closed where it leaves the camp, on a copy of the map’s blocking', () => {
    const map = open(57, 41);
    const closed = closeWaysOut(map, 'Act1/Town/TownE1.ds1');
    const at = (g: CampGrid, sx: number, sy: number) => blockedAt(g, subtileCentre(sx, sy).x, subtileCentre(sx, sy).y);
    for (let sy = 79; sy <= 88; sy++) for (let sx = 240; sx <= 242; sx++) expect(at(closed, sx, sy)).toBe(true);
    expect(at(closed, 239, 83)).toBe(false);
    expect(at(closed, 243, 83)).toBe(false);
    expect(at(closed, 241, 78)).toBe(false);
    expect(at(map, 241, 83)).toBe(false);
  });
  test('another map keeps its ways', () => {
    const map = open(57, 41);
    expect(closeWaysOut(map, 'Act1/Town/TownN1.ds1')).toBe(map);
  });
});

describe('the camp’s camera (HOR-1222)', () => {
  // D2's 800×600 at 16:9 (1280×720 at 1.2): 533 × 300 world units either side.
  const wide = { hw: 533, hh: 300 };
  // A window taller than wide: 300 × 649.
  const tall = { hw: 300, hh: 649 };
  const map = open(57, 41);

  test('looks at the hero away from the map’s edges', () => {
    const hero = subtileCentre(140, 100);
    expect(campEye(map, hero, wide.hw, wide.hh)).toEqual({ ...hero, onMap: true });
  });

  test('stops short of an edge: the whole view stays on the map, the hero near the middle', () => {
    // Six cells off each side and in a corner, as near as the camp's own walls let her come.
    for (const [sx, sy] of [
      [140, 30],
      [30, 100],
      [255, 100],
      [140, 175],
      [255, 30],
    ]) {
      const hero = subtileCentre(sx, sy);
      const eye = campEye(map, hero, wide.hw, wide.hh);
      expect(eye.onMap).toBe(true);
      expect(viewOnMap(map, eye, wide.hw, wide.hh)).toBe(true);
      expect(Math.abs(eye.x - hero.x)).toBeLessThanOrEqual(EYE_LEASH * wide.hw + 1e-9);
      expect(Math.abs(eye.y - hero.y)).toBeLessThanOrEqual(EYE_LEASH * wide.hh + 1e-9);
    }
  });

  test('looks the nearest way on the screen: along a side, as little off the hero as it can', () => {
    // A tall view by the map's top-right side (v = 0) moves mostly down the screen, not across it.
    const hero = subtileCentre(140, 40);
    const eye = campEye(map, hero, tall.hw, tall.hh);
    expect(eye.onMap).toBe(true);
    expect(viewOnMap(map, eye, tall.hw, tall.hh)).toBe(true);
    expect(Math.abs(eye.x - hero.x)).toBeLessThan(Math.abs(eye.y - hero.y));
  });

  test('keeps the hero on its leash in a corner, and says the view then reaches past the map', () => {
    const hero = subtileCentre(282, 3);
    const eye = campEye(map, hero, tall.hw, tall.hh);
    expect(eye.onMap).toBe(false);
    expect(Math.abs(eye.x - hero.x)).toBeLessThanOrEqual(EYE_LEASH * tall.hw + 1e-9);
    expect(Math.abs(eye.y - hero.y)).toBeLessThanOrEqual(EYE_LEASH * tall.hh + 1e-9);
  });

  test('a view bigger than the map never lies on it', () => {
    const small = open(4, 4);
    expect(campEye(small, subtileCentre(10, 10), wide.hw, wide.hh).onMap).toBe(false);
  });

  // The extracted camp, where the checkout has it (not a cloud session's).
  const town = 'public/d2/town.json';
  test.skipIf(!existsSync(town))('in the extracted camp, nothing past the bridge is reached, and a 16:9 view never leaves the map', () => {
    const manifest = JSON.parse(new TextDecoder().decode(readFileSync(town))) as { width: number; height: number; blocked: string; file: string; objects: { kind: string; x: number; y: number }[] };
    const grid = closeWaysOut({ width: manifest.width, height: manifest.height, blocked: decodeBlocked(manifest.blocked) }, manifest.file);
    const waypoint = manifest.objects.find((o) => o.kind === 'waypoint')!;
    const start = subtileAt(...(Object.values(arrivalSpot(grid, waypoint)) as [number, number]));
    const w = grid.width * 5;
    const h = grid.height * 5;
    const seen = new Uint8Array(w * h);
    const queue = [start];
    seen[start.sy * w + start.sx] = 1;
    let count = 0;
    while (queue.length) {
      const { sx, sy } = queue.pop()!;
      count++;
      const at = subtileCentre(sx, sy);
      expect(campEye(grid, at, wide.hw, wide.hh).onMap).toBe(true);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const next = { sx: sx + dx, sy: sy + dy };
        const c = subtileCentre(next.sx, next.sy);
        if (next.sx < 0 || next.sy < 0 || next.sx >= w || next.sy >= h || seen[next.sy * w + next.sx] || !walkable(grid, c.x, c.y)) continue;
        seen[next.sy * w + next.sx] = 1;
        queue.push(next);
      }
    }
    expect(count).toBeGreaterThan(10_000);
    // The bridge's deck past the closing, and the road along the far bank, at its middle and both ends.
    for (const [sx, sy] of [
      [244, 83],
      [260, 83],
      [282, 85],
      [282, 30],
      [282, 170],
    ])
      expect(seen[sy * w + sx]).toBe(0);
  });
});
