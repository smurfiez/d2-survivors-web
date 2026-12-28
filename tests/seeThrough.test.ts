// What the hero walks behind goes see-through, so she's never lost behind it (HOR-1258). Only props standing more than
// 140 over their feet faded: Stony Field's rocks (118-123) and its boulder (exactly 140) never did, and a clump of them
// hid her. Now any piece standing up from the floor fades while its drawn box covers her middle, whatever its height:
// the field's scenery, a preset room's walls and roofs, the act's braziers and its shrines. Flat ones lie under her.
import { Container, Sprite, Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Scenery, type PropArt, type SceneryAssets } from '../src/game/scenery.ts';
import { coversHero, HERO_MIDDLE, SEE_THROUGH } from '../src/game/seeThrough.ts';
import type { World } from '../src/game/types.ts';

// Shrines look for the HUD to show their notices in: there's none here.
beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

/** A piece as its sheet in scenery.json has it: a `width` x `height` frame with its feet at (originX, originY). */
function prop(width: number, height: number, originX: number, originY: number): PropArt {
  return { frames: [new Texture()], anchorX: originX / width, anchorY: originY / height, width, height, fps: 0, glow: null, light: null };
}

// Stony Field's tallest rock (118 over its feet) and its boulder (140), set "stony".
const ROCK = prop(159, 121, 72, 118);
const BOULDER = prop(215, 143, 118, 140);
// The Plains of Despair's skull pile, 25 over its feet; the desert's bones, flat on the floor.
const SKULLS = prop(47, 38, 25, 25);
const BONES = prop(94, 48, 52, 19);
// The Cold Plains' cottage roof tile, drawn high over its feet, and over what stands up to 160 under them.
const ROOF = prop(160, 79, 80, 120);
const ROOF_LIFT = 160;
// Act II's brazier and Act I's shrine.
const BRAZIER = prop(62, 103, 29, 82);
const SHRINE = prop(76, 134, 31, 120);

describe('what covers her', () => {
  const x = 500;
  const y = 500;

  test('a rock 118 high covers her standing behind it, where only what stood over 140 went see-through', () => {
    expect(coversHero(ROCK, x, y, y, { x, y: y - 40 })).toBe(true);
    expect(coversHero(ROCK, x, y, y, { x: x - 50, y: y - 10 })).toBe(true);
  });

  test('the boulder covers her as near behind it as its footprint lets her come', () => {
    // Its footprint, 90 and her body's 12 on the floor, reaches half as far up the screen.
    expect(coversHero(BOULDER, x, y, y, { x: x - 10, y: y - 52 })).toBe(true);
  });

  test("in front of it she's drawn over it, and beside or above it it covers nothing of her middle", () => {
    expect(coversHero(ROCK, x, y, y, { x, y: y + 10 })).toBe(false);
    expect(coversHero(ROCK, x, y, y, { x, y })).toBe(false);
    expect(coversHero(ROCK, x, y, y, { x: x + 120, y: y - 40 })).toBe(false);
    expect(coversHero(ROCK, x, y, y, { x, y: y - 140 })).toBe(false);
  });

  test('a low piece never covers her middle, wherever she stands behind it', () => {
    for (let dx = -60; dx <= 60; dx += 2) {
      for (let dy = 1; dy <= 120; dy++) expect(coversHero(SKULLS, x, y, y, { x: x + dx, y: y - dy })).toBe(false);
    }
  });

  test("a roof covers her while she's under it, and not once she's stepped out below it", () => {
    expect(coversHero(ROOF, x, y, y + ROOF_LIFT, { x, y: y - 41 + HERO_MIDDLE - 10 })).toBe(true);
    expect(coversHero(ROOF, x, y, y + ROOF_LIFT, { x, y: y + 20 })).toBe(false);
  });

  test("a room's roof tiles, one above the other, both cover her with her middle on the seam between them", () => {
    // As in the Cold Plains' Cott2: one tile drawn down to 35 over her feet, the next from 34 (their feet 80 apart).
    const hero = { x: x + 13, y: y - 6 };
    for (const tile of [y, y + 80]) {
      expect(coversHero(ROOF, x, tile, tile + ROOF_LIFT, hero, true)).toBe(true);
      // Taken as a scattered piece's box, neither has her middle: each hid half of her.
      expect(coversHero(ROOF, x, tile, tile + ROOF_LIFT, hero)).toBe(false);
    }
    // One only grazing her side (the next row's, over her left 7 px), or beyond her head, doesn't.
    expect(coversHero(ROOF, x - 80, y + 40, y + 40 + ROOF_LIFT, hero, true)).toBe(false);
    expect(coversHero(ROOF, x, y - 80, y - 80 + ROOF_LIFT, hero, true)).toBe(false);
  });
});

/** A preset room's piece as the manifest has it: its layer, and where it lies from the room's first cell. */
type RoomPiece = { layer: 'floor' | 'shadow' | 'wall' | 'roof'; x: number; y: number; prop: PropArt };

/**
 * A field laid by Scenery from sets of one kind each, all on the same cells (one seed), round a hero far from the
 * start; a set with a `room` has it in every plot.
 */
function field(sets: Record<string, { name: string; block?: number; flat?: boolean; props: PropArt[]; room?: RoomPiece[] }>) {
  const arts = Object.entries(sets).map(([name, kind]) => {
    const kinds = kind.props.length ? [{ name: kind.name, block: kind.block ?? 0, flat: kind.flat ?? false, cluster: null, props: kind.props }] : [];
    const def = { width: 4, height: 4, weight: 1, pages: [], pieces: [] };
    const art = {
      seed: 7,
      density: kinds.length,
      kinds,
      cumulative: kinds.map(() => 1),
      plan: kind.room ? { chance: 1, seed: 7, rooms: [def] } : null,
      rooms: kind.room ? [{ def, pieces: kind.room, textures: [], loading: null, dropped: false, used: 0 }] : [],
      textures: [],
    };
    return [name, art] as const;
  });
  const assets = {
    manifest: { gap: 0, acts: {}, sets: Object.fromEntries(arts.map(([name]) => [name, { pages: [] }])), shrineTypes: {} },
    sounds: {},
    acts: new Map(),
    sets: new Map(arts.map(([name, art]) => [name, Promise.resolve(art)])),
    ready: new Map(arts),
  } as unknown as SceneryAssets;
  const world = {
    act: 0,
    time: 0,
    timers: [],
    element: null,
    source: null,
    enemies: [],
    corpses: [],
    player: { x: 0, y: 4000, radius: 12, facingX: 0, facingY: 1 },
    view: { halfW: 640, halfH: 360 },
    layer: new Container(),
  } as unknown as World;
  return { scenery: new Scenery(assets), world };
}

/** Plays `n` frames of a 60 fps game. */
function play(scenery: Scenery, world: World, n = 40) {
  for (let i = 0; i < n; i++) {
    world.time += 1 / 60;
    scenery.update(world, 1 / 60);
  }
}

/** The sprites on the field drawing `art`, nearest the hero first. */
function laid(world: World, art: PropArt) {
  const { player } = world;
  return world.layer.children
    .filter((c): c is Sprite => c instanceof Sprite && !c.destroyed && c.texture === art.frames[0])
    .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y));
}

describe('the field as she walks it', () => {
  test("a rock 118 high goes see-through while she's behind it, and back once she steps in front of it", async () => {
    const { scenery, world } = field({ stony: { name: 'rocks', props: [ROCK] } });
    await scenery.setAct(world, 'stony');
    play(scenery, world, 1);
    const [rock] = laid(world, ROCK);
    expect(rock).toBeDefined();
    world.player.x = rock.x;
    world.player.y = rock.y - 40;
    play(scenery, world);
    expect(rock.alpha).toBe(SEE_THROUGH);
    world.player.y = rock.y + 20;
    play(scenery, world);
    expect(rock.alpha).toBe(1);
  });

  test('the boulder, exactly 140 high, goes see-through too', async () => {
    const { scenery, world } = field({ stony: { name: 'boulder', block: 90, props: [BOULDER] } });
    await scenery.setAct(world, 'stony');
    play(scenery, world, 1);
    // Behind one, clear of every boulder's footprint (90 and her body's 12, on the floor), which would push her out.
    const boulders = laid(world, BOULDER);
    const clear = (x: number, y: number) => boulders.every((b) => Math.hypot(x - b.x, (y - b.y) * 2) > 102);
    const boulder = boulders.find((b) => clear(b.x - 10, b.y - 60))!;
    world.player.x = boulder.x - 10;
    world.player.y = boulder.y - 60;
    play(scenery, world);
    expect(world.player.y).toBe(boulder.y - 60);
    expect(boulder.alpha).toBe(SEE_THROUGH);
  });

  // Inside the cottage, on its roof's cell, its roof is lifted whole as D2 lifts it (HOR-1311, roofs.ts): not drawn, where
  // it went see-through before, a faded roof over a faded wall leaving a fifth of her.
  test("under a cottage's roof, with her middle on its tiles' seam, its whole roof is lifted, and back once she's out", async () => {
    const { scenery, world } = field({ plains: { name: 'none', props: [], room: [{ layer: 'roof', x: 0, y: 0, prop: ROOF }, { layer: 'roof', x: 0, y: 80, prop: ROOF }] } });
    await scenery.setAct(world, 'plains');
    play(scenery, world, 1);
    const roofs = laid(world, ROOF);
    const upper = roofs.find((r) => roofs.some((o) => o.x === r.x && o.y === r.y + 80))!;
    const lower = roofs.find((o) => o.x === upper.x && o.y === upper.y + 80)!;
    world.player.x = upper.x + 13;
    world.player.y = upper.y - 6;
    play(scenery, world);
    expect([upper.alpha, lower.alpha]).toEqual([0, 0]);
    // Out from under it, below the lower tile.
    world.player.y = lower.y + 60;
    play(scenery, world);
    expect([upper.alpha, lower.alpha]).toEqual([1, 1]);
  });

  test('a flat piece she walks over, or a low one she walks behind, never changes', async () => {
    const pieces: [string, { name: string; flat?: boolean; props: PropArt[] }][] = [
      ['bones', { name: 'bones', flat: true, props: [BONES] }],
      ['skulls', { name: 'skull pile', props: [SKULLS] }],
    ];
    for (const [name, kind] of pieces) {
      const { scenery, world } = field({ [name]: kind });
      await scenery.setAct(world, name);
      play(scenery, world, 1);
      const [piece] = laid(world, kind.props[0]);
      const alphas = new Set<number>();
      for (let dy = 40; dy >= -100; dy -= 4) {
        world.player.x = piece.x;
        world.player.y = piece.y + dy;
        play(scenery, world, 3);
        for (const sprite of laid(world, kind.props[0])) alphas.add(sprite.alpha);
      }
      expect([...alphas]).toEqual([1]);
    }
  });

  test('a rock a blend between areas lays over her fades in only as far as see-through, and the one it takes goes', async () => {
    const NEXT = prop(159, 121, 72, 118);
    const { scenery, world } = field({ stony: { name: 'rocks', props: [ROCK] }, wood: { name: 'rocks', props: [NEXT] } });
    await scenery.setAct(world, 'stony');
    play(scenery, world, 1);
    const [rock] = laid(world, ROCK);
    const spot = [rock.x, rock.y];
    world.player.x = rock.x;
    world.player.y = rock.y - 40;
    play(scenery, world);
    // The border has passed every cell: the next area's rock lies where this one stood (the sets share their seed).
    scenery.preload('wood');
    scenery.blendTo('wood', { x: 0, y: 4000, halfW: 0, halfH: 0, radius: -1e6 });
    play(scenery, world, 60);
    expect(rock.destroyed).toBe(true);
    const [next, ...others] = laid(world, NEXT);
    expect([next.x, next.y]).toEqual(spot);
    expect(next.alpha).toBe(SEE_THROUGH);
    expect(others.some((o) => o.alpha === 1)).toBe(true);
  });

  test("the act's brazier and its shrine go see-through while she's behind them", async () => {
    const { scenery, world } = field({ bare: { name: 'none', props: [] } });
    await scenery.setAct(world, 'bare');
    // The act's lights and shrines as Scenery.update runs them, without the act's barrels and urns (monsters).
    const internals = scenery as unknown as { lights: Map<number, unknown>; updateLights(world: World, art: unknown): void };
    const act = { lights: [BRAZIER], shrines: [], textures: [] };
    const frames = () => {
      for (let i = 0; i < 40; i++) {
        world.time += 1 / 60;
        internals.updateLights(world, act);
        scenery.shrines.update(world, 1 / 60, []);
      }
    };
    const brazier = new Sprite(BRAZIER.frames[0]);
    brazier.anchor.set(BRAZIER.anchorX, BRAZIER.anchorY);
    brazier.position.set(200, 4100);
    brazier.zIndex = brazier.y;
    world.layer.addChild(brazier);
    internals.lights.set(-1, { sprite: brazier, prop: BRAZIER, glow: null, phase: 0, see: 1 });
    // A used shrine (one she hasn't touched would start as she came near).
    const used = new Sprite(SHRINE.frames[0]);
    used.anchor.set(SHRINE.anchorX, SHRINE.anchorY);
    used.position.set(-200, 4100);
    used.zIndex = used.y;
    const glow = new Sprite();
    world.layer.addChild(used, glow);
    const label = { destroyed: false, visible: false, destroy() {} };
    const art = { NU: SHRINE, OP: SHRINE, ON: SHRINE };
    (scenery.shrines as unknown as { shrines: unknown[] }).shrines.push({ x: -200, y: 4100, type: 'refill', art, mode: 'ON', time: 0, phase: 0, sprite: used, glow, label, see: 1 });
    world.player.x = 200;
    world.player.y = 4100 - 30;
    frames();
    expect(brazier.alpha).toBe(SEE_THROUGH);
    expect(used.alpha).toBe(1);
    world.player.x = -200;
    world.player.y = 4100 - 60;
    frames();
    expect(brazier.alpha).toBe(1);
    expect(used.alpha).toBe(SEE_THROUGH);
    expect(glow.alpha).toBe(SEE_THROUGH);
  });
});
