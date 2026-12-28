// The Assassin's Fire Blast, Wake of Fire and Tiger Strike by D2 1.14's skills.txt (HOR-204): one bomb a throw that
// stands to Fire Bolt as D2's does, a Wake that burns each monster once a wave, and Tiger Strike's charges at D2's
// percentages.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import {
  blastDamage,
  DRAGON_CLAW,
  DRAGON_FLIGHT,
  DRAGON_FLIGHT_FIRE,
  DRAGON_TAIL_FIRE,
  DRAGON_TAIL_KICK,
  fistsBurst,
  ICE_SHATTER,
  talonDamage,
  talonKicks,
  THUNDER_NOVA,
  tigerCharge,
  WAKE_DAMAGE,
  FIRE_TRAP_BOOST,
  TRAP_BOOST,
  TRAP_PACE,
  WAKE_SHOTS,
} from '../src/game/classes/assassin.ts';
import { d2Average, d2SkillDamage } from '../src/game/classes/d2Damage.ts';
import { fireBoltDamage } from '../src/game/classes/sorceress.ts';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';

describe("D2's Fire Blast, Fire Bolt and Wake of Fire columns", () => {
  test("Fire Blast's EMin/EMax at HitShift 7: 3-4, then 85.5-113.5 at 20 points", () => {
    const blast = (level: number) => [d2SkillDamage(6, [3, 8, 20, 38, 58], 7, level), d2SkillDamage(8, [5, 11, 24, 44, 66], 7, level)];
    expect(blast(1)).toEqual([3, 4]);
    expect(blast(20)).toEqual([85.5, 113.5]);
  });

  test("Fire Bolt's: 3-6, then 45.5-60.5 at 20 points", () => {
    const bolt = d2Average(6, [3, 4, 8, 18, 54], 12, [3, 6, 10, 20, 56], 7);
    expect(bolt(1)).toBe(4.5);
    expect(bolt(20)).toBe(53);
  });

  test("Wake of Fire's at HitShift 8: 5-10, then 63-72 at 20 points", () => {
    expect([d2SkillDamage(5, [2, 3, 5, 7, 9], 8, 20), d2SkillDamage(10, [2, 3, 6, 8, 10], 8, 20)]).toEqual([63, 72]);
  });
});

describe("the Assassin's Fire Blast (HOR-204)", () => {
  test("a bomb deals Fire Bolt's bolt times D2's Fire Blast against Fire Bolt: even at 3 points, 1.9 times at 20", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(blastDamage)).toEqual([21, 27, 34, 45, 56, 64, 79, 92]);
    expect(blastDamage(1) / fireBoltDamage(1)).toBe(1);
    expect(blastDamage(8) / fireBoltDamage(8)).toBeCloseTo(99.5 / 53, 1);
  });

  test('past level 8 (+skills from gear) it keeps the ratio and grows with Fire Bolt', () => {
    expect(blastDamage(10) / fireBoltDamage(10)).toBeCloseTo(blastDamage(8) / fireBoltDamage(8), 2);
  });

  test('one bomb a throw, as in D2', () => {
    for (const l of [1, 4, 8]) expect(SKILLS.fireTrauma.describe(l)).toBe(`Throws a fire bomb at the nearest monster. It bursts for ${Math.round(blastDamage(l) * TRAP_BOOST * FIRE_TRAP_BOOST)} fire damage around it.`);
  });
});

describe("the Assassin's Wake of Fire (HOR-204)", () => {
  test("a wave deals a maxed Fire Blast's bomb times D2's Wake against Fire Blast at 20 points and the traps' pace, 5 waves a trap", () => {
    expect(WAKE_DAMAGE).toBe(Math.round((92 * TRAP_PACE * 67.5) / 99.5));
    expect(WAKE_SHOTS).toBe(5);
    expect(SKILLS.wakeOfFireSentry.describe(1)).toBe(`A trap in the thickest pack emits 5 waves of fire that burn all they pass for ${Math.round(WAKE_DAMAGE * TRAP_BOOST * FIRE_TRAP_BOOST)}.`);
  });
});

describe("the Assassin's Tiger Strike (HOR-204)", () => {
  test("each charge adds D2's +100% and +20% a level, at the D2 level a level here is worth", () => {
    // Levels 1 and 8 here are D2's 3 and 20 points.
    expect(tigerCharge(1)).toBeCloseTo(1.4);
    expect(tigerCharge(8)).toBeCloseTo(4.8);
    expect(SKILLS.tigerStrike.describe(8)).toContain('releases 3 charges of +480%');
  });

  test("Dragon Flight waits D2's one second", () => {
    expect(SKILLS.dragonFlight.cooldown(1)).toBe(1);
  });
});

describe("the Assassin's martial arts by D2's percentages (HOR-204)", () => {
  test("Dragon Talon: D2's lvl/6+1 kicks, each +5% and +7% a level over her claw's blow", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(talonKicks)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
    expect([talonDamage(1), talonDamage(8)]).toEqual([14, 112]);
  });

  test("the finishers at 20 points: Dragon Claw 2.45 blows, Dragon Tail's fire 2.4, Dragon Flight 6.75", () => {
    // A maxed Tiger Strike's blow is 47.
    expect([DRAGON_CLAW, DRAGON_TAIL_KICK, DRAGON_TAIL_FIRE, DRAGON_FLIGHT]).toEqual([115, 47, 113, 317]);
  });

  test("the charge-ups' elements stand to Fire Blast as D2's: Fists 2.1-2.4 times, Thunder 1.85 a maxed Fists; Ice is Thunder's nova and a bolt, its base (HOR-1092, HOR-1259)", () => {
    expect([fistsBurst(1), fistsBurst(8)]).toEqual([50, 195]);
    expect(fistsBurst(1) / blastDamage(1)).toBeCloseTo(18 / 7.5, 1);
    expect([THUNDER_NOVA, ICE_SHATTER]).toEqual([361, 563]);
  });

  test('every evolution deals at least what it replaces', () => {
    expect(THUNDER_NOVA).toBeGreaterThan(fistsBurst(8));
    expect(ICE_SHATTER).toBeGreaterThan(fistsBurst(8));
    // A second's worth: Dragon Claw's two blows against a maxed Dragon Talon's flurry.
    const perSecond = (damage: number, id: 'dragonClaw' | 'dragonTalon', l: number) => damage / SKILLS[id].cooldown(l);
    expect(perSecond(DRAGON_CLAW * 2, 'dragonClaw', 1)).toBeGreaterThan(perSecond(talonDamage(8) * talonKicks(8), 'dragonTalon', 8));
  });
});

describe("Dragon Flight's kick lets Dragon Tail's fire go (HOR-4210)", () => {
  test("Dragon Tail's fire as much a second at Dragon Flight's one-second pace, and a fifth more", () => {
    expect(DRAGON_FLIGHT_FIRE).toBe(Math.round((DRAGON_TAIL_FIRE / 0.75) * 1.2));
    expect(DRAGON_FLIGHT_FIRE).toBe(181);
    expect(SKILLS.dragonFlight.describe(1)).toContain(`kicks it for ${DRAGON_FLIGHT} damage, exploding in fire for ${DRAGON_FLIGHT_FIRE} around`);
  });

  test('the kick strikes one, and its fire burns it and those round it, not one far off', () => {
    const pack = [dummy(40, 0), dummy(70, 30), dummy(70, -30), dummy(100, 0)];
    const far = dummy(260, 0);
    castOnce(castWorld('assassin', [...pack, far]), build({ dragonFlight: 1 }), 'dragonFlight');
    // One takes the kick and the fire, the others the fire alone, as much each.
    expect(pack.map((d) => d.hits.length).sort()).toEqual([1, 1, 1, 2]);
    const fire = pack.filter((d) => d.hits.length === 1).map((d) => d.hits[0]);
    expect(fire[0]).toBeGreaterThan(0);
    for (const f of fire) expect(f).toBeCloseTo(fire[0], 6);
    expect(far.hits).toEqual([]);
  });
});
