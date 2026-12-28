// The server's own outages mid-run (HOR-7725's review): D1 failing, D2's tables unreadable in a fresh isolate. A run
// whose batches the server answers with its own errors is the server's fault, not a lost line: neither side ends it by
// its silence while the server fails, for as long as a shut holds a run (HOR-7716's HELD_SILENCE_MS), and it ends kept.
// The game's own run client and sync against the Worker's handler on fakes.ts, as update.test.ts plays them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetTables } from '../src/tables.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Transport {
  call(method: string, path: string, body?: unknown, keepalive?: boolean): Promise<Answer>;
}
interface Ended {
  reason: string;
  ranked: boolean;
  locked?: boolean;
}
interface Run {
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  stop(kind: 'pause' | 'load' | 'pick' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  finish(end: string): Promise<void>;
}
interface Sync {
  version: number;
  save: Save;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: Transport) => Record<string, any> };
const { OnlineRun, recoverRuns } = (await import(paths.run)) as {
  recoverRuns(client: unknown, mode: string): Promise<unknown>;
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run;
    ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
};

const CLS = 'sorceress';
const STILL = { move: { x: 0, y: 0 } };
const TICKS_A_SECOND = 30;

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  forgetTables();
});

type Server = ReturnType<typeof testServer>;

/** A player signed in on a fresh server, with a page in `mode`. */
async function player(mode: 'softcore' | 'hardcore') {
  const server = testServer();
  const { body } = await signIn(server, `${mode}@example.com`, { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}`, 'x-d2s-build': 'dev' };
  const transport: Transport = {
    async call(method, path, sent) {
      const answer = await server.call(method, path, { headers: auth, ...(sent !== undefined && { body: sent }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  };
  const client = new OnlineClient(transport);
  const loaded = await client.load(mode);
  const sync = new OnlineSync(client, mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  expect(ticket.refused).toBeUndefined();
  const ended: Ended[] = [];
  const run = new OnlineRun(ticket, client, sync, { ended: (e: Ended) => ended.push(e), trouble: vi.fn(), notice: vi.fn() }, () => server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  return { server, sync, run, ended, client, auth };
}

/** `seconds` of play: a still turn a tick, the clock moving with them. */
function play(server: Server, run: Run, seconds: number) {
  for (let i = 0; i < Math.round(seconds * TICKS_A_SECOND); i++) run.turn(STILL);
  server.advance(seconds * 1000);
}

/** Gold the run found, as the game writes it into its copy. */
function gain(save: Save, gold: number) {
  save.heroes ??= {};
  const hero = (save.heroes[CLS] ??= {});
  hero.run ??= { version: 1, cls: CLS, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
  save.gold += gold;
}

/** The object's rows, as stored. */
function stored(server: Server, mode: string) {
  const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(`:${mode}`))![1];
  const rows = (sql: string) => object.storage.db.prepare(sql).all() as Record<string, any>[];
  return { runs: rows('SELECT * FROM runs'), save: JSON.parse(rows('SELECT data FROM save')[0].data) as Save };
}

/** D1 down: every statement fails as an outage's does (not "overloaded", which is tried again). Answers the way back. */
function d1Down(server: Server) {
  const db = server.env.DB as unknown as { prepare: unknown; batch: unknown };
  const { prepare, batch } = db;
  const fail = async () => {
    throw new Error('D1_ERROR: Network connection lost.');
  };
  const statement = { bind: () => statement, first: fail, all: fail, run: fail, raw: fail };
  db.prepare = () => statement;
  db.batch = fail;
  return () => Object.assign(db, { prepare, batch });
}

describe("the server's own outage mid-run", () => {
  for (const mode of ['hardcore', 'softcore'] as const) {
    it(`D1 down for 90 s: a ${mode} run's batches answered 500 past the silence, the alarm firing; never ended or locked, and it ends kept`, async () => {
      const { server, sync, run, ended } = await player(mode);
      play(server, run, 10);
      gain(sync.save, 50);
      await run.send();
      expect(stored(server, mode).runs[0]).toMatchObject({ state: 'open', batches: 1 });

      const back = d1Down(server);
      for (let i = 0; i < 9; i++) {
        play(server, run, 10);
        await server.fireAlarms();
        await run.send();
      }
      back();
      expect(ended).toEqual([]);
      expect(stored(server, mode).runs[0]).toMatchObject({ state: 'open', locked: 0 });

      // Back: what it held goes in one batch, and the run plays on to its end with everything it found.
      play(server, run, 5);
      gain(sync.save, 50);
      await run.send();
      await server.fireAlarms();
      expect(ended).toEqual([]);
      await run.finish('quit');
      expect(ended).toEqual([expect.objectContaining({ reason: 'quit' })]);
      const after = stored(server, mode);
      expect(after.runs[0]).toMatchObject({ state: 'ended', reason: 'quit', locked: 0 });
      expect(after.save.gold).toBe(100);
    });
  }

  it("D2's tables unreadable in a fresh isolate for 90 s (R2 failing): the batches answered 503, never ended or locked", async () => {
    const { server, sync, run, ended } = await player('hardcore');
    play(server, run, 10);
    gain(sync.save, 50);
    await run.send();
    // A new isolate (a deploy, an eviction) whose read of the tables fails.
    forgetTables();
    const tables = server.env.TABLES as unknown as { get: unknown };
    const get = tables.get;
    tables.get = async () => {
      throw new Error('R2: We encountered an internal error. Please try again.');
    };
    for (let i = 0; i < 9; i++) {
      play(server, run, 10);
      await server.fireAlarms();
      await run.send();
    }
    tables.get = get;
    expect(ended).toEqual([]);
    expect(stored(server, 'hardcore').runs[0]).toMatchObject({ state: 'open', locked: 0 });
    play(server, run, 5);
    gain(sync.save, 50);
    await run.send();
    await run.finish('quit');
    expect(ended).toEqual([expect.objectContaining({ reason: 'quit' })]);
    expect(stored(server, 'hardcore').save.gold).toBe(100);
  });

  it('a line that is down (no answer at all) still ends the run by its silence, as before', async () => {
    const { server, run, ended } = await player('softcore');
    play(server, run, 10);
    await run.send();
    // The device stops sending (its line gone): the server's alarm ends the run at its silence, the game at its own.
    server.advance(80_000);
    await server.fireAlarms({ silence: true });
    expect(stored(server, 'softcore').runs[0]).toMatchObject({ state: 'ended', reason: 'silence' });
    expect(ended).toEqual([]);
  });

  it('a batch half written as the object was reset (a deploy mid-batch): sent again, it is taken, never refused for good', async () => {
    const { server, sync, run, ended } = await player('hardcore');
    play(server, run, 10);
    gain(sync.save, 50);
    await run.send();
    // The object reset between the batch's first writes and its last (its turns row kept, the run's count not moved on):
    // what Durable Objects commit at each await outside storage.
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':hardcore'))![1];
    const r = stored(server, 'hardcore').runs[0];
    object.storage.db.prepare('INSERT INTO run_turns (run, n, tail, act, from_tick, ticks, sum, log, turns, at) VALUES (?, ?, 0, 1, ?, 30, 1, NULL, ?, ?)').run(r.id, r.batches + 1, r.ticks, 'AAAA', server.now);
    object.storage.db.prepare("INSERT INTO run_events (run, n, kind, tick, data, at) VALUES (?, ?, 'level', 1, NULL, ?)").run(r.id, r.batches + 1, server.now);
    play(server, run, 10);
    gain(sync.save, 50);
    await run.send();
    expect(stored(server, 'hardcore').runs[0]).toMatchObject({ state: 'open', batches: 2 });
    const object2 = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':hardcore'))![1];
    expect(object2.storage.db.prepare('SELECT COUNT(*) AS n FROM events_all WHERE run = ?').get(r.id)).toEqual({ n: 0 });
    await run.finish('quit');
    expect(ended).toEqual([expect.objectContaining({ reason: 'quit' })]);
    expect(stored(server, 'hardcore').save.gold).toBe(100);
  });
});

describe('another device mid-run (HOR-7725)', () => {
  it("a second device opening PLAY ONLINE leaves a run the server still holds alive: one paused in a hidden tab, its batches a minute apart", async () => {
    const { server, run, ended, auth } = await player('softcore');
    play(server, run, 10);
    await run.send();
    // The first device's tab hidden for minutes (the run paused): the browser lets its timer fire once a minute, so its
    // next batch comes 60 s after the last. 50 s in, the second device opens PLAY ONLINE (its own storage: no run of its).
    server.advance(50_000);
    const first = new Map(store);
    store.clear();
    const other = new OnlineClient({
      async call(method: string, path: string, sent?: unknown) {
        const answer = await server.call(method, path, { headers: auth, ...(sent !== undefined && { body: sent }) });
        return { status: answer.status, body: (await answer.json()) as Record<string, any> };
      },
    });
    await recoverRuns(other, 'softcore');
    for (const [k, v] of first) store.set(k, v);
    expect(stored(server, 'softcore').runs[0]).toMatchObject({ state: 'open' });
    // Its minute's batch comes, and the run goes on.
    server.advance(10_000);
    run.stop('pause');
    await run.send();
    expect(ended).toEqual([]);
    expect(stored(server, 'softcore').runs[0]).toMatchObject({ state: 'open' });
  });

  it("lays a locked hero to rest only once another hero's run is over: that run is never refused for the burial", async () => {
    const { server, sync, run, client, auth } = await player('hardcore');
    play(server, run, 10);
    await run.send();
    // Her page goes quiet: the silence ends the run and locks her; a day on, her tail never came.
    server.advance(80_000);
    await server.fireAlarms({ silence: true });
    server.advance(24 * 3600_000);
    // Another device plays another hero meanwhile.
    const loaded = await client.load('hardcore');
    const other = new OnlineSync(client, 'hardcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    const ticket = await OnlineRun.ticket(client, other, { cls: 'barbarian', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    expect(ticket.refused).toBeUndefined();
    const rest = () => server.call('POST', '/v1/run/hardcore/lay-to-rest', { headers: auth, body: { cls: CLS } });
    expect((await rest()).status).toBe(409);
    const barb = new OnlineRun(ticket, client, other, { ended: vi.fn(), trouble: vi.fn(), notice: vi.fn() }, () => server.now);
    barb.sum = () => 0x1234;
    barb.stop(null);
    play(server, barb, 10);
    await barb.send();
    await barb.finish('quit');
    expect(stored(server, 'hardcore').runs.at(-1)).toMatchObject({ cls: 'barbarian', reason: 'quit' });
    expect((await rest()).status).toBe(200);
    expect(stored(server, 'hardcore').save.heroes?.[CLS]).toBeUndefined();
    void sync;
  });

  it("carries its offline wings and glow over only once the run is over: the run plays on, never refused for them", async () => {
    const { server, sync, run, ended } = await player('hardcore');
    play(server, run, 10);
    gain(sync.save, 50);
    await run.send();
    // The account's first claim that grants anything, from another device opening PLAY ONLINE while this one plays.
    const other = await signIn(server, 'hardcore@example.com', { session: 'bearer' });
    const claim = (body: unknown) => server.call('POST', '/v1/claim', { headers: { authorization: `Bearer ${other.body.session.token!}` }, body });
    const saves = { saves: [{ mode: 'hardcore', born: 1_790_000_000, heroes: ['h1'], wings: true, glow: [CLS], edited: false }] };
    const during = await claim(saves);
    expect(during.status).toBe(409);
    play(server, run, 10);
    gain(sync.save, 50);
    await run.send();
    await run.finish('quit');
    expect(ended).toEqual([expect.objectContaining({ reason: 'quit', ranked: false })]);
    expect(stored(server, 'hardcore').runs[0]).toMatchObject({ state: 'ended', reason: 'quit', locked: 0 });
    // Sent again once the run is over (the camp asks each time it opens): granted.
    const after = await claim(saves);
    expect(after.status).toBe(200);
    expect(((await after.json()) as { granted: unknown[] }).granted).toEqual([{ mode: 'hardcore', wings: true, glow: [CLS] }]);
    expect(stored(server, 'hardcore').save.heroes[CLS].glow).toBe(true);
    expect(stored(server, 'hardcore').save.gold).toBe(100);
  });
});

