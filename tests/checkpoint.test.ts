// The balance harness's act-start checkpoints (HOR-216): a run captured as an act begins, written out as JSON and read
// back, restores to the same hero, build and run, the hero's stats replayed in the order the run took them.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { kitFor, ROSTER, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import { capture, diffStats, playerStats, restore, type Checkpoint, type CheckpointHost, type RunCounters } from '../src/game/checkpoint.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals, type Item } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import type { Equipped } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, newBuild, openChest, rollChoices, syncPassives, type Build } from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

/** Game as the checkpoints see it, without Pixi: a run's world, build and counters, and travel as nextAct leaves it. */
function fakeGame(cls: ClassName) {
  const kit = kitFor(cls)!;
  let world!: World;
  let build!: Build;
  let run!: RunCounters;
  let state = 'playing';
  let gear: { equipped: Equipped; inventory: Item[] } = { equipped: {}, inventory: [] };
  const travels: number[] = [];
  const host: CheckpointHost = {
    get world() {
      return world;
    },
    get build() {
      return build;
    },
    get state() {
      return state;
    },
    cls: () => cls,
    difficulty: () => 'normal',
    run: () => run,
    setRun: (r) => (run = r),
    gear: () => gear,
    setGear: (equipped, inventory) => (gear = { equipped, inventory }),
    gearTotals: () => gearTotals(gear.equipped),
    reset() {
      build = newBuild(kit);
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act: 0, actStart: 0, player, events: [{ type: 'act', index: 0 }], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
      run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
      state = 'playing';
    },
    hold: () => void (state = 'loading'),
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async (_to, into) => {
      // Director.nextAct: the next act (or the saved run's own), starting now.
      world.act = into ?? world.act + 1;
      world.actStart = world.time;
      travels.push(world.act);
      state = 'playing';
    },
    stopTicker: () => {},
    onActStart: () => {},
  };
  host.reset();
  return { host, travels };
}

/** What Game.gainXp does with a level gained. */
function gainLevel(host: CheckpointHost) {
  const { player } = host.world;
  const run = host.run();
  run.level++;
  host.build.level = player.level = run.level;
  (host.build.history ??= []).push('level');
  gainLevelLife(player);
  gearLevelUp(player, host.gearTotals(), run.level - 1);
  // As the run's next frame does (Game.update): Increased Stamina's share of the life gained (HOR-386).
  syncPassives(player, host.build.passives);
}

/** A run of `cls` to `levels`: each level's card picked at random, a chest now and then, into Act IV. */
function playTo(cls: ClassName, levels: number) {
  const game = fakeGame(cls);
  const { host } = game;
  // The run's first card at once, as Game offers it (HOR-420): its first tree's skill.
  applyChoice(host.build, host.world, rollChoices(host.build, 3, 'first')[0]);
  for (let i = 0; i < levels; i++) {
    gainLevel(host);
    const choices = rollChoices(host.build);
    applyChoice(host.build, host.world, choices[Math.floor(simRandom() * choices.length)]);
    if (i % 5 === 4) openChest(host.build, host.world, i % 10 === 9);
  }
  const { world, build } = host;
  build.rerolls = 1;
  build.banished.add('passive:telekinesis');
  host.setRun({ ...host.run(), xp: 12345, pendingLevelUps: 2, pendingChests: [true], buildFullAt: 900 });
  world.time = world.actStart = 1500;
  world.act = 3;
  world.kills = 4321;
  world.gold = 777;
  world.player.life = world.player.maxLife * 0.4;
  world.player.revives = 1;
  world.belt!.columns[0].push('potion', 'rejuvenation');
  // What the class's upkeep keeps up on the hero frame by frame, as the run's frames have it (the Barbarian's Strength).
  host.build.kit.setUp?.(world);
  return game;
}

describe('checkpoints', () => {
  test('a run restores to the same hero, build and run, act by act, for every class', async () => {
    for (const { id: cls } of ROSTER) {
      seedRandom(7);
      const { host: was } = playTo(cls, 30);
      // Through JSON, as it's written to disk and read back.
      const cp: Checkpoint = JSON.parse(JSON.stringify(capture(was)));
      expect(cp).toMatchObject({ cls, act: 4, time: 1500 });
      expect(cp.build.history.filter((s) => s === 'level')).toHaveLength(30);

      const { host: now, travels } = fakeGame(cls);
      const result = await restore(now, cp);
      expect(result.diff, cls).toEqual([]);
      expect(travels).toEqual([3]);
      const { world, build } = now;
      expect(world.act).toBe(3);
      expect(world.actStart).toBe(1500);
      expect(world.events).toEqual([]);
      expect(playerStats(world.player)).toEqual(playerStats(was.world.player));
      expect(strikeStats(world.player)).toEqual(strikeStats(was.world.player));
      expect(world.player.life / world.player.maxLife).toBeCloseTo(0.4);
      expect(world.player.revives).toBe(1);
      expect({ kills: world.kills, gold: world.gold, belt: world.belt }).toEqual({ kills: 4321, gold: 777, belt: was.world.belt });
      expect(now.run()).toEqual(was.run());
      expect({ ...build, banished: [...build.banished] }).toEqual({ ...was.build, banished: [...was.build.banished] });
      // Evolved skills come back as what they became.
      for (const s of build.skills) expect(SKILLS[s.id]).toBeTruthy();
    }
  });

  test('stats are replayed in the order the run took them, not added up', async () => {
    // The Barbarian's Increased Stamina is a share of his life as it is (HOR-386): the levels and Vitality that came
    // later count in it, replayed as they came.
    seedRandom(3);
    const { host: was } = playTo('barbarian', 10);
    for (let i = 0; i < 5; i++) applyChoice(was.build, was.world, { type: 'passive', id: 'increasedStamina' as never, level: i + 1 });
    for (let i = 0; i < 10; i++) gainLevel(was);
    was.build.kit.setUp?.(was.world);
    const cp: Checkpoint = JSON.parse(JSON.stringify(capture(was)));
    const { host: now } = fakeGame('barbarian');
    expect((await restore(now, cp)).diff).toEqual([]);
    expect(now.world.player.maxLife).toBe(was.world.player.maxLife);
  });

  test("restore says what came out different, and refuses another class's or difficulty's", async () => {
    seedRandom(5);
    const { host: was } = playTo('paladin', 12);
    // A buff up at the time (Holy Shield's damage reduction) isn't the build's: the replay comes out without it.
    was.world.player.damageTaken *= 0.8;
    const cp: Checkpoint = JSON.parse(JSON.stringify(capture(was)));
    const { host: now } = fakeGame('paladin');
    const { diff } = await restore(now, cp);
    expect(diff).toHaveLength(1);
    expect(diff[0]).toMatch(/^damageTaken: /);
    await expect(restore(fakeGame('sorceress').host, cp)).rejects.toThrow(/paladin/);
    await expect(restore(now, { ...cp, difficulty: 'hell' })).rejects.toThrow(/hell/);
    await expect(restore(now, { ...cp, act: 1 })).rejects.toThrow(/act 1/);
  });

  test('diffStats', () => {
    expect(diffStats({ a: 1, b: { x: 2 }, c: '<fn>' }, { a: 1 + 1e-9, b: { x: 2 }, c: '<fn>' })).toEqual([]);
    expect(diffStats({ a: 1, b: { x: 2 } }, { a: 1.5, b: { x: 3 }, c: '<fn>' })).toEqual(['a: 1 → 1.5', 'b.x: 2 → 3', 'c: undefined → "<fn>"']);
    // A record missing on one side is all zeros there.
    expect(diffStats({}, { resist: { fire: 0 } })).toEqual([]);
  });
});
