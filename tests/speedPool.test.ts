// HOR-588: the class speed skills add their velocity to Faster Run/Walk's pool, as D2's do (D2MOO Units.cpp
// UNITS_UpdateAnimRateAndVelocity: STAT_VELOCITYPERCENT plus 150·FRW/(150+FRW), one sum), not multiplied on top. The
// numbers are D2 1.14d's skills.txt, by hand: Increased Speed passivestat1 velocitypercent dm12 (Param1 7, Param2 50),
// Burst of Speed (Quickness) aurastat1 velocitypercent dm12 (15, 70), Vigor aurastat3 velocitypercent dm56 (7, 50),
// at the D2 level a level here is worth (4 hard points a level, gearHooks.ts d2Level).
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import type { PassiveId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { addFrw, addVelocity, effectiveFrw, speedPercent } from '../src/game/frw.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { PASSIVES } from '../src/game/upgrades.ts';

const hero = (cls: ClassName) => newPlayer(cls, {} as HeroView);
/** Her speed over her base with passive `id` at `level` and `frw` Faster Run/Walk from gear. */
function ratio(cls: ClassName, id: PassiveId, level: number, frw = 0) {
  const p = hero(cls);
  const base = p.speed;
  addFrw(p, frw);
  PASSIVES[id].apply(p, level, 0);
  return Math.round((p.speed / base) * 10000) / 10000;
}

describe('the speed skills, at D2 1.14 levels 4, 20 and 40 (here 1, 5 and 10)', () => {
  test('Increased Speed: +25%, +43%, +47%', () => {
    expect([1, 5, 10].map((l) => ratio('barbarian', 'increasedSpeed', l))).toEqual([1.25, 1.43, 1.47]);
  });
  test('Burst of Speed: +39%, +61%, +67%', () => {
    expect([1, 5, 10].map((l) => ratio('assassin', 'quickness', l))).toEqual([1.39, 1.61, 1.67]);
  });
  test('Vigor: +25%, +43%, +47%', () => {
    expect([1, 5, 10].map((l) => ratio('paladin', 'vigor', l))).toEqual([1.25, 1.43, 1.47]);
  });
});

describe("one pool with gear's Faster Run/Walk", () => {
  test('40% FRW gives its 31, and adds to the skill: Increased Speed 10 with it is 100 + 47 + 31, not 1.47 × 1.31', () => {
    expect(effectiveFrw(40)).toBe(31);
    expect(ratio('barbarian', 'increasedSpeed', 10, 40)).toBe(1.78);
    expect(ratio('assassin', 'quickness', 5, 40)).toBe(1.92);
    expect(ratio('paladin', 'vigor', 1, 100)).toBe(1.85);
  });

  test('the order they come in makes no difference, and taking one off gives back what it gave', () => {
    const p = hero('barbarian');
    const base = p.speed;
    addVelocity(p, 47);
    addFrw(p, 40);
    expect(p.speed / base).toBeCloseTo(1.78, 10);
    expect(speedPercent(p)).toBe(178);
    addVelocity(p, -47);
    expect(p.speed / base).toBeCloseTo(1.31, 10);
    addFrw(p, -40);
    expect(p.speed).toBeCloseTo(base, 10);
  });

  test('a skill going up a level moves her by the points it adds over the pool, not by its own ratio', () => {
    const p = hero('barbarian');
    const base = p.speed;
    addFrw(p, 40);
    PASSIVES.increasedSpeed.apply(p, 1, 0);
    PASSIVES.increasedSpeed.apply(p, 5, 1);
    expect(p.speed / base).toBeCloseTo(1.74, 10);
  });
});
