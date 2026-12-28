// Proof by replay on the server (HOR-7090; the design, sections 6 and 7): what the account object queues as runs end,
// the job it hands the replay service, and what each verdict does, with the service stood in for (its real replays
// are tools/replay/check.ts's, through tests/replayService.test.ts). The game's own run client plays as in
// runs.test.ts, against the Worker's handler on fakes.ts, its logs moved to a bucket in memory.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { itemHash, judge, mostSiege, siegeBestOf, siegeReached, SIEGE_TIME_SLACK_S, type ReplayJob, type ReplayVerdict } from '../src/replayJob.ts';
import { consume, pullReplays } from '../src/replayer.ts';
import { sampleRate, flagsOf, FLAGS, luckMost, nextBanWave, silentEndWhy, honestAbove, poissonAbove, SOFT_FLAG_SETS, tierRares, TIER_RARES, TIER_SPREAD, type RunStats } from '../src/replayRules.ts';
import { rules } from '../src/rules.ts';
import { DIALS } from '../src/replayCost.ts';
import { actionTicks, cardsClosed, rhythm, stopsIn } from '../src/turnStats.ts';
import { saveHash } from '../src/saveHash.ts';
import { partsSum, type BatchCheck } from '../src/batchCheck.ts';
import { dropSessions, fakeBucket, fakeQueue, fakeTables, seedWaiting, signIn, testServer } from './fakes.ts';
import { tellState } from '../src/session.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  check: () => BatchCheck | null;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  actTail(commands: unknown[]): void;
  event(kind: string, data?: Record<string, unknown>): void;
  stop(kind: 'pause' | 'load' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  nextAct(): Promise<number | null>;
  finish(end: string): Promise<void>;
  over: Record<string, unknown> | null;
}
interface Sync {
  version: number;
  save: Save;
  readonly busy: boolean;
}

const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts', log: '../../src/game/inputLog.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun, recoverRuns, TAIL_KEY } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
  recoverRuns(client: unknown, mode: string): Promise<unknown>;
  TAIL_KEY(mode: string): string;
};
const { diffSave, applyPatch } = (await import('../../src/game/online/runPatch.ts' as string)) as { diffSave(a: unknown, b: unknown): unknown[]; applyPatch(save: unknown, ops: unknown[]): { ok: boolean; save: Save } };
const { TurnWriter } = (await import(paths.log)) as { TurnWriter: new () => { write(intent: unknown, commands?: unknown[]): void; bytes(): Uint8Array } };

const CLS = 'sorceress';
const STILL = { move: { x: 0, y: 0 } };
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

const item = (id: string, rarity = 'normal') => ({ id, base: 'Short Sword', type: 'weapon', rarity, name: 'Short Sword', level: 3, mods: [] });

/** What the stood-in replay service answers a job with: set by each test. */
let service: (job: ReplayJob) => Partial<ReplayVerdict> = () => ({});
const jobs: ReplayJob[] = [];

/** A server whose logs go to a bucket and whose replays go to the stood-in service, by URL. */
function server(sample = 'none') {
  // The build and game data the runs are played on, held as a release puts them (HOR-7464: a ticket needs them).
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const queue = fakeQueue();
  const s = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: sample });
  const before = globalThis.fetch;
  const held = new Set(['dev']);
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    const path = new URL(u).pathname;
    // It holds what it's handed, as service.ts does: staging's simulation comes as "dev.<its etag>" (HOR-7718).
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: [...held] });
    if (init.method === 'PUT' && path.startsWith('/builds/')) {
      held.add(path.slice('/builds/'.length));
      return Response.json({ ok: true });
    }
    if (path === '/replay') {
      const job = JSON.parse(String(init.body)) as ReplayJob;
      jobs.push(job);
      const verdict: ReplayVerdict = { v: 1, id: job.id, parted: null, agreed: job.acts.map((a) => a.n), died: null, items: {}, gold: 1e9, xp: 1e9, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 600, ...service(job) };
      return Response.json(verdict);
    }
    return new Response('no', { status: 404 });
  });
  /**
   * The queue delivered, as Cloudflare does, until it's empty (a retry left waiting), and as it runs dry the five-minute
   * cron's pull (HOR-8473): the jobs parked in D1 and ready now sent, as they were sent again on the queue before.
   */
  const deliver = async () => {
    for (let i = 0; i < 20; i++) {
      if (!queue.sent.length) await pullReplays(s.env, s.now, true);
      if (!queue.sent.length) break;
      const { batch } = queue.take();
      await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
    }
  };
  /**
   * The soonest job parked in D1 waited for and pulled, as the five-minute cron does (HOR-8473): what a message's retry
   * was before, Cloudflare delivering the same message again its delay on.
   */
  const pullNext = async () => {
    const at = (s.db.prepare('SELECT MIN(ready) AS at FROM replay_waiting WHERE ready IS NOT NULL').get() as { at: number | null } | undefined)?.at;
    if (at === null || at === undefined) return;
    if (at > s.now) s.advance(at - s.now);
    await pullReplays(s.env, s.now, true);
  };
  /** When each job parked in D1 is ready for a pull (HOR-8473), from `at` (the clock the consumer was given). */
  const parked = (at: number) => (s.db.prepare('SELECT ready FROM replay_waiting WHERE ready IS NOT NULL').all() as { ready: number }[]).map((r) => r.ready - at);
  /** The runs' logs in R2 (the release's simulation beside them aside). */
  const logKeys = () => [...runs.objects.keys()].filter((k) => k.startsWith('runs/'));
  return { ...s, runs, queue, deliver, pullNext, parked, logKeys };
}

async function player(mode: 'softcore' | 'hardcore' = 'softcore', sample = 'none') {
  const s = server(sample);
  const { body } = await signIn(s, `${mode}@example.com`, { session: 'bearer' });
  const token = body.session.token!;
  // `lose`: the server takes each call, and its answer is lost on the way back.
  const line = { up: true, lose: false };
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      if (!line.up) return { status: null, body: {} };
      const answer = await s.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(b !== undefined && { body: b }) });
      if (line.lose) return { status: null, body: {} };
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load(mode);
  const sync = new OnlineSync(client, mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const proof = async (run: string, whole = true) => (await (await s.call('GET', `/v1/run/${mode}/${run}`, { headers: { ...auth, ...(whole && { 'x-d2s-smoke': 'test-smoke-key' }) } })).json()) as Record<string, any>;
  const object = () => [...s.accounts.objects.entries()].find(([name]) => name.endsWith(`:${mode}`))![1];
  const rows = (sql: string) => object().storage.db.prepare(sql).all() as Record<string, any>[];
  return { server: s, token, client, sync, line, mode, proof, rows, auth };
}
type Player = Awaited<ReturnType<typeof player>>;

/** A run started, its first act's header with `header`'s fields beside the usual (the page's platform, HOR-8091). */
async function startRun(p: Player, header: Record<string, unknown> = {}, ask: Record<string, unknown> = {}) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', ...ask });
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' }, ...header });
  return run;
}

function play(p: Player, run: Run, seconds: number, turn: unknown = STILL) {
  for (let i = 0; i < seconds * 30; i++) run.turn(turn);
  p.server.advance(seconds * 1000);
}

function gain(save: Save, { xp = 0, gold = 0, items = [] as Save[] } = {}) {
  save.heroes ??= {};
  const hero = (save.heroes[CLS] ??= {});
  hero.run ??= { version: 1, cls: CLS, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
  hero.run.run.xp += xp;
  save.gold += gold;
  save.inventoryByClass[CLS] = [...(save.inventoryByClass[CLS] ?? []), ...items];
}

/**
 * A Softcore run of two acts that dies in its second: ranked, on no board (a difficulty's), replayed when sampled.
 * `later`: what its second act does to her save before her death's batch.
 */
async function rankedRun(p: Player, items: Save[] = [item('it1aaaaaaaaaaaa')], later?: (save: Save) => void, header: Record<string, unknown> = {}, ask: Record<string, unknown> = {}) {
  const run = await startRun(p, header, ask);
  play(p, run, 30);
  // A Terror tier pays only as its boss falls (HOR-8179, the Pit): he falls first.
  if (ask.kind === 'terror') run.event('boss', { act: 1, last: true, tier: ask.tier });
  gain(p.sync.save, { xp: 500, gold: 100, items });
  await run.send();
  play(p, run, 5);
  run.actTail([{ game: 'portal', args: [] }]);
  await run.nextAct();
  run.actHeader({ act: 1, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  play(p, run, 20);
  gain(p.sync.save, { xp: 200 });
  later?.(p.sync.save);
  await run.finish('death');
  return run.ticket.run as string;
}

const hashOf = (value: unknown) => itemHash(value);

// Which runs are replayed (a placing run, its hero's gear and sample, the random sample's rates) and what that costs:
// replayCost.test.ts. Here, a replayed run's job and verdict, a difficulty run in the sample.
describe('a replayed run', () => {
  it('is queued, its logs moved to R2, and proven by a replay that agrees: the logs then leave R2', async () => {
    const p = await player('softcore', 'all');
    const sword = item('it1aaaaaaaaaaaa');
    const run = await rankedRun(p, [sword]);
    // Out of the object's storage: the run's turns are in R2 now, one object.
    expect(p.rows('SELECT * FROM turns_all')).toEqual([]);
    expect(p.server.logKeys()).toEqual([expect.stringMatching(new RegExp(`^runs/a.+/softcore/${run}\\.json$`))]);
    expect(await p.proof(run, false)).toMatchObject({ run, proof: 'checking', ranked: true });
    const hash = await hashOf(sword);
    // She died where the run says: its last tick.
    const end = (job: ReplayJob) => job.batches.at(-1)!.from + job.batches.at(-1)!.count;
    service = (job) => ({ items: { [sword.id]: [hash] }, gold: 100, xp: 700, died: end(job) });
    await p.server.deliver();
    // The job: the run's start save, both acts' seeds and headers, every batch's turns and checksum, Act I's tail.
    const job = jobs.at(-1)!;
    // Its build "dev" goes to the service as the simulation last put, "dev.<its R2 etag>" (HOR-7718).
    expect(job).toMatchObject({ run, cls: CLS, kind: 'run', difficulty: 'normal', build: expect.stringMatching(/^dev\.[0-9a-f]{12}$/), data: 'abc123', upTo: 2, mode: 'softcore' });
    expect(job.acts.map((a) => [a.n, (a.header as { act: number }).act])).toEqual([
      [1, 0],
      [2, 1],
    ]);
    expect(job.acts[0].tail).toEqual([{ game: 'portal', args: [] }]);
    expect(job.batches.reduce((n, b) => n + b.count, 0)).toBe(55 * 30);
    expect(job.batches.every((b) => b.sum === 0x1234)).toBe(true);
    expect(JSON.parse(job.start).heroes?.[CLS]).toBeUndefined();
    const whole = await p.proof(run);
    expect(whole).toMatchObject({ truth: 'proven', hidden: false, archived: 2, acts: [expect.objectContaining({ act: 1, state: 'proven' }), expect.objectContaining({ act: 2, state: 'proven' })] });
    expect(whole.jobs[0]).toMatchObject({ reason: 'sample', state: 'done' });
    // Proven: R2 holds nothing of it; the player is told it's been checked, never more.
    expect(p.server.logKeys()).toEqual([]);
    expect(await p.proof(run, false)).toEqual({ run, cls: CLS, ended: expect.any(Number), reason: 'death', ranked: true, proof: 'checked' });
  });

  it("a Softcore run on 5-minute batches (HOR-8536) is proven: every batch's turns and checksum in the job, every tick once", async () => {
    const p = await player('softcore', 'all');
    const sword = item('it1aaaaaaaaaaaa');
    const run = await startRun(p);
    expect(run.ticket).toMatchObject({ every: 300_000, silence: 600_000 });
    for (let n = 0; n < 3; n++) {
      play(p, run, 300);
      if (n === 0) gain(p.sync.save, { xp: 500, gold: 100, items: [sword] });
      await run.send();
    }
    play(p, run, 12);
    await run.finish('death');
    const id = run.ticket.run as string;
    expect(await p.proof(id, false)).toMatchObject({ run: id, proof: 'checking', ranked: true });
    const hash = await hashOf(sword);
    service = (job) => ({ items: { [sword.id]: [hash] }, gold: 100, xp: 500, died: job.batches.at(-1)!.from + job.batches.at(-1)!.count });
    await p.server.deliver();
    const job = jobs.at(-1)!;
    expect(job.batches.map((b) => b.count)).toEqual([9000, 9000, 9000, 360]);
    expect(job.batches.every((b) => b.sum === 0x1234)).toBe(true);
    expect(await p.proof(id)).toMatchObject({ truth: 'proven', acts: [expect.objectContaining({ act: 1, state: 'proven' })] });
  });

  it("hands the replay each batch's check, kept only where its parts come to the batch's sum (HOR-8070)", async () => {
    // The checksum's parts and a few numbers beside each batch's sum: what a replay that parts names (batchCheck.ts).
    const p = await player('softcore', 'all');
    const parts = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const run = await startRun(p);
    run.sum = () => partsSum(parts);
    run.check = () => ({ parts, seen: { gold: 12, rng: 99 } });
    play(p, run, 30);
    await run.send();
    // A page whose parts don't come to its sum (a forged batch): the batch goes on, its check dropped.
    run.check = () => ({ parts: [9, 8, 7, 6, 5, 4, 3, 2, 1], seen: { gold: 1 } });
    play(p, run, 5);
    await run.finish('death');
    await p.server.deliver();
    const job = jobs.at(-1)!;
    expect(job.run).toBe(run.ticket.run);
    expect(job.batches[0]).toMatchObject({ sum: partsSum(parts), check: { parts, seen: { gold: 12, rng: 99 } } });
    expect(job.batches.at(-1)!.check).toBeUndefined();
  });

  it("holds its act's tail whole when two batches carry it: the end held for moves waiting, then the end (HOR-7764)", async () => {
    // SAVE AND EXIT as the boss falls, a move waiting (run.ts endHeld): the batch that brings the server to the move's save
    // carries the act's tail (the `leave` that sweeps the floor), its answer clears it, and the end goes after with the
    // clock's stop since. Kept as the last batch's alone, the replay never swept the floor the end's checksum had.
    const p = await player('softcore', 'all');
    const run = await startRun(p);
    play(p, run, 30);
    await run.send();
    play(p, run, 5);
    run.actTail([{ game: 'leave', args: [] }]);
    await run.send();
    run.stop('pause');
    await run.finish('quit');
    await p.server.deliver();
    const job = jobs.find((j) => j.run === run.ticket.run)!;
    expect(job.acts[0].tail).toEqual([
      { game: 'leave', args: [] },
      { game: 'stop', args: ['pause'] },
    ]);
  });

  it("gives a one-batch act its own end tail where the act before played no tick: a short Pit clear (HOR-8837)", async () => {
    // A Terror tier's Act I is logged and never played (its batch of no ticks); the Pit's act, cleared in under the five
    // minutes of a Softcore batch, goes in one batch carrying its header and its own end (the portal, the clock's stop).
    // Given to Act I, the replay never walked through the portal that opens the floor's chests, and refused the run.
    const p = await player('softcore', 'all');
    const run = await startRun(p);
    await run.nextAct();
    run.actHeader({ act: 1, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
    play(p, run, 150);
    run.actTail([{ game: 'exitPortal', args: [1] }]);
    run.stop('pause');
    await run.finish('quit');
    await p.server.deliver();
    const job = jobs.find((j) => j.run === run.ticket.run)!;
    expect(job.batches.map((b) => [b.act, b.count])).toEqual([
      [1, 0],
      [2, 150 * 30],
    ]);
    expect(job.acts.map((a) => [a.n, a.tail])).toEqual([
      [1, []],
      [2, [{ game: 'exitPortal', args: [1] }, { game: 'stop', args: ['pause'] }]],
    ]);
  });

  it('that played no tick, its act begun (left as Act I loaded), is dropped, never replayed nor held against her (HOR-7600)', async () => {
    const p = await player('softcore', 'all');
    const run = await startRun(p);
    // Act I's header sent, then left before its first tick (a long re-draft before it, a tab closed as it loaded).
    run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
    p.server.advance(10_000);
    await run.send();
    await run.finish('quit');
    const asked = jobs.length;
    await p.server.deliver();
    expect(jobs.length).toBe(asked);
    const whole = await p.proof(run.ticket.run as string);
    expect(whole.jobs.every((j: { state: string }) => j.state === 'dropped')).toBe(true);
    expect(whole.truth).toBeNull();
    expect(whole.marks).toMatchObject({ refused: 0, errors: 0, hidden: 0 });
  });

  it("whose start no replay plays yet (a re-draft before its first act) is held against no one: no try spent, no flag (HOR-7600)", async () => {
    const p = await player('softcore', 'all');
    const run = await rankedRun(p);
    service = () => ({ error: "the run's start re-drafts her before its first act, which no replay plays yet", unplayable: 'redraft' });
    await p.server.deliver();
    const whole = await p.proof(run);
    // Left as an error at once, its run "being checked", never refused or hidden; the account neither flagged nor counted.
    expect(whole.jobs).toEqual([expect.objectContaining({ state: 'error', tries: 0, verdict: expect.objectContaining({ unplayable: 'redraft' }) })]);
    expect(whole).toMatchObject({ truth: 'checking', hidden: false });
    expect(whole.marks).toMatchObject({ refused: 0, errors: 0, hidden: 0 });
    // No flag, but listed for the owner with other-build's (HOR-7772's red team, round 5: every later place waits on it).
    expect(p.server.db.prepare("SELECT action FROM moderation WHERE actor = 'replays'").all()).toEqual([{ action: 'unplayable' }]);
  });

  it("played on another build than the replays' simulation is held being checked, listed for the owner, never refused or flagged (HOR-7802)", async () => {
    const p = await player('softcore', 'all');
    p.server.env.ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
    const admin = async (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) =>
      (await (await p.server.call(method, `/v1/admin${path}`, { headers: { authorization: `Bearer ${p.server.env.ADMIN_KEY}` }, ...(body && { body }) })).json()) as Record<string, any>;
    const run = await rankedRun(p);
    service = () => ({ error: 'the run was played on build 2eba1a135, and this replay plays 1867e3481', unplayable: 'build' });
    await p.server.deliver();
    const whole = await p.proof(run);
    // Left as an error at once, "being checked", never refused or hidden; the account neither flagged nor counted.
    expect(whole.jobs).toEqual([expect.objectContaining({ state: 'error', tries: 0, verdict: expect.objectContaining({ unplayable: 'build' }) })]);
    expect(whole).toMatchObject({ truth: 'checking', hidden: false });
    expect(whole.marks).toMatchObject({ refused: 0, errors: 0, hidden: 0 });
    expect(p.server.db.prepare("SELECT action, run FROM moderation WHERE actor = 'replays'").all()).toEqual([{ action: 'other-build', run }]);
    // The owner's list has it; the flagged list doesn't.
    const listed = (await admin('GET', '/other-build')).runs;
    expect(listed).toEqual([expect.objectContaining({ run, mode: 'softcore', reason: expect.stringMatching(/claims .*2eba1a135/) })]);
    expect((await admin('GET', '/flagged')).accounts).toEqual([]);
    // Settled by a moderator with --unplayable (HOR-7772's red team, round 5b), it leaves the list.
    expect(await admin('POST', '/run/settle', { actor: 'test', reason: 'its claims looked at', run, account: listed[0].account, mode: 'softcore' })).toMatchObject({ error: 'unplayable' });
    expect(await admin('POST', '/run/settle', { actor: 'test', reason: 'its claims looked at', run, account: listed[0].account, mode: 'softcore', unplayable: true })).toEqual({ run, was: 'checking', accepts: expect.objectContaining({ kind: 'build', commit: '2eba1a135' }) });
    expect((await admin('GET', '/other-build')).runs).toEqual([]);
  });

  it('is refused where its replay parts: hidden from everyone but its player, the account marked, the hero replayed whole', async () => {
    const p = await player();
    // Three earlier runs of hers, none replayed: every one is replayed once one of hers fails ('full').
    const earlier: string[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await startRun(p);
      play(p, r, 31);
      await r.finish('quit');
      earlier.push(r.ticket.run as string);
    }
    p.server.env.REPLAY_SAMPLE = 'all';
    const run = await rankedRun(p);
    service = (job) => (job.run === run ? { parted: { act: 2, tick: 1200, why: "the world's checksum differs from batch 3's" }, agreed: [1] } : { items: {}, gold: 0, xp: 0 });
    await p.server.deliver();
    const whole = await p.proof(run);
    expect(whole).toMatchObject({ truth: 'refused', hidden: true, acts: [expect.objectContaining({ act: 2, state: 'refused' })] });
    expect(whole.marks).toMatchObject({ refused: 1, hidden: 1, wave: nextBanWave(p.server.now) });
    expect(whole.marks.why).toContain('checksum');
    // The answer never tells: the player sees it checked, as a proven run.
    expect(await p.proof(run, false)).toMatchObject({ proof: 'checked' });
    // The account is hidden in the directory; her earlier run is replayed whole ('full').
    const account = (await p.server.env.DB.prepare('SELECT state FROM accounts').first<{ state: string }>())!;
    expect(account.state).toBe('hidden');
    const reasons = await Promise.all(earlier.map(async (r) => (await p.proof(r)).jobs.map((j: { reason: string; state: string }) => `${j.reason} ${j.state}`)));
    expect(reasons.flat().sort()).toEqual(['full done', 'full done', 'full done']);
  });

  it("settle-run refuses a run that isn't being checked, and logs nothing: the clear behind it is the one to settle (HOR-8035)", async () => {
    const settle = async (p: Player, run: string) => {
      p.server.env.ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
      const account = (p.server.db.prepare('SELECT id FROM accounts').get() as { id: string }).id;
      const answer = await p.server.call('POST', '/v1/admin/run/settle', { headers: { authorization: `Bearer ${p.server.env.ADMIN_KEY}` }, body: { actor: 'test', reason: 'looked at', run, account, mode: 'softcore' } });
      return { status: answer.status, body: (await answer.json()) as Record<string, unknown> };
    };
    // A refused run. The lead's 15 Nov: settle-run on a player's refused run answered 200, logged a settle and changed
    // nothing, and the beta update rolled back on the clear still waiting behind it.
    const p = await player('softcore', 'all');
    const refused = await rankedRun(p);
    service = () => ({ parted: { act: 2, tick: 1200, why: "the world's checksum differs from batch 3's" }, agreed: [1] });
    await p.server.deliver();
    expect(await p.proof(refused)).toMatchObject({ truth: 'refused' });
    const told = await settle(p, refused);
    expect(told.status).toBe(409);
    expect(told.body).toMatchObject({ error: 'not_checking', was: 'refused', behind: [] });
    expect(String(told.body.message)).toMatch(/^refused: run r\S+ was refused by its replay and stays refused; settling it changes nothing/);
    expect(await p.proof(refused)).toMatchObject({ truth: 'refused' });
    expect(p.server.db.prepare("SELECT * FROM moderation WHERE action = 'settle-run'").all()).toEqual([]);
    // A proven one the same.
    const q = await player('softcore', 'all');
    const it1 = await hashOf(item('it1aaaaaaaaaaaa'));
    service = (job) => ({ items: { it1aaaaaaaaaaaa: [it1] }, died: job.batches.at(-1)!.from + job.batches.at(-1)!.count });
    const proven = await rankedRun(q);
    await q.server.deliver();
    expect(await q.proof(proven)).toMatchObject({ truth: 'proven' });
    expect(await settle(q, proven)).toMatchObject({ status: 409, body: { error: 'not_checking', was: 'proven', message: `already proven: run ${proven} ranks; nothing to settle.` } });
    expect(q.server.db.prepare("SELECT * FROM moderation WHERE action = 'settle-run'").all()).toEqual([]);
  });

  it("refused by a replay that erred (a stale simulation, HOR-7718) is replayed again by a moderator: proven, it's shown and ranks; refused again, as before", async () => {
    const p = await player('softcore', 'all');
    p.server.env.ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
    const admin = (body: Record<string, unknown>) => p.server.call('POST', '/v1/admin/run/replay-again', { headers: { authorization: `Bearer ${p.server.env.ADMIN_KEY}` }, body: { actor: 'test', reason: 'the stale simulation is fixed', ...body } });
    const run = await rankedRun(p);
    service = () => ({ parted: { act: 2, tick: 1200, why: "the world's checksum differs from batch 3's" }, agreed: [1] });
    await p.server.deliver();
    expect(await p.proof(run)).toMatchObject({ truth: 'refused', hidden: true });
    const account = p.rows('SELECT id FROM account')[0].id as string;
    // The replay's cause fixed: asked again, the run's refusal taken back while it's checked.
    const it1 = await hashOf(item('it1aaaaaaaaaaaa'));
    service = (job) => ({ items: { it1aaaaaaaaaaaa: [it1] }, died: job.batches.at(-1)!.from + job.batches.at(-1)!.count });
    const asked = await admin({ run, account, mode: 'softcore' });
    expect(asked.status).toBe(200);
    expect(await asked.json()).toMatchObject({ run, was: 'refused', jobs: 1 });
    expect(await p.proof(run)).toMatchObject({ hidden: false });
    expect(p.rows('SELECT refused FROM marks')[0]).toEqual({ refused: 0 });
    await p.server.deliver();
    const whole = await p.proof(run);
    expect(whole).toMatchObject({ truth: 'proven', hidden: false });
    expect(whole.acts.map((a: { state: string }) => a.state)).toEqual(['proven', 'proven']);
    expect(p.server.db.prepare("SELECT action, run FROM moderation WHERE action = 'replay-run'").all()).toEqual([{ action: 'replay-run', run }]);
    // A run that isn't refused has nothing to take back.
    expect(await (await admin({ run, account, mode: 'softcore' })).json()).toMatchObject({ run, was: 'proven', jobs: 0 });
  });

  it('never replayed (a death outside the sample) is asked for whole by a moderator, and proven (HOR-8136 part 3: the beta update\'s deep tiers, gate 5c)', async () => {
    const p = await player('softcore');
    p.server.env.ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
    const admin = (body: Record<string, unknown>) => p.server.call('POST', '/v1/admin/run/replay-again', { headers: { authorization: `Bearer ${p.server.env.ADMIN_KEY}` }, body: { actor: 'test', reason: 'gate 5c', ...body } });
    const run = await rankedRun(p);
    await p.server.deliver();
    // Outside the sample and with no background: nothing replays it.
    expect(await p.proof(run)).toMatchObject({ truth: null, jobs: [] });
    const account = p.rows('SELECT id FROM account')[0].id as string;
    const it1 = await hashOf(item('it1aaaaaaaaaaaa'));
    service = (job) => ({ items: { it1aaaaaaaaaaaa: [it1] }, died: job.batches.at(-1)!.from + job.batches.at(-1)!.count });
    const asked = await admin({ run, account, mode: 'softcore' });
    expect(asked.status).toBe(200);
    expect(await asked.json()).toMatchObject({ run, was: null, jobs: 1 });
    expect((await p.proof(run)).jobs).toEqual([expect.objectContaining({ reason: 'full', state: 'queued' })]);
    await p.server.deliver();
    expect(await p.proof(run)).toMatchObject({ truth: 'proven' });
    // Asked once: it has its verdict now, and nothing more is asked.
    expect(await (await admin({ run, account, mode: 'softcore' })).json()).toMatchObject({ run, was: 'proven', jobs: 0 });
  });

  it('a refusal punished logs its hide and its ban wave mark in moderation, each naming the run (HOR-8051)', async () => {
    const p = await player('softcore', 'all');
    const account = () => (p.server.db.prepare('SELECT id, state FROM accounts').get() as { id: string; state: string });
    const run = await rankedRun(p);
    service = () => ({ parted: { act: 2, tick: 1200, why: "the world's checksum differs from batch 3's" }, agreed: [1] });
    await p.server.deliver();
    expect(account().state).toBe('hidden');
    const wave = (p.server.db.prepare('SELECT wave FROM ban_waves').get() as { wave: string }).wave;
    // An account's, 16 Nov: hidden and marked for a wave with only the `refused` line to say when or why.
    const log = p.server.db.prepare("SELECT action, account, run, reason FROM moderation WHERE actor = 'replays' ORDER BY id").all() as { action: string; account: string; run: string; reason: string }[];
    // The sword its act 1 brought, which the stood-in replay never made, isn't faulted: the `refused-items` dial is off by
    // default (HOR-8171, the owner's 17 Nov; refusedItems.test.ts plays it on).
    expect(log.map((l) => l.action)).toEqual(['refused', 'hide-account', 'mark-wave']);
    for (const line of log) expect(line).toMatchObject({ account: account().id, run });
    expect(log[1].reason).toMatch(new RegExp(`^for the ban wave of ${wave}: run ${run} act 2: `));
    expect(log[2].reason).toMatch(new RegExp(`^${wave}: run ${run} act 2: `));
  });

  it("is held for review while many players are refused at once: no account hidden, no ban wave, till a moderator applies or drops it (HOR-7725)", async () => {
    const p = await player('softcore', 'all');
    p.server.env.ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
    const admin = (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) =>
      p.server.call(method, `/v1/admin${path}`, { headers: { authorization: `Bearer ${p.server.env.ADMIN_KEY}` }, ...(body && { body: { actor: 'test', reason: 'looked at', ...body } }) });
    const account = () => (p.server.db.prepare('SELECT id, state FROM accounts').get() as { id: string; state: string });
    // Another account refused by the replays in the last hour: with this one, two (the refusals alert's refused-accounts).
    p.server.db.prepare("INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?, 'replays', 'refused', 'aOtheraccount00000000x', 'softcore', 'rOther0000000000', 'run rOther act 2: checksum')").run(p.server.now - 600_000);
    const run = await rankedRun(p);
    service = () => ({ parted: { act: 2, tick: 1200, why: "the world's checksum differs from batch 3's" }, agreed: [1] });
    await p.server.deliver();
    // Refused, its run hidden from everyone else, but the account isn't hidden or marked for a wave.
    expect(await p.proof(run)).toMatchObject({ truth: 'refused', hidden: true });
    expect(account().state).toBe('active');
    expect(p.server.db.prepare('SELECT * FROM ban_waves').all()).toEqual([]);
    expect(p.rows('SELECT hidden, wave FROM marks')[0]).toEqual({ hidden: 0, wave: null });
    const held = (await (await admin('GET', '/held')).json()) as { held: { run: string; reason: string; account: string }[] };
    expect(held.held).toEqual([expect.objectContaining({ run, account: account().id, reason: expect.stringContaining('held for review') })]);
    // Applied by a moderator: hidden and marked, as any refusal; gone from the list.
    const applied = await admin('POST', '/run/apply-held', { run, account: account().id, mode: 'softcore' });
    expect(await applied.json()).toEqual({ run, held: 'applied' });
    expect(account().state).toBe('hidden');
    expect(p.server.db.prepare('SELECT * FROM ban_waves').all()).toHaveLength(1);
    // Logged as a refusal punished at once is (HOR-8051), naming the run.
    expect(p.server.db.prepare("SELECT action, run FROM moderation WHERE actor = 'replays' AND action IN ('hide-account', 'mark-wave') ORDER BY id").all()).toEqual([
      { action: 'hide-account', run },
      { action: 'mark-wave', run },
    ]);
    expect(((await (await admin('GET', '/held')).json()) as { held: unknown[] }).held).toEqual([]);
    expect((await admin('POST', '/run/drop-held', { run, account: account().id, mode: 'softcore' })).status).toBe(404);
  });

  it("is held for review where a replay erred on every try in the hour, and dropped by a moderator: nothing done to the account (HOR-7725)", async () => {
    const p = await player('softcore', 'all');
    p.server.env.ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
    p.server.db.prepare("INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?, 'replays', 'replay-error', 'aOtheraccount00000000x', 'softcore', 'rOther0000000000', 'the replay took too long')").run(p.server.now - 60_000);
    const run = await rankedRun(p);
    service = () => ({ parted: { act: 2, tick: 1200, why: "the world's checksum differs from batch 3's" }, agreed: [1] });
    await p.server.deliver();
    const id = (p.server.db.prepare('SELECT id FROM accounts').get() as { id: string }).id;
    expect((p.server.db.prepare('SELECT state FROM accounts').get() as { state: string }).state).toBe('active');
    const dropped = await p.server.call('POST', '/v1/admin/run/drop-held', { headers: { authorization: `Bearer ${p.server.env.ADMIN_KEY}` }, body: { actor: 'test', reason: 'the replay was wrong', run, account: id, mode: 'softcore' } });
    expect(await dropped.json()).toEqual({ run, held: 'dropped' });
    expect((p.server.db.prepare('SELECT state FROM accounts').get() as { state: string }).state).toBe('active');
    expect(p.server.db.prepare('SELECT * FROM ban_waves').all()).toEqual([]);
    // Nothing faulted with the `refused-items` dial off, its default (HOR-8171).
    expect(p.server.db.prepare("SELECT action FROM moderation WHERE run = ? ORDER BY id", ).all(run)).toEqual([{ action: 'refused' }, { action: 'held' }, { action: 'drop-held' }]);
  });

  it("refused again by a moderator's re-check is held while the dials hold every refusal, as a first refusal is; apply-held-run still punishes (HOR-8051)", async () => {
    const p = await player('softcore', 'all');
    p.server.env.ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
    const admin = (path: string, body: Record<string, unknown>) =>
      p.server.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${p.server.env.ADMIN_KEY}` }, body: { actor: 'test', reason: 'looked at', ...body } });
    const account = () => (p.server.db.prepare('SELECT id, state FROM accounts').get() as { id: string; state: string });
    const run = await rankedRun(p);
    service = () => ({ parted: { act: 2, tick: 1200, why: "the world's checksum differs from batch 3's" }, agreed: [1] });
    // Refused while the dials punished at once: hidden and marked; a moderator gives the account back.
    await p.server.deliver();
    expect(account().state).toBe('hidden');
    expect((await admin('/account/unhide', { account: account().id })).status).toBe(200);
    expect(account().state).toBe('active');
    expect(p.server.db.prepare('SELECT * FROM ban_waves').all()).toEqual([]);
    // The beta's dials since: every refusal held. The moderator's re-check (`replay-run`) refuses again (a player's, 16 Nov:
    // a replay crash of ours, HOR-8079): held for review, the account left active and unmarked.
    p.server.env.ALERT_REFUSED_RUNS = '1';
    p.server.advance(2 * 3_600_000);
    const since = (p.server.db.prepare('SELECT MAX(id) AS id FROM moderation').get() as { id: number }).id;
    expect(await (await admin('/run/replay-again', { run, account: account().id, mode: 'softcore' })).json()).toMatchObject({ run, was: 'refused', jobs: 1 });
    await p.server.deliver();
    expect(await p.proof(run)).toMatchObject({ truth: 'refused', hidden: true });
    expect(account().state).toBe('active');
    expect(p.server.db.prepare('SELECT * FROM ban_waves').all()).toEqual([]);
    // The sword its act 1 brought, which the stood-in replay never made: its fault lifted as the account was shown again,
    // and laid again by the new refusal (HOR-8171).
    expect(p.server.db.prepare("SELECT action FROM moderation WHERE actor = 'replays' AND id > ? ORDER BY id").all(since)).toEqual([{ action: 'refused' }, { action: 'held' }]);
    // The one path that punishes on a moderator's word: apply-held-run.
    expect(await (await admin('/run/apply-held', { run, account: account().id, mode: 'softcore' })).json()).toEqual({ run, held: 'applied' });
    expect(account().state).toBe('hidden');
    expect(p.server.db.prepare('SELECT * FROM ban_waves').all()).toHaveLength(1);
  });

  it("refused again by a moderator's re-check with the hold off is punished as any refusal (HOR-8051)", async () => {
    const p = await player('softcore', 'all');
    p.server.env.ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
    const admin = (path: string, body: Record<string, unknown>) =>
      p.server.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${p.server.env.ADMIN_KEY}` }, body: { actor: 'test', reason: 'looked at', ...body } });
    const account = () => (p.server.db.prepare('SELECT id, state FROM accounts').get() as { id: string; state: string });
    // Held at first (every refusal held), and dropped by a moderator: nothing done to the account.
    p.server.env.ALERT_REFUSED_RUNS = '1';
    const run = await rankedRun(p);
    service = () => ({ parted: { act: 2, tick: 1200, why: "the world's checksum differs from batch 3's" }, agreed: [1] });
    await p.server.deliver();
    expect(await (await admin('/run/drop-held', { run, account: account().id, mode: 'softcore' })).json()).toEqual({ run, held: 'dropped' });
    expect(account().state).toBe('active');
    // The hold off, an hour and more later: the re-check refuses again, and punishes as a first refusal would.
    delete p.server.env.ALERT_REFUSED_RUNS;
    p.server.advance(2 * 3_600_000);
    await admin('/run/replay-again', { run, account: account().id, mode: 'softcore' });
    await p.server.deliver();
    expect(account().state).toBe('hidden');
    expect(p.server.db.prepare('SELECT * FROM ban_waves').all()).toHaveLength(1);
    expect(p.server.db.prepare("SELECT action FROM moderation WHERE actor = 'replays' AND run = ? ORDER BY id").all(run).map((r: any) => r.action)).toEqual(['refused', 'held', 'refused', 'hide-account', 'mark-wave']);
  });

  it('is refused where a batch brought an item its replay never made (a forged item)', async () => {
    const p = await player('softcore', 'all');
    const forged = item('forgedaaaaaaaaa', 'unique');
    const run = await rankedRun(p, [forged]);
    // The replay agrees with every checksum, and made no such item.
    service = (job) => ({ items: {}, gold: 100, xp: 700, died: job.batches.at(-1)!.from + job.batches.at(-1)!.count });
    await p.server.deliver();
    const whole = await p.proof(run);
    expect(whole.truth).toBe('refused');
    expect(whole.jobs[0].verdict.judged).toMatchObject({ kind: 'refused', act: 1, why: `item ${forged.id} was never made as claimed` });
  });
});

describe("an essence stack's size (HOR-7090)", () => {
  it('a stack her pickups grew is proven where the replay grew it the same; one claimed past them is refused', async () => {
    const { makeEssence, TERROR_ESSENCE } = (await import('../../src/game/items.ts' as string)) as { makeEssence(level: number, count: number, base: string): Save; TERROR_ESSENCE: string };
    for (const claimed of [3, 4]) {
      const p = await player('softcore', 'all');
      // A Terror tier's run, where essences drop (HOR-8171: a run outside Terror finds none): at tier 50 its one boss pays
      // 4 at most (HOR-8179: no other source), so a forged stack of 4 passes the batches and its replay refuses it.
      await p.server.call('POST', '/v1/save/softcore/smoke-terror', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: 50 } });
      const stack = { ...makeEssence(40, 2, TERROR_ESSENCE), id: 'stackaaaaaaaaaa' };
      // Two essences found as the boss fell; one more picked up into the stack in Act II, or a modded game's two.
      const run = await rankedRun(p, [{ ...stack }], (save) => (save.inventoryByClass[CLS].find((it: Save) => it.id === stack.id).count = claimed), {}, { kind: 'terror', difficulty: 'hell', tier: 50 });
      expect(p.rows('SELECT act, id FROM items_all ORDER BY act')).toEqual([
        { act: 1, id: stack.id },
        { act: 2, id: stack.id },
      ]);
      // The replay picked up the same: the stack at 2, then at 3.
      const made = [await hashOf({ ...stack, count: 2 }), await hashOf({ ...stack, count: 3 })];
      service = (job) => ({ items: { [stack.id]: made }, gold: 100, xp: 700, died: job.batches.at(-1)!.from + job.batches.at(-1)!.count });
      await p.server.deliver();
      const whole = await p.proof(run);
      if (claimed === 3) expect(whole.truth, JSON.stringify(whole.jobs[0]?.verdict?.judged)).toBe('proven');
      else expect(whole.jobs[0].verdict.judged).toMatchObject({ kind: 'refused', act: 2, why: `item ${stack.id} was never made as claimed` });
    }
  });

  it("is in the item's hash: a stack's size tells two versions apart, where it lies never does", async () => {
    const stack = { id: 'stackaaaaaaaaaa', base: 'Burning Essence of Terror', type: 'essence', rarity: 'normal', name: 'Burning Essence of Terror', level: 40, mods: [], count: 3 };
    expect(await hashOf({ ...stack, count: 4 })).not.toBe(await hashOf(stack));
    expect(await hashOf({ ...stack, at: { x: 5, y: 1 } })).toBe(await hashOf({ ...stack, at: { x: 0, y: 0 } }));
  });
});

describe('save actions mid-run', () => {
  const syncOf = (p: Player) => p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean; error?: string }; flush(): Promise<void>; save: Save; version: number };

  it("an item found since the last batch, worn mid-run, stays hers: the run's next batch carries the move", async () => {
    const p = await player();
    const run = await startRun(p);
    play(p, run, 30);
    await run.send();
    // Found after the batch, then worn from the character screen: the server hasn't heard of it yet.
    const sword = item('sword1aaaaaaaaaa');
    play(p, run, 5);
    gain(p.sync.save, { items: [sword] });
    const worn = syncOf(p).act({ kind: 'equip', cls: CLS, owner: 'hero', item: sword.id, stash: false });
    expect(worn.ok).toBe(true);
    await syncOf(p).flush();
    // Sent alone it was refused and the server's save put back in the copy, the sword gone from it.
    expect(JSON.stringify(p.sync.save.equippedByClass?.[CLS] ?? {})).toContain(sword.id);
    play(p, run, 5);
    await run.send();
    const server = (await (await p.server.call('GET', '/v1/save/softcore', { headers: p.auth })).json()) as Save;
    expect(JSON.stringify(server.save.equippedByClass?.[CLS] ?? {})).toContain(sword.id);
    expect(server.hash).toBe(await saveHash(p.sync.save));
  });

  it("a move mid-run waits while the run's batch gets no answer: nothing refused, the item hers, then it goes", async () => {
    const p = await player();
    const run = await startRun(p);
    play(p, run, 30);
    await run.send();
    const sword = item('sword2aaaaaaaaaa');
    play(p, run, 5);
    gain(p.sync.save, { items: [sword] });
    // The run's calls get no answer (a slow or flaky connection); the save's still do.
    const r = run as unknown as { client: Record<string, unknown> };
    const client = r.client;
    r.client = { ...client, runBatch: async () => ({ status: null, body: {} }) };
    expect(syncOf(p).act({ kind: 'equip', cls: CLS, owner: 'hero', item: sword.id, stash: false }).ok).toBe(true);
    for (let i = 0; i < 6; i++) await syncOf(p).flush();
    // Sent anyway, it was refused (the server never heard of the sword) and the server's save put back took it from her.
    expect(JSON.stringify(p.sync.save.equippedByClass?.[CLS] ?? {})).toContain(sword.id);
    let server = (await (await p.server.call('GET', '/v1/save/softcore', { headers: p.auth })).json()) as Save;
    expect(JSON.stringify(server.save)).not.toContain(sword.id);
    expect(p.sync.busy).toBe(true);
    // The connection back: the run's batch goes, then the move.
    r.client = client;
    await run.send();
    for (let i = 0; i < 6 && p.sync.busy; i++) await syncOf(p).flush();
    server = (await (await p.server.call('GET', '/v1/save/softcore', { headers: p.auth })).json()) as Save;
    expect(JSON.stringify(server.save.equippedByClass?.[CLS] ?? {})).toContain(sword.id);
    expect(server.hash).toBe(await saveHash(p.sync.save));
    expect(p.rows('SELECT state FROM runs')[0]).toMatchObject({ state: 'open' });
  });

  it('an item found since the last batch, picked up and put back mid-run, keeps the run going, the item once', async () => {
    const p = await player();
    const run = await startRun(p);
    play(p, run, 30);
    await run.send();
    const ring = { ...item('ring2aaaaaaaaaaa', 'rare'), base: 'Ring', type: 'ring', at: { x: 0, y: 0 } };
    play(p, run, 5);
    gain(p.sync.save, { items: [ring] });
    expect(syncOf(p).act({ kind: 'pickUp', cls: CLS, item: ring.id, from: { grid: 'inventory', x: 0, y: 0 } }).ok).toBe(true);
    expect(syncOf(p).act({ kind: 'putBack' }).ok).toBe(true);
    await syncOf(p).flush();
    play(p, run, 5);
    await run.send();
    expect(p.rows('SELECT state, reason, why FROM runs')[0]).toMatchObject({ state: 'open' });
    const server = (await (await p.server.call('GET', '/v1/save/softcore', { headers: p.auth })).json()) as Save;
    expect(JSON.stringify(server.save).split(ring.id).length - 1).toBe(1);
    expect(server.hash).toBe(await saveHash(p.sync.save));
  });

  it("moves mid-run with the run's own writes between them (gear dropped to the floor) go in order, nothing put back", async () => {
    const p = await player();
    const run = await startRun(p);
    play(p, run, 30);
    const a = { ...item('ring3aaaaaaaaaaa', 'rare'), base: 'Ring', type: 'ring', at: { x: 0, y: 0 } };
    const b = { ...item('ring4aaaaaaaaaaa', 'rare'), base: 'Ring', type: 'ring', at: { x: 1, y: 0 } };
    gain(p.sync.save, { items: [a, b] });
    await run.send();
    const s = syncOf(p);
    play(p, run, 5);
    // Picked up and dropped to the floor (Game.ts dropHeld: the copy's hand emptied, a run write), then the next one.
    expect(s.act({ kind: 'pickUp', cls: CLS, item: a.id, from: { grid: 'inventory', x: 0, y: 0 } }).ok).toBe(true);
    delete p.sync.save.cursor;
    expect(s.act({ kind: 'pickUp', cls: CLS, item: b.id, from: { grid: 'inventory', x: 1, y: 0 } }).ok).toBe(true);
    delete p.sync.save.cursor;
    for (let i = 0; i < 6; i++) await s.flush();
    // Sent as one request the second pick-up was refused (her hand still full on the server), and the server's save
    // put back over the copy brought the first ring back to her bag.
    expect(JSON.stringify(p.sync.save)).not.toContain(a.id);
    expect(JSON.stringify(p.sync.save)).not.toContain(b.id);
    play(p, run, 5);
    await run.send();
    expect(p.rows('SELECT state, reason, why FROM runs')[0]).toMatchObject({ state: 'open' });
    const server = (await (await p.server.call('GET', '/v1/save/softcore', { headers: p.auth })).json()) as Save;
    expect(JSON.stringify(server.save)).not.toContain(a.id);
    expect(server.hash).toBe(await saveHash(p.sync.save));
  });

  it("a run that takes off the last thing worn leaves the save's records in place, emptied", () => {
    const before = { gold: 5, equippedByClass: { [CLS]: { body: { id: 'body1aaaaaaaaaaa', base: 'Quilted Armor', mods: [] } } } };
    const after = { gold: 5, equippedByClass: { [CLS]: {} } };
    const patched = applyPatch(before, diffSave(before, after));
    expect(patched.ok).toBe(true);
    // Pruned whole, `equippedByClass` went and the next page's game broke reading it.
    expect((patched.save as Record<string, unknown>).equippedByClass).toBeTruthy();
  });

  it('a hand emptied mid-run leaves no husk in the server’s save (the next page would break on it)', () => {
    const before = { gold: 5, cursor: { cls: CLS, item: { id: 'held1aaaaaaaaaaa', base: 'Short Sword', mods: [] }, from: { grid: 'inventory', x: 1, y: 2 } } };
    const after = { gold: 5 };
    const patched = applyPatch(before, diffSave(before, after));
    expect(patched.ok).toBe(true);
    expect(patched.save).toEqual({ gold: 5 });
  });

  it("a bank made with no card banished keeps its empty lists in the server's save; one from before is mended as it loads (HOR-7458)", async () => {
    const p = await player();
    const run = await startRun(p);
    play(p, run, 30);
    const build = { level: 1, skills: [], passives: {}, banished: [], attributes: { strength: 10, dexterity: 25, vitality: 10, energy: 35 }, trees: [0, 0, 0], rerolls: 0, skips: 0, banishes: 0, history: [] };
    const kept = { version: 1, cls: CLS, difficulty: 'normal', act: 5, time: 30, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, build, hero: { revives: 0 }, world: { kills: 0, belt: null } };
    (p.sync.save as Record<string, any>).heroes = { [CLS]: { kept } };
    await run.send();
    expect(p.rows('SELECT state FROM runs')[0]).toMatchObject({ state: 'open' });
    const load = async () => (await (await p.server.call('GET', '/v1/save/softcore', { headers: p.auth })).json()) as Save;
    const served = await load();
    expect(served.save.heroes[CLS].kept).toEqual(kept);
    // As the old diff left a bank on staging: its empty lists and records never sent. Read back whole, the same hash.
    p.rows(`UPDATE save SET data = json_remove(data, '$.heroes.${CLS}.kept.build.banished', '$.heroes.${CLS}.kept.build.passives', '$.heroes.${CLS}.kept.run.pendingChests')`);
    expect(JSON.parse(p.rows('SELECT data FROM save')[0].data).heroes[CLS].kept.build.banished).toBeUndefined();
    const mended = await load();
    expect(mended.save.heroes[CLS].kept).toEqual(kept);
    expect(mended.hash).toBe(served.hash);
  });

  it("Charsi's window mid-run rolls her wares on the server, and the run's next batch is taken (HOR-7725: Baal's screen)", async () => {
    const p = await player('softcore', 'all');
    const s = syncOf(p);
    const run = await startRun(p);
    play(p, run, 30);
    gain(p.sync.save, { gold: 200 });
    await run.send();
    // Baal falls (the last boss: Nightmare opens in her copy), then his screen's Charsi's wares: what her window shows that
    // isn't rolled yet, before any batch carried his fall.
    play(p, run, 5);
    gain(p.sync.save, { gold: 100 });
    run.event('boss', { last: true });
    p.sync.save.unlocked = { ...(p.sync.save.unlocked ?? {}), [CLS]: 'nightmare' };
    s.act({ kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: false });
    for (let i = 0; i < 5; i++) await s.flush();
    play(p, run, 10);
    gain(p.sync.save, { gold: 50 });
    await run.send();
    const r = p.rows('SELECT state, reason, why FROM runs')[0];
    expect(r).toMatchObject({ state: 'open' });
    const server = (await (await p.server.call('GET', '/v1/save/softcore', { headers: p.auth })).json()) as Save;
    expect(server.hash).toBe(await saveHash(p.sync.save));
  });

  it("a roll asked just before SAVE AND EXIT, answered after the end was taken, goes with the end: the run never refused (HOR-7725)", async () => {
    const p = await player('softcore', 'all');
    const s = syncOf(p);
    const run = await startRun(p);
    play(p, run, 30);
    gain(p.sync.save, { gold: 200 });
    await run.send();
    play(p, run, 5);
    // Baal's screen's Charsi's wares (or a smith's window): her gamble rolled by the server, then SAVE AND EXIT at once,
    // the roll's answer still on its way as the end is taken.
    expect(s.act({ kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: false }).error).toBe('pending');
    await run.finish('quit');
    for (let i = 0; i < 5; i++) await s.flush();
    expect(p.rows('SELECT state, reason, why FROM runs')[0]).toMatchObject({ state: 'ended', reason: 'quit', why: null });
    const server = (await (await p.server.call('GET', '/v1/save/softcore', { headers: p.auth })).json()) as Save;
    expect(server.save.gambleByClass?.[CLS]?.length).toBeGreaterThan(0);
  });

  it("a roll mid-run goes after the run's batch, and its seed and stamp go with the run to its replay", async () => {
    const p = await player('softcore', 'all');
    await p.server.call('POST', '/v1/save/softcore/smoke-gold', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { gold: 50_000 } });
    // Charsi's gamble shown in the camp (its wares rolled by the server), the copy brought to the server's save.
    let loaded = (await (await p.server.call('GET', '/v1/save/softcore', { headers: p.auth })).json()) as Save;
    await p.server.call('POST', '/v1/save/softcore/actions', { headers: p.auth, body: { base: loaded.version, actions: [{ kind: 'shopShown', cls: CLS, stock: false, imbue: false, gamble: true, akara: false }] } });
    loaded = (await (await p.server.call('GET', '/v1/save/softcore', { headers: p.auth })).json()) as Save;
    const s = syncOf(p);
    for (const key of Object.keys(s.save)) delete s.save[key];
    Object.assign(s.save, loaded.save);
    s.version = loaded.version;
    const run = await startRun(p);
    play(p, run, 30);
    await run.send();
    // Gold found since the batch, then a gamble at the act's smith.
    play(p, run, 5);
    gain(p.sync.save, { gold: 300 });
    const ware = (p.sync.save.gambleByClass?.[CLS] ?? [])[0];
    expect(ware).toBeTruthy();
    expect(s.act({ kind: 'gamble', cls: CLS, item: ware.id }).error).toBe('pending');
    for (let i = 0; i < 5; i++) await s.flush();
    // The batch went first (the server's save had her gold), then the gamble, applied with the server's seed.
    const kept = p.rows('SELECT key, seed, stamp FROM actions_all');
    expect(kept).toEqual([{ key: expect.stringContaining('"gamble"'), seed: expect.any(Number), stamp: expect.any(Number) }]);
    expect(p.rows("SELECT batches FROM runs")[0].batches).toBe(2);
    const server = (await (await p.server.call('GET', '/v1/save/softcore', { headers: p.auth })).json()) as Save;
    expect(server.hash).toBe(await saveHash(p.sync.save));
    play(p, run, 5);
    await run.finish('quit');
    service = () => ({ items: {}, gold: 1e9, xp: 1e9 });
    await p.server.deliver();
    expect(jobs.at(-1)!.actions).toEqual([{ key: kept[0].key, seed: kept[0].seed, stamp: kept[0].stamp }]);
  });
});

describe('a Hardcore tail', () => {
  async function lockedHero(p: Player) {
    const run = await startRun(p);
    play(p, run, 10);
    gain(p.sync.save, { xp: 100, items: [item('hc1aaaaaaaaaaaa')] });
    await run.send();
    p.line.up = false;
    play(p, run, 8);
    await run.send();
    play(p, run, 70);
    await p.server.fireAlarms({ silence: true });
    p.line.up = true;
    await recoverRuns(p.client, 'hardcore');
    return run.ticket.run as string;
  }

  it("reaches the box at once behind 5,000 jobs waiting, the box busy: its message the queue's one, first on the box (HOR-8473)", async () => {
    const p = await player('hardcore');
    // 22 Nov, live: 37,000 jobs waiting went round the queue again every 30 s to 5 minutes, and a player's tail sat 1.5 h
    // behind 38,000 messages. Now they wait in D1, parked; the box's four slots playing, none has room.
    seedWaiting(p.server, 5000);
    const before = globalThis.fetch;
    const firsts: boolean[] = [];
    vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
      const u = String(url);
      if (u === 'https://replay.test/health') return Response.json({ ...((await (await before(url as string, init)).json()) as object), running: 4, waiting: 0, workers: 4, queue: 4, spareJobs: true, firstJobs: true });
      if (u === 'https://replay.test/replay') firsts.push(new Headers(init.headers).get('x-d2s-first') === '1');
      return before(url as string, init);
    });
    await pullReplays(p.server.env, p.server.now, true);
    expect(p.server.queue.sent).toEqual([]);
    // Her tail comes: its message is the queue's one, nothing waiting ahead of it.
    const run = await lockedHero(p);
    expect(p.server.queue.sent.map((m) => (m.body as { job: string }).job)).toEqual([expect.stringMatching(/:tail$/)]);
    const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
    service = () => ({ died: null, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    const { batch } = p.server.queue.take();
    await consume(batch as unknown as MessageBatch<never>, p.server.env, () => p.server.now);
    // Played on its first delivery, ahead of every job waiting on the box, and she's free.
    expect(firsts).toEqual([true]);
    expect(await p.proof(run)).toMatchObject({ replay: 'alive', truth: 'proven' });
    expect(await lockedNow(p)).toEqual([]);
    // The backlog still waits in D1, none sent: the box has no spare room for it.
    expect(p.server.queue.sent).toEqual([]);
    expect(p.server.db.prepare('SELECT COUNT(*) AS n FROM replay_waiting WHERE ready IS NOT NULL').get()).toEqual({ n: 5000 });
  });

  it('is replayed at once: she died in it, so she is buried and unlocked', async () => {
    const p = await player('hardcore');
    const run = await lockedHero(p);
    expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
    expect((await p.proof(run)).jobs).toEqual([expect.objectContaining({ reason: 'tail', state: 'queued' })]);
    // The tail went to R2 beside the run's logs.
    expect(p.server.logKeys().sort()).toEqual([expect.stringMatching(/\.json$/), expect.stringMatching(/\.tail\.json$/)].sort());
    const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
    service = (job) => ({ died: job.batches.at(-1)!.from + 30, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    await p.server.deliver();
    const job = jobs.at(-1)!;
    expect(job.id.endsWith(':tail')).toBe(true);
    expect(job.batches.at(-1)).toMatchObject({ sum: null, from: 10 * 30, count: 8 * 30 });
    const whole = await p.proof(run);
    expect(whole).toMatchObject({ replay: 'died' });
    expect(whole.locked).toBeUndefined();
    const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
    // Buried as her death buries her (meta.ts buryHero): her record and what she carried gone with her.
    expect(save.save.heroes?.[CLS]).toBeUndefined();
    expect(save.save.inventoryByClass?.[CLS]).toBeUndefined();
    const state = (await (await p.server.call('GET', '/v1/run/hardcore', { headers: p.auth })).json()) as Save;
    expect(state.locked).toEqual([]);
  });

  it("of a run refused at a batch (HOR-7603): a forged batch as she dies doesn't save her, her tail's replay buries her", async () => {
    const p = await player('hardcore');
    const run = await startRun(p);
    play(p, run, 10);
    gain(p.sync.save, { xp: 100, items: [item('hc1aaaaaaaaaaaa')] });
    await run.send();
    play(p, run, 5);
    // The batch a modded game sends as she's about to die: refused, and her tail goes with the answer.
    (p.sync.save as Save).pandemonium = { pk1: ['forgedkeyaaaaaaa'] };
    await run.send();
    const id = run.ticket.run as string;
    expect(await p.proof(id)).toMatchObject({ reason: 'refused', locked: true, replay: 'tail' });
    expect((await p.proof(id)).jobs).toEqual([expect.objectContaining({ reason: 'tail', state: 'queued' })]);
    const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
    service = (job) => ({ died: job.batches.at(-1)!.from + 60, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    await p.server.deliver();
    expect(jobs.at(-1)!.batches.at(-1)).toMatchObject({ sum: null, from: 10 * 30, count: 5 * 30 });
    const whole = await p.proof(id);
    expect(whole).toMatchObject({ replay: 'died' });
    expect(whole.locked).toBeUndefined();
    const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
    expect(save.save.heroes?.[CLS]).toBeUndefined();
    expect(save.save.inventoryByClass?.[CLS]).toBeUndefined();
  });

  it("whose verdict's follow-up fails (D1's ladder write) is finished by the account's next call: buried and unlocked, never locked for good (HOR-7725)", async () => {
    const p = await player('hardcore');
    const run = await lockedHero(p);
    const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
    service = (job) => ({ died: job.batches.at(-1)!.from + 30, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    // D1 refuses the ladder's writes as the verdict comes (her row before her burial): the verdict call fails.
    const db = p.server.env.DB as unknown as { prepare: (sql: string) => unknown };
    const prepare = db.prepare;
    db.prepare = (sql: string) => {
      if (/board_heroes/.test(sql)) throw new Error('D1_ERROR: Network connection lost.');
      return prepare(sql);
    };
    await p.server.deliver();
    db.prepare = prepare;
    // The player's next look at the camp, or the object's alarm, finishes what the verdict began.
    await p.client.load('hardcore');
    const whole = await p.proof(run);
    expect(whole).toMatchObject({ replay: 'died' });
    expect(whole.locked).toBeUndefined();
    const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
    expect(save.save.heroes?.[CLS]).toBeUndefined();
    expect(((await (await p.server.call('GET', '/v1/run/hardcore', { headers: p.auth })).json()) as Save).locked).toEqual([]);
    // Her ladder row says she fell.
    expect(p.server.db.prepare('SELECT dead FROM board_heroes').all()).toEqual([expect.objectContaining({ dead: expect.anything() })]);
  });

  it("stored while R2 fails is archived and replayed once it's back: sent again by the page, never answered stored and left locked (HOR-7725)", async () => {
    const p = await player('hardcore');
    const run = await startRun(p);
    play(p, run, 10);
    gain(p.sync.save, { xp: 100, items: [item('hc1aaaaaaaaaaaa')] });
    await run.send();
    p.line.up = false;
    play(p, run, 8);
    await run.send();
    play(p, run, 70);
    await p.server.fireAlarms({ silence: true });
    p.line.up = true;
    // The next page sends her tail while R2 refuses writes: stored in the object, its archive and its replay not asked.
    const put = p.server.runs.put;
    p.server.runs.put = async () => {
      throw new Error('R2 is down');
    };
    await recoverRuns(p.client, 'hardcore');
    p.server.runs.put = put;
    // The page after (which drops its tail once the server says it has it) and the player's look at the camp.
    await recoverRuns(p.client, 'hardcore');
    await p.client.load('hardcore');
    expect(p.server.queue.sent.map((m) => (m.body as { job: string }).job)).toEqual([expect.stringMatching(/:tail$/)]);
    expect(p.server.logKeys().some((k) => k.endsWith('.tail.json'))).toBe(true);
    const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
    service = () => ({ died: null, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    await p.server.deliver();
    expect(await p.proof(run.ticket.run as string)).toMatchObject({ replay: 'alive' });
    expect(((await (await p.server.call('GET', '/v1/run/hardcore', { headers: p.auth })).json()) as Save).locked).toEqual([]);
  });

  it("buries her while another hero's run is under way: that run plays on, never refused for the burial (HOR-7725)", async () => {
    const p = await player('hardcore');
    const locked = await lockedHero(p);
    // While her tail waits for its replay, the player plays another hero.
    const other = 'barbarian';
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: other, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    expect(ticket.refused).toBeUndefined();
    const ended = vi.fn();
    const run = new OnlineRun(ticket, p.client, p.sync, { ended, trouble: vi.fn() }, () => p.server.now);
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
    play(p, run, 10);
    const save = p.sync.save;
    save.heroes[other] ??= {};
    save.heroes[other].run ??= { version: 1, cls: other, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
    save.gold += 40;
    await run.send();
    // Her tail's replay: she died in it, and she's buried.
    const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
    service = (job) => ({ died: job.batches.at(-1)!.from + 30, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    await p.server.deliver();
    // She stays locked while the other run is under way: her burial waits for its end.
    expect(await p.proof(locked)).toMatchObject({ locked: true });
    // The other hero's run plays on and ends kept.
    play(p, run, 10);
    save.gold += 40;
    await run.send();
    await run.finish('quit');
    expect(ended).toHaveBeenCalledWith(expect.objectContaining({ reason: 'quit' }));
    const runs = p.rows('SELECT cls, reason, why FROM runs ORDER BY started');
    expect(runs.at(-1)).toMatchObject({ cls: other, reason: 'quit' });
    // The camp's next call buries her.
    await p.client.load('hardcore');
    expect(await p.proof(locked)).toMatchObject({ replay: 'died' });
    const after = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
    expect(after.save.heroes?.[CLS]).toBeUndefined();
    expect(after.save.heroes?.[other]).toBeTruthy();
  });

  it("is replayed at once: she lived through it, so she's unlocked as she was", async () => {
    const p = await player('hardcore');
    const run = await lockedHero(p);
    const before = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
    const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
    service = () => ({ died: null, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    await p.server.deliver();
    expect(await p.proof(run)).toMatchObject({ replay: 'alive' });
    const after = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
    expect(after.save).toEqual(before.save);
    expect(((await (await p.server.call('GET', '/v1/run/hardcore', { headers: p.auth })).json()) as Save).locked).toEqual([]);
  });

  /** The account hidden by a moderator (moderation.ts setState, HOR-7592): D1's state, then both objects told. */
  async function hideAccount(p: Player) {
    const account = p.server.db.prepare('SELECT id, created, auth_v FROM accounts').get() as { id: string; created: number; auth_v: number };
    p.server.db.prepare("UPDATE accounts SET state = 'hidden', auth_v = auth_v + 1").run();
    await tellState(p.server.env, account, 'hidden', account.auth_v + 1, p.server.now);
  }
  const lockedOf = async (p: Player) => ((await (await p.server.call('GET', '/v1/run/hardcore', { headers: p.auth })).json()) as Save).locked;

  it('of an account hidden since it was asked is played all the same, and she is unlocked: no hero waits for a replay that never comes (HOR-8434)', async () => {
    const p = await player('hardcore');
    const run = await lockedHero(p);
    await hideAccount(p);
    expect(p.rows('SELECT state FROM auth_state')).toEqual([{ state: 'hidden' }]);
    // Her tail's job alone is kept as the account's are dropped.
    expect((await p.proof(run)).jobs).toEqual([expect.objectContaining({ reason: 'tail', state: 'queued' })]);
    const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
    service = () => ({ died: null, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    await p.server.deliver();
    expect(await p.proof(run)).toMatchObject({ replay: 'alive' });
    expect((await p.proof(run)).locked).toBeUndefined();
    expect(await lockedOf(p)).toEqual([]);
  });

  it('of a hidden account is asked and played as any, and buries her where she died: the tail rule holds while nothing else is replayed (HOR-8434)', async () => {
    const p = await player('hardcore', 'all');
    await hideAccount(p);
    const run = await lockedHero(p);
    expect((await p.proof(run)).jobs).toEqual([expect.objectContaining({ reason: 'tail', state: 'queued' })]);
    expect(p.server.queue.sent.map((m) => (m.body as { reason?: string }).reason)).toEqual(['tail']);
    const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
    service = (job) => ({ died: job.batches.at(-1)!.from + 30, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    await p.server.deliver();
    expect(await p.proof(run)).toMatchObject({ replay: 'died' });
    expect(await lockedOf(p)).toEqual([]);
    const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
    expect(save.save.heroes?.[CLS]).toBeUndefined();
    // Nothing else of hers was asked: the account's runs wait for it to be shown again.
    expect(p.rows('SELECT reason FROM replay_jobs')).toEqual([{ reason: 'tail' }]);
  });

  /** The account as the directory and the object see it: hidden or not, marked for a wave, refusals. */
  const standing = (p: Player) => ({
    state: (p.server.db.prepare('SELECT state FROM accounts').get() as { state: string }).state,
    waves: p.server.db.prepare('SELECT * FROM ban_waves').all().length,
    refused: p.rows('SELECT refused FROM marks')[0]?.refused ?? 0,
  });
  const lockedNow = async (p: Player) => ((await (await p.server.call('GET', '/v1/run/hardcore', { headers: p.auth })).json()) as Save).locked;

  it("of a run whose held turn outgrew a batch is taken and replayed, never left waiting a day (HOR-9443)", async () => {
    // 15 Dec, live (20261214.1): after a Terror tier's boss fell, the player sorted loot on a screen that held the run
    // for ten minutes, each KEEP or SELL a `lootFilter` command carrying the whole filter. They piled into one turn,
    // the end's batch was past a body's 768 KB and refused (413), the page gave up, the server's silence locked her, and
    // her tail, holding the same turn, was refused too: YOUR HERO IS WAITING for a day, then LAY TO REST.
    const p = await player('hardcore');
    const run = await startRun(p);
    // Five minutes played, a batch every 30 s: the run's turns have room for far more than one big turn.
    for (let b = 0; b < 10; b++) {
      play(p, run, 30);
      await run.send();
    }
    expect(run.over).toBeNull();
    // The held screen's commands, about 900 KB, then the run's end.
    const names = Array.from({ length: 400 }, (_, i) => `The Unique Item Number ${i}`);
    const marks = Array.from({ length: 100 }, (_, i) => ({ game: 'lootFilter', args: [{ keepAll: names.slice(0, 300 + i) }] }));
    run.turn(STILL, marks);
    play(p, run, 2);
    await run.finish('won');
    expect(run.over?.reason).toBe('refused');
    // The server's silence ends her run and locks her; her tail is all the device has of it.
    await p.server.fireAlarms({ silence: true });
    expect(await lockedNow(p)).toEqual([expect.objectContaining({ cls: CLS, replay: 'waiting' })]);
    // The lead's look at live's locked heroes finds her (`online-mod locked`): no list of locks but the log's lines.
    p.server.env.ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
    const look = async () => (await (await p.server.call('GET', '/v1/admin/locked', { headers: { authorization: `Bearer ${p.server.env.ADMIN_KEY}` } })).json()) as Record<string, any>;
    const id = run.ticket.run as string;
    expect(await look()).toMatchObject({ days: 7, lines: 1, freed: 0, heroes: [{ mode: 'hardcore', cls: CLS, run: id, reason: 'silence', replay: 'waiting', minutes: expect.any(Number) }] });
    // Her next start finds her locked and sends the tail: taken, and its replay asked for at once.
    const refused = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    expect(refused).toMatchObject({ refused: 'locked' });
    expect(await lockedNow(p)).toEqual([expect.objectContaining({ cls: CLS, replay: 'tail' })]);
    expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
    service = () => ({ died: null });
    await p.server.deliver();
    expect(jobs.at(-1)!.id.endsWith(':tail')).toBe(true);
    expect(await lockedNow(p)).toEqual([]);
    expect(await look()).toMatchObject({ lines: 1, freed: 1, heroes: [] });
  });

  it('of a run that played no tick (the tab died while Act I loaded) is dropped, and she is unlocked alive (HOR-7484)', async () => {
    const p = await player('hardcore');
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
    run.sum = () => 0x1234;
    // Act I still loading on a slow machine: no tick, no header, the timer's batch keeping the run alive.
    p.server.advance(10_000);
    await run.send();
    // Then the tab is killed: the server's silence ends the run and locks her, and the next page sends the empty tail.
    p.line.up = false;
    p.server.advance(5_000);
    await run.send();
    p.server.advance(80_000);
    await p.server.fireAlarms({ silence: true });
    p.line.up = true;
    expect(await lockedNow(p)).toEqual([expect.objectContaining({ cls: CLS, replay: 'waiting' })]);
    await recoverRuns(p.client, 'hardcore');
    const asked = jobs.length;
    await p.server.deliver();
    // No service asked, no verdict on anyone: the job dropped, she's free and alive, the account as it was.
    expect(jobs.length).toBe(asked);
    expect(await lockedNow(p)).toEqual([]);
    expect(await p.proof(ticket.run)).toMatchObject({ replay: 'alive', truth: null });
    expect(standing(p)).toEqual({ state: 'active', waves: 0, refused: 0 });
    const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
    expect(save.save.heroes?.[CLS]?.dead).toBeFalsy();
  });

  describe('known lost and freed by a moderator, never buried for it (HOR-8446)', () => {
    /** A moderator's `free-locked` of `run`: the answer's status and body. */
    async function free(p: Player, run: string, mode: 'softcore' | 'hardcore' = 'hardcore') {
      p.server.env.ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
      const account = (p.server.db.prepare('SELECT id FROM accounts').get() as { id: string }).id;
      const answer = await p.server.call('POST', '/v1/admin/run/free-locked', { headers: { authorization: `Bearer ${p.server.env.ADMIN_KEY}` }, body: { actor: 'test', reason: 'her PC shut off mid-run', run, account, mode } });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    }

    /**
     * Her run's first batch kept, on the rhythm, then the PC dies: the server's silence locks her, and no page ever sends
     * her tail. A tail that came empty here would count as a silent end (HOR-7465).
     */
    async function lostTail(p: Player) {
      const run = await startRun(p);
      play(p, run, 30);
      gain(p.sync.save, { xp: 100, items: [item('hc1aaaaaaaaaaaa')] });
      await run.send();
      p.line.up = false;
      play(p, run, 8);
      await run.send();
      play(p, run, 70);
      await p.server.fireAlarms({ silence: true });
      p.line.up = true;
      expect(await lockedNow(p)).toEqual([expect.objectContaining({ cls: CLS, replay: 'waiting' })]);
      expect((await p.proof(run.ticket.run)).jobs).toEqual([]);
      return run.ticket.run as string;
    }

    it("replays the batches the server holds: alive, she's unlocked as her last batch left her, the silence not counted", async () => {
      const p = await player('hardcore');
      const run = await lostTail(p);
      const before = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
      expect(await free(p, run)).toEqual({ status: 200, body: { run, cls: CLS, job: expect.stringMatching(/:tail$/), was: 'waiting' } });
      expect(p.server.db.prepare("SELECT action, run, reason FROM moderation WHERE action = 'free-locked'").all()).toEqual([{ action: 'free-locked', run, reason: 'her PC shut off mid-run' }]);
      const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
      service = () => ({ died: null, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
      await p.server.deliver();
      // The job held the server's batch alone: no tail, nothing of the seconds the device lost.
      const job = jobs.at(-1)!;
      expect(job.id.endsWith(':tail')).toBe(true);
      expect(job.batches).toEqual([expect.objectContaining({ from: 0, count: 30 * 30, sum: expect.any(Number) })]);
      const whole = await p.proof(run);
      expect(whole).toMatchObject({ replay: 'alive', truth: 'proven' });
      expect(whole.locked).toBeUndefined();
      expect(await lockedNow(p)).toEqual([]);
      // Her tail known lost: no silent end counted, nothing against the account.
      expect(p.rows('SELECT run FROM silent_ends')).toEqual([]);
      expect(p.server.db.prepare("SELECT action FROM moderation WHERE actor = 'replays'").all()).toEqual([]);
      expect(standing(p)).toEqual({ state: 'active', waves: 0, refused: 0 });
      // Her save as the server held it: the batch's item kept, she isn't dead, and nothing more given.
      const after = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
      expect(after.save.heroes?.[CLS]?.dead).toBeFalsy();
      expect(after.save.inventoryByClass?.[CLS]).toEqual(before.save.inventoryByClass?.[CLS]);
      expect(after.save.gold).toBe(before.save.gold);
      // She plays again.
      const next = await startRun(p);
      expect(next.ticket.run).toEqual(expect.any(String));
    });

    it('buries her where the batches the server holds show her death', async () => {
      const p = await player('hardcore');
      const run = await lostTail(p);
      expect((await free(p, run)).status).toBe(200);
      const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
      service = (job) => ({ died: job.batches.at(-1)!.from + 30, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
      await p.server.deliver();
      const whole = await p.proof(run);
      expect(whole).toMatchObject({ replay: 'died' });
      expect(whole.locked).toBeUndefined();
      expect(await lockedNow(p)).toEqual([]);
      const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
      expect(save.save.heroes?.[CLS]).toBeUndefined();
    });

    it('of a run that played no tick: the job dropped with no replay, and she is unlocked alive', async () => {
      const p = await player('hardcore');
      const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
      const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
      run.sum = () => 0x1234;
      p.server.advance(10_000);
      await run.send();
      p.line.up = false;
      p.server.advance(85_000);
      await p.server.fireAlarms({ silence: true });
      p.line.up = true;
      expect(await lockedNow(p)).toEqual([expect.objectContaining({ cls: CLS, replay: 'waiting' })]);
      expect((await free(p, ticket.run)).status).toBe(200);
      const asked = jobs.length;
      await p.server.deliver();
      expect(jobs.length).toBe(asked);
      expect(await lockedNow(p)).toEqual([]);
      expect(await p.proof(ticket.run)).toMatchObject({ replay: 'alive', truth: null });
      expect(standing(p)).toEqual({ state: 'active', waves: 0, refused: 0 });
    });

    it("refuses a run that locks no one: 409 not_locked, nothing logged or asked", async () => {
      const p = await player('hardcore');
      const run = await startRun(p);
      play(p, run, 10);
      await run.send();
      await run.finish('quit');
      const id = run.ticket.run as string;
      expect(await free(p, id)).toMatchObject({ status: 409, body: { error: 'not_locked' } });
      expect(await free(p, 'rNOSUCHRUN0000000')).toMatchObject({ status: 404 });
      expect(p.server.db.prepare("SELECT COUNT(*) AS n FROM moderation WHERE action = 'free-locked'").get()).toEqual({ n: 0 });
      expect(p.rows("SELECT id FROM replay_jobs WHERE tail = 1")).toEqual([]);
    });
  });

  describe('settled from what the server holds when no tail comes, never stranded for a day (HOR-9228)', () => {
    // A hero played on one computer, then waited on another for a tail only the first held; HOR-9451's only device
    // held none. The owner: "current implementation is bad very bad".
    const SETTLE_MS = 2 * 60_000;
    const asked = (p: Player) => p.rows("SELECT asked, state FROM replay_jobs WHERE tail = 1");
    const silent = (p: Player) => p.rows('SELECT why, seen FROM silent_ends');

    /** Her run's first batch kept, then the device gone: the server's silence locks her and no tail comes. */
    async function lost(p: Player) {
      const run = await startRun(p);
      play(p, run, 30);
      gain(p.sync.save, { xp: 100, items: [item('hc1aaaaaaaaaaaa')] });
      await run.send();
      p.line.up = false;
      play(p, run, 8);
      await run.send();
      // The device plays on through the silence and keeps its turns, as an honest one does.
      play(p, run, 70);
      await run.send();
      await p.server.fireAlarms({ silence: true });
      p.line.up = true;
      expect(await lockedNow(p)).toEqual([expect.objectContaining({ cls: CLS, replay: 'waiting', settleAt: expect.any(Number) })]);
      return run;
    }
    /** The alarms fired till the settle is asked, as the clock reaches it. */
    const settle = async (p: Player) => {
      for (let i = 0; i < 3 && !asked(p).length; i++) await p.server.fireAlarms({ silence: true });
      expect(asked(p)).toEqual([expect.objectContaining({ asked: 'settled' })]);
    };
    const alive = async () => {
      const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
      service = () => ({ died: null, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    };

    it("by the alarm 2 minutes on: alive, she's unlocked as her last batch left her, the settle counted as a silent end with no tail", async () => {
      const p = await player('hardcore');
      const run = await lost(p);
      const id = run.ticket.run as string;
      const locked = (await lockedNow(p))[0] as { lockedSince: number; settleAt: number };
      expect(locked.settleAt - locked.lockedSince).toBe(SETTLE_MS);
      // Nothing asked before it's due: the device that played it may still send its tail.
      p.server.advance(SETTLE_MS - 10_000);
      expect(await lockedNow(p)).toHaveLength(1);
      expect(asked(p)).toEqual([]);
      // The alarm comes as it's due, nobody calling (one set sooner sets it again as it fires): her run's batches
      // replayed with no tail.
      await settle(p);
      expect(asked(p)).toEqual([{ asked: 'settled', state: 'queued' }]);
      await alive();
      await p.server.deliver();
      expect(jobs.at(-1)!.batches).toEqual([expect.objectContaining({ from: 0, count: 30 * 30, sum: expect.any(Number) })]);
      expect(await lockedNow(p)).toEqual([]);
      expect(await p.proof(id)).toMatchObject({ replay: 'alive', truth: 'proven' });
      expect(silent(p)).toEqual([{ why: 'no tail: settled from the batches the server held', seen: 0 }]);
      expect(standing(p)).toEqual({ state: 'active', waves: 0, refused: 0 });
      const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
      expect(save.save.heroes?.[CLS]?.dead).toBeFalsy();
      expect(save.save.inventoryByClass?.[CLS]).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'hc1aaaaaaaaaaaa' })]));
      // She plays again, from any device.
      store.clear();
      expect((await startRun(p)).ticket.run).toEqual(expect.any(String));
    });

    it('at her next start from another device once due, the start refused only while the replay plays', async () => {
      const p = await player('hardcore');
      await lost(p);
      // Another device: no tail here.
      store.clear();
      const ask = () => OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
      expect(await ask()).toMatchObject({ refused: 'locked' });
      expect(asked(p)).toEqual([]);
      p.server.advance(SETTLE_MS);
      expect(await ask()).toMatchObject({ refused: 'locked' });
      expect(asked(p)).toEqual([{ asked: 'settled', state: 'queued' }]);
      await alive();
      await p.server.deliver();
      expect(await lockedNow(p)).toEqual([]);
      expect((await ask()).run).toEqual(expect.any(String));
    });

    it('buries her where the batches the server holds show her death', async () => {
      const p = await player('hardcore');
      const run = await lost(p);
      await settle(p);
      const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
      service = (job) => ({ died: job.batches.at(-1)!.from + 30, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
      await p.server.deliver();
      expect(await p.proof(run.ticket.run as string)).toMatchObject({ replay: 'died' });
      expect(await lockedNow(p)).toEqual([]);
      const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
      expect(save.save.heroes?.[CLS]).toBeUndefined();
    });

    it('a tail come first is replayed as ever: no settle asked, nothing counted for a missing tail', async () => {
      const p = await player('hardcore');
      const run = await lost(p);
      await recoverRuns(p.client, 'hardcore');
      expect(await lockedNow(p)).toEqual([expect.objectContaining({ replay: 'tail' })]);
      p.server.advance(SETTLE_MS);
      await p.server.fireAlarms();
      expect(asked(p)).toEqual([{ asked: null, state: 'queued' }]);
      await alive();
      await p.server.deliver();
      expect(await p.proof(run.ticket.run as string)).toMatchObject({ replay: 'alive' });
      expect(silent(p).map((r) => r.why)).not.toContain('no tail: settled from the batches the server held');
    });

    it('a tail come while the settle was asked: its verdict on the batches alone is never judged, the job played again with the tail', async () => {
      const p = await player('hardcore');
      const run = await lost(p);
      await settle(p);
      expect(asked(p)).toEqual([{ asked: 'settled', state: 'queued' }]);
      // Her device sends the tail before the settle's verdict is judged (the box may have built the job without it).
      await recoverRuns(p.client, 'hardcore');
      expect(await lockedNow(p)).toEqual([expect.objectContaining({ replay: 'tail' })]);
      const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
      // The settle's replay answers alive whatever it held (as one built before the tail came would); the one asked
      // again plays the tail, and its death stands.
      let n = 0;
      service = (job) => ({ died: n++ > 0 && job.batches.at(-1)!.sum === null ? job.batches.at(-1)!.from + 5 : null, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
      const before = jobs.length;
      await p.server.deliver();
      expect(jobs.length - before).toBe(2);
      expect(jobs.at(-1)!.batches.at(-1)!.sum).toBeNull();
      expect(await p.proof(run.ticket.run as string)).toMatchObject({ replay: 'died' });
      const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
      expect(save.save.heroes?.[CLS]).toBeUndefined();
    });

    it("a tail come after the settle: alive, the no-tail count is taken back; a death in it buries her then", async () => {
      for (const dies of [false, true]) {
        const p = await player('hardcore');
        const run = await lost(p);
        const id = run.ticket.run as string;
        // The device that played it is out of reach (her tail kept there): settled alive from the batches, and counted.
        const tail = store.get(TAIL_KEY('hardcore'))!;
        store.clear();
        await settle(p);
        await alive();
        await p.server.deliver();
        expect(await lockedNow(p)).toEqual([]);
        expect(silent(p)).toEqual([{ why: 'no tail: settled from the batches the server held', seen: 0 }]);
        // Back home, the device opens online again and sends it.
        store.set(TAIL_KEY('hardcore'), tail);
        await recoverRuns(p.client, 'hardcore');
        expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
        expect(asked(p)).toEqual([{ asked: 'late', state: 'queued' }]);
        const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
        service = (job) => ({ died: dies ? job.batches.at(-1)!.from + 5 : null, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
        await p.server.deliver();
        const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
        if (dies) {
          expect(await p.proof(id)).toMatchObject({ replay: 'died' });
          expect(save.save.heroes?.[CLS]).toBeUndefined();
        } else {
          expect(await p.proof(id)).toMatchObject({ replay: 'alive' });
          expect(save.save.heroes?.[CLS]?.dead).toBeFalsy();
          // Her tail covers the silence as an honest device's does: nothing counted.
          expect(silent(p)).toEqual([]);
          expect(p.rows('SELECT silent FROM marks')).toEqual([{ silent: 0 }]);
        }
        store.clear();
      }
    });

    it('of a run that sent no batch (its start answered too late): settled and unlocked, nothing counted', async () => {
      const p = await player('hardcore');
      const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
      store.clear();
      p.server.advance(100_000);
      await p.server.fireAlarms({ silence: true });
      expect(await lockedNow(p)).toEqual([expect.objectContaining({ cls: CLS, replay: 'waiting' })]);
      await settle(p);
      await p.server.deliver();
      expect(await lockedNow(p)).toEqual([]);
      expect(await p.proof(ticket.run)).toMatchObject({ replay: 'alive' });
      expect(silent(p)).toEqual([]);
      expect(standing(p)).toEqual({ state: 'active', waves: 0, refused: 0 });
    });
  });

  it('of a run that played ticks with no header is refused all the same, and she is unlocked (HOR-7484)', async () => {
    const p = await player('hardcore');
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
    run.sum = () => 0x1234;
    run.stop(null);
    play(p, run, 10);
    await run.send();
    p.line.up = false;
    play(p, run, 5);
    await run.send();
    p.server.advance(80_000);
    await p.server.fireAlarms();
    p.line.up = true;
    await recoverRuns(p.client, 'hardcore');
    const asked = jobs.length;
    await p.server.deliver();
    expect(jobs.length).toBe(asked);
    expect(await p.proof(ticket.run)).toMatchObject({ truth: 'refused', replay: 'alive' });
    expect(standing(p)).toMatchObject({ state: 'hidden', refused: 1 });
    expect(await lockedNow(p)).toEqual([]);
  });

  it('refused by its replay unlocks her alive, or buries her where the replay saw her die (HOR-7484)', async () => {
    for (const died of [null, 10 * 30 + 40]) {
      const p = await player('hardcore');
      const run = await lockedHero(p);
      service = () => ({ parted: { act: 1, tick: 10 * 30 + 60, why: "a command failed: no such item" }, agreed: [], died, gold: 0, xp: 100 });
      await p.server.deliver();
      expect(await p.proof(run)).toMatchObject({ truth: 'refused', replay: died === null ? 'alive' : 'died' });
      expect(await lockedNow(p)).toEqual([]);
      const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
      expect(!!save.save.heroes?.[CLS]).toBe(died === null);
    }
  });

  it('that can never be replayed unlocks her alive once its tries are spent, flagged for a moderator (HOR-7484)', async () => {
    const p = await player('hardcore');
    const run = await lockedHero(p);
    service = () => ({ error: 'the replay took too long' });
    // Each try parked in D1 till its time (HOR-8473; its message tried again before), then pulled.
    for (let i = 0; i < 6; i++) {
      const { batch } = p.server.queue.take();
      await consume(batch as unknown as MessageBatch<never>, p.server.env, () => p.server.now);
      await p.server.pullNext();
    }
    expect(await p.proof(run)).toMatchObject({ replay: 'alive' });
    expect(await lockedNow(p)).toEqual([]);
    expect(standing(p)).toEqual({ state: 'active', waves: 0, refused: 0 });
    expect(p.server.db.prepare("SELECT action FROM moderation WHERE actor = 'replays'").all()).toEqual([{ action: 'replay-error' }]);
  });

  it('that starts before a batch the server kept (its answer lost) is taken past it, never thrown away (HOR-7484)', async () => {
    const p = await player('hardcore');
    const run = await startRun(p);
    play(p, run, 10);
    await run.send();
    // Batch 2 reaches the server, its answer never comes back: the device's tail still starts at batch 1's end.
    play(p, run, 8);
    p.line.lose = true;
    await run.send();
    p.line.lose = false;
    p.line.up = false;
    play(p, run, 5);
    await run.send();
    const kept = JSON.parse(store.get(TAIL_KEY('hardcore'))!);
    expect(kept).toMatchObject({ from: 10 * 30, count: 13 * 30 });
    // The tab dies; the server's silence ends the run and locks her; the next page sends the tail it kept.
    p.server.advance(80_000);
    await p.server.fireAlarms({ silence: true });
    p.line.up = true;
    expect(await lockedNow(p)).toEqual([expect.objectContaining({ replay: 'waiting' })]);
    await recoverRuns(p.client, 'hardcore');
    expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
    service = () => ({ died: null, gold: 0, xp: 0 });
    await p.server.deliver();
    // Taken from where the server stood: batch 2's 8 s skipped, the 5 s past it replayed, and she's free.
    expect(jobs.at(-1)!.batches.at(-1)).toMatchObject({ sum: null, from: 18 * 30, count: 5 * 30 });
    expect(await p.proof(run.ticket.run as string)).toMatchObject({ replay: 'alive' });
    expect(await lockedNow(p)).toEqual([]);
  });

  it('is kept on the device when a batch is refused mid-run (a session gone), and the next page sends it (HOR-7484)', async () => {
    const p = await player('hardcore');
    const run = await startRun(p);
    play(p, run, 10);
    await run.send();
    play(p, run, 6);
    // Signed out elsewhere: the batch is answered 401, the run gives up, the server never hears its end.
    const signedBackIn = dropSessions(p.server);
    await run.send();
    expect(run.over).toMatchObject({ reason: 'refused' });
    expect(JSON.parse(store.get(TAIL_KEY('hardcore'))!)).toMatchObject({ run: run.ticket.run, from: 10 * 30, count: 6 * 30 });
    // The server's silence ends it and locks her; signed in again, the next page sends the tail and she's freed.
    p.server.advance(80_000);
    await p.server.fireAlarms({ silence: true });
    signedBackIn();
    await recoverRuns(p.client, 'hardcore');
    expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
    service = () => ({ died: null, gold: 0, xp: 0 });
    await p.server.deliver();
    expect(await p.proof(run.ticket.run as string)).toMatchObject({ reason: 'silence', replay: 'alive' });
    expect(await lockedNow(p)).toEqual([]);
  });

  it('kept on the device goes as soon as a start finds her locked for it, on the same page (HOR-7484)', async () => {
    const p = await player('hardcore');
    const run = await startRun(p);
    play(p, run, 10);
    await run.send();
    play(p, run, 6);
    const signedBackIn = dropSessions(p.server);
    await run.send();
    signedBackIn();
    // Signed in again on the same page, she starts again: the server ends the open run and finds her locked for its tail.
    await p.client.load('hardcore').then((loaded) => {
      p.sync.save = loaded.body.save;
      p.sync.version = loaded.body.version;
    });
    const refused = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    expect(refused).toMatchObject({ refused: 'locked' });
    // The tail went with it: stored, replayed, and she's free to start.
    expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
    service = () => ({ died: null, gold: 0, xp: 0 });
    await p.server.deliver();
    expect(await p.proof(run.ticket.run as string)).toMatchObject({ reason: 'reload', replay: 'alive' });
    expect(await lockedNow(p)).toEqual([]);
  });

  it('waits out an outage of the replay service without spending a try, and is proven once it is back (HOR-7484)', async () => {
    const p = await player('hardcore');
    const run = await lockedHero(p);
    const before = globalThis.fetch;
    // The service down for good: an outage's error, parked 5 minutes in D1 (HOR-8473; its message tried again in 5
    // minutes before), and no pull sends it while the service doesn't answer: nothing goes round the queue.
    vi.stubGlobal('fetch', async (url: unknown, init?: RequestInit) => {
      if (String(url).startsWith('https://replay.test')) throw new TypeError('connection refused');
      return before(url as string, init);
    });
    const { batch, retried } = p.server.queue.take();
    await consume(batch as unknown as MessageBatch<never>, p.server.env, () => p.server.now);
    expect(retried).toEqual([]);
    expect(p.server.parked(p.server.now)).toEqual([300_000]);
    for (let i = 1; i <= 20; i++) {
      await pullReplays(p.server.env, p.server.now + i * 300_000, true);
      expect(p.server.queue.sent).toEqual([]);
    }
    expect(p.rows("SELECT state, tries FROM replay_jobs WHERE id LIKE '%:tail'")).toEqual([{ state: 'queued', tries: 0 }]);
    expect((await p.proof(run)).locked).toBe(true);
    expect(p.server.db.prepare("SELECT action FROM moderation WHERE actor = 'replays'").all()).toEqual([]);
    // Back up: the job plays at its next pull, and she's settled as any tail settles her.
    vi.stubGlobal('fetch', before);
    p.server.advance(300_000);
    const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
    service = () => ({ died: null, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    await p.server.deliver();
    expect(await p.proof(run)).toMatchObject({ replay: 'alive', truth: 'proven' });
  });

  it('whose start no replay plays yet unlocks her alive at once, the account not flagged (HOR-7600)', async () => {
    const p = await player('hardcore');
    const run = await lockedHero(p);
    service = () => ({ error: "the run's start re-drafts her before its first act, which no replay plays yet", unplayable: 'redraft' });
    const { batch, retried } = p.server.queue.take();
    await consume(batch as unknown as MessageBatch<never>, p.server.env, () => p.server.now);
    expect(retried).toEqual([]);
    expect(await p.proof(run)).toMatchObject({ replay: 'alive' });
    expect(await lockedNow(p)).toEqual([]);
    // No flag; listed for the owner with other-build's (HOR-7772's red team, round 5).
    expect(p.server.db.prepare("SELECT action FROM moderation WHERE actor = 'replays'").all()).toEqual([{ action: 'unplayable' }]);
  });

  it("stays locked while its replay can't run, and is tried again later", async () => {
    const p = await player('hardcore');
    const run = await lockedHero(p);
    service = () => ({ error: 'no simulation for build dev' });
    const { batch, retried } = p.server.queue.take();
    await consume(batch as unknown as MessageBatch<never>, p.server.env, () => p.server.now);
    // Parked a minute in D1 (HOR-8473; its message tried again in a minute before).
    expect(retried).toEqual([]);
    expect(p.server.parked(p.server.now)).toEqual([60_000]);
    expect((await p.proof(run)).locked).toBe(true);
  });
});

describe('the random sample and tier 2', () => {
  it('samples a run nothing else picked by trust; none where the sample is off', async () => {
    const off = await player('softcore', 'none');
    const r1 = await startRun(off);
    play(off, r1, 31);
    await r1.finish('quit');
    expect((await off.proof(r1.ticket.run as string)).jobs).toEqual([]);
    const on = await player('softcore', 'all');
    const r2 = await startRun(on);
    play(on, r2, 31);
    await r2.finish('quit');
    expect((await on.proof(r2.ticket.run as string)).jobs).toEqual([expect.objectContaining({ reason: 'sample' })]);
    // By trust (the owner's dials, replayCost.ts): a new account at 0.6%, one with hundreds of acts proven at 0.2%, a
    // flagged one at 5%. The rates over many runs: replayCost.test.ts.
    const dials = { sampleLeast: DIALS.sampleLeast.fallback, sampleNew: DIALS.sampleNew.fallback, sampleFlagged: DIALS.sampleFlagged.fallback };
    expect(sampleRate(0, 0, dials)).toBeCloseTo(0.006);
    expect(sampleRate(500, 0, dials)).toBeCloseTo(0.002);
    expect(sampleRate(500, 1, dials)).toBe(0.05);
  });

  it('flags a run whose clicks come like clockwork, and replays it', async () => {
    const p = await player('softcore', 'none');
    const run = await startRun(p);
    // A click every 20 ticks exactly, for 4 minutes, sent a minute at a time.
    for (let minute = 0; minute < 4; minute++) {
      for (let i = 0; i < 60 * 30; i++) run.turn(i % 20 === 0 ? { move: { x: 0, y: 0 }, press: { x: i % 7, y: 3 } } : STILL);
      p.server.advance(60_000);
      await run.send();
    }
    await run.finish('quit');
    const whole = await p.proof(run.ticket.run as string);
    expect(whole.stats.flags).toContain('regular inputs');
    expect(whole.jobs).toEqual([expect.objectContaining({ reason: 'flagged' })]);
  });

  it("is flagged once when its end is cut short and finished later: one flag, one line for a moderator, its statistics kept (HOR-7725)", async () => {
    const p = await player('softcore', 'none');
    const run = await startRun(p);
    for (let minute = 0; minute < 4; minute++) {
      for (let i = 0; i < 60 * 30; i++) run.turn(i % 20 === 0 ? { move: { x: 0, y: 0 }, press: { x: i % 7, y: 3 } } : STILL);
      p.server.advance(60_000);
      await run.send();
    }
    // R2 fails as the run ends: its statistics read and flagged, its logs not archived.
    const put = p.server.runs.put;
    p.server.runs.put = async () => {
      throw new Error('R2 is down');
    };
    await run.finish('quit');
    p.server.runs.put = put;
    const statsBefore = p.rows('SELECT stats, flags FROM run_stats')[0];
    // Finished by the next call (and once more by a look after): the run is flagged once.
    await p.client.load('softcore');
    await p.client.load('softcore');
    expect(p.rows('SELECT settled, archived FROM runs')[0]).toEqual({ settled: 1, archived: 1 });
    expect(p.rows('SELECT flags FROM marks')[0]).toEqual({ flags: 1 });
    expect(p.server.db.prepare("SELECT COUNT(*) AS n FROM moderation WHERE action = 'flag'").get()).toEqual({ n: 1 });
    expect(p.rows('SELECT stats, flags FROM run_stats')[0]).toEqual(statsBefore);
    expect(p.rows("SELECT reason FROM replay_jobs")).toEqual([{ reason: 'flagged' }]);
  });

  it("reads a run's actions off its turns: clicks and commands, never a held move", () => {
    const w = new TurnWriter();
    // The mouse held from the first tick, its point and the move changing every tick; two clicks and a potion.
    for (let t = 0; t < 300; t++) w.write({ move: { x: t / 300, y: 0 }, hold: { x: t, y: 1 }, ...((t === 10 || t === 250) && { press: { x: 1, y: 1 } }) }, t === 100 ? [{ game: 'drink', args: [1] }] : []);
    expect(actionTicks(w.bytes(), 300)).toEqual([0, 10, 100, 250]);
    expect(rhythm([0, 20, 40, 60, 80], 3600).regularity).toBe(0);
    // A long run's clicks (live's 38-hour clear had 161,099): read in a loop, never spread into one call's arguments.
    const many = Array.from({ length: 300_000 }, (_, i) => i * 10 + (i === 1000 ? 7 : 0));
    expect(rhythm(many, 3_000_000).fastest).toBe(3);
  });

  it("reads past what a press landed on (HOR-7757, inputLog.ts Intent.hit): its clicks and commands as before", () => {
    const w = new TurnWriter();
    for (let t = 0; t < 300; t++) {
      const press = t === 10 ? { press: { x: 1, y: 1 }, hit: { item: 300 } } : t === 250 ? { press: { x: 2, y: 1 }, hit: { portal: 0 } } : t === 260 ? { press: { x: 3, y: 1 }, hit: { none: true } } : {};
      w.write({ move: { x: 0, y: 0 }, ...press } as never, t === 100 ? [{ game: 'drink', args: [1] }] : t === 270 ? [{ game: 'stop', args: ['pause'] }] : []);
    }
    expect(actionTicks(w.bytes(), 300)).toEqual([10, 100, 250, 260]);
    expect([...stopsIn(w.bytes(), 300).all]).toEqual(['pause']);
  });

  it("counts no action for the run's clock stopping (HOR-7466), and finds where it stood", () => {
    const w = new TurnWriter();
    const stop = (kind: string) => ({ game: 'stop', args: [kind] }) as never;
    // Its first load, a pause at 60, the cards at 90 picked the same tick, a hidden page at 200.
    for (let t = 0; t < 300; t++) {
      const commands = t === 0 ? [stop('load')] : t === 60 ? [stop('pause')] : t === 90 ? [stop('pick'), { screen: 'levelUp', call: 'pick', args: [0] }] : t === 200 ? [stop('pause'), stop('pick')] : [];
      w.write({ move: { x: 0, y: 0 } }, commands as never);
    }
    expect(actionTicks(w.bytes(), 300)).toEqual([90]);
    const shown = stopsIn(w.bytes(), 300);
    expect([...shown.first]).toEqual(['load']);
    expect([...shown.all].sort()).toEqual(['load', 'pause', 'pick']);
    expect(cardsClosed(w.bytes(), 300)).toBe(1);
  });

  it("counts The Siege's boon hands closed as cards too (HOR-8155): a pick or a skip, never a reroll or a banish", () => {
    const w = new TurnWriter();
    const boons = (call: string, args: unknown[] = []) => ({ screen: 'boons', call, args }) as never;
    for (let t = 0; t < 300; t++) {
      const commands = t === 40 ? [boons('reroll'), boons('banish', [1]), boons('pick', [0])] : t === 120 ? [boons('skip')] : t === 200 ? [{ screen: 'levelUp', call: 'pick', args: [2] }] : [];
      w.write({ move: { x: 0, y: 0 } }, commands as never);
    }
    expect(cardsClosed(w.bytes(), 300)).toBe(3);
  });

  it("flags luck and gains past the server's thresholds", () => {
    const stats: RunStats = { minutes: 30, inputs: 40, regularity: 0.9, fastest: 4, gold: 10, xp: 10, items: 1, luck: 5, session: 2 };
    // Luck outside Terror is read and kept, never flagged (HOR-8412: the campaign's baseline read honest runs as lucky).
    expect(flagsOf(stats, { gold: 100, xp: 100, items: 10 })).toEqual([]);
    expect(flagsOf({ ...stats, luck: 50 }, { gold: 100, xp: 100, items: 10 })).toEqual([]);
    // In a Terror tier, against a whole tier's odds.
    expect(flagsOf({ ...stats, rare: 80, tierRares: 26 }, { gold: 100, xp: 100, items: 10 })).toEqual(['luck']);
    expect(flagsOf({ ...stats, rare: 30, tierRares: 26 }, { gold: 100, xp: 100, items: 10 })).toEqual([]);
    expect(flagsOf({ ...stats, luck: 1, gold: 90, session: 20 }, { gold: 100, xp: 100, items: 10 })).toEqual(['gold near the cap', 'session length']);
  });

  it('keeps the soft flags as flagsOf raises them, alone or together, so an account flagged for them alone is no hard case (HOR-8434)', () => {
    const stats: RunStats = { minutes: 30, inputs: 40, regularity: 0.9, fastest: 4, gold: 10, xp: 10, items: 1, luck: 5, session: 2 };
    const cap = { gold: 100, xp: 100, items: 10 };
    const soft = [{ ...stats }, { ...stats, rare: 80, tierRares: 26 }, { ...stats, session: 20 }, { ...stats, rare: 80, tierRares: 26, session: 20 }];
    for (const s of soft) expect(SOFT_FLAG_SETS).toContain(JSON.stringify(flagsOf(s, cap)));
    // Any other flag beside them is hard.
    expect(SOFT_FLAG_SETS).not.toContain(JSON.stringify(flagsOf({ ...stats, gold: 90, session: 20 }, cap)));
    expect(SOFT_FLAG_SETS).toEqual(['[]', '["luck"]', '["session length"]', '["luck","session length"]']);
  });
});

describe('judging a verdict', () => {
  const base: ReplayVerdict = { v: 1, id: 'j', parted: null, agreed: [1, 2], died: null, items: { a: ['h1'] }, gold: 500, xp: 900, ticks: 3000, seconds: 3, bootSeconds: 1, maxRssMB: 600 };
  const claims = { upTo: 2, items: [{ id: 'a', act: 1, hash: 'h1' }], gold: 500, xp: 900, died: null, tail: false };
  it('proves what agreed, refuses what parted, and never judges a replay that could not run', () => {
    expect(judge(base, claims)).toEqual({ kind: 'proven', acts: [1, 2], died: null });
    expect(judge({ ...base, parted: { act: 2, tick: 1800, why: 'x' } }, claims)).toMatchObject({ kind: 'refused', act: 2, tick: 1800 });
    expect(judge({ ...base, error: 'down' }, claims)).toEqual({ kind: 'error', why: 'down' });
  });
  it('refuses gains past the replay, an item made otherwise, and a death the replay never had', () => {
    expect(judge(base, { ...claims, gold: 501 })).toMatchObject({ kind: 'refused', why: '501 gold claimed, 500 replayed' });
    expect(judge(base, { ...claims, xp: 1000 })).toMatchObject({ kind: 'refused' });
    // Experience's sums part in their last digits (HOR-7600): no gain, never refused; a thousandth past it is.
    expect(judge({ ...base, xp: 421.6451055021376 }, { ...claims, xp: 421.64510550213765 })).toMatchObject({ kind: 'proven' });
    expect(judge({ ...base, xp: 421.645 }, { ...claims, xp: 421.646 })).toMatchObject({ kind: 'refused' });
    expect(judge(base, { ...claims, items: [{ id: 'a', act: 1, hash: 'h2' }] })).toMatchObject({ kind: 'refused', act: 1 });
    expect(judge(base, { ...claims, died: 2900 })).toMatchObject({ kind: 'refused', why: 'a death the replay never had' });
    expect(judge({ ...base, died: 2910 }, { ...claims, died: 2900 })).toMatchObject({ kind: 'proven', died: 2910 });
    // A Hardcore tail's death is the replay's alone to say.
    expect(judge({ ...base, died: 3000 }, { ...claims, tail: true })).toMatchObject({ kind: 'proven', died: 3000 });
  });
  it("refuses a batch's save that reached past the replay's, and judges none where either says nothing (HOR-7090)", () => {
    const reach = { level: 12, stats: 55, open: 3 };
    expect(judge({ ...base, reach }, { ...claims, reach })).toMatchObject({ kind: 'proven' });
    expect(judge({ ...base, reach }, { ...claims, reach: { ...reach, level: 11 } })).toMatchObject({ kind: 'proven' });
    expect(judge({ ...base, reach }, { ...claims, reach: { ...reach, level: 13 } })).toMatchObject({ kind: 'refused', why: 'level 13 claimed, 12 replayed' });
    expect(judge({ ...base, reach }, { ...claims, reach: { ...reach, open: 500 } })).toMatchObject({ kind: 'refused', why: 'open 500 claimed, 3 replayed' });
    expect(judge({ ...base, reach: { ...reach, wings: 0 } }, { ...claims, reach: { ...reach, wings: 1 } })).toMatchObject({ kind: 'refused', why: 'wings 1 claimed, 0 replayed' });
    // A reading the replay's build doesn't take (HOR-7484: a run played before it was added) says nothing either way.
    expect(judge({ ...base, reach }, { ...claims, reach: { ...reach, wings: 1 } })).toMatchObject({ kind: 'proven' });
    // A verdict from a build before it, or batches kept before it, say nothing to judge.
    expect(judge(base, { ...claims, reach: { ...reach, level: 99 } })).toMatchObject({ kind: 'proven' });
    expect(judge({ ...base, reach }, claims)).toMatchObject({ kind: 'proven' });
  });
  it("refuses a Siege best past what its replay reached: deeper, more kills, a shorter time, or never played (HOR-8155)", () => {
    const siege = { tier: 300, kills: 9000, time: 960 };
    expect(judge({ ...base, siege }, { ...claims, siege })).toMatchObject({ kind: 'proven' });
    expect(judge({ ...base, siege }, { ...claims, siege: { ...siege, tier: 301 } })).toMatchObject({ kind: 'refused', act: 2, why: 'Siege tier 301 claimed, 300 replayed' });
    expect(judge({ ...base, siege }, { ...claims, siege: { ...siege, kills: 9001 } })).toMatchObject({ kind: 'refused', why: '9001 Siege kills claimed, 9000 replayed' });
    expect(judge({ ...base, siege }, { ...claims, siege: { ...siege, time: 900 } })).toMatchObject({ kind: 'refused', why: 'a Siege best at 900 s claimed, 960 s replayed' });
    // A frame's catch-up is the same moment; past it isn't.
    expect(judge({ ...base, siege }, { ...claims, siege: { ...siege, time: 960 - SIEGE_TIME_SLACK_S } })).toMatchObject({ kind: 'proven' });
    expect(judge({ ...base, siege }, { ...claims, siege: { ...siege, time: 958.9 } })).toMatchObject({ kind: 'refused' });
    // Under the replay's: no gain (a shorter time only matters where it would rank above the replay's place).
    expect(judge({ ...base, siege }, { ...claims, siege: { tier: 299, kills: 9000, time: 10 } })).toMatchObject({ kind: 'proven' });
    expect(judge({ ...base, siege }, { ...claims, siege: { tier: 300, kills: 8000, time: 10 } })).toMatchObject({ kind: 'proven' });
    // A best whose replay held no Siege run was never played; a run that claims none is judged on the rest.
    expect(judge(base, { ...claims, siege })).toMatchObject({ kind: 'refused', why: 'a Siege best the replay never played' });
    expect(judge({ ...base, siege }, claims)).toMatchObject({ kind: 'proven' });
  });
  it("reads a replay's world's Siege place as Game.siegeRecord writes it, the most of each seen (HOR-8155)", () => {
    expect(siegeReached({ siege: { deepest: 87, began: 100 }, kills: 512, time: 700.5 })).toEqual({ tier: 87, kills: 512, time: 600.5 });
    // Its clock stopped at an act boss's fall while his portals wait (HOR-8616): the time its game would write.
    expect(siegeReached({ siege: { deepest: 87, began: 100, held: 650 }, kills: 512, time: 900 })).toEqual({ tier: 87, kills: 512, time: 550 });
    expect(siegeReached({ siege: null, kills: 5, time: 1 })).toBeNull();
    expect(siegeReached({ terror: { tier: 9 }, kills: 5, time: 1 })).toBeNull();
    expect(siegeReached(null)).toBeNull();
    expect(mostSiege(undefined, { tier: 3, kills: 4, time: 5 })).toEqual({ tier: 3, kills: 4, time: 5 });
    expect(mostSiege({ tier: 9, kills: 1, time: 5 }, { tier: 3, kills: 4, time: 2 })).toEqual({ tier: 9, kills: 4, time: 5 });
    expect(siegeBestOf({ siege: { sorceress: { best: { tier: 87, time: 600.5, kills: 512, infernal: true } } } }, 'sorceress')).toEqual({ tier: 87, kills: 512, time: 600.5 });
    expect(siegeBestOf({ siege: { sorceress: { infernal: true } } }, 'sorceress')).toBeNull();
    expect(siegeBestOf({ siege: { sorceress: { best: { tier: 87, time: 1, kills: 1 } } } }, 'paladin')).toBeNull();
    expect(siegeBestOf(null, 'sorceress')).toBeNull();
  });
});

describe("a run's end cut short (HOR-7484)", () => {
  it("is finished by the account's next call: its replay asked for, its logs archived", async () => {
    const p = await player('softcore', 'all');
    const run = await startRun(p);
    play(p, run, 30);
    await run.send();
    // R2 fails as the run ends: the end stands, the rest waits.
    const put = p.server.runs.put;
    p.server.runs.put = async () => {
      throw new Error('R2 is down');
    };
    await run.finish('quit');
    p.server.runs.put = put;
    expect(p.rows('SELECT state, settled, archived FROM runs')[0]).toEqual({ state: 'ended', settled: 0, archived: 0 });
    expect(p.rows('SELECT * FROM replay_jobs')).toEqual([]);
    // The player's next look at the camp finishes it.
    await p.client.load('softcore');
    expect(p.rows('SELECT state, settled, archived FROM runs')[0]).toEqual({ state: 'ended', settled: 1, archived: 1 });
    expect(p.rows('SELECT reason FROM replay_jobs')).toEqual([{ reason: 'sample' }]);
  });

  it("is finished for a run of 200,000 clicks: its rhythm read without overflowing the stack", async () => {
    // Live's two (27 and 29 Nov): a 38-hour Terror clear of 161,099 clicks and a 6-hour Pit run of 125,920.
    // `Math.min(...gaps)` overflowed the stack at their end and at every call and alarm after: never settled.
    const p = await player('softcore', 'all');
    const run = await startRun(p);
    for (let minute = 0; minute < 112; minute++) {
      for (let i = 0; i < 60 * 30; i++) run.turn({ move: { x: 0, y: 0 }, press: { x: i % 7, y: 3 } });
      p.server.advance(60_000);
      await run.send();
    }
    await run.finish('quit');
    await p.client.load('softcore');
    expect(p.rows('SELECT state, settled, archived FROM runs')[0]).toEqual({ state: 'ended', settled: 1, archived: 1 });
    expect(JSON.parse(p.rows('SELECT stats FROM run_stats')[0].stats as string).fastest).toBe(1);
  }, 120_000);
});

describe('a replay whose message failed to go (the queue failing, HOR-7725)', () => {
  /** The replays' queue refusing every message until the way back is called. */
  function queueDown(p: Player) {
    const queue = p.server.queue as unknown as { send: unknown };
    const send = queue.send;
    queue.send = async () => {
      throw new Error('Queue send failed: internal error');
    };
    return () => Object.assign(queue, { send });
  }

  it("is sent once the queue is back, by the account's next call: a run's end's replay is never left waiting with no message", async () => {
    const p = await player('softcore', 'all');
    const run = await startRun(p);
    play(p, run, 30);
    await run.send();
    const back = queueDown(p);
    await run.finish('quit');
    back();
    // The job was asked for, its message never went: the next call sends it.
    await p.client.load('softcore');
    expect(p.server.queue.sent.map((m) => (m.body as { job: string }).job)).toEqual([expect.stringMatching(/:1$/)]);
    expect(p.rows("SELECT reason, state FROM replay_jobs")).toEqual([{ reason: 'sample', state: 'queued' }]);
    // And it's played: the run proven.
    service = () => ({ gold: 0, xp: 0 });
    await p.server.deliver();
    expect(p.rows('SELECT proof FROM runs')[0]).toEqual({ proof: 'proven' });
  });

  it("a Hardcore tail's is sent by the object's alarm, D1 down at first, with no call from the player (HOR-7725)", async () => {
    const p = await player('hardcore');
    const run = await startRun(p);
    play(p, run, 10);
    gain(p.sync.save, { xp: 100, items: [item('hc1aaaaaaaaaaaa')] });
    await run.send();
    p.line.up = false;
    play(p, run, 8);
    await run.send();
    play(p, run, 70);
    await p.server.fireAlarms();
    p.line.up = true;
    const back = queueDown(p);
    await recoverRuns(p.client, 'hardcore');
    back();
    // The player goes. D1 is down as the object's alarm comes: nothing goes, and the alarm comes again.
    const db = p.server.env.DB as unknown as { prepare: (sql: string) => unknown };
    const prepare = db.prepare;
    db.prepare = () => {
      throw new Error('D1_ERROR: Network connection lost.');
    };
    p.server.advance(61_000);
    await p.server.fireAlarms();
    db.prepare = prepare;
    expect(p.server.queue.sent).toEqual([]);
    p.server.advance(61_000);
    await p.server.fireAlarms();
    expect(p.server.queue.sent.map((m) => (m.body as { job: string }).job)).toEqual([expect.stringMatching(/:tail$/)]);
  });

  it("a Hardcore tail's: sent once the queue is back, and she's unlocked by its replay, never left locked for LAY TO REST", async () => {
    const p = await player('hardcore');
    const run = await startRun(p);
    play(p, run, 10);
    gain(p.sync.save, { xp: 100, items: [item('hc1aaaaaaaaaaaa')] });
    await run.send();
    p.line.up = false;
    play(p, run, 8);
    await run.send();
    play(p, run, 70);
    await p.server.fireAlarms();
    p.line.up = true;
    // The next page sends her tail while the queue fails: the tail stored, its replay's message never sent.
    const back = queueDown(p);
    await recoverRuns(p.client, 'hardcore');
    back();
    // The page after (or the same one trying again) and the player's look at the camp.
    await recoverRuns(p.client, 'hardcore');
    await p.client.load('hardcore');
    expect(p.server.queue.sent.map((m) => (m.body as { job: string }).job)).toEqual([expect.stringMatching(/:tail$/)]);
    const hc = await hashOf(item('hc1aaaaaaaaaaaa'));
    service = () => ({ died: null, items: { hc1aaaaaaaaaaaa: [hc] }, gold: 0, xp: 100 });
    await p.server.deliver();
    expect(await p.proof(run.ticket.run as string)).toMatchObject({ replay: 'alive' });
    expect(((await (await p.server.call('GET', '/v1/run/hardcore', { headers: p.auth })).json()) as Save).locked).toEqual([]);
  });
});

describe("a verdict for another job (HOR-7484)", () => {
  it("is never judged as this one's: an error, tried again", async () => {
    const p = await player('softcore', 'all');
    const run = await startRun(p);
    play(p, run, 30);
    await run.send();
    await run.finish('quit');
    service = () => ({ id: 'another:softcore:rAAAAAAAAAAAAAAAA:1', parted: { act: 1, tick: 0, why: 'not this run' } });
    // A sample's first message parks it and a pull sends it (HOR-8473): delivered till it's played once.
    await p.server.deliver();
    service = () => ({});
    const job = p.rows('SELECT state, tries, verdict FROM replay_jobs')[0];
    expect(job).toMatchObject({ state: 'queued', tries: 1 });
    expect(JSON.parse(job.verdict).error).toMatch(/answered job another:softcore/);
    expect((await p.proof(run.ticket.run)).truth).toBe('checking');
  });
});

describe("Hardcore's silent ends (HOR-7465)", () => {
  /** The account's state in the directory, and the moderation log's lines by the replays. */
  const stateOf = (p: Player) => (p.server.db.prepare('SELECT state FROM accounts').get() as { state: string }).state;
  const flagged = (p: Player) => p.server.db.prepare("SELECT action, reason FROM moderation WHERE actor = 'replays' ORDER BY id").all() as { action: string; reason: string }[];
  const tailRun = async (p: Player, body: Record<string, unknown>) => (await p.server.call('POST', '/v1/run/hardcore/tail', { headers: p.auth, body })).status;

  /**
   * The red team's (HOR-7460): a batch on the rhythm, then the line cut as she's in trouble; she dies on the device, the
   * death's batch never leaves, the server ends the run by its silence; the tail sent emptied. Its replay can't see past
   * the last batch: alive at `life`.
   */
  async function hiddenDeath(p: Player, life: number) {
    const run = await startRun(p);
    play(p, run, 30);
    gain(p.sync.save, { xp: 100 });
    await run.send();
    p.line.up = false;
    play(p, run, 5);
    p.server.advance(100_000);
    await p.server.fireAlarms({ silence: true });
    p.line.up = true;
    expect(await tailRun(p, { run: run.ticket.run, act: 1, from: 30 * 30, count: 0, turns: '', log: null })).toBe(200);
    service = () => ({ died: null, gold: 0, xp: 100, life });
    await p.server.deliver();
    await p.client.load('hardcore').then((loaded) => {
      p.sync.save = loaded.body.save;
      p.sync.version = loaded.body.version;
    });
    return run.ticket.run as string;
  }

  it("counts an empty tail after a silence, and hides the account for a moderator at the dial's third; she always lives", async () => {
    const p = await player('hardcore');
    const runs = [];
    for (let i = 0; i < 3; i++) {
      runs.push(await hiddenDeath(p, 0.9));
      // A disconnect never kills: unlocked, alive, every time.
      expect(await p.proof(runs[i])).toMatchObject({ replay: 'alive' });
      expect(((await (await p.server.call('GET', '/v1/run/hardcore', { headers: p.auth })).json()) as Save).locked).toEqual([]);
      expect(stateOf(p)).toBe(i < 2 ? 'active' : 'hidden');
    }
    expect(p.rows('SELECT run, cls, why FROM silent_ends ORDER BY at')).toEqual(runs.map((run) => ({ run, cls: CLS, why: 'a tail of 0 s after 90 s of silence' })));
    expect(flagged(p)).toEqual([
      ...runs.map(() => ({ action: 'silent-end', reason: `${CLS}: a tail of 0 s after 90 s of silence` })),
      { action: 'hide-account', reason: `for a moderator: ${CLS}: 3 silent Hardcore ends this life (silent-ends 3)` },
    ]);
    expect((await p.proof(runs[2])).marks).toMatchObject({ silent: 3, hidden: 1, refused: 0 });
    // Hidden for a moderator, nothing more: no wave, her hero as she was.
    expect(p.server.db.prepare('SELECT * FROM ban_waves').all()).toEqual([]);
    const save = (await (await p.server.call('GET', '/v1/save/hardcore', { headers: p.auth })).json()) as Save;
    expect(save.save.heroes?.[CLS]).toBeTruthy();
  });

  it('counts a reload at low life, never one at full life', async () => {
    const p = await player('hardcore');
    for (const life of [0.9, 0.12]) {
      const run = await startRun(p);
      play(p, run, 10);
      await run.send();
      play(p, run, 3);
      // The page reloaded: the tail ends the run still open, as a reload, and locks her till it's replayed.
      expect(await tailRun(p, { run: run.ticket.run, act: 1, from: 10 * 30, count: 0, turns: '', log: null })).toBe(200);
      service = () => ({ died: null, gold: 0, xp: 0, life });
      await p.server.deliver();
      expect(await p.proof(run.ticket.run as string)).toMatchObject({ reason: 'reload', replay: 'alive' });
      const loaded = await p.client.load('hardcore');
      p.sync.save = loaded.body.save;
      p.sync.version = loaded.body.version;
    }
    expect(p.rows('SELECT why FROM silent_ends')).toEqual([{ why: 'silent at 12% life' }]);
    expect(stateOf(p)).toBe('active');
  });

  it('never counts an honest silence: a page that lost the network and played on, a page hidden (a laptop shut)', async () => {
    const p = await player('hardcore');
    // The network lost: the page plays on and keeps its tail each second till its silence is up (run.ts lost).
    const lost = await startRun(p);
    play(p, lost, 10);
    await lost.send();
    p.line.up = false;
    for (let s = 0; s < 7; s++) {
      play(p, lost, 10);
      await lost.send();
    }
    p.server.advance(10_000);
    await p.server.fireAlarms({ silence: true });
    p.line.up = true;
    await recoverRuns(p.client, 'hardcore');
    service = () => ({ died: null, gold: 0, xp: 0, life: 0.8 });
    await p.server.deliver();
    expect(jobs.at(-1)!.batches.at(-1)!.count).toBeGreaterThanOrEqual(60 * 30);
    expect(await p.proof(lost.ticket.run as string)).toMatchObject({ reason: 'silence', replay: 'alive' });
    let loaded = await p.client.load('hardcore');
    p.sync.save = loaded.body.save;
    p.sync.version = loaded.body.version;
    // The page hidden: its batch goes at once, off the rhythm, and it stands still; the machine sleeps, the run falls
    // silent, and the tail it sends on waking is empty.
    const hidden = await startRun(p);
    play(p, hidden, 10);
    await hidden.send();
    play(p, hidden, 4);
    hidden.stop('pause');
    await hidden.send();
    p.line.up = false;
    p.server.advance(80_000);
    await p.server.fireAlarms({ silence: true });
    p.line.up = true;
    await recoverRuns(p.client, 'hardcore');
    service = () => ({ died: null, gold: 0, xp: 0, life: 1 });
    await p.server.deliver();
    expect(await p.proof(hidden.ticket.run as string)).toMatchObject({ reason: 'silence', replay: 'alive' });
    expect(jobs.at(-1)!.batches.at(-1)!.count).toBe(0);
    loaded = await p.client.load('hardcore');
    void loaded;
    // Neither counted, nothing flagged, nothing hidden.
    expect(p.rows('SELECT * FROM silent_ends')).toEqual([]);
    expect(flagged(p)).toEqual([]);
    expect(stateOf(p)).toBe('active');
  });

  it('reads the silent end: low life, or a tail after a batch on the rhythm much shorter than the wait', () => {
    const end = { reason: 'silence', life: 0.8, tailMs: 0, waitMs: 60_000, onRhythm: true };
    expect(silentEndWhy(end)).toBe('a tail of 0 s after 60 s of silence');
    expect(silentEndWhy({ ...end, tailMs: 45_000 })).toBeNull();
    expect(silentEndWhy({ ...end, onRhythm: false })).toBeNull();
    expect(silentEndWhy({ ...end, reason: 'reload' })).toBeNull();
    expect(silentEndWhy({ ...end, reason: 'reload', life: 0.2 })).toBe('silent at 20% life');
    expect(silentEndWhy({ ...end, tailMs: 59_000, life: null })).toBeNull();
    expect(silentEndWhy({ ...end, waitMs: 15_000, tailMs: 0 })).toBeNull();
    // Settled with no tail (HOR-9228): counted wherever the run sent a batch, a reload's short wait too; low life first.
    expect(silentEndWhy({ ...end, reason: 'reload', waitMs: 5_000, noTail: { batches: 3 } })).toBe('no tail: settled from the batches the server held');
    expect(silentEndWhy({ ...end, noTail: { batches: 0 } })).toBeNull();
    expect(silentEndWhy({ ...end, life: 0.1, noTail: { batches: 3 } })).toBe('silent at 10% life');
  });
});

const { rollBase } = (await import('../../src/game/items.ts' as string)) as { rollBase(base: string, rarity: string, level: number, ilvl: number, cls?: string): Save };
const { useItemStats } = (await import('../../src/game/itemStats.ts' as string)) as { useItemStats(data: unknown): void };
const { seedRandom } = (await import('../../tests/random.ts' as string)) as { seedRandom(seed: number): void };
const { itemStats } = await import('./bindings.ts');

describe("the luck reading, against the hero's Magic Find (HOR-7925)", () => {

  /** An item rolled as a drop is (items.ts rollBase), so the server's item check takes it; the first that `fits`. */
  function rolled(base: string, rarity: string, fits: (item: Save) => boolean): Save {
    useItemStats(itemStats());
    for (let i = 0; i < 4000; i++) {
      const item = rollBase(base, rarity, 40, 85, CLS);
      if (fits(item)) return JSON.parse(JSON.stringify(item)) as Save;
    }
    throw new Error(`no ${rarity} ${base} rolled`);
  }
  const magicFind = (item: Save) => (item.mods as { stat: string; value: number }[]).filter((m) => m.stat === 'magicFind').reduce((n, m) => n + m.value, 0);

  /** A two-minute run that finds two rares and a magic ring of Magic Find, the ring put on (`wear`) or left in her bag. */
  async function luckOf(wear: boolean) {
    seedRandom(7925);
    const ring = rolled('Ring', 'magic', (item) => magicFind(item) > 0);
    const rares = [rolled('Short Sword', 'rare', () => true), rolled('Short Sword', 'rare', () => true)];
    const p = await player();
    const run = await startRun(p);
    play(p, run, 30);
    gain(p.sync.save, { items: [ring, ...rares] });
    await run.send();
    if (wear) {
      const sync = p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean }; flush(): Promise<void> };
      expect(sync.act({ kind: 'equip', cls: CLS, owner: 'hero', item: ring.id, stash: false }).ok).toBe(true);
      await sync.flush();
    }
    play(p, run, 90);
    await run.send();
    await run.finish('quit');
    const stats = JSON.parse(p.rows('SELECT stats FROM run_stats')[0].stats as string) as RunStats;
    return { luck: stats.luck, mf: magicFind(ring) };
  }

  it('reads a hero wearing Magic Find as finding what her Magic Find gives: items name it `magicFind`, never `mf`', async () => {
    // The reading summed worn mods named `mf`, which no item has: every hero's Magic Find read 0, and most of
    // one player's beta runs were wrongly flagged for luck.
    const bare = await luckOf(false);
    const worn = await luckOf(true);
    expect(bare.luck).toBeGreaterThan(0);
    expect(worn.luck).toBeCloseTo(bare.luck / (1 + worn.mf / 250), 6);
  });
});

describe("a Terror tier's luck, against what a whole tier drops (HOR-8158)", () => {
  const ring = (rarity: string) => () => rolled('Ring', rarity);
  function rolled(base: string, rarity: string): Save {
    useItemStats(itemStats());
    return JSON.parse(JSON.stringify(rollBase(base, rarity, 40, 85, CLS))) as Save;
  }

  /**
   * A tier-50 run of two batches, played as the Pit takes it (HOR-8179: its boss fallen first, its finds within what he
   * pays, pitItemsMost), that claims `rares` rare rings, half in each, and a magic one: the first half dropped again
   * before the second batch (sold or left on the floor, as a full bag's are), so a count of what her bag kept would see
   * half.
   */
  async function tierLuck(rares: number) {
    seedRandom(8158);
    const p = await player();
    await p.server.call('POST', `/v1/save/${p.mode}/smoke-terror`, { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: 50 } });
    const loaded = await p.client.load(p.mode);
    const sync = new OnlineSync(p.client, p.mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier: 50, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 4, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' } });
    const first = Array.from({ length: Math.ceil(rares / 2) }, ring('rare'));
    const second = Array.from({ length: Math.floor(rares / 2) }, ring('rare'));
    play({ ...p, sync } as Player, run, 60);
    // A Terror tier pays only as its boss falls (HOR-8179, the Pit): he falls first.
    run.event('boss', { act: 4, last: true, tier: 50 });
    gain(sync.save, { items: [...first, ring('magic')()] });
    await run.send();
    const firstIds = new Set(first.map((i) => i.id));
    sync.save.inventoryByClass[CLS] = sync.save.inventoryByClass[CLS].filter((i: Save) => !firstIds.has(i.id));
    play({ ...p, sync } as Player, run, 60);
    gain(sync.save, { items: second });
    await run.send();
    await run.finish('quit');
    const stats = JSON.parse(p.rows('SELECT stats FROM run_stats')[0].stats as string) as RunStats;
    const flags = JSON.parse(p.rows('SELECT flags FROM run_stats')[0].flags as string) as string[];
    const ended = p.rows('SELECT ended, why FROM runs')[0] as { ended: number | null; why: string | null };
    return { stats, flags, ended, mf: heroMagicFind(sync.save) };
  }
  const heroMagicFind = (save: Save) => rules().magicFind(save, CLS);
  // A whole tier's statistics as the account object reads them: `rare` found against `mean`, its whole tier's.
  const read = (rare: number, mean: number): RunStats => ({ minutes: 2, inputs: 40, regularity: 0.9, fastest: 4, gold: 0, xp: 0, items: 0, luck: rare / mean, rare, tierRares: mean, session: 1 });

  it("reads a tier's finds against what a whole tier drops, every rare one its batches claimed, sold since or kept", async () => {
    const mean = tierRares(50, 0);
    // All the Pit's boss pays at T50 (pitItemsMost: two picks and one more): two rare rings and a magic one.
    const most = rules().pitItemsMost(50);
    expect(most).toBe(3);
    const honest = await tierLuck(most - 1);
    // Accepted: no refusal ended it.
    expect(honest.ended.why).toBeNull();
    expect(honest.mf).toBe(0);
    expect(honest.stats.tierRares).toBeCloseTo(mean, 6);
    // Both halves: the first left her bag before the run ended. The magic ring isn't counted.
    expect(honest.stats.rare).toBe(2);
    expect(honest.stats.luck).toBeCloseTo(2 / mean, 6);
    expect(honest.flags).toEqual([]);
  });

  /**
   * A run of The Siege (its ticket at tier 1) whose two minutes claim `rares` rare rings and a magic one: The Siege
   * drops as a horde does, far past a Terror tier's table (HOR-9071: live's honest Siege runs flagged for luck).
   */
  async function siegeLuck(rares: number) {
    seedRandom(9071);
    const p = await player();
    await p.server.call('POST', `/v1/save/${p.mode}/smoke-terror`, { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: 1 } });
    const loaded = await p.client.load(p.mode);
    const sync = new OnlineSync(p.client, p.mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'siege', difficulty: 'hell', tier: 1, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'siege' } });
    play({ ...p, sync } as Player, run, 60);
    gain(sync.save, { items: [...Array.from({ length: rares }, ring('rare')), ring('magic')()] });
    await run.send();
    play({ ...p, sync } as Player, run, 60);
    await run.finish('quit');
    const stats = JSON.parse(p.rows('SELECT stats FROM run_stats')[0].stats as string) as RunStats;
    const flags = JSON.parse(p.rows('SELECT flags FROM run_stats')[0].flags as string) as string[];
    const ended = p.rows('SELECT ended, why FROM runs')[0] as { ended: number | null; why: string | null };
    return { stats, flags, ended, mf: heroMagicFind(sync.save) };
  }

  it("reads a run of The Siege's luck and flags nothing for it: a Terror tier's table isn't The Siege's (HOR-9071)", async () => {
    // The owner's "ok" to option 3 (3 Dec): read, flagging nothing till The Siege's own odds are measured, as luck is
    // outside Terror (HOR-8412). Thirty rare rings in two minutes: past the most a whole tier 1 honestly drops.
    expect(30).toBeGreaterThan(luckMost(tierRares(1, 0)));
    const lucky = await siegeLuck(30);
    expect(lucky.ended.why).toBeNull();
    expect(lucky.mf).toBe(0);
    expect(lucky.flags).toEqual([]);
    // Read and kept, as outside Terror: her finds a minute against her Magic Find's, no tier's table.
    expect(lucky.stats.tierRares).toBeNull();
    expect(lucky.stats.rare).toBe(30);
    expect(lucky.stats.luck).toBeGreaterThan(0);
  });

  it('flags a run with its drops doubled', () => {
    // The Pit's bound keeps a run's finds far under a whole tier's (above), so a doubled tier is read here as its
    // statistics: the richest T50 the measure found (RICHEST: a Barbarian's 36 at her gear's 50 Magic Find), here at
    // none, is no flag, and twice it is.
    const mean = tierRares(50, 0);
    expect(flagsOf(read(36, mean), { gold: 0, xp: 0, items: 0 })).toEqual([]);
    expect(flagsOf(read(72, mean), { gold: 0, xp: 0, items: 0 })).toEqual(['luck']);
  });
});

/**
 * The richest honest whole tier tools/harness/luck.ts found in each of its cells (HOR-8158), [tier, Magic Find, rare and
 * better items]: every class's first archetype, 9 to 35 clears a cell (50 Magic Find is her gear's alone).
 */
const RICHEST: readonly (readonly [tier: number, magicFind: number, rares: number])[] = [
  [1, 50, 13],
  [1, 600, 21],
  [50, 50, 36],
  [50, 600, 48],
  [150, 50, 86],
  [150, 600, 86],
  [300, 50, 142],
  [300, 600, 132],
];

describe('luck in a Terror tier: the baseline and the most an honest run finds (HOR-8158)', () => {
  const stats = (rare: number, mean: number): RunStats => ({ minutes: 3, inputs: 40, regularity: 0.9, fastest: 4, gold: 0, xp: 0, items: 0, luck: rare / mean, rare, tierRares: mean, session: 1 });
  const none = { gold: 0, xp: 0, items: 0 };

  it("follows the measured tiers on the line between them and on past the last, and Magic Find as D2 diminishes rares'", () => {
    for (const [tier, zero, six] of TIER_RARES) {
      expect(tierRares(tier, 0)).toBeCloseTo(zero, 6);
      expect(tierRares(tier, 600)).toBeCloseTo(six, 6);
    }
    const [[t0, r0], [t1, r1]] = [TIER_RARES[0], TIER_RARES[1]];
    expect(tierRares((t0 + t1) / 2, 0)).toBeCloseTo((r0 + r1) / 2, 6);
    const [[ta, ra], [tb, rb]] = TIER_RARES.slice(-2);
    expect(tierRares(2 * tb - ta, 0)).toBeCloseTo(2 * rb - ra, 6);
    // Below tier 1, tier 1's.
    expect(tierRares(0, 0)).toBe(tierRares(1, 0));
    // Magic Find raises it, less and less, never past twice 600's rise.
    const [, zero, six] = TIER_RARES[0];
    expect(tierRares(1, 300)).toBeGreaterThan(zero);
    expect(tierRares(1, 600) - tierRares(1, 300)).toBeLessThan(tierRares(1, 300) - zero);
    expect(tierRares(1, 1e9)).toBeLessThan(zero + 2 * (six - zero) + 1e-9);
  });

  it("counts Poisson's chance exactly, a deep tier's thousands too", () => {
    for (const m of [0.5, 4, 12, 40]) {
      let pmf = Math.exp(-m);
      let cdf = 0;
      for (let k = 0; k < 3 * m + 10; k++) {
        cdf += pmf;
        expect(poissonAbove(k, m)).toBeCloseTo(1 - cdf, 9);
        pmf *= m / (k + 1);
      }
    }
    expect(poissonAbove(5000, 5000)).toBeCloseTo(0.5 - 0.5 * 0.0056, 2);
    expect(poissonAbove(-1, 3)).toBe(1);
    expect(poissonAbove(0, 0)).toBe(0);
  });

  it("flags past the least count an honest whole tier passes with FLAGS.luckChance at most, at TIER_SPREAD's spread", () => {
    for (const mean of [0.5, 8, 26, 105, 330, 5000]) {
      const most = luckMost(mean);
      expect(honestAbove(most, mean)).toBeLessThan(FLAGS.luckChance);
      expect(honestAbove(most - 1, mean)).toBeGreaterThanOrEqual(FLAGS.luckChance);
      // Wider than chance alone: the spread's.
      expect(most).toBeGreaterThan(mean + 3 * Math.sqrt(mean));
    }
    expect(luckMost(0)).toBe(0);
    expect(TIER_SPREAD).toBeGreaterThan(0.23);
  });

  it('holds an honest run under its flag at each measured tier, and flags a doubled drop', () => {
    for (const [tier, mf, richest] of RICHEST) {
      const mean = tierRares(tier, mf);
      // The tier's average and the richest honest whole tier measured pass.
      expect(flagsOf(stats(Math.round(mean), mean), none)).toEqual([]);
      expect(flagsOf(stats(richest, mean), none)).toEqual([]);
      // Its drops doubled are flagged.
      expect(flagsOf(stats(2 * richest, mean), none)).toEqual(['luck']);
    }
  });

  it('flags fewer than 1 honest run in 200: whole tiers at the spread measured, by chance', () => {
    // mulberry32, seeded: the same runs every time.
    let state = 8158;
    const random = () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const poisson = (m: number) => {
      // Knuth's, in steps so a deep tier's mean doesn't underflow.
      let k = 0;
      for (let left = m; left > 0; left -= 30) {
        const floor = Math.exp(-Math.min(30, left));
        for (let p = random(); p > floor; p *= random()) k++;
      }
      return k;
    };
    // The measure's spread at its widest (0.23), and as wide as the flag allows for (TIER_SPREAD).
    for (const sigma of [0.23, TIER_SPREAD]) {
      let flagged = 0;
      let runs = 0;
      for (const tier of [1, 50, 150, 300, 1000]) {
        for (const mf of [0, 300, 600]) {
          const mean = tierRares(tier, mf);
          for (let i = 0; i < 1000; i++) {
            runs++;
            if (flagsOf(stats(poisson(mean * Math.exp(sigma * normal() - (sigma * sigma) / 2)), mean), none).length) flagged++;
          }
        }
      }
      expect(flagged / runs).toBeLessThan(1 / 200);
    }
  });
});

describe("the page's engine family, for the owner alone (HOR-8091)", () => {
  // Honest runs part from their replays on some players' pages and never on our own (HOR-8019): the act header names the
  // page's engine family (src/game/online/platform.ts), the server keeps it with the run, and each run's first verdict
  // counts it by day, so the owner can set refusals against proven runs by engine (`online:mod -- engines`).
  const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
  // An honest verdict: what the run claims, and her death where the run says, its last tick.
  const honest = (job: ReplayJob) => ({ items: {}, gold: 100, xp: 700, died: job.batches.at(-1)!.from + job.batches.at(-1)!.count });
  const engines = async (p: Player, days?: number) => {
    p.server.env.ADMIN_KEY = ADMIN;
    const answer = await p.server.call('GET', `/v1/admin/engines${days ? `?days=${days}` : ''}`, { headers: { authorization: `Bearer ${ADMIN}` } });
    return (await answer.json()) as { since: string; engines: { day: string; platform: string; proven: number; refused: number }[] };
  };

  it("keeps the run's family from its first header, counts its verdict once, and never tells the player", async () => {
    const p = await player('softcore', 'all');
    const day = new Date(p.server.now).toISOString().slice(0, 10);
    const proven = await rankedRun(p, [], undefined, { platform: 'webkit/desktop' });
    service = honest;
    await p.server.deliver();
    expect(p.rows(`SELECT platform FROM runs WHERE id = '${proven}'`)).toEqual([{ platform: 'webkit/desktop' }]);
    const refused = await rankedRun(p, [], undefined, { platform: 'webkit/desktop' });
    service = (job) => (job.run === refused ? { parted: { act: 2, tick: 900, why: "the world's checksum differs from batch 2's" }, agreed: [1] } : honest(job));
    await p.server.deliver();
    const counted = await engines(p);
    expect(counted.engines).toEqual([{ day, platform: 'webkit/desktop', proven: 1, refused: 1 }]);
    // Her own answers never name it.
    expect(JSON.stringify(await p.proof(proven, false))).not.toContain('webkit');
    expect(JSON.stringify(await p.proof(refused, false))).not.toContain('webkit');
  });

  it('keeps a family it knows alone: anything else in the header is "other", and a header naming none "unknown"', async () => {
    const p = await player('softcore', 'all');
    service = honest;
    const ua = await rankedRun(p, [], undefined, { platform: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' });
    await p.server.deliver();
    const none = await rankedRun(p, [], undefined, {});
    await p.server.deliver();
    expect(p.rows(`SELECT id, platform FROM runs WHERE id IN ('${ua}', '${none}') ORDER BY started`)).toEqual([
      { id: ua, platform: 'other' },
      { id: none, platform: null },
    ]);
    const counted = (await engines(p, 1)).engines.map((e) => [e.platform, e.proven, e.refused]).sort();
    expect(counted).toEqual([
      ['other', 1, 0],
      ['unknown', 1, 0],
    ]);
  });

  it("passes the page's session on with the header (HOR-8849): the run is judged as ever, and its replay is handed it", async () => {
    const p = await player('softcore', 'all');
    const session = { up: 734, runs: 3, reloads: 1, hidden: 2 };
    const handed: unknown[] = [];
    service = (job) => (handed.push(job.acts.find((a) => a.header)?.header), honest(job));
    const run = await rankedRun(p, [], undefined, { platform: 'blink/electron', session });
    await p.server.deliver();
    expect((await p.proof(run)).truth).toBe('proven');
    expect(handed).toEqual([expect.objectContaining({ platform: 'blink/electron', session })]);
    // Her own answers never name it.
    expect(JSON.stringify(await p.proof(run, false))).not.toContain('reloads');
  });
});

// HOR-9343 (two players' runs): a hero won her tier with stat
// points unspent and, her run's end still held for a move (HOR-7693), placed them with the camp's "+" (Game.ts
// spendStatPoints: a save action, no command in her run's log). The server noted it on the open run and folded it into
// the end's copy (run.ts `applied`, HOR-7725), so the end's batch said her stats were the points more; her replay, with
// nothing to place them, said they weren't, and refused an honest run: "stats 705 claimed, 700 replayed".
const { SCENARIOS } = (await import('../../tests/saveScenarios.ts' as string)) as { SCENARIOS: { name: string; save(): Save }[] };
describe('a camp stat spend while her run is still open (HOR-9343)', () => {
  const sumOf = (o: Record<string, number>) => Object.values(o).reduce((n, v) => n + v, 0);

  /** A player whose bank holds a hero with `unspent` stat points, on the server's save and the game's copy alike. */
  async function banked(unspent: number) {
    const p = await player('softcore', 'all');
    const save = SCENARIOS.find((s) => s.name === "a run banked as Normal's Baal fell")!.save();
    save.heroes[CLS].kept.build.unspent = unspent;
    const object = [...p.server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    object.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(save));
    const loaded = await p.client.load('softcore');
    p.sync = new OnlineSync(p.client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    return { p, stats: sumOf(save.heroes[CLS].kept.build.attributes) };
  }

  it("places no stat her run claimed: the replay, with no command to place them, proves the run", async () => {
    const { p, stats } = await banked(5);
    const run = await startRun(p);
    play(p, run, 30);
    await run.send();
    play(p, run, 5);
    // The camp's "+": the points she had, placed while the server still holds her run open.
    expect((p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act({ kind: 'spendPoints', cls: CLS, attribute: 'vitality', n: 5 }).ok).toBe(true);
    await run.finish('death');
    const id = run.ticket.run as string;
    expect(sumOf(p.sync.save.heroes[CLS].kept.build.attributes)).toBe(stats + 5);
    const end = (job: ReplayJob) => job.batches.at(-1)!.from + job.batches.at(-1)!.count;
    service = (job) => ({ died: end(job), reach: { stats } });
    await p.server.deliver();
    expect((await p.proof(id)).jobs[0]?.verdict?.judged).toMatchObject({ kind: 'proven' });
  });

  it('allows the points the camp placed and no more: a "+" asking for more than she had says what it placed', async () => {
    const { p, stats } = await banked(3);
    const run = await startRun(p);
    play(p, run, 30);
    await run.send();
    // Asked for a thousand, it places her three (meta.ts placePoints): the run is allowed those three alone.
    expect((p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act({ kind: 'spendPoints', cls: CLS, attribute: 'vitality', n: 1000 }).ok).toBe(true);
    play(p, run, 5);
    // A batch after it says a point more than play and the camp gave her: refused, as before.
    p.sync.save.heroes[CLS].kept.build.attributes.strength += 1;
    await run.finish('death');
    const id = run.ticket.run as string;
    const end = (job: ReplayJob) => job.batches.at(-1)!.from + job.batches.at(-1)!.count;
    service = (job) => ({ died: end(job), reach: { stats } });
    await p.server.deliver();
    expect((await p.proof(id)).jobs[0]?.verdict?.judged).toMatchObject({ kind: 'refused', why: `stats ${stats + 1} claimed, ${stats} replayed` });
  });
});
