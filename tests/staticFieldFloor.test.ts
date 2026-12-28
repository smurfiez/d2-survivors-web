// Static Field's floor (HOR-271, HOR-3360's review): on Nightmare and Hell it never takes a monster below D2's
// StaticFieldMin of its life, a third and a half. The release review of 26 Oct found a Terror tier's class share
// (HOR-3383) raising the cast after the floor was held: a Necromancer's ×3.2 Stormlash proc took a monster from full
// life to 50% in one cast, and a Barbarian's ×2.1 below it. Static Field takes a share of the monster's life, which the
// class's share doesn't raise, and damageEnemy holds the floor after every share. Gear's procs cast this same skill
// (gearSkills.ts cast).
import { describe, expect, test } from 'vitest';
import { castWorld, dummy, type Dummy } from './castWorld.ts';
import { SKILLS } from '../src/game/skills.ts';
import { DIFFICULTY, type Difficulty } from '../src/game/difficulty.ts';
import { tierRun } from '../src/game/terror.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import type { World } from '../src/game/types.ts';

const CLASSES: ClassName[] = ['amazon', 'sorceress', 'necromancer', 'paladin', 'barbarian', 'druid', 'assassin'];
const LIFE = 1e6;

/** A `cls` hero's world on `difficulty`, in a Terror tier or not, with one monster of LIFE at `share` of it beside her. */
function field(cls: ClassName, difficulty: Difficulty, tier: boolean, share = 1, rank: Dummy['rank'] = 'normal') {
  const e = dummy(60, 0);
  e.maxLife = LIFE;
  e.life = LIFE * share;
  e.hits.length = 0;
  e.rank = rank;
  const world = castWorld(cls, [e]);
  world.difficulty = difficulty;
  if (tier) world.terror = tierRun(1);
  world.grid.insert(e);
  return { world, e };
}

/** One Static Field at its top level, cast as the hero's skill or gear's proc casts it (world.element its own). */
function cast(world: World) {
  world.element = 'lightning';
  SKILLS.staticField.cast(world, SKILLS.staticField.maxLevel);
  world.element = null;
}

describe("Static Field never takes a monster below the difficulty's floor (HOR-3360's review)", () => {
  test('each class at its share, in a Terror tier and on Hell, 20 casts from full life: no lower than 50%', () => {
    for (const cls of CLASSES) {
      for (const tier of [true, false]) {
        for (const rank of ['normal', 'champion'] as const) {
          const { world, e } = field(cls, 'hell', tier, 1, rank);
          for (let i = 0; i < 20; i++) cast(world);
          expect(e.life, `${cls} ${tier ? 'tier' : 'Hell'} ${rank}`).toBeGreaterThanOrEqual(LIFE * DIFFICULTY.hell.staticFieldMin - 1e-6);
          expect(e.dead).toBe(false);
        }
      }
    }
  });

  test('just above the floor, one cast takes it to the floor and no lower, whatever the class or Battle Cry', () => {
    for (const cls of CLASSES) {
      const { world, e } = field(cls, 'hell', true, 0.52);
      e.damageTaken = 2;
      cast(world);
      expect(e.life, cls).toBeCloseTo(LIFE * 0.5, 3);
      // At the floor it takes nothing more.
      e.hits.length = 0;
      cast(world);
      expect(e.hits, cls).toHaveLength(0);
    }
  });

  test('in a tier one cast takes the same share for every class, as outside one', () => {
    const amazon = field('amazon', 'hell', true);
    cast(amazon.world);
    const taken = LIFE - amazon.e.life;
    expect(taken).toBeGreaterThan(0);
    for (const cls of CLASSES) {
      const { world, e } = field(cls, 'hell', true);
      cast(world);
      expect(LIFE - e.life, cls).toBeCloseTo(taken, 3);
      // As outside a tier.
      const hell = field(cls, 'hell', false);
      cast(hell.world);
      expect(LIFE - hell.e.life, cls).toBeCloseTo(taken, 3);
    }
  });

  test("Nightmare's floor is a third, and Normal's 1 life: it never kills (HOR-5308)", () => {
    const nightmare = field('necromancer', 'nightmare', false);
    for (let i = 0; i < 40; i++) cast(nightmare.world);
    expect(nightmare.e.life).toBeGreaterThanOrEqual(LIFE * DIFFICULTY.nightmare.staticFieldMin - 1e-6);
    // D2 1.14d caps its drain at the monster's life less 1, and skills.txt gives it no minimum damage, so on Normal it
    // takes a monster down to 1 life and no further. Here, with its minimum and Battle Cry's doubling, it killed.
    for (const cls of CLASSES) {
      for (const rank of ['normal', 'champion'] as const) {
        const normal = field(cls, 'normal', false, 1, rank);
        normal.e.damageTaken = 2;
        for (let i = 0; i < 200; i++) cast(normal.world);
        expect(normal.e.dead, `${cls} ${rank}`).toBe(false);
        expect(normal.e.life, `${cls} ${rank}`).toBeCloseTo(1, 6);
        expect(normal.e.life).toBeLessThan(LIFE * DIFFICULTY.nightmare.staticFieldMin);
      }
    }
  });
});
