// HOR-2281: Frozen Armor freezes a melee attacker that hits her, as D2 1.14's does (skills.txt Frozen Armor: auraevent1
// damagedinmelee, calc1 ln56 = Param5 30 frames and Param6 3 more a level), through her freeze rules (cold immunity,
// Nightmare's and Hell's divisors); Shiver and Chilling Armor keep their chill; the evolved armors' miss chance grows
// with gear's +skills as their damage does, and never falls below Frozen Armor's at the same +skills.
import { drawFrom } from './random.ts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import { SKILLS } from '../src/game/skills.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { EVOLVED_ARMOR_MISS_MOST, evolvedArmorMiss, frozenArmorFreeze, frozenArmorMiss } from '../src/game/classes/sorceress.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import type { World } from '../src/game/types.ts';

afterEach(() => vi.restoreAllMocks());

const DT = 1 / 60;

/** A Sorceress under Frozen Armor at `level` with `e` swinging at her from beside, the blow landing. */
function struck(e: Dummy, difficulty: Difficulty = 'normal', level = 8) {
  const w = castWorld('sorceress', [e]);
  w.difficulty = difficulty;
  castOnce(w, build({ frozenArmor: level }), 'frozenArmor', DT * 2);
  e.mode = 'attack';
  // Every roll lands: the blow isn't one her armor makes miss.
  drawFrom(Math.random).mockReturnValue(0.99);
  expect(w.player.avoidHit!(w, 100)).toBe(false);
  return w;
}

/** Seconds `e` is held frozen: each frame it is readied to swing and pushed, and the freeze holds it back. */
function heldFor(w: World, e: Dummy) {
  const update = kitFor('sorceress')!.update!;
  const x = e.x;
  let t = 0;
  for (; t < 10; t += DT) {
    e.attackCooldown = 0;
    e.x = x + 5;
    update(w, DT);
    w.time += DT;
    if (e.x !== x || e.attackCooldown < 0.25) break;
  }
  return t;
}

describe('Frozen Armor freezes the melee attacker that hits her, as D2 1.14 (HOR-2281)', () => {
  test("D2's freeze length: skills.txt calc1 ln56, 30 frames and 3 more a D2 level", () => {
    // Level 1 here is D2's 3 (gearHooks.ts d2Level), 8 is its 20.
    expect(frozenArmorFreeze(1)).toBeCloseTo(36 / 25);
    expect(frozenArmorFreeze(8)).toBeCloseTo(87 / 25);
  });

  test('a blow that lands freezes its monster for that long on Normal', () => {
    const e = dummy(20, 0);
    const w = struck(e);
    expect(heldFor(w, e)).toBeCloseTo(frozenArmorFreeze(8), 1);
  });

  test("a quarter as long on Hell, as the game's other freezes (difficulty.ts freezeDivisor)", () => {
    const e = dummy(20, 0);
    const w = struck(e, 'hell');
    expect(heldFor(w, e)).toBeCloseTo(frozenArmorFreeze(8) / 4, 1);
  });

  test("a cold immune isn't frozen", () => {
    const e = dummy(20, 0);
    e.type = { ...e.type, resists: { cold: 110 }, immune: ['cold'] } as typeof e.type;
    const w = struck(e);
    expect(heldFor(w, e)).toBe(0);
  });

  test('its card says the freeze', () => {
    expect(SKILLS.frozenArmor.describe(8)).toContain(`freeze for ${frozenArmorFreeze(8).toFixed(1)}s`);
  });
});

describe("the evolved armors' miss chance grows with gear's +skills, never below Frozen Armor's (HOR-2281)", () => {
  test.each([1, 2, 4, 8, 12])('at +%i skills', (plus) => {
    const level = 1 + plus;
    const frozen = frozenArmorMiss(SKILLS.frozenArmor.maxLevel + plus);
    expect(evolvedArmorMiss('shiverArmor', level)).toBeGreaterThanOrEqual(frozen);
    expect(evolvedArmorMiss('chillingArmor', level)).toBeGreaterThanOrEqual(frozen);
  });

  test('it never passes 75%, however many +skills', () => {
    for (const plus of [20, 30, 40, 80]) {
      expect(evolvedArmorMiss('shiverArmor', 1 + plus)).toBeLessThanOrEqual(EVOLVED_ARMOR_MISS_MOST);
      expect(evolvedArmorMiss('chillingArmor', 1 + plus)).toBeLessThanOrEqual(EVOLVED_ARMOR_MISS_MOST);
    }
    expect(evolvedArmorMiss('chillingArmor', 41)).toBe(EVOLVED_ARMOR_MISS_MOST);
  });

  test('gear\'s +skills raise it', () => {
    expect(evolvedArmorMiss('shiverArmor', 5)).toBeGreaterThan(evolvedArmorMiss('shiverArmor', 1));
    expect(evolvedArmorMiss('chillingArmor', 5)).toBeGreaterThan(evolvedArmorMiss('chillingArmor', 1));
    expect(SKILLS.shiverArmor.describe(5)).toContain(`${Math.round(evolvedArmorMiss('shiverArmor', 5) * 100)}%`);
  });

  test('Shiver and Chilling Armor keep chilling, not freezing, what strikes her', () => {
    const e = dummy(20, 0);
    const w = castWorld('sorceress', [e]);
    castOnce(w, build({ shiverArmor: 1 }), 'shiverArmor', DT * 2);
    e.mode = 'attack';
    drawFrom(Math.random).mockReturnValue(0.99);
    w.player.avoidHit!(w, 100);
    expect(e.chilledFor).toBeGreaterThan(0);
    expect(heldFor(w, e)).toBe(0);
  });
});
