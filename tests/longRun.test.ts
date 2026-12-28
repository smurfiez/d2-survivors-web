// A long act doesn't pile up (HOR-286: the game slows after a while). Ten minutes of an act's floor without
// rendering: kills drop gems, gold, gear of every rarity and bodies, barrels drop potions and scrolls, skills schedule
// timers, and the hero walks a wide loop with a full inventory, leaving most of it behind, as the floor runs in Game's
// update (updatePickups, updateCorpses, runTimers, the lists compacted) and the camera's cull in its render. What lies
// about, what's in the world layer and what's drawn stay bounded, minute after minute: the gem cap (MAX_GEMS), the
// floor caps on small change (FLOOR_CAPS), the bodies' cap (CORPSE_CAP), and off-screen culling (cull.ts). Rares and
// uniques never leave the floor, and gold folded past its cap is never lost. And a slow frame keeps the game's pace
// (frameSteps) rather than playing it in slow motion.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { frameSteps, MAX_DT, MAX_FRAME, MAX_GEMS } from '../src/game/config.ts';
import { CULL_MARGIN, cullWorld, mayShow } from '../src/game/cull.ts';
import { runTimers, schedule, spawnCorpse, updateCorpses } from '../src/game/effects.ts';
import type { Item, ItemRarity } from '../src/game/items.ts';
import type { ItemArt } from '../src/game/itemArt.ts';
import { FLOOR_CAPS, layItem, spawnGem, spawnPickup, updatePickups } from '../src/game/pickups.ts';
import { BASE_SPEED, newPlayer } from '../src/game/player.ts';
import type { Anim } from '../src/game/sprites.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Enemy, Pickup, World } from '../src/game/types.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

// A floor label draws its text on a canvas, which Node hasn't got: a sprite as wide as the name stands in for it.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  itemLabel: (text: string) => {
    const label = new Sprite(Texture.WHITE);
    label.anchor.set(0.5, 1);
    label.setSize(text.length * 7, 17);
    return label;
  },
}));

const DT = 1 / 30;
const MINUTES = 10;
/** The hard cap on bodies lying and fading (effects.ts CORPSE_CAP). */
const CORPSE_CAP = 160;

const texture = () => new Texture({ source: Texture.WHITE.source });
const anim = (frames: number, directions = 1): Anim => ({
  frames: Array.from({ length: directions }, () => Array.from({ length: frames }, texture)),
  directions,
  framesPerDirection: frames,
  anchorX: 0.5,
  anchorY: 0.8,
});

function itemArt(): ItemArt {
  return {
    icons: {},
    uniqueIcons: {},
    flippies: { 'Short Sword': { anim: anim(17), restTop: -12 } },
    uniqueFlippies: {},
    pickups: { gold: { anim: anim(10, 4), restTop: -4 }, potion: { anim: anim(12), restTop: -8 }, rejuvenation: { anim: anim(12), restTop: -8 } },
    pickupIcons: {},
    gems: [],
    objects: {},
  };
}

/** An act's world as the floor, the bodies and the timers see it: a hero whose inventory is full. */
function makeWorld() {
  return {
    difficulty: 'normal',
    element: null,
    source: null,
    time: 0,
    kills: 0,
    gold: 0,
    act: 0,
    actStart: 0,
    player: newPlayer('sorceress', {} as HeroView),
    enemies: [],
    projectiles: [],
    rings: [],
    zones: [],
    flashes: [],
    corpses: [],
    hostiles: [],
    missiles: [],
    remains: [],
    timers: [],
    pickups: [],
    belt: null,
    gemCount: 0,
    events: [],
    carry: () => false,
    layer: new Container({ sortableChildren: true }),
    art: {
      gems: [0, 1, 2, 3].map(texture),
      pickups: { potion: texture(), rejuvenation: texture(), gold: texture(), scroll: texture(), item: texture(), chest: texture() },
      items: itemArt(),
      anims: {},
      missiles: {},
    },
    view: { halfW: 534, halfH: 300 },
  } as unknown as World;
}

let ids = 0;
const gear = (rarity: ItemRarity) => ({ id: `item${ids++}`, base: 'Short Sword', type: 'sword', rarity, name: `${rarity} sword ${ids}`, level: 3, mods: [] }) as unknown as Item;

/** A monster just killed at (x, y), for its body: its death plays from its own anims. */
const death = anim(10, 8);
const slain = (x: number, y: number) =>
  ({ x, y, rank: 'normal', direction: Math.floor(simRandom() * 8), anims: { DT: death }, type: { art: 'zombie' }, sprite: { scale: { x: 1, y: 1 } }, tint: 0xffffff }) as unknown as Enemy;

const alive = (world: World, which: (p: Pickup) => boolean) => world.pickups.filter((p) => !p.dead && which(p));

describe('a long act', () => {
  test(`${MINUTES} minutes of kills leave the floor, the bodies, the timers and the world layer bounded, and the far side undrawn`, () => {
    seedRandom(286);
    const world = makeWorld();
    const { player } = world;
    const best: Item[] = [];
    let goldDropped = 0;
    let fired = 0;
    const perMinute: { pickups: number; layer: number; drawn: number; timers: number; corpses: number }[] = [];
    let angle = 0;
    for (let frame = 1; frame <= MINUTES * 60 * 30; frame++) {
      // She walks a loop 2000 units across, round and round, with the horde around her.
      angle += (BASE_SPEED * DT) / 1000;
      player.x = Math.cos(angle) * 1000;
      player.y = Math.sin(angle) * 1000;
      world.time += DT;
      // Eight kills a second about her: a gem each, now and then gold, and a body.
      for (let k = 0; k < (frame % 15 === 0 ? 4 : 0); k++) {
        const x = player.x + (simRandom() - 0.5) * 900;
        const y = player.y + (simRandom() - 0.5) * 600;
        spawnGem(world, x, y, 1 + Math.floor(simRandom() * 5));
        if (simRandom() < 0.1) {
          const value = 1 + Math.floor(simRandom() * 3);
          goldDropped += value;
          spawnPickup(world, 'gold', x + 6, y, value);
        }
        spawnCorpse(world, slain(x, y));
      }
      // A barrel or urn every two seconds; gear every few seconds, a rare or unique now and then.
      if (frame % 60 === 0) {
        // As dropLoot rolls a barrel's, with its gold counted.
        const roll = simRandom();
        const [x, y] = [player.x + 200, player.y - 120];
        if (roll < 0.06) spawnPickup(world, 'scroll', x, y, 0);
        else if (roll < 0.1) spawnPickup(world, 'rejuvenation', x, y, 0);
        else if (roll < 0.42) spawnPickup(world, 'potion', x, y, 0);
        else {
          const value = 5 + Math.floor(simRandom() * 11);
          goldDropped += value;
          spawnPickup(world, 'gold', x, y, value);
        }
      }
      if (frame % 150 === 0) layItem(world, gear('magic'), player.x - 150, player.y + 90);
      if (frame % 1800 === 0) {
        const item = gear(frame % 3600 === 0 ? 'unique' : 'rare');
        best.push(item);
        layItem(world, item, player.x + 120, player.y + 60);
      }
      // A skill's delayed hits: three a second, landing within two.
      if (frame % 10 === 0) schedule(world, 0.5 + simRandom() * 1.5, () => fired++);
      updatePickups(world, DT);
      updateCorpses(world, DT);
      runTimers(world);
      world.corpses = world.corpses.filter((c) => !c.dead);
      world.pickups = world.pickups.filter((p) => !p.dead);
      cullWorld(world);
      if (frame % 1800 === 0) {
        const drawn = world.layer.children.filter((c) => c.visible && c.renderable).length;
        perMinute.push({ pickups: world.pickups.length, layer: world.layer.children.length, drawn, timers: world.timers.length, corpses: world.corpses.length });
        // The floor's caps hold.
        expect(world.gemCount).toBeLessThanOrEqual(MAX_GEMS);
        expect(alive(world, (p) => p.kind === 'xp').length).toBe(world.gemCount);
        expect(alive(world, (p) => p.kind === 'gold').length).toBeLessThanOrEqual(FLOOR_CAPS.gold);
        expect(alive(world, (p) => p.kind === 'potion' || p.kind === 'rejuvenation' || p.kind === 'scroll').length).toBeLessThanOrEqual(FLOOR_CAPS.consumables);
        expect(alive(world, (p) => p.item?.rarity === 'magic').length).toBeLessThanOrEqual(FLOOR_CAPS.magic);
        // Every rare and unique still lies where it fell, its name with it.
        const lying = new Set(alive(world, (p) => !!p.item).map((p) => p.item));
        for (const item of best) expect(lying.has(item)).toBe(true);
        // Gold past the cap went into other piles: what she took and what lies about is all that fell.
        const onFloor = alive(world, (p) => p.kind === 'gold').reduce((sum, p) => sum + p.value, 0);
        expect(onFloor + world.gold / player.goldGain).toBeCloseTo(goldDropped, 6);
        // The world layer holds what lies about and nothing else: nothing destroyed is left in it.
        const sprites = world.pickups.length + world.pickups.filter((p) => p.label).length + world.corpses.length;
        expect(world.layer.children.length).toBe(sprites);
        expect(world.layer.children.every((c) => !c.destroyed)).toBe(true);
        expect(world.corpses.length).toBeLessThanOrEqual(CORPSE_CAP);
        // Timers that ran are gone.
        expect(world.timers.length).toBeLessThanOrEqual(10);
        expect(world.timers.every((t) => t.at > world.time)).toBe(true);
        // What lies on the screen is drawn and what lies well off it isn't (past the farthest reach of a name on the floor).
        const { halfW, halfH } = world.view;
        for (const c of world.layer.children) {
          const dx = Math.abs(c.x - player.x);
          const dy = Math.abs(c.y - player.y);
          if (dx < halfW && dy < halfH) expect(c.renderable).toBe(true);
          if (dx > halfW + CULL_MARGIN + 250 || dy > halfH + CULL_MARGIN + 250) expect(c.renderable).toBe(false);
        }
      }
    }
    expect(fired).toBeGreaterThan(MINUTES * 60 * 3 - 10);
    // The second half of the act holds no more than the first did: nothing grows with the minutes but the rares and
    // uniques (a sprite and a name each).
    const half = perMinute.slice(0, MINUTES / 2);
    const later = perMinute.slice(MINUTES / 2);
    const most = (rows: typeof perMinute, key: keyof (typeof perMinute)[number]) => Math.max(...rows.map((r) => r[key]));
    expect(most(later, 'pickups')).toBeLessThanOrEqual(most(half, 'pickups') + best.length);
    expect(most(later, 'layer')).toBeLessThanOrEqual(most(half, 'layer') + 2 * best.length);
    expect(most(later, 'timers')).toBeLessThanOrEqual(10);
    // Most of a full floor lies behind her, undrawn.
    const last = perMinute.at(-1)!;
    expect(last.drawn).toBeLessThan(last.layer / 2);
  });
});

describe('culling', () => {
  const box = { left: -100, right: 100, top: -50, bottom: 50 };
  const sprite = (x: number, y: number, w: number, h: number, anchor: [number, number] = [0.5, 1]) => {
    const s = new Sprite(Texture.WHITE);
    s.anchor.set(...anchor);
    s.scale.set(w / Texture.WHITE.width, h / Texture.WHITE.height);
    s.position.set(x, y);
    return s;
  };

  test('a sprite is drawn while any of it may reach into the view, however it is turned or mirrored', () => {
    // A tall one standing below the screen, its head in view.
    expect(mayShow(sprite(0, 140, 40, 120), box)).toBe(true);
    // The same, far enough down that nothing of it shows.
    expect(mayShow(sprite(0, 300, 40, 120), box)).toBe(false);
    // Mirrored, just past the left edge: its far side reaches in.
    const mirrored = sprite(-120, 0, 60, 20);
    mirrored.scale.x *= -1;
    expect(mayShow(mirrored, box)).toBe(true);
    expect(mayShow(sprite(-400, 0, 60, 20), box)).toBe(false);
  });

  test('anything but a plain sprite or a plain container of them is left drawn', () => {
    const empty = new Container();
    empty.position.set(5000, 5000);
    expect(mayShow(empty, box)).toBe(true);
    const parent = sprite(5000, 5000, 10, 10);
    parent.addChild(new Sprite(Texture.WHITE));
    expect(mayShow(parent, box)).toBe(true);
    // A container of a container, or one scaled or turned, isn't looked into.
    const nested = new Container();
    nested.position.set(5000, 5000);
    nested.addChild(new Container()).addChild(sprite(0, 0, 10, 10));
    expect(mayShow(nested, box)).toBe(true);
    for (const turn of [(c: Container) => c.scale.set(2), (c: Container) => (c.rotation = 0.5)]) {
      const fire = new Container();
      fire.position.set(5000, 5000);
      fire.addChild(sprite(0, 0, 10, 10));
      turn(fire);
      expect(mayShow(fire, box)).toBe(true);
    }
  });

  test("a fire's flames are culled with their container, and drawn while any flame may reach in (HOR-350)", () => {
    // A fire wall's ring of flames, its centre 200 units right of the view's edge.
    const fire = new Container({ sortableChildren: true });
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      fire.addChild(sprite(Math.cos(angle) * 60, Math.sin(angle) * 60, 30, 80));
    }
    fire.position.set(box.right + 200, 0);
    expect(mayShow(fire, box)).toBe(false);
    // Its left flames' tops reach in once it's 120 past the edge: a flame 60 left of its centre, 30x80, anchored at its feet.
    fire.position.set(box.right + 120, 0);
    expect(mayShow(fire, box)).toBe(true);
    // Below the screen, a tall flame's head reaches up into it.
    fire.position.set(0, box.bottom + 100);
    expect(mayShow(fire, box)).toBe(true);
    fire.position.set(0, box.bottom + 300);
    expect(mayShow(fire, box)).toBe(false);
  });
});

describe('slow frames', () => {
  test('a frame at 20 fps or faster is one step of its own length, as before', () => {
    for (const fps of [144, 60, 30, 20]) expect(frameSteps(1 / fps)).toEqual({ steps: 1, dt: 1 / fps });
  });

  test('a slower frame keeps the pace in steps of at most MAX_DT, down to MAX_FRAME', () => {
    for (const fps of [16, 12, 7, 5]) {
      const { steps, dt } = frameSteps(1 / fps);
      expect(dt).toBeLessThanOrEqual(MAX_DT + 1e-12);
      expect(steps * dt).toBeCloseTo(1 / fps, 12);
    }
    // A second of 15 fps frames is a second of game time, where one MAX_DT a frame made it 0.75 s.
    let time = 0;
    for (let i = 0; i < 15; i++) {
      const { steps, dt } = frameSteps(1 / 15);
      time += steps * dt;
    }
    expect(time).toBeCloseTo(1, 12);
  });

  test('a stall past MAX_FRAME slows the game rather than leaping it', () => {
    const { steps, dt } = frameSteps(2);
    expect(steps * dt).toBeCloseTo(MAX_FRAME, 12);
    expect(dt).toBeLessThanOrEqual(MAX_DT + 1e-12);
  });
});
