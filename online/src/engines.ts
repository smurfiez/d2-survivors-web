// The page's engine family, for the owner alone (HOR-8091). Some honest runs part from their replays on real phones and
// never on our own pages (HOR-8019): the replay runs on V8, an iPhone's page on JavaScriptCore. Each online act header
// names its page's family (src/game/online/platform.ts, `engine/device`); the account object keeps the run's from its
// first header that names one (runs.ts, `runs.platform`), and each run's first proven verdict and first refusal count it
// in D1 by day (replays.ts, migrations/0019_engine_days.sql). `online:mod -- engines` reads the days. Never shown to
// players, never the user agent. Nothing judges a run by it, but a phone's family marks its account as another app's copy
// of the game, since we ship no phone version (HOR-9404, integrity.ts `phoneCopy`).
import type { Env } from './env.ts';

/** The families the page names (platform.ts PlatformFamily). */
const FAMILY = /^(webkit|blink|gecko|other)\/(ios|android|electron|desktop)$/;

/**
 * The family a batch's log names in its act header: as named where it's one the page names, "other" for anything else
 * (no free text kept: a user agent sent in its place is never stored), null where the log holds no header or the header
 * names none (a page from before it).
 */
export function platformOf(log: string | null): string | null {
  let header: unknown;
  try {
    header = log ? (JSON.parse(log) as { header?: unknown }).header : null;
  } catch {
    return null;
  }
  if (!header || typeof header !== 'object') return null;
  const named = (header as { platform?: unknown }).platform;
  if (named === undefined || named === null) return null;
  return typeof named === 'string' && FAMILY.test(named) ? named : 'other';
}

/**
 * A run's verdict counted under its family (null: "unknown") on `now`'s day. Best effort: a count lost to a D1 outage
 * never fails the verdict it follows (HOR-7729).
 */
export async function countEngine(env: Env, platform: string | null, verdict: 'proven' | 'refused', now: number): Promise<void> {
  try {
    const day = new Date(now).toISOString().slice(0, 10);
    await env.DB.prepare(
      `INSERT INTO engine_days (day, platform, proven, refused) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (day, platform) DO UPDATE SET proven = proven + excluded.proven, refused = refused + excluded.refused`,
    )
      .bind(day, platform ?? 'unknown', verdict === 'proven' ? 1 : 0, verdict === 'refused' ? 1 : 0)
      .run();
  } catch {
    // Counted for the owner's eyes alone: nothing else hangs on it.
  }
}

/** The days counted since `days` ago (7 by default, 90 at most), the latest first: the admin call's answer. */
export async function enginesNow(env: Env, url: URL, now: number) {
  const asked = Number(url.searchParams.get('days'));
  const days = Number.isInteger(asked) && asked > 0 ? Math.min(90, asked) : 7;
  const since = new Date(now - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const { results } = await env.DB.prepare('SELECT day, platform, proven, refused FROM engine_days WHERE day >= ?1 ORDER BY day DESC, platform').bind(since).all<{ day: string; platform: string; proven: number; refused: number }>();
  return { since, engines: results };
}
