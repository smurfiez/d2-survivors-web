// The balance axes' rows (HOR-2215, tools/harness/axisRows.ts): the builds axis plays every ladder archetype as a bot
// plan, reads them off the ladder's source, and ranks and explains them from the records.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { ARCHETYPES } from '../tools/balance/ladder.ts';
import { warlockInstalled } from '../src/game/classes/warlockInstalled.ts';
import { archetypesIn, immunity, lowQuarter, PLAN_OF, verdictOf, whyDied } from '../tools/harness/axisRows.ts';
import { buildFor } from '../tools/harness/builds.ts';
import type { CurveRun } from '../tools/harness/curves.ts';

const LADDER = readFileSync(fileURLToPath(new URL('../tools/balance/ladder.ts', import.meta.url)), 'utf8');

describe("the builds axis's archetypes", () => {
  test("it reads every archetype off the ladder's source, as the ladder lists them", () => {
    // The Warlock's only where he's installed (HOR-4429), as the ladder drops him.
    expect(archetypesIn(LADDER).filter((a) => a.cls !== 'warlock' || warlockInstalled)).toEqual(ARCHETYPES.map((a) => ({ cls: a.cls, id: a.id, name: a.name })));
  });

  test('every archetype has a bot plan in builds.ts (an archetype the ladder adds needs one before the axis plays it)', () => {
    const missing = ARCHETYPES.filter((a) => !buildFor(a.cls, PLAN_OF[a.id] ?? a.id)).map((a) => `${a.cls}:${a.id}`);
    expect(missing).toEqual([]);
  });
});

describe('the scorecard', () => {
  test("a bottom quarter: never NaN, and a hero who stood to the end is the top", () => {
    const low = lowQuarter([5, 1, 8, 2, 7, 3, 6, 4, NaN, Infinity]);
    expect([1, 2, 3].map(low)).toEqual([true, true, true]);
    expect([4, 8, Infinity, NaN].map(low)).toEqual([false, false, false, false]);
    expect(lowQuarter([])(0)).toBe(false);
  });

  test('two low reads are underperforming; progress alone points at the bot, damage alone at a build that lives on the rest', () => {
    expect(verdictOf(['progress', 'push'])).toBe('**underperforming**');
    expect(verdictOf(['progress'])).toBe('the bot or its gear?');
    expect(verdictOf(['damage'])).toBe('low damage, lives on the rest');
    expect(verdictOf(['survival'])).toBe('low survival');
    expect(verdictOf([])).toBe('');
  });
});

describe("the rows' reads", () => {
  const blow = (who: string, element: string, oneShot: boolean, rank: string | null) => ({ who, element, oneShot, rank, mods: [], what: null, amount: 0, life: 0, maxLife: 0, burst: 0, burstHits: 0, burstBySame: 0, burstHitsBySame: 0 });
  const run = (deaths: unknown[], tiers: unknown[] = []) => ({ probe: { acts: [], deaths, levels: [] }, tiers }) as unknown as CurveRun;

  test('why a build dies: its one-shots, the elites, the elements and the killers', () => {
    const died = whyDied([
      run([{ t: 1, act: 1, level: 1, killer: 'a', cause: blow('Burning Soul', 'lightning', true, 'normal') }]),
      run([
        { t: 2, act: 1, level: 1, killer: 'b', cause: blow('Burning Soul', 'lightning', false, 'champion') },
        { t: 3, act: 1, level: 1, killer: 'c', cause: blow('Venom Lord', 'fire', true, 'unique') },
        { t: 4, act: 1, level: 1, killer: 'd' },
      ]),
    ]);
    expect(died.deaths).toBe(4);
    expect(died.oneShot).toBeCloseTo(2 / 3);
    expect(died.elite).toBeCloseTo(2 / 3);
    expect(died.elements).toEqual(['lightning 67%', 'fire 33%']);
    expect(died.killers).toEqual(['Burning Soul 2', 'Venom Lord 1']);
  });

  test("the immunity tally sums a push's tiers in the range, by their full damage", () => {
    const tier = (n: number, full: number, immune: number, resisted: number) => ({ tier: n, immunity: { full, immune, resisted, elites: { immune: { kills: 1, alive: 40 }, other: { kills: 2, alive: 40 } } } });
    const rs = [run([], [tier(1, 100, 10, 20), tier(2, 300, 30, 0)]), run([], [tier(7, 1000, 0, 0)])];
    const low = immunity(rs, 1, 5);
    expect(low).toMatchObject({ tiers: 2, immune: 0.1, resisted: 0.05, immuneElites: 2, immuneElite: 40, otherElite: 20 });
    expect(immunity(rs).tiers).toBe(3);
    expect(immunity([]).immune).toBeNaN();
    // A tier whose tally went Infinity (null in the record: an act boss's doom, before the probe left it out) is left out.
    const broken = { tier: 3, immunity: { full: null, immune: 50, resisted: null, elites: { immune: { kills: 0, alive: 0 }, other: { kills: 0, alive: 0 } } } };
    expect(immunity([run([], [tier(1, 100, 10, 20), broken])])).toMatchObject({ tiers: 1, immune: 0.1 });
  });
});
