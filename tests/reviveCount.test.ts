// HOR-8664: Revive raises D2's count, its 20 hard points and one more a level of gear's +skills (skills.txt petmax
// lvl), the owner's call of 26 Nov reversing HOR-901 for Revive; Legion's and Champion's grow in the same share.
import { describe, expect, test } from 'vitest';
import { SKILLS } from '../src/game/skills.ts';
import { armyCapWith, armySpread, d2Petmax, REVIVES, reviveCap, reviveCount, reviveFold } from '../src/game/classes/necromancer.ts';
import { summonGrowth } from '../src/game/summonCount.ts';
import { build, castOnce, castWorld, slain } from './castWorld.ts';
import { minionsOf } from '../src/game/minions.ts';
import { kitFor } from '../src/game/classes/index.ts';
import type { Enemy } from '../src/game/types.ts';

describe("Revive's count grows with gear's +skills, as D2's (HOR-8664)", () => {
  test("20 on the card alone, one more a level of gear's, Legion's and Champion's in the same share", () => {
    expect(reviveCount(REVIVES, 0)).toBe(20);
    expect(reviveCount(REVIVES, 1)).toBe(21);
    expect(reviveCount(REVIVES, 40)).toBe(60);
    expect(reviveCount(30, 10)).toBe(45);
    expect(reviveCount(8, 20)).toBe(16);
    expect(reviveCount(REVIVES, -3)).toBe(20);
  });

  test('its hover counts the levels gear adds, at Raise Skeleton\'s pace since HOR-8773', () => {
    const revive = SKILLS.revive;
    expect(revive.describe(1, 1)).toContain('Up to 20 slain monsters');
    expect(revive.describe(11, 1)).toContain('Up to 24 slain monsters');
  });
});

// HOR-8773, the owner, 29 Nov: "raise skeleton/mage is the best curve for all summons except for unique summons. so
// revive, raven and wolfs", then for Revive "A still ends with 200+ revives which i don't like". D2's Raise Skeleton
// petmax (lvl<4 ? lvl : 2+lvl/3) past its 20 points, gear's levels one a level, no top. Skeletons and mages on it; the
// Druid's ravens and wolves by its factor; Revive gains what a skeleton gains. Each carries its share of the whole.
describe("Summons on Raise Skeleton's curve with gear (HOR-8773)", () => {
  test("the curve's factor: 1, 2.25 at +30, 11 at +240", () => {
    expect(summonGrowth(0)).toBe(1);
    expect(summonGrowth(30)).toBe(18 / 8);
    expect(summonGrowth(240)).toBe(88 / 8);
  });

  test('skeletons and mages: 8, 18 at +30, 88 at +240, the whole kept', () => {
    expect([0, 30, 60, 120, 240].map((g) => armyCapWith(8, g))).toEqual([8, 18, 28, 48, 88]);
    expect(armyCapWith(1, 0)).toBe(d2Petmax(3));
    for (const gear of [0, 7, 30, 240]) expect(armyCapWith(8, gear) * armySpread(8, gear)).toBeCloseTo(8);
    expect(SKILLS.raiseSkeleton.describe(38, 8)).toContain('Up to 18 skeletons');
    expect(SKILLS.raiseSkeletalMage.describe(38, 8)).toContain('Up to 18 skeletal mages');
  });

  test("Revive gains what a skeleton gains: 20, 30, 40, 60, 100; Legion's and Champion's in the same share; today's whole kept", () => {
    expect([0, 30, 60, 120, 240].map((g) => reviveCap(REVIVES, g))).toEqual([20, 30, 40, 60, 100]);
    expect(reviveCap(30, 240)).toBe(150);
    expect(reviveCap(8, 240)).toBe(40);
    // Its whole as it was (one a level): 261 then, 100 now, each carrying the rest.
    for (const [base, gear] of [[REVIVES, 241], [30, 154], [8, 100], [REVIVES, 0]]) expect(reviveCap(base, gear) * reviveFold(base, gear)).toBeCloseTo(reviveCount(base, gear));
    expect(SKILLS.revive.describe(241, 1)).toContain('Up to 100 slain monsters');
  });

  test('cast with +240 among 120 bodies, no more than 100 rise', () => {
    const bodies: Enemy[] = [];
    for (let i = 0; i < 120; i++) {
      const e = slain(30 + (i % 12) * 10, (Math.floor(i / 12) - 5) * 10, 300);
      Object.assign(e, { look: 'fallen', type: { ...e.type, speed: 60, radius: 10, velocity: 0 } });
      bodies.push(e);
    }
    const w = castWorld('necromancer', bodies);
    (w as unknown as { monsters: object }).monsters = { waiting: false, hold() {}, wants: () => true, raisedArt: () => null };
    kitFor('necromancer')!.update!(w, 0);
    w.player.allSkills = 240;
    for (let i = 0; i < 115; i++) castOnce(w, build({ revive: 1 }), 'revive', 0.05);
    const risen = minionsOf(w, 'revive').length;
    expect(risen).toBeGreaterThan(60);
    expect(risen).toBeLessThanOrEqual(100);
  });

  test('cast with +30, 18 skeletons stand, each with its whole life, their blows the 8 of a bare card shared', () => {
    const lives = (gear: number) => {
      const w = castWorld('necromancer', []);
      w.player.allSkills = gear;
      for (let i = 0; i < 40; i++) castOnce(w, build({ raiseSkeleton: 8 }), 'raiseSkeleton', 0.05);
      return minionsOf(w, 'skeleton').map((m) => m.maxLife);
    };
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    const bare = lives(0);
    const geared = lives(30);
    expect(bare).toHaveLength(8);
    expect(geared).toHaveLength(18);
    // Each keeps its whole life (SPLIT_LIFE false): measured, a split army died shallower than today's.
    expect(geared[0]).toBeCloseTo(bare[0], 0);
    expect(sum(geared)).toBeCloseTo((sum(bare) * 18) / 8, 0);
  });

  test("the Druid's ravens and spirit wolves stay D2's 5 with gear (measured: a grown pack blocked his melee)", () => {
    const pack = (skill: 'raven' | 'summonSpiritWolf', gear: number) => {
      const w = castWorld('druid', []);
      w.player.allSkills = gear;
      for (let i = 0; i < 30; i++) castOnce(w, build({ [skill]: 8 }), skill, 0.05);
      return minionsOf(w, skill === 'raven' ? 'raven' : 'spiritWolf').length;
    };
    expect([pack('raven', 0), pack('raven', 120), pack('summonSpiritWolf', 0), pack('summonSpiritWolf', 120)]).toEqual([5, 5, 5, 5]);
  });
});
