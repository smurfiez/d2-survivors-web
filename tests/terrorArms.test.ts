// The Terror tiers in the pacing check (HOR-836): the tier arms and their rows (tools/harness/targets.ts), judged on
// hand-built tier runs, and the affixes they play being ones the game would roll (src/game/terrorAffixes.ts).
import { describe, expect, test } from 'vitest';
import { validAffixes } from '../src/game/terrorAffixes.ts';
import type { CurveRun, MinuteRow } from '../tools/harness/curves.ts';
import type { ProbeAct, TierPlayed } from '../tools/harness/summary.ts';
import { ARMS, armsNamed, evaluate, TARGETS, TERROR_AFFIXES, type Judged } from '../tools/harness/targets.ts';

/** A tier run is six minutes of world time, started at Hell's Baal's 100th minute. */
const START = 6000;
const TIER = 360;

interface Shape {
  /** The act it played (1-5): the probe numbers it as Hell's, run act 10 + act. */
  act: number;
  pt?: number;
  kills?: number;
  boss?: number | null;
  died?: boolean;
  /** A climb's tiers: the tier she died on, after clearing the ones before. */
  reached?: number;
  heroLevel?: number;
}

function tierRun(id: string, s: Shape): CurveRun {
  const runAct = 10 + s.act;
  const acts: (ProbeAct | null)[] = [];
  const end = START + TIER;
  acts[runAct - 1] = {
    act: runAct,
    start: START,
    end,
    levelIn: 90,
    levelOut: 91,
    killsIn: 0,
    killsOut: (s.kills ?? 400) * (TIER / 60),
    dealt: {},
    taken: {},
    damageTaken: 100,
    maxLifeSum: 100 * TIER,
    seconds: TIER,
    deaths: s.died ? 1 : 0,
    boss: { name: 'Boss', at: end - 60, killed: s.boss === null ? null : end - 60 + (s.boss ?? 45) },
  } as ProbeAct;
  // P/T from one minute: raw dealt × her life × mitigation (1 here) over the arriving life × its hit = raw / 100.
  const perMinute: MinuteRow[] = [{ minute: end / 60, act: runAct, level: 91, maxLife: 100, damage: 50, takenRaw: 50, raw: 100 * (s.pt ?? 1), arrivedLife: 1000, monsterHit: 10, monsterLevel: 86, kills: 0 }];
  const reached = s.reached ?? 1;
  const tiers: TierPlayed[] = Array.from({ length: reached }, (_, i) => ({
    tier: i + 1,
    act: s.act,
    affixes: ['fire'],
    start: START + i * TIER,
    end: START + (i + 1) * TIER,
    levelIn: 90,
    levelOut: 90,
    kills: (s.kills ?? 400) * (TIER / 60),
    outcome: i + 1 < reached ? 'cleared' : 'died',
  }));
  return {
    id,
    cls: 'sorceress',
    build: 'smart',
    mode: 'kite',
    difficulty: 'hell',
    run: 1,
    minutes: 20,
    realSeconds: 0,
    error: null,
    end: { reason: s.died ? 'died' : 'victory', act: runAct, time: end, level: 91, kills: 0, tier: reached, cleared: reached - 1 },
    probe: { acts, deaths: [], levels: [] },
    perMinute,
    terror: { tier: 1, act: s.act, affixes: ['fire'], climb: false, heroLevel: s.heroLevel ?? 90, hero: 'hero.json', notes: [] },
    tiers,
  };
}

const row = (judged: Judged[], id: string) => judged.find((j) => j.target.id === id)!;
const values = (judged: Judged[], id: string) => row(judged, id).parts.map((p) => p.value);

describe('the Terror arms', () => {
  test('play after the continued arm, whose runs past Hell\'s Baal keep the hero they start as', () => {
    const ids = ARMS.map((a) => a.id);
    for (const id of ['terror-1', 'terror-4', 'terror-4-worst', 'terror-climb']) expect(ids.indexOf(id as never)).toBeGreaterThan(ids.indexOf('continued'));
    expect(armsNamed(['terror-climb', 'terror-1']).map((a) => a.id)).toEqual(['terror-1', 'terror-climb']);
    const args = (id: string) => ARMS.find((a) => a.id === id)!.args;
    expect(args('terror-1')).toEqual(expect.arrayContaining(['--terror', '1', '--affixes', 'fire']));
    expect(args('terror-4-worst')).toEqual(expect.arrayContaining(['--terror', '4', '--affixes', 'strong,might']));
    expect(args('terror-climb')).toContain('--climb');
    expect(ARMS.find((a) => a.id === 'terror-climb')!.runs).toBe(1);
  });

  test('each arm\'s affixes are a roll its tier could give', () => {
    expect(validAffixes([...TERROR_AFFIXES['terror-1']], 1)).toBe(true);
    expect(validAffixes([...TERROR_AFFIXES['terror-4']], 4)).toBe(true);
    expect(validAffixes([...TERROR_AFFIXES['terror-4-worst']], 4)).toBe(true);
  });
});

describe('the Terror rows', () => {
  // Two runs of each act but Act V, one of which dies in Act II.
  const runs = [1, 1, 2, 2, 3, 3, 4, 4, 5].map((act, i) => tierRun(`t${i}`, { act, pt: 19.2 * (1 + act / 10), kills: 300 + act, died: i === 3 }));

  test('deaths, P/T, kills and the boss by the act each run played, P/T on the anchor', () => {
    const judged = evaluate({ 'terror-1': runs }, 19.2);
    expect(values(judged, 'deaths-terror-1')).toEqual([0.11]);
    expect(values(judged, 'pt-terror-1')).toEqual([1.1, 1.2, 1.3, 1.4, 1.5]);
    expect(row(judged, 'pt-terror-1').parts.map((p) => p.runs)).toEqual([2, 2, 2, 2, 1]);
    expect(values(judged, 'kills-terror-1')).toEqual([301, 302, 303, 304, 305]);
    expect(values(judged, 'boss-terror-1')).toEqual([45, 45, 45, 45, 45]);
    // Tier 1 has the spec's bands: 1.5 in Act V is past P/T's 1.4 by its noise.
    expect(row(judged, 'pt-terror-1').verdict).toBe('WARN');
    expect(row(judged, 'deaths-terror-1').verdict).toBe('PASS');
  });

  test("tier 4's deaths and P/T are reported, not judged", () => {
    const judged = evaluate({ 'terror-4': runs.map((r) => ({ ...r, end: { ...r.end!, reason: 'died' } })) }, 19.2);
    expect(values(judged, 'deaths-terror-4')).toEqual([1]);
    expect(row(judged, 'deaths-terror-4').verdict).toBe('PASS');
    expect(row(judged, 'deaths-terror-4').band).toBe('reported');
  });

  test('the climb: the tier reached, its median against tiers 4-10, and kills a minute over its tiers', () => {
    const climb = [2, 5, 6, 9].map((reached, i) => tierRun(`c${i}`, { act: 1, reached }));
    const judged = evaluate({ 'terror-climb': climb }, 19.2);
    expect(values(judged, 'climb-tier')).toEqual([6]);
    expect(row(judged, 'climb-tier').verdict).toBe('PASS');
    expect(values(judged, 'climb-kills')).toEqual([400]);
  });

  test("the continued arm reports the hero's level as Hell's Baal fell", () => {
    const continued = [{ ...tierRun('a', { act: 1 }), terrorHero: { level: 91, file: 'a' } }, { ...tierRun('b', { act: 1 }), terrorHero: { level: 89, file: 'b' } }, tierRun('c', { act: 1 })];
    const judged = evaluate({ continued }, 19.2);
    expect(values(judged, 'terror-hero')).toEqual([90]);
    expect(row(judged, 'terror-hero').parts[0].note).toBe('2 of 3 runs killed him');
    expect(TARGETS.filter((t) => t.arms.includes('terror-climb')).map((t) => t.id)).toEqual(['climb-tier', 'climb-kills']);
  });
});
