// HOR-8849's second look (2 Dec): honest online runs refused in streaks a page's session long, and the lead suspect is
// the hero's gear timings, null on the page till gear.json and her class's manifest are in (gear.ts playTimings) where
// the replay has them from tick 0. Each batch's log now carries the act as the page plays it (`diag`, pageSession.ts
// actDiag: her timings at the act's first tick and the tick they changed at, the catch-up ticks, the page's loads of the
// manifests, its age and runs) for a moderator to read beside a refusal. No checksum holds it and no replay reads it.
// Its third look (3 Dec): the refused runs replay exactly as the box replays them, art, frames and timings apart, so the
// page's own world is what's left to see. The diag also carries the world's checksum every TRAIL_EVERY ticks of the act
// (`trail`, run.ts trailed), and the box's replay sets its own world's against it: its refusal names the first stretch
// of 150 ticks (5 seconds) where the two worlds parted, a trace's start. A player's app's job never carries it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askAccount } from '../src/account.ts';
import { trailApart, trailWindow } from '../src/batchCheck.ts';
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
  diag: () => unknown;
  trailed(sum: () => number): void;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => unknown };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: { call(method: string, path: string, body?: unknown): Promise<Answer> }) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): Run;
    ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
};

const STILL = { move: { x: 0, y: 0 } };

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A signed-in player's page and a Softcore run started on it (keptNotes.test.ts's). */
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

const DIAG = { ticks: 300, timed: false, flip: 212, catchUp: 41, gear: [1, 0, 0], cls: [2, 1, 0], up: 734, runs: 3 };

describe("the act as the page plays it, in each batch's log (HOR-8849)", () => {
  it('goes with every batch beside the header, and the server keeps it as sent', async () => {
    const { run, play, logs } = await aRun();
    let ticks = 0;
    run.diag = () => ({ ...DIAG, ticks });
    play(300);
    ticks = 300;
    await run.send();
    play(300);
    ticks = 600;
    await run.send();
    const [first, second] = logs();
    expect(first).toEqual({ header: { act: 0, start: { kind: 'run' } }, diag: { ...DIAG, ticks: 300 } });
    // A batch with nothing else to say carries it alone.
    expect(second).toEqual({ diag: { ...DIAG, ticks: 600 } });
  });

  it('a run whose batches carried it is replayed as one whose batches did not: its job holds none of it', async () => {
    const jobOf = async (noting: boolean) => {
      const { server, run, play, object } = await aRun();
      if (noting) run.diag = () => DIAG;
      play(300);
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
    const noted = await jobOf(true);
    expect(noted.text).not.toMatch(/"diag"|catchUp/);
    expect(noted.batches).toEqual(plain.batches);
    expect(noted.acts).toEqual(plain.acts);
    expect(noted.rest).toEqual(plain.rest);
  });
});

describe("the world's checksum every 150 ticks, in the diag (HOR-8849's trail)", () => {
  /** Ticks played, the world's checksum taken as the game takes it after every 150th tick of the act (Game.ts). */
  const playTrailed = (run: Run, play: (ticks: number) => void, from: number, ticks: number, sums: number[]) => {
    for (let t = from + 1; t <= from + ticks; t++) {
      play(1);
      if (t % 150 === 0) run.trailed(() => sums.shift()!);
    }
  };

  it('goes with the batch whose ticks it was taken in, about 25 numbers a long one, and the server keeps it', async () => {
    const { run, play, logs } = await aRun();
    playTrailed(run, play, 0, 400, [0xa1, 0xa2]);
    await run.send();
    playTrailed(run, play, 400, 3613, Array.from({ length: 30 }, (_, i) => 0xb0 + i));
    await run.send();
    const [first, second] = logs();
    expect(first).toEqual({ header: { act: 0, start: { kind: 'run' } }, diag: { trail: { from: 150, sums: [0xa1, 0xa2] } } });
    // A player's act 2 batch, 3,613 ticks: 24 checksums, the first at the act's 450th tick.
    expect(second.diag.trail.from).toBe(450);
    expect(second.diag.trail.sums).toEqual(Array.from({ length: 24 }, (_, i) => 0xb0 + i));
    expect(JSON.stringify(second.diag).length).toBeLessThan(400);
  });

  it("sits beside the act's diag, and a batch with none of its ticks carries none", async () => {
    const { run, play, logs } = await aRun();
    run.diag = () => DIAG;
    playTrailed(run, play, 0, 150, [7]);
    await run.send();
    playTrailed(run, play, 150, 100, []);
    await run.send();
    const [first, second] = logs();
    expect(first.diag).toEqual({ ...DIAG, trail: { from: 150, sums: [7] } });
    expect(second).toEqual({ diag: DIAG });
  });

  it("is the box's job's to read, never a player's app's", async () => {
    const { server, run, play, object } = await aRun();
    playTrailed(run, play, 0, 300, [0xc1, 0xc2]);
    await run.send();
    play(300);
    await run.finish('quit');
    const account = server.db.prepare('SELECT id, created FROM accounts').get() as { id: string; created: number };
    const ids = object().storage.db.prepare('SELECT id FROM replay_jobs WHERE run = ?').all(run.ticket.run) as { id: string }[];
    const jobFor = async (op: 'replayJob' | 'playerJob') => ((await (await askAccount(server.env, { op, job: ids[0].id, account, mode: 'softcore', now: server.now } as never)).json()) as { job: Record<string, any> | null }).job;
    const box = await jobFor('replayJob');
    expect(box!.batches[0].trail).toEqual({ from: 150, sums: [0xc1, 0xc2] });
    expect(box!.batches[1].trail).toBeUndefined();
    const player = await jobFor('playerJob');
    expect(player).not.toBeNull();
    expect(JSON.stringify(player)).not.toMatch(/trail/);
  });
});

describe("the box's replay names the first stretch where the worlds parted (HOR-8849's trail)", () => {
  const batch = (from: number, sums: number[]) => ({ trail: { from, sums } });

  it('the last tick both worlds agreed at and the first they differed at', () => {
    const page = [batch(150, [1, 2, 3]), batch(600, [4, 5])];
    const replay = new Map([[150, 1], [300, 2], [450, 3], [600, 4], [750, 9]]);
    expect(trailWindow(page, replay, 0, 900)).toEqual([600, 750]);
    // Apart from the first: from the act's first tick.
    expect(trailWindow(page, new Map([[150, 8]]), 0, 900)).toEqual([0, 150]);
  });

  it('agreed at every one: from the last to the checkpoint that parted', () => {
    expect(trailWindow([batch(150, [1, 2])], new Map([[150, 1], [300, 2]]), 0, 413)).toEqual([300, 413]);
  });

  it('only ticks up to the checkpoint, and none from a job that carries no trail', () => {
    expect(trailWindow([batch(150, [1, 2])], new Map([[150, 1], [300, 7]]), 0, 200)).toEqual([150, 200]);
    expect(trailWindow([{}, {}], new Map([[150, 1]]), 0, 900)).toBeNull();
    expect(trailWindow([batch(150, [1])], new Map(), 0, 900)).toBeNull();
  });

  // HOR-9300, HOR-9034 (10 Dec): a refusal at a press or a stand ("no gear screen to press collectAll on", "stands in
  // 'levelUp'") came 150 ticks or more after the worlds had already parted, the next checksum not yet due: the trail
  // names that stretch, and only where a tick of it up to the refusal differs.
  it('a refusal that is not a checksum: the stretch only where the worlds were already apart by then', () => {
    const page = [batch(150, [1, 2, 3]), batch(600, [4, 5])];
    expect(trailApart(page, new Map([[150, 1], [300, 2], [450, 3], [600, 4], [750, 9]]), 0, 800)).toEqual([600, 750]);
    // Apart at the refusal's own tick still counts: the world it pressed in was already the other one.
    expect(trailApart(page, new Map([[150, 1], [300, 2], [450, 9]]), 0, 450)).toEqual([300, 450]);
    // Apart only after it, or agreeing at every one up to it: nothing to say, the refusal is its own.
    expect(trailApart(page, new Map([[150, 1], [300, 2], [450, 9]]), 0, 449)).toBeNull();
    expect(trailApart(page, new Map([[150, 1], [300, 2]]), 0, 900)).toBeNull();
    expect(trailApart([{}, {}], new Map([[150, 1]]), 0, 900)).toBeNull();
  });
});
