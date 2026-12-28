// A time limit on a call out of the server's process (6 Dec: accounts stuck for hours on the box). An account object
// runs its calls one at a time and never gives up on one (account.ts `fetch`), so a call out that never answered (R2
// over S3, another shard's object, D1 or the gate at shard 0) held every later call of that account till the process
// restarted. Given up on past its limit, the call fails, its turn ends with an error and the account's next call runs.

/** The error a call out given up on fails with: what it was and how long it was waited on. */
export class DeadlineError extends Error {
  // Plain fields, not constructor parameter properties: Node's type stripping (tools run .ts directly) refuses those.
  readonly what: string;
  readonly ms: number;
  constructor(what: string, ms: number) {
    super(`${what}: no answer in ${Math.round(ms / 1000)} s`);
    this.name = 'DeadlineError';
    this.what = what;
    this.ms = ms;
  }
}

/**
 * `work` given up on past `ms`: its signal aborted (a fetch given it stops there) and the wait ended with a
 * DeadlineError naming `what`, logged, so the call that hung is named where it happened. Read the answer's body inside
 * `work`: a body read after it's back has no limit.
 */
export async function within<T>(what: string, ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_done, fail) => {
    timer = setTimeout(() => {
      const error = new DeadlineError(what, ms);
      console.warn(`[deadline] ${error.message}`);
      stop.abort(error);
      fail(error);
    }, ms);
  });
  try {
    return await Promise.race([work(stop.signal), late]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
