// The leaderboard's statistics (GET /v1/lb/stats) from the running counts migration 0049_board_stats.sql keeps, never
// from the boards' rows (14 Dec, live: four reads of /stats counted Softcore's 3.9M rows each, and the per-day count,
// cold, held shard 0's one thread 67-83 s a read, every player's call waiting behind it).
//
// The counts are of the rows anyone sees: a mode's rows not being checked, shown, of an active account. A viewer also
// sees her own rows past those (hidden, or all of hers while her account is hidden or banned): read by her account's
// index and added in as the old count gave them, so each viewer reads the very numbers the count over every row gave.

import type { StatsResponse } from '../../src/leaderboard/api.ts';
import type { LbClass } from '../../src/leaderboard/rules.ts';
import type { Env, Mode } from './env.ts';

const iso = (ms: number) => new Date(ms).toISOString();

/** A viewer's own rows past those anyone sees, by class, tier and day (none for '', no one signed in). */
interface Own {
  class: LbClass;
  tier: number;
  day: string;
  runs: number;
  /** Whether a row anyone sees of hers is counted with the class already (she's one of its players). */
  counted: number;
}

/**
 * GET /stats: a mode's totals, each class's runs, players and furthest tier, each tier's runs and each day's; the rest
 * later. Its reads: a mode's two dozen count rows, a row a tier and a day and class, each furthest tier by its key's
 * last, and the viewer's own runs by her account's index.
 */
export async function boardStats(env: Pick<Env, 'DB'>, viewer: string, mode: Mode, now: number): Promise<StatsResponse> {
  const db = env.DB;
  const [total, classes, tiers, days, own] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT runs, players FROM board_stat_modes WHERE mode = ?1').bind(mode),
    db
      .prepare(
        `SELECT c.class, c.runs, c.players, (SELECT MAX(t.tier) FROM board_stat_tiers t WHERE t.mode = c.mode AND t.class = c.class) AS highest
         FROM board_stat_classes c WHERE c.mode = ?1 AND c.runs > 0 ORDER BY c.class`,
      )
      .bind(mode),
    db.prepare('SELECT tier, runs FROM board_stat_tier_runs WHERE mode = ?1 ORDER BY tier').bind(mode),
    db
      .prepare(
        `SELECT d.day, d.class, d.runs, (SELECT MAX(t.tier) FROM board_stat_day_tiers t WHERE t.mode = d.mode AND t.day = d.day AND t.class = d.class) AS highest
         FROM board_stat_days d WHERE d.mode = ?1 ORDER BY d.day, d.class`,
      )
      .bind(mode),
    // Hers past what anyone sees: hidden rows, or all of hers while her account isn't active.
    db
      .prepare(
        `SELECT b.class, b.tier, date(b.ended / 1000, 'unixepoch') AS day, COUNT(*) AS runs,
           EXISTS (SELECT 1 FROM board_stat_players p WHERE p.mode = ?2 AND p.account = ?1 AND p.class = b.class) AS counted
         FROM board_runs b INDEXED BY board_runs_account JOIN accounts a ON a.id = b.account
         WHERE b.account = ?1 AND b.mode = ?2 AND b.proof != 'checking' AND NOT (b.hidden = 0 AND a.state = 'active')
         GROUP BY b.class, b.tier, day`,
      )
      .bind(viewer, mode),
  ]);
  const totals = { runs: 0, players: 0, ...((total.results[0] as { runs: number; players: number } | undefined) ?? {}) };
  const byClass = new Map((classes.results as { class: LbClass; runs: number; players: number; highest: number }[]).map((c) => [c.class, { ...c }]));
  const byTier = new Map((tiers.results as { tier: number; runs: number }[]).map((t) => [t.tier, t.runs]));
  const key = (day: string, cls: string) => `${day}\u0000${cls}`;
  const byDay = new Map((days.results as { day: string; class: LbClass; runs: number; highest: number }[]).map((d) => [key(d.day, d.class), { ...d }]));

  const mine = own.results as unknown as Own[];
  if (mine.length) {
    // Her account as anyone counts it: a player of the mode where a row of hers is counted already.
    const counted = await db.prepare('SELECT 1 FROM board_stat_accounts WHERE mode = ?2 AND account = ?1').bind(viewer, mode).first();
    if (!counted) totals.players += 1;
    const newClass = new Set<LbClass>();
    for (const o of mine) {
      totals.runs += o.runs;
      const c = byClass.get(o.class) ?? { class: o.class, runs: 0, players: 0, highest: 0 };
      if (!o.counted && !newClass.has(o.class)) {
        c.players += 1;
        newClass.add(o.class);
      }
      c.runs += o.runs;
      c.highest = Math.max(c.highest ?? 0, o.tier);
      byClass.set(o.class, c);
      byTier.set(o.tier, (byTier.get(o.tier) ?? 0) + o.runs);
      const d = byDay.get(key(o.day, o.class)) ?? { day: o.day, class: o.class, runs: 0, highest: 0 };
      d.runs += o.runs;
      d.highest = Math.max(d.highest ?? 0, o.tier);
      byDay.set(key(o.day, o.class), d);
    }
  }

  const daily = new Map<string, StatsResponse['daily'][number]>();
  for (const d of [...byDay.values()].sort((a, b) => (a.day === b.day ? (a.class < b.class ? -1 : a.class > b.class ? 1 : 0) : a.day < b.day ? -1 : 1))) {
    const day = daily.get(d.day) ?? { day: d.day, runs: 0, classes: {} };
    day.runs += d.runs;
    day.classes[d.class] = { runs: d.runs, highestTier: d.highest, best: {} };
    daily.set(d.day, day);
  }
  return {
    generatedAt: iso(now),
    filter: { board: null, flagged: 'show' },
    totals: { runs: totals.runs, players: totals.players, flagged: 0 },
    boards: { normal: 0, nightmare: 0, hell: 0, tiers: Object.fromEntries([...byTier].sort((a, b) => a[0] - b[0]).map(([tier, runs]) => [String(tier), runs])) },
    classes: [...byClass.values()]
      .sort((a, b) => (a.class < b.class ? -1 : a.class > b.class ? 1 : 0))
      .map((c) => ({ class: c.class, runs: c.runs, players: c.players, highestTier: c.highest, medianTime: {}, medianLevel: 0 })),
    skills: {},
    passives: {},
    builds: {},
    items: { overall: [], byClass: {} },
    daily: [...daily.values()],
  };
}

/**
 * The counts as a full recount gives them, each table's rows as its key and runs (and players, and classes): what the
 * kept counts must equal. A read of every row anyone sees: for a test, or a copy of live's D1 (tools/online/
 * board-stats-check.ts), never live's own.
 */
export const BOARD_STATS_RECOUNT: Record<string, { kept: string; recount: string }> = (() => {
  const seen = `SELECT b.mode, b.account, b.class, b.tier, date(b.ended / 1000, 'unixepoch') AS day FROM board_runs b JOIN accounts a ON a.id = b.account
    WHERE b.proof != 'checking' AND b.hidden = 0 AND a.state = 'active'`;
  return {
    board_stat_modes: {
      kept: 'SELECT mode, runs, players FROM board_stat_modes WHERE runs != 0 OR players != 0 ORDER BY mode',
      recount: `SELECT mode, COUNT(*) AS runs, COUNT(DISTINCT account) AS players FROM (${seen}) GROUP BY mode ORDER BY mode`,
    },
    board_stat_classes: {
      kept: 'SELECT mode, class, runs, players FROM board_stat_classes WHERE runs != 0 OR players != 0 ORDER BY mode, class',
      recount: `SELECT mode, class, COUNT(*) AS runs, COUNT(DISTINCT account) AS players FROM (${seen}) GROUP BY mode, class ORDER BY mode, class`,
    },
    board_stat_tiers: {
      kept: 'SELECT mode, class, tier, runs FROM board_stat_tiers ORDER BY mode, class, tier',
      recount: `SELECT mode, class, tier, COUNT(*) AS runs FROM (${seen}) GROUP BY mode, class, tier ORDER BY mode, class, tier`,
    },
    board_stat_tier_runs: {
      kept: 'SELECT mode, tier, runs FROM board_stat_tier_runs ORDER BY mode, tier',
      recount: `SELECT mode, tier, COUNT(*) AS runs FROM (${seen}) GROUP BY mode, tier ORDER BY mode, tier`,
    },
    board_stat_days: {
      kept: 'SELECT mode, day, class, runs FROM board_stat_days ORDER BY mode, day, class',
      recount: `SELECT mode, day, class, COUNT(*) AS runs FROM (${seen}) GROUP BY mode, day, class ORDER BY mode, day, class`,
    },
    board_stat_day_tiers: {
      kept: 'SELECT mode, day, class, tier, runs FROM board_stat_day_tiers ORDER BY mode, day, class, tier',
      recount: `SELECT mode, day, class, tier, COUNT(*) AS runs FROM (${seen}) GROUP BY mode, day, class, tier ORDER BY mode, day, class, tier`,
    },
    board_stat_players: {
      kept: 'SELECT mode, account, class, runs FROM board_stat_players ORDER BY mode, account, class',
      recount: `SELECT mode, account, class, COUNT(*) AS runs FROM (${seen}) GROUP BY mode, account, class ORDER BY mode, account, class`,
    },
    board_stat_accounts: {
      kept: 'SELECT mode, account, classes FROM board_stat_accounts ORDER BY mode, account',
      recount: `SELECT mode, account, COUNT(DISTINCT class) AS classes FROM (${seen}) GROUP BY mode, account ORDER BY mode, account`,
    },
  };
})();

/** Each kept table that differs from its recount, with its first differing row each side; empty where all match. */
export function boardStatsDrift(all: (sql: string) => Record<string, unknown>[]): { table: string; kept: number; recount: number; first: { kept?: unknown; recount?: unknown } }[] {
  const drift = [];
  for (const [table, { kept, recount }] of Object.entries(BOARD_STATS_RECOUNT)) {
    const a = all(kept).map((r) => JSON.stringify(Object.values(r)));
    const b = all(recount).map((r) => JSON.stringify(Object.values(r)));
    const at = a.findIndex((row, i) => row !== b[i]);
    if (at >= 0 || a.length !== b.length) {
      const i = at >= 0 ? at : Math.min(a.length, b.length);
      drift.push({ table, kept: a.length, recount: b.length, first: { kept: a[i], recount: b[i] } });
    }
  }
  return drift;
}
