// The stage's own parts (HOR-7871, deploy/stage.md): Cloudflare's bindings on files kept across a server's stop, a
// commit's wrangler.toml read as wrangler reads it, and a fixture put into a storage giving back what it took.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';

// The stage's modules by a name the type-check doesn't follow (tests/pageDataHash.test.ts's way): they're Node's and
// Cloudflare's, typed by their own, not this project's DOM check.
type Loose = Record<string, any>;
const { Alarms, dirBucket, fileClock, fileD1, fileNamespace, fileQueue, FileStorage, Handles } = (await import('../tools/stage/stores.ts' as string)) as Loose;
const { readToml, settingsOf } = (await import('../tools/stage/wrangler.ts' as string)) as Loose;
const { accountsIn, fixtureFromState, importFixture } = (await import('../tools/stage/fixtures.ts' as string)) as Loose;
const { standInBuild } = (await import('../tools/stage/run.ts' as string)) as Loose;
const { liveLikeD2 } = (await import('../tools/stage/cases.ts' as string)) as Loose;

const root = join(import.meta.dirname, '..');
const migrations = join(root, 'online/migrations');
const made: string[] = [];
const dir = () => {
  const d = mkdtempSync(join(tmpdir(), 'd2s-stage-test-'));
  made.push(d);
  return d;
};
afterEach(() => {
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("the stage's bindings on files", () => {
  it("applies a checkout's D1 migrations once, as wrangler does, and keeps the rows across a reopen", async () => {
    const d = dir();
    const first = fileD1(join(d, 'd1.sqlite'), migrations);
    expect(first.applied.length).toBeGreaterThan(10);
    await first.d1.prepare("INSERT INTO settings (key, value, at) VALUES ('stage', 'kept', 1)").run();
    first.db.close();
    const again = fileD1(join(d, 'd1.sqlite'), migrations);
    expect(again.applied).toEqual([]);
    expect(await again.d1.prepare("SELECT value FROM settings WHERE key = 'stage'").first('value')).toBe('kept');
    again.db.close();
  });

  it("keeps an object's storage in its file, past the handles' limit and a restart, and rolls a failed transaction back", () => {
    const d = dir();
    const handles = new Handles(1);
    const alarms = new Alarms(join(d, 'alarms.json'));
    const a = new FileStorage(join(d, 'a.sqlite'), handles, alarms, 'a');
    const b = new FileStorage(join(d, 'b.sqlite'), handles, alarms, 'b');
    a.sql.exec('CREATE TABLE t (n INTEGER)');
    a.sql.exec('INSERT INTO t VALUES (?)', 1);
    // b's file opened closes a's (one handle at most); a's rows are read again from its file.
    b.sql.exec('CREATE TABLE t (n INTEGER)');
    expect(handles.size).toBe(1);
    expect(a.sql.exec('SELECT n FROM t').toArray()).toEqual([{ n: 1 }]);
    expect(() =>
      a.transactionSync(() => {
        a.sql.exec('INSERT INTO t VALUES (?)', 2);
        throw new Error('no');
      }),
    ).toThrow('no');
    expect(a.sql.exec('SELECT COUNT(*) AS c FROM t').one()).toEqual({ c: 1 });
    handles.closeAll();
    const reopened = new FileStorage(join(d, 'a.sqlite'), new Handles(), alarms, 'a');
    expect(reopened.sql.exec('SELECT n FROM t').toArray()).toEqual([{ n: 1 }]);
    expect(() => reopened.sql.exec('INSERT INTO t VALUES (?)', 'x'.repeat(2_000_001))).toThrow(/TOOBIG/);
  });

  it("keeps each object's alarm in one file, fired once when due", async () => {
    const d = dir();
    const alarms = new Alarms(join(d, 'objects', 'alarms.json'));
    const ns = fileNamespace(join(d, 'objects'), new Handles(), alarms, (state: { id: { name: string } }) => ({ fetch: async () => new Response(String(state.id.name)) }));
    const answer = await ns.namespace.get(ns.namespace.idFromName('acct:softcore')).fetch('https://x/');
    expect(await answer.text()).toBe('acct:softcore');
    await ns.held('acct:softcore').storage.setAlarm(1000);
    alarms.save();
    const read = new Alarms(join(d, 'objects', 'alarms.json'));
    expect(read.due(999)).toEqual([]);
    expect(read.due(1000)).toEqual(['acct:softcore']);
    expect(read.due(2000)).toEqual([]);
  });

  it('keeps an R2 bucket in a folder: put, get with its etag, head, list by prefix in pages, delete', async () => {
    const bucket = dirBucket(join(dir(), 'RUNS'));
    await bucket.put('runs/a1/softcore/r1.json', '{"x":1}');
    await bucket.put('builds/dev.sim.gz', new Uint8Array([1, 2, 3]));
    expect(await (await bucket.get('runs/a1/softcore/r1.json'))!.json()).toEqual({ x: 1 });
    expect((await bucket.head('builds/dev.sim.gz'))!.etag).toBe('5289df737df57326fcdd22597afb1fac');
    expect((await bucket.list({ prefix: 'runs/a1/' })).objects.map((o: { key: string }) => o.key)).toEqual(['runs/a1/softcore/r1.json']);
    const paged = await bucket.list({ limit: 1 });
    expect(paged.truncated).toBe(true);
    expect((await bucket.list({ limit: 1, cursor: paged.cursor })).objects).toHaveLength(1);
    await bucket.delete(['builds/dev.sim.gz']);
    expect(await bucket.head('builds/dev.sim.gz')).toBeNull();
  });

  it("delivers the queue's messages when due on the stage's clock, retries with their delay, drops past the tries, and keeps the rest across a stop", async () => {
    const d = dir();
    let now = 1000;
    const queue = fileQueue(join(d, 'queue.json'), () => now, 1);
    await queue.send({ job: 'a' });
    await queue.send({ job: 'b' }, { delaySeconds: 60 });
    const first = queue.take(10);
    expect(first.messages.map((m: Loose) => m.body)).toEqual([{ job: 'a' }]);
    first.messages[0].retry({ delaySeconds: 30 });
    expect(queue.take(10).messages).toEqual([]);
    now += 30_000;
    const again = queue.take(10);
    expect(again.messages.map((m: Loose) => [m.body, m.attempts])).toEqual([[{ job: 'a' }, 2]]);
    again.messages[0].retry();
    expect(queue.dropped).toHaveLength(1);
    queue.save();
    const kept = fileQueue(join(d, 'queue.json'), () => now + 60_000);
    expect(kept.take(10).messages.map((m: Loose) => m.body)).toEqual([{ job: 'b' }]);
  });

  it('keeps the clock, only ever forward', () => {
    const d = dir();
    const clock = fileClock(join(d, 'clock.json'), 5000);
    clock.to(4000);
    expect(clock.now()).toBe(5000);
    clock.to(9000);
    clock.save();
    expect(fileClock(join(d, 'clock.json')).now()).toBe(9000);
  });
});

describe("a commit's wrangler.toml, as the stage's server reads it", () => {
  it("reads staging's vars, bindings, queue consumer and crons from the repo's own", () => {
    const s = settingsOf(readFileSync(join(root, 'online/wrangler.toml'), 'utf8'), 'staging');
    expect(s.vars.ENVIRONMENT).toBe('staging');
    expect(s.vars.INVITES).toBe('on');
    expect(s.d1).toEqual(['DB']);
    expect(s.objects.map((o: { name: string }) => o.name).sort()).toEqual(['ACCOUNTS', 'GATE', 'REPLAYER']);
    expect(s.buckets.sort()).toEqual(['RUNS', 'TABLES']);
    expect(s.producers).toEqual(['REPLAYS']);
    expect(s.consumer).toEqual({ maxBatchSize: 1, maxConcurrency: 6, maxRetries: 10 });
    expect(s.email).toEqual(['EMAIL']);
    expect(s.crons).toContain('17 * * * *');
    // The top level is wrangler dev's (live's settings are the box's, online/selfhost.wrangler.toml).
    expect(settingsOf(readFileSync(join(root, 'online/wrangler.toml'), 'utf8'), null).vars.ENVIRONMENT).toBe('dev');
  });

  it('reads arrays, inline tables, dotted keys and comments', () => {
    const t = readToml('a = 1 # one\n[x]\ny.z = "w"\nlist = [\n  "p", # first\n  "q",\n]\n[[arr]]\nk = { m = true, n = 2 }\n[[arr]]\nk = false\n');
    expect(t).toEqual({ a: 1, x: { y: { z: 'w' }, list: ['p', 'q'] }, arr: [{ k: { m: true, n: 2 } }, { k: false }] });
  });
});

describe("a stage's fixtures", () => {
  it('puts an account read out of one storage into another as it was: its object tables with their rowids, its D1 rows, its run logs', async () => {
    const from = dir();
    const { d1, db } = fileD1(join(from, 'd1.sqlite'), migrations);
    await d1.prepare("INSERT INTO accounts (id, address, name, created) VALUES ('aTester000001', 'hash-of-an-email', 'Tester', 1)").run();
    await d1.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES ('rAAAAAAAAAAAAAAAA', 'aTester000001', 'p1', 'softcore', 1, 'sorceress', 50, 1, 600, 2, 'proven', 0, '{}', '{}')").run();
    db.close();
    const ns = fileNamespace(join(from, 'objects'), new Handles(), new Alarms(join(from, 'objects', 'alarms.json')), () => ({ fetch: async () => new Response('') }));
    const storage = ns.held('aTester000001:softcore').storage;
    storage.sql.exec('CREATE TABLE runs (id TEXT PRIMARY KEY, proof TEXT, raw BLOB)');
    storage.sql.exec("INSERT INTO runs (rowid, id, proof, raw) VALUES (7, 'rAAAAAAAAAAAAAAAA', 'proven', ?)", new Uint8Array([9, 8]));
    await dirBucket(join(from, 'r2', 'RUNS')).put('runs/aTester000001/softcore/rAAAAAAAAAAAAAAAA.json', 'log');
    expect(accountsIn(from)).toEqual(['aTester000001']);
    const fixture = fixtureFromState(from, 'aTester000001');
    expect(fixture.d1.accounts[0].address).toBeNull();
    expect(fixture.d1.sessions).toBeUndefined();
    const to = dir();
    expect(importFixture(to, fixture, migrations)).toEqual([]);
    const back = new DatabaseSync(join(to, 'objects', 'aTester000001~3Asoftcore.sqlite'), { readOnly: true });
    expect(back.prepare('SELECT rowid AS r, id, proof, raw FROM runs').all()).toEqual([{ r: 7, id: 'rAAAAAAAAAAAAAAAA', proof: 'proven', raw: new Uint8Array([9, 8]) }]);
    back.close();
    const directory = new DatabaseSync(join(to, 'd1.sqlite'), { readOnly: true });
    expect(directory.prepare('SELECT id, name, address FROM accounts').all()).toEqual([{ id: 'aTester000001', name: 'Tester', address: null }]);
    expect(directory.prepare('SELECT proof FROM board_runs').all()).toEqual([{ proof: 'proven' }]);
    directory.close();
    expect(await (await dirBucket(join(to, 'r2', 'RUNS')).get('runs/aTester000001/softcore/rAAAAAAAAAAAAAAAA.json'))!.text()).toBe('log');
    expect(fixtureFromState(to, 'aTester000001').rows).toEqual(fixture.rows);
  });
});

describe("the heavy player's stand-in simulation", () => {
  it("answers each job as its plan says: proven on every act asked, or erred for a dead build's run", () => {
    const d = dir();
    const bundle = standInBuild();
    expect(bundle.kind).toBe('build');
    writeFileSync(join(d, 'worker.ts'), Buffer.from(bundle.files['tools/replay/worker.ts'], 'base64'));
    writeFileSync(join(d, 'plan.json'), JSON.stringify({ delayMs: 1, deadCommits: ['dead000'] }));
    const job = (run: string, commit: string) => JSON.stringify({ job: { id: `a:softcore:${run}:2`, run, upTo: 2, acts: [{ n: 1, header: { build: `dev ·${commit}` } }] }, publicDir: d });
    const out = execFileSync(process.execPath, [join(d, 'worker.ts')], { input: `${job('rLIVE', 'abc1234')}\n${job('rDEAD', 'dead0001')}\n`, env: { ...process.env, D2S_STAGE_PLAN: join(d, 'plan.json') }, encoding: 'utf8' });
    const lines = out.trim().split('\n').map((l: string) => JSON.parse(l));
    expect(lines[0]).toEqual({ ready: true, build: 'dev' });
    expect(lines[1].verdict).toMatchObject({ id: 'a:softcore:rLIVE:2', parted: null, agreed: [1, 2] });
    expect(lines[2].verdict.error).toMatch(/dead/);
    expect(lines[2].verdict.agreed).toEqual([]);
  });
});

// vite.config.ts d2Files' walk, as it reads a public/d2: a Dirent that isn't a folder is read as a file. A symlink's
// Dirent says isDirectory() false, so a linked folder there is read as a file and the build stops (EISDIR, HOR-7872).
const walkLikeTheBuild = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) return walkLikeTheBuild(file).map((f) => `${entry.name}/${f}`);
    readFileSync(file);
    return [entry.name];
  });

describe('an extraction as live\'s d2/ was (liveLikeD2)', () => {
  const extractionIn = (d: string) => {
    const d2 = join(d, 'd2');
    mkdirSync(join(d2, 'sprites/monsters'), { recursive: true });
    writeFileSync(join(d2, 'sprites/monsters/zombie.png'), 'png');
    writeFileSync(join(d2, 'ui.json'), '{}');
    const runewords = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`rw${i}`, { i }]));
    writeFileSync(join(d2, 'itemstats.json'), JSON.stringify({ runewords, other: 1 }));
    return d2;
  };

  it("passes the build's walk of public/d2: its folders are folders, and only its files are linked", () => {
    const d = dir();
    const made = liveLikeD2(extractionIn(d), join(d, 'live-like'));
    expect(walkLikeTheBuild(made).sort()).toEqual(['itemstats.json', 'sprites/monsters/zombie.png', 'ui.json']);
    expect(readFileSync(join(made, 'sprites/monsters/zombie.png'), 'utf8')).toBe('png');
    const stats = JSON.parse(readFileSync(join(made, 'itemstats.json'), 'utf8'));
    expect(Object.keys(stats.runewords)).toEqual(Array.from({ length: 4 }, (_, i) => `rw${i}`));
    expect(stats.other).toBe(1);
  });

  it('makes again one made before with its folders linked', () => {
    const d = dir();
    const d2 = extractionIn(d);
    const old = join(d, 'live-like');
    mkdirSync(old, { recursive: true });
    symlinkSync(join(d2, 'sprites'), join(old, 'sprites'), 'junction');
    writeFileSync(join(old, 'itemstats.json'), '{"runewords":{}}');
    const made = liveLikeD2(d2, old);
    expect(statSync(join(made, 'sprites')).isDirectory()).toBe(true);
    expect(readFileSync(join(d2, 'sprites/monsters/zombie.png'), 'utf8')).toBe('png'); // the old link went, not the extraction
    expect(walkLikeTheBuild(made).sort()).toEqual(['itemstats.json', 'sprites/monsters/zombie.png', 'ui.json']);
  });
});
