// HOR-2843: D2's Blessed Hammer (missiles.txt blessedhammer, damage function 5, dParam1 50 and dParam2 50) adds 50% of
// its magic against an undead and 50% against a demon; Zakarum's Hand (hammerOfZakarum) throws the same hammers.
import { describe, expect, test } from 'vitest';
import { build, castOnce, castWorld, dummy } from './castWorld.ts';
import { baneOf } from '../src/game/effects.ts';
import { HAMMER_BANE } from '../src/game/classes/paladin.ts';
import type { SkillId } from '../src/game/types.ts';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("the blessed hammers' bane of the undead and demons (HOR-2843)", () => {
  test("D2's +50%, once for an undead and once for a demon", () => {
    expect(HAMMER_BANE).toBe(0.5);
    const kind = (undead: boolean, demon: boolean) => ({ type: { undead, demon } }) as unknown as Parameters<typeof baneOf>[1];
    expect(baneOf(HAMMER_BANE, kind(false, false))).toBe(1);
    expect(baneOf(HAMMER_BANE, kind(true, false))).toBe(1.5);
    expect(baneOf(HAMMER_BANE, kind(false, true))).toBe(1.5);
  });

  for (const id of ['blessedHammer', 'hammerOfZakarum'] as SkillId[]) {
    test(`${id}: an undead and a demon in its way take half again what a living monster does`, () => {
      // Three monsters as wide as its whole spiral, round him: every hammer strikes each once.
      const living = dummy(0, 0, 600);
      const undead = dummy(0, 0, 600);
      const demon = dummy(0, 0, 600);
      undead.type = { ...undead.type, undead: true };
      demon.type = { ...demon.type, demon: true };
      const world = castWorld('paladin', [living, undead, demon]);
      expect(castOnce(world, build({ [id]: 1 }), id, 2.5)).toBe(true);
      expect(sum(living.hits)).toBeGreaterThan(0);
      expect(sum(undead.hits)).toBeCloseTo(sum(living.hits) * 1.5, 6);
      expect(sum(demon.hits)).toBeCloseTo(sum(living.hits) * 1.5, 6);
    });
  }
});
