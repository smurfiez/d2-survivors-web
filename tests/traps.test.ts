// The Assassin's sentries by D2 1.14's skills.txt, missiles.txt, monstats.txt and monseq.txt (HOR-209): what a shot
// deals stands to a maxed Fire Blast as D2's does at 20 points, Wake of Inferno's flames carry D2's damage a frame,
// and each sentry fires at D2's rate.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS, synergiesOf } from '../src/game/skills.ts';
import {
  blastDamage,
  BLADE_SYNERGY,
  BOLT_SENTRY_BOLTS,
  BOLT_SENTRY_SHOTS,
  boltSentryDamage,
  DEATH_CORPSE_BASE,
  DEATH_CORPSE_RADIUS,
  DEATH_CORPSE_SHARE,
  DEATH_SENTRY,
  DEATH_SENTRY_SHOTS,
  deathSentryShots,
  boltSentryShots,
  boltSentryBolts,
  infernoFlames,
  infernoLife,
  INFERNO_EVERY,
  INFERNO_FLAME,
  INFERNO_FLAMES,
  INFERNO_SHOTS,
  LIGHTNING_SENTRY,
  LIGHTNING_SENTRY_SHOTS,
  FIRE_TRAP_BOOST,
  TRAP_BOOST,
  TRAP_PACE,
  SENTRY_BOLT_LIFE,
  SENTRY_BOLT_SPEED,
  SENTRY_EVERY,
  SENTRY_RANGE,
  WAKE_DAMAGE,
  WAKE_EVERY,
  WAKE_SHOTS,
} from '../src/game/classes/assassin.ts';
import { d2SkillDamage } from '../src/game/classes/d2Damage.ts';
import { ceBase, ceRadius, ceShare } from '../src/game/classes/necromancer.ts';
import { build, castOnce, castWorld, dummy, slain } from './castWorld.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';

describe("D2's sentry columns", () => {
  test("Wake of Inferno's damage a frame at HitShift 4: 1.25-3.1 at level 1, 25.7-29.9 at 20 points", () => {
    const frame = (level: number) => [d2SkillDamage(20, [17, 21, 26, 32, 39], 4, level), d2SkillDamage(50, [19, 23, 28, 34, 41], 4, level)];
    expect(frame(1)).toEqual([1.25, 3.125]);
    expect(frame(20)).toEqual([411 / 16, 479 / 16]);
    // Its skilldesc shows edns*25/768 a second: a flame every 3 frames ('mon inferno sentry' density 3).
    expect((20 * 16 * 25) / 768).toBeCloseTo(10.4, 1);
    expect((frame(1)[0] * 25) / 3).toBeCloseTo(10.4, 1);
  });

  test("Lightning Sentry's and Death Sentry's at HitShift 8: 1-314 and 1-306 at 20 points", () => {
    expect(d2SkillDamage(20, [10, 16, 24, 34, 44], 8, 20)).toBe(314);
    expect(d2SkillDamage(50, [8, 14, 22, 28, 34], 8, 20)).toBe(306);
  });

  test("Charged Bolt Sentry's at HitShift 7: 1-7 at level 1, 1-84 at 20 points", () => {
    expect([d2SkillDamage(2, [0, 0, 0, 0, 0], 7, 1), d2SkillDamage(14, [6, 8, 12, 14, 16], 7, 1)]).toEqual([1, 7]);
    expect(d2SkillDamage(14, [6, 8, 12, 14, 16], 7, 20)).toBe(84);
  });
});

describe("the sentries' shots stand to a maxed Fire Blast as D2's (HOR-209), times the traps' pace (HOR-2964)", () => {
  // A maxed Fire Blast's bomb is 92 here and D2's 99.5 at 20 points; the evolutions' shots take TRAP_PACE on top.
  test("the trap evolutions deal half again past D2's ratio", () => {
    expect(TRAP_PACE).toBe(1.5);
  });

  test('Wake of Inferno: 5 flames a shot (15 frames, one every 3), each D2\'s damage a frame, 10 shots', () => {
    expect(INFERNO_FLAMES).toBe(5);
    expect(INFERNO_FLAME).toBe(Math.round((92 * TRAP_PACE * 27.8125) / 99.5));
    expect(INFERNO_FLAME).toBe(39);
    expect(INFERNO_SHOTS).toBe(10);
    // A monster in the stream takes a shot's 5 flames: about 2 Wake of Fire waves, as D2's 139 against 67.5.
    expect((INFERNO_FLAMES * INFERNO_FLAME) / WAKE_DAMAGE).toBeCloseTo(139.0625 / 67.5, 1);
    // Each hit at the traps' pace past D2's since HOR-4195 (TRAP_BOOST).
    expect(SKILLS.infernoSentry.describe(1)).toBe(`A trap in the thickest pack sprays fire 10 times, each 5 flames that deal ${Math.round(39 * TRAP_BOOST * FIRE_TRAP_BOOST)} to all in their path, longer and further with Wake of Fire.`);
  });

  test("Lightning Sentry: 10 shots of 218 through every monster in line", () => {
    expect(LIGHTNING_SENTRY).toBe(Math.round((92 * TRAP_PACE * 157.5) / 99.5));
    expect(LIGHTNING_SENTRY_SHOTS).toBe(10);
    expect(SKILLS.lightningSentry.describe(1)).toBe(`A sentry in the thickest pack shoots lightning 10 times for ${Math.round(218 * TRAP_BOOST)} damage through all in line.`);
  });

  // D2's bolt is 213 here, under Lightning Sentry's 218 it evolves from: it takes Lightning Sentry's (HOR-391, HOR-7534).
  test("Death Sentry: 5 shots of Lightning Sentry's 218 (D2's 213), each blowing up a corpse as D2's against Corpse Explosion", () => {
    expect(DEATH_SENTRY).toBe(Math.max(Math.round((92 * TRAP_PACE * 153.5) / 99.5), LIGHTNING_SENTRY));
    expect(DEATH_SENTRY).toBe(Math.round((92 * TRAP_PACE * 157.5) / 99.5));
    expect(DEATH_SENTRY_SHOTS).toBe(5);
    // D2's 40-80% of the corpse's life against Corpse Explosion's 70-120% and the traps' pace, over 29 half-squares
    // against 27.
    expect(DEATH_CORPSE_SHARE).toBeCloseTo(ceShare(8) * (120 / 190) * TRAP_PACE, 2);
    expect(DEATH_CORPSE_BASE).toBe(Math.round(ceBase(8) * (120 / 190) * TRAP_PACE));
    expect(DEATH_CORPSE_RADIUS).toBe(Math.round((ceRadius(8) * 29) / 27));
    expect([DEATH_CORPSE_BASE, DEATH_CORPSE_SHARE, DEATH_CORPSE_RADIUS]).toEqual([34, 0.44, 95]);
    expect(SKILLS.deathSentry.describe(1)).toBe(`A sentry shoots lightning 5 times, more with Fire Blast, for ${Math.round(218 * TRAP_BOOST)} damage, each shot exploding a nearby corpse for 34 plus 44% of its life.`);
  });

  test("Charged Bolt Sentry: D2's 5 shots of 5 bolts, each Fire Blast's bomb times D2's bolt against it at each level", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(boltSentryDamage)).toEqual([20, 23, 28, 31, 33, 36, 37, 39]);
    // 3 points (level 1): 1-7 against Fire Blast's 6-9; 20 points: 1-84 against 85.5-113.5.
    expect(boltSentryDamage(1) / blastDamage(1)).toBeCloseTo(7 / 7.5, 1);
    expect(boltSentryDamage(8) / blastDamage(8)).toBeCloseTo(42.5 / 99.5, 1);
    expect([BOLT_SENTRY_BOLTS, BOLT_SENTRY_SHOTS]).toEqual([5, 5]);
    expect(SKILLS.chargedBoltSentry.describe(4)).toBe(`A sentry in the thickest pack fires 5 or more bursts of 5 or more bolts of ${Math.round(31 * TRAP_BOOST)} damage.`);
  });

  test('each evolution of the lightning line deals at least what it replaces, over a trap', () => {
    const boltSentry = BOLT_SENTRY_SHOTS * BOLT_SENTRY_BOLTS * boltSentryDamage(8);
    expect(LIGHTNING_SENTRY * LIGHTNING_SENTRY_SHOTS).toBeGreaterThan(boltSentry);
  });
});

describe("the sentries fire at D2's rate (HOR-209)", () => {
  test('their sequence and monstats aidel 15, at 25 frames a second', () => {
    // seq_chargesentry 15 frames, seq_infernosentry 14, the Wake's S2 2 (animdata E9S2HTH, speed 256).
    expect(SENTRY_EVERY).toBe(1.2);
    expect(INFERNO_EVERY).toBe(1.16);
    expect(WAKE_EVERY).toBe(0.68);
    expect(WAKE_SHOTS).toBe(5);
  });
});

describe("Charged Bolt Sentry fires only at what its bolts reach (HOR-2988)", () => {
  test("its range is its bolts' flight from its top, a bolt's and a monster's half-width past it: 358, not 400", () => {
    // 240 px a second for 1.3 seconds.
    expect(SENTRY_BOLT_SPEED * SENTRY_BOLT_LIFE).toBeCloseTo(312);
    // The farthest a monster of radius 16 can stand from the sentry's feet and still be touched: straight up, 24 px
    // above which the bolts leave, past their 312 and the bolt's 6.
    expect(SENTRY_RANGE.chargedBolt).toBe(312 + 24 + 6 + 16);
    expect(SENTRY_RANGE.chargedBolt).toBeLessThan(400);
    expect(SENTRY_RANGE.lightning).toBe(400);
  });
});

describe("Death Sentry's corpse blast grows with gear's +skills as its bolts do (HOR-4044)", () => {
  test('a near-lifeless corpse, so only the flat part: the blasts grow with +6 by as much as the bolts', () => {
    /** Every hit on one monster, a corpse at its feet each half second, with +`plus` to all skills. */
    const hits = (plus: number) => {
      const e = dummy(120, 0);
      const player = newPlayer('assassin', {} as HeroView);
      player.allSkills = plus;
      const w = castWorld('assassin', [e], player);
      w.enemies.push(slain(e.x, e.y, 1));
      castOnce(w, build({ deathSentry: 1 }), 'deathSentry', 0.5);
      for (let t = 0; t < 8; t += 0.5) {
        w.enemies.push(slain(e.x, e.y, 1));
        castOnce(w, build({}), 'deathSentry', 0.5);
      }
      return e.hits;
    };
    const [bare, geared] = [hits(0), hits(6)];
    const bolt = (h: number[]) => Math.max(...h);
    const blast = (h: number[]) => Math.min(...h);
    expect(blast(bare)).toBeLessThan(bolt(bare) * 0.5);
    expect(blast(geared) / blast(bare)).toBeCloseTo(bolt(geared) / bolt(bare), 1);
    expect(blast(geared) / blast(bare)).toBeGreaterThan(2);
  });
});

describe("what her other traps' hard points add to a sentry, as D2 1.14d's sumskills do (HOR-4195)", () => {
  /** A world holding `skills` (World.held), as updateSkills leaves it. */
  const holding = (skills: Record<string, number>) => ({ held: Object.entries(skills).map(([id, level]) => ({ id, level, cooldown: 0 })) as never });
  test("Death Sentry: 5 shots and 1 more a 3 of Fire Blast's points: 11 with it maxed, or evolved on into Wake of Fire", () => {
    expect(deathSentryShots(holding({ deathSentry: 1 }))).toBe(5);
    expect(deathSentryShots(holding({ deathSentry: 1, fireTrauma: 4 }))).toBe(5 + Math.floor(10 / 3));
    expect(deathSentryShots(holding({ deathSentry: 1, fireTrauma: 8 }))).toBe(11);
    expect(deathSentryShots(holding({ deathSentry: 1, wakeOfFireSentry: 1 }))).toBe(11);
  });
  test("Charged Bolt Sentry: 1 more burst a 4 of Lightning Sentry's points, 1 more bolt a 3 of Shock Web's", () => {
    expect([boltSentryShots(holding({ chargedBoltSentry: 8 })), boltSentryBolts(holding({ chargedBoltSentry: 8 }))]).toEqual([5, 5]);
    expect(boltSentryShots(holding({ chargedBoltSentry: 8, lightningSentry: 1 }))).toBe(10);
    expect(boltSentryShots(holding({ chargedBoltSentry: 8, deathSentry: 1 }))).toBe(10);
    expect(boltSentryBolts(holding({ chargedBoltSentry: 8, shockField: 8 }))).toBe(11);
  });
  test("Wake of Inferno: 15 frames of fire and 20 of flight, each 1 more a point of Wake of Fire, which it evolved from", () => {
    expect(infernoFlames(holding({}))).toBe(5);
    expect(infernoFlames(holding({ infernoSentry: 1 }))).toBe(Math.floor(35 / 3));
    expect(infernoLife(holding({ infernoSentry: 1 })) / infernoLife(holding({}))).toBeCloseTo(2);
  });
});

describe("the fire traps' and the blades' buff (HOR-9425)", () => {
  test('Fire Blast, Wake of Fire and Wake of Inferno deal FIRE_TRAP_BOOST past her other traps; the sentries do not', () => {
    expect(FIRE_TRAP_BOOST).toBe(1.2);
    const w = castWorld('assassin');
    expect(SKILLS.fireTrauma.damage!(w, 8).min).toBeCloseTo(blastDamage(8) * TRAP_BOOST * FIRE_TRAP_BOOST, 6);
    expect(SKILLS.wakeOfFireSentry.damage!(w, 1).min).toBeCloseTo(WAKE_DAMAGE * TRAP_BOOST * FIRE_TRAP_BOOST, 6);
    expect(SKILLS.infernoSentry.damage!(w, 1).min).toBeCloseTo(INFERNO_FLAME * TRAP_BOOST * FIRE_TRAP_BOOST, 6);
    expect(SKILLS.lightningSentry.damage!(w, 1).min).toBeCloseTo(LIGHTNING_SENTRY * TRAP_BOOST, 6);
  });

  test("each blade grows with the other two: 5% a level of Blade Sentinel, 40% for Blade Fury or Blade Shield", () => {
    expect(BLADE_SYNERGY).toBe(4);
    expect(synergiesOf('bladeSentinel')).toEqual([{ from: 'bladeFury', perLevel: 40 }, { from: 'bladeShield', perLevel: 40 }]);
    expect(synergiesOf('bladeFury')).toEqual([{ from: 'bladeSentinel', perLevel: 5 }, { from: 'bladeShield', perLevel: 40 }]);
    expect(synergiesOf('bladeShield')).toEqual([{ from: 'bladeSentinel', perLevel: 5 }, { from: 'bladeFury', perLevel: 40 }]);
  });
});
