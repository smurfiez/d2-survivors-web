// HOR-8711: an online run's LOOT FILTER decisions on uniques, set items and runewords, in its batches' logs. Gold-only
// refusals came from a page whose IN MY COLLECTION sold or kept a twin otherwise than its replay, and nothing the
// server keeps said which Uniques tab copy the page measured it against. Each batch's log now carries those decisions
// (OnlineRun.judged: the tick, the item, the tab's copy or none, what the filter did) for a moderator to read beside the
// refusal. No checksum holds them and no replay reads them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askAccount } from '../src/account.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
type Note = [number, string, string, string | null, string];
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | 'load' | 'pick' | null): void;
  send(): Promise<void>;
  finish(end: string): Promise<void>;
  judged(item: { id: string; name: string }, kept: string | null, action: string): void;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => unknown };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: { call(method: string, path: string, body?: unknown): Promise<Answer> }) => { load(mode: string): Promise<Answer> } };
const { OnlineRun, withKept, LOG_ROOM, KEPT_MOST } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): Run;
    ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
  withKept: (log: { header?: unknown; tail?: unknown[] }, notes: Note[]) => { log: { header?: unknown; tail?: unknown[]; kept?: Note[] }; notes: number };
  LOG_ROOM: number;
  KEPT_MOST: number;
};

const STILL = { move: { x: 0, y: 0 } };

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A signed-in player's page and a Softcore run started on it (guardFails.test.ts's). */
async function aRun() {
  const server = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']), REPLAYS: fakeQueue() as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none', REPLAY_BACKGROUND: '1' });
  const { body } = await signIn(server, 'player@example.com', { session: 'bearer' });
  const token = body.session.token!;
  const client = new OnlineClient({
    async call(method, path, sent) {
      const answer = await server.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(sent !== undefined && { body: sent }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load('softcore');
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(client, sync, { cls: 'barbarian', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, start: { kind: 'run' } });
  const play = (ticks: number) => {
    for (let i = 0; i < ticks; i++) run.turn(STILL);
    server.advance((ticks / 30) * 1000);
  };
  const object = () => [...server.accounts.objects.values()].find((o) => o.storage.db.prepare("SELECT name FROM sqlite_master WHERE name = 'runs'").get())!;
  /** Each batch's log as the server keeps it (runs.ts turns_all, which the run's R2 archive is written from). */
  const logs = () => (object().storage.db.prepare('SELECT log FROM turns_all WHERE run = ? AND tail = 0 ORDER BY n').all(run.ticket.run) as { log: string | null }[]).map((r) => (r.log ? JSON.parse(r.log) : null));
  return { server, run, play, logs, object };
}

describe("an online run's LOOT FILTER decisions in its batches' logs (HOR-8711)", () => {
  it('each decision goes with the next batch at its tick, with the tab copy measured against or none, and once only', async () => {
    const { run, play, logs } = await aRun();
    play(120);
    // A player's Beast: a War Spike measured against the tab's one-hand copy and sold; a Band with none kept, picked up.
    run.judged({ id: 'ta8zdkwhmx1sqjw7', name: 'Beast' }, 'ufgun74pmwzzvfd2', 'sell');
    play(30);
    run.judged({ id: 'tninby69mx1h7m3v', name: "Bul-Kathos' Wedding Band" }, null, 'pick');
    play(150);
    await run.send();
    play(300);
    await run.send();
    const [first, second] = logs();
    expect(first.kept).toEqual([
      [120, 'ta8zdkwhmx1sqjw7', 'Beast', 'ufgun74pmwzzvfd2', 'sell'],
      [150, 'tninby69mx1h7m3v', "Bul-Kathos' Wedding Band", null, 'pick'],
    ]);
    // The act's header rides as ever beside them.
    expect(first.header).toEqual({ act: 0, start: { kind: 'run' } });
    // Taken with that batch: none sent again, and a batch with nothing to say carries no log.
    expect(second).toBeNull();
  });

  it("as many as the log's room takes, the rest with the next batch, and never in the header's or the tail's way", () => {
    const note = (i: number): Note => [i, `item${String(i).padStart(12, '0')}`, "Bul-Kathos' Wedding Band", `kept${String(i).padStart(12, '0')}`, 'hidesell'];
    const notes = Array.from({ length: 400 }, (_, i) => note(i));
    const header = { act: 2, start: { kind: 'run' } };
    const { log, notes: taken } = withKept({ header }, notes);
    expect(taken).toBeGreaterThan(100);
    expect(taken).toBeLessThan(400);
    expect(log.kept).toEqual(notes.slice(0, taken));
    expect(JSON.stringify(log).length).toBeLessThanOrEqual(LOG_ROOM);
    // Under the server's own bound on a batch's log (runs.ts readBatch).
    expect(LOG_ROOM).toBeLessThan(16_384);
    // A tail that fills the room alone: no note goes, and the log is as it was.
    const tail = Array.from({ length: 500 }, () => ({ game: 'stop', args: ['pause'] }));
    const full = withKept({ header, tail }, notes);
    expect(full.notes).toBe(0);
    expect(full.log).toEqual({ header, tail });
    // None to say: the log as it was.
    expect(withKept({ header }, [])).toEqual({ log: { header }, notes: 0 });
  });

  it('a run whose batches cannot go keeps its first decisions, not every one', async () => {
    const { run, play, logs } = await aRun();
    for (let i = 0; i < KEPT_MOST + 50; i++) run.judged({ id: `i${i}`, name: 'Steelrend' }, null, 'pick');
    play(300);
    await run.send();
    const sent = logs()[0].kept as Note[];
    expect(sent[0][1]).toBe('i0');
    expect(sent.length).toBeLessThan(KEPT_MOST);
  });

  it('a run whose batches carried them is replayed as one whose batches did not: its job holds none of them', async () => {
    const jobOf = async (judging: boolean) => {
      const { server, run, play, object } = await aRun();
      play(10);
      if (judging) run.judged({ id: 'ta8zdkwhmx1sqjw7', name: 'Beast' }, 'ufgun74pmwzzvfd2', 'sell');
      play(290);
      await run.send();
      play(300);
      await run.finish('quit');
      const account = server.db.prepare('SELECT id, created FROM accounts').get() as { id: string; created: number };
      const ids = object().storage.db.prepare('SELECT id FROM replay_jobs WHERE run = ?').all(run.ticket.run) as { id: string }[];
      expect(ids.length).toBeGreaterThan(0);
      const answer = await askAccount(server.env, { op: 'replayJob', job: ids[0].id, account, mode: 'softcore', now: server.now } as never);
      const { job } = (await answer.json()) as { job: Record<string, any> };
      const { id: _i, run: _r, account: _a, seed: _s, started: _t, start: _st, acts, ...rest } = job;
      return { rest, acts: acts.map((a: Record<string, any>) => ({ n: a.n, header: a.header, tail: a.tail })), batches: job.batches, text: JSON.stringify(job) };
    };
    const plain = await jobOf(false);
    const judged = await jobOf(true);
    expect(judged.text).not.toMatch(/ufgun74pmwzzvfd2|"kept"/);
    expect(judged.batches).toEqual(plain.batches);
    expect(judged.acts).toEqual(plain.acts);
    expect(judged.rest).toEqual(plain.rest);
  });
});
