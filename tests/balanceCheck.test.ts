// The balance check (HOR-2673, tools/harness/check.ts): how it reads a run, what it calls broken or moved, and that its
// fixed heroes and baseline stay in step with the game's classes.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { BUILDS } from '../tools/harness/builds.ts';
import { CHECK_ARMS, heroesHash, judge, rowOf, summarize, type ArenaRow, type CheckRow, type CheckSummary, type GuardRow } from '../tools/harness/checkRows.ts';

const arm = (id: string) => CHECK_ARMS.find((a) => a.id === id)!;
const HEROES = fileURLToPath(new URL('../tools/harness/heroes/', import.meta.url));

describe('a run as the check reads it', () => {
  test("a fresh hero's start", () => {
    const r = rowOf(arm('start'), 1, { cls: 'amazon', realSeconds: 4, end: { reason: 'time limit', act: 2, time: 720.4, level: 18, kills: 900 }, probe: { deaths: [] } } as any);
    expect(r).toMatchObject({ arm: 'start', cls: 'amazon', seconds: 720, level: 18, act: 2, kills: 900, deaths: 0 });
  });

  test('a tier from a saved hero counts from her start, and its kills are the tier\'s', () => {
    const record = { cls: 'barbarian', end: { reason: 'run over', time: 6935.8, level: 94, act: 11, kills: 3913 }, fromSave: { time: 6336 }, tiers: [{ tier: 25, start: 6336, end: 6936, kills: 3900, outcome: 'died' }], probe: { deaths: [] } };
    expect(rowOf(arm('tier25'), 2, record as any)).toMatchObject({ seconds: 600, kills: 3900, deaths: 1, cleared: false, tierMinutes: 10 });
    const cleared = { ...record, end: { ...record.end, reason: 'victory' }, tiers: [{ ...record.tiers[0], end: 6636, outcome: 'cleared' }] };
    expect(rowOf(arm('tier25'), 2, cleared as any)).toMatchObject({ deaths: 0, cleared: true, tierMinutes: 5 });
  });

  test('an errored run is a row with its first line', () => {
    expect(rowOf(arm('hell'), 1, { cls: 'druid', error: 'stuck: nothing moved\n  at x' } as any)).toMatchObject({ error: 'stuck: nothing moved', reason: 'error' });
  });
});

const row = (a: string, cls: string, seed: number, over: Partial<CheckRow> = {}): CheckRow => ({ arm: a as CheckRow['arm'], cls, seed, reason: 'time limit', seconds: 600, deaths: 0, kills: 6000, level: 90, act: 11, realSeconds: 10, ...over });
const META = { commit: 'abc', made: '2026-10-29T00:00:00Z', heroes: 'h1' };

describe('standing still', () => {
  test('a hero who outlives the arm counts at its cap, and one dead within 1:30 is counted', () => {
    const rows = [row('still-hell', 'paladin', 1, { deaths: 1, seconds: 40 }), row('still-hell', 'paladin', 2, { seconds: 180 })];
    const s = summarize(rows, [], META);
    expect(s.classes.paladin['still-hell']).toMatchObject({ alive: 110, deadBy90: 1, runs: 2 });
  });
});

describe('the verdict', () => {
  const arena: ArenaRow[] = [
    { archetype: 'frenzy', cls: 'barbarian', stage: 'hell', kills: 20, boss: 800 },
    { archetype: 'meteor', cls: 'sorceress', stage: 'hell', kills: 40, boss: 700 },
  ];
  const rows = (alive = 60) =>
    ['amazon', 'barbarian', 'sorceress'].flatMap((cls) => [
      row('start', cls, 1, { level: 18, seconds: 720 }),
      row('tier1', cls, 1, { cleared: true, tierMinutes: 3.5 }),
      row('still-hell', cls, 1, { deaths: 1, seconds: alive }),
      row('still-hell', cls, 2, { deaths: 1, seconds: alive }),
    ]);
  const base = { ...summarize(rows(), arena, META), build: '20261029.3' } as CheckSummary;

  test('the same numbers: nothing broken, nothing moved', () => {
    const findings = judge(summarize(rows(), arena, META), rows(), base);
    expect(findings).toEqual([]);
  });

  test('an errored run and a class that never clears tier 1 are broken', () => {
    const now = rows().map((r) => (r.arm === 'tier1' && r.cls === 'amazon' ? { ...r, cleared: false, deaths: 1 } : r));
    now.push(row('hell', 'druid', 1, { error: 'stuck', reason: 'error' }));
    const kinds = judge(summarize(now, arena, META), now, base).filter((f) => f.kind === 'BROKEN').map((f) => f.text);
    expect(kinds).toEqual(['hell druid seed 1: stuck', 'tier1 amazon: never cleared Terror\'s first tier (the baseline cleared 1 of 1)']);
  });

  test("a class whose baseline lost tier 1 now and then isn't broken for losing it", () => {
    const lost = rows().map((r) => (r.arm === 'tier1' && r.cls === 'amazon' ? { ...r, cleared: false, deaths: 1 } : r));
    const shaky = { ...summarize(lost, arena, META), build: '20261029.3' } as CheckSummary;
    expect(judge(summarize(lost, arena, META), lost, shaky).filter((f) => f.kind === 'BROKEN')).toEqual([]);
  });

  test("a build whose damage is gone is broken; a class that moved is listed once, not build by build", () => {
    const now = [{ ...arena[0], kills: 4 }, { ...arena[1], boss: 900 }];
    const findings = judge(summarize(rows(), now, META), rows(), base);
    expect(findings.filter((f) => f.kind === 'BROKEN').map((f) => f.text)).toEqual(['arena hell frenzy (barbarian): kills ×0.20, its damage gone']);
    expect(findings.filter((f) => f.kind === 'MOVED').map((f) => f.text)).toEqual(['arena hell barbarian: kills ×0.20 over its builds', 'arena hell sorceress: boss damage ×1.29 over its builds']);
  });

  test('the guard: monsters that hit softer everywhere read as one line; a build that moved apart from it as its own', () => {
    const guard = (x: number, frenzy = x): GuardRow[] =>
      ['amazon', 'barbarian', 'sorceress'].flatMap((cls) => ['hell', 'terror20'].map((stage) => ({ archetype: cls === 'barbarian' ? 'frenzy' : cls, cls, stage, normal: 10 * (cls === 'barbarian' ? frenzy : x), champion: 4 * (cls === 'barbarian' ? frenzy : x), unique: 2 * (cls === 'barbarian' ? frenzy : x), actBoss: 1 * (cls === 'barbarian' ? frenzy : x) })));
    const was = { ...summarize(rows(), arena, META, guard(1)), build: '20261029.3' } as CheckSummary;
    expect(judge(summarize(rows(), arena, META, guard(1.43)), rows(), was).map((f) => f.text)).toEqual([
      'guard hell over every class: blows to die ×1.43: the heroes stand longer (standing still got easier)',
      'guard terror20 over every class: blows to die ×1.43: the heroes stand longer (standing still got easier)',
    ]);
    expect(judge(summarize(rows(), arena, META, guard(1, 0.7)), rows(), was).map((f) => f.text)).toEqual(['guard hell barbarian: blows to die ×0.70 over its builds', 'guard terror20 barbarian: blows to die ×0.70 over its builds']);
  });

  test('standing still longer for every class is news over all of them; one class alone is not', () => {
    const findings = judge(summarize(rows(90), arena, META), rows(90), base).map((f) => f.text);
    expect(findings).toEqual(['still-hell over every class: seconds alive 60 → 90 (×1.50): standing still got easier']);
    const one = rows().map((r) => (r.arm === 'still-hell' && r.cls === 'amazon' ? { ...r, seconds: 170 } : r));
    expect(judge(summarize(one, arena, META), one, base).filter((f) => f.text.includes('amazon'))).toEqual([]);
  });

  test("one class's kills a minute are news only past what seeds do to them", () => {
    const tier = (kills: number) => rows().concat(['amazon', 'barbarian', 'sorceress'].map((cls) => row('tier25', cls, 1, { kills: cls === 'amazon' ? kills : 4000, cleared: true, tierMinutes: 8 })));
    const was = { ...summarize(tier(4000), arena, META), build: '20261029.3' } as CheckSummary;
    expect(judge(summarize(tier(5200), arena, META), tier(5200), was).filter((f) => f.text.startsWith('tier25 amazon'))).toEqual([]);
    expect(judge(summarize(tier(8000), arena, META), tier(8000), was).map((f) => f.text)).toContain('tier25 amazon: kills a minute 400 → 800 (×2.00)');
  });

  test('no baseline: only what is broken on its own, and a note', () => {
    const findings = judge(summarize(rows(), arena, META), rows(), null);
    expect(findings.map((f) => f.kind)).toEqual(['NOTE']);
  });

  test('a baseline played on other heroes is noted', () => {
    const findings = judge(summarize(rows(), arena, { ...META, heroes: 'h2' }), rows(), base);
    expect(findings.map((f) => f.kind)).toEqual(['NOTE']);
  });
});

// The classes live plays, whose heroes and baseline the check keeps: the seven, until a live build has D2R's Warlock
// (HOR-4429) and the baseline is played on a D2R install's heroes.
const LIVE_CLASSES = Object.keys(BUILDS).filter((cls) => cls !== 'warlock');

describe('the fixed heroes and the baseline', () => {
  test('every class has a hero as Hell first starts and as Hell\'s Baal fell, its own', () => {
    for (const cls of LIVE_CLASSES) {
      for (const point of ['hell', 'terror']) {
        const file = `${HEROES}${cls}-${point}.json`;
        expect(existsSync(file), `${cls}-${point}.json: npm run balance:check -- --heroes --classes ${cls}`).toBe(true);
        const hero = JSON.parse(readFileSync(file, 'utf8'));
        expect(hero.meta).toMatchObject({ cls, difficulty: 'career', act: point });
        expect(hero.checkpoint.version).toBeTypeOf('number');
      }
    }
  });

  test('the baseline was played on these heroes, every class and both arena stages', () => {
    const base = JSON.parse(readFileSync(`${HEROES}baseline.json`, 'utf8')) as CheckSummary;
    expect(base.heroes, 'the heroes changed: save a new baseline on the live build (npm run balance:check -- --save-baseline <build>)').toBe(heroesHash(HEROES));
    expect(base.build).toMatch(/^\d{8}\.\d+$/);
    // Every class, and the Warlock beside them where the release's extraction had him (D2R's: the 20261216.2 baseline).
    expect(Object.keys(base.classes).filter((cls) => cls !== 'warlock').sort()).toEqual([...LIVE_CLASSES].sort());
    expect(new Set(base.arena.map((r) => r.stage))).toEqual(new Set(['hell', 'terror4']));
    expect(new Set(base.guard.map((r) => r.stage))).toEqual(new Set(['hell', 'terror1', 'terror20']));
  });
});
