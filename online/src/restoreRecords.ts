// The board places HOR-8921 lost, given back (HOR-8934; the owner, 1 Dec: "Yes, look into it"). From the 30 Nov release
// until the 1 Dec fix, the server's validateRecord refused the record of every Terror win whose mercenary's picks stood
// past level 99, so those wins kept no `run_records` row and placed on no board, though they were played, replayed and
// proven. The record the game sent was never kept, so it can't be rebuilt whole. What the account object still holds of
// each such win is enough for its place, the board's own fields, read as the server read them at the win:
//
// - **Its tier, class, end and proof:** its `runs` row, as for any row (boardRows.ts publishRun).
// - **Its time:** the run's own ticks to its last boss's fall (`events_all`, kept when its logs leave), as runs.ts timed
//   the record it took (HOR-7926): the same number to the tenth.
// - **Its act:** that fall's act. A Cow tier's clear shows Act I, its fall's (the record said "cows").
// - **REPLAY TERROR N:** its run's kind.
//
// The hero sheet a row's page shows (her gear, skills, stats, mercenary) came only in the game's record. It's borrowed
// from her class's nearest kept record in time (none at fault, none restored), marked `restored` with that run's id;
// her pace, the tier's affixes and the offline marks aren't, being that run's own. Her level is her replay's where one
// proved the run.
//
// Not given back: an Uber level's or Uber Tristram's clear, which places nowhere by design (HOR-7815) and kept no record
// before the bug either. An uber is fought at tier 100 at the most (terror.ts UBER_TIER_CAP), so past it its fall names
// tier 100 where its run names the offer's; at tier 100 and below the two can't be told apart from what's kept, except
// in Acts III and V, where no uber fights (acts/pandemonium.ts UBERS: Acts I, II and IV), so only those are given back.
// Nor a run whose fall names another tier (its record would have been at fault), a run with no fall kept, one hidden,
// refused or missing batches, or a class with no kept record to borrow a sheet from.
//
// One account at a time, as one of its object's own calls (account.ts `restoreRecords`, the moderator's
// `restore-records`): a dry run unless applied, each run's row then written by publishEnded as any run's is. Undone by
// `undo`: the records it wrote (marked `restored`) taken away, and their rows with them.
import type { BoardHost } from './boardRows.ts';
import { ensureBoardTables, publishEnded } from './boardRows.ts';
import { ensureLogViews } from './runs.ts';
import { TICKS_A_SECOND } from './runLimits.ts';
import { TIER_TIME_LIMIT } from '../../src/leaderboard/rules.ts';
import { uberAct } from '../../src/leaderboard/record.ts';
import { readPacked, unpackJson } from './packed.ts';
import { objectBases, readRecord } from './recordStore.ts';

/** The ticket a restored record names (`restored.ticket`): what `undo` takes away. */
export const RESTORED = 'HOR-8934';
/**
 * HOR-8921's window, a win's end (where the server read its record): the 30 Nov release (its board reset, 08:58:42 UTC)
 * to the fix's server update (1 Dec 09:07 UTC). A run begun before the reset past its tier places nowhere (publishRun).
 */
export const LOST_FROM = Date.UTC(2026, 10, 30, 8, 58, 42, 295);
export const LOST_UNTIL = Date.UTC(2026, 11, 1, 9, 7);
/** The deepest tier an uber is fought at (terror.ts UBER_TIER_CAP), and the acts it can't be told from a tier's run in. */
const UBER_TIER_CAP = 100;
const NO_UBER_ACTS = new Set([3, 5]);

/** Why a lost win isn't given back. */
export type Skip = 'uber' | 'uber act' | 'other tier' | 'no fall' | 'no sheet';

/** A lost win given back: the record it gets, and what the dry run shows of it. */
export interface Restored {
  id: string;
  cls: string;
  tier: number;
  time: number;
  act: number;
  proof: string | null;
  /** The kept record its sheet is borrowed from. */
  sheet: string;
  record: Record<string, unknown>;
  fault: string | null;
}

export interface RestorePlan {
  restore: Restored[];
  skipped: { id: string; tier: number; why: Skip }[];
}

interface LostRun {
  id: string;
  cls: string;
  kind: string;
  tier: number;
  build: string;
  ended: number;
  ticks: number;
  proof: string | null;
  [column: string]: SqlStorageValue;
}

/** The last boss's fall of a run (its latest 'boss' event with `last`): its tick, and the act and tier it names. */
function fallOf(sql: SqlStorage, id: string): { tick: number; act: unknown; tier: unknown } | null {
  let fall: { tick: number; act: unknown; tier: unknown } | null = null;
  for (const e of sql.exec<{ tick: number; data: string | null }>("SELECT tick, data FROM events_all WHERE run = ? AND kind = 'boss'", id).toArray()) {
    try {
      const data = e.data === null ? null : (JSON.parse(e.data) as { last?: unknown; act?: unknown; tier?: unknown });
      if (data?.last === true && Number.isFinite(e.tick) && (!fall || e.tick >= fall.tick)) fall = { tick: e.tick, act: data.act, tier: data.tier };
    } catch {
      // Not a fall the game wrote.
    }
  }
  return fall;
}

/** The level her replay proved the run ended at (its verdict's `reach.level`), or null with none. */
function provenLevel(sql: SqlStorage, id: string): number | null {
  let level: number | null = null;
  for (const j of sql.exec<{ verdict: string }>('SELECT verdict FROM replay_jobs WHERE run = ? AND verdict IS NOT NULL', id).toArray()) {
    try {
      const reach = (JSON.parse(unpackJson(j.verdict)) as { reach?: { level?: unknown } }).reach;
      if (typeof reach?.level === 'number' && Number.isInteger(reach.level)) level = Math.max(level ?? 0, reach.level);
    } catch {
      // No verdict to read.
    }
  }
  return level;
}

/** The kept records each class's sheet can be borrowed from: none at fault, none restored, no uber's; by end. */
function sheetsOf(sql: SqlStorage): Map<string, { id: string; ended: number; record: Record<string, unknown> }[]> {
  const out = new Map<string, { id: string; ended: number; record: Record<string, unknown> }[]>();
  const rows = sql
    .exec<{ id: string; cls: string; ended: number; record: string }>(
      `SELECT r.id, r.cls, r.ended, k.record FROM run_records k JOIN runs r ON r.id = k.run
       WHERE k.fault IS NULL AND r.ended IS NOT NULL ORDER BY r.ended`,
    )
    .toArray();
  for (const row of rows) {
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(readRecord(sql, row.record)) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (record.restored !== undefined || uberAct(record.act) || typeof record.hero !== 'object' || record.hero === null) continue;
    out.set(row.cls, [...(out.get(row.cls) ?? []), { id: row.id, ended: row.ended, record }]);
  }
  return out;
}

/** What `restoreRecords` would give back on this object, and what it leaves, with why. Read-only. */
export function restorePlan(sql: SqlStorage): RestorePlan {
  ensureBoardTables(sql);
  ensureLogViews(sql);
  const lost = sql
    .exec<LostRun>(
      `SELECT r.id, r.cls, r.kind, r.tier, r.build, r.ended, r.ticks, r.proof FROM runs r
       WHERE r.state = 'ended' AND r.reason = 'won' AND r.ranked = 1 AND r.tier IS NOT NULL AND r.kind IN ('terror', 'replay', 'continue')
         AND r.ended >= ? AND r.ended < ? AND r.hidden = 0 AND r.gapped = 0 AND (r.proof IS NULL OR r.proof != 'refused')
         AND NOT EXISTS (SELECT 1 FROM run_records k WHERE k.run = r.id)
       ORDER BY r.ended`,
      LOST_FROM,
      LOST_UNTIL,
    )
    .toArray();
  const sheets = sheetsOf(sql);
  const plan: RestorePlan = { restore: [], skipped: [] };
  for (const run of lost) {
    const skip = (why: Skip) => plan.skipped.push({ id: run.id, tier: run.tier, why });
    const fall = fallOf(sql, run.id);
    if (!fall || typeof fall.act !== 'number') {
      skip('no fall');
      continue;
    }
    if (fall.tier !== run.tier) {
      skip(run.tier > UBER_TIER_CAP && fall.tier === UBER_TIER_CAP ? 'uber' : 'other tier');
      continue;
    }
    if (run.tier <= UBER_TIER_CAP && !NO_UBER_ACTS.has(fall.act)) {
      skip('uber act');
      continue;
    }
    const near = (sheets.get(run.cls) ?? []).reduce<{ id: string; ended: number; record: Record<string, unknown> } | null>(
      (best, s) => (!best || Math.abs(s.ended - run.ended) < Math.abs(best.ended - run.ended) ? s : best),
      null,
    );
    if (!near) {
      skip('no sheet');
      continue;
    }
    // Timed as runs.ts timed the record it took: the run's ticks to its boss's fall, to the tenth (boardRecord.ts).
    const time = Math.round((Math.min(run.ticks, fall.tick) / TICKS_A_SECOND) * 10) / 10;
    const record: Record<string, unknown> = structuredClone(near.record);
    const hero = record.hero as Record<string, unknown>;
    const level = provenLevel(sql, run.id);
    if (level !== null && level !== hero.level) {
      hero.level = level;
      hero.xp = 0;
    }
    Object.assign(record, {
      runId: run.id,
      build: run.build,
      endedAt: new Date(run.ended).toISOString(),
      board: { kind: 'tier', tier: run.tier },
      time,
      act: fall.act,
      replay: run.kind === 'replay',
      flags: [],
      notes: [],
      restored: { ticket: RESTORED, sheet: near.id },
    });
    delete record.pace;
    delete record.affixes;
    // A fall past the tier's limit is at fault, as boardRecord.ts holds the record it reads.
    const fault = time > TIER_TIME_LIMIT + 1 ? "time (past the tier's limit)" : null;
    plan.restore.push({ id: run.id, cls: run.cls, tier: run.tier, time, act: fall.act, proof: run.proof, sheet: near.id, record, fault });
  }
  return plan;
}

/** The plan written: each record kept, then its row (and in Hardcore her ladder) written as any run's end writes it. */
export async function applyRestore(host: BoardHost, plan: RestorePlan, now: number): Promise<number> {
  let n = 0;
  for (const r of plan.restore) {
    // A record kept since the plan was made (a replay's, another apply's) is never replaced.
    if (host.sql.exec('SELECT 1 FROM run_records WHERE run = ?', r.id).toArray().length) continue;
    host.sql.exec('INSERT INTO run_records (run, record, fault, at) VALUES (?, ?, ?, ?)', r.id, JSON.stringify(r.record), r.fault, now);
    n++;
    await publishEnded(host, r.id, false, now, false);
  }
  return n;
}

/** The runs whose records `applyRestore` wrote (marked `restored` with this ticket). Read-only. */
export function restoredRuns(sql: SqlStorage): string[] {
  ensureBoardTables(sql);
  const json = sql
    .exec<{ run: string }>("SELECT run FROM run_records WHERE json_valid(record) AND json_extract(record, '$.restored.ticket') = ? ORDER BY run", RESTORED)
    .toArray()
    .map((r) => r.run);
  // A record packed or kept against a base since (HOR-9281, packed.ts, recordStore.ts) isn't JSON to SQLite: read here.
  const bases = objectBases(sql);
  const packed = sql
    .exec<{ run: string; record: string }>("SELECT run, record FROM run_records WHERE substr(record, 1, 1) = '~'")
    .toArray()
    .filter((r) => {
      const record = readPacked(r.record, bases) as { restored?: { ticket?: unknown } } | null;
      // One that doesn't read (HOR-9281: its base missing or another): said aloud, never quietly not restored.
      if (record === null) console.error(`[restore] run ${r.run}'s record doesn't read`);
      return record?.restored?.ticket === RESTORED;
    })
    .map((r) => r.run);
  return [...json, ...packed].sort();
}

/** Undone: every record `applyRestore` wrote taken away, and its row with it. The runs it took them from. */
export async function undoRestore(host: BoardHost, now: number): Promise<string[]> {
  const ids = restoredRuns(host.sql);
  for (const id of ids) {
    host.sql.exec('DELETE FROM run_records WHERE run = ?', id);
    await publishEnded(host, id, false, now, false);
  }
  return ids;
}

/** What a dry run or an apply answers: each run given back without its record, and the runs left with why. */
export function planAnswer(plan: RestorePlan) {
  const best = new Map<string, number>();
  for (const r of plan.restore) best.set(r.cls, Math.max(best.get(r.cls) ?? 0, r.tier));
  const why = new Map<string, number>();
  for (const s of plan.skipped) why.set(s.why, (why.get(s.why) ?? 0) + 1);
  return {
    restore: plan.restore.map(({ record: _record, ...r }) => r),
    best: Object.fromEntries(best),
    skipped: Object.fromEntries(why),
    left: plan.skipped,
  };
}
