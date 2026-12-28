// HOR-8672: a summon's blows grow with its summoner, never the Terror tier (the owner, 26 Nov). Every summon but two
// took its blow from the hero already and its life from the tier's blows (summonClimb); Revive's revived monsters and
// Conversion's converted one kept their own tier's blow and life, D2's rule. Past TURNED_CEILING_TIER they hold that
// tier's (summonBodies.ts turnedShare).
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, slain } from './castWorld.ts';
import { kitFor } from '../src/game/classes/index.ts';
import { minionsOf } from '../src/game/minions.ts';
import { levelRatio } from '../src/game/monlvl.ts';
import { tierLevel, tierRun } from '../src/game/terror.ts';
import { TURNED_CEILING_TIER, tierDamageClimb, turnedShare } from '../src/game/summonBodies.ts';
import type { Enemy } from '../src/game/types.ts';

const at = (tier: number) => ({ terror: tierRun(tier) });

describe("a turned monster's share of its own blow and life (HOR-8672)", () => {
  test('all of both up to the ceiling, and outside a Terror tier', () => {
    expect(TURNED_CEILING_TIER).toBe(300);
    for (const world of [{ terror: undefined }, at(1), at(150), at(300)]) expect(turnedShare(world)).toEqual({ blow: 1, life: 1 });
  });

  test("past it, the blow it would have at the ceiling, and its life there grown by the summon's climb", () => {
    for (const tier of [600, 1200, 2400]) {
      const climb = tierDamageClimb(tier) / tierDamageClimb(TURNED_CEILING_TIER);
      const share = turnedShare(at(tier));
      expect(share.blow).toBeCloseTo(1 / climb, 12);
      expect(share.life).toBeCloseTo(levelRatio('hell', 'hp', tierLevel(tier), tierLevel(TURNED_CEILING_TIER)) * climb, 12);
      // The deeper, the less of its own blow it keeps.
      expect(share.blow).toBeLessThan(1);
    }
    expect(turnedShare(at(2400)).blow).toBeLessThan(turnedShare(at(1200)).blow);
  });
});

describe("Revive's revived monster takes it (HOR-8672)", () => {
  function risen(tier: number) {
    const body = (x: number): Enemy => {
      const e = slain(x, 0, 300);
      Object.assign(e, { type: { ...e.type, speed: 60, radius: 14, velocity: 0 } });
      return e;
    };
    const world = castWorld('necromancer', [body(40), body(60), body(80)]);
    world.terror = tierRun(tier);
    kitFor('necromancer')!.update!(world, 0);
    castOnce(world, build({ revive: 1 }), 'revive', 0.5);
    return minionsOf(world, 'revive')[0];
  }

  test('the same body rises with the same blow and life at T300; past it, its blow and life take the share', () => {
    const [low, high] = [risen(300), risen(1200)];
    const share = turnedShare(at(1200));
    expect(high.damage).toBeCloseTo(low.damage * share.blow, 6);
    expect(high.maxLife).toBeCloseTo(low.maxLife * share.life, 4);
  });
});
