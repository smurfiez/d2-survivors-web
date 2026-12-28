// Every run stays provable across an update (HOR-7841). On 13 Nov a beta update replaced staging's one simulation, so
// every run not yet proven as it landed came back unplayable 'build' (HOR-7802) and held its account's later places
// (HOR-7772): both testers' boards stayed empty till a moderator settled them by hand, and their places then stayed
// "being checked" till a republish. Now each put keeps the build's simulation under its commit, a run is replayed on the
// one its act header's commit names, and a place waiting on a gap is written again as the gap closes.
//
// The replay box is stood in for as service.ts and play.ts are: it holds each build it's handed under the name it's
// handed (`take`), and a job played on a simulation stamped with another commit than the run's header names is
// unplayable 'build' (the real tools/replay/start.ts otherBuild, the check play.ts makes). Runs are played through the
// game's own run client against the Worker's handler on fakes.ts, as replayCost.test.ts plays them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { buildKey, commitKey, consume, pullReplays } from '../src/replayer.ts';
import { otherBuild, playedCommit } from '../../tools/replay/start.ts';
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
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A simulation as bundle.ts makes it, as far as this reads it: the commit stamped in it (its sim.json). */
const sim = (commit: string) => JSON.stringify({ commit });
/** Two beta builds' commits, a third never put (a modified page's), and two releases'. */
const A = '646c4c326';
const B = '2eba1a135';
const NEVER = 'dfd0b9217';
const R1 = { id: '20261120.1', commit: 'a1b2c3d4e' };
const R2 = { id: '20261127.1', commit: 'f9e8d7c6b' };

/** A server whose replays go to a stood-in box (the module's header), with what R2 holds to begin with. */
function server(runs: Record<string, string>) {
  const RUNS = fakeBucket(runs);
  const queue = fakeQueue();
  const s = testServer({ RUNS, TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none', ADMIN_KEY: ADMIN });
  /** What the box holds by name (service.ts take: a name it holds is kept). */
  const held = new Map<string, string>();
  /** Each job the box played: its run, the name it was handed, the commit stamped in that simulation, the answer. */
  const played: { run: string; build: string; commit: string | null; unplayable?: string }[] = [];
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
    const kept = held.get(job.build);
    if (!kept) return Response.json({ v: 1, id: job.id, error: `no simulation for build ${job.build}`, parted: null, agreed: [], died: null, items: {}, gold: 0, xp: 0, ticks: 0, seconds: 0, bootSeconds: 0, maxRssMB: 0 });
    // play.ts: a run from another build's page is unplayable, judged by no checksum of this one (HOR-7802).
    const commit = (JSON.parse(kept) as { commit?: string }).commit ?? null;
    const other = otherBuild(job, commit);
    played.push({ run: job.run, build: job.build, commit, ...(other && { unplayable: 'build' }) });
    const verdict: ReplayVerdict = { v: 1, id: job.id, parted: null, agreed: other ? [] : job.acts.map((a) => a.n), died: null, items: {}, gold: 1e9, xp: 1e9, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 600, ...(other && { error: other, unplayable: 'build' }) };
    return Response.json(verdict);
  });
  /** The queue delivered till it's empty, and as it runs dry the five-minute cron's pull of the jobs parked in D1 (HOR-8473). */
  const deliver = async () => {
    for (let i = 0; i < 20; i++) {
      if (!queue.sent.length) await pullReplays(s.env, s.now, true);
      if (!queue.sent.length) break;
      await consume(queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
    }
  };
  const admin = async (method: 'GET' | 'POST', path: string, body?: Record<string, unknown>) => {
    const answer = await s.call(method, `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, ...(body && { body: { actor: 'test', ...body } }) });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const dial = (name: string, value: number | null) => admin('POST', '/replays', { dial: name, value, reason: 'the test' });
  return Object.assign(s, { RUNS, queue, held, played, deliver, admin, dial });
}
type Server = ReturnType<typeof server>;

/** A beta update's put (bundle.ts put staging): the simulation as the latest `dev` and kept under its commit. */
async function betaPut(s: Server, commit: string) {
  await s.RUNS.put(buildKey('dev'), sim(commit));
  await s.RUNS.put(commitKey(commit), sim(commit));
}

/** A signed-in player whose page calls as `build` (staging's "dev", a release's id). */
async function player(s: Server, name: string, build = 'dev') {
  const { body } = await signIn(s, `${name.toLowerCase()}@example.com`, { session: 'bearer', name });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}` };
  const page = { build };
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      const answer = await s.call(method, path, { headers: { ...auth, 'x-d2s-build': page.build }, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const object = () => s.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db;
  return { id: body.account.id as string, auth, client, object, page };
}
type Player = Awaited<ReturnType<typeof player>>;

async function syncOf(p: Player) {
  const loaded = await p.client.load('softcore');
  return new OnlineSync(p.client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
}

function play(s: Server, run: Run, seconds: number) {
  for (let i = 0; i < seconds * 30; i++) run.turn({ move: { x: 0, y: 0 } });
  s.advance(seconds * 1000);
}

/** The act header a page of `label` sends (Game.ts beginActLog): its build label names the commit it was built from. */
const header = (act: number, label: string, kind: string) => ({ act, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind }, build: label });

/** A Terror clear of `seconds` on a page labelled `label`, its record sent with its win. Its id. */
async function tierRun(s: Server, p: Player, label: string, seconds: number, tier = TIER) {
  await s.call('POST', '/v1/save/softcore/smoke-terror', { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: tier } });
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader(header(4, label, 'terror'));
  for (let left = seconds; left > 0; left -= 30) {
    play(s, run, Math.min(30, left));
    if (left > 30) await run.send();
  }
  const id = ticket.run as string;
  const sent = testRecord(CLS, tier, id) as { hero?: { level?: number; xp?: number; skills?: { id: string; level: number }[] } };
  const hero = sent.hero;
  if (hero && typeof hero.level === 'number') {
    const heroes = (sync.save.heroes ??= {}) as Record<string, any>;
    const self = (heroes[CLS] ??= {});
    self.run = { ...(self.run ?? {}), run: { ...(self.run?.run ?? {}), level: hero.level, xp: hero.xp ?? 0 }, build: { ...(self.run?.build ?? {}), level: hero.level, skills: (hero.skills ?? []).map((k) => ({ id: k.id, level: k.level })) } };
  }
  run.event('boss', { act: 5, last: true, tier });
  await run.finish('won', sent);
  return id;
}

/** A Normal run of one act on a page labelled `label`, quit at its end: on no board, replayed only when asked. Its id. */
async function plainRun(s: Server, p: Player, label: string) {
  const sync = await syncOf(p);
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader(header(0, label, 'run'));
  play(s, run, 31);
  await run.send();
  await run.finish('quit');
  return ticket.run as string;
}

/** The run's row as anyone reads the board (its proof in D1), and whether it's among the public rows. */
const proofRow = (s: Server, run: string) => (s.db.prepare('SELECT proof FROM board_runs WHERE id = ?').get(run) as { proof: string } | undefined)?.proof;
async function onBoard(s: Server, run: string, tier = TIER) {
  const body = (await (await s.call('GET', `/v1/lb/boards/tier-${tier}?class=${CLS}`, { headers: { 'x-d2s-build': '' } })).json()) as { rows?: { id: string }[] };
  return (body.rows ?? []).some((r) => r.id === run);
}
/** Every step a moderator took on a run or an account (none, here): the test's own dials aside. */
const moderation = (s: Server) => s.db.prepare("SELECT action FROM moderation WHERE actor != 'replays' AND action != 'replays'").all();
const jobsOf = (p: Player) => p.object().prepare('SELECT reason, run, state FROM replay_jobs ORDER BY rowid').all() as { reason: string; run: string; state: string }[];
const beta = (commit: string) => `preview batch/next ·${commit}`;

describe('a beta update leaves every run provable (HOR-7841, 13 Nov)', () => {
  it("a clear on build A, an update to B before its replay: proven on A's simulation, and the account's later place on B ranks by itself", async () => {
    const s = server({});
    await betaPut(s, A);
    const p = await player(s, 'Desk');
    await s.dial('hero-acts', 0);
    // Her clear on A's page, its replay queued; the beta's update lands before it plays (13 Nov: 85 of a player's waited so).
    const onA = await tierRun(s, p, beta(A), 90);
    expect(jobsOf(p).find((j) => j.run === onA)).toMatchObject({ state: 'queued' });
    await betaPut(s, B);
    await s.deliver();
    // Played on A's simulation, kept under A's commit, never on B's: proven, on its board.
    expect(s.played.filter((x) => x.run === onA)).toEqual([expect.objectContaining({ commit: A })]);
    expect(s.played.some((x) => x.unplayable)).toBe(false);
    expect(proofRow(s, onA)).toBe('proven');
    expect(await onBoard(s, onA)).toBe(true);
    // Her next place, faster, on B's page: replayed on B's, its chain whole, ranked.
    const onB = await tierRun(s, p, beta(B), 60);
    await s.deliver();
    expect(s.played.filter((x) => x.run === onB).every((x) => x.commit === B)).toBe(true);
    expect(proofRow(s, onB)).toBe('proven');
    expect(await onBoard(s, onB)).toBe(true);
    // Not one moderator's step.
    expect(moderation(s)).toEqual([]);
    expect((await s.admin('GET', '/other-build')).body.runs).toEqual([]);
  });

  it("an unproven run on A in the account's chain, the update, then a place on B: the chain's replay on A proves it, and the place ranks", async () => {
    const s = server({});
    await betaPut(s, A);
    const p = await player(s, 'Kashya');
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('background', 0);
    const onA = await plainRun(s, p, beta(A));
    // Nothing replays a run on no board till a place's chain asks.
    expect(jobsOf(p)).toEqual([]);
    await betaPut(s, B);
    const onB = await tierRun(s, p, beta(B), 60);
    expect(jobsOf(p).find((j) => j.run === onA)).toMatchObject({ reason: 'chain' });
    await s.deliver();
    expect(s.played.filter((x) => x.run === onA)).toEqual([expect.objectContaining({ commit: A })]);
    expect(proofRow(s, onB)).toBe('proven');
    expect(await onBoard(s, onB)).toBe(true);
    expect(moderation(s)).toEqual([]);
  });

  it('a place on B proven before the run on A before it: written "being checked", then proven on the board as that run proves, no republish', async () => {
    const s = server({});
    await betaPut(s, A);
    const p = await player(s, 'Gheed');
    await s.dial('hero-acts', 0);
    const onA = await tierRun(s, p, beta(A), 90);
    await betaPut(s, B);
    // The box down for the first: the place on B is proven on its own first, with the run on A before it unproven.
    const first = s.queue.take();
    const onB = await tierRun(s, p, beta(B), 60);
    await s.deliver();
    expect(proofRow(s, onA)).not.toBe('proven');
    expect(proofRow(s, onB)).not.toBe('proven');
    expect(await onBoard(s, onB)).toBe(false);
    // The box back: the run on A proven on A's simulation, and both rows proven as anyone reads them, at once.
    for (const m of first.batch.messages) s.queue.sent.push({ body: m.body });
    await s.deliver();
    expect(s.played.filter((x) => x.run === onA).at(-1)).toMatchObject({ commit: A });
    expect(proofRow(s, onA)).toBe('proven');
    expect(proofRow(s, onB)).toBe('proven');
    expect(await onBoard(s, onB)).toBe(true);
    expect(moderation(s)).toEqual([]);
  });

  it("a header naming a commit never put is still held, never counted as done: no dodging a replay (HOR-7802's anti-cheat)", async () => {
    const s = server({});
    await betaPut(s, A);
    await betaPut(s, B);
    const p = await player(s, 'Forger');
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('background', 0);
    // A modified page names a commit no put kept: handed the latest, its replay says it unplayable, held "being checked".
    const forged = await plainRun(s, p, beta(NEVER));
    const placed = await tierRun(s, p, beta(B), 60);
    await s.deliver();
    expect(s.played.find((x) => x.run === forged)).toMatchObject({ commit: B, unplayable: 'build' });
    expect(jobsOf(p).find((j) => j.run === forged)).toMatchObject({ state: 'error' });
    expect(proofRow(s, placed)).toBe('checking');
    expect(await onBoard(s, placed)).toBe(false);
    expect((await s.admin('GET', '/other-build')).body.runs).toEqual([expect.objectContaining({ run: forged })]);
  });

  it('a run of a build put before HOR-7841 kept them comes back unplayable as before; its commit kept since (bundle.ts --root), replay-again proves it and the place ranks', async () => {
    const s = server({});
    // A's simulation put as `dev` alone (the old put), then B's update.
    await s.RUNS.put(buildKey('dev'), sim(A));
    const p = await player(s, 'Hratli');
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('background', 0);
    const onA = await plainRun(s, p, beta(A));
    await betaPut(s, B);
    const placed = await tierRun(s, p, beta(B), 60);
    await s.deliver();
    expect(jobsOf(p).find((j) => j.run === onA)).toMatchObject({ state: 'error' });
    expect(proofRow(s, placed)).toBe('checking');
    // A's commit kept from its checkout (bundle.ts put staging --root <A's worktree> --commit-only), then replay-again.
    await s.RUNS.put(commitKey(A), sim(A));
    expect((await s.admin('POST', '/replay-again', { account: p.id, mode: 'softcore', reason: "A's simulation kept" })).status).toBe(200);
    await s.deliver();
    expect(s.played.filter((x) => x.run === onA).at(-1)).toMatchObject({ commit: A });
    expect(proofRow(s, placed)).toBe('proven');
    expect(await onBoard(s, placed)).toBe(true);
  });

  it("reads the commit as the replay's own check does, from the first act header that has one", () => {
    const job = { acts: [{ n: 1, header: null }, { n: 2, header: { build: beta(A) } }], batches: [{ act: 2, count: 30 }] };
    expect(playedCommit(job)).toBe(A);
    expect(playedCommit({ acts: [{ n: 1, header: { build: 'dev' } }], batches: [] })).toBeNull();
  });
});

describe("a place already proven, its row written while a run before it wasn't (HOR-7841, the lead's 13 Nov)", () => {
  // The update that brought the proven chain (HOR-7772) found two players' places proven, with runs before them
  // never replayed: written again, each row said "being checked" (boardRows.ts publishRun's gap). Their chains whole
  // since, the rows stayed so till a moderator's republish: only places still "checking" were written again.
  async function provenThenGapped(s: Server, p: Player) {
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('background', 0);
    // Before the chain: a run on no board never replayed, then a clear proven on its own.
    await s.dial('chain-runs', 0);
    const before = await plainRun(s, p, beta(A));
    const placed = await tierRun(s, p, beta(A), 90);
    await s.deliver();
    expect(proofRow(s, placed)).toBe('proven');
    // The chain on, and the row written again (any write of it: the update's own republish on 13 Nov).
    await s.dial('chain-runs', null);
    await s.admin('POST', '/republish', { account: p.id, reason: 'the update' });
    expect(proofRow(s, placed)).toBe('unchecked');
    return { before, placed };
  }

  it('is written proven by itself once the run before it is proven by a replay', async () => {
    const s = server({});
    await betaPut(s, A);
    const p = await player(s, 'Elzix');
    const { before, placed } = await provenThenGapped(s, p);
    // Her next place, on another tier's board: its chain asks for the run before, proven, and both rows say so.
    const next = await tierRun(s, p, beta(A), 60, TIER + 1);
    await s.deliver();
    expect(s.played.some((x) => x.run === before)).toBe(true);
    expect(proofRow(s, next)).toBe('proven');
    expect(proofRow(s, placed)).toBe('proven');
    expect(await onBoard(s, placed)).toBe(true);
    // Written once: no longer noted as waiting on a gap.
    expect(p.object().prepare('SELECT run FROM gapped_rows').all()).toEqual([]);
  });

  it('is written proven by itself once a moderator settles the run before it', async () => {
    const s = server({});
    await betaPut(s, A);
    const p = await player(s, 'Lysander');
    const { before, placed } = await provenThenGapped(s, p);
    // The run before settled by hand (its replay errs for good, say): the place's row follows at once.
    p.object().prepare("UPDATE runs SET proof = 'checking' WHERE id = ?").run(before);
    expect((await s.admin('POST', '/run/settle', { run: before, account: p.id, mode: 'softcore', reason: 'looked at' })).body).toEqual({ run: before, was: 'checking' });
    expect(proofRow(s, placed)).toBe('proven');
  });

  it("writes only the rows that waited: a later proof or settle leaves every other place's row alone (each proof rewrote them all)", async () => {
    const s = server({});
    await betaPut(s, A);
    const p = await player(s, 'Ormus');
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('background', 0);
    // A run on a page naming a commit no put kept yet, held; the place after it settled past it by hand.
    const old = await plainRun(s, p, beta(NEVER));
    const first = await tierRun(s, p, beta(A), 90);
    await s.deliver();
    expect(jobsOf(p).find((j) => j.run === old)).toMatchObject({ state: 'error' });
    expect((await s.admin('POST', '/run/settle', { run: first, account: p.id, mode: 'softcore', reason: 'looked at', pastChain: true })).body).toMatchObject({ run: first, was: 'checking' });
    // Her next place: past the proven point, nothing before it unproven: proven and written so, never noted.
    const next = await tierRun(s, p, beta(A), 60, TIER + 1);
    await s.deliver();
    expect(proofRow(s, first)).toBe('proven');
    expect(proofRow(s, next)).toBe('proven');
    expect(p.object().prepare('SELECT run FROM gapped_rows').all()).toEqual([]);
    // Marked, so a write of either row shows; then the old run proven at last (its commit kept, asked again). The mark is
    // JSON, as every row is: the index of rows before their replay reads each row's `accepted` (migration 0031, HOR-8468).
    const marked = () => (s.db.prepare(`SELECT id FROM board_runs WHERE row = '"untouched"' ORDER BY id`).all() as { id: string }[]).map((r) => r.id);
    s.db.prepare(`UPDATE board_runs SET row = '"untouched"' WHERE id IN (?, ?)`).run(first, next);
    expect(marked()).toEqual([first, next].sort());
    await s.RUNS.put(commitKey(NEVER), sim(NEVER));
    await s.admin('POST', '/replay-again', { account: p.id, mode: 'softcore', reason: 'its commit kept' });
    await s.deliver();
    expect(s.played.filter((x) => x.run === old).at(-1)).toMatchObject({ commit: NEVER });
    expect(s.played.filter((x) => x.run === old).at(-1)?.unplayable).toBeUndefined();
    expect(marked()).toEqual([first, next].sort());
    expect(proofRow(s, next)).toBe('proven');
  });
});

describe('a live release keeps every earlier release provable (HOR-7841)', () => {
  it("a clear on release R1, then R2 put: R1's run is proven on R1's simulation, and her place on R2 ranks", async () => {
    // Each release's simulation put once under its own id (deploy.sh: bundle.ts put live --id <build>), never replaced.
    const s = server({ [buildKey(R1.id)]: sim(R1.commit) });
    const p = await player(s, 'Akara', R1.id);
    await s.dial('hero-acts', 0);
    const onR1 = await tierRun(s, p, `${R1.id} ·${R1.commit}`, 90);
    expect(jobsOf(p).find((j) => j.run === onR1)).toMatchObject({ state: 'queued' });
    // Release R2: its simulation put beside R1's, R1's left as it was.
    await s.RUNS.put(buildKey(R2.id), sim(R2.commit));
    expect(await (await s.RUNS.get(buildKey(R1.id)))!.text()).toBe(sim(R1.commit));
    await s.deliver();
    expect(s.played.filter((x) => x.run === onR1)).toEqual([expect.objectContaining({ build: R1.id, commit: R1.commit })]);
    expect(proofRow(s, onR1)).toBe('proven');
    expect(await onBoard(s, onR1)).toBe(true);
    // She reloads onto R2: her faster clear replayed on R2's, ranked, and the box holds both releases.
    p.page.build = R2.id;
    const onR2 = await tierRun(s, p, `${R2.id} ·${R2.commit}`, 60);
    await s.deliver();
    expect(s.played.filter((x) => x.run === onR2).every((x) => x.build === R2.id && x.commit === R2.commit)).toBe(true);
    expect(proofRow(s, onR2)).toBe('proven');
    expect(await onBoard(s, onR2)).toBe(true);
    expect([...s.held.keys()].sort()).toEqual([R1.id, R2.id]);
    expect(moderation(s)).toEqual([]);
  });

  it("an open run on R1 when R2 goes out finishes on R1's page and is proven on R1's simulation", async () => {
    const s = server({ [buildKey(R1.id)]: sim(R1.commit) });
    const p = await player(s, 'Kashya', R1.id);
    await s.dial('hero-acts', 0);
    await s.dial('backlog-runs', 0);
    await s.dial('background', 0);
    const onR1 = await plainRun(s, p, `${R1.id} ·${R1.commit}`);
    await s.RUNS.put(buildKey(R2.id), sim(R2.commit));
    p.page.build = R2.id;
    const placed = await tierRun(s, p, `${R2.id} ·${R2.commit}`, 60);
    await s.deliver();
    expect(s.played.filter((x) => x.run === onR1)).toEqual([expect.objectContaining({ build: R1.id, commit: R1.commit })]);
    expect(proofRow(s, placed)).toBe('proven');
  });
});
