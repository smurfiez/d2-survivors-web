// A chest the hero stands beside and can't open (HOR-1070). Two ways it stayed shut:
// - a click or tap on it, or on its name, walked her to that spot and no further: the name floats some 35 units over
//   the chest's feet, past the 22 she opens it from, so she stopped beside it. HOR-998 made a click on gear walk her to
//   the gear itself; chests were left out.
// - scenery laid after it fell (a cell coming into the laid window as she walks up, or the next area's pieces as its
//   border closes in) can stand on it: she's pushed out of the prop and can't get near enough, until the next area
//   takes the prop away again. A drop is placed clear of what's laid out (HOR-733, HOR-858); now what's lying on the
//   floor is moved clear again when new scenery is laid near it.
import { BufferImageSource, Container, Sprite, Texture } from 'pixi.js';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Item } from '../src/game/items.ts';
import { CHEST_REACH, floorItemAt, layItem, resettleFloor, spawnPickup, updatePickups } from '../src/game/pickups.ts';
import { BASE_SPEED, newPlayer } from '../src/game/player.ts';
import { Scenery } from '../src/game/scenery.ts';
import type { Anim } from '../src/game/sprites.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';

// A floor label draws its text on a canvas, which Node hasn't got: a sprite 7 pixels a letter and 17 high stands in.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  worldLabel: (text: string) => {
    const label = new Sprite(Texture.WHITE);
    label.anchor.set(0.5, 1);
    label.setSize(text.length * 7, 17);
    return label;
  },
  // Gear's name, likewise.
  itemLabel: (text: string) => {
    const label = new Sprite(Texture.WHITE);
    label.anchor.set(0.5, 1);
    label.setSize(text.length * 7, 17);
    return label;
  },
}));

// Shrines look for the HUD to show their notices in: there's none here.
beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

const DT = 1 / 60;
// pickups.ts's walk-onto reach for a chest: the hero's radius (player.ts, 12) and CHEST_REACH.
const REACH = 12 + CHEST_REACH;
// Game.ts: a click's walk stops this near the spot.
const ARRIVE = 6;

const sized = (width: number, height: number) => new Texture({ source: new BufferImageSource({ resource: new Uint8Array(width * height * 4), width, height }) });

// The large chest as items.json has it: 41×46, its feet 29 down.
const LARGE: Anim = { frames: [[sized(41, 46)]], directions: 1, framesPerDirection: 1, anchorX: 23 / 41, anchorY: 29 / 46 };

function makeWorld() {
  const placeholder = Texture.WHITE;
  const events: World['events'] = [];
  const carried: Item[] = [];
  const world = {
    difficulty: 'normal',
    time: 0,
    act: 0,
    player: newPlayer('paladin', {} as HeroView),
    corpses: [],
    pickups: [],
    events,
    carry: (item: Item) => (carried.push(item), true),
    carried,
    reaching: null,
    layer: new Container(),
    art: { gems: [], pickups: { chest: placeholder, item: placeholder }, items: null, anims: { chest: { NU: LARGE } }, missiles: {} },
    view: { halfW: 400, halfH: 300 },
    timers: [],
    element: null,
    source: null,
    enemies: [],
  } as unknown as World;
  return world;
}

const opened = (world: World) => world.events.filter((e) => e.type === 'chest').length;

/**
 * Walks the hero toward `to` as a click does (where it is each frame: Game.ts steer follows what was clicked), stopping
 * ARRIVE short, the floor (and `each`) running each frame.
 */
function walkTo(world: World, to: { x: number; y: number }, each?: () => void) {
  const { player } = world;
  for (let i = 0; i < 1200; i++) {
    const { x, y } = to;
    const d = Math.hypot(x - player.x, y - player.y);
    if (d < ARRIVE) break;
    const step = Math.min(d, BASE_SPEED * DT);
    player.x += ((x - player.x) / d) * step;
    player.y += ((y - player.y) / d) * step;
    world.time += DT;
    each?.();
    updatePickups(world, DT);
    world.pickups = world.pickups.filter((p) => !p.dead);
  }
}

describe('a click or tap on a chest', () => {
  test('on its name, a walk to the spot clicked stops short of it: the chest stays shut', () => {
    const world = makeWorld();
    const chest = spawnPickup(world, 'chest', 200, 0, 0);
    const label = chest.label!;
    walkTo(world, { x: label.x, y: label.y - label.height / 2 });
    expect(Math.hypot(world.player.x - chest.x, world.player.y - chest.y)).toBeGreaterThan(REACH);
    expect(opened(world)).toBe(0);
  });

  test('lands on the chest, by its name or its look, and walks her onto it: it opens', () => {
    const world = makeWorld();
    const chest = spawnPickup(world, 'chest', 200, 0, 0);
    const label = chest.label!;
    expect(floorItemAt(world, label.x, label.y - label.height / 2)).toBe(chest);
    // The lid, a little over its feet.
    expect(floorItemAt(world, chest.x, chest.y - 25)).toBe(chest);
    expect(floorItemAt(world, chest.x + 80, chest.y)).toBeNull();
    world.reaching = floorItemAt(world, label.x, label.y - 1);
    walkTo(world, chest);
    expect(opened(world)).toBe(1);
    expect(world.reaching).toBeNull();
  });
});

describe('scenery laid over what lies on the floor', () => {
  const CELL = 160;
  // Acts IV-V's crags, bone pillars and spires (scenery.json): a lone one wider than her reach. Act I's boulders are 90.
  const BLOCK = 40;
  const prop = { frames: [Texture.WHITE], anchorX: 0.5, anchorY: 1, width: 40, height: 30, fps: 0, glow: null, light: null };
  const ROCKS = { seed: 11, density: 1, kinds: [{ name: 'rock', block: BLOCK, flat: false, cluster: null, props: [prop] }], cumulative: [1], plan: null, rooms: [], textures: [] };
  const BARE = { ...ROCKS, kinds: [], cumulative: [] };

  type Inner = {
    layout(world: World, swap: boolean): void;
    collide(world: World, dt: number): void;
    placements(set: unknown, cx: number, cy: number): { x: number; y: number }[];
    cells: Map<number, { placed: { x: number; y: number }[] }>;
    next: unknown;
  };

  /** Scenery of one rock in every cell (density 1), or of `set`, laid around the hero as the game lays it. */
  function rocky(world: World, set: unknown = ROCKS) {
    const scenery = new Scenery(null);
    Object.assign(scenery as unknown as Record<string, unknown>, { world, set });
    // As Game.ts gives it.
    world.clearOfProps = (x, y, room, reach) => (reach ? scenery.reachableSpot(x, y, reach, Math.max(room ?? 0, reach.radius)) : scenery.openSpot(x, y, room));
    const inner = scenery as unknown as Inner;
    // Scenery.update's layout and collide, then the floor moved clear of what was laid (Game.ts update).
    const step = () => {
      inner.layout(world, false);
      inner.collide(world, DT);
      resettleFloor(world, scenery.takeLaidBlocks());
    };
    return { scenery, inner, step };
  }

  test('a chest that fell past the laid scenery, onto a rock laid as she comes: moved clear, and she opens it', () => {
    const world = makeWorld();
    const { inner, step } = rocky(world);
    step();
    // A rock well past the laid window, to the right of her (its cell isn't laid yet): where the game will lay it.
    const laidRight = Math.max(...[...inner.cells.values()].flatMap((c) => c.placed.map((p) => p.x)));
    const cx = Math.ceil((laidRight + 4 * CELL) / CELL);
    const [rock] = inner.placements(ROCKS, cx, 0);
    expect(rock.x).toBeGreaterThan(laidRight);
    // It falls there: nothing laid there yet, so it stays on the rock's middle.
    const chest = spawnPickup(world, 'chest', rock.x + 3, rock.y, 0);
    expect({ x: chest.x, y: chest.y }).toEqual({ x: rock.x + 3, y: rock.y });
    walkTo(world, chest, step);
    expect(Math.hypot(chest.x - rock.x, (chest.y - rock.y) * 2)).toBeGreaterThanOrEqual(BLOCK + 12 - 1e-9);
    expect(opened(world)).toBe(1);
  });

  test("the next area's rock blended in over a chest: moved clear, and she opens it", () => {
    const world = makeWorld();
    const { scenery, inner, step } = rocky(world, BARE);
    step();
    const [rock] = inner.placements(ROCKS, 3, 0);
    const chest = spawnPickup(world, 'chest', rock.x, rock.y, 0);
    expect({ x: chest.x, y: chest.y }).toEqual({ x: rock.x, y: rock.y });
    // The next area's ground everywhere (its border closed all the way in): every cell trades its pieces for its.
    inner.next = { name: 'rocks', set: ROCKS, border: { x: 0, y: 0, halfW: 0, halfH: 0, radius: -10_000 } };
    inner.layout(world, true);
    resettleFloor(world, scenery.takeLaidBlocks());
    expect(Math.hypot(chest.x - rock.x, (chest.y - rock.y) * 2)).toBeGreaterThanOrEqual(BLOCK + 12 - 1e-9);
    walkTo(world, chest, () => {
      inner.layout(world, true);
      inner.collide(world, DT);
      resettleFloor(world, scenery.takeLaidBlocks());
    });
    expect(opened(world)).toBe(1);
  });

  test('gear that fell onto a rock laid as she comes: moved clear, and she walks over it and has it (HOR-1238: the portal no longer carries it along)', () => {
    const world = makeWorld();
    const { inner, step } = rocky(world);
    step();
    const laidRight = Math.max(...[...inner.cells.values()].flatMap((c) => c.placed.map((p) => p.x)));
    const cx = Math.ceil((laidRight + 4 * CELL) / CELL);
    const [rock] = inner.placements(ROCKS, cx, 0);
    const armor = { id: 'grim', base: 'Sharktooth Armor', type: 'armor', rarity: 'rare', name: 'Grim Jack', level: 30, mods: [] } as unknown as Item;
    layItem(world, armor, rock.x + 3, rock.y);
    const [p] = world.pickups;
    expect({ x: p.x, y: p.y }).toEqual({ x: rock.x + 3, y: rock.y });
    walkTo(world, p, step);
    expect(Math.hypot(p.x - rock.x, (p.y - rock.y) * 2)).toBeGreaterThanOrEqual(BLOCK + 12 - 1e-9);
    expect((world as unknown as { carried: Item[] }).carried).toEqual([armor]);
  });

  test('a chest clear of every prop stays where it fell', () => {
    const world = makeWorld();
    const { step } = rocky(world);
    step();
    const chest = spawnPickup(world, 'chest', 40, 40, 0);
    const at = { x: chest.x, y: chest.y };
    step();
    expect({ x: chest.x, y: chest.y }).toEqual(at);
  });
});
