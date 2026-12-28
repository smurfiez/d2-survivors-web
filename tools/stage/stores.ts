/**
 * Cloudflare's bindings on files, for the stage (HOR-7871, deploy/stage.md): D1 one SQLite file with a checkout's
 * migrations applied as wrangler applies them, each Durable Object's storage a SQLite file of its own, each R2 bucket a
 * folder, and the replays' queue with its delays on the stage's clock. online/test/bindings.ts holds the same in memory
 * for the tests; these live on disk, so one commit's Worker can stop and another's start on the same storage, as a
 * deploy swaps the code under the same data. Nothing here imports the Worker: any commit's code runs on them.
 *
 * A stage's folder:
 *   d1.sqlite                    the directory (D1), `d1_migrations` saying which migrations ran, as wrangler's table
 *   objects/<name>.sqlite        each object's storage (an account's `<id>:<mode>`, the gate's `gate`)
 *   objects/alarms.json          each object's alarm
 *   r2/<binding>/<key>           each bucket's objects, the key URI-encoded into one file name
 *   queue.json                   the messages waiting, each with when it may be delivered and its tries
 *   clock.json                   the stage's clock (ms)
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

type Row = Record<string, SQLInputValue>;

/** Writes `text` to `file`, its folder made first. */
export function writeFileMade(file: string, text: string | Uint8Array) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** Fast and unsafe on a crash, as a stage may be: the journal in memory and no fsync. */
function openFast(path: string): DatabaseSync {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = MEMORY');
  db.exec('PRAGMA synchronous = OFF');
  return db;
}

// ——— D1 ———

/** A D1 statement over node:sqlite: bind, first, all, raw, run (online/test/bindings.ts's, on a file). */
class Statement {
  private readonly db: () => DatabaseSync;
  readonly sql: string;
  readonly args: SQLInputValue[];
  constructor(db: () => DatabaseSync, sql: string, args: SQLInputValue[] = []) {
    this.db = db;
    this.sql = sql;
    this.args = args;
  }
  bind(...args: unknown[]) {
    return new Statement(this.db, this.sql, args.map((a) => (a === undefined ? null : a)) as SQLInputValue[]);
  }
  private prepared() {
    return this.db().prepare(this.sql);
  }
  async first<T>(column?: string): Promise<T | null> {
    const row = this.prepared().get(...this.args) as Row | undefined;
    if (!row) return null;
    return (column ? row[column] : { ...row }) as T;
  }
  async all<T>() {
    return { results: this.prepared().all(...this.args).map((row) => ({ ...row })) as T[], success: true, meta: {} };
  }
  async raw<T>() {
    return this.prepared().all(...this.args).map((row) => Object.values(row)) as T[];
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

/** The migrations of `dir` not yet applied to `db` (by name, wrangler's `d1_migrations`), applied in order: their names. */
export function migrate(db: DatabaseSync, dir: string): string[] {
  db.exec('CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)');
  const done = new Set((db.prepare('SELECT name FROM d1_migrations').all() as { name: string }[]).map((r) => r.name));
  const applied: string[] = [];
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    db.exec('BEGIN');
    try {
      db.exec(readFileSync(join(dir, file), 'utf8'));
      db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(file);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw new Error(`migration ${file} failed: ${(error as Error).message}`);
    }
    applied.push(file);
  }
  return applied;
}

/** D1 on a SQLite file, with `migrations`' files applied that weren't yet: the binding, its database and what it applied. */
export function fileD1(path: string, migrations: string) {
  const db = openFast(path);
  db.exec('PRAGMA foreign_keys = ON');
  const applied = migrate(db, migrations);
  const d1 = {
    prepare: (sql: string) => new Statement(() => db, sql),
    async exec(sql: string) {
      db.exec(sql);
      return { count: 1, duration: 0 };
    },
    async batch(statements: Statement[]) {
      db.exec('BEGIN');
      try {
        const results = statements.map((statement) => statement.runSync());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { d1: d1 as unknown as D1Database, db, applied };
}

// ——— Durable Objects ———

/**
 * The most bytes one statement's strings and blobs may bind (Cloudflare's 2 MB a row: SQLITE_TOOBIG there), as
 * online/test/bindings.ts DO_VALUE_MOST.
 */
export const DO_VALUE_MOST = 2_000_000;
const bytesBound = (value: unknown): number => (typeof value === 'string' ? Buffer.byteLength(value) : value instanceof Uint8Array ? value.byteLength : 8);

/**
 * The files open at once (a load of a thousand players holds two thousand objects): past `most`, the one used longest
 * ago that's not inside a transaction is closed, and opened again when it's next used.
 */
export class Handles {
  private readonly open = new Map<string, { db: DatabaseSync; busy: () => boolean }>();
  readonly most: number;
  constructor(most = 200) {
    this.most = most;
  }
  get(path: string, busy: () => boolean): DatabaseSync {
    const held = this.open.get(path);
    if (held) {
      this.open.delete(path);
      this.open.set(path, held);
      return held.db;
    }
    const db = openFast(path);
    this.open.set(path, { db, busy });
    if (this.open.size > this.most) {
      for (const [other, { db: old, busy: inUse }] of this.open) {
        if (other === path || inUse()) continue;
        old.close();
        this.open.delete(other);
        if (this.open.size <= this.most) break;
      }
    }
    return db;
  }
  close(path: string) {
    this.open.get(path)?.db.close();
    this.open.delete(path);
  }
  closeAll() {
    for (const { db } of this.open.values()) db.close();
    this.open.clear();
  }
  get size() {
    return this.open.size;
  }
}

/** A Durable Object's storage on its own SQLite file: sql.exec, transactionSync, deleteAll and its alarm. */
export class FileStorage {
  private depth = 0;
  readonly path: string;
  private readonly handles: Handles;
  private readonly alarms: Alarms;
  readonly name: string;
  constructor(path: string, handles: Handles, alarms: Alarms, name: string) {
    this.path = path;
    this.handles = handles;
    this.alarms = alarms;
    this.name = name;
  }
  /** The file, opened where it isn't. */
  get db(): DatabaseSync {
    return this.handles.get(this.path, () => this.depth > 0);
  }
  readonly sql = {
    exec: (query: string, ...bindings: unknown[]) => {
      if (bindings.reduce((sum: number, value) => sum + bytesBound(value), 0) > DO_VALUE_MOST) throw new Error('string, blob or row too big: SQLITE_TOOBIG');
      const statement = this.db.prepare(query);
      const args = bindings.map((b) => (b === undefined ? null : b)) as SQLInputValue[];
      const rows = statement.columns().length ? (statement.all(...args) as Row[]).map((row) => ({ ...row })) : [];
      if (!statement.columns().length) statement.run(...args);
      return {
        toArray: () => rows,
        one: () => {
          if (rows.length !== 1) throw new Error(`Expected exactly one row, got ${rows.length}`);
          return rows[0];
        },
        raw: () => rows.map((row) => Object.values(row))[Symbol.iterator](),
        [Symbol.iterator]: () => rows[Symbol.iterator](),
        columnNames: statement.columns().map((c) => c.name),
        rowsRead: rows.length,
        rowsWritten: 0,
      };
    },
    get databaseSize() {
      return 0;
    },
  };
  /** Cloudflare's transactionSync: the callback's writes kept together, all rolled back if it throws. */
  transactionSync<T>(callback: () => T): T {
    const name = `t${this.depth++}`;
    const db = this.db;
    db.exec(`SAVEPOINT ${name}`);
    try {
      const result = callback();
      db.exec(`RELEASE ${name}`);
      return result;
    } catch (error) {
      db.exec(`ROLLBACK TO ${name}`);
      db.exec(`RELEASE ${name}`);
      throw error;
    } finally {
      this.depth--;
    }
  }
  async deleteAll() {
    this.handles.close(this.path);
    rmSync(this.path, { force: true });
    this.alarms.set(this.name, null);
  }
  async setAlarm(at: number | Date) {
    this.alarms.set(this.name, typeof at === 'number' ? at : at.getTime());
  }
  async getAlarm() {
    return this.alarms.get(this.name);
  }
  async deleteAlarm() {
    this.alarms.set(this.name, null);
  }
  /** The tables it holds now (the export's and the import's). */
  tables(): string[] {
    return (this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name);
  }
}

/** Every object's alarm, kept in one file. */
export class Alarms {
  private readonly at = new Map<string, number>();
  private readonly file: string;
  constructor(file: string) {
    this.file = file;
    if (existsSync(file)) for (const [name, when] of Object.entries(JSON.parse(readFileSync(file, 'utf8')) as Record<string, number>)) this.at.set(name, when);
  }
  get(name: string): number | null {
    return this.at.get(name) ?? null;
  }
  set(name: string, when: number | null) {
    if (when === null) this.at.delete(name);
    else this.at.set(name, when);
  }
  /** The objects whose alarm is due by `now`, each taken off (an alarm fires once). */
  due(now: number): string[] {
    const names = [...this.at].filter(([, when]) => when <= now).map(([name]) => name);
    for (const name of names) this.at.delete(name);
    return names;
  }
  save() {
    writeFileMade(this.file, JSON.stringify(Object.fromEntries(this.at)));
  }
}

/**
 * An object's alarm fired at the stage's clock `now`, as Cloudflare's would fire at that time: its work at a given time
 * by the name the commit gives it (`alarmAt` since HOR-7592, `silenceAt` before), `alarm()` (the real clock) only for an
 * object with neither. The stage's clock runs hours past the real one: an account object's alarm on the real clock
 * finds the background's next never due, and the heavy scenario's background stalls (edacc10b2's stage, 19 Nov).
 */
export async function fireAlarm(object: { alarmAt?: (at: number) => Promise<void>; silenceAt?: (at: number) => Promise<void>; alarm?: () => Promise<void> }, now: number) {
  if (object.alarmAt) await object.alarmAt(now);
  else if (object.silenceAt) await object.silenceAt(now);
  else await object.alarm?.();
}

/** An object's file name: its name, kept to letters, digits and a few marks. */
export const objectFile = (dir: string, name: string) => join(dir, `${encodeURIComponent(name).replace(/%/g, '~')}.sqlite`);
/** The object's name a file holds, the other way round. */
export const objectName = (file: string) => decodeURIComponent(file.replace(/\.sqlite$/, '').replace(/~/g, '%'));

/**
 * A Durable Object namespace whose objects keep their storage in `dir`: `make(state)` builds the class (the checkout's
 * AccountObject or Gate). `objects` holds each live one; `restart` drops them all, as a deploy does.
 */
export function fileNamespace(dir: string, handles: Handles, alarms: Alarms, make: (state: DurableObjectState) => { fetch(request: Request): Promise<Response> }) {
  mkdirSync(dir, { recursive: true });
  const objects = new Map<string, { object: { fetch(request: Request): Promise<Response>; alarm?: () => Promise<void> }; storage: FileStorage }>();
  const held = (name: string) => {
    let one = objects.get(name);
    if (!one) {
      const storage = new FileStorage(objectFile(dir, name), handles, alarms, name);
      const state = { storage, id: { name, toString: () => name, equals: (o: { name: string }) => o.name === name } } as unknown as DurableObjectState;
      one = { object: make(state), storage };
      objects.set(name, one);
    }
    return one;
  };
  const namespace = {
    idFromName: (name: string) => ({ name, toString: () => name }),
    get(id: { name: string }) {
      return { fetch: (input: string | Request, init?: RequestInit) => held(id.name).object.fetch(input instanceof Request ? input : new Request(input, init)) };
    },
  };
  /** Every object this namespace has a file for, live or not. */
  const names = () => readdirSync(dir).filter((f) => f.endsWith('.sqlite')).map(objectName);
  return { namespace: namespace as unknown as DurableObjectNamespace, objects, held, names, restart: () => objects.clear() };
}

// ——— R2 ———

const keyFile = (dir: string, key: string) => join(dir, encodeURIComponent(key));

/** An R2 bucket in a folder: put, get, head, delete and list by prefix. An etag is its bytes' MD5, as R2's for one put. */
export function dirBucket(dir: string) {
  mkdirSync(dir, { recursive: true });
  const bytesOf = async (value: unknown): Promise<Uint8Array> => {
    if (typeof value === 'string') return new TextEncoder().encode(value);
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (value && typeof (value as ReadableStream).getReader === 'function') return new Uint8Array(await new Response(value as ReadableStream).arrayBuffer());
    if (value && typeof (value as Blob).arrayBuffer === 'function') return new Uint8Array(await (value as Blob).arrayBuffer());
    throw new Error('a bucket takes text, bytes or a stream');
  };
  const etag = (bytes: Uint8Array) => createHash('md5').update(bytes).digest('hex');
  const read = (key: string) => (existsSync(keyFile(dir, key)) ? new Uint8Array(readFileSync(keyFile(dir, key))) : null);
  const keys = () => readdirSync(dir).map((f) => decodeURIComponent(f)).sort();
  const bucket = {
    dir,
    keys,
    async put(key: string, value: unknown) {
      const bytes = await bytesOf(value);
      writeFileSync(keyFile(dir, key), bytes);
      return { key, size: bytes.length, etag: etag(bytes), httpEtag: `"${etag(bytes)}"`, uploaded: new Date() };
    },
    async get(key: string) {
      const bytes = read(key);
      if (!bytes) return null;
      return {
        key,
        size: bytes.length,
        etag: etag(bytes),
        httpEtag: `"${etag(bytes)}"`,
        uploaded: statSync(keyFile(dir, key)).mtime,
        get body() {
          return new Response(bytes).body;
        },
        text: async () => new TextDecoder().decode(bytes),
        json: async () => JSON.parse(new TextDecoder().decode(bytes)),
        arrayBuffer: async () => bytes.slice().buffer,
      };
    },
    async head(key: string) {
      const bytes = read(key);
      return bytes ? { key, size: bytes.length, etag: etag(bytes), httpEtag: `"${etag(bytes)}"`, uploaded: statSync(keyFile(dir, key)).mtime } : null;
    },
    async delete(which: string | string[]) {
      for (const key of [which].flat()) rmSync(keyFile(dir, key), { force: true });
    },
    async list({ prefix = '', limit = 1000, cursor }: { prefix?: string; limit?: number; cursor?: string } = {}) {
      const all = keys().filter((k) => k.startsWith(prefix));
      const from = cursor ? Number(cursor) : 0;
      const page = all.slice(from, from + limit);
      const truncated = from + limit < all.length;
      return { objects: page.map((key) => ({ key, size: read(key)?.length ?? 0 })), truncated, ...(truncated && { cursor: String(from + limit) }), delimitedPrefixes: [] };
    },
  };
  return bucket as typeof bucket & R2Bucket;
}

// ——— The queue ———

export interface Waiting {
  body: unknown;
  /** When it may be delivered (the stage's clock, ms). */
  at: number;
  /** Deliveries so far (Cloudflare's `attempts` is this and the one under way). */
  tries: number;
  id: number;
}

/**
 * The replays' queue: sent with a delay on the stage's clock, delivered first come first served (Cloudflare promises no
 * order, and a job never jumps it: HOR-7856's stepping aside is the code's), retried with its delay, dropped after
 * `maxRetries` deliveries retried as Cloudflare drops a message with no dead letter queue. Kept in `file` across a
 * stop, as Cloudflare's queue keeps its messages across a deploy.
 */
export function fileQueue(file: string, clock: () => number, maxRetries = 10) {
  let next = 1;
  const waiting: Waiting[] = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Waiting[]) : [];
  for (const w of waiting) next = Math.max(next, w.id + 1);
  const dropped: Waiting[] = [];
  const queue = {
    waiting,
    dropped,
    async send(body: unknown, options: { delaySeconds?: number } = {}) {
      waiting.push({ body, at: clock() + (options.delaySeconds ?? 0) * 1000, tries: 0, id: next++ });
    },
    async sendBatch(messages: { body: unknown; delaySeconds?: number }[]) {
      for (const m of messages) await queue.send(m.body, m);
    },
    /** Those due now, at most `most`, taken off: each a message the consumer acks or retries, and what it retried. */
    take(most: number) {
      const now = clock();
      const due = waiting.filter((w) => w.at <= now).slice(0, most);
      for (const w of due) waiting.splice(waiting.indexOf(w), 1);
      const messages = due.map((w) => {
        const message = {
          id: String(w.id),
          timestamp: new Date(now),
          body: w.body,
          attempts: w.tries + 1,
          settled: false,
          ack() {
            message.settled = true;
          },
          retry(options: { delaySeconds?: number } = {}) {
            message.settled = true;
            if (w.tries + 1 > maxRetries) dropped.push(w);
            else waiting.push({ ...w, tries: w.tries + 1, at: clock() + (options.delaySeconds ?? 0) * 1000 });
          },
        };
        return message;
      });
      const batch = {
        messages,
        queue: 'replays',
        metadata: { metrics: { backlogCount: waiting.length, backlogBytes: 0 } },
        retryAll(options: { delaySeconds?: number } = {}) {
          for (const m of messages) if (!m.settled) m.retry(options);
        },
        ackAll() {
          for (const m of messages) m.ack();
        },
      };
      return batch;
    },
    /** A batch the consumer threw on: every message not acked is retried, as Cloudflare does. */
    failed(batch: { messages: { settled: boolean; retry(o?: { delaySeconds?: number }): void }[] }) {
      for (const m of batch.messages) if (!m.settled) m.retry();
    },
    /** When the next waiting message comes due, or null with none. */
    nextDue: () => (waiting.length ? Math.min(...waiting.map((w) => w.at)) : null),
    save() {
      writeFileMade(file, JSON.stringify(waiting));
    },
  };
  return queue;
}

// ——— The clock ———

/** The stage's clock, kept in `file`: it only goes forward. */
export function fileClock(file: string, start = Date.now()) {
  let at = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { at: number }).at : start;
  return {
    now: () => at,
    /** Moved forward to `to`; never back. */
    to(when: number) {
      if (Number.isFinite(when) && when > at) at = Math.floor(when);
      return at;
    },
    save() {
      writeFileMade(file, JSON.stringify({ at }));
    },
  };
}
