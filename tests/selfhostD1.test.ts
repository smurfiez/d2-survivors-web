// The directory's move to the box (HOR-8536, tools/selfhost/d1.ts): an export made ready for the box's D1.
import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { cleanExport, D1_STATEMENT_MOST, rowStatements } from '../tools/selfhost/d1.ts';

describe("the directory's export made ready for the box (HOR-8536)", () => {
  it("drops the PRAGMAs D1 refuses, the transaction lines and Cloudflare's own tables, and keeps every row", () => {
    const sql = [
      'PRAGMA foreign_keys=OFF;',
      'PRAGMA defer_foreign_keys=TRUE;',
      'BEGIN TRANSACTION;',
      'CREATE TABLE IF NOT EXISTS "accounts" (id TEXT PRIMARY KEY, name TEXT);',
      "INSERT INTO accounts VALUES('a1','PRAGMA name');",
      'CREATE TABLE _cf_KV (key TEXT PRIMARY KEY, value BLOB);',
      "INSERT INTO _cf_KV VALUES('x', X'00');",
      "DELETE FROM sqlite_sequence;",
      "INSERT INTO sqlite_sequence VALUES('d1_migrations',32);",
      'COMMIT;',
    ].join('\n');
    const { text, kept, dropped } = cleanExport(sql);
    expect(text).toBe(['CREATE TABLE IF NOT EXISTS "accounts" (id TEXT PRIMARY KEY, name TEXT);', "INSERT INTO accounts VALUES('a1','PRAGMA name');"].join('\n'));
    expect({ kept, dropped }).toEqual({ kept: 2, dropped: 8 });
  });

  it("puts a row too long for one of D1's statements back whole, a text and a blob, every statement under the limit", () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE runs (id TEXT, data TEXT, log BLOB, n INTEGER)');
    const data = `${'x'.repeat(150_000)}it's${'y'.repeat(150_000)}`;
    const log = Uint8Array.from({ length: 200_000 }, (_, i) => i % 256);
    let n = 0;
    const statements = rowStatements('runs', { id: 'r1', data, log, n: 7 }, () => `~d2s-piece-${++n}~`);
    expect(statements.length).toBeGreaterThan(2);
    for (const statement of statements) {
      expect(statement.length).toBeLessThanOrEqual(D1_STATEMENT_MOST);
      db.exec(statement);
    }
    const row = db.prepare('SELECT * FROM runs').get() as { id: string; data: string; log: Uint8Array; n: number };
    expect(row.id).toBe('r1');
    expect(row.data).toBe(data);
    expect(Buffer.from(row.log).equals(Buffer.from(log))).toBe(true);
    expect(row.n).toBe(7);
    // A row that fits is one INSERT, as before.
    expect(rowStatements('runs', { id: 'r2', data: 'small', log: null, n: 1 }, () => 'never')).toHaveLength(1);
  });
});
