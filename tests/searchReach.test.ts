// The Search for Cain as players met it on 20261022.2, each step that stalled it: the Cairn Stones gone the frame they
// rose, or while still off the screen (HOR-2326); the Search never updated in a Terror tier (HOR-2328);
// Tristram's portal back held in view and so inside a burnt house's walls (HOR-2248), then on open ground behind one, the
// way to it round the house (HOR-2456); Cain's gibbet shut once Tristram's two minutes were up, two screens off with
// nothing pointing to it (HOR-2329); stones raised after Andariel fell, their portal one no one could take (HOR-2515).
import { existsSync, readFileSync } from 'node:fs';
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { COLORS, marksIn, MARK_STYLE } from '../src/game/automap.ts';
import { Headway, subtileCentre, type CampGrid } from '../src/game/camp.ts';
import { Portal } from '../src/game/portal.ts';
import { MapWalls } from '../src/game/tristramMap.ts';
import type { Enemy, World } from '../src/game/types.ts';

// A label draws its text on a canvas, which Node hasn't got.
vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
const { SearchScene } = await import('../src/game/cainSearchView.ts');
const { CairnStones, RAKANISHU, stonesAt, stoneSpots, stonesClear } = await import('../src/game/cainSearch.ts');

const game = readFileSync('src/game/Game.ts', 'utf8');

/** A run's world in Act I round a hero at `hero`, on a screen `halfW` by `halfH` round her. */
function runWorld(hero = { x: 0, y: 0 }, halfW = 400, halfH = 300): World {
  return {
    act: 0,
    time: 0,
    layer: new Container(),
    player: { ...hero, radius: 12 },
    view: { halfW, halfH },
    events: [],
    timers: [],
    missiles: [],
    art: { missiles: {} },
  } as unknown as World;
}

/** What the scene asks of the run, noted. */
function host(gibbet: { x: number; y: number } | null = null) {
  const seen = { freed: 0, gone: 0, banners: [] as string[] };
  return {
    seen,
    host: {
      tree: () => false,
      stones: () => true,
      layScroll: () => {},
      clearSpot: (s: { x: number; y: number }) => s,
      crowded: () => 0,
      gibbetAt: () => gibbet,
      banner: (text: string) => void seen.banners.push(text),
      speak: () => {},
      freed: () => void seen.freed++,
      gone: () => void seen.gone++,
    },
  };
}

/** Rakanishu slain at (x, y), through the scene's watch. */
function rakanishuFalls(scene: InstanceType<typeof SearchScene>, world: World, x: number, y: number) {
  const rakanishu = { name: RAKANISHU, dead: false, life: 0, x, y } as unknown as Enemy;
  world.boss = rakanishu;
  scene.update(1 / 60);
  rakanishu.dead = true;
  scene.update(1 / 60);
}

/** The scene's stones, its own (cainSearchView.ts keeps them private). */
const stonesOf = (scene: object) => (scene as unknown as { stones: { logic: InstanceType<typeof CairnStones>; props: { placeholder: Graphics | null }[] } | null }).stones;

describe('the Cairn Stones stay where she can find them (HOR-2326)', () => {
  test('felled past the top of the screen, they rise on it; she walks a screen off and they wait', () => {
    // D2's 800×600 frame: 300 units up and down from her.
    const world = runWorld({ x: 0, y: 0 }, 400, 300);
    const scene = new SearchScene(world, Promise.resolve(null), host().host);
    rakanishuFalls(scene, world, 0, -1500);
    const stones = stonesOf(scene)!;
    expect(stones).not.toBeNull();
    for (const s of stones.logic.spots) expect(Math.abs(s.y)).toBeLessThan(300);
    // Down the screen and past it, a long way: the old 1,100 leash dropped them here.
    world.player.y = 2400;
    world.player.x = 900;
    scene.update(1 / 60);
    expect(stonesOf(scene)).toBe(stones);
    scene.remove();
  });

  test('each lit, without their art (own files older than the game), its grey stand-in turns gold; the fifth opens the way', () => {
    const world = runWorld();
    const { seen, host: h } = host();
    const scene = new SearchScene(world, Promise.resolve(null), h);
    rakanishuFalls(scene, world, 100, 50);
    const stones = stonesOf(scene)!;
    const tints = () => stones.props.map((p) => p.placeholder?.tint);
    expect(new Set(tints().slice(0, 5))).toEqual(new Set([0x7a7a70]));
    for (let i = 0; i < 5; i++) {
      const s = stones.logic.spots[i];
      world.player.x = s.x;
      world.player.y = s.y;
      scene.update(1 / 60);
      expect(stones.props[i].placeholder?.tint).toBe(0xffd070);
    }
    // The sixth, in the middle, is no stone to light.
    expect(tints()[5]).toBe(0x5a5a5a);
    expect(stones.logic.done).toBe(true);
    expect(seen.banners).toEqual(['A portal to Tristram has opened']);
    scene.remove();
  });
});

describe('no bush walls a Cairn Stone off (HOR-8402)', () => {
  test('a bush where the north stone would stand: the ring rises where she can walk up to every stone', () => {
    const world = runWorld();
    const { host: h } = host();
    // Where the ring would rise for Rakanishu fallen at (100, 50), and a bush (a 40-unit floor circle) on its first stone.
    const centre = stonesAt(100, 50, world.player, world.view.halfW, world.view.halfH);
    const bush = stoneSpots(centre.x, centre.y)[0];
    const inBush = (x: number, y: number) => Math.hypot(x - bush.x, (y - bush.y) * 2) < 40;
    const scene = new SearchScene(world, Promise.resolve(null), { ...h, stoneReach: (x: number, y: number) => !inBush(x, y) });
    rakanishuFalls(scene, world, 100, 50);
    const stones = stonesOf(scene)!;
    for (const s of stones.logic.spots.slice(0, 5)) expect(inBush(s.x, s.y)).toBe(false);
    // Still in view of her, as stonesAt keeps them (HOR-2326).
    for (const s of stones.logic.spots) expect(Math.abs(s.y)).toBeLessThan(world.view.halfH + 40);
    scene.remove();
  });

  test('stonesClear keeps the ring where every stone is reached, and moves it the least it must', () => {
    const offsets = stoneSpots(0, 0);
    const at = { x: 0, y: 0 };
    expect(stonesClear(at, offsets, () => true)).toEqual(at);
    const bush = offsets[2];
    const free = (x: number, y: number) => Math.hypot(x - bush.x, (y - bush.y) * 2) >= 40;
    const moved = stonesClear(at, offsets, free);
    for (const o of offsets.slice(0, 5)) expect(free(moved.x + o.x, moved.y + o.y)).toBe(true);
    expect(Math.hypot(moved.x, moved.y)).toBeLessThan(80);
    // Nowhere clear near: it stays where it was asked for.
    expect(stonesClear(at, offsets, () => false)).toEqual(at);
  });

  test('Game asks the field whether she can walk up to a stone (Scenery.reachableSpot)', () => {
    expect(game).toMatch(/stoneReach: \(x, y\) => [^\n]*reachableSpot/);
  });
});

describe('nothing of the Search rises once Act I’s boss has fallen (HOR-2515)', () => {
  test('Rakanishu felled while the act’s portal waits leaves no stones: their portal would take no one', () => {
    const world = runWorld();
    const scene = new SearchScene(world, Promise.resolve(null), host().host);
    scene.endAct();
    rakanishuFalls(scene, world, 100, 50);
    expect(stonesOf(scene)).toBeNull();
    // Game takes the stones' portal only with no act portal waiting, and ends the Search's act as one starts to.
    expect(game).toContain("else if (!this.clearing && this.search?.portalReached(dt)) void this.travel('tristram');");
    expect(game).toMatch(/this\.closeCowPortal\(\);\n\s*this\.search\?\.endAct\(\);/);
    scene.remove();
  });

  test('back from Tristram, its end over, the act goes on', () => {
    const world = runWorld();
    const scene = new SearchScene(world, Promise.resolve(null), host().host);
    scene.endAct();
    scene.leaveTristram();
    rakanishuFalls(scene, world, 100, 50);
    expect(stonesOf(scene)).not.toBeNull();
    scene.remove();
  });
});

describe('Cain’s gibbet in Tristram (HOR-2329)', () => {
  test('walked into, it drops open whenever she gets there: the scene asks nothing of Tristram’s clock', () => {
    const spot = { x: -1472, y: 160 };
    const world = runWorld({ x: 0, y: 0 });
    const { seen, host: h } = host(spot);
    expect('closing' in h).toBe(false);
    const scene = new SearchScene(world, Promise.resolve(null), h);
    scene.enterTristram();
    // The portal back is on its way in Game (its clearing), the scene none the wiser: she walks in, it drops.
    world.player.x = spot.x + 10;
    world.player.y = spot.y + 4;
    scene.update(1 / 60);
    expect(seen.freed).toBe(1);
    expect(scene.gibbetSpot).toBeNull();
    scene.remove();
    expect(game).not.toMatch(/closing: \(\) =>/);
  });

  test('the automap marks it in gold while it hangs shut', () => {
    const world = { pickups: [], enemies: [] } as unknown as World;
    const marks = marksIn({ world, shrines: [], portals: [], quests: [{ x: -1472, y: 160 }] }, -2000, -1000, 2000, 1000);
    expect(marks).toEqual([{ kind: 'quest', x: -1472, y: 160 }]);
    expect(MARK_STYLE.quest.color).toBe(COLORS.unique);
    expect(game).toContain('quests: this.search?.gibbetSpot ? [this.search.gibbetSpot] : [],');
  });
});

describe('a Terror tier plays the Search, frame by frame (HOR-2328)', () => {
  test('the frame updates it in a tier too, as startSearch makes it there (HOR-2230)', () => {
    expect(game).toContain("guard.run('search for cain', () => this.search?.update(dt));");
    expect(game).not.toMatch(/if \(!world\.terror\) guard\.run\('search for cain'/);
  });
});

/** A grid `size` cells square, blocked where `wall(sx, sy)` says. */
function grid(size: number, wall: (sx: number, sy: number) => boolean): CampGrid {
  const w = size * 5;
  const blocked = new Uint8Array(Math.ceil((w * w) / 8));
  for (let sy = 0; sy < w; sy++) for (let sx = 0; sx < w; sx++) if (wall(sx, sy)) blocked[(sy * w + sx) >> 3] |= 1 << ((sy * w + sx) & 7);
  return { width: size, height: size, blocked };
}

/** She walks this fast in the tests' clicks (world units a second): a hero's own pace, about. */
const PACE = 200;

/**
 * Whether a click on the portal walks her into it from where she stands, as Game's frame walks her in Tristram: its
 * route, a slide along the walls a few units a step, and Headway, which stops her once she's made no headway.
 */
function clickWalksIn(world: World, walls: MapWalls, portal: Portal) {
  const { player } = world;
  const headway = new Headway();
  const dt = 1 / 60;
  const to = { x: portal.x, y: portal.y };
  for (let time = 0; time < 30; time += dt) {
    if (portal.reached(world)) return true;
    const way = walls.route(player, to, time);
    const steps = Math.ceil((PACE * dt) / 4);
    for (let i = 0; i < steps; i++) ({ x: player.x, y: player.y } = walls.slide(player.x, player.y, (way.x * PACE * dt) / steps, (way.y * PACE * dt) / steps));
    if (!headway.step(to, player.x, player.y, dt)) return false;
  }
  return false;
}

/** Whether no wall stands in front of the portal at `p` (down the screen, portal.ts IN_FRONT), to be drawn over it. */
function clearInFront(walls: MapWalls, p: { x: number; y: number }) {
  for (let dy = 0; dy <= 120; dy += 8) for (let dx = -40; dx <= 40; dx += 16) if (walls.blocked(p.x + dx, p.y + dy)) return false;
  return true;
}

describe('Tristram’s portal back opens where she walks straight to it (HOR-2248, HOR-2456)', () => {
  // A house walled round sx and sy 60-80.
  const ring = (sx: number, sy: number) => (sx === 60 || sx === 80 || sy === 60 || sy === 80) && sx >= 60 && sx <= 80 && sy >= 60 && sy <= 80;

  test('held in view, it never lands in a walled house: on the nearest street instead', () => {
    const walls = new MapWalls(grid(20, ring), { x: 0, y: 0 }, subtileCentre(20, 20));
    const inside = subtileCentre(70, 70);
    expect(walls.blocked(inside.x, inside.y)).toBe(true);
    const world = { ...runWorld(subtileCentre(55, 70)), tristram: true, walls } as World;
    const portal = new Portal(world, inside.x, inside.y);
    expect(walls.blocked(portal.x, portal.y)).toBe(false);
    expect(clickWalksIn(world, walls, portal)).toBe(true);
    portal.remove();
  });

  test('a house she can get into by its far door holds it neither: open floor behind its wall is a walk round the house', () => {
    // The same house with a doorway in its east wall: its floor is open ground, joined to the streets round the far side.
    const door = (sx: number, sy: number) => ring(sx, sy) && !(sx === 80 && sy >= 68 && sy <= 72);
    const walls = new MapWalls(grid(20, door), { x: 0, y: 0 }, subtileCentre(20, 20));
    const inside = subtileCentre(70, 70);
    expect(walls.blocked(inside.x, inside.y)).toBe(false);
    // She stands by its west wall: the floor is in view, behind the wall.
    const hero = subtileCentre(55, 70);
    const world = { ...runWorld(hero), tristram: true, walls } as World;
    const portal = new Portal(world, inside.x, inside.y);
    expect(walls.clearWay(hero.x, hero.y, portal.x, portal.y)).toBe(true);
    expect(Math.abs(portal.x - hero.x) <= 400 && Math.abs(portal.y - hero.y) <= 300).toBe(true);
    expect(Math.hypot(portal.x - hero.x, portal.y - hero.y)).toBeGreaterThanOrEqual(70);
    expect(clickWalksIn(world, walls, portal)).toBe(true);
    portal.remove();
  });

  test('a house so wide its nearest street to the spot is off her screen: on ground in view in front of it', () => {
    // Walled from sx 60 to 99 (the map's edge), all of it: the spot's nearest street is far off to her side.
    const walls = new MapWalls(grid(20, (sx) => sx >= 60), { x: 0, y: 0 }, subtileCentre(20, 20));
    const hero = subtileCentre(55, 70);
    const world = { ...runWorld(hero), tristram: true, walls } as World;
    const portal = new Portal(world, hero.x + 340, hero.y + 170);
    expect(walls.blocked(portal.x, portal.y)).toBe(false);
    expect(Math.abs(portal.x - hero.x) <= 400 && Math.abs(portal.y - hero.y) <= 300).toBe(true);
    expect(clickWalksIn(world, walls, portal)).toBe(true);
    portal.remove();
  });

  // The real map, where the checkout has the Town part from HOR-2032 on (not a cloud session's).
  const TRISTRAM = 'public/d2/tristram.json';
  test.skipIf(!existsSync(TRISTRAM))('on D2’s own map, from wherever she stands on its streets, asked for by its way in, a click walks her in', () => {
    const map = JSON.parse(readFileSync(TRISTRAM, 'utf8')).maps[0];
    const walls = MapWalls.of(map, { x: 0, y: 0 });
    const back = { x: map.entry.x - 64, y: map.entry.y };
    let tried = 0;
    let walled = 0;
    // Every few subtiles of the town she can stand on, on a wide monitor's screen, a 4:3 one and a 21:9 one (HOR-5288: a
    // 1280 by 960 window's report).
    for (const [halfW, halfH] of [
      [571, 300],
      [400, 300],
      [700, 300],
    ]) {
      for (let sy = 0; sy < map.height * 5; sy += 4) {
        for (let sx = 0; sx < map.width * 5; sx += 4) {
          const at = subtileCentre(sx, sy);
          if (walls.blocked(at.x, at.y)) continue;
          const world = { ...runWorld(at, halfW, halfH), tristram: true, walls } as World;
          const portal = new Portal(world, back.x, back.y);
          expect(walls.blocked(portal.x, portal.y), `from (${sx}, ${sy})`).toBe(false);
          expect(Math.abs(portal.x - at.x) <= halfW && Math.abs(portal.y - at.y) <= halfH, `in view from (${sx}, ${sy})`).toBe(true);
          if (!clearInFront(walls, portal)) walled++;
          expect(clickWalksIn(world, walls, portal), `walked in from (${sx}, ${sy}), ${halfW} by ${halfH}`).toBe(true);
          portal.remove();
          tried++;
        }
      }
    }
    expect(tried).toBeGreaterThan(400);
    // A wall in front of it only in a narrow lane with nothing clearer in view: 1 spot in 100 on 23 Oct.
    expect(walled / tried).toBeLessThan(0.03);
  }, 120_000);

  test.skipIf(!existsSync(TRISTRAM))('where the player’s screenshots had it inside a burnt house, and then behind its back wall, it stands clear of both', () => {
    const map = JSON.parse(readFileSync(TRISTRAM, 'utf8')).maps[0];
    const walls = MapWalls.of(map, { x: 0, y: 0 });
    // On the street west of the house by the well, on an 800 by 600 screen, as played on 23 Oct.
    const hero = subtileCentre(92, 168);
    const world = { ...runWorld(hero, 400, 300), tristram: true, walls } as World;
    const portal = new Portal(world, map.entry.x - 64, map.entry.y);
    expect(walls.clearWay(hero.x, hero.y, portal.x, portal.y)).toBe(true);
    expect(clearInFront(walls, portal)).toBe(true);
    expect(clickWalksIn(world, walls, portal)).toBe(true);
    portal.remove();
  });

  test('an act boss’s portal outside Tristram keeps its spot in view, whatever walls the world holds', () => {
    // Where the boss fell, past the screen's edge: held 60 inside it, as every act's portal is.
    const walls = new MapWalls(grid(20, (sx) => sx >= 60), { x: 0, y: 0 }, subtileCentre(20, 20));
    const portal = new Portal({ ...runWorld({ x: 0, y: 0 }), walls } as World, 600, 0);
    expect(portal.x).toBe(340);
    expect(portal.y).toBe(0);
    portal.remove();
  });
});
