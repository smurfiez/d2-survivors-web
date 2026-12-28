// The extraction's share of the machine while its steps run side by side (lanes.ts): about half the cores. Every
// thread decoding a step, every PNG worker and every audio encoder takes a token while it works and gives it back when
// done or waiting, so however many run at once, about that many work, and the rest of the machine stays the
// player's. The tokens are counts in shared memory, one set for every thread.
//
// Tokens go by rank: a step's thread first, then a PNG worker, then an encoder, each taking one only while nobody
// ranked above it waits. The steps are the longest way to the end, the PNG workers keep them going (a step waits once
// two images a worker are queued), and the encodes, which nothing waits for till the end, fill whatever is left. A
// thread handing its token back can't take it again ahead of one ranked above it that waits. Without a budget (steps
// in order, as on a small machine or with D2_WORKERS=0), nothing waits for a token.

/** Who takes a token: a step's thread, a PNG worker, an audio encoder (in that order). */
export type Rank = 0 | 1 | 2;
export const STEP: Rank = 0;
export const PNG: Rank = 1;
export const ENCODER: Rank = 2;

/** [0] tokens free, then [1 + rank] how many of that rank wait for one. Null without a budget. */
let counts: Int32Array | null = null;
/** Whether this thread holds a step's token (hold()), which it gives back while it waits (waiting(), waitingFor()). */
let holding = false;

/** A budget of `size` tokens, for useBudget() on every thread that should keep to it. */
export function createBudget(size: number) {
  const shared = new Int32Array(new SharedArrayBuffer(16));
  shared[0] = size;
  return shared;
}

/** Keeps this thread to `budget` (createBudget()), or to nothing with null. */
export function useBudget(budget: Int32Array | null) {
  counts = budget;
  holding = false;
}

/** The budget this thread keeps to, to hand to the threads it starts. */
export function currentBudget() {
  return counts;
}

/** Takes a token if one is free and nobody ranked above `rank` waits for one. */
export function tryTake(rank: Rank) {
  if (!counts) return true;
  for (;;) {
    const free = Atomics.load(counts, 0);
    if (free <= 0) return false;
    for (let above = 0; above < rank; above++) if (Atomics.load(counts, 1 + above) > 0) return false;
    if (Atomics.compareExchange(counts, 0, free, free - 1) === free) return true;
  }
}

/** Takes a token, blocking till there's one for `rank` (worker threads: the main thread's event loop must turn). */
export function take(rank: Rank) {
  if (tryTake(rank)) return;
  const shared = counts!;
  Atomics.add(shared, 1 + rank, 1);
  try {
    for (;;) {
      // Read before trying, so a token given back meanwhile wakes this wait straight away.
      const free = Atomics.load(shared, 0);
      if (tryTake(rank)) return;
      Atomics.wait(shared, 0, free);
    }
  } finally {
    stopWaiting(shared, rank);
  }
}

/** Takes a token, waiting without blocking till there's one for `rank`. */
export async function takeAsync(rank: Rank) {
  if (tryTake(rank)) return;
  const shared = counts!;
  Atomics.add(shared, 1 + rank, 1);
  try {
    for (;;) {
      const free = Atomics.load(shared, 0);
      if (tryTake(rank)) return;
      const wait = waitAsync(shared, 0, free);
      if (wait.async) await wait.value;
    }
  } finally {
    stopWaiting(shared, rank);
  }
}

/** Atomics.waitAsync (ES2024, in Node since 16), which the ES2023 library these files are checked against lacks. */
const waitAsync = (Atomics as unknown as { waitAsync(array: Int32Array, index: number, value: number): { async: boolean; value: unknown } }).waitAsync.bind(Atomics);

/** No longer waiting: those ranked below may have a token that was kept for this one. */
function stopWaiting(shared: Int32Array, rank: Rank) {
  Atomics.sub(shared, 1 + rank, 1);
  Atomics.notify(shared, 0);
}

/**
 * Lifts the budget for good, once every thread but this one has gone (HOR-1897: a lane died, perhaps holding a token
 * or counted as waiting, and the others were ended): whoever here still waits for a token goes on, and none waits again.
 */
export function liftBudget() {
  if (!counts) return;
  Atomics.store(counts, 0, 1 << 20);
  for (let rank = 1; rank < counts.length; rank++) Atomics.store(counts, rank, 0);
  Atomics.notify(counts, 0);
}

export function give() {
  if (!counts) return;
  Atomics.add(counts, 0, 1);
  Atomics.notify(counts, 0);
}

/** Takes this thread's token for its step, to keep till release(). */
export function hold() {
  take(STEP);
  holding = true;
}

export function release() {
  if (holding) give();
  holding = false;
}

/** Runs `wait`, which blocks without working, with this thread's step token given back meanwhile. */
export function waiting<T>(wait: () => T): T {
  if (!holding) return wait();
  give();
  try {
    return wait();
  } finally {
    take(STEP);
  }
}

/** Awaits `promise` with this thread's step token given back meanwhile. */
export async function waitingFor<T>(promise: Promise<T>): Promise<T> {
  if (!holding) return promise;
  give();
  try {
    return await promise;
  } finally {
    take(STEP);
  }
}
