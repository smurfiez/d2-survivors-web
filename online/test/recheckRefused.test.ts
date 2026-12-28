// A refused run is asked again by the server itself once its simulation is put again (HOR-7979). On 14-15 Nov a replay
// bug (HOR-7724's checkpoint race) refused honest runs, each held for review, and each held its account's later clears
// "being checked" (HOR-7772's chain): 60 clears of five players, eight hours, till the fix was put on staging and each
// refused run was replayed by hand. Now the hourly sweep asks each refused run again where the simulation it was refused
// on has been put again since, once a version; refused again, it stays refused and its chain held.
//
// The replay box is stood in for as simByCommit.test.ts stands it in: it holds each build it's handed under the name it's
// handed, and here a simulation put with the bug (`bug: true`) parts the run the test names at its first checkpoint, as
// 263c99118's play.ts parted rAb1. Runs are played through the game's own run client against the Worker's handler.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { commitKey, consume, sweepRefused } from '../src/replayer.ts';
import { REASONS } from '../src/replayRules.ts';
import { otherBuild } from '../../tools/replay/start.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';
import { testRecord } from './record.ts';

type Save = Record<string, any>;
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  turn(intent: unknown): void;
  event(kind: string, data?: Record<string, unknown>): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | 'load' | null): void;
  send(): Promise<void>;
  finish(end: string, record?: unknown): Promise<void>;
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
const TIER = 3;
const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const HOUR = 3600_000;
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** The beta's commit, and its simulation as bundle.ts makes it, as far as this reads it: its commit, and the bug or not. */
const A = '263c99118';
const sim = (bug: boolean, put = 1) => JSON.stringify({ commit: A, bug, put });

function server() {
  const RUNS = fakeBucket({});
  const queue = fakeQueue();
  const s = testServer({ RUNS, TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none', ADMIN_KEY: ADMIN });
  const held = new Map<string, string>();
  /** The runs the bug parts, and each job the box played: its run, the name it was handed, and whether it parted. */
  const bugged = new Set<string>();
  const played: { run: string; build: string; parted: boolean }[] = [];
  const before = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    const path = new URL(u).pathname;
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: [...held.keys()], spareJobs: true });
    if (init.method === 'PUT') {
      const name = path.split('/').pop()!;
      if (path.startsWith('/builds/') && !held.has(name)) held.set(name, new TextDecoder().decode(init.body as ArrayBuffer));
      return Response.json({ ok: true });
    }
    const job = JSON.parse(String(init.body)) as ReplayJob;
    const kept = JSON.parse(held.get(job.build)!) as { commit: string; bug: boolean };
    expect(otherBuild(job, kept.commit)).toBeNull();
    const parted = kept.bug && bugged.has(job.run);
    played.push({ run: job.run, build: job.build, parted });
    const last = job.acts.at(-1)!.n;
    const verdict: ReplayVerdict = {
      v: 1,
      id: job.id,
      parted: parted ? { act: last, tick: 900, why: "the world's checksum differs from batch 3's" } : null,
      agreed: parted ? [] : job.acts.map((a) => a.n),
      died: null,
      items: {},
      // A replay that parts made nothing before it here (HOR-9072: what a parted run claimed past it is read against honest play).
      gold: parted ? 0 : 1e9,
      xp: parted ? 0 : 1e9,
      ticks: 0,
      seconds: 1,
      bootSeconds: 1,
      maxRssMB: 600,
    };
    return Response.json(verdict);
  });
  const deliver = async () => {
    for (let i = 0; i < 20 && queue.sent.length; i++) await consume(queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
  };
  const admin = async (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) => {
    const answer = await s.call(method, `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, ...(body && { body: { actor: 'test', ...body } }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const dial = (name: string, value: number | null) => admin('POST', '/replays', { dial: name, value, reason: 'the test' });
  /** A beta update's put of A's simulation (bundle.ts put staging, or --commit-only as on 15 Nov): a new etag each time. */
  const put = async (bug: boolean, n: number) => {
    await RUNS.put('builds/dev.sim.gz', sim(bug, n));
    await RUNS.put(commitKey(A), sim(bug, n));
  };
  return Object.assign(s, { RUNS, queue, held, bugged, played, deliver, admin, dial, put });
}
type Server = ReturnType<typeof server>;

async function player(s: Server, name: string) {
  const { body } = await signIn(s, `${name.toLowerCase()}@example.com`, { session: 'bearer', name });
  const auth = { authorization: `Bearer ${body.session.token!}` };
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      const answer = await s.call(method, path, { headers: { ...auth, 'x-d2s-build': 'dev' }, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const object = () => s.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db;
  return { id: body.account.id as string, auth, client, object };
}
type Player = Awaited<ReturnType<typeof player>>;

async function syncOf(p: Player) {
  const loaded = await p.client.load('softcore');
  return new OnlineSync(p.client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
}

/** A Terror clear of `seconds` on the beta's page, its record sent with its win. Its id. */
async function tierRun(s: Server, p: Player, seconds: number) {
  await s.call('POST', '/v1/save/softcore/smoke-terror', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: TIER } });
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier: TIER, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 4, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' }, build: `preview batch/next ·${A}` });
  for (let left = seconds; left > 0; left -= 30) {
    for (let i = 0; i < Math.min(30, left) * 30; i++) run.turn({ move: { x: 0, y: 0 } });
    s.advance(Math.min(30, left) * 1000);
    if (left > 30) await run.send();
  }
  const id = ticket.run as string;
  const sent = testRecord(CLS, TIER, id) as { hero?: { level?: number; xp?: number; skills?: { id: string; level: number }[] } };
  const hero = sent.hero;
  if (hero && typeof hero.level === 'number') {
    const heroes = (sync.save.heroes ??= {}) as Record<string, any>;
    const self = (heroes[CLS] ??= {});
    self.run = { ...(self.run ?? {}), run: { ...(self.run?.run ?? {}), level: hero.level, xp: hero.xp ?? 0 }, build: { ...(self.run?.build ?? {}), level: hero.level, skills: (hero.skills ?? []).map((k) => ({ id: k.id, level: k.level })) } };
  }
  run.event('boss', { act: 5, last: true, tier: TIER });
  await run.finish('won', sent);
  return id;
}

const proofRow = (s: Server, run: string) => (s.db.prepare('SELECT proof FROM board_runs WHERE id = ?').get(run) as { proof: string } | undefined)?.proof;
async function onBoard(s: Server, run: string) {
  const body = (await (await s.call('GET', `/v1/lb/boards/tier-${TIER}?class=${CLS}`, { headers: { 'x-d2s-build': '' } })).json()) as { rows?: { id: string }[] };
  return (body.rows ?? []).some((r) => r.id === run);
}
const systemSteps = (s: Server) => s.db.prepare("SELECT action, run, reason FROM moderation WHERE actor = 'system'").all() as { action: string; run: string; reason: string }[];

/**
 * A clear refused by the bug and held for review (another player refused within the hour, as on 14 Nov), and the same
 * player's faster clear after it waiting "being checked" behind it.
 */
async function heldBehind(s: Server) {
  await s.put(true, 1);
  const p = await player(s, 'Gheed');
  await s.dial('hero-acts', 0);
  s.db.prepare("INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?, 'replays', 'refused', 'aOtheraccount00000000x', 'softcore', 'rOther0000000000', 'run rOther act 4: checksum')").run(s.now - 600_000);
  const refused = await tierRun(s, p, 90);
  s.bugged.add(refused);
  await s.deliver();
  expect(proofRow(s, refused)).toBe('refused');
  // A cheat's signal in its statistics (HOR-9072): a mismatch with none and within honest play no longer holds the clear
  // behind it, which here waits on the recheck.
  expect(p.object().prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['regular inputs']), refused).changes).toBe(1);
  const later = await tierRun(s, p, 60);
  await s.deliver();
  expect(proofRow(s, later)).toBe('checking');
  expect(await onBoard(s, later)).toBe(false);
  return { p, refused, later };
}

describe('a refused run is asked again by the server itself once its simulation is put again (HOR-7979)', () => {
  it('refused on A, A put again with the fix (B): proven with no hand on it, and the later clear behind it ranks', async () => {
    const s = server();
    const { p, refused, later } = await heldBehind(s);
    // Nothing put since: the sweep asks nothing of it, however often it runs.
    s.advance(HOUR);
    expect(await sweepRefused(s.env, s.now)).toMatchObject({ asked: 0 });
    // The fix put (15 Nov's --commit-only): the next hourly sweep asks it again, by itself, logged as the system's step.
    await s.put(false, 2);
    s.advance(HOUR);
    expect(await sweepRefused(s.env, s.now)).toMatchObject({ asked: 1 });
    expect(systemSteps(s)).toEqual([{ action: 'replay-run', run: refused, reason: expect.stringContaining('was put again') }]);
    // Behind every job a player waits on (a chain's, a backlog's, an item's, a climb's): the box may be the bottleneck.
    const asked = p.object().prepare("SELECT priority FROM replay_jobs WHERE run = ? AND state = 'queued'").all(refused) as { priority: number }[];
    expect(asked.length).toBeGreaterThan(0);
    for (const job of asked) expect(job.priority).toBeLessThan(REASONS.chain);
    expect(s.queue.sent.every((m) => ((m.body as { priority?: number }).priority ?? 0) < REASONS.chain)).toBe(true);
    await s.deliver();
    const plays = s.played.filter((x) => x.run === refused);
    expect(plays.map((x) => x.parted)).toEqual([true, false]);
    expect(plays[0].build).not.toBe(plays[1].build);
    expect(proofRow(s, refused)).toBe('proven');
    expect(proofRow(s, later)).toBe('proven');
    expect(await onBoard(s, later)).toBe(true);
    // Proven, it's asked no more.
    s.advance(HOUR);
    expect(await sweepRefused(s.env, s.now)).toMatchObject({ asked: 0 });
    // No moderator's step: only the system's.
    expect(s.db.prepare("SELECT COUNT(*) AS n FROM moderation WHERE actor NOT IN ('replays', 'system') AND action != 'replays'").get()).toEqual({ n: 0 });
  });

  it('refused again on B: never asked again on B, its chain still held; asked once more only on a later put', async () => {
    const s = server();
    const { refused, later } = await heldBehind(s);
    // B: put again, still with the bug.
    await s.put(true, 2);
    s.advance(HOUR);
    expect(await sweepRefused(s.env, s.now)).toMatchObject({ asked: 1 });
    await s.deliver();
    expect(proofRow(s, refused)).toBe('refused');
    // Every later sweep, and the next day's daily round, ask nothing of it on B.
    for (let h = 0; h < 30; h++) {
      s.advance(HOUR);
      expect(await sweepRefused(s.env, s.now)).toMatchObject({ asked: 0 });
    }
    await s.deliver();
    expect(s.played.filter((x) => x.run === refused)).toHaveLength(2);
    expect(systemSteps(s)).toHaveLength(1);
    expect(proofRow(s, refused)).toBe('refused');
    expect(proofRow(s, later)).toBe('checking');
    // A third put (C) with the fix: asked once on it, proven, and the clear behind it ranks.
    await s.put(false, 3);
    s.advance(HOUR);
    expect(await sweepRefused(s.env, s.now)).toMatchObject({ asked: 1 });
    await s.deliver();
    expect(proofRow(s, refused)).toBe('proven');
    expect(proofRow(s, later)).toBe('proven');
  });

  it("a refusal from before its verdict named a simulation: asked once by the daily round, where a later clear waits behind it", async () => {
    const s = server();
    const { p, refused, later } = await heldBehind(s);
    // As a verdict judged before HOR-7979 kept it: no simulation.
    for (const row of p.object().prepare('SELECT id, verdict FROM replay_jobs WHERE run = ? AND verdict IS NOT NULL').all(refused) as { id: string; verdict: string }[]) {
      const v = JSON.parse(row.verdict) as Record<string, unknown>;
      delete v.simulation;
      delete v.simulationKey;
      p.object().prepare('UPDATE replay_jobs SET verdict = ? WHERE id = ?').run(JSON.stringify(v), row.id);
    }
    await s.put(false, 2);
    // The day's first sweep is its daily round: asked once, proven.
    s.advance(HOUR);
    expect(await sweepRefused(s.env, s.now)).toMatchObject({ asked: 1 });
    expect(systemSteps(s)[0].reason).toContain('daily');
    await s.deliver();
    expect(proofRow(s, refused)).toBe('proven');
    expect(proofRow(s, later)).toBe('proven');
  });
});
