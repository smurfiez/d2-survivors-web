// HOR-2134: with the waves (HOR-3067) a tier's time measures the build, and a fast clear opens tiers past the next:
// under 3:30 three, under 5:00 two, else one (rules.ts tierJump), the tiers skipped counted cleared. The game's ladder
// takes it (terror.ts tierCleared, win.ts winAtFall), the cleared screen says it, and the climb record and the service's
// walk hold her chain to it from the step's own time (climb.ts stepReach); a replay never jumps.
import { simRandom } from '../src/game/simRandom.ts';
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { bankHero, type Save } from '../src/game/meta.ts';
import { freshTierHero, openTerror, terrorOf, tierCleared } from '../src/game/terror.ts';
import { winAtFall } from '../src/game/win.ts';
import { openedLine } from '../src/game/endLines.ts';
import { addStep, claim, reachOf, stepReach, walk, type Climb } from '../src/leaderboard/climb.ts';
import { clearReach, FAST_CLEARS, MAX_TIER, tierJump } from '../src/leaderboard/rules.ts';
import { seedRandom } from './random.ts';

const save = (): Save => {
  const s = {
    version: 13,
    gold: 0,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: { sorceress: 'hell' },
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass: {},
    stockByClass: {},
    gambleByClass: {},
  } as Save;
  bankHero(s, freshTierHero('sorceress'));
  openTerror(s, 'sorceress');
  return s;
};

describe('how many tiers a clear opens (HOR-2134)', () => {
  test('under 3:30 three, under 5:00 two, else one; the skipped ones count cleared, never past the top', () => {
    expect(FAST_CLEARS).toEqual([
      { under: 210, jump: 3 },
      { under: 300, jump: 2 },
    ]);
    expect([99, 209, 210, 299, 300, 600].map(tierJump)).toEqual([3, 3, 2, 2, 1, 1]);
    expect(clearReach(5, 200)).toBe(7);
    expect(clearReach(5, 250)).toBe(6);
    expect(clearReach(5, 400)).toBe(5);
    expect(clearReach(MAX_TIER, 100)).toBe(MAX_TIER);
  });

  test('the ladder: a fast clear of tier 1 opens tier 4, tiers 2 and 3 cleared; a slow one the next', () => {
    seedRandom(1);
    const s = save();
    expect(tierCleared(s, 'sorceress', 1, simRandom, 200)).toEqual({ best: 3, open: 4 });
    expect(terrorOf(s, 'sorceress')).toMatchObject({ open: 4, best: 3, cleared: 3 });
    expect(terrorOf(s, 'sorceress')!.offers.every((o) => o.tier === 4)).toBe(true);
    expect(tierCleared(s, 'sorceress', 4, simRandom, 280)).toEqual({ best: 5, open: 6 });
    expect(tierCleared(s, 'sorceress', 6, simRandom, 420)).toEqual({ best: 6, open: 7 });
    // With no time (a caller from before the waves), the next tier.
    expect(tierCleared(s, 'sorceress', 7)).toEqual({ best: 7, open: 8 });
  });

  test("the boss's fall takes the tier's time, and the cleared screen says a fast clear; a replay jumps nothing", () => {
    seedRandom(2);
    const s = save();
    const run = { cls: 'sorceress' as const, difficulty: 'hell' as const, time: 9000, continuedAt: null, tier: 1, counts: true, snapshot: () => freshTierHero('sorceress') };
    const won = winAtFall(s, { ...run, tierTime: 190 });
    expect(won).toMatchObject({ kind: 'tier', tier: 1, best: 3, open: 4 });
    expect(openedLine(won as { tier: number; open: number })).toBe('Terror 4 is open, 3 tiers ahead.');
    expect(openedLine({ tier: 4, open: 5 })).toBe('Terror 5 is open.');
    expect(openedLine({ tier: 2, open: 4, replay: true })).toBe('A replay opens no tier. Terror 4 stays open.');
    const slow = winAtFall(s, { ...run, tier: 4, tierTime: 500 });
    expect(slow).toMatchObject({ best: 4, open: 5 });
  });
});

describe("the climb's walk holds her chain to what the clear's time opened", () => {
  const HERO = 'h_0123456789abcdef';
  const record = (steps: { t: number; s: number; p?: 1 }[]): Climb => {
    const climb: Climb = { hero: HERO, base: claim(HERO, 0, 0), steps: [] };
    let clock = 1000;
    let date = 1_761_350_000;
    for (const step of steps) {
      clock += step.s;
      date += step.s;
      addStep(climb, { t: step.t, c: clock, s: step.s, a: date, ...(step.p && { p: step.p }) });
    }
    return climb;
  };
  const from = (climb: Climb) => ({ reach: 0, c: 0, a: 0, h: climb.base.h, dn: 0 });

  test('a fast clear of 1 (3:20) holds tiers 2 and 3, so tier 4 is no gap; after a slow one it is', () => {
    const fast = record([
      { t: 1, s: 200 },
      { t: 4, s: 400 },
    ]);
    const walked = walk(from(fast), fast);
    expect([...walked.why]).toEqual([]);
    expect(walked.end.reach).toBe(4);
    expect(reachOf(fast)).toBe(4);
    const slow = record([
      { t: 1, s: 400 },
      { t: 4, s: 400 },
    ]);
    expect([...walk(from(slow), slow).why]).toEqual(['gap']);
  });

  test("a replay's fast clear holds its own tier alone; its mark can't be taken off without breaking the fingerprints", () => {
    expect(stepReach({ t: 3, s: 150, p: 1 })).toBe(3);
    expect(stepReach({ t: 3, s: 150 })).toBe(5);
    expect(stepReach({ t: 3, s: 150, x: 1 })).toBe(0);
    const replayed = record([
      { t: 1, s: 400 },
      { t: 1, s: 150, p: 1 },
      { t: 4, s: 400 },
    ]);
    expect([...walk(from(replayed), replayed).why]).toEqual(['gap']);
    const forged = structuredClone(replayed);
    delete forged.steps[1].p;
    expect([...walk(from(forged), forged).why]).toContain('hash');
  });

  test('folded, the stretch reaches what its clears opened', () => {
    const steps = Array.from({ length: 60 }, (_, i) => ({ t: 1 + 3 * i, s: 200 }));
    const long = record(steps);
    expect(long.fold).toBeDefined();
    expect(reachOf(long)).toBe(1 + 3 * 59 + 2);
    expect([...walk(from(long), long).why]).toEqual([]);
  });
});
