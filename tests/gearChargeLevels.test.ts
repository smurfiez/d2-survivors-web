// HOR-5811, a player (2 Nov): Wisp Projector's Oak Sage shows level 1, and should be 2; Nature's Peace's shows 2, and
// should be 5. An item's charge, "Level 5 Oak Sage (27/27 Charges)" in its box, casts at that D2
// level on every class, the Druid too, and its spirit counts at it: Nature's Peace's +50% life, Wisp Projector's +35%.
// The skill strip read this game's share of it (gearHooks.ts gearLevel: 5 of D2's 20 is 2 of Oak Sage's 8), so it
// showed Level 2 and Level 1 beside the right value. It shows the item's own level now, as the item's box says.
import { describe, expect, test } from 'vitest';
import { build, castFor, castWorld, dummy } from './castWorld.ts';
import { gearSpiritBoon } from '../src/game/classes/druid.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { gearCastShown } from '../src/game/d2hud.ts';
import { gearCasts, updateGearSkills } from '../src/game/gearSkills.ts';
import { lentTotal } from '../src/game/life.ts';
import type { World } from '../src/game/types.ts';
import { syncPassives } from '../src/game/upgrades.ts';

const DT = 1 / 60;
/** Nature's Peace: 27 charges of level 5 Oak Sage. */
const NATURES_PEACE = { 'charge:oakSage:5': 27 };
/** Wisp Projector: level 2 Oak Sage, level 5 Heart of Wolverine, level 7 Spirit of Barbs. */
const WISP = { 'charge:oakSage:2': 15, 'charge:heartOfWolverine:5': 13, 'charge:spiritOfBarbs:7': 11 };
/** Heart of the Oak's level 4 Oak Sage, 2 here as Nature's Peace's 5 is. */
const OAK_4 = { 'charge:oakSage:4': 25 };

/** A hero of `cls` with no spirit of his own wearing `gear`, played as a run plays him. */
function wear(cls: ClassName, gear: Record<string, number>, allSkills = 0): World {
  const world = castWorld(cls, [dummy(3000, 0)]);
  world.player.gearSkills = { ...gear };
  castFor(world, build({}), 3, (w) => {
    syncPassives(w.player, {});
    w.player.allSkills = allSkills;
    updateGearSkills(w, DT);
  });
  return world;
}

/** The share of his own life his spirits lend him. */
const lent = (w: World) => lentTotal(w.player) / (w.player.maxLife - lentTotal(w.player));

/** What the skill strip shows of `id`: the digit on its slot, its box's level and what it does. */
function shown(w: World, id: string) {
  const cast = gearCasts(w).find((c) => c.id === id);
  if (!cast) return undefined;
  const s = gearCastShown(cast);
  return { slot: s.level + s.bonus, level: s.level, about: s.about };
}

for (const cls of ['paladin', 'druid'] as const) {
  describe(`an item's charge on a ${cls} casts and shows at its item's level (HOR-5811)`, () => {
    test("Nature's Peace: level 5 Oak Sage, +50% life", () => {
      const w = wear(cls, NATURES_PEACE);
      expect(gearSpiritBoon('oakSage', 5).life).toBeCloseTo(0.5, 9);
      expect(lent(w)).toBeCloseTo(0.5, 2);
      expect(shown(w, 'oakSage')).toEqual({ slot: 5, level: 5, about: 'The Oak Sage follows you, adding 50% maximum life.' });
    });

    test('Wisp Projector: level 2 Oak Sage, +35% life, and its other two at their levels', () => {
      const w = wear(cls, WISP);
      expect(lent(w)).toBeCloseTo(0.35, 2);
      expect(shown(w, 'oakSage')).toEqual({ slot: 2, level: 2, about: 'The Oak Sage follows you, adding 35% maximum life.' });
      expect(shown(w, 'heartOfWolverine')).toMatchObject({ slot: 5, level: 5 });
      expect(shown(w, 'spiritOfBarbs')).toMatchObject({ slot: 7, level: 7, about: expect.stringContaining('110%') });
    });

    test("Nature's Peace beside Wisp Projector or Heart of the Oak: the 5 shows, as it counts, whichever comes first", () => {
      for (const gear of [{ ...WISP, ...NATURES_PEACE }, { ...OAK_4, ...NATURES_PEACE }, { ...NATURES_PEACE, ...OAK_4 }]) {
        const w = wear(cls, gear);
        expect(lent(w)).toBeCloseTo(0.5, 2);
        expect(shown(w, 'oakSage')).toMatchObject({ slot: 5, level: 5 });
      }
    });

    test("her +all skills don't raise a charge, as D2's don't", () => {
      const w = wear(cls, NATURES_PEACE, 3);
      expect(lent(w)).toBeCloseTo(0.5, 2);
      expect(shown(w, 'oakSage')).toMatchObject({ slot: 5, level: 5 });
    });
  });
}

test('a "+N to <skill>" line shows as it did: its N, her +all skills on top', () => {
  const w = castWorld('barbarian', []);
  w.player.gearSkills = { 'oskill:teleport': 1 };
  w.player.allSkills = 2;
  expect(shown(w, 'teleport')).toMatchObject({ slot: 3, level: 1 });
});
