// HOR-2385: a click on one of the camp's people walks the hero round its walls, as D2's click paths (and Tristram's,
// HOR-2032). She walked straight at Gheed, slid along the palisade between them and stopped there.
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { arrivalSpot, closeWaysOut, decodeBlocked, heroSpots, inTalkReach, NPC_ROOM, slide, withObstacles, type Obstacle } from '../src/game/camp.ts';
import { MapWalls } from '../src/game/tristramMap.ts';

const town = 'public/d2/town.json';
const DT = 1 / 60;
const SPEED = 150;

interface Town {
  file: string;
  width: number;
  height: number;
  blocked: string;
  npcs: { id: string; name: string; x: number; y: number }[];
  objects: { kind: string; x: number; y: number }[];
}

/** The camp's clock, on through every walk as the game's is: MapWalls finds a new way no more often than 0.2 s of it. */
let clock = 0;

/** A click on `to` from `from`, walked as Game.updateCamp walks it; true once she's near enough to talk, within 30 s. */
function reaches(walls: MapWalls | null, grid: MapWalls['grid'], obstacles: Obstacle[], from: { x: number; y: number }, to: { x: number; y: number }) {
  let { x, y } = from;
  for (let frame = 0; frame < 30 / DT; frame++) {
    if (inTalkReach(x - to.x, y - to.y)) return true;
    const d = Math.hypot(to.x - x, to.y - y);
    clock += DT;
    const way = walls ? walls.route({ x, y }, to, clock) : { x: (to.x - x) / d, y: (to.y - y) / d };
    const steps = Math.max(1, Math.ceil((SPEED * DT) / 4));
    for (let i = 0; i < steps; i++) ({ x, y } = slide(grid, x, y, (way.x * SPEED * DT) / steps, (way.y * SPEED * DT) / steps, obstacles));
  }
  return false;
}

test.skipIf(!existsSync(town))('a click on any of the camp’s people walks her round its walls to her, from the waypoint and from each other', () => {
  const manifest = JSON.parse(new TextDecoder().decode(readFileSync(town))) as Town;
  const grid = closeWaysOut({ width: manifest.width, height: manifest.height, blocked: decodeBlocked(manifest.blocked) }, manifest.file);
  const start = arrivalSpot(grid, manifest.objects.find((o) => o.kind === 'waypoint')!);
  const people = manifest.npcs.filter((n) => n.name);
  const obstacles: Obstacle[] = manifest.npcs.map((n) => ({ x: n.x, y: n.y, room: NPC_ROOM }));
  // The six other heroes round the bonfire, as Game.standHeroes stands them (the seventh is the one walking).
  const fire = manifest.objects.find((o) => o.kind === 'bonfire')!;
  for (const spot of heroSpots(grid, fire, 7, obstacles).slice(1)) obstacles.push({ ...spot, room: NPC_ROOM });
  const walls = new MapWalls(withObstacles(grid, obstacles), { x: 0, y: 0 }, start);
  let straightFails = 0;
  for (const from of [start, ...people]) {
    for (const to of people) {
      if (to === from) continue;
      // Beside the one she stands by, not on her.
      const at = from === start ? start : { x: from.x, y: from.y + 40 };
      expect(reaches(walls, grid, obstacles, at, to), `${'id' in from ? from.id : 'waypoint'} → ${to.id}`).toBe(true);
      if (!reaches(null, grid, obstacles, at, to)) straightFails++;
    }
  }
  // Straight at them, as before, some of these walks ended at a wall.
  expect(straightFails).toBeGreaterThan(0);
});
