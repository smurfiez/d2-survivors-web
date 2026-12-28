// D1's own refusals when it's busy (HOR-7539, the load test): one database takes so much in a 10-second window, and
// past it every statement is refused "D1 DB is overloaded" until the window moves on. A sign-up burst of 50 a second
// on staging met it, and each refusal was a 500. D1 refuses such a statement before running it, so it's safe to send
// again: each is tried again after a short, jittered wait, so a burst is spread out rather than refused. Any other error
// goes on as it is. Where D1 is the process's own (shard 0's, or an unsharded server's), each statement and batch that
// takes SLOW_D1_MS or more is logged with its SQL (slowLog.ts, HOR-9299).

import { SLOW_D1_MS, sqlLine, timed } from './slowLog.ts';

/** The errors D1 gives when it's too busy to take a statement (Cloudflare's D1 "overloaded" errors). */
export const OVERLOADED = /D1 DB is overloaded|Too many requests queued|Requests queued for too long/i;

/** The waits before each try again, ms, each jittered by half either way. */
export const RETRY_MS = [150, 500, 1500] as const;

type Wait = (ms: number) => Promise<unknown>;
const sleep: Wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** `work`, tried again after RETRY_MS while D1 says it's overloaded. */
export async function overloadRetried<T>(work: () => Promise<T>, wait: Wait = sleep, random: () => number = Math.random): Promise<T> {
  for (let tried = 0; ; tried++) {
    try {
      return await work();
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (tried >= RETRY_MS.length || !OVERLOADED.test(text)) throw error;
      await wait(RETRY_MS[tried] * (0.5 + random()));
    }
  }
}

/** The real statement behind a wrapped one, for `batch`, which takes D1's own; and its SQL, for the slow log. */
const unwrapped = new WeakMap<object, D1PreparedStatement>();
const sqlOf = new WeakMap<object, string>();

/**
 * D1's own count of the rows `answer` read and wrote (its `meta.rows_read` and `rows_written`; a batch's summed), for the
 * slow log: a statement waiting on shard 0's thread reads no more for it. Only an `all`'s, a `run`'s and a batch's
 * answer has a meta (a `first`'s is its row, a `raw`'s its rows); none where D1 says nothing of them.
 */
export function rowsOf(op: string, answer: unknown): { rows?: number; written?: number } {
  if (op !== 'all' && op !== 'run' && op !== 'batch') return {};
  type Meta = { rows_read?: unknown; rows_written?: unknown };
  const metas = (op === 'batch' && Array.isArray(answer) ? answer : [answer]).map((a) => (a && typeof a === 'object' ? (a as { meta?: Meta }).meta : undefined));
  const sum = (key: keyof Meta) => metas.reduce<number | undefined>((n, m) => (typeof m?.[key] === 'number' ? (n ?? 0) + (m[key] as number) : n), undefined);
  const rows = sum('rows_read');
  const written = sum('rows_written');
  return { ...(rows !== undefined && { rows }), ...(written !== undefined && { written }) };
}

/** `work`, one try of a statement or batch, timed where `slow` (slowLog.ts), with the rows D1 says it read and wrote. */
const tried = <T>(slow: boolean, sql: string, op: string, work: () => Promise<T>, fields: () => Record<string, unknown> = () => ({})): Promise<T> =>
  slow ? timed('slowD1', SLOW_D1_MS, () => sqlLine(sql), work, (answer) => ({ op, ...fields(), ...rowsOf(op, answer) })) : work();

function statement(real: D1PreparedStatement, wait: Wait, sql: string, slow: boolean): D1PreparedStatement {
  const wrapped = new Proxy(real, {
    get(target, key) {
      if (key === 'bind') return (...values: unknown[]) => statement(target.bind(...values), wait, sql, slow);
      if (key === 'first' || key === 'all' || key === 'run' || key === 'raw') {
        return (...args: unknown[]) => overloadRetried(() => tried(slow, sql, key, () => (target[key] as (...a: unknown[]) => Promise<unknown>).apply(target, args)), wait);
      }
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  unwrapped.set(wrapped, real);
  sqlOf.set(wrapped, sql);
  return wrapped;
}

/** `db`, its statements and batches tried again while D1 says it's overloaded; each timed for the slow log where `slow`. */
export function overloadRetrying(db: D1Database, wait: Wait = sleep, slow = false): D1Database {
  return new Proxy(db, {
    get(target, key) {
      if (key === 'prepare') return (query: string) => statement(target.prepare(query), wait, query, slow);
      if (key === 'batch') {
        return (statements: D1PreparedStatement[]) =>
          overloadRetried(
            () => tried(slow, sqlOf.get(statements[0]) ?? '', 'batch', () => target.batch(statements.map((s) => unwrapped.get(s) ?? s)), () => ({ statements: statements.length })),
            wait,
          );
      }
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

/** The D1 binding behind `db`, wrapped or not: the key for what's cached by database (shut.ts, opsCheck.ts, replayCost.ts). */
export function d1Of(db: D1Database): D1Database {
  return baseDbs.get(db) ?? db;
}
const baseDbs = new WeakMap<object, D1Database>();

/** The wrapped database for each of D1's, so what's keyed by `env.DB` (opsCheck.ts's counts) keeps its key. */
const wrappedDbs = new WeakMap<object, D1Database>();
const wrappedEnvs = new WeakMap<object, object>();
const wrappers = new WeakSet<object>();

/** `env` with its D1 tried again while overloaded: the same object each time for the same `env`, its other values live. */
export function withOverloadRetries<E extends { DB: D1Database }>(env: E): E {
  const kept = wrappedEnvs.get(env);
  if (kept) return kept as E;
  if (wrappers.has(env.DB)) return env;
  let DB = wrappedDbs.get(env.DB);
  if (!DB) {
    // Timed where D1 is this process's own: a player shard's D1 is shard 0's over a call, its wait shard 0's (HOR-9299).
    const remote = String((env as { SHARD_REMOTE?: string }).SHARD_REMOTE ?? '').split(',').includes('DB');
    DB = overloadRetrying(env.DB, sleep, !remote);
    wrappedDbs.set(env.DB, DB);
    wrappers.add(DB);
    baseDbs.set(DB, env.DB);
  }
  // A view of `env` with its own DB, not a copy: anything else read from it is `env`'s as it is then.
  const retrying = DB;
  const wrapped = new Proxy(env, { get: (target, key) => (key === 'DB' ? retrying : Reflect.get(target, key)) });
  wrappedEnvs.set(env, wrapped);
  return wrapped;
}
