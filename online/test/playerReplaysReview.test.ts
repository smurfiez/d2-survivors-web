// HOR-8447's independent review (22 Nov): the holes found in the players' replays, each shown with fake apps against the
// Worker's own handler, each asserting what the design promises. Marked `it.fails` while the branch broke them; closed
// since (the same held-back batches in both leases, a random wait and another network for a job's second lease, a limit
// on churned leases, liars stopped, canaries from checksum refusals alone and shaped as any job, a player's verdict
// that leaves out what the judge reads refused), each now passes as written, its setup brought to the new rules: each
// account on a network of its own, a job's second lease asked after its wait. The scaffolding (a run played by the
// game's own run client, `worldAt`, the stood-in box) is playerReplays.test.ts's, copied.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Account } from '../src/accounts.ts';
import { judge, type ReplayJob, type ReplayVerdict } from '../src/replayJob.ts';
import { consume, pullReplays } from '../src/replayer.ts';
import { APART_MOST, CANARY_SHARE, DROPS_AN_HOUR, lease, netOf, POOL_WINDOW_MS, readVerdict, SECOND_LEAST_MS, SECOND_SPREAD_MS, type LeaseAnswer } from '../src/playerReplays.ts';
import { tellState } from '../src/session.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';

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

/** A server with the dial at `share`, the box by URL, every run sampled for a replay. */
function server(share: string, audit = '0', pool = '1') {
  boxJobs = [];
  box = () => ({});
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const queue = fakeQueue();
  const s = testServer({ RUNS: runs, TABLES: fakeTables([DATA]), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'all', REPLAY_PLAYER_REPLAYS: share, REPLAY_PLAYER_AUDIT: audit, REPLAY_PLAYER_POOL: pool, ADMIN_KEY: ADMIN });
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
  return Object.assign(s, { queue, park, deliver });
}
type Server = ReturnType<typeof server>;

/** An account signed in on `s`: its token, its D1 row, and its calls. */
let nets = 0;
async function account(s: Server, address: string) {
  const { body } = await signIn(s, address, { session: 'bearer' });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const row = () => s.db.prepare('SELECT * FROM accounts WHERE id = ?').get(body.account.id) as unknown as Account;
  // Each account on a network of its own (playerReplays.ts netOf): colluders needn't share one.
  const ip = `198.51.${(nets += 1)}.9`;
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

/** Every key a run's saves claim it reached (runPatch.ts progressOf), past them: what this build's replay names. */
const REACHED = Object.fromEntries(['level', 'stats', 'skills', 'tomes', 'unlocked', 'baalSlain', 'open', 'best', 'cleared', 'shards', 'wings', 'modPoints', 'quests'].map((k) => [k, 1e9]));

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

/** A lease's blind ticks (the batches it holds back) and its hidden tick (the other one it names). */
const blindsOf = (job: ReplayJob) => job.batches.filter((x) => x.blind).map((b) => b.from + b.count);
const hiddenOf = (job: ReplayJob) => job.sumsAt!.find((t) => !blindsOf(job).includes(t))!;

/**
 * A colluder's verdict, made without replaying anything: every act agreed, its death at the job's last tick, gold and
 * experience past any claim, none of the fields the judge skips when absent (reach, marks, last bosses, codexes, end).
 * Its blind batch's checksum read off its partner's job, which carries it; the hidden tick's a number the two agreed on.
 */
function colluded(mine: ReplayJob, partners: ReplayJob): ReplayVerdict {
  const last = mine.batches.at(-1)!;
  // Each blind checksum read off the partner's job where it carries it, else made up: the same batches are held back in
  // both now, so it never does.
  const sums: Record<string, number> = { [String(hiddenOf(mine))]: 0xc0ffee };
  for (const t of blindsOf(mine)) sums[String(t)] = partners.batches.find((x) => x.from + x.count === t && !x.blind)?.sum ?? 0xc0ffee;
  return { v: 1, id: mine.id, parted: null, agreed: mine.acts.map((a) => a.n), died: last.from + last.count, items: {}, gold: 1e9, xp: 1e9, ticks: last.from + last.count, seconds: 3, bootSeconds: 1, maxRssMB: 500, reach: REACHED, marks: [], lastBosses: [], codexes: [], sums };
}

/** The box's answer to a modified client's run: its replay parts at batch 1. */
const PARTS: Partial<ReplayVerdict> = { parted: { act: 1, tick: 900, why: 'the checksum differs from batch 1' }, agreed: [] };

describe('collusion', () => {
  it('two colluding apps that show each other their jobs never prove a run the box would refuse', async () => {
    const s = server('1');
    const cheat = await account(s, 'cheat@example.com');
    const a = await account(s, 'friend-a@example.com');
    const b = await account(s, 'friend-b@example.com');
    const { run } = await playRun(s, cheat);
    // Say they get paired anyway: the first asks, the second after the job's wait, from another network.
    const la = await ask(s, a);
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    const lb = await ask(s, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    expect(jobOfLease(s, lb.lease)).toContain(run);
    // The same batches held back in both: neither job carries what the other must name.
    expect(blindsOf(la.job)).toEqual(blindsOf(lb.job));
    expect((await tell(s, a, la.lease, colluded(la.job, lb.job))).status).toBe(200);
    expect((await tell(s, b, lb.lease, colluded(lb.job, la.job))).status).toBe(200);
    box = () => PARTS;
    // What the design promises: never proven by players who didn't replay it. The branch: 'proven', the run proven,
    // its job gone from the box's queue, though the box would have refused it.
    expect(rows(s, 'SELECT state FROM player_jobs')).not.toEqual([{ state: 'proven' }]);
    expect(await proofOf(s, cheat, run)).not.toMatchObject({ truth: 'proven' });
  });

  it('a pair cannot steer itself onto one chosen run: the first app churns leases until it has it, the second asks right after', async () => {
    const s = server('1');
    const cheat = await account(s, 'cheat@example.com');
    const a = await account(s, 'friend-a@example.com');
    const b = await account(s, 'friend-b@example.com');
    // Other players' runs wait beside the cheat's.
    for (let i = 0; i < 8; i++) await playRun(s, await account(s, `honest${i}@example.com`));
    const { run } = await playRun(s, cheat);
    // Say the first app could tell which run it holds (by the hero in its start save). Asking again with its lease out
    // hands it that same lease (HOR-9127), so it churns the one way left: each lease given up, then the next asked for.
    // Here the test reads the server's own rows for it.
    const holds = (l: LeaseAnswer) => 'lease' in l && jobOfLease(s, l.lease).includes(run);
    let la: LeaseAnswer = await ask(s, a);
    if ('lease' in la && !holds(la)) expect(await ask(s, a)).toMatchObject({ lease: la.lease });
    let churned = 0;
    while ('lease' in la && !holds(la) && churned < 20) {
      await s.call('POST', `/v1/replays/lease/${la.lease}/drop`, { headers: a.auth, body: {} });
      la = await ask(s, a);
      churned++;
    }
    // Churning is cut short: once DROPS_AN_HOUR leases are given up, the next ask is told to wait an hour.
    expect(churned).toBeLessThanOrEqual(DROPS_AN_HOUR + 1);
    // And the second, asking right after, gets nothing: a job's second lease waits.
    const lb = await ask(s, b);
    // What the spec promises: "each job goes to two players picked at random". Never the pair on the run they chose.
    expect(holds(la) && holds(lb)).toBe(false);
  });
});

describe('canaries', () => {
  /** A run of `cheat`'s refused by the box as `refusal` says, and the account hidden by a moderator. */
  async function canary(s: Server, refusal: Partial<ReplayVerdict>, gold = 0) {
    const cheat = await account(s, 'cheat@example.com');
    const { run } = await playRun(s, cheat, { gold });
    box = () => refusal;
    await s.deliver();
    box = () => ({});
    expect(await proofOf(s, cheat, run)).toMatchObject({ truth: 'refused' });
    const row = cheat.row();
    s.db.prepare("UPDATE accounts SET state = 'hidden', auth_v = auth_v + 1 WHERE id = ?").run(cheat.id);
    await tellState(s.env, row, 'hidden', (row.auth_v ?? 0) + 1, s.now);
    return run;
  }
  /** `who`'s lease drawn as a canary (the rng under CANARY_SHARE first). */
  async function leaseCanary(s: Server, who: Who) {
    const draws = [CANARY_SHARE / 2, 0.5, 0.25, 0.75, 0.1, 0.9, 0.3, 0.6];
    let i = 0;
    return lease(s.env, who.row(), 'dev', DATA, s.now, () => draws[i++ % draws.length]);
  }

  it('an honest app that replays a run refused for its claims (gold it never found) is not stopped or listed', async () => {
    const s = server('1');
    // The run claims 500 gold its play never made: the box's replay agrees on every checksum and the account object
    // refuses it on its claims ("500 gold claimed, 0 replayed"), as it does a modified client's duped items or gold.
    await canary(s, { gold: 0 }, 500);
    // Refused on its claims alone: no canary is made of it (replays.ts followVerdict notes a checksum's refusal alone), so
    // no app is ever handed it to be judged by.
    expect(rows(s, 'SELECT COUNT(*) AS n FROM replay_canaries')).toEqual([{ n: 0 }]);
    const app = await account(s, 'honest-app@example.com');
    const l = await leaseCanary(s, app);
    expect(l).toMatchObject({ none: true });
    expect(rows(s, 'SELECT stopped FROM player_replayers WHERE account = ? AND stopped IS NOT NULL', app.id)).toEqual([]);
    expect(rows(s, "SELECT * FROM moderation WHERE action = 'canary'")).toEqual([]);
  });

  it('a canary looks like any other job to the app', async () => {
    const s = server('1');
    await canary(s, PARTS);
    const app = await account(s, 'app@example.com');
    const c = await leaseCanary(s, app);
    if (!('lease' in c)) throw new Error('no canary');
    await playRun(s, await account(s, 'runner@example.com'));
    const real = await ask(s, app);
    if (!('lease' in real)) throw new Error('no lease');
    // A canary asks for its ticks as any job does: the hidden one and each held-back batch's.
    expect(c.job.sumsAt!.length).toBe(real.job.sumsAt!.length);
    expect(c.job.run).toBe(c.lease);
  });

});

describe('liars', () => {
  it('an app whose proven verdicts keep missing their blind checksum stops being leased jobs', async () => {
    const s = server('1');
    const liar = await account(s, 'liar@example.com');
    for (let i = 0; i < APART_MOST; i++) {
      // The last round's apps out of the pool a second lease is drawn from (POOL_WINDOW_MS), so this round's honest app is it.
      s.advance(POOL_WINDOW_MS);
      const runner = await account(s, `runner${i}@example.com`);
      const honestApp = await account(s, `honest${i}@example.com`);
      await playRun(s, runner);
      const lh = await ask(s, honestApp);
      s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
      const ll = await ask(s, liar);
      if (!('lease' in lh) || !('lease' in ll)) throw new Error('no lease');
      // The honest app replays the whole run; the liar answers at once, proven, every checksum made up.
      await tell(s, honestApp, lh.lease, honest(lh.job));
      await tell(s, liar, ll.lease, { ...honest(ll.job), sums: Object.fromEntries(ll.job.sumsAt!.map((t) => [String(t), 1])) });
    }
    // Every job it touched went to the box, its honest partner's replay thrown away; `apart` is only counted.
    expect(rows(s, "SELECT COUNT(*) AS n FROM player_jobs WHERE state = 'box'")).toEqual([{ n: APART_MOST }]);
    expect(rows(s, 'SELECT apart FROM player_replayers WHERE account = ?', liar.id)).toEqual([{ apart: APART_MOST }]);
    // Stopped: leased no more.
    await playRun(s, await account(s, 'runner-next@example.com'));
    expect(await ask(s, liar)).toMatchObject({ none: true });
  });
});

describe('the judge on a player verdict', () => {
  it("a players' verdict that leaves out reach, marks, last bosses, codexes and its end is not proven against claims of them", () => {
    // A run that claims level 99, a Pandemonium key, Baal's fall at tick 100, a Codex at 50 and a win.
    const claims = { upTo: 1, items: [], gold: 0, xp: 0, reach: { level: 99 }, marks: ['key:terror'], died: null, lastBosses: [100], codexes: [50], won: true, tail: false };
    const boxSays = { v: 1, id: 'j', parted: null, agreed: [1], died: null, items: {}, gold: 0, xp: 0, ticks: 200, seconds: 1, bootSeconds: 1, maxRssMB: 1, reach: { level: 1 }, marks: [], lastBosses: [], codexes: [], end: 'death' } as unknown as ReplayVerdict;
    // The box's verdict names what it saw, and is refused.
    expect(judge(boxSays, claims).kind).toBe('refused');
    // The same verdict with those fields left out ("a verdict from a build before it says nothing") reads as a
    // player's verdict (readVerdict keeps it) and is proven.
    const { reach: _r, marks: _m, lastBosses: _l, codexes: _c, end: _e, ...bare } = boxSays;
    // A player's verdict without them is none: read, it's refused outright, never judged (playerJob.ts readVerdict).
    expect(readVerdict(bare)).toBeNull();
    // And with them but no end, the account object judges it as an end other than the claimed win (replays.ts verdict).
    expect(judge({ ...boxSays, reach: { level: 99 }, marks: ['key:terror'], lastBosses: [100], codexes: [50], end: 'none' }, claims).kind).toBe('refused');
  });
});

// ——— The re-audit (22 Nov, at 68601e508): what the new defences still let through. ———

/** A run of `who`'s refused by the box at a checksum and the account hidden by a moderator: a canary. */
async function hiddenCanary(s: Server, who: Who) {
  const { run } = await playRun(s, who);
  box = () => PARTS;
  await s.deliver();
  box = () => ({});
  const row = who.row();
  s.db.prepare("UPDATE accounts SET state = 'hidden', auth_v = auth_v + 1 WHERE id = ?").run(who.id);
  await tellState(s.env, row, 'hidden', (row.auth_v ?? 0) + 1, s.now);
  return run;
}

/** A lease drawn as a canary, its picks by Math.random after the first draw. */
function canaryLease(s: Server, who: Who) {
  let first = true;
  return lease(s.env, who.row(), 'dev', DATA, s.now, () => (first ? ((first = false), CANARY_SHARE / 2) : Math.random()), 1, netOf(who.ip));
}

// Each `it.fails` at d1ce1eebb; closed since: a job's second lease is drawn from a pool of apps asking lately (the
// `player-pool` dial), an IPv6 address is read whole, a canary is leased as a real job is (two apps, the same ticks), and
// one audit the box refuses is a moderator's row, not a stop (AUDIT_APART_MOST).
describe('re-audit: pairing', () => {
  it("a cheat's two friends on other networks, the only ones asking in a quiet hour, never prove their run", async () => {
    // The pool at its default (4): the other cases here take 1, so a pair forms with two apps alone.
    const s = server('1', '0', '4');
    const cheat = await account(s, 'cheat@example.com');
    const a = await account(s, 'friend-a@example.com');
    const b = await account(s, 'friend-b@example.com');
    const { run } = await playRun(s, cheat);
    const la = await ask(s, a);
    if (!('lease' in la)) throw new Error('no lease');
    // The run's id is the lease's now, but its seed, start and start save are the run's: the cheat knows them.
    expect(la.job.run).toBe(la.lease);
    // B polls once a minute from its own network till the job's wait is over: nobody else is asking.
    let lb: LeaseAnswer = { none: true, again: 0 };
    for (let m = 0; m <= 10 && !('lease' in lb); m++) {
      s.advance(60_000);
      lb = await ask(s, b);
    }
    // No second lease comes: with no pool of apps asking, none is drawn, and the job is the box's once A's lease lapses.
    if (!('lease' in lb)) return expect(await proofOf(s, cheat, run)).not.toMatchObject({ truth: 'proven' });
    expect(lb.job.seed).toBe(la.job.seed);
    // The cheat knows every checksum their client sent, the held-back ones too (here worldAt at each batch's end); the
    // hidden tick's they just agree on.
    const lie = (job: ReplayJob): ReplayVerdict => {
      const v = honest(job);
      v.sums![String(hiddenOf(job))] = 0xc0ffee;
      return v;
    };
    await tell(s, a, la.lease, lie(la.job));
    await tell(s, b, lb.lease, lie(lb.job));
    box = () => PARTS;
    // The branch: proven (with the audit dial at its 0.1, nine times in ten), the box never asked.
    expect(rows(s, 'SELECT state FROM player_jobs')).not.toEqual([{ state: 'proven' }]);
    expect(await proofOf(s, cheat, run)).not.toMatchObject({ truth: 'proven' });
  });

  it('two addresses of one IPv6 /48 are one network', () => {
    // Cloudflare gives addresses in their short form, so a /48 whose third group is 0 is written two ways.
    expect(netOf('2001:db8::1')).toBe(netOf('2001:db8:0:1::5'));
  });
});

describe('re-audit: canaries', () => {
  it('a canary reaches no more apps than a real job does, with the same ticks asked of each', async () => {
    const s = server('1');
    await hiddenCanary(s, await account(s, 'cheat@example.com'));
    const ring = [await account(s, 'ring1@example.com'), await account(s, 'ring2@example.com'), await account(s, 'ring3@example.com')];
    const got = [];
    for (const who of ring) {
      // Each asks a while after the last: past a second lease's wait.
      const l = await canaryLease(s, who);
      if ('lease' in l) got.push(l.job);
      s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    }
    expect(got.length).toBeGreaterThan(0);
    // A ring that compares its jobs by seed sees one run three times, each asking for other ticks: a real job is leased
    // twice at most, both leases asking for the same ticks.
    expect(new Set(got.map((j) => j.seed)).size).toBe(1);
    expect(got.length).toBeLessThanOrEqual(2);
    expect(new Set(got.map((j) => JSON.stringify(j.sumsAt))).size).toBe(1);
  });
});

describe('re-audit: audits', () => {
  it("two honest apps aren't stopped when the box parts from a run whose every checksum they matched", async () => {
    const s = server('1', '1');
    const runner = await account(s, 'runner@example.com');
    const a = await account(s, 'a@example.com');
    const b = await account(s, 'b@example.com');
    await playRun(s, runner);
    const la = await ask(s, a);
    s.advance(SECOND_LEAST_MS + SECOND_SPREAD_MS);
    const lb = await ask(s, b);
    if (!('lease' in la) || !('lease' in lb)) throw new Error('no lease');
    // Both replay honestly: every checksum the run sent, the held-back ones too, and the same hidden one.
    await tell(s, a, la.lease, honest(la.job));
    await tell(s, b, lb.lease, honest(lb.job));
    expect(rows(s, 'SELECT state FROM player_jobs')).toEqual([{ state: 'audit' }]);
    // The box parts from it on its own fault (a stale simulation, HOR-7718; nondeterminism): the run matched both apps.
    box = () => PARTS;
    await s.deliver();
    // The branch: both honest apps stopped, each with a moderator's 'player-audit' row.
    expect(rows(s, 'SELECT stopped FROM player_replayers WHERE account IN (?, ?) AND stopped IS NOT NULL', a.id, b.id)).toEqual([]);
  });
});
