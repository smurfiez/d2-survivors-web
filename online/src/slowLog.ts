// Shard 0's slow work, logged (HOR-9299). On 9 Dec, live, shard 0's one thread stopped for 5 to 13 s at a time, and
// with it every shard's calls that reach D1, the gate or the queue there; nothing said what it was doing. A D1
// statement or batch that takes SLOW_D1_MS or more where D1 is this process's own (shard 0, or the one process of an
// unsharded server) is logged with its SQL, never its values: `{"slowD1": "<sql>", "op", "rows", "written", "ms"}`
// (d1Retry.ts). Its `ms` is the wall's, and D1 runs on the same thread as everything else there, so a statement queued
// behind the thread's other work counts that wait too (10 Dec, live: a lease's pick logged at 6 s, whose plan reads
// one index range, ~50 ms with 300,000 jobs waiting on the Mac); `rows` and `written` are D1's own count of the rows it read and wrote (its answer's `meta`, an `all`'s,
// a `run`'s and a batch's summed), which a wait never raises: the statement that stopped the thread reads many. An entry
// into shard 0 (a route, another shard's call, a queue batch) that takes SLOW_ENTRY_MS or more is logged by its name:
// `{"slowEntry": "<name>", "ms"}` (index.ts). Nothing is logged under them, and each kind logs at most
// SLOW_LINES_A_MINUTE lines a minute: the ones past it are counted, the count on the kind's next line (`dropped`).
// The crons' time is serve.mjs's `{cron, outcome, ms}` line, on every run; the thread's stalls themselves are its
// probes' (online/selfhost/stalls.mjs).

/** A D1 statement or batch this long or longer is logged. */
export const SLOW_D1_MS = 500;
/** An entry into shard 0 this long or longer is logged. */
export const SLOW_ENTRY_MS = 2_000;
/** The most lines a kind logs a minute; the ones past it are counted on its next. */
export const SLOW_LINES_A_MINUTE = 10;
/** The most of a statement's SQL a line carries. */
export const SQL_CHARS = 200;

export type SlowKind = 'slowD1' | 'slowEntry';
type Log = (line: string) => void;

/** `sql` on one line, cut to SQL_CHARS. */
export function sqlLine(sql: string): string {
  const one = sql.replace(/\s+/g, ' ').trim();
  return one.length > SQL_CHARS ? `${one.slice(0, SQL_CHARS)}…` : one;
}

/** A log of a kind's lines, at most SLOW_LINES_A_MINUTE a minute by `clock`. */
export function slowLog(clock: () => number = () => Date.now(), log: Log = (line) => console.log(line)) {
  const kinds = new Map<SlowKind, { minute: number; lines: number; dropped: number }>();
  return (kind: SlowKind, what: string, fields: Record<string, unknown>) => {
    const minute = Math.floor(clock() / 60_000);
    let k = kinds.get(kind);
    if (!k || k.minute !== minute) {
      k = { minute, lines: 0, dropped: k?.dropped ?? 0 };
      kinds.set(kind, k);
    }
    if (k.lines >= SLOW_LINES_A_MINUTE) {
      k.dropped += 1;
      return;
    }
    k.lines += 1;
    log(JSON.stringify({ [kind]: what, ...fields, ...(k.dropped > 0 && { dropped: k.dropped }) }));
    k.dropped = 0;
  };
}

/** The isolate's own log. */
export const noteSlow = slowLog();

/** `work`, its time logged as `kind` where it took `ms` or more, with `fields` of its answer (none where it threw). */
export async function timed<T>(kind: SlowKind, ms: number, what: () => string, work: () => Promise<T>, fields: (answer?: T) => Record<string, unknown> = () => ({})): Promise<T> {
  const began = Date.now();
  let answer: T | undefined;
  try {
    answer = await work();
    return answer;
  } finally {
    const took = Date.now() - began;
    if (took >= ms) noteSlow(kind, what(), { ...fields(answer), ms: took });
  }
}

/** Whether `env` is shard 0's, or an unsharded server's one process (shards.ts: `SHARD` unset). */
export function onShardZero(env: object): boolean {
  return Number((env as { SHARD?: string }).SHARD ?? '0') === 0;
}

/** `work`, an entry into the Worker named `what`, its time logged where it's shard 0's and SLOW_ENTRY_MS or more. */
export function entry<T>(env: object, what: () => string, work: () => Promise<T>): Promise<T> {
  return onShardZero(env) ? timed('slowEntry', SLOW_ENTRY_MS, what, work) : work();
}
