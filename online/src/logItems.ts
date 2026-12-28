// The item claims a run's batches brought, by item id (HOR-9265): what a run's end reads to find where each piece of
// its hero's gear came from (replays.ts claimsOf's callers: the gear's holds, a refused run's taint, a place's gear
// origins).

/** A claim of an item id: the run and act it came in, with its run's proof and whether that run is a gap. */
export interface Claim {
  run: string;
  act: number;
  proof: string | null;
  gapped: number;
}

/**
 * The runs whose run_log rows are indexed a call at most (`indexLog`): an account from before HOR-9265 is filled this
 * many runs at a time, each run's rows read and their claims and its mark written.
 */
export const LOG_INDEX_MOST = 20;

/**
 * Run_log's claims by item id (HOR-9265). `log_items` holds each claim of a row (`k`, its place in the row's `items`;
 * `id` and `act` as json_extract reads them, so with no type that would change them): a row's claims written once,
 * as its run is indexed. `log_items_due` names the runs whose rows aren't indexed yet: each run as its first row is
 * made (the trigger `run_log_in`: a row written once a run, never as the open row grows batch by batch, and none for
 * its later rows), and every run of an account from before as its tables are made sure of. A run is indexed once it
 * isn't open (`indexLog`), as no writer changes a row's claims after: its archive keeps them, and a delete takes the
 * row's claims with it (`run_log_out`).
 * The triggers are the database's, so a Worker from before, rolled back to, keeps them right too.
 */
export function ensureLogItems(sql: SqlStorage) {
  // Asked of its columns, no row read (runs.ts tableExists, not imported: runs.ts makes these).
  const fresh = sql.exec('PRAGMA table_info(log_items_due)').toArray().length === 0;
  sql.exec('CREATE TABLE IF NOT EXISTS log_items (id NOT NULL, run TEXT NOT NULL, n INTEGER NOT NULL, k INTEGER NOT NULL, act, PRIMARY KEY (id, run, n, k)) WITHOUT ROWID');
  sql.exec('CREATE TABLE IF NOT EXISTS log_items_due (run TEXT PRIMARY KEY) WITHOUT ROWID');
  // A proven run's claims once compacted (HOR-9281, claimCompact.ts): each item id, run and act alone, its hash and
  // rarity gone with its run_items rows, by id as `CLAIMS` reads them.
  sql.exec('CREATE TABLE IF NOT EXISTS claims_kept (id TEXT NOT NULL, run TEXT NOT NULL, act INTEGER NOT NULL, PRIMARY KEY (id, run, act)) WITHOUT ROWID');
  // An account from before: every run it holds is due, none indexed (in the same synchronous turn as its tables, which
  // the object's storage writes together).
  if (fresh) {
    sql.exec('DELETE FROM log_items');
    sql.exec('INSERT OR IGNORE INTO log_items_due (run) SELECT DISTINCT run FROM run_log');
  }
  // Only the row's run read: the open row's update each batch fires nothing, an insert reads none of its data, and a
  // run already due writes nothing.
  sql.exec('CREATE TRIGGER IF NOT EXISTS run_log_in AFTER INSERT ON run_log BEGIN INSERT OR IGNORE INTO log_items_due (run) VALUES (new.run); END');
  sql.exec(`CREATE TRIGGER IF NOT EXISTS run_log_out AFTER DELETE ON run_log BEGIN
    DELETE FROM log_items WHERE id IN (SELECT json_extract(value, '$.id') FROM json_each(old.data, '$.items')) AND run = old.run AND n = old.n;
  END`);
}

/**
 * Up to `most` due runs' run_log rows indexed (HOR-9265): their claims into log_items and the runs' marks gone. Never
 * the open run's, whose rows still change (its open row each batch); read as they are till it ends. The runs indexed.
 */
export function indexLog(sql: SqlStorage, most = LOG_INDEX_MOST): number {
  const due = sql.exec<{ run: string }>("SELECT run FROM log_items_due WHERE run NOT IN (SELECT id FROM runs WHERE state = 'open') LIMIT ?", most).toArray();
  for (const { run } of due) {
    sql.exec(
      `INSERT OR REPLACE INTO log_items (id, run, n, k, act) SELECT json_extract(x.value, '$.id'), l.run, l.n, x.key, json_extract(x.value, '$.act')
       FROM run_log l, json_each(l.data, '$.items') x WHERE l.run = ? AND json_extract(x.value, '$.id') IS NOT NULL`,
      run,
    );
    sql.exec('DELETE FROM log_items_due WHERE run = ?', run);
  }
  return due.length;
}

/**
 * The claims of the ids in ?1 (JSON): run_items' (a run from before HOR-8536), log_items', claims_kept's (a proven run's
 * compacted, HOR-9281), and the due runs' rows read
 * as they are (the open run's, and an account's still being filled), each with its run; one whose run is gone left out.
 * In the order HOR-8536's one pass gave them (its plan: the runs in order, each run's claims by id and act), with the
 * runs read by their key, never all of them, and run_log's rows by the due runs' (`CROSS JOIN`: the left first,
 * which SQLite with no statistics wouldn't pick).
 */
export const CLAIMS = `SELECT i.id, i.run, i.act, r.proof, r.gapped FROM (
    SELECT id, run, act FROM run_items WHERE id IN (SELECT value FROM json_each(?1))
    UNION ALL SELECT id, run, act FROM log_items WHERE id IN (SELECT value FROM json_each(?1))
    UNION ALL SELECT id, run, act FROM claims_kept WHERE id IN (SELECT value FROM json_each(?1))
    UNION ALL SELECT json_extract(x.value, '$.id'), l.run, json_extract(x.value, '$.act') FROM log_items_due d CROSS JOIN run_log l ON l.run = d.run, json_each(l.data, '$.items') x
      WHERE json_extract(x.value, '$.id') IN (SELECT value FROM json_each(?1))
  ) i CROSS JOIN runs r ON r.id = i.run ORDER BY r.rowid, i.id, i.act`;

/**
 * Every claim of items `ids` (HOR-8536, HOR-9265): each id's runs and acts with its run's proof and whether it's a
 * gap, from run_items and run_log's in one query. Reads in proportion to the ids asked and the runs not indexed yet,
 * where HOR-8536's one pass read every run_log row of the account (8 Dec, live: about 6,900 rows read a run's end, the
 * biggest reader of the batches' slow log, and more the more an account played). A share of the due runs indexed first
 * (`indexLog`).
 */
export function claimsOf(sql: SqlStorage, ids: Iterable<string>): Map<string, Claim[]> {
  const list = [...new Set(ids)];
  const out = new Map<string, Claim[]>();
  if (!list.length) return out;
  indexLog(sql);
  const rows = sql.exec<{ id: string; run: string; act: number; proof: string | null; gapped: number }>(CLAIMS, JSON.stringify(list)).toArray();
  for (const row of rows) {
    const at = out.get(row.id) ?? [];
    out.set(row.id, at);
    at.push({ run: row.run, act: Number(row.act), proof: row.proof, gapped: Number(row.gapped) });
  }
  return out;
}
