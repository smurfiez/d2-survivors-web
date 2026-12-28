/**
 * Where the harness's runs came from (HOR-1145), so a batch is never again judged against a stale main.
 *
 * On 19 Oct a pacing check's Main column was played on 105c3f7 (18 Oct), before the balance batch: matrix.ts kept every
 * run already in --out whatever code had written it, a re-run on 537db5a9 played none, and the report still named
 * 537db5a9 as played. The committed baseline was older still (3b4b4f1, 17 Oct). And 4 of that main column's 14
 * continued runs had no Act V checkpoint, so they played full runs from Act I; 3 died in Normal and counted as continued
 * runs that lived.
 *
 * So each run's record carries the source it was played on (`source`: the commit and checkpoints.ts's hero and world
 * hashes), and here:
 * - `reuseOf`: matrix.ts keeps a run already written only when it was played on this source;
 * - `provenance`, `provenanceWarnings`: what the pacing check says of each arm's folder (the commits its runs were
 *   played on, the invocations that played any, the runs that missed their checkpoint);
 * - `baselineWarnings`: the baseline's commit, its age, and how far behind HEAD it is;
 * - `pairArm`, `pairedTable`: the paired batch gate (docs/release.md), the batch's code against its merge base's on
 *   the same heroes, judged run by run.
 */
import type { SourceStamp } from './checkpoints.ts';
import type { RunRecord } from './summary.ts';

/** The source a run was played on (matrix.ts writes it into the record): the commit, its hashes, and when. */
export type RunSource = SourceStamp & { dirty?: boolean; playedAt?: string };

/** One matrix.ts invocation into a folder, as matrix.json keeps it. */
export interface Invocation {
  args?: string[];
  engine?: string;
  workers?: number;
  wallMinutes?: number;
  /** Runs it played (older matrix.json files lack it: unknown). */
  played?: number;
  finished?: string;
  commit?: string;
  hero?: string;
  world?: string;
  /** Runs already written on this source that it kept; runs written on other code that it played again (HOR-1145). */
  reused?: number;
  replayed?: number;
  /** Runs written on other code it kept all the same (--reuse-stale). */
  keptStale?: number;
}

export type Reuse = { keep: true; note?: string } | { keep: false; why: string };

/**
 * Whether matrix.ts keeps a run already written (`record`, null when unreadable) on the source checked out now: only one
 * played on this source. The hero and world hashes must match (they cover what's uncommitted too), and so must the
 * commit, unless `sameCode(commit)` says nothing that plays a run changed between it and HEAD (a doc-only commit).
 */
export function reuseOf(record: Pick<RunRecord, 'error' | 'source' | 'missingCheckpoint'> | null, now: SourceStamp, sameCode: (commit: string) => boolean): Reuse {
  if (!record) return { keep: false, why: 'unreadable' };
  if (record.error) return { keep: false, why: 'errored' };
  // One that had no checkpoint to start from played a full run instead: tried again, as it may have one now.
  if (record.missingCheckpoint) return { keep: false, why: `it had no Act ${record.missingCheckpoint} checkpoint and played a full run instead` };
  const s = record.source;
  if (!s?.commit) return { keep: false, why: 'no source stamp (written before HOR-1145)' };
  if (s.hero !== now.hero) return { keep: false, why: `the hero side changed since ${s.commit}` };
  if (s.world !== now.world) return { keep: false, why: `the world side changed since ${s.commit}` };
  if (s.commit !== now.commit) return sameCode(s.commit) ? { keep: true, note: `played on ${s.commit}, no code change since` } : { keep: false, why: `played on ${s.commit}: the code changed since` };
  return { keep: true };
}

/** The act an arm's runs start at from their checkpoints (its --from-act), 1 for full runs. */
export function fromActOf(args: string[]): number {
  const i = args.indexOf('--from-act');
  return i >= 0 ? Number(args[i + 1]) || 1 : 1;
}

/**
 * A run of an arm that starts at Act `wanted` from a checkpoint which had none and played a full run from Act I instead
 * (matrix.ts marks it `missingCheckpoint`; an older record shows it by its fromAct).
 */
export const missedCheckpoint = (r: Pick<RunRecord, 'fromAct' | 'missingCheckpoint' | 'error'>, wanted: number) => wanted > 1 && !r.error && (r.missingCheckpoint !== undefined || (r.fromAct ?? 1) < wanted);

/** One source an arm's runs were played on, and how many. */
export interface SourceCount {
  commit: string;
  hero: string;
  world: string;
  dirty: boolean;
  runs: number;
  /** The latest playedAt of its runs. */
  playedAt: string | null;
}

/** What an arm's folder holds, by where its runs came from. */
export interface ArmProvenance<R extends RunRecord = RunRecord> {
  /** Its runs that count: the ones that missed their checkpoint left out (errored ones are kept, for the count). */
  runs: R[];
  /** Runs that missed their checkpoint and played a full run instead, left out. */
  missed: number;
  /** The sources its counted runs were played on, most runs first. */
  sources: SourceCount[];
  /** Counted runs with no source stamp (written before HOR-1145). */
  unstamped: number;
  /** The commits of the invocations that played any run (one that played none isn't named). */
  playedOn: string[];
  /** Runs kept with --reuse-stale, by matrix.json. */
  keptStale: number;
  /** The latest a run of it was played: its records' playedAt, else its last invocation's. */
  playedAt: string | null;
}

/** The invocations that played runs: an older matrix.json that doesn't say counts as one that did. */
export const playing = (invocations: Invocation[]) => invocations.filter((i) => i.played === undefined || i.played > 0);

/** `records` of an arm whose runs start at Act `wanted` (fromActOf), and the folder's `invocations`. */
export function provenance<R extends RunRecord>(records: R[], invocations: Invocation[], wanted: number): ArmProvenance<R> {
  const runs = records.filter((r) => !missedCheckpoint(r, wanted));
  const sources = new Map<string, SourceCount>();
  let unstamped = 0;
  for (const r of runs.filter((r) => !r.error)) {
    const s = r.source;
    if (!s?.commit) {
      unstamped++;
      continue;
    }
    const key = `${s.commit}:${s.hero}:${s.world}:${!!s.dirty}`;
    const c = sources.get(key) ?? { commit: s.commit, hero: s.hero, world: s.world, dirty: !!s.dirty, runs: 0, playedAt: null };
    c.runs++;
    if (s.playedAt && (!c.playedAt || s.playedAt > c.playedAt)) c.playedAt = s.playedAt;
    sources.set(key, c);
  }
  const played = playing(invocations);
  const dates = [...[...sources.values()].map((s) => s.playedAt), ...played.map((i) => i.finished ?? null)].filter((d): d is string => !!d).sort();
  return {
    runs,
    missed: records.length - runs.length,
    sources: [...sources.values()].sort((a, b) => b.runs - a.runs),
    unstamped,
    playedOn: [...new Set(played.map((i) => i.commit).filter((c): c is string => !!c))],
    keptStale: invocations.reduce((n, i) => n + (i.keptStale ?? 0), 0),
    playedAt: dates.at(-1) ?? null,
  };
}

/** The commits an arm's runs were played on, as the report names them: `105c3f7` (14). */
export const sourcesText = (p: ArmProvenance) =>
  [...p.sources.map((s) => `\`${s.commit}\`${s.dirty ? ' with uncommitted changes' : ''} (${s.runs})`), ...(p.unstamped ? [`unstamped (${p.unstamped})`] : [])].join(', ');

/**
 * What's wrong with where an arm's runs came from, against the source checked out (`head`): runs that missed their
 * checkpoint, a mix of commits, runs not played on HEAD (or on HEAD's game source), unstamped runs, stale ones kept.
 * With `head` null (a baseline's, which isn't HEAD's by design) all but the HEAD comparison.
 */
export function provenanceWarnings(label: string, p: ArmProvenance, head: SourceStamp | null, fromAct: number): string[] {
  const out: string[] = [];
  if (p.missed) out.push(`${label}: ${p.missed} runs had no Act ${fromAct} checkpoint and played a full run from Act I instead; they're left out (play the fresh arm first, or point --checkpoints at a folder that has them)`);
  const commits = new Set(p.sources.map((s) => s.commit));
  if (commits.size + (p.unstamped ? 1 : 0) > 1) out.push(`${label}: its runs mix commits: ${sourcesText(p)}`);
  for (const s of head ? p.sources : []) {
    const same = s.hero === head!.hero && s.world === head!.world;
    if (s.commit === head!.commit && same) continue;
    out.push(`${label}: ${s.runs} runs played on \`${s.commit}\`${s.dirty ? ' with uncommitted changes' : ''}, not on HEAD \`${head!.commit}\`${same ? ' (the same game source: the hero and world hashes match)' : ': other code'}`);
  }
  if (p.unstamped) {
    const named = p.playedOn.length ? `; matrix.json names ${p.playedOn.map((c) => `\`${c}\``).join(', ')}${head && !p.playedOn.includes(head.commit) ? `, not HEAD \`${head.commit}\`` : ''}` : '';
    out.push(`${label}: ${p.unstamped} runs carry no source stamp (written before HOR-1145), so their code can't be told${named}`);
  }
  if (p.keptStale) out.push(`${label}: ${p.keptStale} runs written on other code were kept with --reuse-stale`);
  return out;
}

/**
 * A baseline that's this many first-parent merges touching the game or the harness (src/game, tools/harness) behind
 * HEAD warns. Main took about 50 such merges on 19 Oct, one of them the balance batch (cbda5741); 10 is a few hours of
 * a busy day and a day or two of a quiet one, about as far as a baseline can lag before it likely straddles a balance
 * change. The 19 Oct baselines were 78 (105c3f7) and 120 (3b4b4f1) behind.
 */
export const STALE_MERGES = 10;

/** A baseline's commit and age, and where it stands against HEAD (null where git can't tell). */
export interface BaselineInfo {
  commit: string | null;
  playedAt: string | null;
  /** Hours from playedAt to now. */
  ageHours: number | null;
  /** Whether its commit is an ancestor of HEAD. */
  ancestor: boolean | null;
  /** First-parent merges touching src/game or tools/harness since it, up to HEAD. */
  merges: number | null;
  /** It's HEAD's merge base with main: a batch's own baseline (the paired gate's step 3), behind HEAD by design. */
  mergeBase?: boolean;
}

/** The baseline's line for the report, and its warnings. */
export function baselineWarnings(b: BaselineInfo, limit = STALE_MERGES): { line: string; warnings: string[] } {
  const age = b.ageHours === null ? 'of unknown age' : b.ageHours < 48 ? `${Math.round(b.ageHours)} hours old` : `${(b.ageHours / 24).toFixed(1)} days old`;
  const line = `played on ${b.commit ? `\`${b.commit}\`${b.mergeBase ? ' (the merge base with main)' : ''}` : 'an unknown commit'}${b.playedAt ? ` (${b.playedAt.slice(0, 16).replace('T', ' ')} UTC)` : ''}, ${age}${b.merges !== null ? `, ${b.merges} game or harness merges behind HEAD` : ''}`;
  const warnings: string[] = [];
  if (!b.commit) warnings.push("the baseline's commit can't be told: its runs carry no source stamp and its folder names none");
  else if (b.ancestor === false) warnings.push(`the baseline's commit \`${b.commit}\` isn't an ancestor of HEAD: it measured other code than this branch grew from`);
  else if (b.ancestor === null) warnings.push(`the baseline's commit \`${b.commit}\` isn't in this checkout's history`);
  if (b.merges !== null && b.merges >= limit && !b.mergeBase) warnings.push(`the baseline predates ${b.merges} first-parent merges touching src/game or tools/harness (the limit is ${limit}): refresh it, or judge the batch by the paired gate (docs/release.md)`);
  return { line, warnings };
}

/** The exact two-sided sign test: of the pairs that differ, `up` one way and `down` the other. */
export function signTest(up: number, down: number): number {
  const n = up + down;
  if (!n) return 1;
  const k = Math.min(up, down);
  let tail = 0;
  let c = 1;
  for (let i = 0; i <= k; i++) {
    tail += c;
    c = (c * (n - i)) / (i + 1);
  }
  return Math.min(1, (2 * tail) / 2 ** n);
}

/** The median of the values that aren't NaN, Infinity kept (a hero never dead is later than any). */
const median = (v: number[]) => {
  const s = v.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Two measures differ past noise when the sign test gives less than this. */
export const PAIRED_P = 0.05;

/** One act's paired P/T: the median of batch over base, and the pairs where the batch's is lower or higher. */
export interface PairedAct {
  act: number;
  pairs: number;
  ratio: number;
  lower: number;
  higher: number;
  p: number;
}

/** An arm's paired difference, run by run on the same heroes. */
export interface PairedArm {
  arm: string;
  pairs: number;
  /** Runs of the batch with no run of the same id in the base, or one from another hero (left out). */
  unpaired: number;
  otherHero: number;
  deaths: { base: number; batch: number; onlyBase: number; onlyBatch: number; p: number };
  /** By run act (6 is Nightmare's Act I), then 'all': each pair's median over its acts. */
  acts: PairedAct[];
  all: PairedAct | null;
  /** An AFK arm's: seconds from the act she stood still from to her death (Infinity: never), the pairs' medians. */
  afk?: { pairs: number; base: number; batch: number; sooner: number; later: number; p: number };
  /** Whether a measure moved past noise (p < PAIRED_P). */
  moves: boolean;
}

/** The hero a run started as: its checkpoint's (or career save's, HOR-2215) file name and commit, or null for a full run. */
const heroOf = (r: RunRecord) => (r.restore ? `${r.restore.commit}/${r.restore.file.split('/').pop()}` : r.fromSave ? `${r.fromSave.commit}/${r.fromSave.file.split('/').pop()}` : null);

/**
 * The paired difference of an arm (docs/release.md, the paired batch gate): `batch`'s runs against `base`'s of the same
 * id, which must have started as the same hero (checkpoint). `died` says whether a run counts as dead, `pt` a run's P/T
 * in a run act (NaN where it can't be told), `acts` the run acts to read, and `stoodFor` an AFK run's seconds to death.
 * `key` is what pairs two runs, by default their id (a twin and its pair, HOR-1638: cain.ts twinKey).
 */
export function pairArm<R extends RunRecord>(arm: string, base: R[], batch: R[], died: (r: R) => boolean, pt: (r: R, act: number) => number, acts: number[], stoodFor?: (r: R) => number, key: (id: string) => string = (id) => id): PairedArm {
  const byId = new Map(base.filter((r) => !r.error).map((r) => [key(r.id), r]));
  const pairs: [R, R][] = [];
  let unpaired = 0;
  let otherHero = 0;
  for (const b of batch.filter((r) => !r.error)) {
    const a = byId.get(key(b.id));
    if (!a) unpaired++;
    else if (heroOf(a) !== heroOf(b)) otherHero++;
    else pairs.push([a, b]);
  }
  const onlyBase = pairs.filter(([a, b]) => died(a) && !died(b)).length;
  const onlyBatch = pairs.filter(([a, b]) => !died(a) && died(b)).length;
  const actOf = (act: number, ratios: number[]): PairedAct => {
    const kept = ratios.filter((x) => Number.isFinite(x) && x > 0);
    const lower = kept.filter((x) => x < 1).length;
    const higher = kept.filter((x) => x > 1).length;
    return { act, pairs: kept.length, ratio: median(kept), lower, higher, p: signTest(higher, lower) };
  };
  const ratio = (a: R, b: R, act: number) => pt(b, act) / pt(a, act);
  const byAct = acts.map((act) => actOf(act, pairs.map(([a, b]) => ratio(a, b, act)))).filter((a) => a.pairs > 0);
  const all = pairs.length ? actOf(0, pairs.map(([a, b]) => median(acts.map((act) => ratio(a, b, act)).filter((x) => Number.isFinite(x) && x > 0)))) : null;
  let afk: PairedArm['afk'];
  if (stoodFor) {
    const t = pairs.map(([a, b]) => [stoodFor(a), stoodFor(b)] as const).filter(([x, y]) => !Number.isNaN(x) && !Number.isNaN(y));
    const sooner = t.filter(([x, y]) => y < x).length;
    const later = t.filter(([x, y]) => y > x).length;
    // Never dead counts as later than any death (its median can be never).
    afk = { pairs: t.length, base: median(t.map(([x]) => x)), batch: median(t.map(([, y]) => y)), sooner, later, p: signTest(sooner, later) };
  }
  const deaths = { base: pairs.filter(([a]) => died(a)).length, batch: pairs.filter(([, b]) => died(b)).length, onlyBase, onlyBatch, p: signTest(onlyBatch, onlyBase) };
  const moves = deaths.p < PAIRED_P || byAct.some((a) => a.p < PAIRED_P) || (!!all && all.p < PAIRED_P) || (!!afk && afk.p < PAIRED_P);
  return { arm, pairs: pairs.length, unpaired, otherHero, deaths, acts: byAct, all, ...(afk && { afk }), moves };
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

/** A run act as the report names it: Normal's are I-V, then NM I-V (6-10) and Hell I-V (11-15). */
export const actName = (act: number) => (act <= 5 ? ROMAN[act - 1] : act <= 10 ? `NM ${ROMAN[act - 6]}` : `Hell ${ROMAN[act - 11] ?? act - 10}`);

const seconds = (s: number) => (s === Infinity ? 'never' : Number.isFinite(s) ? `${Math.round(s)} s` : '-');
const pText = (p: number) => (p < 0.001 ? 'p < 0.001' : `p ${p.toFixed(p < 0.1 ? 3 : 2)}`);

/** The paired gate's table in Markdown: one row an arm. */
export function pairedTable(rows: PairedArm[]): string {
  const lines = [
    '| Arm | Pairs | Deaths, base → batch (only base / only batch) | P/T batch over base, all acts (lower / higher) | By act | AFK, seconds to death | Verdict |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const r of rows) {
    const d = r.deaths;
    const all = r.all?.pairs ? `×${r.all.ratio.toFixed(2)} (${r.all.lower} / ${r.all.higher}, ${pText(r.all.p)})` : '-';
    const acts = r.acts.map((a) => `${actName(a.act)} ×${a.ratio.toFixed(2)}${a.p < PAIRED_P ? ` (**${pText(a.p)}**)` : ''}`).join(', ') || '-';
    const afk = r.afk ? `${seconds(r.afk.base)} → ${seconds(r.afk.batch)} (sooner ${r.afk.sooner} / later ${r.afk.later}, ${pText(r.afk.p)})` : '-';
    const left = [r.unpaired ? `${r.unpaired} unpaired` : '', r.otherHero ? `${r.otherHero} from another hero` : ''].filter(Boolean).join(', ');
    lines.push(`| ${r.arm} | ${r.pairs}${left ? ` (${left})` : ''} | ${d.base} → ${d.batch} (${d.onlyBase} / ${d.onlyBatch}, ${pText(d.p)}) | ${all} | ${acts} | ${afk} | ${r.moves ? '**MOVES**' : 'within noise'} |`);
  }
  return lines.join('\n');
}
