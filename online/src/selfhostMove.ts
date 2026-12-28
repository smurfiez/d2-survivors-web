// Self-host spike (HOR-8536): moving every account object's storage off Cloudflare. Cloudflare has no bulk export of
// Durable Objects, so each object is dumped whole by an admin call (its tables' SQL, every row with its rowid, its
// indexes and triggers, and its alarm) and put whole into the same-named object on the new server. Only where SELFHOST_MOVE is "on"
// (never set on Cloudflare until the move's shut), with the admin key. Spike code, not deployed.
//
//   GET  /v1/admin/selfhost/dump?id=<account>&mode=<mode>   the object's storage whole (JSON, blobs as {$b64})
//   POST /v1/admin/selfhost/import {id, mode, dump}         put into a fresh object (refused where it holds a save)
//
// The driver (tools/selfhost/move.ts) walks every account id from D1 (accountExport's `list=1&all=1`), dumps both
// modes and imports them on the new server, both servers on the same Worker build (the dump says its tables' SQL, and
// the import refuses a table whose SQL differs from one already made there).
import { cell } from './accountExport.ts';

export type ObjectDump = {
  tables: { name: string; sql: string; rows: Record<string, unknown>[] }[];
  indexes: string[];
  alarm: number | null;
};

/** A JSON cell back to its SQLite value: {$b64} a blob. */
function uncell(value: unknown): SqlStorageValue {
  if (value && typeof value === 'object' && '$b64' in value) {
    const text = atob(String((value as { $b64: string }).$b64));
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return bytes.buffer;
  }
  return value as SqlStorageValue;
}

/** The object's storage whole: Cloudflare's own `_cf_` tables left out (its alarm is read apart). */
export function dumpObject(sql: SqlStorage, alarm: number | null): ObjectDump {
  const tables = sql
    .exec<{ name: string; sql: string }>("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name")
    .toArray()
    .map((t) => {
      const withoutRowid = /WITHOUT\s+ROWID/i.test(t.sql);
      const rows = sql
        .exec<Record<string, SqlStorageValue>>(`SELECT ${withoutRowid ? '' : 'rowid AS _rowid, '}* FROM "${t.name}"${withoutRowid ? '' : ' ORDER BY rowid'}`)
        .toArray()
        .map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, cell(v)])));
      return { name: t.name, sql: t.sql, rows };
    });
  // Its triggers with its indexes (HOR-9265: run_log's, logItems.ts), made after the rows as they are.
  const indexes = sql
    .exec<{ sql: string }>("SELECT sql FROM sqlite_master WHERE type IN ('index', 'trigger') AND sql IS NOT NULL AND name NOT LIKE '_cf_%' ORDER BY type, name")
    .toArray()
    .map((i) => i.sql);
  return { tables, indexes, alarm };
}

/** Whether the object holds a save already (an object played on the new server is never written over). */
function holdsSave(sql: SqlStorage): boolean {
  const has = sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'save'").one().n > 0;
  return has && sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM save WHERE data IS NOT NULL').one().n > 0;
}

/**
 * `dump` put into this object's storage, in one transaction: each table made as the dump says, its rows, its indexes
 * and triggers. Never over a save, but with `replace` (the rollback's move back onto Cloudflare's objects, which still
 * hold the data frozen at the shut): then every table of the object is dropped first, in the same transaction.
 */
export function importObject(storage: DurableObjectStorage, dump: ObjectDump, replace = false): { tables: number; rows: number } {
  const sql = storage.sql;
  if (holdsSave(sql) && !replace) throw new Error('this object holds a save already: never written over');
  let rows = 0;
  storage.transactionSync(() => {
    // The object's triggers (HOR-9265: run_log's) put back after its rows, as the dump has them: none fires on its rows.
    for (const { name } of sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'trigger'").toArray()) sql.exec(`DROP TRIGGER "${name}"`);
    if (replace) {
      for (const { name } of sql.exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").toArray()) sql.exec(`DROP TABLE "${name}"`);
    }
    for (const table of dump.tables) {
      const made = sql.exec<{ sql: string }>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", table.name).toArray()[0];
      if (made && made.sql !== table.sql) throw new Error(`table ${table.name} differs on this server: the same Worker build on both sides`);
      if (made) sql.exec(`DELETE FROM "${table.name}"`);
      else sql.exec(table.sql);
      for (const row of table.rows) {
        const columns = Object.keys(row).map((k) => (k === '_rowid' ? 'rowid' : k));
        const values = Object.values(row).map(uncell);
        sql.exec(`INSERT INTO "${table.name}" (${columns.map((c) => (c === 'rowid' ? c : `"${c}"`)).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, ...values);
        rows++;
      }
    }
    for (const index of dump.indexes) {
      sql.exec(index.replace(/^CREATE (UNIQUE )?INDEX (IF NOT EXISTS )?/i, (_m, unique) => `CREATE ${unique ?? ''}INDEX IF NOT EXISTS `).replace(/^CREATE TRIGGER (IF NOT EXISTS )?/i, 'CREATE TRIGGER IF NOT EXISTS '));
    }
  });
  return { tables: dump.tables.length, rows };
}
