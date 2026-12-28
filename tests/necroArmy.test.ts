// The Necromancer's army by D2 1.14's skills.txt (HOR-1267): Raise Skeleton's and Raise Skeletal Mage's petmax at the
// card's D2 level and Revive's twenty, each weaker so the army's blows and life together stay where they were at every
// level.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy, SKILLS } from './castWorld.ts';
import { minionsOf } from '../src/game/minions.ts';
import { lifePerLevel, lifePerVitality, startingLife } from '../src/game/life.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { ATTRIBUTE_DEFS, describeChoice, NECRO_ENERGY_NOTE, newBuild } from '../src/game/upgrades.ts';
import { ARMY_SKELETONS, d2Petmax, mageCap, mageDamage, REVIVES, skeletonCap, skeletonDamage } from '../src/game/classes/necromancer.ts';

describe("D2's petmax (skills.txt Raise Skeleton, Raise Skeletal Mage: (lvl < 4) ? lvl : 2 + lvl/3)", () => {
  test('1, 2, 3 up to 3 points, then 2 + a third: 8 at 20, 10 at 25', () => {
    expect([1, 2, 3, 4, 5, 6, 20, 25, 30].map(d2Petmax)).toEqual([1, 2, 3, 3, 3, 4, 8, 10, 12]);
  });

  test("at the card's D2 level (2.5 points a level): 3 at level 1, 8 at 8, skeletons and mages alike", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(skeletonCap)).toEqual([3, 3, 4, 5, 6, 7, 8, 8]);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(mageCap)).toEqual([3, 3, 4, 5, 6, 7, 8, 8]);
  });

  test("Revive's army: Raise Skeleton's petmax at its 20 points, and Revive's own (lvl) at 20", () => {
    expect(ARMY_SKELETONS).toBe(8);
    expect(REVIVES).toBe(20);
    const describe = SKILLS.revive.describe as (l: number) => string;
    expect(describe(1)).toBe('Up to 20 slain monsters rise for 180s to fight for you, beside up to 8 skeletons.');
  });
});

describe('each weaker, the army the same', () => {
  test("at every level the skeletons' blows together are what they were (2 + l/2 of 20 +14), the mages' (1 + l/2)", () => {
    for (let l = 1; l <= 8; l++) {
      expect(skeletonCap(l) * skeletonDamage(l)).toBeCloseTo((2 + Math.floor(l / 2)) * (20 + 14 * (l - 1)));
      expect(mageCap(l) * mageDamage(l)).toBeCloseTo((1 + Math.floor(l / 2)) * (20 + 14 * (l - 1)));
    }
    // Revive's eight skeletons of level 10 strike as its seven did.
    expect(ARMY_SKELETONS * skeletonDamage(10)).toBeCloseTo(7 * (20 + 14 * 9));
  });

  test("gear's +skills past the card's 8 fold the army's count into the 8 bodies, mages as skeletons", () => {
    // A +skill raises what each deals, never how many come (HOR-901): the 8 a maxed card keeps deal what the army
    // before would have at the raised level, skeletons and mages alike (mages came out 0.95× of it, over D2's 9-10).
    for (let l = 9; l <= 12; l++) {
      expect(8 * skeletonDamage(l)).toBeCloseTo((2 + Math.floor(l / 2)) * (20 + 14 * (l - 1)));
      expect(8 * mageDamage(l)).toBeCloseTo((1 + Math.floor(l / 2)) * (20 + 14 * (l - 1)));
    }
  });

  test("the cards say D2's count and the weaker minion", () => {
    const card = (id: 'raiseSkeleton' | 'raiseSkeletalMage', l: number) => (SKILLS[id].describe as (l: number) => string)(l);
    expect(card('raiseSkeleton', 8)).toBe('Up to 8 skeletons of 270 life and 89 damage fight for you.');
    expect(card('raiseSkeletalMage', 1)).toBe('Up to 3 skeletal mages cast fire, cold, lightning or poison bolts for 7 damage each.');
  });
});

describe('one raised a cast, as D2 and as before', () => {
  test('a cast of Raise Skeleton or Raise Skeletal Mage raises one', () => {
    for (const [id, group] of [
      ['raiseSkeleton', 'skeleton'],
      ['raiseSkeletalMage', 'mage'],
    ] as const) {
      const world = castWorld('necromancer', [dummy(120, 0)]);
      expect(castOnce(world, build({ [id]: 8 }), id, 0.1)).toBe(true);
      expect(minionsOf(world, group)).toHaveLength(1);
    }
  });
});

// HOR-2963: his summons are his spells. A skeleton's, a revive's and a golem's blow takes his Energy as his bone and
// poison spells do, Strength still adding to it, and each summon stands with D2 1.14d's own life on each difficulty
// (monstats NoRatio: its Nightmare and Hell MinHP).
describe("his summons take his spell power and D2's life by difficulty (HOR-2963)", () => {
  const raised = (difficulty: 'normal' | 'nightmare' | 'hell', id: 'raiseSkeleton' | 'raiseSkeletalMage' | 'clayGolem', group: string, energy = 0) => {
    const world = castWorld('necromancer', [dummy(120, 0)]);
    world.difficulty = difficulty;
    for (let i = 0; i < energy; i++) ATTRIBUTE_DEFS.energy.apply(world.player);
    castOnce(world, build({ [id]: 8 }), id, 0.1);
    return minionsOf(world, group)[0];
  };

  test('a pick of Energy raises a skeleton\'s and a Clay Golem\'s blow half again as much as one of Strength (HOR-5407: his 1.5% a point)', () => {
    for (const [id, group] of [
      ['raiseSkeleton', 'skeleton'],
      ['clayGolem', 'golem'],
    ] as const) {
      const plain = raised('normal', id, group).damage;
      expect(raised('normal', id, group, 4).damage / plain).toBeCloseTo(1.3, 5);
      const world = castWorld('necromancer', [dummy(120, 0)]);
      for (let i = 0; i < 4; i++) ATTRIBUTE_DEFS.strength.apply(world.player);
      castOnce(world, build({ [id]: 8 }), id, 0.1);
      expect(minionsOf(world, group)[0].damage / plain).toBeCloseTo(1.2, 5);
    }
  });

  test("a skeleton and a mage stand with twice their Normal life on Hell, a Clay Golem with 2.75 times, as D2's", () => {
    const life = (difficulty: 'normal' | 'nightmare' | 'hell', id: 'raiseSkeleton' | 'raiseSkeletalMage' | 'clayGolem', group: string) => raised(difficulty, id, group).maxLife;
    expect(life('hell', 'raiseSkeleton', 'skeleton') / life('normal', 'raiseSkeleton', 'skeleton')).toBeCloseTo(42 / 21, 5);
    expect(life('nightmare', 'raiseSkeleton', 'skeleton') / life('normal', 'raiseSkeleton', 'skeleton')).toBeCloseTo(30 / 21, 5);
    expect(life('hell', 'raiseSkeletalMage', 'mage') / life('normal', 'raiseSkeletalMage', 'mage')).toBeCloseTo(123 / 61, 5);
    expect(life('hell', 'clayGolem', 'golem') / life('normal', 'clayGolem', 'golem')).toBeCloseTo(275 / 100, 5);
  });

  test("his Energy card and the stats panel's Energy say so, for him alone", () => {
    const necro = castWorld('necromancer', []).player;
    const sorc = castWorld('sorceress', []).player;
    expect(describeChoice({ type: 'attribute', attribute: 'energy', points: 5 }, newBuild(kitFor('necromancer')!), necro).hint).toBe(NECRO_ENERGY_NOTE);
    expect(describeChoice({ type: 'attribute', attribute: 'energy', points: 5 }, newBuild(kitFor('sorceress')!), sorc).hint).toBe('');
  });
});

describe("his life a level and a point of Vitality are the median class's (HOR-2963)", () => {
  test("the Amazon's and the Paladin's 8 and 12 fourths, his start D2's", () => {
    expect(lifePerLevel('necromancer')).toBe(lifePerLevel('amazon'));
    expect(lifePerVitality('necromancer')).toBe(lifePerVitality('paladin'));
    expect(startingLife('necromancer')).toBe((15 + 30) * 2);
  });
});
