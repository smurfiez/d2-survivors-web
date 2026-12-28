// A Terror tier run's checkpoints on the leaderboard service (HOR-5971, docs/reference/leaderboard.md#checkpoints): the
// hero as she stood at moments of the run the game picks at random (src/leaderboard/checks.ts), so gear swapped out
// before the boss falls is still seen. POST /checks, on a rate bucket of its own (CHECK_LIMIT an address, CHECK_GLOBAL
// in all), held to the rules every POST is (server/leaderboard.ts postBody):
//
//  - Its body is `{ v: 1, record, k }`, the record made as the run's own (Game.ts runRecord) with the tier's run id and
//    its time so far, Softcore's or Hardcore's, and `k` its number in the run. Its shape is held as a run's
//    (validateRecord); a dev build is refused as runs are. One the game saved as it got no answer comes later, just
//    before its run, as `{ v: 2, record, k, late: { prev, h } }`: sealed onto the run's saved one before (checks.ts
//    lateSeal, the run id for the first). The late ones of a run must follow one another in the order they come, each
//    its seal; one that doesn't (a record edited, one left out or moved) leaves the run uncovered (`unseen`), never
//    refused: a seal whose key is in the game's code raises the effort of forging a run's checkpoints, it proves
//    nothing. One whose `k` was taken already (a live one whose answer was lost, sent again late) counts once.
//  - Each is held to the legit rules but those that judge a finished clear (UNJUDGED). The answer is the same
//    `201 {"ok":true}` whether it passed or not: a cheater learns nothing. A failure is logged (class and level).
//  - For coverage, a live one counts only while the run's clock moves no faster than the service's since its run's
//    live ones began (CHECK_SLACK; one clean checkpoint replayed with made-up times counts once), and each one's level
//    and experience never drop below the one before's (a clock gone back, a resume, starts again). One that doesn't
//    count is still taken, its reasons too.
//  - Held by run id (Checks, on the store's CheckRows: the database's `checks` table, or a Map for MemoryStore and
//    FileStore): the player's public id, the run-clock times counted, the numbers taken, the reasons failed, the late
//    chain's head, whether it broke, and where the live ones began. No item of a passing checkpoint is kept; a failing
//    one's record is (CHECK_FAILED_KEPT a run, deflated), so its run's verdict judges it again by the rules as they
//    stand then. A restart keeps it. Gone CHECKS_TTL_MS after the last one, pruned a step at a time, and once its run
//    is stored; past CHECK_RUNS_MOST, runs with no failure and no recent checkpoint go first.
//  - The clear's verdict (runChecks), for a Softcore or a Hardcore tier run: a checkpoint that still fails refuses it
//    (422 `checks`, so the game sends it again and a rule put right takes it); too few seen (checks.ts covered), or a
//    count and seal (`record.checks`) other than what was taken, leave it unverified (`unseen`). Self-arming: the first
//    checkpoint from a release sets `from`, the oldest release that sends them, kept with the state; a run from an older
//    release is judged as before them for CHECKS_GRACE_MS after `from` went live, and past it stored `unseen`, never
//    refused: it can't send them.
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import type { Answer } from './leaderboardHc.ts';
import type { RunStore } from './leaderboardStore.ts';
import { wornChase, type ChaseFind } from '../src/leaderboard/chase.ts';
import { covered, lateSeal } from '../src/leaderboard/checks.ts';
import { buildFits, buildIdOf, liveAt, olderBuild, refusalLine, refusals, type LegitContext, type Reason, type Release } from '../src/leaderboard/legit.ts';
import type { ItemTables } from '../src/leaderboard/rolls.ts';
import { isPlainObject, publicId, validateRecord, type RunRecord } from '../src/leaderboard/record.ts';

/**
 * Checkpoints an address may send an hour: a 10-minute tier sends about 20 at the 30 s mean, so four players behind
 * one address playing tiers back to back send about 600; 1,500 leaves room past that.
 */
export const CHECK_LIMIT = 1500;
/**
 * Checkpoints everyone may send an hour, together: about 55 a second, against a checkpoint's cost on the service (the
 * load test: its rules and its row, a fraction of a millisecond each), which keeps it to a few percent of a core; the
 * load test's ten a second is a sixth of it.
 */
export const CHECK_GLOBAL = 200_000;
/**
 * How long after the release that brings checkpoints (`from`) goes live an older release's Terror run is still judged
 * as before them (ms): 48 hours. Tabs and apps open on release day can't say their runs won't rank (their builds don't
 * read build.json's `checks`); a desktop app updates at its next quit, and a tab is reloaded within two days. Its own,
 * apart from a balance release's TERROR_GRACE_MS (legit.ts), which it never changes.
 */
export const CHECKS_GRACE_MS = 48 * 3_600_000;
/** The body's version: a live checkpoint's, and a saved one sent later with its seal. */
export const CHECK_VERSION = 1;
export const LATE_VERSION = 2;
/**
 * How long a run's checkpoints are kept after its last (ms): 31 days, past the game's queue's 30 (QUEUE_DAYS). A clear
 * sent days after its tier (a tab closed as the boss fell, opened again on Friday) still finds them, and so does one
 * the service refused, tried again over two days (HOR-4490).
 */
export const CHECKS_TTL_MS = 31 * 86_400_000;
/**
 * Runs held at most. A few hundred thousand checkpoints a day are about 25,000 runs; a stored run's go at once, so the
 * runs that died or were left stay their 31 days: at most about 775,000 rows of a few hundred bytes. The cap holds a
 * flood to about as many again.
 */
export const CHECK_RUNS_MOST = 1_500_000;
/** Past the cap, a run heard from within this long (ms) goes only after every older one with no failure. */
export const CHECK_RECENT_MS = 86_400_000;
/** Run-clock times kept a run: a tier's 600 s at the 3 s shortest gap is 200. */
export const CHECK_ATS_MOST = 256;
/**
 * Failing checkpoints' records kept a run, each its first with a new set of reasons: judged again as its run comes
 * (runChecks). A legit player's run has none, unless a rule was wrong.
 */
export const CHECK_FAILED_KEPT = 4;
/** The prune's step (runs) and how often one goes, at most (ms): a short statement, never one long transaction. */
export const CHECK_PRUNE_STEP = 2000;
export const CHECK_PRUNE_EVERY = 60_000;
/** How often the cap is held (ms), at most: it counts the rows. */
export const CHECK_TRIM_EVERY = 3_600_000;
/**
 * How far (s) a run's clock may get ahead of the service's since its live checkpoints began, for one to count: a
 * request held up on the way (the game gives up on one after 15 s, and saves it to send later).
 */
export const CHECK_SLACK = 20;
/** A run clock gone back (a resume) starts its live checkpoints again only this long (ms) after the last: the menus and a loading screen. */
export const RESUME_MIN_MS = 5000;
/**
 * The legit reasons a checkpoint isn't held to, each a finished clear's: `time` (a run part way is faster than the
 * bosses come), `pace` (kills and damage over part of a run, which the clear's own record judges whole), `fields` (its
 * pace's seconds against a time still running), and `build` (the clear carries the same build and is judged on it: a
 * release minutes old the service hasn't read yet would fail every checkpoint of a legit run).
 */
export const UNJUDGED: readonly Reason[] = ['build', 'fields', 'time', 'pace'];

const DEV_BUILD = /^(dev|seed)\b/i;
const refuse = (status: number, error: string): Answer => ({ status, body: { error } });

/** Where a run's checkpoints stood, for the next one's check: its run clock, the service's (ms), her level and experience. */
interface Mark {
  at: number;
  seen: number;
  level: number;
  xp: number;
}

/** What the service holds of one run's checkpoints. */
export interface Held {
  player: string;
  /** The run-clock times counted for coverage (the records' `time`, to a tenth of a second). */
  ats: number[];
  /** The numbers (`k`) taken, and how many came without one: the count `record.checks.n` is held to. */
  ks: number[];
  nk: number;
  failed: Reason[];
  /** The service's clock at the last (ms). */
  seen: number;
  /** The seal of the last late one taken (the next one's `prev`), and how many were taken. */
  head: string | null;
  late: number;
  /** A late one didn't follow or hold its seal: the run is uncovered. */
  broken: boolean;
  /** Failing checkpoints' records (CHECK_FAILED_KEPT at most), deflated, base64: judged again as the run comes. */
  kept: string[];
  /** Where the live ones began (the clock's last start) and the last that counted; the last late one that counted. */
  seg: Mark | null;
  last: Mark | null;
  lateLast: Mark | null;
  /**
   * The chase charms its checkpoints saw worn (HOR-6135, chase.ts wornChase), each once, CHASE_SEEN_MOST at most: the
   * clear's ledger verdict holds them as if worn at it (leaderboardChase.ts judgeChase). Absent with none.
   */
  cw?: ChaseFind[];
}

/** The most chase charms a run's checkpoints note: a hero wears two, so a run swapping more is no player's. */
export const CHASE_SEEN_MOST = 8;

/** A new run's. */
export const newHeld = (player: string, now: number): Held => ({ player, ats: [], ks: [], nk: 0, failed: [], seen: now, head: null, late: 0, broken: false, kept: [], seg: null, last: null, lateLast: null });

/** A saved checkpoint's seal as sent (`prev`, `h`), and whether `h` is its record's (`holds`, lateSeal). */
export interface Late {
  prev: string;
  h: string;
  holds: boolean;
}

/** One checkpoint as taken: its number, run clock, her level and experience, its failed reasons and record, its seal. */
export interface Taken {
  k?: number;
  at: number;
  level: number;
  xp: number;
  failed: readonly Reason[];
  record?: string;
  late?: Late;
  /** The chase charms it wears (HOR-6135). */
  cw?: ChaseFind[];
}

/**
 * Where the checkpoints are held, by run id (as chains.ts Keyed holds the chains): the retired service's database
 * held them in a table; the tests hold them in memory (MemoryChecks).
 */
export interface CheckRows {
  get(runId: string): Held | undefined;
  set(runId: string, held: Held): void;
  delete(runId: string): void;
  /** Deletes at most `most` runs last heard from before `before` (ms), the oldest first; how many went. */
  prune(before: number, most: number): number;
  /**
   * Deletes at most `most` runs past the `keep` heard from latest: first those with no failure last heard from before
   * `recent`, then those with no failure, then any, the oldest first in each; how many went.
   */
  trim(keep: number, most: number, recent: number): number;
  readonly size: number;
  /** The release `from` (Checks.arm), kept with them. */
  from(): string | null;
  setFrom(id: string): void;
}

const copy = (h: Held): Held => structuredClone(h);

/** The checkpoints held in memory: MemoryStore's and FileStore's. In the order last heard from, so the oldest go first. */
export class MemoryChecks implements CheckRows {
  private runs = new Map<string, Held>();
  private armed: string | null = null;
  get(runId: string) {
    const held = this.runs.get(runId);
    return held && copy(held);
  }
  set(runId: string, held: Held) {
    this.runs.delete(runId);
    this.runs.set(runId, copy(held));
  }
  delete(runId: string) {
    this.runs.delete(runId);
  }
  prune(before: number, most: number) {
    let n = 0;
    for (const [key, held] of this.runs) {
      if (n >= most || held.seen >= before) break;
      this.runs.delete(key);
      n++;
    }
    return n;
  }
  trim(keep: number, most: number, recent: number) {
    let n = 0;
    for (const pass of [(h: Held) => !h.failed.length && h.seen < recent, (h: Held) => !h.failed.length, () => true]) {
      for (const [key, held] of this.runs) {
        if (n >= most || this.runs.size <= keep) return n;
        if (!pass(held)) continue;
        this.runs.delete(key);
        n++;
      }
    }
    return n;
  }
  get size() {
    return this.runs.size;
  }
  from() {
    return this.armed;
  }
  setFrom(id: string) {
    this.armed = id;
  }
}

/** Whether `a` is at least `b`'s level and experience. */
const notBelow = (a: { level: number; xp: number }, b: { level: number; xp: number }) => a.level > b.level || (a.level === b.level && a.xp >= b.xp);

/** The checkpoints held, on the store's rows: each one's add, a run's verdict reads them, `from` and the prune. */
export class Checks {
  private rows: CheckRows;
  private pruned = -Infinity;
  private trimmed = -Infinity;
  constructor(rows: CheckRows) {
    this.rows = rows;
  }

  /** The oldest release a checkpoint came from (a build id), or null before any. */
  get from() {
    return this.rows.from();
  }

  /**
   * One checkpoint of `runId`, taken at `now`; one from another player than the run's first is ignored. One read and
   * one write a checkpoint.
   */
  add(runId: string, player: string, c: Taken, now: number) {
    this.prune(now);
    const held = this.live(runId, now) ?? newHeld(player, now);
    if (held.player !== player) return;
    held.seen = now;
    // What it wore of the chase (HOR-6135), whatever else it counts for: a charm seen is held against the clear.
    for (const worn of c.cw ?? []) if (!held.cw?.some(([id]) => id === worn[0]) && (held.cw?.length ?? 0) < CHASE_SEEN_MOST) held.cw = [...(held.cw ?? []), worn];
    const late = c.late;
    const follows = !!late && late.holds && late.prev === (held.head ?? runId);
    // Taken already (a live one whose answer was lost, saved and sent late; or one sent again): it counts once, and a
    // late copy that follows moves the chain on.
    if (c.k !== undefined && held.ks.includes(c.k)) {
      if (late && follows && late.h !== held.head) {
        held.head = late.h;
        held.late++;
      }
      return this.rows.set(runId, held);
    }
    if (late) {
      if (late.h === held.head) return this.rows.set(runId, held);
      if (!follows) {
        held.broken = true;
        return this.rows.set(runId, held);
      }
      held.head = late.h;
      held.late++;
    }
    if (c.k !== undefined) held.ks.push(c.k);
    else held.nk++;
    if (c.failed.some((reason) => !held.failed.includes(reason)) && c.record !== undefined && held.kept.length < CHECK_FAILED_KEPT) held.kept.push(deflateRawSync(c.record).toString('base64'));
    for (const reason of c.failed) if (!held.failed.includes(reason)) held.failed.push(reason);
    const counts = late ? lateCounts(held, c, now) : liveCounts(held, c, now);
    if (counts && held.ats.length < CHECK_ATS_MOST) held.ats.push(Math.round(c.at * 10) / 10);
    this.rows.set(runId, held);
  }

  /** What's held of `runId`'s checkpoints, if they came from `player`. */
  get(runId: string, player: string, now: number): Readonly<Held> | null {
    const held = this.live(runId, now);
    return held && held.player === player ? held : null;
  }

  drop(runId: string) {
    this.rows.delete(runId);
  }

  get size() {
    return this.rows.size;
  }

  /** A checkpoint came from release `build`: `from` is the oldest; true when it moved. */
  arm(build: string) {
    const id = buildIdOf(build);
    const from = this.rows.from();
    if (from !== null && !olderBuild(id, from)) return false;
    this.rows.setFrom(id);
    return true;
  }

  /**
   * One step of the prune, at most once every CHECK_PRUNE_EVERY: the runs past CHECKS_TTL_MS, CHECK_PRUNE_STEP at most;
   * and at most once every CHECK_TRIM_EVERY, as many past CHECK_RUNS_MOST. How many went.
   */
  prune(now: number) {
    if (now - this.pruned < CHECK_PRUNE_EVERY) return 0;
    this.pruned = now;
    const pruned = this.rows.prune(now - CHECKS_TTL_MS, CHECK_PRUNE_STEP);
    // The cap counts the rows, so it's read less often: once an hour, and at the first prune.
    if (now - this.trimmed < CHECK_TRIM_EVERY) return pruned;
    this.trimmed = now;
    return pruned + this.rows.trim(CHECK_RUNS_MOST, CHECK_PRUNE_STEP, now - CHECK_RECENT_MS);
  }

  /** `runId`'s held, unless it's past CHECKS_TTL_MS (waiting for the prune). */
  private live(runId: string, now: number) {
    const held = this.rows.get(runId);
    return held && now - held.seen < CHECKS_TTL_MS ? held : undefined;
  }
}

/**
 * Whether a live checkpoint counts for coverage: the first, or one whose run clock is no further on from where the live
 * ones began than the service's clock plus CHECK_SLACK, her level and experience no lower than the last counted's. A
 * clock gone back is a resume and starts again, RESUME_MIN_MS after the last at the soonest.
 */
function liveCounts(held: Held, c: Taken, now: number) {
  const mark: Mark = { at: c.at, seen: now, level: c.level, xp: c.xp };
  const { seg, last } = held;
  if (!seg || !last || (c.at < last.at && now - last.seen >= RESUME_MIN_MS)) {
    held.seg = mark;
    held.last = mark;
    return true;
  }
  if (c.at < last.at) return false;
  if (c.at - seg.at > (now - seg.seen) / 1000 + CHECK_SLACK || !notBelow(c, last)) return false;
  held.last = mark;
  return true;
}

/** Whether a late checkpoint counts for coverage: her level and experience no lower than the last counted late one's, unless the clock went back. */
function lateCounts(held: Held, c: Taken, now: number) {
  const last = held.lateLast;
  if (last && c.at >= last.at && !notBelow(c, last)) return false;
  held.lateLast = { at: c.at, seen: now, level: c.level, xp: c.xp };
  return true;
}

/** Everyone's checkpoints an hour, by the minute: CHECK_GLOBAL at most. */
export class HourCount {
  private minutes = new Map<number, number>();
  private readonly most: number;
  constructor(most: number) {
    this.most = most;
  }
  /** Counts one at `now`; false once the hour has had its share. */
  take(now: number) {
    const minute = Math.floor(now / 60_000);
    let sum = 0;
    for (const [m, n] of this.minutes) {
      if (m <= minute - 60) this.minutes.delete(m);
      else sum += n;
    }
    if (sum >= this.most) return false;
    this.minutes.set(minute, (this.minutes.get(minute) ?? 0) + 1);
    return true;
  }
}

/** What the checkpoints' route borrows from the service's handler. */
export interface ChecksContext {
  checks: Checks;
  store: RunStore;
  now(): number;
  log(line: string): void;
  acceptDev: boolean;
  site?(fresh?: boolean): { releases: Release[] | null; tables: ItemTables | null };
  /** The body as JSON on the checkpoints' bucket, or the answer refusing it. */
  body(): Promise<{ raw: unknown } | Answer>;
  /** Everyone's count (CHECK_GLOBAL): false once it's full. */
  overall(now: number): boolean;
}

/** POST /checks: a checkpoint held to the legit rules, and the same answer whatever it found. */
export async function checkpoint(ctx: ChecksContext): Promise<Answer> {
  const now = ctx.now();
  const body = await ctx.body();
  if (!('raw' in body)) return body;
  if (!ctx.overall(now)) return { status: 429, body: { error: 'busy' }, headers: { 'Retry-After': '600' } };
  const sent = body.raw;
  if (!isPlainObject(sent) || !('record' in sent)) return refuse(400, 'malformed');
  const k = sent.k;
  if (k !== undefined && !(typeof k === 'number' && Number.isInteger(k) && k >= 0 && k <= 1023)) return refuse(400, 'malformed');
  const keys = Object.keys(sent).length - (k === undefined ? 0 : 1);
  const seal = sent.v === LATE_VERSION && keys === 3 ? readSeal(sent.late) : null;
  if (!(sent.v === CHECK_VERSION && keys === 2) && !seal) return refuse(400, 'malformed');
  const record = validateRecord(sent.record);
  if ('error' in record) return refuse(400, record.error);
  if (record.board.kind !== 'tier') return refuse(400, 'board');
  if (!ctx.acceptDev && DEV_BUILD.test(record.build)) return refuse(400, 'build');
  const ok: Answer = { status: 201, body: { ok: true } };
  if (ctx.store.index.has(record.runId)) return ok;
  const site = ctx.site?.() ?? { releases: null, tables: null };
  const legit: LegitContext = { ...site, now, acceptDev: ctx.acceptDev, sent: (sent.record as { v: number }).v };
  const failed = refusals(record, legit).filter((r) => !UNJUDGED.includes(r));
  // The seal is over the record as the game wrote it, which JSON.stringify gives back from what it parsed.
  const text = JSON.stringify(sent.record);
  const late = seal && { ...seal, holds: seal.h === lateSeal(seal.prev, text) };
  const cw = wornChase(record);
  const taken: Taken = { at: record.time, level: record.hero.level, xp: record.hero.xp, failed, ...(k !== undefined && { k }), ...(failed.length && { record: text }), ...(late && { late }), ...(cw.length && { cw }) };
  ctx.checks.add(record.runId, await publicId(record.player), taken, now);
  if (site.releases && buildFits(record.build, site.releases, now) && ctx.checks.arm(record.build)) ctx.log(`leaderboard: checkpoints required from ${ctx.checks.from} on`);
  const mode = record.mode === 'hc' ? 'hardcore ' : '';
  if (failed.length) ctx.log(`leaderboard: a ${mode}tier ${record.board.tier} checkpoint failed (${record.hero.class}, level ${record.hero.level}): ${refusalLine(record, legit, failed)}`);
  return ok;
}

/** A late checkpoint's `late`: the seal before (a run id or a seal) and its own, or null for any other shape. */
function readSeal(raw: unknown): { prev: string; h: string } | null {
  if (!isPlainObject(raw) || Object.keys(raw).length !== 2) return null;
  const { prev, h } = raw;
  return typeof prev === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(prev) && typeof h === 'string' && /^[0-9a-f]{64}$/.test(h) ? { prev, h } : null;
}

/**
 * Whether a run's failing checkpoints still fail by the rules as they stand (`legit`, the run's own context): each kept
 * record judged again. One kept none still fails.
 */
function stillFails(held: Readonly<Held>, legit: LegitContext) {
  if (!held.kept.length) return true;
  return held.kept.some((z) => {
    const raw = JSON.parse(inflateRawSync(Buffer.from(z, 'base64')).toString('utf8')) as { v?: number };
    const record = validateRecord(raw);
    return 'error' in record || refusals(record, { ...legit, sent: raw.v }).some((r) => !UNJUDGED.includes(r));
  });
}

/**
 * A tier clear's verdict on its checkpoints: refused (`refused`: a checkpoint that fails the rules as they stand now),
 * or whether it's `unseen`: too few seen, a broken chain of late ones, a count or seal other than what was taken, or
 * an older release than the checkpoints' played past its grace. How many came late, for the log, and whether
 * checkpoints that failed pass now (`cleared`: a rule put right since). A difficulty's run has none.
 */
export function runChecks(checks: Checks, record: RunRecord, player: string, legit: LegitContext, now: number): { refused: true } | { unseen: boolean; late: number; cleared?: true; worn: ChaseFind[] } {
  if (record.board.kind !== 'tier') return { unseen: false, late: 0, worn: [] };
  const held = checks.get(record.runId, player, now);
  if (held?.failed.length && stillFails(held, legit)) return { refused: true };
  const late = held?.late ?? 0;
  // The chase charms its checkpoints saw worn (HOR-6135), for the ledger's verdict.
  const worn = [...(held?.cw ?? [])];
  const out = (unseen: boolean) => ({ unseen, late, worn, ...(held?.failed.length && { cleared: true as const }) });
  const from = checks.from;
  if (!from) return out(!!held?.broken);
  const id = buildIdOf(record.build);
  if (olderBuild(id, from)) {
    // An older release than the checkpoints': judged as before them within CHECKS_GRACE_MS; past it, kept, never ranked.
    const release = legit.releases?.find((r) => r.id === from);
    return out(!!release && Date.parse(record.endedAt) > liveAt(release) + CHECKS_GRACE_MS);
  }
  // A dev or seed build has no place among the releases: never held to coverage.
  if (id !== from && !olderBuild(from, id)) return out(!!held?.broken);
  const sent = record.checks;
  const taken = held ? held.ks.length + held.nk : 0;
  const matches = !!sent && sent.n === taken && sent.h === (held?.head ?? record.runId);
  return out(!!held?.broken || !matches || !covered(held?.ats ?? [], record.time));
}
