// The sign-in's limits (HOR-7087): fixed-window counters in D1's `limits` table, keyed by an email or network
// address's HMAC, never the address. The scheduled sweep drops old windows.

import { ApiError } from './http.ts';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** The limits, in one place. */
export const LIMITS = {
  /** Codes sent to one address: an hour's and a day's. */
  codesPerAddressHour: 5,
  codesPerAddressDay: 10,
  /** Codes asked for from one network address (an IPv4 address, an IPv6 /64) in an hour. */
  codesPerNetworkHour: 20,
  /** Codes checked from one network address in an hour, right or wrong. */
  checksPerNetworkHour: 60,
  /**
   * The same from one IPv6 /48 (HOR-7484): a /48 holds 65,536 /64s, each counted apart above, so guesses spread over
   * them were bound by nothing. A carrier's /48 holds many players, so the room is ten times a network's.
   */
  codesPerNetwork48Hour: 200,
  checksPerNetwork48Hour: 600,
  /** Wrong tries on one code before it stops working. */
  triesPerCode: 5,
  /**
   * Wrong codes for one address from one network address in an hour before that network is locked out of it until the
   * hour's end (HOR-7469: the address's own lock let a stranger lock its player out).
   */
  wrongPerAddressHour: 10,
  /** How long a code works. */
  codeMs: 10 * MINUTE,
  /**
   * Beta invite codes tried in an hour (invites.ts, HOR-7814), right or wrong: by one account, and from one network
   * address. A tester types one code, a typo or two; a script guessing 12 characters of 31 gets nowhere either way.
   */
  invitesPerAccountHour: 10,
  invitesPerNetworkHour: 30,
} as const;

const windowStart = (now: number, windowMs: number) => Math.floor(now / windowMs) * windowMs;

/** Counts one more against `key` in its window, and answers how many there are now. */
export async function bump(db: D1Database, key: string, windowMs: number, now: number): Promise<number> {
  const row = await bumpStatement(db, key, windowMs, now).first<{ n: number }>();
  return row?.n ?? 1;
}

/** The statement `bump` sends, for a batch of them. */
const bumpStatement = (db: D1Database, key: string, windowMs: number, now: number) =>
  db.prepare('INSERT INTO limits (key, window, n) VALUES (?1, ?2, 1) ON CONFLICT (key, window) DO UPDATE SET n = n + 1 RETURNING n').bind(key, windowStart(now, windowMs));

/** How many `key` has in its window now. */
export async function count(db: D1Database, key: string, windowMs: number, now: number): Promise<number> {
  const row = await db.prepare('SELECT n FROM limits WHERE key = ?1 AND window = ?2').bind(key, windowStart(now, windowMs)).first<{ n: number }>();
  return row?.n ?? 0;
}

/** Seconds until `key`'s window ends. */
export const secondsLeft = (windowMs: number, now: number) => Math.max(1, Math.ceil((windowStart(now, windowMs) + windowMs - now) / 1000));

export interface Limit {
  key: string;
  most: number;
  windowMs: number;
}

/**
 * Refuses the call (429 `rate_limited`, with the longest wait) when any limit is at its most, and counts it against each
 * otherwise; answers `peek`'s counts, read with them. A refused call counts against none (HOR-7484): it counted against every one, so a script behind a shared
 * address (a Korean PC bang, a carrier's) kept its window shut for everyone there, and an address's refusals by the hour
 * used up its day. Two calls at once may both pass the look; the count after them refuses the one past it.
 */
export async function take(db: D1Database, limits: Limit[], now: number, peek: Pick<Limit, 'key' | 'windowMs'>[] = []): Promise<number[]> {
  const refuse = (wait: number) => new ApiError(429, 'rate_limited', 'Too many tries. Wait a while, then try again.', { retryAfter: wait });
  if (!limits.length && !peek.length) return [];
  // Every count in one statement, and every bump in one batch (HOR-7539): a statement each, sent one after another, a
  // sign-up burst put more on D1 than one database takes. `peek`'s counts are read in the same statement, never bumped,
  // and answered (HOR-7592: a code check's lock was a statement of its own).
  const read = [...limits, ...peek];
  const where = read.map((_, i) => `(key = ?${2 * i + 1} AND window = ?${2 * i + 2})`).join(' OR ');
  const { results } = await db
    .prepare(`SELECT key, window, n FROM limits WHERE ${where}`)
    .bind(...read.flatMap((limit) => [limit.key, windowStart(now, limit.windowMs)]))
    .all<{ key: string; window: number; n: number }>();
  const counted = (limit: Pick<Limit, 'key' | 'windowMs'>) => results.find((row) => row.key === limit.key && row.window === windowStart(now, limit.windowMs))?.n ?? 0;
  const peeked = peek.map(counted);
  if (!limits.length) return peeked;
  let wait = 0;
  for (const limit of limits) if (counted(limit) >= limit.most) wait = Math.max(wait, secondsLeft(limit.windowMs, now));
  if (wait) throw refuse(wait);
  const bumped = await db.batch(limits.map((limit) => bumpStatement(db, limit.key, limit.windowMs, now)));
  limits.forEach((limit, i) => {
    const n = (bumped[i]?.results?.[0] as { n?: number } | undefined)?.n ?? 1;
    if (n > limit.most) wait = Math.max(wait, secondsLeft(limit.windowMs, now));
  });
  if (wait) throw refuse(wait);
  return peeked;
}

/** Drops the windows older than two days, and the codes, sessions and Google and Discord sign-ins past their time. */
export async function sweep(db: D1Database, now: number): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM limits WHERE window < ?1').bind(now - 2 * DAY),
    db.prepare('DELETE FROM codes WHERE expires <= ?1').bind(now),
    db.prepare('DELETE FROM sessions WHERE expires <= ?1').bind(now),
    db.prepare('DELETE FROM oauth_starts WHERE expires <= ?1').bind(now),
    db.prepare('DELETE FROM oauth_handoffs WHERE expires <= ?1').bind(now),
  ]);
  // The runs' facts past 30 days (HOR-8414): a calibration's window, on its own so it never holds the sweep above.
  await db.prepare('DELETE FROM run_facts WHERE ended < ?1').bind(now - RUN_FACTS_DAYS * DAY).run();
}

/** How long the runs' facts are kept (HOR-8414): a month of proven runs to calibrate the plausibility checks on. */
export const RUN_FACTS_DAYS = 30;
