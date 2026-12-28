// HOR-8746: The Siege's golden boon chest (a player's idea, the owner's yes, 28 Nov). Now and then an elite's chest in The
// Siege is D2's sparkly chest instead, with gold sparks; walked onto, it deals one boon card, taken or left for free. Its
// card is one pick more than the run's levels, and a saved run's boons still hold to what its picks and finds can have
// made (boonsFit). Leaving goes through the boon screen's logged skip, so a replay leaves it too.
import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { castWorld } from './castWorld.ts';
import type { LevelUpActions } from '../src/game/hud.ts';
import { BOON_CHEST, BOON_CHEST_CHANCE, isBoonChest, spawnPickup, sweepFloor, updatePickups } from '../src/game/pickups.ts';
import { gatherFloor } from '../src/game/ending.ts';
import { pickupMark } from '../src/game/automap.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { SimRandom } from '../src/game/simRandom.ts';
import { boonChestFound, boonKills, boonsFit, leaveChestBoon, newBoons, pickBoon, readBoons, type BoonCard } from '../src/game/siege/boons.ts';
import { offerRunLevel, type BoonHost } from '../src/game/siege/boonsRun.ts';
import type { ChoiceView } from '../src/game/upgrades.ts';
import type { World } from '../src/game/types.ts';

// A floor label draws its text on a canvas, which Node hasn't got: a sprite named by its text stands in for it.
vi.mock('../src/game/worldText.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/game/worldText.ts')>()),
  worldLabel: (text: string) => Object.assign(new Sprite(Texture.WHITE), { label: text }),
}));

const seeded = (seed: number) => {
  const r = new SimRandom(seed);
  return () => r.next();
};

function floorWorld() {
  return {
    difficulty: 'normal',
    time: 0,
    act: 1,
    player: newPlayer('sorceress', {} as HeroView),
    corpses: [],
    pickups: [],
    flashes: [],
    events: [],
    gold: 0,
    gemCount: 0,
    layer: new Container(),
    art: { gems: [], pickups: { chest: new Texture({ source: Texture.WHITE.source }) }, items: null, anims: {}, missiles: {} },
    view: { halfW: 400, halfH: 300 },
  } as unknown as World;
}

function screen() {
  const boons = newBoons('amazon');
  const shown: { views: ChoiceView[]; counts: { rerolls: number; skips: number; banishes: number }; actions: LevelUpActions }[] = [];
  let wore = 0;
  let closed = 0;
  const host: BoonHost = {
    player: castWorld('amazon').player,
    kit: {} as never,
    showCards: (views, counts, actions) => void shown.push({ views, counts, actions }),
    wear: () => void wore++,
    closed: () => void closed++,
  };
  return { boons, host, shown, counts: () => ({ wore, closed }) };
}

describe("the chest's card: one boon, taken or left for free", () => {
  test('a chest found owes one card, dealt before a run level\'s hand, with no Reroll or Banish', () => {
    const s = screen();
    boonKills(s.boons, 400);
    boonChestFound(s.boons);
    expect(s.boons).toMatchObject({ found: 1, chestOwed: 1, owed: 1 });
    expect(offerRunLevel(s.boons, s.host, seeded(1))).toBe(true);
    expect(s.shown[0].views).toHaveLength(1);
    expect(s.shown[0].counts).toMatchObject({ rerolls: 0, banishes: 0 });
    expect(s.shown[0].actions.done).toBeTypeOf('function');
  });

  test('taken, the boon is held and worn, and the run level still owes its hand', () => {
    const s = screen();
    boonKills(s.boons, 400);
    boonChestFound(s.boons);
    offerRunLevel(s.boons, s.host, seeded(2));
    s.shown[0].actions.pick(0);
    expect(s.boons).toMatchObject({ chestOwed: 0, owed: 1 });
    expect(s.boons.picks).toHaveLength(1);
    expect(s.counts()).toEqual({ wore: 1, closed: 1 });
    expect(boonsFit(s.boons)).toBe(true);
    // The next is the run level's three.
    offerRunLevel(s.boons, s.host, seeded(3));
    expect(s.shown[1].views).toHaveLength(3);
  });

  test('left, nothing is held and no Skip is spent; Done and the logged skip do the same', () => {
    for (const press of ['done', 'skip'] as const) {
      const s = screen();
      boonChestFound(s.boons);
      const skips = s.boons.skips;
      offerRunLevel(s.boons, s.host, seeded(4));
      s.shown[0].actions[press]!();
      expect(s.boons).toMatchObject({ chestOwed: 0, skips, picks: [] });
      expect(s.counts()).toEqual({ wore: 0, closed: 1 });
    }
  });

  test('a run with no chest saves its boons as before: no new fields', () => {
    const boons = newBoons('paladin');
    boonKills(boons, 900);
    expect(Object.keys(boons)).not.toContain('found');
    expect(Object.keys(boons)).not.toContain('chestOwed');
  });
});

describe("a saved run's boons with chests still hold to what they can have made", () => {
  const card: BoonCard = { boon: { kind: 'damage', element: 'fire' }, rarity: 'normal', value: 10 };

  test("a chest's pick is one more than the run levels allow, and no more", () => {
    const boons = newBoons('sorceress');
    boonKills(boons, 400);
    pickBoon(boons, card);
    expect(boonsFit(boons)).toBe(true);
    pickBoon(boons, card, true);
    expect(boonsFit(boons)).toBe(false);
    boons.found = 1;
    expect(boonsFit(boons)).toBe(true);
    expect(readBoons(JSON.parse(JSON.stringify(boons)))).not.toBeNull();
  });

  test('no more chests than the run levels and one; no card owed past the chests found', () => {
    const boons = newBoons('sorceress');
    boonKills(boons, 400);
    boons.found = 2;
    expect(boonsFit(boons)).toBe(true);
    boons.found = 3;
    expect(boonsFit(boons)).toBe(false);
    boons.found = 1;
    boons.chestOwed = 2;
    expect(boonsFit(boons)).toBe(false);
    leaveChestBoon(boons);
    expect(boonsFit(boons)).toBe(true);
  });

  test('a forged count is refused', () => {
    const boons = { ...newBoons('sorceress'), found: -1 };
    expect(readBoons(boons)).toBeNull();
    expect(readBoons({ ...newBoons('sorceress'), chestOwed: 0.5 })).toBeNull();
  });
});

describe('the golden chest on the floor', () => {
  test("walked onto, it deals a boon card: no chest's level-ups, gold or item", () => {
    const world = floorWorld();
    const chest = spawnPickup(world, 'chest', 0, 0, BOON_CHEST);
    expect(isBoonChest(chest)).toBe(true);
    updatePickups(world, 1 / 60);
    expect(chest.dead).toBe(true);
    expect(world.events).toEqual([{ type: 'boonChest' }]);
  });

  test('it sparks gold while it lies there; a plain chest does not', () => {
    const world = floorWorld();
    spawnPickup(world, 'chest', 300, 0, BOON_CHEST);
    const before = world.layer.children.length;
    for (let i = 0; i < 30; i++) updatePickups(world, 1 / 30);
    const sparks = world.layer.children.length - before;
    expect(sparks).toBeGreaterThan(2);
    const plain = floorWorld();
    spawnPickup(plain, 'chest', 300, 0, 0);
    const plainBefore = plain.layer.children.length;
    for (let i = 0; i < 30; i++) updatePickups(plain, 1 / 30);
    expect(plain.layer.children.length).toBe(plainBefore);
  });

  test("an act's end carries it as a card owed, never as an act boss's chest; Baal's gather leaves it", () => {
    const world = floorWorld();
    spawnPickup(world, 'chest', 300, 0, BOON_CHEST);
    spawnPickup(world, 'chest', 320, 0, 1);
    const gathered = gatherFloor(world.pickups);
    expect(gathered.chests).toEqual([true]);
    const swept = sweepFloor(world);
    expect(swept).toMatchObject({ chests: [true], boonChests: 1 });
  });

  test('the automap marks it in gold', () => {
    const world = floorWorld();
    expect(pickupMark(spawnPickup(world, 'chest', 300, 0, BOON_CHEST))).toBe('boonChest');
    expect(pickupMark(spawnPickup(world, 'chest', 300, 0, 0))).toBe('chest');
  });

  test('about one a run: some 15-25 elite chests in 20 minutes', () => {
    expect(BOON_CHEST_CHANCE * 15).toBeGreaterThan(0.8);
    expect(BOON_CHEST_CHANCE * 25).toBeLessThan(1.6);
  });
});
