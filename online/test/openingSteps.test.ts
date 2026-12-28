// HOR-9268: four accounts' AFK REPLAY loops are refused, every sampled run apart in act 2's
// first 150 ticks with every part apart, and HOR-8849's trail (the world's checksum every 150 ticks) names only that
// stretch: which part moved first, and when, it can't say. So each act's first batch now carries its opening steps too
// (`diag.steps`, run.ts stepSums): the world's checksum by part at the act's start and after every 10th tick of it up to
// the 150th, and the box's replay takes its own at the same ticks (play.ts). Once a checkpoint has parted, its refusal
// names the first part and 10-tick step apart ("first apart 30 ticks into the act at tick 3330, in monsters"). It's
// read alone: it proves nothing and refuses nothing, and a batch from a build before it, carrying none, is replayed as
// ever. A player's app's job never carries it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askAccount } from '../src/account.ts';
import { CHECK_PARTS, STEP_EVERY, STEP_UPTO, STEPS_MOST, stepHex, stepParts, stepsApart, stepsIn, stepsLine, type StepTrail } from '../src/batchCheck.ts';
import { readWhy } from '../../tools/replay/why.ts';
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
  stepSums(actTick: number, parts: () => readonly number[]): void;
}
type StepTaken = [owner: number, tick: number, hex: string];

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => unknown };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: { call(method: string, path: string, body?: unknown): Promise<Answer> }) => { load(mode: string): Promise<Answer> } };
const { OnlineRun, stepsFor, LOG_ROOM } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): Run;
    ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
  stepsFor(taken: readonly StepTaken[], from: number, to: number): StepTrail | null;
  LOG_ROOM: number;
};

const STILL = { move: { x: 0, y: 0 } };

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A signed-in player's page and a Softcore run started on it (actDiag.test.ts's). */
async function aRun(header: unknown = { act: 0, start: { kind: 'run' } }) {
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
  run.actHeader(header);
  const object = () => [...server.accounts.objects.values()].find((o) => o.storage.db.prepare("SELECT name FROM sqlite_master WHERE name = 'runs'").get())!;
  const logs = () => (object().storage.db.prepare('SELECT log FROM turns_all WHERE run = ? AND tail = 0 ORDER BY n').all(run.ticket.run) as { log: string | null }[]).map((r) => (r.log ? JSON.parse(r.log) : null));
  const jobFor = async (op: 'replayJob' | 'playerJob') => {
    const account = server.db.prepare('SELECT id, created FROM accounts').get() as { id: string; created: number };
    const ids = object().storage.db.prepare('SELECT id FROM replay_jobs WHERE run = ?').all(run.ticket.run) as { id: string }[];
    expect(ids.length).toBeGreaterThan(0);
    return ((await (await askAccount(server.env, { op, job: ids[0].id, account, mode: 'softcore', now: server.now } as never)).json()) as { job: Record<string, any> | null }).job;
  };
  return { server, run, logs, jobFor };
}

/** The world's parts at the act's tick `t`, as a test's world: each part its own number, `moved` from `apart` on. */
const partsAt = (t: number, apart = Infinity, moved: readonly number[] = []) => CHECK_PARTS.map((_, i) => (0x1000 * (i + 1) + t + (t >= apart && moved.includes(i) ? 0xbad : 0)) >>> 0);

/**
 * Ticks played as Game.ts update plays them: the act's start read before its first tick (act tick 0), then a turn a tick,
 * and the parts read after every STEP_EVERY-th tick up to STEP_UPTO.
 */
function playStepped(run: Run, server: { advance(ms: number): void }, from: number, ticks: number, parts = (t: number) => partsAt(t)) {
  for (let t = from; t < from + ticks; t++) {
    if (t === 0) run.stepSums(0, () => parts(0));
    run.turn(STILL);
    server.advance(1000 / 30);
    const done = t + 1;
    if (done <= STEP_UPTO && done % STEP_EVERY === 0) run.stepSums(done, () => parts(done));
  }
}

describe("the act's opening steps, in its first batch's diag (HOR-9268)", () => {
  it("the act's start and every 10th tick to the 150th, 16 steps of nine parts, in about 1.2 KB the server keeps", async () => {
    const { server, run, logs } = await aRun();
    playStepped(run, server, 0, 400);
    await run.send();
    playStepped(run, server, 400, 300);
    await run.send();
    const [first, second] = logs();
    expect(first.header).toEqual({ act: 0, start: { kind: 'run' } });
    expect(first.diag.steps.from).toBe(0);
    expect(first.diag.steps.sums).toHaveLength(STEPS_MOST);
    expect(first.diag.steps.sums.map(stepParts)).toEqual(Array.from({ length: STEPS_MOST }, (_, i) => partsAt(i * STEP_EVERY)));
    const size = JSON.stringify(first.diag.steps).length;
    expect(size).toBeLessThan(1300);
    // Past the act's 150th tick none are taken: its later batches carry none.
    expect(second?.diag?.steps).toBeUndefined();
  });

  it("split where a batch ends inside them: each batch carries those of its own ticks, the act's start with its first", async () => {
    const { server, run, logs } = await aRun();
    playStepped(run, server, 0, 75);
    await run.send();
    playStepped(run, server, 75, 200);
    await run.send();
    const [first, second] = logs();
    expect(first.diag.steps).toEqual({ from: 0, sums: [0, 10, 20, 30, 40, 50, 60, 70].map((t) => stepHex(partsAt(t))) });
    expect(second.diag.steps).toEqual({ from: 80, sums: [80, 90, 100, 110, 120, 130, 140, 150].map((t) => stepHex(partsAt(t))) });
  });

  it("an act begun where the last batch ended: its start goes with the batch that carries the act's first tick", () => {
    // Act 2 began at the run's tick 3953, where act 1's last batch ended (its start read before its first tick).
    const taken: StepTaken[] = [[3954, 3953, 'a'], [3963, 3963, 'b'], [3973, 3973, 'c']];
    expect(stepsFor(taken, 0, 3953)).toBeNull();
    expect(stepsFor(taken, 3953, 4800)).toEqual({ from: 3953, sums: ['a', 'b', 'c'] });
  });

  it("never costs a batch its room: a log too full for them goes without", async () => {
    // An act's header near the log's room (16,384 characters the server takes, LOG_ROOM kept).
    const header = { act: 0, start: { kind: 'run' }, pad: 'x'.repeat(LOG_ROOM - 1000) };
    const { server, run, logs } = await aRun(header);
    playStepped(run, server, 0, 200);
    await run.send();
    const [first] = logs();
    expect(first.header).toEqual(header);
    expect(first.diag?.steps).toBeUndefined();
    expect(JSON.stringify(first).length).toBeLessThanOrEqual(LOG_ROOM);
  });

  it("is the box's job's to read, never a player's app's; and a run without them is replayed as before", async () => {
    const jobs = async (stepping: boolean) => {
      const { server, run, jobFor } = await aRun();
      if (stepping) playStepped(run, server, 0, 300);
      else for (let t = 0; t < 300; t++) (run.turn(STILL), server.advance(1000 / 30));
      await run.send();
      for (let t = 0; t < 300; t++) (run.turn(STILL), server.advance(1000 / 30));
      await run.finish('quit');
      return { box: (await jobFor('replayJob'))!, player: await jobFor('playerJob') };
    };
    const stepped = await jobs(true);
    expect(stepped.box.batches[0].steps.from).toBe(0);
    expect(stepped.box.batches[0].steps.sums).toHaveLength(STEPS_MOST);
    expect(stepped.box.batches[1].steps).toBeUndefined();
    expect(stepped.player).not.toBeNull();
    expect(JSON.stringify(stepped.player)).not.toMatch(/steps/);
    // A build before it (no steps): its job is the one it always was, the same batches less the steps.
    const plain = await jobs(false);
    const bare = (job: Record<string, any>) => job.batches.map(({ steps: _s, ...b }: Record<string, unknown>) => b);
    expect(plain.box.batches.some((b: Record<string, unknown>) => 'steps' in b)).toBe(false);
    expect(bare(plain.box)).toEqual(bare(stepped.box));
  });
});

describe('a batch log\'s steps as the server reads them (stepsIn)', () => {
  const log = (steps: unknown) => JSON.stringify({ diag: { steps } });
  it('takes the game\'s, and nothing that isn\'t them', () => {
    const steps = { from: 30, sums: [stepHex(partsAt(30)), stepHex(partsAt(40))] };
    expect(stepsIn(log(steps))).toEqual(steps);
    expect(stepsIn(null)).toBeNull();
    expect(stepsIn('not json')).toBeNull();
    expect(stepsIn(log({ from: -1, sums: steps.sums }))).toBeNull();
    expect(stepsIn(log({ from: 30, sums: [] }))).toBeNull();
    expect(stepsIn(log({ from: 30, sums: ['zz'] }))).toBeNull();
    expect(stepsIn(log({ from: 30, sums: [stepHex(partsAt(30)).slice(8)] }))).toBeNull();
    expect(stepsIn(log({ from: 30, sums: Array(STEPS_MOST + 1).fill(stepHex(partsAt(0))) }))).toBeNull();
    expect(stepParts(stepHex([0, 1, 0xffffffff, 0x80000000, 5, 6, 7, 8, 9]))).toEqual([0, 1, 0xffffffff, 0x80000000, 5, 6, 7, 8, 9]);
  });
});

describe("the box's replay names the first part and 10-tick step apart (HOR-9268)", () => {
  /** The page's batches' steps for an act begun at the run's tick `from`, split across two batches at the 70th. */
  const pageSteps = (from: number) => {
    const ticks = Array.from({ length: STEPS_MOST }, (_, i) => i * STEP_EVERY);
    return [
      { steps: { from, sums: ticks.filter((t) => t <= 70).map((t) => stepHex(partsAt(t))) } },
      { steps: { from: from + 80, sums: ticks.filter((t) => t > 70).map((t) => stepHex(partsAt(t))) } },
    ];
  };
  /** The replay's own steps, its world perturbed from the act's tick `apart` on in the parts `moved`. */
  const replayed = (from: number, apart: number, moved: number[]) => new Map(Array.from({ length: STEPS_MOST }, (_, i) => [from + i * STEP_EVERY, partsAt(i * STEP_EVERY, apart, moved)] as [number, number[]]));

  it('a replay perturbed in the monsters 30 ticks into the act: monsters, at that step, every step before agreeing', () => {
    const monsters = CHECK_PARTS.indexOf('monsters');
    const apart = stepsApart(pageSteps(3953), replayed(3953, 30, [monsters]), 7000);
    expect(apart).toMatchObject({ tick: 3983, parts: ['monsters'] });
    expect(apart!.steps.slice(0, 4)).toEqual([[3953, []], [3963, []], [3973, []], [3983, ['monsters']]]);
    expect(stepsLine(apart!, 3953)).toBe(', first apart 30 ticks into the act at tick 3983, in monsters');
  });

  it('what moved first and what followed, in order: the hero at 110, then the monsters and the floor', () => {
    const [heroes, monsters, floor] = (['heroes', 'monsters', 'floor'] as const).map((p) => CHECK_PARTS.indexOf(p));
    const page = pageSteps(0);
    const mine = replayed(0, 110, [heroes]);
    for (const t of [130, 140, 150]) mine.set(t, partsAt(t, 110, [heroes, monsters, floor]));
    const apart = stepsApart(page, mine, 900)!;
    expect(apart).toMatchObject({ tick: 110, parts: ['heroes'] });
    expect(apart.steps.filter(([, p]) => p.length)).toEqual([[110, ['heroes']], [120, ['heroes']], [130, ['heroes', 'monsters', 'floor']], [140, ['heroes', 'monsters', 'floor']], [150, ['heroes', 'monsters', 'floor']]]);
    expect(stepsLine(apart, 0)).toBe(', first apart 110 ticks into the act at tick 110, in heroes');
  });

  it("apart at the act's start, every part", () => {
    const all = CHECK_PARTS.map((_, i) => i);
    const apart = stepsApart(pageSteps(600), replayed(600, 0, all), 900)!;
    expect(apart.tick).toBe(600);
    expect(apart.parts).toEqual([...CHECK_PARTS]);
    expect(stepsLine(apart, 600)).toBe(", first apart at the act's start, tick 600, in every part");
    expect(stepsLine({ tick: 650, parts: ['heroes', 'build', 'monsters'] }, 600)).toBe(', first apart 50 ticks into the act at tick 650, in heroes, build and monsters');
  });

  it('none where every step agreed, past the checkpoint, or none to compare (a build before it)', () => {
    expect(stepsApart(pageSteps(0), replayed(0, Infinity, []), 900)).toBeNull();
    // Apart only at 120, but the checkpoint that parted is at 100: not read.
    expect(stepsApart(pageSteps(0), replayed(0, 120, [0]), 100)).toBeNull();
    expect(stepsApart([{}, {}], replayed(0, 0, [0]), 900)).toBeNull();
    expect(stepsApart(pageSteps(0), new Map(), 900)).toBeNull();
  });

  it("said before the bracket, the refusal's batch and parts still read as ever (why.ts)", () => {
    const apart = stepsApart(pageSteps(0), replayed(0, 30, [CHECK_PARTS.indexOf('missiles'), CHECK_PARTS.indexOf('monsters')]), 3953)!;
    const why = `act 2: the world's checksum differs from batch 2's, apart between ticks 0 and 150${stepsLine(apart, 0)} (clock, heroes, monsters; kills 6682 sent, 6521 replayed)`;
    expect(why).toContain('first apart 30 ticks into the act at tick 30, in monsters and missiles (');
    expect(readWhy(why)).toMatchObject({ kind: 'checksum', act: 2, batch: 2, parts: ['clock', 'heroes', 'monsters'] });
  });
});
