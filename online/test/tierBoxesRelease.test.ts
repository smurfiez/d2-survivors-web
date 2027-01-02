// The release of 28 Nov, end to end on one account (HOR-8337's tier boxes with the board reset past T249, the owner's of
// 26-27 Nov: "reset the Terror boards, heroes keep their tiers"): a hero who climbed to T600 before it, with clears
// still waiting for their replays, meets the save's migration (version 22 boxes her at T400), the boards started over
// past 249, and plays on. Nothing of the proof machinery may fail her: the runs she played before are still replayed
// and proven from their own start saves (the chain behind her next place), their old clears never come back on the
// new boards, her save holds T400 and refuses T401, and her first clear after it is accepted, replayed, proven and
// placed. The game's own run client plays against fakes.ts, the replay service stood in for (boards.test.ts's harness).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { consume } from '../src/replayer.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';
import { testRecord } from './record.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  turn(intent: unknown): void;
  actHeader(header: unknown): void;
  event(kind: string, data?: Record<string, unknown>): void;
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
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};

const { rollOffers, freshTierHero } = (await import('../../src/game/terror.ts' as string)) as { rollOffers(tier: number): unknown[]; freshTierHero(cls: string): Save };

const CLS = 'sorceress';
const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A server whose replays go to a stood-in service that agrees with every run, with the admin key. */
function server() {
  const queue = fakeQueue();
  const played: string[] = [];
  const jobs: ReplayJob[] = [];
  const s = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none', ADMIN_KEY: ADMIN });
  const before = globalThis.fetch;
  const builds = new Set(['dev']);
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    const path = new URL(u).pathname;
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: [...builds] });
    if (init.method === 'PUT') {
      builds.add(path.split('/').pop()!);
      return Response.json({ ok: true });
    }
    const job = JSON.parse(String(init.body)) as ReplayJob;
    played.push(job.run);
    jobs.push(job);
    const verdict: ReplayVerdict = { v: 1, id: job.id, parted: null, agreed: job.acts.map((a) => a.n), died: null, items: {}, gold: 1e9, xp: 1e9, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 600 };
    return Response.json(verdict);
  });
  const deliver = async () => {
    for (let i = 0; i < 20 && queue.sent.length; i++) await consume(queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
  };
  const lb = async (path: string) => (await (await s.call('GET', `/v1/lb${path}`, { headers: { 'x-d2s-build': '' } })).json()) as Record<string, any>;
  const mod = async (path: string, body: Record<string, unknown>) => {
    const answer = await s.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, body: { actor: 'test', ...body } });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  return { ...s, queue, played, jobs, deliver, lb, mod };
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
  const object = () => s.accounts.objects.get(`${body.account.id as string}:softcore`)!;
  return { id: body.account.id as string, auth, client, object };
}
type Player = Awaited<ReturnType<typeof player>>;

/**
 * A Terror tier's run of `seconds` to its boss's fall and the win, from the save the server holds: its tier opened in it
 * first where `smoke` (the climb before the release), else as the save stands. Its id, or the start's refusal.
 */
async function tierRun(s: Server, p: Player, tier: number, seconds = 120, smoke = true): Promise<string | { refused: string; why?: string }> {
  if (smoke) {
    // Her ladder open at `tier` (staging's smoke call opens 50 at most), as a climb before the release left it.
    await p.client.load('softcore');
    const db = p.object().storage.db;
    const save = JSON.parse((db.prepare('SELECT data FROM save').get() as { data: string }).data) as Save;
    save.unlocked = { ...save.unlocked, [CLS]: 'hell' };
    save.terror = { ...save.terror, [CLS]: { ...save.terror?.[CLS], open: tier, best: tier - 1, cleared: tier - 1, offers: rollOffers(tier), waves: true } };
    db.prepare('UPDATE save SET data = ?, version = version + 1 WHERE one = 1').run(JSON.stringify(save));
  }
  const loaded = await p.client.load('softcore');
  const sync = new OnlineSync(p.client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier, data: 'abc123' });
  if ('refused' in ticket) return ticket as { refused: string };
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 4, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' } });
  for (let left = seconds; left > 0; left -= 30) {
    const now = Math.min(30, left);
    for (let i = 0; i < now * 30; i++) run.turn({ move: { x: 0, y: 0 } });
    s.advance(now * 1000);
    if (left > 30) await run.send();
  }
  const id = ticket.run as string;
  const sent = testRecord(CLS, tier, id) as { hero?: { level?: number; xp?: number; skills?: { id: string; level: number }[] } };
  const hero = sent.hero!;
  const heroes = (sync.save.heroes ??= {}) as Record<string, any>;
  const self = (heroes[CLS] ??= {});
  self.run = { ...(self.run ?? {}), run: { ...(self.run?.run ?? {}), level: hero.level, xp: hero.xp ?? 0 }, build: { ...(self.run?.build ?? {}), level: hero.level, skills: (hero.skills ?? []).map((k) => ({ id: k.id, level: k.level })) } };
  run.event('boss', { act: 5, last: true, tier });
  await run.finish('won', sent);
  return id;
}

/** Her bank as Hell's Baal or a tier left it, at `level` (tierBoxes.test.ts heroAt). */
function banked(level: number, xp: number): Save {
  const h = freshTierHero(CLS);
  return { ...h, time: level * 60, run: { ...h.run, level, xp, pendingLevelUps: 0 }, build: { ...h.build, level, history: Array(level - 1).fill('level') } };
}

describe('the release of 28 Nov: the tier boxes and the boards past T249 started over, a deep hero playing on', () => {
  it('proves the runs she played before from their own start saves, keeps their clears off the new boards, and places her first clear after it', async () => {
    const s = server();
    const p = await player(s, 'Deep');
    const rows = (sql: string, ...v: string[]) => p.object().storage.db.prepare(sql).all(...v) as Record<string, any>[];
    const held = () => JSON.parse(rows('SELECT data FROM save')[0].data as string) as Save;

    // Before the release: her T600 clear, the first on its board, waits for its replay as a place; a slower one after it
    // places nowhere and waits for nothing. Neither proven: both in her account's chain.
    const placed = (await tierRun(s, p, 600)) as string;
    const slower = (await tierRun(s, p, 600, 300)) as string;
    expect(rows('SELECT reason, state FROM replay_jobs WHERE run = ?', placed)).toEqual([{ reason: 'place', state: 'queued' }]);
    expect(rows('SELECT proof FROM runs ORDER BY started').map((r) => r.proof)).toEqual(['checking', null]);
    expect(s.db.prepare('SELECT id, proof FROM board_runs WHERE tier = 600 ORDER BY ended').all()).toEqual([
      { id: placed, proof: 'checking' },
      { id: slower, proof: 'unchecked' },
    ]);

    // The release: her save as the build before left it (version 21, her ladder at T600, no tier boxes yet) ...
    const before = held();
    before.version = 21;
    delete before.tierBoxes;
    before.terror[CLS] = { open: 601, best: 600, cleared: 600, offers: rollOffers(601), waves: true };
    // Her bank as the game keeps it (the tests' runs above write only the level their records say).
    const level = (testRecord(CLS, 600, placed) as { hero: { level: number; xp: number } }).hero;
    before.heroes[CLS] = { kept: banked(level.level, level.xp) };
    before.baalSlain = { [CLS]: 'hell' };
    p.object().storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(before));
    // ... brought up as her app first loads it: boxed at T400, everything else hers.
    const loaded = (await p.client.load('softcore')).body.save as Save;
    expect(loaded.version).toBe(27); // brought up to today's SAVE_VERSION (27: Gems tab and stackable Codex)
    expect(loaded.terror[CLS]).toMatchObject({ open: 400, best: 399, cleared: 399 });
    expect(loaded.tierBoxes).toEqual({ deep: 600, moved: { [CLS]: 400 } });
    // The boards past 249 started over, as online is held for the update.
    const reset = await s.mod('/board-reset', { above: 249, reason: 'HOR-8337: the tier boxes', apply: true });
    expect(reset.status).toBe(200);
    expect(reset.body.runs.total).toBeGreaterThanOrEqual(1);
    expect((await s.lb('/boards/tier-600')).rows).toEqual([]);

    // Her save holds T400 and nothing past it: T401 is refused at its start, T400 starts from the boxed save.
    s.advance(60_000);
    const past = await tierRun(s, p, 401, 120, false);
    expect(past).toMatchObject({ refused: 'run_refused' });
    const after = (await tierRun(s, p, 400, 120, false)) as string;
    expect(typeof after).toBe('string');

    // Her T400 clear places on the fresh board, its chain the two runs before it: every one replayed and proven.
    expect(rows('SELECT reason FROM replay_jobs WHERE run = ?', after).map((r) => r.reason)).toContain('place');
    for (let i = 0; i < 4 && s.queue.sent.length; i++) await s.deliver();
    expect(s.played).toEqual(expect.arrayContaining([placed, slower, after]));
    // Each replayed from its own start save: the runs before at T600 as they began, hers after it from the boxed save.
    const startOf = (run: string) => (JSON.parse(s.jobs.find((j) => j.run === run)!.start) as Save).terror[CLS];
    expect(startOf(placed)).toMatchObject({ open: 600 });
    expect(startOf(slower)).toMatchObject({ open: 600 });
    expect(startOf(after)).toMatchObject({ open: 400, best: 399, cleared: 399 });
    expect(rows('SELECT id, proof FROM runs ORDER BY started').map((r) => r.proof)).toEqual(['proven', 'proven', 'proven']);
    expect(rows("SELECT id FROM replay_jobs WHERE state NOT IN ('done', 'dropped')")).toEqual([]);
    expect(((await s.lb('/boards/tier-400')).rows as { id: string }[]).map((r) => r.id)).toEqual([after]);
    expect(s.db.prepare('SELECT proof, hidden FROM board_runs WHERE id = ?').get(after)).toEqual({ proof: 'proven', hidden: 0 });
    // Proven late, her T600 clears stay off: the boards past 249 hold only what was played after the reset.
    expect((await s.lb('/boards/tier-600')).rows).toEqual([]);
    expect(s.db.prepare('SELECT id FROM board_runs WHERE tier > 249').all()).toEqual([{ id: after }]);
  });
});
