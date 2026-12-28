// HOR-5261, the owner (1 Nov): "items that give skills should give that skill and only that skill at that level". An
// evolution here has one level, a maxed base's, D2's 20 points: an item's cast of one (a proc's or a charge's D2 level)
// deals D2's skill at that level against at 20, by its skills.txt
// columns (d2Damage.ts d2LevelScale). It dealt the evolution's one level whatever the item's (Holy Thunder's level 7
// Chain Lightning as Death's level 44). A base skill whose item's level is past D2's 20 casts at its maximum here and
// deals what D2's adds past 20 (Destruction's level 22 Nova). A "+N to <skill>" line is N of this game's levels
// (HOR-5884, gearGrantsSkill.test.ts).
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { d2LevelScale } from '../src/game/classes/d2Damage.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { updateGearSkills } from '../src/game/gearSkills.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;

/** The first hit a monster takes from what `gear` casts on a hero of `cls` with no skills of her own and `all` +all skills. */
function firstHit(cls: ClassName, gear: Record<string, number>, all = 0) {
  const target = dummy(150, 0);
  const world = castWorld(cls, [target]);
  world.player.allSkills += all;
  world.player.gearSkills = gear;
  castFor(world, build({}), 4, (w) => {
    syncPassives(w.player, {});
    updateGearSkills(w, DT);
    return target.hits.length > 0;
  });
  expect(target.hits.length).toBeGreaterThan(0);
  return target.hits[0];
}

describe("an item's evolution deals D2's skill at the item's level (HOR-5261)", () => {
  test("Chain Lightning's charges at D2 levels 7, 20 and 44 deal its columns' share of level 20's", () => {
    const at20 = firstHit('paladin', { 'charge:chainLightning:20': 30 });
    for (const d2 of [7, 44]) {
      const hit = firstHit('paladin', { [`charge:chainLightning:${d2}`]: 30 });
      expect(hit / at20).toBeCloseTo(d2LevelScale('chainLightning', d2), 2);
    }
    expect(d2LevelScale('chainLightning', 7)).toBeLessThan(0.5);
    expect(d2LevelScale('chainLightning', 44)).toBeGreaterThan(1.9);
  });

  test("Destruction's level 22 Nova deals D2's past level 20", () => {
    const at20 = firstHit('paladin', { 'charge:nova:20': 30 });
    const at22 = firstHit('paladin', { 'charge:nova:22': 30 });
    expect(at22 / at20).toBeCloseTo(d2LevelScale('nova', 22), 2);
    expect(at22).toBeGreaterThan(at20);
  });

  test('a skill without D2 columns is as its kit casts it', () => {
    expect(d2LevelScale('berserk', 1)).toBe(1);
    expect(d2LevelScale('chainLightning', 20)).toBe(1);
  });
});
