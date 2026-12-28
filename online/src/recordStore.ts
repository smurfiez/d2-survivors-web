// A won run's record kept against a base record (HOR-9281, packed.ts deltaJson): a hero's record is ~12.7 KB of JSON,
// and run after run her gear, charms, skills and passives are the same, so each is kept as the zlib deflate of its JSON
// with a recent record of her class as the dictionary: ~1 KB on a live account's 1,016 records (8 Dec's fixture), where
// packing each alone kept ~5.5 KB, and the nightly archive (`.tar.zst`), which shrinks JSON records ~40x but can't
// shrink a packed one, keeps ~0.7 KB of each. Read back byte for byte; a wrong base is an error, never a wrong record.
// - **The bases** are records kept whole in their own table, never deleted but with their account (`record_bases`: the
//   account object's, keyed by a hash of its JSON (`baseKey`); D1's, keyed by account and key, written in the batch of
//   every row kept against one). A record is kept against its class's latest base where that costs at most REBASE of its JSON; else
//   it becomes a base itself, and its row a few bytes against itself.
// - **D1's board rows** are kept against the same base as their record (`d1Page`): the base sent in the same batch as
//   every write of a row kept against it (`INSERT OR IGNORE`: no row written where D1 has it), so D1 never holds a row
//   without its base, whatever was restored or rolled back; every reader reads D1's bases by account (`d1Bases`). D1's rows from before
//   are kept against bases of their own, made by the sweep from those rows (keys starting BOARD_KEY: never an object's).
// - Only with the `pack-stored` dial on (replayCost.ts): off, every record and row is written as JSON, as before.
import type { Env } from './env.ts';
import { type Bases, deltaJson, deltaKey, unpackJson } from './packed.ts';

/** A record kept against a base costs at most this share of its JSON, else it becomes a base (~6x what packing costs). */
export const REBASE = 0.07;

/** The start of a base's key made by D1's sweep from a board row (storeSweep.ts): an object's base's starts with `h`. */
export const BOARD_KEY = '.';

/**
 * An object's base's key: a hash of its JSON (two 53-bit hashes, cyrb53, `h` and base 36), so a key always names the
 * same JSON, whatever object makes it (the review, 9 Dec: a key by run, an object restored from a backup could make
 * again under a key D1 holds with other JSON). A base whose key were ever to name other JSON is caught as it's read
 * (zlib checks its dictionary): an error, never a wrong record.
 */
export function baseKey(json: string): string {
  const half = (seed: number) => {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < json.length; i++) {
      const c = json.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36).padStart(11, '0');
  };
  return `h${half(1)}${half(2)}`;
}

export function ensureRecordBases(sql: SqlStorage) {
  sql.exec('CREATE TABLE IF NOT EXISTS record_bases (key TEXT PRIMARY KEY, grp TEXT NOT NULL, json TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID');
  sql.exec('CREATE INDEX IF NOT EXISTS record_bases_grp ON record_bases (grp, at)');
}

/** The object's bases, for its readers (packed.ts unpackJson): one read of a base a record. */
export function objectBases(sql: SqlStorage): Bases {
  return (key) => sql.exec<{ json: string }>('SELECT json FROM record_bases WHERE key = ?', key).toArray()[0]?.json ?? null;
}

/** A record as an object keeps it, read back as its JSON (packed, against a base, or as written before). */
export function readRecord(sql: SqlStorage, stored: string): string {
  return unpackJson(stored, objectBases(sql));
}

/**
 * A record JSON `json`, of class group `grp`, as its object keeps it (`run_records`): against the group's latest base
 * where that costs at most REBASE of it, else as a base of its own (keyed by its hash, `baseKey`; its row a few bytes
 * against itself); as JSON where neither reads back exactly, or where its key names other JSON.
 */
export function storeRecord(sql: SqlStorage, grp: string, _run: string, json: string, now: number): string {
  ensureRecordBases(sql);
  const base = sql.exec<{ key: string; json: string }>('SELECT key, json FROM record_bases WHERE grp = ? ORDER BY at DESC, key DESC LIMIT 1', grp).toArray()[0];
  if (base) {
    const stored = deltaJson(json, base);
    if (stored && stored.length <= REBASE * json.length) return stored;
  }
  const key = baseKey(json);
  const held = sql.exec<{ json: string }>('SELECT json FROM record_bases WHERE key = ?', key).toArray()[0];
  if (held && held.json !== json) return json;
  const stored = deltaJson(json, { key, json });
  if (!stored) return json;
  if (!held) sql.exec('INSERT INTO record_bases (key, grp, json, at) VALUES (?, ?, ?, ?)', key, grp, json, now);
  return stored;
}

/**
 * A board row's page `pageJson` as D1 keeps it (boardRows.ts publishRun), against the base its record is kept against
 * (`stored`, run_records'), with that base for the same batch (`d1BaseWrite`): null where the record isn't kept against
 * a base (a record from before), so the page is kept as JSON.
 */
export function d1Page(sql: SqlStorage, stored: string, pageJson: string): { page: string; base: { key: string; json: string; at: number } } | null {
  const key = deltaKey(stored);
  if (key === null) return null;
  const base = sql.exec<{ json: string; at: number }>('SELECT json, at FROM record_bases WHERE key = ?', key).toArray()[0];
  if (!base) return null;
  const page = deltaJson(pageJson, { key, json: base.json });
  if (!page) return null;
  return { page, base: { key, json: base.json, at: base.at } };
}

/** D1's write of base `base` for account `account`, in the batch of a row kept against it (a base already there is kept). */
export function d1BaseWrite(env: Env, account: string, grp: string, base: { key: string; json: string; at: number }): D1PreparedStatement {
  return env.DB.prepare('INSERT OR IGNORE INTO record_bases (account, key, grp, json, at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(account, base.key, grp, base.json, base.at);
}

/**
 * The bases D1's rows `rows` are kept against, read in one statement: a reader for each row's account (packed.ts
 * Bases). A row not kept against a base needs none.
 */
export async function d1Bases(env: Env, rows: readonly { account: string; record: string | null }[]): Promise<(account: string) => Bases> {
  const want = new Map<string, { account: string; key: string }>();
  for (const r of rows) {
    const key = deltaKey(r.record);
    if (key !== null) want.set(`${r.account}\u0000${key}`, { account: r.account, key });
  }
  const found = new Map<string, string>();
  if (want.size) {
    const { results } = await env.DB.prepare(
      'SELECT b.account, b.key, b.json FROM record_bases b JOIN json_each(?1) w ON b.account = json_extract(w.value, \'$.account\') AND b.key = json_extract(w.value, \'$.key\')',
    )
      .bind(JSON.stringify([...want.values()]))
      .all<{ account: string; key: string; json: string }>();
    for (const b of results) found.set(`${b.account}\u0000${b.key}`, b.json);
  }
  return (account) => (key) => found.get(`${account}\u0000${key}`) ?? null;
}
