// HOR-5212: her shadows' life is D2's, monstats' 376% of a monster's life at her level and 15% more a skill level, as
// the Druid's summons take theirs. HOR-5213: Fade's curse resistance shortens a monster's curse on her.
import { describe, expect, test } from 'vitest';
// The kits first, as the game loads them: a class's file alone comes back round to them.
import '../src/game/skills.ts';
import { masterLife, shadowLife } from '../src/game/classes/assassin.ts';
import { petLife } from '../src/game/classes/druid.ts';
import { cursePlayer, newPlayerAfflictions } from '../src/game/playerAfflictions.ts';
import type { World } from '../src/game/types.ts';

describe("her shadows' life (HOR-5212)", () => {
  test("376% of a monster's life at her level, 15% more a D2 level", () => {
    expect(shadowLife(99, 1)).toBe(petLife(376, 99));
    // monlvl.txt's L-HP at 99 is 964, a monstats HP point 4 of this game's life.
    expect(Math.round(shadowLife(99, 1))).toBe(14_499);
    expect(shadowLife(99, 20)).toBeCloseTo(shadowLife(99, 1) * 3.85);
    // A level-30 hero's shadow stands at hers.
    expect(shadowLife(30, 1)).toBe(petLife(376, 30));
  });

  test("the Master's is a maxed Warrior's, far past the 700 it had", () => {
    expect(masterLife(99)).toBe(shadowLife(99, 20));
    expect(masterLife(99)).toBeGreaterThan(50_000);
  });
});

describe("Fade's curse resistance (HOR-5213)", () => {
  // A curse already on her, so the cast's flash and sound (a new curse's) don't play.
  const cursed = (curseResist?: number) => {
    const world = { afflictions: { ...newPlayerAfflictions(), amplify: 1, decrepify: 1 }, player: { curseResist } } as unknown as World;
    return world;
  };

  test("a monster's curse lasts its full length without it", () => {
    const world = cursed();
    cursePlayer(world, 'amplify');
    expect(world.afflictions.amplify).toBe(6);
  });

  test('and that much less with it', () => {
    const amplified = cursed(82);
    cursePlayer(amplified, 'amplify');
    expect(amplified.afflictions.amplify).toBeCloseTo(6 * 0.18);
    const decrepit = cursed(82);
    cursePlayer(decrepit, 'decrepify');
    expect(decrepit.afflictions.decrepify).toBeCloseTo(5 * 0.18);
    // D2 holds one curse at a time: the new one ends the other.
    expect(decrepit.afflictions.amplify).toBe(0);
  });
});
