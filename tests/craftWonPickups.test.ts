// Tools of the Trade's run ends as The Smith falls (HOR-8759): Game.ts craftWon ends its log there, and the world plays on
// under his portals as no run's. What the hero took meanwhile came with the run's end though no replay saw it: two magic
// drops still in the air as he fell, walked onto after, and the beta's replay refused a player's honest craft (28 Nov,
// "item ... was never made as claimed"), so Charsi never gave the item. Once the craft is won nothing more is taken.
import { Container, Sprite, Texture } from 'pixi.js';
import { existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { castWorld, dummy, slain } from './castWorld.ts';
import { drawFrom } from './random.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { damageEnemy } from '../src/game/combat.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { Item } from '../src/game/items.ts';
import { floorItemAt, layItem, pullEndPile, takeEndGear, updatePickups } from '../src/game/pickups.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Enemy, World } from '../src/game/types.ts';

// A floor label draws its text on a canvas, which Node hasn't got: a plain sprite stands in.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
  itemLabel: () => new Sprite(Texture.WHITE),
}));
beforeEach(() => void vi.stubGlobal('document', { getElementById: () => null }));

function makeWorld(won: boolean, room = Infinity) {
  const carried: Item[] = [];
  const sold: Item[] = [];
  const world = {
    difficulty: 'hell',
    time: 0,
    act: 0,
    player: newPlayer('barbarian', {} as HeroView),
    corpses: [],
    pickups: [],
    events: [],
    carry: (item: Item) => (carried.length < room ? (carried.push(item), true) : false),
    sell: (item: Item) => void sold.push(item),
    reaching: null,
    layer: new Container(),
    art: { gems: [], pickups: { chest: Texture.WHITE, item: Texture.WHITE }, items: null, anims: {}, missiles: {} },
    view: { halfW: 400, halfH: 300 },
    timers: [],
    element: null,
    source: null,
    enemies: [],
    craft: { won },
  } as unknown as World;
  return { world, carried, sold };
}

const drop = (id: string): Item => ({ id, base: 'Hand Axe', rarity: 'magic', name: 'Hand Axe', level: 80, stats: [] }) as unknown as Item;

describe('Tools of the Trade once The Smith has fallen (HOR-8759)', () => {
  test('gear lying under the hero is taken while the craft plays', () => {
    const { world, carried } = makeWorld(false);
    layItem(world, drop('aaaaaaaaaaaaaaaa'), world.player.x, world.player.y, false);
    for (let i = 0; i < 10; i++) updatePickups(world, 1 / 30);
    expect(carried.map((i) => i.id)).toEqual(['aaaaaaaaaaaaaaaa']);
  });

  test('and never once it is won: it lies where it fell', () => {
    const { world, carried } = makeWorld(true);
    layItem(world, drop('bbbbbbbbbbbbbbbb'), world.player.x, world.player.y, false);
    world.reaching = world.pickups[0];
    for (let i = 0; i < 10; i++) updatePickups(world, 1 / 30);
    expect(carried).toEqual([]);
    expect(world.pickups.filter((p) => !p.dead)).toHaveLength(1);
  });

  // HOR-8857 (and HOR-8814, HOR-8816, HOR-8838): loot under a press wins it over a portal (HOR-8738), so a drop lying by
  // the blue portal took every click on it once nothing could be picked up any more: the hero walked to it and stood,
  // and the portal never went through. Barbarians' Find Item and Find Potion scatter drops where The Smith fell.
  test('nor does loot lying there take a press: it goes to the portal under it', () => {
    for (const won of [false, true]) {
      const { world } = makeWorld(won);
      layItem(world, drop(won ? 'dddddddddddddddd' : 'cccccccccccccccc'), 300, 200, false);
      for (let i = 0; i < 60; i++) updatePickups(world, 1 / 30);
      const p = world.pickups[0];
      expect(floorItemAt(world, p.x, p.y, false), `won ${won}`).toBe(won ? null : p);
    }
  });
});

// HOR-8942 (a player, a Barbarian with Find Item, 1 Dec): the run ends as The Smith falls and nothing is picked up after, yet
// the end's pile of gear still flies to the hero and Find Item scatters gear all run. The gear on the floor is taken into
// the bag at the fall itself, as the essences are (takeEndLoot): in the run's own tick, before its log ends, so a replay
// takes the same.
describe('the gear on the floor as The Smith falls (HOR-8942)', () => {
  const ids = (items: Item[]) => items.map((i) => i.id);

  test('is taken into the bag wherever it lies, and nothing is picked up after', () => {
    const { world, carried } = makeWorld(true);
    layItem(world, drop('eeeeeeeeeeeeeeee'), world.player.x + 900, world.player.y - 700, false);
    layItem(world, drop('ffffffffffffffff'), world.player.x - 400, world.player.y + 300, false);
    takeEndGear(world);
    expect(ids(carried).sort()).toEqual(['eeeeeeeeeeeeeeee', 'ffffffffffffffff']);
    expect(world.pickups.filter((p) => !p.dead)).toHaveLength(0);
    layItem(world, drop('gggggggggggggggg'), world.player.x, world.player.y, false);
    for (let i = 0; i < 10; i++) updatePickups(world, 1 / 30);
    expect(ids(carried)).toHaveLength(2);
  });

  test('is taken while it is still in the air', () => {
    const { world, carried } = makeWorld(true);
    layItem(world, drop('hhhhhhhhhhhhhhhh'), world.player.x + 50, world.player.y, false);
    world.pickups[0].flippy = { anim: null, frame: 0 } as unknown as never;
    takeEndGear(world);
    expect(ids(carried)).toEqual(['hhhhhhhhhhhhhhhh']);
  });

  test('leaves what the hero dropped and what the filter hides, sells what it sells', () => {
    const { world, carried, sold } = makeWorld(true);
    layItem(world, drop('iiiiiiiiiiiiiiii'), world.player.x + 30, world.player.y, true);
    layItem(world, drop('jjjjjjjjjjjjjjjj'), world.player.x + 60, world.player.y, false);
    layItem(world, drop('kkkkkkkkkkkkkkkk'), world.player.x + 90, world.player.y, false);
    layItem(world, drop('llllllllllllllll'), world.player.x + 120, world.player.y, false);
    world.pickups[1].loot = 'hide';
    world.pickups[2].loot = 'sell';
    takeEndGear(world);
    expect(carried.map((i) => i.id)).toEqual(['llllllllllllllll']);
    expect(sold.map((i) => i.id)).toEqual(['kkkkkkkkkkkkkkkk']);
    expect(world.pickups.filter((p) => !p.dead).map((p) => p.item?.id)).toEqual(['iiiiiiiiiiiiiiii', 'jjjjjjjjjjjjjjjj']);
  });

  test('with the bag full, what does not fit stays where it lies', () => {
    const { world, carried } = makeWorld(true, 2);
    for (const id of ['m1', 'm2', 'm3'].map((s) => s.padEnd(16, '0'))) layItem(world, drop(id), world.player.x + 40, world.player.y, false);
    takeEndGear(world);
    expect(carried).toHaveLength(2);
    expect(world.pickups.filter((p) => !p.dead)).toHaveLength(1);
  });

  test('and the gear left is not piled round her out of reach', () => {
    const { world } = makeWorld(true);
    layItem(world, drop('nnnnnnnnnnnnnnnn'), world.player.x + 900, world.player.y, false);
    const [p] = world.pickups;
    const { x, y } = p;
    expect(pullEndPile(world)).toBe(0);
    expect([p.x, p.y, p.flight]).toEqual([x, y, undefined]);
  });
});

// HOR-8942, the lead's decision of 2 Dec (the owner's to decide, handed to the lead): pickups stay off once The Smith has
// fallen, so the replay stays exact, and nothing drops after it either. The world plays on under his portals: monsters
// still die there (a burn, a missile on its way, her mercenary), and a Barbarian's Find Item and Find Potion and the
// kills' own loot laid gear, gold and potions she could see and never take.
describe('nothing drops once The Smith has fallen (HOR-8942)', () => {
  afterEach(() => vi.restoreAllMocks());

  /** A level-1 Barbarian with Find Item and Find Potion 5 in Tools of the Trade's run, won or not; every roll his. */
  function craftWorld(won: boolean, enemies: Enemy[]) {
    const world = castWorld('barbarian', enemies);
    Object.assign(world, { pickups: world.pickups ?? [], corpses: world.corpses ?? [], kills: 0 });
    world.art.pickups = new Proxy({}, { get: () => Texture.EMPTY }) as World['art']['pickups'];
    syncPassives(world.player, { findItem: 5, findPotion: 5 });
    world.craft = { won, smiths: [] } as unknown as World['craft'];
    world.terror = { tier: 100, level: 85, affixes: [] } as unknown as World['terror'];
    drawFrom(() => 0);
    return world;
  }
  const lying = (world: World) => world.pickups.filter((p) => !p.dead).map((p) => p.kind);

  test("a Barbarian's Find Item and Find Potion find nothing on a corpse after the fall", () => {
    const won = craftWorld(true, [Object.assign(slain(40, 0, 100), { rank: 'champion' })]);
    kitFor('barbarian')!.update!(won, 1 / 60);
    expect(lying(won)).toEqual([]);
  });

  test.skipIf(!existsSync('public/d2/itemstats.json'))('while the craft plays they find gear, gold and a potion', () => {
    const playing = craftWorld(false, [Object.assign(slain(40, 0, 100), { rank: 'champion' })]);
    kitFor('barbarian')!.update!(playing, 1 / 60);
    expect(lying(playing).sort()).toEqual(['gold', 'item', 'potion']);
  });

  test('a monster killed after the fall drops nothing: no potion, no item', () => {
    const e = Object.assign(dummy(40, 0), { rank: 'champion' }) as Enemy;
    const won = craftWorld(true, [e]);
    damageEnemy(won, e, 1e9);
    expect(e.dead).toBe(true);
    expect(won.kills).toBe(1);
    expect(lying(won)).toEqual([]);
  });

  test.skipIf(!existsSync('public/d2/itemstats.json'))('while the craft plays the same kill drops its potion and its item', () => {
    const e = Object.assign(dummy(40, 0), { rank: 'champion' }) as Enemy;
    const playing = craftWorld(false, [e]);
    damageEnemy(playing, e, 1e9);
    expect(lying(playing).sort()).toEqual(['item', 'potion']);
  });
});
