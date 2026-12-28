// Gear on the floor with a full bag, and a click on gear (HOR-998). A full bag said "Your inventory is full" once a run
// for each item, so walking back onto it said nothing and it read as gear that couldn't be picked up; and gear could
// only be walked onto, where D2 picks it up at a click on its name.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { STEP_OFF, stepOnFull } from '../src/game/dropGuard.ts';
import type { Item } from '../src/game/items.ts';
import { CHEST_REACH, floorItemAt, ITEM_REACH, layItem, spawnPickup, sweepFloor, updatePickups } from '../src/game/pickups.ts';
import { BASE_SPEED, newPlayer } from '../src/game/player.ts';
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
  itemLabel: (text: string) => {
    const label = new Sprite(Texture.WHITE);
    label.anchor.set(0.5, 1);
    label.setSize(text.length * 7, 17);
    return label;
  },
}));

const DT = 1 / 60;
// pickups.ts's walk-onto reach for gear: the hero's radius (player.ts, 12) and ITEM_REACH.
const REACH = 12 + ITEM_REACH;

function makeWorld() {
  const carried: Item[] = [];
  const bag = { room: 0 };
  const told: number[] = [];
  const placeholder = () => new Texture({ source: Texture.WHITE.source });
  const world = {
    difficulty: 'normal',
    time: 0,
    player: newPlayer('paladin', {} as HeroView),
    pickups: [],
    events: [],
    carry: (item: Item) => {
      if (carried.length >= bag.room) return false;
      carried.push(item);
      return true;
    },
    tellFull: () => (told.push(world.time), true),
    reaching: null,
    layer: new Container(),
    art: {
      gems: [],
      pickups: { potion: placeholder(), rejuvenation: placeholder(), gold: placeholder(), scroll: placeholder(), item: placeholder(), chest: placeholder() },
      items: null,
      anims: {},
      missiles: {},
    },
    view: { halfW: 400, halfH: 300 },
  } as unknown as World;
  return { world, carried, bag, told };
}

const armor = { id: 'grim', base: 'Sharktooth Armor', type: 'armor', rarity: 'rare', name: 'Grim Jack', level: 30, mods: [] } as unknown as Item;

/** Walks the hero to (x, y) at her pace, the floor running each frame. */
function walk(world: World, x: number, y: number) {
  const { player } = world;
  for (let i = 0; i < 600; i++) {
    const d = Math.hypot(x - player.x, y - player.y);
    if (d < 0.5) break;
    const step = Math.min(d, BASE_SPEED * DT);
    player.x += ((x - player.x) / d) * step;
    player.y += ((y - player.y) / d) * step;
    world.time += DT;
    updatePickups(world, DT);
    world.pickups = world.pickups.filter((p) => !p.dead);
  }
}

/** Stands still `seconds`, the floor running. */
function stand(world: World, seconds: number) {
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    updatePickups(world, DT);
    world.pickups = world.pickups.filter((p) => !p.dead);
  }
}

describe('gear is walked onto from a few yards farther than the rest of the floor (HOR-6685)', () => {
  // Past the old reach (the hero's 12 and 10) and the chest's, within the new one: two subtiles out.
  const SPOT = 40;

  test("walking up to it takes gear lying past the old reach; gold, a potion and a chest at the same spot aren't reached", () => {
    expect(SPOT).toBeGreaterThan(12 + 10);
    expect(SPOT).toBeGreaterThan(12 + CHEST_REACH);
    expect(SPOT).toBeLessThan(REACH);
    const { world, carried, bag } = makeWorld();
    bag.room = 1;
    world.player.x = -200;
    layItem(world, armor, 0, 0);
    const gold = spawnPickup(world, 'gold', 0, 2 * SPOT, 10);
    const potion = spawnPickup(world, 'potion', 0, -2 * SPOT, 1);
    // Walked up to SPOT short of the gear: out of reach a step before the new reach.
    walk(world, -REACH - 2, 0);
    expect(carried).toEqual([]);
    walk(world, -SPOT, 0);
    expect(carried).toEqual([armor]);
    // Gold and a potion SPOT from her are taken only on touch (her body and 4), pulled in first: not this frame.
    world.player.x = gold.x - SPOT;
    world.player.y = gold.y;
    updatePickups(world, 1e-6);
    expect(gold.dead).toBeFalsy();
    world.player.x = potion.x - SPOT;
    world.player.y = potion.y;
    updatePickups(world, 1e-6);
    expect(potion.dead).toBeFalsy();
    // A chest keeps its own reach: SPOT off, it stays shut.
    const chest = spawnPickup(world, 'chest', 0, 4 * SPOT, 0);
    world.player.x = chest.x - SPOT;
    world.player.y = chest.y;
    updatePickups(world, 1e-6);
    expect(chest.dead).toBeFalsy();
  });
});

describe('a full bag, gear walked onto (HOR-998)', () => {
  test('says so each time she steps onto it, once a step, not once a run', () => {
    const { world, told, carried, bag } = makeWorld();
    layItem(world, armor, 60, 0);
    walk(world, 60, 0);
    stand(world, 2);
    expect(told).toHaveLength(1);
    // Off it and back, twice: said again each time.
    walk(world, 400, 0);
    walk(world, 60, 0);
    expect(told).toHaveLength(2);
    walk(world, 60 + REACH + STEP_OFF + 2, 0);
    walk(world, 60, 0);
    expect(told).toHaveLength(3);
    // Room made: taken at once.
    bag.room = 1;
    stand(world, DT);
    expect(carried).toEqual([armor]);
    expect(world.pickups).toHaveLength(0);
  });

  test('a cooldown that holds it back only delays it: said while she stays on it', () => {
    const { world } = makeWorld();
    let open = false;
    let said = 0;
    world.tellFull = () => (open ? (said++, true) : false);
    layItem(world, armor, 30, 0);
    walk(world, 30, 0);
    expect(said).toBe(0);
    open = true;
    stand(world, DT * 2);
    expect(said).toBe(1);
  });

  test("through the act's portal, the gear she left stays behind with the act, nothing said: full bag or not (HOR-1238)", () => {
    const { world, told, carried } = makeWorld();
    layItem(world, armor, 400, 0);
    sweepFloor(world);
    expect(told).toHaveLength(0);
    expect(carried).toEqual([]);
    expect(world.pickups.every((p) => p.dead)).toBe(true);
    // With room, the same: only what she walks over is hers.
    const again = makeWorld();
    again.bag.room = 1;
    layItem(again.world, armor, 400, 0);
    sweepFloor(again.world);
    expect(again.carried).toEqual([]);
  });

  test('stepOnFull: in reach once, off by STEP_OFF clears it, a click says it again', () => {
    const p: { told?: boolean } = {};
    const tell = vi.fn(() => true);
    expect(stepOnFull(p, 0, REACH, false, tell)).toBe(true);
    expect(stepOnFull(p, 5, REACH, false, tell)).toBe(false);
    // Just outside reach, not stepped off.
    expect(stepOnFull(p, REACH + STEP_OFF / 2, REACH, false, tell)).toBe(false);
    expect(stepOnFull(p, 0, REACH, false, tell)).toBe(false);
    expect(stepOnFull(p, 0, REACH, true, tell)).toBe(true);
    stepOnFull(p, REACH + STEP_OFF + 1, REACH, false, tell);
    expect(stepOnFull(p, 0, REACH, false, tell)).toBe(true);
    expect(tell).toHaveBeenCalledTimes(3);
  });
});

describe('a click on gear on the floor (HOR-998)', () => {
  test('lands on its name or its look, and not beside them', () => {
    const { world } = makeWorld();
    layItem(world, armor, 100, 50);
    const [p] = world.pickups;
    const label = p.label!;
    expect(floorItemAt(world, label.x, label.y - label.height / 2)).toBe(p);
    expect(floorItemAt(world, label.x + label.width / 2 - 1, label.y - 1)).toBe(p);
    expect(floorItemAt(world, p.x, p.y)).toBe(p);
    expect(floorItemAt(world, p.x + 80, p.y + 40)).toBeNull();
    expect(floorItemAt(world, label.x, label.y - label.height - 20)).toBeNull();
  });

  test('a fingertip lands near gear, not only on its name (HOR-2363); a mouse keeps its 3 units', () => {
    const { world } = makeWorld();
    const ring = { ...armor, id: 'ring', rarity: 'magic', name: 'Jagged Ring' } as Item;
    layItem(world, ring, 500, 0);
    stand(world, DT);
    const [p] = world.pickups;
    const right = p.x + p.sprite.width * (1 - p.sprite.anchor.x);
    // Just past its look: a finger's slack takes it, a mouse's doesn't.
    expect(floorItemAt(world, right + 6, p.y, true)).toBe(p);
    expect(floorItemAt(world, right + 6, p.y, false)).toBeNull();
    // Off its look but within a finger's reach of where it lies, it's the nearest gear's.
    expect(floorItemAt(world, p.x + 15, p.y + 4, true)).toBe(p);
    // A tap farther off walks there, as before.
    expect(floorItemAt(world, p.x + 60, p.y, true)).toBeNull();
  });

  test('a magic item whose name is hidden is still clicked on its look', () => {
    const { world } = makeWorld();
    const ring = { ...armor, id: 'ring', rarity: 'magic', name: 'Jagged Ring' } as Item;
    layItem(world, ring, 500, 0);
    stand(world, DT);
    const [p] = world.pickups;
    expect(p.label!.visible).toBe(false);
    expect(floorItemAt(world, p.label!.x, p.label!.y - 5)).toBeNull();
    expect(floorItemAt(world, p.x, p.y)).toBe(p);
  });

  test('picks up gear she just dropped, which a walk onto it leaves', () => {
    const { world, carried, bag } = makeWorld();
    bag.room = 1;
    layItem(world, armor, 0, 0, true);
    stand(world, 0.5);
    expect(carried).toHaveLength(0);
    world.reaching = world.pickups[0];
    stand(world, DT);
    expect(carried).toEqual([armor]);
    expect(world.reaching).toBeNull();
  });

  test('with a full bag, says so at the click even while she stands on it', () => {
    const { world, told } = makeWorld();
    layItem(world, armor, 0, 0);
    stand(world, 0.5);
    expect(told).toHaveLength(1);
    world.reaching = world.pickups[0];
    stand(world, DT);
    expect(told).toHaveLength(2);
    expect(world.reaching).toBeNull();
    expect(world.pickups).toHaveLength(1);
  });
});
