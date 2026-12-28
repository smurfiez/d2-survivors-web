// HOR-8129: the page's guard failures in an online run. A system that throws is skipped on the page alone (the game's
// frameGuard.ts), never in its replay, and nothing told the server: a player's honest runs parted from their
// replays with every engine and the art ruled out. Each batch now carries the count so far and the first failure's
// system and moment; the server keeps it on the run and in D1 for the owner's `online:mod -- look`, takes a batch
// without it as ever, and never puts it in what a replay plays.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askAccount } from '../src/account.ts';
import { readGuardFails } from '../src/runs.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | 'load' | 'pick' | null): void;
  send(): Promise<void>;
  finish(end: string): Promise<void>;
  noteGuardFail(where: string): void;
}
interface Guard {
  onFail: ((where: string) => void) | null;
  run<T>(where: string, step: () => T): T | undefined;
  fail(where: string, error: unknown): void;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts', guard: '../../src/game/frameGuard.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => unknown };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: { call(method: string, path: string, body?: unknown): Promise<Answer> }) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): Run;
    ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
};
const { FrameGuard } = (await import(paths.guard)) as { FrameGuard: new () => Guard };

const ADMIN = 'an-admin-key-for-the-guard-fails-test-0123';
const STILL = { move: { x: 0, y: 0 } };

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A signed-in player's page on a server with the admin key, and a Softcore run started on it. */
async function aRun() {
  // Replays on, at a box's URL never called here: each run's end queues its background job (replays.ts background).
  const server = testServer({ ADMIN_KEY: ADMIN, RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']), REPLAYS: fakeQueue() as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none', REPLAY_BACKGROUND: '1' });
  const { body } = await signIn(server, 'amazon@example.com', { session: 'bearer' });
  const token = body.session.token!;
  const client = new OnlineClient({
    async call(method, path, sent) {
      const answer = await server.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(sent !== undefined && { body: sent }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load('softcore');
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(client, sync, { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, start: { kind: 'run' } });
  // The page's guard, its failures heard by the run as Game.ts hears them.
  const guard = new FrameGuard();
  guard.onFail = (where) => run.noteGuardFail(where);
  const play = (ticks: number, throwing = false) => {
    for (let i = 0; i < ticks; i++) {
      guard.run('enemies', () => {
        if (throwing) throw new Error('a monster without its frames');
      });
      run.turn(STILL);
    }
    server.advance((ticks / 30) * 1000);
  };
  const object = () => [...server.accounts.objects.values()].find((o) => o.storage.db.prepare("SELECT name FROM sqlite_master WHERE name = 'runs'").get())!;
  const row = () => object().storage.db.prepare('SELECT * FROM runs WHERE id = ?').get(run.ticket.run) as Record<string, any>;
  const admin = async (path: string) => (await (await server.call('GET', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` } })).json()) as Record<string, any>;
  return { server, run, play, row, admin, object };
}

describe("the page's guard failures in an online run (HOR-8129)", () => {
  it('a guarded system that throws shows in the next batch: the count so far, the first one kept, the run judged as ever', async () => {
    const { server, run, play, row } = await aRun();
    play(300);
    await run.send();
    // None yet: nothing is said, as from a page before it.
    expect(row().guard_fails).toBeNull();
    // Act I's monsters throw for 3 ticks from tick 300.
    play(3, true);
    play(297);
    await run.send();
    expect(JSON.parse(row().guard_fails)).toEqual({ count: 3, first: { where: 'enemies', act: 1, tick: 300 } });
    // A later failure grows the count; the first stays the first.
    play(10);
    run.noteGuardFail('frame');
    play(290);
    await run.send();
    expect(JSON.parse(row().guard_fails)).toEqual({ count: 4, first: { where: 'enemies', act: 1, tick: 300 } });
    // D1's, for the owner's look.
    expect(server.db.prepare('SELECT run, mode, count, first_where, first_act, first_tick FROM guard_fails').all()).toEqual([{ run: run.ticket.run, mode: 'softcore', count: 4, first_where: 'enemies', first_act: 1, first_tick: 300 }]);
    // Nothing holds the run back for it.
    expect(row().state).toBe('open');
  });

  it("`look --run` shows them, for a run on no board too (online-mod's look is GET /account?run=)", async () => {
    const { run, play, admin } = await aRun();
    play(30, true);
    play(270);
    await run.send();
    const looked = await admin(`/account?run=${run.ticket.run}`);
    expect(looked.accounts).toHaveLength(1);
    expect(looked.accounts[0].guardFails).toEqual([expect.objectContaining({ run: run.ticket.run, mode: 'softcore', count: 30, first_where: 'enemies', first_act: 1, first_tick: 0 })]);
  });

  it('a batch without them is taken as ever, and one that can\'t be read is dropped, never the batch', () => {
    expect(readGuardFails(undefined)).toBeNull();
    expect(readGuardFails(null)).toBeNull();
    for (const bad of [{ count: 0 }, { count: -1 }, { count: 2.5 }, { count: 2e6 }, 'many', [3]]) expect(readGuardFails(bad)).toBeNull();
    expect(readGuardFails({ count: 2, first: { where: 'x'.repeat(65), act: 1, tick: 4 } })).toEqual({ count: 2, first: null });
    expect(readGuardFails({ count: 2, first: { where: 'enemies', act: 0, tick: 4 } })).toEqual({ count: 2, first: null });
    expect(readGuardFails({ count: 2, first: { where: 'enemies', act: 2, tick: 4 } })).toEqual({ count: 2, first: { where: 'enemies', act: 2, tick: 4 } });
  });

  it('a run whose batches carried them is replayed as one whose batches did not: its job holds none of them', async () => {
    const jobOf = async (throwing: boolean) => {
      const { server, run, play, object } = await aRun();
      play(10, throwing);
      play(290);
      await run.send();
      play(300);
      await run.finish('quit');
      const account = server.db.prepare('SELECT id, created FROM accounts').get() as { id: string; created: number };
      const ids = object().storage.db.prepare('SELECT id FROM replay_jobs WHERE run = ?').all(run.ticket.run) as { id: string }[];
      expect(ids.length).toBeGreaterThan(0);
      const answer = await askAccount(server.env, { op: 'replayJob', job: ids[0].id, account, mode: 'softcore', now: server.now } as never);
      const { job } = (await answer.json()) as { job: Record<string, any> };
      // What differs from one run to the next: its ids, seeds and times.
      const { id: _i, run: _r, account: _a, seed: _s, started: _t, start: _st, acts, ...rest } = job;
      return { rest, acts: acts.map((a: Record<string, any>) => ({ n: a.n, tail: a.tail })), batches: job.batches, text: JSON.stringify(job) };
    };
    const plain = await jobOf(false);
    const failing = await jobOf(true);
    expect(plain.batches.length).toBe(2);
    expect(failing.text).not.toMatch(/guard/i);
    expect(failing.batches).toEqual(plain.batches);
    expect(failing.acts).toEqual(plain.acts);
    expect(failing.rest).toEqual(plain.rest);
  });
});
