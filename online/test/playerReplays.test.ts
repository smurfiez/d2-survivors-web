// Players' desktop apps replaying other players' runs (HOR-8447, playerReplays.ts): the lease, two apps a job, the
// hidden and blind checksums, canaries and the box's path, with fake apps that tell the truth, lie, time out, go idle,
// disagree and collude. A run is played by the game's own run client against the Worker's handler (as replays.test.ts
// does), each batch's checksum the world's at its tick as `worldAt` makes it, so an honest fake app "replays" by naming
// `worldAt` at the ticks its job asks for, and a lying one can only guess. The box is stood in for by URL.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Account } from '../src/accounts.ts';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { forgetKits, KIT_LEASE_GRACE_MS, KIT_LEASE_LONGEST_MS } from '../src/playerKits.ts';
import { consume, pullReplays } from '../src/replayer.ts';
import { AGAIN_PLAYERS_FIRST_MS, DIALS, noteSent, setDial } from '../src/replayCost.ts';
import type { ReplayMessage } from '../src/replays.ts';
import { measure } from '../src/opsCheck.ts';
import { AGAIN_LEAST_MS, LEASE_ANSWER_MS, AGAIN_NEXT_S, AGAIN_NONE_S, AGAIN_OFF_S, APART_MOST, ESTABLISHED_AGREED, ESTABLISHED_AUDITS, ESTABLISHED_MS, established, ESTABLISHED_WAIT_MS, MADE, kindOf, needNow, playersNow, settle, ASKER_STALE_MS, POOL_WINDOW_MS, AUDIT_APART_MOST, CANARY_SHARE, DROPS_AN_HOUR, forPlayer, lease, LEASE_MOST_MS, LEASES_AN_HOUR, netOf, OLDEST_SHARE, pickBlinds, pickHidden, PLAYER_JOB_MS, readVerdict, report, RETRIES_MOST, PARTNER_WAIT_MS, PRUNE_MS, PRUNE_ROUNDS, SECOND_LEAST_MS, SECOND_SPREAD_MS, shareOf, sweepPlayerReplays, verdictsApart, type LeaseAnswer } from '../src/playerReplays.ts';
import { holdPriority, MODERATOR_MOST, PLAYER_PLACE_BANDS, PLAYER_REFUSE_AUDIT, PLAYER_TOP_BAND, PLACES, placePriority, PLAYER_TOP_APPS_BAND, playersMay, REASONS, TERROR_TOP_LEAST, TOP_AUDIT_AFTER, TOP_PLACE_LEAST, TOP_PLACES } from '../src/replayRules.ts';
import { tellState } from '../src/session.ts';
import { fakeBucket, fakeQueue, fakeTables, passHung, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | 'load' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  finish(end: string): Promise<void>;
}
interface Sync {
  version: number;
  save: Save;
}
const { OnlineSync } = (await import('../../src/game/online/sync.ts' as string)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import('../../src/game/online/api.ts' as string)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: Record<string, any> }> } };
const { OnlineRun } = (await import('../../src/game/online/run.ts' as string)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};

const CLS = 'sorceress';
const DATA = 'abc1230000000000';
const ADMIN = 'test-admin-key-of-thirty-two-chars-or-more';
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The world's checksum after `tick` of the run's ticks: what an honest replay finds there, and what the run sent. */
const worldAt = (tick: number) => (Math.imul(tick + 7, 2654435761) ^ 0x5eed) >>> 0;

/** What the stood-in box answers a job with, and the jobs it was handed. */
let box: (job: ReplayJob) => Partial<ReplayVerdict> = () => ({});
let boxJobs: ReplayJob[] = [];

/** A server with the dial at `share`, the box by URL, every run sampled for a replay; `extra`, other vars (HOR-9052's dials). */
function server(share: string, audit = '0', pool = '1', extra: Record<string, string> = {}) {
  boxJobs = [];
  box = () => ({});
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const queue = fakeQueue();
  const s = testServer({ RUNS: runs, TABLES: fakeTables([DATA]), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'all', REPLAY_PLAYER_REPLAYS: share, REPLAY_PLAYER_AUDIT: audit, REPLAY_PLAYER_POOL: pool, ADMIN_KEY: ADMIN, ...extra });
  const before = globalThis.fetch;
  const held = new Set(['dev']);
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    const path = new URL(u).pathname;
    // Its two slots full while players lease (HOR-8473: a job below a place waits parked in D1 for room, where apps lease
    // it), free as the test delivers.
    if (path === '/health') return Response.json({ packs: [DATA], builds: [...held], workers: 2, running: busy ? 2 : 0, waiting: 0 });
    if (init.method === 'PUT' && path.startsWith('/builds/')) {
      held.add(path.slice('/builds/'.length));
      return Response.json({ ok: true });
    }
    if (path === '/replay') {
      const job = JSON.parse(String(init.body)) as ReplayJob;
      boxJobs.push(job);
      return Response.json({ ...honest(job), id: job.id, ...box(job) });
    }
    return new Response('no', { status: 404 });
  });
  let busy = true;
  /** The queue delivered while the box is full (HOR-8473): each job's first message parks it in D1, where apps lease it. */
  const park = async () => {
    for (let i = 0; i < 20 && queue.sent.length; i++) await consume(queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
  };
  /**
   * The box free: what's parked and ready pulled (the five-minute cron's), and the queue delivered till it's empty; the
   * box full again after. Before HOR-8473 a job's message stayed on the queue and the box played it as it came.
   */
  const deliver = async () => {
    busy = false;
    for (let i = 0; i < 20; i++) {
      if (!queue.sent.length) await pullReplays(s.env, s.now, true);
      if (!queue.sent.length) break;
      await consume(queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
    }
    busy = true;
  };
  /** The box free for one pull: what's parked and ready sent, left on the queue. */
  const pull = async () => {
    busy = false;
    await pullReplays(s.env, s.now, true);
    busy = true;
  };
  return Object.assign(s, { queue, park, deliver, pull });
}
type Server = ReturnType<typeof server>;

/** An account signed in on `s`: its token, its D1 row, and its calls. */
let nets = 0;
async function account(s: Server, address: string) {
  const { body } = await signIn(s, address, { session: 'bearer' });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const row = () => s.db.prepare('SELECT * FROM accounts WHERE id = ?').get(body.account.id) as unknown as Account;
  // Each account on a network of its own: a job's two leases go to two (playerReplays.ts netOf).
  const ip = `198.51.${(nets += 1)}.7`;
  return { id: body.account.id, token, auth, row, ip };
}
type Who = Awaited<ReturnType<typeof account>>;

/**
 * A Softcore run of one act played by `who`, `batches` batches of 30 s and its death after: its job sampled for a replay.
 * Each batch's checksum is `worldAt` its tick. `gold`: what its first batch claims she found.
 */
async function playRun(s: Server, who: Who, { batches = 5, gold = 0 } = {}) {
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      const answer = await s.call(method, path, { headers: who.auth, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load('softcore');
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: DATA });
  const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  let tick = 0;
  run.sum = () => worldAt(tick);
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  for (let b = 0; b < batches; b++) {
    for (let i = 0; i < 30 * 30; i++) {
      run.turn({ move: { x: 0, y: 0 } });
      tick++;
    }
    s.advance(30_000);
    if (b === 0 && gold) sync.save.gold += gold;
    await run.send();
  }
  await run.finish('death');
  await s.park();
  return { run: run.ticket.run as string, ticks: tick };
}

/** An honest replay's verdict on `job`: every act agreed, her death at the run's last tick, each asked tick's world. */
function honest(job: ReplayJob): ReplayVerdict {
  const last = job.batches.at(-1)!;
  const sums = Object.fromEntries((job.sumsAt ?? []).map((t) => [String(t), worldAt(t)]));
  return { v: 1, id: job.id, parted: null, agreed: job.acts.map((a) => a.n), died: last.from + last.count, items: {}, gold: 1e9, xp: 1e9, ticks: last.from + last.count, seconds: 3, bootSeconds: 1, maxRssMB: 500, reach: REACHED, marks: [], lastBosses: [], codexes: [], ...(job.sumsAt && { sums }) };
}

/** What an honest replay of these runs reached: every key the run's saves claim (runPatch.ts progressOf), past them. */
const REACHED = Object.fromEntries(['level', 'stats', 'skills', 'tomes', 'unlocked', 'baalSlain', 'open', 'best', 'cleared', 'shards', 'wings', 'modPoints', 'quests'].map((k) => [k, 1e9]));

/** Two apps leased one job: the first asks, the job's wait for a second lease passes, the second asks. */
async function pair(s: Server, a: Who, b: Who): Promise<[LeaseAnswer, LeaseAnswer]> {
  const la = await ask(s, a);
  s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
  return [la, await ask(s, b)];
}

/** Who a job's second lease is drawn for (`for`, while it waits for that app) or, once taken, who took it. */
const jobsSecond = (s: Server) => {
  // Once taken, `second_for` keeps who took it with `second_by` null (HOR-8519): drawn for no one any more.
  const j = s.db.prepare('SELECT job, CASE WHEN second_by IS NOT NULL THEN second_for END AS second_for FROM player_jobs').get() as { job: string; second_for: string | null };
  const leased = s.db.prepare("SELECT player FROM player_leases WHERE job = ? ORDER BY leased DESC, rowid DESC LIMIT 1").get(j.job) as { player: string };
  return { for: j.second_for, leasedBy: leased.player };
};

/** The real job a lease is for (the app's job names only its lease). */
const jobOfLease = (s: Server, lease: string) => (s.db.prepare('SELECT job FROM player_leases WHERE lease = ?').get(lease) as { job: string }).job;

/** A fake app's lease through the API, as the desktop app asks. */
async function ask(s: Server, who: Who, data = DATA): Promise<LeaseAnswer> {
  const answer = await s.call('POST', '/v1/replays/lease', { headers: who.auth, body: { data }, ip: who.ip });
  expect(answer.status).toBe(200);
  return (await answer.json()) as LeaseAnswer;
}

/** A fake app's verdict through the API. */
async function tell(s: Server, who: Who, id: string, verdict: Partial<ReplayVerdict>) {
  return s.call('POST', `/v1/replays/lease/${id}`, { headers: who.auth, body: { verdict } });
}

/** The run's proof as its own player's object holds it (the smoke key's whole view). */
async function proofOf(s: Server, who: Who, run: string) {
  return (await (await s.call('GET', `/v1/run/softcore/${run}`, { headers: { ...who.auth, 'x-d2s-smoke': 'test-smoke-key' } })).json()) as Record<string, any>;
}

const rows = (s: Server, sql: string, ...args: (string | number)[]) => s.db.prepare(sql).all(...args) as Record<string, any>[];

/**
 * Two asks at once (HOR-8498), as two apps asking in the same moment on live: each lease's reads all made before either
 * writes one, the D1 batch that writes a lease held till both have come to theirs (or one ask is done without one).
 */
async function atOnce<T>(s: Server, asks: [() => Promise<T>, () => Promise<T>]): Promise<[T, T]> {
  const batch = s.env.DB.batch.bind(s.env.DB);
  const waiting: (() => void)[] = [];
  let arrived = 0;
  const open = () => waiting.splice(0).forEach((go) => go());
  s.env.DB.batch = (async (statements: { sql: string }[]) => {
    if (arrived < 2 && statements.some((st) => st.sql.includes('INSERT INTO player_leases'))) {
      arrived++;
      await new Promise<void>((go) => {
        waiting.push(go);
        if (arrived >= 2) open();
      });
    }
    return batch(statements as unknown as D1PreparedStatement[]);
  }) as unknown as typeof s.env.DB.batch;
  const done = <R>(p: Promise<R>) => p.finally(() => ((arrived = 2), open()));
  try {
    return await Promise.all([done(asks[0]()), done(asks[1]())]);
  } finally {
    s.env.DB.batch = batch;
  }
}

/** The ticks a job's row (or a canary's) keeps for its leases to name: its hidden one and each held-back batch's. */
const ticksKept = (row: { hidden: number; blinds: string }) => [row.hidden, ...(JSON.parse(row.blinds) as [number, number][]).map(([t]) => t)].sort((x, y) => x - y);

describe('the dial at 0 (its default)', () => {
  it('leases nothing, reads no session, and the box proves the run exactly as before', async () => {
    const s = server('0');
    const runner = await account(s, 'runner@example.com');
    const app = await account(s, 'app@example.com');
    const { run } = await playRun(s, runner);
    // The job waiting says its build, data and ticks for the lease to read; nothing else changes.
    expect(rows(s, 'SELECT build, data, ticks, kind, reason FROM replay_waiting')).toEqual([{ build: 'dev', data: DATA, ticks: 5 * 900, kind: 'run', reason: 'sample' }]);
    expect(await ask(s, app)).toEqual({ none: true, again: AGAIN_OFF_S });
    // Not even signed in: the answer is the same, before any session is read.
    const bare = await s.call('POST', '/v1/replays/lease', { headers: { 'x-d2s-build': 'dev' }, body: { data: DATA } });
    expect(await bare.json()).toEqual({ none: true, again: AGAIN_OFF_S });
    expect(rows(s, 'SELECT * FROM player_leases')).toEqual([]);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(boxJobs[0].sumsAt).toBeUndefined();
    expect(boxJobs[0].batches.some((b) => b.blind)).toBe(false);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });
});

describe("another app's copy of the game (HOR-9107)", () => {
  it('a lease that says foreign is told to come back in an hour and its app is stopped for good, one line in the log; our own app is leased as ever', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const clone = await account(s, 'clone@example.com');
    const b = await account(s, 'b@example.com');
    await playRun(s, runner);
    const asked = async (who: Who, app?: string) => (await (await s.call('POST', '/v1/replays/lease', { headers: who.auth, body: { data: DATA, ...(app && { app }) }, ip: who.ip })).json()) as LeaseAnswer;
    expect(await asked(clone, 'foreign')).toEqual({ none: true, again: AGAIN_OFF_S });
    expect(s.db.prepare('SELECT stopped IS NOT NULL AS stopped FROM player_replayers WHERE account = ?').get(clone.id)).toEqual({ stopped: 1 });
    // Stopped, it's leased nothing even saying ok; asking foreign again writes no second line.
    expect(await asked(clone, 'ok')).toMatchObject({ none: true });
    await asked(clone, 'foreign');
    expect(s.db.prepare("SELECT actor, run FROM moderation WHERE account = ? AND action = 'foreign-app'").all(clone.id)).toEqual([{ actor: 'replays', run: null }]);
    expect(await asked(b, 'ok')).toHaveProperty('lease');
  });

  it("by its User-Agent (HOR-9112): the clone's app is stopped the same way though it says ok; ours is leased as ever, and a browser's page never read", async () => {
    const s = server('1');
    s.env.FOREIGN_RUNS = 'count';
    const runner = await account(s, 'runner@example.com');
    const clone = await account(s, 'clone@example.com');
    const b = await account(s, 'b@example.com');
    await playRun(s, runner);
    const agent = (name: string, electron: string) => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ${name}/20261204.1 Chrome/152.0.7977.149 Electron/${electron} Safari/537.36`;
    const asked = async (who: Who, headers: Record<string, string>) => (await (await s.call('POST', '/v1/replays/lease', { headers: { ...who.auth, ...headers }, body: { data: DATA, app: 'ok' }, ip: who.ip })).json()) as LeaseAnswer;
    expect(await asked(b, { 'user-agent': agent('D2Survivors', '44.7.1') })).toHaveProperty('lease');
    // A page in an Electron browser sends an Origin: never read.
    expect(await asked(clone, { 'user-agent': agent('AnotherSurvivors', '45.5.0'), origin: 'https://another-site.example' })).not.toEqual({ none: true, again: AGAIN_OFF_S });
    expect(s.db.prepare("SELECT COUNT(*) AS n FROM moderation WHERE action = 'foreign-app'").get()).toEqual({ n: 0 });
    expect(await asked(clone, { 'user-agent': agent('AnotherSurvivors', '45.5.0') })).toEqual({ none: true, again: AGAIN_OFF_S });
    expect(s.db.prepare("SELECT reason FROM moderation WHERE account = ? AND action = 'foreign-app'").all(clone.id)).toEqual([
      { reason: 'its app asked a replay lease from another app (its User-Agent: Electron/45.5.0, app AnotherSurvivors)' },
    ]);
    expect(s.db.prepare('SELECT stopped IS NOT NULL AS stopped FROM player_replayers WHERE account = ?').get(clone.id)).toEqual({ stopped: 1 });
  });
});

describe("a job's account object busy (23 Nov, live)", () => {
  it('passes the job by after PLAYER_JOB_MS, still the players\' and never the box\'s, and leases it once the object answers', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    await playRun(s, runner);
    // The runner's object holds every player's ask for its job in its line, for good.
    let asks = 0;
    s.accounts.before.set(`${runner.id}:softcore`, (op) => {
      if (op !== 'playerJob') return undefined;
      asks += 1;
      return new Promise<void>(() => {});
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    expect(await passHung(ask(s, a), () => asks * PLAYER_JOB_MS)).toEqual({ none: true, again: AGAIN_NEXT_S });
    vi.useRealTimers();
    expect(rows(s, 'SELECT job FROM player_jobs')).toEqual([]);
    s.accounts.before.clear();
    expect(await ask(s, a)).toHaveProperty('lease');
  });

  // 6 Dec, live (HOR-9167): one account's object hung for hours, its jobs at the head of the players' order; the busy
  // object ended every ask that drew one, and players' verdicts fell from ~400 to ~55 every 10 minutes.
  it.each([0, 1])("passes the hung account by for the rest of the ask and leases another's job (runner %i hung)", async (hung) => {
    const s = server('1');
    const runners = [await account(s, 'one@example.com'), await account(s, 'two@example.com')];
    const a = await account(s, 'a@example.com');
    await playRun(s, runners[0]);
    await playRun(s, runners[1]);
    let asks = 0;
    s.accounts.before.set(`${runners[hung].id}:softcore`, (op) => {
      if (op !== 'playerJob') return undefined;
      asks += 1;
      return new Promise<void>(() => {});
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // The first row waiting drawn first: with either runner hung, one of the two cases draws the hung one first.
    const got = await passHung(lease(s.env, a.row(), 'dev', DATA, s.now, () => 0, 1, 'net-a'), () => asks * PLAYER_JOB_MS);
    vi.useRealTimers();
    s.accounts.before.clear();
    if (!('lease' in got)) throw new Error(`no lease: ${JSON.stringify(got)}`);
    expect(rows(s, 'SELECT account FROM player_jobs')).toEqual([{ account: runners[1 - hung].id }]);
  });

  // 9 Dec, live (HOR-9299): R2 GETs of a few runs' logs hung their full 30 s on the box. Each lease passed the job by at
  // PLAYER_JOB_MS and the app asked again, each ask queued one more playerJob in the same object, and each of those ran
  // its own 30 s GET after its asker had gone: one account's own run batches waited behind them for about 8 minutes.
  it('never reads the log for an ask whose lease already passed it by', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    await playRun(s, runner);
    const runs = s.env.RUNS as unknown as ReturnType<typeof fakeBucket>;
    const read = runs.get.bind(runs);
    let reads = 0;
    let answer: () => void = () => {};
    const hung = new Promise<void>((go) => (answer = go));
    // The runner's log GET (not its tail's) hangs till the test lets it answer.
    runs.get = (async (key: string) => {
      if (key.startsWith(`runs/${runner.id}/`) && !key.endsWith('.tail.json')) {
        reads += 1;
        await hung;
      }
      return read(key);
    }) as typeof runs.get;
    let asks = 0;
    s.accounts.before.set(`${runner.id}:softcore`, (op) => void (op === 'playerJob' && (asks += 1)));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const passedBy = async (stuck: () => boolean) => expect(await passHung(ask(s, a), () => (stuck() ? PLAYER_JOB_MS : 0))).toEqual({ none: true, again: AGAIN_NEXT_S });
    // Two asks, both passed by while the first GET hangs: the second's playerJob waits in the object's line.
    await passedBy(() => reads === 1);
    await passedBy(() => asks === 2);
    expect(reads).toBe(1);
    answer();
    for (let i = 0; i < 20; i++) await vi.advanceTimersByTimeAsync(10);
    vi.useRealTimers();
    // The first ran its GET to its end; the second, its asker long gone, read nothing.
    expect(reads).toBe(1);
    runs.get = read as typeof runs.get;
    expect(await ask(s, a)).toHaveProperty('lease');
  });
});

// 5 Dec, live (HOR-9127): the app gives up on its lease ask at 20 s (desktop/online.ts) and asks again ten minutes on;
// the server wrote the lease all the same and, at that next ask, gave it up as "its app asked again". Two in three
// leases ended so or lapsed, each a try of its job's three, and the jobs fell to the box.
describe("a lease whose answer never reached its app (5 Dec, live)", () => {
  const jobRow = (s: Server) => rows(s, 'SELECT state, why, tries, second_for FROM player_jobs')[0];
  it('is handed to the app again at its next ask, the same lease, ticks and time; its verdict settles the job as any', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { run } = await playRun(s, runner);
    // The answer lost on its way: the app never knew of `la`.
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    // Ten minutes on (the app's wait after an ask that failed), it asks again.
    s.advance(10 * 60_000 + 20_000);
    const again = await ask(s, a);
    expect(again).toEqual(la);
    expect(rows(s, 'SELECT lease, state FROM player_leases')).toEqual([{ lease: la.lease, state: 'out' }]);
    expect(jobRow(s)).toEqual({ state: 'open', why: null, tries: 0, second_for: null });
    // And a third time, should that answer be lost too.
    s.advance(60_000);
    expect(await ask(s, a)).toEqual(la);
    expect(jobRow(s)).toMatchObject({ state: 'open', tries: 0 });
    const lb = await ask(s, b);
    if (!('lease' in lb)) throw new Error('no lease');
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, b, lb.lease, honest(lb.job));
    expect(jobRow(s)).toMatchObject({ state: 'proven' });
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
    expect(boxJobs).toEqual([]);
  });

  it("an ask past LEASE_ANSWER_MS writes no lease and no row: the app asks again soon, and is leased the job then", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    await playRun(s, runner);
    // The runner's object answers, but only after the ask's time has passed on the wall.
    let wall = 1_000_000;
    s.accounts.before.set(`${runner.id}:softcore`, (op) => {
      if (op === 'playerJob') wall += LEASE_ANSWER_MS + 1_000;
      return undefined;
    });
    expect(await lease(s.env, a.row(), 'dev', DATA, s.now, Math.random, 1, 'net-a', false, () => wall)).toEqual({ none: true, again: AGAIN_NEXT_S });
    expect(rows(s, 'SELECT lease FROM player_leases')).toEqual([]);
    expect(rows(s, 'SELECT job FROM player_jobs')).toEqual([]);
    s.accounts.before.clear();
    expect(await lease(s.env, a.row(), 'dev', DATA, s.now, Math.random, 1, 'net-a', false, () => wall)).toHaveProperty('lease');
  });

  it("a second lease's ask past LEASE_ANSWER_MS writes none: the job stays drawn for its app, which is leased it at its next ask", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    await playRun(s, runner);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    let wall = 1_000_000;
    s.accounts.before.set(`${runner.id}:softcore`, (op) => {
      if (op === 'playerJob') wall += LEASE_ANSWER_MS + 1_000;
      return undefined;
    });
    expect(await lease(s.env, b.row(), 'dev', DATA, s.now, Math.random, 1, 'net-b', false, () => wall)).toEqual({ none: true, again: AGAIN_NEXT_S });
    expect(rows(s, 'SELECT lease FROM player_leases')).toEqual([{ lease: la.lease }]);
    expect(jobRow(s)).toMatchObject({ state: 'open', tries: 0 });
    s.accounts.before.clear();
    s.advance(60_000);
    const lb = await lease(s.env, b.row(), 'dev', DATA, s.now, Math.random, 1, 'net-b', false, () => wall);
    if (!('lease' in lb)) throw new Error('no second lease');
    expect(jobOfLease(s, lb.lease)).toBe(jobOfLease(s, la.lease));
  });

  it("a lease whose job's object is busy stands, and the app asks again soon", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    await playRun(s, runner);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    s.accounts.before.set(`${runner.id}:softcore`, (op) => {
      if (op === 'playerJob') throw new Error('busy');
      return undefined;
    });
    expect(await ask(s, a)).toEqual({ none: true, again: AGAIN_NEXT_S });
    expect(rows(s, 'SELECT lease, state FROM player_leases')).toEqual([{ lease: la.lease, state: 'out' }]);
    expect(jobRow(s)).toMatchObject({ state: 'open', tries: 0 });
  });

  it('a verdict on a lease given up in the meantime is told so, and the lease stays given up', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    await playRun(s, runner);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    await s.call('POST', `/v1/replays/lease/${la.lease}/drop`, { headers: a.auth, body: {} });
    expect((await tell(s, a, la.lease, honest(la.job))).status).toBe(410);
    expect(rows(s, 'SELECT state, verdict FROM player_leases')).toEqual([{ state: 'dropped', verdict: null }]);
  });
});

describe('two honest apps', () => {
  it('each get the job without its account or run, the same hidden tick and the same held-back batches; agreeing, they prove it and the box plays nothing', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { run } = await playRun(s, runner);
    // Never its own run: the runner's own app is leased nothing.
    expect(await ask(s, runner)).toMatchObject({ none: true });
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    for (const l of [la, lb]) {
      expect(l.job.id).toBe(l.lease);
      expect(l.job.account).toBe('');
      expect(l.job.run).toBe(l.lease);
      expect(JSON.stringify(l.job)).not.toContain(runner.id);
      expect(JSON.stringify(l.job)).not.toContain(run);
      expect(jobOfLease(s, l.lease)).toContain(run);
      // Up to three batches' checksums held back, their checks with them, and the ticks to name: the hidden one and theirs.
      const blind = l.job.batches.filter((x) => x.blind);
      expect(blind).toHaveLength(3);
      for (const x of blind) {
        expect(x).toMatchObject({ sum: null });
        expect(x.check).toBeUndefined();
        expect(l.job.sumsAt).toContain(x.from + x.count);
      }
      expect(l.job.sumsAt).toHaveLength(4);
    }
    const hiddenOf = (l: typeof la) => l.job.sumsAt!.find((t) => !l.job.batches.some((x) => x.blind && x.from + x.count === t));
    expect(hiddenOf(la)).toBe(hiddenOf(lb));
    // The hidden tick: no batch sent a checksum for it.
    expect(la.job.batches.some((x) => x.from + x.count === hiddenOf(la))).toBe(false);
    // The same batches held back in both, so neither job carries what the other must name.
    expect(la.job.batches.map((x) => !!x.blind)).toEqual(lb.job.batches.map((x) => !!x.blind));
    expect((await tell(s, a, la.lease, honest(la.job))).status).toBe(200);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'open' }]);
    expect((await tell(s, b, lb.lease, honest(lb.job))).status).toBe(200);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'proven' }]);
    const proof = await proofOf(s, runner, run);
    expect(proof).toMatchObject({ truth: 'proven' });
    expect(proof.jobs[0]).toMatchObject({ state: 'done' });
    expect(rows(s, 'SELECT * FROM replay_waiting')).toEqual([]);
    expect(rows(s, 'SELECT account, leases, agreed FROM player_replayers ORDER BY leases').map((r) => r.agreed)).toEqual([1, 1]);
    // The box's queue message finds nothing left to play.
    await s.deliver();
    expect(boxJobs).toEqual([]);
  });

  it("agreeing on a run the account object finds wanting, they change nothing: no refusal, the box's to play", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { run } = await playRun(s, runner, { gold: 500 });
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    // Both say she found no gold where the run claims 500: the box would refuse it; players never do.
    await tell(s, a, la.lease, { ...honest(la.job), gold: 0 });
    await tell(s, b, lb.lease, { ...honest(lb.job), gold: 0 });
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'the account object answered players-unproven' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking', hidden: false });
    expect(rows(s, "SELECT * FROM moderation WHERE actor = 'replays'")).toEqual([]);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });
});

describe('apps that lie, time out, go idle, disagree or collude', () => {
  /** A run of `runner`'s waiting, and two apps leased it. */
  async function leased(s: Server) {
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { run } = await playRun(s, runner);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    return { runner, a, b, run, la, lb };
  }
  /** The box plays the job after: the run proven by it, as if no player had touched it. */
  async function boxProves(s: Server, runner: Who, run: string) {
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(boxJobs[0].sumsAt).toBeUndefined();
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  }

  it('one that disagrees on the hidden checksum: the box plays it, nothing refused', async () => {
    const s = server('1');
    const { runner, a, b, run, la, lb } = await leased(s);
    await tell(s, a, la.lease, honest(la.job));
    const wrong = honest(lb.job);
    const hidden = lb.job.sumsAt!.find((t) => !lb.job.batches.some((x) => x.blind && x.from + x.count === t))!;
    wrong.sums![String(hidden)] = (wrong.sums![String(hidden)] + 1) >>> 0;
    await tell(s, b, lb.lease, wrong);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'the hidden checksums differ' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking' });
    await boxProves(s, runner, run);
  });

  it('one whose replay parts: the box plays it; a parted player verdict refuses no one', async () => {
    const s = server('1');
    const { runner, a, b, run, la, lb } = await leased(s);
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, b, lb.lease, { ...honest(lb.job), parted: { act: 1, tick: 900, why: 'the world’s checksum differs from batch 1’s' }, agreed: [] });
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'not both proven' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking', hidden: false });
    expect(rows(s, "SELECT * FROM moderation WHERE actor = 'replays'")).toEqual([]);
    await boxProves(s, runner, run);
  });

  it('two whose replays part at one place: the box plays it, the job says both parted alike, nothing refused (HOR-8634)', async () => {
    const s = server('1');
    const { runner, a, b, run, la, lb } = await leased(s);
    const parted = { act: 1, tick: 900, why: 'the world’s checksum differs from batch 1’s' };
    await tell(s, a, la.lease, { ...honest(la.job), parted, agreed: [] });
    await tell(s, b, lb.lease, { ...honest(lb.job), parted: { ...parted }, agreed: [] });
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'both parted alike' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking', hidden: false });
    expect(rows(s, "SELECT * FROM moderation WHERE actor = 'replays'")).toEqual([]);
    await boxProves(s, runner, run);
  });

  it('two whose replays part at different places: still not both proven', async () => {
    const s = server('1');
    const { a, b, la, lb } = await leased(s);
    await tell(s, a, la.lease, { ...honest(la.job), parted: { act: 1, tick: 900, why: 'x' }, agreed: [] });
    await tell(s, b, lb.lease, { ...honest(lb.job), parted: { act: 1, tick: 901, why: 'x' }, agreed: [] });
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'not both proven' }]);
  });

  it('two that collude on a run they never played (the same made-up checksum at every tick asked): never proven', async () => {
    const s = server('1');
    const { runner, a, b, run, la, lb } = await leased(s);
    // They read every checksum the job carries, and name one number for what it holds back.
    for (const [who, l] of [[a, la], [b, lb]] as const) {
      const made = Object.fromEntries(l.job.sumsAt!.map((t) => [String(t), 0xc0ffee]));
      await tell(s, who, l.lease, { ...honest(l.job), sums: made });
    }
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'a held-back checksum not the run’s' }]);
    // Two apps naming one checksum the run never sent look, from here, as two honest ones where the run's own is off
    // (HOR-8533): nothing counted against either, and the run's owner a moderator's row. They still prove nothing.
    expect(rows(s, 'SELECT apart FROM player_replayers WHERE account IN (?, ?)', a.id, b.id)).toEqual([{ apart: 0 }, { apart: 0 }]);
    expect(rows(s, "SELECT account, action FROM moderation WHERE actor = 'replays'")).toEqual([{ account: runner.id, action: 'apps-against' }]);
    await boxProves(s, runner, run);
  });

  it("two that collude knowing the hidden tick's checksum but not their blind batches': never proven", async () => {
    const s = server('1');
    const { runner, a, b, run, la, lb } = await leased(s);
    // Say a cheat's friend shared the hidden tick's world: the blind batches are each lease's own, and unsent to them.
    for (const [who, l] of [[a, la], [b, lb]] as const) {
      const v = honest(l.job);
      const blind = l.job.batches.find((x) => x.blind)!;
      v.sums![String(blind.from + blind.count)] = 0xc0ffee;
      await tell(s, who, l.lease, v);
    }
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'a held-back checksum not the run’s' }]);
    await boxProves(s, runner, run);
  });

  // HOR-8533, live on 23 Nov: two jobs went to the box as "a held-back checksum not the run's" with both apps counted
  // apart, each pair naming one checksum at a held-back batch, the same as each other's and not the run's. At APART_MOST
  // (3) honest apps would have been stopped for the run's own client (or our checksum) being off.
  /** The run as if its client had sent another checksum at the job's first held-back batch than its world's there. */
  const runSentOff = (s: Server) => {
    const row = s.db.prepare('SELECT job, blinds FROM player_jobs').get() as { job: string; blinds: string };
    const blinds = JSON.parse(row.blinds) as [number, number][];
    blinds[0] = [blinds[0][0], (blinds[0][1] ^ 0xbad) >>> 0];
    s.db.prepare('UPDATE player_jobs SET blinds = ? WHERE job = ?').run(JSON.stringify(blinds), row.job);
    return { tick: blinds[0][0], sent: blinds[0][1] };
  };

  it('two honest apps agreeing with each other against the run’s own held-back checksum: nothing counted against either, a moderator’s row on the run, the box’s', async () => {
    const s = server('1');
    const { runner, a, b, run, la, lb } = await leased(s);
    const off = runSentOff(s);
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, b, lb.lease, honest(lb.job));
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'a held-back checksum not the run’s' }]);
    // Before the fix: apart 1 for both.
    expect(rows(s, 'SELECT apart, stopped FROM player_replayers WHERE account IN (?, ?)', a.id, b.id)).toEqual([
      { apart: 0, stopped: null },
      { apart: 0, stopped: null },
    ]);
    // The run's owner a moderator's row naming the run and the tick; nothing refused, hidden or marked.
    expect(rows(s, "SELECT account, action, mode, run, reason FROM moderation WHERE actor = 'replays'")).toEqual([
      { account: runner.id, action: 'apps-against', mode: 'softcore', run, reason: `two apps agreed against the run’s own held-back checksum (tick ${off.tick}: the run sent ${off.sent}, both apps ${worldAt(off.tick)}), for a moderator` },
    ]);
    expect(runner.row().state).toBe('active');
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking', hidden: false });
    // `flagged` lists the run's owner for a moderator to look.
    const flagged = (await (await s.call('GET', '/v1/admin/flagged', { headers: { authorization: `Bearer ${ADMIN}` } })).json()) as { accounts: { account: string; lastFlag: { action: string; run: string } }[] };
    expect(flagged.accounts.find((f) => f.account === runner.id)).toMatchObject({ lastFlag: { action: 'apps-against', run } });
    await boxProves(s, runner, run);
  });

  it('one app off at a held-back checksum the other names as the run sent it: apart for that one only, no row on the run', async () => {
    const s = server('1');
    const { runner, a, b, run, la, lb } = await leased(s);
    await tell(s, a, la.lease, honest(la.job));
    const wrong = honest(lb.job);
    const blind = lb.job.batches.find((x) => x.blind)!;
    wrong.sums![String(blind.from + blind.count)] = 0xc0ffee;
    await tell(s, b, lb.lease, wrong);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'a held-back checksum not the run’s' }]);
    expect(rows(s, 'SELECT apart FROM player_replayers WHERE account = ?', a.id)).toEqual([{ apart: 0 }]);
    expect(rows(s, 'SELECT apart FROM player_replayers WHERE account = ?', b.id)).toEqual([{ apart: 1 }]);
    expect(rows(s, "SELECT * FROM moderation WHERE actor = 'replays'")).toEqual([]);
    await boxProves(s, runner, run);
  });

  it('both agreeing against the run at one held-back batch and one off alone at another: apart for that one only, and the row on the run', async () => {
    const s = server('1');
    const { runner, a, b, run, la, lb } = await leased(s);
    const off = runSentOff(s);
    await tell(s, a, la.lease, honest(la.job));
    const wrong = honest(lb.job);
    const other = lb.job.batches.find((x) => x.blind && x.from + x.count !== off.tick)!;
    wrong.sums![String(other.from + other.count)] = 0xc0ffee;
    await tell(s, b, lb.lease, wrong);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'a held-back checksum not the run’s' }]);
    expect(rows(s, 'SELECT apart FROM player_replayers WHERE account = ?', a.id)).toEqual([{ apart: 0 }]);
    expect(rows(s, 'SELECT apart FROM player_replayers WHERE account = ?', b.id)).toEqual([{ apart: 1 }]);
    expect(rows(s, "SELECT account, action, run FROM moderation WHERE actor = 'replays'")).toEqual([{ account: runner.id, action: 'apps-against', run }]);
    await boxProves(s, runner, run);
  });

  it('one that times out: its lease lapses and its late verdict is turned away; its times back used up (HOR-8829), the job is the box’s', async () => {
    const s = server('1');
    const { runner, a, b, run, la, lb } = await leased(s);
    s.db.prepare('UPDATE player_jobs SET tries = ?').run(RETRIES_MOST);
    await tell(s, a, la.lease, honest(la.job));
    s.advance(31 * 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'a lease lapsed' }]);
    const late = await tell(s, b, lb.lease, honest(lb.job));
    expect(late.status).toBe(410);
    expect(await late.json()).toEqual({ error: 'lapsed' });
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'box' }]);
    // Never handed to players again.
    const c = await account(s, 'c@example.com');
    expect(await ask(s, c)).toMatchObject({ none: true });
    await boxProves(s, runner, run);
  });

  it('one that goes idle mid-job (a run begins and it gives the lease up, or it asks again), its times back used up (HOR-8829): the box’s', async () => {
    const s = server('1');
    const { runner, a, b, run, la, lb } = await leased(s);
    s.db.prepare('UPDATE player_jobs SET tries = ?').run(RETRIES_MOST);
    expect((await s.call('POST', `/v1/replays/lease/${la.lease}/drop`, { headers: a.auth, body: {} })).status).toBe(200);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'a lease given up' }]);
    // Its partner's verdict comes in and settles nothing.
    await tell(s, b, lb.lease, honest(lb.job));
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'box' }]);
    await boxProves(s, runner, run);
  });

  it('one that asks again with a lease out is handed that lease again: the job keeps its partner and loses no try (HOR-9127)', async () => {
    const s = server('1');
    const { a, la } = await leased(s);
    const before = rows(s, 'SELECT state, why, tries, second_for FROM player_jobs');
    expect(await ask(s, a)).toEqual(la);
    expect(rows(s, 'SELECT lease, state FROM player_leases WHERE lease = ?', la.lease)).toEqual([{ lease: la.lease, state: 'out' }]);
    expect(rows(s, 'SELECT state, why, tries, second_for FROM player_jobs')).toEqual(before);
    expect(before).toMatchObject([{ state: 'open', tries: 0 }]);
  });

  it('an app on more cores holds as many leases as it says (3 at most), never both of one job; asking past them hands it its oldest again (HOR-9127)', async () => {
    const s = server('1');
    const app = await account(s, 'app@example.com');
    for (const r of ['r1@example.com', 'r2@example.com', 'r3@example.com', 'r4@example.com', 'r5@example.com']) await playRun(s, await account(s, r));
    const askSlots = async (slots: number) => (await (await s.call('POST', '/v1/replays/lease', { headers: app.auth, body: { data: DATA, slots } })).json()) as LeaseAnswer;
    const got: string[] = [];
    for (let i = 0; i < 3; i++) {
      const l = await askSlots(3);
      if (!('lease' in l)) throw new Error('no lease');
      got.push(l.job.run);
    }
    expect(new Set(got).size).toBe(3);
    expect(rows(s, "SELECT COUNT(*) AS n FROM player_leases WHERE player = ? AND state = 'out'", app.id)).toEqual([{ n: 3 }]);
    // A fourth ask at 3 (an app asks only with a core free, so one of its three never reached it): its oldest again, none
    // given up, none new.
    expect(await askSlots(3)).toMatchObject({ lease: got[0] });
    // Past 3 is 3; and the next oldest, never the one just handed again.
    expect(await askSlots(9)).toMatchObject({ lease: got[1] });
    expect(await askSlots(3)).toMatchObject({ lease: got[2] });
    expect(rows(s, "SELECT state, COUNT(*) AS n FROM player_leases WHERE player = ? GROUP BY state ORDER BY state", app.id)).toEqual([{ state: 'out', n: 3 }]);
    expect(rows(s, 'SELECT tries FROM player_jobs WHERE tries > 0')).toEqual([]);
    // Never two leases of one job to one account.
    expect(rows(s, 'SELECT job, COUNT(*) AS n FROM player_leases WHERE player = ? GROUP BY job HAVING n > 1', app.id)).toEqual([]);
  });

  // HOR-9129: the app's ask names the leases it's really playing (`held`), so the server knows the one it never got from
  // the ones it holds: that one is handed again, never a held one, and none is given up for it.
  describe('an ask that names the leases its app holds (HOR-9129)', () => {
    async function threeOut(s: Server) {
      const app = await account(s, 'app@example.com');
      for (const r of ['r1@example.com', 'r2@example.com', 'r3@example.com', 'r4@example.com']) await playRun(s, await account(s, r));
      const askWith = async (slots: number, held?: unknown) =>
        (await (await s.call('POST', '/v1/replays/lease', { headers: app.auth, body: { data: DATA, slots, ...(held !== undefined && { held }) } })).json()) as LeaseAnswer;
      const got: string[] = [];
      for (let i = 0; i < 3; i++) {
        const l = await askWith(3, got);
        if (!('lease' in l)) throw new Error('no lease');
        got.push(l.lease);
      }
      return { app, askWith, got };
    }
    const outOf = (s: Server, id: string) => rows(s, "SELECT lease FROM player_leases WHERE player = ? AND state = 'out' ORDER BY leased, rowid", id).map((r) => (r as { lease: string }).lease);

    it('the lease it never got is handed again, not its oldest, which it holds: nothing given up, no try spent', async () => {
      const s = server('1');
      const { app, askWith, got } = await threeOut(s);
      // It plays the first and the third; the second's answer never reached it.
      expect(await askWith(3, [got[0], got[2]])).toMatchObject({ lease: got[1] });
      // And again, should that answer be lost too: never one it holds.
      expect(await askWith(3, [got[0], got[2]])).toMatchObject({ lease: got[1] });
      expect(outOf(s, app.id).sort()).toEqual([...got].sort());
      expect(rows(s, "SELECT COUNT(*) AS n FROM player_leases WHERE state != 'out'")).toEqual([{ n: 0 }]);
      expect(rows(s, 'SELECT tries FROM player_jobs WHERE tries > 0')).toEqual([]);
    });

    it('holding all its slots it gets nothing, and nothing of it is given up or handed again', async () => {
      const s = server('1');
      const { app, askWith, got } = await threeOut(s);
      expect(await askWith(3, got)).toEqual({ none: true, again: AGAIN_NEXT_S });
      expect(outOf(s, app.id)).toEqual(got);
      expect(rows(s, 'SELECT tries FROM player_jobs WHERE tries > 0')).toEqual([]);
    });

    it('an app restarted, holding none, gets each it never got back in turn, past its slots too, before a new one', async () => {
      const s = server('1');
      const { app, askWith, got } = await threeOut(s);
      // One core now: all three are its orphans, handed back one an ask; none given up.
      expect(await askWith(1, [])).toMatchObject({ lease: got[0] });
      expect(await askWith(2, [got[0]])).toMatchObject({ lease: got[1] });
      expect(await askWith(3, [got[0], got[1]])).toMatchObject({ lease: got[2] });
      expect(outOf(s, app.id)).toEqual(expect.arrayContaining(got));
      expect(rows(s, "SELECT COUNT(*) AS n FROM player_leases WHERE state != 'out'")).toEqual([{ n: 0 }]);
    });

    it("a held lease it plays isn't counted as one it never got: with a core free it's leased a new job", async () => {
      const s = server('1');
      const app = await account(s, 'app@example.com');
      for (const r of ['r1@example.com', 'r2@example.com']) await playRun(s, await account(s, r));
      const askWith = async (held: unknown) => (await (await s.call('POST', '/v1/replays/lease', { headers: app.auth, body: { data: DATA, slots: 2, held } })).json()) as LeaseAnswer;
      const first = await askWith([]);
      if (!('lease' in first)) throw new Error('no lease');
      const second = await askWith([first.lease]);
      expect(second).toMatchObject({ lease: expect.any(String) });
      expect((second as { lease: string }).lease).not.toBe(first.lease);
    });

    it('an ask without it (an older app) is read as before: its oldest handed again past its slots', async () => {
      const s = server('1');
      const { askWith, got } = await threeOut(s);
      expect(await askWith(3)).toMatchObject({ lease: got[0] });
      // A malformed list is no list: read as an older app's.
      expect(await askWith(3, 'abc')).toMatchObject({ lease: got[1] });
    });
  });

  it('a job waits before its second lease, which goes to another network, at random', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    await playRun(s, runner);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    // Asked right after: nothing yet (the pair can't choose itself by asking one after the other).
    expect(await ask(s, b)).toMatchObject({ none: true });
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    // On the first app's network: never its pair.
    const same = await s.call('POST', '/v1/replays/lease', { headers: b.auth, body: { data: DATA }, ip: a.ip });
    expect(await same.json()).toMatchObject({ none: true });
    expect(await ask(s, b)).toMatchObject({ lease: expect.any(String) });
  });

  it("with a pool of apps asking (player-pool 4), a job's second lease goes to the one drawn, at random, and to no other", async () => {
    const s = server('1', '0', '4');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const others = [];
    for (let i = 0; i < 5; i++) others.push(await account(s, `other${i}@example.com`));
    await playRun(s, runner);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    // Three ask: too few for the pool, none drawn.
    for (const o of others.slice(0, 3)) expect(await ask(s, o)).toMatchObject({ none: true });
    expect(rows(s, 'SELECT second_for FROM player_jobs')).toEqual([{ second_for: null }]);
    // The fourth makes the pool: one of the four drawn (the fourth itself, now, if it's the one).
    const fourth = await ask(s, others[3]);
    const drawn = jobsSecond(s);
    expect(others.slice(0, 4).map((o) => o.id)).toContain(drawn.for ?? drawn.leasedBy);
    // Every other one asking is answered none; the drawn one gets the job.
    for (const o of others) if (o.id !== (drawn.for ?? drawn.leasedBy)) expect(await ask(s, o)).toMatchObject({ none: true });
    const got = drawn.for ? await ask(s, others.find((o) => o.id === drawn.for)!) : fourth;
    expect(got).toMatchObject({ lease: expect.any(String) });
    expect(rows(s, "SELECT COUNT(*) AS n FROM player_leases WHERE state = 'out'")).toEqual([{ n: 2 }]);
    // Its second lease out: the app that has it kept, drawn for no one, so no draw reads the job again (HOR-8519).
    expect(rows(s, 'SELECT second_for, second_by FROM player_jobs')).toEqual([{ second_for: drawn.for ?? drawn.leasedBy, second_by: null }]);
  });

  it('an app that churns leases (gives up or lets lapse six in an hour) is told to come back in an hour', async () => {
    const s = server('1');
    const app = await account(s, 'app@example.com');
    for (let i = 0; i < DROPS_AN_HOUR + 1; i++) await playRun(s, await account(s, `r${i}@example.com`));
    for (let i = 0; i < DROPS_AN_HOUR; i++) {
      const l = await ask(s, app);
      if (!('lease' in l)) throw new Error('no lease');
      await s.call('POST', `/v1/replays/lease/${l.lease}/drop`, { headers: app.auth, body: {} });
    }
    expect(await ask(s, app)).toEqual({ none: true, again: AGAIN_OFF_S });
    // An hour on, it's leased again.
    s.advance(61 * 60_000);
    expect(await ask(s, app)).toMatchObject({ lease: expect.any(String) });
  });

  it('an app whose proven verdicts keep missing a checksum the run sent stops being leased jobs, a moderator told', async () => {
    const s = server('1');
    const liar = await account(s, 'liar@example.com');
    for (let i = 0; i < APART_MOST; i++) {
      // The last round's apps out of the pool a second lease is drawn from (POOL_WINDOW_MS), so this round's honest app is it.
      s.advance(POOL_WINDOW_MS);
      await playRun(s, await account(s, `runner${i}@example.com`));
      const honestApp = await account(s, `honest${i}@example.com`);
      const [ll, lh] = await pair(s, liar, honestApp);
      if (!('lease' in lh) || !('lease' in ll)) throw new Error('no lease');
      await tell(s, honestApp, lh.lease, honest(lh.job));
      await tell(s, liar, ll.lease, { ...honest(ll.job), sums: Object.fromEntries(ll.job.sumsAt!.map((t) => [String(t), 1])) });
    }
    expect(rows(s, 'SELECT apart, stopped IS NOT NULL AS stopped FROM player_replayers WHERE account = ?', liar.id)).toEqual([{ apart: APART_MOST, stopped: 1 }]);
    expect(rows(s, "SELECT action FROM moderation WHERE account = ?", liar.id)).toEqual([{ action: 'player-apart' }]);
    expect(liar.row().state).toBe('active');
    await playRun(s, await account(s, 'runner-next@example.com'));
    expect(await ask(s, liar)).toEqual({ none: true, again: AGAIN_OFF_S });
  });

  it("a verdict leaving out what she reached proves nothing: the object wants every claim's key", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { run } = await playRun(s, runner);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    await tell(s, a, la.lease, { ...honest(la.job), reach: {} });
    await tell(s, b, lb.lease, { ...honest(lb.job), reach: {} });
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'the account object answered players-unproven' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking' });
  });

  it("a verdict on another app's lease is no one's", async () => {
    const s = server('1');
    const { a, la } = await leased(s);
    const c = await account(s, 'c@example.com');
    const answer = await tell(s, c, la.lease, honest(la.job));
    expect(answer.status).toBe(410);
    expect(rows(s, "SELECT state FROM player_leases WHERE lease = ?", la.lease)).toEqual([{ state: 'out' }]);
    expect(a.id).not.toBe(c.id);
  });
});

// HOR-8498, live on 22 Nov: two apps asking at once both read a job waiting and each wrote its first lease, the second
// with ticks its row never kept (its insert ignored). The box's verdicts then held that app's honest checksums against
// the row's: 68 jobs to the box in half an hour, and two honest apps stopped as liars.
describe('two leases at once (HOR-8498)', () => {
  it("two honest apps handed one job's first lease at once: one has it, the other its second lease with the same ticks, and they prove it", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { run } = await playRun(s, runner);
    const got = new Map<Who, LeaseAnswer>();
    const [la, lb] = await atOnce(s, [() => ask(s, a), () => ask(s, b)]);
    got.set(a, la).set(b, lb);
    // One lease of the job written in that moment, never two firsts.
    const raced = rows(s, 'SELECT COUNT(*) AS n FROM player_leases');
    // Whoever was handed nothing of it asks again after the job's wait: its second lease.
    for (const [who, l] of got)
      if (!('lease' in l)) {
        s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
        got.set(who, await ask(s, who));
      }
    // Each app replays what it was handed, honestly.
    for (const [who, l] of got) {
      if (!('lease' in l)) throw new Error('no lease');
      await tell(s, who, l.lease, honest(l.job));
    }
    // Before the fix: 'box', "a held-back checksum not the run’s", and the second app counted apart.
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'proven', why: null }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
    expect(rows(s, 'SELECT apart, stopped FROM player_replayers WHERE account IN (?, ?)', a.id, b.id)).toEqual([
      { apart: 0, stopped: null },
      { apart: 0, stopped: null },
    ]);
    expect(rows(s, "SELECT * FROM moderation WHERE action = 'player-apart'")).toEqual([]);
    expect(raced).toEqual([{ n: 1 }]);
    // Each was asked the ticks the job's row keeps.
    const kept = ticksKept(s.db.prepare('SELECT hidden, blinds FROM player_jobs').get() as { hidden: number; blinds: string });
    for (const l of got.values()) expect('lease' in l && l.job.sumsAt).toEqual(kept);
  });

  it("the app drawn for a job's second lease asking twice at once gets it once: never a third lease, never two to one app", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    await playRun(s, runner);
    expect(await ask(s, a)).toMatchObject({ lease: expect.any(String) });
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    // Two cores, two asks in the same moment.
    const askTwo = async () => (await (await s.call('POST', '/v1/replays/lease', { headers: b.auth, body: { data: DATA, slots: 2 }, ip: b.ip })).json()) as LeaseAnswer;
    const got = await atOnce(s, [askTwo, askTwo]);
    expect(got.filter((l) => 'lease' in l)).toHaveLength(1);
    expect(rows(s, 'SELECT player, COUNT(*) AS n FROM player_leases GROUP BY player ORDER BY player')).toEqual(
      [a.id, b.id].sort().map((player) => ({ player, n: 1 })),
    );
  });

  it("a proven verdict without the held-back ticks the job's row keeps (asked others: ours) goes to the box and counts nothing against its app", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    await playRun(s, runner);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    await tell(s, a, la.lease, honest(la.job));
    // B as live's was: asked the hidden tick and one held-back batch the row keeps, and two others, each named honestly.
    const blind = lb.job.batches.filter((x) => x.blind).map((x) => x.from + x.count);
    const others = honest({ ...lb.job, sumsAt: lb.job.sumsAt!.filter((t) => !blind.slice(1).includes(t)).concat([101, 202]) });
    await tell(s, b, lb.lease, others);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'a held-back checksum not named' }]);
    expect(rows(s, 'SELECT apart FROM player_replayers WHERE account IN (?, ?)', a.id, b.id)).toEqual([{ apart: 0 }, { apart: 0 }]);
  });
});

describe('canaries', () => {
  /** A run of `cheat`'s refused by the box, and the account hidden by a moderator: the canary on its build and data. */
  async function canary(s: Server) {
    const cheat = await account(s, 'cheat@example.com');
    const { run } = await playRun(s, cheat);
    box = () => ({ parted: { act: 1, tick: 900, why: "the world's checksum differs from batch 1's" }, agreed: [] });
    await s.deliver();
    box = () => ({});
    expect(await proofOf(s, cheat, run)).toMatchObject({ truth: 'refused' });
    expect(rows(s, 'SELECT build, data FROM replay_canaries')).toEqual([{ build: 'dev', data: DATA }]);
    const row = cheat.row();
    s.db.prepare("UPDATE accounts SET state = 'hidden', auth_v = auth_v + 1 WHERE id = ?").run(cheat.id);
    await tellState(s.env, row, 'hidden', (row.auth_v ?? 0) + 1, s.now);
    return { cheat, run };
  }
  /** `who`'s lease drawn as a canary (the rng under CANARY_SHARE first). */
  async function leaseCanary(s: Server, who: Who) {
    const draws = [CANARY_SHARE / 2, 0.5, 0.25, 0.75, 0.1, 0.9, 0.3, 0.6];
    let i = 0;
    return lease(s.env, who.row(), 'dev', DATA, s.now, () => draws[i++ % draws.length]);
  }

  it('a refused run is a canary only once its account is hidden or banned', async () => {
    const s = server('1');
    const cheat = await account(s, 'cheat@example.com');
    const app = await account(s, 'app@example.com');
    await playRun(s, cheat);
    box = () => ({ parted: { act: 1, tick: 900, why: 'x' }, agreed: [] });
    await s.deliver();
    expect(await leaseCanary(s, app)).toMatchObject({ none: true });
  });

  it('two apps leased it at once (HOR-8498): one is, asked the ticks the canary keeps; the other is handed nothing of it', async () => {
    const s = server('1');
    await canary(s);
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    // Each lease drawn as a canary, its picks its own.
    const drawn = () => {
      let first = true;
      return () => (first ? ((first = false), CANARY_SHARE / 2) : Math.random());
    };
    const got = await atOnce(s, [() => lease(s.env, a.row(), 'dev', DATA, s.now, drawn(), 1, netOf(a.ip)), () => lease(s.env, b.row(), 'dev', DATA, s.now, drawn(), 1, netOf(b.ip))]);
    const leased = got.filter((l): l is Extract<LeaseAnswer, { lease: string }> => 'lease' in l);
    expect(leased).toHaveLength(1);
    const kept = s.db.prepare('SELECT hidden, blinds, leases FROM replay_canaries').get() as { hidden: number; blinds: string; leases: number };
    expect(kept.leases).toBe(1);
    expect(leased[0].job.sumsAt).toEqual(ticksKept(kept));
  });

  it("an honest app parts from it, as the box did, and goes on getting jobs", async () => {
    const s = server('1');
    const { run } = await canary(s);
    const app = await account(s, 'app@example.com');
    const l = await leaseCanary(s, app);
    if (!('lease' in l)) throw new Error('no canary');
    expect(jobOfLease(s, l.lease)).toContain(run);
    expect(l.job.account).toBe('');
    // Shaped as any job: a hidden tick and its held-back batches.
    expect(l.job.sumsAt!.length).toBe(1 + l.job.batches.filter((x) => x.blind).length);
    const answer = await report(s.env, app.row(), l.lease, readVerdict({ ...honest(l.job), parted: { act: 1, tick: 900, why: 'x' }, agreed: [] })!, s.now);
    expect(answer).toMatchObject({ ok: true });
    expect(rows(s, 'SELECT stopped FROM player_replayers WHERE account = ?', app.id)).toEqual([{ stopped: null }]);
  });

  it('a lying app that calls it proven gets no more jobs, a log line and a moderator’s row; nothing hides, marks or bans it', async () => {
    const s = server('1');
    const { run } = await canary(s);
    const liar = await account(s, 'liar@example.com');
    const warn = vi.spyOn(console, 'warn');
    const l = await leaseCanary(s, liar);
    if (!('lease' in l)) throw new Error('no canary');
    await report(s.env, liar.row(), l.lease, readVerdict(honest(l.job))!, s.now);
    expect(rows(s, 'SELECT stopped IS NOT NULL AS stopped FROM player_replayers WHERE account = ?', liar.id)).toEqual([{ stopped: 1 }]);
    expect(rows(s, "SELECT actor, action, account, run FROM moderation WHERE action = 'canary'")).toEqual([{ actor: 'replays', action: 'canary', account: liar.id, run }]);
    expect(warn.mock.calls.flat().join(' ')).toContain('called a refused run proven');
    // Nothing done to the account: still active, no ban mark.
    expect(liar.row().state).toBe('active');
    expect(rows(s, 'SELECT * FROM ban_waves WHERE account = ?', liar.id)).toEqual([]);
    // And no more jobs, though one waits.
    const runner = await account(s, 'runner@example.com');
    await playRun(s, runner);
    expect(await ask(s, liar)).toEqual({ none: true, again: AGAIN_OFF_S });
    // It shows on the flagged list.
    const flagged = (await (await s.call('GET', '/v1/admin/flagged', { headers: { authorization: `Bearer ${ADMIN}` } })).json()) as { accounts: { account: string; canaries: number }[] };
    expect(flagged.accounts.find((f) => f.account === liar.id)).toMatchObject({ canaries: 1 });
    // And the owner's view counts it, with the day's canaries handed out.
    const view = (await (await s.call('GET', '/v1/admin/replays', { headers: { authorization: `Bearer ${ADMIN}` } })).json()) as { players: Record<string, unknown>; dials: Record<string, { value: number }> };
    expect(view.players).toMatchObject({ stopped: 1, canariesToday: 1 });
    expect(view.dials['player-replays']).toMatchObject({ value: 1 });
  });
});

describe('who gets what', () => {
  it('a hidden or banned account, and one outside the dial’s share, are leased nothing', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const app = await account(s, 'app@example.com');
    await playRun(s, runner);
    s.db.prepare("UPDATE accounts SET state = 'hidden' WHERE id = ?").run(app.id);
    expect(await ask(s, app)).toEqual({ none: true, again: AGAIN_OFF_S });
    s.db.prepare("UPDATE accounts SET state = 'banned' WHERE id = ?").run(app.id);
    expect(await lease(s.env, app.row(), 'dev', DATA, s.now)).toEqual({ none: true, again: AGAIN_OFF_S });
    s.db.prepare("UPDATE accounts SET state = 'active' WHERE id = ?").run(app.id);
    // The share: an account at or past it is out.
    s.db.prepare("INSERT INTO settings (key, value, at) VALUES ('replays.player-replays', ?, 0)").run(shareOf(app.id));
    s.advance(61_000);
    expect(await ask(s, app)).toEqual({ none: true, again: AGAIN_OFF_S });
  });

  it("Terror's jobs are leased before leveling runs' (the owner, 22 Nov), the highest first among each", async () => {
    const s = server('1');
    const app = await account(s, 'app@example.com');
    const leveling = await account(s, 'leveling@example.com');
    const terror = await account(s, 'terror@example.com');
    await playRun(s, leveling);
    const { run } = await playRun(s, terror);
    // The job's kind as its object notes it: this test's runs are plain ones, so one is called a Terror run here, and the
    // leveling one is asked for at a higher priority, which would win were kind not first.
    expect(rows(s, 'SELECT kind FROM replay_waiting')).toEqual([{ kind: 'run' }, { kind: 'run' }]);
    s.db.prepare("UPDATE replay_waiting SET kind = 'terror' WHERE job LIKE ?").run(`%:${run}:%`);
    s.db.prepare("UPDATE replay_waiting SET priority = priority + 50 WHERE kind != 'terror'").run();
    // Draws over the oldest share (OLDEST_SHARE) and the canaries': the order's own pass, never the oldest's at random.
    const l = await lease(s.env, app.row(), 'dev', DATA, s.now, rngOf(0.9, 0.9, 0.9, 0.9));
    if (!('lease' in l)) throw new Error('no lease');
    expect(jobOfLease(s, l.lease)).toContain(run);
  });

  it.each(['siege', 'craft'])("the endgame's %s jobs are leased before leveling runs', as Terror's are (HOR-8727)", async (kind) => {
    const s = server('1');
    const app = await account(s, 'app@example.com');
    const leveling = await account(s, 'leveling@example.com');
    const endgame = await account(s, 'endgame@example.com');
    await playRun(s, leveling);
    const { run } = await playRun(s, endgame);
    s.db.prepare('UPDATE replay_waiting SET kind = ? WHERE job LIKE ?').run(kind, `%:${run}:%`);
    s.db.prepare('UPDATE replay_waiting SET priority = priority + 50 WHERE kind = ?').run('run');
    const l = await lease(s.env, app.row(), 'dev', DATA, s.now, rngOf(0.9, 0.9, 0.9, 0.9));
    if (!('lease' in l)) throw new Error('no lease');
    expect(jobOfLease(s, l.lease)).toContain(run);
  });

  it('another build or game data, a top 10 place and a Hardcore tail stay the box’s', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const app = await account(s, 'app@example.com');
    await playRun(s, runner);
    expect(await ask(s, app, 'ffff000000000000')).toMatchObject({ none: true });
    expect(await lease(s.env, app.row(), '20261120.1', DATA, s.now)).toMatchObject({ none: true });
    // The same job at a top 10 place's priority (HOR-8633): a Terror board's 10th, the ladder's 10th, the jobs its row
    // waits for just under it, the box's and the PC's alone.
    for (const priority of [placePriority(TOP_PLACES, 'tier'), placePriority(TOP_PLACES, 'ladder'), holdPriority(REASONS.chain, placePriority(TOP_PLACES, 'ladder'))]) {
      s.db.prepare('UPDATE replay_waiting SET priority = ?').run(priority);
      expect(await ask(s, app)).toMatchObject({ none: true });
    }
    s.db.prepare("UPDATE replay_waiting SET priority = 1, job = job || ':tail'").run();
    expect(await ask(s, app)).toMatchObject({ none: true });
  });
});

describe("a place past each board's top 10 (HOR-8633, the owner's 25 Nov)", () => {
  it("is the players' at a place's foot, where the hourly sweep lifts a place 11 to 100: two apps prove it as the box would, and the box plays nothing", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { run } = await playRun(s, runner);
    // A place 11 to 100 past its wait in spare room (replayCost.ts shelveLost): at REASONS.place, the box's alone before.
    s.db.prepare('UPDATE replay_waiting SET priority = ?').run(REASONS.place);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    expect(jobOfLease(s, la.lease)).toContain(run);
    expect(jobOfLease(s, lb.lease)).toBe(jobOfLease(s, la.lease));
    expect((await tell(s, a, la.lease, honest(la.job))).status).toBe(200);
    expect((await tell(s, b, lb.lease, honest(lb.job))).status).toBe(200);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'proven' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
    expect(rows(s, 'SELECT * FROM replay_waiting')).toEqual([]);
    await s.deliver();
    expect(boxJobs).toEqual([]);
  });

  it("a place 11 to 100 in spare room is the players', a top 10 place's work and a tail never", () => {
    expect(playersMay(placePriority(TOP_PLACES + 1, 'tier', 250))).toBe(true);
    expect(playersMay(placePriority(PLACES, 'ladder'))).toBe(true);
    expect(playersMay(REASONS.place)).toBe(true);
    expect(playersMay(MODERATOR_MOST)).toBe(true);
    expect(playersMay(placePriority(TOP_PLACES, 'ladder'))).toBe(false);
    expect(playersMay(placePriority(TOP_PLACES, 'tier'))).toBe(false);
    expect(playersMay(placePriority(1, 'tier', 250))).toBe(false);
    for (const reason of [REASONS.chain, REASONS.backlog, REASONS.item]) expect(playersMay(holdPriority(reason, placePriority(TOP_PLACES, 'ladder')))).toBe(false);
    expect(playersMay(REASONS.tail)).toBe(false);
    expect(playersMay(REASONS.craft)).toBe(false);
    expect(TOP_PLACE_LEAST).toBeGreaterThan(REASONS.place);
  });

  it("with the player-top-places dial, a Terror board's and The Siege's top 10 are the players' too; the ladder's top 10, a craft and a tail never (HOR-8811)", () => {
    for (const board of ['tier', 'siege'] as const) {
      expect(playersMay(placePriority(TOP_PLACES, board), true)).toBe(true);
      expect(playersMay(placePriority(1, board, 250), true)).toBe(true);
      for (const reason of [REASONS.chain, REASONS.backlog, REASONS.item]) expect(playersMay(holdPriority(reason, placePriority(TOP_PLACES, board)), true)).toBe(true);
      // Off, as before.
      expect(playersMay(placePriority(1, board, 250))).toBe(false);
    }
    expect(playersMay(placePriority(1, 'ladder', 250), true)).toBe(false);
    expect(playersMay(placePriority(TOP_PLACES, 'ladder'), true)).toBe(false);
    for (const reason of [REASONS.chain, REASONS.backlog, REASONS.item]) expect(playersMay(holdPriority(reason, placePriority(1, 'ladder', 250)), true)).toBe(false);
    expect(playersMay(REASONS.craft, true)).toBe(false);
    expect(playersMay(REASONS.tail, true)).toBe(false);
    expect(playersMay(placePriority(TOP_PLACES + 1, 'tier', 250), true)).toBe(true);
    expect(PLAYER_TOP_BAND[0]).toBe(TERROR_TOP_LEAST);
    expect(TERROR_TOP_LEAST).toBeGreaterThan(placePriority(1, 'ladder', 250));
  });
});

/** An rng that answers `first` in order, then spreads (so lease ids and ticks differ). */
const rngOf = (...first: number[]) => {
  let i = 0;
  return () => (i < first.length ? first[i++] : ((i++ * 0.6180339887) % 1));
};

describe('the order players lease in, and nothing starving (28 Nov, live)', () => {
  it("passes by for good a job its account object no longer hands out, tries the next, and an app handed none of those waiting asks again soon", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const app = await account(s, 'app@example.com');
    await playRun(s, runner);
    const [real] = rows(s, 'SELECT * FROM replay_waiting');
    // A row the object knows no job for (played, dropped or proven since; live: the oldest rows, at the head for days),
    // older than the real one, so first in the order.
    const stale = `${real.job.split(':').slice(0, 3).join(':')}:99`;
    s.db.prepare('INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason, build, data, ticks, kind, ready) SELECT ?, account, created, mode, priority, asked - 60000, sent, reason, build, data, ticks, kind, ready FROM replay_waiting WHERE job = ?').run(stale, real.job);
    const l = await lease(s.env, app.row(), 'dev', DATA, s.now, rngOf(0.5, 0.9, 0));
    if (!('lease' in l)) throw new Error('no lease');
    expect(jobOfLease(s, l.lease)).toBe(real.job);
    // Never offered again: its row the box's, which the hourly sweep offers again in two days as any.
    expect(rows(s, 'SELECT players FROM replay_waiting WHERE job = ?', stale)).toEqual([{ players: 1 }]);
    expect(rows(s, 'SELECT state, why FROM player_jobs WHERE job = ?', stale)).toEqual([{ state: 'box', why: 'not a job for players now' }]);

    // Only such rows waiting: none for this app, and it asks again soon; with nothing at all waiting, in AGAIN_NONE_S.
    const t = server('1');
    const r2 = await account(t, 'runner@example.com');
    const app2 = await account(t, 'app@example.com');
    await playRun(t, r2);
    t.db.prepare("UPDATE replay_waiting SET job = job || '9'").run();
    expect(await ask(t, app2)).toEqual({ none: true, again: AGAIN_NEXT_S });
    expect(await ask(t, app2)).toEqual({ none: true, again: AGAIN_NONE_S });
  });

  it("an account object's error passes the job by for now, never for good", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const app = await account(s, 'app@example.com');
    await playRun(s, runner);
    s.accounts.failing.set(`${runner.id}:softcore`, new Set(['playerJob']));
    expect(await ask(s, app)).toEqual({ none: true, again: AGAIN_NEXT_S });
    expect(rows(s, 'SELECT job FROM player_jobs')).toEqual([]);
    expect(rows(s, 'SELECT players FROM replay_waiting')).toEqual([{ players: null }]);
    s.accounts.failing.clear();
    expect(await ask(s, app)).toHaveProperty('lease');
  });

  it("a place 11 to 100 first, in spare room or lifted; then, at OLDEST_SHARE, the oldest of any kind; else Terror's first", async () => {
    const s = server('1');
    const r1 = await account(s, 'r1@example.com');
    const r2 = await account(s, 'r2@example.com');
    const r3 = await account(s, 'r3@example.com');
    const app = await account(s, 'app@example.com');
    const { run: old } = await playRun(s, r1);
    s.advance(3600_000);
    const { run: terror } = await playRun(s, r2);
    s.advance(3600_000);
    const { run: place } = await playRun(s, r3);
    // The oldest a sample's, the next a Terror climb, the newest a place 11 to 100 in spare room.
    const set = (run: string, kind: string, priority: number) => s.db.prepare("UPDATE replay_waiting SET kind = ?, priority = ? WHERE job LIKE '%:' || ? || ':%'").run(kind, priority, run);
    set(old, 'run', REASONS.sample);
    set(terror, 'terror', REASONS.climb);
    set(place, 'terror', placePriority(TOP_PLACES + 5, 'tier', 30));
    const first = async (...r: number[]) => {
      const l = await lease(s.env, app.row(), 'dev', DATA, s.now, rngOf(...r));
      if (!('lease' in l)) throw new Error('no lease');
      // Given back for the next look: the job and its leases forgotten.
      const job = jobOfLease(s, l.lease);
      s.db.prepare('DELETE FROM player_leases').run();
      s.db.prepare('DELETE FROM player_jobs').run();
      s.db.prepare('UPDATE replay_waiting SET players = NULL').run();
      return job;
    };
    // The canary's draw (none waiting), then the place's pick: a place before anything, whatever the share draws.
    expect(await first(0.5, 0, 0)).toContain(place);
    // Lifted to a place's foot past its wait in spare room: the same.
    set(place, 'terror', REASONS.place);
    expect(await first(0.5, 0, 0)).toContain(place);
    // No place waiting: at OLDEST_SHARE the oldest of any kind and priority, else Terror's first.
    set(place, 'run', REASONS.sample);
    s.db.prepare('UPDATE replay_waiting SET asked = asked + 7200000 WHERE job LIKE ?').run(`%:${place}:%`);
    const prepare = s.env.DB.prepare.bind(s.env.DB);
    const seen: string[] = [];
    s.env.DB.prepare = ((sql: string) => (seen.push(sql), prepare(sql))) as typeof s.env.DB.prepare;
    expect(await first(0.5, OLDEST_SHARE / 2, 0)).toContain(old);
    s.env.DB.prepare = prepare;
    // The oldest read by its own index (migration 0034), never sorted.
    const oldest = seen.find((sql) => /FROM replay_waiting w/.test(sql) && /ORDER BY w\.asked/.test(sql))!;
    const plan = (s.db.prepare(`EXPLAIN QUERY PLAN ${oldest}`).all() as { detail: string }[]).map((r) => r.detail);
    expect(plan.join(' ')).toContain('replay_waiting_players_old');
    expect(plan.filter((d) => /TEMP B-TREE|^SCAN replay_waiting/.test(d))).toEqual([]);
    expect(await first(0.5, (1 + OLDEST_SHARE) / 2, 0)).toContain(terror);
    expect(PLAYER_PLACE_BANDS.every(([least, under]) => least < under && playersMay(under - 0.01))).toBe(true);
  });

  it("an app past LEASES_AN_HOUR in the hour asks again as its first lease leaves the hour, not an hour on", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const app = await account(s, 'app@example.com');
    await playRun(s, runner);
    // LEASES_AN_HOUR replayed and back, the first 50 minutes ago.
    const insert = s.db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state) VALUES (?, 'j', ?, 0, 'x', ?, ?, 'back')");
    for (let i = 0; i < LEASES_AN_HOUR; i++) insert.run(`l${i}`, app.id, s.now - 50 * 60_000 + i * 1000, s.now);
    expect(await ask(s, app)).toEqual({ none: true, again: 10 * 60 + 1 });
    s.advance(10 * 60_000 + 1000);
    expect(await ask(s, app)).toHaveProperty('lease');
  });

  it("a job offered again after the sweep deleted its row is leased: the leases of that row go with it (28 Nov, live: \"its first lease not written\")", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    await playRun(s, runner);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    expect((await s.call('POST', `/v1/replays/lease/${la.lease}/drop`, { headers: a.auth, body: {} })).status).toBe(200);
    const job = jobOfLease(s, la.lease);
    // A second lease of the row, written minutes after it, as live's are.
    s.db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state) VALUES ('later', ?, ?, 0, 'x', ?, ?, 'lapsed')").run(job, b.id, s.now + 10 * 60_000, s.now + 30 * 60_000);
    // Two days on, the hourly sweep: the row goes, its job offered again, and every lease of the row with it.
    s.advance(2 * 24 * 3600_000 + 5 * 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT job FROM player_jobs')).toEqual([]);
    expect(rows(s, 'SELECT lease FROM player_leases')).toEqual([]);
    // Were the sweep behind (a lease left of the row), the job's first lease clears it and is written all the same.
    s.db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state) VALUES ('left', ?, ?, 0, 'x', ?, ?, 'back')").run(job, a.id, s.now - 60_000, s.now);
    const lb = await ask(s, b);
    if (!('lease' in lb)) throw new Error('no lease');
    expect(jobOfLease(s, lb.lease)).toBe(job);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'open' }]);
    expect(rows(s, 'SELECT lease FROM player_leases WHERE job = ?', job)).toEqual([{ lease: lb.lease }]);
  });
});

describe('a lease reads few rows (HOR-8519)', () => {
  it('every query a lease makes, a pair drawn and leased, searches an index: none scans the waiting jobs, the players\' jobs, the leases or the apps asking, and none sorts the waiting jobs', async () => {
    const s = server('1', '0', '4');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const others = [];
    for (let i = 0; i < 5; i++) others.push(await account(s, `other${i}@example.com`));
    await playRun(s, runner);
    const seen = new Set<string>();
    const prepare = s.env.DB.prepare.bind(s.env.DB);
    s.env.DB.prepare = ((sql: string) => (seen.add(sql), prepare(sql))) as typeof s.env.DB.prepare;
    try {
      expect(await ask(s, a)).toMatchObject({ lease: expect.any(String) });
      s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
      for (const o of others) await ask(s, o);
      const drawn = jobsSecond(s).for;
      if (drawn) await ask(s, others.find((o) => o.id === drawn)!);
    } finally {
      s.env.DB.prepare = prepare;
    }
    expect(rows(s, "SELECT COUNT(*) AS n FROM player_leases WHERE state = 'out'")).toEqual([{ n: 2 }]);
    const reads = [...seen].filter((sql) => /^\s*SELECT/i.test(sql) && /(replay_waiting|player_jobs|player_leases|player_askers|player_replayers)/.test(sql));
    // The waiting jobs (Terror's and any), the drawable, the second lease's, the apps asking, the stopped.
    expect(reads.filter((sql) => /FROM (replay_waiting|player_jobs|player_askers|player_replayers) /.test(sql)).length).toBeGreaterThanOrEqual(6);
    const used = new Set<string>();
    for (const sql of reads) {
      const plan = (s.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail);
      expect(plan.filter((d) => /^SCAN /.test(d) && !/USING (?:COVERING )?INDEX player_replayers_stopped/.test(d)), sql).toEqual([]);
      if (/FROM replay_waiting/.test(sql)) expect(plan.filter((d) => /TEMP B-TREE/.test(d)), sql).toEqual([]);
      for (const d of plan) used.add(/INDEX (\w+)/.exec(d)?.[1] ?? '');
    }
    // Each read stops early: the waiting jobs no player has had, the jobs never drawn in `ready` order and the lapsed
    // draws, the jobs drawn for this app.
    for (const index of ['replay_waiting_players', 'replay_waiting_players_kind', 'player_jobs_drawable', 'player_jobs_lapsed', 'player_jobs_second', 'player_askers_game']) expect(used).toContain(index);
  });

  it("a job players have had is marked out of their waiting index; the sweep deleting its row unmarks it, and it's theirs to lease again, as before", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    await playRun(s, runner);
    expect(rows(s, 'SELECT players FROM replay_waiting')).toEqual([{ players: null }]);
    const l = await ask(s, a);
    if (!('lease' in l)) throw new Error('no lease');
    expect(rows(s, 'SELECT players FROM replay_waiting')).toEqual([{ players: 1 }]);
    // Given up, its times back to players used up (HOR-8829): the box's, still waiting for it, and no player's.
    s.db.prepare('UPDATE player_jobs SET tries = ?').run(RETRIES_MOST);
    expect((await s.call('POST', `/v1/replays/lease/${l.lease}/drop`, { headers: a.auth, body: {} })).status).toBe(200);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'box' }]);
    expect(await ask(s, b)).toMatchObject({ none: true });
    // Two days on, the sweep deletes the job's row: unmarked, a player's to lease again as it was before the mark.
    s.advance(3 * 24 * 3600_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT COUNT(*) AS n FROM player_jobs')).toEqual([{ n: 0 }]);
    expect(rows(s, 'SELECT players FROM replay_waiting')).toEqual([{ players: null }]);
    expect(await ask(s, b)).toMatchObject({ lease: expect.any(String) });
  });
});

describe('the pieces', () => {
  const batch = (n: number, act: number, from: number, count: number, sum: number | null = 5) => ({ n, act, from, count, turns: '', sum });
  it('the hidden tick is inside a batch of the last quarter, never a batch’s last', () => {
    const job = { batches: [batch(1, 1, 0, 900), batch(2, 1, 900, 900), batch(3, 1, 1800, 900), batch(4, 1, 2700, 900), batch(5, 1, 3600, 10)] };
    for (const r of [0, 0.3, 0.6, 0.999]) {
      const t = pickHidden(job, () => r)!;
      expect(t).toBeGreaterThan(2700);
      expect(job.batches.some((b) => b.from + b.count === t)).toBe(false);
    }
    expect(pickHidden({ batches: [batch(1, 1, 0, 1)] }, () => 0.5)).toBeNull();
  });

  it('the held-back batches each have a checksum after them in their act, up to three', () => {
    const job = { batches: [batch(1, 1, 0, 900), batch(2, 1, 900, 900), batch(3, 2, 1800, 900), batch(4, 2, 2700, 0), batch(5, 2, 2700, 900, null)] };
    // Batch 2 is its act's last, batch 3 its act's last that played (HOR-9344, below), batch 4 played no tick, batch 5 is
    // a tail's: only 1 fits.
    expect(pickBlinds(job, () => 0.5)).toEqual([0]);
    expect(pickBlinds(job, () => 0.5, 1)).toHaveLength(1);
    const long = { batches: Array.from({ length: 10 }, (_, i) => batch(i + 1, 1, i * 900, 900)) };
    expect(pickBlinds(long, () => 0.3)).toHaveLength(3);
    expect(pickBlinds({ batches: [batch(1, 1, 0, 900)] }, () => 0)).toEqual([]);
  });

  // HOR-9344 (a player's rExampleRun000105, 11 Dec): a won run whose end was held for moves waiting (run.ts, HOR-7693) sends
  // the batch the end waited behind and then the end, of no ticks, both with the end's checksum: the world after the act's
  // tail (its `exitPortal`, run.ts takeEnd). Held back, an app named the world at the batch's last tick, before the tail
  // (play.ts `sumsAt`), and both apps agreed against the run: an `apps-against` row on an honest player, the job the box's.
  it("an act's last batch that played ticks is never held back, a batch of none after it or not", () => {
    const held = { batches: [batch(1, 1, 0, 0, 11), batch(2, 2, 0, 5221, 12), batch(3, 2, 5221, 4562, 13), batch(4, 2, 9783, 288, 14), batch(5, 2, 10071, 179, 15), batch(6, 2, 10250, 0, 15)] };
    for (const r of [0, 0.2, 0.4, 0.6, 0.8, 0.999]) expect(pickBlinds(held, () => r)).not.toContain(4);
    expect(pickBlinds(held, () => 0.5)).toEqual([1, 2, 3]);
    // A batch of no ticks mid-act (a hidden page's) leaves the batch before it as it was: a later one plays.
    const mid = { batches: [batch(1, 1, 0, 900), batch(2, 1, 900, 0), batch(3, 1, 900, 900), batch(4, 1, 1800, 900)] };
    expect(pickBlinds(mid, () => 0.5)).toEqual([0, 2]);
  });

  it('the job an app gets holds no account or run, its held-back checksums gone with their checks', () => {
    const job = { v: 1, id: 'acct:softcore:r1:1', account: 'acct', run: 'r1', acts: [{ n: 1, seed: 1, header: { online: { run: 'r1', kind: 'run' } }, tail: [] }], batches: [{ ...batch(1, 1, 0, 900), check: { parts: [1] } }, batch(2, 1, 900, 900), batch(3, 1, 1800, 900)] } as unknown as ReplayJob;
    const out = forPlayer(job, 'lease0000000000000000000', 1500, [0, 1]);
    expect(out).toMatchObject({ id: 'lease0000000000000000000', account: '', run: 'lease0000000000000000000', sumsAt: [900, 1500, 1800] });
    expect(out.acts[0].header).toEqual({ online: { run: 'lease0000000000000000000', kind: 'run' } });
    expect(out.batches[0]).toEqual({ n: 1, act: 1, from: 0, count: 900, turns: '', sum: null, blind: true });
    expect(JSON.stringify(out)).not.toMatch(/acct|"r1"/);
  });

  it('a verdict reads strictly; two compare on what the object judges, never the timings', () => {
    const v = honest({ id: 'x', acts: [{ n: 1 }], batches: [batch(1, 1, 0, 900)], sumsAt: [10] } as unknown as ReplayJob);
    expect(readVerdict(v)).toBeTruthy();
    expect(readVerdict({ ...v, items: { a: [1] } })).toBeNull();
    expect(readVerdict({ ...v, parted: 'no' })).toBeNull();
    expect(readVerdict({ ...v, sums: { 1: 'x' } })).toBeNull();
    // What this build's replay always writes: a verdict without it is none (the judge skips what's missing).
    for (const k of ['reach', 'marks', 'lastBosses', 'codexes'] as const) expect(readVerdict({ ...v, [k]: undefined }), k).toBeNull();
    expect(readVerdict(null)).toBeNull();
    expect(verdictsApart(v, { ...v, seconds: 99, sums: { 10: 1 } })).toEqual([]);
    expect(verdictsApart(v, { ...v, xp: 1 })).toEqual(['xp']);
  });
});

describe('audits (player-audit)', () => {
  it("an agreeing pair's job left for the box: the box agreeing counts for both, nothing told to the apps", async () => {
    const s = server('1', '1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { run } = await playRun(s, runner);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    expect(await (await tell(s, a, la.lease, honest(la.job))).json()).toMatchObject({ ok: true });
    expect(await (await tell(s, b, lb.lease, honest(lb.job))).json()).toMatchObject({ ok: true });
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'audit' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking' });
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'audited' }]);
    expect(rows(s, 'SELECT agreed FROM player_replayers WHERE account IN (?, ?)', a.id, b.id)).toEqual([{ agreed: 1 }, { agreed: 1 }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('two apps that agree on runs the box refuses at a checksum: a moderator told each time, both stopped at the second; nothing else done', async () => {
    const s = server('1', '1');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    for (let i = 0; i < AUDIT_APART_MOST; i++) {
      const cheat = await account(s, `cheat${i}@example.com`);
      const { run } = await playRun(s, cheat);
      const [la, lb] = await pair(s, a, b);
      if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
      // Say they somehow knew every checksum: they agree, proven.
      await tell(s, a, la.lease, honest(la.job));
      await tell(s, b, lb.lease, honest(lb.job));
      box = () => ({ parted: { act: 1, tick: 900, why: "the world's checksum differs from batch 1's" }, agreed: [] });
      await s.deliver();
      box = () => ({});
      expect(await proofOf(s, cheat, run)).toMatchObject({ truth: 'refused' });
      const stopped = rows(s, 'SELECT stopped IS NOT NULL AS stopped FROM player_replayers WHERE account IN (?, ?)', a.id, b.id).map((r) => r.stopped);
      // The first may be the box's own fault: a row, no stop. The second stops both.
      expect(stopped).toEqual(i + 1 < AUDIT_APART_MOST ? [0, 0] : [1, 1]);
    }
    expect(rows(s, "SELECT COUNT(*) AS n FROM moderation WHERE action = 'player-audit'")).toEqual([{ n: 2 * AUDIT_APART_MOST }]);
    expect([a.row().state, b.row().state]).toEqual(['active', 'active']);
  });
});

describe('a Worker ahead of its migration', () => {
  it('a database without migration 0026 still notes every job sent, so replays go on (HOR-8447 review)', async () => {
    const s = server('0');
    const runner = await account(s, 'runner@example.com');
    // As if 0026 were never applied: replay_waiting without its three columns.
    s.db.exec('DROP INDEX replay_waiting_game');
    s.db.exec('DROP INDEX replay_waiting_kind');
    s.db.exec('DROP INDEX replay_waiting_players');
    s.db.exec('DROP INDEX replay_waiting_players_kind');
    s.db.exec('DROP INDEX replay_waiting_players_old');
    for (const c of ['build', 'data', 'ticks', 'kind']) s.db.exec(`ALTER TABLE replay_waiting DROP COLUMN ${c}`);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { run } = await playRun(s, runner);
    expect(rows(s, 'SELECT reason FROM replay_waiting')).toEqual([{ reason: 'sample' }]);
    await s.deliver();
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });
});

// HOR-8473's pull with HOR-8447's leases: a job below a place waits parked in D1, and players lease parked jobs alone;
// the box's pull leaves a job alone while its leases stand, and sends it in its turn once it's the box's again.
describe("the box's pull and the players' leases (HOR-8473 with HOR-8447)", () => {
  it('a job leased to players is never pulled for the box while its leases stand; lapsed, it is ready at once and the box proves it', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const { run } = await playRun(s, runner);
    // Parked in D1, nothing on the queue: the box full as it came.
    expect(s.queue.sent).toEqual([]);
    expect(rows(s, 'SELECT ready IS NOT NULL AS parked FROM replay_waiting')).toEqual([{ parked: 1 }]);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    // The box free and the cron's pull: the job is the players' while its lease stands, so nothing is sent.
    await s.deliver();
    expect(boxJobs).toEqual([]);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'open' }]);
    // The lease lapses: the job back to players (HOR-8829), ready at once, theirs alone for AGAIN_PLAYERS_FIRST_MS
    // (HOR-9430), then the box's to pull too, and the next pull sends it.
    s.advance(LEASE_MOST_MS + 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'again', why: 'a lease lapsed' }]);
    expect((rows(s, 'SELECT ready FROM replay_waiting')[0].ready as number) <= s.now).toBe(true);
    await s.deliver();
    expect(boxJobs).toEqual([]);
    s.advance(AGAIN_PLAYERS_FIRST_MS);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('a job pulled for the box and on its way is never leased', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    await playRun(s, runner);
    // The box has room: the pull sends the job (its message on the queue, not yet taken).
    await s.pull();
    expect(s.queue.sent).toHaveLength(1);
    expect(rows(s, 'SELECT ready FROM replay_waiting')).toEqual([{ ready: null }]);
    expect(await ask(s, a)).toMatchObject({ none: true });
    expect(rows(s, 'SELECT * FROM player_leases')).toEqual([]);
  });
});

// HOR-9096 (4 Dec, live): 1,744 open jobs on 474 accounts that nothing could play, some holding Terror top places. One
// app's verdict came back and no partner was drawn (an old build's, a thin pool); two days on the hourly sweep deleted
// that lease, and an open job with no lease standing is no app's (its first lease needs it unmarked, its partner a lease
// standing) and never the box's (its pull passes an open job by).
describe('an open job left with too few leases (HOR-9096)', () => {
  /** A run played and one app's honest verdict on it in; no other app asks, so no partner is ever drawn. */
  async function lone(s: Server) {
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const { run } = await playRun(s, runner);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    expect((await tell(s, a, la.lease, honest(la.job))).status).toBe(200);
    return { runner, a, run, la };
  }

  it("one app's verdict in and no partner drawn: two days on, the sweep keeps its lease and hands the job to the box, which proves it", async () => {
    const s = server('1');
    const { runner, run, la } = await lone(s);
    // The players' while it waits for a partner: never the box's to pull.
    await s.deliver();
    expect(boxJobs).toEqual([]);
    s.advance(2 * 24 * 3600_000 + 5 * 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'no partner in time' }]);
    expect(rows(s, 'SELECT state FROM player_leases WHERE lease = ?', la.lease)).toEqual([{ state: 'back' }]);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('its lease back less than PARTNER_WAIT_MS ago, still the players’ and a partner may come; past it, the box’s', async () => {
    const s = server('1');
    await lone(s);
    s.advance(PARTNER_WAIT_MS - 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'open' }]);
    // A partner drawn and its lease out: never the box's while it replays, however long the first verdict waited.
    const b = await account(s, 'b@example.com');
    const lb = await ask(s, b);
    if (!('lease' in lb)) throw new Error('no lease');
    s.advance(2 * 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'open' }]);
    // Its lease gone and the job still open with its one verdict: the wait counted from the partner's lease.
    s.db.prepare("UPDATE player_leases SET state = 'dropped' WHERE lease = ?").run(lb.lease);
    s.advance(PARTNER_WAIT_MS - 5 * 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'open' }]);
    s.advance(10 * 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'no partner in time' }]);
  });

  it("live's 1,744: an open job whose leases the old sweep deleted is the box's at the next sweep, which proves it", async () => {
    const s = server('1');
    const { runner, run } = await lone(s);
    s.db.prepare('DELETE FROM player_leases').run();
    s.advance(60 * 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'no lease standing' }]);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it("a job of three apps with two verdicts in waits for its third, then is the box's as one of two is", async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_TOP_APPS: '3' });
    const { la } = await lone(s);
    const job = jobOfLease(s, la.lease);
    s.db.prepare('UPDATE player_jobs SET top = 1').run();
    s.db
      .prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state, verdict, back) SELECT 'second', job, 'other', 0, 'y', ?, ?, 'back', verdict, ? FROM player_leases WHERE lease = ?")
      .run(s.now, s.now + LEASE_MOST_MS, s.now, la.lease);
    expect(rows(s, 'SELECT COUNT(*) AS n FROM player_leases WHERE job = ?', job)).toEqual([{ n: 2 }]);
    s.advance(PARTNER_WAIT_MS - 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'open' }]);
    // Past its wait for a second lease too (SECOND_LEAST_MS, SECOND_SPREAD_MS), counted from whichever is later.
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS + 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'no partner in time' }]);
  });

  it('the sweep reads the open jobs by their own index and each one’s leases by theirs, a bounded batch', async () => {
    const s = server('1');
    await lone(s);
    const seen = new Set<string>();
    const prepare = s.env.DB.prepare.bind(s.env.DB);
    s.env.DB.prepare = ((sql: string) => (seen.add(sql), prepare(sql))) as typeof s.env.DB.prepare;
    try {
      s.advance(PARTNER_WAIT_MS + 60_000);
      await sweepPlayerReplays(s.env, s.now);
    } finally {
      s.env.DB.prepare = prepare;
    }
    const stranded = [...seen].filter((sql) => /^\s*SELECT/i.test(sql) && /standing = 0/.test(sql));
    expect(stranded).toHaveLength(1);
    expect(stranded[0]).toMatch(/LIMIT \?4/);
    const plan = (s.db.prepare(`EXPLAIN QUERY PLAN ${stranded[0]}`).all(0, 0, 0, 1) as { detail: string }[]).map((r) => r.detail);
    // No scan of the jobs' table or the leases': the open jobs' partial index, and each job's leases by their job.
    expect(plan.filter((d) => /^SCAN (j|l|player_jobs|player_leases)$/.test(d)), plan.join('\n')).toEqual([]);
    expect(plan.some((d) => /player_jobs_(drawable|lapsed|second)/.test(d)), plan.join('\n')).toBe(true);
    expect(plan.some((d) => /player_leases_job/.test(d)), plan.join('\n')).toBe(true);
  });
});

// Players' apps replaying runs of other builds than their own (playerKits.ts, the owner's 23 Nov: 35,000 jobs of the
// old build waited, which no app could take): an app that fetches kits is leased a run of any build with a kit served,
// that kit named with it; one that doesn't, its own build's alone, as before.
describe("other builds' runs, with their replay kits (playerKits.ts)", () => {
  const OLD = '20261120.1';
  /** OLD's kit served, as kitPut.ts puts it: the kit, then its manifest. What a lease names of it. */
  function serveKit(s: Server, build = OLD) {
    const runs = s.env.RUNS as unknown as ReturnType<typeof fakeBucket>;
    const bytes = new TextEncoder().encode(`the kit of ${build}`);
    const kit = { build, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
    runs.objects.set(`kits/${build}.json.gz`, bytes);
    runs.objects.set(`kits/${build}.json`, new TextEncoder().encode(JSON.stringify({ ...kit, commit: 'c5eee10c6', hooked: true, at: s.now })));
    // A build's simulation, so its runs start (replayer.ts hasSimulation).
    runs.objects.set(`builds/${build}.sim.gz`, new TextEncoder().encode('sim'));
    forgetKits();
    return { kit, bytes };
  }
  /** `who` playing (or asking) on build `build`. */
  const onBuild = (who: Who, build: string): Who => ({ ...who, auth: { ...who.auth, 'x-d2s-build': build } });
  /** A fake app's lease ask that says it fetches kits. */
  async function askKits(s: Server, who: Who): Promise<LeaseAnswer> {
    const answer = await s.call('POST', '/v1/replays/lease', { headers: who.auth, body: { data: DATA, kits: true }, ip: who.ip });
    expect(answer.status).toBe(200);
    return (await answer.json()) as LeaseAnswer;
  }

  it("an app that fetches kits is leased the old build's run, its kit named; one that doesn't, nothing of it; two agreeing prove it", async () => {
    const s = server('1');
    const { kit } = serveKit(s);
    const runner = onBuild(await account(s, 'runner@example.com'), OLD);
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { run } = await playRun(s, runner);
    expect(rows(s, 'SELECT build FROM replay_waiting')).toEqual([{ build: OLD }]);
    // On its own build alone (an app before kits): nothing of the old build's.
    expect(await ask(s, a)).toMatchObject({ none: true });
    expect(rows(s, 'SELECT * FROM player_leases')).toEqual([]);
    const la = await askKits(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    expect(la.kit).toEqual(kit);
    expect(la.job.build).toBe(OLD);
    expect(rows(s, 'SELECT build FROM player_jobs')).toEqual([{ build: OLD }]);
    expect(rows(s, 'SELECT kits FROM player_askers WHERE account = ?', a.id)).toEqual([{ kits: 1 }]);
    // Its second lease after the wait, drawn among the apps that fetch kits too.
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    const lb = await askKits(s, b);
    if (!('lease' in lb)) throw new Error('no second lease');
    expect(lb.kit).toEqual(kit);
    expect(jobOfLease(s, lb.lease)).toBe(jobOfLease(s, la.lease));
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, b, lb.lease, honest(lb.job));
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'proven' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('a run of its own build names no kit; without a kit served, an app that fetches kits gets its own build alone', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const old = onBuild(await account(s, 'old@example.com'), OLD);
    const a = await account(s, 'a@example.com');
    await s.env.RUNS!.put(`builds/${OLD}.sim.gz`, 'sim');
    forgetKits();
    await playRun(s, old);
    expect(await askKits(s, a)).toMatchObject({ none: true });
    await playRun(s, runner);
    const la = await askKits(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    expect(la.job.build).toBe('dev');
    expect(la.kit).toBeUndefined();
  });

  it("an app that fetches kits reads few rows too: each build's waiting jobs, drawable jobs and apps asking by HOR-8519's indexes, none scanned", async () => {
    const s = server('1', '0', '4');
    serveKit(s);
    const runner = onBuild(await account(s, 'runner@example.com'), OLD);
    const a = await account(s, 'a@example.com');
    const others = [];
    for (let i = 0; i < 5; i++) others.push(await account(s, `other${i}@example.com`));
    await playRun(s, runner);
    const seen = new Set<string>();
    const prepare = s.env.DB.prepare.bind(s.env.DB);
    s.env.DB.prepare = ((sql: string) => (seen.add(sql), prepare(sql))) as typeof s.env.DB.prepare;
    try {
      expect(await askKits(s, a)).toMatchObject({ lease: expect.any(String) });
      s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
      for (const o of others) await askKits(s, o);
      const drawn = jobsSecond(s).for;
      if (drawn) await askKits(s, others.find((o) => o.id === drawn)!);
    } finally {
      s.env.DB.prepare = prepare;
    }
    // The old build's run, leased twice, its second to another app that fetches kits.
    expect(rows(s, "SELECT COUNT(*) AS n FROM player_leases WHERE state = 'out'")).toEqual([{ n: 2 }]);
    const reads = [...seen].filter((sql) => /^\s*SELECT/i.test(sql) && /(replay_waiting|player_jobs|player_leases|player_askers|player_replayers|replay_canaries)/.test(sql));
    const used = new Set<string>();
    for (const sql of reads) {
      const plan = (s.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail);
      expect(plan.filter((d) => /^SCAN /.test(d) && !/USING (?:COVERING )?INDEX player_replayers_stopped/.test(d)), sql).toEqual([]);
      if (/FROM replay_waiting/.test(sql)) expect(plan.filter((d) => /TEMP B-TREE/.test(d)), sql).toEqual([]);
      for (const d of plan) used.add(/INDEX (\w+)/.exec(d)?.[1] ?? '');
    }
    for (const index of ['replay_waiting_players', 'replay_waiting_players_kind', 'player_jobs_drawable', 'player_jobs_lapsed', 'player_jobs_second', 'player_askers_game']) expect(used).toContain(index);
  });

  it("a row noted with another build or data than its job's (the backfill's guess) is set to the job's own and passed over", async () => {
    const s = server('1');
    serveKit(s);
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    await playRun(s, runner);
    // Parked before migration 0026 noted it, then given the old build by the backfill of 24 Nov: its run is dev's.
    s.db.prepare('UPDATE replay_waiting SET build = ?, kind = NULL, ticks = NULL').run(OLD);
    expect(await askKits(s, a)).toMatchObject({ none: true });
    expect(rows(s, 'SELECT build, data, kind, ticks FROM replay_waiting')).toEqual([{ build: 'dev', data: DATA, kind: 'run', ticks: 5 * 900 }]);
    expect(rows(s, 'SELECT * FROM player_jobs')).toEqual([]);
    const la = await askKits(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    expect(la.job.build).toBe('dev');
  });

  it("the backfill of 24 Nov gave the rows parked before migration 0026 the old build, its usual data and their kind", () => {
    const s = server('1');
    // The SQL run on live's D1 on 24 Nov (the old online runbook's step 4 for other builds' runs; kept here since that
    // runbook went with live's D1 on Cloudflare, deleted 19 Dec 2026, HOR-9552).
    const sql = "UPDATE replay_waiting SET build = '20261120.1', data = '097cff31d28a0ad8', kind = COALESCE(kind, (SELECT f.kind FROM run_facts f WHERE f.run = substr(replay_waiting.job, instr(replay_waiting.job, ':') + 10, 17))) WHERE job IN (SELECT job FROM replay_waiting WHERE build IS NULL AND asked < 1795387567316 AND job NOT LIKE '%:tail' LIMIT 1000)";
    const cut = Number(/asked < (\d+)/.exec(sql)![1]);
    const insert = s.db.prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, ready, build, data) VALUES (?, 'acc', 0, 'softcore', 250, ?, ?, ?, ?, ?)");
    insert.run('acc:softcore:rAAAAAAAAAAAAAAAA:2', cut - 1000, cut, cut, null, null);
    insert.run('acc:hardcore:rBBBBBBBBBBBBBBBB:3', cut - 2000, cut, cut, null, null);
    insert.run('acc:hardcore:rCCCCCCCCCCCCCCCC:1:tail', cut - 1000, cut, null, null, null);
    insert.run('acc:softcore:rDDDDDDDDDDDDDDDD:2', cut + 1000, cut + 1000, cut, null, null);
    insert.run('acc:softcore:rEEEEEEEEEEEEEEEE:2', cut - 1000, cut, cut, '20261122.1', DATA);
    s.db.prepare("INSERT INTO run_facts (run, account, mode, class, kind, difficulty, ended, minutes, real_minutes, gold, xp, items, deaths, flags) VALUES ('rAAAAAAAAAAAAAAAA', 'acc', 'softcore', 'amazon', 'terror', 'hell', 0, 3, 3, 0, 0, 0, 0, '[]')").run();
    // Run till it changes none, as the doc says.
    for (let i = 0; i < 5 && (s.db.prepare(sql).run().changes as number) > 0; i++);
    expect(rows(s, 'SELECT job, build, data, kind FROM replay_waiting ORDER BY job')).toEqual([
      { job: 'acc:hardcore:rBBBBBBBBBBBBBBBB:3', build: '20261120.1', data: '097cff31d28a0ad8', kind: null },
      { job: 'acc:hardcore:rCCCCCCCCCCCCCCCC:1:tail', build: null, data: null, kind: null },
      { job: 'acc:softcore:rAAAAAAAAAAAAAAAA:2', build: '20261120.1', data: '097cff31d28a0ad8', kind: 'terror' },
      { job: 'acc:softcore:rDDDDDDDDDDDDDDDD:2', build: null, data: null, kind: null },
      { job: 'acc:softcore:rEEEEEEEEEEEEEEEE:2', build: '20261122.1', data: DATA, kind: null },
    ]);
  });

  it('a signed-in app fetches the kit its lease named, with its SHA-256; no session, no dial, no kit or no lease of it, none', async () => {
    const s = server('1');
    const { kit, bytes } = serveKit(s);
    const runner = onBuild(await account(s, 'runner@example.com'), OLD);
    const a = await account(s, 'a@example.com');
    // No lease of that build out (HOR-9409): none, and the bucket never read.
    const get = vi.spyOn(s.env.RUNS!, 'get');
    expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(404);
    expect(get).not.toHaveBeenCalled();
    await playRun(s, runner);
    const la = await askKits(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    const got = await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth });
    expect(got.status).toBe(200);
    expect(got.headers.get('x-d2s-kit-sha256')).toBe(kit.sha256);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes);
    expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: { 'x-d2s-build': 'dev' } })).status).toBe(401);
    expect((await s.call('GET', '/v1/replays/kit/20261124.1', { headers: a.auth })).status).toBe(404);
    // The owner's view lists what's served.
    const view = (await (await s.call('GET', '/v1/admin/kits', { headers: { authorization: `Bearer ${ADMIN}` } })).json()) as { kits: { build: string; sha256: string }[] };
    expect(view.kits).toEqual([expect.objectContaining({ build: OLD, sha256: kit.sha256, hooked: true })]);
    const off = server('0');
    serveKit(off);
    const b = await account(off, 'b@example.com');
    expect((await off.call('GET', `/v1/replays/kit/${OLD}`, { headers: b.auth })).status).toBe(404);
  });

  describe('who may fetch a kit (HOR-9409): the lease\'s own checks, and a lease of that build out, all before the bucket', () => {
    /** An app holding a lease of OLD's run, with the bucket's reads watched from then on. */
    async function leased(extra: Record<string, string> = {}) {
      const s = server('1', '0', '1', extra);
      serveKit(s);
      const runner = onBuild(await account(s, 'runner@example.com'), OLD);
      const a = await account(s, 'a@example.com');
      await playRun(s, runner);
      const la = await askKits(s, a);
      if (!('lease' in la)) throw new Error('no lease');
      const get = vi.spyOn(s.env.RUNS!, 'get');
      const kitAsk = (headers: Record<string, string> = {}) => s.call('GET', `/v1/replays/kit/${OLD}`, { headers: { ...a.auth, ...headers } });
      return { s, a, la, get, kitAsk };
    }

    it('serves it while the lease is out, and for KIT_LEASE_GRACE_MS past its due; not after, nor to another account', async () => {
      const { s, la, kitAsk, get } = await leased();
      expect((await kitAsk()).status).toBe(200);
      s.advance(la.due - s.now + KIT_LEASE_GRACE_MS - 60_000);
      expect((await kitAsk()).status).toBe(200);
      s.advance(2 * 60_000);
      get.mockClear();
      expect((await kitAsk()).status).toBe(404);
      expect(get).not.toHaveBeenCalled();
      const b = await account(s, 'b@example.com');
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: b.auth })).status).toBe(404);
      expect(get).not.toHaveBeenCalled();
    });

    it("refuses another build's kit than the lease's, even one served", async () => {
      const { s, a, get } = await leased();
      serveKit(s, '20261122.1');
      get.mockClear();
      expect((await s.call('GET', '/v1/replays/kit/20261122.1', { headers: a.auth })).status).toBe(404);
      expect(get).not.toHaveBeenCalled();
    });

    it("refuses an app whose replays were stopped, another app's by its User-Agent, and any while online is shut", async () => {
      const stopped = await leased();
      stopped.s.db.prepare('INSERT INTO player_replayers (account, stopped) VALUES (?, ?) ON CONFLICT (account) DO UPDATE SET stopped = excluded.stopped').run(stopped.a.id, stopped.s.now);
      expect((await stopped.kitAsk()).status).toBe(404);
      expect(stopped.get).not.toHaveBeenCalled();
      const clone = await leased();
      const agent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) AnotherSurvivors/1 Chrome/152.0 Electron/45.5.0 Safari/537.36';
      // Refused at the door (HOR-9404), or by the kit's own check where the switch is at count.
      expect((await clone.kitAsk({ 'user-agent': agent })).status).toBe(403);
      clone.s.env.FOREIGN_RUNS = 'count';
      expect((await clone.kitAsk({ 'user-agent': agent })).status).toBe(404);
      expect(clone.get).not.toHaveBeenCalled();
      const shut = await leased();
      expect((await shut.s.call('POST', '/v1/admin/shut', { headers: { authorization: `Bearer ${ADMIN}` }, body: { shut: true, reason: 'the test' } })).status).toBe(200);
      expect((await shut.kitAsk()).status).toBe(404);
      expect(shut.get).not.toHaveBeenCalled();
    });

    it("serves a made canary's kit, its job the waiting one's", async () => {
      const s = server('1');
      serveKit(s);
      const a = await account(s, 'a@example.com');
      s.db.prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, ready, build, data) VALUES ('acc:softcore:rAAAAAAAAAAAAAAAA:2', 'acc', 0, 'softcore', 250, ?1, ?1, ?1, ?2, ?3)").run(s.now, OLD, DATA);
      s.db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state) VALUES ('l0000000000000000000000a', ?1, ?2, 1, 'n', ?3, ?4, 'out')").run(`acc:softcore:rAAAAAAAAAAAAAAAA:2${MADE}`, a.id, s.now, s.now + 60_000);
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(200);
    });

    it("serves an ordinary canary's kit (HOR-9409's review): a refused run of the old build, leased across builds, its job in replay_canaries alone", async () => {
      const s = server('1');
      serveKit(s);
      serveKit(s, '20261122.1');
      const cheat = onBuild(await account(s, 'cheat@example.com'), OLD);
      const { run } = await playRun(s, cheat);
      box = () => ({ parted: { act: 1, tick: 900, why: "the world's checksum differs from batch 1's" }, agreed: [] });
      await s.deliver();
      box = () => ({});
      expect(rows(s, 'SELECT build FROM replay_canaries')).toEqual([{ build: OLD }]);
      const row = cheat.row();
      s.db.prepare("UPDATE accounts SET state = 'hidden', auth_v = auth_v + 1 WHERE id = ?").run(cheat.id);
      await tellState(s.env, row, 'hidden', (row.auth_v ?? 0) + 1, s.now);
      const a = await account(s, 'a@example.com');
      const draws = [CANARY_SHARE / 2, 0.5, 0.25, 0.75, 0.1, 0.9, 0.3, 0.6];
      let i = 0;
      const l = await lease(s.env, a.row(), 'dev', DATA, s.now, () => draws[i++ % draws.length], 1, 'n', true);
      if (!('lease' in l)) throw new Error('no canary');
      expect(l.kit?.build).toBe(OLD);
      expect(rows(s, 'SELECT canary, job FROM player_leases WHERE lease = ?', l.lease)).toEqual([{ canary: 1, job: expect.stringContaining(run) }]);
      expect(rows(s, 'SELECT COUNT(*) AS n FROM player_jobs')).toEqual([{ n: 0 }]);
      const get = vi.spyOn(s.env.RUNS!, 'get');
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(200);
      // Not another build's, not another account's, not past its grace; none of them read the bucket.
      get.mockClear();
      expect((await s.call('GET', '/v1/replays/kit/20261122.1', { headers: a.auth })).status).toBe(404);
      const b = await account(s, 'b@example.com');
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: b.auth })).status).toBe(404);
      s.advance(l.due - s.now + KIT_LEASE_GRACE_MS + 60_000);
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(404);
      expect(get).not.toHaveBeenCalled();
    });

    it("serves a made canary's kit once its waiting job is a player job; refuses another build's, and a stopped app's", async () => {
      const s = server('1');
      serveKit(s);
      serveKit(s, '20261122.1');
      const a = await account(s, 'a@example.com');
      const job = 'acc:softcore:rBBBBBBBBBBBBBBBB:2';
      s.db.prepare("INSERT INTO player_jobs (job, account, created, mode, build, data, hidden, blinds, ready, state, at) VALUES (?1, 'acc', 0, 'softcore', ?2, ?3, 1, '[]', ?4, 'open', ?4)").run(job, OLD, DATA, s.now);
      s.db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state) VALUES ('l0000000000000000000000b', ?1, ?2, 1, 'n', ?3, ?4, 'out')").run(`${job}${MADE}`, a.id, s.now, s.now + 60_000);
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(200);
      expect((await s.call('GET', '/v1/replays/kit/20261122.1', { headers: a.auth })).status).toBe(404);
      s.db.prepare('INSERT INTO player_replayers (account, stopped) VALUES (?, ?)').run(a.id, s.now);
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(404);
    });

    it("keeps a made canary's kit its app's after the box judges its source (HOR-9409's second review): the lease says its build", async () => {
      const s = server('1', '0', '1', { REPLAY_PLAYER_CANARY_MADE: '1' });
      serveKit(s);
      serveKit(s, '20261122.1');
      const runner = onBuild(await account(s, 'runner@example.com'), OLD);
      await playRun(s, runner);
      const [waiting] = rows(s, 'SELECT job FROM replay_waiting') as { job: string }[];
      const a = await account(s, 'a@example.com');
      let i = 0;
      const l = await lease(s.env, a.row(), 'dev', DATA, s.now, () => (i++ === 0 ? CANARY_SHARE / 2 : (i * 0.6180339887) % 1), 1, 'n', true);
      if (!('lease' in l)) throw new Error('no made canary');
      expect(rows(s, 'SELECT job, canary, build FROM player_leases WHERE lease = ?', l.lease)).toEqual([{ job: `${waiting.job}${MADE}`, canary: 1, build: OLD }]);
      // The box judges the source: gone from replay_waiting, never a player job.
      s.db.prepare('DELETE FROM replay_waiting WHERE job = ?').run(waiting.job);
      expect(rows(s, 'SELECT COUNT(*) AS n FROM player_jobs')).toEqual([{ n: 0 }]);
      const get = vi.spyOn(s.env.RUNS!, 'get');
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(200);
      get.mockClear();
      expect((await s.call('GET', '/v1/replays/kit/20261122.1', { headers: a.auth })).status).toBe(404);
      const b = await account(s, 'b@example.com');
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: b.auth })).status).toBe(404);
      for (const state of ['back', 'dropped']) {
        s.db.prepare('UPDATE player_leases SET state = ? WHERE lease = ?').run(state, l.lease);
        expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status, state).toBe(404);
      }
      s.db.prepare("UPDATE player_leases SET state = 'lapsed' WHERE lease = ?").run(l.lease);
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(200);
      s.db.prepare('INSERT INTO player_replayers (account, stopped) VALUES (?, ?) ON CONFLICT (account) DO UPDATE SET stopped = excluded.stopped').run(a.id, s.now);
      get.mockClear();
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(404);
      s.db.prepare('UPDATE player_replayers SET stopped = NULL WHERE account = ?').run(a.id);
      s.advance(l.due - s.now + KIT_LEASE_GRACE_MS + 60_000);
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(404);
      expect(get).not.toHaveBeenCalled();
    });

    it('writes every lease its build: a player job\'s and an ordinary canary\'s alike', async () => {
      const { s, la } = await leased();
      expect(rows(s, 'SELECT build FROM player_leases WHERE lease = ?', la.lease)).toEqual([{ build: OLD }]);
    });

    it("a lease from before migration 0048 (no build) is matched by its job; '#made' only as its suffix", async () => {
      const s = server('1');
      serveKit(s);
      const a = await account(s, 'a@example.com');
      const job = 'acc:softcore:rCCCCCCCCCCCCCCCC:2';
      s.db.prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, ready, build, data) VALUES (?1, 'acc', 0, 'softcore', 250, ?2, ?2, ?2, ?3, ?4)").run(job, s.now, OLD, DATA);
      // A plain lease naming a waiting job is no lease of a job of that build: only a made canary's is.
      s.db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state) VALUES ('l0000000000000000000000d', ?1, ?2, 0, 'n', ?3, ?4, 'out')").run(job, a.id, s.now, s.now + 60_000);
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(404);
      s.db.prepare("UPDATE player_leases SET job = ?1 WHERE lease = 'l0000000000000000000000d'").run(`${job}${MADE}`);
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(200);
    });

    it("reads the account's own leases by player_leases_player, never every player's recent ones by player_leases_due", async () => {
      expect(KIT_LEASE_LONGEST_MS).toBe(LEASE_MOST_MS);
      const { s, kitAsk } = await leased();
      const asked: string[] = [];
      const prepare = s.env.DB.prepare.bind(s.env.DB);
      const spy = vi.spyOn(s.env.DB, 'prepare').mockImplementation((sql: string) => (asked.push(sql), prepare(sql)));
      expect((await kitAsk()).status).toBe(200);
      spy.mockRestore();
      const sql = asked.find((q) => q.includes('FROM player_leases l'))!;
      for (const analyzed of [false, true]) {
        if (analyzed) s.db.exec('ANALYZE');
        const plan = (s.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all('p', OLD, 0, 0, 1) as { detail: string }[]).map((r) => r.detail);
        expect(plan.some((d) => /SEARCH l USING INDEX player_leases_player \(player=\? AND state=\? AND leased>\?\)/.test(d)), plan.join('\n')).toBe(true);
        expect(plan.some((d) => /player_leases_due/.test(d)), plan.join('\n')).toBe(false);
      }
    });

    it('with REPLAY_KIT_LEASE off, serves any app that may replay, as before', async () => {
      const s = server('1', '0', '1', { REPLAY_KIT_LEASE: 'off' });
      serveKit(s);
      const a = await account(s, 'a@example.com');
      expect((await s.call('GET', `/v1/replays/kit/${OLD}`, { headers: a.auth })).status).toBe(200);
    });
  });
});

describe('the apps asking lately (HOR-8536)', () => {
  it("writes an app's row again only where its network, build or data changed, or its time is ASKER_STALE_MS old", async () => {
    const s = server('1');
    const account = { id: 'aASKER0000001', state: 'active' } as Account;
    const t = s.now;
    const asker = () => rows(s, 'SELECT net, build, data, at FROM player_askers WHERE account = ?', account.id)[0];
    await lease(s.env, account, 'dev', DATA, t, Math.random, 1, 'n1');
    expect(asker()).toEqual({ net: 'n1', build: 'dev', data: DATA, at: t });
    await lease(s.env, account, 'dev', DATA, t + 60_000, Math.random, 1, 'n1');
    expect(asker().at).toBe(t);
    await lease(s.env, account, 'dev', DATA, t + 90_000, Math.random, 1, 'n2');
    expect(asker()).toEqual({ net: 'n2', build: 'dev', data: DATA, at: t + 90_000 });
    await lease(s.env, account, 'b2', DATA, t + 100_000, Math.random, 1, 'n2');
    expect(asker()).toMatchObject({ build: 'b2', at: t + 100_000 });
    await lease(s.env, account, 'b2', 'def4560000000000', t + 110_000, Math.random, 1, 'n2');
    expect(asker()).toMatchObject({ data: 'def4560000000000', at: t + 110_000 });
    await lease(s.env, account, 'b2', 'def4560000000000', t + 110_000 + ASKER_STALE_MS - 1, Math.random, 1, 'n2');
    expect(asker().at).toBe(t + 110_000);
    await lease(s.env, account, 'b2', 'def4560000000000', t + 110_000 + ASKER_STALE_MS, Math.random, 1, 'n2');
    expect(asker().at).toBe(t + 110_000 + ASKER_STALE_MS);
    // An app that starts fetching kits (HOR-8512, migration 0030) is written at once: its second leases may be any build's.
    await lease(s.env, account, 'b2', 'def4560000000000', t + 120_000 + ASKER_STALE_MS, Math.random, 1, 'n2', true);
    expect(rows(s, 'SELECT kits, at FROM player_askers WHERE account = ?', account.id)[0]).toEqual({ kits: 1, at: t + 120_000 + ASKER_STALE_MS });
    // Never older than the pool's window while it asks: it stays in the draw.
    expect(ASKER_STALE_MS).toBeLessThan(POOL_WINDOW_MS);
  });
});

// HOR-8829, the owner's 30 Nov: "we need to rely on user client replay". A job that lost a lease for nothing the run did
// (given up, lapsed, its app asked again, its first lease not written) goes back to players' apps, RETRIES_MOST times at
// most, before it's the box's: a new partner drawn where one lease stands, else a first lease again with the ticks its
// row keeps. Never to an app that had it; never a job two apps disagreed on or both parted from.
describe('a lease lost for nothing the run did goes back to players (HOR-8829)', () => {
  const drop = (s: Server, who: Who, id: string) => s.call('POST', `/v1/replays/lease/${id}/drop`, { headers: who.auth, body: {} });
  const jobRow = (s: Server) => rows(s, 'SELECT state, why, tries, second_for FROM player_jobs')[0];

  it("a first lease given up before its second: offered again to another app with the row's ticks, never to the one that gave it up; a new pair proves it and the box plays nothing", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const c = await account(s, 'c@example.com');
    const d = await account(s, 'd@example.com');
    const { run } = await playRun(s, runner);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    const kept = rows(s, 'SELECT hidden, blinds FROM player_jobs')[0];
    expect((await drop(s, a, la.lease)).status).toBe(200);
    expect(jobRow(s)).toEqual({ state: 'again', why: 'a lease given up', tries: 1, second_for: null });
    expect(rows(s, 'SELECT players FROM replay_waiting')).toEqual([{ players: null }]);
    // The app that gave it up never has it again.
    expect(await ask(s, a)).toMatchObject({ none: true });
    // Another app's first lease, asked the very ticks the row kept: none of them told anew.
    const seen = new Set<string>();
    const prepare = s.env.DB.prepare.bind(s.env.DB);
    s.env.DB.prepare = ((sql: string) => (seen.add(sql), prepare(sql))) as typeof s.env.DB.prepare;
    let lc: LeaseAnswer;
    try {
      lc = await ask(s, c);
    } finally {
      s.env.DB.prepare = prepare;
    }
    if (!('lease' in lc)) throw new Error('no lease');
    expect(lc.job.sumsAt).toEqual(la.job.sumsAt);
    expect(rows(s, 'SELECT hidden, blinds, state, tries FROM player_jobs')).toEqual([{ ...kept, state: 'open', tries: 1 }]);
    expect(rows(s, 'SELECT players FROM replay_waiting')).toEqual([{ players: 1 }]);
    // Each read it makes for that searches an index (HOR-8519).
    for (const sql of [...seen].filter((q) => /^\s*SELECT/i.test(q) && /(replay_waiting|player_jobs|player_leases)/.test(q))) {
      const plan = (s.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail);
      expect(plan.filter((p) => /^SCAN /.test(p)), sql).toEqual([]);
    }
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    expect(await ask(s, a)).toMatchObject({ none: true });
    const ld = await ask(s, d);
    if (!('lease' in ld)) throw new Error('no lease');
    expect(ld.job.sumsAt).toEqual(la.job.sumsAt);
    await tell(s, c, lc.lease, honest(lc.job));
    await tell(s, d, ld.lease, honest(ld.job));
    expect(jobRow(s)).toMatchObject({ state: 'proven', tries: 1 });
    await s.deliver();
    expect(boxJobs).toEqual([]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('a lease given up with its partner out: the job stays the players\', a new partner drawn on another account and network, and the two prove it', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const c = await account(s, 'c@example.com');
    const { run } = await playRun(s, runner);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    expect((await drop(s, a, la.lease)).status).toBe(200);
    expect(jobRow(s)).toEqual({ state: 'open', why: null, tries: 1, second_for: null });
    // Neither the app that gave it up nor one on its network is its new partner.
    const sameNet = await s.call('POST', '/v1/replays/lease', { headers: c.auth, body: { data: DATA }, ip: a.ip });
    expect(await sameNet.json()).toMatchObject({ none: true });
    expect(await ask(s, a)).toMatchObject({ none: true });
    const lc = await ask(s, c);
    if (!('lease' in lc)) throw new Error('no lease');
    expect(lc.job.sumsAt).toEqual(lb.job.sumsAt);
    // Never a third lease standing.
    expect(rows(s, "SELECT COUNT(*) AS n FROM player_leases WHERE state IN ('out', 'back')")).toEqual([{ n: 2 }]);
    await tell(s, b, lb.lease, honest(lb.job));
    await tell(s, c, lc.lease, honest(lc.job));
    expect(jobRow(s)).toMatchObject({ state: 'proven' });
    // The lease given up is no verdict: told late, turned away.
    expect((await tell(s, a, la.lease, honest(la.job))).status).toBe(410);
    await s.deliver();
    expect(boxJobs).toEqual([]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('a lease that lapses beside a verdict in: a new partner, whose verdict settles it with the one in', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const c = await account(s, 'c@example.com');
    const { run } = await playRun(s, runner);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    await tell(s, a, la.lease, honest(la.job));
    s.advance(LEASE_MOST_MS + 60_000);
    await sweepPlayerReplays(s.env, s.now);
    expect(jobRow(s)).toEqual({ state: 'open', why: null, tries: 1, second_for: null });
    expect((await tell(s, b, lb.lease, honest(lb.job))).status).toBe(410);
    const lc = await ask(s, c);
    if (!('lease' in lc)) throw new Error('no lease');
    await tell(s, c, lc.lease, honest(lc.job));
    expect(jobRow(s)).toMatchObject({ state: 'proven' });
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('an app asking again with its lease nearly lapsed gives it up, and the job goes back to players', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    await playRun(s, runner);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    // Under AGAIN_LEAST_MS left on it: no time to replay it, so it isn't handed again (HOR-9127).
    s.advance(la.due - s.now - AGAIN_LEAST_MS + 1_000);
    expect(await ask(s, a)).toMatchObject({ none: true });
    expect(rows(s, 'SELECT state FROM player_leases WHERE lease = ?', la.lease)).toEqual([{ state: 'dropped' }]);
    expect(jobRow(s)).toEqual({ state: 'again', why: 'its app asked again', tries: 1, second_for: null });
  });

  it(`after RETRIES_MOST (${RETRIES_MOST}) times back, the next lease lost leaves it to the box, which proves it`, async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const { run } = await playRun(s, runner);
    for (let i = 0; i <= RETRIES_MOST; i++) {
      const who = await account(s, `app${i}@example.com`);
      const l = await ask(s, who);
      if (!('lease' in l)) throw new Error(`no lease ${i}`);
      expect((await drop(s, who, l.lease)).status).toBe(200);
      expect(jobRow(s)).toMatchObject(i < RETRIES_MOST ? { state: 'again', tries: i + 1 } : { state: 'box', why: 'a lease given up', tries: RETRIES_MOST });
    }
    expect(await ask(s, await account(s, 'last@example.com'))).toMatchObject({ none: true });
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('the `player-retries` dial sets how many times a job goes back (HOR-9430): at 1, the second lease lost leaves it to the box', async () => {
    const s = server('1');
    await setDial(s.env, 'playerRetries', 1, s.now - 3_600_000);
    const runner = await account(s, 'runner@example.com');
    await playRun(s, runner);
    for (let i = 0; i <= 1; i++) {
      const who = await account(s, `app${i}@example.com`);
      const l = await ask(s, who);
      if (!('lease' in l)) throw new Error(`no lease ${i}`);
      expect((await drop(s, who, l.lease)).status).toBe(200);
      expect(jobRow(s)).toMatchObject(i < 1 ? { state: 'again', tries: 1 } : { state: 'box', why: 'a lease given up', tries: 1 });
    }
  });

  it('a job again is the players\' for AGAIN_PLAYERS_FIRST_MS (HOR-9430), then the box\'s to pull: the box proves it where no app came first', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const { run } = await playRun(s, runner);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    await drop(s, a, la.lease);
    expect(jobRow(s)).toMatchObject({ state: 'again' });
    await s.deliver();
    expect(boxJobs).toEqual([]);
    s.advance(AGAIN_PLAYERS_FIRST_MS);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
    expect(await ask(s, await account(s, 'c@example.com'))).toMatchObject({ none: true });
  });

  it('a pair that disagrees, or parts alike, never goes back to players', async () => {
    for (const second of ['disagree', 'parted'] as const) {
      const s = server('1');
      const runner = await account(s, 'runner@example.com');
      const a = await account(s, 'a@example.com');
      const b = await account(s, 'b@example.com');
      const { run } = await playRun(s, runner);
      const [la, lb] = await pair(s, a, b);
      if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
      const parted = { act: 1, tick: 900, why: 'the world’s checksum differs from batch 1’s' };
      if (second === 'parted') {
        await tell(s, a, la.lease, { ...honest(la.job), parted, agreed: [] });
        await tell(s, b, lb.lease, { ...honest(lb.job), parted, agreed: [] });
      } else {
        await tell(s, a, la.lease, honest(la.job));
        const wrong = honest(lb.job);
        const hidden = lb.job.sumsAt!.find((t) => !lb.job.batches.some((x) => x.blind && x.from + x.count === t))!;
        wrong.sums![String(hidden)] = (wrong.sums![String(hidden)] + 1) >>> 0;
        await tell(s, b, lb.lease, wrong);
      }
      expect(jobRow(s)).toEqual({ state: 'box', why: second === 'parted' ? 'both parted alike' : 'the hidden checksums differ', tries: 0, second_for: b.id });
      for (const name of ['c', 'd', 'e']) expect(await ask(s, await account(s, `${name}@example.com`))).toMatchObject({ none: true });
      s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
      await sweepPlayerReplays(s.env, s.now);
      expect(await ask(s, await account(s, 'f@example.com'))).toMatchObject({ none: true });
      await s.deliver();
      expect(boxJobs).toHaveLength(1);
      expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
    }
  });

  it('migration 0038 hands back to players the jobs left to the box that way before it, still parked: a new partner where a lease stands, else a first lease; never a disagreement', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const c = await account(s, 'c@example.com');
    await playRun(s, runner);
    await playRun(s, runner);
    await playRun(s, runner);
    // Three jobs, each first leased by a, as the Worker before it left them: one given up with its partner out, one
    // given up alone, one two apps disagreed on.
    const leases: string[] = [];
    for (let i = 0; i < 3; i++) {
      const l = (await (await s.call('POST', '/v1/replays/lease', { headers: a.auth, body: { data: DATA, slots: 3 }, ip: a.ip })).json()) as LeaseAnswer;
      if (!('lease' in l)) throw new Error('no lease');
      leases.push(l.lease);
      s.db.prepare("UPDATE player_leases SET state = 'back' WHERE lease = ?").run(l.lease);
    }
    const jobs = leases.map((l) => jobOfLease(s, l));
    s.db.prepare("UPDATE player_leases SET state = 'dropped' WHERE lease = ?").run(leases[1]);
    s.db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state) VALUES ('other', ?, ?, 0, 'x', ?, ?, 'back')").run(jobs[2], b.id, s.now, s.now + 60_000);
    const old = [['a lease given up', jobs[0]], ['its app asked again', jobs[1]], ['the hidden checksums differ', jobs[2]]];
    for (const [why, job] of old) s.db.prepare("UPDATE player_jobs SET state = 'box', why = ?, settled = ?, tries = 0, second_for = ? WHERE job = ?").run(why, s.now, a.id, job);
    s.db.prepare("UPDATE player_leases SET state = 'dropped' WHERE lease = ?").run(leases[0]);
    s.db.prepare("INSERT INTO player_leases (lease, job, player, canary, net, leased, due, state) VALUES ('partner', ?, ?, 0, 'y', ?, ?, 'out')").run(jobs[0], b.id, s.now, s.now + LEASE_MOST_MS);
    const data = readFileSync(join(import.meta.dirname, '../migrations/0038_players_again.sql'), 'utf8').replace(/ALTER TABLE[^;]*;/, '');
    s.db.exec(data);
    const state = (job: string) => rows(s, 'SELECT state, tries, second_for FROM player_jobs WHERE job = ?', job)[0];
    expect(state(jobs[0])).toEqual({ state: 'open', tries: 1, second_for: null });
    expect(state(jobs[1])).toEqual({ state: 'again', tries: 1, second_for: null });
    expect(state(jobs[2])).toEqual({ state: 'box', tries: 0, second_for: a.id });
    expect(rows(s, 'SELECT job, players FROM replay_waiting ORDER BY job')).toEqual(jobs.map((job) => ({ job, players: job === jobs[1] ? null : 1 })).sort((x, y) => (x.job < y.job ? -1 : 1)));
    // c is drawn the first's new partner, and later leased the second's first lease; the third is the box's.
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    const got = new Set<string>();
    for (let i = 0; i < 2; i++) {
      const l = (await (await s.call('POST', '/v1/replays/lease', { headers: c.auth, body: { data: DATA, slots: 3 }, ip: c.ip })).json()) as LeaseAnswer;
      if ('lease' in l) got.add(jobOfLease(s, l.lease));
    }
    expect([...got].sort()).toEqual([jobs[0], jobs[1]].sort());
  });
});

describe("HOR-9052 phase 0: what the plan's numbers need (the owner's view)", () => {
  it("counts the apps asking a build, keeps the hour's count at the sweep, and reads what the box found of jobs players left it", async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { run } = await playRun(s, runner);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    expect((await playersNow(s.env, s.now)).askersNow).toEqual({ dev: 2 });
    await sweepPlayerReplays(s.env, s.now);
    const hour = new Date(Math.floor(s.now / 3600_000) * 3600_000).toISOString().slice(0, 13);
    expect((await playersNow(s.env, s.now)).askersHours).toEqual([{ hour, askers: 2, oneBuild: 2 }]);
    // Both part alike, and the box refuses it as they did.
    const parted = { act: 1, tick: 900, why: 'the world’s checksum differs from batch 1’s' };
    await tell(s, a, la.lease, { ...honest(la.job), parted, agreed: [] });
    await tell(s, b, lb.lease, { ...honest(lb.job), parted: { ...parted }, agreed: [] });
    box = () => ({ parted: { act: 1, tick: 900, why: "the world's checksum differs from batch 1's" }, agreed: [] });
    await s.deliver();
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'refused' });
    expect((await playersNow(s.env, s.now)).boxJudged).toEqual({ 'both parted alike': { proven: 0, refused: 1 } });
  });

  it('says how long the oldest audit has waited on the box', async () => {
    const s = server('1', '1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    await playRun(s, runner);
    expect((await playersNow(s.env, s.now)).auditOldestMinutes).toBeNull();
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, b, lb.lease, honest(lb.job));
    s.advance(30 * 60_000);
    expect((await playersNow(s.env, s.now)).auditOldestMinutes).toBe(30);
  });

  it('counts the established apps, in all and asking now a build, never a stopped one (before player-top-apps)', async () => {
    const s = server('1');
    const runner = await account(s, 'runner@example.com');
    const [a, b, c, d] = await Promise.all(['a', 'b', 'c', 'd'].map((n) => account(s, `${n}@example.com`)));
    await playRun(s, runner);
    expect(await playersNow(s.env, s.now)).toMatchObject({ establishedApps: 0, establishedNow: {} });
    // a and d ask; a, b and c are established, c stopped; d is new.
    const [la, ld] = await pair(s, a, d);
    if (!('lease' in la) || !('lease' in ld)) throw new Error('no lease');
    establish(s, a, b, c);
    s.db.prepare('UPDATE player_replayers SET stopped = ?, why = ? WHERE account = ?').run(s.now, 'player-apart', c.id);
    expect(await playersNow(s.env, s.now)).toMatchObject({ establishedApps: 2, establishedNow: { dev: 1 } });
    // Past the pool's window, a no longer asks; it stays established.
    s.advance(POOL_WINDOW_MS + 1);
    expect(await playersNow(s.env, s.now)).toMatchObject({ establishedApps: 2, establishedNow: {} });
  });
});

describe('HOR-9052: audits that stop blocking places (player-audit-async)', () => {
  const ASYNC = { REPLAY_PLAYER_AUDIT_ASYNC: '1' };
  /** A run of a new account's, and two apps agreeing on it with every agreement audited. */
  async function agreed(s: Server, a: Who, b: Who, email = 'runner@example.com') {
    const runner = await account(s, email);
    const { run } = await playRun(s, runner);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, b, lb.lease, honest(lb.job));
    return { runner, run };
  }

  it('counts the place at once; the box audits it after, its logs kept till then, and agreeing counts for both apps', async () => {
    const s = server('1', '1', '1', ASYNC);
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { runner, run } = await agreed(s, a, b);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'audit-after' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
    expect(await playersNow(s.env, s.now)).toMatchObject({ auditWaiting: 0, auditAfter: 1, auditOldestMinutes: null, auditAfterOldestMinutes: 0 });
    // Not yet counted for the apps: an audit's agreement counts once the box agrees.
    expect(rows(s, 'SELECT agreed FROM player_replayers WHERE account IN (?, ?)', a.id, b.id)).toEqual([{ agreed: 0 }, { agreed: 0 }]);
    await s.deliver();
    // The box played it whole from the logs it kept: the run's batches, none held back.
    expect(boxJobs).toHaveLength(1);
    expect(boxJobs[0].batches.length).toBeGreaterThan(1);
    expect(boxJobs[0].sumsAt).toBeUndefined();
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'audited' }]);
    expect(rows(s, 'SELECT agreed FROM player_replayers WHERE account IN (?, ?)', a.id, b.id)).toEqual([{ agreed: 1 }, { agreed: 1 }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
    // Nothing left waiting: the audit was played once.
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
  });

  it("the box refusing what two apps proved takes the place back as any refusal does, and counts against both apps (stopped at the second)", async () => {
    const s = server('1', '1', '1', ASYNC);
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    for (let i = 0; i < AUDIT_APART_MOST; i++) {
      const { runner, run } = await agreed(s, a, b, `cheat${i}@example.com`);
      expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
      box = () => ({ parted: { act: 1, tick: 900, why: "the world's checksum differs from batch 1's" }, agreed: [] });
      await s.deliver();
      box = () => ({});
      expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'refused' });
      const stopped = rows(s, 'SELECT stopped IS NOT NULL AS stopped FROM player_replayers WHERE account IN (?, ?)', a.id, b.id).map((r) => r.stopped);
      expect(stopped).toEqual(i + 1 < AUDIT_APART_MOST ? [0, 0] : [1, 1]);
    }
    expect(rows(s, "SELECT COUNT(*) AS n FROM moderation WHERE action = 'player-audit'")).toEqual([{ n: 2 * AUDIT_APART_MOST }]);
  });

  it('off (its default), an audited agreement waits for the box before it counts, as before', async () => {
    const s = server('1', '1');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const { runner, run } = await agreed(s, a, b);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'audit' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking' });
  });
});

describe('HOR-9052: canaries made from jobs waiting (player-canary-made)', () => {
  const MADE_ON = { REPLAY_PLAYER_CANARY_MADE: '1' };
  let calls = 0;
  /** `who`'s lease drawn as a canary (the rng under CANARY_SHARE first), then draws that differ each call, so two apps' lease ids do. */
  async function leaseCanary(s: Server, who: Who) {
    const first = calls++ * 0.137;
    let i = 0;
    return lease(s.env, who.row(), 'dev', DATA, s.now, () => (i++ === 0 ? CANARY_SHARE / 2 : (first + i * 0.6180339887) % 1), 1, netOf(who.ip));
  }
  /** The batches of a job whose checksum isn't the world's at their tick: what a real replay parts at. */
  const unmet = (job: ReplayJob) => job.batches.filter((b) => b.sum !== null && b.sum >>> 0 !== worldAt(b.from + b.count));

  it('hands a job waiting as a canary with one checksum no replay meets; the app that calls it proven is stopped, one that parts goes on', async () => {
    const s = server('1', '0', '1', MADE_ON);
    const runner = await account(s, 'runner@example.com');
    const honestApp = await account(s, 'honest@example.com');
    const liar = await account(s, 'liar@example.com');
    const { run } = await playRun(s, runner);
    const h = await leaseCanary(s, honestApp);
    if (!('lease' in h)) throw new Error('no canary');
    expect(jobOfLease(s, h.lease)).toMatch(new RegExp(`${run}.*${MADE}$`));
    // Shaped as any job, its run's and account's names gone; one checksum changed, none other.
    expect(h.job.account).toBe('');
    expect(h.job.sumsAt!.length).toBe(1 + h.job.batches.filter((x) => x.blind).length);
    expect(unmet(h.job)).toHaveLength(1);
    const at = unmet(h.job)[0];
    await report(s.env, honestApp.row(), h.lease, readVerdict({ ...honest(h.job), parted: { act: 1, tick: at.from + at.count, why: `the world's checksum differs from batch ${at.n}'s` }, agreed: [] })!, s.now);
    expect(rows(s, 'SELECT stopped FROM player_replayers WHERE account = ?', honestApp.id)).toEqual([{ stopped: null }]);
    const l = await leaseCanary(s, liar);
    if (!('lease' in l)) throw new Error('no canary');
    const warn = vi.spyOn(console, 'warn');
    await report(s.env, liar.row(), l.lease, readVerdict(honest(l.job))!, s.now);
    expect(rows(s, 'SELECT stopped IS NOT NULL AS stopped FROM player_replayers WHERE account = ?', liar.id)).toEqual([{ stopped: 1 }]);
    expect(rows(s, "SELECT action, account, run FROM moderation WHERE action = 'canary'")).toEqual([{ action: 'canary', account: liar.id, run }]);
    expect(warn.mock.calls.flat().join(' ')).toContain('a run made to part');
    expect(liar.row().state).toBe('active');
    expect(await playersNow(s.env, s.now)).toMatchObject({ canariesToday: 2, madeCanariesToday: 2 });
    // The real job is untouched: no players' row, still waiting, and the box proves it as ever.
    expect(rows(s, 'SELECT * FROM player_jobs')).toEqual([]);
    await s.deliver();
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('never hands the app the real job after, nor a made one of a job it had; off (its default), none is made', async () => {
    const s = server('1', '0', '1', MADE_ON);
    const runner = await account(s, 'runner@example.com');
    const app = await account(s, 'app@example.com');
    const other = await account(s, 'other@example.com');
    await playRun(s, runner);
    const c = await leaseCanary(s, app);
    if (!('lease' in c)) throw new Error('no canary');
    expect(await ask(s, app)).toMatchObject({ none: true });
    expect(await leaseCanary(s, app)).toMatchObject({ none: true });
    expect(await ask(s, other)).toHaveProperty('lease');
    const off = server('1');
    const r = await account(off, 'runner@example.com');
    const a = await account(off, 'app@example.com');
    await playRun(off, r);
    const real = await leaseCanary(off, a);
    if (!('lease' in real)) throw new Error('no lease');
    expect(jobOfLease(off, real.lease)).not.toContain(MADE);
    expect(unmet(real.job)).toHaveLength(0);
  });
});

describe("HOR-9052: apps' reputation (player-reputation)", () => {
  const REP = { REPLAY_PLAYER_REPUTATION: '1' };
  /** `who`'s app made established: its agreements, an audit passed, and its first lease days ago. */
  const establish = (s: Server, who: Who) =>
    s.db
      .prepare('INSERT INTO player_replayers (account, agreed, audits, since) VALUES (?, ?, ?, ?) ON CONFLICT (account) DO UPDATE SET agreed = excluded.agreed, audits = excluded.audits, since = excluded.since')
      .run(who.id, ESTABLISHED_AGREED, ESTABLISHED_AUDITS, s.now - ESTABLISHED_MS - 1);

  it('is established after its agreements, an audit passed and three days; none of them alone is enough', () => {
    const now = 10 * ESTABLISHED_MS;
    const old = now - ESTABLISHED_MS;
    expect(established({ agreed: ESTABLISHED_AGREED, audits: ESTABLISHED_AUDITS, since: old }, now)).toBe(true);
    expect(established({ agreed: ESTABLISHED_AGREED - 1, audits: ESTABLISHED_AUDITS, since: old }, now)).toBe(false);
    expect(established({ agreed: ESTABLISHED_AGREED, audits: 0, since: old }, now)).toBe(false);
    expect(established({ agreed: ESTABLISHED_AGREED, audits: ESTABLISHED_AUDITS, since: old + 1 }, now)).toBe(false);
    expect(established(null, now)).toBe(false);
  });

  it('never pairs two new apps on a job: a new app beside a new one waits for an established partner, who proves it with it', async () => {
    const s = server('1', '0', '1', REP);
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    const c = await account(s, 'c@example.com');
    const { run } = await playRun(s, runner);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la)) throw new Error('no lease');
    expect(lb).toMatchObject({ none: true });
    // Its first lease written its app's first time.
    expect(rows(s, 'SELECT since FROM player_replayers WHERE account = ?', a.id)).toEqual([{ since: expect.any(Number) }]);
    establish(s, c);
    s.advance(POOL_WINDOW_MS / 2);
    const lc = await ask(s, c);
    if (!('lease' in lc)) throw new Error('no lease for the established app');
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, c, lc.lease, honest(lc.job));
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('the box refusing at a checksum a job an app called proven counts against that app, never the one that parted', async () => {
    const s = server('1', '0', '1', REP);
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    establish(s, b);
    const cheat = await account(s, 'cheat@example.com');
    const { run } = await playRun(s, cheat);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, b, lb.lease, { ...honest(lb.job), parted: { act: 1, tick: 900, why: 'x' }, agreed: [] });
    expect(rows(s, 'SELECT why FROM player_jobs')).toEqual([{ why: 'not both proven' }]);
    box = () => ({ parted: { act: 1, tick: 900, why: "the world's checksum differs from batch 1's" }, agreed: [] });
    await s.deliver();
    expect(await proofOf(s, cheat, run)).toMatchObject({ truth: 'refused' });
    expect(rows(s, 'SELECT account, audit_apart FROM player_replayers WHERE account IN (?, ?) ORDER BY account = ?', a.id, b.id, b.id)).toEqual([
      { account: a.id, audit_apart: 1 },
      { account: b.id, audit_apart: 0 },
    ]);
    expect(rows(s, "SELECT account FROM moderation WHERE action = 'player-audit'")).toEqual([{ account: a.id }]);
  });
});

/** Apps made established (HOR-9052): their agreements, an audit passed, and their first lease days ago. */
const establish = (s: Server, ...who: Who[]) => {
  for (const w of who)
    s.db
      .prepare('INSERT INTO player_replayers (account, agreed, audits, since) VALUES (?, ?, ?, ?) ON CONFLICT (account) DO UPDATE SET agreed = excluded.agreed, audits = excluded.audits, since = excluded.since')
      .run(w.id, ESTABLISHED_AGREED, ESTABLISHED_AUDITS, s.now - ESTABLISHED_MS - 1);
};
/** `who`'s mode object's own storage (its replay_jobs, act_proofs, refusal_holds). */
const objectOf = (s: Server, who: Who) => [...s.accounts.objects.entries()].find(([name]) => name.startsWith(`${who.id}:`))![1].storage.db;

describe('HOR-9052: three established apps a job (player-top-apps, top-audit, refused-escalate)', () => {
  /** Three apps leased one job in turn, each past the wait before its lease. */
  async function three(s: Server, a: Who, b: Who, c: Who): Promise<LeaseAnswer[]> {
    const out = [await ask(s, a)];
    for (const who of [b, c]) {
      s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
      out.push(await ask(s, who));
    }
    return out;
  }

  it('a top 10 place needs three apps with the dial at 3, an escalated job three too; a craft, a place past the top 10 and the dial off two', () => {
    const top = placePriority(TOP_PLACES, 'ladder');
    const on = { playerTopApps: 3, refusedEscalate: 3, playerRefuse: 0 };
    const needOf = (priority: number, job: { strict?: true }, d: { playerTopApps: number }) => needNow({ need: 2, ...kindOf(priority, job, d) }, on);
    expect(needOf(top, {}, { playerTopApps: 3 })).toBe(3);
    expect(needOf(placePriority(1, 'tier', 250), {}, { playerTopApps: 3 })).toBe(3);
    expect(needOf(top, {}, { playerTopApps: 0 })).toBe(2);
    expect(needOf(REASONS.craft, {}, { playerTopApps: 3 })).toBe(2);
    expect(needOf(REASONS.place, {}, { playerTopApps: 3 })).toBe(2);
    expect(needOf(REASONS.place, { strict: true }, { playerTopApps: 0 })).toBe(3);
    // Each read through the dials as they are now (the review of 3 Dec): set back to their defaults, two again.
    const off = { playerTopApps: 0, refusedEscalate: 0, playerRefuse: 0 };
    expect(needNow({ need: 2, top: 1, strict: 0 }, off)).toBe(2);
    expect(needNow({ need: 2, top: 0, strict: 1 }, off)).toBe(2);
    expect(needNow({ need: 3, top: 0, strict: 0 }, off)).toBe(2);
    expect(needNow({ need: 3, top: 0, strict: 0 }, { ...off, playerRefuse: 3 })).toBe(3);
    expect(PLAYER_TOP_APPS_BAND).toEqual([TOP_PLACE_LEAST, REASONS.craft]);
    // The ladder's top 10 the players' with the dial alone; a craft and a tail never.
    expect(playersMay(top, false, true)).toBe(true);
    expect(playersMay(top)).toBe(false);
    expect(playersMay(REASONS.craft, true, true)).toBe(false);
  });

  it("goes to established apps alone; three agreeing count the place at once, and the box audits it after at TOP_AUDIT_AFTER", async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_TOP_APPS: '3' });
    const runner = await account(s, 'runner@example.com');
    const [a, b, c, fresh] = [await account(s, 'a@example.com'), await account(s, 'b@example.com'), await account(s, 'c@example.com'), await account(s, 'new@example.com')];
    establish(s, a, b, c);
    const { run } = await playRun(s, runner);
    s.db.prepare('UPDATE replay_waiting SET priority = ?').run(placePriority(TOP_PLACES, 'ladder'));
    expect(await ask(s, fresh)).not.toHaveProperty('lease');
    const leases = await three(s, a, b, c);
    for (const l of leases) if (!('lease' in l)) throw new Error('no lease');
    expect(rows(s, 'SELECT need, top, strict FROM player_jobs')).toEqual([{ need: 2, top: 1, strict: 0 }]);
    expect(new Set(leases.map((l) => 'lease' in l && jobOfLease(s, l.lease))).size).toBe(1);
    // A fourth never: the new app asking again past the wait is handed none of it.
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    expect(await ask(s, fresh)).not.toHaveProperty('lease');
    const [la, lb, lc] = leases as Extract<LeaseAnswer, { lease: string }>[];
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, b, lb.lease, honest(lb.job));
    // Two of three: nothing settled yet.
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'open' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking' });
    await tell(s, c, lc.lease, honest(lc.job));
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'audit-after' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
    expect(objectOf(s, runner).prepare("SELECT priority FROM replay_jobs WHERE run = ? AND state = 'queued'").all(run)).toEqual([{ priority: TOP_AUDIT_AFTER }]);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'audited' }]);
    expect(rows(s, 'SELECT agreed FROM player_replayers WHERE account IN (?, ?, ?)', a.id, b.id, c.id)).toEqual([0, 1, 2].map(() => ({ agreed: ESTABLISHED_AGREED + 1 })));
  });

  it('one app of three parting is not proven: the box plays it, as any job apps disagree on', async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_TOP_APPS: '3', REPLAY_TOP_AUDIT: '0' });
    const runner = await account(s, 'runner@example.com');
    const [a, b, c] = [await account(s, 'a@example.com'), await account(s, 'b@example.com'), await account(s, 'c@example.com')];
    establish(s, a, b, c);
    const { run } = await playRun(s, runner);
    s.db.prepare('UPDATE replay_waiting SET priority = ?').run(placePriority(TOP_PLACES, 'ladder'));
    const [la, lb, lc] = (await three(s, a, b, c)) as Extract<LeaseAnswer, { lease: string }>[];
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, b, lb.lease, honest(lb.job));
    await tell(s, c, lc.lease, { ...honest(lc.job), parted: { act: 1, tick: 900, why: 'x' }, agreed: [] });
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'not all proven' }]);
    await s.deliver();
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('an account refused that many times today is escalated: three established apps, and the box audits before it counts', async () => {
    const s = server('1', '0', '1', { REPLAY_REFUSED_ESCALATE: '2' });
    const runner = await account(s, 'runner@example.com');
    const [a, b, c] = [await account(s, 'a@example.com'), await account(s, 'b@example.com'), await account(s, 'c@example.com')];
    establish(s, a, b, c);
    const { run } = await playRun(s, runner);
    for (const old of ['rOLD1', 'rOLD2']) objectOf(s, runner).prepare("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'refused', ?)").run(old, s.now);
    const [la, lb, lc] = (await three(s, a, b, c)) as Extract<LeaseAnswer, { lease: string }>[];
    expect(rows(s, 'SELECT need, top, strict FROM player_jobs')).toEqual([{ need: 2, top: 0, strict: 1 }]);
    // The app is told nothing of it.
    expect(la.job).not.toHaveProperty('strict');
    for (const [who, l] of [[a, la], [b, lb], [c, lc]] as const) await tell(s, who, l.lease, honest(l.job));
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'audit' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking' });
    await s.deliver();
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('refused once with the dial at 2, or the dial off (its default), a job is two apps as ever', async () => {
    for (const extra of [{ REPLAY_REFUSED_ESCALATE: '2' }, {}] as Record<string, string>[]) {
      const s = server('1', '0', '1', extra);
      const runner = await account(s, 'runner@example.com');
      const [a, b] = [await account(s, 'a@example.com'), await account(s, 'b@example.com')];
      await playRun(s, runner);
      const refused = 'REPLAY_REFUSED_ESCALATE' in extra ? ['rOLD1'] : ['rOLD1', 'rOLD2', 'rOLD3'];
      for (const old of refused) objectOf(s, runner).prepare("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'refused', ?)").run(old, s.now);
      const [la] = await pair(s, a, b);
      expect(la).toHaveProperty('lease');
      expect(rows(s, 'SELECT need, top, strict FROM player_jobs')).toEqual([{ need: 2, top: 0, strict: 0 }]);
    }
  });

  it('an escalated account\'s top 10 place is audited before it counts, top-audit at 0 or not (the review of 3 Dec)', async () => {
    const s = server('1', '0', '1', { REPLAY_REFUSED_ESCALATE: '2', REPLAY_PLAYER_TOP_APPS: '3', REPLAY_TOP_AUDIT: '0' });
    const runner = await account(s, 'runner@example.com');
    const [a, b, c] = [await account(s, 'a@example.com'), await account(s, 'b@example.com'), await account(s, 'c@example.com')];
    establish(s, a, b, c);
    const { run } = await playRun(s, runner);
    s.db.prepare('UPDATE replay_waiting SET priority = ?').run(placePriority(TOP_PLACES, 'ladder'));
    for (const old of ['rOLD1', 'rOLD2']) objectOf(s, runner).prepare("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'refused', ?)").run(old, s.now);
    const [la, lb, lc] = (await three(s, a, b, c)) as Extract<LeaseAnswer, { lease: string }>[];
    expect(rows(s, 'SELECT top, strict FROM player_jobs')).toEqual([{ top: 1, strict: 1 }]);
    for (const [who, l] of [[a, la], [b, lb], [c, lc]] as const) await tell(s, who, l.lease, honest(l.job));
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'audit' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking' });
  });

  it('a dial set back to its default lets go of the jobs it raised: two verdicts settle them at the sweep (the review of 3 Dec)', async () => {
    const s = server('1');
    await setDial(s.env, 'playerTopApps', 3, s.now);
    const runner = await account(s, 'runner@example.com');
    const [a, b, c] = [await account(s, 'a@example.com'), await account(s, 'b@example.com'), await account(s, 'c@example.com')];
    establish(s, a, b, c);
    const { run } = await playRun(s, runner);
    s.db.prepare('UPDATE replay_waiting SET priority = ?').run(placePriority(TOP_PLACES, 'ladder'));
    const [la, lb] = (await three(s, a, b, c)) as Extract<LeaseAnswer, { lease: string }>[];
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, b, lb.lease, honest(lb.job));
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'open' }]);
    await setDial(s.env, 'playerTopApps', null, s.now);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'proven' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('jobs no established app can partner never keep the others out of the draw, and go to the box after their wait (the reviews of 3 Dec)', async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_REPUTATION: '1' });
    // Jobs whose first lease is a new app's (an established partner alone) arriving all along: seven before, two after a
    // job whose first lease is an app established since. Only an established app could partner the nine.
    // Signed in first, an hour apart past the 20 codes a network may ask an hour.
    const who: Who[] = [];
    for (let i = 0; i < 22; i++) {
      if (i === 18) s.advance(3600_000);
      who.push(await account(s, `who${i}@example.com`));
    }
    const firsts: [Who, Extract<LeaseAnswer, { lease: string }>][] = [];
    for (let i = 0; i < 10; i++) {
      await playRun(s, who[i]);
      const app = who[10 + i];
      const l = await ask(s, app);
      if (!('lease' in l)) throw new Error('no first lease');
      await tell(s, app, l.lease, honest(l.job));
      firsts.push([app, l]);
    }
    // The target's first app established since, and no longer among those asking: no partner for the nine.
    establish(s, firsts[7][0]);
    s.db.prepare('UPDATE player_askers SET at = 0 WHERE account = ?').run(firsts[7][0].id);
    const target = jobOfLease(s, firsts[7][1].lease);
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    // Drawn at once, a new app its partner: the nine are read apart, their own first five.
    await ask(s, who[20]);
    const drawn = rows(s, 'SELECT job, second_for FROM player_jobs WHERE second_for IS NOT NULL');
    expect(drawn.map((r) => r.job)).toEqual([target]);
    expect(rows(s, "SELECT COUNT(*) AS n FROM player_jobs WHERE state = 'box'")).toEqual([{ n: 0 }]);
    // Past their wait, the first five of them the box's, then the rest.
    s.advance(ESTABLISHED_WAIT_MS);
    const late = who[21];
    const first = await ask(s, late);
    expect(rows(s, "SELECT COUNT(*) AS n FROM player_jobs WHERE state = 'box' AND why = 'no established partner in time'")).toEqual([{ n: 5 }]);
    // Its lease told, where it got one: an app asking with its lease out is handed that lease again and draws nothing (HOR-9127).
    if ('lease' in first) await tell(s, late, first.lease, honest(first.job));
    await ask(s, late);
    expect(rows(s, "SELECT COUNT(*) AS n FROM player_jobs WHERE state = 'box' AND why = 'no established partner in time'")).toEqual([{ n: 9 }]);
  });

  it("a job an app still replays is never the box's for want of an established partner; its wait counts from its verdict (the second review of 3 Dec)", async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_REPUTATION: '1' });
    const runner = await account(s, 'runner@example.com');
    await playRun(s, runner);
    const first = await account(s, 'first@example.com');
    const l = await ask(s, first);
    if (!('lease' in l)) throw new Error('no first lease');
    // A long replay: its lease runs past the wait (LEASE_MOST_MS).
    s.db.prepare('UPDATE player_leases SET due = ? WHERE lease = ?').run(s.now + LEASE_MOST_MS, l.lease);
    const other = await account(s, 'other@example.com');
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS + ESTABLISHED_WAIT_MS);
    await ask(s, other);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'open' }]);
    await tell(s, first, l.lease, honest(l.job));
    s.advance(ESTABLISHED_WAIT_MS - 60_000);
    await ask(s, other);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'open' }]);
    s.advance(60_000);
    await ask(s, other);
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'no established partner in time' }]);
  });
});

describe("HOR-9052: players' apps refusing a run (player-refuse, player-refuse-audit)", () => {
  /** A replay that parted at the run's first act, as every app of a job says it. */
  const parting = (job: ReplayJob): Partial<ReplayVerdict> => ({ ...honest(job), parted: { act: 1, tick: 900, why: "the world's checksum differs from batch 1's (gold 10 sent, 12 replayed)" }, agreed: [] });
  const hold = (s: Server, who: Who, run: string) => objectOf(s, who).prepare('SELECT state FROM refusal_holds WHERE run = ?').all(run);

  it('two apps parting alike send it to the box first: nothing refused, hidden, held or counted till its audit; the box refusing it too counts for both', async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_REFUSE: '2' });
    const cheat = await account(s, 'cheat@example.com');
    const [a, b] = [await account(s, 'a@example.com'), await account(s, 'b@example.com')];
    const { run } = await playRun(s, cheat);
    const [la, lb] = (await pair(s, a, b)) as Extract<LeaseAnswer, { lease: string }>[];
    await tell(s, a, la.lease, parting(la.job));
    await tell(s, b, lb.lease, parting(lb.job));
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'refuse-after', why: '2 apps parted alike' }]);
    expect(await proofOf(s, cheat, run)).toMatchObject({ truth: 'checking' });
    expect(hold(s, cheat, run)).toEqual([]);
    expect(objectOf(s, cheat).prepare("SELECT COUNT(*) AS n FROM act_proofs WHERE state = 'refused'").get()).toEqual({ n: 0 });
    expect(objectOf(s, cheat).prepare("SELECT priority, reason FROM replay_jobs WHERE run = ? AND state = 'queued'").all(run)).toEqual([{ priority: PLAYER_REFUSE_AUDIT, reason: 'audit' }]);
    expect(cheat.row().state).toBe('active');
    // Its own line for a moderator, never the replays' refusal the refusals alert and `massRefusals` count.
    expect(rows(s, "SELECT action FROM moderation WHERE account = ? AND actor = 'replays'", cheat.id)).toEqual([{ action: 'players-refused' }]);
    const alert = (await measure(s.env, s.now, undefined, async () => new Response('no', { status: 404 }))).find((f) => f.name === 'refusals');
    expect(alert).toMatchObject({ firing: false, value: 0 });
    expect(await playersNow(s.env, s.now)).toMatchObject({ refusedByPlayersToday: 1, refuseAfter: 1 });
    // Never a canary of a players' refusal alone: one is the box's truth.
    expect(rows(s, 'SELECT COUNT(*) AS n FROM replay_canaries')).toEqual([{ n: 0 }]);
    box = () => ({ parted: { act: 1, tick: 900, why: "the world's checksum differs from batch 1's" }, agreed: [] });
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(await proofOf(s, cheat, run)).toMatchObject({ truth: 'refused' });
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'audited' }]);
    expect(rows(s, 'SELECT agreed, audits FROM player_replayers WHERE account IN (?, ?)', a.id, b.id)).toEqual([
      { agreed: 1, audits: 1 },
      { agreed: 1, audits: 1 },
    ]);
  });

  it("its audit keeps the priority its place stood at, lifted by the sweep in D1, and never a place's reason (the second review of 3 Dec)", async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_REFUSE: '2' });
    const runner = await account(s, 'runner@example.com');
    const [a, b] = [await account(s, 'a@example.com'), await account(s, 'b@example.com')];
    const { run } = await playRun(s, runner);
    const [la, lb] = (await pair(s, a, b)) as Extract<LeaseAnswer, { lease: string }>[];
    // A place 11 to 100 waiting in spare room, lifted to a place's foot by the hourly sweep (shelveLost: D1's row alone).
    s.db.prepare('UPDATE replay_waiting SET priority = ?').run(REASONS.place);
    await tell(s, a, la.lease, parting(la.job));
    await tell(s, b, lb.lease, parting(lb.job));
    expect(objectOf(s, runner).prepare("SELECT priority, reason FROM replay_jobs WHERE run = ? AND state = 'queued'").all(run)).toEqual([{ priority: REASONS.place, reason: 'audit' }]);
    expect(rows(s, 'SELECT priority FROM replay_waiting')).toEqual([{ priority: REASONS.place }]);
  });

  it('the box proving it on its audit: the run ranks, nothing to take back, and both apps counted', async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_REFUSE: '2' });
    const runner = await account(s, 'runner@example.com');
    const [a, b] = [await account(s, 'a@example.com'), await account(s, 'b@example.com')];
    const { run } = await playRun(s, runner);
    const [la, lb] = (await pair(s, a, b)) as Extract<LeaseAnswer, { lease: string }>[];
    await tell(s, a, la.lease, parting(la.job));
    await tell(s, b, lb.lease, parting(lb.job));
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking' });
    await s.deliver();
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
    expect(hold(s, runner, run)).toEqual([]);
    expect(objectOf(s, runner).prepare('SELECT COUNT(*) AS n FROM player_refusals').get()).toEqual({ n: 0 });
    expect(objectOf(s, runner).prepare("SELECT COUNT(*) AS n FROM act_proofs WHERE state = 'refused'").get()).toEqual({ n: 0 });
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'the box proved what the apps refused' }]);
    expect(rows(s, 'SELECT audit_apart FROM player_replayers WHERE account IN (?, ?)', a.id, b.id)).toEqual([{ audit_apart: 1 }, { audit_apart: 1 }]);
    expect(runner.row().state).toBe('active');
  });

  it('at 3, two apps parting alike draw a third established app first; its parting alike refuses it, its proving leaves it to the box', async () => {
    for (const third of ['parts', 'proves'] as const) {
      const s = server('1', '0', '1', { REPLAY_PLAYER_REFUSE: '3' });
      const runner = await account(s, 'runner@example.com');
      const [a, b, c, fresh] = [await account(s, 'a@example.com'), await account(s, 'b@example.com'), await account(s, 'c@example.com'), await account(s, 'new@example.com')];
      establish(s, c);
      const { run } = await playRun(s, runner);
      const [la, lb] = (await pair(s, a, b)) as Extract<LeaseAnswer, { lease: string }>[];
      await tell(s, a, la.lease, parting(la.job));
      await tell(s, b, lb.lease, parting(lb.job));
      expect(rows(s, 'SELECT state, need FROM player_jobs')).toEqual([{ state: 'open', need: 3 }]);
      expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking' });
      s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
      // A new app is never the third.
      expect(await ask(s, fresh)).not.toHaveProperty('lease');
      const lc = await ask(s, c);
      if (!('lease' in lc)) throw new Error('no third lease');
      expect(jobOfLease(s, lc.lease)).toBe(jobOfLease(s, la.lease));
      await tell(s, c, lc.lease, third === 'parts' ? parting(lc.job) : honest(lc.job));
      if (third === 'parts') {
        expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'refuse-after', why: '3 apps parted alike' }]);
        expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'checking' });
      } else {
        expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'not all proven' }]);
        await s.deliver();
        expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
      }
    }
  });

  it('with player-refuse-audit at 0, or off (its default), the box replays it as before: a refusal needs its word', async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_REFUSE: '2', REPLAY_PLAYER_REFUSE_AUDIT: '0' });
    const cheat = await account(s, 'cheat@example.com');
    const [a, b] = [await account(s, 'a@example.com'), await account(s, 'b@example.com')];
    const { run } = await playRun(s, cheat);
    const [la, lb] = (await pair(s, a, b)) as Extract<LeaseAnswer, { lease: string }>[];
    await tell(s, a, la.lease, parting(la.job));
    await tell(s, b, lb.lease, parting(lb.job));
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'both parted alike' }]);
    expect(await proofOf(s, cheat, run)).toMatchObject({ truth: 'checking' });
    expect(rows(s, "SELECT COUNT(*) AS n FROM moderation WHERE action = 'players-refused'")).toEqual([{ n: 0 }]);
    const off = server('1');
    const r = await account(off, 'runner@example.com');
    const [c, d] = [await account(off, 'c@example.com'), await account(off, 'd@example.com')];
    const played = await playRun(off, r);
    const [lc, ld] = (await pair(off, c, d)) as Extract<LeaseAnswer, { lease: string }>[];
    await tell(off, c, lc.lease, parting(lc.job));
    await tell(off, d, ld.lease, parting(ld.job));
    expect(rows(off, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'both parted alike' }]);
    expect(await proofOf(off, r, played.run)).toMatchObject({ truth: 'checking' });
  });

  it('apps parting alike on a run proven since refuse nothing: the box has it', async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_REFUSE: '2' });
    const runner = await account(s, 'runner@example.com');
    const [a, b] = [await account(s, 'a@example.com'), await account(s, 'b@example.com')];
    const { run } = await playRun(s, runner);
    const [la, lb] = (await pair(s, a, b)) as Extract<LeaseAnswer, { lease: string }>[];
    objectOf(s, runner).prepare("UPDATE runs SET proof = 'proven' WHERE id = ?").run(run);
    await tell(s, a, la.lease, parting(la.job));
    await tell(s, b, lb.lease, parting(lb.job));
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'box' }]);
    expect(hold(s, runner, run)).toEqual([]);
  });

  it('a second settle of the job racing the first is refused by its object: one note, one audit (the review of 3 Dec)', async () => {
    for (const kind of ['refused', 'proven'] as const) {
      const s = server('1', kind === 'proven' ? '1' : '0', '1', kind === 'refused' ? { REPLAY_PLAYER_REFUSE: '2' } : { REPLAY_PLAYER_AUDIT_ASYNC: '1' });
      const runner = await account(s, 'runner@example.com');
      const [a, b] = [await account(s, 'a@example.com'), await account(s, 'b@example.com')];
      const { run } = await playRun(s, runner);
      const [la, lb] = (await pair(s, a, b)) as Extract<LeaseAnswer, { lease: string }>[];
      await tell(s, a, la.lease, kind === 'refused' ? parting(la.job) : honest(la.job));
      await tell(s, b, lb.lease, kind === 'refused' ? parting(lb.job) : honest(lb.job));
      const after = kind === 'refused' ? 'refuse-after' : 'audit-after';
      expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: after }]);
      const before = objectOf(s, runner).prepare("SELECT (SELECT COUNT(*) FROM act_proofs) AS proofs, (SELECT COUNT(*) FROM player_refusals) AS refusals, (SELECT COUNT(*) FROM player_audits) AS audits, (SELECT COUNT(*) FROM replay_jobs WHERE state = 'queued') AS queued").get();
      const notes = rows(s, "SELECT COUNT(*) AS n FROM moderation WHERE account = ? AND actor = 'replays'", runner.id);
      // The second settle read the job open before the first wrote it: as if it still were.
      const job = jobOfLease(s, la.lease);
      s.db.prepare("UPDATE player_jobs SET state = 'open' WHERE job = ?").run(job);
      expect(await settle(s.env, job, s.now)).toBe('box');
      expect(objectOf(s, runner).prepare("SELECT (SELECT COUNT(*) FROM act_proofs) AS proofs, (SELECT COUNT(*) FROM player_refusals) AS refusals, (SELECT COUNT(*) FROM player_audits) AS audits, (SELECT COUNT(*) FROM replay_jobs WHERE state = 'queued') AS queued").get()).toEqual(before);
      expect(rows(s, "SELECT COUNT(*) AS n FROM moderation WHERE account = ? AND actor = 'replays'", runner.id)).toEqual(notes);
      expect(await proofOf(s, runner, run)).toMatchObject({ truth: kind === 'refused' ? 'checking' : 'proven' });
    }
  });
});

// HOR-9102 (4 Dec, live, 14:50): `player-top-places` was on, so players' apps could take a Terror board's top 10, but the
// box took each such job as its message came, and only ~100 were ever parked for a lease while 897 apps asked for work:
// 4,260 taken by the box. The owner: "let players take top-10 too". Now such a job waits for players first, the box's only
// once `player-top-wait` passes with no lease, or once players hand it back.
describe("a top 10 place's work for players first (HOR-9102, the owner's 4 Dec)", () => {
  const WAIT_MS = DIALS.playerTopWait.fallback * 60_000;
  const TOP = placePriority(1, 'tier', 250);

  /** The run's job sent afresh by its account object at `priority` (replays.ts send: noted in D1, then on the queue). */
  async function sentAt(s: Server, priority: number) {
    const [row] = rows(s, 'SELECT * FROM replay_waiting');
    const message = { account: row.account, created: row.created, mode: row.mode, job: row.job, priority, sent: s.now, reason: 'place', build: row.build, data: row.data, ticks: row.ticks, kind: row.kind } as ReplayMessage;
    await noteSent(s.env, message, s.now);
    await s.env.REPLAYS!.send(message);
    return row.job as string;
  }

  it('parks a new one for players, the box free: two apps prove it and the box plays nothing', async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_TOP_PLACES: '1' });
    const runner = await account(s, 'runner@example.com');
    const [a, b] = [await account(s, 'a@example.com'), await account(s, 'b@example.com')];
    const { run } = await playRun(s, runner);
    expect(TOP).toBeGreaterThanOrEqual(PLAYER_TOP_BAND[0]);
    expect(TOP).toBeLessThan(PLAYER_TOP_BAND[1]);
    await sentAt(s, TOP);
    // The box free, its message delivered and the cron's pull: parked for players, the box's only after the wait.
    await s.deliver();
    expect(boxJobs).toEqual([]);
    expect(rows(s, 'SELECT ready - ? AS wait, taken, priority FROM replay_waiting', s.now)).toEqual([{ wait: WAIT_MS, taken: null, priority: TOP }]);
    const [la, lb] = await pair(s, a, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    expect(jobOfLease(s, la.lease)).toContain(run);
    // Past the wait, its leases standing: still never the box's.
    s.advance(WAIT_MS);
    await s.deliver();
    expect(boxJobs).toEqual([]);
    expect((await tell(s, a, la.lease, honest(la.job))).status).toBe(200);
    expect((await tell(s, b, lb.lease, honest(lb.job))).status).toBe(200);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'proven' }]);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
    await s.deliver();
    expect(boxJobs).toEqual([]);
  });

  it("is the box's once the wait passes with no lease, never before", async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_TOP_PLACES: '1' });
    const runner = await account(s, 'runner@example.com');
    const { run } = await playRun(s, runner);
    await sentAt(s, TOP);
    await s.deliver();
    s.advance(WAIT_MS - 1_000);
    await s.deliver();
    expect(boxJobs).toEqual([]);
    s.advance(1_000);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('handed back by players (a lease lapsed with its times back used up), it is the box’s at once, the wait or not', async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_TOP_PLACES: '1' });
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const { run } = await playRun(s, runner);
    const job = await sentAt(s, TOP);
    await s.deliver();
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    s.db.prepare('UPDATE player_jobs SET tries = ? WHERE job = ?').run(RETRIES_MOST, job);
    s.advance(LEASE_MOST_MS + 60_000);
    // The wait not yet over had it come now: the lapse hands it to the box, ready at once.
    s.db.prepare('UPDATE replay_waiting SET ready = ?').run(s.now + WAIT_MS);
    await sweepPlayerReplays(s.env, s.now);
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'box' }]);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('one players pass by (its object hands players none of it) is the box’s at once', async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_TOP_PLACES: '1' });
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const { run } = await playRun(s, runner);
    await sentAt(s, TOP);
    await s.deliver();
    expect(boxJobs).toEqual([]);
    // Its object's row at a craft's priority: none of it for players (replays.ts playerJob, playersMay).
    objectOf(s, runner).prepare('UPDATE replay_jobs SET priority = ? WHERE run = ?').run(REASONS.craft, run);
    expect(await ask(s, a)).toMatchObject({ none: true });
    expect(rows(s, 'SELECT state, why FROM player_jobs')).toEqual([{ state: 'box', why: 'not a job for players now' }]);
    expect(rows(s, 'SELECT ready - ? AS late FROM replay_waiting', s.now)).toEqual([{ late: 0 }]);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
    expect(await proofOf(s, runner, run)).toMatchObject({ truth: 'proven' });
  });

  it('a job players already left to the box plays on the box as it comes, as before', async () => {
    const s = server('1', '0', '1', { REPLAY_PLAYER_TOP_PLACES: '1' });
    const runner = await account(s, 'runner@example.com');
    await playRun(s, runner);
    const [row] = rows(s, 'SELECT * FROM replay_waiting');
    s.db.prepare("INSERT INTO player_jobs (job, account, created, mode, build, data, hidden, blinds, ready, state, why, at, settled) VALUES (?, ?, ?, ?, ?, ?, 0, '[]', 0, 'box', 'not both proven', ?, ?)").run(row.job, row.account, row.created, row.mode, row.build, row.data, s.now, s.now);
    await sentAt(s, TOP);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
  });

  it('with the dial off, its wait at 0, or players off, the box takes it as it comes, as before', async () => {
    for (const extra of [{}, { REPLAY_PLAYER_TOP_PLACES: '1', REPLAY_PLAYER_TOP_WAIT: '0' }] as Record<string, string>[]) {
      const s = server('1', '0', '1', extra);
      const runner = await account(s, 'runner@example.com');
      await playRun(s, runner);
      await sentAt(s, TOP);
      await s.deliver();
      expect(boxJobs).toHaveLength(1);
    }
    const s = server('0', '0', '1', { REPLAY_PLAYER_TOP_PLACES: '1' });
    const runner = await account(s, 'runner@example.com');
    await playRun(s, runner);
    await sentAt(s, TOP);
    await s.deliver();
    expect(boxJobs).toHaveLength(1);
  });

  it("with the dial on, a craft, the ladder's top 10 and a place 11 to 100 go as before", async () => {
    for (const priority of [REASONS.craft, placePriority(1, 'ladder', 250), placePriority(TOP_PLACES, 'ladder')]) {
      const s = server('1', '0', '1', { REPLAY_PLAYER_TOP_PLACES: '1' });
      const runner = await account(s, 'runner@example.com');
      await playRun(s, runner);
      await sentAt(s, priority);
      await s.deliver();
      expect(boxJobs).toHaveLength(1);
    }
  });
});

describe('the settled leases pruned in rounds (HOR-9281: 85k past their two days on 8 Dec, one round an hour behind)', () => {
  function stale(s: Server, n: number) {
    const at = s.now - 3 * 24 * 3600_000;
    for (let i = 0; i < n; i++) s.db.prepare("INSERT INTO player_leases (lease, job, player, net, leased, due, state) VALUES (?, ?, 'p', 'n', ?, ?, 'back')").run(`l${i}`, `gone-${i}`, at, at);
  }
  const left = (s: Server) => rows(s, 'SELECT COUNT(*) AS n FROM player_leases')[0];

  it('a sweep takes rounds while each takes a whole part, so a backlog past one part goes in one hour', async () => {
    const s = server('1');
    stale(s, 2 * PRUNE_ROUNDS - 1);
    await sweepPlayerReplays(s.env, s.now, 2);
    expect(left(s)).toEqual({ n: 0 });
  });

  it('at most PRUNE_ROUNDS rounds, and none started once PRUNE_MS have gone', async () => {
    const s = server('1');
    stale(s, 2 * PRUNE_ROUNDS + 3);
    await sweepPlayerReplays(s.env, s.now, 2);
    expect(left(s)).toEqual({ n: 3 });
    let t = 0;
    await sweepPlayerReplays(s.env, s.now, 1, () => (t += PRUNE_MS));
    expect(left(s)).toEqual({ n: 2 });
  });

  it('never an open job’s lease, however old', async () => {
    const s = server('1');
    stale(s, 3);
    s.db.prepare("INSERT INTO player_jobs (job, account, created, mode, build, data, hidden, blinds, ready, state, at) VALUES ('gone-0', 'acc', ?1, 'sc', 'b', 'd', 1, '[]', ?1, 'open', ?1)").run(s.now);
    await sweepPlayerReplays(s.env, s.now, 1);
    expect(rows(s, 'SELECT lease FROM player_leases')).toEqual([{ lease: 'l0' }]);
  });
});
