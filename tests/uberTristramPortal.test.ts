// HOR-6865: Uber Tristram's exit portal stood out of bounds, behind Tristram's stone fence (desktop, Terror 90, a
// screenshot). Uber Tristram (HOR-6185) is a Terror tier's act on D2's own map of Tristram (World.walls), but not the
// side area (World.tristram), and the portal kept to the map's streets in plain sight only in the side area (HOR-2248,
// HOR-2456): held in her screen's margins, it could land in a wall, or on open ground behind one, a walk round it away.
import { Container } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { Headway, subtileCentre, type CampGrid } from '../src/game/camp.ts';
import { Portal } from '../src/game/portal.ts';
import { tierRun } from '../src/game/terror.ts';
import { MapWalls } from '../src/game/tristramMap.ts';
import type { World } from '../src/game/types.ts';

/** A grid `size` cells square, blocked where `wall(sx, sy)` says. */
function grid(size: number, wall: (sx: number, sy: number) => boolean): CampGrid {
  const w = size * 5;
  const blocked = new Uint8Array(Math.ceil((w * w) / 8));
  for (let sy = 0; sy < w; sy++) for (let sx = 0; sx < w; sx++) if (wall(sx, sy)) blocked[(sy * w + sx) >> 3] |= 1 << ((sy * w + sx) & 7);
  return { width: size, height: size, blocked };
}

/** Uber Tristram's world round a hero at `hero`, on an 800 by 600 screen, on `walls`. */
function finaleWorld(hero: { x: number; y: number }, walls: MapWalls): World {
  return {
    act: 0,
    time: 0,
    layer: new Container(),
    player: { ...hero, radius: 12 },
    view: { halfW: 400, halfH: 300 },
    events: [],
    timers: [],
    missiles: [],
    art: { missiles: {} },
    terror: tierRun(90, [], false, false, undefined, true),
    walls,
  } as unknown as World;
}

/** Whether a click on the portal walks her into it, as Game's frame walks her on Tristram's map (searchReach.test.ts). */
function clickWalksIn(world: World, walls: MapWalls, portal: Portal) {
  const { player } = world;
  const headway = new Headway();
  const dt = 1 / 60;
  const pace = 200;
  const to = { x: portal.x, y: portal.y };
  for (let time = 0; time < 30; time += dt) {
    if (portal.reached(world)) return true;
    const way = walls.route(player, to, time);
    const steps = Math.ceil((pace * dt) / 4);
    for (let i = 0; i < steps; i++) ({ x: player.x, y: player.y } = walls.slide(player.x, player.y, (way.x * pace * dt) / steps, (way.y * pace * dt) / steps));
    if (!headway.step(to, player.x, player.y, dt)) return false;
  }
  return false;
}

describe("Uber Tristram's exit portal opens where she walks straight to it, as the side area's does (HOR-6865)", () => {
  // A fence walled round sx and sy 60-80, its far side open through a gap: the ground inside is a walk round it away.
  const fence = (sx: number, sy: number) =>
    (sx === 60 || sx === 80 || sy === 60 || sy === 80) && sx >= 60 && sx <= 80 && sy >= 60 && sy <= 80 && !(sx === 80 && sy >= 68 && sy <= 72);

  test('asked for past the screen and in the fence, it stands in view on ground she walks to straight', () => {
    const walls = new MapWalls(grid(20, fence), { x: 0, y: 0 }, subtileCentre(20, 20));
    const hero = subtileCentre(55, 70);
    const world = finaleWorld(hero, walls);
    // Where the screen's margins hold a spot past its right edge: the fence's west wall.
    const portal = new Portal(world, hero.x + 600, hero.y);
    expect(walls.blocked(portal.x, portal.y)).toBe(false);
    expect(walls.clearWay(hero.x, hero.y, portal.x, portal.y)).toBe(true);
    expect(clickWalksIn(world, walls, portal)).toBe(true);
    portal.remove();
  });

  test('asked for on the open ground behind the fence, it comes to her side of it', () => {
    const walls = new MapWalls(grid(20, fence), { x: 0, y: 0 }, subtileCentre(20, 20));
    const inside = subtileCentre(70, 70);
    expect(walls.blocked(inside.x, inside.y)).toBe(false);
    const hero = subtileCentre(55, 70);
    const world = finaleWorld(hero, walls);
    const portal = new Portal(world, inside.x, inside.y);
    expect(walls.clearWay(hero.x, hero.y, portal.x, portal.y)).toBe(true);
    expect(clickWalksIn(world, walls, portal)).toBe(true);
    portal.remove();
  });
});
