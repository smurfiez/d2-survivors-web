// Runs' logs (HOR-7469, replays.ts sweepLogs, replayer.ts sweepOldLogs; HOR-7772, the owner's 12 Nov; HOR-9552, the
// owner's 19 Dec: "30 days"): an unproven run's that never placed go 30 days after it (logExpiry.test.ts has the rest);
// a refused run's go 90 days after it, by the hourly cron or by the account object as its player plays on; never while
// a replay waits; and a swept run is never asked to replay again. The game's own run client plays, as in
// replays.test.ts, against the Worker's handler on fakes.ts, its logs in a bucket in memory.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { placingUnchecked } from '../src/boards.ts';
import { hourly } from '../src/index.ts';
import { LOGS_AGAIN_MS, LOGS_EXPIRED, LOGS_KEPT_MS, LOGS_SWEPT, LOGS_UNPROVEN_MS } from '../src/replays.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  ticket: Record<string, any>;
  over: { reason: string } | null;
  sum: () => number;
  turn(intent: unknown): void;
  actHeader(header: unknown): void;
  stop(kind: null): void;
  send(): Promise<void>;
  finish(end: string): Promise<void>;
}

const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => unknown };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>> };
};

const CLS = 'sorceress';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A player on a server whose runs' logs go to a bucket, its replays sampled as `sample` says (never delivered here). */
async function player(mode: 'softcore' | 'hardcore' = 'softcore', sample = 'none', chain = '0') {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  // The game data's sim pack and the build's simulation, as a run's ticket asks for both (HOR-7464).
  const s = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), REPLAYS: fakeQueue() as unknown as Queue<unknown>, REPLAY_PLACE: 'off', REPLAY_SAMPLE: sample, REPLAY_CHAIN_RUNS: chain });
  const { body } = await signIn(s, `${mode}@example.com`, { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token}`, 'x-d2s-build': 'dev' };
  // A session lasts 30 days: a player back months on signs in again.
  const again = async () => (auth.authorization = `Bearer ${(await signIn(s, `${mode}@example.com`, { session: 'bearer' })).body.session.token}`);
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      const answer = await s.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const object = () => [...s.accounts.objects.entries()].find(([name]) => name.endsWith(`:${mode}`))![1];
  const p = {
    object,
    s,
    runs,
    account: body.account.id as string,
    /** A run of a few batches, ended as `end` says (a Softcore death, or a Hardcore run gone silent). */
    async run(end: 'death' | 'silence' = 'death') {
      await again();
      const loaded = await client.load(mode);
      const sync = new OnlineSync(client, mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
      const ticket = await OnlineRun.ticket(client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
      const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
      run.sum = () => 0x1234;
      run.stop(null);
      run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
      for (let batch = 0; batch < 2; batch++) {
        for (let i = 0; i < 900; i++) run.turn({ move: { x: 0, y: 0 } });
        s.advance(30_000);
        await run.send();
      }
      if (end === 'death') await run.finish('death');
      else {
        s.advance(80_000);
        await s.fireAlarms({ silence: true });
      }
      return run.ticket.run as string;
    },
    /** The run's row as the object keeps it. */
    row: (id: string) => object().storage.db.prepare('SELECT archived, locked, proof FROM runs WHERE id = ?').get(id) as Record<string, any>,
    /** The keys of the run's logs in R2. */
    logs: (id: string) => [...runs.objects.keys()].filter((key) => key.includes(id)),
    due: () => s.db.prepare('SELECT due FROM log_sweeps').all() as { due: number }[],
    hourly: () => hourly(s.env, s.now),
    call: async (method: string, path: string, b?: unknown) => {
      await again();
      return s.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
    },
  };
  return p;
}

describe("runs' logs (HOR-7772, the owner's 12 Nov: a run's logs go once it's proven, or refused; HOR-9552, 19 Dec: or 30 days on, unproven)", () => {
  /** The run refused, as a verdict leaves it. */
  const refuse = (p: Awaited<ReturnType<typeof player>>, run: string) => p.object().storage.db.prepare("UPDATE runs SET proof = 'refused', hidden = 1 WHERE id = ?").run(run);

  it("delete an unproven run's that never placed 30 days on by the hourly cron, the proven chain on or off", async () => {
    for (const chain of ['0', '10']) {
      const p = await player('softcore', 'none', chain);
      const run = await p.run();
      expect(p.due()).toEqual([{ due: p.s.now + LOGS_UNPROVEN_MS }]);
      p.s.advance(LOGS_UNPROVEN_MS - 3600_000);
      await p.hourly();
      expect(p.logs(run)).toHaveLength(1);
      p.s.advance(3600_000);
      await p.hourly();
      expect(p.logs(run)).toEqual([]);
      expect(p.row(run)).toMatchObject({ archived: LOGS_EXPIRED, proof: null });
      expect(p.due()).toEqual([]);
    }
  });

  it("delete a refused run's 90 days on by the hourly cron, its refusal standing without them; it asks for no replay after", async () => {
    const p = await player();
    const run = await p.run();
    refuse(p, run);
    // Its 30 days pass it by: refused, it keeps its logs 90.
    p.s.advance(LOGS_UNPROVEN_MS);
    await p.hourly();
    expect(p.logs(run)).toHaveLength(1);
    expect(p.due()).toEqual([{ due: p.s.now + LOGS_KEPT_MS - LOGS_UNPROVEN_MS }]);
    p.s.advance(LOGS_KEPT_MS - LOGS_UNPROVEN_MS - 3600_000);
    await p.hourly();
    expect(p.logs(run)).toHaveLength(1);
    p.s.advance(3600_000);
    await p.hourly();
    expect(p.logs(run)).toEqual([]);
    expect(p.row(run)).toMatchObject({ archived: LOGS_SWEPT, proof: 'refused' });
    // Nothing of hers is left to sweep.
    expect(p.due()).toEqual([]);
    // A Terror clear whose logs are gone is never found as one that would place now.
    p.s.db.prepare(
      "INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record, logs_gone) VALUES (?, ?, 'p', 'softcore', 1, ?, 1, 0, 60, 0, 'unchecked', 0, '{}', '{}', ?)",
    ).run(run, p.account, CLS, 1);
    expect(await placingUnchecked(p.s.env, 10)).toEqual([]);
    p.s.db.prepare('UPDATE board_runs SET logs_gone = 0').run();
    expect((await placingUnchecked(p.s.env, 10)).map((r) => r.id)).toEqual([run]);
  });

  it("delete a refused run's, and an unproven one's 30 days on, by the account object as its player plays on, with no cron", async () => {
    const p = await player();
    const old = await p.run();
    const unproven = await p.run();
    refuse(p, old);
    p.s.advance(LOGS_UNPROVEN_MS);
    const recent = await p.run();
    expect(p.logs(old)).toHaveLength(1);
    expect(p.logs(unproven)).toEqual([]);
    expect(p.row(unproven).archived).toBe(LOGS_EXPIRED);
    p.s.advance(LOGS_KEPT_MS - LOGS_UNPROVEN_MS);
    const fresh = await p.run();
    expect(p.logs(old)).toEqual([]);
    expect(p.logs(recent)).toEqual([]);
    expect(p.logs(fresh)).toHaveLength(1);
  });

  it('keep a run\'s while a replay waits for it', async () => {
    const p = await player('softcore', 'all');
    const run = await p.run();
    expect(p.row(run).proof).toBe('checking');
    refuse(p, run);
    p.object().storage.db.prepare("UPDATE runs SET proof = 'checking', hidden = 0 WHERE id = ?").run(run);
    p.s.advance(LOGS_KEPT_MS);
    await p.hourly();
    expect(p.logs(run)).toHaveLength(1);
    expect(p.row(run).archived).toBe(1);
  });

  it("keep a locked Hardcore hero's, her tail still awaited; once she's laid to rest, unproven, it goes as any other's", async () => {
    const p = await player('hardcore');
    const run = await p.run('silence');
    expect(p.row(run)).toMatchObject({ locked: 1, archived: 1 });
    p.s.advance(LOGS_KEPT_MS);
    await p.hourly();
    expect(p.logs(run)).toHaveLength(1);
    expect((await p.call('POST', '/v1/run/hardcore/lay-to-rest', { cls: CLS })).status).toBe(200);
    p.s.advance(LOGS_AGAIN_MS);
    await p.hourly();
    expect(p.logs(run)).toEqual([]);
    expect(p.row(run)).toMatchObject({ locked: 0, archived: LOGS_EXPIRED });
  });
});
