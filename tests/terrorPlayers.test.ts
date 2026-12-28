// The Terror tiers' /players (HOR-547, HOR-531's spec §2.1, "the teeth"), flat from the act's first second since the balance batch
// (a continued run's D2 /players 8): D2's 8 at tier 1, then one more a tier from tier 2 (HOR-1140; the climb was from tier 11), with
// D2's ×(n+1)/2 life and +6.25% damage a player read past its table, and no more experience (nor drops) past 8.
import { describe, expect, test } from 'vitest';
import { ACT_LENGTH } from '../src/game/acts/index.ts';
import { CONTINUED_PLAYERS, D2_MAX_PLAYERS, MAX_PLAYERS, PAST_8_FROM, playersAt, playersDamage, playersExperience, playersLife, tierPlayersTop } from '../src/game/difficulty.ts';
import { tierRun } from '../src/game/terror.ts';

/** A tier run of `tier`, `seconds` into its act. */
const at = (tier: number | null, seconds: number) => playersAt({ difficulty: 'hell', time: 1000 + seconds, actStart: 1000, ...(tier !== null && { terror: tierRun(tier) }) });

describe("the tiers' /players top", () => {
  test("D2's 8 at tier 1, then one more a tier from tier 2 (HOR-1140)", () => {
    expect([1, 2, 3, 4, 10, 11, 12, 20].map(tierPlayersTop)).toEqual([8, 9, 10, 11, 17, 18, 19, 27]);
    expect(MAX_PLAYERS).toBe(6);
    expect(D2_MAX_PLAYERS).toBe(8);
    expect(PAST_8_FROM).toBe(2);
  });

  test("a tier plays at its top from the first second, never under D2's 8 (HOR-872)", () => {
    for (const tier of [1, 3, 12]) {
      const top = Math.max(CONTINUED_PLAYERS, tierPlayersTop(tier));
      for (const s of [0, 60, ACT_LENGTH - 1, ACT_LENGTH + 90]) expect(at(tier, s)).toBe(top);
    }
    expect(at(12, 0)).toBe(tierPlayersTop(12));
    // A run continued past Baal plays at D2's 8 from the first second too (HOR-928).
    expect(playersAt({ difficulty: 'nightmare', time: 1000, actStart: 1000, pastBaal: 1 })).toBe(CONTINUED_PLAYERS);
    expect(CONTINUED_PLAYERS).toBe(D2_MAX_PLAYERS);
    // Any other Hell run still climbs to phase-2's 6.
    expect(at(null, 0)).toBe(1);
    expect(at(null, ACT_LENGTH)).toBe(MAX_PLAYERS);
  });

  test("past 8: D2's ×(n+1)/2 life and +6.25% damage a player, read past its table; no more experience", () => {
    expect(playersLife(8)).toBe(4.5);
    expect(playersLife(10)).toBe(5.5);
    expect(playersDamage('hell', 8)).toBeCloseTo(1.4375, 10);
    expect(playersDamage('hell', 10)).toBeCloseTo(1.5625, 10);
    expect(playersExperience(8)).toBe(4.5);
    expect(playersExperience(10)).toBe(4.5);
    expect(playersExperience(5)).toBe(3);
  });
});
