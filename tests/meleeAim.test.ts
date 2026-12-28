// The Amazon's thrusts and the Barbarian's blows aim past monsters they can't hurt, as the Assassin's claws do
// (HOR-1031) and every cast through nearestEnemies does; Taunt, which deals nothing, calls out any monster (HOR-3916).
import { describe, expect, test } from 'vitest';
import { build, castFor, castOnce, castWorld, dummy, type Dummy } from './castWorld.ts';
import type { SkillId } from '../src/game/classes/index.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Element } from '../src/game/types.ts';

/**
 * A champion (the toughest in reach, so the one a blow picks) at (x, 0), immune to `element`: one name, or several
 * joined by '+' (the Amazon's lightning thrusts carry her weapon's physical blow, HOR-1524).
 */
function immuneChampion(element: string, x: number): Dummy {
  const e = dummy(x, 0);
  e.rank = 'champion';
  const immune = element.split('+') as Element[];
  e.type = { ...e.type, resists: Object.fromEntries(immune.map((el) => [el, 110])), immune };
  return e;
}

describe('a melee skill aims past a monster immune to its blow (HOR-3916)', () => {
  test.each<[ClassName, SkillId, string]>([
    ['amazon', 'jab', 'physical'],
    ['amazon', 'powerStrike', 'lightning+physical'],
    ['amazon', 'impale', 'physical'],
    ['amazon', 'chargedStrike', 'lightning+physical'],
    ['amazon', 'lightningStrike', 'lightning+physical'],
    ['barbarian', 'bash', 'physical'],
    ['barbarian', 'stun', 'physical'],
    ['barbarian', 'doubleSwing', 'physical'],
    ['barbarian', 'berserk', 'magic'],
  ])("%s's %s strikes the plain monster beside a %s-immune champion", (cls, id, element) => {
    const immune = immuneChampion(element, 30);
    const plain = dummy(42, 0);
    expect(castOnce(castWorld(cls, [immune, plain]), build({ [id]: 1 }), id, 2)).toBe(true);
    expect(plain.hits.length).toBeGreaterThan(0);
  });

  test.each<[ClassName, SkillId, string]>([
    ['amazon', 'powerStrike', 'lightning+physical'],
    ['barbarian', 'bash', 'physical'],
    ['barbarian', 'berserk', 'magic'],
  ])("%s's %s spends no cast on a %s immune alone in reach", (cls, id, element) => {
    expect(castOnce(castWorld(cls, [immuneChampion(element, 30)]), build({ [id]: 1 }), id, 2)).toBe(false);
  });
});

describe('Taunt calls out any monster (HOR-3916)', () => {
  test('a physical immune alone in range is called out', () => {
    const immune = immuneChampion('physical', 120);
    const world = castWorld('barbarian', [immune]);
    expect(castOnce(world, build({ taunt: 1 }), 'taunt', 0.5)).toBe(true);
    expect(immune.tauntedBy).toBe(world.player);
  });
});

describe("the Assassin's claws and kicks strike a physical immune their charges hurt (HOR-4138)", () => {
  test.each<[SkillId, Element]>([
    ['clawsOfThunder', 'lightning'],
    ['fistsOfFire', 'fire'],
    ['bladesOfIce', 'cold'],
    ['royalStrike', 'fire'],
  ])('%s strikes a physical-immune champion alone in reach, and its %s release hurts it', (id) => {
    const immune = immuneChampion('physical', 30);
    castFor(castWorld('assassin', [immune]), build({ [id]: 1 }), 6);
    expect(immune.hits.some((h) => h > 0)).toBe(true);
  });

  test("Tiger Strike, whose release is a blow too, spends no cast on one; a finisher holding Claws of Thunder's charges kicks it", () => {
    expect(castOnce(castWorld('assassin', [immuneChampion('physical', 30)]), build({ tigerStrike: 8 }), 'tigerStrike', 2)).toBe(false);
    const immune = immuneChampion('physical', 30);
    const world = castWorld('assassin', [immune]);
    // Two charging blows, then Dragon Talon's kicks let the charges go on it.
    castOnce(world, build({ clawsOfThunder: 1 }), 'clawsOfThunder', 1);
    castOnce(world, build({ clawsOfThunder: 1 }), 'clawsOfThunder', 1);
    const before = immune.hits.reduce((a, b) => a + b, 0);
    expect(castOnce(world, build({ dragonTalon: 8 }), 'dragonTalon', 2)).toBe(true);
    expect(immune.hits.reduce((a, b) => a + b, 0)).toBeGreaterThan(before);
  });
});
