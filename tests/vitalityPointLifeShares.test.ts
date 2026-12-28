// HOR-6244: a Barbarian placed 5 Vitality on the character screen and saw +40 life; closed and reopened, it read +78.
// The screen is paused, and what his Battle Orders and his gear's Increase Maximum Life lend is a share of his own life
// taken again only on the game's next frame (life.ts lendLife), so the screen showed the point's own life without their
// share of it. As in D2, his maximum now reads what the point gives the moment it's placed.
import { beforeAll, describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld } from './castWorld.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { keepLifeShares, updateGearSkills } from '../src/game/gearSkills.ts';
import { keepGearLife, lifePerVitality } from '../src/game/life.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';
import type { World } from '../src/game/types.ts';

type Bare = Record<string, unknown> & { spendStatPoints(attribute: 'vitality', count: number): void };
let GameProto: object;
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  (globalThis as Record<string, unknown>).document ??= { hidden: false };
  GameProto = (await import('../src/game/Game.ts')).Game.prototype;
});

/**
 * A Barbarian in a run with Battle Orders on him, `points` stat points to place, `lifePercent` from his gear, and in a
 * Terror tier run with `terror`.
 */
function barbarian(points: number, lifePercent = 0, terror = false) {
  const player = newPlayer('barbarian', {} as HeroView);
  // As applyGear lends it as the gear goes on (items.ts).
  if (lifePercent) {
    player.lifePercent = lifePercent;
    keepGearLife(player);
  }
  const world = castWorld('barbarian', [], player);
  if (terror) Object.assign(world, { terror: { tier: 1 } });
  castOnce(world, build({ shout: 1, battleOrders: 1 }), 'battleOrders', 0.5);
  return { game: gameOn(world, points), world };
}

/** A Game in a run of `world`, with `points` stat points to place on its paused character screen. */
function gameOn(world: World, points: number) {
  const game = Object.create(GameProto) as Bare;
  Object.assign(game, {
    world,
    camp: null,
    state: 'playing',
    build: { attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, unspent: points, passives: {}, skills: [], trees: [0, 0, 0] },
    runSaver: { pointsPlaced() {} },
    gearOn: {},
    charmsOn: [],
    save: {},
    // As Game keeps it (keepVitality): read on the run's first frame.
    vitalityShown: { player: null, gear: null, charms: null, level: 0, points: -1, terror: false },
  });
  return game;
}

/** One frame of the run, nothing cast: what his upkeep and his gear's (updateGearSkills) keep up is taken again. */
const aFrame = (world: World) => castFor(world, build({}), 1 / 60, () => void updateGearSkills(world, 1 / 60));

describe('a Vitality point placed on the paused character screen (HOR-6244)', () => {
  test('raises his maximum life by all it gives at once, Battle Orders’ share of it too', () => {
    const { game, world } = barbarian(5);
    const lent = world.player.maxLife;
    expect(lent).toBeGreaterThan(newPlayer('barbarian', {} as HeroView).maxLife); // Battle Orders is on him
    game.spendStatPoints('vitality', 5);
    const shown = world.player.maxLife;
    aFrame(world);
    expect(shown).toBeGreaterThan(lent + 5 * lifePerVitality('barbarian'));
    expect(shown).toBe(world.player.maxLife);
  });

  test("and his gear's Increase Maximum Life's share", () => {
    const { game, world } = barbarian(5, 20);
    aFrame(world);
    const lent = world.player.maxLife;
    game.spendStatPoints('vitality', 5);
    const shown = world.player.maxLife;
    aFrame(world);
    // His own 40, Battle Orders' share of it, and the gear's 20% of it.
    expect(shown).toBeGreaterThan(lent + 5 * lifePerVitality('barbarian') * 1.2);
    expect(shown).toBe(world.player.maxLife);
  });

  test("and in a Terror tier run, Terror's Vitality's life", () => {
    const { game, world } = barbarian(5, 0, true);
    (game as unknown as { keepVitality(w: World): void }).keepVitality(world);
    const lent = world.player.maxLife;
    game.spendStatPoints('vitality', 5);
    const shown = world.player.maxLife;
    (game as unknown as { keepVitality(w: World): void }).keepVitality(world);
    aFrame(world);
    expect(shown).toBeGreaterThan(lent + 2 * 5 * lifePerVitality('barbarian'));
    expect(shown).toBe(world.player.maxLife);
  });
});

describe("a Druid's (HOR-6244, the review's)", () => {
  test("a Vitality point raises his maximum life by all it gives at once, his werewolf form's share of it too", () => {
    const world = castWorld('druid', []);
    const wolf = build({ wearwolf: 1 });
    castFor(world, wolf, 0.1);
    const lent = world.player.maxLife;
    expect(lent).toBeGreaterThan(newPlayer('druid', {} as HeroView).maxLife); // the form's life is on him
    gameOn(world, 5).spendStatPoints('vitality', 5);
    const shown = world.player.maxLife;
    castFor(world, wolf, 1 / 60);
    expect(shown).toBeGreaterThan(lent + 5 * lifePerVitality('druid'));
    expect(shown).toBe(world.player.maxLife);
  });

  test('where his upkeep never runs (the camp), taking his life shares again adds nothing else: Fire Claws stays off his blow', () => {
    const world = castWorld('druid', []);
    const { player } = world;
    syncPassives(player, { fireClaws: 5 });
    // As the camp stands him: his field made (setUp), his upkeep never run, no form held.
    kitFor('druid')!.setUp!(world);
    const before = { maxLife: player.maxLife, weaponDamage: player.weaponDamage, fireClaws: player.fireClaws };
    keepLifeShares(world);
    expect({ maxLife: player.maxLife, weaponDamage: player.weaponDamage, fireClaws: player.fireClaws }).toEqual(before);
  });
});
