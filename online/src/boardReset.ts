// The Terror boards started over past a tier (the owner's 17 Nov: past 100 at the beta update that made those tiers
// harder, HOR-8136 part 3), heroes keeping their tiers: an old clear past 100 never stands above a new one.
//
// - **The boards' rows past the tier** (board_runs, every mode, class and proof) leave them: copied whole into
//   board_runs_reset with the reset's time, then deleted. Never just hidden: hidden is a moderator's, shown to its
//   player.
// - **Hardcore's ladder** (board_heroes): a hero whose deepest tier is past it drops to her deepest clear of that life
//   still on the boards (0 with none), and her latest clear to the latest of those (null with none), as publishHero
//   counts them; her level, experience, life and death stand.
// - **The account objects** keep every run, save and tier: a hero cleared to 250 plays 250 the next day and places
//   again by clearing it. They stay the truth, so the reset is kept (board_resets) and boardRows.ts reads it: a clear
//   past its tier whose run began before it is never written to the boards again, nor counted for a hero's deepest (a
//   refused run proven later, a chain's gap closing, a moderator's repair).
// - **Done in one batch** (D1's transaction): the reset, the archive, the rows' deletion, the heroes and the moderation
//   log's one line, all or none. `planReset` says what it would change and changes nothing.
// - **Its admin call** (moderation.ts `/board-reset`, `tools/online-mod.ts board-reset`): a dry run unless `apply`, run
//   by deploy/beta.sh's gate 5d (`--board-reset-above`) right before online opens (deploy/beta-update.md), and on live
//   by tools/selfhost/update-live.sh's (`--board-reset-above`), held, before the open.
// - **Undone** (`undoReset`, `board-reset --undo <at>`): the update's rollback puts back what its reset changed
//   (deploy/rollback-update.sh, the owner's 17 Nov): the rows it archived back on the boards, each hero it moved as she
//   was (board_heroes_reset, migration 0022_board_reset_heroes.sql), the reset itself gone, one line in the log.
import type { Env } from './env.ts';

/**
 * A reset as boardRows.ts reads it: the clears past `above` whose run began before `at` are off the boards for good. By
 * the run's start, not its end: a run of the build before under way across the update that resets (decision 10: it
 * plays on to its end on its own build) cleared the old curve, and ending after the reset it stood on the new boards
 * (the release of 28 Nov: about 220 tier runs past T249 under way at any moment). So the reset is made while online is
 * held for the update, before it opens (deploy/beta.sh gate 5d; update-live.sh --board-reset-above): every run begun
 * after it is the new build's.
 */
export interface BoardReset {
  at: number;
  above: number;
}

/** The resets made, oldest first; none where the table isn't there yet (a D1 before its migration). */
export async function resetsOf(db: D1Database): Promise<BoardReset[]> {
  try {
    return (await db.prepare('SELECT at, above FROM board_resets ORDER BY at').all<BoardReset>()).results;
  } catch {
    return [];
  }
}

/** Whether a reset took a clear of `tier` whose run began at `started` off the boards for good. */
export function resetDrops(resets: readonly BoardReset[], tier: number | null, started: number): boolean {
  return tier !== null && resets.some((r) => tier > r.above && started < r.at);
}

/** The tiers a reset's report counts rows by: 50 at a time to 200, 100 to 500, then the rest. */
export function tierBand(tier: number): string {
  const [lo, width] = tier <= 200 ? [Math.floor((tier - 1) / 50) * 50 + 1, 50] : tier <= 500 ? [Math.floor((tier - 1) / 100) * 100 + 1, 100] : [501, 0];
  return width ? `${lo}-${lo + width - 1}` : '501+';
}

/** A Hardcore hero whose deepest tier a reset moves, and where to. */
export interface HeroMove {
  account: string;
  player: string;
  class: string;
  life: number;
  deep: number;
  run: string | null;
  toDeep: number;
  toRun: string | null;
}

/** What a reset changes. */
export interface ResetPlan {
  above: number;
  at: number;
  /** The rows it takes off the boards: their count, and by mode, tier band and proof. */
  runs: { total: number; byMode: Record<string, Record<string, number>>; byProof: Record<string, number> };
  heroes: HeroMove[];
}

/**
 * A hero's clears still on the boards, for the hero row `h` (an alias or the table's name): her account's, mode's and
 * class's, at most `?1`, shown to anyone, and of her life: ended after her class's previous hero died (life - 1's
 * `dead.at`, seconds) and not after she did. As publishHero counts them from the account object (its uber clears are no
 * board's rows), so the next run she ends writes the same.
 */
function keptClears(h: string) {
  const fell = (row: string) => `CAST(json_extract(${row}.dead, '$.at') AS INTEGER) * 1000`;
  return `FROM board_runs b WHERE b.account = ${h}.account AND b.mode = ${h}.mode AND b.class = ${h}.class AND b.tier <= ?1 AND b.hidden = 0
    AND b.ended >= COALESCE((SELECT ${fell('p')} FROM board_heroes p WHERE p.account = ${h}.account AND p.mode = ${h}.mode AND p.class = ${h}.class AND p.life = ${h}.life - 1), 0)
    AND (${h}.dead IS NULL OR b.ended <= ${fell(h)} + 999)`;
}

const toDeep = (h: string) => `COALESCE((SELECT MAX(b.tier) ${keptClears(h)}), 0)`;
const toRun = (h: string) => `(SELECT b.id ${keptClears(h)} ORDER BY b.ended DESC, b.id DESC LIMIT 1)`;

/** What a reset past `above` at `at` would change: nothing is written. */
export async function planReset(env: Pick<Env, 'DB'>, above: number, at: number): Promise<ResetPlan> {
  const db = env.DB;
  const rows = (await db.prepare('SELECT mode, tier, proof, COUNT(*) AS n FROM board_runs WHERE tier > ?1 GROUP BY mode, tier, proof').bind(above).all<{ mode: string; tier: number; proof: string; n: number }>()).results;
  const byMode: Record<string, Record<string, number>> = {};
  const byProof: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    const band = tierBand(r.tier);
    (byMode[r.mode] ??= {})[band] = (byMode[r.mode][band] ?? 0) + r.n;
    byProof[r.proof] = (byProof[r.proof] ?? 0) + r.n;
    total += r.n;
  }
  const heroes = (
    await db
      .prepare(`SELECT h.account, h.player, h.class, h.life, h.deep, h.run, ${toDeep('h')} AS toDeep, ${toRun('h')} AS toRun FROM board_heroes h WHERE h.deep > ?1 ORDER BY h.deep DESC, h.account, h.class, h.life`)
      .bind(above)
      .all<HeroMove>()
  ).results;
  return { above, at, runs: { total, byMode, byProof }, heroes };
}

/**
 * The reset done (the module's header), in one batch: kept, the rows archived and deleted, the heroes moved, and one
 * line in the moderation log. What it changed, as `planReset` read it just before.
 */
export async function applyReset(env: Pick<Env, 'DB'>, above: number, at: number, who: { actor: string; reason: string }): Promise<ResetPlan> {
  const db = env.DB;
  const plan = await planReset(env, above, at);
  const columns = 'id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record, logs_gone';
  const line = `past tier ${above}: ${plan.runs.total} clears off the boards, ${plan.heroes.length} Hardcore heroes' deepest moved: ${who.reason}`;
  await db.batch([
    db.prepare('INSERT INTO board_resets (at, above, actor, runs, heroes, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(at, above, who.actor, plan.runs.total, plan.heroes.length, who.reason),
    db.prepare(`INSERT OR REPLACE INTO board_runs_reset (${columns}, reset_at) SELECT ${columns}, ?2 FROM board_runs WHERE tier > ?1`).bind(above, at),
    db.prepare('DELETE FROM board_runs WHERE tier > ?1').bind(above),
    // Each hero it moves, as she was, for its undo (`undoReset`).
    db.prepare('INSERT OR REPLACE INTO board_heroes_reset (account, mode, class, life, deep, run, reset_at) SELECT account, mode, class, life, deep, run, ?2 FROM board_heroes WHERE deep > ?1').bind(above, at),
    // After the rows went: a hero's kept clears are at most `above` anyway.
    db.prepare(`UPDATE board_heroes SET deep = ${toDeep('board_heroes')}, run = ${toRun('board_heroes')} WHERE deep > ?1`).bind(above),
    db.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, NULL, NULL, NULL, ?4)').bind(at, who.actor, 'board-reset', line.slice(0, 2000)),
  ]);
  return plan;
}

/** What an undo put back. */
export interface ResetUndone {
  at: number;
  above: number | null;
  runs: number;
  heroes: number;
}

/**
 * The reset made at `at` undone (the module's header), in one batch: its archived rows back on the boards as they were,
 * each hero it moved given her deepest tier and latest clear back, the reset gone (so boardRows.ts writes those clears
 * again) and one line in the log. Null where no reset was made at `at`.
 */
export async function undoReset(env: Pick<Env, 'DB'>, at: number, now: number, who: { actor: string; reason: string }): Promise<ResetUndone | null> {
  const db = env.DB;
  const reset = await db.prepare('SELECT at, above FROM board_resets WHERE at = ?1').bind(at).first<{ at: number; above: number }>();
  if (!reset) return null;
  const runs = (await db.prepare('SELECT COUNT(*) AS n FROM board_runs_reset WHERE reset_at = ?1').bind(at).first<{ n: number }>())?.n ?? 0;
  const heroes = (await db.prepare('SELECT COUNT(*) AS n FROM board_heroes_reset WHERE reset_at = ?1').bind(at).first<{ n: number }>())?.n ?? 0;
  const columns = 'id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record, logs_gone';
  const kept = (column: string) => `(SELECT r.${column} FROM board_heroes_reset r WHERE r.reset_at = ?1 AND r.account = board_heroes.account AND r.mode = board_heroes.mode AND r.class = board_heroes.class AND r.life = board_heroes.life)`;
  await db.batch([
    // A row written again since over one it puts back is deleted first, never replaced: REPLACE deletes a row past its
    // delete trigger, and the boards' running counts (migration 0049_board_stats.sql) would count it twice.
    db.prepare('DELETE FROM board_runs WHERE id IN (SELECT id FROM board_runs_reset WHERE reset_at = ?1)').bind(at),
    db.prepare(`INSERT INTO board_runs (${columns}) SELECT ${columns} FROM board_runs_reset WHERE reset_at = ?1`).bind(at),
    db.prepare('DELETE FROM board_runs_reset WHERE reset_at = ?1').bind(at),
    db.prepare(`UPDATE board_heroes SET deep = ${kept('deep')}, run = ${kept('run')} WHERE EXISTS (SELECT 1 FROM board_heroes_reset r WHERE r.reset_at = ?1 AND r.account = board_heroes.account AND r.mode = board_heroes.mode AND r.class = board_heroes.class AND r.life = board_heroes.life)`).bind(at),
    db.prepare('DELETE FROM board_heroes_reset WHERE reset_at = ?1').bind(at),
    db.prepare('DELETE FROM board_resets WHERE at = ?1').bind(at),
    db.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, NULL, NULL, NULL, ?4)').bind(now, who.actor, 'board-reset-undo', `the reset of ${new Date(at).toISOString()} (past tier ${reset.above}) undone: ${runs} clears back on the boards, ${heroes} Hardcore heroes' deepest given back: ${who.reason}`.slice(0, 2000)),
  ]);
  return { at, above: reset.above, runs, heroes };
}

// ——— The Siege's board (HOR-8155) ———
//
// Started over on its own (`online-mod board-reset --siege`): every run deeper than `above` (0, the whole board), every
// mode, class and proof, archived whole in siege_runs_reset with the reset's time and deleted; kept in siege_resets,
// which siegeRows.ts reads so no account object writes one again. Its own tables, so a Worker before it never reads a
// Siege reset as Terror's. No hero moves: the ladder counts Terror's clears alone. The saves keep each class's best.

/** What a Siege reset changes: the runs it takes off, by mode and by proof. */
export interface SiegeResetPlan {
  board: 'siege';
  above: number;
  at: number;
  runs: { total: number; byMode: Record<string, number>; byProof: Record<string, number> };
}

/** What a Siege reset past `above` at `at` would change: nothing is written. */
export async function planSiegeReset(env: Pick<Env, 'DB'>, above: number, at: number): Promise<SiegeResetPlan> {
  const rows = (await env.DB.prepare('SELECT mode, proof, COUNT(*) AS n FROM siege_runs WHERE tier > ?1 GROUP BY mode, proof').bind(above).all<{ mode: string; proof: string; n: number }>()).results;
  const byMode: Record<string, number> = {};
  const byProof: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    byMode[r.mode] = (byMode[r.mode] ?? 0) + r.n;
    byProof[r.proof] = (byProof[r.proof] ?? 0) + r.n;
    total += r.n;
  }
  return { board: 'siege', above, at, runs: { total, byMode, byProof } };
}

/** The Siege reset done, in one batch: kept, the rows archived and deleted, one line in the moderation log. */
export async function applySiegeReset(env: Pick<Env, 'DB'>, above: number, at: number, who: { actor: string; reason: string }): Promise<SiegeResetPlan> {
  const db = env.DB;
  const plan = await planSiegeReset(env, above, at);
  const columns = 'id, account, player, mode, class, infernal, tier, kills, time, level, ended, proof, hidden';
  const line = `The Siege${above ? ` past tier ${above}` : ''}: ${plan.runs.total} runs off its board: ${who.reason}`;
  await db.batch([
    db.prepare('INSERT INTO siege_resets (at, above, actor, runs, reason) VALUES (?1, ?2, ?3, ?4, ?5)').bind(at, above, who.actor, plan.runs.total, who.reason),
    db.prepare(`INSERT OR REPLACE INTO siege_runs_reset (${columns}, reset_at) SELECT ${columns}, ?2 FROM siege_runs WHERE tier > ?1`).bind(above, at),
    db.prepare('DELETE FROM siege_runs WHERE tier > ?1').bind(above),
    db.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?1, ?2, ?3, NULL, NULL, NULL, ?4)').bind(at, who.actor, 'siege-reset', line.slice(0, 2000)),
  ]);
  return plan;
}
