// A save past what one row of a Durable Object's storage holds (HOR-7752, the night's review: a full Uniques tab,
// full stashes and seven heroes reach 1.5 to 2 MB of JSON, against Cloudflare's 2 MB a value): stored in pieces, read
// whole, and played through the camp's actions and a run's ticket, batches and end. A save that fits one row is kept
// in one as before, so an older Worker still reads it. Through the Worker's handler on fakes.ts, whose storage refuses a
// value past 2 MB as Cloudflare's does.
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PIECE_CHARS, PIECES_MARK, readText, storeText, VALUE_MOST } from '../src/pieces.ts';
import { saveHash } from '../src/saveHash.ts';
import { rules } from '../src/rules.ts';
import { DO_VALUE_MOST, fakeBucket, fakeTables, FakeStorage, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => { save: Save; version: number } };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => Record<string, any> };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): { sum: () => number; turn(i: unknown): void; stop(k: null): void; send(): Promise<void>; finish(end: string): Promise<void> };
    ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
};
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

const CLS = 'sorceress';
const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const DAY = 24 * 3600_000;

/** An item as a well-rolled unique's JSON is (about 800 bytes), with its own id. */
const item = (n: number) => ({
  id: `u${String(n).padStart(15, '0')}`,
  base: 'Ring',
  type: 'ring',
  rarity: 'unique',
  name: 'Stone of Jordan',
  level: 29,
  mods: Array.from({ length: 8 }, (_, k) => ({ stat: `stat${k}`, value: k * 7 + n % 13, min: 1, max: 99, key: `key${k}`, roll: 0.5 })),
  quality: 'normal',
  at: { x: n % 10, y: Math.floor(n / 10) % 12 },
});

/**
 * The owner of the piece a statement writes, or null for any other statement: a piece added, or one changed in place
 * (HOR-8536: only the pieces that changed are written).
 */
const pieceOf = (query: string, bindings: unknown[]) => (query.startsWith('INSERT INTO pieces') ? bindings[0] : query.startsWith('UPDATE pieces') ? bindings[1] : null);

async function setUp() {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const server = testServer({ TABLES: fakeTables(['abc123']), RUNS: runs, REPLAY_SAMPLE: 'none', ADMIN_KEY });
  const { body } = await signIn(server, 'big@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}`, 'x-d2s-build': 'dev' };
  const call = async (method: string, path: string, sent?: unknown) => {
    const answer = await server.call(method, path, { headers: auth, ...(sent !== undefined && { body: sent }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const loaded = await call('GET', '/v1/save/softcore');
  const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
  return { server, call, loaded, object, auth, runs, id: body.account.id as string };
}

describe('a save past one row of storage (HOR-7752)', () => {
  it('is kept in pieces, read whole, and played: actions, a run ticket, batches and its end', async () => {
    const t = await setUp();
    // Her stash and Uniques tab grown past 2 MB, as the camp would leave them (put in as the save the object holds).
    const big = t.loaded.body.save as Record<string, any>;
    big.uniques = Array.from({ length: 3200 }, (_, n) => ({ ...item(n), at: undefined }));
    const json = JSON.stringify(big);
    expect(Buffer.byteLength(json)).toBeGreaterThan(DO_VALUE_MOST);
    // As a save grown by the camp's actions would be written: through the object's own write.
    const write = (t.object.object as unknown as { write(save: unknown, version: number, now: number): void }).write.bind(t.object.object);
    write(big, t.loaded.body.version + 1, t.server.now);
    // Read whole.
    const read = await t.call('GET', '/v1/save/softcore');
    expect(read.status).toBe(200);
    expect(read.body.save.uniques).toHaveLength(3200);
    expect(read.body.hash).toBe(await saveHash(big));
    // A camp action on it.
    const acted = await t.call('POST', '/v1/save/softcore/actions', { base: read.body.version, actions: [{ kind: 'lootFilter', filter: { magic: 'sell' } }] });
    expect(acted.status).toBe(200);
    expect(acted.body.refused).toBeUndefined();
    // A run: its ticket (the save it starts from kept for its replay), a batch, its end.
    const now = await t.call('GET', '/v1/save/softcore');
    const ticket = await t.call('POST', '/v1/run/softcore/start', { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version: now.body.version, hash: now.body.hash });
    expect(ticket.status).toBe(200);
    const ended = await t.call('POST', '/v1/run/softcore/end', { run: ticket.body.run });
    expect(ended.status).toBe(200);
    expect((await t.call('GET', '/v1/save/softcore')).body.save.uniques).toHaveLength(3200);
  });

  it("plays a run on it through the game's own client: a batch that grows it is taken, its end kept, its start save archived whole", async () => {
    const t = await setUp();
    const big = t.loaded.body.save as Save;
    big.uniques = Array.from({ length: 3000 }, (_, n) => ({ ...item(n), at: undefined }));
    (t.object.object as unknown as { write(save: unknown, version: number, now: number): void }).write(big, t.loaded.body.version + 1, t.server.now);
    const client = new OnlineClient({
      async call(method: string, path: string, sent?: unknown) {
        const answer = await t.server.call(method, path, { headers: t.auth, ...(sent !== undefined && { body: sent }) });
        return { status: answer.status, body: (await answer.json()) as Record<string, any> };
      },
    });
    const loaded = await client.load('softcore');
    const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    const ticket = await OnlineRun.ticket(client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    expect(ticket.refused).toBeUndefined();
    const ended = vi.fn();
    const run = new OnlineRun(ticket, client, sync, { ended, trouble: vi.fn() }, () => t.server.now);
    run.sum = () => 0x1234;
    run.stop(null);
    for (let i = 0; i < 30 * 30; i++) run.turn({ move: { x: 0, y: 0 } });
    t.server.advance(30_000);
    const save = sync.save;
    save.heroes ??= {};
    save.heroes[CLS] ??= { run: { version: 1, cls: CLS, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } } };
    save.gold += 100;
    save.inventoryByClass[CLS] = [{ id: 'found00000000001', base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [] }];
    await run.send();
    await run.finish('quit');
    expect(ended).toHaveBeenCalledWith(expect.objectContaining({ reason: 'quit' }));
    const db = t.object.storage.db;
    expect(db.prepare('SELECT state, reason, why FROM runs').get()).toMatchObject({ state: 'ended', reason: 'quit', why: null });
    expect((db.prepare('SELECT data FROM save').get() as { data: string }).data.startsWith(PIECES_MARK)).toBe(true);
    // Gzipped as it's put (HOR-9552).
    const archived = JSON.parse(gunzipSync([...t.runs.objects.entries()].find(([k]) => k.startsWith('runs/') && k.endsWith('.json') && !k.includes('/backups/'))![1]).toString());
    expect(JSON.parse(archived.start).uniques).toHaveLength(3000);
    // Its start save's pieces left the object with the archive.
    expect(db.prepare("SELECT COUNT(*) AS n FROM pieces WHERE owner LIKE 'start:%'").get()).toEqual({ n: 0 });
  });
  it('writes only the pieces that changed (HOR-8536): none for the same save, the one changed in place, those past a shrink dropped', async () => {
    const t = await setUp();
    const write = (t.object.object as unknown as { write(save: unknown, version: number, now: number): void }).write.bind(t.object.object);
    const save = t.loaded.body.save as Save;
    save.uniques = Array.from({ length: 3200 }, (_, n) => ({ ...item(n), at: undefined }));
    write(save, t.loaded.body.version + 1, t.server.now);
    const db = t.object.storage.db;
    const pieces = () => db.prepare("SELECT n, data FROM pieces WHERE owner = 'save' ORDER BY n").all() as { n: number; data: string }[];
    const first = pieces();
    expect(first.length).toBeGreaterThan(2);
    const writes: string[] = [];
    const exec = t.object.storage.sql.exec;
    t.object.storage.sql.exec = (query: string, ...bindings: unknown[]) => {
      if (pieceOf(query, bindings) !== null || query.startsWith('DELETE FROM pieces')) writes.push(`${query.split(' ')[0]} ${String(query.startsWith('UPDATE') ? bindings[2] : (bindings[1] ?? ''))}`);
      return exec(query, ...bindings);
    };
    try {
      write(save, t.loaded.body.version + 2, t.server.now);
      expect(writes).toEqual([]);
      // The last unique's roll changed, at the save's end: its last piece alone.
      save.uniques[3199].level = 30;
      write(save, t.loaded.body.version + 3, t.server.now);
      expect(writes).toEqual([`UPDATE ${first.length - 1}`]);
      writes.length = 0;
      save.uniques = save.uniques.slice(0, 1200);
      write(save, t.loaded.body.version + 4, t.server.now);
      expect(writes.at(-1)).toMatch(/^DELETE/);
    } finally {
      t.object.storage.sql.exec = exec;
    }
    expect(pieces().length).toBeLessThan(first.length);
    const read = await t.call('GET', '/v1/save/softcore');
    expect(read.status).toBe(200);
    expect(read.body.hash).toBe(await saveHash(save));
  });
  it('is written all or nothing: a piece refused partway leaves the save before it whole', async () => {
    const t = await setUp();
    const write = (t.object.object as unknown as { write(save: unknown, version: number, now: number): void }).write.bind(t.object.object);
    const before = t.loaded.body.save as Save;
    before.uniques = Array.from({ length: 3200 }, (_, n) => ({ ...item(n), at: undefined }));
    write(before, t.loaded.body.version + 1, t.server.now);
    // The next write's second piece refused, as a full storage would refuse it.
    const exec = t.object.storage.sql.exec;
    let pieces = 0;
    t.object.storage.sql.exec = (query: string, ...bindings: unknown[]) => {
      if (pieceOf(query, bindings) !== null && ++pieces === 2) throw new Error('SQLITE_FULL: database or disk is full');
      return exec(query, ...bindings);
    };
    const after = { ...before, uniques: before.uniques.slice(0, 3100), gold: 1 };
    expect(() => write(after, t.loaded.body.version + 2, t.server.now)).toThrow('SQLITE_FULL');
    t.object.storage.sql.exec = exec;
    const read = await t.call('GET', '/v1/save/softcore');
    expect(read.status).toBe(200);
    expect(read.body.version).toBe(t.loaded.body.version + 1);
    expect(read.body.hash).toBe(await saveHash(before));
  });
  it("starts a run all or nothing: a start save's piece refused partway leaves no run and no pieces, and the next ticket starts", async () => {
    const t = await setUp();
    const big = t.loaded.body.save as Save;
    big.uniques = Array.from({ length: 3200 }, (_, n) => ({ ...item(n), at: undefined }));
    (t.object.object as unknown as { write(save: unknown, version: number, now: number): void }).write(big, t.loaded.body.version + 1, t.server.now);
    const now = await t.call('GET', '/v1/save/softcore');
    const ask = { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version: now.body.version, hash: now.body.hash };
    const exec = t.object.storage.sql.exec;
    let pieces = 0;
    t.object.storage.sql.exec = (query: string, ...bindings: unknown[]) => {
      if (pieceOf(query, bindings) !== null && pieceOf(query, bindings) !== 'save' && ++pieces === 2) throw new Error('SQLITE_FULL: database or disk is full');
      return exec(query, ...bindings);
    };
    expect((await t.call('POST', '/v1/run/softcore/start', ask)).status).toBe(500);
    t.object.storage.sql.exec = exec;
    const db = t.object.storage.db;
    expect(db.prepare('SELECT COUNT(*) AS n FROM runs').get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM pieces WHERE owner LIKE 'start:%'").get()).toEqual({ n: 0 });
    const ticket = await t.call('POST', '/v1/run/softcore/start', ask);
    expect(ticket.status).toBe(200);
  });

  it('is backed up whole, and put back whole by restore-save', async () => {
    const t = await setUp();
    const write = (t.object.object as unknown as { write(save: unknown, version: number, now: number): void }).write.bind(t.object.object);
    const big = t.loaded.body.save as Save;
    big.uniques = Array.from({ length: 3200 }, (_, n) => ({ ...item(n), at: undefined }));
    write(big, t.loaded.body.version + 1, t.server.now);
    // The next day's first call backs it up: the backup holds the save whole, not its column's marker.
    t.server.advance(DAY);
    expect((await t.call('GET', '/v1/save/softcore')).status).toBe(200);
    const from = new Date(t.server.now).toISOString().slice(0, 10);
    const key = [...t.runs.objects.keys()].find((k) => k.includes('/backups/'))!;
    const backup = JSON.parse(new TextDecoder().decode(t.runs.objects.get(key)!));
    expect(backup.save.uniques).toHaveLength(3200);
    expect(await saveHash(backup.save)).toBe(await saveHash(big));
    // The save shrunk (one value again), then the backup put back: in pieces again, read whole.
    write({ ...big, uniques: [] }, t.loaded.body.version + 2, t.server.now);
    expect((t.object.storage.db.prepare('SELECT data FROM save').get() as { data: string }).data.startsWith(PIECES_MARK)).toBe(false);
    const admin = await t.server.call('POST', '/v1/admin/account/restore-save', {
      headers: { authorization: `Bearer ${ADMIN_KEY}` },
      body: { actor: 'test', reason: 'the test', account: t.id, mode: 'softcore', from, apply: true },
    });
    expect(admin.status).toBe(200);
    expect(await admin.json()).toMatchObject({ applied: true, items: { now: 0, backup: 3200 } });
    expect((t.object.storage.db.prepare('SELECT data FROM save').get() as { data: string }).data.startsWith(PIECES_MARK)).toBe(true);
    const read = await t.call('GET', '/v1/save/softcore');
    expect(read.status).toBe(200);
    expect(read.body.save.uniques).toEqual(big.uniques);
  });
});

describe('a save in pieces at an older version (HOR-7765, the online migration)', () => {
  /** Her save grown past one value, put in at the version before this build's, as a deploy that raised it finds it. */
  async function older() {
    const t = await setUp();
    const save = t.loaded.body.save as Save;
    // A later build's field (the migration keeps what it doesn't know, saveShapes.test.ts) as the bulk.
    save.later = Array.from({ length: 3200 }, (_, n) => item(n));
    save.version = rules().version - 1;
    (t.object.object as unknown as { write(save: unknown, version: number, now: number): void }).write(save, t.loaded.body.version + 1, t.server.now);
    const db = t.object.storage.db;
    expect((db.prepare('SELECT data FROM save').get() as { data: string }).data.startsWith(PIECES_MARK)).toBe(true);
    const kept = () =>
      (t.object.storage.tables().includes('save_before') ? (db.prepare('SELECT from_version AS "from", data FROM save_before').all() as { from: number; data: string }[]) : []).map((row) => ({
        from: row.from,
        save: JSON.parse(readText(t.object.storage.sql as unknown as SqlStorage, `before:${row.from}`, row.data)) as Save,
      }));
    return { ...t, save, kept };
  }

  it('is brought up as it loads, the save before it kept whole', async () => {
    const t = await older();
    const read = await t.call('GET', '/v1/save/softcore');
    expect(read.status).toBe(200);
    expect(read.body.save.version).toBe(rules().version);
    expect(read.body.save.later).toEqual(t.save.later);
    expect((t.object.storage.db.prepare('SELECT data FROM save').get() as { data: string }).data.startsWith(PIECES_MARK)).toBe(true);
    const kept = t.kept();
    expect(kept.map((k) => k.from)).toEqual([rules().version - 1]);
    expect(await saveHash(kept[0].save)).toBe(await saveHash(t.save));
  });

  it('that fails partway through its writes leaves the save as it was, readable, and nothing kept', async () => {
    const t = await older();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exec = t.object.storage.sql.exec;
    let pieces = 0;
    t.object.storage.sql.exec = (query: string, ...bindings: unknown[]) => {
      if (pieceOf(query, bindings) === 'save' && ++pieces === 2) throw new Error('SQLITE_FULL: database or disk is full');
      return exec(query, ...bindings);
    };
    try {
      const read = await t.call('GET', '/v1/save/softcore');
      expect(read.status).toBe(200);
      expect(read.body.save.version).toBe(rules().version - 1);
      expect(await saveHash(read.body.save)).toBe(await saveHash(t.save));
      expect(t.kept()).toEqual([]);
      expect(errors.mock.calls.some(([line]) => String(line).startsWith('[migrate]'))).toBe(true);
    } finally {
      t.object.storage.sql.exec = exec;
      errors.mockRestore();
    }
  });
});

describe('pieces (HOR-7752)', () => {
  it('keeps a text that fits one value as it is, for a Worker from before pieces; a bigger one in pieces, read back whole', () => {
    const storage = new FakeStorage();
    const small = 'x'.repeat(1000);
    expect(storeText(storage.sql as unknown as SqlStorage, 'save', small)).toBe(small);
    const large = '{"a":"' + 'é'.repeat(VALUE_MOST) + '"}';
    const kept = storeText(storage.sql as unknown as SqlStorage, 'save', large);
    expect(kept.startsWith(PIECES_MARK)).toBe(true);
    expect(readText(storage.sql as unknown as SqlStorage, 'save', kept)).toBe(large);
    // Back under: one value again, the pieces dropped.
    expect(storeText(storage.sql as unknown as SqlStorage, 'save', small)).toBe(small);
    expect(storage.db.prepare('SELECT COUNT(*) AS n FROM pieces').get()).toEqual({ n: 0 });
  });

  it("the tests' storage refuses a row past 2 MB, not just one value past it, as Cloudflare's does", () => {
    const storage = new FakeStorage();
    storage.sql.exec('CREATE TABLE t (a TEXT, b TEXT)');
    expect(() => storage.sql.exec('INSERT INTO t VALUES (?, ?)', 'x'.repeat(1_100_000), 'y'.repeat(1_000_000))).toThrow('SQLITE_TOOBIG');
    expect(() => storage.sql.exec('INSERT INTO t VALUES (?, ?)', 'x'.repeat(VALUE_MOST), 'y'.repeat(1_000))).not.toThrow();
  });

  it("never parts a character's two halves across pieces", () => {
    const storage = new FakeStorage();
    // A four-byte character (two UTF-16 halves) straddling where a piece would end.
    const text = 'a'.repeat(PIECE_CHARS - 1) + '😀'.repeat(400_000);
    const kept = storeText(storage.sql as unknown as SqlStorage, 'save', text);
    expect(kept.startsWith(PIECES_MARK)).toBe(true);
    const parts = storage.db.prepare('SELECT data FROM pieces ORDER BY n').all() as { data: string }[];
    for (const p of parts) expect(/^[\uDC00-\uDFFF]/.test(p.data)).toBe(false);
    expect(readText(storage.sql as unknown as SqlStorage, 'save', kept)).toBe(text);
  });
});
