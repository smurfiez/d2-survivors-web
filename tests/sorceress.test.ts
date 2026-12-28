// The Sorceress's Cold tree by D2 1.14's skills.txt (HOR-207): Ice Bolt, Frost Nova and Ice Blast stand to her Fire
// Bolt as D2's do at the same skill level, Glacial Spike and Blizzard to Fire Ball and Meteor at 20 points, and Blizzard
// recharges on D2's delay. HOR-217: Lightning and Nova stand to Fire Bolt as D2's do too, and the evolutions keep their
// compression against D2's ratios, within the bounds below. HOR-224: Charged Bolt's cast stands to Fire Bolt as D2's
// does (sparks a cast, a spark's hit, its flight and its recharge by D2's mana).
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { castWorld, dummy } from './castWorld.ts';
import { TARGET_RANGE } from '../src/game/classes/kit.ts';
import type { World } from '../src/game/types.ts';
import {
  BLIZZARD_DELAY,
  BLIZZARD_SHARD,
  CHAIN_HIT,
  CHAIN_LIGHTNING,
  CHAIN_PACE,
  CHARGED_BOLT_LIFE,
  CHARGED_BOLT_SPEED,
  chargedBoltCooldown,
  chargedBoltCount,
  chargedBoltDamage,
  D2_CHARGED_BOLT_MANA,
  D2_FIRE_BOLT_MANA,
  D2_BLIZZARD,
  D2_CHAIN_LIGHTNING,
  D2_CHARGED_BOLT,
  D2_FIRE_BALL,
  D2_FIRE_BOLT,
  D2_FIRE_WALL,
  D2_FROST_NOVA,
  D2_FROZEN_ORB,
  D2_GLACIAL_SPIKE,
  D2_HYDRA,
  D2_ICE_BLAST,
  D2_ICE_BOLT,
  D2_LIGHTNING,
  D2_METEOR,
  D2_NOVA,
  D2_THUNDER_STORM,
  FIRE_BALL,
  FIRE_WALL,
  fireBoltDamage,
  frostNovaDamage,
  FROZEN_ORB_SHARD,
  GLACIAL_SPIKE,
  iceBlastDamage,
  iceBoltDamage,
  lightningDamage,
  LIGHTNING_PACE,
  METEOR,
  novaDamage,
  THUNDER_STORM,
} from '../src/game/classes/sorceress.ts';
import { d2SkillDamage } from '../src/game/classes/d2Damage.ts';
import { d2Level } from '../src/game/gearHooks.ts';

const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8];

describe("D2's cold columns (skills.txt EMin/EMax, EMinLev1-5/EMaxLev1-5)", () => {
  test('Ice Blast at HitShift 7: 8-12 at 1 point, 253-266.5 at 20', () => {
    const blast = (l: number) => [d2SkillDamage(16, [14, 28, 42, 56, 70], 7, l), d2SkillDamage(24, [15, 29, 43, 57, 71], 7, l)];
    expect(blast(1)).toEqual([8, 12]);
    expect(blast(20)).toEqual([253, 266.5]);
    expect(D2_ICE_BLAST(20)).toBe(259.75);
  });

  test('Ice Bolt, Frost Nova and Fire Bolt at 20 points', () => {
    expect(D2_ICE_BOLT(20)).toBe(43.75);
    expect(D2_FROST_NOVA(20)).toBe(61.75);
    expect(D2_FIRE_BOLT(20)).toBe(53);
  });

  test("the evolutions at 20 points: Glacial Spike, Fire Ball (HitShift 7), Blizzard and Meteor (HitShift 8)", () => {
    expect(D2_GLACIAL_SPIKE(20)).toBe(233.75);
    expect(D2_FIRE_BALL(20)).toBe(213);
    expect(D2_BLIZZARD(20)).toBe(594.5);
    expect(D2_METEOR(20)).toBe(898);
  });
});

describe('her cold base skills against Fire Bolt (HOR-207)', () => {
  test('a hit is Fire Bolt\'s bolt here times D2\'s ratio at the D2 level a level is worth', () => {
    expect(LEVELS.map(iceBlastDamage)).toEqual([69, 93, 117, 147, 178, 202, 222, 240]);
    expect(LEVELS.map(frostNovaDamage)).toEqual([21, 29, 36, 42, 47, 52, 54, 57]);
    expect(LEVELS.map(iceBoltDamage)).toEqual([18, 21, 25, 28, 32, 36, 38, 40]);
    for (const l of LEVELS) {
      const d2 = d2Level(l, 8);
      expect(iceBlastDamage(l) / fireBoltDamage(l)).toBeCloseTo(D2_ICE_BLAST(d2) / D2_FIRE_BOLT(d2), 1);
    }
  });

  test('Ice Blast deals 3.3 times a Fire Bolt at level 1 and 4.9 times maxed, as D2\'s does', () => {
    expect(iceBlastDamage(1) / fireBoltDamage(1)).toBeCloseTo(3.27, 1);
    expect(iceBlastDamage(8) / fireBoltDamage(8)).toBeCloseTo(4.9, 1);
  });

  test('past level 8 (+skills from gear) each keeps its ratio and grows with Fire Bolt', () => {
    expect(iceBlastDamage(10) / fireBoltDamage(10)).toBeCloseTo(iceBlastDamage(8) / fireBoltDamage(8), 2);
  });

  test('the cards read the new damage', () => {
    expect(SKILLS.iceBlast.describe(1)).toContain('69 damage');
    expect(SKILLS.frostNova.describe(8)).toContain('57 damage');
    expect(SKILLS.iceBolt.describe(8)).toContain('40 damage');
  });
});

describe("her cold evolutions against the fire line's (HOR-207)", () => {
  test("Glacial Spike's burst stands to Fire Ball's, and Blizzard's shard to Meteor's, as D2's do at 20 points", () => {
    expect(GLACIAL_SPIKE).toBe(Math.round((FIRE_BALL * 233.75) / 213));
    expect(GLACIAL_SPIKE).toBe(60);
    expect(BLIZZARD_SHARD).toBe(Math.round((METEOR * 594.5) / 898));
    expect(BLIZZARD_SHARD).toBe(87);
    expect(SKILLS.glacialSpike.describe(1)).toContain('60 damage');
    expect(SKILLS.blizzard.describe(1)).toContain('24 ice shards rain on the nearest pack over 2.4 seconds, each dealing 87 damage');
    expect(SKILLS.fireBall.describe(1)).toContain(`${FIRE_BALL} damage`);
    expect(SKILLS.meteor.describe(1)).toContain(`${METEOR} damage`);
  });

  test("Blizzard recharges on skills.txt's delay, 45 frames", () => {
    expect(BLIZZARD_DELAY).toBe(1.8);
    expect(SKILLS.blizzard.cooldown(1)).toBe(1.8);
  });
});

// HOR-217: the fire and lightning lines against D2's ratios to Fire Bolt.
describe("D2's fire and lightning columns (skills.txt, HOR-217)", () => {
  test('Lightning and Nova (HitShift 8) at 3 and 20 points', () => {
    expect(D2_LIGHTNING(3)).toBe(28.5);
    expect(D2_LIGHTNING(20)).toBe(136.5);
    expect(D2_NOVA(3)).toBe(24.5);
    expect(D2_NOVA(20)).toBe(159.5);
  });

  test('Charged Bolt and the Hydra (HitShift 7) at 20 points', () => {
    expect(D2_CHARGED_BOLT(20)).toBe(14.5);
    expect(D2_HYDRA(20)).toBe(162.75);
  });

  test('the other evolutions at 20 points, and Fire Wall a second', () => {
    expect(D2_CHAIN_LIGHTNING(20)).toBe(141);
    expect(D2_THUNDER_STORM(20)).toBe(244.5);
    expect(D2_FROZEN_ORB(20)).toBe(269.25);
    expect(D2_FIRE_WALL(20)).toBeCloseTo(432.03, 2);
  });
});

describe('Lightning and Nova against Fire Bolt (HOR-217)', () => {
  test("a hit is Fire Bolt's bolt here times D2's ratio at the D2 level a level is worth", () => {
    expect(LEVELS.map(lightningDamage)).toEqual([80, 87, 94, 100, 106, 114, 119, 126]);
    expect(LEVELS.map(novaDamage)).toEqual([69, 92, 115, 125, 134, 146, 146, 147]);
    for (const l of LEVELS) {
      const d2 = d2Level(l, 8);
      expect(lightningDamage(l) / fireBoltDamage(l)).toBeCloseTo(D2_LIGHTNING(d2) / D2_FIRE_BOLT(d2), 1);
    }
  });

  test('Lightning deals 3.8 times a Fire Bolt at level 1 and 2.6 times maxed, as D2\'s does', () => {
    expect(lightningDamage(1) / fireBoltDamage(1)).toBeCloseTo(3.8, 1);
    expect(lightningDamage(8) / fireBoltDamage(8)).toBeCloseTo(2.58, 1);
  });

  test('no level deals less than the one before (Nova\'s ratio dips as Fire Bolt climbs from 17 points)', () => {
    for (const hit of [lightningDamage, novaDamage, iceBoltDamage, frostNovaDamage, iceBlastDamage]) {
      for (let l = 2; l <= 12; l++) expect(hit(l)).toBeGreaterThanOrEqual(hit(l - 1));
    }
  });

  test('the cards read the new damage, Lightning at its pace (HOR-4195)', () => {
    expect(SKILLS.lightning.describe(1)).toContain(`${Math.round(80 * LIGHTNING_PACE)} damage`);
    expect(SKILLS.nova.describe(8)).toContain('147 damage');
  });
});

describe("Meteor against Fire Ball a second, as D2's (HOR-392)", () => {
  test('D2: Fire Ball every 13 frames, Meteor every 30 (its delay), so a second of Meteor is 1.83 of Fire Ball', () => {
    const d2 = (D2_METEOR(20) / 30) / (D2_FIRE_BALL(20) / 13);
    expect(d2).toBeCloseTo(1.83, 2);
    // Here: 3 balls a second, 3 meteors every 1.3 s.
    const here = ((3 * METEOR) / SKILLS.meteor.cooldown(1)) / ((3 * FIRE_BALL) / SKILLS.fireBall.cooldown(1));
    expect(here).toBeCloseTo(d2, 1);
    expect(METEOR).toBe(131);
    expect(SKILLS.meteor.describe(1)).toContain('131 damage');
  });
});

describe("the evolutions' compression, kept on purpose (HOR-217)", () => {
  // Each evolution's hit (Fire Wall's burn a second) against a maxed Fire Bolt here, and D2's at 20 points.
  const fireBolt = fireBoltDamage(8);
  const d2Bolt = D2_FIRE_BOLT(20);
  // Fire Bolt here fires its bolt every 0.85 s x 0.92^7 at level 8; D2's every 13 frames.
  const boltsASecond = 1 / SKILLS.fireBolt.cooldown(8);
  const d2BoltsASecond = 25 / 13;
  // Chain Lightning left the compression (HOR-2962): its D2 hit is a Lightning bolt's, and Lightning is a base skill at
  // D2's whole ratio, so compressed it hit a third of the Lightning below it in its own tree (its own test, below).
  const evolutions = [
    { id: 'fireBall', here: FIRE_BALL, d2: D2_FIRE_BALL(20), most: 4 },
    { id: 'meteor', here: METEOR, d2: D2_METEOR(20), most: 10 },
    { id: 'thunderStorm', here: THUNDER_STORM, d2: D2_THUNDER_STORM(20), most: 4 },
    { id: 'glacialSpike', here: GLACIAL_SPIKE, d2: D2_GLACIAL_SPIKE(20), most: 4 },
    { id: 'blizzard', here: BLIZZARD_SHARD, d2: D2_BLIZZARD(20), most: 10 },
    // 11.3 at 22 before HOR-1095 put its horde at Ice Bolt's.
    { id: 'frozenOrb', here: FROZEN_ORB_SHARD, d2: D2_FROZEN_ORB(20), most: 4 },
  ];

  test('each hits 2.6 to 6.3 times less, against Fire Bolt, than D2\'s', () => {
    const compression = (here: number, d2: number) => d2 / d2Bolt / (here / fireBolt);
    for (const e of evolutions) {
      const c = compression(e.here, e.d2);
      expect(c, e.id).toBeGreaterThan(2.5);
      expect(c, e.id).toBeLessThan(e.most);
    }
    expect(compression(FIRE_BALL, D2_FIRE_BALL(20))).toBeCloseTo(3.6, 1);
    // 9.2 before HOR-392 set Meteor by Fire Ball a second.
    expect(compression(METEOR, D2_METEOR(20))).toBeCloseTo(6.3, 1);
    const wall = (D2_FIRE_WALL(20) / (d2Bolt * d2BoltsASecond)) / ((FIRE_WALL * 4) / (fireBolt * boltsASecond));
    expect(wall).toBeGreaterThan(7);
    expect(wall).toBeLessThan(8.5);
  });

  test("a Chain Lightning hit is a maxed Lightning bolt's, as D2's at 20 points, uncompressed (HOR-2962)", () => {
    expect(CHAIN_LIGHTNING / lightningDamage(8)).toBeCloseTo(D2_CHAIN_LIGHTNING(20) / D2_LIGHTNING(20), 1);
    expect(CHAIN_LIGHTNING).toBeGreaterThanOrEqual(lightningDamage(8));
    expect(D2_CHAIN_LIGHTNING(20) / D2_FIRE_BOLT(20) / (CHAIN_LIGHTNING / fireBolt)).toBeCloseTo(1, 1);
  });

  test("D2's ratios would make Fire Ball 197 and Meteor 830, and a Blizzard shard 550", () => {
    expect(Math.round((fireBolt * D2_FIRE_BALL(20)) / d2Bolt)).toBe(197);
    expect(Math.round((fireBolt * D2_METEOR(20)) / d2Bolt)).toBe(830);
    expect(Math.round((fireBolt * D2_BLIZZARD(20)) / d2Bolt)).toBe(550);
  });

  test('every evolution but a Frozen Orb shard still hits about as hard as a maxed Fire Bolt, or harder', () => {
    for (const e of evolutions.filter((e) => e.id !== 'frozenOrb')) expect(e.here, e.id).toBeGreaterThan(fireBolt * 0.9);
  });

  test('the cards read the named numbers', () => {
    // Its hit at its pace and Lightning's (HOR-4195).
    expect(CHAIN_HIT).toBe(Math.round(CHAIN_LIGHTNING * LIGHTNING_PACE * CHAIN_PACE));
    expect(SKILLS.chainLightning.describe(1)).toContain(`${CHAIN_HIT} damage`);
    expect(SKILLS.thunderStorm.describe(1)).toContain(`${THUNDER_STORM} damage`);
    expect(SKILLS.frozenOrb.describe(1)).toContain(`${FROZEN_ORB_SHARD} damage`);
  });
});

describe("Charged Bolt's cast by D2's skills.txt and missiles.txt (HOR-224)", () => {
  const fireBoltCount = (l: number) => 1 + Math.floor((l - 1) / 2);
  const fireBoltCooldown = (l: number) => SKILLS.fireBolt.cooldown(l);

  test("sparks a cast are D2's calc1, min(24, 3 + 1 a level), at the D2 level a level is worth", () => {
    expect(LEVELS.map(chargedBoltCount)).toEqual([5, 7, 10, 12, 15, 17, 20, 22]);
    for (const l of LEVELS) expect(chargedBoltCount(l)).toBe(3 + d2Level(l, 8) - 1);
    // +skills from gear: D2 caps it at 24.
    expect(chargedBoltCount(9)).toBe(24);
    expect(chargedBoltCount(12)).toBe(24);
  });

  test("a spark is Fire Bolt's bolt here times D2's ratio", () => {
    expect(LEVELS.map(chargedBoltDamage)).toEqual([11, 12, 13, 13, 13, 13, 13, 13]);
    for (const l of LEVELS) {
      const d2 = d2Level(l, 8);
      expect(chargedBoltDamage(l) / fireBoltDamage(l)).toBeCloseTo(D2_CHARGED_BOLT(d2) / D2_FIRE_BOLT(d2), 1);
    }
    for (let l = 2; l <= 12; l++) expect(chargedBoltDamage(l)).toBeGreaterThanOrEqual(chargedBoltDamage(l - 1));
  });

  test("a whole cast stands to a Fire Bolt as D2's does, within a tenth (it was 0.5-0.9 of it)", () => {
    for (const l of LEVELS) {
      const d2 = d2Level(l, 8);
      const here = (chargedBoltCount(l) * chargedBoltDamage(l)) / fireBoltDamage(l);
      const d2Cast = ((3 + d2 - 1) * D2_CHARGED_BOLT(d2)) / D2_FIRE_BOLT(d2);
      expect(here / d2Cast, `level ${l}`).toBeGreaterThan(0.9);
      expect(here / d2Cast, `level ${l}`).toBeLessThan(1.1);
    }
    expect((chargedBoltCount(1) * chargedBoltDamage(1)) / fireBoltDamage(1)).toBeCloseTo(2.6, 1);
  });

  test("D2's mana: 3 + 0.5 a level for Charged Bolt, 2.5 for Fire Bolt", () => {
    expect(D2_CHARGED_BOLT_MANA(1)).toBe(3);
    expect(D2_CHARGED_BOLT_MANA(3)).toBe(4);
    expect(D2_CHARGED_BOLT_MANA(20)).toBe(12.5);
    expect(D2_FIRE_BOLT_MANA).toBe(2.5);
  });

  test("its recharge stands to Fire Bolt's as its mana does to that of the bolts a Fire Bolt cast throws here", () => {
    expect(SKILLS.chargedBolt.cooldown(1)).toBeCloseTo(1.36, 2);
    expect(SKILLS.chargedBolt.cooldown(8)).toBeCloseTo(0.59, 2);
    for (const l of [1, 8]) {
      const fireBoltMana = (fireBoltCount(l) * D2_FIRE_BOLT_MANA) / fireBoltCooldown(l);
      const chargedBoltMana = D2_CHARGED_BOLT_MANA(d2Level(l, 8)) / chargedBoltCooldown(l);
      expect(chargedBoltMana / fireBoltMana).toBeCloseTo(1, 2);
    }
    for (let l = 2; l <= 12; l++) expect(chargedBoltCooldown(l)).toBeLessThan(chargedBoltCooldown(l - 1));
    // A second of it against a second of Fire Bolt, as D2's a point of mana: 1.67 at 3 points, 1.20 at 20.
    const aSecond = (l: number) =>
      (chargedBoltCount(l) * chargedBoltDamage(l) * fireBoltCooldown(l)) / chargedBoltCooldown(l) / (fireBoltCount(l) * fireBoltDamage(l));
    expect(aSecond(1)).toBeGreaterThan(1.5);
    expect(aSecond(1)).toBeLessThan(1.8);
    expect(aSecond(8)).toBeGreaterThan(1.05);
    expect(aSecond(8)).toBeLessThan(1.3);
  });

  test("a spark flies at missiles.txt's Vel and Range against a Fire Bolt's (12 to 20, 98 frames to 50)", () => {
    expect(CHARGED_BOLT_SPEED).toBe(252);
    expect(CHARGED_BOLT_LIFE).toBeCloseTo(2.744, 3);
  });

  test('the card reads the sparks and their damage', () => {
    expect(SKILLS.chargedBolt.describe(1)).toBe('Fires 5 sparks of lightning for 11 damage each.');
    expect(SKILLS.chargedBolt.describe(8)).toContain('22 sparks');
    expect(SKILLS.chargedBolt.describe(8)).toContain('13 damage each');
  });
});

describe('Frozen Orb waits for a monster in reach (HOR-1225)', () => {
  const orbs = (world: World) => world.projectiles.filter((p) => p.kind === 'frozenOrb');

  test('an emptied field, or monsters past its reach, cast nothing', () => {
    for (const enemies of [[], [dummy(TARGET_RANGE + 50, 0)]]) {
      const world = castWorld('sorceress', enemies);
      for (const e of enemies) world.grid.insert(e);
      expect(SKILLS.frozenOrb.cast(world, 1)).toBe(false);
      expect(orbs(world)).toHaveLength(0);
    }
  });

  test('a monster in reach takes the orb, thrown at it rather than along her facing', () => {
    const e = dummy(0, 200);
    const world = castWorld('sorceress', [e]);
    world.grid.insert(e);
    expect(SKILLS.frozenOrb.cast(world, 1)).toBe(true);
    const [orb] = orbs(world);
    expect(Math.atan2(orb.vy, orb.vx)).toBeCloseTo(Math.PI / 2, 5);
  });
});
