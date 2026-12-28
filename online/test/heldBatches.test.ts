// A run's batches kept in its open run_log row (HOR-8536): each batch one row written, its turns, claims, events, the
// run's counters and its save patch; the run's row and the save written whole only as the run ends, before any other
// call, or once the row is HOLD_BYTES_MOST big. Read with the tables a run's batches went to before through the views
// (runs.ts ensureLogViews), the save as the stored one with the patches applied (account.ts loaded). The object
// evicted mid-run (Cloudflare hibernates it 10 s after each request) loses nothing. The game's own run client plays,
// as in replays.test.ts, against the Worker on fakes.ts.
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { AccountObject } from '../src/account.ts';
import { HOLD_BYTES_MOST } from '../src/runs.ts';
import { saveHash } from '../src/saveHash.ts';
import { fakeBucket, fakeQueue, fakeTables, FakeStorage, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  over: Record<string, unknown> | null;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  event(kind: string, data?: Record<string, unknown>): void;
  stop(kind: 'pause' | 'load' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  nextAct(): Promise<number | null>;
  finish(end: string): Promise<void>;
}
interface Sync {
  version: number;
  save: Save;
}
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: Record<string, any> }> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};

const CLS = 'sorceress';
const STILL = { move: { x: 0, y: 0 } };
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
// Storage read as it stands: what the object holds in memory stays held (bindings.ts heldObject).
beforeEach(() => void (FakeStorage.readsHeld = false));
afterEach(() => {
  FakeStorage.readsHeld = true;
  vi.unstubAllGlobals();
});

const item = (id: string, rarity = 'normal') => ({ id, base: 'Short Sword', type: 'weapon', rarity, name: 'Short Sword', level: 3, mods: [] });

/** A player on a server whose logs go to a bucket and whose replays go to a stood-in service (replays.test.ts's). */
async function player(mode: 'softcore' | 'hardcore' = 'softcore') {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const queue = fakeQueue();
  const s = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', HOLD_BATCHES: '1', REPLAY_SAMPLE: 'all' });
  const before = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    const path = new URL(u).pathname;
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: ['dev'] });
    if (path === '/replay') {
      const job = JSON.parse(String(init.body)) as ReplayJob;
      return Response.json({ v: 1, id: job.id, parted: null, agreed: job.acts.map((a) => a.n), died: null, items: {}, gold: 1e9, xp: 1e9, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 600 } satisfies ReplayVerdict);
    }
    return new Response('no', { status: 404 });
  });
  const { body } = await signIn(s, `${mode}@example.com`, { session: 'bearer' });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  // The batches the page sent, as it sent them.
  const sentBatches: unknown[] = [];
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      if (path.endsWith('/batch')) sentBatches.push(structuredClone(b));
      const answer = await s.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load(mode);
  const sync = new OnlineSync(client, mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const name = () => [...s.accounts.objects.keys()].find((k) => k.endsWith(`:${mode}`))!;
  const object = () => s.accounts.objects.get(name())!;
  const rows = (sql: string, ...args: (string | number)[]) => object().storage.db.prepare(sql).all(...args) as Record<string, any>[];
  /** The object evicted (a deploy, a restart): made again on its storage, its memory gone. */
  const evict = () => {
    const held = object();
    held.object = new AccountObject({ storage: held.storage, id: { name: name(), toString: () => name() } } as unknown as DurableObjectState, s.env);
  };
  /** The server's save as a load answers it. */
  const serverSave = async () => (await (await s.call('GET', `/v1/save/${mode}`, { headers: auth })).json()) as { version: number; save: Save; hash: string };
  const deliver = async () => {
    for (let i = 0; i < 10 && queue.sent.length; i++) {
      const { batch } = queue.take();
      const { consume } = await import('../src/replayer.ts');
      await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
    }
  };
  return { server: s, sync, client, mode, rows, evict, serverSave, queue, deliver, runs, auth, sentBatches, object };
}
type Player = Awaited<ReturnType<typeof player>>;

/** A run started, its first act's header sent with its first batch. */
async function start(p: Player) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const ended: Record<string, unknown>[] = [];
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: (e: Record<string, unknown>) => ended.push(e), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, start: { kind: 'run' } });
  return { run, ended, ticket };
}

/** A batch's worth of play, the run gaining gold, experience and (every third) an item, then sent. */
async function batch(p: Player, run: Run, n: number, seconds = p.mode === 'hardcore' ? 10 : 30, items = true) {
  for (let i = 0; i < seconds * 30; i++) run.turn(STILL);
  p.server.advance(seconds * 1000);
  const save = p.sync.save;
  save.heroes ??= {};
  const hero = (save.heroes[CLS] ??= {});
  hero.run ??= { version: 1, cls: CLS, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
  hero.run.run.xp += 40;
  save.gold += 25;
  if (items && n % 3 === 0) save.inventoryByClass[CLS] = [...(save.inventoryByClass[CLS] ?? []), item(`it${String(n).padStart(13, '0')}`)];
  await run.send();
}

describe("a run's batches kept in its open log row (HOR-8536)", () => {
  /** The run's open row: its batches' numbers, and the save versions its patches make. */
  const openRow = (p: Player) => {
    const row = p.rows('SELECT n, data FROM run_log ORDER BY n DESC LIMIT 1')[0];
    const data = row ? (JSON.parse(row.data) as { open?: number; batches: { n: number }[]; patches: { version: number }[] }) : null;
    return data?.open === 1 ? { batches: data.batches.map((b) => b.n), patches: data.patches.map((x) => x.version) } : null;
  };

  it('writes each batch to its open row alone; the run row and the save whole only before another call, and the run, proof and archive read them all', async () => {
    const p = await player();
    const { run, ended } = await start(p);
    const before = await p.serverSave();
    for (let n = 1; n <= 4; n++) await batch(p, run, n);
    // The run's row and the save as they were written; the batches in its open row, each with its save patch.
    expect(p.rows('SELECT batches FROM runs')[0].batches).toBe(0);
    expect(p.rows('SELECT version FROM save')[0].version).toBe(before.version);
    expect(openRow(p)).toEqual({ batches: [1, 2, 3, 4], patches: [before.version + 1, before.version + 2, before.version + 3, before.version + 4] });
    expect(p.rows('SELECT COUNT(*) AS n FROM run_turns')[0].n).toBe(0);
    expect(p.rows('SELECT n FROM turns_all WHERE tail = 0 ORDER BY n').map((r) => r.n)).toEqual([1, 2, 3, 4]);
    // A load writes them whole first: the save the page holds, the run's row moved on, the row a plain one.
    expect((await p.serverSave()).hash).toBe(await saveHash(p.sync.save));
    expect(p.rows('SELECT batches FROM runs')[0].batches).toBe(4);
    expect(p.rows('SELECT version FROM save')[0].version).toBe(before.version + 4);
    expect(openRow(p)).toBeNull();
    for (let n = 5; n <= 9; n++) await batch(p, run, n);
    expect(p.rows('SELECT COUNT(DISTINCT id) AS n FROM items_all')[0].n).toBe(3);
    run.event('boss', { act: 1, last: true });
    await run.finish('won');
    expect(ended).toEqual([{ reason: 'won', ranked: true, replay: 'queued' }]);
    const s = await p.serverSave();
    expect(s.hash).toBe(await saveHash(p.sync.save));
    // The archive holds every batch, in order; run_log keeps what they brought, without their turns.
    const key = [...p.runs.objects.keys()].find((k) => /\/softcore\/r[A-Za-z0-9]{16}/.test(k) && !k.includes('backups'))!;
    const archive = JSON.parse(gunzipSync(p.runs.objects.get(key)!).toString()) as { batches: { n: number }[]; acts: { act: number }[] };
    expect(archive.batches.map((b) => b.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(archive.acts.map((a) => a.act)).toEqual([1]);
    expect(p.rows('SELECT COUNT(*) AS n FROM turns_all WHERE tail = 0')[0].n).toBe(0);
    expect(p.rows('SELECT COUNT(DISTINCT id) AS n FROM items_all')[0].n).toBe(3);
    expect(p.rows('SELECT reason, ranked, gapped, holding FROM runs')[0]).toMatchObject({ reason: 'won', ranked: 1, gapped: 0, holding: 0 });
  });

  it('evicted after every batch (Cloudflare hibernating it), the run loses nothing: the save, the run and its proof as never evicted', async () => {
    const p = await player();
    const { run, ended } = await start(p);
    for (let n = 1; n <= 8; n++) {
      await batch(p, run, n);
      p.evict();
    }
    expect(ended).toEqual([]);
    expect(openRow(p)?.batches).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    run.event('boss', { act: 1, last: true });
    await run.finish('won');
    p.evict();
    expect(ended).toEqual([{ reason: 'won', ranked: true, replay: 'queued' }]);
    const s = await p.serverSave();
    expect(s.hash).toBe(await saveHash(p.sync.save));
    expect(s.save.gold).toBe(8 * 25);
    expect(p.rows('SELECT reason, gapped, batches FROM runs')[0]).toMatchObject({ reason: 'won', gapped: 0, batches: 9 });
  });

  it('in Hardcore too: kept in the open row, evicted mid-run she plays on, and a silence locks her as ever (the tail rule)', async () => {
    const p = await player('hardcore');
    const { run, ended } = await start(p);
    for (let n = 1; n <= 4; n++) await batch(p, run, n);
    expect(p.rows('SELECT batches FROM runs')[0].batches).toBe(0);
    expect(openRow(p)?.batches).toEqual([1, 2, 3, 4]);
    p.evict();
    await batch(p, run, 5);
    expect(ended).toEqual([]);
    expect((await p.serverSave()).hash).toBe(await saveHash(p.sync.save));
    // Her page goes quiet: the silence ends the run and locks her for her tail.
    await batch(p, run, 6);
    p.evict();
    await p.server.fireAlarms({ silence: true });
    expect(p.rows('SELECT reason, locked, gapped, batches FROM runs')[0]).toMatchObject({ reason: 'silence', locked: 1, gapped: 0, batches: 6 });
  });

  it('a resent batch (its answer lost) never applies its patch twice', async () => {
    const p = await player();
    const { run } = await start(p);
    await batch(p, run, 1);
    await batch(p, run, 2);
    // Batch 2's call taken, its answer lost: the page sends the same batch again.
    const again = await p.server.call('POST', '/v1/run/softcore/batch', { headers: p.auth, body: p.sentBatches.at(-1) });
    expect([again.status, ((await again.json()) as { error?: string }).error]).toEqual([409, 'behind']);
    const s = await p.serverSave();
    expect(s.save.gold).toBe(2 * 25);
    expect(s.hash).toBe(await saveHash(p.sync.save));
  });

  it('a write refused partway as the row is written whole leaves the stored save and the row as they were: nothing applied twice, nothing lost', async () => {
    const p = await player();
    const { run } = await start(p);
    for (let n = 1; n <= 3; n++) await batch(p, run, n);
    const object = p.object();
    const exec = object.storage.sql.exec;
    object.storage.sql.exec = (query: string, ...bindings: unknown[]) => {
      if (query.startsWith('UPDATE save SET')) throw new Error('SQLITE_FULL: database or disk is full');
      return exec(query, ...bindings);
    };
    try {
      await p.server.call('GET', '/v1/save/softcore', { headers: p.auth }).catch(() => null);
    } finally {
      object.storage.sql.exec = exec;
    }
    expect(openRow(p)?.batches).toEqual([1, 2, 3]);
    expect(p.rows('SELECT batches FROM runs')[0].batches).toBe(0);
    p.evict();
    const s = await p.serverSave();
    expect(s.save.gold).toBe(3 * 25);
    expect(s.hash).toBe(await saveHash(p.sync.save));
    await batch(p, run, 4);
    expect((await p.serverSave()).save.gold).toBe(4 * 25);
  });

  it('a forged jump in ticks is answered behind, never taken, whether or not the object was evicted', async () => {
    const p = await player();
    const { run } = await start(p);
    for (let n = 1; n <= 2; n++) await batch(p, run, n);
    const written = await p.serverSave();
    p.server.advance(180_000);
    p.evict();
    const r = p.rows('SELECT chain, ticks, batches FROM runs')[0];
    const answer = await p.server.call('POST', '/v1/run/softcore/batch', {
      headers: p.auth,
      body: { run: run.ticket.run, n: r.batches + 1, prev: r.chain, ticks: r.ticks + 5400 + 900, count: 900, act: 1, turns: '', log: null, sum: 1, paused: 0, loading: 0, picking: 0, events: [], patch: { base: written.hash, ops: [] }, hash: written.hash },
    });
    expect([answer.status, ((await answer.json()) as { error?: string }).error]).toEqual([409, 'behind']);
    expect(p.rows('SELECT gapped, state FROM runs')[0]).toMatchObject({ gapped: 0, state: 'open' });
  });

  it('starts a new open row once one passes HOLD_BYTES_MOST, the run row and the save written whole then', async () => {
    const p = await player();
    const { run } = await start(p);
    let n = 0;
    // Each batch with a big log beside its turns (an act's header is up to 16 KB).
    while (p.rows('SELECT batches FROM runs')[0].batches === 0 && n < 60) {
      run.actHeader({ act: 0, start: { kind: 'run' }, pad: 'x'.repeat(15_000) });
      // No item a batch: some 40 batches to fill 640 KB would fill her inventory past its cells.
      await batch(p, run, ++n, 30, false);
    }
    expect(n).toBeLessThan(60);
    expect(p.rows('SELECT COUNT(*) AS n FROM run_log')[0].n).toBe(1);
    expect(HOLD_BYTES_MOST).toBe(640_000);
    await batch(p, run, ++n);
    expect(openRow(p)?.batches).toEqual([n]);
    expect((await p.serverSave()).hash).toBe(await saveHash(p.sync.save));
  });

  // The endgame's red team (24 Nov, check.ts --only siegeboon): a page that sent hundreds of batches with few ticks grew
  // the open row past the 2 MB a row takes while its count of bytes stayed at 5 (its turns' alone), and every batch after
  // was refused, SQLITE_TOOBIG. Its count is each batch's row as it's kept: its reach, check and marks too.
  it("counts each batch's row as it's kept, so batches with few ticks fill the row to HOLD_BYTES_MOST and no further", async () => {
    const p = await player();
    const { run } = await start(p);
    for (let n = 1; n <= 12; n++) await batch(p, run, n, 1, false);
    const row = p.rows('SELECT data FROM run_log ORDER BY n DESC LIMIT 1')[0];
    const data = JSON.parse(row.data as string) as { open?: number; bytes: number; batches: unknown[] };
    expect(data.open).toBe(1);
    expect(data.batches.length).toBe(12);
    expect(data.bytes).toBeGreaterThanOrEqual(JSON.stringify(data.batches).length);
  });

  it('reads a run begun with its batches in run_turns (the switch off, or a Worker before) and ended kept in its row, as one', async () => {
    const p = await player();
    p.server.env.HOLD_BATCHES = '0';
    const { run } = await start(p);
    for (let n = 1; n <= 3; n++) await batch(p, run, n);
    expect(p.rows('SELECT COUNT(*) AS n FROM run_turns')[0].n).toBe(3);
    p.server.env.HOLD_BATCHES = '1';
    p.server.advance(60_000);
    for (let n = 4; n <= 6; n++) await batch(p, run, n);
    expect(p.rows('SELECT COUNT(*) AS n FROM run_turns')[0].n).toBe(3);
    expect(p.rows('SELECT n FROM turns_all WHERE tail = 0 ORDER BY n').map((r) => r.n)).toEqual([1, 2, 3, 4, 5, 6]);
    run.event('boss', { act: 1, last: true });
    await run.finish('won');
    const key = [...p.runs.objects.keys()].find((k) => /\/softcore\/r[A-Za-z0-9]{16}/.test(k) && !k.includes('backups'))!;
    const archive = JSON.parse(gunzipSync(p.runs.objects.get(key)!).toString()) as { batches: { n: number }[] };
    expect(archive.batches.map((b) => b.n)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('an update warned changes nothing: its batches kept in the row as ever, and a deploy loses none', async () => {
    const p = await player();
    p.server.db.prepare("INSERT INTO notices (key, value, at) VALUES ('update', ?, ?)").run(JSON.stringify({ at: p.server.now + 3_600_000, back: null }), p.server.now);
    const { run, ended } = await start(p);
    for (let n = 1; n <= 3; n++) await batch(p, run, n);
    expect(p.rows('SELECT COUNT(*) AS n FROM run_turns')[0].n).toBe(0);
    expect(openRow(p)?.batches).toEqual([1, 2, 3]);
    p.evict();
    await batch(p, run, 4);
    expect(ended).toEqual([]);
    expect((await p.serverSave()).hash).toBe(await saveHash(p.sync.save));
  });

  it('applies the patches onto the one save read, the same save a copy for each makes', async () => {
    const { applyPatch, applyPatchOn } = (await import('../../src/game/online/runPatch.ts' as string)) as {
      applyPatch(save: unknown, ops: unknown[]): { ok: boolean; save: unknown };
      applyPatchOn(save: unknown, ops: unknown[]): { ok: boolean; save: unknown };
    };
    const p = await player();
    const { run } = await start(p);
    const base = (await p.serverSave()).save;
    for (let n = 1; n <= 12; n++) await batch(p, run, n);
    const patches = (JSON.parse(p.rows('SELECT data FROM run_log ORDER BY n DESC LIMIT 1')[0].data) as { patches: { ops: unknown[] }[] }).patches;
    expect(patches.length).toBe(12);
    let copied: unknown = base;
    for (const x of patches) copied = applyPatch(copied, x.ops).save;
    const one = structuredClone(base);
    for (const x of patches) expect(applyPatchOn(one, x.ops).ok).toBe(true);
    expect(JSON.stringify(one)).toBe(JSON.stringify(copied));
    // The patches as kept are never changed by applying them.
    const again = structuredClone(base);
    for (const x of patches) applyPatchOn(again, x.ops);
    expect(JSON.stringify(again)).toBe(JSON.stringify(copied));
    expect(await saveHash(one as Save)).toBe((await p.serverSave()).hash);
  });

  it('a save action mid-run (a town visit) writes the save and its note in the open row, one transaction: durable, its seed in the replay', async () => {
    const p = await player();
    const { run, ended } = await start(p);
    for (let n = 1; n <= 3; n++) await batch(p, run, n);
    const sync = p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean }; flush(): Promise<void> };
    expect(sync.act({ kind: 'toStash', cls: CLS, item: 'it0000000000003', page: 'shared1' }).ok).toBe(true);
    expect(sync.act({ kind: 'lootFilter', filter: { magic: 'sell' } }).ok).toBe(true);
    await sync.flush();
    // The run's row not written whole: the actions kept in its open row, the save written by the action.
    expect(p.rows('SELECT batches FROM runs')[0].batches).toBe(0);
    expect(p.rows('SELECT COUNT(*) AS n FROM run_actions')[0].n).toBe(0);
    expect(p.rows('SELECT key FROM actions_all ORDER BY n').map((r) => JSON.parse(r.key).kind)).toEqual(['toStash', 'lootFilter']);
    p.evict();
    expect((await p.serverSave()).hash).toBe(await saveHash(p.sync.save));
    await batch(p, run, 4);
    run.event('boss', { act: 1, last: true });
    await run.finish('won');
    expect(ended).toEqual([{ reason: 'won', ranked: true, replay: 'queued' }]);
    const key = [...p.runs.objects.keys()].find((k) => /\/softcore\/r[A-Za-z0-9]{16}/.test(k) && !k.includes('backups'))!;
    const archive = JSON.parse(gunzipSync(p.runs.objects.get(key)!).toString()) as { actions: { key: string; seed: number; stamp: number }[] };
    expect(archive.actions.map((a) => JSON.parse(a.key).kind)).toEqual(['toStash', 'lootFilter']);
    expect(archive.actions.every((a) => Number.isInteger(a.seed) && Number.isInteger(a.stamp))).toBe(true);
    // Gone with the logs, as run_actions' rows go.
    expect(p.rows('SELECT COUNT(*) AS n FROM actions_all')[0].n).toBe(0);
    expect((await p.serverSave()).hash).toBe(await saveHash(p.sync.save));
  });

  it("the day's backup is the save as it stands, the open run's patches applied", async () => {
    const p = await player();
    const { run } = await start(p);
    for (let n = 1; n <= 3; n++) await batch(p, run, n);
    // A new day: the next batch backs the save up first.
    p.server.advance(24 * 3600_000);
    await batch(p, run, 4);
    const key = [...p.runs.objects.keys()].filter((k) => k.includes('/backups/')).sort().at(-1)!;
    const backup = JSON.parse(new TextDecoder().decode(p.runs.objects.get(key)!)) as { save: Save; version: number };
    expect(backup.save.gold).toBe(3 * 25);
  });

  it('with the switch off (before a rollback): what the row keeps is written whole, run_log back into the old tables, the run plays on', async () => {
    const p = await player();
    const { run, ended } = await start(p);
    for (let n = 1; n <= 4; n++) await batch(p, run, n);
    p.server.env.HOLD_BATCHES = '0';
    p.evict();
    await batch(p, run, 5);
    await p.serverSave();
    expect(ended).toEqual([]);
    expect(p.rows('SELECT COUNT(*) AS n FROM run_log')[0].n).toBe(0);
    expect(p.rows('SELECT n FROM run_turns WHERE tail = 0 ORDER BY n').map((r) => r.n)).toEqual([1, 2, 3, 4, 5]);
    expect(p.rows('SELECT act FROM run_acts').map((r) => r.act)).toEqual([1]);
    expect((await p.serverSave()).hash).toBe(await saveHash(p.sync.save));
    run.event('boss', { act: 1, last: true });
    await run.finish('won');
    expect(p.rows('SELECT reason, ranked FROM runs')[0]).toMatchObject({ reason: 'won', ranked: 1 });
  });
});
