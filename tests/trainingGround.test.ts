// The training ground (HOR-3185, src/game/trainingGround.ts): its dummies' fixed spots, Larzuk's menu's lines, and its
// row on the waypoint's Act V tab, open once the Terror tiers are.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Container, Texture } from 'pixi.js';
import { afterEach, describe, expect, test } from 'vitest';
import { castWorld } from './castWorld.ts';
import { monsterType, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import { damageEnemy, undyingLife } from '../src/game/combat.ts';
import { meterLines, newMeter } from '../src/game/damageMeter.ts';
import { spawnEnemy } from '../src/game/enemies.ts';
import type { World } from '../src/game/types.ts';
import { countName, DUMMY_COUNTS, DUMMY_DISTANCE, DUMMY_KINDS, DUMMY_SPACING, dummySpots, immuneLine, newTraining, nextOf, setDummies, setTrainingTier, TRAINER_SPOT, trainingTier, trainingTiers, updateTraining } from '../src/game/trainingGround.ts';
import { tierRun } from '../src/game/terror.ts';
import { TRAINING_LABEL, TRAINING_OPENS, waypointStarts, type WaypointInput } from '../src/game/waypointStarts.ts';
import { floorDistance } from '../src/game/actPortal.ts';
import { SMITH_REACH } from '../src/game/smith.ts';

const origin = { x: 1000, y: -400 };

describe('the dummies', () => {
  test('as many as the count says, a boss alone', () => {
    for (const count of DUMMY_COUNTS) expect(dummySpots(count, origin)).toHaveLength(count === 'boss' ? 1 : count);
  });

  test('the same spots every visit, so one measure compares to the next', () => {
    expect(dummySpots(50, origin)).toEqual(dummySpots(50, origin));
  });

  test('one stands alone in front of her, DUMMY_DISTANCE off', () => {
    expect(dummySpots(1, origin)).toEqual([{ x: origin.x + DUMMY_DISTANCE, y: origin.y }]);
  });

  test('a crowd stands in front of her, its near edge as far off for every count, none on another', () => {
    for (const count of [5, 10, 20, 50] as const) {
      const spots = dummySpots(count, origin);
      const nearest = Math.min(...spots.map((a) => Math.hypot(a.x - origin.x, a.y - origin.y)));
      expect(nearest).toBeGreaterThan(DUMMY_DISTANCE * 0.9);
      expect(nearest).toBeLessThan(DUMMY_DISTANCE * 1.2);
      for (const [i, a] of spots.entries()) {
        expect(a.x).toBeGreaterThan(origin.x);
        for (const b of spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(DUMMY_SPACING * 0.8);
      }
    }
  });

  test('a new count or kind stands new dummies, none up till the next frame', () => {
    const training = newTraining(origin);
    setDummies(training, 'boss', 'bloodlord1');
    expect(training).toMatchObject({ count: 'boss', kind: 'bloodlord1' });
    expect(training.slots).toHaveLength(1);
    expect(training.slots[0].dummy).toBeNull();
  });

  test('Larzuk stands out of a walk-up’s reach of where she arrives', () => {
    expect(floorDistance(TRAINER_SPOT.x, TRAINER_SPOT.y)).toBeGreaterThan(SMITH_REACH);
  });
});

describe('Larzuk’s menu', () => {
  test('the counts and the kinds each step to the next, round to the first', () => {
    expect(DUMMY_COUNTS.map((c) => countName(nextOf(DUMMY_COUNTS, c)))).toEqual(['5', '10', '20', '50', 'A boss', '1']);
    expect(nextOf(DUMMY_KINDS, DUMMY_KINDS[DUMMY_KINDS.length - 1])).toBe('hellbovine');
  });

  test('what a kind is immune to', () => {
    expect(immuneLine([])).toBe('Immune to nothing');
    expect(immuneLine(['lightning'])).toBe('Immune to Lightning');
    expect(immuneLine(['fire', 'cold'])).toBe('Immune to Fire and Cold');
    expect(immuneLine(['fire', 'cold', 'poison'])).toBe('Immune to Fire, Cold and Poison');
  });
});

describe('its waypoint row', () => {
  const base: WaypointInput = { name: 'Sorceress', saved: null, open: ['normal', 'nightmare', 'hell'], kept: () => 80, terror: null };
  const row = (input: WaypointInput) => waypointStarts(input).tabs[4].rows.find((r) => r.start.kind === 'training');

  test('last on Act V’s tab, with her level and her open tier', () => {
    const training = row({ ...base, training: { level: 88, tier: 12 } });
    expect(training).toMatchObject({ label: TRAINING_LABEL, open: true, line: { text: 'Your level-88 Sorceress · Terror 12', color: 'gold' } });
  });

  test('greyed till the Terror tiers are open, saying what opens them', () => {
    const view = waypointStarts({ ...base, training: null });
    expect(row({ ...base, training: null })).toMatchObject({ open: false, line: { text: TRAINING_OPENS, color: 'grey' } });
    // A shut row alone leaves the tab dark, as D2's acts not reached.
    expect(view.tabs[4].rows.every((r) => !r.open)).toBe(true);
  });

  test('none where the page doesn’t say', () => {
    expect(row(base)).toBeUndefined();
  });
});

// HOR-6682: a physical-immune kind, so physical builds measure themselves against what stops them in Terror. D2 1.14d's
// Death Berserker (monstats deathmauler4, ResDm(H) 100) is immune to physical alone in Hell. Reads the extracted
// catalog under public/d2; without it (CI) it skips.
const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const extracted = existsSync(`${D2}monster-catalog.json`) && existsSync(`${D2}monsters.json`);
const read = (file: string) => JSON.parse(new TextDecoder().decode(readFileSync(`${D2}${file}`)));

/** A Hell world with the extracted monsters, the hero a Barbarian standing still. */
function hellWorld() {
  useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
  useDifficulty('hell');
  const world = castWorld('barbarian', []);
  return Object.assign(world, {
    difficulty: 'hell',
    layer: new Container(),
    monsters: { anims: () => null, hold() {} },
    art: { ...world.art, enemies: new Proxy({}, { get: () => Texture.EMPTY }), anims: {}, standIns() {} },
  }) as unknown as World;
}

describe.skipIf(!extracted)('the physical-immune dummy (HOR-6682)', () => {
  afterEach(() => {
    useMonsterData(null);
    useDifficulty('normal');
  });

  test('Larzuk lists the Death Berserker, immune to physical alone in Hell', () => {
    hellWorld();
    expect(DUMMY_KINDS).toContain('deathmauler4');
    const type = monsterType('deathmauler4');
    expect(type.name).toBe('Death Berserker');
    expect(type.immune).toEqual(['physical']);
    expect(immuneLine(type.immune)).toBe('Immune to Physical');
  });

  test('a physical hit does it no damage; a fire hit does', () => {
    const world = hellWorld();
    const dummy = spawnEnemy(world, 'deathmauler4', 0, 0);
    const life = dummy.life;
    world.element = 'physical';
    damageEnemy(world, dummy, 500);
    expect(dummy.life).toBe(life);
    world.element = 'fire';
    damageEnemy(world, dummy, 500);
    expect(dummy.life).toBeLessThan(life);
  });
});

// HOR-8670 (a suggestion on Discord, 26 Nov): Larzuk's menu makes the dummies unkillable and sets their Terror
// tier. The training ground takes no online ticket and sends nothing (Game.ts startClass), so the settings are the
// visit's world's alone: none goes in the save, and no replay plays them.
describe('the Terror tiers Larzuk steps through (HOR-8670)', () => {
  test('tier 1 and the depths players reach, her open tier among them in order, from it to the next', () => {
    expect(trainingTiers(175)).toEqual([1, 10, 25, 50, 75, 100, 125, 150, 175, 200, 250, 300, 400, 500, 600, 800, 1000]);
    expect(trainingTiers(100).filter((t) => t === 100)).toHaveLength(1);
    expect(nextOf(trainingTiers(175), 175)).toBe(200);
    expect(nextOf(trainingTiers(1234), 1234)).toBe(1);
  });

  test('a visit starts at her open tier, its dummies killable', () => {
    const training = newTraining(origin, 175);
    expect(training).toMatchObject({ open: 175, undying: false });
    expect(trainingTier({ terror: tierRun(175, [], false, false) }, training)).toBe(175);
    expect(trainingTier({}, training)).toBe(175);
  });

  test('made unkillable or not, new dummies stand, none up till the next frame', () => {
    const training = newTraining(origin, 10);
    setDummies(training, training.count, training.kind, true);
    expect(training.undying).toBe(true);
    expect(training.slots.every((s) => s.dummy === null)).toBe(true);
    // A new count or kind keeps it.
    setDummies(training, 5, 'bloodlord1');
    expect(training.undying).toBe(true);
  });
});

describe("an unkillable dummy's life (HOR-8670)", () => {
  test('a hit past its last life fills it again, less what the hit took past it', () => {
    expect(undyingLife(0, 1000)).toBe(1000);
    expect(undyingLife(-250, 1000)).toBe(750);
    expect(undyingLife(-2250, 1000)).toBe(750);
    expect(undyingLife(-3000, 1000)).toBe(1000);
  });
});

describe.skipIf(!extracted)('unkillable dummies and their Terror tier, in the world (HOR-8670)', () => {
  afterEach(() => {
    useMonsterData(null);
    useDifficulty('normal');
  });

  function trainingWorld(tier: number) {
    const world = hellWorld();
    world.terror = tierRun(tier, [], false, false);
    const training = newTraining({ x: 0, y: 0 }, tier, 1);
    world.training = training;
    return { world, training };
  }

  test('the dummies stand as the tier\'s monsters: more life deeper, at its monster level', () => {
    const { world, training } = trainingWorld(10);
    updateTraining(world, training);
    const shallow = training.slots[0].dummy!;
    expect(world.terror!.tier).toBe(10);
    const itemLevel = world.itemLevel;
    setTrainingTier(world, training, 300);
    expect(shallow.dead).toBe(true);
    updateTraining(world, training);
    const deep = training.slots[0].dummy!;
    expect(world.terror).toMatchObject({ tier: 300, affixes: [] });
    expect(deep.maxLife).toBeGreaterThan(shallow.maxLife * 10);
    // Its monster level, which its defense and its hit roll go by, is tier 300's.
    expect(world.terror!.level).toBe(tierRun(300, [], false, false).level);
    // Only the monsters change: nothing of what drops or the hero's.
    expect(world.itemLevel).toBe(itemLevel);
  });

  test('never falls over a 30-minute fight, and the meter counts every hit whole, as against a dummy with life to spare', () => {
    const { world, training } = trainingWorld(50);
    setDummies(training, 1, training.kind, true);
    updateTraining(world, training);
    const undying = training.slots[0].dummy!;
    expect(undying.undying).toBe(true);
    // The same kind with a life no fight could end, killable, beside it: what the meter should read.
    const sturdy = spawnEnemy(world, training.kind, 0, 300);
    sturdy.life = sturdy.maxLife = 1e15;
    world.element = 'fire';
    world.source = 'fireball';
    const hit = undying.maxLife * 0.37;
    world.meter = newMeter(world.time);
    for (let i = 0; i < 30 * 60 * 10; i++) {
      world.time += 0.1;
      damageEnemy(world, undying, hit);
    }
    const dealt = meterLines(world.meter, world.time)[0];
    world.meter = newMeter(world.time - 30 * 60);
    const before = sturdy.life;
    for (let i = 0; i < 30 * 60 * 10; i++) damageEnemy(world, sturdy, hit);
    const sturdyDealt = before - sturdy.life;
    expect(undying.dead).toBe(false);
    expect(undying.life).toBeGreaterThan(0);
    expect(undying.life).toBeLessThanOrEqual(undying.maxLife);
    expect(dealt.damage / sturdyDealt).toBeCloseTo(1, 6);
    // About 18,000 hits: its life went round thousands of times, and the meter's damage a second is the hits'.
    expect(dealt.damage / undying.maxLife).toBeGreaterThan(1000);
    expect(dealt.dps / (sturdyDealt / (30 * 60))).toBeCloseTo(1, 4);
    expect(dealt.recent / dealt.dps).toBeCloseTo(1, 4);
  });

  test('a killable one still falls, and the meter counts only the life it had', () => {
    const { world, training } = trainingWorld(50);
    updateTraining(world, training);
    const dummy = training.slots[0].dummy!;
    world.element = 'fire';
    world.meter = newMeter(world.time);
    damageEnemy(world, dummy, dummy.maxLife * 1e6);
    expect(dummy.dead).toBe(true);
    expect(meterLines(world.meter, world.time + 1)[0].damage).toBeCloseTo(dummy.maxLife, -1);
  });
});
