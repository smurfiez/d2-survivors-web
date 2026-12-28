// What the hero drops stays dropped until she has truly left it (HOR-692, HOR-639): kiting about the field, she
// passed back over it within a step or two and picked it straight back up.
import { describe, expect, test } from 'vitest';
import { walkedOnto } from '../src/game/dropGuard.ts';
import { BASE_SPEED } from '../src/game/player.ts';

// pickups.ts's walk-onto reach: the hero's radius (player.ts, 12) and ITEM_REACH (10).
const REACH = 22;

/** Walks her from the item out to `away` and back onto it at the base pace, a frame at a time; whether she took it. */
function outAndBack(away: number, dt = 1 / 60) {
  const p = { dropped: true };
  let d = 0;
  for (; d < away; d += BASE_SPEED * dt) if (walkedOnto(p, d, REACH)) return true;
  for (; d > 0; d -= BASE_SPEED * dt) if (walkedOnto(p, d, REACH)) return true;
  return walkedOnto(p, 0, REACH);
}

describe('a dropped item, walked away from and back onto', () => {
  test('a second of kiting out and back leaves it on the floor', () => {
    expect(outAndBack(BASE_SPEED * 0.5)).toBe(false);
    expect(outAndBack(BASE_SPEED * 1)).toBe(false);
  });

  test('walking well away from it and coming back picks it up, as any other', () => {
    expect(outAndBack(BASE_SPEED * 2)).toBe(true);
  });
});
