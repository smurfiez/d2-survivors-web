// HOR-5139: a Resurrect kept the poison, curse and chill that felled her, and the same dose killed her again within
// seconds. D2's death drops them; she comes back clean.
import { describe, expect, test } from 'vitest';
import { clearAfflictions, newPlayerAfflictions, playerPoisoned } from '../src/game/playerAfflictions.ts';
import type { World } from '../src/game/types.ts';

describe('a Resurrect clears what monsters left on her (HOR-5139)', () => {
  // The curse's overlay over her head, kept beside the world since HOR-3978, ends with it: heroCurseOverlay.test.ts.
  test('poison, curses, chill, freeze and auras go', () => {
    const afflictions = {
      ...newPlayerAfflictions(),
      poison: { dps: 400, left: 6 },
      chill: 3,
      frozen: 1,
      amplify: 4,
      conviction: 85,
      convictionLeft: 1,
      webbed: 2,
    };
    const world = { afflictions } as unknown as World;
    clearAfflictions(world);
    expect(playerPoisoned(world)).toBe(false);
    expect(world.afflictions).toEqual(newPlayerAfflictions());
    // The same object: whatever holds it sees her clean.
    expect(world.afflictions).toBe(afflictions);
  });
});
