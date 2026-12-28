// The balance harness's --to-act N (HOR-216, HOR-287): the driver stops as the run leaves Act N through its portal,
// not as it enters it. Game.ts travel() turns world.act to the next act while still 'travel', so the driver tests the
// act last in play.
import { describe, expect, test } from 'vitest';
import { leavingAct } from '../tools/harness/driver.ts';

/**
 * A run's travel through one portal as the driver sees it, every check: the old act first, then the new one once
 * director.nextAct has run, all while 'travel'. `played` stays the act last in play (0-based, as world.act).
 */
const stopsLeaving = (played: number, toAct: number | undefined) => leavingAct('travel', played, toAct);

describe('leavingAct', () => {
  test('never stops while playing or on another screen', () => {
    for (const state of ['playing', 'levelUp', 'character', 'loading', 'paused']) expect(leavingAct(state, 4, 1)).toBe(false);
  });

  test('without --to-act, travel goes on', () => {
    for (let act = 0; act < 5; act++) expect(stopsLeaving(act, undefined)).toBe(false);
  });

  test('--to-act 2 from Act I plays Act II: it goes on leaving Act I and stops leaving Act II', () => {
    expect(stopsLeaving(0, 2)).toBe(false);
    expect(stopsLeaving(1, 2)).toBe(true);
  });

  test('--to-act N equal to the start act stops leaving it (--to-act 1, --from-act 4 --to-act 4)', () => {
    expect(stopsLeaving(0, 1)).toBe(true);
    expect(stopsLeaving(3, 4)).toBe(true);
  });

  test('--from-act 4 --to-act 5 plays Act V: it goes on leaving Act IV', () => {
    expect(stopsLeaving(3, 5)).toBe(false);
    expect(stopsLeaving(4, 5)).toBe(true);
  });

  test('a run already past --to-act stops at its first portal', () => {
    expect(stopsLeaving(3, 2)).toBe(true);
  });

  test('the act travel turns to mid-way is not the act last in play', () => {
    // Leaving Act I for Act II with --to-act 2: once nextAct has run world.act reads Act II (1), which the old check
    // (world.act + 1 >= toAct) took for leaving it. The driver keeps the act last in play, Act I (0).
    const worldActMidTravel = 1;
    const played = 0;
    expect(leavingAct('travel', worldActMidTravel, 2)).toBe(true);
    expect(leavingAct('travel', played, 2)).toBe(false);
  });
});
