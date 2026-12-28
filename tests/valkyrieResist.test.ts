// The Valkyrie's resistances on the Amazon (HOR-5086): D2 1.14's skills.txt Valkyrie gives her min((lvl + Decoy's hard
// points) × 2, 85) to fire, cold, lightning and poison (aurastat3-6, Param7); here she lends them to the Amazon too while
// the skill is held, as Dodge, Avoid and Evade slip nothing but blows and missiles.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { valkyrieResist } from '../src/game/classes/amazon.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { syncPassives } from '../src/game/upgrades.ts';

/** An Amazon with `plus` +all skills from gear after her first casts of `skills`, `passives` learned. */
function amazonWith(skills: Record<string, number>, plus = 0, passives: Record<string, number> = {}) {
  const player = newPlayer('amazon', {} as HeroView);
  player.allSkills = plus;
  syncPassives(player, passives);
  const before = structuredClone(player.resist ?? {});
  const world = castWorld('amazon', [dummy(60, 0)], player);
  castFor(world, build(skills), 0.05);
  return { player, before };
}

describe("The Valkyrie lends the Amazon her resistances (HOR-5086)", () => {
  test("they're skills.txt's: 2 a D2 level, Decoy's hard points in, at most 85", () => {
    expect(valkyrieResist(0)).toBe(0);
    expect(valkyrieResist(1)).toBe(2);
    expect(valkyrieResist(20)).toBe(40);
    expect(valkyrieResist(20, 20)).toBe(80);
    expect(valkyrieResist(60)).toBe(85);
  });

  test('held at 8 of 8, she lends +40% to fire, cold, lightning and poison, and nothing to magic', () => {
    const { player, before } = amazonWith({ valkyrie: 8 });
    for (const element of ['fire', 'cold', 'lightning', 'poison'] as const) expect(player.resist![element]).toBe((before[element] ?? 0) + 40);
    expect(player.resist!.magic ?? 0).toBe(before.magic ?? 0);
  });

  test("gear's +skills raise them with her level, and casting again moves them by the difference only", () => {
    // 8 + 4 of 8 is D2's 30: 60.
    const { player, before } = amazonWith({ valkyrie: 8 }, 4);
    expect(player.resist!.fire).toBe((before.fire ?? 0) + 60);
    const world = castWorld('amazon', [dummy(60, 0)], player);
    castFor(world, build({ valkyrie: 8 }), 3);
    expect(player.resist!.fire).toBe((before.fire ?? 0) + 60);
  });

  test("Decoy's learned points add to them, as D2's synergy counts hard points", () => {
    // Decoy at 5 of 5 is D2's 20: 40 more.
    const { player, before } = amazonWith({ valkyrie: 8 }, 0, { dopplezon: 5 });
    expect(player.resist!.cold).toBe((before.cold ?? 0) + 80);
  });

  test('without the Valkyrie, none', () => {
    const { player, before } = amazonWith({ jab: 8 });
    expect(player.resist?.fire ?? 0).toBe(before.fire ?? 0);
  });
});
