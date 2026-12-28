// The online server's bindings in Node (HOR-7087, HOR-7090): D1 and each Durable Object's storage on node:sqlite (both
// are SQLite on Cloudflare too), the private buckets, and the replays' queue. The tests' fakes.ts builds on these, and so
// does the replay service's local check (tools/replay/localServer.ts), which runs outside vitest.

import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { AccountObject } from '../src/account.ts';
import type { Env } from '../src/env.ts';
import { broadReads, guardOf } from './planGuard.ts';
import { useRules, type Rules } from '../src/rules.ts';

// The game's rules, put in as the Worker's entry puts them (online/worker.ts). Imported by a name the type-check doesn't
// follow: the game's code reads the DOM's types, checked by the root tsconfig, not this one.
const GAME_RULES = '../../src/game/online/serverRules.ts';
useRules(((await import(GAME_RULES)) as { serverRules: Rules }).serverRules);

/** The extraction's item tables, where this checkout has them (public/d2); else none, and items roll without them. */
const ITEMSTATS = join(import.meta.dirname, '../../public/d2/itemstats.json');
export const itemStats = (): unknown => (existsSync(ITEMSTATS) ? JSON.parse(readFileSync(ITEMSTATS, 'utf8')) : {});
/** The extraction's hirelings' table (HOR-7594: his Strength and Dexterity for his doll), where this checkout has it. */
const HIRELINGS = join(import.meta.dirname, '../../public/d2/hirelings.json');
export const hirelingsTable = (): unknown | null => (existsSync(HIRELINGS) ? JSON.parse(readFileSync(HIRELINGS, 'utf8')) : null);

/**
 * The private bucket of D2's tables (tables.ts): itemstats.json, hirelings.json where the checkout has it, and the sim packs named in `packs` (HOR-7464: a run
 * ticket needs its game data's, where the server replays: `sim/<data hash>.pack.gz`), each standing in, unread.
 */
export const fakeTables = (packs: string[] = []) =>
  ({
    get: async (key: string) => {
      if (key === 'itemstats.json') return { json: async () => itemStats(), text: async () => JSON.stringify(itemStats()) };
      // A classic extraction's Warlock part (HOR-4429): he isn't in it, and D2R's rules read the tables as they are.
      if (key === 'warlock.json') return { json: async () => ({ installed: false }), text: async () => '{"installed":false}' };
      const hirelings = key === 'hirelings.json' ? hirelingsTable() : null;
      return hirelings ? { json: async () => hirelings, text: async () => JSON.stringify(hirelings) } : null;
    },
    head: async (key: string) => (packs.some((data) => key === `sim/${data}.pack.gz`) ? { key } : null),
  }) as unknown as R2Bucket;

const MIGRATIONS = join(import.meta.dirname, '../migrations');

type Row = Record<string, SQLInputValue>;

/**
 * The guard on shard 0's reads (planGuard.ts): every statement this fake D1 is sent in a test is planned against D1's
 * schema, and the test file fails at its end on one that reads a large table broadly. `D1_PLANS=<folder>` also writes
 * each statement and its broad reads there, one file a worker, for a look over the whole suite.
 */
const guard = process.env.VITEST ? guardOf() : null;
if (guard) {
  const { afterAll } = await import('vitest');
  try {
    afterAll(() => {
      const failures = guard.failures();
      if (failures.length) throw new Error(`D1 statements that read a large table broadly (online/test/planGuard.ts: index them, or name them in ALLOWED with why they're bounded):\n${failures.join('\n')}`);
    });
  } catch {
    // Imported inside a test rather than as the file loads: the file's own import already guards it.
  }
}
function notePlan(sql: string) {
  guard?.note(sql);
  if (process.env.D1_PLANS) appendFileSync(join(process.env.D1_PLANS, `${process.pid}.jsonl`), `${JSON.stringify({ sql, broad: broadReads(sql) })}\n`);
}

/** A D1 statement over node:sqlite: bind, first, all, run. */
class Statement {
  constructor(
    private readonly db: DatabaseSync,
    readonly sql: string,
    readonly args: SQLInputValue[] = [],
  ) {}
  bind(...args: unknown[]) {
    return new Statement(this.db, this.sql, args as SQLInputValue[]);
  }
  // D1's ?1 ?2 numbered parameters are SQLite's own, so the text goes through as written.
  private prepared() {
    notePlan(this.sql);
    return this.db.prepare(this.sql);
  }
  async first<T>(column?: string): Promise<T | null> {
    const row = this.prepared().get(...this.args) as Row | undefined;
    if (!row) return null;
    return (column ? row[column] : { ...row }) as T;
  }
  async all<T>() {
    return { results: this.prepared().all(...this.args).map((row) => ({ ...row })) as T[], success: true, meta: {} };
  }
  runSync() {
    const prepared = this.prepared();
    if (prepared.columns().length) {
      const rows = prepared.all(...this.args).map((row) => ({ ...row }));
      return { success: true, results: rows, meta: { changes: rows.length, last_row_id: 0 } };
    }
    const result = prepared.run(...this.args);
    return { success: true, results: [] as Row[], meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } };
  }
  async run() {
    return this.runSync();
  }
}

/** D1 on node:sqlite, with the migrations applied. */
export function fakeD1(): { d1: D1Database; db: DatabaseSync } {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql')).sort()) {
    db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
  }
  const d1 = {
    prepare: (sql: string) => new Statement(db, sql),
    async batch(statements: Statement[]) {
      db.exec('BEGIN');
      try {
        // A statement that answers rows (RETURNING) gives them, as D1's batch does.
        const results = statements.map((statement) => statement.runSync());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { d1: d1 as unknown as D1Database, db };
}

/**
 * The most bytes a Durable Object's SQLite storage takes in one row, string or BLOB (Cloudflare's limits, 2 MB): a
 * statement whose strings and blobs come to more is refused, as SQLITE_TOOBIG is there (HOR-7752: the saves in pieces).
 * A statement's bindings stand for its row: an INSERT binds the whole row; an UPDATE binds what it changes, the row's
 * other columns being small (the save's row: two numbers; a run's: ids and hashes, under a KB), which pieces.ts's
 * VALUE_MOST, 100 KB under this, leaves room for.
 */
export const DO_VALUE_MOST = 2_000_000;

const bytesBound = (value: unknown): number =>
  typeof value === 'string' ? Buffer.byteLength(value) : value instanceof Uint8Array ? value.byteLength : 8;

/**
 * The rows a statement writes as Cloudflare bills them (HOR-8536: "Rows written", each row a table's or an index's),
 * from what node:sqlite says it changed: measured against workerd's own `cursor.rowsWritten` (Miniflare, 23 Nov). An
 * INSERT (OR REPLACE) writes its row and an entry in each of the table's indexes, its primary key's among them where that
 * isn't the rowid (`id TEXT PRIMARY KEY`, a key of two columns) and the table has one (a table WITHOUT ROWID is its
 * key's index, one row); an UPDATE its row, even one that changes no value, and
 * an entry in each index on a column it sets; a DELETE its row. A table, index or column made counts its schema rows.
 */
function rowsWritten(db: DatabaseSync, query: string, changes: number, schemaBefore: number): number {
  const head = query.trimStart().slice(0, 12).toUpperCase();
  if (head.startsWith('CREATE') || head.startsWith('ALTER') || head.startsWith('DROP')) {
    const schema = Number((db.prepare('SELECT COUNT(*) AS n FROM sqlite_master').get() as { n: number }).n);
    return schema === schemaBefore && !head.startsWith('ALTER') ? 0 : Math.abs(schema - schemaBefore) + 1;
  }
  if (!changes) return 0;
  const table = /^\s*(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|UPDATE|DELETE\s+FROM)\s+"?(\w+)"?/i.exec(query)?.[1];
  if (!table || /^\s*DELETE/i.test(query)) return changes;
  // A table without a rowid is its primary key's index: that one isn't a row more.
  const withoutRowid = /WITHOUT\s+ROWID/i.test(String((db.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get(table) as { sql?: string } | undefined)?.sql ?? ''));
  const indexes = (db.prepare(`PRAGMA index_list("${table}")`).all() as { name: string; origin: string }[]).filter((i) => !(withoutRowid && i.origin === 'pk')).map((i) => i.name);
  if (/^\s*UPDATE/i.test(query)) {
    const set = /\bSET\s+([\s\S]+?)(?:\bWHERE\b|$)/i.exec(query)?.[1] ?? '';
    const columns = new Set([...set.matchAll(/(\w+)\s*=/g)].map((m) => m[1].toLowerCase()));
    const touched = indexes.filter((name) => (db.prepare(`PRAGMA index_info("${name}")`).all() as { name: string }[]).some((c) => columns.has(c.name.toLowerCase())));
    return changes * (1 + touched.length);
  }
  return changes * (1 + indexes.length);
}

/** A Durable Object's SQLite storage on node:sqlite: sql.exec, transactionSync and deleteAll. */
export class FakeStorage {
  /**
   * Where a test listens (HOR-8536): each statement this storage runs, with the rows it writes as Cloudflare bills them
   * (`rowsWritten`), and each setAlarm (one row written, Cloudflare's pricing), as the query `setAlarm`. `steps` is
   * SQLite's own count of the steps the statement took (HOR-9265: `vmStep`, every row a table, an index or a json_each
   * gave it), what grows with the rows it reads; NaN where node:sqlite has no `stat` (before Node 24).
   */
  static listen: ((storage: FakeStorage, query: string, bindings: unknown[], written: number, steps: number) => void) | null = null;
  /** Whether a test's read of an account object's storage first writes what it holds in memory (`heldObject`). */
  static readsHeld = true;
  db = new DatabaseSync(':memory:');
  readonly sql = {
    exec: (query: string, ...given: unknown[]) => {
      // A value left out is NULL, as Node 26's SQLite binds it; Node 22's refuses it.
      const bindings = given.map((value) => value ?? null);
      if (bindings.reduce((sum: number, value) => sum + bytesBound(value), 0) > DO_VALUE_MOST) throw new Error('string, blob or row too big: SQLITE_TOOBIG');
      const listen = FakeStorage.listen;
      const schemaBefore = listen ? Number((this.db.prepare('SELECT COUNT(*) AS n FROM sqlite_master').get() as { n: number }).n) : 0;
      const totalBefore = listen ? this.totalChanges() : 0;
      const statement = this.db.prepare(query);
      const rows = statement.columns().length ? (statement.all(...(bindings as SQLInputValue[])) as Row[]).map((row) => ({ ...row })) : [];
      const changes = statement.columns().length ? 0 : Number(statement.run(...(bindings as SQLInputValue[])).changes);
      if (listen) {
        // The rows its triggers wrote (HOR-9265: run_log's), each one row as workerd counts them: node:sqlite's `changes`
        // leaves them out, its total counts them.
        const triggered = Math.max(0, this.totalChanges() - totalBefore - changes);
        const stat = (statement as unknown as { stat?: (counter: string) => number }).stat;
        listen(this, query, bindings, rowsWritten(this.db, query, changes, schemaBefore) + triggered, typeof stat === 'function' ? stat.call(statement, 'vmStep') : NaN);
      }
      return {
        toArray: () => rows,
        one: () => {
          if (rows.length !== 1) throw new Error(`Expected exactly one row, got ${rows.length}`);
          return rows[0];
        },
      };
    },
  };
  /** Every row written since the database opened, its triggers' among them. */
  private totalChanges(): number {
    return Number((this.db.prepare('SELECT total_changes() AS n').get() as { n: number }).n);
  }
  /** Cloudflare's storage.transactionSync: the callback's writes kept together, all rolled back if it throws (HOR-7752). */
  private depth = 0;
  transactionSync<T>(callback: () => T): T {
    const name = `t${this.depth++}`;
    this.db.exec(`SAVEPOINT ${name}`);
    try {
      const result = callback();
      this.db.exec(`RELEASE ${name}`);
      return result;
    } catch (error) {
      this.db.exec(`ROLLBACK TO ${name}`);
      this.db.exec(`RELEASE ${name}`);
      throw error;
    } finally {
      this.depth--;
    }
  }
  async deleteAll() {
    this.db.close();
    this.db = new DatabaseSync(':memory:');
    this.alarm = null;
  }
  /** The object's alarm (HOR-7089, a run's silence): the time it's set for, fired by fireAlarms. */
  alarm: number | null = null;
  async setAlarm(at: number) {
    FakeStorage.listen?.(this, 'setAlarm', [], 1, 0);
    this.alarm = at;
  }
  async getAlarm() {
    return this.alarm;
  }
  async deleteAlarm() {
    this.alarm = null;
  }
  /** The tables this object holds now. */
  tables() {
    return (this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((row) => row.name);
  }
}

/**
 * An object and its storage as the tests reach them. Reading its storage first writes the run's batches its object holds
 * in memory (HOR-8536), as any call but a batch does, so a test reads what the server holds; `FakeStorage.readsHeld`
 * false reads storage as it stands (the held batches' own tests).
 */
function heldObject(object: AccountObject, storage: FakeStorage) {
  return {
    object,
    get storage() {
      if (FakeStorage.readsHeld) this.object.writeHeld();
      return storage;
    },
  };
}

/** The ACCOUNTS namespace: one AccountObject per name, kept as long as the fake lives. */
export function fakeAccounts(env: () => Env) {
  const objects = new Map<string, { object: AccountObject; storage: FakeStorage }>();
  /**
   * Objects made to fail (HOR-7592's tests): by name, the calls (`op`) that throw as an unreachable object does, or
   * null for every call.
   */
  const failing = new Map<string, Set<string> | null>();
  /**
   * Work run before an object's call is delivered (HOR-7592's tests), by name, with the call's `op`: a call held at the
   * door while another goes first, as two requests racing would.
   */
  const before = new Map<string, (op: string) => Promise<void> | void>();
  const namespace = {
    idFromName: (name: string) => ({ name, toString: () => name }),
    get(id: { name: string }) {
      return {
        fetch: async (input: string, init?: RequestInit) => {
          if (failing.has(id.name)) {
            const ops = failing.get(id.name);
            const op = (JSON.parse(String(init?.body ?? '{}')) as { op?: string }).op ?? '';
            if (!ops || ops.has(op)) throw new Error(`account object ${id.name} unreachable`);
          }
          const hook = before.get(id.name);
          if (hook) await hook((JSON.parse(String(init?.body ?? '{}')) as { op?: string }).op ?? '');
          let held = objects.get(id.name);
          if (!held) {
            const storage = new FakeStorage();
            const state = { storage, id } as unknown as DurableObjectState;
            held = heldObject(new AccountObject(state, env()), storage);
            objects.set(id.name, held);
          }
          return held.object.fetch(new Request(input, init));
        },
      };
    },
  };
  return { namespace: namespace as unknown as DurableObjectNamespace, objects, failing, before };
}


/** An R2 bucket in memory: put, get (its body, text, json, etag), head, delete and list by prefix. An etag is its bytes' MD5, as R2's for one put. */
export function fakeBucket(seed: Record<string, Uint8Array | string> = {}) {
  const objects = new Map<string, Uint8Array>();
  const bytesOf = async (value: unknown): Promise<Uint8Array> => {
    if (typeof value === 'string') return new TextEncoder().encode(value);
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (value && typeof (value as ReadableStream).getReader === 'function') return new Uint8Array(await new Response(value as ReadableStream).arrayBuffer());
    throw new Error('a bucket takes text, bytes or a stream');
  };
  for (const [key, value] of Object.entries(seed)) objects.set(key, typeof value === 'string' ? new TextEncoder().encode(value) : value);
  const etag = (bytes: Uint8Array) => createHash('md5').update(bytes).digest('hex');
  const bucket = {
    objects,
    async put(key: string, value: unknown) {
      objects.set(key, await bytesOf(value));
      return { key };
    },
    async get(key: string) {
      const bytes = objects.get(key);
      if (!bytes) return null;
      return {
        key,
        size: bytes.length,
        etag: etag(bytes),
        get body() {
          return new Response(bytes).body;
        },
        text: async () => new TextDecoder().decode(bytes),
        json: async () => JSON.parse(new TextDecoder().decode(bytes)),
        arrayBuffer: async () => bytes.slice().buffer,
      };
    },
    async head(key: string) {
      return objects.has(key) ? { key, size: objects.get(key)!.length, etag: etag(objects.get(key)!) } : null;
    },
    async delete(keys: string | string[]) {
      for (const key of [keys].flat()) objects.delete(key);
    },
    async list({ prefix = '' }: { prefix?: string } = {}) {
      return { objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false };
    },
  };
  return bucket as typeof bucket & R2Bucket;
}

/** A queue that keeps what's sent, for the test (or the local server) to deliver. */
export function fakeQueue<T = unknown>() {
  const sent: { body: T; delaySeconds?: number }[] = [];
  const queue = {
    sent,
    async send(body: T, options: { delaySeconds?: number } = {}) {
      sent.push({ body, ...(options.delaySeconds && { delaySeconds: options.delaySeconds }) });
    },
    /** What's waiting, taken (at most `max`, all unset): each a message the consumer acks or retries. */
    take(max?: number) {
      const taken = sent.splice(0, max ?? sent.length);
      const retried: { body: T; delaySeconds?: number }[] = [];
      const messages = taken.map((m, i) => ({
        id: String(i),
        timestamp: new Date(),
        body: m.body,
        attempts: 1,
        ack() {},
        retry(options: { delaySeconds?: number } = {}) {
          retried.push({ body: m.body, ...options });
        },
      }));
      return { batch: { messages, queue: 'replays', metadata: { metrics: { backlogCount: 0, backlogBytes: 0 } }, retryAll() {}, ackAll() {} }, retried };
    },
  };
  return queue as typeof queue & Queue<T>;
}
