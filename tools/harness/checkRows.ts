/**
 * The balance check's arms, rows and verdict (HOR-2673, check.ts): pure but for heroesHash, so tests/balanceCheck.test.ts holds them.
 *
 * The check asks what a release needs answered, each against the live build's numbers (the baseline):
 *  - is anything broken: a run that errors or sticks, a class that no longer clears Terror's first tier, a new hero who
 *    can't play, a build whose damage is gone (BROKEN, the only FAIL);
 *  - did a class or build get much stronger or weaker: the arena's kills and boss damage, a tier's clear time and kills
 *    a minute, tier 25's clears (MOVED, reported);
 *  - is standing still easier: seconds alive standing in Hell and in tier 1 (MOVED, reported).
 * Every bot run starts from the same fixed hero (tools/harness/heroes/) on a fixed seed, so the code is what differs.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RunRecord } from './summary.ts';

export type CheckArmId = 'start' | 'hell' | 'tier1' | 'tier25' | 'still-hell' | 'still-tier1';

export interface CheckArm {
  id: CheckArmId;
  what: string;
  /** A new level-1 hero on Normal, or the fixed hero's save: Hell's Act I as Nightmare's Baal kept her, or Terror. */
  from: 'fresh' | 'hell' | 'terror';
  /** The Terror tier her save opens (its only offer). */
  tier?: number;
  /** She stands still from the start, as an idle player does. */
  afk?: boolean;
  /** World minutes from her start. */
  minutes: number;
  seeds: number;
}

export const CHECK_ARMS: CheckArm[] = [
  { id: 'start', what: "a new hero's first 12 minutes of Normal", from: 'fresh', minutes: 12, seeds: 2 },
  { id: 'hell', what: "Hell's Act I, 10 minutes, as Nightmare's Baal kept her", from: 'hell', minutes: 10, seeds: 2 },
  { id: 'tier1', what: "Terror tier 1, the tiers' first offer", from: 'terror', tier: 1, minutes: 15, seeds: 2 },
  { id: 'tier25', what: 'Terror tier 25, the same hero: where classes part', from: 'terror', tier: 25, minutes: 15, seeds: 3 },
  { id: 'still-hell', what: "standing still in Hell's Act I, 3 minutes", from: 'hell', afk: true, minutes: 3, seeds: 4 },
  { id: 'still-tier1', what: 'standing still in tier 1, 3 minutes', from: 'terror', tier: 1, afk: true, minutes: 3, seeds: 4 },
];

/** The fixed heroes' hash (the folder's <class>-hell.json and <class>-terror.json): a baseline is comparable run for run only on the same ones. */
export function heroesHash(dir: string) {
  const h = createHash('sha256');
  for (const name of readdirSync(dir).filter((n) => /-(hell|terror)\.json$/.test(n)).sort()) h.update(name).update(readFileSync(join(dir, name)));
  return h.digest('hex').slice(0, 12);
}

/** The act (0-4) a tier run plays, by its seed: Act I, III, V in turn, so the arms see more than one roster. */
export const tierAct = (seed: number) => [0, 2, 4][(seed - 1) % 3];

/** The arena's stages (tools/balance/ladder.ts STAGES): the ladder's builds where players spend their time. */
export const ARENA_STAGES = ['hell', 'terror4'] as const;

export interface CheckRow {
  arm: CheckArmId;
  cls: string;
  seed: number;
  error?: string;
  /** An error the run's first play hit and its second didn't (check.ts plays an errored run once more). */
  firstError?: string;
  /** How it ended (driver.ts h.end.reason). */
  reason: string;
  /** World seconds played from her start. */
  seconds: number;
  deaths: number;
  kills: number;
  level: number;
  act: number;
  /** A tier arm's: whether its tier cleared, and in how many world minutes. */
  cleared?: boolean;
  tierMinutes?: number;
  realSeconds: number;
}

/** A run's record as the check reads it. */
export function rowOf(arm: CheckArm, seed: number, r: RunRecord & Record<string, any>): CheckRow {
  const base = { arm: arm.id, cls: r.cls, seed, realSeconds: r.realSeconds ?? 0, ...(r.firstError && { firstError: String(r.firstError).split('\n')[0] }) };
  if (r.error || !r.end) return { ...base, error: String(r.error ?? 'no end').split('\n')[0], reason: 'error', seconds: 0, deaths: 0, kills: 0, level: 0, act: 0 };
  const start = arm.from === 'fresh' ? 0 : (r.fromSave?.time ?? r.end.time - arm.minutes * 60);
  const tier = arm.from === 'terror' ? r.tiers?.[0] : undefined;
  const died = r.end.reason === 'died' || tier?.outcome === 'died';
  const row: CheckRow = {
    ...base,
    reason: r.end.reason,
    seconds: Math.max(0, Math.round(r.end.time - start)),
    deaths: Math.max(r.probe?.deaths?.length ?? 0, died ? 1 : 0),
    kills: tier?.kills ?? r.end.kills ?? 0,
    level: r.end.level ?? 0,
    act: r.end.act ?? 0,
  };
  if (tier && !arm.afk) Object.assign(row, { cleared: tier.outcome === 'cleared', tierMinutes: Math.round(((tier.end - tier.start) / 60) * 100) / 100 });
  return row;
}

/** A class's numbers in one arm, over its seeds. Null where the arm doesn't read it. */
export interface ClassArm {
  runs: number;
  errors: number;
  /** Median level at the end (start), kills a minute (hell, tiers), clear minutes (tiers, cleared runs only). */
  level: number | null;
  kpm: number | null;
  clearMinutes: number | null;
  cleared: number | null;
  deaths: number;
  /** Standing still: the mean seconds alive (a run she outlived counts at its cap), and how many died within 1:30. */
  alive: number | null;
  deadBy90: number | null;
}

export const median = (values: number[]) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const geomean = (xs: number[]) => (xs.length ? Math.exp(xs.reduce((s, x) => s + Math.log(x), 0) / xs.length) : null);
const round = (v: number | null, places = 1) => (v === null ? null : Math.round(v * 10 ** places) / 10 ** places);

export function classArm(arm: CheckArm, rows: CheckRow[]): ClassArm {
  const ok = rows.filter((r) => !r.error);
  const isTier = arm.from === 'terror' && !arm.afk;
  return {
    runs: rows.length,
    errors: rows.length - ok.length,
    level: arm.id === 'start' ? median(ok.map((r) => r.level)) : null,
    kpm: arm.afk ? null : round(median(ok.filter((r) => r.seconds > 0).map((r) => (r.kills / r.seconds) * 60))),
    clearMinutes: isTier ? round(median(ok.filter((r) => r.cleared).map((r) => r.tierMinutes!)), 2) : null,
    cleared: isTier ? ok.filter((r) => r.cleared).length : null,
    deaths: ok.reduce((n, r) => n + r.deaths, 0),
    alive: arm.afk && ok.length ? round(ok.reduce((n, r) => n + (r.deaths ? Math.min(r.seconds, arm.minutes * 60) : arm.minutes * 60), 0) / ok.length, 0) : null,
    deadBy90: arm.afk ? ok.filter((r) => r.deaths && r.seconds <= 90).length : null,
  };
}

/** The arena's row of a build at a stage (tools/balance/ladder.ts Row): kills a second and boss damage a second. */
export interface ArenaRow {
  archetype: string;
  cls: string;
  stage: string;
  kills: number;
  boss: number;
}

/**
 * The hero guard's row of a build at a stage (tools/balance/hero-guard.ts GuardRow): blows to die of the stage's median
 * normal, champion and unique kind and its worst act boss (null where none can kill her).
 */
export interface GuardRow {
  archetype: string;
  cls: string;
  stage: string;
  normal: number | null;
  champion: number | null;
  unique: number | null;
  actBoss: number | null;
}

/** A guard row's one number: the geometric mean of its blows to die. */
export const blowsOf = (r: GuardRow) => geomean([r.normal, r.champion, r.unique, r.actBoss].filter((x): x is number => x !== null && x > 0));

/** What a check measured: a run's rows, each class's numbers by arm, and the arena. Also the baseline's shape. */
export interface CheckSummary {
  commit: string;
  /** The live build it stands for, on a baseline. */
  build?: string;
  made: string;
  /** The fixed heroes it played (heroesHash): a baseline of other heroes isn't comparable run for run. */
  heroes: string;
  classes: Record<string, Partial<Record<CheckArmId, ClassArm>>>;
  arena: ArenaRow[];
  guard: GuardRow[];
}

export function summarize(rows: CheckRow[], arena: ArenaRow[], meta: Omit<CheckSummary, 'classes' | 'arena' | 'guard'>, guard: GuardRow[] = []): CheckSummary {
  const classes: CheckSummary['classes'] = {};
  for (const arm of CHECK_ARMS) {
    for (const cls of [...new Set(rows.filter((r) => r.arm === arm.id).map((r) => r.cls))]) {
      (classes[cls] ??= {})[arm.id] = classArm(arm, rows.filter((r) => r.arm === arm.id && r.cls === cls));
    }
  }
  return { ...meta, classes, arena, guard };
}

/**
 * How far a number may move before it's news. The arena is exact (no bot, no randomness), so its bands are tight. The
 * bot's runs repeat to the bit on the same code, but a code change sends every seed down another path, so its bands sit
 * past the scatter of four seed sets of the same code (docs/balance/2026-10-29-balance-check.md): over every class a
 * read moved at most ×1.13, one class's up to ×1.62 (×3.6 standing still), so the bot is read over every class, and one
 * class only where seeds alone never take it. The boards' heroes (HOR-4794, docs/balance/2026-10-30-boards-heroes.md)
 * scatter more in kills a minute over every class: Hell's ×1.09, tier 25's ×1.10.
 */
export const MOVE = {
  /** The exact reads (the arena's damage, the guard's blows to die): every class at once, one class apart from that, one build apart from its class. */
  exactAll: 0.05,
  arenaBuild: 0.15,
  arenaClass: 0.08,
  /** Over every class: the geometric mean of the classes' medians, or standing still the mean over every run. */
  overall: { 'start.level': 0.2, 'hell.kpm': 0.1, 'tier1.clearMinutes': 0.15, 'tier25.kpm': 0.12, 'tier25.clearMinutes': 0.08, 'still-hell.alive': 0.2, 'still-tier1.alive': 0.2 } as Record<string, number>,
  /** One class's kills a minute and minutes to clear: past ×1.6 and ×1.8, more than seeds ever moved them. */
  classKpm: 0.6,
  classMinutes: 0.8,
  /** Tier 25's clears: one class's 3 runs all the other way; every class's 21 by 4 (seeds moved them by 2). */
  classClears: 3,
  clears: 4,
  /** Standing still, the runs dead within 1:30 of every class's 28, in each arm (seeds moved them by 4). */
  deadBy90: 7,
};

/** Past this share of its baseline a build's damage is gone, not moved: a skill that stopped working. */
export const GONE = 0.25;

export interface Finding {
  kind: 'BROKEN' | 'MOVED' | 'NOTE';
  text: string;
}

const ratio = (now: number | null | undefined, base: number | null | undefined) => (now != null && base != null && base > 0 ? now / base : null);
const times = (r: number) => `×${r.toFixed(2)}`;

/**
 * An exact read (the arena's damage, the guard's blows to die) against the baseline's, as ratios: each build at each
 * stage; at each stage each class over its builds (their geometric mean) and every class at once (the median class, so
 * one class's own move doesn't read as everyone's); and each class over every stage, for the report's table.
 */
export function exactRatios<R extends { archetype: string; cls: string; stage: string }>(now: R[], base: R[], read: (r: R) => number | null) {
  const key = (r: R) => `${r.stage}:${r.archetype}`;
  const before = new Map(base.map((r) => [key(r), r]));
  const builds = now.flatMap((r) => {
    const b = before.get(key(r));
    const x = b ? ratio(read(r), read(b)) : null;
    return x === null ? [] : [{ archetype: r.archetype, cls: r.cls, stage: r.stage, x }];
  });
  const over = (bs: typeof builds) => {
    const classes: Record<string, number> = {};
    for (const cls of [...new Set(bs.map((b) => b.cls))]) classes[cls] = geomean(bs.filter((b) => b.cls === cls).map((b) => b.x))!;
    return classes;
  };
  const stages = [...new Set(builds.map((b) => b.stage))].map((stage) => {
    const classes = over(builds.filter((b) => b.stage === stage));
    return { stage, classes, all: Object.keys(classes).length >= 3 ? median(Object.values(classes)) : null };
  });
  return { builds, stages, classes: over(builds) };
}

/**
 * What moved of an exact read, stage by stage and layer by layer: every class at once past MOVE.exactAll; a class
 * apart from that past MOVE.arenaClass; a build apart from its class past MOVE.arenaBuild. So a change to every
 * monster reads as a line a stage, and one class's as its own.
 */
function layered(what: string, read: string, r: ReturnType<typeof exactRatios>, tell: (x: number) => string = () => ''): Finding[] {
  const out: Finding[] = [];
  const past = (x: number, ref: number, band: number) => Math.abs(Math.log(x / ref)) > Math.log(1 + band);
  for (const { stage, classes, all: whole } of r.stages) {
    const all = whole !== null && past(whole, 1, MOVE.exactAll) ? whole : 1;
    if (all !== 1) out.push({ kind: 'MOVED', text: `${what} ${stage} over every class: ${read} ${times(all)}${tell(all)}` });
    const classRef: Record<string, number> = {};
    for (const [cls, x] of Object.entries(classes)) {
      classRef[cls] = past(x, all, MOVE.arenaClass) ? x : all;
      if (classRef[cls] === x && x !== all) out.push({ kind: 'MOVED', text: `${what} ${stage} ${cls}: ${read} ${times(x)} over its builds` });
    }
    for (const b of r.builds.filter((b) => b.stage === stage)) if (past(b.x, classRef[b.cls], MOVE.arenaBuild)) out.push({ kind: 'MOVED', text: `${what} ${stage} ${b.archetype} (${b.cls}): ${read} ${times(b.x)}` });
  }
  return out;
}

/** The bot's reads (MOVE.overall's keys), and the band for one class alone where its scatter allows one. */
const READS: { arm: CheckArmId; key: 'level' | 'kpm' | 'clearMinutes' | 'alive'; label: string; perClass: number | null }[] = [
  { arm: 'start', key: 'level', label: 'level after 12 minutes', perClass: null },
  { arm: 'hell', key: 'kpm', label: 'kills a minute', perClass: MOVE.classKpm },
  { arm: 'tier1', key: 'clearMinutes', label: 'minutes to clear', perClass: MOVE.classMinutes },
  { arm: 'tier25', key: 'kpm', label: 'kills a minute', perClass: MOVE.classKpm },
  { arm: 'tier25', key: 'clearMinutes', label: 'minutes to clear', perClass: MOVE.classMinutes },
  { arm: 'still-hell', key: 'alive', label: 'seconds alive', perClass: null },
  { arm: 'still-tier1', key: 'alive', label: 'seconds alive', perClass: null },
];

/** A read over every class: the geometric mean of the classes' numbers, or standing still their mean (runs alike). */
export function overall(s: CheckSummary, arm: CheckArmId, key: 'level' | 'kpm' | 'clearMinutes' | 'alive') {
  const values = Object.values(s.classes).flatMap((a) => (a[arm]?.[key] != null ? [a[arm]![key] as number] : []));
  if (values.length < 3) return null;
  return key === 'alive' ? values.reduce((n, v) => n + v, 0) / values.length : geomean(values);
}

/** The counts over every class, now and in the baseline, with the change that's news. */
function totals(now: CheckSummary, base: CheckSummary): [string, number, number, number][] {
  const sum = (s: CheckSummary, arm: CheckArmId, key: 'cleared' | 'deadBy90') => Object.values(s.classes).reduce((n, a) => n + ((a[arm]?.[key] as number | null) ?? 0), 0);
  return [
    ['tier25 clears over every class', sum(now, 'tier25', 'cleared'), sum(base, 'tier25', 'cleared'), MOVE.clears],
    ['still-hell runs dead within 1:30', sum(now, 'still-hell', 'deadBy90'), sum(base, 'still-hell', 'deadBy90'), MOVE.deadBy90],
    ['still-tier1 runs dead within 1:30', sum(now, 'still-tier1', 'deadBy90'), sum(base, 'still-tier1', 'deadBy90'), MOVE.deadBy90],
  ];
}

/** The findings of a check against its baseline (none to compare with: only what's broken on its own). */
export function judge(now: CheckSummary, rows: CheckRow[], base: CheckSummary | null): Finding[] {
  const out: Finding[] = [];
  for (const r of rows.filter((r) => r.error)) out.push({ kind: 'BROKEN', text: `${r.arm} ${r.cls} seed ${r.seed}: ${r.error}${r.firstError ? ' (twice)' : ''}` });
  for (const r of rows.filter((r) => !r.error && r.firstError)) out.push({ kind: 'NOTE', text: `${r.arm} ${r.cls} seed ${r.seed}: errored once (${r.firstError}), then played: the harness's, not the game's` });
  for (const [cls, arms] of Object.entries(now.classes)) {
    const start = arms.start;
    if (start && !start.errors && (start.level ?? 0) <= 2) out.push({ kind: 'BROKEN', text: `start ${cls}: a new hero ends Normal's first 12 minutes at level ${start.level}` });
    // Broken only where the baseline cleared every run: a hero who loses tier 1 now and then loses it on a seed's luck.
    const was = base?.classes[cls]?.tier1;
    if (arms.tier1 && !arms.tier1.errors && arms.tier1.cleared === 0 && (!was || was.cleared === was.runs)) out.push({ kind: 'BROKEN', text: `tier1 ${cls}: never cleared Terror's first tier${was ? ` (the baseline cleared ${was.cleared} of ${was.runs})` : ''}` });
  }
  if (!base) return [...out, { kind: 'NOTE', text: 'no baseline: nothing to compare with (npm run balance:check -- --save-baseline <build> on the live build)' }];
  if (base.heroes !== now.heroes) out.push({ kind: 'NOTE', text: `the baseline (${base.build ?? base.commit}) played other heroes (${base.heroes}, now ${now.heroes}): its runs aren't the same starts; save a new baseline on the live build` });

  for (const b of exactRatios(now.arena, base.arena, (r) => r.kills).builds) if (b.x <= GONE) out.push({ kind: 'BROKEN', text: `arena ${b.stage} ${b.archetype} (${b.cls}): kills ${times(b.x)}, its damage gone` });
  for (const b of exactRatios(now.arena, base.arena, (r) => r.boss).builds) if (b.x <= GONE) out.push({ kind: 'BROKEN', text: `arena ${b.stage} ${b.archetype} (${b.cls}): boss damage ${times(b.x)}, its damage gone` });
  out.push(...layered('arena', 'kills', exactRatios(now.arena, base.arena, (r) => r.kills)));
  out.push(...layered('arena', 'boss damage', exactRatios(now.arena, base.arena, (r) => r.boss)));
  out.push(...layered('guard', 'blows to die', exactRatios(now.guard ?? [], base.guard ?? [], blowsOf), (x) => (x > 1 ? ': the heroes stand longer (standing still got easier)' : ': the heroes fall sooner')));
  for (const b of base.arena) if (!now.arena.some((r) => r.stage === b.stage && r.archetype === b.archetype)) out.push({ kind: 'NOTE', text: `arena ${b.stage} ${b.archetype}: in the baseline, not played now` });

  for (const { arm, key, label, perClass } of READS) {
    for (const [cls, arms] of Object.entries(now.classes)) {
      const x = ratio(arms[arm]?.[key] as number | null, base.classes[cls]?.[arm]?.[key] as number | null);
      if (x !== null && perClass !== null && Math.abs(Math.log(x)) > Math.log(1 + perClass)) out.push({ kind: 'MOVED', text: `${arm} ${cls}: ${label} ${base.classes[cls]![arm]![key]} → ${arms[arm]![key]} (${times(x)})` });
    }
    const [n, b] = [overall(now, arm, key), overall(base, arm, key)];
    const x = ratio(n, b);
    if (x !== null && Math.abs(Math.log(x)) > Math.log(1 + MOVE.overall[`${arm}.${key}`])) {
      const easier = arm.startsWith('still') ? (x > 1 ? ': standing still got easier' : ': standing still got harder') : '';
      out.push({ kind: 'MOVED', text: `${arm} over every class: ${label} ${round(b, 2)} → ${round(n, 2)} (${times(x)})${easier}` });
    }
  }
  for (const [cls, arms] of Object.entries(now.classes)) {
    const [t25, was] = [arms.tier25, base.classes[cls]?.tier25];
    if (t25 && was && Math.abs((t25.cleared ?? 0) - (was.cleared ?? 0)) >= MOVE.classClears) out.push({ kind: 'MOVED', text: `tier25 ${cls}: cleared ${was.cleared} → ${t25.cleared} of ${t25.runs}` });
  }
  for (const [what, n, b, band] of totals(now, base)) if (Math.abs(n - b) >= band) out.push({ kind: 'MOVED', text: `${what}: ${b} → ${n}` });
  for (const cls of Object.keys(base.classes)) if (!now.classes[cls]) out.push({ kind: 'NOTE', text: `${cls}: in the baseline, not played now` });
  return out;
}

const cell = (now: number | null | undefined, base: number | null | undefined, places = 1) => {
  if (now == null) return '-';
  const x = ratio(now, base);
  return `${Number(now.toFixed(places))}${x !== null && Math.abs(x - 1) >= 0.005 ? ` (${times(x)})` : ''}`;
};

const still = (a: ClassArm | undefined, was: ClassArm | undefined) => (a ? `${cell(a.alive, was?.alive, 0)} · ${a.deadBy90}/${a.runs}` : '-');

/** The check's report: the verdict, what's broken, what moved, and a table of every class against the baseline. */
export function report(now: CheckSummary, findings: Finding[], base: CheckSummary | null, minutes: number) {
  const broken = findings.filter((f) => f.kind === 'BROKEN');
  const moved = findings.filter((f) => f.kind === 'MOVED');
  const notes = findings.filter((f) => f.kind === 'NOTE');
  const kills = base ? exactRatios(now.arena, base.arena, (r) => r.kills).classes : {};
  const boss = base ? exactRatios(now.arena, base.arena, (r) => r.boss).classes : {};
  const blows = base ? exactRatios(now.guard ?? [], base.guard ?? [], blowsOf).classes : {};
  const arenaOf = (cls: string) => geomean(now.arena.filter((r) => r.cls === cls).map((r) => r.kills));
  const guardOf = (cls: string) => geomean(now.guard.filter((r) => r.cls === cls).flatMap((r) => blowsOf(r) ?? []));
  const x = (m: Record<string, number>, cls: string) => (m[cls] ? times(m[cls]) : '-');
  const lines = [
    `# Balance check: ${broken.length ? 'FAIL' : 'PASS'}`,
    '',
    `${now.commit}, against ${base ? `the baseline of ${base.build ?? base.commit} (${base.commit}, ${base.made.slice(0, 10)})` : 'no baseline'}; ${minutes} minutes. Heroes ${now.heroes}.`,
    '',
    ...(broken.length ? ['## Broken', '', ...broken.map((f) => `- ${f.text}`), ''] : []),
    `## Moved${moved.length ? '' : ': nothing'}`,
    '',
    ...moved.map((f) => `- ${f.text}`),
    ...(moved.length ? [''] : []),
    ...(notes.length ? ['## Notes', '', ...notes.map((f) => `- ${f.text}`), ''] : []),
    '## Over every class',
    '',
    'The bot\'s steady reads (a class alone scatters with the seeds; the arena reads each class). Kills a minute, minutes and levels: the geometric mean of the classes\' medians; seconds alive: the mean over every run, 180 for one she outlived.',
    '',
    '| Read | Now | Baseline | × |',
    '| -- | --: | --: | --: |',
    ...READS.map(({ arm, key, label }) => {
      const [n, b] = [overall(now, arm, key), base && overall(base, arm, key)];
      const x = ratio(n, b);
      return `| ${arm}: ${label} | ${n === null ? '-' : round(n, 2)} | ${b == null ? '-' : round(b, 2)} | ${x === null ? '-' : times(x)} |`;
    }),
    ...(base ? totals(now, base) : totals(now, now)).map(([what, n, b]) => `| ${what} | ${n} | ${base ? b : '-'} | ${base && b ? times(n / b) : '-'} |`),
    '',
    '## By class',
    '',
    'Each cell is now, then × the baseline where it differs. Arena: kills a second, the geometric mean of its builds at Hell and Terror 4 (a tier run), and × its kills and boss damage. Blows to die: the hero guard\'s, the geometric mean of its builds\' blows of a median normal, champion and unique monster and the worst act boss at Hell, tiers 1 and 20. Hell and tier 25: kills a minute. Tier 1 and 25: minutes to clear (tier 25: clears of runs). Standing still: mean seconds alive (180: she outlived the 3 minutes every run), and the runs dead within 1:30.',
    '',
    '| Class | Arena kills/s | ×kills | ×boss | Blows to die | ×blows | Start level | Hell kills/min | Tier 1 min | Tier 25 kills/min | Tier 25 min | Tier 25 clears | Still Hell s | Still tier 1 s |',
    '| -- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |',
    ...Object.entries(now.classes).map(([cls, a]) => {
      const was = base?.classes[cls] ?? {};
      const [k, g] = [arenaOf(cls), guardOf(cls)];
      return `| ${cls} | ${k === null ? '-' : k.toFixed(1)} | ${x(kills, cls)} | ${x(boss, cls)} | ${g === null ? '-' : g.toFixed(1)} | ${x(blows, cls)} | ${cell(a.start?.level, was.start?.level, 0)} | ${cell(a.hell?.kpm, was.hell?.kpm, 0)} | ${cell(a.tier1?.clearMinutes, was.tier1?.clearMinutes, 1)} | ${cell(a.tier25?.kpm, was.tier25?.kpm, 0)} | ${cell(a.tier25?.clearMinutes, was.tier25?.clearMinutes, 1)} | ${a.tier25 ? `${a.tier25.cleared}/${a.tier25.runs}${was.tier25 && was.tier25.cleared !== a.tier25.cleared ? ` (was ${was.tier25.cleared})` : ''}` : '-'} | ${still(a['still-hell'], was['still-hell'])} | ${still(a['still-tier1'], was['still-tier1'])} |`;
    }),
  ];
  return lines.join('\n');
}
