/**
 * Old builds' replay jobs retired at a release, from the owner's terminal (online/src/retire.ts; the owner's 28 Nov:
 * "keep what matters"), as `npm run online:mod -- retire-old-jobs` and `unretire` (tools/online-mod.ts reads the key
 * and asks "live" typed before any change):
 *
 * - **The dry run, always first:** the queue's jobs on the builds a page at a time (`/replays/retire` with no account),
 *   each with the rule that keeps it or `retire`, counted by build, kind, reason and rule, with a sample of what would
 *   go. D1's view: what an object knows beyond it only keeps more, so it says the most that would go. Changes nothing.
 * - **Applying** (`--apply`): the accounts and modes with a job to retire, one account object at a time, spaced
 *   (`--pace`, 1.5 s, and never sooner than the last call took), `--limit` of them at most a session. The server's
 *   health is read before each: slow (past `SLOW_MS`) or failing, it stops (23 Nov, HOR-8527: bulk account changes
 *   jammed live's objects). A call never answered in time is never sent again by it: it stops and names the account.
 *   Each object done is written to a state file at once, so the same command goes on from where it stopped.
 * - **The way back** (`unretire`): an account's retired jobs asked again as they were, or every account a `retire-jobs`
 *   line names since `--since`, paced as above.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/** A call to the admin API: its status, body and time, or null where it didn't answer within `ms` (never sent again). */
export type Post = (path: string, body: Record<string, unknown>, ms: number) => Promise<{ status: number; body: Record<string, any>; ms: number } | null>;
/** The server's /health: whether it answered ok, and how long it took. */
export type Health = () => Promise<{ ok: boolean; ms: number }>;
export type Sleep = (ms: number) => Promise<void>;

/** The health past which it stops (its own slowness first: a pause before the players feel it). */
export const SLOW_MS = 2_000;
/** A call's wait, at most: one not answered by then isn't sent again. */
export const CALL_MS = 30_000;
/** A call past this is slow: it stops after it. */
export const CALL_SLOW_MS = 10_000;
/** Between account objects, at the least. */
export const PACE_MS = 1_500;
/** Between the dry run's pages. */
export const PAGE_PACE_MS = 250;

/** A job as the dry run answers it. */
export interface PlannedJob {
  job: string;
  account: string;
  mode: string;
  run: string;
  reason: string | null;
  build: string | null;
  kind: string | null;
  cls: string | null;
  tier: number | null;
  rule: string;
}

/** What the dry run found. */
export interface Plan {
  total: number;
  byRule: Record<string, number>;
  byBuild: Record<string, Record<string, number>>;
  byKind: Record<string, Record<string, number>>;
  byReason: Record<string, Record<string, number>>;
  /** Each account and mode with a job to retire, and how many: the objects `--apply` asks. */
  objects: { account: string; mode: string; jobs: number }[];
  sample: PlannedJob[];
}

/** What a session keeps between runs of the same command: each object done (or found gone), and one left unknown. */
export interface RetireState {
  env: string;
  builds: string[];
  done: Record<string, { retired: number; at: number; gone?: true }>;
  unknown?: string;
}

const bump = (to: Record<string, Record<string, number>>, key: string, rule: string) => {
  const row = (to[key] ??= {});
  row[rule] = (row[rule] ?? 0) + 1;
};

/** The dry run, page by page: counted and the objects to ask listed. Stops (throws) where the server slows or refuses. */
export async function dryRun(post: Post, health: Health, sleep: Sleep, ask: { builds: string[]; reason: string; keep: string[]; share?: number }, log: (line: string) => void = () => {}): Promise<Plan> {
  const plan: Plan = { total: 0, byRule: {}, byBuild: {}, byKind: {}, byReason: {}, objects: [], sample: [] };
  const objects = new Map<string, number>();
  let after = '';
  for (let page = 0; ; page++) {
    await healthy(health);
    const answer = await post('/replays/retire', { reason: ask.reason, builds: ask.builds, keep: ask.keep, ...(ask.share !== undefined && { share: ask.share }), after }, CALL_MS);
    if (!answer) throw new Error(`the dry run's page after ${after || 'the start'} didn't answer in ${CALL_MS / 1000} s: stopped (nothing changed)`);
    if (answer.status !== 200) throw new Error(`the dry run's page after ${after || 'the start'}: ${answer.status} ${JSON.stringify(answer.body).slice(0, 300)}`);
    for (const job of (answer.body.jobs ?? []) as PlannedJob[]) {
      plan.total++;
      plan.byRule[job.rule] = (plan.byRule[job.rule] ?? 0) + 1;
      bump(plan.byBuild, job.build ?? 'none', job.rule);
      bump(plan.byKind, job.kind ?? 'none', job.rule);
      bump(plan.byReason, job.reason ?? 'none', job.rule);
      if (job.rule === 'retire') {
        const key = `${job.account}:${job.mode}`;
        objects.set(key, (objects.get(key) ?? 0) + 1);
        if (plan.sample.length < 12) plan.sample.push(job);
      }
    }
    if (page % 20 === 19) log(`  ... ${plan.total} jobs read`);
    if (!answer.body.next) break;
    after = String(answer.body.next);
    if (answer.ms > CALL_SLOW_MS) throw new Error(`a dry run page took ${Math.round(answer.ms / 1000)} s: stopped (nothing changed); run it again later`);
    await sleep(PAGE_PACE_MS);
  }
  plan.objects = [...objects].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([key, jobs]) => ({ account: key.split(':')[0], mode: key.split(':')[1], jobs }));
  return plan;
}

/** The health read, or a stop. */
async function healthy(health: Health) {
  const h = await health();
  if (!h.ok) throw new Error("the server's health didn't answer ok: stopped; the same command goes on from here once it does");
  if (h.ms > SLOW_MS) throw new Error(`the server's health took ${h.ms} ms (past ${SLOW_MS}): stopped; the same command goes on from here once it's calm`);
}

/** The dry run's counts as lines to read. */
export function planText(plan: Plan, builds: string[]): string[] {
  const rules = Object.keys(plan.byRule).sort();
  const row = (counts: Record<string, number>) => rules.map((r) => `${r} ${counts[r] ?? 0}`).join(', ');
  const kept = plan.total - (plan.byRule.retire ?? 0);
  return [
    `The queue's jobs on ${builds.join(', ')}: ${plan.total}. Kept ${kept}, to retire ${plan.byRule.retire ?? 0} (at most: D1's view; an object's own asks and holds keep more).`,
    'Kept by rule (the first that holds):',
    ...rules.filter((r) => r !== 'retire').map((r) => `  ${r}: ${plan.byRule[r]}`),
    'By build:',
    ...Object.entries(plan.byBuild).sort().map(([b, c]) => `  ${b}: ${row(c)}`),
    'By kind:',
    ...Object.entries(plan.byKind).sort().map(([k, c]) => `  ${k}: ${row(c)}`),
    'By reason:',
    ...Object.entries(plan.byReason).sort().map(([k, c]) => `  ${k}: ${row(c)}`),
    `Account objects to ask: ${plan.objects.length}.`,
    ...(plan.sample.length ? ['What would go (a sample):', ...plan.sample.map((j) => `  ${j.job} ${j.kind ?? '?'} ${j.cls ?? '?'}${j.tier !== null ? ` T${j.tier}` : ''} (${j.reason ?? '?'})`)] : []),
  ];
}

/** The state file a command's session keeps, by environment and builds. */
export function stateFile(env: string, builds: string[], given?: string): string {
  return given ?? join(homedir(), '.d2s', 'retire-old-jobs', `${env}-${builds.join('+')}.json`);
}

export function readState(path: string, env: string, builds: string[]): RetireState {
  if (!existsSync(path)) return { env, builds, done: {} };
  const read = JSON.parse(readFileSync(path, 'utf8')) as RetireState;
  if (read.env !== env || read.builds.join(',') !== builds.join(',')) throw new Error(`${path} is another session's (${read.env}, ${read.builds.join(', ')}): name another --state`);
  return read;
}

export function writeState(path: string, state: RetireState) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(state, null, 1));
}

/**
 * The plan's objects asked in turn to retire theirs (`/replays/retire` with `apply`), those done already passed by,
 * `limit` at most; each answer written to the state at once. Stops where the server's health slows, a call is slow, or
 * one isn't answered in time (named in the state as `unknown`, never sent again here). What it did.
 */
export async function applyPlan(
  post: Post,
  health: Health,
  sleep: Sleep,
  plan: Plan,
  ask: { builds: string[]; reason: string; keep: string[]; share?: number; limit?: number; paceMs?: number },
  state: RetireState,
  save: (state: RetireState) => void,
  log: (line: string) => void = () => {},
): Promise<{ asked: number; retired: number; stopped: string | null }> {
  let asked = 0;
  let retired = 0;
  const pace = Math.max(ask.paceMs ?? PACE_MS, 0);
  if (state.unknown) log(`${state.unknown} didn't answer in time last session: asked again now (safe: its object looks at each job again, and a retired job is retired once).`);
  delete state.unknown;
  for (const object of plan.objects) {
    const key = `${object.account}:${object.mode}`;
    if (state.done[key]) continue;
    if (ask.limit !== undefined && asked >= ask.limit) return { asked, retired, stopped: `--limit ${ask.limit} reached: the same command goes on from here` };
    try {
      await healthy(health);
    } catch (error) {
      return { asked, retired, stopped: (error as Error).message };
    }
    const answer = await post('/replays/retire', { reason: ask.reason, builds: ask.builds, keep: ask.keep, ...(ask.share !== undefined && { share: ask.share }), account: object.account, mode: object.mode, apply: true }, CALL_MS);
    asked++;
    if (!answer) {
      state.unknown = key;
      save(state);
      return { asked, retired, stopped: `${key} didn't answer in ${CALL_MS / 1000} s: not sent again. Look at it (online:mod -- look --id ${object.account}); the same command asks it again, safely` };
    }
    if (answer.status === 404 && answer.body.error === 'no_account') {
      state.done[key] = { retired: 0, at: Date.now(), gone: true };
      save(state);
    } else if (answer.status === 503) {
      log(`  ${key}: its object was busy, passed by (the same command asks it again)`);
    } else if (answer.status !== 200) {
      save(state);
      return { asked, retired, stopped: `${key}: ${answer.status} ${JSON.stringify(answer.body).slice(0, 300)}` };
    } else {
      const n = ((answer.body.retired ?? []) as string[]).length;
      retired += n;
      state.done[key] = { retired: n, at: Date.now() };
      save(state);
      log(`  ${key}: ${n} retired of ${object.jobs} planned (${answer.ms} ms)`);
    }
    if (answer.ms > CALL_SLOW_MS) return { asked, retired, stopped: `${key} took ${Math.round(answer.ms / 1000)} s: stopped after it; the same command goes on once the server's calm` };
    await sleep(Math.max(pace, answer.ms));
  }
  return { asked, retired, stopped: null };
}

/** `unretire` over every account and mode a `retire-jobs` line names since `since`, paced as `applyPlan`. */
export async function unretireAll(post: Post, health: Health, sleep: Sleep, ask: { builds: string[] | null; reason: string; since: number; paceMs?: number }, log: (line: string) => void = () => {}): Promise<{ asked: number; jobs: number; stopped: string | null }> {
  const listed = await post('/replays/unretire', { reason: ask.reason, since: ask.since }, CALL_MS);
  if (!listed || listed.status !== 200) return { asked: 0, jobs: 0, stopped: `the list of retired accounts: ${listed ? `${listed.status} ${JSON.stringify(listed.body).slice(0, 200)}` : 'no answer'}` };
  const objects = [...new Set(((listed.body.retired ?? []) as { account: string; mode: string }[]).map((r) => `${r.account}:${r.mode}`))];
  let asked = 0;
  let jobs = 0;
  for (const key of objects) {
    const [account, mode] = key.split(':');
    try {
      await healthy(health);
    } catch (error) {
      return { asked, jobs, stopped: (error as Error).message };
    }
    const answer = await post('/replays/unretire', { reason: ask.reason, account, mode, ...(ask.builds && { builds: ask.builds }) }, CALL_MS);
    asked++;
    if (!answer) return { asked, jobs, stopped: `${key} didn't answer in ${CALL_MS / 1000} s: not sent again (asking again is safe)` };
    if (answer.status !== 200) return { asked, jobs, stopped: `${key}: ${answer.status} ${JSON.stringify(answer.body).slice(0, 300)}` };
    const n = ((answer.body.modes ?? []) as { jobs: number }[]).reduce((sum, m) => sum + m.jobs, 0);
    jobs += n;
    log(`  ${key}: ${n} asked again`);
    await sleep(Math.max(Math.max(ask.paceMs ?? PACE_MS, 0), answer.ms));
  }
  return { asked, jobs, stopped: null };
}

/** The keep list's file (the lead's watched accounts): an account id first on each line, the rest of it ignored. */
export function readKeep(path: string | undefined): string[] {
  if (!path) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .map((l) => l.trim().split(/\s+/)[0])
    .filter((id) => /^a[A-Za-z0-9_-]{8,40}$/.test(id ?? ''));
}
