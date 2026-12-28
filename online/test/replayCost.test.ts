// What replays cost (HOR-7090; the design, section 6's list and cost): which runs are replayed (a run that would place
// on a board, the acts behind a placing hero's gear, a sample of her other acts, a random sample by trust), Containers'
// spending ceiling and the jobs it holds for the VPS, and the hourly sweep that sends a lost job again and queues a clear
// that places later. Runs are played through the game's own run client against the Worker's handler on fakes.ts, as
// boards.test.ts plays them; the replay service and Containers are stood in for.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { itemHash, type ReplayJob, type ReplayVerdict } from '../src/replayJob.ts';
import { consume, PC_COLLECT_LOST_MS, PULL_GAP_MS, pullReplays, STALE_MS, SWEEP_CHECKING_MS, sweepChecking } from '../src/replayer.ts';
import { SHORT_RUNS_AN_HOUR, tooManyRuns } from '../src/runLimits.ts';
import { saveHash } from '../src/saveHash.ts';
import { BACKGROUND_GAP_MS, BACKGROUND_WAIT_S, BOX_TRIES, CHAIN_LATER, CHAIN_PAST_SHARE, CHAIN_SHARE_A_DAY, COLLECT_EVERY_S, COLLECT_LOST_MS, heroSample, holdPriority, longJob, placePriority, REASONS, SPARE_PLACE, SPARE_WAIT_MOST_MS, spareRow, TOP_PLACES, REPLAY_LONG_MOST_MS, REPLAY_TIMEOUT_LEAST_MS, REPLAY_TIMEOUT_MOST_MS, REPLAY_TRIES, replayTimeout, sampleRate, waitedTimeout, waitSeconds, YIELD_SECONDS, UNPLAYABLE_READ_BEFORE } from '../src/replayRules.ts';
import { DIALS, noteSent, placingWaits, TAIL_FRESH_MS, tailWaits, WAITS_FRESH_MS } from '../src/replayCost.ts';
import type { ReplayMessage } from '../src/replays.ts';
import { FULL_MOST, Replays } from '../src/replays.ts';
import { hourly } from '../src/index.ts';
import { askAccount } from '../src/account.ts';
import { measure } from '../src/opsCheck.ts';
import { playerOf } from '../src/player.ts';
import { placingUnchecked } from '../src/boards.ts';
import { fakeBucket, fakeQueue, fakeTables, seedWaiting, signIn, testServer } from './fakes.ts';
import { testRecord } from './record.ts';
import { fireAlarm } from '../../tools/stage/stores.ts';
import { packItem } from '../../src/leaderboard/pack.ts';
import { unpackJson } from '../src/packed.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  turn(intent: unknown): void;
  event(kind: string, data?: Record<string, unknown>): void;
  actHeader(header: unknown): void;
  actTail(commands: unknown[]): void;
  stop(kind: 'pause' | 'load' | null): void;
  send(): Promise<void>;
  nextAct(): Promise<number | null>;
  finish(end: string, record?: unknown): Promise<void>;
}
interface Sync {
  version: number;
  save: Save;
}

const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts', lines: '../../src/game/online/lines.ts' };
/** The game's own line for a start refused for short runs (HOR-7772's round 3), the server's the same words. */
const { tooManyRuns: tooManyRunsLine } = (await import(paths.lines)) as { tooManyRuns: (minutes: number) => { text: string } };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};

const CLS = 'sorceress';
const TIER = 3;
const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

const item = (id: string) => ({ id, base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [] });

/**
 * A server whose replays go to a stood-in service at a URL (the VPS) and a stood-in Containers, each agreeing with every
 * job and making every item the test gave out. `vps.full` makes the VPS say it's full. A background job (`x-d2s-spare`,
 * HOR-7772's round 3) it takes where it says it does (`vps.spare`) and isn't `busy`; `played` notes it `spare`;
 * `vps.preempt` stops it partway for a job that would wait, as service.ts does (HOR-8142). A long job by collect
 * (`x-d2s-async`, HOR-8168) it takes where it says it does (`vps.async`), played in `rate`'s time from when it took it on
 * the server's clock, its verdict answered at GET /replay/<id> once that's past; `vps.restart()` forgets every one.
 */
function server(env: Record<string, unknown> = {}) {
  const queue = fakeQueue();
  const played: { job: ReplayJob; at: 'url' | 'containers'; spare?: boolean }[] = [];
  const made: Record<string, string[]> = {};
  /**
   * `rate`: the box replays this many ticks a second (HOR-7769), a job past its own time (`timeout`, 600 s unset) an error
   * as service.ts gives it; null: at once.
   */
  const vps = { full: false, down: false, spare: true, busy: false, preempt: false, rate: null as number | null, async: true, restart: () => taken.clear(), asks: 0 };
  /** A long job's time on the box: its ticks at `rate`, a second where none is set. */
  const playSeconds = (job: ReplayJob) => (vps.rate === null ? 1 : job.batches.reduce((n, b) => n + b.count, 0) / vps.rate);
  /** The long jobs it took by collect (HOR-8168), by id: the job, when it took it, whether as a background job's. */
  const taken = new Map<string, { job: ReplayJob; at: number; spare: boolean }>();
  /** Runs whose replays err on the box alone (HOR-7769: a process there broken for it), Containers playing them. */
  const boxFailing = new Set<string>();
  /** Runs whose replay runs the box's process out of memory, every try (HOR-8330: service.ts's `crashed`). */
  const crashing = new Set<string>();
  const crashed = (job: ReplayJob) => ({ ...verdict(job, 0), error: "the replay's process died as it played (signal SIGABRT)", crashed: true as const });
  /** Runs whose replays can't run (an error verdict), and runs whose replays part (refused). */
  const failing = new Set<string>();
  const parting = new Set<string>();
  /** The act a parting run's replay parts in (1 unset): a cheat in a long run's middle (HOR-8168). */
  const partAt = new Map<string, number>();
  /** Runs whose page played another build than the replays' simulation (HOR-7802: unplayable 'build'). */
  const otherBuild = new Set<string>();
  /** Runs whose start re-drafts the hero, which no replay plays (HOR-7600: unplayable 'redraft'). */
  const redraft = new Set<string>();
  /** Of them, those whose start's logged re-draft its replay saw left open or broken (HOR-9367: ReplayVerdict.redraftDodge). */
  const dodged = new Set<string>();
  /** What a run's replay held (HOR-7598, the verdict's `marks`), where the test says; else a verdict without them. */
  const held = new Map<string, string[]>();
  /** Runs whose replay gains no gold (HOR-7772): what their batches claimed was forged. */
  const poor = new Set<string>();
  const verdict = (job: ReplayJob, seconds: number): ReplayVerdict => ({
    v: 1,
    id: job.id,
    parted: parting.has(job.run) ? { act: partAt.get(job.run) ?? 1, tick: 900, why: "the world's checksum differs" } : null,
    agreed: job.acts.map((a) => a.n),
    died: null,
    items: made,
    gold: poor.has(job.run) ? 0 : 1e9,
    xp: 1e9,
    ticks: 0,
    seconds,
    bootSeconds: 1,
    maxRssMB: 600,
    ...(failing.has(job.run) && { error: 'the replay took too long' }),
    ...(otherBuild.has(job.run) && { error: 'the run was played on build 2eba1a135, and this replay plays dfd0b9217', unplayable: 'build' as const }),
    ...(redraft.has(job.run) && { error: "the run's start re-drafts her before its first act, which no replay plays yet", unplayable: 'redraft', ...(dodged.has(job.run) && { redraftDodge: true }) }),
    ...(held.has(job.run) && { marks: held.get(job.run) }),
  });
  const REPLAYER = {
    idFromName: (name: string) => name,
    get: () => ({
      fetch: async (_url: string, init: RequestInit) => {
        const job = JSON.parse(String(init.body)) as ReplayJob;
        played.push({ job, at: 'containers' });
        // Two seconds of play and one of boot: three counted toward the day.
        return Response.json({ verdict: verdict(job, 2) });
      },
    }),
  } as unknown as DurableObjectNamespace;
  const s = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none', ADMIN_KEY: ADMIN, REPLAYER, ...env });
  const before = globalThis.fetch;
  const builds = new Set(['dev']);
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    // The box down (HOR-7772's blue team): no answer at all.
    if (vps.down) throw new TypeError('fetch failed');
    const path = new URL(u).pathname;
    // Its slots as every service's /health says them: two, both playing while it's `busy`.
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: [...builds], full: vps.full, running: vps.busy ? 2 : 0, waiting: 0, workers: 2, ...(vps.spare && { spareJobs: true }), ...(vps.async && { asyncJobs: true }) });
    // A long job's verdict (HOR-8168): played in `rate`'s time from when it was taken.
    if (path.startsWith('/replay/') && (init.method ?? 'GET') === 'GET') {
      vps.asks++;
      const held = taken.get(decodeURIComponent(path.slice('/replay/'.length)));
      if (!held) return Response.json({ error: 'unknown' }, { status: 404 });
      const seconds = playSeconds(held.job);
      if (s.now < held.at + seconds * 1000) return Response.json({ state: 'playing' }, { status: 202 });
      if (held.spare && vps.preempt) return Response.json({ ...verdict(held.job, 0), parted: null, agreed: [], error: 'stopped for a job that would have waited: the background plays in spare room alone', infra: true, preempted: true });
      if (boxFailing.has(held.job.run)) return Response.json({ ...verdict(held.job, 1), error: 'the replay crashed: a broken process' });
      if (crashing.has(held.job.run)) return Response.json(crashed(held.job));
      if (seconds * 1000 > (held.job.timeout ?? 600_000)) return Response.json({ ...verdict(held.job, (held.job.timeout ?? 600_000) / 1000), error: 'the replay took too long, or its process died' });
      return Response.json(verdict(held.job, seconds));
    }
    // It holds what it's handed, as service.ts does: staging's simulation comes as "dev.<its etag>" (HOR-7718).
    if (init.method === 'PUT') {
      builds.add(path.split('/').pop()!);
      return Response.json({ ok: true });
    }
    const job = JSON.parse(String(init.body)) as ReplayJob;
    const spare = (init.headers as Record<string, string> | undefined)?.['x-d2s-spare'] === '1';
    // A slot busy or a job waiting: a background job turned away at once (tools/replay/service.ts).
    if (spare && vps.busy) return Response.json({ error: 'busy' }, { status: 503 });
    // Taken by collect (HOR-8168): answered at once; one held playing is never taken twice.
    if ((init.headers as Record<string, string> | undefined)?.['x-d2s-async'] === '1') {
      const held = taken.get(job.id);
      // One played is played anew, as service.ts does: the Worker asks again only to have it played again.
      if (!held || s.now >= held.at + playSeconds(held.job) * 1000) {
        taken.set(job.id, { job, at: s.now, spare });
        played.push({ job, at: 'url', ...(spare && { spare }) });
      }
      return Response.json({ taken: job.id, state: 'playing' }, { status: 202 });
    }
    if (spare && vps.preempt) return Response.json({ ...verdict(job, 0), parted: null, agreed: [], error: 'stopped for a job that would have waited: the background plays in spare room alone', infra: true, preempted: true });
    played.push({ job, at: 'url', ...(spare && { spare }) });
    if (boxFailing.has(job.run)) return Response.json({ ...verdict(job, 1), error: 'the replay took too long, or its process died' });
    if (crashing.has(job.run)) return Response.json(crashed(job));
    if (vps.rate !== null) {
      const seconds = job.batches.reduce((n, b) => n + b.count, 0) / vps.rate;
      if (seconds * 1000 > (job.timeout ?? 600_000)) return Response.json({ ...verdict(job, (job.timeout ?? 600_000) / 1000), error: 'the replay took too long, or its process died' });
      return Response.json(verdict(job, seconds));
    }
    return Response.json(verdict(job, 1));
  });
  /**
   * The five-minute cron's pull (HOR-8473): the jobs parked in D1 and ready now sent, as many as the box has room for.
   * Each delivery below runs it as the queue runs dry, standing in for the cron and the verdicts that pull on live: a
   * job that waited was sent again on the queue before, and these helpers delivered it so.
   */
  const pull = () => pullReplays(s.env, s.now, true);
  /** The jobs parked in D1 (HOR-8473), highest first: each run's id and how long till a pull may send it. */
  const parked = () =>
    (s.db.prepare('SELECT job, ready FROM replay_waiting WHERE ready IS NOT NULL ORDER BY priority DESC, asked').all() as { job: string; ready: number }[]).map((r) => [r.job.split(':')[2], r.ready - s.now]);
  /** The queue delivered, as Cloudflare does, until it's empty, and what's parked and ready pulled. */
  const deliver = async () => {
    for (let i = 0; i < 20; i++) {
      if (!queue.sent.length) await pull();
      if (!queue.sent.length) break;
      await consume(queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
    }
  };
  /** The same, each retry and each job parked ready an hour on, as Cloudflare does with a message's retries, till none is left. */
  const deliverTries = async () => {
    for (let i = 0; i < 40; i++) {
      if (!queue.sent.length) await pull();
      if (!queue.sent.length) break;
      const { batch, retried } = queue.take();
      await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
      s.advance(3_600_000);
      for (const m of retried) queue.sent.push({ body: m.body });
    }
  };
  const admin = async (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) => {
    const answer = await s.call(method, `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, ...(body && { body: { actor: 'test', ...body } }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const dial = (name: string, value: number | null) => admin('POST', '/replays', { dial: name, value, reason: 'the test' });
  // Assigned, not spread: the server's clock is a getter.
  /** The queue delivered on the server's clock (HOR-8168): a message at a time, the soonest due, its delay waited out. */
  const deliverTimed = async (most = 400) => {
    for (let i = 0; i < most; i++) {
      if (!queue.sent.length) {
        // Nothing on the queue: the soonest parked job's time waited out, and pulled (HOR-8473).
        const next = (s.db.prepare('SELECT MIN(ready) AS at FROM replay_waiting WHERE ready IS NOT NULL').get() as { at: number | null } | undefined)?.at;
        if (next === null || next === undefined) break;
        if (next > s.now) s.advance(next - s.now);
        await pull();
        if (!queue.sent.length) break;
      }
      const wait = Math.min(...queue.sent.map((m) => m.delaySeconds ?? 0));
      if (wait > 0) s.advance(wait * 1000);
      for (const m of queue.sent) m.delaySeconds = Math.max(0, (m.delaySeconds ?? 0) - wait);
      const [due] = queue.sent.splice(queue.sent.findIndex((m) => !m.delaySeconds), 1);
      queue.sent.unshift(due);
      const { batch, retried } = queue.take(1);
      await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
      for (const m of retried) queue.sent.push({ body: m.body, delaySeconds: m.delaySeconds ?? 0 });
    }
  };
  return Object.assign(s, { queue, played, made, vps, failing, boxFailing, crashing, parting, partAt, otherBuild, redraft, dodged, held, poor, pull, parked, deliver, deliverTries, deliverTimed, admin, dial });
}
type Server = ReturnType<typeof server>;

/** A signed-in player on `s`, with the game's client; `headers`, more its calls send (a User-Agent: HOR-9112). */
async function player(s: Server, name: string, headers: Record<string, string> = {}) {
  const { body } = await signIn(s, `${name.toLowerCase()}@example.com`, { session: 'bearer', name });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}` };
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      const answer = await s.call(method, path, { headers: { ...auth, 'x-d2s-build': 'dev', ...headers }, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const object = () => s.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db;
  const proof = async (run: string) => (await (await s.call('GET', `/v1/run/softcore/${run}`, { headers: { ...auth, 'x-d2s-build': 'dev', 'x-d2s-smoke': 'test-smoke-key' } })).json()) as Record<string, any>;
  return { id: body.account.id as string, auth, client, object, proof };
}
type Player = Awaited<ReturnType<typeof player>>;

/** The game's start of a Terror offer (Game.ts startTerror), as boards.test.ts's uber tests take one. */
const game = {
  cow: (await import('../../src/game/cowLevel.ts' as string)) as { takeOffer(save: never, cls: string, index: number, random?: () => number): Record<string, unknown> | null; UBER_ROW: number },
  terror: (await import('../../src/game/terror.ts' as string)) as { startRoll(seed: number): () => number },
  meta: (await import('../../src/game/meta.ts' as string)) as { bankSavedRun(save: never, cls: string): boolean },
};

async function syncOf(p: Player) {
  const loaded = await p.client.load('softcore');
  return new OnlineSync(p.client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
}

/** `seconds` of play: standing still, or (`clockwork`) a click every 20 ticks exactly, as a script clicks (tier 2 flags it). */
function play(s: Server, run: Run, seconds: number, clockwork = false) {
  for (let i = 0; i < seconds * 30; i++) run.turn(clockwork && i % 20 === 0 ? { move: { x: 0, y: 0 }, press: { x: i % 7, y: 3 } } : { move: { x: 0, y: 0 } });
  s.advance(seconds * 1000);
}

/** A Terror tier's clear of `seconds` (its time on the board), its record sent with its win; `ask`, more of its start. Its id. */
async function tierRun(s: Server, p: Player, seconds: number, tier = TIER, clockwork = false, cls = CLS, ask: Record<string, unknown> = {}) {
  await s.call('POST', '/v1/save/softcore/smoke-terror', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: cls, open: tier } });
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: cls, kind: 'terror', difficulty: 'hell', tier, data: 'abc123', ...ask });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 4, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' } });
  for (let left = seconds; left > 0; left -= 30) {
    play(s, run, Math.min(30, left), clockwork);
    if (left > 30) await run.send();
  }
  const id = ticket.run as string;
  // The tier's boss falls (Game.ts bossDown: `boss`, `last`), then the win through his portal (HOR-7484).
  // Her saved run as the game's checkpoint leaves it as she wins (runSave.ts): the level, experience and skills the record says.
  const sent = testRecord(cls, tier, id) as { hero?: { level?: number; xp?: number; skills?: { id: string; level: number }[] } };
  const hero = sent?.hero;
  if (hero && typeof hero.level === 'number') {
    const heroes = (sync.save.heroes ??= {}) as Record<string, any>;
    const self = (heroes[cls] ??= {});
    self.run = { ...(self.run ?? {}), run: { ...(self.run?.run ?? {}), level: hero.level, xp: hero.xp ?? 0 }, build: { ...(self.run?.build ?? {}), level: hero.level, skills: (hero.skills ?? []).map((s) => ({ id: s.id, level: s.level })) } };
  }
  run.event('boss', { act: 5, last: true, tier });
  await run.finish('won', sent);
  return id;
}

/**
 * A Normal run (no board) of one act a list of items, each act's items found in it, quit at the end. Each item made by
 * the stood-in service from then on. Its id.
 */
async function plainRun(s: Server, p: Player, acts: Save[][] = [[]], ask: Record<string, unknown> = {}, header: Record<string, unknown> = {}) {
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', ...ask });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  for (const [n, found] of acts.entries()) {
    if (n > 0) {
      run.actTail([{ game: 'portal', args: [] }]);
      await run.nextAct();
    }
    run.actHeader({ act: n, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' }, ...header });
    play(s, run, 31);
    const save = sync.save;
    save.inventoryByClass[CLS] = [...(save.inventoryByClass[CLS] ?? []), ...found];
    for (const it of found) s.made[it.id] = [await itemHash(it)];
    await run.send();
  }
  await run.finish('quit');
  return ticket.run as string;
}

/**
 * A Normal run of one act that claims `gold` it never earned (HOR-7772): within every batch check, so nothing replays it
 * unless something asks, and a replay of it gains none (`poor`). Its id.
 */
async function goldRun(s: Server, p: Player, gold: number, cls = CLS) {
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  play(s, run, 31);
  sync.save.gold = (sync.save.gold ?? 0) + gold;
  await run.send();
  await run.finish('quit');
  const id = ticket.run as string;
  s.poor.add(id);
  return id;
}

/**
 * A Normal run of `cls` whose batch claims `it` in her bag, which no replay makes (not in `made`): a forged item within
 * every batch check (HOR-7772's red team). Its id.
 */
async function itemRun(s: Server, p: Player, it: Save, cls = CLS) {
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  play(s, run, 31);
  sync.save.inventoryByClass[cls] = [...(sync.save.inventoryByClass[cls] ?? []), it];
  await run.send();
  await run.finish('quit');
  return ticket.run as string;
}

/** The Sorceress wears `it` (moved from `from`'s bag through the shared stash: camp actions, written straight in). */
function wearFrom(p: Player, it: Save, from: string) {
  edit(p, (save) => {
    save.inventoryByClass[from] = (save.inventoryByClass[from] ?? []).filter((i: Save) => i.id !== it.id);
    save.equippedByClass = { ...save.equippedByClass, [CLS]: { ...save.equippedByClass?.[CLS], weapon: it } };
  });
}

/** A Terror clear whose record shows `it` as her weapon (the save's gear, packed), as `tierRun` plays it. Its id. */
async function tierRunGear(it: Save, s: Server, p: Player, seconds: number, tier = TIER) {
  await s.call('POST', '/v1/save/softcore/smoke-terror', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: tier } });
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 4, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' } });
  for (let left = seconds; left > 0; left -= 30) {
    play(s, run, Math.min(30, left));
    if (left > 30) await run.send();
  }
  const id = ticket.run as string;
  const sent = testRecord(CLS, tier, id) as { hero: { level?: number; xp?: number; skills?: { id: string; level: number }[]; gear?: unknown } };
  const heroes = (sync.save.heroes ??= {}) as Record<string, any>;
  const self = (heroes[CLS] ??= {});
  if (typeof sent.hero.level === 'number') self.run = { ...(self.run ?? {}), run: { ...(self.run?.run ?? {}), level: sent.hero.level, xp: sent.hero.xp ?? 0 }, build: { ...(self.run?.build ?? {}), level: sent.hero.level, skills: (sent.hero.skills ?? []).map((k) => ({ id: k.id, level: k.level })) } };
  sent.hero.gear = [{ slot: 'weapon', item: packItem(JSON.parse(JSON.stringify(it))) }];
  run.event('boss', { act: 5, last: true, tier });
  await run.finish('won', sent);
  return id;
}

/** The hero wears these items, as the server's save holds her (the camp's equip, written straight in). */
function wear(p: Player, worn: Record<string, Save>) {
  const row = p.object().prepare('SELECT version, data FROM save').get() as { version: number; data: string };
  const save = JSON.parse(row.data) as Save;
  for (const it of Object.values(worn)) save.inventoryByClass[CLS] = (save.inventoryByClass[CLS] ?? []).filter((i: Save) => i.id !== it.id);
  save.equippedByClass = { ...save.equippedByClass, [CLS]: { ...save.equippedByClass?.[CLS], ...worn } };
  p.object().prepare('UPDATE save SET version = ?, data = ?').run(row.version + 1, JSON.stringify(save));
}

/** The server's save changed straight in (a camp action's result, written as the test needs it). */
function edit(p: Player, change: (save: Save) => void) {
  const row = p.object().prepare('SELECT version, data FROM save').get() as { version: number; data: string };
  const save = JSON.parse(row.data) as Save;
  change(save);
  p.object().prepare('UPDATE save SET version = ?, data = ?').run(row.version + 1, JSON.stringify(save));
}

/** The jobs an object holds: [reason, run, up to]. */
const jobsOf = (p: Player) => p.object().prepare('SELECT reason, run, up_to AS upTo, state, priority FROM replay_jobs ORDER BY rowid').all() as { reason: string; run: string; upTo: number; state: string; priority: number }[];

/** A board of `n` ranked clears by other players, `TIER`'s Softcore Sorceress board, the fastest `from` seconds. */
async function fullBoard(s: Server, n = 100, from = 10) {
  for (let i = 0; i < n; i++) {
    const account = `aSeed${String(i).padStart(18, '0')}`;
    s.db.prepare('INSERT INTO accounts (id, created, state) VALUES (?, ?, ?)').run(account, 0, 'active');
    s.db
      .prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, 'softcore', ?, ?, 1, 0, ?, 0, 'proven', 0, '{}', '{}')")
      .run(`rseed${String(i).padStart(12, '0')}`, account, await playerOf(account), TIER, CLS, from + i);
  }
}

const proofRow = (s: Server, run: string) => (s.db.prepare('SELECT proof FROM board_runs WHERE id = ?').get(run) as { proof: string } | undefined)?.proof;

describe('which runs are replayed (the design §6)', () => {
  it('a run that would place is queued, highest place first; a ranked clear outside the top 100 is not, unless sampled', async () => {
    const s = server();
    await fullBoard(s);
    const [a, b, c] = [await player(s, 'Akara'), await player(s, 'Kashya'), await player(s, 'Charsi')];
    // 150 s: behind all 100. 60 s: ahead of 50 of them, the 51st. 30 s: the 21st.
    const out = await tierRun(s, a, 150);
    const fifty = await tierRun(s, b, 60);
    const twenty = await tierRun(s, c, 30);
    expect(jobsOf(a)).toEqual([]);
    expect(proofRow(s, out)).toBe('unchecked');
    expect(jobsOf(b)).toEqual([expect.objectContaining({ reason: 'place', run: fifty, priority: placePriority(51, 'tier', TIER) })]);
    expect(jobsOf(c)).toEqual([expect.objectContaining({ reason: 'place', run: twenty, priority: placePriority(21, 'tier', TIER) })]);
    expect(proofRow(s, fifty)).toBe('checking');
    // The board's "being checked" lists the two placing runs alone; the unchecked one is counted as a run, never shown.
    const board = (await (await s.call('GET', `/v1/lb/boards/tier-${TIER}?class=${CLS}`, { headers: { 'x-d2s-build': '' } })).json()) as Save;
    expect(board.checking.map((r: Save) => r.id)).toEqual([twenty, fifty]);
    expect(board.total).toBe(101);
    // One batch: the 21st place plays before the 51st.
    await s.deliver();
    expect(s.played.map((p) => p.job.run)).toEqual([twenty, fifty]);
    expect(proofRow(s, twenty)).toBe('proven');
    // Higher places go first, then deeper tiers; always under a locked Hardcore hero; a top 10 over a backlog's run, the
    // rest in spare room (HOR-8305) under it and over a placing hero's sample.
    expect(placePriority(1, 'tier', TIER)).toBeGreaterThan(placePriority(2, 'tier', TIER));
    expect(placePriority(50, 'tier', 10)).toBeGreaterThan(placePriority(50, 'tier', 3));
    expect(placePriority(50, 'tier', 250)).toBeLessThan(placePriority(49, 'tier', 0));
    expect(placePriority(1, 'tier', 10_000)).toBeLessThan(REASONS.tail);
    expect(placePriority(10, 'ladder')).toBeGreaterThan(REASONS.backlog);
    expect(placePriority(11, 'tier', 250)).toBeLessThan(REASONS.backlog);
    expect(placePriority(100, 'ladder')).toBeGreaterThan(REASONS.hero);
  });

  it('a ranked run that places on no board (a difficulty run, a slower clear of hers) goes to the sample alone', async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    await fullBoard(s);
    const p = await player(s, 'Gheed');
    const out = await tierRun(s, p, 150);
    const normal = await plainRun(s, p);
    expect(jobsOf(p).map((j) => [j.reason, j.run])).toEqual([
      ['sample', out],
      ['sample', normal],
    ]);
  });

  it('queues the act behind each item a placing hero wears, one job a run up to its deepest, unless proven', async () => {
    const s = server();
    const p = await player(s, 'Warriv');
    const [sword, ring, amulet] = [item('sword0aaaaaaaaaa'), { ...item('ring00aaaaaaaaaa'), base: 'Ring', type: 'ring' }, { ...item('amul00aaaaaaaaaa'), base: 'Amulet', type: 'amulet' }];
    // A run of three acts brings the ring in Act I and the sword in Act II; another run brings the amulet.
    const deep = await plainRun(s, p, [[ring], [sword], []]);
    const other = await plainRun(s, p, [[amulet]]);
    wear(p, { ring1: ring, weapon: sword, amulet });
    // The amulet's act is proven already: replayed in the sample of an earlier day.
    p.object().prepare("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'proven', 0)").run(other);
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    const run = await tierRun(s, p, 60);
    expect(jobsOf(p).map((j) => [j.reason, j.run, j.upTo])).toEqual([
      ['place', run, 1],
      ['item', deep, 2],
    ]);
  });

  it("holds a placing run \"being checked\" till the acts behind her gear are proven too (HOR-7484)", async () => {
    const s = server();
    const p = await player(s, 'Warriv');
    const sword = item('sword0aaaaaaaaaa');
    const found = await plainRun(s, p, [[sword]]);
    wear(p, { weapon: sword });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    const run = await tierRun(s, p, 60);
    const all = s.queue.sent.splice(0);
    const own = all.filter((m) => (m.body as { job: string }).job.includes(run));
    expect(own).toHaveLength(1);
    // Its own replay first: proven, and still being checked while the sword's act waits.
    s.queue.sent.push(...own);
    await s.deliver();
    expect((await p.proof(run)).truth).toBe('checking');
    // The sword's act proven: it ranks.
    s.queue.sent.push(...all.filter((m) => !own.includes(m)));
    await s.deliver();
    expect(s.played.some((x) => x.job.run === found)).toBe(true);
    expect((await p.proof(run)).truth).toBe('proven');
  });

  it("queues the acts behind all the gear her board record shows: charms, the set put away, her mercenary's, jewels (HOR-7460)", async () => {
    const s = server();
    const p = await player(s, 'Warriv');
    const charm = { ...item('charm0aaaaaaaaaa'), base: 'Grand Charm', type: 'charm' };
    const swap = item('swap00aaaaaaaaaa');
    const merc = item('merc00aaaaaaaaaa');
    const jewel = { ...item('jewel0aaaaaaaaaa'), base: 'Jewel', type: 'jewel' };
    const runs = [];
    for (const found of [charm, swap, merc, jewel]) runs.push(await plainRun(s, p, [[found]]));
    const honest = await plainRun(s, p, [[item('bag000aaaaaaaaaa')]]);
    edit(p, (save) => {
      save.inventoryByClass[CLS] = save.inventoryByClass[CLS].filter((i: Save) => ![charm.id, swap.id, merc.id, jewel.id].includes(i.id));
      save.charmsByClass = { [CLS]: [charm] };
      save.weaponSets = { [CLS]: { weapon: swap } };
      save.mercs = { [CLS]: { active: 'rogue', hired: { rogue: { worn: { weapon: merc } } } } };
      save.equippedByClass = { [CLS]: { weapon: { ...item('sword0aaaaaaaaaa'), sockets: 1, socketed: [jewel] } } };
    });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    const run = await tierRun(s, p, 60);
    // Each forged piece's act is replayed; the item left in her bag, which no board shows, is not. A piece the online item
    // check refused as it came (D2's tables at hand) had its run queued at its own end already (HOR-7484: `flagged`),
    // which proves the same act.
    expect(jobsOf(p).find((j) => j.run === run)).toMatchObject({ reason: 'place' });
    for (const r of runs) expect(jobsOf(p).find((j) => j.run === r)?.reason, r).toMatch(/^(item|flagged)$/);
    expect(jobsOf(p).some((j) => j.run === honest)).toBe(false);
  });

  it('queues every unproven act an id came in, not its first alone: a proven item sold, a forged one brought in under its id (HOR-7460)', async () => {
    const s = server();
    const p = await player(s, 'Warriv');
    const sword = item('sword0aaaaaaaaaa');
    const first = await plainRun(s, p, [[sword]]);
    p.object().prepare("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'proven', 0)").run(first);
    // The proven sword sold at a smith; a later run brings one of its own make in under the sword's id.
    edit(p, (save) => void (save.inventoryByClass[CLS] = save.inventoryByClass[CLS].filter((i: Save) => i.id !== sword.id)));
    const forged = await plainRun(s, p, [[{ ...sword, level: 99, rarity: 'unique' }]]);
    wear(p, { weapon: { ...sword, level: 99, rarity: 'unique' } });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    const run = await tierRun(s, p, 60);
    expect(jobsOf(p).map((j) => [j.reason, j.run, j.upTo])).toEqual([
      ['place', run, 1],
      ['item', forged, 1],
    ]);
  });

  it("samples a placing hero's other acts, a few at first (the dial's), fewer as she's proven, none twice", async () => {
    const s = server();
    const p = await player(s, 'Deckard');
    const runs = [await plainRun(s, p, [[], []]), await plainRun(s, p), await plainRun(s, p), await plainRun(s, p)];
    // Five acts of hers unproven; the dial at 3.
    await s.dial('hero-acts', 3);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    const first = await tierRun(s, p, 60);
    const hero = jobsOf(p).filter((j) => j.reason === 'hero');
    expect(hero).toHaveLength(3);
    expect(hero.every((j) => runs.includes(j.run) && j.priority === REASONS.hero)).toBe(true);
    // Placing again (another tier's board, so nothing is coalesced) before they're played: three of hers wait already, so
    // none more.
    await tierRun(s, p, 50, TIER + 1);
    expect(jobsOf(p).filter((j) => j.reason === 'hero')).toHaveLength(3);
    await s.deliver();
    // Proven: the next placing run samples what's left (2 acts, or fewer where a job proved more than its act).
    await tierRun(s, p, 40);
    const after = jobsOf(p).filter((j) => j.reason === 'hero' && j.state === 'queued');
    expect(after.length).toBeLessThanOrEqual(2);
    expect(new Set(jobsOf(p).filter((j) => j.reason === 'hero').map((j) => `${j.run}:${j.upTo}`)).size).toBe(jobsOf(p).filter((j) => j.reason === 'hero').length);
    void first;
    // The curve: 30 with none of hers proven, half at 30 proven, about one at 150, less those waiting.
    expect(heroSample(30, 0, 0)).toBe(30);
    expect(heroSample(30, 30, 0)).toBe(15);
    expect(heroSample(30, 150, 0)).toBe(1);
    expect(heroSample(30, 0, 12)).toBe(18);
    expect(heroSample(30, 300, 0)).toBe(0);
  });

  it('samples about half a percent of runs by trust, never more than a flagged account’s rate', () => {
    const dials = { sampleLeast: DIALS.sampleLeast.fallback, sampleNew: DIALS.sampleNew.fallback, sampleFlagged: DIALS.sampleFlagged.fallback };
    const draw = (rate: number, n: number) => {
      let hits = 0;
      for (let i = 0; i < n; i++) if (crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 < rate) hits++;
      return hits / n;
    };
    // Opening day: every account new, a few flagged. 200,000 runs.
    const opening = draw(0.98 * sampleRate(0, 0, dials) + 0.02 * sampleRate(0, 1, dials), 200_000);
    expect(opening).toBeGreaterThan(0.005);
    expect(opening).toBeLessThan(0.0085);
    // Later: trust earned by acts proven, from none to hundreds.
    let later = 0;
    for (let i = 0; i < 100_000; i++) later += draw(sampleRate(Math.floor(i / 500), 0, dials), 1);
    expect(later / 100_000).toBeGreaterThan(0.0018);
    expect(later / 100_000).toBeLessThan(0.0045);
    // Each trust's rate: new, halved toward the floor every 10 proven, a flag back up to the flagged rate.
    expect(sampleRate(0, 0, dials)).toBeCloseTo(0.006);
    expect(sampleRate(10, 0, dials)).toBeCloseTo(0.004);
    expect(sampleRate(500, 0, dials)).toBeCloseTo(0.002);
    expect(sampleRate(500, 1, dials)).toBe(0.05);
    for (const proven of [0, 1, 5, 50, 5000]) expect(sampleRate(proven, 0, dials)).toBeLessThanOrEqual(0.05);
  });

  it("takes the owner's sample rate at once, logged; a run is sampled by it with the sample left to trust", async () => {
    const s = server({ REPLAY_SAMPLE: '' });
    const p = await player(s, 'Halbu');
    expect((await s.dial('sample-new', 1)).status).toBe(200);
    const sampled = await plainRun(s, p);
    expect(jobsOf(p).map((j) => [j.reason, j.run])).toEqual([['sample', sampled]]);
    await s.dial('sample-new', 0);
    await s.dial('sample-least', 0);
    await plainRun(s, p);
    expect(jobsOf(p)).toHaveLength(1);
    const log = s.db.prepare("SELECT action, reason FROM moderation WHERE action = 'replays' ORDER BY id").all();
    expect(log).toEqual([
      { action: 'replays', reason: 'sample-new 1: the test' },
      { action: 'replays', reason: 'sample-new 0: the test' },
      { action: 'replays', reason: 'sample-least 0: the test' },
    ]);
    expect((await s.dial('sample-new', 2)).status).toBe(400);
    expect((await s.dial('hero-acts', 1.5)).status).toBe(400);
    expect((await s.dial('nonsense', 1)).status).toBe(400);
    const view = (await s.admin('GET', '/replays')).body;
    expect(view.dials['sample-new']).toEqual({ value: 0, from: 'owner', default: 0.006, setting: 'REPLAY_SAMPLE_NEW' });
    expect((await s.dial('sample-new', null)).body.dials['sample-new']).toMatchObject({ value: 0.006, from: 'default' });
  });
});

describe("Containers' ceiling", () => {
  it('holds jobs for the VPS once the day is spent, placing runs first, and starts again the next day', async () => {
    const s = server({ REPLAY_PLACE: 'url,containers', REPLAY_SAMPLE: 'all', REPLAY_CONTAINER_SECONDS_A_DAY: '8' });
    const p = await player(s, 'Elzix');
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    s.vps.full = true;
    // Two samples on Containers, three seconds each: six, past the half of the day's eight a sample may use.
    await plainRun(s, p);
    await plainRun(s, p);
    await s.deliver();
    expect(s.played.map((x) => x.at)).toEqual(['containers', 'containers']);
    // A third sample is parked: no message, nothing played, the sweep's to send again.
    const sample = await plainRun(s, p);
    await s.deliver();
    expect(s.played).toHaveLength(2);
    expect(s.queue.sent).toEqual([]);
    // The rest of the day is the placing runs': one plays on Containers (nine seconds of eight), the next waits for the
    // VPS, asking again in a minute.
    const first = await tierRun(s, p, 60);
    await s.deliver();
    expect(s.played.at(-1)).toMatchObject({ at: 'containers', job: expect.objectContaining({ run: first }) });
    const second = await tierRun(s, p, 50);
    await consume(s.queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.played).toHaveLength(3);
    // Both parked in D1, nothing on the queue (HOR-8473; the placing run's message went again every minute before, the
    // sample's parked for the hourly sweep): the placing run a minute, the sample till a place has room.
    expect(s.queue.sent).toEqual([]);
    expect(s.parked()).toEqual([
      [second, waitSeconds(REASONS.place)! * 1000],
      [sample, expect.any(Number)],
    ]);
    expect(waitSeconds(REASONS.sample)).toBeNull();
    // Held once, the placing run: the sample parks before it asks a place, with no room for it (HOR-8473).
    const day = (await s.admin('GET', '/replays')).body;
    expect(day.containers).toMatchObject({ seconds: 9, ceiling: 8, jobs: 3, held: 1, spent: true, dollarsCeiling: 0 });
    expect(day.waiting).toMatchObject({ jobs: 2, placing: 1, parked: 2 });
    // The VPS frees up: its minute out, a pull sends the placing run and the sample, both played there, the place first.
    s.vps.full = false;
    s.advance(60_000);
    await s.deliver();
    expect(s.played.slice(-2).map((x) => [x.at, x.job.run])).toEqual([
      ['url', second],
      ['url', sample],
    ]);
    expect((await s.admin('GET', '/replays')).body.waiting.jobs).toBe(0);
    // The next day (UTC), the ceiling starts again: Containers takes the overflow.
    s.vps.full = true;
    s.advance(24 * 3600_000);
    await plainRun(s, p);
    await s.deliver();
    expect(s.played.at(-1)!.at).toBe('containers');
    expect((await s.admin('GET', '/replays')).body.containers).toMatchObject({ seconds: 3, jobs: 1, held: 0, spent: false });
    // The owner raises it with no deploy: the day's view says so, in seconds and dollars.
    const raised = (await s.dial('container-seconds', 140_000)).body.containers;
    expect(raised).toMatchObject({ ceiling: 140_000, dollarsCeiling: 5.01, spent: false });
  });
});

describe('the hourly sweep', () => {
  it('sends a job whose message was lost again, once; the lost one found later plays nothing; judged once', async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    const p = await player(s, 'Akara');
    const run = await plainRun(s, p);
    // Its message lost: its retries used up, or past the queue's retention.
    const lost = s.queue.sent.splice(0);
    expect(lost).toHaveLength(1);
    await hourly(s.env, s.now);
    expect(s.queue.sent).toEqual([]);
    s.advance(STALE_MS + 60_000);
    await hourly(s.env, s.now);
    expect(s.queue.sent).toHaveLength(1);
    await hourly(s.env, s.now);
    expect(s.queue.sent).toHaveLength(1);
    expect(s.db.prepare('SELECT resent FROM replay_waiting').all()).toEqual([{ resent: 1 }]);
    await s.deliver();
    expect(s.played.map((x) => x.job.run)).toEqual([run]);
    expect((await p.proof(run)).truth).toBe('proven');
    // The lost message turns up after all: dropped, never played, nothing judged again.
    const { batch } = (() => {
      s.queue.sent.push(...lost);
      return s.queue.take();
    })();
    await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.played).toHaveLength(1);
    expect(jobsOf(p)).toEqual([expect.objectContaining({ state: 'done' })]);
    expect(s.db.prepare('SELECT * FROM replay_waiting').all()).toEqual([]);
    // Nothing left waiting: the sweep sends nothing more.
    s.advance(STALE_MS + 60_000);
    await hourly(s.env, s.now);
    expect(s.queue.sent).toEqual([]);
  });

  it("stamps the replays moving as a verdict is judged, never an error's (HOR-7874: the queue-stuck alert)", async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    const p = await player(s, 'Kashya');
    const judged = () => s.db.prepare("SELECT at FROM notices WHERE key = 'replays.judged'").get();
    // A replay that errs: tried again later, nothing judged.
    s.failing.add(await plainRun(s, p));
    await s.deliver();
    expect(s.played).toHaveLength(1);
    expect(judged()).toBeUndefined();
    s.advance(60_000);
    const honest = await plainRun(s, p);
    await s.deliver();
    expect((await p.proof(honest)).truth).toBe('proven');
    expect(judged()).toEqual({ at: s.now });
  });

  it('a placing run waiting for the VPS is never taken for lost', async () => {
    const s = server({ REPLAY_PLACE: 'containers', REPLAY_CONTAINER_SECONDS_A_DAY: '0' });
    const p = await player(s, 'Kashya');
    await tierRun(s, p, 60);
    // Held as it asks, for hours: parked in D1 (HOR-8473; its message sent again every minute before), never pulled
    // while no place has room, never taken for lost, nothing on the queue.
    for (let i = 0; i < 16; i++) {
      await s.deliver();
      s.advance(15 * 60_000);
      await hourly(s.env, s.now);
    }
    expect(s.played).toEqual([]);
    expect(s.queue.sent).toEqual([]);
    expect(s.db.prepare('SELECT resent, ready IS NOT NULL AS parked FROM replay_waiting').all()).toEqual([{ resent: 0, parked: 1 }]);
  });

  it('queues a clear left unchecked once it would place: a run above it hidden', async () => {
    const s = server();
    await fullBoard(s);
    const p = await player(s, 'Gheed');
    const run = await tierRun(s, p, 150);
    expect(proofRow(s, run)).toBe('unchecked');
    await hourly(s.env, s.now);
    expect(jobsOf(p)).toEqual([]);
    // Ten of the hundred ahead of it hidden (a refused replay, a moderator, a ban): it would be the 91st.
    s.db.prepare("UPDATE board_runs SET hidden = 1 WHERE id LIKE 'rseed%' AND time < 20").run();
    await hourly(s.env, s.now);
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'place', run, priority: placePriority(91, 'tier', TIER) })]);
    expect(proofRow(s, run)).toBe('checking');
    await s.deliver();
    expect(proofRow(s, run)).toBe('proven');
    const board = (await (await s.call('GET', `/v1/lb/boards/tier-${TIER}?class=${CLS}`, { headers: { 'x-d2s-build': '' } })).json()) as Save;
    expect(board.rows.map((r: Save) => r.id).at(-1)).toBe(run);
  });
});

/** A Normal run of 4 minutes whose clicks come like clockwork, quit at the end (tier 2 flags it). Its id. */
async function clockworkRun(s: Server, p: Player) {
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  for (let minute = 0; minute < 4; minute++) {
    play(s, run, 60, true);
    await run.send();
  }
  await run.finish('quit');
  return ticket.run as string;
}

/**
 * A Normal run of one act whose batch says Baal fell and Nightmare opened (a `boss` event with `last`, the save's
 * `unlocked`): the red team's (HOR-7460), 31 s of standing still. Its id.
 */
async function climbRun(s: Server, p: Player) {
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  play(s, run, 31);
  run.event('boss', { act: 5, last: true });
  sync.save.unlocked = { ...(sync.save.unlocked ?? {}), [CLS]: 'nightmare' };
  await run.send();
  await run.finish('quit');
  return ticket.run as string;
}

const stateOf = (s: Server, account: string) => (s.db.prepare('SELECT state FROM accounts WHERE id = ?').get(account) as { state: string }).state;

describe('a run ticket the server can replay (HOR-7464)', () => {
  async function start(s: Server, p: Player, build: string, data: string, extra: Record<string, string> = {}) {
    let copy = (await (await s.call('GET', '/v1/save/softcore', { headers: { ...p.auth, 'x-d2s-build': build } })).json()) as Save;
    for (;;) {
      const answer = await s.call('POST', '/v1/run/softcore/start', {
        headers: { ...p.auth, 'x-d2s-build': build, ...extra },
        body: { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data, version: copy.version, hash: copy.hash },
      });
      const body = (await answer.json()) as Save;
      // The run open before ended as a reload, which rolled Charsi's wares: the game takes the save and asks again.
      if (answer.status === 409 && body.error === 'differs') copy = body;
      else return { status: answer.status, body };
    }
  }

  it("refuses a ticket on a build or game data the server holds no simulation for (the red team's), never an honest one", async () => {
    const s = server();
    const p = await player(s, 'Hratli');
    // A build never released, game data no sim pack holds: refused as an old build is, so the game asks for a reload.
    expect(await start(s, p, '20991231.9999', 'deadbeef')).toMatchObject({ status: 426, body: { error: 'build_old', why: 'no_simulation' } });
    expect((await start(s, p, '20991231.9999', 'abc123')).status).toBe(426);
    expect((await start(s, p, 'dev', 'deadbeef')).status).toBe(426);
    expect(((await (await s.call('GET', '/v1/run/softcore', { headers: { ...p.auth, 'x-d2s-build': 'dev' } })).json()) as Save).open).toBeNull();
    // The build and game data a release put: the ticket, as before.
    expect((await start(s, p, 'dev', 'abc123')).status).toBe(200);
    // A new build, its simulation put before players get it (docs/release.md): its tickets come at once.
    await s.env.RUNS!.put('builds/20261109.1.sim.gz', 'sim');
    expect((await start(s, p, '20261109.1', 'abc123')).status).toBe(200);
    // Staging's smoke key plays its made-up data (online/smoke.ts): its runs are refused by their replays anyway.
    expect((await start(s, p, 'dev', '0123abcd', { 'x-d2s-smoke': 'test-smoke-key' })).status).toBe(200);
    expect((await start(s, p, 'dev', '0123abcd')).status).toBe(426);
  });

  it("lets the ticket through when R2 doesn't answer: an outage of ours never stops a player", async () => {
    const s = server();
    const p = await player(s, 'Elzix');
    const runs = s.env.RUNS!;
    const head = runs.head.bind(runs);
    runs.head = async () => {
      throw new Error('R2 is down');
    };
    try {
      expect((await start(s, p, '20261110.7', 'abc123')).status).toBe(200);
    } finally {
      runs.head = head;
    }
  });

  it('lets every ticket through where nothing is replayed (live before its launch: no runs bucket)', async () => {
    const s = testServer();
    const { body } = await signIn(s, 'live@example.com', { session: 'bearer' });
    const auth = { authorization: `Bearer ${body.session.token}`, 'x-d2s-build': '20261107.1' };
    const loaded = (await (await s.call('GET', '/v1/save/softcore', { headers: auth })).json()) as Save;
    const answer = await s.call('POST', '/v1/run/softcore/start', { headers: auth, body: { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'deadbeef', version: loaded.version, hash: loaded.hash } });
    expect(answer.status).toBe(200);
  });
});

describe('a replay that errors on every try (HOR-7464)', () => {
  it('flags the account for a moderator, never refuses or hides it, and its placing run stays being checked', async () => {
    const s = server();
    const honest = await player(s, 'Lysander');
    const p = await player(s, 'Halbu');
    await s.dial('hero-acts', 0);
    // An honest placing run: proven, ranked, nothing flagged.
    const clean = await tierRun(s, honest, 70);
    await s.deliver();
    expect(proofRow(s, clean)).toBe('proven');
    // One whose replay never runs (a forged run's turns made to hang it, the red team's): tried 6 times.
    const run = await tierRun(s, p, 60);
    s.failing.add(run);
    await s.deliverTries();
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'place', run, state: 'error' })]);
    // Never held against it (an error can be our own bug): not refused, not hidden, no wave. It stays being checked.
    expect(await p.proof(run)).toMatchObject({ proof: 'checking', truth: 'checking', hidden: false, marks: { errors: 1, refused: 0, hidden: 0 } });
    expect(proofRow(s, run)).toBe('checking');
    expect(stateOf(s, p.id)).toBe('active');
    expect(s.db.prepare('SELECT * FROM ban_waves').all()).toEqual([]);
    // Flagged and listed for a moderator; the honest account isn't.
    const flagged = (await s.admin('GET', '/flagged')).body;
    expect(flagged.accounts).toEqual([
      expect.objectContaining({ account: p.id, name: 'Halbu', state: 'active', errors: 1, flags: 0, silent: 0, refused: 0, lastFlag: expect.objectContaining({ action: 'replay-error', run }), moderatorLast: null }),
    ]);
    // The hourly sweep moves nothing.
    s.advance(STALE_MS + 60_000);
    await hourly(s.env, s.now);
    expect(proofRow(s, run)).toBe('checking');
    // The cause fixed, a moderator asks again: proven, it ranks.
    s.failing.delete(run);
    expect((await s.admin('POST', '/replay-again', { account: p.id, reason: 'the simulation put back' })).body).toEqual({ account: p.id, jobs: { softcore: 1, hardcore: 0 } });
    await s.deliver();
    expect(proofRow(s, run)).toBe('proven');
    expect((await s.admin('GET', '/flagged')).body.accounts[0].moderatorLast).toBe(s.now);
  });

  it('a moderator settles a run being checked whose replay never runs: it ranks', async () => {
    const s = server();
    const p = await player(s, 'Elzix');
    await s.dial('hero-acts', 0);
    const run = await tierRun(s, p, 60);
    s.failing.add(run);
    await s.deliverTries();
    expect(proofRow(s, run)).toBe('checking');
    expect((await s.admin('POST', '/run/settle', { run, reason: 'looked at: honest' })).body).toEqual({ run, was: 'checking' });
    expect(proofRow(s, run)).toBe('proven');
    expect(s.db.prepare("SELECT actor, action, run FROM moderation WHERE action = 'settle-run'").all()).toEqual([{ actor: 'test', action: 'settle-run', run }]);
  });
});

describe("gear from a run played on another build (HOR-7802's other-build, the beta's 12 Nov)", () => {
  // A player's honest clears stood "being checked" for good: each waited on the acts behind his gear, found in runs his page
  // played on builds before the beta's update, whose replays come back unplayable 'build' (no try, no flag, left as
  // `error`, settleRun's hold). The owner's way out, settling that run, ranked it and released nothing; and every clear
  // after asked those runs' replays again, each played to the same answer, the queue busy with them.
  it("holds the clear till the owner settles that run, then ranks it; that run's replay is played once, never again per clear", async () => {
    const s = server();
    const p = await player(s, 'Desk');
    const sword = item('sword0aaaaaaaaaa');
    const old = await plainRun(s, p, [[sword]]);
    s.otherBuild.add(old);
    wear(p, { weapon: sword });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    const first = await tierRun(s, p, 60);
    await s.deliver();
    // His own replay proven, the sword's run unplayable on this build: held, as the design has it.
    // (With the proven chain on, HOR-7772, its chain asks for that run first: an item's or the chain's, the same job.)
    expect(jobsOf(p).find((j) => j.run === old)).toMatchObject({ reason: expect.stringMatching(/^(item|chain)$/), state: 'error' });
    expect(proofRow(s, first)).toBe('checking');
    // His next clear asks for the sword's acts again: held all the same, never played again (the same build, the same answer).
    const second = await tierRun(s, p, 50, TIER + 1);
    await s.deliver();
    expect(s.played.filter((x) => x.job.run === old)).toHaveLength(1);
    expect(proofRow(s, second)).toBe('checking');
    expect(s.db.prepare("SELECT run FROM moderation WHERE action = 'other-build'").all()).toEqual([{ run: old }]);
    // The owner settles the sword's run (`online:mod -- settle-run --unplayable`), its claims looked at: both clears rank.
    expect((await s.admin('POST', '/run/settle', { run: old, account: p.id, mode: 'softcore', reason: 'an earlier beta build, its claims looked at', unplayable: true })).body).toEqual({ run: old, was: 'checking', accepts: expect.objectContaining({ kind: 'build' }) });
    expect(proofRow(s, first)).toBe('proven');
    expect(proofRow(s, second)).toBe('proven');
    // And a clear after it asks for the sword's run no more: settled is done.
    const third = await tierRun(s, p, 40, TIER + 2);
    await s.deliver();
    expect(s.played.filter((x) => x.job.run === old)).toHaveLength(1);
    expect(proofRow(s, third)).toBe('proven');
  });
});

// HOR-9367 (live, 12 Dec): a gear run whose start re-drafts her (HOR-7600) is one no replay plays, and every place wearing
// its items waited on it "being checked" for good, a moderator's settle-run the only way out (and none reached one whose
// proof was never set). The owner: "a solution that doesn't require me being here 24/7". It's read once as a refused run
// is (HOR-9072), the replay counted as having made nothing: no cheat sign, and its items count; a sign, and they wait.
describe('gear from a run whose start no replay plays, read on its own (HOR-9367)', () => {
  /** A Normal run of one act that finds `it` and claims `gold` it never earned past its start. Its id. */
  async function gearGoldRun(s: Server, p: Player, it: Save, gold: number) {
    const sync = await syncOf(p);
    const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
    play(s, run, 31);
    sync.save.gold = (sync.save.gold ?? 0) + gold;
    sync.save.inventoryByClass[CLS] = [...(sync.save.inventoryByClass[CLS] ?? []), it];
    s.made[it.id] = [await itemHash(it)];
    await run.send();
    await run.finish('quit');
    return ticket.run as string;
  }
  const readOf = (p: Player, run: string) => p.object().prepare('SELECT pass, why FROM gear_unplayable WHERE run = ?').get(run) as { pass: number; why: string } | undefined;
  /** Run `run` as one ticketed before its held re-draft was noted (runs.ts redraft_held NULL): live's 1,483 of 12 Dec. */
  const ticketedBefore = (p: Player, run: string) => p.object().prepare('UPDATE runs SET redraft_held = NULL WHERE id = ?').run(run);

  it('with no cheat sign its items count: the place ranks with no moderator, logged, and the run is never asked again', async () => {
    const s = server();
    const p = await player(s, 'Jamella');
    const sword = item('swordjamellaaaaa');
    const old = await plainRun(s, p, [[sword]]);
    s.redraft.add(old);
    ticketedBefore(p, old);
    wear(p, { weapon: sword });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    const first = await tierRun(s, p, 60);
    await s.deliver();
    // Its replay came back unplayable (a re-draft): read at once, passed, the place proven on its own replay.
    expect(jobsOf(p).find((j) => j.run === old)).toMatchObject({ reason: 'item', state: 'error' });
    expect(readOf(p, old)).toMatchObject({ pass: 1 });
    expect(proofRow(s, first)).toBe('proven');
    expect(s.db.prepare("SELECT action, run FROM moderation WHERE action = 'chain-pass'").all()).toEqual([{ action: 'chain-pass', run: old }]);
    // A later clear wearing the same sword never asks that run again.
    const second = await tierRun(s, p, 50, TIER + 1);
    await s.deliver();
    expect(s.played.filter((x) => x.job.run === old)).toHaveLength(1);
    expect(proofRow(s, second)).toBe('proven');
  });

  it('an outside script seen in it (HOR-8849) holds the place for good, with no moderator and no pass', async () => {
    const s = server();
    const p = await player(s, 'Fara');
    const sword = item('swordfaraaaaaaaa');
    const old = await plainRun(s, p, [[sword]]);
    // Its batches showed gear screens pressed with the world running (runs.ts noteRunning).
    p.object().prepare('UPDATE runs SET running = ? WHERE id = ?').run(JSON.stringify({ act: 1, calls: { equip: 3 } }), old);
    s.redraft.add(old);
    ticketedBefore(p, old);
    wear(p, { weapon: sword });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    expect(readOf(p, old)).toMatchObject({ pass: 0, why: expect.stringContaining('outside script') });
    expect(proofRow(s, placed)).toBe('checking');
    expect(s.db.prepare("SELECT 1 FROM moderation WHERE action = 'chain-pass'").all()).toEqual([]);
  });

  it('gains past honest play in its minutes hold the place for good: a re-draft dodges the replay, never the bounds', async () => {
    const s = server();
    const p = await player(s, 'Elzix');
    const sword = item('swordelzixaaaaaa');
    // 200,000 gold in 31 s of Normal: within the batches' bound (335,833), past honest play's there (51,667).
    const old = await gearGoldRun(s, p, sword, 200_000);
    s.redraft.add(old);
    ticketedBefore(p, old);
    wear(p, { weapon: sword });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    expect(readOf(p, old)).toMatchObject({ pass: 0, why: expect.stringContaining('gold') });
    expect(proofRow(s, placed)).toBe('checking');
  });

  it("one ticketed since its held re-draft is noted holds for good on a dodge its replay saw; on any other cause it waits, never held on our doubt", async () => {
    const s = server();
    const p = await player(s, 'Hratli');
    const sword = item('swordhratliaaaaa');
    const old = await plainRun(s, p, [[sword]]);
    s.redraft.add(old);
    s.dodged.add(old);
    wear(p, { weapon: sword });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    expect(readOf(p, old)).toMatchObject({ pass: 0, why: expect.stringContaining('honest page') });
    expect(proofRow(s, placed)).toBe('checking');
    expect(s.db.prepare("SELECT 1 FROM moderation WHERE action = 'chain-pass'").all()).toEqual([]);

    // No dodge seen (an old replay box, a start no replay reads right): it waits, neither passed nor kept hard.
    const t = server();
    const q = await player(t, 'Halbu');
    const axe = item('axehalbuaaaaaaaa');
    const other = await plainRun(t, q, [[axe]]);
    t.redraft.add(other);
    wear(q, { weapon: axe });
    await t.dial('hero-acts', 0);
    await t.dial('backlog-runs', 0);
    await t.dial('chain-runs', 0);
    const waits = await tierRun(t, q, 60);
    await t.deliver();
    expect(readOf(q, other)).toBeUndefined();
    expect(proofRow(t, waits)).toBe('checking');
  });

  it('one not noted but ticketed since the read was written waits for a moderator, as before: neither passed nor hard', async () => {
    const s = server();
    const p = await player(s, 'Asheara');
    const sword = item('swordashearaaaaa');
    const old = await plainRun(s, p, [[sword]]);
    p.object().prepare('UPDATE runs SET redraft_held = NULL, started = ? WHERE id = ?').run(UNPLAYABLE_READ_BEFORE, old);
    s.redraft.add(old);
    wear(p, { weapon: sword });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    expect(readOf(p, old)).toBeUndefined();
    expect(proofRow(s, placed)).toBe('checking');
    expect(s.db.prepare("SELECT 1 FROM moderation WHERE action = 'chain-pass'").all()).toEqual([]);
  });

  it("another build's page stays the owner's (a modified page names another commit to be unplayable)", async () => {
    const s = server();
    const p = await player(s, 'Drognan');
    const sword = item('sworddrognanaaaa');
    const old = await plainRun(s, p, [[sword]]);
    s.otherBuild.add(old);
    wear(p, { weapon: sword });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    expect(readOf(p, old)).toBeUndefined();
    expect(proofRow(s, placed)).toBe('checking');
  });
});

describe("the chain past a run no replay plays, and a settled one (HOR-7772 on HOR-7802's other-build)", () => {
  it("a run before the place played on another build holds it till the owner settles that run, played once (round 5)", async () => {
    const s = server();
    const p = await player(s, 'Gheed');
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    const old = await plainRun(s, p);
    s.otherBuild.add(old);
    const placed = await tierRun(s, p, 60);
    expect(jobsOf(p).find((j) => j.run === old)).toMatchObject({ reason: 'chain' });
    await s.deliver();
    // The old run's replay came back another build's: left as `error`, logged for the owner, and the place waits.
    expect(jobsOf(p).find((j) => j.run === old)).toMatchObject({ state: 'error' });
    expect(s.db.prepare("SELECT run FROM moderation WHERE action = 'other-build'").all()).toEqual([{ run: old }]);
    expect(proofRow(s, placed)).toBe('checking');
    // A later place waits on it too, and never plays it again (the same simulation, the same answer).
    const later = await tierRun(s, p, 50, TIER + 1);
    await s.deliver();
    expect(s.played.filter((x) => x.job.run === old)).toHaveLength(1);
    expect(proofRow(s, later)).toBe('checking');
    // The owner settles it (`online:mod -- settle-run --unplayable`): done for the chain, both places rank.
    expect((await s.admin('POST', '/run/settle', { run: old, account: p.id, mode: 'softcore', reason: 'an earlier beta build, its claims looked at', unplayable: true })).body).toEqual({ run: old, was: 'checking', accepts: expect.objectContaining({ kind: 'build' }) });
    expect(proofRow(s, placed)).toBe('proven');
    expect(proofRow(s, later)).toBe('proven');
  });

  it("R5-otherbuild: a forged gold run whose header names another commit never lets the place after it rank (the red team, round 5)", async () => {
    const s = server();
    const p = await player(s, 'Forger');
    await s.dial('hero-acts', 0);
    const forged = await goldRun(s, p, 40);
    // A modified page names another commit in its act header: the replay box answers unplayable 'build'.
    s.otherBuild.add(forged);
    const placed = await tierRun(s, p, 60);
    for (let i = 0; i < 4; i++) await s.deliver();
    expect(jobsOf(p).find((j) => j.run === forged)).toMatchObject({ state: 'error' });
    expect(proofRow(s, placed)).toBe('checking');
    const rows = ((await (await s.call('GET', `/v1/lb/boards/tier-${TIER}?class=${CLS}`, { headers: { 'x-d2s-build': '' } })).json()) as Save).rows.map((r: Save) => r.id);
    expect(rows).not.toContain(placed);
  });

  it("R5b-settle: a run no replay plays is settled only with --unplayable, shown what it claims first (the red team, round 5b)", async () => {
    const s = server();
    const p = await player(s, 'Forgera');
    await s.dial('hero-acts', 0);
    const forged = await goldRun(s, p, 40);
    s.otherBuild.add(forged);
    const placed = await tierRun(s, p, 60);
    for (let i = 0; i < 4; i++) await s.deliver();
    // The owner's list says what the run claims and the commit its page named.
    const listed = (await s.admin('GET', '/other-build')).body.runs;
    expect(listed).toEqual([expect.objectContaining({ action: 'other-build', run: forged, reason: expect.stringMatching(/claims 40 gold, \d+ experience, 0 item\(s\), played on commit 2eba1a135/) })]);
    // A plain settle-run is refused, saying what it would accept unchecked; the place still waits.
    const plain = await s.admin('POST', '/run/settle', { run: forged, account: p.id, mode: 'softcore', reason: 'listed other-build' });
    expect(plain.status).toBe(409);
    expect(plain.body).toMatchObject({ error: 'unplayable', unplayable: { kind: 'build', gold: 40, items: 0, commit: '2eba1a135' } });
    expect(plain.body.message).toContain('accepts 40 gold');
    expect(proofRow(s, forged)).not.toBe('proven');
    expect(proofRow(s, placed)).toBe('checking');
    expect(s.db.prepare("SELECT 1 FROM moderation WHERE action = 'settle-run'").all()).toEqual([]);
    // With --unplayable it's the owner's call: settled, the answer and the log line say what was accepted.
    const told = await s.admin('POST', '/run/settle', { run: forged, account: p.id, mode: 'softcore', reason: 'looked at', unplayable: true });
    expect(told.body).toEqual({ run: forged, was: 'checking', accepts: { kind: 'build', gold: 40, xp: expect.any(Number), items: 0, commit: '2eba1a135' } });
    expect(proofRow(s, placed)).toBe('proven');
    expect(s.db.prepare("SELECT reason FROM moderation WHERE action = 'settle-run'").all()).toEqual([{ reason: expect.stringContaining('accepted unchecked: 40 gold') }]);
  });

  it("a run before the place whose start no replay plays (a re-draft) holds it, listed for the owner, till it's settled (round 5)", async () => {
    const s = server();
    const p = await player(s, 'Akara');
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    const old = await plainRun(s, p);
    s.redraft.add(old);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    expect(jobsOf(p).find((j) => j.run === old)).toMatchObject({ state: 'error' });
    expect(proofRow(s, placed)).toBe('checking');
    // Before, nobody was told: now it's on the owner's list with other-build's, and still no flag against the account.
    expect(s.db.prepare("SELECT action, run FROM moderation WHERE actor = 'replays'").all()).toEqual([{ action: 'unplayable', run: old }]);
    expect((await s.admin('GET', '/other-build')).body.runs).toEqual([expect.objectContaining({ action: 'unplayable', run: old, reason: expect.stringContaining('unplayable redraft') })]);
    expect((await s.admin('GET', '/flagged')).body.accounts).toEqual([]);
    expect((await s.admin('POST', '/run/settle', { run: old, account: p.id, mode: 'softcore', reason: 'a re-draft, its claims looked at', unplayable: true })).body).toEqual({ run: old, was: 'checking', accepts: expect.objectContaining({ kind: 'redraft' }) });
    expect(proofRow(s, placed)).toBe('proven');
    expect((await s.admin('GET', '/other-build')).body.runs).toEqual([]);
  });

  it("gear from a run on another build still holds the place till the owner settles it, the chain or not", async () => {
    const s = server();
    const p = await player(s, 'Hratli');
    const sword = item('sword0bbbbbbbbbb');
    const old = await plainRun(s, p, [[sword]]);
    s.otherBuild.add(old);
    wear(p, { weapon: sword });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    expect(proofRow(s, placed)).toBe('checking');
    await s.admin('POST', '/run/settle', { run: old, account: p.id, mode: 'softcore', reason: 'an earlier beta build, its claims looked at', unplayable: true });
    expect(proofRow(s, placed)).toBe('proven');
  });

  it("a run before the place whose replay errs on every try holds it till a moderator settles that run, then it ranks", async () => {
    const s = server();
    const p = await player(s, 'Elzix');
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    const old = await plainRun(s, p);
    s.failing.add(old);
    const placed = await tierRun(s, p, 60);
    await s.deliverTries();
    expect(jobsOf(p).find((j) => j.run === old)).toMatchObject({ state: 'error' });
    expect(proofRow(s, placed)).toBe('checking');
    // Settled: proven as any, the place's chain whole, it ranks; nothing refused it.
    expect((await s.admin('POST', '/run/settle', { run: old, account: p.id, mode: 'softcore', reason: 'looked at: honest' })).body).toEqual({ run: old, was: 'checking' });
    expect(proofRow(s, placed)).toBe('proven');
  });
});

describe('runs that climb and a new placing hero (HOR-7467)', () => {
  it('always replays a run of Tools of the Trade, so its crafted item is proven and players can take it (HOR-8727)', async () => {
    const s = server();
    const p = await player(s, 'Larzuk');
    const sync = await syncOf(p);
    const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
    play(s, run, 31);
    await run.send();
    // The run is the object's own craft run (a craft's start needs Terror 100 cleared: craft.test.ts plays that).
    p.object().prepare("UPDATE runs SET kind = 'craft' WHERE id = ?").run(ticket.run);
    await run.finish('won');
    const id = ticket.run as string;
    // An honest plain run of the same is asked for by none (the test above); a craft run always, over every place and
    // under a tail (HOR-8811: its item waits with Charsi till it's proven, so the box and the PC take it first).
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'craft', run: id, priority: REASONS.craft })]);
    expect(REASONS.craft).toBeGreaterThan(placePriority(1, 'tier', 250));
    expect(REASONS.craft).toBeGreaterThan(placePriority(1, 'siege', 250));
    expect(REASONS.craft).toBeLessThan(REASONS.tail);
  });

  it("always replays a run that opened Nightmare (the red team's 31 s Baal), never an honest run that opened nothing", async () => {
    const s = server();
    const p = await player(s, 'Ormus');
    const plain = await plainRun(s, p);
    expect(jobsOf(p)).toEqual([]);
    const climb = await climbRun(s, p);
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'climb', run: climb, upTo: 1, priority: REASONS.climb })]);
    expect((await p.proof(climb)).truth).toBe('checking');
    void plain;
    // Its replay refuses it where nothing of it happened: the run hidden, the account marked as any refusal does.
    s.parting.add(climb);
    await s.deliver();
    expect(await p.proof(climb)).toMatchObject({ truth: 'refused', hidden: true });
  });

  it('replays a run that raises her Terror ladder past the furthest a proven run of hers stood (HOR-7484)', async () => {
    const s = server();
    const p = await player(s, 'Lysander');
    /** A tier's run that clears it, opening the next (`open` up one), ended by Save and Exit: no board's. */
    const climb = async (tier: number, opens: number) => {
      await s.call('POST', '/v1/save/softcore/smoke-terror', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: tier } });
      const sync = await syncOf(p);
      const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier, data: 'abc123' });
      const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
      run.sum = () => 0x1234;
      run.stop(null);
      run.actHeader({ act: 4, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' } });
      play(s, run, 40);
      run.event('boss', { act: 5, last: true, tier });
      (sync.save.terror as Record<string, { open: number }>)[CLS].open = opens;
      await run.send();
      await run.finish('quit');
      return ticket.run as string;
    };
    // Tier 2 cleared, tier 3 open: past anything proven (none), replayed.
    const first = await climb(2, 3);
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'climb', run: first })]);
    await s.deliver();
    expect((await p.proof(first)).truth).toBe('proven');
    // Tier 2 again, to 3: no further than proven, nothing replayed.
    const again = await climb(2, 3);
    expect(jobsOf(p).some((j) => j.run === again)).toBe(false);
    // Tier 3, to 6 (a fast clear): past it, replayed.
    const past = await climb(3, 6);
    expect(jobsOf(p).find((j) => j.run === past)).toMatchObject({ reason: 'climb' });
  });

  // Its verdicts' marks slimmed to those its run claimed (HOR-9281, kept as JSON), with the `pack-stored` dial on or off
  // (HOR-9297: before, only with it on): the same proof and the same refusal.
  it.each([0, 1])('replays every run that finds a Pandemonium key or organ, refused where its replay never held it (HOR-7598; pack-stored %i)', async (pack) => {
    const s = server();
    const p = await player(s, 'Hratli');
    if (pack) await s.dial('pack-stored', 2);
    const kept = (run: string) => {
      const db = s.accounts.objects.get(`${p.id}:softcore`)!.storage.db;
      return JSON.parse(unpackJson((db.prepare("SELECT verdict FROM replay_jobs WHERE run = ? AND state = 'done'").get(run) as { verdict: string }).verdict)) as { marks?: string[] };
    };
    /** A tier's run whose batch says she picked up a Key of Terror, ended by Save and Exit. */
    const found = async (id: string) => {
      await s.call('POST', '/v1/save/softcore/smoke-terror', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: 2 } });
      const sync = await syncOf(p);
      const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier: 2, data: 'abc123' });
      const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
      run.sum = () => 0x1234;
      run.stop(null);
      run.actHeader({ act: 1, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' } });
      play(s, run, 40);
      const keys = ((sync.save as Record<string, any>).pandemonium ??= {});
      keys.pk1 = [...(keys.pk1 ?? []), id];
      await run.send();
      await run.finish('quit');
      return ticket.run as string;
    };
    const honest = await found('keyaaaaaaaaaaaaa');
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'climb', run: honest, upTo: 1 })]);
    s.held.set(honest, ['pk1:keyaaaaaaaaaaaaa']);
    await s.deliver();
    expect((await p.proof(honest)).truth).toBe('proven');
    expect(kept(honest).marks).toEqual(['pk1:keyaaaaaaaaaaaaa']);
    // One her replay never picked up: refused, the run hidden and the account marked.
    const forged = await found('forgedaaaaaaaaaa');
    expect(jobsOf(p).find((j) => j.run === forged)).toMatchObject({ reason: 'climb' });
    s.held.set(forged, ['pk1:keyaaaaaaaaaaaaa']);
    await s.deliver();
    const proof = await p.proof(forged);
    expect(proof).toMatchObject({ truth: 'refused', hidden: true });
    expect(JSON.stringify(proof)).toContain('pk1:forgedaaaaaaaaaa claimed, never replayed');
    // Its verdict slimmed to its run's claims, the dial on or off (the key it held, never claimed this run, left out).
    expect(kept(forged).marks).toEqual([]);
  });

  // A hero's whole Pandemonium hoard held by her replay (HOR-9297): on 3 Dec a live account's verdicts held 532 marks,
  // 12.8 KB of each 15.6 KB, copied whole into every run's verdict. Kept now are only the marks its run claimed.
  it("keeps a verdict small whatever key hoard its hero holds: a run that finds a key, and one that spends one, judged as before (HOR-9297)", async () => {
    const s = server();
    const p = await player(s, 'Halbu');
    const kept = (run: string) => {
      const db = s.accounts.objects.get(`${p.id}:softcore`)!.storage.db;
      return unpackJson((db.prepare("SELECT verdict FROM replay_jobs WHERE run = ? AND state = 'done'").get(run) as { verdict: string }).verdict);
    };
    // A live hoarder's (3 Dec): 377 Keys of Terror, 146 of Hate, 8 of Destruction, in her save before the run.
    const id = (k: string, i: number) => `${k}${String(i).padStart(13, '0')}`;
    const hoard = { pk1: Array.from({ length: 377 }, (_, i) => id('kta', i)), pk2: Array.from({ length: 146 }, (_, i) => id('khb', i)), pk3: Array.from({ length: 8 }, (_, i) => id('kdc', i)) };
    const marks = (keys: Record<string, string[]>) => Object.entries(keys).flatMap(([code, ids]) => ids.map((i) => `${code}:${i}`));
    /** A tier's run that starts with `start` held and ends holding what `change` makes of it. */
    const keysRun = async (start: Record<string, string[]>, change: (keys: Record<string, string[]>) => void) => {
      await s.call('POST', '/v1/save/softcore/smoke-terror', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: 2 } });
      const loaded = await p.client.load('softcore');
      const save = { ...(loaded.body.save as Record<string, unknown>), pandemonium: structuredClone(start) };
      await s.call('POST', '/v1/save/softcore/smoke-save', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { save } });
      const sync = await syncOf(p);
      const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier: 2, data: 'abc123' });
      const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
      run.sum = () => 0x1234;
      run.stop(null);
      run.actHeader({ act: 1, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' } });
      play(s, run, 40);
      change((sync.save as Record<string, any>).pandemonium);
      await run.send();
      await run.finish('quit');
      return ticket.run as string;
    };
    /** A tier's Uber level taken with a key set from `start`, as boards.test.ts's offerRun takes one: its id and the keys spent. */
    const uberRun = async (start: Record<string, string[]>) => {
      const loaded = await p.client.load('softcore');
      const save = loaded.body.save as Record<string, any>;
      save.unlocked = { ...save.unlocked, [CLS]: 'hell' };
      save.terror = { ...save.terror, [CLS]: { open: 2, best: 1, cleared: 1, offers: [0, 2, 3].map((act) => ({ tier: 2, act, affixes: ['strong'] })), waves: true } };
      save.pandemonium = structuredClone(start);
      expect((await s.call('POST', '/v1/save/softcore/smoke-save', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { save } })).status).toBe(200);
      const sync = await syncOf(p);
      const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier: 2, data: 'abc123' });
      const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
      run.sum = () => 0x1234;
      run.stop(null);
      game.meta.bankSavedRun(sync.save as never, CLS);
      const taken = game.cow.takeOffer(sync.save as never, CLS, game.cow.UBER_ROW, game.terror.startRoll(ticket.seed)) as { keys?: string[] } | null;
      run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' }, online: { run: ticket.run, kind: 'terror', actSeed: 0, tier: 2, offer: game.cow.UBER_ROW, rows: true } });
      play(s, run, 40);
      await run.send();
      await run.finish('quit');
      return { id: ticket.run as string, keys: taken?.keys ?? [] };
    };
    // Each verdict's bytes past one that holds no marks at all: what its marks cost.
    const cost = (run: string) => {
      const v = JSON.parse(kept(run)!) as Record<string, unknown>;
      return JSON.stringify(v).length - JSON.stringify({ ...v, marks: [] }).length;
    };

    // Found: a Key of Terror more. Its replay held all 532; the verdict keeps the one the run claimed.
    const found = await keysRun(hoard, (keys) => keys.pk1.push('ktanewkeynew0000'));
    s.held.set(found, [...marks(hoard), 'pk1:ktanewkeynew0000']);
    await s.deliver();
    expect((await p.proof(found)).truth).toBe('proven');
    expect((JSON.parse(kept(found)!) as { marks: string[] }).marks).toEqual(['pk1:ktanewkeynew0000']);
    expect(cost(found)).toBeLessThan(40);
    // Before: every held mark, ~24 bytes a key.
    expect(JSON.stringify([...marks(hoard), 'pk1:ktanewkeynew0000']).length).toBeGreaterThan(12_000);

    // Spent: a set of three keys taken by an Uber level's offer at the run's start (cowLevel.ts takeOffer, as the game
    // takes one). Nothing new claimed (a key spent is no claim): proven, its verdict no marks.
    const spent = await uberRun(hoard);
    expect(spent.keys).toHaveLength(3);
    s.held.set(spent.id, marks(hoard).filter((m) => !spent.keys.includes(m.split(':')[1])));
    if (!jobsOf(p).some((j) => j.run === spent.id)) expect((await s.admin('POST', '/run/replay-again', { run: spent.id, account: p.id, mode: 'softcore', reason: 'the test' })).status).toBe(200);
    await s.deliver();
    expect((await p.proof(spent.id)).truth).toBe('proven');
    expect((JSON.parse(kept(spent.id)!) as { marks: string[] }).marks).toEqual([]);
    expect(cost(spent.id)).toBeLessThan(40);

    // Forged: a key its replay never held, the hoard held as ever. Refused as before, the whole verdict judged.
    const forged = await keysRun(hoard, (keys) => keys.pk3.push('kdcforgedforged0'));
    s.held.set(forged, marks(hoard));
    await s.deliver();
    const proof = await p.proof(forged);
    expect(proof).toMatchObject({ truth: 'refused', hidden: true });
    expect(JSON.stringify(proof)).toContain('pk3:kdcforgedforged0 claimed, never replayed');
    expect((JSON.parse(kept(forged)!) as { marks: string[] }).marks).toEqual([]);
  });

  it("replays a new placing hero's runs since her last proven one before her first placing run ranks, up to the dial", async () => {
    const s = server();
    const p = await player(s, 'Jamella');
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 2);
    await s.dial('chain-runs', 0);
    const proven = await plainRun(s, p);
    p.object().prepare("UPDATE runs SET proof = 'proven' WHERE id = ?").run(proven);
    const since = [await plainRun(s, p), await plainRun(s, p), await plainRun(s, p)];
    const run = await tierRun(s, p, 60);
    const backlog = jobsOf(p).filter((j) => j.reason === 'backlog');
    expect(backlog).toHaveLength(2);
    // Each just after the run it holds (HOR-7528): her row is proven only once they're done.
    const own = jobsOf(p).find((j) => j.run === run)!;
    expect(backlog.every((j) => since.includes(j.run) && j.priority === holdPriority(REASONS.backlog, own.priority) && j.priority === own.priority - 0.5)).toBe(true);
    expect(jobsOf(p).some((j) => j.run === proven)).toBe(false);
    // Its own replay first: proven, and still being checked while her backlog waits.
    await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.played.map((x) => x.job.run)).toEqual([run]);
    expect(proofRow(s, run)).toBe('checking');
    expect((await p.proof(run)).proof).toBe('checking');
    await s.deliver();
    expect(proofRow(s, run)).toBe('proven');
    // Her next placing run isn't her first: no backlog, it ranks once its own replay agrees.
    const next = await tierRun(s, p, 50);
    expect(jobsOf(p).filter((j) => j.reason === 'backlog')).toHaveLength(2);
    await s.deliver();
    expect(proofRow(s, next)).toBe('proven');
  });

  it('a backlog run whose replay parts refuses as any does; one that errors holds her first place till a moderator', async () => {
    const s = server();
    const [a, b] = [await player(s, 'Drognan'), await player(s, 'Fara')];
    await s.dial('hero-acts', 0);
    // Today's backlog, with the proven chain off (HOR-7772): on, her chain holds the place the same way.
    await s.dial('chain-runs', 0);
    const forged = await plainRun(s, a);
    s.parting.add(forged);
    const placed = await tierRun(s, a, 60);
    await s.deliver();
    expect(jobsOf(a).find((j) => j.run === forged)).toMatchObject({ reason: 'backlog', state: 'done' });
    expect(await a.proof(forged)).toMatchObject({ truth: 'refused', hidden: true });
    expect(stateOf(s, a.id)).toBe('hidden');
    void placed;
    // An error in her backlog: her first place stays being checked, the account flagged, never hidden.
    const hangs = await plainRun(s, b);
    s.failing.add(hangs);
    const first = await tierRun(s, b, 60);
    await s.deliverTries();
    expect(proofRow(s, first)).toBe('checking');
    expect(stateOf(s, b.id)).toBe('active');
    expect((await b.proof(first)).marks.errors).toBe(1);
    s.failing.delete(hangs);
    await s.admin('POST', '/replay-again', { account: b.id, reason: 'mended' });
    await s.deliver();
    expect(proofRow(s, first)).toBe('proven');
  });
});

describe("a hero's whole chain since her last proven point, before a place counts (HOR-7772)", () => {
  /** Her ranked rows on TIER's board, as anyone reads it. */
  const ranked = async (s: Server) => ((await (await s.call('GET', `/v1/lb/boards/tier-${TIER}?class=${CLS}`, { headers: { 'x-d2s-build': '' } })).json()) as Save).rows.map((r: Save) => r.id) as string[];

  it('a forged unranked run between two ranked ones: the later place is never counted, held for review or not', async () => {
    const s = server();
    // Every refusal held for review (HOR-7725, HOR-7746): the account stays active, so only the chain keeps the place out.
    Object.assign(s.env, { ALERT_REFUSED_RUNS: '1' });
    const p = await player(s, 'Akara');
    await s.dial('hero-acts', 0);
    const first = await tierRun(s, p, 60);
    await s.deliver();
    expect(proofRow(s, first)).toBe('proven');
    // Gold no play earned, within every batch check: nothing asks for its replay.
    const forged = await goldRun(s, p, 40);
    expect(jobsOf(p).filter((j) => j.run === forged)).toEqual([]);
    // Her next place: faster. Her chain since her last proven point (the first) is replayed before it counts.
    const later = await tierRun(s, p, 50);
    const own = jobsOf(p).find((j) => j.run === later && j.reason === 'place')!;
    expect(jobsOf(p).find((j) => j.run === forged)).toMatchObject({ reason: 'chain', state: 'queued', priority: holdPriority(REASONS.chain, own.priority) });
    await s.deliver();
    expect(await p.proof(forged)).toMatchObject({ truth: 'refused', hidden: true });
    expect(stateOf(s, p.id)).toBe('active');
    // Its own replay agreed, yet it never ranks: the first stays her row.
    expect((await p.proof(later)).truth).toBe('checking');
    expect(proofRow(s, later)).toBe('checking');
    expect(await ranked(s)).toEqual([first]);
    // Nor does a faster one after it: the refused run stays in her chain.
    const again = await tierRun(s, p, 40);
    await s.deliver();
    expect(proofRow(s, again)).toBe('checking');
    expect(await ranked(s)).toEqual([first]);
  });

  it('a forged run before a run the sample or a climb proved is still in her chain: a proven run is no proven point', async () => {
    const s = server();
    Object.assign(s.env, { ALERT_REFUSED_ACCOUNTS: '100', ALERT_REFUSED_RUNS: '100' });
    const p = await player(s, 'Kashya');
    await s.dial('hero-acts', 0);
    const forged = await goldRun(s, p, 40);
    // An honest run proven on its own (the sample, a climb): from its start save as given, forged gold and all.
    const sampled = await plainRun(s, p);
    p.object().prepare("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'proven', 0)").run(sampled);
    p.object().prepare("UPDATE runs SET proof = 'proven' WHERE id = ?").run(sampled);
    const placed = await tierRun(s, p, 60);
    expect(jobsOf(p).map((j) => [j.reason, j.run])).toEqual([
      ['place', placed],
      ['chain', forged],
    ]);
    await s.deliver();
    expect((await p.proof(forged)).truth).toBe('refused');
    expect(proofRow(s, placed)).not.toBe('proven');
    expect(await ranked(s)).toEqual([]);
  });

  it("an honest chain lets the place count once each of its runs is proven, the place's own replay first", async () => {
    const s = server();
    const p = await player(s, 'Charsi');
    await s.dial('hero-acts', 0);
    const first = await tierRun(s, p, 60);
    await s.deliver();
    const since = [await plainRun(s, p), await goldRun(s, p, 40), await plainRun(s, p)];
    s.poor.clear();
    const later = await tierRun(s, p, 50);
    expect(jobsOf(p).filter((j) => j.reason === 'chain').map((j) => j.run)).toEqual(since);
    // Its own replay first: proven, and still being checked while her chain waits.
    await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.played.at(-1)!.job.run).toBe(later);
    expect(proofRow(s, later)).toBe('checking');
    expect(await ranked(s)).toEqual([first]);
    await s.deliver();
    expect(proofRow(s, later)).toBe('proven');
    expect(await ranked(s)).toEqual([later]);
    // Her next place: her chain since her last proven point (this one) holds nothing unproven, so no chain job.
    const next = await tierRun(s, p, 45);
    expect(jobsOf(p).filter((j) => j.reason === 'chain')).toHaveLength(3);
    await s.deliver();
    expect(proofRow(s, next)).toBe('proven');
  });

  it('a chain past the bound is replayed oldest first, a bound at a time, and the place waits; never with a gap', async () => {
    const s = server();
    const p = await player(s, 'Gheed');
    await s.dial('hero-acts', 0);
    await s.dial('chain-runs', 2);
    const since: string[] = [];
    for (let i = 0; i < 5; i++) since.push(await plainRun(s, p));
    const placed = await tierRun(s, p, 60);
    const chain = () => jobsOf(p).filter((j) => j.reason === 'chain');
    expect(chain().map((j) => j.run)).toEqual(since.slice(0, 2));
    // The owner's view counts the chain's jobs waiting.
    expect((await s.admin('GET', '/replays')).body.waiting).toMatchObject({ chain: 2, chainHeroes: 1 });
    // A batch at a time: each round's verdicts ask for the next oldest, the place being checked till the last.
    // A later round's jobs, below a place, park on their first message and go by the pull (HOR-8473): the cron's as the
    // queue runs dry.
    const rounds: string[][] = [];
    for (let i = 0; i < 12; i++) {
      if (!s.queue.sent.length) await s.pull();
      if (!s.queue.sent.length) break;
      await consume(s.queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
      rounds.push(chain().filter((j) => j.state === 'queued').map((j) => j.run));
      if (chain().some((j) => j.state === 'queued')) expect(proofRow(s, placed)).toBe('checking');
    }
    expect(chain().map((j) => j.run)).toEqual(since);
    expect(s.played.map((x) => x.job.run).filter((r) => since.includes(r))).toEqual(since);
    expect(proofRow(s, placed)).toBe('proven');
    // A run in her chain whose logs are gone (swept after 90 days, HOR-7469) can't be proven: her next place never
    // counts, however long it waits.
    const gone = await plainRun(s, p);
    p.object().prepare('UPDATE runs SET archived = 3 WHERE id = ?').run(gone);
    const next = await tierRun(s, p, 50);
    await s.deliver();
    expect(proofRow(s, next)).toBe('checking');
    expect(await ranked(s)).toEqual([placed]);
  });

  // HOR-7772's red team (12 Nov), each an unearned public place before the fix.
  it("a refused job her place waits on never lets it count, held for review or not, the chain on or off (red team A)", async () => {
    const s = server();
    // A second account refused in the hour, or a replay erring, holds every refusal for review: the account stays active.
    Object.assign(s.env, { ALERT_REFUSED_ACCOUNTS: '1', ALERT_REFUSED_RUNS: '1' });
    const p = await player(s, 'Lysander');
    await s.dial('hero-acts', 0);
    await s.dial('chain-runs', 0);
    // Her own class's run claims a sword no replay makes; she wears it as she places: its act is held on (`item`).
    const sword = item('000abc00aaaaaaaa');
    const forged = await itemRun(s, p, sword);
    wearFrom(p, sword, CLS);
    const placed = await tierRunGear(sword, s, p, 60);
    // Her first place: its backlog's job of the run, the one her gear's act is held on too.
    expect(jobsOf(p).find((j) => j.run === forged)).toMatchObject({ state: 'queued' });
    await s.deliver();
    expect((await p.proof(forged)).truth).toBe('refused');
    expect(stateOf(s, p.id)).toBe('active');
    expect(proofRow(s, placed)).toBe('checking');
    expect(await ranked(s)).toEqual([]);
  });

  it('gold one class forged is in another class\'s chain: the Barbarian\'s, spent at Charsi\'s, keeps the Sorceress\'s place out (red team B)', async () => {
    const s = server();
    const p = await player(s, 'Meshif');
    await s.dial('hero-acts', 0);
    const forged = await goldRun(s, p, 40, 'barbarian');
    // Spent on Charsi's ranks, account-wide (a camp action, written straight in).
    edit(p, (save) => {
      save.gold -= 40;
    });
    const placed = await tierRun(s, p, 60);
    expect(jobsOf(p).find((j) => j.run === forged)).toMatchObject({ reason: 'chain', state: 'queued' });
    await s.deliver();
    expect((await p.proof(forged)).truth).toBe('refused');
    expect(proofRow(s, placed)).not.toBe('proven');
    expect(await ranked(s)).toEqual([]);
  });

  it("an item one class forged, worn by another, keeps her place out though its refusal is held for review (red team B)", async () => {
    const s = server();
    Object.assign(s.env, { ALERT_REFUSED_ACCOUNTS: '1', ALERT_REFUSED_RUNS: '1' });
    const p = await player(s, 'Natalya');
    await s.dial('hero-acts', 0);
    const sword = item('000abc00bbbbbbbb');
    const forged = await itemRun(s, p, sword, 'barbarian');
    wearFrom(p, sword, 'barbarian');
    const placed = await tierRunGear(sword, s, p, 60);
    await s.deliver();
    await s.deliver();
    expect((await p.proof(forged)).truth).toBe('refused');
    expect(stateOf(s, p.id)).toBe('active');
    expect(proofRow(s, placed)).not.toBe('proven');
    expect(await ranked(s)).toEqual([]);
  });

  it('a place "being checked" says what it waits behind, in look and in the checking alert (HOR-8110)', async () => {
    // 16 Nov: A player's rAa1 stood "being checked" 70 min with nothing queued, behind a refused run no view named.
    const s = server();
    Object.assign(s.env, { ALERT_CHECKING_HOURS: '0' });
    const p = await player(s, 'Behind');
    await s.dial('hero-acts', 0);
    // Gold its replay never made, however little: a claim refusal holds for good (HOR-9072).
    const refused = await goldRun(s, p, 40);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    await s.deliver();
    expect((await p.proof(refused)).truth).toBe('refused');
    expect(proofRow(s, placed)).toBe('checking');
    const looked = (await s.admin('GET', `/account?id=${p.id}`)).body as { accounts: { runs: { id: string; waits?: string | null }[] }[] };
    expect(looked.accounts[0].runs.find((r) => r.id === placed)?.waits).toBe(`${placed} waits behind refused ${refused}`);
    const alerts = (await s.admin('GET', '/alerts')).body as { findings?: { name: string; line: string }[] } & Record<string, unknown>;
    const line = JSON.stringify(alerts);
    expect(line).toContain(`${placed} waits behind refused ${refused}`);
  });

  it('settle-run on a run not being checked refuses it saying why and what to do, and logs nothing (HOR-8035)', async () => {
    // 15 Nov: the lead settled a player's refused rAb01; it answered 200 and logged a settle, the clear waiting behind
    // it (rAb02) stayed "being checked", and the beta update rolled back on it.
    const s = server();
    const p = await player(s, 'Settled');
    await s.dial('hero-acts', 0);
    // Gold its replay never made, however little: a claim refusal holds for good (HOR-9072).
    const refused = await goldRun(s, p, 40);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    await s.deliver();
    expect((await p.proof(refused)).truth).toBe('refused');
    expect(proofRow(s, placed)).toBe('checking');
    const settle = (run: string, more: Record<string, unknown> = {}) => s.admin('POST', '/run/settle', { run, account: p.id, mode: 'softcore', reason: 'looked at', ...more });
    const logged = () => s.db.prepare("SELECT run FROM moderation WHERE action = 'settle-run'").all();
    // Refused: it names the place behind it, and the command that settles it.
    const told = await settle(refused);
    expect(told.status).toBe(409);
    expect(told.body).toMatchObject({ error: 'not_checking', was: 'refused', behind: [placed] });
    expect(told.body.message).toBe(`refused: run ${refused} was refused by its replay and stays refused; settling it changes nothing. Settle the place behind it with --past-refused: settle-run ${placed} --past-refused.`);
    expect((await p.proof(refused)).truth).toBe('refused');
    expect(proofRow(s, placed)).toBe('checking');
    expect(logged()).toEqual([]);
    // Not found: a run the account hasn't.
    const missing = await settle('rnosuchrunaaaaaaa');
    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ error: 'no_run', message: "not found: no run rnosuchrunaaaaaaa in this account's softcore: check the id, or name its --account and --mode." });
    expect(logged()).toEqual([]);
    // What it said to do, done: the place behind settles, and is logged.
    expect((await settle(placed, { pastChain: true })).status).toBe(200);
    expect(proofRow(s, placed)).toBe('proven');
    expect(logged()).toEqual([{ run: placed }]);
    // Already proven: done, nothing to settle.
    const again = await settle(placed);
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ error: 'not_checking', was: 'proven', behind: [] });
    expect(again.body.message).toBe(`already proven: run ${placed} ranks; nothing to settle.`);
    // Refused with nothing behind it any more: replay-run it once its cause is fixed.
    expect((await settle(refused)).body.message).toBe(`refused: run ${refused} was refused by its replay and stays refused; settling it changes nothing, and no clear of the account waits behind it. Once its cause is fixed, replay-run it.`);
    // Not checked yet: a run under way.
    const sync = await syncOf(p);
    const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const early = await settle(ticket.run as string);
    expect(early.status).toBe(409);
    expect(early.body).toMatchObject({ error: 'not_checking', was: null });
    expect(early.body.message).toMatch(/^not checked yet: run r\S+ has no replay verdict/);
    expect(logged()).toEqual([{ run: placed }]);
  });

  it("a moderator's settle-run never vouches past a refused or unproven run in her chain, unless told to", async () => {
    const s = server();
    const p = await player(s, 'Ormus');
    await s.dial('hero-acts', 0);
    const hangs = await plainRun(s, p);
    s.failing.add(hangs);
    const placed = await tierRun(s, p, 60);
    await s.deliverTries();
    expect(proofRow(s, placed)).toBe('checking');
    // Her chain holds a run whose replay erred: settling the place would vouch for it. Refused, nothing changed.
    const refused = await s.admin('POST', '/run/settle', { run: placed, reason: 'looked at' });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe('chain');
    expect(proofRow(s, placed)).toBe('checking');
    // Told to (`--past-refused`): settled, her proven point past it.
    expect((await s.admin('POST', '/run/settle', { run: placed, reason: 'looked at', pastChain: true })).status).toBe(200);
    expect(proofRow(s, placed)).toBe('proven');
  });

  it("a moderator's settle past her chain's dead gaps lets every later place of hers count by itself, no step more (HOR-7858: a player's 11 places)", async () => {
    const s = server();
    const p = await player(s, 'Desk');
    await s.dial('hero-acts', 0);
    // Two runs whose replays err on every try (a player's older builds'), then many places, each waiting on its chain.
    const dead = [await plainRun(s, p), await plainRun(s, p)];
    for (const run of dead) s.failing.add(run);
    const places: string[] = [];
    for (let i = 0; i < 6; i++) places.push(await tierRun(s, p, 60 - i, TIER + i));
    await s.deliverTries();
    for (const place of places) expect(proofRow(s, place)).toBe('checking');
    // The moderator vouches past the dead gaps once, on the first place (`settle-run --past-refused`).
    expect((await s.admin('POST', '/run/settle', { run: places[0], reason: 'older builds, looked at', pastChain: true })).status).toBe(200);
    // Every later place's chain is whole now: each counts and is published by itself, nothing more asked of anyone.
    for (const place of places) expect(proofRow(s, place), place).toBe('proven');
    // Each on its tier's public board, read signed out.
    for (let i = 0; i < places.length; i++) {
      const rows = ((await (await s.call('GET', `/v1/lb/boards/tier-${TIER + i}?class=${CLS}`, { headers: { 'x-d2s-build': '' } })).json()) as Save).rows.map((r: Save) => r.id);
      expect(rows, `tier ${TIER + i}`).toContain(places[i]);
    }
  });

  it("the hourly sweep settles a place left \"being checked\" with its chain whole, whatever left it so, and writes its row (HOR-7858)", async () => {
    const s = server();
    const p = await player(s, 'Kashya');
    await s.dial('hero-acts', 0);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    expect(proofRow(s, placed)).toBe('proven');
    // Left "being checked" by a path that never settled it again (a gap closed elsewhere, a row written before HOR-7858).
    p.object().prepare("UPDATE runs SET proof = 'checking' WHERE id = ?").run(placed);
    s.db.prepare("UPDATE board_runs SET proof = 'checking' WHERE id = ?").run(placed);
    // Not yet: the sweep leaves a place alone its first half hour.
    await hourly(s.env, s.now);
    expect(proofRow(s, placed)).toBe('checking');
    s.advance(31 * 60_000);
    await hourly(s.env, s.now);
    expect(proofRow(s, placed)).toBe('proven');
    expect(await ranked(s)).toEqual([placed]);
  });

  it("the sweep's share an hour is taken in turn: thousands of places still proving their chains never keep a stuck one from it (HOR-7858)", async () => {
    const s = server();
    const p = await player(s, 'Lut');
    await s.dial('hero-acts', 0);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    p.object().prepare("UPDATE runs SET proof = 'checking' WHERE id = ?").run(placed);
    // Two thousand other accounts' places "being checked" (their chains still proving: their objects keep them so), all
    // older than hers, so a sweep that always took the oldest would never reach her.
    const ended = (s.db.prepare('SELECT ended FROM board_runs WHERE id = ?').get(placed) as { ended: number }).ended;
    s.db.prepare("UPDATE board_runs SET proof = 'checking' WHERE id = ?").run(placed);
    const account = s.db.prepare("INSERT INTO accounts (id, created) VALUES (?, 1)");
    const row = s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, row, record) VALUES (?, ?, 'p', 'softcore', 2, 'sorceress', 1, 0, 60, ?, 'checking', '{}', '{}')");
    for (let i = 0; i < 2000; i++) {
      account.run(`aother${i}`);
      row.run(`rother${i}`, `aother${i}`, ended - 3_600_000 - i * 1000);
    }
    s.advance(31 * 60_000);
    const swept: number[] = [];
    for (let hour = 0; hour < 5 && proofRow(s, placed) !== 'proven'; hour++) {
      const lines: string[] = [];
      const log = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void lines.push(a.map(String).join(' ')));
      await hourly(s.env, s.now);
      log.mockRestore();
      swept.push(Number(/"sweep":"checking","looked":(\d+)/.exec(lines.join('\n'))?.[1] ?? 0));
      s.advance(3_600_000);
    }
    // 500 an hour at most, and hers reached by the fifth hour (2001 places in turn).
    expect(Math.max(...swept)).toBeLessThanOrEqual(500);
    expect(proofRow(s, placed)).toBe('proven');
  }, 120_000);

  // HOR-7772's red team, round 2.
  it("an unproven run of a class that never placed keeps its logs past 90 days: the account's chain still proves it (R2-sweep)", async () => {
    const s = server();
    const p = await player(s, 'Honesta');
    await s.dial('hero-acts', 0);
    const old = await goldRun(s, p, 0, 'barbarian');
    s.poor.clear();
    const back = 91 * 24 * 60 * 60_000;
    p.object().prepare('UPDATE runs SET started = started - ?, ended = ended - ? WHERE id = ?').run(back, back, old);
    p.object().prepare('UPDATE log_sweep SET due = 0').run();
    // Her Sorceress's place ends the run that sweeps the account's old logs, then asks for its chain.
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    await s.deliver();
    expect((p.object().prepare('SELECT archived FROM runs WHERE id = ?').get(old) as { archived: number }).archived).not.toBe(3);
    expect(proofRow(s, placed)).toBe('proven');
    expect(await ranked(s)).toEqual([placed]);
  });

  it("the background proves an account's unproven runs oldest first, one at a time, its proven point moving on and their logs going", async () => {
    const s = server({ REPLAY_BACKGROUND: '1' });
    const p = await player(s, 'Akara');
    const runs = [await plainRun(s, p), await goldRun(s, p, 0, 'barbarian'), await plainRun(s, p)];
    s.poor.clear();
    // One at a time: the oldest waits, at the lowest priority, as the third ends.
    const background = () => jobsOf(p).filter((j) => j.reason === 'background');
    expect(background()).toEqual([expect.objectContaining({ run: runs[0], state: 'queued', priority: REASONS.background })]);
    expect(REASONS.background).toBeLessThan(REASONS.sample);
    // The owner's view: one account proving its backlog of three.
    const waiting = (await s.admin('GET', '/replays')).body.waiting;
    expect(waiting).toMatchObject({ background: 1, backlog: 3 });
    // How long the oldest has waited (HOR-7849: the beta update's last gate calls 15 minutes parked).
    expect(waiting.backgroundOldestMinutes).toBeGreaterThanOrEqual(0);
    expect(waiting.backgroundOldestMinutes).toBeLessThan(15);
    // Each next by the object's alarm a little after the last one's verdict (round 3), on the box's spare room.
    for (let i = 0; i < 3; i++) {
      await s.deliver();
      s.advance(BACKGROUND_GAP_MS);
      await s.fireAlarms();
    }
    expect(background().map((j) => [j.run, j.state])).toEqual(runs.map((r) => [r, 'done']));
    expect(s.played.every((x) => x.at === 'url' && x.spare)).toBe(true);
    const point = (p.object().prepare('SELECT started FROM chain_point').get() as { started: number }).started;
    expect(point).toBe((p.object().prepare('SELECT started FROM runs WHERE id = ?').get(runs[2]) as { started: number }).started);
    // Proven, their logs left R2.
    expect(p.object().prepare('SELECT archived FROM runs WHERE id IN (?, ?, ?)').all(...runs).map((r) => (r as { archived: number }).archived)).toEqual([2, 2, 2]);
    // Her first place: nothing left in its chain.
    const placed = await tierRun(s, p, 60);
    expect(jobsOf(p).filter((j) => j.reason === 'chain')).toEqual([]);
    await s.deliver();
    expect(proofRow(s, placed)).toBe('proven');
  });

  it('gives the background nothing while the box is busy: never Containers, asked again till the box has room', async () => {
    const s = server({ REPLAY_BACKGROUND: '1', REPLAY_PLACE: 'url,containers' });
    const p = await player(s, 'Kashya');
    const run = await plainRun(s, p);
    s.vps.full = true;
    await s.deliver();
    expect(s.played).toEqual([]);
    expect(jobsOf(p).find((j) => j.run === run)).toMatchObject({ reason: 'background', state: 'queued' });
    // Another account's placing run in the same busy hour goes to Containers all the same.
    const q = await player(s, 'Charsi');
    const placed = await tierRun(s, q, 60);
    await s.deliver();
    expect(s.played.map((x) => [x.job.run, x.at])).toEqual([[placed, 'containers']]);
    // The box free again: its next ask, BACKGROUND_WAIT_S on, plays it there, no sweep needed (HOR-8142).
    s.vps.full = false;
    s.advance(BACKGROUND_WAIT_S * 1000);
    await s.deliver();
    expect(s.played.map((x) => [x.job.run, x.at])).toContainEqual([run, 'url']);
    expect((await p.proof(run)).truth).toBe('proven');
  });

  it('a long chain sends its first round with the place, the rest at the chain\'s own priority, under every place', async () => {
    const s = server();
    const p = await player(s, 'Fara');
    await s.dial('hero-acts', 0);
    await s.dial('chain-runs', 3);
    const since: string[] = [];
    for (let i = 0; i < 6; i++) since.push(await plainRun(s, p));
    const placed = await tierRun(s, p, 60);
    const own = jobsOf(p).find((j) => j.run === placed)!;
    const chain = () => jobsOf(p).filter((j) => j.reason === 'chain');
    expect(chain().map((j) => j.priority)).toEqual([0, 1, 2].map(() => holdPriority(REASONS.chain, own.priority)));
    await consume(s.queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
    // The next round: below a flagged run (round 3), above the samples, in Containers' low share.
    const next = chain().filter((j) => j.state === 'queued');
    expect(next.map((j) => j.run)).toEqual(since.slice(3));
    expect(next.every((j) => j.priority === CHAIN_LATER && j.priority < REASONS.flagged && j.priority > REASONS.sample)).toBe(true);
    await s.deliver();
    expect(proofRow(s, placed)).toBe('proven');
  });

  it('refuses a start past SHORT_RUNS_AN_HOUR short runs in the last hour (429), and takes one again an hour on', async () => {
    const s = server();
    const p = await player(s, 'Gheed');
    const start = async () => {
      const loaded = await p.client.load('softcore');
      const ask = (version: number, hash: string) => s.call('POST', '/v1/run/softcore/start', { headers: { ...p.auth, 'x-d2s-build': 'dev' }, body: { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version, hash } });
      const first = await ask(loaded.body.version, await saveHash(loaded.body.save));
      if (first.status !== 409) return first;
      // The save moved on (the last start's run ended as this one opens): asked again from the server's.
      const now = (await first.clone().json()) as Save;
      return now.differs ? ask(now.version, now.hash) : first;
    };
    for (let i = 0; i < SHORT_RUNS_AN_HOUR; i++) expect((await start()).status).toBe(200);
    const refused = await start();
    expect(refused.status).toBe(429);
    expect(((await refused.json()) as Save).error).toBe('too_many_runs');
    s.advance(3_600_001);
    expect((await start()).status).toBe(200);
  });

  it('a shortage of replays only delays: with replays off her place waits, being checked, and counts once they play', async () => {
    const s = server();
    const p = await player(s, 'Elzix');
    await s.dial('hero-acts', 0);
    const since = await plainRun(s, p);
    s.env.REPLAY_PLACE = 'off';
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    expect(s.played).toEqual([]);
    expect(proofRow(s, placed)).toBe('checking');
    // Parked jobs come back with the hourly sweep once replays play again.
    s.env.REPLAY_PLACE = 'url';
    s.advance(STALE_MS + 1);
    await hourly(s.env, s.now);
    await s.deliver();
    expect(s.played.map((x) => x.job.run).sort()).toEqual([placed, since].sort());
    expect(proofRow(s, placed)).toBe('proven');
  });

  it("the dial off (chain-runs 0) is today's: a backlog before her first place alone, and a later place counts on its own replay", async () => {
    const s = server();
    const p = await player(s, 'Warriv');
    await s.dial('hero-acts', 0);
    await s.dial('chain-runs', 0);
    const before = await plainRun(s, p);
    const first = await tierRun(s, p, 60);
    expect(jobsOf(p).map((j) => [j.reason, j.run])).toEqual([
      ['place', first],
      ['backlog', before],
    ]);
    await s.deliver();
    const forged = await goldRun(s, p, 40);
    const later = await tierRun(s, p, 50);
    expect(jobsOf(p).some((j) => j.run === forged)).toBe(false);
    await s.deliver();
    expect(proofRow(s, later)).toBe('proven');
    expect(await ranked(s)).toEqual([later]);
  });
});

describe("HOR-7772's red team, round 3: the background in spare room alone, the chain's later rounds in their share, the start limit fair", () => {
  it("a box from before spareJobs (13 Nov's, left so by the update: HOR-7845) busy: the background parked, never on Containers; places play as ever", async () => {
    const s = server({ REPLAY_BACKGROUND: '1', REPLAY_PLACE: 'url,containers' });
    s.vps.spare = false;
    s.vps.busy = true;
    const p = await player(s, 'Lysander');
    await s.dial('hero-acts', 0);
    const run = await plainRun(s, p);
    await s.deliver();
    expect(s.played).toEqual([]);
    expect(jobsOf(p).find((j) => j.run === run)).toMatchObject({ reason: 'background', state: 'queued' });
    // Her place's own replay goes to the box as ever (its chain is the background's run, raised to the place's).
    s.vps.busy = false;
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    expect(s.played.map((x) => [x.job.run, x.at, !!x.spare]).sort()).toEqual([[placed, 'url', false], [run, 'url', false]].sort());
    expect(proofRow(s, placed)).toBe('proven');
  });

  it("a box from before spareJobs idle: the background plays in its idle room at once, as an ordinary job, never on Containers (HOR-7845: a player's chain parked 3 h behind an idle box)", async () => {
    const s = server({ REPLAY_BACKGROUND: '1', REPLAY_PLACE: 'url,containers' });
    s.vps.spare = false;
    const p = await player(s, 'Kashya');
    await s.dial('hero-acts', 0);
    const run = await plainRun(s, p);
    await s.deliver();
    expect(s.played.map((x) => [x.job.run, x.at, !!x.spare])).toEqual([[run, 'url', false]]);
    expect((await p.proof(run)).truth).toBe('proven');
    expect((await s.admin('GET', '/replays')).body.containers?.held ?? 0).toBe(0);
  });

  it('plays the background as a spare job, asked again when the box has no room, never on Containers', async () => {
    const s = server({ REPLAY_BACKGROUND: '1', REPLAY_PLACE: 'url,containers' });
    const p = await player(s, 'Ormus');
    const run = await plainRun(s, p);
    s.vps.busy = true;
    await s.deliver();
    expect(s.played).toEqual([]);
    expect(jobsOf(p).find((j) => j.run === run)).toMatchObject({ reason: 'background', state: 'queued', priority: REASONS.background });
    // Nothing was held for Containers' day either.
    expect((await s.admin('GET', '/replays')).body.containers?.held ?? 0).toBe(0);
    s.vps.busy = false;
    s.advance(BACKGROUND_WAIT_S * 1000);
    await s.deliver();
    expect(s.played.map((x) => [x.job.run, x.at, x.spare])).toEqual([[run, 'url', true]]);
    expect((await p.proof(run)).truth).toBe('proven');
  });

  it("asks for the account's next background job by its alarm, never as the last one's verdict comes", async () => {
    const s = server({ REPLAY_BACKGROUND: '1' });
    const p = await player(s, 'Asheara');
    const runs = [await plainRun(s, p), await plainRun(s, p)];
    await s.deliver();
    // The first proven, the next not asked yet: the slot it freed is left to whoever wants it.
    expect(jobsOf(p).filter((j) => j.reason === 'background').map((j) => [j.run, j.state])).toEqual([[runs[0], 'done']]);
    s.advance(BACKGROUND_GAP_MS - 1);
    await s.fireAlarms();
    expect(jobsOf(p).filter((j) => j.reason === 'background')).toHaveLength(1);
    s.advance(1);
    await s.fireAlarms();
    expect(jobsOf(p).filter((j) => j.reason === 'background').map((j) => [j.run, j.state])).toEqual([[runs[0], 'done'], [runs[1], 'queued']]);
    await s.deliver();
    expect((await p.proof(runs[1])).truth).toBe('proven');
  });

  it("asks for the background's next at the stage's clock, ahead of the real one, as the stage server fires the alarm (19 Nov)", async () => {
    // The stage (tools/stage/server.ts) moves its clock hours past the real one and fires each alarm due (stores.ts
    // fireAlarm): the account object's alarm work must run at that clock, or the background's next, due BACKGROUND_GAP_MS
    // after a verdict by the stage's clock, is never due by the real one (the stage's heavy scenario, edacc10b2: 2 of 20).
    const s = server({ REPLAY_BACKGROUND: '1' });
    s.advance(30 * 86_400_000 + Math.max(0, Date.now() - s.now));
    const p = await player(s, 'Akara');
    const runs = [await plainRun(s, p), await plainRun(s, p)];
    await s.deliver();
    expect(jobsOf(p).filter((j) => j.reason === 'background').map((j) => [j.run, j.state])).toEqual([[runs[0], 'done']]);
    s.advance(BACKGROUND_GAP_MS);
    for (const { object, storage } of s.accounts.objects.values()) {
      if (storage.alarm === null || storage.alarm > s.now) continue;
      storage.alarm = null;
      await fireAlarm(object as Parameters<typeof fireAlarm>[0], s.now);
    }
    expect(jobsOf(p).filter((j) => j.reason === 'background').map((j) => [j.run, j.state])).toEqual([[runs[0], 'done'], [runs[1], 'queued']]);
  });

  it("goes past an account's day share of later chain rounds behind every other job, and still counts the place once it's whole", async () => {
    const s = server({ REPLAY_PLACE: 'url,containers' });
    const p = await player(s, 'Hratli');
    await s.dial('hero-acts', 0);
    await s.dial('chain-runs', 10);
    const since: string[] = [];
    for (let i = 0; i < 10 + CHAIN_SHARE_A_DAY + 5; i++) since.push(await plainRun(s, p));
    const placed = await tierRun(s, p, 60);
    for (let i = 0; i < 12 && proofRow(s, placed) === 'checking'; i++) await s.deliver();
    const chain = jobsOf(p).filter((j) => j.reason === 'chain');
    expect(chain).toHaveLength(since.length);
    const own = jobsOf(p).find((j) => j.run === placed && j.reason === 'place')!;
    // The first round with the place, its share of later rounds below a flagged run, the rest behind every other job
    // (HOR-7769: no longer the background's, the box's spare room alone).
    expect(chain.slice(0, 10).every((j) => j.priority === holdPriority(REASONS.chain, own.priority))).toBe(true);
    expect(chain.slice(10, 10 + CHAIN_SHARE_A_DAY).every((j) => j.priority === CHAIN_LATER)).toBe(true);
    expect(chain.slice(10 + CHAIN_SHARE_A_DAY).every((j) => j.priority === CHAIN_PAST_SHARE)).toBe(true);
    expect(CHAIN_LATER).toBeLessThan(REASONS.flagged);
    expect(CHAIN_PAST_SHARE).toBeGreaterThan(REASONS.background);
    // Past its share, in the box's queue as any job (never as a spare one).
    const past = new Set(chain.slice(10 + CHAIN_SHARE_A_DAY).map((j) => j.run));
    expect(s.played.filter((x) => past.has(x.job.run)).every((x) => x.at === 'url' && !x.spare)).toBe(true);
    expect(proofRow(s, placed)).toBe('proven');
  });

  it("R3-limit: a fast climber's Terror clears under a minute, one every 55 s, never count against the start limit", async () => {
    const s = server();
    const p = await player(s, 'Climber');
    await s.dial('hero-acts', 0);
    for (let i = 0; i < SHORT_RUNS_AN_HOUR; i++) {
      await tierRun(s, p, 50);
      s.advance(5_000);
    }
    const sync = await syncOf(p);
    const answer = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier: TIER, data: 'abc123' });
    expect(answer).not.toMatchObject({ refused: 'too_many_runs' });
    expect(answer).toHaveProperty('run');
  });

  it('a start refused for short runs says how long till the oldest leaves the hour, in the words the game shows', async () => {
    const s = server();
    const p = await player(s, 'Gheed');
    const start = async () => {
      const loaded = await p.client.load('softcore');
      const ask = (version: number, hash: string) => s.call('POST', '/v1/run/softcore/start', { headers: { ...p.auth, 'x-d2s-build': 'dev' }, body: { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version, hash } });
      const first = await ask(loaded.body.version, await saveHash(loaded.body.save));
      if (first.status !== 409) return first;
      const now = (await first.clone().json()) as Save;
      return now.differs ? ask(now.version, now.hash) : first;
    };
    const began = s.now;
    for (let i = 0; i < SHORT_RUNS_AN_HOUR; i++) {
      expect((await start()).status).toBe(200);
      s.advance(30_000);
    }
    const refused = await start();
    expect(refused.status).toBe(429);
    const body = (await refused.json()) as Save;
    const wait = Math.ceil((began + 3_600_000 - s.now) / 1000);
    expect(body).toMatchObject({ error: 'too_many_runs', retryAfter: wait });
    expect(body.message).toBe(tooManyRuns(Math.ceil(wait / 60)));
    expect(body.message).toBe(tooManyRunsLine(Math.ceil(wait / 60)).text);
    expect(body.message).toMatch(/your hero/i);
    expect(body.message).not.toMatch(/\b(her|she)\b/i);
    // Once that oldest run leaves the hour, a start is taken.
    s.advance(wait * 1000);
    expect((await start()).status).toBe(200);
  });

  it('holds refusals the background finds as any: many accounts refused in an hour are held for review (massRefusals)', async () => {
    const s = server({ REPLAY_BACKGROUND: '1' });
    const accounts = [await player(s, 'Natalya'), await player(s, 'Jamella')];
    const runs: string[] = [];
    for (const p of accounts) {
      const run = await plainRun(s, p);
      s.parting.add(run);
      runs.push(run);
    }
    await s.deliver();
    expect(accounts.map((p, i) => jobsOf(p).find((j) => j.run === runs[i])?.reason)).toEqual(['background', 'background']);
    const holds = accounts.map((p, i) => (p.object().prepare('SELECT state FROM refusal_holds WHERE run = ?').get(runs[i]) as { state: string }).state);
    // The second account refused within the hour: the refusals alert's two accounts, so it's held, not hidden.
    expect(holds).toEqual(['punish', 'held']);
    expect(stateOf(s, accounts[1].id)).toBe('active');
  });
});

describe('HOR-8142: a background job the box has no room for waits parked in D1, played once there is room (HOR-8473)', () => {
  /**
   * One delivery of what's queued (never the loop `deliver` runs): the messages on the queue after it (a pull's, a
   * collect's), the runs parked in D1, and what R2 was asked for. Sent again every BACKGROUND_WAIT_S before HOR-8473.
   */
  async function once(s: ReturnType<typeof server>) {
    const reads: string[] = [];
    const runs = s.env.RUNS!;
    const get = runs.get.bind(runs);
    runs.get = (async (key: string, ...rest: unknown[]) => {
      reads.push(key);
      return (get as (...a: unknown[]) => unknown)(key, ...rest);
    }) as typeof runs.get;
    const { batch } = s.queue.take();
    await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
    runs.get = get;
    return { again: s.queue.sent.map((m) => [(m.body as { reason?: string }).reason, m.delaySeconds]), parked: s.parked().map(([run]) => run), reads: reads.filter((k) => k.startsWith('runs/')) };
  }

  /** A background job queued for an account's ended run, the box set by `box` before it's delivered. */
  async function backgroundJob(name: string, box: (s: ReturnType<typeof server>) => void) {
    const s = server({ REPLAY_BACKGROUND: '1', REPLAY_PLACE: 'url,containers' });
    const p = await player(s, name);
    const run = await plainRun(s, p);
    expect(s.queue.sent.map((m) => (m.body as { reason?: string }).reason)).toEqual(['background']);
    box(s);
    return { s, p, run };
  }

  it('the box busy: parked, its log never read, then played once a pull finds room', async () => {
    const { s, p, run } = await backgroundJob('Akara', (s) => (s.vps.busy = true));
    expect(await once(s)).toEqual({ again: [], parked: [run], reads: [] });
    expect(s.played).toEqual([]);
    expect(jobsOf(p).find((j) => j.run === run)).toMatchObject({ reason: 'background', state: 'queued' });
    // Room again: the five-minute cron's pull sends it, and its message builds it (its log read) and plays it spare.
    s.vps.busy = false;
    await s.pull();
    const played = await once(s);
    expect(played).toMatchObject({ again: [], parked: [] });
    expect(played.reads.length).toBeGreaterThan(0);
    expect(s.played.map((x) => [x.job.run, x.at, x.spare])).toEqual([[run, 'url', true]]);
    expect((await p.proof(run)).truth).toBe('proven');
  });

  it('the box down or full: parked, unread, never on Containers', async () => {
    for (const box of [(s: ReturnType<typeof server>) => (s.vps.down = true), (s: ReturnType<typeof server>) => (s.vps.full = true)]) {
      const { s, run } = await backgroundJob('Alkor', box);
      expect(await once(s)).toEqual({ again: [], parked: [run], reads: [] });
      expect(s.played).toEqual([]);
      expect((await s.admin('GET', '/replays')).body.containers?.held ?? 0).toBe(0);
    }
  });

  it('stopped on the box for a job that would wait: parked BACKGROUND_WAIT_S, and proven once pulled again', async () => {
    const { s, p, run } = await backgroundJob('Elzix', (s) => (s.vps.preempt = true));
    // Its first message parks it and the pull sends it: the box has room.
    expect(await once(s)).toEqual({ again: [['background', undefined]], parked: [], reads: [] });
    const stopped = await once(s);
    expect(stopped).toMatchObject({ again: [], parked: [run] });
    expect(s.parked()).toEqual([[run, BACKGROUND_WAIT_S * 1000]]);
    // Its stop is no verdict: the job waits, nothing judged.
    expect(jobsOf(p).find((j) => j.run === run)).toMatchObject({ reason: 'background', state: 'queued' });
    s.vps.preempt = false;
    s.advance(BACKGROUND_WAIT_S * 1000);
    await s.pull();
    expect((await once(s)).again).toEqual([]);
    expect((await p.proof(run)).truth).toBe('proven');
  });

  it('with no box to play it (Containers alone) it stays parked: no pull sends the background to Containers', async () => {
    const s = server({ REPLAY_BACKGROUND: '1', REPLAY_PLACE: 'containers' });
    const p = await player(s, 'Meshif');
    const run = await plainRun(s, p);
    expect(await once(s)).toEqual({ again: [], parked: [run], reads: [] });
    await s.pull();
    expect(s.queue.sent).toEqual([]);
    expect(s.played).toEqual([]);
  });
});

describe("the blue team: honest play of every sort places, nothing left being checked (HOR-7772, the owner's 12 Nov)", () => {
  /** Nothing of the account's being checked: no run of hers waiting, no row of hers on a board's checking list. */
  const settled = async (s: Server, p: Player) => {
    expect(p.object().prepare("SELECT id FROM runs WHERE proof = 'checking'").all()).toEqual([]);
    expect(s.db.prepare("SELECT id FROM board_runs WHERE account = ? AND proof = 'checking'").all(p.id)).toEqual([]);
  };
  const ranked = async (s: Server, cls = CLS, tier = TIER) => ((await (await s.call('GET', `/v1/lb/boards/tier-${tier}?class=${cls}`, { headers: { 'x-d2s-build': '' } })).json()) as Save).rows.map((r: Save) => r.id) as string[];
  /**
   * The queue delivered till it's empty and nothing is parked (HOR-8473: a job that waits is parked in D1, not on the
   * queue), an hour on between rounds (retries, parked jobs pulled, lost ones swept back).
   */
  const drain = async (s: Server) => {
    for (let i = 0; i < 30; i++) {
      await s.deliverTries();
      s.advance(STALE_MS + 1);
      await hourly(s.env, s.now);
      if (!s.queue.sent.length && !s.parked().length) break;
    }
  };

  it('one account, several classes sharing gold, ranks and the stash, each playing unranked runs, then one places', async () => {
    const s = server();
    const p = await player(s, 'Akara');
    await goldRun(s, p, 40, 'barbarian');
    await plainRun(s, p);
    await goldRun(s, p, 30, 'amazon');
    s.poor.clear();
    // The account's gold at Charsi's for ranks, and an item through the shared stash: camp actions, written straight in.
    edit(p, (save) => {
      save.gold -= 50;
      save.stashTabs = { ...save.stashTabs, shared: [item('stashedaaaaaaaaa')] };
    });
    await plainRun(s, p);
    const placed = await tierRun(s, p, 60);
    await drain(s);
    expect(proofRow(s, placed)).toBe('proven');
    expect(await ranked(s)).toEqual([placed]);
    await settled(s, p);
  });

  // A hundred and twenty runs played: near vitest's 5 s alone on a cloud VM, past it beside the full suite (HOR-8183).
  it("a long-time account: a hundred and twenty unranked runs over weeks, some past 30 days, the background part way through, then its first place", { timeout: 30_000 }, async () => {
    const s = server({ REPLAY_BACKGROUND: '1' });
    let p = await player(s, 'Elzix');
    await s.dial('hero-acts', 0);
    const runs: string[] = [];
    for (let i = 0; i < 120; i++) {
      // Back after a hundred days: signed in again.
      if (i === 30) p = await player(s, 'Elzix');
      runs.push(await plainRun(s, p));
      s.advance(4 * 3_600_000);
      // The background plays a few as she goes, then the box is busy for the rest.
      if (i < 10) await s.deliver();
      else s.vps.full = true;
      // The first thirty, then a hundred days away: those the background didn't reach are past their 30 days as she
      // comes back, and go (HOR-9552), settled for her chain: never a gap her place waits behind.
      if (i === 29) s.advance(100 * 86_400_000);
    }
    s.vps.full = false;
    const placed = await tierRun(s, p, 60);
    expect(p.object().prepare('SELECT COUNT(*) AS n FROM runs WHERE archived = 3').get()).toEqual({ n: 0 });
    const expired = (p.object().prepare('SELECT COUNT(*) AS n FROM runs WHERE archived = 4 AND proof IS NULL AND started < ?').get(s.now - 100 * 86_400_000) as { n: number }).n;
    expect(expired).toBeGreaterThan(0);
    await drain(s);
    expect(proofRow(s, placed)).toBe('proven');
    expect(await ranked(s)).toEqual([placed]);
    await settled(s, p);
    // Every other run proven, every log gone from R2 with it.
    expect(p.object().prepare("SELECT COUNT(*) AS n FROM runs WHERE proof = 'proven'").get()).toEqual({ n: 121 - expired });
    expect(p.object().prepare("SELECT COUNT(*) AS n FROM runs WHERE archived = 1").get()).toEqual({ n: 0 });
  });

  it('climbing several boards in a row on one hero, and two classes placing the same day', async () => {
    const s = server();
    const p = await player(s, 'Warriv');
    await s.dial('hero-acts', 0);
    const three = await tierRun(s, p, 60, 3);
    await plainRun(s, p);
    const four = await tierRun(s, p, 70, 4);
    const five = await tierRun(s, p, 80, 5);
    const barb = await tierRun(s, p, 90, 3, false, 'barbarian');
    await drain(s);
    expect([three, four, five, barb].map((r) => proofRow(s, r))).toEqual(['proven', 'proven', 'proven', 'proven']);
    expect(await ranked(s, CLS, 3)).toEqual([three]);
    expect(await ranked(s, CLS, 5)).toEqual([five]);
    expect(await ranked(s, 'barbarian', 3)).toEqual([barb]);
    await settled(s, p);
  });

  it("NEXT TIER three times past tier 8, each verdict as it comes: every clear on its own public board (the blue team's 13 Nov)", async () => {
    // A page's 1, 3, 6 then 9 (a fast clear opens two or three tiers on): the boardtime check read tiers 1-8 alone and
    // called the fourth "no row". Here each clear's replay plays as its run ends, the one before still settling.
    const s = server();
    const p = await player(s, 'Lysander');
    const clears: [number, string][] = [];
    for (const tier of [1, 3, 6, 9]) {
      clears.push([tier, await tierRun(s, p, 60, tier)]);
      await s.deliver();
    }
    await drain(s);
    for (const [tier, run] of clears) {
      expect(proofRow(s, run)).toBe('proven');
      expect(await ranked(s, CLS, tier)).toEqual([run]);
    }
    await settled(s, p);
  });

  it('two devices, a closed tab and SAVE AND EXIT inside the chain', async () => {
    const s = server();
    const p = await player(s, 'Gheed');
    const other = await player(s, 'Gheed');
    expect(other.id).toBe(p.id);
    await s.dial('hero-acts', 0);
    await plainRun(s, p);
    await plainRun(s, other);
    // A tab closed mid-run: its last batch goes as the run's end (`left`).
    const sync = await syncOf(p);
    const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now) as Run & { leave(): void };
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
    play(s, run, 31);
    await run.send();
    play(s, run, 10);
    run.leave();
    await vi.waitFor(() => expect(p.object().prepare('SELECT state FROM runs WHERE id = ?').get(ticket.run)).toEqual({ state: 'ended' }));
    // SAVE AND EXIT on the other device (a run quit), then the place.
    await plainRun(s, other);
    const placed = await tierRun(s, p, 60);
    await drain(s);
    expect(proofRow(s, placed)).toBe('proven');
    await settled(s, p);
  });

  it('the queue down as her chain is asked, then the replay box down, then back: her place counts once they are', async () => {
    const s = server();
    const p = await player(s, 'Ormus');
    await s.dial('hero-acts', 0);
    await plainRun(s, p);
    await plainRun(s, p);
    // The queue refuses as the place asks for its chain: the jobs wait unsent in the object.
    const send = s.queue.send;
    s.queue.send = async () => {
      throw new Error('queue down');
    };
    const placed = await tierRun(s, p, 60).catch(() => null);
    s.queue.send = send;
    // The box down: each try an outage's, waiting without spending a try.
    s.vps.down = true;
    s.advance(120_000);
    await s.fireAlarms();
    await s.deliverTries();
    s.vps.down = false;
    s.advance(3_600_000);
    await s.fireAlarms();
    await drain(s);
    const id = placed ?? (p.object().prepare("SELECT id FROM runs WHERE kind = 'terror'").get() as { id: string }).id;
    expect(proofRow(s, id)).toBe('proven');
    await settled(s, p);
  });
});

describe('flagged accounts (HOR-7468)', () => {
  it('hides an account flagged on flag-days days for a moderator, and lists it; a day of flags counts once', async () => {
    const s = server();
    const p = await player(s, 'Natalya');
    const honest = await player(s, 'Qual-Kehk');
    await s.dial('flag-days', 2);
    await plainRun(s, honest);
    await plainRun(s, honest);
    const first = await clockworkRun(s, p);
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'flagged', run: first })]);
    await clockworkRun(s, p);
    // Two flags in one day: one day.
    expect(stateOf(s, p.id)).toBe('active');
    s.advance(86_400_000);
    await clockworkRun(s, p);
    expect(stateOf(s, p.id)).toBe('hidden');
    expect(s.db.prepare("SELECT actor, action, reason FROM moderation WHERE action = 'hide-account'").all()).toEqual([
      { actor: 'replays', action: 'hide-account', reason: expect.stringMatching(/^for a moderator: flagged on 2 days \(flag-days 2\): regular inputs/) },
    ]);
    expect(s.db.prepare('SELECT * FROM ban_waves').all()).toEqual([]);
    const listed = (await s.admin('GET', '/flagged')).body.accounts;
    expect(listed).toEqual([expect.objectContaining({ account: p.id, state: 'hidden', flags: 3, errors: 0 })]);
    // The honest account: never flagged, never hidden.
    expect(stateOf(s, honest.id)).toBe('active');
    // A moderator gives it back; `days` reads the last few days alone. The count starts again: one day more hides nothing.
    await s.admin('POST', '/account/unhide', { account: p.id, reason: 'a person, looked at' });
    expect(stateOf(s, p.id)).toBe('active');
    expect((await s.admin('GET', '/flagged?days=0.5')).body.accounts).toEqual([expect.objectContaining({ flags: 1 })]);
    s.advance(86_400_000);
    await clockworkRun(s, p);
    expect(stateOf(s, p.id)).toBe('active');
    // At 0 the dial hides no one.
    await s.dial('flag-days', 0);
    s.advance(86_400_000);
    await clockworkRun(s, p);
    expect(stateOf(s, p.id)).toBe('active');
  });

  it('a flagged placing run still ranks once its replay proves it: a flag never holds it back', async () => {
    const s = server();
    const p = await player(s, 'Larzuk');
    await s.dial('hero-acts', 0);
    const run = await tierRun(s, p, 200, TIER, true);
    expect((await p.proof(run)).stats.flags).toContain('regular inputs');
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'place', run })]);
    await s.deliver();
    expect(proofRow(s, run)).toBe('proven');
  });
});

describe("replays' cost (HOR-7484)", () => {
  it("builds no job while Containers is the only place and its day is spent: it waits, its log unread", async () => {
    const s = server({ REPLAY_PLACE: 'containers', REPLAY_SAMPLE: 'all' });
    const p = await player(s, 'Elzix');
    await s.dial('container-seconds', 0);
    await plainRun(s, p);
    const built = vi.spyOn(Replays.prototype, 'job');
    await consume(s.queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(built).not.toHaveBeenCalled();
    expect(s.played).toEqual([]);
    expect(jobsOf(p)).toEqual([expect.objectContaining({ state: 'queued' })]);
    built.mockRestore();
  });

  it("judges a verdict Containers played though its seconds can't be counted (D1 failing): never played twice (HOR-7725)", async () => {
    const s = server({ REPLAY_PLACE: 'containers', REPLAY_SAMPLE: 'all' });
    const p = await player(s, 'Corvo');
    const run = await plainRun(s, p);
    const db = s.env.DB as unknown as { prepare: (sql: string) => unknown };
    const prepare = db.prepare;
    db.prepare = (sql: string) => {
      if (/INSERT INTO replay_days/.test(sql)) throw new Error('D1_ERROR: Network connection lost.');
      return prepare(sql);
    };
    await s.deliverTries();
    db.prepare = prepare;
    expect(s.played).toHaveLength(1);
    expect(p.object().prepare('SELECT proof FROM runs WHERE id = ?').get(run)).toEqual({ proof: 'proven' });
  });

  it("replays a refused hero's latest unproven runs whole, FULL_MOST at most", async () => {
    const s = server();
    const p = await player(s, 'Asheara');
    await s.dial('hero-acts', 0);
    const runs: string[] = [];
    for (let i = 0; i < FULL_MOST + 3; i++) runs.push(await plainRun(s, p));
    const forged = await climbRun(s, p);
    s.parting.add(forged);
    await s.deliver();
    const full = jobsOf(p).filter((j) => j.reason === 'full');
    expect(full).toHaveLength(FULL_MOST);
    // The latest ones: the first three are left.
    expect(full.some((j) => runs.slice(0, 3).includes(j.run))).toBe(false);
  });
});


describe("a hero's newest standing alone, the rows most seen first (HOR-7528, the owner's 9 Nov)", () => {
  it('a faster clear of hers on the same board drops the slower one still waiting, never played; a slower one is not queued', async () => {
    const s = server();
    const p = await player(s, 'Halbu');
    await s.dial('hero-acts', 0);
    // Today's rules, with the proven chain off (HOR-7772: on, the older run is in the newer's chain and played).
    await s.dial('chain-runs', 0);
    const slow = await tierRun(s, p, 90);
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'place', run: slow, state: 'queued' })]);
    expect(proofRow(s, slow)).toBe('checking');
    // Faster, on the same board: the slow one's job dropped; it's no longer being checked, never ranked.
    const fast = await tierRun(s, p, 60);
    expect(jobsOf(p).map((j) => [j.run, j.state])).toEqual([
      [slow, 'dropped'],
      [fast, 'queued'],
    ]);
    expect(proofRow(s, slow)).toBe('unchecked');
    // Slower than the one waiting: her best there is that one, so nothing replays it; the hourly sweep leaves it be.
    const slower = await tierRun(s, p, 75);
    expect(jobsOf(p).some((j) => j.run === slower)).toBe(false);
    expect(proofRow(s, slower)).toBe('unchecked');
    expect(await placingUnchecked(s.env, 10)).toEqual([]);
    // Another tier's board isn't hers on this one: queued as it places.
    const other = await tierRun(s, p, 100, TIER + 1);
    expect(jobsOf(p).find((j) => j.run === other)).toMatchObject({ reason: 'place', state: 'queued' });
    await s.deliver();
    // The same place on both: the deeper tier first.
    expect(s.played.map((x) => x.job.run)).toEqual([other, fast]);
    const board = (await (await s.call('GET', `/v1/lb/boards/tier-${TIER}?class=${CLS}`, { headers: { 'x-d2s-build': '' } })).json()) as Save;
    expect(board.rows.map((r: Save) => [r.id, r.time])).toEqual([[fast, 60]]);
    expect(board.checking).toEqual([]);
  });

  it("each board's top 10 first, then the rest of its top 100; a row's backlog goes just after it", async () => {
    const s = server();
    await fullBoard(s);
    const [a, b] = [await player(s, 'Ormus'), await player(s, 'Alkor')];
    await s.dial('hero-acts', 0);
    // Today's rules, with the proven chain off (HOR-7772: on, the older run is in the newer's chain and played).
    await s.dial('chain-runs', 0);
    // Alkor's run before her first placing one: its backlog.
    const before = await plainRun(s, b);
    // 60 s: the 51st. 14 s: ahead of 10 to 13, the 5th.
    const rest = await tierRun(s, a, 60);
    const top = await tierRun(s, b, 14);
    expect(jobsOf(a)).toEqual([expect.objectContaining({ run: rest, priority: placePriority(51, 'tier', TIER) })]);
    expect(jobsOf(b)).toEqual([
      expect.objectContaining({ run: top, priority: placePriority(5, 'tier', TIER) }),
      expect.objectContaining({ run: before, reason: 'backlog', priority: holdPriority(REASONS.backlog, placePriority(5, 'tier', TIER)) }),
    ]);
    await s.deliver();
    expect(s.played.map((x) => x.job.run)).toEqual([top, before, rest]);
    expect(proofRow(s, top)).toBe('proven');
  });
});

describe("HOR-7772 with HOR-7782's save version 19", () => {
  it('a Terror clear begun on a version 18 save the object trims to 19 is proven and places, its replay starting from the trimmed save', async () => {
    const s = server();
    const p = await player(s, 'Halbu');
    await p.client.load('softcore');
    // Her version 18 save: a cap worn with 10 tempers on its line, past version 19's cap of 6 for its 3 lines.
    const cap = { id: 'forge-cap', base: 'Cap', type: 'helm', rarity: 'rare', name: 'Grim Visor', level: 40, mods: [{ stat: 'strength', value: 10 }, { stat: 'life', value: 30 }, { stat: 'fireResist', value: 20 }], forge: { t: { m0: 10 } } };
    edit(p, (save) => {
      save.equippedByClass = { ...save.equippedByClass, [CLS]: { ...save.equippedByClass?.[CLS], head: cap } };
      save.version = 18;
    });
    // She opens the game: the load brings the save up to 19, the cap trimmed with its tempers owed back.
    const loaded = (await p.client.load('softcore')).body.save as Save;
    expect(loaded.version).toBeGreaterThanOrEqual(19);
    expect(loaded.equippedByClass[CLS].head).toMatchObject({ forge: { t: { m0: 6 } }, forgeOwed: expect.any(Number) });
    const run = await tierRun(s, p, 60);
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'place', run })]);
    await s.deliver();
    const job = s.played.find((x) => x.job.run === run)!.job;
    const start = JSON.parse(job.start) as Save;
    expect(start.version).toBeGreaterThanOrEqual(19);
    expect(start.equippedByClass[CLS].head.forge).toEqual({ t: { m0: 6 } });
    expect(proofRow(s, run)).toBe('proven');
    expect((await p.proof(run)).truth).toBe('proven');
  });
});

/** A Normal run of `seconds` of play (HOR-7769: an hour's run), a batch every 30 s, quit at the end. Its id. */
async function longRun(s: Server, p: Player, seconds: number) {
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  for (let left = seconds; left > 0; left -= 30) {
    play(s, run, Math.min(30, left));
    await run.send();
  }
  await run.finish('quit');
  return ticket.run as string;
}

describe('HOR-7769: a long replay and an error clear themselves, never left for a moderator', () => {
  it("gives a job its run's time to play: a 40-minute run past the old 600 s is proven", async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    // The box replays 100 ticks a second: the run's 72,000 ticks take 720 s.
    s.vps.rate = 100;
    const p = await player(s, 'Asheara');
    const run = await longRun(s, p, 40 * 60);
    await s.deliverTries();
    const job = s.played.find((x) => x.job.run === run)!.job;
    expect(job.timeout).toBe(replayTimeout(72_000));
    expect(job.timeout).toBeGreaterThan(720_000);
    expect(jobsOf(p).find((j) => j.run === run)).toMatchObject({ state: 'done' });
    expect((await p.proof(run)).truth).toBe('proven');
    // Played once: no error, no try spent, nothing for a moderator.
    expect(s.played.filter((x) => x.job.run === run)).toHaveLength(1);
    expect((await p.proof(run)).marks.errors).toBe(0);
  });

  it('takes the time from the ticks, never under 600 s; a job waited on never past what the queue consumer waits', () => {
    expect(replayTimeout(0)).toBe(REPLAY_TIMEOUT_LEAST_MS);
    expect(replayTimeout(30_000)).toBe(REPLAY_TIMEOUT_LEAST_MS);
    expect(replayTimeout(42_000)).toBe(700_000);
    // An hour's run, and a player's 17 acts (HOR-8168): their own time, played by collect.
    expect(replayTimeout(108_000)).toBe(1_800_000);
    expect(replayTimeout(172_563)).toBe(2_876_050);
    expect(replayTimeout(10_000_000)).toBe(REPLAY_LONG_MOST_MS);
    expect(longJob({ timeout: replayTimeout(46_800) })).toBe(false);
    expect(longJob({ timeout: replayTimeout(46_801) })).toBe(true);
    // The Worker waits the job's time and 90 s: under 15 minutes.
    expect(waitedTimeout(replayTimeout(172_563))).toBe(REPLAY_TIMEOUT_MOST_MS);
    expect(REPLAY_TIMEOUT_MOST_MS + 90_000).toBeLessThan(15 * 60_000);
  });

  it("proves a placing run whose replay errs on the box on Containers, with no moderator: the place counts", async () => {
    const s = server({ REPLAY_PLACE: 'url,containers' });
    await fullBoard(s);
    const p = await player(s, 'Hratli');
    const run = await tierRun(s, p, 30);
    s.boxFailing.add(run);
    await s.deliverTries();
    // Its tries on the box, then Containers.
    expect(s.played.filter((x) => x.job.run === run).map((x) => x.at)).toEqual([...Array(BOX_TRIES).fill('url'), 'containers']);
    expect(proofRow(s, run)).toBe('proven');
    expect((await p.proof(run)).marks.errors).toBe(0);
    expect(jobsOf(p).find((j) => j.run === run)).toMatchObject({ state: 'done' });
  });

  it("opens staging's smoke tier on a save from before, and the tier stays open through a migration after it", async () => {
    const s = server();
    const p = await player(s, 'Warriv');
    await p.client.load('softcore');
    edit(p, (save) => {
      save.version = 18;
    });
    // The smoke's tier on a version 18 save, then a Terror clear: the ticket isn't refused, and the clear places.
    const run = await tierRun(s, p, 30);
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'place', run })]);
    // The ladder is a record the game reads again: the smoke's tier on a current save, brought up from 18 after, stays open.
    await s.call('POST', '/v1/save/softcore/smoke-terror', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: TIER + 1 } });
    edit(p, (save) => {
      save.version = 18;
    });
    const again = (await p.client.load('softcore')).body.save as Save;
    expect(again.terror?.[CLS]).toMatchObject({ open: TIER + 1, waves: true });
  });

  it("R4-share: a day's later places ask no more chain jobs at a place's priority than its first did", async () => {
    const s = server();
    const p = await player(s, 'Padder');
    await s.dial('hero-acts', 0);
    await s.dial('chain-runs', 10);
    for (let i = 0; i < 55; i++) await plainRun(s, p);
    const withPlace = () => jobsOf(p).filter((j) => j.reason === 'chain' && j.priority >= REASONS.place).length;
    await tierRun(s, p, 60, 3);
    expect(withPlace()).toBe(10);
    // Ten of them played, as the red team's: the rest wait.
    await consume(s.queue.take(11).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    s.queue.sent.splice(0);
    const first = withPlace();
    // Two more places the same day: their first rounds take the share as any later round, none lifted to a place's.
    await tierRun(s, p, 60, 4);
    await tierRun(s, p, 60, 5);
    expect(withPlace()).toBeLessThanOrEqual(first);
    expect(jobsOf(p).filter((j) => j.reason === 'chain' && j.state === 'queued' && j.priority > CHAIN_LATER && j.priority < REASONS.place)).toEqual([]);
  });

  it("proves an honest heavy player's long chain under a box that is never idle, on Containers' low share within the day", async () => {
    const s = server({ REPLAY_PLACE: 'url,containers' });
    const p = await player(s, 'Larzuk');
    await s.dial('hero-acts', 0);
    await s.dial('chain-runs', 10);
    // A minute apart, past the start limit's short runs an hour.
    for (let i = 0; i < 10 + CHAIN_SHARE_A_DAY + 15; i++) {
      await plainRun(s, p);
      s.advance(60_000);
    }
    // The box full all day: never a slot idle, never a place to wait.
    s.vps.full = true;
    const placed = await tierRun(s, p, 60);
    for (let i = 0; i < 40 && proofRow(s, placed) === 'checking'; i++) {
      await s.deliver();
      s.advance(STALE_MS + 1);
      await hourly(s.env, s.now);
    }
    expect(proofRow(s, placed)).toBe('proven');
    // The chain's rest past the share played on Containers, the box having no room.
    const past = new Set(jobsOf(p).filter((j) => j.reason === 'chain' && j.priority === CHAIN_PAST_SHARE).map((j) => j.run));
    expect(past.size).toBe(15);
    expect(s.played.filter((x) => past.has(x.job.run)).every((x) => x.at === 'containers')).toBe(true);
  });

  it("keeps a job on the box once Containers' day is spent, held for a moderator only after every try", async () => {
    const s = server({ REPLAY_PLACE: 'url,containers' });
    await fullBoard(s);
    await s.dial('container-seconds', 0);
    const p = await player(s, 'Elzix');
    const run = await tierRun(s, p, 30);
    s.boxFailing.add(run);
    await s.deliverTries();
    expect(s.played.filter((x) => x.job.run === run).map((x) => x.at)).toEqual(Array(REPLAY_TRIES).fill('url'));
    expect(jobsOf(p).find((j) => j.run === run)).toMatchObject({ state: 'error' });
    expect(proofRow(s, run)).toBe('checking');
    expect((await p.proof(run)).marks.errors).toBe(1);
  });
});

// 22 Nov, live: every job below a place asked D1 whether placing work waits each time it stepped aside, half a minute
// apart; with 26,000 jobs waiting it was D1's heaviest query (1.9 million a day, 3.1 billion rows), and D1 refused 3% of
// the players' run calls as overloaded. An isolate keeps the answer WAITS_FRESH_MS, forgetting it where it changed it.
describe('whether placing work waits, read from D1 at most once in a few seconds', () => {
  it('asked again and again, one read; a read again once it has aged, and at once after a place is sent', async () => {
    const s = server();
    const db = s.env.DB as unknown as { prepare(sql: string): unknown };
    const prepare = db.prepare.bind(db);
    let reads = 0;
    db.prepare = (sql: string) => {
      if (sql.includes('FROM replay_waiting WHERE priority >=')) reads++;
      return prepare(sql);
    };
    for (let i = 0; i < 50; i++) expect(await placingWaits(s.env, s.now)).toBe(false);
    expect(reads).toBe(1);
    s.advance(WAITS_FRESH_MS);
    expect(await placingWaits(s.env, s.now)).toBe(false);
    expect(reads).toBe(2);
    const place = { v: 1, job: 'aPlacer:softcore:rPlace:1', account: 'aPlacer', created: 0, mode: 'softcore', priority: REASONS.place } as unknown as ReplayMessage;
    await noteSent(s.env, place, s.now);
    expect(await placingWaits(s.env, s.now)).toBe(true);
    expect(reads).toBe(3);
  });
});

// 22 Nov, live: a locked Hardcore hero's tail sent at 12:17 UTC sat unread behind 30,000 queued messages; every place
// stepped aside for it, and the box and the PC stood empty till 12:31. A tail holds the places back a minute at most.
describe("a tail's message holds the places back a minute, not the queue's whole length", () => {
  it('a fresh tail is waited for; one unread past TAIL_FRESH_MS no longer stops the places, and sent again it is waited for again', async () => {
    const s = server();
    expect(await tailWaits(s.env, s.now)).toBe(false);
    const tail = { v: 1, job: 'aLocked:hardcore:rTail:3:tail', account: 'aLocked', created: 0, mode: 'hardcore', priority: REASONS.tail } as unknown as ReplayMessage;
    await noteSent(s.env, tail, s.now);
    expect(await tailWaits(s.env, s.now)).toBe(true);
    s.advance(TAIL_FRESH_MS + WAITS_FRESH_MS);
    expect(await tailWaits(s.env, s.now)).toBe(false);
    // A place sent at that moment still makes the jobs below it step aside: the places' own window is unchanged.
    await noteSent(s.env, { ...tail, job: 'aPlacer:hardcore:rPlace:1', account: 'aPlacer', priority: REASONS.place } as unknown as ReplayMessage, s.now);
    expect(await placingWaits(s.env, s.now)).toBe(true);
    await noteSent(s.env, { ...tail, sent: s.now } as unknown as ReplayMessage, s.now);
    expect(await tailWaits(s.env, s.now)).toBe(true);
  });
});

describe("HOR-7856: a moderator's bulk ask never starves players' fresh clears", () => {
  /**
   * The queue as Cloudflare runs it for staging: one message a batch, first come first served, `lanes` consumers at once
   * (wrangler.toml's max_concurrency). Each message takes 60 s of the clock where it played a replay, a twentieth of one
   * where it didn't (stepped aside, dropped). Messages sent again go to the back. Answers the clock when `until` held.
   */
  async function fifo(s: Server, lanes: number, until: () => boolean, most = 20_000): Promise<number> {
    const free = Array<number>(lanes).fill(0);
    for (let n = 0; n < most && s.queue.sent.length; n++) {
      const lane = free.indexOf(Math.min(...free));
      const before = s.played.length;
      const { batch, retried } = s.queue.take(1);
      await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
      for (const m of retried) s.queue.sent.push({ body: m.body });
      free[lane] += s.played.length > before ? 60 : 0.05;
      if (until()) return free[lane];
    }
    return Infinity;
  }
  const lanes = () => Number(/\[\[env\.staging\.queues\.consumers\]\][^[]*max_concurrency = (\d+)/.exec(readFileSync(fileURLToPath(new URL('../wrangler.toml', import.meta.url).href), 'utf8'))?.[1]);

  it("staging's consumers at least the replay box's four playing slots (13 Nov: 2, the box half idle)", () => {
    expect(lanes()).toBeGreaterThanOrEqual(4);
  });

  it('a thousand low jobs queued first: a fresh place behind them is judged within minutes, and they play after it', async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    await s.dial('hero-acts', 0);
    // A hundred accounts' old runs (an account's short runs an hour are limited), each a low job.
    for (let a = 0; a < 100; a++) {
      const old = await player(s, `Old${String.fromCharCode(97 + (a % 26))}${String.fromCharCode(97 + Math.floor(a / 26))}`);
      for (let i = 0; i < 10; i++) await plainRun(s, old);
    }
    const low = s.queue.sent.map((m) => m.body as { job: string; priority: number });
    expect(low.length).toBeGreaterThanOrEqual(1000);
    expect(low.every((m) => m.priority < REASONS.place)).toBe(true);
    const lowRuns = new Set(low.map((m) => m.job.split(':')[2]));
    const fresh = await player(s, 'Fresh');
    const placed = await tierRun(s, fresh, 60);
    const at = await fifo(s, lanes(), () => proofRow(s, placed) === 'proven');
    // Judged within three minutes of the clock, not after a thousand minutes of old replays.
    expect(at).toBeLessThan(180);
    // And every old job still plays, after it.
    await fifo(s, lanes(), () => false);
    const played = new Set(s.played.map((x) => x.job.run));
    expect([...lowRuns].filter((run) => !played.has(run))).toEqual([]);
  }, 300_000);

  it("a job whose run was settled since it was asked is dropped before any replay (13 Nov: a failing minute each)", async () => {
    const s = server();
    const p = await player(s, 'Elzix');
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    const old = await plainRun(s, p);
    s.failing.add(old);
    const placed = await tierRun(s, p, 60);
    await s.deliverTries();
    expect(jobsOf(p).find((j) => j.run === old)).toMatchObject({ state: 'error' });
    // Asked again in bulk, then settled before its message comes: never played again.
    expect((await s.admin('POST', '/replay-again', { account: p.id, reason: 'older builds' })).status).toBe(200);
    expect((await s.admin('POST', '/run/settle', { run: old, account: p.id, mode: 'softcore', reason: 'looked at' })).status).toBe(200);
    const played = s.played.filter((x) => x.job.run === old).length;
    await s.deliver();
    expect(s.played.filter((x) => x.job.run === old)).toHaveLength(played);
    expect(jobsOf(p).find((j) => j.run === old)).toMatchObject({ state: 'dropped' });
    expect(proofRow(s, placed)).toBe('proven');
  });

  it("a moderator's replay-again asks below every place, whatever the job's own priority was", async () => {
    const s = server();
    const p = await player(s, 'Gheed');
    await s.dial('hero-acts', 0);
    const placed = await tierRun(s, p, 60);
    s.failing.add(placed);
    await s.deliverTries();
    expect(jobsOf(p).find((j) => j.run === placed)).toMatchObject({ state: 'error' });
    s.failing.delete(placed);
    await s.admin('POST', '/replay-again', { account: p.id, reason: 'fixed' });
    expect((s.queue.sent.at(-1)?.body as { priority: number }).priority).toBeLessThan(REASONS.place);
    await s.deliver();
    expect(proofRow(s, placed)).toBe('proven');
  });
});

describe("HOR-7983: a chain's jobs move while players keep placing", () => {
  /** The box holding each replay of `runs` till `release`: a place playing on it as the rest come. */
  function holding() {
    const inner = globalThis.fetch;
    const waiting: (() => void)[] = [];
    const runs = new Set<string>();
    vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
      if (String(url).startsWith('https://replay.test') && init.method === 'POST' && runs.has((JSON.parse(String(init.body)) as ReplayJob).run)) await new Promise<void>((go) => waiting.push(go));
      return inner(url as string, init);
    });
    return { runs, holds: () => waiting.length, release: () => waiting.splice(0).forEach((go) => go()) };
  }
  /** The first message waiting at a place's priority or above (`placing`), or below it, taken as a consumer takes it. */
  const takeOne = (s: Server, placing: boolean) => {
    const i = s.queue.sent.findIndex((m) => (m.body as { priority: number }).priority >= REASONS.place === placing);
    expect(i).toBeGreaterThanOrEqual(0);
    s.queue.sent.unshift(...s.queue.sent.splice(i, 1));
    return s.queue.take(1).batch as unknown as MessageBatch<never>;
  };

  /**
   * `count` runs of one account below a place's priority, parked in D1 (HOR-8473): each first message parks its job,
   * the box busy so no pull sends it yet. Then the box free. Their ids, oldest first.
   */
  const parkedLow = async (s: Server, count: number) => {
    const parked = await player(s, 'Parked');
    const low: string[] = [];
    for (let i = 0; i < count; i++) low.push(await plainRun(s, parked));
    expect(s.queue.sent.every((m) => (m.body as { priority: number }).priority < REASONS.place)).toBe(true);
    s.vps.busy = true;
    await s.deliver();
    s.vps.busy = false;
    expect(s.parked().map(([run]) => run)).toEqual(low);
    return low;
  };

  it("steady placing: a job below a place plays beside the place playing, never parked again and again (15 Nov: a player's chain)", async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    const hold = holding();
    const low = await parkedLow(s, 6);
    // Another player places as each of the account's jobs comes: her place is playing on the box as it's taken.
    for (let i = 0; i < low.length; i++) {
      const placer = await player(s, `Placer${String.fromCharCode(97 + i)}`);
      const placed = await tierRun(s, placer, 60);
      hold.runs.add(placed);
      const playing = consume(takeOne(s, true), s.env, () => s.now);
      for (let n = 0; n < 1000 && !hold.holds(); n++) await new Promise((go) => setTimeout(go, 0));
      expect(hold.holds()).toBe(1);
      // A slot idle beside it: the pull sends the account's next, which plays.
      await s.pull();
      await consume(takeOne(s, false), s.env, () => s.now);
      hold.release();
      await playing;
      expect(proofRow(s, placed)).toBe('proven');
    }
    // Every one of the account's jobs played in its turn, oldest first: none stepped aside for a place already playing.
    expect(s.played.filter((x) => low.includes(x.job.run)).map((x) => x.job.run)).toEqual(low);
    expect(s.parked()).toEqual([]);
  });

  it("a place sent as the jobs below it were pulled: they step aside half a minute, parked, and play behind it (HOR-7982)", async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    const low = await parkedLow(s, 6);
    // Another player's place sent, not yet taken; the pull sends as many below it as the box has spare room for (2).
    const placed = await tierRun(s, await player(s, 'Placer'), 60);
    await s.pull();
    const pulled = s.queue.sent.filter((m) => (m.body as { priority: number }).priority < REASONS.place);
    expect(pulled.map((m) => (m.body as { job: string }).job.split(':')[2])).toEqual(low.slice(0, 2));
    // Met before the place, each steps aside: parked half a minute in D1, nothing sent again on the queue.
    for (let i = 0; i < pulled.length; i++) await consume(takeOne(s, false), s.env, () => s.now);
    expect(s.played).toEqual([]);
    expect(s.queue.sent.filter((m) => (m.body as { priority: number }).priority < REASONS.place)).toEqual([]);
    expect(s.parked().filter(([run]) => low.slice(0, 2).includes(run as string))).toEqual(low.slice(0, 2).map((run) => [run, YIELD_SECONDS * 1000]));
    expect(YIELD_SECONDS).toBeLessThanOrEqual(30);
    // A second on, the place is taken and plays; the six play behind it once their half minute is out.
    s.advance(1000);
    await consume(takeOne(s, true), s.env, () => s.now);
    expect(proofRow(s, placed)).toBe('proven');
    s.advance(YIELD_SECONDS * 1000);
    await s.deliver();
    expect(s.played[0].job.run).toBe(placed);
    expect(new Set(s.played.slice(1).map((x) => x.job.run))).toEqual(new Set(low));
    expect(s.parked()).toEqual([]);
  });

  it('a place still waiting goes first: one sent and not yet taken, or one parked for the box', async () => {
    const s = server({ REPLAY_SAMPLE: 'all', REPLAY_PLACE: 'url,containers', REPLAY_CONTAINER_SECONDS_A_DAY: '0' });
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    const parked = await player(s, 'Parked');
    const low = await plainRun(s, parked);
    const placed = await tierRun(s, await player(s, 'Placer'), 60);
    // Its first message parks the job below, and the pull sends it: met while the place is sent and not yet taken, it
    // steps aside, parked half a minute.
    await consume(takeOne(s, false), s.env, () => s.now);
    await consume(takeOne(s, false), s.env, () => s.now);
    expect(s.played).toEqual([]);
    expect(s.parked()).toEqual([[low, YIELD_SECONDS * 1000]]);
    // Taken, the box full and Containers' day spent: parked a minute for the box, nothing on the queue.
    s.vps.full = true;
    await consume(takeOne(s, true), s.env, () => s.now);
    expect(s.parked()).toEqual([
      [placed, waitSeconds(REASONS.place)! * 1000],
      [low, YIELD_SECONDS * 1000],
    ]);
    expect(s.queue.sent).toEqual([]);
    // Both ready, the box still full: no pull sends either.
    s.advance(60_000);
    await s.pull();
    expect(s.queue.sent).toEqual([]);
    // The box free: a pull sends both, and the place plays first, then the job below.
    s.vps.full = false;
    await s.deliver();
    expect(proofRow(s, placed)).toBe('proven');
    expect(s.played.map((x) => x.job.run)).toEqual([placed, low]);
  });
});

/**
 * A Normal run of `acts` acts of `minutes` each (HOR-8168: a player's 17-act run of 172,563 ticks, about 96 minutes), a
 * batch every 30 s, quit at the end. Its id.
 */
async function longActs(s: Server, p: Player, acts: number, minutes: number) {
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  for (let n = 0; n < acts; n++) {
    if (n > 0) {
      run.actTail([{ game: 'portal', args: [] }]);
      await run.nextAct();
    }
    run.actHeader({ act: n, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
    for (let left = minutes * 60; left > 0; left -= 30) {
      play(s, run, Math.min(30, left));
      await run.send();
    }
  }
  await run.finish('quit');
  return ticket.run as string;
}

/** A run's acts proven and refused, as its object keeps them (act_proofs). */
const actProofs = (p: Player, run: string) => p.object().prepare('SELECT act, state FROM act_proofs WHERE run = ? ORDER BY act').all(run) as { act: number; state: string }[];
const triesOf = (p: Player, run: string) => (p.object().prepare('SELECT tries FROM replay_jobs WHERE run = ?').get(run) as { tries: number }).tries;

describe('HOR-8168: a run past what the Worker can wait on is proven by collect on the box', () => {
  /** The box's pace HOR-7769 measured an hour's run at: 139 ticks a second. */
  const BOX_TPS = 139;

  it("proves a player's run: 96 minutes of play in 4 acts (172,800 ticks) the box replays at 139 a second, 1,243 s against the 780 the Worker can wait", async () => {
    const s = server({ REPLAY_SAMPLE: 'all', REPLAY_PLACE: 'url,containers' });
    s.vps.rate = BOX_TPS;
    const p = await player(s, 'LongRun');
    const run = await longActs(s, p, 4, 24);
    await s.deliverTimed();
    const job = s.played.find((x) => x.job.run === run)!.job;
    const ticks = job.batches.reduce((n, b) => n + b.count, 0);
    expect(ticks).toBe(172_800);
    expect(job.timeout).toBe(replayTimeout(ticks));
    expect(ticks / BOX_TPS).toBeGreaterThan(REPLAY_TIMEOUT_MOST_MS / 1000);
    expect((await p.proof(run)).truth).toBe('proven');
    expect(actProofs(p, run)).toEqual([1, 2, 3, 4].map((act) => ({ act, state: 'proven' })));
    // Played once, on the box (never Containers, which can't wait as long), its verdict asked for every minute it played.
    expect(s.played.filter((x) => x.job.run === run).map((x) => x.at)).toEqual(['url']);
    expect(s.vps.asks).toBeGreaterThanOrEqual(Math.floor(ticks / BOX_TPS / COLLECT_EVERY_S));
    expect(triesOf(p, run)).toBe(0);
    expect((await p.proof(run)).marks.errors).toBe(0);
    expect(s.queue.sent).toEqual([]);
  });

  it('a box from before collect plays it as ever, within what the Worker can wait on: the same run errs there (the failure before)', async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    s.vps.rate = BOX_TPS;
    s.vps.async = false;
    const p = await player(s, 'LongRun');
    const run = await longActs(s, p, 4, 24);
    // Its first message parks it and a pull sends it (HOR-8473): three tries in four deliveries.
    await s.deliverTimed(4);
    const job = s.played.find((x) => x.job.run === run)!.job;
    expect(job.timeout).toBe(REPLAY_TIMEOUT_MOST_MS);
    expect(triesOf(p, run)).toBe(3);
    expect(JSON.parse((p.object().prepare('SELECT verdict FROM replay_jobs WHERE run = ?').get(run) as { verdict: string }).verdict)).toMatchObject({ error: 'the replay took too long, or its process died' });
    expect((await p.proof(run)).truth).not.toBe('proven');
  });

  it("a cheat in its middle act is still refused, and the refusal names the act", async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    s.vps.rate = BOX_TPS;
    const p = await player(s, 'Cheater');
    const run = await longActs(s, p, 4, 24);
    s.parting.add(run);
    s.partAt.set(run, 2);
    await s.deliverTimed();
    expect((await p.proof(run)).truth).toBe('refused');
    expect(actProofs(p, run)).toEqual([{ act: 2, state: 'refused' }]);
    expect(s.played.filter((x) => x.job.run === run)).toHaveLength(1);
  });

  it('the box restarted while it played (its jobs forgotten): asked again, no try spent, proven', async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    s.vps.rate = BOX_TPS;
    const p = await player(s, 'Restart');
    const run = await longActs(s, p, 4, 24);
    // Taken, then the box restarts a few minutes in.
    await s.deliverTimed(4);
    expect(s.played.filter((x) => x.job.run === run)).toHaveLength(1);
    s.vps.restart();
    await s.deliverTimed();
    expect(s.played.filter((x) => x.job.run === run)).toHaveLength(2);
    expect((await p.proof(run)).truth).toBe('proven');
    expect(triesOf(p, run)).toBe(0);
    expect((await p.proof(run)).marks.errors).toBe(0);
  });

  it('the box unanswered past COLLECT_LOST_MS: an outage, asked again with no try spent, proven once it answers', async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    s.vps.rate = BOX_TPS;
    const p = await player(s, 'Outage');
    const run = await longActs(s, p, 4, 24);
    await s.deliverTimed(2);
    s.vps.down = true;
    // Asked every minute through the outage, never judged before COLLECT_LOST_MS.
    await s.deliverTimed(Math.floor(COLLECT_LOST_MS / 1000 / COLLECT_EVERY_S) - 2);
    expect((p.object().prepare('SELECT verdict FROM replay_jobs WHERE run = ?').get(run) as { verdict: string | null }).verdict).toBeNull();
    await s.deliverTimed(3);
    expect(JSON.parse((p.object().prepare('SELECT verdict FROM replay_jobs WHERE run = ?').get(run) as { verdict: string }).verdict)).toMatchObject({ infra: true });
    s.vps.down = false;
    s.vps.restart();
    await s.deliverTimed();
    expect((await p.proof(run)).truth).toBe('proven');
    expect(triesOf(p, run)).toBe(0);
  });

  it("an error collected is played anew on its retry, never its old verdict asked for again", async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    s.vps.rate = BOX_TPS;
    const p = await player(s, 'Retry');
    const run = await longActs(s, p, 4, 24);
    s.boxFailing.add(run);
    // Taken, played (1,243 s), its error collected: one try spent, its retry a minute on.
    for (let i = 0; i < 60 && triesOf(p, run) === 0; i++) await s.deliverTimed(1);
    expect(triesOf(p, run)).toBe(1);
    s.boxFailing.delete(run);
    await s.deliverTimed();
    expect(s.played.filter((x) => x.job.run === run)).toHaveLength(2);
    expect((await p.proof(run)).truth).toBe('proven');
  });

  it("a placing long run's collect never has the jobs below a place step aside while it plays", async () => {
    const s = server();
    s.vps.rate = BOX_TPS;
    const p = await player(s, 'Placer');
    const run = await tierRun(s, p, 100 * 60);
    await s.deliverTimed(3);
    expect(s.played.filter((x) => x.job.run === run)).toHaveLength(1);
    expect(s.queue.sent.map((m) => (m.body as { collect?: unknown }).collect)).toEqual([expect.objectContaining({ served: expect.any(String) })]);
    expect(await placingWaits(s.env, s.now)).toBe(false);
    await s.deliverTimed();
    expect(proofRow(s, run)).toBe('proven');
  });
});

describe("HOR-8330: a replay whose process dies twice is held for a moderator, never played again and again", () => {
  const BOX_TPS = 139;

  it("a player's act-17 run: its process out of memory on each try, held as an error after the second, flagged; asked again by replay-again, proven", async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    s.vps.rate = BOX_TPS;
    const p = await player(s, 'Gheed');
    const run = await longActs(s, p, 4, 24);
    s.crashing.add(run);
    await s.deliverTimed();
    // Played twice on the box (each try its slot for the play's length), then left as `error`: no third try.
    expect(s.played.filter((x) => x.job.run === run)).toHaveLength(2);
    expect(jobsOf(p).filter((j) => j.run === run)).toEqual([expect.objectContaining({ state: 'error' })]);
    expect(triesOf(p, run)).toBe(2);
    expect(s.queue.sent).toEqual([]);
    // Never held against her: flagged for a moderator, the run being checked.
    expect(await p.proof(run)).toMatchObject({ truth: 'checking', hidden: false, marks: { errors: 1, refused: 0 } });
    // The box's heap raised, a moderator asks again: played, proven.
    s.crashing.delete(run);
    expect((await s.admin('POST', '/replay-again', { account: p.id, reason: 'the box holds it now' })).body).toEqual({ account: p.id, jobs: { softcore: 1, hardcore: 0 } });
    await s.deliverTimed();
    expect((await p.proof(run)).truth).toBe('proven');
  });

  it('a process that dies once and then plays: proven on its next try', async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    s.vps.rate = BOX_TPS;
    const p = await player(s, 'Once');
    const run = await longActs(s, p, 4, 24);
    s.crashing.add(run);
    for (let i = 0; i < 60 && triesOf(p, run) === 0; i++) await s.deliverTimed(1);
    expect(triesOf(p, run)).toBe(1);
    s.crashing.delete(run);
    await s.deliverTimed();
    expect((await p.proof(run)).truth).toBe('proven');
  });

  it('a process dead after another error is its first death: the tries go on', async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    s.vps.rate = BOX_TPS;
    const p = await player(s, 'Mixed');
    const run = await longActs(s, p, 4, 24);
    s.boxFailing.add(run);
    for (let i = 0; i < 60 && triesOf(p, run) === 0; i++) await s.deliverTimed(1);
    s.boxFailing.delete(run);
    s.crashing.add(run);
    for (let i = 0; i < 60 && triesOf(p, run) === 1; i++) await s.deliverTimed(1);
    expect(triesOf(p, run)).toBe(2);
    expect(jobsOf(p).filter((j) => j.run === run)).toEqual([expect.objectContaining({ state: 'queued' })]);
    s.crashing.delete(run);
    await s.deliverTimed();
    expect((await p.proof(run)).truth).toBe('proven');
  });

  it('a non-long job too: its process dead twice, held after the second', async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    const p = await player(s, 'Short');
    const run = await tierRun(s, p, 60);
    s.crashing.add(run);
    await s.deliverTries();
    expect(jobsOf(p).filter((j) => j.run === run)).toEqual([expect.objectContaining({ state: 'error' })]);
    expect(triesOf(p, run)).toBe(2);
  });
});

/**
 * The owner's PC (HOR-8299) on `s`, at https://pc.test with its own key: on (`up`) it answers as a service whose every
 * job comes by collect, played in `seconds` from when it took it, its verdict agreeing as the box's does; off, its
 * tunnel's error (Cloudflare's 530). `full` makes it say so; `queue`, the jobs it lets wait past its slots
 * (REPLAY_QUEUE), its /health says where set. A request that isn't by collect is a test failure: no request through the
 * tunnel may wait on a replay.
 */
function pcOf(s: Server) {
  const pc = { up: true, full: false, seconds: 30, queue: undefined as number | undefined, taken: new Map<string, { job: ReplayJob; at: number }>(), played: [] as string[], asks: 0 };
  const before = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://pc.test')) return before(url as string, init);
    const headers = new Headers(init.headers);
    expect(headers.get('authorization')).toBe('Bearer pc-key');
    if (!pc.up) return new Response('error code: 1033', { status: 530 });
    const path = new URL(u).pathname;
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: [], full: pc.full, running: 0, waiting: 0, workers: 2, spareJobs: true, asyncJobs: true, asyncOverflow: true, ...(pc.queue !== undefined && { queue: pc.queue }) });
    if (init.method === 'PUT') return Response.json({ ok: true });
    if (path.startsWith('/replay/')) {
      pc.asks++;
      const held = pc.taken.get(decodeURIComponent(path.slice('/replay/'.length)));
      if (!held) return Response.json({ error: 'unknown' }, { status: 404 });
      if (s.now < held.at + pc.seconds * 1000) return Response.json({ state: 'playing' }, { status: 202 });
      return Response.json({ v: 1, id: held.job.id, parted: null, agreed: held.job.acts.map((a) => a.n), died: null, items: s.made, gold: 1e9, xp: 1e9, ticks: 0, seconds: pc.seconds, bootSeconds: 1, maxRssMB: 600 });
    }
    expect(headers.get('x-d2s-async')).toBe('1');
    expect(headers.get('x-d2s-overflow')).toBe('1');
    if (pc.full) return Response.json({ error: 'full' }, { status: 503 });
    const job = JSON.parse(String(init.body)) as ReplayJob;
    if (!pc.taken.has(job.id)) {
      pc.taken.set(job.id, { job, at: s.now });
      pc.played.push(job.run);
    }
    return Response.json({ taken: job.id, state: 'waiting' }, { status: 202 });
  });
  return pc;
}

describe("HOR-8299: the owner's PC takes replays while it's on, after the box", () => {
  const verdictOf = (p: Player, run: string) => JSON.parse((p.object().prepare('SELECT verdict FROM replay_jobs WHERE run = ?').get(run) as { verdict: string }).verdict) as ReplayVerdict;
  const withPc = () => server({ REPLAY_PLACE: 'url,pc', REPLAY_URL_PC: 'https://pc.test', REPLAY_KEY_PC: 'pc-key' });

  it('the box full: a placing clear is proven on the PC by collect, played once, the box never playing it', async () => {
    const s = withPc();
    const pc = pcOf(s);
    s.vps.full = true;
    const p = await player(s, 'Pcplay');
    const run = await tierRun(s, p, 60);
    await s.deliverTimed();
    expect(proofRow(s, run)).toBe('proven');
    expect(pc.played).toEqual([run]);
    expect(s.played.filter((x) => x.job.run === run)).toEqual([]);
    expect(verdictOf(p, run)).toMatchObject({ place: 'pc', passed: ['url full'] });
    expect(pc.asks).toBeGreaterThanOrEqual(1);
    expect(triesOf(p, run)).toBe(0);
  });

  it('the PC off: the box takes the job as it would alone, no error and no try spent', async () => {
    const s = withPc();
    const pc = pcOf(s);
    pc.up = false;
    s.vps.full = true;
    const p = await player(s, 'Pcoff');
    const run = await tierRun(s, p, 60);
    await s.deliverTimed();
    expect(proofRow(s, run)).toBe('proven');
    expect(s.played.filter((x) => x.job.run === run).map((x) => x.at)).toEqual(['url']);
    expect(verdictOf(p, run)).toMatchObject({ place: 'url', passed: ['url full', 'pc down'] });
    expect(verdictOf(p, run).error).toBeUndefined();
    expect(triesOf(p, run)).toBe(0);
    expect((await p.proof(run)).marks.errors).toBe(0);
  });

  it('the PC turned off mid-job: an outage after PC_COLLECT_LOST_MS, tried again on the box, one verdict judged, no try spent', async () => {
    const s = withPc();
    const pc = pcOf(s);
    pc.seconds = 3600;
    s.vps.full = true;
    const p = await player(s, 'Pclost');
    const run = await tierRun(s, p, 60);
    // Taken by the PC, then it's turned off a minute in.
    await s.deliverTimed(2);
    expect(pc.played).toEqual([run]);
    pc.up = false;
    // Asked every minute while it's off, never judged before PC_COLLECT_LOST_MS.
    await s.deliverTimed(Math.floor(PC_COLLECT_LOST_MS / 1000 / COLLECT_EVERY_S) - 2);
    expect((p.object().prepare('SELECT verdict FROM replay_jobs WHERE run = ?').get(run) as { verdict: string | null }).verdict).toBeNull();
    await s.deliverTimed();
    expect(proofRow(s, run)).toBe('proven');
    // Played again on the box (the PC still off, the box asked as the last place), once; the PC's never collected.
    expect(s.played.filter((x) => x.job.run === run).map((x) => x.at)).toEqual(['url']);
    expect(verdictOf(p, run)).toMatchObject({ place: 'url' });
    expect(triesOf(p, run)).toBe(0);
    // The PC back on with its old verdict: nothing asks for it any more.
    pc.up = true;
    const asked = pc.asks;
    s.advance(2 * 3600_000);
    await s.deliverTimed();
    expect(pc.asks).toBe(asked);
    expect(s.queue.sent).toEqual([]);
  });

  it("the background, the box busy: proven in the PC's spare room by collect (21 Nov's launch: the box full, the PC idle), never on Containers", async () => {
    const s = server({ REPLAY_BACKGROUND: '1', REPLAY_PLACE: 'url,pc,containers', REPLAY_URL_PC: 'https://pc.test', REPLAY_KEY_PC: 'pc-key' });
    const pc = pcOf(s);
    s.vps.busy = true;
    const p = await player(s, 'Pcspare');
    const run = await plainRun(s, p);
    await s.deliverTimed();
    expect(proofRow(s, run) ?? (await p.proof(run)).truth).toBe('proven');
    expect(pc.played).toEqual([run]);
    expect(s.played.filter((x) => x.job.run === run)).toEqual([]);
    expect(verdictOf(p, run)).toMatchObject({ place: 'pc' });
    expect((await s.admin('GET', '/replays')).body.containers?.held ?? 0).toBe(0);
  });

  it("the background, a fresh place waiting (21 Nov's launch: one nearly always was): it plays in the PC's spare room, never the box's", async () => {
    const s = server({ REPLAY_BACKGROUND: '1', REPLAY_PLACE: 'url,pc,containers', REPLAY_URL_PC: 'https://pc.test', REPLAY_KEY_PC: 'pc-key' });
    const pc = pcOf(s);
    const p = await player(s, 'Pcaside');
    const run = await plainRun(s, p);
    // Another player's place sent and not yet taken: the background, met first, would step aside for the box.
    await tierRun(s, await player(s, 'Placerbis'), 60);
    /** The background's message for `of` delivered alone, ahead of the place: its first, which parks it, then the pull's (HOR-8473). */
    const alone = async (of: string) => {
      for (let n = 0; n < 2; n++) {
        const i = s.queue.sent.findIndex((m) => (m.body as { reason?: string }).reason === 'background' && (m.body as { job: string }).job.includes(of));
        expect(i).toBeGreaterThanOrEqual(0);
        s.queue.sent.unshift(...s.queue.sent.splice(i, 1));
        await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
      }
    };
    await alone(run);
    expect(pc.played).toEqual([run]);
    expect(s.played.filter((x) => x.job.run === run)).toEqual([]);
    // The PC full: it steps aside as before, parked half a minute.
    const p2 = await player(s, 'Pcasidebis');
    const run2 = await plainRun(s, p2);
    pc.full = true;
    await alone(run2);
    expect(pc.played).toEqual([run]);
    expect(s.played.filter((x) => x.job.run === run2)).toEqual([]);
    expect(s.parked()).toEqual([[run2, YIELD_SECONDS * 1000]]);
  });

  it('the background, the box busy and the PC full: it waits for room, never on Containers', async () => {
    const s = server({ REPLAY_BACKGROUND: '1', REPLAY_PLACE: 'url,pc,containers', REPLAY_URL_PC: 'https://pc.test', REPLAY_KEY_PC: 'pc-key' });
    const pc = pcOf(s);
    s.vps.busy = true;
    pc.full = true;
    const p = await player(s, 'Pcfull');
    const run = await plainRun(s, p);
    await s.deliver();
    expect(pc.played).toEqual([]);
    expect(s.played).toEqual([]);
    expect(jobsOf(p).find((j) => j.run === run)).toMatchObject({ reason: 'background', state: 'queued' });
    expect((await s.admin('GET', '/replays')).body.containers?.held ?? 0).toBe(0);
  });
});

describe('a top 10 place replayed first, places 11 to 100 in spare room (HOR-8305, the owner\'s 19 Nov: "go with option 1")', () => {
  /** The board's rows anyone reads (its ranked runs), and the runs it lists "being checked" (no player sees that list). */
  const boardOf = async (s: Server) => {
    const board = (await (await s.call('GET', `/v1/lb/boards/tier-${TIER}?class=${CLS}`, { headers: { 'x-d2s-build': '' } })).json()) as Save;
    return { rows: board.rows.map((r: Save) => r.id) as string[], checking: board.checking.map((r: Save) => r.id) as string[] };
  };
  const runOf = (m: { body: unknown }) => (m.body as { job: string }).job.split(':')[2];
  const asks = (p: Player) => p.object().prepare('SELECT job, kind FROM chain_asks ORDER BY rowid').all() as { job: string; kind: number }[];

  it('a top 10 place at a place\'s priority, one 11 to 100 under it and under a flagged run, stepping aside while the top 10 waits', async () => {
    const s = server();
    await fullBoard(s);
    await s.dial('hero-acts', 0);
    const [a, b] = [await player(s, 'Akara'), await player(s, 'Kashya')];
    // 60 s: the 51st. 15 s: the 6th. The 51st ends first.
    const spare = await tierRun(s, b, 60);
    const top = await tierRun(s, a, 15);
    expect(jobsOf(b)).toEqual([expect.objectContaining({ reason: 'place', run: spare, priority: placePriority(51, 'tier', TIER) })]);
    expect(jobsOf(a)).toEqual([expect.objectContaining({ reason: 'place', run: top, priority: placePriority(6, 'tier', TIER) })]);
    expect(placePriority(6, 'tier', TIER)).toBeGreaterThanOrEqual(REASONS.place);
    expect(spareRow(placePriority(51, 'tier', TIER))).toBe(true);
    expect(placePriority(51, 'tier', TIER)).toBeLessThan(REASONS.flagged);
    expect(placePriority(51, 'tier', TIER)).toBeGreaterThan(REASONS.hero);
    // Neither ranks before it's proven: the board's rows are proven runs alone.
    expect((await boardOf(s)).rows).not.toContain(spare);
    expect((await boardOf(s)).rows).not.toContain(top);
    // The 51st's message comes first, alone: it parks in D1 and the pull sends it into the box's spare room (HOR-8473).
    expect(await placingWaits(s.env, s.now)).toBe(true);
    await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.queue.sent.map(runOf)).toEqual([top, spare]);
    // Met before the top 10 one, which waits untaken: it steps aside, parked half a minute, played nowhere.
    s.queue.sent.unshift(s.queue.sent.pop()!);
    await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.played).toEqual([]);
    expect(s.queue.sent.map(runOf)).toEqual([top]);
    expect(s.parked()).toEqual([[spare, YIELD_SECONDS * 1000]]);
    // The top 10 one never steps aside for it, and plays first; the 51st once its half minute is out.
    await s.deliver();
    s.advance(YIELD_SECONDS * 1000);
    await s.deliver();
    expect(s.played.map((x) => x.job.run)).toEqual([top, spare]);
    expect((await boardOf(s)).rows).toEqual(expect.arrayContaining([top, spare]));
  });

  it("the red team: a cheat's clear in a top 10 or at 11 to 100 never shows before its replay, and its refusal takes it off", async () => {
    const s = server();
    await fullBoard(s);
    await s.dial('hero-acts', 0);
    const [a, b] = [await player(s, 'Akara'), await player(s, 'Kashya')];
    const top = await tierRun(s, a, 12);
    const spare = await tierRun(s, b, 80);
    s.parting.add(top);
    s.parting.add(spare);
    // Shown nowhere a player reads while unproven (HOR-7811): not a row, only the board's "being checked" list.
    let board = await boardOf(s);
    expect(board.rows).not.toContain(top);
    expect(board.rows).not.toContain(spare);
    expect(board.checking).toEqual([top, spare]);
    // Both are replayed (the spare one in spare room, after the top 10's) and refused: off the board for everyone.
    await s.deliver();
    expect(s.played.map((x) => x.job.run)).toEqual([top, spare]);
    expect(await a.proof(top)).toMatchObject({ truth: 'refused', hidden: true });
    expect(await b.proof(spare)).toMatchObject({ truth: 'refused', hidden: true });
    board = await boardOf(s);
    expect(board.rows).not.toContain(top);
    expect(board.rows).not.toContain(spare);
    expect(board.checking).toEqual([]);
  });

  it('the red team: a flagged clear placing 11 to 100 goes at least as a flagged run, and is caught', async () => {
    const s = server();
    // A board of 150 s to 249 s: a 200 s clear is the 51st.
    await fullBoard(s, 100, 150);
    await s.dial('hero-acts', 0);
    const p = await player(s, 'Larzuk');
    const run = await tierRun(s, p, 200, TIER, true);
    expect((await p.proof(run)).stats.flags).toContain('regular inputs');
    expect(jobsOf(p)).toEqual([expect.objectContaining({ reason: 'place', run, priority: REASONS.flagged })]);
    expect(REASONS.flagged).toBeGreaterThan(placePriority(51, 'tier', TIER));
    s.parting.add(run);
    await s.deliver();
    expect(await p.proof(run)).toMatchObject({ truth: 'refused', hidden: true });
    expect((await boardOf(s)).rows).not.toContain(run);
  });

  it("the red team: a place 11 to 100's chain goes in spare room with it, never a place's; a top 10 place's chain lifts it", async () => {
    const s = server();
    await fullBoard(s);
    await s.dial('hero-acts', 0);
    const p = await player(s, 'Gheed');
    // Two unranked runs nothing replays, then the 51st: her chain.
    const runs = [await goldRun(s, p, 40), await plainRun(s, p)];
    const spare = await tierRun(s, p, 60);
    const own = jobsOf(p).find((j) => j.run === spare && j.reason === 'place')!;
    expect(own.priority).toBe(placePriority(51, 'tier', TIER));
    const chain = () => jobsOf(p).filter((j) => runs.includes(j.run));
    expect(chain().map((j) => [j.reason, j.run])).toEqual(runs.map((r) => ['chain', r]));
    // Just under its row, under a flagged run and every top 10 place; counted as the account's later rounds, never one
    // of the day's first rounds (a top 10 place's).
    expect(chain().every((j) => j.priority === holdPriority(CHAIN_LATER, own.priority) && j.priority === own.priority - 0.5)).toBe(true);
    expect(chain().every((j) => j.priority < REASONS.flagged)).toBe(true);
    expect(asks(p).map((x) => x.kind)).toEqual([0, 0]);
    // Her next clear is the 6th: its chain (the two, and the 51st itself, unproven) goes with it.
    const top = await tierRun(s, p, 15);
    const row = jobsOf(p).find((j) => j.run === top && j.reason === 'place')!;
    expect(row.priority).toBe(placePriority(6, 'tier', TIER));
    expect(chain().every((j) => j.priority === holdPriority(REASONS.chain, row.priority))).toBe(true);
    expect(jobsOf(p).find((j) => j.run === spare)).toMatchObject({ reason: 'place', state: 'queued', priority: holdPriority(REASONS.chain, row.priority) });
    expect(asks(p).map((x) => x.kind)).toEqual([1, 1, 1]);
    // The forged run is refused, and neither place ever ranks past it.
    await s.deliver();
    expect((await p.proof(runs[0])).truth).toBe('refused');
    expect((await boardOf(s)).rows).not.toContain(top);
    expect((await boardOf(s)).rows).not.toContain(spare);
  });

  it('a faster clear of hers waiting as a place 11 to 100 never holds back a clear that now places in the top 10', async () => {
    const s = server();
    await fullBoard(s);
    await s.dial('hero-acts', 0);
    const p = await player(s, 'Halbu');
    // 50 s: the 41st, in spare room.
    const first = await tierRun(s, p, 50);
    expect(jobsOf(p)).toEqual([expect.objectContaining({ run: first, priority: placePriority(41, 'tier', TIER) })]);
    // The forty rows above it hidden since (refused, a moderator's hide): a slower clear of hers, 55 s, is the 6th.
    s.db.prepare('UPDATE board_runs SET hidden = 1 WHERE time < 50').run();
    const later = await tierRun(s, p, 55);
    expect(jobsOf(p).find((j) => j.run === later)).toMatchObject({ reason: 'place', priority: placePriority(6, 'tier', TIER) });
    // The faster one waiting is in its chain, so it goes with it, at a top 10's priority too.
    expect(jobsOf(p).find((j) => j.run === first)!.priority).toBeGreaterThanOrEqual(REASONS.place);
    await s.deliver();
    expect((await boardOf(s)).rows).toContain(first);
  });

  it('bounded: a place 11 to 100 with no spare room waits parked, and once it has waited its most the sweep sends it at a place\'s priority', async () => {
    const s = server({ REPLAY_PLACE: 'url,containers' });
    await fullBoard(s);
    await s.dial('hero-acts', 0);
    // Containers' day spent and the box full: no room anywhere.
    await s.dial('container-seconds', 0);
    s.vps.full = true;
    const p = await player(s, 'Ormus');
    const spare = await tierRun(s, p, 60);
    await s.deliver();
    expect(s.played).toEqual([]);
    expect(s.queue.sent).toEqual([]);
    expect(named(await measure(s.env, s.now), 'place-waiting')).toMatchObject({ firing: false });
    // Parked in D1 (HOR-8473; sent again by the sweep every 3 hours before), it waits at its spare room's priority while
    // it's young: the sweep sends nothing while there's no room.
    expect(s.parked().map(([run]) => run)).toEqual([spare]);
    s.advance(STALE_MS + 60_000);
    await hourly(s.env, s.now);
    expect(s.queue.sent).toEqual([]);
    expect(s.db.prepare('SELECT priority FROM replay_waiting').all()).toEqual([{ priority: placePriority(51, 'tier', TIER) }]);
    // ...and once it has waited SPARE_WAIT_MOST_MS, the sweep lifts it to the foot of a place's: under every top 10 place,
    // over the rest. Still no room anywhere: nothing sent.
    s.advance(SPARE_WAIT_MOST_MS);
    await hourly(s.env, s.now);
    expect(s.queue.sent).toEqual([]);
    expect(REASONS.place).toBeLessThan(placePriority(TOP_PLACES, 'ladder'));
    expect(s.db.prepare('SELECT priority FROM replay_waiting').all()).toEqual([{ priority: REASONS.place }]);
    // Now it's late: the place-waiting alert counts it, and jobs below a place step aside for it.
    expect(named(await measure(s.env, s.now), 'place-waiting')).toMatchObject({ firing: true });
    expect(await placingWaits(s.env, s.now)).toBe(true);
    // The box has room: it's played and ranks.
    s.vps.full = false;
    await s.deliver();
    expect(s.played.map((x) => x.job.run)).toEqual([spare]);
    expect((await boardOf(s)).rows).toContain(spare);
  });

  // HOR-9367 (live, 12 Dec): a place 11 to 100 that climbed or was flagged goes at least at a climb's or a flag's
  // priority (250, 150), its gear's acts just under it (249.5, 149.5). The sweep lifted the place's own job after
  // SPARE_WAIT_MOST_MS but never its gear's, priced past the band it lifted (SPARE_PLACE up to CHAIN_LATER): under 54,000
  // climbs that never drained, the gear's job never played, and the place, proven by its own replay, showed "being
  // checked" for good (3,469 gear jobs of 1,806 accounts parked).
  it('bounded too: the gear acts a flagged place 11 to 100 waits on are lifted with it, never left under the climbs for good', async () => {
    const s = server({ REPLAY_PLACE: 'url,containers' });
    // A board of 150 s to 249 s: a 200 s clear is the 51st.
    await fullBoard(s, 100, 150);
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('chain-runs', 0);
    await s.dial('container-seconds', 0);
    s.vps.full = true;
    // Another player's climb, waiting at a climb's priority as 45,000 did on live.
    const other = await climbRun(s, await player(s, 'Akara'));
    const p = await player(s, 'Gheed');
    const sword = item('swordgheedaaaaaa');
    const found = await plainRun(s, p, [[sword]]);
    wear(p, { weapon: sword });
    // A clockwork clear (a script's timing, tier 2's flag): placing 11 to 100, so at a flagged run's priority.
    const spare = await tierRun(s, p, 200, TIER, true);
    expect((await p.proof(spare)).stats.flags).toContain('regular inputs');
    await s.deliver();
    const own = jobsOf(p).find((j) => j.run === spare && j.reason === 'place')!;
    const gear = jobsOf(p).find((j) => j.run === found && j.reason === 'item')!;
    // The place in spare room at a flag's priority, its gear just under it, past the band the sweep lifted: under the
    // other player's climb.
    expect(own.priority).toBe(REASONS.flagged);
    expect(gear.priority).toBe(holdPriority(REASONS.item, REASONS.flagged));
    expect(gear.priority).toBeGreaterThanOrEqual(CHAIN_LATER);
    s.advance(SPARE_WAIT_MOST_MS + STALE_MS + 60_000);
    await hourly(s.env, s.now);
    // Both lifted to a place's foot, the row and the act it waits on together; the climb, which holds no place, stays.
    const priority = (run: string) => (s.db.prepare('SELECT priority FROM replay_waiting WHERE job LIKE ?').get(`%${run}%`) as { priority: number } | undefined)?.priority;
    expect(priority(spare)).toBe(REASONS.place);
    expect(priority(found)).toBe(REASONS.place);
    expect(priority(other)).toBe(REASONS.climb);
    // Room again: the place and its gear go first, and the place is no longer "being checked": proven, it ranks.
    s.vps.full = false;
    await s.deliver();
    expect(s.played.slice(0, 2).map((x) => x.job.run).sort()).toEqual([found, spare].sort());
    expect(await p.proof(spare)).toMatchObject({ truth: 'proven', ranked: true });
    expect((await boardOf(s)).checking).not.toContain(spare);
  });
});

const named = (findings: { name: string }[], name: string) => findings.find((f) => f.name === name);

// HOR-8399, launch day (21 Nov): 496 long campaign runs (a chain's, a climb's, a gear act's) waited on the replay box
// first come first served, so no place and no locked Hardcore hero's tail got in for hours, Containers spent. The owner
// set `chain-runs` 0; a place held on its chain lets go, a place steps aside for a tail, and a long job below a place
// takes the box's spare room alone (the box's side: online/test/replayFirst.test.ts, tests/replayServiceFirst.test.ts).
describe("HOR-8399: the box's queue for the boards and the tails, the chain off", () => {
  /** Her ranked rows on TIER's board, as anyone reads it. */
  const ranked = async (s: Server) => ((await (await s.call('GET', `/v1/lb/boards/tier-${TIER}?class=${CLS}`, { headers: { 'x-d2s-build': '' } })).json()) as Save).rows.map((r: Save) => r.id) as string[];
  /** One delivery of what's queued: what it sent again (reason, delay, `long`), and the run logs R2 was asked for. */
  async function once(s: Server) {
    const reads: string[] = [];
    const runs = s.env.RUNS!;
    const get = runs.get.bind(runs);
    runs.get = (async (key: string, ...rest: unknown[]) => {
      reads.push(key);
      return (get as (...a: unknown[]) => unknown)(key, ...rest);
    }) as typeof runs.get;
    const { batch } = s.queue.take();
    await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
    runs.get = get;
    return { again: s.queue.sent.map((m) => [(m.body as { reason?: string }).reason, m.delaySeconds, (m.body as { long?: true }).long ?? false]), reads: reads.filter((k) => k.startsWith('runs/')) };
  }
  const holdsOf = (p: Player, place: string) => p.object().prepare('SELECT job, why FROM replay_holds WHERE run = ? ORDER BY job').all(place) as { job: string; why: string | null }[];

  it('a place held on its chain counts on its own replay once the chain is off: the hourly sweep writes its row, its chain never played', async () => {
    const s = server();
    const p = await player(s, 'Larzuk');
    await s.dial('hero-acts', 0);
    const first = await tierRun(s, p, 60);
    await s.deliver();
    const since = [await plainRun(s, p), await plainRun(s, p)];
    const later = await tierRun(s, p, 50);
    expect(jobsOf(p).filter((j) => j.reason === 'chain').map((j) => j.run)).toEqual(since);
    expect(holdsOf(p, later).map((h) => h.why)).toEqual(['chain', 'chain']);
    // Its own replay first: proven, and held on its chain.
    await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.played.at(-1)!.job.run).toBe(later);
    expect(proofRow(s, later)).toBe('checking');
    expect(await ranked(s)).toEqual([first]);
    // The owner's dial: the chain off. The hourly sweep's look at places long "being checked" lets it go.
    await s.dial('chain-runs', 0);
    s.advance(31 * 60_000);
    await hourly(s.env, s.now);
    expect(proofRow(s, later)).toBe('proven');
    expect(await ranked(s)).toEqual([later]);
    // Its chain's jobs dropped and forgotten, never played; their runs unchecked again.
    expect(jobsOf(p).filter((j) => j.reason === 'chain').map((j) => j.state)).toEqual(['dropped', 'dropped']);
    expect(s.db.prepare("SELECT COUNT(*) AS n FROM replay_waiting WHERE reason = 'chain'").get()).toEqual({ n: 0 });
    await s.deliver();
    expect(s.played.filter((x) => since.includes(x.job.run))).toEqual([]);
    expect(holdsOf(p, later)).toEqual([]);
  });

  it("a released place still waits for its gear's acts, the gear's hold kept where its chain asked the same job first, a hold from before told by its record", async () => {
    const s = server();
    const p = await player(s, 'Halbu');
    await s.dial('hero-acts', 0);
    await tierRun(s, p, 60);
    await s.deliver();
    const sword = item('i-halbu-sword');
    const found = await plainRun(s, p, [[sword]]);
    const other = await plainRun(s, p);
    wear(p, { weapon: sword });
    const later = await tierRunGear(sword, s, p, 50);
    // The run the sword came in is in her chain and behind her gear: one job (act 1), held as the gear's.
    const foundJob = jobsOf(p).filter((j) => j.run === found);
    expect(foundJob).toHaveLength(1);
    expect(holdsOf(p, later).map((h) => [h.job.split(':')[2], h.why]).sort()).toEqual([[found, 'item'], [other, 'chain']].sort());
    // Holds made before the column said why: read by the place's record (the sword's run is the gear's, the other its chain's).
    p.object().prepare('UPDATE replay_holds SET why = NULL').run();
    await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.played.at(-1)!.job.run).toBe(later);
    await s.dial('chain-runs', 0);
    s.advance(31 * 60_000);
    await hourly(s.env, s.now);
    // Still being checked: the sword's run waits for its replay. The other's is dropped.
    expect(proofRow(s, later)).toBe('checking');
    expect(holdsOf(p, later).map((h) => h.job.split(':')[2])).toEqual([found]);
    // `look` says so (HOR-9096: 4 Dec, places that waited on a gear run's job named nothing).
    const looked = (await s.admin('GET', `/account?id=${p.id}`)).body as { accounts: { runs: { id: string; waits?: string | null }[] }[] };
    expect(looked.accounts[0].runs.find((r) => r.id === later)?.waits).toBe(`${later} waits behind its gear's run ${found}`);
    expect(jobsOf(p).find((j) => j.run === other)).toMatchObject({ reason: 'chain', state: 'dropped' });
    await s.deliver();
    expect(s.played.map((x) => x.job.run)).toContain(found);
    expect(s.played.map((x) => x.job.run)).not.toContain(other);
    expect(proofRow(s, later)).toBe('proven');
  });

  it('a refused run behind her gear still holds the place for good, the chain off', async () => {
    const s = server();
    Object.assign(s.env, { ALERT_REFUSED_RUNS: '1' });
    const p = await player(s, 'Cain');
    await s.dial('hero-acts', 0);
    await tierRun(s, p, 60);
    await s.deliver();
    const sword = item('i-cain-sword');
    const found = await plainRun(s, p, [[sword]]);
    s.parting.add(found);
    wear(p, { weapon: sword });
    await s.dial('chain-runs', 0);
    const later = await tierRunGear(sword, s, p, 50);
    await s.deliver();
    expect((await p.proof(found)).truth).toBe('refused');
    s.advance(31 * 60_000);
    await hourly(s.env, s.now);
    expect(proofRow(s, later)).toBe('checking');
  });

  it.each([
    ['made by its replay in an act before it parted: the place counts', 'made', 'proven'],
    ['found in the act it parted in: the place stays held', 'parted', 'checking'],
    ['never made: the place stays held', 'unmade', 'checking'],
    ['from a run its statistics flag (a script\'s timing): the place stays held', 'forged', 'checking'],
  ] as const)('gear from a refused run within honest play (HOR-9072), %s, the chain off', async (_, how, proof) => {
    const s = server();
    Object.assign(s.env, { ALERT_REFUSED_RUNS: '1' });
    const p = await player(s, 'Cain');
    await s.dial('hero-acts', 0);
    await tierRun(s, p, 60);
    await s.deliver();
    const sword = item(`i-cain-${how}`);
    // Two acts, the sword in the first or the second; the replay parts in the second.
    const found = await plainRun(s, p, how === 'parted' ? [[], [sword]] : [[sword], []]);
    s.parting.add(found);
    s.partAt.set(found, 2);
    if (how === 'unmade') delete s.made[sword.id];
    if (how === 'forged') p.object().prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['regular inputs']), found);
    wear(p, { weapon: sword });
    await s.dial('chain-runs', 0);
    const later = await tierRunGear(sword, s, p, 50);
    await s.deliver();
    expect((await p.proof(found)).truth).toBe('refused');
    s.advance(31 * 60_000);
    await hourly(s.env, s.now);
    await s.deliver();
    expect(proofRow(s, later)).toBe(proof);
    // The refused run itself stays refused whatever its gear's place does.
    expect((await p.proof(found)).truth).toBe('refused');
  });

  it("a job a chain lifted to its place's priority falls back to its own as the account plays on, the chain off", async () => {
    const s = server({ REPLAY_SAMPLE: 'all', REPLAY_BACKGROUND: '0' });
    const p = await player(s, 'Gheed');
    await s.dial('hero-acts', 0);
    const since = await plainRun(s, p);
    expect(jobsOf(p).find((j) => j.run === since)).toMatchObject({ reason: 'sample', priority: REASONS.sample });
    const placed = await tierRun(s, p, 60);
    const own = jobsOf(p).find((j) => j.run === placed && j.reason === 'place')!;
    expect(jobsOf(p).find((j) => j.run === since)).toMatchObject({ reason: 'sample', priority: holdPriority(REASONS.chain, own.priority) });
    await s.dial('chain-runs', 0);
    // Her next run's end lets her held place go: its chain's hold on the sample is gone, and the sample is a sample again.
    await plainRun(s, p);
    expect(jobsOf(p).find((j) => j.run === since)).toMatchObject({ reason: 'sample', priority: REASONS.sample, state: 'queued' });
    expect(holdsOf(p, placed)).toEqual([]);
    expect((s.db.prepare('SELECT priority FROM replay_waiting WHERE job LIKE ?').get(`%:${since}:%`) as { priority: number }).priority).toBe(REASONS.sample);
  });

  it("a place steps aside while a locked Hardcore hero's tail waits untaken, and plays once it's taken", async () => {
    const s = server();
    const p = await player(s, 'Tyrael');
    await s.dial('hero-acts', 0);
    await fullBoard(s, 20, 100);
    const placed = await tierRun(s, p, 60);
    s.db.prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason) VALUES ('aOther:hardcore:rTail:2:tail', 'aOther', 0, 'hardcore', ?, ?, ?, 'tail')").run(REASONS.tail, s.now, s.now);
    // It steps aside, parked half a minute in D1, nothing sent again (HOR-8473).
    const stepped = await once(s);
    expect(stepped).toEqual({ again: [], reads: [] });
    expect(s.parked()).toEqual([[placed, YIELD_SECONDS * 1000]]);
    expect(s.played).toEqual([]);
    // The tail taken by a consumer: the place plays.
    s.db.prepare("UPDATE replay_waiting SET taken = ? WHERE reason = 'tail'").run(s.now);
    s.advance(YIELD_SECONDS * 1000);
    await s.deliver();
    expect(s.played.map((x) => x.job.run)).toEqual([placed]);
    expect(proofRow(s, placed)).toBe('proven');
  });

  it("a long job below a place the box has no spare room for parks marked long, no pull for the PC's room sends it again, and it plays in the box's spare room (HOR-8473)", async () => {
    const s = server({ REPLAY_SAMPLE: 'all', REPLAY_BACKGROUND: '0', REPLAY_PLACE: 'url,pc', REPLAY_URL_PC: 'https://pc.test', REPLAY_KEY_PC: 'pc-key' });
    const pc = pcOf(s);
    s.vps.rate = 139;
    const p = await player(s, 'Anya');
    const run = await longRun(s, p, 40 * 60);
    expect(s.queue.sent.map((m) => (m.body as { reason?: string }).reason)).toEqual(['sample']);
    s.vps.busy = true;
    // Its first message parks it unbuilt; the pull sends it for the PC's spare room, its length not known yet.
    expect(await once(s)).toEqual({ again: [['sample', undefined, false]], reads: [] });
    // Built once (its log read), turned away for the box's spare room, handed neither to the box's queue nor the PC:
    // parked, marked long.
    const first = await once(s);
    expect(first.again).toEqual([]);
    expect(first.reads.length).toBeGreaterThan(0);
    expect(s.played).toEqual([]);
    expect(pc.played).toEqual([]);
    expect(s.db.prepare('SELECT long FROM replay_waiting').all()).toEqual([{ long: 1 }]);
    // The PC's room alone: no pull sends it again.
    await s.pull();
    expect(s.queue.sent).toEqual([]);
    // Room on the box: taken into the spare room by collect, and proven.
    s.vps.busy = false;
    await s.deliverTimed();
    expect(s.played.map((x) => [x.job.run, x.spare])).toEqual([[run, true]]);
    expect((await p.proof(run)).truth).toBe('proven');
  });
});

// HOR-8399's targeting (the owner's 21 Nov, launch day: every clear a top 10 place on empty boards, the box and the PC
// proving them only as fast as they came): with the `headline` dial on, only a headline place (each board's first, each
// class's 10 deepest heroes, Hardcore's ladder top 10) waits for its replay; every other place is on its board as its run
// ends, audited by chance (`audit-share`), and always where the account's evidence is hard (HOR-8412: never luck alone).
describe('HOR-8399: headline places replayed before they show, the rest on the board at once and audited', () => {
  /** Her ranked rows on `tier`'s board, as anyone reads it. */
  const ranked = async (s: Server, tier = TIER) => ((await (await s.call('GET', `/v1/lb/boards/tier-${tier}?class=${CLS}`, { headers: { 'x-d2s-build': '' } })).json()) as Save).rows.map((r: Save) => r.id) as string[];
  /** `n` other heroes of her class, each with a proven clear at `tier`: deeper than her clears below it. */
  async function deepHeroes(s: Server, n: number, tier: number) {
    for (let i = 0; i < n; i++) {
      const account = `aDeep${String(i).padStart(18, '0')}`;
      s.db.prepare('INSERT INTO accounts (id, created, state) VALUES (?, ?, ?)').run(account, 0, 'active');
      s.db
        .prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, 'softcore', ?, ?, 1, 0, 100, 0, 'proven', 0, '{}', '{}')")
        .run(`rdeep${String(i).padStart(12, '0')}`, account, await playerOf(account), tier, CLS);
    }
  }
  /**
   * A server with the chain and samples off (live's of 21 Nov), the board's 3 fastest others' and 10 deeper heroes. Its
   * headline reach 1 (`headline-places`): a headline place is its board's first or its class's deepest, so 3 faster and
   * 10 deeper put a place outside it, as the rule of 21 Nov did; the reach's own test is below.
   */
  async function setup(name: string, env: Record<string, unknown> = {}) {
    const s = server(env);
    Object.assign(s.env, { ALERT_REFUSED_RUNS: '1' });
    for (const [dial, value] of [['hero-acts', 0], ['chain-runs', 0], ['backlog-runs', 0], ['audit-share', 0], ['headline-places', 1]] as const) await s.dial(dial, value);
    await fullBoard(s, 3, 10);
    await deepHeroes(s, 10, TIER + 5);
    return { s, p: await player(s, name) };
  }

  it('the dial off is today: a place outside the headline set waits for its replay before its row shows', async () => {
    const { s, p } = await setup('Warriv');
    const placed = await tierRun(s, p, 60);
    expect(proofRow(s, placed)).toBe('checking');
    expect(jobsOf(p).map((j) => [j.reason, j.run])).toEqual([['place', placed]]);
  });

  it('on: a place outside the headline set is on its board as its run ends, no replay asked, its truth `accepted`', async () => {
    const { s, p } = await setup('Akara');
    await s.dial('headline', 1);
    const placed = await tierRun(s, p, 60);
    expect(proofRow(s, placed)).toBe('proven');
    expect(await ranked(s)).toContain(placed);
    expect(jobsOf(p)).toEqual([]);
    expect(await p.proof(placed)).toMatchObject({ truth: 'accepted' });
    // Its player sees it as any other: checked.
    expect((await p.proof(placed)).proof).toBe('checked');
  });

  it("on: the audit picks it at audit-share's chance; its row shows meanwhile, and a refusal takes it off, the account still active", async () => {
    const { s, p } = await setup('Kashya');
    await s.dial('headline', 1);
    await s.dial('audit-share', 1);
    const placed = await tierRun(s, p, 60);
    expect(proofRow(s, placed)).toBe('proven');
    expect(jobsOf(p).map((j) => [j.reason, j.run, j.priority])).toEqual([['audit', placed, REASONS.audit]]);
    s.parting.add(placed);
    await s.deliver();
    expect(await p.proof(placed)).toMatchObject({ truth: 'refused' });
    expect(await ranked(s)).not.toContain(placed);
    expect(stateOf(s, p.id)).toBe('active');
  });

  it('on: an honest audit proves it, its row as it was', async () => {
    const { s, p } = await setup('Charsi');
    await s.dial('headline', 1);
    await s.dial('audit-share', 1);
    const placed = await tierRun(s, p, 60);
    await s.deliver();
    expect(await p.proof(placed)).toMatchObject({ truth: 'proven' });
    expect(await ranked(s)).toContain(placed);
  });

  it('on: every place of an account with hard evidence is audited, whatever audit-share says; luck alone never (HOR-8412)', async () => {
    /** A place by an account whose earlier run left `mark`, and the reasons of the jobs asked for it. */
    async function placedAfter(name: string, mark: (p: Player, earlier: string) => void) {
      const { s, p } = await setup(name);
      await s.dial('headline', 1);
      const earlier = await plainRun(s, p);
      mark(p, earlier);
      const placed = await tierRun(s, p, 60);
      expect(proofRow(s, placed)).toBe('proven');
      return jobsOf(p).filter((j) => j.run === placed).map((j) => j.reason);
    }
    const flagged = (flags: string[]) => (p: Player, earlier: string) => {
      p.object().prepare('INSERT OR REPLACE INTO run_stats (run, stats, flags, at) VALUES (?, ?, ?, 0)').run(earlier, '{}', JSON.stringify(flags));
      p.object().prepare('INSERT INTO marks (one, proven, flags, refused, hidden, at) VALUES (1, 0, 1, 0, 0, 0) ON CONFLICT (one) DO UPDATE SET flags = flags + 1').run();
    };
    // Luck alone: audited at audit-share's chance alone (0 here).
    expect(await placedAfter('Gheed', flagged(['luck']))).toEqual([]);
    // A script's timing, a refusal, a run at fault: every place audited.
    expect(await placedAfter('Ormus', flagged(['regular inputs', 'luck']))).toEqual(['audit']);
    expect(await placedAfter('Alkor', (p) => void p.object().prepare('INSERT INTO marks (one, proven, flags, refused, hidden, at) VALUES (1, 0, 0, 1, 0, 0) ON CONFLICT (one) DO UPDATE SET refused = 1').run())).toEqual(['audit']);
    expect(await placedAfter('Fara', (p, earlier) => void p.object().prepare('UPDATE runs SET faulted = 1 WHERE id = ?').run(earlier))).toEqual(['audit']);
  });

  it('on: a session past 16 hours, alone or with luck, never has every place audited; a refusal, a modified client or another flag beside it still does (HOR-8434)', async () => {
    /** A place by an account whose earlier run left `mark`, and the reasons of the jobs asked for it. */
    async function placedAfter(name: string, mark: (p: Player, earlier: string) => void) {
      const { s, p } = await setup(name);
      await s.dial('headline', 1);
      const earlier = await plainRun(s, p);
      mark(p, earlier);
      const placed = await tierRun(s, p, 60);
      expect(proofRow(s, placed)).toBe('proven');
      return jobsOf(p).filter((j) => j.run === placed).map((j) => j.reason);
    }
    const flagged = (flags: string[]) => (p: Player, earlier: string) => {
      p.object().prepare('INSERT OR REPLACE INTO run_stats (run, stats, flags, at) VALUES (?, ?, ?, 0)').run(earlier, '{}', JSON.stringify(flags));
      p.object().prepare('INSERT INTO marks (one, proven, flags, refused, hidden, at) VALUES (1, 0, 1, 0, 0, 0) ON CONFLICT (one) DO UPDATE SET flags = flags + 1').run();
    };
    // An AFK player's long day: at audit-share's chance alone (0 here), the flag kept.
    expect(await placedAfter('Kaelan', flagged(['session length']))).toEqual([]);
    expect(await placedAfter('Natalya', flagged(['luck', 'session length']))).toEqual([]);
    // Beside a script's timing, or with the account refused or its client modified: every place audited.
    expect(await placedAfter('Geglash', flagged(['regular inputs', 'session length']))).toEqual(['audit']);
    expect(await placedAfter('Flavie', (p, earlier) => {
      flagged(['session length'])(p, earlier);
      p.object().prepare('UPDATE marks SET refused = 1').run();
    })).toEqual(['audit']);
    expect(await placedAfter('Meshif', (p, earlier) => {
      flagged(['session length'])(p, earlier);
      p.object().prepare('INSERT INTO modified_runs (run, why, at) VALUES (?, ?, 0)').run(earlier, 'modSellMagic');
    })).toEqual(['audit']);
  });

  it("on: a headline place waits for its replay as before: the first on its board, and one of its class's 10 deepest", async () => {
    const { s, p } = await setup('Halbu');
    await s.dial('headline', 1);
    // Deeper than the 10 deeper heroes: one of the 10 deepest (and first on its empty board).
    const deep = await tierRun(s, p, 60, TIER + 10);
    expect(proofRow(s, deep)).toBe('checking');
    expect(jobsOf(p).filter((j) => j.run === deep).map((j) => j.reason)).toEqual(['place']);
    // First on TIER's board: faster than the 3 others there.
    const q = await player(s, 'Larzuk');
    const first = await tierRun(s, q, 5);
    expect(proofRow(s, first)).toBe('checking');
    await s.deliver();
    expect(proofRow(s, deep)).toBe('proven');
    expect(proofRow(s, first)).toBe('proven');
  });

  // The owner's 29 Nov: "top 25, if at some point we see that clients can take more, we increase top X".
  it('the headline reach is the `headline-places` dial, 25 by default: a place in its board\'s top 25 waits for its replay, one past it shows', async () => {
    const { s, p } = await setup('Elzix');
    await s.dial('headline', 1);
    await s.dial('headline-places', null);
    // 3 faster and 10 deeper: inside the top 25 now, so it waits for its replay.
    const inside = await tierRun(s, p, 60);
    expect(proofRow(s, inside)).toBe('checking');
    expect(jobsOf(p).filter((j) => j.run === inside).map((j) => j.reason)).toEqual(['place']);
    // 25 heroes deeper and 25 faster on another board: outside it, on its board at once.
    const row = s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, 'softcore', ?, ?, 1, 0, ?, 0, 'proven', 0, '{}', '{}')");
    for (let i = 0; i < 25; i++) {
      for (const [kind, tier, time] of [['Top', TIER + 20, 10 + i], ['Low', TIER + 40, 100]] as const) {
        const account = `a${kind}25${String(i).padStart(16, '0')}`;
        s.db.prepare('INSERT INTO accounts (id, created, state) VALUES (?, ?, ?)').run(account, 0, 'active');
        row.run(`r${kind.toLowerCase()}25${String(i).padStart(11, '0')}`, account, await playerOf(account), tier, CLS, time);
      }
    }
    const q = await player(s, 'Meshif');
    const outside = await tierRun(s, q, 60, TIER + 20);
    expect(proofRow(s, outside)).toBe('proven');
    expect(jobsOf(q).filter((j) => j.run === outside)).toEqual([]);
    // Raised to 30, a place 26th waits again.
    await s.dial('headline-places', 30);
    const r = await player(s, 'Alkor');
    const raised = await tierRun(s, r, 60, TIER + 20);
    expect(proofRow(s, raised)).toBe('checking');
  });

  it("on: a place outside the headline set shows at once and the run its worn gear came in is replayed below headline work; that run refused, the row comes off (HOR-8413)", async () => {
    const { s, p } = await setup('Hratli');
    await s.dial('headline', 1);
    const sword = item('i-hratli-sword');
    const found = await plainRun(s, p, [[sword]]);
    wear(p, { weapon: sword });
    const placed = await tierRunGear(sword, s, p, 60);
    expect(proofRow(s, placed)).toBe('proven');
    const gear = jobsOf(p).find((j) => j.run === found)!;
    expect(gear).toMatchObject({ reason: 'item', state: 'queued' });
    expect(gear.priority).toBeLessThanOrEqual(REASONS.item);
    s.parting.add(found);
    await s.deliver();
    expect(await p.proof(found)).toMatchObject({ truth: 'refused' });
    expect(proofRow(s, placed)).toBe('checking');
    expect(await ranked(s)).not.toContain(placed);
  });

  it('on: an honest gear run proves, the row as it was; gear from a run refused before never shows (HOR-8413)', async () => {
    const { s, p } = await setup('Drognan');
    await s.dial('headline', 1);
    const sword = item('i-drognan-sword');
    const found = await plainRun(s, p, [[sword]]);
    wear(p, { weapon: sword });
    const placed = await tierRunGear(sword, s, p, 60);
    await s.deliver();
    expect(await p.proof(found)).toMatchObject({ truth: 'proven' });
    expect(proofRow(s, placed)).toBe('proven');
    // Another hero's gear from a run its replay refused already.
    const { s: t, p: q } = await setup('Lysander');
    await t.dial('headline', 1);
    const ring = item('i-lysander-ring');
    const bad = await plainRun(t, q, [[ring]]);
    q.object().prepare("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'refused', 0)").run(bad);
    q.object().prepare("UPDATE runs SET proof = 'refused' WHERE id = ?").run(bad);
    wear(q, { weapon: ring });
    const tainted = await tierRunGear(ring, t, q, 60);
    expect(proofRow(t, tainted)).toBe('checking');
  });

  it("on: gear from a run no replay plays (a re-draft) read hard takes a shown row off and never shows another; read clean it stays (HOR-9367)", async () => {
    const { s, p } = await setup('Hratli');
    await s.dial('headline', 1);
    const sword = item('i-hratli-redraft');
    const found = await plainRun(s, p, [[sword]]);
    // Ticketed before HOR-9367 (read on its evidence), and an outside script seen in it (HOR-8849): hard.
    p.object().prepare("UPDATE runs SET redraft_held = NULL, running = ? WHERE id = ?").run(JSON.stringify({ act: 1, calls: { equip: 3 } }), found);
    s.redraft.add(found);
    wear(p, { weapon: sword });
    const placed = await tierRunGear(sword, s, p, 60);
    expect(proofRow(s, placed)).toBe('proven');
    await s.deliver();
    expect(p.object().prepare('SELECT pass FROM gear_unplayable WHERE run = ?').get(found)).toEqual({ pass: 0 });
    expect(proofRow(s, placed)).toBe('checking');
    expect(await ranked(s)).not.toContain(placed);
    // A later place wearing it never shows.
    const again = await tierRunGear(sword, s, p, 50, TIER + 1);
    expect(proofRow(s, again)).toBe('checking');

    // Another hero's, read clean: its row stays as it was.
    const { s: t, p: q } = await setup('Lysander');
    await t.dial('headline', 1);
    const ring = item('i-lysander-redraft');
    const clean = await plainRun(t, q, [[ring]]);
    q.object().prepare('UPDATE runs SET redraft_held = NULL WHERE id = ?').run(clean);
    t.redraft.add(clean);
    wear(q, { weapon: ring });
    const shown = await tierRunGear(ring, t, q, 60);
    await t.deliver();
    expect(q.object().prepare('SELECT pass FROM gear_unplayable WHERE run = ?').get(clean)).toEqual({ pass: 1 });
    expect(proofRow(t, shown)).toBe('proven');
  });

  /**
   * What a server without HOR-9367 left (live, 13 Dec from 15:21 UTC, 4ce7e9767; and every row shown before 12 Dec): gear
   * run `found`'s re-draft verdict applied, its job left as `error`, and no `release` after it, so the places holding it
   * were never read again. The job's id.
   */
  function leftUnreleased(p: Player, found: string): string {
    const { id } = p.object().prepare("SELECT id FROM replay_jobs WHERE run = ? AND reason = 'item'").get(found) as { id: string };
    p.object().prepare("UPDATE replay_jobs SET state = 'error', done = 0, applied = 1, verdict = ? WHERE id = ?").run(JSON.stringify({ unplayable: 'redraft', error: "the run's start re-drafts her before its first act, which no replay plays yet" }), id);
    return id;
  }

  it('redraft-release (HOR-9399): a row left on the board behind a re-draft gear run read hard comes off; read clean it stays; run again it changes nothing', async () => {
    const { s, p } = await setup('Hratli');
    await s.dial('headline', 1);
    const sword = item('i-hratli-left');
    const found = await plainRun(s, p, [[sword]]);
    // Ticketed before HOR-9367 (read on its evidence), and an outside script seen in it (HOR-8849): hard.
    p.object().prepare('UPDATE runs SET redraft_held = NULL, running = ? WHERE id = ?').run(JSON.stringify({ act: 1, calls: { equip: 3 } }), found);
    wear(p, { weapon: sword });
    const placed = await tierRunGear(sword, s, p, 60);
    expect(proofRow(s, placed)).toBe('proven');
    const job = leftUnreleased(p, found);
    expect(p.object().prepare('SELECT 1 AS held FROM replay_holds WHERE job = ? AND run = ?').get(job, placed)).toEqual({ held: 1 });

    // The dry run counts and changes nothing.
    const dry = await s.admin('GET', `/redraft?id=${p.id}&mode=softcore`);
    expect(dry.body).toMatchObject({ account: p.id, mode: 'softcore', jobs: 1, runs: 1, checking: 0, accepted: 1, before: 1, after: 0, passed: 0, hard: 0, unread: 1, laterDone: 0, applied: false, shut: false });
    expect(proofRow(s, placed)).toBe('proven');
    expect(p.object().prepare('SELECT 1 FROM gear_unplayable WHERE run = ?').get(found)).toBeUndefined();

    const applied = await s.admin('POST', '/redraft/release', { account: p.id, mode: 'softcore', reason: 'the test' });
    expect(applied.body).toMatchObject({ jobs: 1, accepted: 1, applied: true });
    expect(p.object().prepare('SELECT pass FROM gear_unplayable WHERE run = ?').get(found)).toEqual({ pass: 0 });
    expect(proofRow(s, placed)).toBe('checking');
    expect(await ranked(s)).not.toContain(placed);
    expect(s.db.prepare("SELECT COUNT(*) AS n FROM moderation WHERE action = 'redraft-release'").get()).toEqual({ n: 1 });
    // No replay asked for it.
    expect(p.object().prepare('SELECT state FROM replay_jobs WHERE id = ?').get(job)).toEqual({ state: 'error' });

    // Again: the row stays off, nothing else moves.
    const again = await s.admin('POST', '/redraft/release', { account: p.id, mode: 'softcore', reason: 'the test, again' });
    expect(again.body).toMatchObject({ jobs: 1, checking: 1, accepted: 0, hard: 1, applied: true });
    expect(proofRow(s, placed)).toBe('checking');

    // Another hero's, read clean: the row stays as it was, and its items count.
    const { s: t, p: q } = await setup('Lysander');
    await t.dial('headline', 1);
    const ring = item('i-lysander-left');
    const clean = await plainRun(t, q, [[ring]]);
    q.object().prepare('UPDATE runs SET redraft_held = NULL WHERE id = ?').run(clean);
    wear(q, { weapon: ring });
    const shown = await tierRunGear(ring, t, q, 60);
    leftUnreleased(q, clean);
    await t.admin('POST', '/redraft/release', { account: q.id, mode: 'softcore', reason: 'the test' });
    expect(q.object().prepare('SELECT pass FROM gear_unplayable WHERE run = ?').get(clean)).toEqual({ pass: 1 });
    expect(proofRow(t, shown)).toBe('proven');
  });

  it('redraft-release (HOR-9399): a kept read hard that a job done since outlived (no forgetUnplayable before HOR-9367) is forgotten first; the row stays', async () => {
    const { s, p } = await setup('Hratli');
    await s.dial('headline', 1);
    const sword = item('i-hratli-stale');
    const found = await plainRun(s, p, [[sword]]);
    p.object().prepare('UPDATE runs SET redraft_held = NULL WHERE id = ?').run(found);
    wear(p, { weapon: sword });
    const placed = await tierRunGear(sword, s, p, 60);
    leftUnreleased(p, found);
    // Read hard on 12 Dec, then a deeper act of the same run proven by a box that plays its start.
    p.object().prepare('INSERT INTO gear_unplayable (run, pass, why, at) VALUES (?, 0, ?, ?)').run(found, 'an outside script seen in it', 1);
    p.object().prepare("INSERT INTO replay_jobs (id, run, up_to, tail, reason, priority, state, tries, at, done, verdict) VALUES ('jLater', ?, 2, 0, 'chain', 1, 'done', 1, 1, 2, ?)").run(found, JSON.stringify({ ok: true }));
    expect((await s.admin('GET', `/redraft?id=${p.id}&mode=softcore`)).body).toMatchObject({ hard: 1, laterDone: 1 });
    await s.admin('POST', '/redraft/release', { account: p.id, mode: 'softcore', reason: 'the test' });
    expect(p.object().prepare('SELECT pass FROM gear_unplayable WHERE run = ?').get(found)).not.toEqual({ pass: 0 });
    expect(proofRow(s, placed)).toBe('proven');
  });

  it('redraft-release (HOR-9399): a re-draft run ticketed after the read was written is never read: its row stays as it was, for a moderator', async () => {
    const { s, p } = await setup('Hratli');
    await s.dial('headline', 1);
    const sword = item('i-hratli-late');
    const found = await plainRun(s, p, [[sword]]);
    p.object().prepare("UPDATE runs SET redraft_held = 'null', started = ?, running = ? WHERE id = ?").run(UNPLAYABLE_READ_BEFORE, JSON.stringify({ act: 1, calls: { equip: 3 } }), found);
    wear(p, { weapon: sword });
    const placed = await tierRunGear(sword, s, p, 60);
    leftUnreleased(p, found);
    expect((await s.admin('GET', `/redraft?id=${p.id}&mode=softcore`)).body).toMatchObject({ jobs: 1, before: 0, after: 1 });
    await s.admin('POST', '/redraft/release', { account: p.id, mode: 'softcore', reason: 'the test' });
    expect(p.object().prepare('SELECT 1 FROM gear_unplayable WHERE run = ?').get(found)).toBeUndefined();
    expect(proofRow(s, placed)).toBe('proven');
  });

  it('redraft-release-all (HOR-9399): the account-modes the replays flagged for a re-draft, from the moderation log', async () => {
    const { s, p } = await setup('Hratli');
    // The replays' lines (replays.ts flag): two on one run, one on another of the same account-mode, one of another action.
    const line = s.db.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?, ?, ?, ?, ?, ?, ?)');
    line.run(1, 'replays', 'unplayable', p.id, 'softcore', 'rOne', 'job x: unplayable redraft');
    line.run(2, 'replays', 'unplayable', p.id, 'softcore', 'rOne', 'job x: unplayable redraft');
    line.run(3, 'replays', 'unplayable', p.id, 'softcore', 'rTwo', 'job y: unplayable redraft');
    line.run(4, 'replays', 'other-build', p.id, 'hardcore', 'rThree', 'job z: another build');
    expect((await s.admin('GET', '/redraft/accounts')).body.accounts).toEqual([{ account: p.id, mode: 'softcore', runs: 2, last: 3 }]);
  });

  /**
   * `n` of her places outside the headline set, each at its own tier (another hero faster on each board, 10 heroes deeper
   * than them all), each wearing a ring from a run its replay refused, the account always audited for that refusal
   * (HOR-8412): live's seven accounts of 23 Nov. Each place "being checked" for good (HOR-8413), its own job its audit,
   * every one of them holding the ring's job. The places and the ring's job.
   */
  async function taintedPlaces(s: Server, p: Player, n: number) {
    const fast = `aFast${'0'.repeat(18)}`;
    s.db.prepare('INSERT INTO accounts (id, created, state) VALUES (?, ?, ?)').run(fast, 0, 'active');
    const row = s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, 'softcore', ?, ?, 1, 0, ?, 0, 'proven', 0, '{}', '{}')");
    for (let i = 0; i < n; i++) row.run(`rfast${String(i).padStart(12, '0')}`, fast, await playerOf(fast), TIER + i, CLS, 10);
    for (let i = 0; i < 10; i++) {
      const account = `aFar${String(i).padStart(19, '0')}`;
      s.db.prepare('INSERT INTO accounts (id, created, state) VALUES (?, ?, ?)').run(account, 0, 'active');
      row.run(`rfar${String(i).padStart(13, '0')}`, account, await playerOf(account), TIER + n + 5, CLS, 100);
    }
    const ring = item('i-tainted-ring');
    const bad = await plainRun(s, p, [[ring]]);
    p.object().prepare("INSERT INTO act_proofs (run, act, state, at) VALUES (?, 1, 'refused', 0)").run(bad);
    p.object().prepare("UPDATE runs SET proof = 'refused' WHERE id = ?").run(bad);
    p.object().prepare('INSERT INTO marks (one, proven, flags, refused, hidden, at) VALUES (1, 0, 0, 1, 0, 0) ON CONFLICT (one) DO UPDATE SET refused = 1').run();
    wear(p, { weapon: ring });
    const places: string[] = [];
    for (let i = 0; i < n; i++) places.push(await tierRunGear(ring, s, p, 60, TIER + i));
    const { id: ringJob } = p.object().prepare("SELECT id FROM replay_jobs WHERE run = ? AND reason = 'item'").get(bad) as { id: string };
    return { places, ringJob };
  }

  /** The object's row writes (SQLite's changes), the D1 statements and the queue's messages while `work` runs. */
  async function counted(s: Server, p: Player, work: () => Promise<unknown>) {
    const rows = () => (p.object().prepare('SELECT total_changes() AS n').get() as { n: number }).n;
    // Counted on D1's own binding: each object holds it wrapped (d1Retry.ts withOverloadRetries) since it was made.
    const db = s.env.DB;
    const prepare = db.prepare;
    const send = s.queue.send;
    const n = { rows: rows(), d1: 0, sent: 0 };
    db.prepare = (query: string) => (n.d1++, prepare.call(db, query));
    s.queue.send = (async (body: unknown, options?: { delaySeconds?: number }) => {
      n.sent++;
      await send.call(s.queue, body, options);
    }) as typeof send;
    try {
      await work();
    } finally {
      db.prepare = prepare;
      s.queue.send = send;
    }
    return { rows: rows() - n.rows, d1: n.d1, sent: n.sent };
  }

  /** A place's own job, its audit. */
  const auditOf = (p: Player, run: string) => (p.object().prepare("SELECT id FROM replay_jobs WHERE run = ? AND reason = 'audit'").get(run) as { id: string }).id;

  /** The object asked for job `job`, as the queue's consumer asks it (replayer.ts replayOne). */
  const askJob = async (s: Server, p: Player, job: string) => {
    const { created } = s.db.prepare('SELECT created FROM accounts WHERE id = ?').get(p.id) as { created: number };
    const answer = await askAccount(s.env, { op: 'replayJob', job, account: { id: p.id, created }, mode: 'softcore', now: s.now });
    return (await answer.json()) as { job: ReplayJob | null; moved?: boolean };
  };

  it("on, 23 Nov's loop: a job 48 places held, each accepted already with its gear from a refused run, is handed over with no sweep of them (no row, no D1, no audit sent again)", { timeout: 120_000 }, async () => {
    const { s, p } = await setup('Fara');
    await s.dial('headline', 1);
    // A tier each, 3 to 50: the most one hero's Terror opens (smoke-terror).
    const { places, ringJob } = await taintedPlaces(s, p, 48);
    // Each on its board "being checked" for good (HOR-8413), its own job its audit, all holding the ring's job.
    expect(places.map((id) => proofRow(s, id))).toEqual(places.map(() => 'checking'));
    const audits = jobsOf(p).filter((j) => j.reason === 'audit' && j.state === 'queued').map((j) => j.run);
    expect(audits.sort()).toEqual([...places].sort());
    expect((p.object().prepare('SELECT COUNT(DISTINCT run) AS n FROM replay_holds WHERE job = ?').get(ringJob) as { n: number }).n).toBe(48);
    const sentBefore = (p.object().prepare("SELECT MAX(sent) AS at FROM replay_jobs WHERE reason = 'audit'").get() as { at: number }).at;
    s.advance(60_000);
    // Before, this one call accepted all 48 again: 192 rows written, 193 D1 statements and 48 audits sent again, each
    // coming back to sweep again.
    let asked: Awaited<ReturnType<typeof askJob>> | null = null;
    const work = await counted(s, p, async () => void (asked = await askJob(s, p, ringJob)));
    expect(asked!.job?.id).toBe(ringJob);
    expect(work).toEqual({ rows: 0, d1: 0, sent: 0 });
    expect((p.object().prepare("SELECT MAX(sent) AS at FROM replay_jobs WHERE reason = 'audit'").get() as { at: number }).at).toBe(sentBefore);
    // Each audit asked of it is handed over too, none sweeping the others.
    for (const id of places.slice(0, 5)) {
      const own = auditOf(p, id);
      const each = await counted(s, p, async () => expect((await askJob(s, p, own)).job?.id).toBe(own));
      expect(each).toEqual({ rows: 0, d1: 0, sent: 0 });
    }
    // HOR-8413 and HOR-8399 as they were: still "being checked", still audited.
    expect(places.map((id) => proofRow(s, id))).toEqual(places.map(() => 'checking'));
    expect(jobsOf(p).filter((j) => j.reason === 'audit' && j.state === 'queued')).toHaveLength(48);
  });

  it('on: a place accepted with its own job its audit already is accepted again with the audit left as it was, never sent again', async () => {
    const { s, p } = await setup('Ghalib');
    await s.dial('headline', 1);
    const { places } = await taintedPlaces(s, p, 3);
    const audit = () => p.object().prepare("SELECT reason, priority, sent FROM replay_jobs WHERE run = ? AND reason = 'audit'").get(places[0]) as Save;
    const before = audit();
    s.advance(60_000);
    // The hourly re-check of a place being checked (replayer.ts sweepChecking) accepts it again.
    const { created } = s.db.prepare('SELECT created FROM accounts WHERE id = ?').get(p.id) as { created: number };
    const work = await counted(s, p, async () => expect((await askAccount(s.env, { op: 'recheck', run: places[0], account: { id: p.id, created }, mode: 'softcore', now: s.now })).status).toBe(200));
    expect(work.sent).toBe(0);
    expect(audit()).toEqual(before);
    expect(proofRow(s, places[0])).toBe('checking');
  });

  it('on, shown again: reopen accepts each place once and asks its audit once; the job they hold then sweeps none of them', { timeout: 120_000 }, async () => {
    const { s, p } = await setup('Halbu');
    await s.dial('headline', 1);
    const { places, ringJob } = await taintedPlaces(s, p, 40);
    const moderate = async (action: 'hide' | 'unhide') => expect((await s.admin('POST', `/account/${action}`, { account: p.id, reason: 'the test' })).status).toBe(200);
    await moderate('hide');
    expect(jobsOf(p).filter((j) => j.state === 'queued')).toEqual([]);
    s.advance(60_000);
    // Shown again: each place accepted as a fresh account's (`reopen`), its audit and the ring's job asked anew, once.
    const shown = await counted(s, p, () => moderate('unhide'));
    expect(shown.sent).toBe(41);
    expect(places.map((id) => proofRow(s, id))).toEqual(places.map(() => 'checking'));
    expect((p.object().prepare('SELECT COUNT(DISTINCT run) AS n FROM replay_holds WHERE job = ?').get(ringJob) as { n: number }).n).toBe(40);
    // Shown again twice (23 Nov: each unhide sent three times): its audits left as they were, none sent again.
    s.advance(60_000);
    expect((await counted(s, p, () => moderate('unhide'))).sent).toBe(0);
    // The ring's job and each audit handed over with no sweep: no loop starts.
    expect(await counted(s, p, async () => expect((await askJob(s, p, ringJob)).job?.id).toBe(ringJob))).toEqual({ rows: 0, d1: 0, sent: 0 });
    const own = auditOf(p, places[0]);
    expect(await counted(s, p, async () => expect((await askJob(s, p, own)).job?.id).toBe(own))).toEqual({ rows: 0, d1: 0, sent: 0 });
  });

  it("switched on: a place whose own job was queued as another's first (a backlog's, `queue` keeps its reason) is still accepted by a job it holds, shown at once", async () => {
    const { s, p } = await setup('Jamella');
    const sword = item('i-jamella-sword');
    const found = await plainRun(s, p, [[sword]]);
    wear(p, { weapon: sword });
    const placed = await tierRunGear(sword, s, p, 60);
    expect(proofRow(s, placed)).toBe('checking');
    // Its own job asked first as a new placing hero's backlog (HOR-7467): queued under that reason, as `queue` leaves it.
    p.object().prepare("UPDATE replay_jobs SET reason = 'backlog' WHERE run = ? AND reason = 'place'").run(placed);
    const { id: gear } = p.object().prepare("SELECT id FROM replay_jobs WHERE run = ? AND reason = 'item'").get(found) as { id: string };
    await s.dial('headline', 1);
    await askJob(s, p, gear);
    expect(proofRow(s, placed)).toBe('proven');
    expect(jobsOf(p).find((j) => j.run === placed)).toMatchObject({ reason: 'backlog', state: 'dropped' });
  });

  it('switched on, what waits drains: a place outside the headline set written at once and its job dropped, a headline one keeps its job', async () => {
    const { s, p } = await setup('Anya');
    const waiting = await tierRun(s, p, 60);
    const q = await player(s, 'Qual');
    const headline = await tierRun(s, q, 60, TIER + 10);
    expect([proofRow(s, waiting), proofRow(s, headline)]).toEqual(['checking', 'checking']);
    await s.dial('headline', 1);
    await s.deliver();
    expect(proofRow(s, waiting)).toBe('proven');
    expect(jobsOf(p).find((j) => j.run === waiting)).toMatchObject({ reason: 'place', state: 'dropped' });
    expect(s.played.map((x) => x.job.run)).toEqual([headline]);
    expect(proofRow(s, headline)).toBe('proven');
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM replay_waiting').get()).toEqual({ n: 0 });
  });

  it('switched on, a waiting place the audit picks keeps its job as its audit, its row shown at once', async () => {
    const { s, p } = await setup('Ormus');
    const waiting = await tierRun(s, p, 60);
    await s.dial('headline', 1);
    await s.dial('audit-share', 1);
    // Its message asks for it: accepted, sent again as its audit; the message asking it is done.
    await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(proofRow(s, waiting)).toBe('proven');
    expect(jobsOf(p).find((j) => j.run === waiting)).toMatchObject({ reason: 'audit', state: 'queued', priority: REASONS.audit });
    expect(s.played).toEqual([]);
    expect((s.db.prepare('SELECT priority FROM replay_waiting WHERE job LIKE ?').get(`%:${waiting}:%`) as { priority: number }).priority).toBe(REASONS.audit);
    await s.deliver();
    expect(s.played.map((x) => x.job.run)).toEqual([waiting]);
    expect(await p.proof(waiting)).toMatchObject({ truth: 'proven' });
  });

  it("a row on its board before its replay is promoted once fewer than the reach's heroes are deeper, never before (the sweep's read of the reach's deepest)", async () => {
    const { s, p } = await setup('Elzix');
    await s.dial('headline', 1);
    // A reach of 3: 3 faster keep it outside by its board, so only its depth can bring it in.
    await s.dial('headline-places', 3);
    const placed = await tierRun(s, p, 60);
    await hourly(s.env, s.now);
    expect(proofRow(s, placed)).toBe('proven');
    expect(jobsOf(p)).toEqual([]);
    // 8 of the 10 deeper heroes hidden: 2 deeper, so it's one of its class's 3 deepest now.
    s.db.prepare("UPDATE board_runs SET hidden = 1 WHERE id IN ('rdeep000000000000', 'rdeep000000000001', 'rdeep000000000002', 'rdeep000000000003', 'rdeep000000000004', 'rdeep000000000005', 'rdeep000000000006', 'rdeep000000000007')").run();
    await hourly(s.env, s.now + 3_600_000);
    expect(proofRow(s, placed)).toBe('checking');
    expect(jobsOf(p).map((j) => [j.reason, j.run])).toEqual([['place', placed]]);
  });

  // HOR-8778, at the owner's top 25 of 29 Nov: the sweep reads its board's reach at the dial, not its board's first alone.
  it("a row on its board before its replay is promoted once it's inside its board's reach, never before (the sweep's read of the board's reach)", async () => {
    const { s, p } = await setup('Elzix');
    await s.dial('headline', 1);
    // A reach of 3: 3 faster and 10 deeper keep it outside.
    await s.dial('headline-places', 3);
    const placed = await tierRun(s, p, 60);
    await hourly(s.env, s.now);
    expect(proofRow(s, placed)).toBe('proven');
    expect(jobsOf(p)).toEqual([]);
    // One of the 3 faster hidden: 2 faster, inside its board's top 3 though not its first.
    s.db.prepare("UPDATE board_runs SET hidden = 1 WHERE id = 'rseed000000000001'").run();
    await hourly(s.env, s.now + 3_600_000);
    expect(proofRow(s, placed)).toBe('checking');
    expect(jobsOf(p).map((j) => [j.reason, j.run])).toEqual([['place', placed]]);
  });

  it("a row on its board before its replay that becomes a headline place is replayed whole by the hourly sweep, being checked till then", async () => {
    const { s, p } = await setup('Jamella');
    await s.dial('headline', 1);
    const placed = await tierRun(s, p, 60);
    expect(proofRow(s, placed)).toBe('proven');
    // The 3 faster rows hidden since: it's the board's first now.
    s.db.prepare("UPDATE board_runs SET hidden = 1 WHERE account LIKE 'aSeed%'").run();
    await hourly(s.env, s.now);
    expect(proofRow(s, placed)).toBe('checking');
    expect(await ranked(s)).toEqual([]);
    expect(jobsOf(p).map((j) => [j.reason, j.run])).toEqual([['place', placed]]);
    await s.deliver();
    expect(proofRow(s, placed)).toBe('proven');
    expect(await ranked(s)).toEqual([placed]);
  });
});

// HOR-8434 (22 Nov, Asia's peak: places waiting 1,950 → 2,133 in 90 minutes, both replay machines full): a hidden
// account's places show to itself alone, so replaying them buys nothing. Hidden or banned, its object asks no replay but
// its Hardcore tails (replays.test.ts), its jobs waiting dropped, and its places are on its board at once, as a place
// outside the headline set is, for its player alone: the hide stays invisible to it. Shown again, they're asked for as a
// fresh account's are.
describe("HOR-8434: a hidden or banned account asks no replay; shown again, its places are asked as a fresh account's", () => {
  /** The rows on `tier`'s board as anyone reads it, or as the player signed in with `auth`. */
  const board = async (s: Server, tier: number, auth: Record<string, string> = {}) => ((await (await s.call('GET', `/v1/lb/boards/tier-${tier}?class=${CLS}`, { headers: { ...auth, 'x-d2s-build': 'dev' } })).json()) as Save).rows as Save[];
  const ranked = async (s: Server, tier = TIER, auth: Record<string, string> = {}) => (await board(s, tier, auth)).map((r) => r.id as string);
  /** The rows as the hidden player herself reads them. */
  const seen = (s: Server, p: Player, tier = TIER) => board(s, tier, p.auth);
  /** Whether D1 keeps the row hidden from everyone but its player. */
  const hiddenRow = (s: Server, run: string) => (s.db.prepare('SELECT hidden FROM board_runs WHERE id = ?').get(run) as { hidden: number }).hidden;
  /** A moderator's hide, show, ban or unban of the account (moderation.ts setState): D1's state, its objects told. */
  const moderate = async (s: Server, action: 'hide' | 'unhide' | 'ban' | 'unban', p: Player) => expect((await s.admin('POST', `/account/${action}`, { account: p.id, reason: 'the test' })).status).toBe(200);
  /** A server as live's of 21 Nov (the chain and samples off), the board's 3 fastest others' and 10 heroes deeper. */
  async function setup(name: string, env: Record<string, unknown> = {}) {
    const s = server(env);
    Object.assign(s.env, { ALERT_REFUSED_RUNS: '1' });
    for (const [dial, value] of [['hero-acts', 0], ['chain-runs', 0], ['backlog-runs', 0], ['audit-share', 0], ['headline-places', 1]] as const) await s.dial(dial, value);
    await fullBoard(s, 3, 10);
    for (let i = 0; i < 10; i++) {
      const account = `aDeep${String(i).padStart(18, '0')}`;
      s.db.prepare('INSERT INTO accounts (id, created, state) VALUES (?, ?, ?)').run(account, 0, 'active');
      s.db
        .prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, 'softcore', ?, ?, 1, 0, 100, 0, 'proven', 0, '{}', '{}')")
        .run(`rdeep${String(i).padStart(12, '0')}`, account, await playerOf(account), TIER + 5, CLS);
    }
    return { s, p: await player(s, name) };
  }
  const queued = (p: Player) => jobsOf(p).filter((j) => j.state === 'queued').map((j) => [j.reason, j.run]);

  it("hidden: a run's end asks no replay, not the sample nor the background; its place is on its board at once for its player alone, never anyone else's", async () => {
    const { s, p } = await setup('Asheara', { REPLAY_SAMPLE: 'all', REPLAY_BACKGROUND: '1' });
    await moderate(s, 'hide', p);
    const placed = await tierRun(s, p, 60);
    const plain = await plainRun(s, p);
    expect(jobsOf(p)).toEqual([]);
    expect(s.queue.sent).toEqual([]);
    expect((await p.proof(plain)).truth).toBeNull();
    // Its player sees it as any place outside the headline set: on its board, checked, never "being checked".
    expect(await p.proof(placed)).toMatchObject({ proof: 'checked', truth: 'accepted' });
    const mine = (await seen(s, p)).find((r) => r.id === placed);
    expect(mine).toMatchObject({ id: placed, rank: 4 });
    expect(mine?.checking).toBeUndefined();
    // No one else does: its row is hidden, whatever D1 says of the account.
    expect(await ranked(s)).not.toContain(placed);
    expect(hiddenRow(s, placed)).toBe(1);
    s.db.prepare("UPDATE accounts SET state = 'active' WHERE id = ?").run(p.id);
    expect(await ranked(s)).not.toContain(placed);
    expect(await ranked(s, TIER, (await player(s, 'Elzix')).auth)).not.toContain(placed);
    s.db.prepare("UPDATE accounts SET state = 'hidden' WHERE id = ?").run(p.id);
    // The hourly sweep asks nothing for it, and the checking alert has nothing of it to count.
    s.advance(31 * 60_000);
    await hourly(s.env, s.now);
    expect(jobsOf(p)).toEqual([]);
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ value: 0, firing: false });
    await s.deliver();
    expect(s.played).toEqual([]);
  });

  it('hidden: the jobs it waited on are dropped, never played, their notes in D1 forgotten, its place on its board for it alone; shown again, the place is replayed before it shows to all', async () => {
    const { s, p } = await setup('Kaelan', { REPLAY_SAMPLE: 'all' });
    const placed = await tierRun(s, p, 60);
    const plain = await plainRun(s, p);
    expect(queued(p)).toEqual([['place', placed], ['sample', plain]]);
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM replay_waiting').get()).toEqual({ n: 2 });
    await moderate(s, 'hide', p);
    expect(jobsOf(p).map((j) => [j.reason, j.state])).toEqual([['place', 'dropped'], ['sample', 'dropped']]);
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM replay_waiting').get()).toEqual({ n: 0 });
    await s.deliver();
    expect(s.played).toEqual([]);
    // The place waited on is on its board now, for its player alone; the sampled run unchecked again.
    expect(await p.proof(placed)).toMatchObject({ proof: 'checked', truth: 'accepted' });
    expect((await seen(s, p)).map((r) => r.id)).toContain(placed);
    expect(await ranked(s)).not.toContain(placed);
    expect((await p.proof(plain)).truth).toBeNull();
    s.advance(31 * 60_000);
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ value: 0 });
    // Shown again (the `headline` dial off): the place asked as a fresh account's, replayed before its row shows to
    // anyone, and counted by the alert till it is. The sampled run isn't asked again: it's the background's.
    await moderate(s, 'unhide', p);
    expect(queued(p)).toEqual([['place', placed]]);
    expect(proofRow(s, placed)).toBe('checking');
    expect(await ranked(s)).not.toContain(placed);
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ value: 1 });
    await s.deliver();
    expect(s.played.map((x) => x.job.run)).toEqual([placed]);
    expect(proofRow(s, placed)).toBe('proven');
    expect(await ranked(s)).toContain(placed);
  });

  it('shown again with the headline dial on: a place accepted while hidden is a headline place replayed before it shows, or any other on its board for all and audited', async () => {
    const { s, p } = await setup('Natalya');
    await s.dial('headline', 1);
    await s.dial('audit-share', 1);
    await moderate(s, 'hide', p);
    // One of its class's 10 deepest (a headline place), and one outside the headline set: both on its own boards alone.
    const deep = await tierRun(s, p, 60, TIER + 10);
    const other = await tierRun(s, p, 60);
    expect(jobsOf(p)).toEqual([]);
    expect([(await p.proof(deep)).truth, (await p.proof(other)).truth]).toEqual(['accepted', 'accepted']);
    expect((await seen(s, p, TIER + 10)).map((r) => r.id)).toContain(deep);
    expect(await ranked(s, TIER + 10)).not.toContain(deep);
    expect(await ranked(s)).not.toContain(other);
    await moderate(s, 'unhide', p);
    expect(queued(p)).toEqual([['place', deep], ['audit', other]]);
    expect(proofRow(s, deep)).toBe('checking');
    expect(await ranked(s, TIER + 10)).not.toContain(deep);
    expect(proofRow(s, other)).toBe('proven');
    expect(await ranked(s)).toContain(other);
    await s.deliver();
    expect(proofRow(s, deep)).toBe('proven');
    expect(await ranked(s, TIER + 10)).toContain(deep);
    expect(await p.proof(other)).toMatchObject({ truth: 'proven' });
  });

  it("another app's (HOR-9107): a run started foreign marks its account silently, replayed as a hidden one's: nothing asked, its place on its board for its player alone, its app leased no more, one line in the log", async () => {
    const { s, p } = await setup('Varrow', { FOREIGN_RUNS: 'count', REPLAY_SAMPLE: 'all', REPLAY_BACKGROUND: '1' });
    const foreign = { integrity: { asar: 'foreign', page: [] } };
    const placed = await tierRun(s, p, 60, TIER, false, CLS, foreign);
    const plain = await plainRun(s, p, [[]], foreign);
    expect(jobsOf(p)).toEqual([]);
    expect(s.queue.sent).toEqual([]);
    expect((await p.proof(plain)).truth).toBeNull();
    expect(await p.proof(placed)).toMatchObject({ proof: 'checked', truth: 'accepted' });
    expect((await seen(s, p)).map((r) => r.id)).toContain(placed);
    expect(await ranked(s)).not.toContain(placed);
    expect(await ranked(s, TIER, (await player(s, 'Elzix')).auth)).not.toContain(placed);
    // Its player is told nothing: the account is active as ever.
    expect(s.db.prepare('SELECT state FROM accounts WHERE id = ?').get(p.id)).toEqual({ state: 'active' });
    // One line for the owner, at the first foreign start; its app stopped.
    expect(s.db.prepare("SELECT actor, mode, run FROM moderation WHERE account = ? AND action = 'foreign-app'").all(p.id)).toEqual([{ actor: 'replays', mode: 'softcore', run: placed }]);
    expect(s.db.prepare('SELECT stopped IS NOT NULL AS stopped FROM player_replayers WHERE account = ?').get(p.id)).toEqual({ stopped: 1 });
    // Its next run, from our own app, is replayed no more either: the mark stays.
    const later = await plainRun(s, p, [[]], { integrity: { asar: 'ok', page: [] } });
    expect(jobsOf(p)).toEqual([]);
    expect((await p.proof(later)).truth).toBeNull();
    s.advance(31 * 60_000);
    await hourly(s.env, s.now);
    expect(jobsOf(p)).toEqual([]);
    await s.deliver();
    expect(s.played).toEqual([]);
  });

  it("another app's by its User-Agent (HOR-9112): a start from the clone's app marks its account as the note does, one line naming it; our app's own changes nothing", async () => {
    const { s } = await setup('Kashya', { FOREIGN_RUNS: 'count', REPLAY_SAMPLE: 'all' });
    const agent = (name: string, electron: string) => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ${name}/20261204.1 Chrome/152.0.7977.149 Electron/${electron} Safari/537.36`;
    const ours = await player(s, 'Gheed', { 'user-agent': agent('D2Survivors', '44.7.1') });
    const clone = await player(s, 'Akara', { 'user-agent': agent('AnotherSurvivors', '45.5.0') });
    const mine = await plainRun(s, ours);
    expect(queued(ours)).toEqual([['sample', mine]]);
    const theirs = await plainRun(s, clone);
    expect(jobsOf(clone)).toEqual([]);
    expect((await clone.proof(theirs)).truth).toBeNull();
    expect(s.db.prepare("SELECT actor, mode, run, reason FROM moderation WHERE action = 'foreign-app'").all()).toEqual([
      { actor: 'replays', mode: 'softcore', run: theirs, reason: 'a run started in another app (its User-Agent: Electron/45.5.0, app AnotherSurvivors): replayed no more' },
    ]);
    expect(s.db.prepare('SELECT state FROM accounts WHERE id = ?').get(clone.id)).toEqual({ state: 'active' });
    expect(s.db.prepare('SELECT stopped IS NOT NULL AS stopped FROM player_replayers WHERE account = ?').get(clone.id)).toEqual({ stopped: 1 });
  });

  it("a phone's page (HOR-9404), refusing off (FOREIGN_RUNS count): its run's act header marks its account as another app's, one line naming the family; a desktop page changes nothing", async () => {
    const { s } = await setup('Warriv', { REPLAY_SAMPLE: 'all', FOREIGN_RUNS: 'count' });
    for (const [name, platform] of [['Meshif', 'webkit/ios'], ['Jerhyn', 'blink/android']]) {
      const phone = await player(s, name);
      const before = await plainRun(s, phone, [[]], {}, { platform: 'blink/electron' });
      expect(queued(phone)).toEqual([['sample', before]]);
      const run = await plainRun(s, phone, [[]], {}, { platform });
      await plainRun(s, phone, [[]], {}, { platform });
      expect(jobsOf(phone).map((j) => j.state)).toEqual(['dropped']);
      expect((await phone.proof(run)).truth).toBeNull();
      expect(s.db.prepare("SELECT actor, mode, run, reason FROM moderation WHERE account = ? AND action = 'foreign-app'").all(phone.id)).toEqual([
        { actor: 'replays', mode: 'softcore', run, reason: `a run started in another app (its page: ${platform}): replayed no more` },
      ]);
      expect(s.db.prepare('SELECT state FROM accounts WHERE id = ?').get(phone.id)).toEqual({ state: 'active' });
      expect(s.db.prepare('SELECT stopped IS NOT NULL AS stopped FROM player_replayers WHERE account = ?').get(phone.id)).toEqual({ stopped: 1 });
    }
  });

  it("a phone's page (HOR-9404), as live has it: its first batch refused and kept nowhere, its account marked, then its save and runs refused; the same account on our app still plays", async () => {
    const { s } = await setup('Ormus', { REPLAY_SAMPLE: 'all' });
    const phone = await player(s, 'Asheara');
    const run = await plainRun(s, phone, [[]], {}, { platform: 'webkit/ios' });
    const kept = (id: string) => phone.object().prepare('SELECT COUNT(*) AS n FROM turns_all WHERE run = ?').get(id) as { n: number };
    expect(kept(run).n).toBe(0);
    expect(jobsOf(phone)).toEqual([]);
    expect(s.db.prepare("SELECT run, reason FROM moderation WHERE account = ? AND action = 'foreign-app'").all(phone.id)).toEqual([{ run, reason: 'a run started in another app (its page: webkit/ios): replayed no more' }]);
    const ask = async (method: 'GET' | 'POST', path: string, agent?: string) => {
      const answer = await s.call(method, path, { headers: { ...phone.auth, 'x-d2s-build': 'dev', ...(agent && { 'user-agent': agent }) }, ...(method === 'POST' && { body: {} }) });
      return [answer.status, ((await answer.json()) as { error?: string }).error];
    };
    for (const [method, path] of [['GET', '/v1/save/softcore'], ['GET', '/v1/save/softcore?copy=1'], ['GET', '/v1/run/softcore'], ['POST', '/v1/run/softcore/start'], ['POST', '/v1/run/softcore/batch'], ['POST', '/v1/run/softcore/end']] as const)
      expect(await ask(method, path)).toEqual([403, 'official_app_needed']);
    const app = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) D2Survivors/20261219.1 Chrome/152.0.7977.149 Electron/44.7.1 Safari/537.36';
    for (const path of ['/v1/save/softcore', '/v1/run/softcore']) expect((await ask('GET', path, app))[0]).toBe(200);
  });

  it("our own Mac app's page misread as an iPad's (HOR-9404): never marked", async () => {
    const { s } = await setup('Elzix', { REPLAY_SAMPLE: 'all' });
    const mac = await player(s, 'Geglash', { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) D2Survivors/20261219.1 Chrome/152.0.7977.149 Electron/44.7.1 Safari/537.36' });
    const run = await plainRun(s, mac, [[]], {}, { platform: 'webkit/ios' });
    expect(queued(mac)).toEqual([['sample', run]]);
    expect(s.db.prepare("SELECT COUNT(*) AS n FROM moderation WHERE action = 'foreign-app'").get()).toEqual({ n: 0 });
  });

  it("another app's, marked with jobs waiting (HOR-9107): they're dropped as a hide drops them, never played; a moderator's ban still reads banned", async () => {
    const { s, p } = await setup('Orrin', { FOREIGN_RUNS: 'count', REPLAY_SAMPLE: 'all' });
    const placed = await tierRun(s, p, 60);
    const plain = await plainRun(s, p);
    expect(queued(p)).toEqual([['place', placed], ['sample', plain]]);
    await plainRun(s, p, [[]], { integrity: { asar: 'foreign', page: ['script:inject.js'] } });
    expect(jobsOf(p).map((j) => [j.reason, j.state])).toEqual([['place', 'dropped'], ['sample', 'dropped']]);
    await s.deliver();
    expect(s.played).toEqual([]);
    expect(await ranked(s)).not.toContain(placed);
    await moderate(s, 'ban', p);
    expect(s.db.prepare('SELECT state FROM accounts WHERE id = ?').get(p.id)).toEqual({ state: 'banned' });
  });

  it("hidden before its object saw the change (live's hidden accounts as this is deployed): the jobs it waited on are dropped as they come, never played, its place on its board for it alone", async () => {
    const { s, p } = await setup('Halbu', { REPLAY_SAMPLE: 'all' });
    const placed = await tierRun(s, p, 60);
    const plain = await plainRun(s, p);
    expect(queued(p)).toEqual([['place', placed], ['sample', plain]]);
    // Hidden by a moderator before this was built: D1's state and the object's held state say so, nothing was dropped.
    s.db.prepare("UPDATE accounts SET state = 'hidden' WHERE id = ?").run(p.id);
    p.object().prepare('CREATE TABLE IF NOT EXISTS auth_state (one INTEGER PRIMARY KEY CHECK (one = 1), state TEXT NOT NULL, at INTEGER NOT NULL, created INTEGER NOT NULL, admitted INTEGER, admitted_at INTEGER NOT NULL DEFAULT -1)').run();
    p.object().prepare("INSERT OR REPLACE INTO auth_state (one, state, at, created, admitted, admitted_at) VALUES (1, 'hidden', 1, 0, NULL, -1)").run();
    await s.deliver();
    expect(s.played).toEqual([]);
    expect(jobsOf(p).map((j) => [j.reason, j.state])).toEqual([['place', 'dropped'], ['sample', 'dropped']]);
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM replay_waiting').get()).toEqual({ n: 0 });
    expect(await p.proof(placed)).toMatchObject({ proof: 'checked', truth: 'accepted' });
    expect(hiddenRow(s, placed)).toBe(1);
    expect((await seen(s, p)).map((r) => r.id)).toContain(placed);
    s.advance(31 * 60_000);
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ value: 0 });
  });

  it("hidden: a moderator's replay-run still plays, and the run settles once the account is shown again", async () => {
    const { s, p } = await setup('Ormus', { REPLAY_SAMPLE: 'all' });
    const run = await plainRun(s, p);
    s.parting.add(run);
    await s.deliver();
    expect((await p.proof(run)).truth).toBe('refused');
    await moderate(s, 'hide', p);
    // The cause found ours, the moderator asks it again: played, though the account is hidden.
    s.parting.delete(run);
    expect((await s.admin('POST', '/run/replay-again', { run, account: p.id, mode: 'softcore', reason: 'the test' })).body).toMatchObject({ run, was: 'refused', jobs: 1 });
    await s.deliver();
    expect(s.played.filter((x) => x.job.run === run)).toHaveLength(2);
    expect((await p.proof(run)).acts).toEqual([expect.objectContaining({ act: 1, state: 'proven' })]);
    // Settled once the account is shown again.
    expect((await p.proof(run)).truth).toBe('checking');
    await moderate(s, 'unhide', p);
    expect((await p.proof(run)).truth).toBe('proven');
  });

  it('banned the same: its jobs dropped, its place on no one else\'s board, nothing asked by the hourly sweep; unbanned, its places asked again', async () => {
    const { s, p } = await setup('Geglash');
    const placed = await tierRun(s, p, 60);
    expect(queued(p)).toEqual([['place', placed]]);
    await moderate(s, 'ban', p);
    expect(jobsOf(p).map((j) => j.state)).toEqual(['dropped']);
    // A banned account places nowhere: unchecked, its row hidden.
    expect(proofRow(s, placed)).toBe('unchecked');
    expect(hiddenRow(s, placed)).toBe(1);
    expect(await ranked(s)).not.toContain(placed);
    await s.deliver();
    s.advance(31 * 60_000);
    await hourly(s.env, s.now);
    expect(s.played).toEqual([]);
    expect(queued(p)).toEqual([]);
    await moderate(s, 'unban', p);
    expect(queued(p)).toEqual([['place', placed]]);
    await s.deliver();
    expect(proofRow(s, placed)).toBe('proven');
  });

  it('an ordinary account is unchanged: its place and its sample asked as ever, and a show for one never hidden asks nothing more', async () => {
    const { s, p } = await setup('Jerhyn', { REPLAY_SAMPLE: 'all' });
    const placed = await tierRun(s, p, 60);
    const plain = await plainRun(s, p);
    const asked = jobsOf(p);
    expect(asked.map((j) => [j.reason, j.run, j.state])).toEqual([['place', placed, 'queued'], ['sample', plain, 'queued']]);
    expect(s.queue.sent).toHaveLength(2);
    await moderate(s, 'unhide', p);
    expect(jobsOf(p)).toEqual(asked);
    expect(s.queue.sent).toHaveLength(2);
    await s.deliver();
    expect(proofRow(s, placed)).toBe('proven');
    expect(await ranked(s)).toContain(placed);
  });
});

// 21 Nov, launch day: the hourly cron's checking sweep asked 500 account objects one after another, each busy with its
// players, past the cron's 15 minutes at 16:17 UTC; the cron was ended mid-way, the cursor never moved, and the next hour
// asked the same 500 again, the steps after it never run.
describe("the hourly sweep within its share of the cron's time, its cursor kept as it goes", () => {
  it('stops past SWEEP_CHECKING_MS with its cursor at the last place it asked, and the next sweep goes on from there', async () => {
    const s = server();
    const account = s.db.prepare('INSERT INTO accounts (id, created) VALUES (?, 1)');
    const row = s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, row, record) VALUES (?, ?, 'p', 'softcore', 2, 'sorceress', 1, 0, 60, ?, 'checking', '{}', '{}')");
    for (let i = 0; i < 40; i++) {
      account.run(`aslow${i}`);
      row.run(`rslow${String(i).padStart(12, '0')}`, `aslow${i}`, 1_000 + i);
    }
    s.advance(31 * 60_000);
    // Each object's answer takes a minute of the cron's wall time.
    let wall = 0;
    const clock = () => (wall += 60_000);
    const cursor = () => (s.db.prepare("SELECT value FROM settings WHERE key = 'sweep.checking-after'").get() as { value: number }).value;
    const first = await sweepChecking(s.env, s.now, clock);
    expect(first.looked).toBe(SWEEP_CHECKING_MS / 60_000);
    expect(cursor()).toBe(1_000 + first.looked - 1);
    // The next hour goes on after it.
    const second = await sweepChecking(s.env, s.now, clock);
    expect(second.looked).toBe(first.looked);
    expect(cursor()).toBe(1_000 + 2 * first.looked - 1);
  });
});


// HOR-8389: a modified client's page sends loot filter values no build of ours makes (`modSellMagic`, `modSellRare`).
// The server reads them as nothing, and notes it.
describe('a modified client: values no build of ours makes, its run replayed whole, nothing said or hidden', () => {
  async function filterSent(s: Server, p: Player, filter: Record<string, unknown>) {
    const loaded = await p.client.load('softcore');
    const answer = await s.call('POST', '/v1/save/softcore/actions', { headers: { ...p.auth, 'x-d2s-build': 'dev' }, body: { base: loaded.body.version, actions: [{ kind: 'lootFilter', filter }] } });
    expect(answer.status).toBe(200);
  }
  const modifiedLines = (s: Server, account: string) => s.db.prepare("SELECT run, reason FROM moderation WHERE action = 'modified' AND account = ?").all(account) as { run: string | null; reason: string }[];

  it("its next run is replayed whole and noted for the owner, once; the account untouched, the filter's own values kept", async () => {
    const s = server();
    const p = await player(s, 'Tail');
    await filterSent(s, p, { other: 'modSellMagic', magic: 'sell' });
    expect(modifiedLines(s, p.id)).toEqual([{ run: null, reason: 'modified client: lootFilter other modSellMagic' }]);
    const run = await plainRun(s, p);
    expect(jobsOf(p).map((j) => [j.reason, j.run])).toEqual([['flagged', run]]);
    expect(stateOf(s, p.id)).toBe('active');
    // The run after it is an ordinary one again.
    const next = await plainRun(s, p);
    expect(jobsOf(p).some((j) => j.run === next)).toBe(false);
    expect(((await p.client.load('softcore')).body.save as Save).lootFilter).toEqual({ magic: 'sell' });
  });

  it('our own filter values mark nothing', async () => {
    const s = server();
    const p = await player(s, 'Honest');
    await filterSent(s, p, { magic: 'hidesell', charm: 'keep' });
    const run = await plainRun(s, p);
    expect(modifiedLines(s, p.id)).toEqual([]);
    expect(jobsOf(p).some((j) => j.run === run)).toBe(false);
  });
});

// HOR-8414: each run's facts recorded as it ends, to calibrate the plausibility checks on proven runs before any flags.
describe("each run's facts recorded as it ends, its proof once judged (HOR-8414)", () => {
  const facts = (s: Server, run: string) => s.db.prepare('SELECT * FROM run_facts WHERE run = ?').get(run) as Record<string, any> | undefined;

  it('a Normal run: what the server measured, its proof none till a replay judges it', async () => {
    const s = server();
    const p = await player(s, 'Asheara');
    const sword = item('i-facts-sword');
    const run = await plainRun(s, p, [[sword]]);
    expect(facts(s, run)).toMatchObject({ account: p.id, mode: 'softcore', class: CLS, kind: 'run', difficulty: 'normal', tier: null, reason: 'quit', items: 1, deaths: 0, fall_seconds: null, proof: null, flags: '[]' });
    expect(facts(s, run)!.minutes).toBeCloseTo(31 / 60, 3);
    expect(facts(s, run)!.real_minutes).toBeGreaterThanOrEqual(facts(s, run)!.minutes);
  });

  it("a Terror clear: its tier, its boss's fall, and its proof once proven; a refused one's refused", async () => {
    const s = server();
    const p = await player(s, 'Natalya');
    await s.dial('hero-acts', 0);
    const run = await tierRun(s, p, 60);
    expect(facts(s, run)).toMatchObject({ kind: 'terror', tier: TIER, reason: 'won', proof: null });
    expect(facts(s, run)!.fall_seconds).toBeCloseTo(60, 0);
    await s.deliver();
    expect(facts(s, run)!.proof).toBe('proven');
    const q = await player(s, 'Cheater');
    const bad = await tierRun(s, q, 50);
    s.parting.add(bad);
    await s.deliver();
    expect(facts(s, bad)!.proof).toBe('refused');
  });

  it('gone with the account (DELETE ACCOUNT)', async () => {
    const s = server();
    const p = await player(s, 'Leaving');
    const run = await plainRun(s, p);
    expect(facts(s, run)).toBeDefined();
    expect((await s.call('DELETE', '/v1/me', { headers: p.auth })).status).toBe(200);
    expect(facts(s, run)).toBeUndefined();
  });

  it('kept 30 days, swept by the hourly cron after', async () => {
    const s = server();
    const p = await player(s, 'Fara');
    const run = await plainRun(s, p);
    await hourly(s.env, s.now + 29 * 86_400_000);
    expect(facts(s, run)).toBeDefined();
    await hourly(s.env, s.now + 31 * 86_400_000);
    expect(facts(s, run)).toBeUndefined();
  });
});

// The run start's integrity note (integrity.ts): the desktop app's app.asar check and the page's outside scripts, kept
// with the run's row and, where it says something, its facts; listed for a moderator, never refused or acted on.
describe("a run start's integrity note: kept as a signal, never refused", () => {
  const facts = (s: Server, run: string) => s.db.prepare('SELECT integrity FROM run_facts WHERE run = ?').get(run) as { integrity: string | null } | undefined;
  const kept = (p: Player, run: string) => (p.object().prepare('SELECT integrity FROM runs WHERE id = ?').get(run) as { integrity: string | null }).integrity;
  /** A start as an old client sends it (no integrity), or with `integrity` as given: its answer. */
  async function rawStart(s: Server, p: Player, integrity?: unknown) {
    const sync = await syncOf(p);
    const body = { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version: sync.version, hash: await saveHash(sync.save), ...(integrity !== undefined && { integrity }) };
    const answer = await s.call('POST', '/v1/run/softcore/start', { headers: { ...p.auth, 'x-d2s-build': 'dev' }, body });
    return { status: answer.status, body: (await answer.json()) as Record<string, any>, sync };
  }

  it("sent by the game's start and kept: its row's, and its facts' as it ends where it says something", async () => {
    const s = server();
    const p = await player(s, 'Patched');
    const run = await plainRun(s, p, [[]], { integrity: { asar: 'patched', page: ['d2_zh:V68', 'Storage.setItem', 'drawImage'] } });
    expect(JSON.parse(kept(p, run)!)).toEqual({ asar: 'patched', page: ['d2_zh:V68', 'Storage.setItem', 'drawImage'] });
    expect(JSON.parse(facts(s, run)!.integrity!)).toEqual({ asar: 'patched', page: ['d2_zh:V68', 'Storage.setItem', 'drawImage'] });
    // A note that says nothing (the app's own app.asar, no page script) is on the row alone, not in the facts.
    const q = await player(s, 'Plain');
    const plain = await plainRun(s, q, [[]], { integrity: { asar: 'ok', page: [] } });
    expect(JSON.parse(kept(q, plain)!)).toEqual({ asar: 'ok', page: [] });
    expect(facts(s, plain)).toEqual({ integrity: null });
  });

  it("an old client's start, with none, starts as ever and keeps none", async () => {
    const s = server();
    const p = await player(s, 'Old');
    const started = await rawStart(s, p);
    expect(started.status).toBe(200);
    expect(kept(p, started.body.run)).toBeNull();
    // Played and ended as ever: its facts carry none.
    const run = new OnlineRun(started.body, p.client, started.sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
    play(s, run, 31);
    await run.send();
    await run.finish('quit');
    expect(facts(s, started.body.run)).toEqual({ integrity: null });
  });

  it('a garbled or oversized note is read as none or cut, and the run starts all the same', async () => {
    const s = server();
    for (const [i, garbled] of ['patched', 42, null, ['ok'], true].entries()) {
      const p = await player(s, `Garbled${'abcde'[i]}`);
      const started = await rawStart(s, p, garbled);
      expect(started.status).toBe(200);
      expect(kept(p, started.body.run)).toBeNull();
    }
    const p = await player(s, 'Oversized');
    const page = [...Array.from({ length: 30 }, (_, i) => `name${i}-${'x'.repeat(60)}`), '<script>', 7, 'drawImage'];
    const started = await rawStart(s, p, { asar: 'rewritten', page, extra: 'y'.repeat(200) });
    expect(started.status).toBe(200);
    const note = JSON.parse(kept(p, started.body.run)!) as { asar: string; page: string[] };
    expect(note.asar).toBe('unknown');
    expect(note.page).toHaveLength(12);
    expect(note.page.every((n) => n.length <= 40 && /^[A-Za-z0-9_.:-]+$/.test(n))).toBe(true);
    expect(Object.keys(note)).toEqual(['asar', 'page']);
  });

  it("listed for a moderator (`online-mod integrity`): each noted account's latest run, a plain one's not at all", async () => {
    const s = server();
    const p = await player(s, 'Bookmarked');
    await plainRun(s, p, [[]], { integrity: { asar: 'ok', page: ['d2_zh:V68'] } });
    s.advance(60_000);
    const latest = await plainRun(s, p, [[]], { integrity: { asar: 'patched', page: [] } });
    const q = await player(s, 'Honest');
    await plainRun(s, q, [[]], { integrity: { asar: 'ok', page: [] } });
    const listed = (await s.admin('GET', '/integrity?days=1')).body as { since: number; accounts: Record<string, any>[] };
    expect(listed.accounts).toHaveLength(1);
    expect(listed.accounts[0]).toMatchObject({ account: p.id, name: 'Bookmarked', runs: 2, run: latest, mode: 'softcore', note: { asar: 'patched', page: [] } });
    // Nothing changed for either account: active, nothing in the moderation log.
    expect(listed.accounts[0].state).toBe('active');
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM moderation').get()).toEqual({ n: 0 });
    // Since a time past them: none.
    expect((await s.admin('GET', `/integrity?since=${s.now + 1}`)).body.accounts).toEqual([]);
  });
});

// HOR-8473 (22 Nov, live): 37,000 jobs waiting went round Cloudflare's queue again every 30 s to 5 minutes (a place for a
// full box each minute, a job below a place stepping aside each half minute, the background and long jobs each 5), and
// a fresh job waited behind 38,000 messages: a player's Hardcore tail 1.5 h, her hero locked. Now a job that can't play
// waits parked in D1, and a pull sends the highest ready as the places have room: the queue carries new jobs, collects
// and pulls alone.
describe('HOR-8473: the jobs waiting stay in D1, the queue carries new jobs and the room', () => {
  it('5,000 jobs waiting, the box busy: a fresh place reaches the box at once; then the backlog goes as the box has room, highest first, the queue never past it', async () => {
    const s = server();
    await s.dial('hero-acts', 0);
    seedWaiting(s, 5000);
    s.vps.busy = true;
    // No spare room: the pull sends none of them, and nothing goes round the queue.
    await s.pull();
    expect(s.queue.sent).toEqual([]);
    // A fresh place: its message is the queue's one, played on its first delivery.
    const p = await player(s, 'Akara');
    const placed = await tierRun(s, p, 60);
    expect(s.queue.sent.map((m) => (m.body as { job: string }).job.split(':')[2])).toEqual([placed]);
    await consume(s.queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.played.map((x) => x.job.run)).toEqual([placed]);
    expect(proofRow(s, placed)).toBe('proven');
    expect(s.queue.sent).toEqual([]);
    // The box free (its two slots): each pull sends what its spare room takes, highest first then oldest, and each job
    // done (each dropped here: their objects hold no such job) has the next sent. The queue holds the room, never the
    // backlog.
    s.vps.busy = false;
    await s.pull();
    const sent: { priority: number; job: string }[] = [];
    let most = 0;
    for (let i = 0; i < 600 && s.queue.sent.length; i++) {
      most = Math.max(most, s.queue.sent.length);
      const { batch } = s.queue.take(1);
      sent.push(...batch.messages.map((m) => m.body as { priority: number; job: string }));
      await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
    }
    expect(most).toBe(2);
    expect(sent).toHaveLength(600);
    const order = (s.db.prepare('SELECT job FROM replay_waiting WHERE ready IS NOT NULL ORDER BY priority DESC, asked LIMIT 1').get() as { job: string }).job;
    const waiting = (s.db.prepare('SELECT COUNT(*) AS n, MAX(priority) AS top FROM replay_waiting').get() as { n: number; top: number });
    expect(waiting.n).toBe(4400);
    // Every one sent ranks at or above every one still waiting, and they went in their order.
    expect(Math.min(...sent.map((m) => m.priority))).toBeGreaterThanOrEqual(waiting.top);
    expect(sent.map((m) => m.priority)).toEqual([...sent.map((m) => m.priority)].sort((a, b) => b - a));
    expect(sent.map((m) => m.job)).not.toContain(order);
  });

  it('a job below a place parks on its first message, unbuilt, and plays when a pull sends it; a duplicate of that first message plays nothing', async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    await s.dial('hero-acts', 0);
    const p = await player(s, 'Kashya');
    const run = await plainRun(s, p);
    const [first] = s.queue.sent.map((m) => m.body);
    s.vps.busy = true;
    await s.deliver();
    expect(s.played).toEqual([]);
    expect(s.parked().map(([r]) => r)).toEqual([run]);
    // Cloudflare delivers a message at least once: the same first message again is dropped, the job still parked.
    s.queue.sent.push({ body: first });
    await consume(s.queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.queue.sent).toEqual([]);
    expect(s.parked().map(([r]) => r)).toEqual([run]);
    // Room: the five-minute cron's pull sends it, and it's proven.
    s.vps.busy = false;
    await s.deliver();
    expect(s.played.map((x) => x.job.run)).toEqual([run]);
    expect((await p.proof(run)).truth).toBe('proven');
    expect(s.db.prepare('SELECT * FROM replay_waiting').all()).toEqual([]);
  });

  it("a job parked within PULL_GAP_MS of its isolate's last pull goes out by that pull put off, never waiting for the cron", async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    await s.dial('hero-acts', 0);
    const p = await player(s, 'Lysander');
    const runs = [await plainRun(s, p), await plainRun(s, p)];
    // The box full: the first parks and its pull finds no room; the second parks in the same moment, so its pull is
    // throttled (the first one's ran before it parked) and put off once to the window's end, as a message of its own.
    s.vps.busy = true;
    await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.parked().map(([run]) => run)).toEqual(runs);
    expect(s.queue.sent.map((m) => m.body)).toEqual([{ pull: s.now + PULL_GAP_MS }]);
    expect(s.queue.sent[0].delaySeconds).toBe(PULL_GAP_MS / 1000);
    // Room by then: the put-off pull sends both, and both play, with no cron and no verdict to pull them.
    s.vps.busy = false;
    for (let i = 0; i < 10 && s.queue.sent.length; i++) await consume(s.queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(s.played.map((x) => x.job.run).sort()).toEqual([...runs].sort());
    expect(s.parked()).toEqual([]);
  });

  it('a job lost on its way is parked by the hourly sweep and sent by its pull, once; the lost one found later plays nothing', async () => {
    const s = server({ REPLAY_SAMPLE: 'all' });
    const p = await player(s, 'Gheed');
    const run = await plainRun(s, p);
    // Pulled, then that message lost (its retries used up).
    await consume(s.queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
    const lost = s.queue.sent.splice(0);
    expect(lost.map((m) => (m.body as { pulled?: true }).pulled)).toEqual([true]);
    // Not before it's STALE_MS old: then parked, and the sweep's pull sends it.
    await hourly(s.env, s.now);
    expect(s.queue.sent).toEqual([]);
    s.advance(STALE_MS + 60_000);
    await hourly(s.env, s.now);
    expect(s.queue.sent).toHaveLength(1);
    expect(s.db.prepare('SELECT resent FROM replay_waiting').all()).toEqual([{ resent: 1 }]);
    await s.deliver();
    expect(s.played.map((x) => x.job.run)).toEqual([run]);
    s.queue.sent.push(...lost);
    await s.deliver();
    expect(s.played).toHaveLength(1);
  });
});

// 22 Nov, 21:20 CET, live: the owner's PC (4 slots) idle with nothing waiting while 41,000 jobs were parked in D1 and the
// box ran 8 of 8. 69 places were ready, 38 of them long (the box's alone, by collect): the pull filled the box's and the
// PC's room to queue with the long ones first, so the short places the PC could play were never sent it; and every job
// below a place stepped aside for the places always waiting, the PC's spare room the background's alone.
describe("the owner's PC idle while long places wait for the box (22 Nov, live)", () => {
  /** `count` places of accounts with no such job parked in D1, ready now, asked a second apart, oldest first: their jobs. */
  const seedPlaces = (s: Server, tag: string, count: number, priority: number, long: boolean) => {
    const insert = s.db.prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason, ready, long) VALUES (?, ?, 0, 'softcore', ?, ?, ?, 'place', ?, ?)");
    return Array.from({ length: count }, (_, i) => {
      const account = `a${tag}${String(i).padStart(21 - tag.length, '0')}`;
      const at = s.now - (count - i) * 1000;
      const job = `${account}:softcore:r${tag}${String(i).padStart(15 - tag.length, '0')}:1`;
      insert.run(job, account, priority, at, at, at, long ? 1 : null);
      return job;
    });
  };
  const sentJobs = (s: Server) => s.queue.sent.map((m) => (m.body as { job: string }).job);

  it("40 long places and 10 short ready, the box full: a pull sends the short ones to the PC's room, never a long one, each counted against it till taken", async () => {
    const s = server({ REPLAY_PLACE: 'url,pc,containers', REPLAY_URL_PC: 'https://pc.test', REPLAY_KEY_PC: 'pc-key' });
    // Live's: Containers' day spent, so the box's and the PC's room to queue bound the places' pull.
    await s.dial('container-seconds', 0);
    const pc = pcOf(s);
    // Its two slots and two waiting: room for four.
    pc.queue = 2;
    s.vps.full = true;
    const long = seedPlaces(s, 'Long', 40, REASONS.place + 300, true);
    const short = seedPlaces(s, 'Short', 10, REASONS.place + 200, false);
    // The long ones rank first, but only the box plays them, and it's full: the PC's room takes the short ones.
    await s.pull();
    expect(sentJobs(s)).toEqual(short.slice(0, 4));
    // On their way and untaken, they fill the PC's room: a pull now sends nothing more.
    await s.pull();
    expect(sentJobs(s)).toEqual(short.slice(0, 4));
    // Each taken (dropped here: their objects hold no such job) has the next short one sent, never a long one, and never
    // more than the PC's room on the queue.
    const sent: string[] = [];
    let most = 0;
    for (let i = 0; i < 20 && s.queue.sent.length; i++) {
      most = Math.max(most, s.queue.sent.length);
      const { batch } = s.queue.take(1);
      sent.push(...batch.messages.map((m) => (m.body as { job: string }).job));
      await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
    }
    expect(sent).toEqual(short);
    expect(most).toBe(4);
    expect(s.parked().map(([r]) => r)).toEqual(long.map((j) => j.split(':')[2]));
  });

  it('only long places ready, the PC idle: a pulled job below a place plays in the PC\'s spare room, never on the box, and is proven', async () => {
    const s = server({ REPLAY_SAMPLE: 'all', REPLAY_BACKGROUND: '0', REPLAY_PLACE: 'url,pc', REPLAY_URL_PC: 'https://pc.test', REPLAY_KEY_PC: 'pc-key' });
    await s.dial('hero-acts', 0);
    const pc = pcOf(s);
    s.vps.busy = true;
    const p = await player(s, 'Natalya');
    const run = await plainRun(s, p);
    const [first] = s.queue.sent.map((m) => m.body as ReplayMessage);
    expect(first).toMatchObject({ reason: 'sample', priority: REASONS.sample });
    seedPlaces(s, 'Long', 40, REASONS.place + 300, true);
    // Its first message parks it, and the pull that asks sends it for the PC's spare room (the box's has none).
    await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    const i = s.queue.sent.findIndex((m) => (m.body as ReplayMessage).job === first.job);
    expect(s.queue.sent[i]?.body).toMatchObject({ job: first.job, pulled: true });
    // Delivered while the long places wait for the box: it no longer steps aside for them, and plays on the PC alone.
    s.queue.sent.unshift(...s.queue.sent.splice(i, 1));
    await consume(s.queue.take(1).batch as unknown as MessageBatch<never>, s.env, () => s.now);
    expect(pc.played).toEqual([run]);
    expect(s.played.filter((x) => x.job.run === run)).toEqual([]);
    expect(s.parked().map(([r]) => r)).not.toContain(run);
    await s.deliverTimed();
    expect((await p.proof(run)).truth).toBe('proven');
    expect(s.played.filter((x) => x.job.run === run)).toEqual([]);
  });
});

describe("a refused account's new places, checked after ordinary players' (HOR-8977, the `refused-later` dial)", () => {
  // The owner's "Yes, for now" (2 Dec): accounts refused in the last day held about a fifth of the owner's PC, 75% of
  // their verdicts refusals, while ordinary players' places waited. Still checked, nobody hidden, nothing told.
  /** Akara with a refusal held for review (HOR-7725: the account stays active), her refused run's id. */
  async function refusedOnce(s: Server, seconds = 60) {
    Object.assign(s.env, { ALERT_REFUSED_RUNS: '1' });
    const p = await player(s, 'Akara');
    await s.dial('hero-acts', 0);
    const first = await tierRun(s, p, seconds);
    s.parting.add(first);
    await s.deliver();
    expect(await p.proof(first)).toMatchObject({ truth: 'refused' });
    expect(stateOf(s, p.id)).toBe('active');
    return p;
  }
  const placeOf = (p: Player, run: string) => jobsOf(p).find((j) => j.run === run && j.reason === 'place')!;

  it('on (its default): her next place goes in spare room, under every ordinary place, a top 10 one too', async () => {
    const s = server();
    const p = await refusedOnce(s);
    const later = await tierRun(s, p, 50);
    expect(placeOf(p, later)).toMatchObject({ state: 'queued', priority: SPARE_PLACE });
    expect(SPARE_PLACE).toBeLessThan(placePriority(100, 'ladder'));
    // A clean account's place, the same board's: a place's priority as ever.
    const q = await player(s, 'Kashya');
    const clean = await tierRun(s, q, 40);
    expect(placeOf(q, clean).priority).toBeGreaterThanOrEqual(REASONS.place);
  });

  it('off: her next place goes at its place as before', async () => {
    const s = server();
    const p = await refusedOnce(s);
    await s.dial('refused-later', 0);
    const later = await tierRun(s, p, 50);
    expect(placeOf(p, later).priority).toBeGreaterThanOrEqual(REASONS.place);
  });

  it('a day after her last refusal, her places go at their place again', async () => {
    const s = server();
    const p = await refusedOnce(s);
    s.advance(24 * 3_600_000 + 60_000);
    const later = await tierRun(s, p, 50);
    expect(placeOf(p, later).priority).toBeGreaterThanOrEqual(REASONS.place);
  });

  it('never under what its flags ask: a flagged place of hers goes at least as a flagged run', async () => {
    const s = server();
    const p = await refusedOnce(s, 300);
    const flagged = await tierRun(s, p, 200, TIER, true);
    expect((await p.proof(flagged)).stats.flags).toContain('regular inputs');
    expect(REASONS.flagged).toBeGreaterThan(SPARE_PLACE);
    expect(placeOf(p, flagged).priority).toBe(REASONS.flagged);
  });

  it('the hourly sweep too: her clear left unchecked that places now goes in spare room', async () => {
    const s = server();
    // Her refused clear slower than the one the sweep finds, so it's no faster best of hers.
    const p = await refusedOnce(s, 300);
    await fullBoard(s);
    const run = await tierRun(s, p, 150);
    expect(proofRow(s, run)).toBe('unchecked');
    // Ten of the hundred ahead of it hidden: it would be the 91st, whose place's priority is over SPARE_PLACE.
    s.db.prepare("UPDATE board_runs SET hidden = 1 WHERE id LIKE 'rseed%' AND time < 20").run();
    expect(placePriority(91, 'tier', TIER)).toBeGreaterThan(SPARE_PLACE);
    await hourly(s.env, s.now);
    expect(placeOf(p, run)).toMatchObject({ state: 'queued', priority: SPARE_PLACE });
    expect(proofRow(s, run)).toBe('checking');
  });
});
