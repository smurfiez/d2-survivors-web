// The pacing check (HOR-447): the pace review's targets judged on hand-built runs (tools/harness/targets.ts), and the
// per-run measures it reads them with (tools/harness/curves.ts). The bands are tuned by later tickets, so verdicts are
// checked against each target's own band rather than today's numbers.
import { describe, expect, test } from 'vitest';
import { actLife, actPace, bossLevel, buildFull, evolutions, fieldHit, levelAt, levelReached, stood, type CurveRun, type MinuteRow } from '../tools/harness/curves.ts';
import type { HitTally, ProbeAct } from '../tools/harness/summary.ts';
import { ALL_ARMS, ARMS, armsNamed, bandText, evaluate, judge, medianOf, QUICK, RETURNING_RANKS, rounded, table, TARGETS, textOf, type ArmRuns, type Judged, type Target } from '../tools/harness/targets.ts';
import { MAX_EXTRA_RANKS, POWER_UPS, type PowerUpId } from '../src/game/meta.ts';

/** Every act of a hand-built run is six minutes of world time. */
const ACT = 360;

interface Shape {
  /** By the run's acts in order (from `first`): raw P/T, lives lost a minute, kills a minute, the boss fight's seconds (null: it didn't die), her level over the field as the act ended, the field's hit, melee's share of what hit her. */
  pt?: number[];
  lives?: number[];
  kills?: number[];
  boss?: (number | null)[];
  gap?: number[];
  hit?: number[];
  melee?: number[];
  /** Level-ups as [world seconds, her level then]. */
  picks?: [number, number][];
  reason?: string;
  buildFullAt?: number | null;
  /** Chests that evolved a skill, as [world seconds, run act]; unset is a run with the chest log and no evolution. */
  evolved?: [number, number][];
  /** World seconds of each death. */
  deaths?: number[];
  /** The run act it started at (a checkpoint's), and how many it played. */
  first?: number;
  acts?: number;
  afk?: number;
}

/** A run of `s`'s shape: each act's probe tally, one minute row as it ends, and its hit tally. */
function run(id: string, s: Shape = {}): CurveRun {
  const first = s.first ?? 1;
  const count = s.acts ?? 5;
  const acts: (ProbeAct | null)[] = [];
  const perMinute: MinuteRow[] = [];
  const hits: HitTally[] = [];
  for (let act = first; act < first + count; act++) {
    const i = act - first;
    const start = (act - 1) * ACT;
    const end = act * ACT;
    const minutes = (end - start) / 60;
    const fight = s.boss?.[i];
    acts[act - 1] = {
      act,
      start,
      end,
      levelIn: 1,
      levelOut: 10,
      killsIn: 0,
      killsOut: (s.kills?.[i] ?? 300) * minutes,
      dealt: {},
      taken: {},
      damageTaken: (s.lives?.[i] ?? 0.2) * 100 * minutes,
      maxLifeSum: 100 * (end - start),
      seconds: end - start,
      deaths: (s.deaths ?? []).filter((t) => t >= start && t < end).length,
      boss: { name: 'Boss', at: end - 60, killed: fight === null ? null : end - 60 + (fight ?? 40) },
    };
    // P/T from one minute: raw dealt × her life × mitigation (1 here) over the arriving life × its hit = raw / 100.
    perMinute.push({ minute: end / 60, act, level: 20 + (s.gap?.[i] ?? 5), maxLife: 100, damage: 50, takenRaw: 50, raw: 100 * (s.pt?.[i] ?? 1), arrivedLife: 1000, monsterHit: s.hit?.[i] ?? 10, monsterLevel: 20, kills: 0 });
    const melee = s.melee?.[i] ?? 0.1;
    hits.push({ act, damage: 100, count: 10, cursed: 0, aura: 0, kind: { melee: 100 * melee, missile: 100 * (1 - melee) }, rank: {}, situation: {}, close: {} });
  }
  const lastEnd = (first + count - 1) * ACT;
  return {
    id,
    cls: 'sorceress',
    build: 'smart',
    mode: 'kite',
    difficulty: 'normal',
    run: 1,
    minutes: 60,
    realSeconds: 0,
    error: null,
    fromAct: first,
    end: { reason: s.reason ?? 'victory', act: first + count - 1, time: Math.min(lastEnd, ...(s.deaths ?? [])), level: 70, kills: 0, buildFullAt: s.buildFullAt === undefined ? 1700 : s.buildFullAt },
    probe: { acts, deaths: (s.deaths ?? []).map((t) => ({ t, act: Math.floor(t / ACT) + 1, level: 10, killer: 'arrow (missile)' })), levels: [] },
    perMinute,
    hits,
    picks: (s.picks ?? [[90, 10], [300, 20], [1500, 48]]).map(([t, level]) => ({ t, level })),
    chests: (s.evolved ?? []).map(([t, act]) => ({ t, act, level: 30, actBoss: false, lines: ['Fire Bolt evolved into Fire Ball!', '30 gold'] })),
    ...(s.afk && { afk: s.afk }),
  };
}

const target = (id: string) => TARGETS.find((t) => t.id === id)!;
const row = (judged: Judged[], id: string) => judged.find((j) => j.target.id === id)!;
/** A row's values, as judged (rounded as they print). */
const values = (judged: Judged[], id: string) => row(judged, id).parts.map((p) => p.value);

describe('judge', () => {
  const band = { min: 18, max: 22 };

  test('inside the band a PASS, outside it by `near` or less a WARN, past that a FAIL', () => {
    expect(judge(18, band, 1)).toBe('PASS');
    expect(judge(22, band, 1)).toBe('PASS');
    expect(judge(23, band, 1)).toBe('WARN');
    expect(judge(17, band, 1)).toBe('WARN');
    expect(judge(24, band, 1)).toBe('FAIL');
    expect(judge(23, band, 0)).toBe('FAIL');
  });

  test('nothing measured fails; never is later than any', () => {
    expect(judge(NaN, band, 1)).toBe('FAIL');
    expect(judge(Infinity, { min: 600 }, 30)).toBe('PASS');
    expect(judge(Infinity, { max: 1980 }, 90)).toBe('FAIL');
  });

  test('a WARN at the edge of `near` despite floating point', () => {
    expect(judge(rounded('lives', 0.13), { min: 0.15 }, 0.02)).toBe('WARN');
  });
});

describe('how values print', () => {
  test('rounded to their unit, so the verdict is the printed number\'s', () => {
    expect(rounded('clock', 89.6)).toBe(90);
    expect(rounded('share', 0.249)).toBe(0.25);
    expect(rounded('pt', 1.996)).toBe(2);
    expect(rounded('gap', -0.4)).toBe(0);
    expect(Object.is(rounded('gap', -0.4), -0)).toBe(false);
    expect(rounded('clock', Infinity)).toBe(Infinity);
  });

  test('in their words', () => {
    expect(textOf('clock', 90)).toBe('1:30');
    expect(textOf('clock', Infinity)).toBe('never');
    expect(textOf('gap', 18)).toBe('+18');
    expect(textOf('gap', -6)).toBe('-6');
    expect(textOf('share', 0.25)).toBe('25%');
    expect(textOf('change', 0.4)).toBe('+40%');
    expect(textOf('times', 1.6)).toBe('×1.6');
    expect(textOf('act', 4)).toBe('Act IV');
    expect(textOf('pt', NaN)).toBe('-');
  });

  test("a band in words, or the target's own", () => {
    const t = (o: Partial<Target>): Target => ({ id: 't', measure: 't', arms: ['fresh'], band: {}, near: 0, unit: 'level', parts: () => [], ...o });
    expect(bandText(t({ band: { min: 18, max: 22 } }))).toBe('18-22');
    expect(bandText(t({ band: { max: 8 }, unit: 'gap' }))).toBe('at most +8');
    expect(bandText(t({ band: { min: 0.8, max: 2 }, unit: 'pt' }))).toBe('0.8-2.0');
    expect(bandText(t({ band: { min: 30, max: 90 }, unit: 'seconds' }))).toBe('30-90 s');
    expect(bandText(t({ band: { min: 90, max: 180 }, unit: 'clock' }))).toBe('1:30-3:00');
    expect(bandText(t({ band: { min: 600 }, unit: 'clock', text: 'from 10:00' }))).toBe('from 10:00');
  });

  test('the median keeps never and leaves out nothing measured', () => {
    expect(medianOf([1, NaN, 3, Infinity])).toBe(3);
    expect(medianOf([Infinity, Infinity])).toBe(Infinity);
    expect(medianOf([1, 2])).toBe(1.5);
    expect(medianOf([NaN])).toBeNaN();
  });
});

describe("a run's measures (curves.ts)", () => {
  test('her level at a moment and as a boss arrives, from the level-ups she took', () => {
    const r = run('r', { picks: [[90, 10], [300, 20], [301, 22]] });
    expect(levelAt(r, 300)).toBe(20);
    expect(levelAt(r, 10)).toBe(1);
    // Act I's boss arrives a minute before its end (300 s).
    expect(bossLevel(r, 1)).toBe(20);
    expect(bossLevel(r, 9)).toBeNaN();
    expect(levelReached(r, 10)).toBe(90);
    expect(levelReached(r, 21)).toBe(301);
    expect(levelReached(r, 99)).toBeNaN();
  });

  test('the build full: a Baal kill without it is later than any, a death without it unknown', () => {
    expect(buildFull(run('r', { buildFullAt: 1500 }))).toBe(1500);
    expect(buildFull(run('r', { buildFullAt: null }))).toBe(Infinity);
    expect(buildFull(run('r', { buildFullAt: null, reason: 'died' }))).toBeNaN();
    const older = run('r');
    delete older.end!.buildFullAt;
    expect(buildFull(older)).toBeNaN();
  });

  test('evolutions from the chest log, none without it', () => {
    expect(evolutions(run('r', { evolved: [[240, 1], [700, 2]] }))).toEqual([
      { t: 240, act: 1 },
      { t: 700, act: 2 },
    ]);
    expect(evolutions(run('r'))).toEqual([]);
    expect(evolutions({ ...run('r'), chests: undefined })).toBeNull();
  });

  test("her level over her monsters at the act's median minute, steadier than its end", () => {
    const r = run('r', { gap: [19] });
    r.perMinute!.push({ minute: 1, act: 1, level: 8, maxLife: 100, damage: 0, monsterLevel: 2 }, { minute: 3, act: 1, level: 17, maxLife: 100, damage: 0, monsterLevel: 6 });
    r.perMinute!.sort((a, b) => a.minute - b.minute);
    expect(actLife(r, 1)!.gap).toBe(19);
    expect(actLife(r, 1)!.midGap).toBe(11);
  });

  test("the field's hit: the act's minutes' average", () => {
    const r = run('r', { hit: [11, 20, 20, 25, 33] });
    r.perMinute!.push({ minute: 3, act: 1, level: 10, maxLife: 100, damage: 0, monsterHit: 13 });
    expect(fieldHit(r, 1)).toBe(12);
    expect(fieldHit(r, 5)).toBe(33);
    expect(fieldHit(r, 7)).toBeNaN();
  });

  test('power over threat, raw: dealt × life × mitigation over the arriving life × its hit', () => {
    const r = run('r', { pt: [16.7] });
    expect(actPace(r, 1)!.pt).toBeCloseTo(16.7);
    // Half of every hit taken off: twice the effective life.
    r.perMinute![0].takenRaw = 100;
    expect(actPace(r, 1)!.pt).toBeCloseTo(33.4);
    expect(actPace(r, 1)!.kills).toBe(300);
    expect(actPace(r, 1)!.boss).toBe(40);
    expect(actPace(r, 6)).toBeNull();
  });

  test('how long she stood still before she died, or never', () => {
    const died = run('r', { first: 2, acts: 1, afk: 2, deaths: [ACT + 75], reason: 'died' });
    expect(stood(died)!.diedAfter).toBe(75);
    expect(stood(run('r', { first: 2, acts: 4, afk: 2 }))!.diedAfter).toBe(Infinity);
  });
});

describe('the arms', () => {
  test('the fresh arm plays first, as the others start from its checkpoints; --quick plays it alone, one run a class', () => {
    expect(ARMS[0].id).toBe('fresh');
    expect(new Set(ARMS.map((a) => a.id)).size).toBe(ARMS.length);
    expect(QUICK).toEqual([{ ...ARMS[0], runs: 1 }]);
  });

  test('--quick stays fresh Normal alone; --arms plays the arms named, as the full check does, in its order', () => {
    expect(QUICK.map((a) => a.id)).toEqual(['fresh']);
    expect(QUICK[0].args).toContain('normal');
    expect(armsNamed(['fresh-hell', 'fresh-nightmare'])).toEqual([ARMS.find((a) => a.id === 'fresh-nightmare'), ARMS.find((a) => a.id === 'fresh-hell')]);
    expect(() => armsNamed(['fresh-purgatory'])).toThrow(/no such arm: fresh-purgatory/);
  });

  test("the fresh Nightmare and Hell arms (HOR-483): full kiting runs with gear, 2 a class, by the kit she comes in with", () => {
    const args = (id: string) => ARMS.find((a) => a.id === id)!.args;
    expect(args('fresh-nightmare')).toEqual(['--difficulties', 'nightmare', '--equip', '--carry', 'replay']);
    expect(args('fresh-hell')).toEqual(['--difficulties', 'hell', '--equip', '--carry', 'replay']);
    expect(args('fresh-nightmare-naked')).toEqual(['--difficulties', 'nightmare', '--equip', '--bare']);
    expect(args('fresh-hell-naked')).toEqual(['--difficulties', 'hell', '--equip', '--bare']);
    expect(args('fresh-hell-endgame')).toEqual(['--difficulties', 'hell', '--equip', '--carry', 'endgame']);
    for (const arm of ARMS.filter((a) => a.id.startsWith('fresh-'))) {
      expect(arm.runs).toBe(2);
      expect(arm.args).not.toContain('--from-act');
    }
    // The naked arms carry nothing, so they have no carried gear to wait for.
    expect(TARGETS.filter((t) => t.arms[0] === 'fresh-hell-naked').map((t) => t.id)).toEqual(['pt-fresh-hell-naked', 'deaths-fresh-hell-naked', 'levels-fresh-hell-naked']);
    expect(TARGETS.some((t) => t.id === 'gear-wait-fresh-hell-endgame')).toBe(true);
  });

  test("the returning player's arms (HOR-1318): the continued and AFK arms from checkpoints again, with a typical save's ranks", () => {
    const ids = ['continued', 'afk-hell', 'afk-nightmare', 'afk-2', 'afk-5'];
    for (const id of ids) {
      const arm = ARMS.find((a) => a.id === id)!;
      const back = ARMS.find((a) => a.id === `${id}-returning`)!;
      expect(back.args, id).toEqual([...arm.args, '--ranks', RETURNING_RANKS]);
      expect(back.runs, id).toBe(arm.runs);
      expect(back.args, id).toContain('--from-act');
    }
    expect(ARMS.filter((a) => a.id.endsWith('-returning')).map((a) => a.id).sort()).toEqual(ids.map((id) => `${id}-returning`).sort());
    // The ranks as matrix.ts --ranks reads them: every ware once, whole ranks within its range, and ranks past the
    // maximum only on a ware at it that has them (no cap: the user, 21 Oct).
    const parts = RETURNING_RANKS.split(',').map((part) => /^([a-zA-Z]+)=(\d+)(?:\+(\d+))?$/.exec(part)!);
    expect(parts.every(Boolean)).toBe(true);
    expect(parts.map((m) => m[1]).sort()).toEqual(Object.keys(POWER_UPS).sort());
    for (const [, id, whole, extra] of parts) {
      const def = POWER_UPS[id as PowerUpId];
      expect(Number(whole), id).toBeLessThanOrEqual(def.maxRank);
      if (!extra) continue;
      expect(def.endless, id).toBeTruthy();
      expect(Number(whole), id).toBe(def.maxRank);
      expect(Number(extra), id).toBeLessThanOrEqual(MAX_EXTRA_RANKS);
    }
  });

  test('every target reads arms the check plays (the rewarded twins, HOR-1638, by --arms)', () => {
    const ids = new Set(ALL_ARMS.map((a) => a.id));
    for (const t of TARGETS) for (const arm of t.arms) expect(ids.has(arm), `${t.id}: ${arm}`).toBe(true);
    expect(new Set(TARGETS.map((t) => t.id)).size).toBe(TARGETS.length);
  });
});

describe("the bands are the user's goal of 18 Oct, 20:07 (HOR-1145)", () => {
  test("the bot's death limits: fresh Normal and continued at most 40%, fresh Nightmare and Hell at most 50%", () => {
    expect(target('deaths').band).toEqual({ min: 0.1, max: 0.4 });
    for (const id of ['deaths-continued', 'deaths-saved-hero']) expect(target(id).band, id).toEqual({ min: 0.1, max: 0.4 });
    for (const id of ['deaths-fresh-nightmare', 'deaths-fresh-hell', 'deaths-fresh-hell-endgame']) expect(target(id).band, id).toEqual({ min: 0.1, max: 0.5 });
  });

  test("past Normal no P/T floor (the goal took 0.6-0.98), and gearless and the naked starts reported (HOR-659)", () => {
    for (const id of ['pt-nightmare', 'pt-hell', 'pt-nightmare-saved-hero', 'pt-hell-saved-hero', 'pt-fresh-nightmare', 'pt-fresh-hell']) expect(target(id).band, id).toEqual({ max: 1.6 });
    for (const id of ['deaths-gearless', 'pt-gearless', 'deaths-fresh-nightmare-naked', 'pt-fresh-hell-naked']) {
      expect(target(id).band, id).toEqual({});
      expect(bandText(target(id)), id).toBe('reported');
    }
  });

  test('the AFK rows are the hard gate: dead within 1:30 past Normal, 3:00 on it, every one', () => {
    // The balance gate's (HOR-2215) first, as its career's heroes; then the full check's, judged when --arms plays them.
    expect(TARGETS.filter((t) => t.gate).map((t) => t.id)).toEqual(['still-hell', 'still-terror', 'afk-normal', 'afk-hell', 'afk-hard', 'afk-returning', 'afk-cain']);
    for (const t of TARGETS.filter((t) => t.gate)) expect(t.band, t.id).toEqual({ min: 1 });
  });
});

describe('evaluate', () => {
  // Andariel arrives at 5:00 and Baal at 29:00 in these runs.
  const fresh = [
    run('a', { picks: [[80, 10], [290, 20], [1500, 48]], pt: [16.7, 16.7, 33.4, 33.4, 83.5] }),
    run('b', { picks: [[100, 10], [280, 21], [1500, 50]], pt: [16.7, 18.4, 33.4, 35, 90] }),
    run('c', { picks: [[120, 10], [300, 30], [1500, 66]], pt: [16.7, 20, 40, 40, 100] }),
  ];

  test('only the targets whose arms were played: --quick judges the fresh arm alone', () => {
    const judged = evaluate({ fresh }, 16.7);
    const ids = judged.map((j) => j.target.id);
    expect(ids).toContain('andariel');
    expect(ids).toContain('early-deaths');
    for (const id of ['pt-gearless', 'deaths-gearless', 'afk-start', 'afk-normal', 'afk-hell', 'pt-nightmare', 'replay']) expect(ids).not.toContain(id);
    expect(evaluate({}, 16.7)).toEqual([]);
  });

  test('Andariel and Baal: the median of her level as each arrives', () => {
    const judged = evaluate({ fresh }, 16.7);
    expect(values(judged, 'andariel')).toEqual([21]);
    expect(row(judged, 'andariel').verdict).toBe(judge(21, target('andariel').band, target('andariel').near));
    expect(values(judged, 'baal')).toEqual([50]);
    expect(row(judged, 'baal').runs).toBe(3);
  });

  test("P/T by act against the anchor, an act outside its band in bold, the row its worst act's", () => {
    const judged = evaluate({ fresh }, 16.7);
    expect(values(judged, 'pt-fresh')).toEqual([1, 1.1, 2, 2.1, 5.39]);
    const pt = row(judged, 'pt-fresh');
    const t = target('pt-fresh');
    const verdicts = pt.parts.map((p) => judge(p.value, t.band, t.near));
    expect(pt.parts.map((p) => p.verdict)).toEqual(verdicts);
    expect(pt.verdict).toBe(verdicts.includes('FAIL') ? 'FAIL' : verdicts.includes('WARN') ? 'WARN' : 'PASS');
    for (const p of pt.parts) expect(pt.value.includes(`**${p.label} ${p.text}**`)).toBe(p.verdict !== 'PASS');
    // On another anchor, the same runs read half as strong.
    expect(values(evaluate({ fresh }, 33.4), 'pt-fresh')[0]).toBe(0.5);
  });

  test("the build full counts a Baal kill without it as later, and leaves out a death without it", () => {
    const runs = [run('a', { buildFullAt: 1500 }), run('b', { buildFullAt: 1600 }), run('c', { buildFullAt: null }), run('d', { buildFullAt: null, reason: 'died' })];
    const full = row(evaluate({ fresh: runs }, 16.7), 'build-full');
    expect(full.parts[0].value).toBe(1600);
    expect(full.parts[0].runs).toBe(3);
    expect(full.value).toBe('26:40 (2 of 4 filled)');
  });

  test('the first evolution, a run without one later than any; the last evolution\'s act', () => {
    const runs = [run('a', { evolved: [[240, 1], [600, 2]] }), run('b', { evolved: [[700, 2], [1300, 4]] }), run('c')];
    const judged = evaluate({ fresh: runs }, 16.7);
    expect(values(judged, 'first-evolution')).toEqual([700]);
    expect(values(judged, 'last-evolution')).toEqual([3]);
  });

  test('her level over her monsters, lives, kills and boss fights by act', () => {
    const runs = [run('a', { gap: [18, 24, 26, 28, 13], lives: [0.16, 0.07, 0.08, 0.26, 0.07], kills: [254, 445, 527, 519, 465], boss: [45, 18, 14, 10, null] })];
    const judged = evaluate({ fresh: runs }, 16.7);
    expect(values(judged, 'over-field')).toEqual([18, 24, 26, 28, 13]);
    expect(values(judged, 'lives')).toEqual([0.07, 0.08, 0.26, 0.07]);
    expect(row(judged, 'lives').parts.map((p) => p.label)).toEqual(['II', 'III', 'IV', 'V']);
    expect(values(judged, 'kills')).toEqual([254, 445, 527, 519, 465]);
    // Baal didn't die: nothing to say of his fight.
    expect(values(judged, 'boss').slice(0, 4)).toEqual([45, 18, 14, 10]);
    expect(values(judged, 'boss')[4]).toBeNaN();
    expect(row(judged, 'boss').verdict).toBe('FAIL');
  });

  test("melee's share sums the damage over the runs; the field's hit is Act V's over Act I's", () => {
    const runs = [run('a', { melee: [0.1, 0.2, 0.3, 0.4, 0.5], hit: [10, 12, 14, 16, 30] }), run('b', { melee: [0.5, 0.2, 0.3, 0.4, 0.5], hit: [12, 12, 14, 16, 34] })];
    const judged = evaluate({ fresh: runs }, 16.7);
    expect(values(judged, 'melee')).toEqual([0.3, 0.2, 0.3, 0.4, 0.5]);
    expect(values(judged, 'hit-growth')).toEqual([2.9]);
    expect(row(judged, 'hit-growth').value).toBe('×2.9 (11 → 32)');
  });

  test('runs that die by arm, and deaths in the first 3 minutes over both', () => {
    const gearless = [run('a', { reason: 'died', deaths: [100] }), run('b', { reason: 'died', deaths: [1300] }), run('c'), run('d')];
    const withGear = [run('e', { reason: 'died', deaths: [1400] }), run('f'), run('g'), run('h')];
    const judged = evaluate({ fresh: withGear, gearless }, 16.7);
    expect(values(judged, 'deaths')).toEqual([0.25]);
    expect(row(judged, 'deaths').value).toBe('25% (1 of 4)');
    expect(values(judged, 'deaths-gearless')).toEqual([0.5]);
    expect(values(judged, 'early-deaths')).toEqual([1]);
    expect(values(evaluate({ fresh: withGear }, 16.7), 'early-deaths')).toEqual([0]);
  });

  test('standing still: seconds to her death from Act I, and the share dead within the limit later on', () => {
    const afk1 = [run('a', { afk: 1, acts: 1, deaths: [18], reason: 'died' }), run('b', { afk: 1, acts: 1, deaths: [30], reason: 'died' }), run('c', { afk: 1, acts: 1, deaths: [90], reason: 'died' })];
    const afk2 = [run('a', { first: 2, acts: 1, afk: 2, deaths: [ACT + 60], reason: 'died' }), run('b', { first: 2, acts: 1, afk: 2, deaths: [ACT + 200], reason: 'died' }), run('c', { first: 2, acts: 4, afk: 2 })];
    const afk5 = [run('a', { first: 5, acts: 1, afk: 5, deaths: [4 * ACT + 30], reason: 'died' })];
    // A hero who died kiting Nightmare never stood in Hell: she isn't counted.
    const afkHell = [run('a', { first: 5, acts: 11, afk: 11, deaths: [10 * ACT + 80], reason: 'died' }), run('b', { first: 5, acts: 3, afk: 11, deaths: [7 * ACT - 10], reason: 'died' })];
    const judged = evaluate({ fresh, 'afk-1': afk1, 'afk-2': afk2, 'afk-5': afk5, 'afk-hell': afkHell }, 16.7);
    expect(values(judged, 'afk-start')).toEqual([30]);
    expect(row(judged, 'afk-start').value).toBe('30 s (1 of 3 past 60 s)');
    expect(values(judged, 'afk-normal')).toEqual([0.33, 1]);
    expect(row(judged, 'afk-normal').parts[0].note).toBe('1 of 3, median 3:20, 1 stood to the end');
    expect(values(judged, 'afk-hell')).toEqual([1]);
    expect(row(judged, 'afk-hell').parts[0].runs).toBe(1);
  });

  test("a returning player standing still (HOR-1318): Normal's limit of 3:00, Nightmare's and Hell's of 1:30, an act each", () => {
    const afk2 = [run('a', { first: 2, acts: 1, afk: 2, deaths: [ACT + 170], reason: 'died' }), run('b', { first: 2, acts: 1, afk: 2, deaths: [ACT + 190], reason: 'died' })];
    const afk5 = [run('a', { first: 5, acts: 1, afk: 5, deaths: [4 * ACT + 30], reason: 'died' })];
    const afkNm = [run('a', { first: 5, acts: 2, afk: 6, deaths: [5 * ACT + 100], reason: 'died' }), run('b', { first: 5, acts: 2, afk: 6, deaths: [5 * ACT + 80], reason: 'died' })];
    const afkHell = [run('a', { first: 5, acts: 11, afk: 11, deaths: [10 * ACT + 80], reason: 'died' }), run('b', { first: 5, acts: 3, afk: 11, deaths: [7 * ACT - 10], reason: 'died' })];
    const judged = evaluate({ 'afk-2-returning': afk2, 'afk-5-returning': afk5, 'afk-nightmare-returning': afkNm, 'afk-hell-returning': afkHell }, 16.7);
    const afk = row(judged, 'afk-returning');
    expect(afk.parts.map((p) => [p.label, p.value])).toEqual([
      ['II', 0.5],
      ['V', 1],
      ['NM', 0.5],
      ['Hell', 1],
    ]);
    expect(afk.verdict).toBe('FAIL');
    expect(afk.parts[3].runs).toBe(1);
    // Without all four of her arms played, the row isn't judged.
    expect(evaluate({ 'afk-hell-returning': afkHell }, 16.7).some((j) => j.target.id === 'afk-returning')).toBe(false);
  });

  test("a returning player's continued run: the continued arm's rows, her own", () => {
    const pt = [80, 16.7, 25, 23.4, 26.7, 28.4, 28.4, 18.4, 21.7, 16.7, 20];
    const back = [run('a', { first: 5, acts: 11, pt }), run('b', { first: 5, acts: 11, pt, reason: 'died', deaths: [12 * ACT] })];
    const judged = evaluate({ 'continued-returning': back }, 16.7);
    expect(values(judged, 'pt-nightmare-continued-returning')).toEqual([1, 1.5, 1.4, 1.6, 1.7]);
    expect(values(judged, 'pt-hell-continued-returning')).toEqual([1.7, 1.1, 1.3, 1, 1.2]);
    expect(values(judged, 'deaths-continued-returning')).toEqual([0.5]);
    expect(judged.some((j) => j.target.id === 'pt-nightmare')).toBe(false);
  });

  test("continued: P/T by each difficulty's act, and whether its first act is its hardest", () => {
    // From Normal's Act V (run act 5) through a continued Nightmare (6-10) and Hell (11-15).
    const pt = [80, 16.7, 25, 23.4, 26.7, 28.4, 28.4, 18.4, 21.7, 16.7, 20];
    const continued = [run('a', { first: 5, acts: 11, pt }), run('b', { first: 5, acts: 11, pt })];
    const judged = evaluate({ fresh, continued }, 16.7);
    expect(values(judged, 'pt-nightmare')).toEqual([1, 1.5, 1.4, 1.6, 1.7]);
    expect(values(judged, 'pt-hell')).toEqual([1.7, 1.1, 1.3, 1, 1.2]);
    const hardest = row(judged, 'first-act-hardest');
    expect(hardest.parts.map((p) => [p.label, p.value])).toEqual([
      ['Nightmare', -0.4],
      ['Hell', 0.7],
    ]);
    expect(hardest.parts[1].note).toBe('I 1.70, IV 1.00');
    expect(hardest.parts.map((p) => p.verdict)).toEqual(['PASS', 'FAIL']);
  });

  test("the saved hero (HOR-530): P/T and act boss fights by each difficulty's act, and deaths past Normal alone", () => {
    const pt = [80, 16.7, 25, 23.4, 26.7, 28.4, 28.4, 18.4, 21.7, 16.7, 20];
    const boss = [40, 20, 30, 60, 90, 100, 45, 50, 60, 70, 80];
    const saved = [
      run('a', { first: 5, acts: 11, pt, boss }),
      run('b', { first: 5, acts: 11, pt, boss, reason: 'died', deaths: [13 * ACT + 10] }),
      run('c', { first: 5, acts: 1, pt, boss, reason: 'died', deaths: [4 * ACT + 10] }),
    ];
    const judged = evaluate({ 'saved-hero': saved }, 16.7);
    expect(judged.map((j) => j.target.id)).toEqual(['pt-nightmare-saved-hero', 'boss-nightmare-saved-hero', 'pt-hell-saved-hero', 'boss-hell-saved-hero', 'deaths-saved-hero']);
    expect(values(judged, 'pt-nightmare-saved-hero')).toEqual([1, 1.5, 1.4, 1.6, 1.7]);
    expect(row(judged, 'pt-nightmare-saved-hero').parts.map((p) => p.verdict)).toEqual(['PASS', 'PASS', 'PASS', 'PASS', 'WARN']);
    expect(values(judged, 'boss-nightmare-saved-hero')).toEqual([20, 30, 60, 90, 100]);
    expect(values(judged, 'boss-hell-saved-hero')).toEqual([45, 50, 60, 70, 80]);
    // Run c died in Normal's Act V, before the saved hero's start: it isn't one of hers.
    expect(row(judged, 'deaths-saved-hero').value).toBe('33% (1 of 3)');
  });

  test("the returning player's P/T against the fresh hero's, act by act", () => {
    const replay = [run('a', { pt: [20.04, 16.7, 16.7, 33.4, 83.5] })];
    const judged = evaluate({ fresh: [fresh[0]], replay }, 16.7);
    expect(values(judged, 'replay')).toEqual([0.2, 0, -0.5, 0, 0]);
    expect(row(judged, 'replay').parts.map((p) => p.verdict)).toEqual(['PASS', 'PASS', 'FAIL', 'PASS', 'PASS']);
  });

  test("a fresh Nightmare or Hell arm: P/T by act, deaths, her level at 3, 6 and 12 minutes, her carried gear's wait", () => {
    const waited = (waits: [number, number | null, number | null][]) => waits.map(([from, on, off]) => ({ name: 'x', rarity: 'rare', slot: 'head', req: 25, level: 1, from, on, off }));
    const runs = [
      { ...run('a', { pt: [19.2, 19.2, 38.4, 19.2, 19.2], picks: [[100, 5], [300, 9], [700, 25]] }), waited: waited([[0, 120, null], [0, 240, null], [400, 900, null]]) },
      { ...run('b', { pt: [9.6, 19.2, 38.4, 19.2, 19.2], picks: [[150, 4], [360, 11], [720, 27]], reason: 'died', deaths: [800] }), waited: waited([[0, 600, null], [0, null, 300], [0, null, null]]) },
    ];
    const judged = evaluate({ 'fresh-hell': runs }, 19.2);
    expect(judged.map((j) => j.target.id)).toEqual(['pt-fresh-hell', 'deaths-fresh-hell', 'levels-fresh-hell', 'gear-wait-fresh-hell']);
    expect(values(judged, 'pt-fresh-hell')).toEqual([0.75, 1, 2, 1, 1]);
    // The geared veteran's band, at most 1.6 since the user's 20:07 goal (HOR-1145; HOR-530's was 1.0-1.6): Act III's 2
    // is past it, Act I's 0.75 no longer; the naked arm's is reported (HOR-659), the endgame kit's at most 2.0.
    expect(row(judged, 'pt-fresh-hell').parts.map((p) => p.verdict)).toEqual(['PASS', 'PASS', 'FAIL', 'PASS', 'PASS']);
    expect(row(evaluate({ 'fresh-hell-naked': runs }, 19.2), 'pt-fresh-hell-naked').verdict).toBe('PASS');
    expect(row(evaluate({ 'fresh-hell-naked': runs }, 19.2), 'pt-fresh-hell-naked').band).toBe('reported');
    expect(row(evaluate({ 'fresh-hell-endgame': runs }, 19.2), 'pt-fresh-hell-endgame').band).toBe('at most 2.0');
    // Fresh Nightmare and Hell die in no more than half their runs (the goal's "≤ 50%"): 1 of 2 is a PASS.
    expect(row(judged, 'deaths-fresh-hell').value).toBe('50% (1 of 2)');
    expect(row(judged, 'deaths-fresh-hell').verdict).toBe('PASS');
    // The run that died at 13:20 still counts at 12:00.
    expect(row(judged, 'levels-fresh-hell').parts.map((p) => [p.label, p.value])).toEqual([
      ['3:00', 5],
      ['6:00', 10],
      ['12:00', 26],
    ]);
    expect(row(judged, 'levels-fresh-hell').verdict).toBe('PASS');
    // Carried items only (worn by 0:10): 2:00, 4:00, 10:00 and one never on; the one taken off while waiting left out.
    const wait = row(judged, 'gear-wait-fresh-hell');
    expect(wait.parts[0].value).toBe(420);
    expect(wait.value).toBe('7:00 (4 items in 2 runs, 1 never on)');
    expect(wait.verdict).toBe('FAIL');
    expect(evaluate({ 'fresh-hell': [{ ...run('c'), waited: [] }] }, 19.2).find((j) => j.target.id === 'gear-wait-fresh-hell')!.parts[0].value).toBe(0);
    // A run that ended before the minute gives no level for it.
    const short = run('d', { acts: 1, reason: 'died', deaths: [200] });
    expect(row(evaluate({ 'fresh-nightmare': [short] }, 19.2), 'levels-fresh-nightmare').parts.map((p) => p.runs)).toEqual([1, 0, 0]);
  });

  test('nothing to measure is a FAIL', () => {
    const judged = evaluate({ fresh: [] }, 16.7);
    expect(row(judged, 'andariel').verdict).toBe('FAIL');
    expect(row(judged, 'andariel').value).toBe('-');
    expect(row(judged, 'pt-fresh').verdict).toBe('FAIL');
  });
});

describe('table', () => {
  test("every target judged in a row, with main's value beside it when there is one", () => {
    const runs: ArmRuns = { fresh: [run('a', { gap: [18, 24, 26, 28, 13] })] };
    const judged = evaluate(runs, 16.7);
    const plain = table(judged).split('\n');
    expect(plain[0]).toBe('| Measure | Arm | Runs | Now | Target | Verdict |');
    expect(plain.length).toBe(judged.length + 2);
    expect(plain.find((l) => l.includes("Her level minus her monsters'"))).toMatch(/\| fresh \| 1 \| \*\*I \+18\*\*.* \| at most \+8 \| FAIL \|$/);
    const withMain = table(judged, judged).split('\n');
    expect(withMain[0]).toBe('| Measure | Arm | Runs | Now | Main | Target | Verdict |');
    // Main's value plain, with its verdict.
    expect(withMain.find((l) => l.includes("Her level minus her monsters'"))).toContain('| I +18, II +24, III +26, IV +28, V +13 (FAIL) |');
  });
});
