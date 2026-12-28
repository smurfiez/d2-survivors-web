// HOR-2583: the damage meter counts every point of life a monster loses to the hero's side, by what dealt it: a skill
// and what it leaves flying or burning, poison by what laid it, a summon by its group (named by the skill that raised
// it), gear's procs by their skill apart from her own, and the mercenary as himself.
import { drawFrom } from './random.ts';
import { describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { damageEnemy } from '../src/game/combat.ts';
import { meterLines, meterOf, newMeter, METER_WINDOW, type DamageMeter } from '../src/game/damageMeter.ts';
import { nameLine, namedLines } from '../src/game/damageLines.ts';
import { rollProcs } from '../src/game/gearHooks.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { schedule, runTimers } from '../src/game/effects.ts';
import { actAs } from '../src/game/merc.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { World } from '../src/game/types.ts';

const dealt = (world: World, key: string) => world.meter?.sources.get(key)?.damage ?? 0;
const total = (m: DamageMeter | undefined) => (m?.list ?? []).reduce((sum, s) => sum + s.damage, 0);
const taken = (e: Dummy) => e.hits.reduce((sum, h) => sum + h, 0);

describe('what a hit is put down to', () => {
  test("a skill's hits are its own, every point of life they took", () => {
    const target = dummy(120, 0);
    const world = castWorld('sorceress', [target]);
    expect(castOnce(world, build({ fireBolt: 5 }), 'fireBolt')).toBe(true);
    expect(taken(target)).toBeGreaterThan(0);
    expect(dealt(world, 'fireBolt')).toBeCloseTo(taken(target), 6);
    expect(total(world.meter)).toBeCloseTo(taken(target), 6);
  });

  test('poison is what laid it: Poison Nova\'s ticks are Poison Nova\'s, the Amazon\'s clouds the javelin\'s', () => {
    const target = dummy(80, 0);
    const world = castWorld('necromancer', [target]);
    castOnce(world, build({ poisonNova: 5 }), 'poisonNova', 6);
    expect(taken(target)).toBeGreaterThan(0);
    expect(dealt(world, 'poisonNova')).toBeCloseTo(taken(target), 6);

    const struck = dummy(140, 0);
    const amazon = castWorld('amazon', [struck]);
    castOnce(amazon, build({ poisonJavelin: 5 }), 'poisonJavelin', 6);
    expect(taken(struck)).toBeGreaterThan(0);
    // Its clouds tick in her upkeep (classes/amazon.ts poisonClouds), and were "amazon upkeep"'s before HOR-2583.
    expect(dealt(amazon, 'amazon upkeep')).toBe(0);
    expect(dealt(amazon, 'poisonJavelin')).toBeCloseTo(taken(struck), 6);
  });

  test("a summon's hits are its group's, a golem's its own kind's (HOR-8543), named by the skill that raised it", () => {
    const target = dummy(60, 0);
    const world = castWorld('necromancer', [target]);
    castFor(world, build({ bloodGolem: 5 }), 6);
    expect(taken(target)).toBeGreaterThan(0);
    expect(dealt(world, 'bloodGolem')).toBeCloseTo(taken(target), 6);
    expect(nameLine('bloodGolem')).toEqual({ name: 'Blood Golem', color: 'white' });
    // A line counted under the golems' group before HOR-8543 still reads by the first golem the build holds.
    const holds = (id: string) => id === 'bloodGolem';
    expect(nameLine('golem', holds)).toEqual({ name: 'Blood Golem', color: 'white' });
    expect(nameLine('golem').name).toBe('Clay Golem');
  });

  test("a gear proc is its skill's, in a magic item's blue, apart from the hero's own cast of it", () => {
    const target = dummy(40, 0);
    const world = castWorld('paladin', [target]);
    world.player.gearSkills = { 'proc:hit:frostNova:12': 100 };
    rollProcs(world, 'hit');
    castFor(world, build({}), 2, (w) => void updateGearSkills(w, 1 / 60));
    expect(dealt(world, 'gear frostNova')).toBeGreaterThan(0);
    expect(dealt(world, 'gear frostNova')).toBeCloseTo(taken(target), 6);
    expect(nameLine('gear frostNova')).toEqual({ name: 'Frost Nova (item)', color: 'blue' });
    expect(nameLine('frostNova')).toEqual({ name: 'Frost Nova', color: 'white' });
  });

  test('the mercenary: what he deals as he acts, and what he left flying when it lands, whatever its source', () => {
    const target = dummy(40, 0);
    const world = castWorld('sorceress', [target]);
    const merc = newPlayer('barbarian', {} as HeroView);
    world.merc = { player: merc, standing: true };
    actAs(world, merc, () => {
      world.source = null;
      damageEnemy(world, target, 30);
      schedule(world, 0.1, () => damageEnemy(world, target, 20));
    });
    world.source = 'fireBolt';
    damageEnemy(world, target, 10);
    world.source = null;
    world.time = 0.2;
    runTimers(world);
    expect(dealt(world, 'merc')).toBeCloseTo(50, 6);
    expect(dealt(world, 'fireBolt')).toBeCloseTo(10, 6);
    // His own skills' sources (merc.ts, mercs/*.ts) are his too, whoever stands as the world's player.
    world.source = 'merc.jab';
    damageEnemy(world, target, 5);
    expect(dealt(world, 'merc')).toBeCloseTo(55, 6);
    expect(nameLine('merc').name).toBe('Mercenary');
  });

  test("only the life it had counts, and an act boss's doom (the stage's Infinity) none", () => {
    const target = dummy(40, 0);
    const world = castWorld('sorceress', [target]);
    target.life = 25;
    world.source = 'fireBolt';
    // The kills drop nothing (pickups need the run's art): no roll comes up under a drop's chance.
    const random = drawFrom(Math.random).mockReturnValue(0.9999);
    damageEnemy(world, target, 100);
    expect(dealt(world, 'fireBolt')).toBe(25);
    const boss = dummy(60, 0);
    world.enemies.push(boss);
    world.source = null;
    damageEnemy(world, boss, Infinity);
    random.mockRestore();
    expect(dealt(world, 'other')).toBe(0);
  });
});

describe('the lines', () => {
  test("the live window is the last few seconds' damage, the run's DPS all of it by the run's time", () => {
    const target = dummy(40, 0);
    const world = castWorld('sorceress', [target]);
    // The run's world begins its meter (Game.ts newWorld): the run's DPS is by the run's time, not the first hit's.
    world.meter = newMeter(0);
    world.source = 'fireBolt';
    world.time = 0.5;
    damageEnemy(world, target, 100);
    world.time = 2.5;
    world.source = 'frostNova';
    damageEnemy(world, target, 50);
    let lines = meterLines(world.meter, 3);
    expect(lines.map((l) => l.key)).toEqual(['fireBolt', 'frostNova']);
    expect(lines[0].share).toBeCloseTo(100 / 150);
    // Three seconds in: all of it in the window, which is as long as the run.
    expect(lines[0].recent).toBeCloseTo(100 / 3);
    expect(lines[0].dps).toBeCloseTo(100 / 3);
    // Long after: nothing in the window, the run's DPS spread over its ten seconds.
    lines = meterLines(world.meter, 10);
    expect(lines[0].recent).toBe(0);
    expect(lines[0].dps).toBeCloseTo(10);
    expect(lines[1].dps).toBeCloseTo(5);
  });

  test('the window holds METER_WINDOW seconds, the second under way among them', () => {
    const m = newMeter(0);
    const world = { meter: m, time: 0 } as unknown as World;
    expect(meterOf(world)).toBe(m);
    const target = dummy(0, 0);
    const hit = (time: number, amount: number) => {
      const w = castWorld('sorceress', [target]);
      w.meter = m;
      w.time = time;
      w.source = 'fireBolt';
      damageEnemy(w, target, amount);
    };
    for (let t = 0; t < 20; t++) hit(t + 0.5, 10);
    // At 20.5: the buckets of 16 to 19, and half of 20's, none of it in 20's yet.
    const [line] = meterLines(m, 20.5);
    expect(line.recent).toBeCloseTo((10 * (METER_WINDOW - 1)) / (METER_WINDOW - 0.5));
    expect(line.damage).toBe(200);
  });

  test('lines that read the same are one: an upkeep of no skill folds into Other', () => {
    const lines = namedLines([
      { key: 'other', damage: 10, share: 0.1, dps: 1, recent: 1 },
      { key: 'barbarian upkeep', damage: 5, share: 0.05, dps: 0.5, recent: 0.5 },
      { key: 'death trap', damage: 40, share: 0.4, dps: 4, recent: 4 },
      { key: 'death trap corpse', damage: 45, share: 0.45, dps: 4.5, recent: 4.5 },
    ]);
    expect(lines.map((l) => [l.name, l.damage])).toEqual([
      ['Death Sentry', 85],
      ['Other', 15],
    ]);
  });
});
