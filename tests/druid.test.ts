// The Druid's wereforms by D2 1.14's skills.txt and animdata.d2 (HOR-206): their length and life, the werewolf's attack
// speed and Attack Rating, and Fury, Maul and Shock Wave standing to the werewolf's blow (and Tornado) as D2's do.
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { PASSIVES } from '../src/game/upgrades.ts';
import {
  BEAR_SWING,
  bearDamage,
  d2Diminishing,
  feralSpeed,
  formCrit,
  formFrames,
  FURY_BLOW,
  FURY_DAMAGE,
  FURY_PACE,
  FURY_TIME,
  lycanLife,
  MAUL_CHARGE,
  MAUL_DAMAGE,
  MAUL_MAX,
  wolfDamage,
  wolfSpeed,
  wolfSwing,
} from '../src/game/classes/druid.ts';
import { d2Average } from '../src/game/classes/d2Damage.ts';

describe("D2's columns", () => {
  test("dm34, Werewolf's attack speed: 20% at level 1, 35% at 3, 68% at 20 (10 to 80)", () => {
    expect([1, 3, 20].map((l) => d2Diminishing(10, 80, l))).toEqual([20, 35, 68]);
  });

  test("a form's frames a swing (1.10+): sped to his own 19 with his club, then its attack speed", () => {
    // The werebear (TGA1HTH, 12 frames) adds none: his own swing.
    expect(formFrames(12, 0)).toBe(19);
    // The werewolf (40A1HTH, 13 frames) at Werewolf's 35% and 68%.
    expect(formFrames(13, 35)).toBe(14);
    expect(formFrames(13, 68)).toBe(11);
  });

  test("Shock Wave's MinDam/MaxDam at 20 points: 99-109, against Tornado's 273-295", () => {
    expect(d2Average(10, [3, 5, 7, 7, 7], 20, [3, 5, 7, 7, 7], 8)(20)).toBe(104);
    expect(d2Average(25, [8, 14, 20, 24, 28], 35, [8, 15, 21, 25, 29], 8)(20)).toBe(284);
  });
});

describe("the wereforms' swings (HOR-206)", () => {
  test("the werewolf swings faster as Werewolf rises, at D2's frames, 25 a second", () => {
    expect(wolfSpeed(1)).toBe(35);
    expect(wolfSpeed(8)).toBe(68);
    expect(wolfSwing(1)).toBeCloseTo(14 / 25);
    expect(wolfSwing(8)).toBeCloseTo(11 / 25);
    for (let l = 1; l < 8; l++) expect(wolfSwing(l + 1)).toBeLessThanOrEqual(wolfSwing(l));
  });

  test('the werebear swings at his own speed, slower than the werewolf', () => {
    expect(BEAR_SWING).toBeCloseTo(19 / 25);
    expect(BEAR_SWING).toBeGreaterThan(wolfSwing(1));
  });

  test("Fury's five blows: four to the action frame and back, the last played out", () => {
    expect(FURY_TIME).toBeCloseTo((4 * 6 + 11) / 25);
  });
});

describe("the wereforms' blows (HOR-206)", () => {
  test("the werebear's blow is the werewolf's, +55% and +8% a level: 1.71 blows at level 1, 3.07 at 8", () => {
    expect(bearDamage(1)).toBe(Math.round(wolfDamage(1) * 1.71));
    expect(bearDamage(8)).toBe(Math.round(wolfDamage(8) * 3.07));
  });

  test('Fury: 5 blows, each +100% and +17% a level, 5.23 maxed werewolf blows at 20 points', () => {
    expect(FURY_DAMAGE).toBe(Math.round(wolfDamage(8) * 5.23));
    // It out-damages the Werewolf it replaces many times over, as D2's does.
    expect((5 * FURY_DAMAGE) / FURY_TIME).toBeGreaterThan((8 * wolfDamage(8)) / wolfSwing(8));
  });

  test("Maul: a maxed werebear's blow, +20% of the werewolf's a charge, up to 13 charges", () => {
    expect(MAUL_DAMAGE).toBe(bearDamage(8));
    expect(MAUL_CHARGE).toBe(Math.round(wolfDamage(8) * 0.2));
    expect(MAUL_MAX).toBe(13);
  });

  test("Shock Wave's stomp carries the swing's Maul blow, on top of it (HOR-1093)", () => {
    expect(SKILLS.shockWave.describe(1)).toContain('every 3rd swing stomping the blow out');
  });
});

describe("the wereforms' life and Attack Rating (HOR-206; a form never runs out since HOR-3151)", () => {
  test('Lycanthropy: +20% life, +5% a level, at the D2 level of its 5 here', () => {
    expect(lycanLife(0)).toBe(0);
    expect(lycanLife(1)).toBeCloseTo(0.35);
    expect(lycanLife(5)).toBeCloseTo(1.15);
  });

  test("Feral Rage's charges make the werewolf run 40% faster, 55% at its fifth level", () => {
    expect(feralSpeed(0)).toBe(0);
    expect(feralSpeed(1)).toBeCloseTo(0.4);
    expect(feralSpeed(5)).toBeCloseTo(0.55);
  });

  test("the werewolf's Attack Rating (+50%, +15% a level) is critical strike chance, as gear's (75% for 6%)", () => {
    expect(formCrit('wearwolf', 1)).toBeCloseTo((80 * 0.06) / 75);
    expect(formCrit('wearwolf', 8)).toBeCloseTo((335 * 0.06) / 75);
    // Fury's own on a maxed werewolf's; the werebear has none, Maul's own.
    expect(formCrit('fury', 1)).toBeCloseTo(((335 + 183) * 0.06) / 75);
    expect(formCrit('wearbear', 8)).toBe(0);
    expect(formCrit('maul', 1)).toBeCloseTo((210 * 0.06) / 75);
    expect(formCrit(null, 1)).toBe(0);
  });
});

describe('the cards (HOR-206)', () => {
  test("the form skills no longer say they stop his spells (HOR-3151), and Fury that it strikes in reach (the harness's ranged rule)", () => {
    for (const id of ['wearwolf', 'wearbear', 'fury', 'maul', 'shockWave'] as const) expect(SKILLS[id].caveat).toBeUndefined();
    expect(SKILLS.fury.describe(1)).toMatch(/in reach/);
    expect(SKILLS.wearwolf.describe(8)).toContain("claw with your weapon's damage every 0.44s");
    // Its blow, D2's at 20 points times its pace (HOR-4195).
    expect(FURY_BLOW).toBe(Math.round(FURY_DAMAGE * FURY_PACE));
    // Its card reads D2's Damage line at its 20 points, +423% (D2's recipe, HOR-6337).
    expect(SKILLS.fury.describe(1)).toContain('for +423% weapon damage each');
  });

  test("Lycanthropy and Feral Rage say D2's numbers", () => {
    expect(PASSIVES.shapeShifting.describe).toContain('+35% more life');
    expect(PASSIVES.feralRage.describe).toContain('run 40% faster');
  });
});

describe("gear's +skills past a form's 8 (HOR-390)", () => {
  // dm34 diminishes toward 110% of its range (D2's calc), 87% at most.
  test('the werewolf swings no slower, and its attack speed keeps climbing, ever more slowly', () => {
    expect(wolfSpeed(11)).toBeGreaterThan(wolfSpeed(8));
    expect(wolfSpeed(14)).toBeGreaterThan(wolfSpeed(11));
    expect(wolfSpeed(14) - wolfSpeed(11)).toBeLessThan(wolfSpeed(8) - wolfSpeed(5));
    expect(wolfSpeed(400)).toBeLessThan(10 + 70 * 1.1);
    for (let l = 8; l < 20; l++) expect(wolfSwing(l + 1)).toBeLessThanOrEqual(wolfSwing(l));
  });

  test("the werebear's bonus over the werewolf's blow keeps its +8% a D2 level", () => {
    expect(bearDamage(11) / wolfDamage(11)).toBeGreaterThan(bearDamage(8) / wolfDamage(8));
  });

  test("the werewolf's Attack Rating keeps its +15% a D2 level", () => {
    expect(formCrit('wearwolf', 11)).toBeGreaterThan(formCrit('wearwolf', 8));
  });
});
