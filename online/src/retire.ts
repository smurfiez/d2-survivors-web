// Old builds' replay jobs retired at a release (the owner's 28 Nov: "keep what matters"): at a release players' apps
// re-extract their game data, so they lease none of the builds before's jobs (a lease needs the job's exact build and
// data, playerReplays.ts) and only the replay box and the owner's PC could play them, busy with the fresh boards' places.
// This decides which of those jobs still matter and takes the rest off the queue, through each account object's own
// path (replays.ts `retireJobs`), never by deleting D1's notes behind the objects' backs.
//
// - **Never destructive** (the owner's: "Don't tell me later we deleted data we needed"): a retired job only leaves the
//   queue. Its row stays in the object as `retired` (its build and why), and the run, its board row, its start save, its
//   batches and logs in R2 (and a tail) all stay: no sweep deletes a run's logs for being unproven (replays.ts
//   sweepLogs takes refused runs' alone), and none reads `retired`. A run left with nothing replaying it is unchecked
//   again, as `dropLoose` leaves one: unranked and unpunished, as any run the sample never picked, never refused,
//   never flagged; its row on a board says `unchecked` and the hourly sweep still asks it as a place if it would place
//   (placeLater). A later chain asks it again (`queue` takes a retired job back), and so do `replay-run` and `unretire`.
// - **What's kept** (`keepRule`, the first that holds names it; each has the owner's or the lead's word, 28 Nov):
//   `hardcore` every Hardcore job (tails above all, the ladder); `place` a place's job, its chain's, backlog's or gear's
//   acts, or one at a place's priority; `asked` a moderator's ask or the server's re-check; `playing` one a consumer has
//   taken or players' apps hold a lease on; `account` every job of an account hidden or banned, with a refused or held
//   run or any flag in the moderation log (KEEP_ACTIONS: the `flagged` listing's and a moderator's acting against it),
//   a canary's, or on the keep list the call brings (the lead's watched accounts); `hero` every job of a hero (account,
//   mode, class) who was in the top 100 of any board before the reset, her clears past it too (`topHero`); `board` a
//   run whose clear stays on a board after the reset (its row in board_runs, ranked or being checked) or on The
//   Siege's; `facts` a job whose run's facts aren't known (kept: nothing to judge it by); `audit` a deterministic share
//   of the rest (`auditPick`, 2%), so the box still audits some, the same jobs on a re-run. `gone`: an account deleted,
//   left alone (its object answers none as a job of it comes).
// - **The dry run** (`retirePage`) reads D1 alone, a page of the queue at a time: what a job's object knows beyond D1
//   (a moderator's ask, a place's hold, a job's board) only keeps more, so it says the most that would go. **Applying**
//   (`retireAccount`) goes one account object at a time, by the tool (tools/online-retire.ts), spaced and resumable.
// - **Logged:** one line a retiring object (`retire-jobs`, its count and builds), and one a job's way back
//   (`unretire-jobs`): `unretireAccount` asks each retired job again at its own reason, as it was.
import { askAccountWithin } from './account.ts';
import { resetsOf } from './boardReset.ts';
import type { Env, Mode } from './env.ts';
import { ApiError } from './http.ts';
import { BOARD_MOST } from './boards.ts';
import { siegeBoardOn } from './replayCost.ts';
import { REASONS } from './replayRules.ts';

/** Why a job is kept, or `retire`. */
export type RetireRule = 'gone' | 'hardcore' | 'place' | 'asked' | 'playing' | 'account' | 'hero' | 'board' | 'facts' | 'audit' | 'retire';

/** The rules in the order they're read: each kept job is counted under the first that holds. */
export const RETIRE_RULES: readonly RetireRule[] = ['gone', 'hardcore', 'place', 'asked', 'playing', 'account', 'hero', 'board', 'facts', 'audit', 'retire'];

/** The reasons whose jobs a place waits on (its own, its chain's, backlog's and gear's acts) or a hero's tail is. */
export const PLACE_REASONS = new Set(['tail', 'place', 'chain', 'backlog', 'item']);

/**
 * The moderation log's lines that keep an account's jobs: the `flagged` listing's (moderation.ts FLAGS, by the replays,
 * and a speed stop by `runs`), a refusal held for review, a faulted item, and a moderator acting against it. Never
 * `foreign-app` (HOR-9107): another app's runs are worth no replay, nor keeping one.
 */
export const KEEP_ACTIONS = {
  replays: ['flag', 'replay-error', 'silent-end', 'refused', 'held', 'faulted', 'modified', 'canary', 'player-apart', 'player-audit', 'apps-against', 'players-refused'],
  runs: ['speed'],
  moderator: ['hide-run', 'hide-account', 'ban', 'junk-loot'],
} as const;

/** The moderation log's lines of a moderator asking an account's runs again: its jobs are kept as asked. */
export const ASK_ACTIONS = ['replay-again', 'replay-run', 'free-locked', 'unretire-jobs'] as const;

/** The audit share kept of the jobs that would go (the lead's 2%), by job id. */
export const AUDIT_SHARE = 0.02;

/** A job's page of the dry run, at most. */
export const PAGE_MOST = 500;

/** D1's bound values a statement, at most (Cloudflare's 100): a list of ids is read this many at a time. */
const BOUND_MOST = 90;

/** How long the route waits on an account object (account.ts askAccountWithin): a busy one is passed by, never waited on. */
export const OBJECT_WAIT_MS = 20_000;

/** A job as the rules read it: D1's note, and what its object adds where it was asked (`object`). */
export interface RetireJob {
  job: string;
  account: string;
  mode: Mode;
  run: string;
  reason: string | null;
  priority: number;
  build: string | null;
  kind: string | null;
  /** The run's class and tier: its object's, else its facts' (run_facts), null where neither is known. */
  cls: string | null;
  tier: number | null;
  /** The object's alone: a moderator's or the server's ask, a place's hold on it, the standing it proves. */
  object?: { asked: string | null; held: boolean; board: string | null; tail: boolean };
}

/** What D1 says of an account, read once a call. */
export interface AccountFacts {
  state: string | null;
  flagged: string[];
  asked: boolean;
  canary: boolean;
  kept: boolean;
}

/** What D1 says of a job's run and note. */
export interface JobFacts {
  /** Its row on a Terror board after the reset (board_runs): its proof, or null with none. */
  row: string | null;
  siege: boolean;
  /** A consumer took it, or players' apps hold a lease on it. */
  playing: boolean;
}

/** A job's share for the audit kept: its id hashed (FNV-1a, 32 bits) to [0, 1), the same every run. */
export function auditPick(job: string, share = AUDIT_SHARE): boolean {
  let h = 0x811c9dc5;
  for (let i = 0; i < job.length; i++) {
    h ^= job.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h / 2 ** 32 < share;
}

/** The first rule that keeps a job, or `retire`. `top`: whether its hero was in a top 100 before the reset. */
export function keepRule(job: RetireJob, account: AccountFacts, facts: JobFacts, top: boolean, share = AUDIT_SHARE): RetireRule {
  if (account.state === null) return 'gone';
  if (job.mode === 'hardcore' || job.object?.tail) return 'hardcore';
  if ((job.reason !== null && PLACE_REASONS.has(job.reason)) || job.priority >= REASONS.place || job.object?.held || job.object?.board) return 'place';
  if (job.object ? job.object.asked !== null : account.asked) return 'asked';
  if (facts.playing) return 'playing';
  if (account.state !== 'active' || account.flagged.length || account.canary || account.kept) return 'account';
  if (top) return 'hero';
  if (facts.row === 'proven' || facts.row === 'checking' || facts.siege) return 'board';
  if (job.cls === null) return 'facts';
  if (auditPick(job.job, share)) return 'audit';
  return 'retire';
}

/** A job id's run (replays.ts queue: `<account>:<mode>:<run>:<up to>[:tail]`). */
export function runOfJob(job: string): string {
  return job.split(':')[2] ?? '';
}

/** The builds a call names: a list of 1 to 20 build ids. */
export function buildsOf(given: unknown): string[] {
  const list = Array.isArray(given) ? given : typeof given === 'string' ? given.split(',') : [];
  const builds = [...new Set(list.map((b) => String(b).trim()).filter(Boolean))];
  if (!builds.length || builds.length > 20 || builds.some((b) => !/^[A-Za-z0-9._-]{1,40}$/.test(b))) throw new ApiError(400, 'builds', 'builds is a list of 1 to 20 build ids (20261125.1, ...).');
  return builds;
}

/** The keep list a call brings (the lead's watched accounts): account ids. */
export function keepOf(given: unknown): Set<string> {
  const list = Array.isArray(given) ? given : [];
  if (list.length > 5000 || list.some((a) => typeof a !== 'string' || !/^a[A-Za-z0-9_-]{8,40}$/.test(a))) throw new ApiError(400, 'keep', 'keep is a list of account ids, 5,000 at most.');
  return new Set(list as string[]);
}

/** The share kept as audits: 0 to 1, AUDIT_SHARE unset. */
export function shareOf(given: unknown): number {
  if (given === undefined || given === null) return AUDIT_SHARE;
  if (typeof given !== 'number' || !(given >= 0 && given <= 1)) throw new ApiError(400, 'share', 'share is a number from 0 to 1.');
  return given;
}

/** `ids` read `BOUND_MOST` at a time: the rows each part's statement answers, all together. */
async function inParts<T>(ids: readonly string[], read: (part: string[], marks: string) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += BOUND_MOST) {
    const part = ids.slice(i, i + BOUND_MOST);
    out.push(...(await read(part, part.map((_, k) => `?${k + 1}`).join(', '))));
  }
  return out;
}

/** D1's facts of each account (its state, its lines in the log, a canary of it), the keep list's members marked. */
export async function accountFacts(env: Env, accounts: readonly string[], keep: ReadonlySet<string>): Promise<Map<string, AccountFacts>> {
  const out = new Map<string, AccountFacts>();
  // A canary's account (replay_canaries: a few hundred rows at most, kept 90 days; no index by account).
  const canaries = new Set((await env.DB.prepare('SELECT DISTINCT account FROM replay_canaries').all<{ account: string }>()).results.map((r) => r.account));
  for (const id of accounts) {
    const row = await env.DB.prepare(
      `SELECT (SELECT state FROM accounts WHERE id = ?1) AS state,
         (SELECT GROUP_CONCAT(DISTINCT m.action) FROM moderation m WHERE m.account = ?1 AND (
            (m.actor = 'replays' AND m.action IN (${KEEP_ACTIONS.replays.map((a) => `'${a}'`).join(', ')}))
            OR (m.actor = 'runs' AND m.action IN (${KEEP_ACTIONS.runs.map((a) => `'${a}'`).join(', ')}))
            OR m.action IN (${KEEP_ACTIONS.moderator.map((a) => `'${a}'`).join(', ')}))) AS flagged,
         EXISTS (SELECT 1 FROM moderation m WHERE m.account = ?1 AND m.action IN (${ASK_ACTIONS.map((a) => `'${a}'`).join(', ')})) AS asked`,
    )
      .bind(id)
      .first<{ state: string | null; flagged: string | null; asked: number }>();
    out.set(id, { state: row?.state ?? null, flagged: row?.flagged ? row.flagged.split(',') : [], asked: row?.asked === 1, canary: canaries.has(id), kept: keep.has(id) });
  }
  return out;
}

/** D1's facts of each job: its run's row on a board after the reset, on The Siege's, and whether it's playing now. */
export async function jobFacts(env: Env, jobs: readonly { job: string; run: string }[]): Promise<Map<string, JobFacts>> {
  const runs = [...new Set(jobs.map((j) => j.run))];
  const rows = new Map((await inParts(runs, async (part, marks) => (await env.DB.prepare(`SELECT id, proof FROM board_runs WHERE id IN (${marks})`).bind(...part).all<{ id: string; proof: string }>()).results)).map((r) => [r.id, r.proof]));
  let siege = new Set<string>();
  // The Siege's board off (HOR-8821, the `siege-board` dial): a run of it proves no standing.
  if (await siegeBoardOn(env, Date.now())) {
    try {
      siege = new Set((await inParts(runs, async (part, marks) => (await env.DB.prepare(`SELECT id FROM siege_runs WHERE id IN (${marks})`).bind(...part).all<{ id: string }>()).results)).map((r) => r.id));
    } catch {
      // A D1 before The Siege's board (migration 0033): no run of it is on one.
    }
  }
  const ids = jobs.map((j) => j.job);
  const taken = new Set((await inParts(ids, async (part, marks) => (await env.DB.prepare(`SELECT job FROM replay_waiting WHERE job IN (${marks}) AND taken IS NOT NULL`).bind(...part).all<{ job: string }>()).results)).map((r) => r.job));
  const leased = new Set((await inParts(ids, async (part, marks) => (await env.DB.prepare(`SELECT job FROM player_jobs WHERE job IN (${marks}) AND state = 'open'`).bind(...part).all<{ job: string }>()).results)).map((r) => r.job));
  return new Map(jobs.map((j) => [j.job, { row: rows.get(j.run) ?? null, siege: siege.has(j.run), playing: taken.has(j.job) || leased.has(j.job) }]));
}

/**
 * Whether a hero (account, mode, class) was in the top 100 of any Terror board before the latest reset (the owner's 28
 * Nov: "that's where cheating pays most"): any of her clears, ranked or being checked, on the boards or in the reset's
 * archive (board_runs_reset), with fewer than BOARD_MOST other active players' ranked clears faster on its board, as
 * the boards stood before it (boards.ts placeOf's count). Her deepest boards first: most heroes are there at once.
 */
export async function topHero(env: Env, account: string, mode: Mode, cls: string): Promise<boolean> {
  const reset = (await resetsOf(env.DB)).at(-1) ?? null;
  const own = (
    await env.DB.prepare(
      `SELECT tier, MIN(time) AS time FROM (
         SELECT tier, time FROM board_runs WHERE account = ?1 AND mode = ?2 AND class = ?3 AND proof IN ('proven', 'checking') AND ended < ?4
         UNION ALL SELECT tier, time FROM board_runs_reset WHERE account = ?1 AND mode = ?2 AND class = ?3 AND proof IN ('proven', 'checking')
       ) GROUP BY tier ORDER BY tier DESC`,
    )
      .bind(account, mode, cls, reset?.at ?? Number.MAX_SAFE_INTEGER)
      .all<{ tier: number; time: number }>()
  ).results;
  for (const board of own) {
    // Past the reset's tier its clears before it are in its archive; at or under it, on the boards (those ended before it).
    const archived = reset !== null && board.tier > reset.above;
    const table = archived ? 'board_runs_reset' : 'board_runs';
    const ahead = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM (SELECT DISTINCT b.account FROM ${table} b JOIN accounts a ON a.id = b.account
         WHERE b.mode = ?1 AND b.tier = ?2 AND b.class = ?3 AND b.time < ?4 AND b.account != ?5 AND b.proof = 'proven' AND b.hidden = 0 AND a.state = 'active'
           ${archived ? 'AND b.reset_at = ?6' : 'AND b.ended < ?6'} LIMIT ?7)`,
    )
      .bind(mode, board.tier, cls, board.time, account, archived ? reset!.at : (reset?.at ?? Number.MAX_SAFE_INTEGER), BOARD_MOST)
      .first<{ n: number }>();
    if ((ahead?.n ?? 0) < BOARD_MOST) return true;
  }
  return false;
}

/** Each job's rule, from D1 and (where given) its object; `tops` caches each hero's `topHero` across calls of one pass. */
export async function rulesOf(env: Env, jobs: readonly RetireJob[], keep: ReadonlySet<string>, share: number, tops = new Map<string, boolean>()): Promise<Map<string, RetireRule>> {
  const accounts = await accountFacts(env, [...new Set(jobs.map((j) => j.account))], keep);
  const facts = await jobFacts(env, jobs);
  const out = new Map<string, RetireRule>();
  for (const job of jobs) {
    const account = accounts.get(job.account)!;
    const fact = facts.get(job.job)!;
    // The hero's place asked only where nothing before it keeps the job (each a few indexed reads).
    const before = keepRule(job, account, fact, false, 0);
    let top = false;
    if (before === 'board' || before === 'facts' || before === 'retire') {
      const key = `${job.account}:${job.mode}:${job.cls}`;
      if (job.cls !== null && !tops.has(key)) tops.set(key, await topHero(env, job.account, job.mode, job.cls));
      top = job.cls !== null && tops.get(key) === true;
    }
    out.set(job.job, keepRule(job, account, fact, top, share));
  }
  return out;
}

/** A dry run's page: the queue's jobs on `builds` after `after` (by job id), each with its rule. Changes nothing. */
export async function retirePage(env: Env, builds: readonly string[], after: string, most: number, keep: ReadonlySet<string>, share: number) {
  const marks = builds.map((_, i) => `?${i + 3}`).join(', ');
  const { results } = await env.DB.prepare(
    `SELECT job, account, mode, reason, priority, build, kind FROM replay_waiting WHERE job > ?1 AND build IN (${marks}) ORDER BY job LIMIT ?2`,
  )
    .bind(after, Math.min(Math.max(1, most), PAGE_MOST), ...builds)
    .all<{ job: string; account: string; mode: Mode; reason: string | null; priority: number; build: string | null; kind: string | null }>();
  const runs = results.map((r) => runOfJob(r.job));
  const known = new Map((await inParts([...new Set(runs)], async (part, m) => (await env.DB.prepare(`SELECT run, class, tier FROM run_facts WHERE run IN (${m})`).bind(...part).all<{ run: string; class: string; tier: number | null }>()).results)).map((r) => [r.run, r]));
  const jobs: RetireJob[] = results.map((r) => {
    const run = runOfJob(r.job);
    return { ...r, run, cls: known.get(run)?.class ?? null, tier: known.get(run)?.tier ?? null };
  });
  const rules = await rulesOf(env, jobs, keep, share);
  return {
    jobs: jobs.map((j) => ({ job: j.job, account: j.account, mode: j.mode, run: j.run, reason: j.reason, priority: j.priority, build: j.build, kind: j.kind, cls: j.cls, tier: j.tier, rule: rules.get(j.job)! })),
    next: results.length === Math.min(Math.max(1, most), PAGE_MOST) ? results.at(-1)!.job : null,
  };
}

/** A job waiting in an account object as it answers `retireCandidates` (replays.ts). */
export interface Candidate {
  job: string;
  run: string;
  reason: string;
  priority: number;
  tail: boolean;
  asked: string | null;
  held: boolean;
  board: string | null;
  cls: string;
  tier: number | null;
  kind: string;
  build: string;
}

/**
 * One account object's jobs on `builds` (a mode's): each with its rule, and with `apply` those whose rule is `retire`
 * retired by the object, which looks at each again first. Logged as `retire-jobs` where any went.
 */
export async function retireAccount(env: Env, who: { actor: string; reason: string }, account: { id: string; created: number }, mode: Mode, builds: readonly string[], apply: boolean, keep: ReadonlySet<string>, share: number, now: number) {
  const asked = await askAccountWithin(env, { op: 'retireCandidates', builds: [...builds], mode, account, now }, OBJECT_WAIT_MS);
  if (!asked) throw new ApiError(503, 'object_busy', 'The account object did not answer in time: nothing was retired. Passed by; try it later.');
  const candidates = ((await asked.json()) as { jobs?: Candidate[] }).jobs ?? [];
  const jobs: RetireJob[] = candidates.map((c) => ({ job: c.job, account: account.id, mode, run: c.run, reason: c.reason, priority: c.priority, build: c.build, kind: c.kind, cls: c.cls, tier: c.tier, object: { asked: c.asked, held: c.held, board: c.board, tail: c.tail } }));
  const rules = await rulesOf(env, jobs, keep, share);
  const going = jobs.filter((j) => rules.get(j.job) === 'retire').map((j) => j.job);
  let retired: string[] = [];
  if (apply && going.length) {
    const why = `${who.reason}`.slice(0, 200);
    const answer = await askAccountWithin(env, { op: 'retireJobs', jobs: going, why, mode, account, now }, OBJECT_WAIT_MS);
    if (!answer) throw new ApiError(503, 'object_busy', 'The account object did not answer in time: what it retired is in its own rows (`unretire` takes them back). Not asked again.');
    retired = ((await answer.json()) as { retired?: string[] }).retired ?? [];
    if (retired.length) {
      await env.DB.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6)')
        .bind(now, who.actor, 'retire-jobs', account.id, mode, `${retired.length} jobs of ${builds.join(', ')}: ${who.reason}`.slice(0, 500))
        .run();
    }
  }
  return { account: account.id, mode, apply, jobs: jobs.map((j) => ({ job: j.job, run: j.run, reason: j.reason, build: j.build, kind: j.kind, cls: j.cls, tier: j.tier, rule: rules.get(j.job)! })), retired };
}

/** An account object's retired jobs (on `builds`, or every build) asked again as they were (replays.ts `unretireJobs`). Logged. */
export async function unretireAccount(env: Env, who: { actor: string; reason: string }, account: { id: string; created: number }, mode: Mode, builds: readonly string[] | null, now: number) {
  const answer = await askAccountWithin(env, { op: 'unretireJobs', builds: builds ? [...builds] : null, mode, account, now }, OBJECT_WAIT_MS);
  if (!answer) throw new ApiError(503, 'object_busy', 'The account object did not answer in time. Not asked again: `unretire` it once more later (asking twice is safe).');
  const jobs = ((await answer.json()) as { jobs?: number }).jobs ?? 0;
  if (jobs) {
    await env.DB.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6)')
      .bind(now, who.actor, 'unretire-jobs', account.id, mode, `${jobs} jobs${builds ? ` of ${builds.join(', ')}` : ''} asked again: ${who.reason}`.slice(0, 500))
      .run();
  }
  return { account: account.id, mode, jobs };
}

/** The accounts and modes a `retire-jobs` line names since `since` (the moderation log's time index), for `unretire`. */
export async function retiredSince(env: Env, since: number): Promise<{ account: string; mode: Mode; at: number; reason: string }[]> {
  return (
    await env.DB.prepare("SELECT account, mode, at, reason FROM moderation WHERE at >= ?1 AND action = 'retire-jobs' ORDER BY at")
      .bind(since)
      .all<{ account: string; mode: Mode; at: number; reason: string }>()
  ).results;
}
