// The records from before kept against bases (HOR-9281, recordStore.ts), a share at a time, with the `pack-stored` dial
// at 2 (STORE_ON); at 1 (STORE_DRY) the same passes read the same rows and write none, and report what each form would
// keep. What's written since is kept so as it's written. Each record's JSON kept as it is, so it reads back exactly as
// before. Verdicts are left as they are: packed alone a row shrinks no further in the nightly archive, so packing them
// would cost the box's disk more than it saves (a verdict's marks are slimmed only as it's written, always,
// replays.ts slimVerdict, and a proven run's detail pruned 30 days on, verdictPrune.ts).
// - **An account object's** run_records, as the account rests between runs (`sweepObject`, at a run's end, none while a
//   run of the account is open): at most OBJECT_SWEEP_MOST rows a pass, in time order (by their runs' start) from where the last pass stopped
//   (`store_sweep`, a row for the sweep and one for its dry run, with their counts). An account that never plays again
//   keeps its rows as they are, read as ever.
// - **D1's** board_runs and board_runs_reset (`sweepBoards`, the five-minute cron): at most BOARD_SWEEP_MOST rows a cron,
//   BOARD_SWEEP_PART a write, by rowid from D1's `settings` (the dry run's cursors apart), each against its account's
//   group's latest base in D1, or a base of its own made from it (key BOARD_KEY and its id), written in the same batch as
//   its row; each row written only where its record is still what was read (a run's own write since wins). A pass stops
//   once BOARD_SWEEP_MS have gone, or once a part's read took BOARD_BUSY_MS (D1 busy with players: the next cron goes on).
// - **Every row read back once written**, decoded with its bases and compared with the JSON it was: one that doesn't
//   read back exactly is written back as that JSON, and that sweep stops for good (`stopped`, an error logged) until a
//   person looks. A row whose form can't read back exactly before it's written is counted (`mismatches`) and left as JSON.
// - **Each pass logs one line** (`storeSweep`: `dry` or `applied`, where, the pass's counts and the totals so far): rows,
//   bytes as JSON, packed alone (packed.ts packJson), against bases (each row's form, and each base's JSON once: `dict`),
//   bases made, mismatches, and `ratio`, packed alone over against bases (the dial goes to 2 only where it's about 3 or
//   more on live, the lead's 8 Dec). The dry run keeps its bases as the sweep would, by the row (still JSON) each is made
//   from (`store_dry_bases` in an object, `record_bases_dry` in D1), so it counts the bases the sweep would make.
// Nothing is deleted, nothing's meaning changes, and SQLite reuses the pages each row frees (no VACUUM: the files are
// `auto_vacuum` NONE, so the disk they hold is reused, never given back: docs/reference/online.md, the boards).
import type { Env } from './env.ts';
import { deltaJson, packJson, unpackJson } from './packed.ts';
import { BOARD_KEY, baseKey, d1Bases, ensureRecordBases, readRecord, REBASE, storeRecord } from './recordStore.ts';
import { replayDials, STORE_DRY, STORE_ON } from './replayCost.ts';

/** The records an object reads a pass (a run's end): ~15 ms of one thread at most. */
export const OBJECT_SWEEP_MOST = 20;

/** Whether a stored record is as written before (JSON): one packed or kept against a base starts with `~`. */
const asBefore = (stored: unknown): stored is string => typeof stored === 'string' && !stored.startsWith('~');

/** A sweep's counts: a pass's, or its totals. */
export type SweepCounts = {
  rows: number;
  json: number;
  packed: number;
  dict: number;
  bases: number;
  mismatches: number;
};

/** A pass's report: its counts, the rows it wrote, its totals so far, and whether its sweep is stopped. */
export type SweepReport = SweepCounts & {
  dry: boolean;
  written: number;
  ratio: number | null;
  total: SweepCounts & { ratio: number | null };
  stopped: string | null;
};

const COUNTS = ['rows', 'json', 'packed', 'dict', 'bases', 'mismatches'] as const;
const zero = (): SweepCounts => ({ rows: 0, json: 0, packed: 0, dict: 0, bases: 0, mismatches: 0 });
const ratioOf = (c: SweepCounts) => (c.dict > 0 ? Math.round((c.packed / c.dict) * 100) / 100 : null);
/** A row's counts as JSON and packed alone (its packing counted as no longer than its JSON, as packJson keeps it). */
function counted(c: SweepCounts, json: string) {
  c.rows++;
  c.json += json.length;
  c.packed += Math.min(packJson(json).length, json.length);
}

function report(where: string, dry: boolean, pass: SweepCounts, written: number, total: SweepCounts, stopped: string | null): SweepReport {
  const out: SweepReport = { dry, ...pass, written, ratio: ratioOf(pass), total: { ...total, ratio: ratioOf(total) }, stopped };
  console.log(JSON.stringify({ storeSweep: dry ? 'dry' : 'applied', where, ...out }));
  return out;
}

function ensureSweepTable(sql: SqlStorage) {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS store_sweep (tbl TEXT PRIMARY KEY, after TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0, stopped TEXT,
       rows INTEGER NOT NULL DEFAULT 0, json INTEGER NOT NULL DEFAULT 0, packed INTEGER NOT NULL DEFAULT 0, dict INTEGER NOT NULL DEFAULT 0,
       bases INTEGER NOT NULL DEFAULT 0, mismatches INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID`,
  );
}

/**
 * Up to `most` of the object's records from before (`sweepObject`'s work, synchronous): kept against bases, each read
 * back and compared, or with `dry` only counted. Its cursor made the first time, moved past the rows read, and marked
 * done at the end; null where there's nothing to do (done, stopped, or no record from before).
 */
export function sweepObjectRows(sql: SqlStorage, most = OBJECT_SWEEP_MOST, now = Date.now(), dry = false): SweepReport | null {
  // In time order (HOR-9281, 10 Dec): by run id (random) each record met a base from any time of the account's play,
  // rarely within REBASE of it, so most became bases of their own (9 Dec's dry run on live kept 85% of the JSON; the
  // same rows in time order, 14%, as a run's end writes them). Keys of their own: the cursors by id start again.
  const tbl = dry ? 'run_records:at:dry' : 'run_records:at';
  const table = (name: string) => sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", name).toArray().length > 0;
  let cursor = table('store_sweep') ? sql.exec<SweepCounts & { after: string; done: number; stopped: string | null }>('SELECT * FROM store_sweep WHERE tbl = ?', tbl).toArray()[0] : undefined;
  if (!cursor) {
    // An account with no record yet writes nothing (every record it keeps is written so): asked again next pass.
    if (!table('run_records') || !sql.exec('SELECT 1 FROM run_records LIMIT 1').toArray().length) return null;
    const before = sql.exec("SELECT 1 FROM run_records WHERE substr(record, 1, 1) != '~' LIMIT 1").toArray().length > 0;
    ensureSweepTable(sql);
    sql.exec('INSERT INTO store_sweep (tbl, done) VALUES (?, ?)', tbl, before ? 0 : 1);
    // The dry run's bases by id order's sweep (9 Dec) are no base the sweep in time order would have.
    if (dry && table('store_dry_bases')) sql.exec('DELETE FROM store_dry_bases');
    if (!before) return null;
    cursor = sql.exec<SweepCounts & { after: string; done: number; stopped: string | null }>('SELECT * FROM store_sweep WHERE tbl = ?', tbl).one();
  }
  if (cursor.done || cursor.stopped) return null;
  // By the run's start and id (`runs_started`; the cursor `<started>|<id>`): a record whose run row is gone isn't read,
  // and stays JSON, read as ever.
  const bar = cursor.after.indexOf('|');
  const [afterAt, afterId] = bar < 0 ? [-1, ''] : [Number(cursor.after.slice(0, bar)), cursor.after.slice(bar + 1)];
  const rows = sql
    .exec<{ run: string; record: string; cls: string | null; started: number }>(
      'SELECT k.run, k.record, r.cls, r.started FROM runs r CROSS JOIN run_records k ON k.run = r.id WHERE (r.started, r.id) > (?, ?) ORDER BY r.started, r.id LIMIT ?',
      afterAt,
      afterId,
      most,
    )
    .toArray();
  const pass = zero();
  let written = 0;
  let stopped: string | null = null;
  // The dry run's bases, as the sweep would make them: each group's by the run whose record (still JSON at the dial's 1)
  // it is (`store_dry_bases`, no record kept there), read again as the pass needs it.
  if (dry) sql.exec('CREATE TABLE IF NOT EXISTS store_dry_bases (grp TEXT PRIMARY KEY, run TEXT NOT NULL) WITHOUT ROWID');
  else ensureRecordBases(sql);
  const dryBase = (grp: string) => {
    const at = sql.exec<{ run: string; record: string }>('SELECT b.run, k.record FROM store_dry_bases b JOIN run_records k ON k.run = b.run WHERE b.grp = ?', grp).toArray()[0];
    return at && asBefore(at.record) ? { key: baseKey(at.record), json: at.record } : null;
  };
  const baseCount = () => sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM record_bases').one().n;
  for (const { run, record, cls } of rows) {
    if (!asBefore(record)) continue;
    counted(pass, record);
    const grp = cls ?? '';
    if (dry) {
      const base = dryBase(grp);
      let stored = base ? deltaJson(record, base) : null;
      if (!stored || stored.length > REBASE * record.length) {
        const own = { key: baseKey(record), json: record };
        stored = deltaJson(record, own);
        if (!stored) {
          pass.mismatches++;
          continue;
        }
        sql.exec('INSERT INTO store_dry_bases (grp, run) VALUES (?, ?) ON CONFLICT (grp) DO UPDATE SET run = excluded.run', grp, run);
        pass.bases++;
        pass.dict += record.length;
      }
      pass.dict += stored.length;
      continue;
    }
    const had = baseCount();
    const stored = storeRecord(sql, grp, run, record, now);
    // Its form didn't read back exactly before it was written (deltaJson checks): left as JSON.
    if (stored === record) {
      pass.mismatches++;
      continue;
    }
    const made = baseCount() - had;
    sql.exec('UPDATE run_records SET record = ? WHERE run = ? AND record = ?', stored, run, record);
    // Read back as any reader reads it: anything but its JSON, and the row goes back to its JSON and the sweep stops.
    const back = sql.exec<{ record: string }>('SELECT record FROM run_records WHERE run = ?', run).toArray()[0]?.record;
    let read: string | null = null;
    try {
      read = back === undefined ? null : readRecord(sql, back);
    } catch {
      read = null;
    }
    if (read !== record) {
      sql.exec('UPDATE run_records SET record = ? WHERE run = ? AND record = ?', record, run, stored);
      pass.mismatches++;
      stopped = `${run} read back otherwise`;
      console.error(`[store] the object's sweep stopped: ${stopped}, its record written back as JSON`);
      break;
    }
    written++;
    pass.bases += made;
    pass.dict += stored.length + (made ? record.length : 0);
  }
  const end = rows.at(-1);
  const last = end ? `${end.started}|${end.run}` : cursor.after;
  const done = !stopped && rows.length < most ? 1 : 0;
  sql.exec(
    `UPDATE store_sweep SET after = ?, done = ?, stopped = ?, rows = rows + ?, json = json + ?, packed = packed + ?, dict = dict + ?, bases = bases + ?, mismatches = mismatches + ? WHERE tbl = ?`,
    stopped ? cursor.after : last,
    done,
    stopped,
    ...COUNTS.map((k) => pass[k]),
    tbl,
  );
  const total = sql.exec<SweepCounts>(`SELECT ${COUNTS.join(', ')} FROM store_sweep WHERE tbl = ?`, tbl).one();
  return report('object', dry, pass, written, total, stopped);
}

/**
 * An object's pass (a run's end): with the `pack-stored` dial at 1 a dry run, at 2 the sweep; none while a run of the
 * account is open (it rests between runs). Null where nothing ran.
 */
export async function sweepObject(sql: SqlStorage, env: Env, now: number): Promise<SweepReport | null> {
  const dial = (await replayDials(env, now)).packStored;
  if (dial < STORE_DRY) return null;
  if (sql.exec('SELECT 1 FROM runs WHERE ended IS NULL LIMIT 1').toArray().length) return null;
  return sweepObjectRows(sql, OBJECT_SWEEP_MOST, now, dial < STORE_ON);
}

/** D1's rows a cron reads at most: board_runs' ~2.1M (8 Dec) in about four days. */
export const BOARD_SWEEP_MOST = 2000;
/** The rows read and written together: ~35 ms of the thread D1 shares with the gate. */
export const BOARD_SWEEP_PART = 50;
/** The wall time a cron's sweep stops after. */
export const BOARD_SWEEP_MS = 4000;
/** A part's read that took this long: D1 busy with players, so the pass stops there (the next cron goes on). */
export const BOARD_BUSY_MS = 250;
/** A D1 table's cursor once it's swept to its end. */
export const SWEPT = -1;
/** D1's tables swept, each with its cursor in `settings` (a rowid; SWEPT once done), the dry run's apart. */
const BOARD_TABLES = [
  { table: 'board_runs', cursor: 'store.board-runs-after' },
  { table: 'board_runs_reset', cursor: 'store.board-runs-reset-after' },
] as const;
/** The D1 sweep stopped for good: a row read back otherwise (1), till a person clears it. */
export const BOARD_STOPPED = 'store.board-stopped';
/** The settings key of one of a sweep's totals. */
const totalKey = (dry: boolean, count: string) => `store.${dry ? 'dry' : 'applied'}.${count}`;

/**
 * D1's board rows from before, the five-minute cron's share (`BOARD_SWEEP_MOST`, `BOARD_SWEEP_MS`, `BOARD_BUSY_MS`):
 * with the `pack-stored` dial at 1 counted only, at 2 kept against bases; nothing with it off, once stopped
 * (`BOARD_STOPPED`), nor for a table swept to its end (`SWEPT`: what's written since is kept so). Each row against its
 * account's group's latest base in D1 where that costs at most REBASE of it, else a base of its own made from it in the
 * same batch; written only where its record is still the text read, so a row its run wrote since stays as that wrote it;
 * read back once written and compared. Null where nothing ran.
 */
export async function sweepBoards(env: Env, now: number, clock: () => number = Date.now, most = BOARD_SWEEP_MOST): Promise<SweepReport | null> {
  const dial = (await replayDials(env, now)).packStored;
  if (dial < STORE_DRY) return null;
  const dry = dial < STORE_ON;
  const setting = async (key: string) => (await env.DB.prepare('SELECT value FROM settings WHERE key = ?1').bind(key).first<{ value: number }>())?.value ?? null;
  const put = (key: string, value: number) => env.DB.prepare('INSERT INTO settings (key, value, at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at').bind(key, value, now);
  if (!dry && (await setting(BOARD_STOPPED))) return null;
  const began = clock();
  const pass = zero();
  let read = 0;
  let written = 0;
  let stopped: string | null = null;
  let busy = false;
  // Each group's latest base as this pass knows it: read from D1 once, then the ones it makes. The dry run's, as the
  // sweep would make them: by the board row whose record (still JSON at the dial's 1) it is (`record_bases_dry`).
  const bases = new Map<string, { key: string; json: string } | null>();
  const baseOf = async (account: string, grp: string) => {
    const at = `${account}\u0000${grp}`;
    if (!bases.has(at)) {
      const found = dry
        ? await env.DB.prepare(
            `SELECT d.id, COALESCE(b.record, r.record) AS json FROM record_bases_dry d LEFT JOIN board_runs b ON b.id = d.id LEFT JOIN board_runs_reset r ON r.id = d.id
             WHERE d.account = ?1 AND d.grp = ?2`,
          )
            .bind(account, grp)
            .first<{ id: string; json: string | null }>()
            .then((d) => (d && asBefore(d.json) ? { key: `${BOARD_KEY}${d.id}`, json: d.json } : null))
        : await env.DB.prepare('SELECT key, json FROM record_bases WHERE account = ?1 AND grp = ?2 ORDER BY at DESC, key DESC LIMIT 1').bind(account, grp).first<{ key: string; json: string }>();
      bases.set(at, found ?? null);
    }
    return bases.get(at)!;
  };
  for (const { table, cursor: real } of BOARD_TABLES) {
    if (stopped || busy) break;
    const cursor = dry ? real.replace('store.', 'store.dry.') : real;
    let after = (await setting(cursor)) ?? 0;
    // Done (SWEPT): every row since was written so, the dial on.
    if (after === SWEPT) continue;
    while (!stopped && !busy && read < most && clock() - began < BOARD_SWEEP_MS) {
      const asked = clock();
      const { results } = await env.DB.prepare(`SELECT rowid AS k, id, account, mode, class, record FROM ${table} WHERE rowid > ?1 ORDER BY rowid LIMIT ?2`)
        .bind(after, BOARD_SWEEP_PART)
        .all<{ k: number; id: string; account: string; mode: string; class: string; record: string | null }>();
      busy = clock() - asked >= BOARD_BUSY_MS;
      if (!results.length) {
        await put(cursor, SWEPT).run();
        break;
      }
      read += results.length;
      const writes: D1PreparedStatement[] = [];
      const rows: { k: number; account: string; record: string; stored: string; at: number }[] = [];
      for (const { k, id, account, mode, class: cls, record } of results) {
        if (!asBefore(record)) continue;
        counted(pass, record);
        const grp = `${mode}:${cls}`;
        const base = await baseOf(account, grp);
        let stored = base ? deltaJson(record, base) : null;
        if (!stored || stored.length > REBASE * record.length) {
          // A base of its own, made from it: never a run's id (BOARD_KEY), so never one an object sends.
          const own = { key: `${BOARD_KEY}${id}`, json: record };
          stored = deltaJson(record, own);
          if (!stored) {
            pass.mismatches++;
            continue;
          }
          writes.push(
            dry
              ? env.DB.prepare('INSERT INTO record_bases_dry (account, grp, id) VALUES (?1, ?2, ?3) ON CONFLICT (account, grp) DO UPDATE SET id = excluded.id').bind(account, grp, id)
              : env.DB.prepare('INSERT OR IGNORE INTO record_bases (account, key, grp, json, at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(account, own.key, grp, record, now),
          );
          bases.set(`${account}\u0000${grp}`, own);
          pass.bases++;
          pass.dict += record.length;
        }
        pass.dict += stored.length;
        if (dry) continue;
        rows.push({ k, account, record, stored, at: writes.length });
        writes.push(env.DB.prepare(`UPDATE ${table} SET record = ?1 WHERE rowid = ?2 AND record = ?3`).bind(stored, k, record));
      }
      if (dry && writes.length) await env.DB.batch(writes);
      if (!dry && writes.length) {
        const done = await env.DB.batch(writes);
        // Read back as the readers read them (boards.ts, topUse.ts: by account, with D1's bases).
        const { results: back } = await env.DB.prepare(`SELECT rowid AS k, account, record FROM ${table} WHERE rowid IN (SELECT value FROM json_each(?1))`)
          .bind(JSON.stringify(rows.map((r) => r.k)))
          .all<{ k: number; account: string; record: string }>();
        const now1 = new Map(back.map((b) => [b.k, b]));
        const readers = await d1Bases(env, back);
        const wrong: typeof rows = [];
        for (const r of rows) {
          // Counted as D1 changed them: a row its run wrote since the read is left (its `record = ?3` no longer holds).
          if (!done[r.at]?.meta?.changes) continue;
          const b = now1.get(r.k);
          if (!b || b.record !== r.stored) continue;
          let text: string | null = null;
          try {
            text = unpackJson(b.record, readers(b.account));
          } catch {
            text = null;
          }
          if (text === r.record) written++;
          else wrong.push(r);
        }
        // Any row of the part that reads back otherwise: every such row written back as its JSON, and the sweep stopped.
        if (wrong.length) {
          await env.DB.batch([...wrong.map((r) => env.DB.prepare(`UPDATE ${table} SET record = ?1 WHERE rowid = ?2 AND record = ?3`).bind(r.record, r.k, r.stored)), put(BOARD_STOPPED, 1)]);
          pass.mismatches += wrong.length;
          stopped = `${table} rowid ${wrong.map((r) => r.k).join(', ')} read back otherwise`;
          console.error(`[store] D1's sweep stopped: ${stopped}, written back as JSON`);
        }
      }
      if (stopped) break;
      after = results.at(-1)!.k;
      const last = results.length < BOARD_SWEEP_PART;
      await put(cursor, last ? SWEPT : after).run();
      if (last) break;
    }
  }
  // The totals, kept beside the cursors.
  const totals = zero();
  for (const c of COUNTS) totals[c] = ((await setting(totalKey(dry, c))) ?? 0) + pass[c];
  if (pass.rows || pass.mismatches) await env.DB.batch(COUNTS.map((c) => put(totalKey(dry, c), totals[c])));
  if (!pass.rows && !stopped) return null;
  return report('d1', dry, pass, written, totals, stopped);
}
