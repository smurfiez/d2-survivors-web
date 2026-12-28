// Uber Tristram's clear on the Ladder (HOR-6643): it has no waves (the three Prime Evils come at once), so neither the
// service's tier floor of 90 s nor the climb's tier time holds it. Held to them, a 30 s clear was refused `time` and
// sent again for days, and its climb step left the hero's next clears `gap+clock`. A wave tier's clear is held as before.
import { describe, expect, test } from 'vitest';
import { addStep, claim, walk, type Climb } from '../src/leaderboard/climb.ts';
import { recordFlags, sentFlags, timeFits } from '../src/leaderboard/integrity.ts';
import { refusals, type LegitContext } from '../src/leaderboard/legit.ts';
import { FINALE_ACT_NAME } from '../src/leaderboard/record.ts';
import { clearReach, TIER_TIME_FLOOR } from '../src/leaderboard/rules.ts';
import { tierRun } from './leaderboardFixture.ts';

const ctx: LegitContext = { releases: null, tables: null, now: Date.parse('2026-11-05T10:00:00Z'), acceptDev: false };
const finale = (time: number, flags: RunRecord['flags'] = []) => tierRun(80, time, { act: FINALE_ACT_NAME, flags });
type RunRecord = ReturnType<typeof tierRun>;

describe("the service's time", () => {
  test("an Uber Tristram clear of 30 s is taken; a wave tier's isn't", () => {
    expect(timeFits(finale(30))).toBe(true);
    expect(recordFlags(finale(30))).not.toContain('time');
    expect(refusals(finale(30), ctx)).not.toContain('time');
    expect(refusals(tierRun(80, 30), ctx)).toContain('time');
    expect(refusals(tierRun(80, TIER_TIME_FLOOR), ctx)).not.toContain('time');
  });

  test("the `time` flag a build before the fix set on it is dropped; a wave tier's stays", () => {
    expect(sentFlags(finale(30, ['time', 'gear']))).toEqual(['gear']);
    expect(refusals(finale(30, ['time']), ctx)).not.toContain('time');
    expect(sentFlags(tierRun(80, 30, { flags: ['time'] }))).toEqual(['time']);
  });
});

describe("the climb's walk", () => {
  const HERO = 'h_0123456789abcdef';
  const record = (steps: { t: number; s: number }[]): Climb => {
    const climb: Climb = { hero: HERO, base: claim(HERO, 0, 0), steps: [] };
    let clock = 1000;
    let date = 1_761_350_000;
    for (const step of steps) {
      clock += step.s;
      date += step.s;
      addStep(climb, { t: step.t, c: clock, s: step.s, a: date });
    }
    return climb;
  };
  const from = (climb: Climb) => ({ reach: 0, c: 0, a: 0, h: climb.base.h, dn: 0 });

  test("the record's own Uber Tristram clear of 30 s holds, and raises the chain as the game's ladder rose", () => {
    const climb = record([
      { t: 1, s: 400 },
      { t: 2, s: 30 },
    ]);
    const own = walk(from(climb), climb, { finale: true });
    expect([...own.why]).toEqual([]);
    expect(own.end.reach).toBe(clearReach(2, 30));
    // A wave tier's 30 s clear is `clock`, as before.
    expect([...walk(from(climb), climb).why]).toEqual(['clock']);
  });

  test('only its own: a 30 s clear before it is still held to a tier', () => {
    const climb = record([
      { t: 1, s: 30 },
      { t: 2, s: 400 },
    ]);
    expect([...walk(from(climb), climb, { finale: true }).why]).toContain('clock');
  });
});
