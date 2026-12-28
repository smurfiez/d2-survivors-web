/**
 * The balance axes' rows (axis.ts, HOR-2215): what each build's runs say, pure, for axis.ts and the tests. axis.ts
 * plays the runs and writes the report; this reads the records.
 */
import { stood, type CurveRun } from './curves.ts';
import type { TierPlayed } from './summary.ts';
import { medianOf } from './targets.ts';

/** The push's tiers in fives, the last open (the immunity rows'). */
export const TIER_BUCKETS = [
  ['1-5', 1, 5],
  ['6-10', 6, 10],
  ['11-15', 11, 15],
  ['16+', 16, Infinity],
] as const;

/** Whether a career's Baal fell on `d`. */
export const wonOn = (r: CurveRun, d: string) => !!r.career?.attempts.some((a) => a.difficulty === d && a.outcome === 'won');
/** A career's deaths, every difficulty's. */
export const deathsOf = (r: CurveRun) => r.career?.attempts.filter((a) => a.outcome === 'died').length ?? 0;
/** The tier a push reached: the one she died on, or was in when its time ran out. */
export const pushTier = (r: CurveRun) => r.end?.tier ?? NaN;
/** Whether a run started as a god-mode career's hero (no career of its build killed Hell's Baal). */
export const isGod = (r: CurveRun) => !!r.fromSave?.notes.some((n) => n.startsWith('GOD-MODE'));

/** A climb's kills a minute over the tiers it played (targets.ts tierKills). */
export function tierKills(r: CurveRun) {
  const tiers = r.tiers ?? [];
  const minutes = tiers.reduce((m, t) => m + (t.end - t.start) / 60, 0);
  return minutes > 0.5 ? tiers.reduce((k, t) => k + t.kills, 0) / minutes : NaN;
}

/** Seconds standing still until she died (Infinity: she stood to the end). */
export const stoodFor = (r: CurveRun) => stood(r)?.diedAfter ?? NaN;

/** World minutes each tier from `lo` to `hi` took to clear (median), over `rs`'s climbs. */
export const tierMinutes = (rs: CurveRun[], lo: number, hi: number) =>
  medianOf(rs.flatMap((r) => (r.tiers ?? []).filter((t) => t.outcome === 'cleared' && t.tier >= lo && t.tier <= hi).map((t) => (t.end - t.start) / 60)));

/** Her push's immunity tally over its tiers from `lo` to `hi` (TierPlayed.immunity, balanceProbe.ts Immunity). */
export function immunity(rs: CurveRun[], lo = 1, hi = Infinity) {
  // A tier whose tally isn't finite (a record from before the probe left out an act boss's doom, whose Infinity read
  // null from it on) is left out: its share would be anything.
  const finite = (t: TierPlayed) => !!t.immunity && [t.immunity.full, t.immunity.immune, t.immunity.resisted].every((x) => typeof x === 'number' && Number.isFinite(x));
  const tiers = rs.flatMap((r) => (r.tiers ?? []).filter((t) => finite(t) && t.tier >= lo && t.tier <= hi));
  const sum = (f: (t: (typeof tiers)[number]) => number) => tiers.reduce((s, t) => s + f(t), 0);
  const full = sum((t) => t.immunity!.full);
  const [ik, ia, ok, oa] = [sum((t) => t.immunity!.elites.immune.kills), sum((t) => t.immunity!.elites.immune.alive), sum((t) => t.immunity!.elites.other.kills), sum((t) => t.immunity!.elites.other.alive)];
  return {
    tiers: tiers.length,
    immune: full > 0 ? sum((t) => t.immunity!.immune) / full : NaN,
    resisted: full > 0 ? sum((t) => t.immunity!.resisted) / full : NaN,
    immuneElites: ik,
    immuneElite: ik ? ia / ik : NaN,
    otherElite: ok ? oa / ok : NaN,
  };
}

/**
 * Her deaths in `rs` by their killing blows (balanceProbe.ts ProbeDeath.cause): how many, the share that were one-shots
 * (the blow alone took more than her life) and that champions, uniques, their minions or act bosses dealt, and the
 * elements and monsters that dealt most of them.
 */
export function whyDied(rs: CurveRun[]) {
  const deaths = rs.flatMap((r) => r.probe?.deaths ?? []);
  const blows = deaths.flatMap((d) => (d.cause ? [d.cause] : []));
  const share = (f: (c: (typeof blows)[number]) => boolean) => (blows.length ? blows.filter(f).length / blows.length : NaN);
  const top = (key: (c: (typeof blows)[number]) => string | null, n: number) => {
    const counts = new Map<string, number>();
    for (const c of blows) {
      const k = key(c);
      if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, n);
  };
  return {
    deaths: deaths.length,
    oneShot: share((c) => c.oneShot),
    elite: share((c) => !!c.rank && c.rank !== 'normal'),
    elements: top((c) => c.element, 3).map(([e, n]) => `${e} ${Math.round((100 * n) / blows.length)}%`),
    killers: top((c) => c.who, 3).map(([who, n]) => `${who} ${n}`),
  };
}

/** The builds.ts plan each archetype plays where its id isn't the plan's: the Fury Werewolf is the Shapeshifter's, the Druid Summoner the Druid's summon. */
export const PLAN_OF: Record<string, string> = { fury: 'shapeshift', druidSummoner: 'summon' };

/**
 * The ladder's archetypes (tools/balance/ladder.ts ARCHETYPES), each's class, id and name, read off its source: the
 * module itself loads the game's arena, which plain Node can't (its fonts), as career.ts reads meta.ts's Save.
 */
export function archetypesIn(ladderSource: string): { cls: string; id: string; name: string }[] {
  const body = /export const ARCHETYPES[^=]*= \(?\[([\s\S]*?)\n\]/.exec(ladderSource)?.[1] ?? '';
  return [...body.matchAll(/cls: '(\w+)',\s*id: '([\w-]+)',\s*name: (['"])(.+?)\3,/g)].map((m) => ({ cls: m[1], id: m[2], name: m[4] }));
}

/** Whether a value is in `values`' bottom quarter (NaN never is; Infinity, a hero who stood to the end, is the top). */
export function lowQuarter(values: number[]): (x: number) => boolean {
  const known = values.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  const cut = known.length ? known[Math.floor((known.length - 1) / 4)] : -Infinity;
  return (x) => !Number.isNaN(x) && x <= cut;
}

/** The scorecard's four reads of a build (axis.ts builds): the bot's progress, push and survival, the arena's damage. */
export const SCORE_READS = ['progress', 'push', 'damage', 'survival'] as const;
export type ScoreRead = (typeof SCORE_READS)[number];

/**
 * A build's verdict by the reads it's low on: two or more, underperforming; progress alone points at the bot or its
 * gear more than the build; damage alone, a build that lives on the rest.
 */
export function verdictOf(lows: ScoreRead[]): string {
  if (lows.length >= 2) return '**underperforming**';
  if (lows[0] === 'progress') return 'the bot or its gear?';
  if (lows[0] === 'damage') return 'low damage, lives on the rest';
  return lows.length ? `low ${lows[0]}` : '';
}
