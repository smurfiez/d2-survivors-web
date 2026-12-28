// HOR-2160: gear's Knockback (strikes.ts) and the classes' shoves (combat.ts shove) move a monster only as far as it can
// stand. D2 moves a knocked-back unit along a path its collision stops; here the shove went straight through Tristram's
// walls (World.walls) and the scenery's blocking props (World.clearOfProps), wherever it ended.
//
// HOR-4876: and as D2 1.14d does otherwise. The push is 3 subtiles along the floor's longer axis (96 px across the
// screen, 48 down it), not 68 px every way; its chance is monstats2's size class (small, large), not SizeX, and a monster
// with no knockback mode is never pushed; a knocked-back monster is held in its get-hit as it goes.
import { drawFrom } from './random.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { shove } from '../src/game/combat.ts';
import { monsterType, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import { newPlayer } from '../src/game/player.ts';
import { knockDistance, strike, strikeStats } from '../src/game/strikes.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { MapWalls } from '../src/game/tristramMap.ts';
import type { Enemy, World } from '../src/game/types.ts';

afterEach(() => {
  vi.restoreAllMocks();
  useMonsterData(null);
});

function monster(x: number, y = 0, knockback = 1): Enemy {
  return {
    ...{ dead: false, rank: 'normal', life: 1e6, maxLife: 1e6, resist: 1, mods: [], hitFlash: 0, chilledFor: 0, mode: 'walk', x, y, radius: 10 },
    type: { immune: [], size: 1, knockback, art: 'zombie', undead: false, demon: false, drain: 100 },
  } as unknown as Enemy;
}

function world(extra: Partial<World> = {}): World {
  const player = newPlayer('barbarian', {} as HeroView);
  return {
    ...{ player, element: 'physical', source: 'test', difficulty: 'normal', time: 0, timers: [], flashes: [] },
    layer: { addChild: () => {} },
    ...extra,
  } as unknown as World;
}

/** A wall from x = 80 on (Tristram's map, MapWalls.blocked). */
const wall = { blocked: (x: number) => x >= 80, nearestOpen: (x: number, y: number) => ({ x: Math.min(x, 79), y }) } as unknown as MapWalls;

/** A rock of footprint 20 at (100, 0), as scenery.ts openSpot pushes a spot out of it. */
function rock(x: number, y: number, room = 0) {
  const d = Math.hypot(x - 100, y);
  const r = 20 + room;
  return d >= r ? { x, y } : { x: 100 + ((x - 100) / (d || 1)) * r, y: (y / (d || 1)) * r };
}

/** A blow with Knockback (the roll `roll`) on a monster at (x, y) of that chance, the hero at the origin. */
function knocked(w: World, x: number, y = 0, knockback = 1, roll = 0) {
  drawFrom(Math.random).mockReturnValue(roll);
  w.player.x = 0;
  w.player.y = 0;
  strikeStats(w.player).knockback = 1;
  const e = monster(x, y, knockback);
  strike(w, e, 0);
  return e;
}

describe("gear's Knockback stops where the monster can't stand (HOR-2160)", () => {
  test('on open ground, D2\'s 3 subtiles back from the hero', () => {
    const e = knocked(world(), 40);
    expect(e.x).toBeCloseTo(40 + 96, 6);
    expect(e.y).toBe(0);
  });

  test("a wall of Tristram's map stops it: it ends this side of the wall, not through it", () => {
    const e = knocked(world({ walls: wall }), 40);
    expect(e.x).toBeGreaterThan(40);
    expect(e.x).toBeLessThan(80);
  });

  test("a blocking prop stops it at the prop's edge, not on its far side", () => {
    const e = knocked(world({ clearOfProps: rock }), 40);
    expect(e.x).toBeGreaterThan(40);
    expect(e.x).toBeLessThanOrEqual(100 - 20 - 10 * 0.7 + 1e-9);
  });
});

describe("the classes' shoves go by the same rule (combat.ts shove)", () => {
  test('a Barbarian\'s 60 from Leap, a Druid\'s boulder: as far as it can stand, all the way on open ground', () => {
    const open = monster(40);
    shove(world(), open, { x: 0, y: 0 }, 60);
    expect(open.x).toBeCloseTo(100, 6);
    const walled = monster(40);
    shove(world({ walls: wall }), walled, { x: 0, y: 0 }, 60);
    expect(walled.x).toBeLessThan(80);
  });

  test('one already standing in a wall is shoved as before, not held in it', () => {
    const e = monster(90);
    shove(world({ walls: wall }), e, { x: 0, y: 0 }, 30);
    expect(e.x).toBeCloseTo(120, 6);
  });
});

describe("gear's Knockback as D2 1.14d's (HOR-4876)", () => {
  test("its push is 3 subtiles along the floor's longer axis: 96 px across the screen, 48 down it, 54 along an axis", () => {
    const from = { x: 0, y: 0 };
    expect(knockDistance(from, { x: 40, y: 0 })).toBeCloseTo(96, 6);
    expect(knockDistance(from, { x: -40, y: 0 })).toBeCloseTo(96, 6);
    expect(knockDistance(from, { x: 0, y: 40 })).toBeCloseTo(48, 6);
    expect(knockDistance(from, { x: 0, y: -40 })).toBeCloseTo(48, 6);
    // Along a floor axis, 16 px across for each 8 down: 3 subtiles of it.
    expect(knockDistance(from, { x: 32, y: 16 })).toBeCloseTo(Math.hypot(48, 24), 6);
    expect(knockDistance(from, from)).toBe(0);
  });

  test('a monster coming down the screen is pushed 48 px straight back', () => {
    const e = knocked(world(), 0, 40);
    expect(e.x).toBeCloseTo(0, 6);
    expect(e.y).toBeCloseTo(40 + 48, 6);
  });

  test("it moves as its type's chance lets it: one with none never, a large one under a quarter of the roll", () => {
    expect(knocked(world(), 40, 0, 0).x).toBe(40);
    expect(knocked(world(), 40, 0, 0.25, 0.3).x).toBe(40);
    expect(knocked(world(), 40, 0, 0.25, 0.2).x).toBeCloseTo(136, 6);
  });

  test('a knocked-back monster is held in its get-hit, a knock while in it starting it again', () => {
    const GH = { frames: [[{}]], framesPerDirection: 6, directions: 1, fps: 25 };
    drawFrom(Math.random).mockReturnValue(0);
    const w = world();
    w.player.x = 0;
    w.player.y = 0;
    strikeStats(w.player).knockback = 1;
    const e = Object.assign(monster(40), { anims: { GH }, direction: 0, sprite: { texture: null } });
    strike(w, e, 0);
    expect(e.mode).toBe('hit');
    expect(e.anim).toBe(GH);
    e.modeTime = 0.1;
    strike(w, e, 0);
    expect(e.modeTime).toBe(0);
  });

  test("a type's chance comes from monstats2's size class, by SizeX for an older extraction", () => {
    const entry = (knock: CatalogMonster['knock'], size: number) =>
      ({ name: 'm', base: 'm', type: '', token: 'm', weaponClass: 'HTH', level: [1, 1, 1], ai: 'Zombie', flags: [], hp: [10, 10], damage: { A1: [1, 2] }, exp: 10, speed: [5, 5], group: [1, 1], size, ...(knock && { knock }), skills: [], missiles: {}, minions: [], sprite: null }) as CatalogMonster;
    const monsters = { small: entry('small', 2), medium: entry('medium', 3), large: entry('large', 2), none: entry('none', 2), older: entry(undefined, 2) };
    useMonsterData({ catalog: { acts: [], sounds: {}, monsters, superUniques: {} }, index: {}, missiles: {} } as unknown as D2MonsterData);
    expect(['small', 'medium', 'large', 'none', 'older'].map((id) => monsterType(id).knockback)).toEqual([1, 0.5, 0.25, 0, 0.5]);
  });
});

describe("a missile's Knockback fades on a monster knocked again and again (HOR-6226)", () => {
  /** Arrows with Knockback into one monster at (40, 0), at these world times; where it stood after each. */
  function arrows(times: number[], missile = true) {
    drawFrom(Math.random).mockReturnValue(0);
    const w = world();
    w.player.x = 0;
    w.player.y = 0;
    strikeStats(w.player).knockback = 1;
    const e = monster(40);
    return times.map((t) => {
      w.time = t;
      const was = e.x;
      strike(w, e, 0, 0, missile);
      return e.x - was;
    });
  }

  test('each arrow in quick succession pushes half as far as the last', () => {
    const pushes = arrows([0, 0, 0, 0]);
    expect(pushes.map((p) => p / 96)).toEqual([1, 0.5, 0.25, 0.125].map((f) => expect.closeTo(f, 6)));
  });

  test('the count fades by one a second: a monster left alone is pushed the whole way again', () => {
    const [, second, third] = arrows([0, 1, 10]);
    expect(second / 96).toBeCloseTo(1, 6);
    expect(third / 96).toBeCloseTo(1, 6);
    expect(arrows([0, 0.5])[1] / 96).toBeCloseTo(Math.SQRT1_2, 6);
  });

  test("a melee blow's push stays whole", () => {
    expect(arrows([0, 0, 0], false).map((p) => p / 96)).toEqual([1, 1, 1].map(() => expect.closeTo(1, 6)));
  });
});
