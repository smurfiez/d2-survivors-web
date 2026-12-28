// Critters (HOR-4957): D2's client lets four rats or four small spiders loose as a rat nest, a cocoon or an evil urn
// finishes opening, by objects.txt Parm7, within 2 subtiles of it on free spots; they run from the hero and are gone.
import { describe, expect, test, vi } from 'vitest';
import { Critter, LIFE, RELEASE, releaseSpots, SPREAD } from '../src/game/critters.ts';
import type { Enemy, World } from '../src/game/types.ts';

vi.mock('../src/game/enemies.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/enemies.ts')>()),
  spawnEnemy: (world: World, kind: string, x: number, y: number) => {
    const e = { kind, x, y, radius: 10, life: 1, maxLife: 1, rank: 'breakable', dead: false, sprite: { visible: true, destroy() {} } } as unknown as Enemy;
    world.enemies.push(e);
    return e;
  },
}));
// The spiders' walk, without its sheet.
vi.mock('../src/game/sprites.ts', async (actual) => {
  const { Texture } = await import('pixi.js');
  return {
    ...(await actual<typeof import('../src/game/sprites.ts')>()),
    loadAnim: async () => ({ frames: Array.from({ length: 8 }, () => [new Texture(), new Texture()]), directions: 8, framesPerDirection: 2, anchorX: 0.5, anchorY: 1, fps: 10 }),
  };
});
import { critterOf, parm7Of } from '../tools/extract-scenery.ts';

describe('which objects let critters loose (objects.txt Parm7)', () => {
  test('255 the small spiders (the cocoons, the evil urn), any other but 0 the rats (the rat nests), 0 none', () => {
    // CN, CC and 8c have 255; rn and ra 254.
    expect(critterOf(255)).toBe('minispider');
    expect(critterOf(254)).toBe('rat');
    expect(critterOf(0)).toBeNull();
  });

  test("a D2R install's Parm4, its last, is 1.14's Parm7 (HOR-7941)", () => {
    // D2R's objects.txt keeps Parm0-4 of 1.14's Parm0-7. Read as Parm7 alone, its cocoons let nothing loose, and the
    // extraction's scenery and data hash were another than 1.14's.
    const cocoon114 = { Name: 'cocoon', Parm0: '18', Parm4: '0', Parm5: '0', Parm6: '0', Parm7: '255' };
    const cocoonD2R = { Name: 'cocoon', Parm0: '18', Parm1: '0', Parm2: '0', Parm3: '0', Parm4: '255' };
    expect(critterOf(Number(parm7Of(cocoon114)))).toBe('minispider');
    expect(critterOf(Number(parm7Of(cocoonD2R)))).toBe('minispider');
  });
});

/** A seeded random in [0, 1). */
function seeded(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

describe('where they come', () => {
  test("four, each within 2 subtiles of the object along both of the floor's axes", () => {
    const spots = releaseSpots(1000, 500, () => true, seeded(7));
    expect(RELEASE).toBe(4);
    expect(spots).toHaveLength(4);
    for (const { x, y } of spots) {
      // Back to subtiles: +x is (16, 8) on the screen, +y is (-16, 8).
      const sx = ((x - 1000) / 16 + (y - 500) / 8) / 2;
      const sy = ((y - 500) / 8 - (x - 1000) / 16) / 2;
      expect(Math.abs(sx)).toBeLessThanOrEqual(SPREAD);
      expect(Math.abs(sy)).toBeLessThanOrEqual(SPREAD);
    }
  });

  test('only on spots nothing blocks, ten tries for the lot', () => {
    expect(releaseSpots(0, 0, () => false, seeded(3))).toEqual([]);
    let asked = 0;
    const half = releaseSpots(0, 0, () => asked++ % 2 === 0, seeded(3));
    // Every other spot free: the fourth comes on the seventh try.
    expect(asked).toBe(7);
    expect(half).toHaveLength(4);
  });
});

describe('how they run', () => {
  test('away from the hero along the floor, at their run', () => {
    const hero = { x: 0, y: 0 };
    // A rat (Run 5) east of her runs east.
    const rat = new Critter(100, 0, 5, 0);
    rat.step(1, hero);
    expect(rat.x).toBeCloseTo(100 + 5 * Math.hypot(16, 8));
    expect(rat.y).toBeCloseTo(0);
    // One south of her runs south, half as far on the screen as along the floor.
    const spider = new Critter(0, 50, 2, 0);
    spider.step(1, hero);
    expect(spider.x).toBeCloseTo(0);
    expect(spider.y).toBeCloseTo(50 + (2 * Math.hypot(16, 8)) / 2);
  });

  test('each a little aside, so the four scatter', () => {
    const left = new Critter(100, 0, 5, -1);
    const right = new Critter(100, 0, 5, 1);
    left.step(0.5, { x: 0, y: 0 });
    right.step(0.5, { x: 0, y: 0 });
    expect(left.y).toBeLessThan(0);
    expect(right.y).toBeGreaterThan(0);
  });

  test('gone off the screen, or faded once they have run a while', () => {
    const view = { halfW: 640, halfH: 360 };
    const hero = { x: 0, y: 0 };
    const c = new Critter(100, 0, 0, 0);
    expect(c.gone(hero, view)).toBe(false);
    c.step(LIFE, hero);
    expect(c.shown).toBe(1);
    c.step(0.25, hero);
    expect(c.shown).toBeCloseTo(0.5);
    c.step(0.25, hero);
    expect(c.gone(hero, view)).toBe(true);
    expect(new Critter(800, 0, 0, 0).gone(hero, view)).toBe(true);
  });
});

describe('on the field', () => {
  test("a cocoon kicked open lets its four spiders loose as its opening ends, in the act's look", async () => {
    const { Container, Texture } = await import('pixi.js');
    const { runTimers } = await import('../src/game/effects.ts');
    const { Scenery } = await import('../src/game/scenery.ts');
    const art = (frames = 1) => ({ frames: Array.from({ length: frames }, () => new Texture()), anchorX: 0.5, anchorY: 1, width: 20, height: 20, fps: frames > 1 ? 10 : 0, glow: null, light: null });
    // A cocoon: its opening plays 4 frames at 10 a second, then the spiders come.
    const cocoon = { ...art(), opens: { fn: 14, art: art(4), critters: 'minispider' } };
    const set = {
      seed: 3,
      density: 1,
      kinds: [{ name: 'remains', block: 0, flat: true, cluster: null, props: [cocoon] }],
      cumulative: [1],
      plan: null,
      rooms: [],
      stamps: null,
      textures: [],
    };
    const look = { file: 'scenery/critters/minispider-act1.png', directions: 8, framesPerDirection: 2, frameWidth: 8, frameHeight: 8, originX: 4, originY: 8, fps: 10, run: 2 };
    const assets = {
      manifest: { gap: 0, acts: { 1: { pages: [], lights: [], shrines: [], critters: { minispider: look } } }, sets: { a: { pages: [] } }, shrineTypes: {} },
      sounds: {},
      acts: new Map(),
      sets: new Map([['a', Promise.resolve(set)]]),
      ready: new Map([['a', set]]),
    } as unknown as import('../src/game/scenery.ts').SceneryAssets;
    const world = {
      act: 0,
      time: 0,
      timers: [],
      element: null,
      source: null,
      enemies: [] as Enemy[],
      corpses: [],
      pickups: [],
      player: { x: 0, y: 4000, radius: 10, facingX: 0, facingY: 1 },
      view: { halfW: 640, halfH: 360 },
      layer: new Container(),
    } as unknown as World;
    // Shrines look for the HUD to show their notices in: there's none here.
    vi.stubGlobal('document', { getElementById: () => null });
    const s = new Scenery(assets);
    await s.setAct(world, 'a');
    s.update(world, 0.016);
    const prop = world.enemies.find((e) => e.kind === 'container');
    expect(prop).toBeDefined();
    // Kicked open (combat.ts breakProp).
    prop!.life = 0;
    prop!.dead = true;
    s.update(world, 0.016);
    expect(s.critters.count).toBe(0);
    world.time = 0.41;
    runTimers(world);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(s.critters.count).toBe(RELEASE);
  });
});
