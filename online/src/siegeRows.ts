// The Siege's board rows, from the account object (HOR-8155): one board for The Siege and The Infernal Siege, by mode
// and class as Terror's, each player's best with each class (boards.ts siegeBoard reads it). The object stays the truth
// and writes D1's `siege_runs` (migrations/0033_siege_board.sql) as a run ends and as its proof or hiding changes,
// through boardRows.ts publishRun, so every path that writes a Terror clear again writes a Siege run again too: a
// verdict, a chain's gap closing, a moderator's hide or repair.
//
// - **What a row is:** a run of The Siege whose batch wrote its class's best (Save.siege, `siege_results`, kept as the
//   batch is taken: runs.ts with siegeBest; a Hardcore death's, whose burial clears the record, by its `death` event's
//   place, HOR-8621, siegeBoard.ts siegeDeathBest), ended ranked (a death or the blue portal, every check kept). Its depth,
//   kills and time are the best's, held to the run's clock as it was written (siegeCheck.ts siegeFault). A run that
//   wrote no new best is no better than her best, which has its own row, and has none.
// - **Only proven runs rank**, as on every board: `checking` till its replay agrees, `refused` where it parted,
//   `unchecked` where nothing replays it (it didn't place as it ended); with the proven chain on, `unchecked` till every
//   run of hers before it is proven (boardRows.ts `gapped`).
// - **Hidden** (a refused replay, a moderator's hide) or of an account hidden or banned: shown to its own player alone.
// - **A reset** (siege_resets, boardReset.ts): a run deeper than its tier that ended before it is never written again.
// - **Off** (HOR-8821, the owner's 30 Nov: the `siege-board` dial, 0 by default): no row is written for a run; a row
//   written before is kept as it stands, its proof and hiding brought up to date, so turning the board back on shows
//   what it showed, less what changed since.
import type { BoardHost } from './boardRows.ts';
import { chainGapped, proofOf, type RunFacts } from './boardRows.ts';
import { playerOf } from './player.ts';
import { siegeBoardOn } from './replayCost.ts';

/** The best a run's batch wrote, as runs.ts kept it. */
export interface SiegeResult {
  tier: number;
  time: number;
  kills: number;
  infernal: number;
  level: number;
}

/** The object's table of the bests its Siege runs wrote, a row a run. */
export function ensureSiegeTables(sql: SqlStorage) {
  sql.exec('CREATE TABLE IF NOT EXISTS siege_results (run TEXT PRIMARY KEY, tier INTEGER NOT NULL, time REAL NOT NULL, kills INTEGER NOT NULL, infernal INTEGER NOT NULL, level INTEGER NOT NULL, at INTEGER NOT NULL)');
}

/** The best run `run`'s batch wrote of its class's Siege record (runs.ts), with her level then. */
export function noteSiege(sql: SqlStorage, run: string, best: { tier: number; time: number; kills: number; infernal?: true }, level: number, now: number) {
  ensureSiegeTables(sql);
  sql.exec('INSERT OR REPLACE INTO siege_results (run, tier, time, kills, infernal, level, at) VALUES (?, ?, ?, ?, ?, ?, ?)', run, best.tier, best.time, best.kills, best.infernal ? 1 : 0, level, now);
}

/** The best run `id` wrote, or null for a run that wrote none (and so has no row on The Siege's board). */
export function siegeResult(sql: SqlStorage, id: string): SiegeResult | null {
  ensureSiegeTables(sql);
  return sql.exec<SiegeResult & Record<string, SqlStorageValue>>('SELECT tier, time, kills, infernal, level FROM siege_results WHERE run = ?', id).toArray()[0] ?? null;
}

/** Whether run `run` ended so that it may place: ranked, by a death or the blue portal ('won'). */
export const siegeEndedRanked = (run: Pick<RunFacts, 'ended' | 'reason' | 'ranked'> | undefined) => !!run && run.ended !== null && run.ranked === 1 && (run.reason === 'death' || run.reason === 'won');

/** A Siege reset as rows read it: the runs deeper than `above` that ended before `at` are off the board for good. */
export interface SiegeReset {
  at: number;
  above: number;
}

/** The Siege's resets, oldest first; none where the table isn't there yet. */
export async function siegeResetsOf(db: D1Database): Promise<SiegeReset[]> {
  try {
    return (await db.prepare('SELECT at, above FROM siege_resets ORDER BY at').all<SiegeReset>()).results;
  } catch {
    return [];
  }
}

/** Whether a reset took a run of `tier` that ended at `ended` off the board for good. */
export const siegeResetDrops = (resets: readonly SiegeReset[], tier: number, ended: number) => resets.some((r) => tier > r.above && ended < r.at);

/**
 * Run `id`'s row on The Siege's board written as it stands, or taken away where it no longer places. With the board off
 * (HOR-8821), a row already there alone, never a new one.
 */
export async function publishSiege(host: BoardHost, id: string, now: number): Promise<void> {
  const db = host.env.DB;
  const on = await siegeBoardOn(host.env, now);
  const run = host.sql.exec<RunFacts>('SELECT * FROM runs WHERE id = ?', id).toArray()[0];
  const result = siegeResult(host.sql, id);
  const ended = run?.ended ?? now;
  if (!run || !result || !siegeEndedRanked(run) || siegeResetDrops(await siegeResetsOf(db), result.tier, ended)) {
    await db.prepare('DELETE FROM siege_runs WHERE id = ?1').bind(id).run();
    host.sql.exec('DELETE FROM gapped_rows WHERE run = ?', id);
    return;
  }
  const gapped = on && (await chainGapped(host, run, now));
  const proof = gapped ? 'unchecked' : proofOf(run);
  if (gapped) host.sql.exec('INSERT OR IGNORE INTO gapped_rows (run) VALUES (?)', id);
  // Its account hidden or banned as the object holds it (HOR-8434, as boardRows.ts publishRun): shown to its player
  // alone, so a place put on the board with no replay (replays.ts acceptShut) never reaches anyone else's.
  const shut = (host.state?.() ?? 'active') !== 'active';
  if (!on) {
    await db.prepare('UPDATE siege_runs SET proof = ?2, hidden = ?3 WHERE id = ?1').bind(id, proof, run.hidden === 1 || shut ? 1 : 0).run();
    host.sql.exec('DELETE FROM gapped_rows WHERE run = ?', id);
    return;
  }
  await db
    .prepare(
      `INSERT INTO siege_runs (id, account, player, mode, class, infernal, tier, kills, time, level, ended, proof, hidden)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
       ON CONFLICT (id) DO UPDATE SET proof = excluded.proof, hidden = excluded.hidden, infernal = excluded.infernal, tier = excluded.tier, kills = excluded.kills, time = excluded.time, level = excluded.level`,
    )
    .bind(id, host.account.id, await playerOf(host.account.id), host.mode, run.cls, result.infernal, result.tier, result.kills, result.time, result.level, ended, proof, run.hidden === 1 || shut ? 1 : 0)
    .run();
  if (!gapped) host.sql.exec('DELETE FROM gapped_rows WHERE run = ?', id);
}
