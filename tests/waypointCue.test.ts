// HOR-3760: players who read neither English nor Korean never found the camp's way out, whose only pointers were a line
// of text and the waypoint's name. Till it's first taken, a trail on the ground leads to it down the way she'd walk
// (MapWalls.trail), and an arrow at the screen's edge points to it while it's off the screen (campCue.ts).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { arrivalSpot, decodeBlocked, NPC_ROOM, subtileCentre, walkable, withObstacles, type CampGrid } from '../src/game/camp.ts';
import { TRAIL_FROM_HERO, TRAIL_FROM_WAYPOINT, TRAIL_STEP, trailLight, trailMarks } from '../src/game/campCue.ts';
import { arrowInsets, edgeArrow } from '../src/game/thief.ts';
import { MapWalls } from '../src/game/tristramMap.ts';

/** A grid `size` cells square, blocked where `wall(sx, sy)` says. */
function grid(size: number, wall: (sx: number, sy: number) => boolean): CampGrid {
  const w = size * 5;
  const blocked = new Uint8Array(Math.ceil((w * w) / 8));
  for (let sy = 0; sy < w; sy++) for (let sx = 0; sx < w; sx++) if (wall(sx, sy)) blocked[(sy * w + sx) >> 3] |= 1 << ((sy * w + sx) & 7);
  return { width: size, height: size, blocked };
}

const legsClear = (walls: MapWalls, way: { x: number; y: number }[]) => way.slice(1).every((p, i) => walls.clearWay(way[i].x, way[i].y, p.x, p.y));

describe('the way to the waypoint (MapWalls.trail)', () => {
  // A wall across the map at sx = 50 with a doorway at sy 41-43.
  const walls = new MapWalls(
    grid(20, (sx, sy) => sx === 50 && (sy < 41 || sy > 43)),
    { x: 0, y: 0 },
    subtileCentre(20, 20),
  );

  test('goes through the doorway, from her to it, every stretch of it clear', () => {
    const from = subtileCentre(30, 10);
    const to = subtileCentre(70, 10);
    const way = walls.trail(from, to)!;
    expect(way[0]).toEqual(from);
    expect(way[way.length - 1]).toEqual(to);
    expect(legsClear(walls, way)).toBe(true);
    // Its corners alone: a few, not a subtile each.
    expect(way.length).toBeLessThan(8);
  });

  test('straight to it where nothing stands between', () => {
    const from = subtileCentre(20, 20);
    const to = subtileCentre(30, 30);
    expect(walls.trail(from, to)).toEqual([from, to]);
  });

  test('none from off the map', () => {
    expect(walls.trail({ x: -5000, y: 0 }, subtileCentre(20, 20))).toBeNull();
  });
});

describe('the trail on the ground (trailMarks, trailLight)', () => {
  test('a chevron every TRAIL_STEP back from the waypoint, clear of it and of her, pointing to it', () => {
    const way = [
      { x: 0, y: 0 },
      { x: 600, y: 0 },
    ];
    const marks = trailMarks(way);
    expect(marks[0].left).toBe(TRAIL_FROM_WAYPOINT);
    expect(marks.every((m, i) => i === 0 || m.left - marks[i - 1].left === TRAIL_STEP)).toBe(true);
    expect(marks[marks.length - 1].left).toBeLessThanOrEqual(600 - TRAIL_FROM_HERO);
    for (const m of marks) {
      expect(m.x).toBeCloseTo(600 - m.left);
      expect(m.angle).toBeCloseTo(0);
    }
  });

  test('round a corner, each chevron points along its own stretch', () => {
    const marks = trailMarks([
      { x: 0, y: 0 },
      { x: 0, y: 400 },
      { x: 400, y: 400 },
    ]);
    expect(marks.find((m) => m.left < 400)!.angle).toBeCloseTo(0);
    expect(marks.find((m) => m.left > 450)!.angle).toBeCloseTo(Math.PI / 2);
  });

  test('none when she stands by it, and they stand still as she walks', () => {
    expect(trailMarks([{ x: 0, y: 0 }, { x: TRAIL_FROM_WAYPOINT + TRAIL_FROM_HERO - 1, y: 0 }])).toEqual([]);
    const near = trailMarks([{ x: 100, y: 0 }, { x: 600, y: 0 }]);
    const far = trailMarks([{ x: 0, y: 0 }, { x: 600, y: 0 }]);
    expect(far.slice(0, near.length)).toEqual(near);
  });

  test('its light runs along it to the waypoint', () => {
    for (let left = 0; left < 600; left += 37) {
      const now = trailLight(left, 1);
      expect(now).toBeGreaterThanOrEqual(0.3);
      expect(now).toBeLessThanOrEqual(0.9);
      // A moment on, what was further out shines where it was.
      expect(trailLight(left - 16, 1.1)).toBeCloseTo(now, 5);
    }
  });
});

test('the arrow at the screen’s edge keeps to its own room (edgeArrow inset)', () => {
  const frame = { x: 0, y: 0, scale: 1, width: 1024, height: 768 };
  const base = arrowInsets(1024, 768);
  const inset = { ...base, bottom: base.bottom + 44 };
  const at = edgeArrow(frame, { x: 3000, y: 3000 }, inset)!;
  expect(at.y).toBeCloseTo(768 - inset.bottom);
  expect(edgeArrow(frame, { x: 500, y: 300 }, inset)).toBeNull();
});

const town = 'public/d2/town.json';

describe.skipIf(!existsSync(town))('in the camp (town.json)', () => {
  test('from anywhere she can stand, a way to the waypoint, every stretch of it clear', () => {
    // Read in the test, not the describe: a skipped describe's body still runs, and a cloud checkout has no town.json (HOR-8183).
    const t = JSON.parse(readFileSync(town, 'utf8')) as {
      width: number;
      height: number;
      blocked: string;
      npcs: { x: number; y: number }[];
      objects: { kind: string; x: number; y: number }[];
    };
    const camp: CampGrid = { width: t.width, height: t.height, blocked: decodeBlocked(t.blocked) };
    const waypoint = t.objects.find((o) => o.kind === 'waypoint')!;
    const obstacles = t.npcs.map((n) => ({ x: n.x, y: n.y, room: NPC_ROOM }));
    // As Game.ts campWalls lays them.
    const walls = new MapWalls(withObstacles(camp, obstacles), { x: 0, y: 0 }, arrivalSpot(camp, waypoint));
    let tried = 0;
    for (let sy = 0; sy < t.height * 5; sy += 9) {
      for (let sx = 0; sx < t.width * 5; sx += 9) {
        const at = subtileCentre(sx, sy);
        if (walls.blocked(at.x, at.y) || !walkable(camp, at.x, at.y, obstacles)) continue;
        tried++;
        const way = walls.trail(at, waypoint)!;
        expect(way, `from ${sx}, ${sy}`).not.toBeNull();
        expect(way[way.length - 1]).toEqual({ x: waypoint.x, y: waypoint.y });
        expect(legsClear(walls, way.slice(0, -1)), `from ${sx}, ${sy}`).toBe(true);
      }
    }
    expect(tried).toBeGreaterThan(50);
  });
});

describe('who sees the cue (campHint.ts campHintDue)', () => {
  test("a fresh save sees it till it takes the waypoint; a save that has played a run never does, flag or not (the owner, 29 Oct)", async () => {
    const { campHintDue } = await import('../src/game/campHint.ts');
    const none = { normal: 0, nightmare: 0, hell: 0 };
    expect(campHintDue({ bestTimes: none })).toBe(true);
    expect(campHintDue({ bestTimes: none, waypointFound: true })).toBe(false);
    // From before HOR-1290's flag (21 Oct): a returning player knows the way.
    expect(campHintDue({ bestTimes: { ...none, normal: 412 } })).toBe(false);
    expect(campHintDue({ bestTimes: { ...none, hell: 1830 } })).toBe(false);
  });
});
