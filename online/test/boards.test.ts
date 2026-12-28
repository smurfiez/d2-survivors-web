// The online boards and their moderation (HOR-7091; the design, section 8): a Terror tier's win played through the
// game's own run client (as runs.test.ts and replays.test.ts play), its record sent with it, its row written by the
// account object, read back by the API as the camp's book and the website read it; "being checked" until its replay
// agrees; shadow hiding; and every moderator's action, reversible and logged. The replay service is stood in for.
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { consume } from '../src/replayer.ts';
import { playerOf } from '../src/player.ts';
import { BOARD_MOST, headlineAccepted, HEADLINE_PLACES, LB_WAIT_S, placingUnchecked, TIERS_CLAIM_MS, TIERS_FRESH_MS, tiersOf } from '../src/boards.ts';
import { holdPriority, placePriority, REASONS } from '../src/replayRules.ts';
import { gainsMost } from '../src/runLimits.ts';
import { fakeBucket, fakeD1, fakeQueue, fakeRateLimit, fakeTables, s1Token, signIn, testServer } from './fakes.ts';
import { testRecord } from './record.ts';
import { computeTop } from '../src/topUse.ts';
import { setDial } from '../src/replayCost.ts';
import { isPacked, unpackJson } from '../src/packed.ts';
import { sweepBoards, sweepObjectRows } from '../src/storeSweep.ts';
import { PRUNE_APPLY, pruneVerdicts } from '../src/verdictPrune.ts';
import { d1Bases, readRecord } from '../src/recordStore.ts';
import { deltaKey } from '../src/packed.ts';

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

// The Pit's switch (pit.ts PIT, HOR-8852), imported as the game's other modules are: the online tests type-check without the game's DOM.
const { PIT } = (await import('../../src/game/pit.ts' as string)) as { PIT: { on: boolean } };

const CLS = 'sorceress';
const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** What the stood-in replay service answers: agreeing, unless a test says the run parts. */
let parts = new Set<string>();
/** Runs whose replay dies where their batches did (a death's run replayed honestly: at its last batch's end). */
let dies = new Set<string>();
/**
 * What a run's replay saw, past the stand-in's own (HOR-9072): a replay that parts made nothing before its part (its gold
 * and experience 0) unless named here; one that agrees made all it was asked (1e9) unless named here, so a claim past it
 * is refused as the judge refuses it.
 */
let replayed = new Map<string, Partial<ReplayVerdict>>();
/** What happens while the stood-in service plays its next job (once): a player's next run, say. */
let during: ((run: string) => Promise<void>) | null = null;

/** A server whose replays go to the stood-in service, with the admin key. */
function server() {
  const queue = fakeQueue();
  /** The runs the stood-in service played, in order. */
  const played: string[] = [];
  const s = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none', ADMIN_KEY: ADMIN });
  const before = globalThis.fetch;
  const builds = new Set(['dev']);
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    const path = new URL(u).pathname;
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: [...builds] });
    // It holds what it's handed, as service.ts does: staging's simulation comes as "dev.<its etag>" (HOR-7718).
    if (init.method === 'PUT') {
      builds.add(path.split('/').pop()!);
      return Response.json({ ok: true });
    }
    const job = JSON.parse(String(init.body)) as ReplayJob;
    played.push(job.run);
    if (during) {
      const now = during;
      during = null;
      await now(job.run);
    }
    const parted = parts.has(job.run) ? { act: 1, tick: 30, why: "the world's checksum differs" } : null;
    const last = job.batches.at(-1);
    const died = dies.has(job.run) && last ? last.from + last.count : null;
    const verdict: ReplayVerdict = { v: 1, id: job.id, parted, agreed: parted ? [] : job.acts.map((a) => a.n), died, items: {}, gold: parted ? 0 : 1e9, xp: parted ? 0 : 1e9, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 600, ...replayed.get(job.run) };
    return Response.json(verdict);
  });
  const deliver = async () => {
    for (let i = 0; i < 20 && queue.sent.length; i++) await consume(queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
  };
  /** A GET of the boards, as `auth` (none: anyone). */
  const lb = async (path: string, auth: Record<string, string> = {}) => {
    const answer = await s.call('GET', `/v1/lb${path}`, { headers: { 'x-d2s-build': '', ...auth } });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const mod = async (path: string, body: Record<string, unknown> = {}, key = ADMIN) => {
    const answer = await s.call(body === null ? 'GET' : 'POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${key}` }, body: { actor: 'test', ...body } });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const look = async (path: string, key = ADMIN) => {
    const answer = await s.call('GET', `/v1/admin${path}`, { headers: { authorization: `Bearer ${key}` } });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  return { ...s, queue, played, deliver, lb, mod, look };
}
type Server = ReturnType<typeof server>;

/** A signed-in player on `s`, named, with the game's client. */
async function player(s: Server, name: string, mode: 'softcore' | 'hardcore' = 'softcore') {
  const { body } = await signIn(s, `${name.toLowerCase()}@example.com`, { session: 'bearer', name });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}` };
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      const answer = await s.call(method, path, { headers: { ...auth, 'x-d2s-build': 'dev' }, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  return { id: body.account.id as string, name, auth, client, mode, player: await playerOf(body.account.id) };
}
type Player = Awaited<ReturnType<typeof player>>;

/**
 * A Terror tier's run to its boss's fall and the win, with the record the game sends (or `record` in its place): the
 * tier opened by staging's smoke call, `seconds` played. Its id.
 */
/**
 * A Terror tier's run of `seconds` to its boss's fall, then won through his portal; `after`: the seconds she stays on
 * past his fall before the portal (his loot, the smith beside it), as a batch a 30 s.
 */
async function tierRun(s: Server, p: Player, tier: number, record?: (run: string) => unknown, seconds = 120, after = 0, found: (save: Save) => void = () => {}) {
  await s.call('POST', `/v1/save/${p.mode}/smoke-terror`, { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: tier } });
  const loaded = await p.client.load(p.mode);
  const sync = new OnlineSync(p.client, p.mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier, data: 'abc123' });
  expect(ticket.run).toMatch(/^r/);
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 4, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' } });
  // A batch every 30 s, as the game sends them.
  for (let left = seconds; left > 0; left -= 30) {
    const now = Math.min(30, left);
    for (let i = 0; i < now * 30; i++) run.turn({ move: { x: 0, y: 0 } });
    s.advance(now * 1000);
    if (left > 30) await run.send();
  }
  const id = ticket.run as string;
  // The tier's boss falls (Game.ts bossDown: `boss`, `last`), then the win through his portal (HOR-7484).
  // Her saved run as the game's checkpoint leaves it as she wins (runSave.ts): the level, experience and skills the record says.
  const sent = (record ? record(id) : testRecord(CLS, tier, id)) as { hero?: { level?: number; xp?: number; skills?: { id: string; level: number }[] } };
  const hero = sent?.hero;
  if (hero && typeof hero.level === 'number') {
    const heroes = (sync.save.heroes ??= {}) as Record<string, any>;
    const self = (heroes[CLS] ??= {});
    self.run = { ...(self.run ?? {}), run: { ...(self.run?.run ?? {}), level: hero.level, xp: hero.xp ?? 0 }, build: { ...(self.run?.build ?? {}), level: hero.level, skills: (hero.skills ?? []).map((s) => ({ id: s.id, level: s.level })) } };
  }
  run.event('boss', { act: 5, last: true, tier });
  // What she picks up after his fall (`found`): his pile, say (HOR-8179, the Pit).
  found(sync.save);
  for (let left = after; left > 0; left -= 30) {
    const now = Math.min(30, left);
    for (let i = 0; i < now * 30; i++) run.turn({ move: { x: 0, y: 0 } });
    s.advance(now * 1000);
    await run.send();
  }
  await run.finish('won', sent);
  return id;
}

const ids = (rows: { id: string }[] | undefined) => (rows ?? []).map((r) => r.id);

/**
 * A difficulty's run (no board of its own) of `seconds`, `change` made to the game's copy before it ends `end`: her
 * level and experience, as the game's run writes them.
 */
async function plainRun(s: Server, p: Player, end: string, change: (save: Save) => void, seconds = 40, events: (run: Run) => void = () => {}) {
  const loaded = await p.client.load(p.mode);
  const sync = new OnlineSync(p.client, p.mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  for (let i = 0; i < seconds * 30; i++) run.turn({ move: { x: 0, y: 0 } });
  s.advance(seconds * 1000);
  change(sync.save);
  events(run);
  await run.finish(end);
  return ticket.run as string;
}

/** Her run under way at `level` with `xp`, as the game's copy keeps it. */
const standAt = (level: number, xp: number) => (save: Save) => {
  save.heroes ??= {};
  const hero = (save.heroes[CLS] ??= {});
  hero.run ??= { version: 1, cls: CLS, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
  hero.run.run.level = level;
  hero.run.run.xp = xp;
};

describe('a Terror tier win online', () => {
  it("is timed to its boss's fall, never the time she stays on after it (HOR-7926)", async () => {
    // A player's clears T259-286 (13 Nov) showed 641 to 4,379 s: the whole run's ticks, though each boss fell 4 to 5 minutes
    // in, within the tier's limit, and he stood on beside his loot for up to 70 minutes. The game's tier clock and
    // its best time stop at the fall (Game.ts bossFell, tierClock.ts).
    const s = server();
    const p = await player(s, 'Tyrael');
    const run = await tierRun(s, p, 3, undefined, 270, 1800);
    expect(s.db.prepare('SELECT time, hidden FROM board_runs WHERE id = ?').get(run)).toEqual({ time: 270, hidden: 0 });
  });

  it("whose boss falls past the tier's limit is at fault, shown to its player alone (HOR-7926)", async () => {
    // The game's tier clock loses a tier at TIER_TIME_LIMIT (10:00), so an honest boss never falls later: offline's
    // legit.ts pastTimeLimit, which the server's own time made moot.
    const s = server();
    const p = await player(s, 'Tyrael');
    const run = await tierRun(s, p, 3, undefined, 660);
    expect(s.db.prepare('SELECT time, hidden FROM board_runs WHERE id = ?').get(run)).toEqual({ time: 660, hidden: 1 });
  });

  it('is sent apart as `checking` until its replay agrees, then ranks: its board, the tiers, its page, its player, found by name', async () => {
    const s = server();
    const p = await player(s, 'Tyrael');
    const run = await tierRun(s, p, 3);
    // Being checked: on the board's own list (which the game and the website don't show), not ranked; its tier not listed
    // (HOR-7811); its page and its player's runs say so, for its own player's You tab.
    let board = await s.lb('/boards/tier-3');
    expect(board.status).toBe(200);
    expect(board.body).toMatchObject({ board: 'tier-3', total: 0, rows: [] });
    expect(board.body.checking).toEqual([expect.objectContaining({ id: run, player: p.player, name: 'Tyrael', class: CLS, level: 1, time: 120, checking: true, flags: [], continued: true })]);
    expect((await s.lb('/tiers')).body).toEqual({ highest: 0, tiers: [] });
    expect((await s.lb(`/runs/${run}`)).body).toMatchObject({ runId: run.padEnd(16, '0').slice(0, 32), player: p.player, name: 'Tyrael', checking: true, time: 120, hero: { class: CLS, gear: [] } });
    expect((await s.lb(`/players/${p.player}`, p.auth)).body.runs).toEqual([expect.objectContaining({ id: run, board: 'tier-3', checking: true })]);
    // Proven: ranked.
    await s.deliver();
    board = await s.lb('/boards/tier-3');
    expect(board.body.total).toBe(1);
    expect(board.body.rows).toEqual([expect.objectContaining({ rank: 1, id: run, name: 'Tyrael', time: 120, endedAt: expect.any(String), act: 5 })]);
    expect(board.body.rows[0].checking).toBeUndefined();
    expect(board.body.checking).toEqual([]);
    expect((await s.lb('/boards/tier-3?class=sorceress')).body.rows).toHaveLength(1);
    expect((await s.lb('/boards/tier-3?class=paladin')).body.rows).toHaveLength(0);
    // The picker as anyone sees it is kept a minute (HOR-8515): the proven run shows in it once it's computed again.
    s.advance(TIERS_FRESH_MS);
    expect((await s.lb('/tiers')).body).toEqual({ highest: 3, tiers: [{ tier: 3, runs: 1, players: 1, best: { time: 120, name: 'Tyrael', class: CLS }, classes: [CLS] }] });
    const page = await s.lb(`/runs/${run}`);
    expect(page.body.checking).toBeUndefined();
    expect(page.body.receivedAt).toEqual(expect.any(String));
    expect(page.body.climb).toBeUndefined();
    expect((await s.lb(`/players/${p.player}`)).body).toEqual({ player: p.player, runs: [expect.objectContaining({ id: run, board: 'tier-3' })], siege: [] });
    expect((await s.lb('/players?name=tyr')).body).toEqual({ name: 'tyr', players: [{ player: p.player, name: 'Tyrael', classes: [CLS], level: 1, runs: 1, last: expect.any(String) }] });
    // Softcore's boards alone: Hardcore's are empty, and a difficulty's never holds a run.
    expect((await s.lb('/boards/hc-tier-3')).body.rows).toEqual([]);
    expect((await s.lb('/tiers?mode=hc')).body.highest).toBe(0);
    expect((await s.lb('/boards/hell')).body).toMatchObject({ total: 0, rows: [] });
    expect((await s.lb('/stats')).body).toMatchObject({ totals: { runs: 1, players: 1 }, boards: { tiers: { '3': 1 } }, classes: [{ class: CLS, runs: 1, players: 1, highestTier: 3 }] });
    // A name changed shows at once: the board reads it as it stands.
    await s.call('POST', '/v1/me/name', { headers: p.auth, body: { name: 'Izual' } });
    expect((await s.lb('/boards/tier-3')).body.rows[0].name).toBe('Izual');
  });

  it("each player's best with each class, fastest first; a slower run of hers isn't replayed or listed", async () => {
    const s = server();
    const a = await player(s, 'Akara');
    const b = await player(s, 'Kashya');
    const slow = await tierRun(s, a, 2, undefined, 200);
    const fast = await tierRun(s, b, 2, undefined, 100);
    await s.deliver();
    const later = await tierRun(s, a, 2, undefined, 300);
    const board = (await s.lb('/boards/tier-2')).body;
    expect(ids(board.rows)).toEqual([fast, slow]);
    expect(board.rows.map((r: { rank: number }) => r.rank)).toEqual([1, 2]);
    expect(ids(board.checking)).toEqual([]);
    // Slower than her ranked run, it places nowhere (HOR-7090): no replay, never "being checked", counted as before.
    expect((await s.lb(`/runs/${later}`)).body.checking).toBeUndefined();
    expect(s.db.prepare('SELECT proof FROM board_runs WHERE id = ?').get(later)).toEqual({ proof: 'unchecked' });
    expect(s.queue.sent).toEqual([]);
    expect((await s.lb('/boards/tier-2?limit=1')).body).toMatchObject({ total: 2, rows: [expect.objectContaining({ id: fast })] });
  });

  it('places nowhere without a record, on a difficulty, or unranked; a record at fault is its player\'s alone', async () => {
    const s = server();
    const p = await player(s, 'Warriv');
    const none = await tierRun(s, p, 1, () => undefined);
    const junk = await tierRun(s, p, 1, () => ({ not: 'a record' }));
    // A record of another class's hero: kept, shown to its player alone, as if nothing were wrong.
    const worn = await tierRun(s, p, 1, (run) => testRecord('paladin', 1, run));
    // One wearing what the save doesn't hold: the same, its page showing what the save holds.
    const cap = (await import('../../src/leaderboard/pack.ts')).packItem({ id: 'cap00000aaaaaaaa', base: 'Cap', type: 'helm', rarity: 'normal', name: 'Cap', level: 1, mods: [] });
    const forged = await tierRun(s, p, 1, (run) => ({ ...testRecord(CLS, 1, run), hero: { ...testRecord(CLS, 1, run).hero, gear: [{ slot: 'head', item: cap }] } }), 60);
    await s.deliver();
    expect((await s.lb('/boards/tier-1')).body).toMatchObject({ total: 0, rows: [], checking: [] });
    for (const run of [none, junk, worn, forged]) expect((await s.lb(`/runs/${run}`)).status).toBe(404);
    const own = (await s.lb('/boards/tier-1', p.auth)).body;
    expect(ids(own.rows)).toEqual([forged]);
    expect((await s.lb(`/runs/${worn}`, p.auth)).status).toBe(200);
    expect((await s.lb(`/runs/${forged}`, p.auth)).body.hero.gear).toEqual([]);
    const rows = s.db.prepare('SELECT id, hidden, proof FROM board_runs ORDER BY ended').all();
    expect(rows).toEqual([{ id: worn, hidden: 1, proof: 'proven' }, { id: forged, hidden: 1, proof: 'proven' }]);
    const object = [...s.accounts.objects.values()][0].storage.db;
    expect(object.prepare('SELECT run, fault FROM run_records ORDER BY at').all()).toEqual([
      { run: worn, fault: 'class' },
      { run: forged, fault: 'gear' },
    ]);
  });
});

describe('shadow hiding', () => {
  it("a refused replay hides the run and its account from everyone but its own player, who sees it ranked", async () => {
    const s = server();
    const cheat = await player(s, 'Cheater');
    const other = await player(s, 'Honest');
    const clean = await tierRun(s, cheat, 4);
    await s.deliver();
    expect(ids((await s.lb('/boards/tier-4')).body.rows)).toEqual([clean]);
    const bad = await tierRun(s, cheat, 5);
    parts = new Set([bad]);
    await s.deliver();
    parts = new Set();
    for (const auth of [{}, other.auth]) {
      // Gone, whoever asks: the refused run, and every other run of the hidden account.
      for (const tier of [4, 5]) expect((await s.lb(`/boards/tier-${tier}`, auth)).body).toMatchObject({ total: 0, rows: [], checking: [] });
      expect((await s.lb('/tiers', auth)).body).toEqual({ highest: 0, tiers: [] });
      expect((await s.lb(`/runs/${bad}`, auth)).status).toBe(404);
      expect((await s.lb(`/runs/${clean}`, auth)).status).toBe(404);
      expect((await s.lb(`/players/${cheat.player}`, auth)).body.runs).toEqual([]);
      expect((await s.lb('/players?name=cheat', auth)).body.players).toEqual([]);
    }
    // Its player sees both, ranked, nothing said: the same answer as a proven run's.
    const own = (await s.lb('/boards/tier-5', cheat.auth)).body;
    expect(own.rows).toEqual([expect.objectContaining({ rank: 1, id: bad })]);
    expect(own.rows[0].checking).toBeUndefined();
    expect((await s.lb(`/runs/${bad}`, cheat.auth)).body.checking).toBeUndefined();
    expect((await s.lb('/tiers', cheat.auth)).body.highest).toBe(5);
    // Marked for the next wave.
    const waves = s.db.prepare('SELECT account, mode, applied FROM ban_waves').all();
    expect(waves).toEqual([{ account: cheat.id, mode: 'softcore', applied: null }]);
  });
});

describe('moderation', () => {
  it('hides a run and shows it again; bans an account and gives it back; each in the log with its reason', async () => {
    const s = server();
    const p = await player(s, 'Gheed');
    const other = await player(s, 'Charsi');
    const a = await tierRun(s, p, 2);
    const b = await tierRun(s, p, 3);
    const c = await tierRun(s, other, 3, undefined, 150);
    await s.deliver();
    const seen = async (auth: Record<string, string> = {}) => [...ids((await s.lb('/boards/tier-2', auth)).body.rows), ...ids((await s.lb('/boards/tier-3', auth)).body.rows)];
    expect(await seen()).toEqual([a, b, c]);

    // Without the key, or with a wrong one, there's no such call.
    expect((await s.mod('/run/hide', { run: a, reason: 'x' }, 'wrong-key-wrong-key-wrong-key-wrong')).status).toBe(404);
    expect((await s.look('/log', '')).status).toBe(404);
    expect((await s.mod('/run/hide', { run: a })).status).toBe(400);

    expect((await s.mod('/run/hide', { run: a, reason: 'gold dupe report' })).body).toMatchObject({ run: a, hidden: true, was: false });
    expect(await seen()).toEqual([b, c]);
    expect(await seen(other.auth)).toEqual([b, c]);
    expect(await seen(p.auth)).toEqual([a, b, c]);
    expect((await s.mod('/run/unhide', { run: a, reason: 'report was wrong' })).body).toMatchObject({ hidden: false, was: true });
    expect(await seen()).toEqual([a, b, c]);

    expect((await s.mod('/account/ban', { account: p.id, reason: 'botting' })).body).toMatchObject({ state: 'banned', was: 'active' });
    expect(await seen()).toEqual([c]);
    expect(await seen(other.auth)).toEqual([c]);
    expect((await s.lb(`/runs/${a}`)).status).toBe(404);
    expect((await s.lb('/players?name=ghe')).body.players).toEqual([]);
    expect((await s.lb('/tiers')).body.tiers).toEqual([expect.objectContaining({ tier: 3, runs: 1 })]);
    // Banned, the account plays no more; its own runs still show to it.
    expect((await s.call('GET', '/v1/me', { headers: p.auth })).status).toBe(403);
    expect(await seen(p.auth)).toEqual([a, b, c]);
    expect((await s.mod('/account/unban', { account: p.id, reason: 'appeal granted' })).body).toMatchObject({ state: 'active', was: 'banned' });
    expect(await seen()).toEqual([a, b, c]);
    expect((await s.call('GET', '/v1/me', { headers: p.auth })).status).toBe(200);

    // Hidden (shadow), the account still plays, and shows to itself alone; a ban over it gives the hiding back.
    await s.mod('/account/hide', { account: p.id, reason: 'suspicious pace' });
    expect(await seen()).toEqual([c]);
    expect((await s.call('GET', '/v1/me', { headers: p.auth })).status).toBe(200);
    await s.mod('/account/ban', { account: p.id, reason: 'confirmed' });
    expect((await s.mod('/account/unban', { account: p.id, reason: 'undo' })).body.state).toBe('hidden');
    await s.mod('/account/unhide', { account: p.id, reason: 'cleared' });
    expect(await seen()).toEqual([a, b, c]);

    const log = (await s.look('/log')).body.log as Record<string, unknown>[];
    expect(log.map((l) => [l.action, l.reason]).reverse()).toEqual([
      ['hide-run', 'gold dupe report'],
      ['unhide-run', 'report was wrong'],
      ['ban', 'botting'],
      ['unban', 'appeal granted'],
      ['hide-account', 'suspicious pace'],
      ['ban', 'confirmed'],
      ['unban', 'undo'],
      ['unhide-account', 'cleared'],
    ]);
    expect(log.every((l) => l.actor === 'test' && l.account === p.id)).toBe(true);
    expect(log.find((l) => l.action === 'hide-run')).toMatchObject({ run: a, mode: 'softcore' });
    const found = (await s.look(`/account?name=Gheed`)).body.accounts[0];
    expect(found.account).toMatchObject({ id: p.id, state: 'active' });
    expect(found.runs).toHaveLength(2);
  });

  it("applies a ban wave once it's due, with the replay's reason; an unban takes it back", async () => {
    const s = server();
    const p = await player(s, 'Bishibosh');
    const run = await tierRun(s, p, 2);
    parts = new Set([run]);
    await s.deliver();
    parts = new Set();
    // Not due before its Monday.
    expect((await s.look('/waves')).body.due).toEqual([]);
    expect((await s.mod('/waves/apply', { reason: 'weekly' })).body).toEqual({ due: 0, banned: [] });
    s.advance(14 * 86_400_000);
    expect((await s.look('/waves')).body.due).toEqual([expect.objectContaining({ account: p.id, mode: 'softcore', why: expect.stringContaining(run) })]);
    expect((await s.mod('/waves/apply', { reason: 'weekly' })).body).toEqual({ due: 1, banned: [p.id] });
    expect((await s.call('GET', '/v1/me', { headers: p.auth })).status).toBe(403);
    const log = (await s.look('/log')).body.log as Record<string, string>[];
    expect(log[0]).toMatchObject({ action: 'ban', account: p.id, reason: expect.stringMatching(/^ban wave \d{4}-\d{2}-\d{2} \(softcore\): run r/) });
    // Applied once: the wave's done.
    expect((await s.mod('/waves/apply', { reason: 'weekly' })).body).toEqual({ due: 0, banned: [] });
    await s.mod('/account/unban', { account: p.id, reason: 'replay bug' });
    // Back to the hiding the refused replay gave it: its player alone sees its run until a moderator clears it.
    expect((await s.call('GET', '/v1/me', { headers: p.auth })).status).toBe(200);
    expect(ids((await s.lb('/boards/tier-2')).body.rows)).toEqual([]);
    await s.mod('/account/unhide', { account: p.id, reason: 'replay bug' });
    await s.mod('/run/unhide', { run, reason: 'replay bug' });
    // Shown again, the refused run ranks for its player alone (HOR-7484): for anyone else only a proof ranks it (a
    // replay asked for again once the bug is mended).
    expect(ids((await s.lb('/boards/tier-2')).body.rows)).toEqual([]);
    expect(ids((await s.lb('/boards/tier-2', p.auth)).body.rows)).toEqual([run]);
  });

  it("takes back a wave's mark not yet applied when a moderator shows the account again (HOR-7484)", async () => {
    const s = server();
    const p = await player(s, 'Hratli');
    const run = await tierRun(s, p, 2);
    parts = new Set([run]);
    await s.deliver();
    parts = new Set();
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM ban_waves WHERE applied IS NULL').get()).toEqual({ n: 1 });
    await s.mod('/account/unhide', { account: p.id, reason: 'looked at: honest' });
    s.advance(14 * 86_400_000);
    expect((await s.look('/waves')).body.due).toEqual([]);
    expect((await s.mod('/waves/apply', { reason: 'weekly' })).body).toEqual({ due: 0, banned: [] });
  });

  it('writes an account\'s rows again from its objects, and deleting the account takes them all', async () => {
    const s = server();
    const p = await player(s, 'Kaelan');
    const run = await tierRun(s, p, 2);
    await s.deliver();
    s.db.prepare('DELETE FROM board_runs').run();
    expect((await s.lb('/boards/tier-2')).body.rows).toEqual([]);
    expect((await s.mod('/republish', { account: p.id, reason: 'repair' })).body).toEqual({ account: p.id, runs: { softcore: 1, hardcore: 0 } });
    expect(ids((await s.lb('/boards/tier-2')).body.rows)).toEqual([run]);
    expect((await s.call('DELETE', '/v1/me', { headers: p.auth })).status).toBe(200);
    expect((await s.lb('/boards/tier-2', p.auth)).body.rows).toEqual([]);
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM board_runs').get()).toEqual({ n: 0 });
  });
});

describe("Hardcore's boards", () => {
  it('its own boards, and its ladder by level', async () => {
    const s = server();
    const p = await player(s, 'Hratli', 'hardcore');
    const run = await tierRun(s, p, 2, (id) => testRecord(CLS, 2, id, 1));
    await s.deliver();
    expect(ids((await s.lb('/boards/hc-tier-2')).body.rows)).toEqual([run]);
    expect((await s.lb('/boards/tier-2')).body.rows).toEqual([]);
    expect((await s.lb('/tiers?mode=hc')).body.highest).toBe(2);
    expect((await s.lb(`/runs/${run}`)).body.mode).toBe('hc');
    expect((await s.lb(`/players/${p.player}?mode=hc`)).body.runs).toEqual([expect.objectContaining({ id: run, board: 'hc-tier-2' })]);
    expect((await s.lb('/hc/ladder')).body).toEqual({ total: 1, rows: [{ rank: 1, player: p.player, name: 'Hratli', class: CLS, level: 1, xp: 0, deep: 2, run }], unranked: [] });
    expect((await s.lb('/hc/ladder?class=paladin')).body.rows).toEqual([]);
  });

  it('lists every hero, a clear or none, at her latest proven level; a death marks her dead, her next hero after her', async () => {
    const s = server();
    s.env.REPLAY_SAMPLE = 'all';
    const p = await player(s, 'Larzuk', 'hardcore');
    const first = await plainRun(s, p, 'quit', standAt(5, 500));
    // Before its replay: on the ladder at the level she began her life at, being checked (HOR-7484).
    expect((await s.lb('/hc/ladder')).body).toEqual({ total: 1, rows: [{ rank: 1, player: p.player, name: 'Larzuk', class: CLS, level: 1, xp: 0, deep: 0, checking: true }], unranked: [] });
    // Proven: at her level, no run to open (no clear).
    await s.deliver();
    expect((await s.lb('/hc/ladder')).body).toEqual({ total: 1, rows: [{ rank: 1, player: p.player, name: 'Larzuk', class: CLS, level: 5, xp: 500, deep: 0 }], unranked: [] });
    expect((await s.lb('/hc/ladder?living=1')).body.rows).toHaveLength(1);
    expect(first).toMatch(/^r/);
    // Her death, a run that raised her past her proven row (HOR-7528: a climber's, so it's replayed, not sampled):
    // listed still, dead where she fell, at her proven level till its replay agrees; the living filter leaves her out.
    s.env.REPLAY_SAMPLE = 'none';
    dies = new Set([await plainRun(s, p, 'death', standAt(7, 900))]);
    const dead = (await s.lb('/hc/ladder')).body.rows;
    expect(dead).toEqual([{ rank: 1, player: p.player, name: 'Larzuk', class: CLS, level: 5, xp: 500, deep: 0, checking: true, dead: { difficulty: 'normal', act: 1, at: expect.any(Number) } }]);
    expect((await s.lb('/hc/ladder?living=1')).body.rows).toEqual([]);
    // Her class's next hero is another row: the living one at her own level, once proven.
    s.env.REPLAY_SAMPLE = 'all';
    await plainRun(s, p, 'quit', standAt(2, 40));
    await s.deliver();
    // Its replay agreed with the rest: the dead hero at the level she fell at.
    const both = (await s.lb('/hc/ladder')).body.rows as Record<string, unknown>[];
    expect(both.map((r) => [r.level, !!r.dead])).toEqual([
      [7, true],
      [2, false],
    ]);
    expect((await s.lb('/hc/ladder?living=1')).body.rows).toEqual([expect.objectContaining({ level: 2, deep: 0 })]);
    // A moderator's repair writes her again from the runs' own ends, never from today's save.
    expect((await s.mod('/republish', { account: p.id, reason: 'repair' })).status).toBe(200);
    expect(((await s.lb('/hc/ladder')).body.rows as Record<string, unknown>[]).map((r) => [r.level, r.xp, !!r.dead, r.checking ?? false])).toEqual([
      [7, 900, true, false],
      [2, 40, false, false],
    ]);
    dies = new Set();
  });

  it("replays a climber's run, no sample needed: her row proven once it agrees; a level written into a batch never shows (HOR-7484, HOR-7528)", async () => {
    const s = server();
    const honest = await player(s, 'Hadriel', 'hardcore');
    const cheat = await player(s, 'Lysander', 'hardcore');
    // No random sample: each run is replayed because its end would put her among her class's top 100.
    await plainRun(s, honest, 'quit', standAt(5, 500));
    const forged = await plainRun(s, cheat, 'quit', standAt(9, 900));
    const names = async (auth: Record<string, string> = {}) => ((await s.lb('/hc/ladder', auth)).body.rows as Record<string, unknown>[]).map((r) => [r.name, r.level, r.xp, r.checking ?? false]);
    // Before their replays: both at the level they began their lives at, being checked; neither save's numbers rank.
    expect((await names()).map((r) => r.slice(1))).toEqual([
      [1, 0, true],
      [1, 0, true],
    ]);
    // The honest run agrees: she shows at its end. The forged one parts: refused, she stays where her proof left her,
    // and hidden to all but herself.
    parts = new Set([forged]);
    await s.deliver();
    expect(await names()).toEqual([['Hadriel', 5, 500, false]]);
    expect(await names(cheat.auth)).toEqual([
      ['Hadriel', 5, 500, false],
      ['Lysander', 1, 0, true],
    ]);
    parts = new Set();
  });

  it("replays a run whose end would put her in her class's top 100 alone (HOR-7528): outside it, or raising nothing, it waits for the sample", async () => {
    const s = server();
    // A full ladder: 100 proven Sorceresses at level 40, and one Paladin, whose class's ladder is another.
    const at = (level: number, cls = CLS) => (n: number) => {
      const id = `a_ladder_${cls}_${n}`;
      s.db.prepare("INSERT INTO accounts (id, created, state) VALUES (?, 0, 'active')").run(id);
      s.db.prepare("INSERT INTO board_heroes (account, player, mode, class, life, level, xp, deep, run, dead, hidden, updated, checking) VALUES (?, ?, 'hardcore', ?, 0, ?, ?, 0, NULL, NULL, 0, 0, 0)").run(id, `p${n}`, cls, level, level * 1000);
    };
    for (let n = 0; n < 100; n++) at(40)(n);
    at(90, 'paladin')(0);
    const p = await player(s, 'Elzix', 'hardcore');
    const climbing = (await s.lb('/hc/ladder?class=sorceress&limit=200')).body;
    expect(climbing.total).toBe(100);
    // Her run to level 30: the 101st, outside the top 100. Not replayed, being checked at level 1 till a sample picks it.
    const low = await plainRun(s, p, 'quit', standAt(30, 30_000));
    expect(s.queue.sent).toEqual([]);
    // The ladder lists its top 100: her row, the 101st, read where it's kept.
    const mine = () => s.db.prepare("SELECT level, xp, checking FROM board_heroes WHERE account = ? AND mode = 'hardcore'").get(p.id);
    expect(mine()).toEqual({ level: 1, xp: 0, checking: 1 });
    // Tied with the 100th by level and experience: a tie at the cut is replayed, as a placing run is: her first, so the
    // run before it since her last proven one too (its backlog, HOR-7467). Proven, she shows.
    const tie = await plainRun(s, p, 'quit', standAt(40, 40_000));
    const jobs = () => s.queue.sent.map((m) => String((m.body as { job: string }).job).split(':')[2]);
    expect(jobs()).toEqual([tie, low]);
    await s.deliver();
    expect(mine()).toEqual({ level: 40, xp: 40_000, checking: 0 });
    // A run that raised nothing past her proven row has nothing new to show: not replayed.
    await plainRun(s, p, 'quit', standAt(40, 40_000));
    expect(s.queue.sent).toEqual([]);
    // Softcore has no ladder: a Softcore run is never replayed for one.
    const soft = await player(s, 'Gheed');
    await plainRun(s, soft, 'quit', standAt(30, 30_000));
    expect(s.queue.sent).toEqual([]);
    // The owner's dial (ladder-places): at 0 none of the ladder's climbers is replayed; at its default, again.
    expect((await s.mod('/replays', { dial: 'ladder-places', value: 0, reason: 'the test' })).status).toBe(200);
    await plainRun(s, p, 'quit', standAt(41, 41_000));
    expect(s.queue.sent).toEqual([]);
    expect((await s.mod('/replays', { dial: 'ladder-places', value: null, reason: 'the test' })).status).toBe(200);
    s.advance(61_000);
    await plainRun(s, p, 'quit', standAt(42, 42_000));
    expect(s.queue.sent.length).toBeGreaterThan(0);
  });

  it("coalesces a hero's climbs (HOR-7528): her newest alone is played and proves her row; what waited on the older waits on it", async () => {
    const s = server();
    const p = await player(s, 'Asheara', 'hardcore');
    const db = () => s.accounts.objects.get(`${p.id}:hardcore`)!.storage.db;
    const jobs = () => db().prepare('SELECT run, reason, state, board FROM replay_jobs ORDER BY rowid').all() as { run: string; reason: string; state: string; board: string | null }[];
    const mine = () => s.db.prepare("SELECT level, xp, checking FROM board_heroes WHERE account = ? AND mode = 'hardcore'").get(p.id);
    expect((await s.mod('/replays', { dial: 'hero-acts', value: 0, reason: 'the test' })).status).toBe(200);
    // Today's rules, with the proven chain off (HOR-7772: on, the older climb is in the newer's chain, its job kept and
    // played; the test below).
    expect((await s.mod('/replays', { dial: 'chain-runs', value: 0, reason: 'the test' })).status).toBe(200);
    // A run that raised nothing: no place, never replayed. Her first climb then: a placing run, that run its backlog.
    const still = await plainRun(s, p, 'quit', standAt(1, 0));
    const older = await plainRun(s, p, 'quit', standAt(5, 500));
    expect(jobs()).toEqual([
      { run: older, reason: 'place', state: 'queued', board: 'ladder' },
      { run: still, reason: 'backlog', state: 'queued', board: null },
    ]);
    // A newer climb before the older is played: the older's job dropped, never played; the backlog waits on the newer.
    const newer = await plainRun(s, p, 'quit', standAt(8, 800));
    expect(jobs()).toEqual([
      { run: older, reason: 'place', state: 'dropped', board: 'ladder' },
      { run: still, reason: 'backlog', state: 'queued', board: null },
      { run: newer, reason: 'place', state: 'queued', board: 'ladder' },
    ]);
    const held = db().prepare('SELECT run FROM replay_holds ORDER BY run').all() as { run: string }[];
    expect(held.map((h) => h.run)).toEqual([older, newer].sort());
    expect(mine()).toEqual({ level: 1, xp: 0, checking: 1 });
    await s.deliver();
    expect(s.played).toEqual([newer, still]);
    // Her newest climb proven (and what it waited on): her row at its end. The older run stays unproven, unchecked.
    expect(mine()).toEqual({ level: 8, xp: 800, checking: 0 });
    expect((db().prepare('SELECT proof FROM runs WHERE id = ?').get(older) as { proof: string | null }).proof).toBeNull();
  });

  it("a Hardcore climber's whole chain before her row counts (HOR-7772): a forged run between two climbs keeps her newer level off; an honest one lets it show", async () => {
    const s = server();
    // Every refusal held for review (HOR-7725, HOR-7746): the account stays active, so only the chain keeps her row back.
    Object.assign(s.env, { ALERT_REFUSED_RUNS: '1' });
    expect((await s.mod('/replays', { dial: 'hero-acts', value: 0, reason: 'the test' })).status).toBe(200);
    const cheat = await player(s, 'Lysander', 'hardcore');
    const honest = await player(s, 'Hadriel', 'hardcore');
    const row = (p: Player) => s.db.prepare("SELECT level, xp, checking FROM board_heroes WHERE account = ? AND mode = 'hardcore'").get(p.id);
    await plainRun(s, cheat, 'quit', standAt(5, 500));
    await plainRun(s, honest, 'quit', standAt(5, 500));
    await s.deliver();
    expect(row(cheat)).toEqual({ level: 5, xp: 500, checking: 0 });
    // A run that raises nothing on the ladder: no place, no sample, never replayed. The cheat's batches lie: gold under
    // the batches' cap but past honest play (HOR-9072: a mismatch whose run gained within honest play no longer holds).
    const forged = await plainRun(s, cheat, 'quit', (save) => {
      standAt(5, 500)(save);
      save.gold = (save.gold ?? 0) + Math.floor(gainsMost('normal', null, 40 / 60, 1).gold * 0.9);
    });
    const fair = await plainRun(s, honest, 'quit', standAt(5, 500));
    expect(s.queue.sent).toEqual([]);
    parts = new Set([forged]);
    // Each climbs on: her chain since her last proven point is replayed before her row moves.
    const climb = await plainRun(s, cheat, 'quit', standAt(8, 800));
    await plainRun(s, honest, 'quit', standAt(8, 800));
    expect(s.queue.sent.map((m) => String((m.body as { job: string }).job).split(':')[2])).toEqual(expect.arrayContaining([forged, fair]));
    await s.deliver();
    expect(s.played).toEqual(expect.arrayContaining([forged, fair, climb]));
    expect(s.db.prepare("SELECT state FROM accounts WHERE id = ?").get(cheat.id)).toEqual({ state: 'active' });
    expect(row(cheat)).toEqual({ level: 5, xp: 500, checking: 1 });
    expect(row(honest)).toEqual({ level: 8, xp: 800, checking: 0 });
    parts = new Set();
  });

  it("a forged run in a Hardcore life she died in is in her next life's chain: gold and the shared stash outlive a burial (HOR-7772's red team C)", async () => {
    const s = server();
    Object.assign(s.env, { ALERT_REFUSED_RUNS: '1' });
    expect((await s.mod('/replays', { dial: 'hero-acts', value: 0, reason: 'the test' })).status).toBe(200);
    const p = await player(s, 'Asheara', 'hardcore');
    const row = () => s.db.prepare("SELECT level, xp, checking FROM board_heroes WHERE account = ? AND mode = 'hardcore' AND dead IS NULL").get(p.id);
    // Her first life: a run claiming gold no play earned, in which she dies. It raised nothing on the ladder: no replay.
    // Under the batches' cap but past honest play (HOR-9072: a mismatch within honest play no longer holds).
    const forged = await plainRun(s, p, 'death', (save) => {
      standAt(1, 0)(save);
      save.gold = (save.gold ?? 0) + Math.floor(gainsMost('normal', null, 40 / 60, 1).gold * 0.9);
    });
    expect(s.queue.sent).toEqual([]);
    dies = new Set([forged]);
    parts = new Set([forged]);
    // Her next life climbs: her chain since the account's last proven point holds the forged run.
    const climb = await plainRun(s, p, 'quit', standAt(5, 500));
    expect(s.queue.sent.map((m) => String((m.body as { job: string }).job).split(':')[2])).toEqual(expect.arrayContaining([climb, forged]));
    await s.deliver();
    expect(row()).toEqual({ level: 1, xp: 0, checking: 1 });
    dies = new Set();
    parts = new Set();
  });

  /**
   * A Hardcore climber (HOR-9072): her first climb proven, then `between` runs that raise nothing (each `seconds`, 70
   * unset, so its statistics are read against its caps as any run of a minute or more is), those in `forged` claiming gold
   * under the batches' cap but past honest play, `save` and `events` making each as a test needs; each `change`d on her
   * object before she climbs again (what its replay saw, `replayed`, set there too); the runs named in `parting` part
   * from their replays. Every refusal held for review, so only the chain keeps her newer row back.
   */
  async function softChain(
    name: string,
    between: number,
    parting: number[],
    change: (db: any, runs: string[]) => void = () => {},
    forged: number[] = [],
    made: { seconds?: number; save?: (i: number, save: Save) => void; events?: (i: number, run: Run) => void; env?: Record<string, string> } = {},
  ) {
    const s = server();
    Object.assign(s.env, { ALERT_REFUSED_RUNS: '1', ...made.env });
    expect((await s.mod('/replays', { dial: 'hero-acts', value: 0, reason: 'the test' })).status).toBe(200);
    const p = await player(s, name, 'hardcore');
    const db = () => s.accounts.objects.get(`${p.id}:hardcore`)!.storage.db;
    const row = () => s.db.prepare("SELECT level, xp, checking FROM board_heroes WHERE account = ? AND mode = 'hardcore'").get(p.id);
    await plainRun(s, p, 'quit', standAt(5, 500));
    await s.deliver();
    expect(row()).toEqual({ level: 5, xp: 500, checking: 0 });
    const seconds = made.seconds ?? 70;
    const runs: string[] = [];
    for (let i = 0; i < between; i++) {
      runs.push(
        await plainRun(
          s,
          p,
          'quit',
          (save) => {
            standAt(5, 500)(save);
            if (forged.includes(i)) save.gold = (save.gold ?? 0) + Math.floor(gainsMost('normal', null, seconds / 60, 1).gold * 0.9);
            made.save?.(i, save);
          },
          seconds,
          (run) => made.events?.(i, run),
        ),
      );
    }
    // Nothing raised on the ladder: none replayed but a forged one, its statistics flagged (gold near the cap).
    if (!made.save && !made.events) expect(s.queue.sent.length).toBe(forged.length);
    expect(db().prepare("SELECT COUNT(*) AS n FROM runs WHERE reason = 'refused'").get()).toEqual({ n: 0 });
    parts = new Set(parting.map((i) => runs[i]));
    change(db(), runs);
    const climb = await plainRun(s, p, 'quit', standAt(8, 800));
    await s.deliver();
    await s.deliver();
    parts = new Set();
    replayed = new Map();
    return { s, p, db, row, runs, climb };
  }
  const passes = (s: Server) => s.db.prepare("SELECT run FROM moderation WHERE action = 'chain-pass' ORDER BY id").all().map((r: any) => r.run);

  it("an honest hero's replay mismatch with no cheat signal no longer holds her later rows (HOR-9072): the run stays refused and hidden, the pass logged", async () => {
    const { s, db, row, runs } = await softChain('Hadriel', 1, [0]);
    expect(row()).toEqual({ level: 8, xp: 800, checking: 0 });
    expect(db().prepare('SELECT proof, hidden FROM runs WHERE id = ?').get(runs[0])).toEqual({ proof: 'refused', hidden: 1 });
    expect(passes(s)).toEqual([runs[0]]);
    const line = s.db.prepare("SELECT actor, reason FROM moderation WHERE action = 'chain-pass'").get() as { actor: string; reason: string };
    expect(line.actor).toBe('replays');
    expect(line.reason).toContain('within honest play');
    expect(line.reason).toContain("the world's checksum differs");
  });

  it('a forged run claiming gold under the batches\' cap but past honest play still holds her newer row (HOR-9072)', async () => {
    const { s, db, row, runs } = await softChain('Lysander', 1, [0], () => {}, [0]);
    expect(row()).toEqual({ level: 5, xp: 500, checking: 1 });
    expect(passes(s)).toEqual([]);
    // Real players' 99th percentile an hour over its 70 s (none of it the replay's: it parted at once), a quarter of the
    // batches' flood bound the forgery stayed under.
    expect(db().prepare('SELECT pass, why FROM chain_soft WHERE run = ?').get(runs[0])).toEqual({ pass: 0, why: expect.stringMatching(/gold past the replay's in the 1\.2 minutes since its replay agreed, honest play 11\d{4}/) });
  });

  it('several mismatches in a row, each within honest play, all pass; one past the bound holds her row for good (HOR-9072)', async () => {
    const all = await softChain('Kaelan', 3, [0, 1, 2]);
    expect(all.row()).toEqual({ level: 8, xp: 800, checking: 0 });
    expect(passes(all.s)).toEqual(all.runs);
    // The middle one forged its gold: the two others pass, it holds.
    const forged = await softChain('Natalya', 3, [0, 1, 2], () => {}, [1]);
    expect(forged.row()).toEqual({ level: 5, xp: 500, checking: 1 });
    const decided = new Map((forged.db().prepare('SELECT run, pass FROM chain_soft').all() as { run: string; pass: number }[]).map((d) => [d.run, d.pass]));
    expect(decided.get(forged.runs[1])).toBe(0);
    expect(decided.get(forged.runs[0])).toBe(1);
  });

  it("gold its replay made before it parted is the replay's own: a rich honest run passes, the same gold past the replay's holds (HOR-9072)", async () => {
    const rich = Math.floor(gainsMost('normal', null, 70 / 60, 1).gold * 0.9);
    // The replay made it all before it parted: none of it unproven.
    const honest = await softChain('Hadriel', 1, [0], (_, r) => replayed.set(r[0], { gold: rich }), [0]);
    expect(honest.row()).toEqual({ level: 8, xp: 800, checking: 0 });
    expect(passes(honest.s)).toEqual(honest.runs);
  });

  it("a short run's experience is read over its own seconds (HOR-9072): a 3-second run banks no act's worth", async () => {
    // Under the batches' bound (a begun act's whole, Normal's richest, 1,277,694), past what 5 seconds of it give.
    const { s, db, row, runs } = await softChain('Fara', 1, [0], () => {}, [], { seconds: 3, save: (_, save) => standAt(5, 500 + 400_000)(save) });
    expect(db().prepare("SELECT reason FROM runs WHERE id = ?").get(runs[0])).toEqual({ reason: 'quit' });
    expect(row()).toEqual({ level: 5, xp: 500, checking: 1 });
    expect(passes(s)).toEqual([]);
    expect(db().prepare('SELECT why FROM chain_soft WHERE run = ?').get(runs[0])).toEqual({ why: expect.stringContaining('400000 experience past the replay') });
  });

  it("a last boss's fall the run claims after its replay parted never loosens its bound (HOR-9072): its depth is the replay's", async () => {
    // A fall claimed past the part takes the batches' bound to Nightmare's acts; the replay saw none, so its experience is
    // read as Normal's: 2,000,000 past Normal's whole act at most, under Nightmare's.
    const { s, db, row, runs } = await softChain('Kashya', 1, [0], () => {}, [], {
      save: (_, save) => standAt(5, 500 + 2_000_000)(save),
      events: (_, run) => run.event('boss', { act: 5, last: true }),
    });
    expect(db().prepare("SELECT reason FROM runs WHERE id = ?").get(runs[0])).toEqual({ reason: 'quit' });
    expect(row()).toEqual({ level: 5, xp: 500, checking: 1 });
    expect(passes(s)).toEqual([]);
    expect(db().prepare('SELECT why FROM chain_soft WHERE run = ?').get(runs[0])).toEqual({ why: expect.stringContaining('2000000 experience past the replay') });
  });

  // What each verdict below says: a replay that played on (it never parted) and refuted a claim, a cheat's signal however
  // small the forgery; and claims a parted replay had played past before it parted.
  // Parted past its last batch, its trail's window saying the worlds agreed through it (HOR-8849).
  const atEnd = { act: 1, tick: 70 * 30 + 1, why: "the world's checksum differs", window: [70 * 30, 70 * 30 + 1] as [number, number] };
  it.each([
    ['a little gold its replay never made (1,000)', (s: Save) => void (s.gold = (s.gold ?? 0) + 1000), () => {}, { gold: 0 }, '1000 gold claimed, 0 replayed', false],
    ["a level past the replay's", () => {}, () => {}, { reach: { level: 4 } }, 'level 5 claimed, 4 replayed', false],
    ["a last boss's fall its replay never had", () => {}, (run: Run) => run.event('boss', { act: 5, last: true }), { lastBosses: [] }, "a last boss's fall the replay never had", false],
    ['a Horadric Codex its replay never dropped', () => {}, (run: Run) => run.event('codex', {}), { codexes: [] }, 'a Horadric Codex the replay never dropped', false],
    ["a last boss's fall before its replay parted", () => {}, (run: Run) => run.event('boss', { act: 5, last: true }), { parted: atEnd, lastBosses: [] }, "before its replay parted, a claim past the replay's (a last boss's fall the replay never had)", true],
    ["a level before its replay parted", () => {}, () => {}, { parted: atEnd, reach: { level: 4 } }, 'level 5 claimed, 4 replayed', true],
  ] as const)('a claim its replay refuted holds her newer row for good, never soft (HOR-9072): %s', async (_, save, events, verdict, why, parted) => {
    const { s, row, db, runs } = await softChain('Gheed', 1, parted ? [0] : [], (_, r) => replayed.set(r[0], verdict as Partial<ReplayVerdict>), [], { save: (_, sv) => save(sv), events: (_, run) => events(run) });
    expect(db().prepare('SELECT proof FROM runs WHERE id = ?').get(runs[0])).toEqual({ proof: 'refused' });
    expect(row()).toEqual({ level: 5, xp: 500, checking: 1 });
    expect(db().prepare('SELECT pass, why FROM chain_soft WHERE run = ?').get(runs[0])).toEqual({ pass: 0, why: expect.stringContaining(why) });
    expect(passes(s)).toEqual([]);
  });

  it("a refusal the replays punished (its account hidden for it) is never passed nor kept, and logs no pass (HOR-9072)", async () => {
    // No hold for review: the refusal hides the account and marks it for the wave, as it would with few refusals about.
    const { s, db, runs } = await softChain('Drognan', 1, [0], () => {}, [], { env: { ALERT_REFUSED_RUNS: '1000', ALERT_REFUSED_ACCOUNTS: '1000' } });
    expect(db().prepare('SELECT state FROM refusal_holds WHERE run = ?').get(runs[0])).toEqual({ state: 'punish' });
    expect(s.db.prepare('SELECT state FROM accounts WHERE id = (SELECT account FROM moderation WHERE run = ? LIMIT 1)').get(runs[0])).toEqual({ state: 'hidden' });
    expect(db().prepare('SELECT COUNT(*) AS n FROM chain_soft').get()).toEqual({ n: 0 });
    expect(passes(s)).toEqual([]);
  });

  it.each([
    ['within honest play it passes', [] as string[], 1],
    ['its luck still holds it', ['luck'], 0],
  ] as const)('a Tools of the Trade run on the soft path (HOR-9072): %s', async (_, flags, pass) => {
    const { db, row, runs } = await softChain('Larzuk', 1, [0], (d, r) => {
      d.prepare("UPDATE runs SET kind = 'craft' WHERE id = ?").run(r[0]);
      d.prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(flags), r[0]);
    });
    expect(db().prepare('SELECT pass FROM chain_soft WHERE run = ?').get(runs[0])).toEqual({ pass });
    expect(row()).toEqual(pass ? { level: 8, xp: 800, checking: 0 } : { level: 5, xp: 500, checking: 1 });
  });

  it.each([
    ["the Pit off (today's build), its replay parted before the boss fell: gold all run, read at real players' rate, and it holds", false, false, 'checking'],
    ["its replay saw him fall and made the pile: the replay's own, it passes", true, false, 'proven'],
    ["the Pit on, its replay parted before the boss fell and she says he fell: his pile once at his tier, an honest run's, it passes", false, true, 'proven'],
  ] as const)('a Pit run refused by a mismatch, its boss\'s pile (HOR-9072): %s', async (_, made, pitOn, proof) => {
    PIT.on = pitOn;
    onTestFinished(() => void (PIT.on = false));
    const s = server();
    Object.assign(s.env, { ALERT_REFUSED_RUNS: '1' });
    const p = await player(s, 'Qual-Kehk');
    // Her first clear a tier below: the Pit run is a new place, replayed.
    await tierRun(s, p, 4);
    await s.deliver();
    // 350,000 gold after his fall: under his bound at tier 5 (runLimits.ts pitGoldMost, his pile and items sold at the
    // most Gold Find, about 430,000), past real players' 99th percentile over its 2.5 minutes (250,000).
    const pile = 350_000;
    const pit = await tierRun(s, p, 5, undefined, 120, 30, (save) => void (save.gold = (save.gold ?? 0) + pile));
    expect(s.db.prepare('SELECT 1 AS n FROM board_runs WHERE id = ?').get(pit)).toEqual({ n: 1 });
    parts = new Set([pit]);
    if (made) replayed.set(pit, { gold: pile, lastBosses: [120 * 30] });
    await s.deliver();
    parts = new Set();
    replayed = new Map();
    const db = s.accounts.objects.get(`${p.id}:softcore`)!.storage.db;
    expect(db.prepare('SELECT proof FROM runs WHERE id = ?').get(pit)).toEqual({ proof: 'refused' });
    const later = await tierRun(s, p, 6);
    await s.deliver();
    await s.deliver();
    expect((s.db.prepare('SELECT proof FROM board_runs WHERE id = ?').get(later) as { proof: string }).proof).toBe(proof);
    const kept = db.prepare('SELECT pass, why FROM chain_soft WHERE run = ?').get(pit) as { pass: number; why: string };
    expect(kept.pass).toBe(made || pitOn ? 1 : 0);
    expect(kept.why).toContain(made || pitOn ? 'within honest play' : "gold past the replay's");
  });

  // A replay that parted before it played (its turns unread: play.ts actsOf): its verdict says only that it parted, none
  // of what she reached, no last boss, nothing made. What she reached is read against her start save.
  const unread = { parted: { act: 1, tick: 0, why: "the act's turns don't follow its last" }, agreed: [] };
  const questsDone = (n: number) => (save: Save) => {
    const ids = ['N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'M1', 'M2'].slice(0, n);
    save.cain = { freed: CLS, quests: { [CLS]: Object.fromEntries(ids.map((id) => [id, 'o'])) } } as never;
  };
  it.each([
    ["two of Cain's quests in the act after it: honest play, it passes", 2, true],
    ["five in one Normal act: past the four an act completes, it holds", 5, false],
  ] as const)('a replay parted before it played, read against her start save (HOR-9072): %s', async (_, n, pass) => {
    const { s, row, db, runs } = await softChain('Deckard', 1, [0], (_, r) => replayed.set(r[0], unread), [], { save: (_, sv) => questsDone(n)(sv) });
    expect(db().prepare('SELECT proof FROM runs WHERE id = ?').get(runs[0])).toEqual({ proof: 'refused' });
    expect(row()).toEqual(pass ? { level: 8, xp: 800, checking: 0 } : { level: 5, xp: 500, checking: 1 });
    expect(passes(s)).toEqual(pass ? runs : []);
    if (!pass) expect(db().prepare('SELECT why FROM chain_soft WHERE run = ?').get(runs[0])).toEqual({ why: expect.stringContaining(`quests ${n} claimed, 0 at its start, 4 more at most`) });
  });

  it('a replay parted before it played: gold and experience it claimed are past what the replay made, none (HOR-9072)', async () => {
    const { s, row, db, runs } = await softChain('Warriv', 1, [0], (_, r) => replayed.set(r[0], { ...unread, gold: undefined, xp: undefined } as never), [], {
      save: (_, sv) => void (sv.gold = (sv.gold ?? 0) + 400_000),
    });
    expect(row()).toEqual({ level: 5, xp: 500, checking: 1 });
    expect(passes(s)).toEqual([]);
    expect(db().prepare('SELECT why FROM chain_soft WHERE run = ?').get(runs[0])).toEqual({ why: expect.stringContaining("400000 gold past the replay's") });
  });

  it("its statistics' gold and experience flags alone hold nothing (HOR-9072): they read the run's own claimed depth; its replay's bound reads instead", async () => {
    const { s, row, runs } = await softChain('Akara', 1, [0], (db, r) => db.prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['gold near the cap', 'experience near the cap']), r[0]));
    expect(row()).toEqual({ level: 8, xp: 800, checking: 0 });
    expect(passes(s)).toEqual(runs);
  });

  const why: Record<string, string> = {
    'its luck past honest play': 'luck',
    "a script's timing": 'regular inputs',
    'actions faster than hands': 'actions faster than hands',
    'items near the cap': 'items near the cap',
    'a session flag beside a cheat signal': 'luck',
    'a speed refusal': 'speed',
    'a batch refused by the server (a write no run makes)': "a run can't change siege.sorceress.best",
    'an item outside its rolls (a forged craft)': 'outside its rolls',
    'a modified client': 'modified client',
    'no statistics to read it by': 'no statistics',
  };
  it.each([
    ['its luck past honest play', (db: any, run: string) => db.prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['luck']), run)],
    ["a script's timing", (db: any, run: string) => db.prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['regular inputs']), run)],
    ['actions faster than hands', (db: any, run: string) => db.prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['actions faster than hands']), run)],
    ['items near the cap', (db: any, run: string) => db.prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['items near the cap']), run)],
    ['a session flag beside a cheat signal', (db: any, run: string) => db.prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['session length', 'luck']), run)],
    ['a speed refusal', (db: any, run: string) => db.prepare("UPDATE runs SET reason = 'speed', why = 'game time 60 s behind 90 s real' WHERE id = ?").run(run)],
    ['a batch refused by the server (a write no run makes)', (db: any, run: string) => db.prepare("UPDATE runs SET reason = 'refused', why = 'a run can''t change siege.sorceress.best' WHERE id = ?").run(run)],
    ['an item outside its rolls (a forged craft)', (db: any, run: string) => db.prepare('UPDATE runs SET faulted = 1 WHERE id = ?').run(run)],
    ['a modified client', (db: any, run: string) => db.prepare('INSERT INTO modified_runs (run, why, at) VALUES (?, ?, 0)').run(run, 'modSellMagic')],
    ['no statistics to read it by', (db: any, run: string) => db.prepare('DELETE FROM run_stats WHERE run = ?').run(run)],
  ])('a refused run between two climbs still holds her newer row (HOR-9072): %s', async (_, change) => {
    const { s, row, db, runs } = await softChain('Lysander', 1, [0], (db, runs) => change(db, runs[0]));
    expect(row()).toEqual({ level: 5, xp: 500, checking: 1 });
    // Held for the reason it names, decided once.
    expect(db().prepare('SELECT pass, why FROM chain_soft WHERE run = ?').get(runs[0])).toEqual({ pass: 0, why: expect.stringContaining(why[_]) });
    expect(passes(s)).toEqual([]);
  });

  it("the one-off pass (HOR-9072): a row held before the split is listed by the dry run, nothing changed, and counts once applied", async () => {
    // Held as every row behind a refusal was before the split: no decision on her object, as on live's objects today.
    const { s, p, db, row, runs } = await softChain('Asheara', 1, [0], (d, r) => d.prepare('DELETE FROM run_stats WHERE run = ?').run(r[0]));
    expect(row()).toEqual({ level: 5, xp: 500, checking: 1 });
    db().prepare('DELETE FROM chain_soft').run();
    db().prepare("INSERT INTO run_stats (run, stats, flags, at) VALUES (?, ?, '[]', 0)").run(runs[0], JSON.stringify({ minutes: 70 / 60, gold: 0, xp: 0, items: 0 }));
    const dry = await s.look(`/chain/soft?id=${p.id}&mode=hardcore`);
    expect(dry.status).toBe(200);
    expect(dry.body).toMatchObject({ account: p.id, mode: 'hardcore', applied: false, places: 1, release: 1, stuck: 0, passes: [{ run: runs[0] }], holds: [] });
    expect(row()).toEqual({ level: 5, xp: 500, checking: 1 });
    expect(db().prepare('SELECT COUNT(*) AS n FROM chain_soft').get()).toEqual({ n: 0 });
    expect(passes(s)).toEqual([]);
    const applied = await s.mod('/chain/release', { account: p.id, mode: 'hardcore', reason: 'the test' });
    expect(applied.status).toBe(200);
    expect(applied.body).toMatchObject({ applied: true, release: 1, passes: [{ run: runs[0] }] });
    await s.deliver();
    expect(row()).toEqual({ level: 8, xp: 800, checking: 0 });
    expect(passes(s)).toEqual([runs[0]]);
    expect(s.db.prepare("SELECT actor, action, account, mode FROM moderation WHERE action = 'chain-release'").all()).toEqual([{ actor: 'test', action: 'chain-release', account: p.id, mode: 'hardcore' }]);
    // Again: nothing more to release.
    expect((await s.look(`/chain/soft?id=${p.id}&mode=hardcore`)).body).toMatchObject({ places: 0, release: 0 });
  });

  it("the watch's read (HOR-9072): the last half-hour's refusals by account and mode, and the rows being checked behind each", async () => {
    const { s, p } = await softChain('Larzuk', 2, [0, 1], (db, r) => db.prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['luck']), r[0]));
    const stuck = await s.look('/stuck?minutes=30');
    expect(stuck.status).toBe(200);
    expect(stuck.body).toMatchObject({ minutes: 30, refusals: 2, accounts: [{ account: p.id, mode: 'hardcore', refusals: 2, held: 1 }] });
    expect(stuck.body.line).toBe(`stuck: 2 new refusals on 1 account-modes, 1 places behind them (largest: ${p.id} hardcore, 1)`);
    // Past its window, nothing.
    s.advance(31 * 60_000);
    expect((await s.look('/stuck?minutes=30')).body).toMatchObject({ refusals: 0, accounts: [], line: 'stuck: 0 new refusals on 0 account-modes, 0 places behind them' });
  });

  it("the one-off pass's list (HOR-9072): every account-mode with a row being checked past a day, Terror's boards, The Siege's and the ladder's heroes", async () => {
    const { s, p } = await softChain('Kashya', 1, [0], (db, r) => db.prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['luck']), r[0]));
    // Her ladder row held behind the hard refusal; within the day, nothing listed.
    expect((await s.look('/stuck/accounts')).body).toEqual({ hours: 24, accounts: [] });
    // Another account's Siege runs being checked, one hidden (a moderator's), one proven: the one shown and checking counts.
    const siege = (id: string, proof: string, hidden: number) =>
      s.db.prepare("INSERT INTO siege_runs (id, account, player, mode, class, tier, kills, time, level, ended, proof, hidden) VALUES (?, 'aSIEGE', 'pSIEGE', 'softcore', 'paladin', 40, 900, 600, 70, ?, ?, ?)").run(id, s.now, proof, hidden);
    siege('s1', 'checking', 0);
    siege('s2', 'checking', 1);
    siege('s3', 'proven', 0);
    s.advance(25 * 3_600_000);
    const listed = await s.look('/stuck/accounts');
    expect(listed.status).toBe(200);
    expect(listed.body.accounts).toEqual(
      expect.arrayContaining([
        { account: p.id, mode: 'hardcore', places: 1, oldest: expect.any(Number) },
        { account: 'aSIEGE', mode: 'softcore', places: 1, oldest: expect.any(Number) },
      ]),
    );
    expect(listed.body.accounts).toHaveLength(2);
    // Each by its own index of the rows being checked (migration 0042, the boards' proof index): no scan of a table.
    const plan = (sql: string) => (s.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail).join('; ');
    expect(plan("SELECT account FROM siege_runs INDEXED BY siege_runs_checking WHERE proof = 'checking' AND hidden = 0 AND ended < 1")).toContain('siege_runs_checking');
    expect(plan('SELECT account FROM board_heroes INDEXED BY board_heroes_checking WHERE checking = 1 AND updated < 1')).toContain('board_heroes_checking');
  });

  it("the blue team (HOR-7772): an honest Hardcore hero who dies, then a new life, climbs, and every row of hers counts, nothing being checked", async () => {
    const s = server();
    expect((await s.mod('/replays', { dial: 'hero-acts', value: 0, reason: 'the test' })).status).toBe(200);
    const p = await player(s, 'Larzuk', 'hardcore');
    const db = () => s.accounts.objects.get(`${p.id}:hardcore`)!.storage.db;
    // Her first life: runs that raise nothing, a climb, then her death in a run that raised her further.
    await plainRun(s, p, 'quit', standAt(1, 0));
    await plainRun(s, p, 'quit', standAt(5, 500));
    dies = new Set([await plainRun(s, p, 'death', standAt(7, 900))]);
    await s.deliver();
    // Her next life: a run that raises nothing, then her first climb, its chain the account's every run since.
    await plainRun(s, p, 'quit', standAt(1, 0));
    await plainRun(s, p, 'quit', standAt(4, 300));
    await s.deliver();
    await s.deliver();
    const rows = ((await s.lb('/hc/ladder')).body.rows as Record<string, unknown>[]).map((r) => [r.level, r.xp, !!r.dead, r.checking ?? false]);
    expect(rows).toEqual([
      [7, 900, true, false],
      [4, 300, false, false],
    ]);
    expect(db().prepare("SELECT id FROM runs WHERE proof = 'checking'").all()).toEqual([]);
    dies = new Set();
  });

  it('a level forged in a climb is refused and never shown; one forged in a climb her newer one would skip is in its chain, and the refusal wipes her standing (HOR-7528, HOR-7772)', async () => {
    const s = server();
    // Two accounts refused within the hour would hold the second's punishment for review (HOR-7725, replays.test.ts):
    // here, quiet times.
    Object.assign(s.env, { ALERT_REFUSED_ACCOUNTS: '100', ALERT_REFUSED_RUNS: '100' });
    const honest = await player(s, 'Kaelan', 'hardcore');
    const cheat = await player(s, 'Lysander', 'hardcore');
    const names = async (auth: Record<string, string> = {}) => ((await s.lb('/hc/ladder', auth)).body.rows as Record<string, unknown>[]).map((r) => [r.name, r.level, r.checking ?? false]);
    await plainRun(s, honest, 'quit', standAt(5, 500));
    // Her newest climb forged: replayed, parts, refused.
    const forged = await plainRun(s, cheat, 'quit', standAt(30, 30_000));
    parts = new Set([forged]);
    await s.deliver();
    expect(await names()).toEqual([['Kaelan', 5, false]]);
    parts = new Set();
    // Another cheat forges a climb, then plays an honest one before it's replayed: the forged one is in the newer's chain
    // (HOR-7772), so its job is kept, never coalesced away (with the chain off, her sample of her other acts was left to
    // pick it); it parts, and the refusal hides her.
    const sly = await player(s, 'Meshif', 'hardcore');
    const skipped = await plainRun(s, sly, 'quit', standAt(40, 40_000));
    const next = await plainRun(s, sly, 'quit', standAt(41, 41_000));
    const jobs = s.accounts.objects.get(`${sly.id}:hardcore`)!.storage.db.prepare('SELECT run, reason, state FROM replay_jobs ORDER BY rowid').all();
    expect(jobs).toEqual([
      { run: skipped, reason: 'place', state: 'queued' },
      { run: next, reason: 'place', state: 'queued' },
    ]);
    parts = new Set([skipped]);
    await s.deliver();
    expect(s.played.slice(-2).sort()).toEqual([next, skipped].sort());
    expect(await names()).toEqual([['Kaelan', 5, false]]);
    // Her newer climb never counts, even as she sees the ladder: a refused run sits in its chain (HOR-7772). It stays
    // "being checked", as a place whose replay can't run does.
    expect(await names(sly.auth)).toEqual([
      ['Kaelan', 5, false],
      ['Meshif', 1, true],
    ]);
    parts = new Set();
  });

  it('a forged climb dropped while its replay was under way is judged all the same: refused, her standing wiped (HOR-7528)', async () => {
    const s = server();
    const honest = await player(s, 'Kaelan', 'hardcore');
    const cheat = await player(s, 'Meshif', 'hardcore');
    const names = async (auth: Record<string, string> = {}) => ((await s.lb('/hc/ladder', auth)).body.rows as Record<string, unknown>[]).map((r) => r.name);
    // No hero sample, so nothing asks for the dropped job again.
    expect((await s.mod('/replays', { dial: 'hero-acts', value: 0, reason: 'the test' })).status).toBe(200);
    await plainRun(s, honest, 'quit', standAt(5, 500));
    await s.deliver();
    const forged = await plainRun(s, cheat, 'quit', standAt(30, 30_000));
    // While the forged run's replay plays, she ends a newer climb, which drops the forged one's job.
    let next = '';
    during = async () => {
      next = await plainRun(s, cheat, 'quit', standAt(31, 31_000));
    };
    parts = new Set([forged]);
    await s.deliver();
    const jobs = s.accounts.objects.get(`${cheat.id}:hardcore`)!.storage.db.prepare('SELECT run, reason, state, verdict FROM replay_jobs ORDER BY rowid').all() as { run: string; reason: string; state: string; verdict: string | null }[];
    const kind = (j: { verdict: string | null }) => (JSON.parse(j.verdict ?? '{}') as { judged?: { kind: string } }).judged?.kind;
    expect(jobs.map((j) => [j.run, j.reason, j.state, kind(j)])).toEqual([
      [forged, 'place', 'done', 'refused'],
      [next, 'place', 'done', 'proven'],
    ]);
    expect(await names()).toEqual(['Kaelan']);
    expect(await names(cheat.auth)).toContain('Meshif');
    parts = new Set();
  });

  it("proves by visibility (HOR-7528): a Terror board's top 10 ahead of the ladder's at the same depth, the top 10 ahead of the rest", async () => {
    const s = server();
    // The ladder: 20 proven Sorceresses, at levels 60 down to 41.
    for (let n = 0; n < 20; n++) {
      const id = `a_seen_${n}`;
      s.db.prepare("INSERT INTO accounts (id, created, state) VALUES (?, 0, 'active')").run(id);
      s.db.prepare("INSERT INTO board_heroes (account, player, mode, class, life, level, xp, deep, run, dead, hidden, updated, checking) VALUES (?, ?, 'hardcore', ?, 0, ?, ?, 0, NULL, NULL, 0, 0, 0)").run(id, `p${n}`, CLS, 60 - n, (60 - n) * 1000);
    }
    // Tier 3's Hardcore Sorceress board: 19 proven clears faster than 120 s.
    for (let n = 0; n < 19; n++) {
      const id = `a_tier_${n}`;
      s.db.prepare("INSERT INTO accounts (id, created, state) VALUES (?, 0, 'active')").run(id);
      s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, 'hardcore', 3, ?, 1, 0, ?, 0, 'proven', 0, '{}', '{}')").run(`r_tier_${n}`, id, `t${n}`, CLS, 60 + n);
    }
    const [rest, top, terror] = [await player(s, 'Nihlathak', 'hardcore'), await player(s, 'Qual', 'hardcore'), await player(s, 'Anya', 'hardcore')];
    // The 16th on the ladder, then a Terror clear 20th on its board (its hero far below the ladder's 20), then the
    // ladder's 3rd.
    const sixteenth = await plainRun(s, rest, 'quit', standAt(45, 45_500));
    const clear = await tierRun(s, terror, 3);
    const third = await plainRun(s, top, 'quit', standAt(58, 58_500));
    const priorities = s.queue.sent.map((m) => (m.body as { job: string; priority: number }).priority);
    expect(priorities).toEqual([placePriority(16, 'ladder'), placePriority(20, 'tier', 3), placePriority(3, 'ladder')]);
    // One batch: the ladder's top 10 first, then the rest: Terror's 20th ahead of the ladder's 16th, the same depth.
    await s.deliver();
    expect(s.played).toEqual([third, clear, sixteenth]);
    // The order's rules, beside the reasons: Terror ahead at the same depth, the top 10 ahead of the rest; the rest in
    // spare room (HOR-8305), under a place's and a flagged run's, over a placing hero's sample; a row's own jobs just after it.
    expect(placePriority(10, 'tier')).toBeGreaterThan(placePriority(1, 'ladder'));
    expect(placePriority(10, 'ladder')).toBeGreaterThan(placePriority(11, 'tier', 250));
    expect(placePriority(100, 'tier')).toBeGreaterThan(placePriority(11, 'ladder'));
    expect(placePriority(10, 'ladder')).toBeGreaterThan(REASONS.backlog);
    expect(placePriority(11, 'tier', 250)).toBeLessThan(REASONS.flagged);
    expect(placePriority(100, 'ladder')).toBeGreaterThan(REASONS.hero);
    expect(holdPriority(REASONS.backlog, placePriority(11, 'tier'))).toBe(placePriority(11, 'tier') - 0.5);
    expect(placePriority(1, 'tier', 10_000)).toBeLessThan(REASONS.tail);
    expect(holdPriority(REASONS.backlog, placePriority(10, 'ladder'))).toBeGreaterThan(placePriority(11, 'tier'));
    expect(holdPriority(REASONS.item, placePriority(100, 'ladder'))).toBeLessThan(placePriority(100, 'ladder'));
  });

  it("a hero's latest clear to open, and a hidden account's heroes shown to itself alone", async () => {
    const s = server();
    const p = await player(s, 'Qualkehk', 'hardcore');
    const other = await player(s, 'Nihlathak', 'hardcore');
    s.env.REPLAY_SAMPLE = 'all';
    await plainRun(s, other, 'quit', standAt(3, 100));
    await s.deliver();
    s.env.REPLAY_SAMPLE = 'none';
    const run = await tierRun(s, p, 2);
    await s.deliver();
    expect((await s.lb('/hc/ladder')).body.rows.map((r: { name: string; run?: string; deep: number }) => [r.name, r.run ?? null, r.deep])).toEqual([
      ['Nihlathak', null, 0],
      ['Qualkehk', run, 2],
    ]);
    await s.mod('/account/hide', { account: p.id, reason: 'suspicious' });
    for (const auth of [{}, other.auth]) expect((await s.lb('/hc/ladder', auth)).body.rows.map((r: { name: string }) => r.name)).toEqual(['Nihlathak']);
    expect((await s.lb('/hc/ladder', p.auth)).body.rows.map((r: { name: string }) => r.name)).toEqual(['Nihlathak', 'Qualkehk']);
    // A hidden run isn't hers to open on the ladder: the row stays, with no clear to link.
    await s.mod('/account/unhide', { account: p.id, reason: 'cleared' });
    await s.mod('/run/hide', { run, reason: 'report' });
    expect((await s.lb('/hc/ladder')).body.rows.find((r: { name: string }) => r.name === 'Qualkehk')).toMatchObject({ deep: 0 });
    expect((await s.lb('/hc/ladder')).body.rows.find((r: { name: string }) => r.name === 'Qualkehk').run).toBeUndefined();
  });
});

describe('the rate limit on the boards (HOR-7469)', () => {
  it('answers 429 past the limit, counted by the network address as an HMAC, one address apart from another', async () => {
    const limiter = fakeRateLimit(3);
    const s = testServer({ LB_LIMIT: limiter as unknown as RateLimit });
    const read = (ip: string) => s.call('GET', '/v1/lb/tiers', { ip });
    for (let i = 0; i < 3; i++) expect((await read('198.51.100.7')).status).toBe(200);
    const refused = await read('198.51.100.7');
    expect(refused.status).toBe(429);
    expect(await refused.json()).toMatchObject({ error: 'rate_limited', retryAfter: LB_WAIT_S });
    expect(refused.headers.get('retry-after')).toBe(String(LB_WAIT_S));
    // Another network address reads on; the first again once Cloudflare's minute is over.
    expect((await read('198.51.100.8')).status).toBe(200);
    limiter.reset();
    expect((await read('198.51.100.7')).status).toBe(200);
    // Keyed by the address's HMAC, never the address.
    expect([...limiter.keys.keys()].every((key) => /^[0-9a-f]{64}$/.test(key))).toBe(true);
  });

  it('reads with no limit where the environment has no limiter', async () => {
    const s = testServer({ LB_LIMIT: undefined });
    for (let i = 0; i < 700; i++) expect((await s.call('GET', '/v1/lb/tiers')).status).toBe(200);
  });
});

/** The game's start of a Terror offer (Game.ts startTerror), as the uber tests take one. */
const game = {
  cow: (await import('../../src/game/cowLevel.ts' as string)) as { takeOffer(save: Save, cls: string, index: number, random?: () => number): Record<string, unknown> | null; UBER_ROW: number; FINALE_ROW: number },
  terror: (await import('../../src/game/terror.ts' as string)) as { startRoll(seed: number): () => number; tierCleared(save: Save, cls: string, tier: number): unknown },
  meta: (await import('../../src/game/meta.ts' as string)) as { bankSavedRun(save: Save, cls: string): boolean },
};

describe('Uber levels and Uber Tristram (HOR-7815, the owner: no board)', () => {
  /** One of each organ Uber Tristram takes (pandemonium.ts ORGAN_CODES). */
  const ORGANS = { mbr: ['mbrorgan00000001'], dhn: ['dhnorgan00000001'], bey: ['beyorgan00000001'] };
  /** One of each key a Pandemonium level takes (pandemonium.ts KEY_CODES). */
  const KEYS = { pk1: ['pk1key0000000001'], pk2: ['pk2key0000000001'], pk3: ['pk3key0000000001'] };
  /** The rows a key set's level and an organ set's Uber Tristram are taken by (cowLevel.ts, HOR-8160). */
  const { UBER_ROW, FINALE_ROW } = game.cow;

  /** Her tier `open` open with three offers there (Acts I, III, IV), and `extra` on her save: an organ set, say. */
  async function readyTier(s: Server, p: Player, open: number, extra: Save = {}) {
    const loaded = await p.client.load(p.mode);
    const save = loaded.body.save as Save;
    save.unlocked = { ...save.unlocked, [CLS]: 'hell' };
    save.terror = { ...save.terror, [CLS]: { open, best: open - 1, cleared: open - 1, offers: [0, 2, 3].map((act) => ({ tier: open, act, affixes: ['strong'] })), waves: true } };
    Object.assign(save, extra);
    const put = await s.call('POST', `/v1/save/${p.mode}/smoke-save`, { headers: { ...p.auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { save } });
    expect(put.status).toBe(200);
  }

  /**
   * Offer `offer` of tier `tier` taken as the game takes it (Game.ts startTerror: cowLevel.ts takeOffer on the run's seed,
   * an Uber Tristram where she carries the organs), its act's header naming it, `seconds` played to the boss's fall and
   * the win, with `record`. Its id and the game's copy of the save.
   */
  async function offerRun(s: Server, p: Player, tier: number, offer: number, record: (run: string) => unknown, seconds = 21, legacy?: { took: number }, fall?: { clears: number }) {
    const loaded = await p.client.load(p.mode);
    const sync = new OnlineSync(p.client, p.mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
    run.sum = () => 0x1234;
    run.stop(null);
    game.meta.bankSavedRun(sync.save, CLS);
    // A build before HOR-8160 (`legacy`) named the offer it turned into a set's uber, with no `rows`: what it took is the
    // row `took`, as that build's own start took it.
    const taken = game.cow.takeOffer(sync.save, CLS, legacy?.took ?? offer, game.terror.startRoll(ticket.seed));
    expect(taken).not.toBeNull();
    run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' }, online: { run: ticket.run, kind: 'terror', actSeed: 0, tier, offer, ...(!legacy && { rows: true }) } });
    // A batch every 30 s, as the game sends them.
    for (let left = seconds; left > 0; left -= 30) {
      const now = Math.min(30, left);
      for (let i = 0; i < now * 30; i++) run.turn({ move: { x: 0, y: 0 } });
      s.advance(now * 1000);
      if (left > 30) await run.send();
    }
    // The fall's clear on her save (win.ts winAtFall, `fall`): the tier `clears` cleared, her offers rolled anew.
    if (fall) game.terror.tierCleared(sync.save, CLS, fall.clears);
    run.event('boss', { act: 1, last: true, tier });
    await run.finish('won', record(ticket.run));
    return { id: ticket.run as string, taken, save: sync.save };
  }

  const rowOf = (s: Server, id: string) => s.db.prepare('SELECT id, tier, time, hidden FROM board_runs WHERE id = ?').get(id);
  const objectDb = (s: Server, p: Player) => s.accounts.objects.get(`${p.id}:${p.mode}`)!.storage.db;

  it("a player's case: Uber Tristram taken from tier 150's offer writes no row, whatever its record says; a tier 150 clear still places", async () => {
    const s = server();
    const p = await player(s, 'Desk');
    await readyTier(s, p, 150, { pandemonium: ORGANS });
    // The record claims Act I, as a forged one would: the server tells the run from its start save and the offer taken.
    const uber = await offerRun(s, p, 150, FINALE_ROW, (run) => ({ ...testRecord(CLS, 150, run), act: 1 }));
    expect(uber.taken).toMatchObject({ finale: true });
    // The run ended won, and kept all it gave: the organs spent, as the game spent them.
    expect(objectDb(s, p).prepare('SELECT reason, ranked FROM runs WHERE id = ?').get(uber.id)).toEqual({ reason: 'won', ranked: 1 });
    expect((await p.client.load(p.mode)).body.save.pandemonium).toBeUndefined();
    // No record, no row: not on the board, not on its player's You tab, not in the tier list.
    expect(objectDb(s, p).prepare('SELECT run FROM run_records WHERE run = ?').get(uber.id)).toBeUndefined();
    expect(rowOf(s, uber.id)).toBeUndefined();
    expect((await s.lb(`/players/${p.player}`, p.auth)).body.runs).toEqual([]);
    await s.deliver();
    expect((await s.lb('/tiers')).body).toEqual({ highest: 0, tiers: [] });
    // Her tier 150 clear, an Act I offer without the organs, places as ever.
    await readyTier(s, p, 150);
    const plain = await offerRun(s, p, 150, 0, (run) => testRecord(CLS, 150, run), 213);
    expect(plain.taken).not.toHaveProperty('finale');
    expect(rowOf(s, plain.id)).toEqual({ id: plain.id, tier: 150, time: 213, hidden: 0 });
    await s.deliver();
    expect(ids((await s.lb('/boards/tier-150')).body.rows)).toEqual([plain.id]);
  });

  // HOR-8460: live's refusals, "a run can't change pandemonium". The take reached the server only in the batch of the
  // Prime Evils' fall, whose clear had rolled the offers anew: the organs spent with no Uber Tristram's offer left.
  it('Uber Tristram whose take comes in the batch of its fall, its offer already rolled away: accepted, the organs spent', async () => {
    const s = server();
    const p = await player(s, 'Hearts');
    await readyTier(s, p, 216, { pandemonium: ORGANS });
    const uber = await offerRun(s, p, 216, FINALE_ROW, (run) => testRecord(CLS, 216, run), 21, undefined, { clears: 100 });
    expect(uber.taken).toMatchObject({ finale: true });
    expect((uber.save.terror as Record<string, { offers: { finale?: true }[]; open: number }>)[CLS]).toMatchObject({ open: 216 });
    expect((uber.save.terror as Record<string, { offers: { finale?: true }[] }>)[CLS].offers.some((o) => o.finale)).toBe(false);
    expect(objectDb(s, p).prepare('SELECT reason, why FROM runs WHERE id = ?').get(uber.id)).toEqual({ reason: 'won', why: null });
    expect((await p.client.load(p.mode)).body.save.pandemonium).toBeUndefined();
    // The same spend in an Act I offer's run, no Uber Tristram taken: refused, as ever.
    await readyTier(s, p, 216, { pandemonium: ORGANS });
    const loaded = await p.client.load(p.mode);
    const sync = new OnlineSync(p.client, p.mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier: 216, data: 'abc123' });
    const ended = vi.fn();
    const run = new OnlineRun(ticket, p.client, sync, { ended, trouble: vi.fn() }, () => s.now);
    run.sum = () => 0x1234;
    run.stop(null);
    game.meta.bankSavedRun(sync.save, CLS);
    game.cow.takeOffer(sync.save, CLS, 0, game.terror.startRoll(ticket.seed));
    run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' }, online: { run: ticket.run, kind: 'terror', actSeed: 0, tier: 216, offer: 0, rows: true } });
    for (let i = 0; i < 21 * 30; i++) run.turn({ move: { x: 0, y: 0 } });
    s.advance(21_000);
    game.terror.tierCleared(sync.save, CLS, 216);
    delete sync.save.pandemonium;
    run.event('boss', { act: 1, last: true, tier: 216 });
    await run.finish('won', testRecord(CLS, 216, ticket.run));
    expect(objectDb(s, p).prepare('SELECT reason, why FROM runs WHERE id = ?').get(ticket.run)).toEqual({ reason: 'refused', why: "a run can't change pandemonium" });
  });

  // HOR-8160: a key set's Pandemonium level is a row of its own beside the three offers (cowLevel.ts UBER_ROW).
  it("a key set's row: the Uber level taken spends the keys and places nowhere; Act I's offer beside it places, the keys kept", async () => {
    const s = server();
    const p = await player(s, 'Akara');
    await readyTier(s, p, 30, { pandemonium: KEYS });
    // Act I's offer, the first, with the set held: an act, never the level; the keys stay.
    const plain = await offerRun(s, p, 30, 0, (run) => testRecord(CLS, 30, run), 213);
    expect(plain.taken).toMatchObject({ act: 0 });
    expect(plain.taken).not.toHaveProperty('uber');
    expect(objectDb(s, p).prepare('SELECT reason FROM runs WHERE id = ?').get(plain.id)).toEqual({ reason: 'won' });
    expect((await p.client.load(p.mode)).body.save.pandemonium).toEqual(KEYS);
    expect(rowOf(s, plain.id)).toEqual({ id: plain.id, tier: 30, time: 213, hidden: 0 });
    // The level's row: accepted, the keys spent as the game spent them, and on no board.
    await readyTier(s, p, 30, { pandemonium: KEYS });
    const uber = await offerRun(s, p, 30, UBER_ROW, (run) => ({ ...testRecord(CLS, 30, run), act: 1 }));
    expect(uber.taken).toMatchObject({ uber: expect.any(String), keys: [KEYS.pk1[0], KEYS.pk2[0], KEYS.pk3[0]] });
    expect(objectDb(s, p).prepare('SELECT reason, ranked FROM runs WHERE id = ?').get(uber.id)).toEqual({ reason: 'won', ranked: 1 });
    expect((await p.client.load(p.mode)).body.save.pandemonium).toBeUndefined();
    expect(rowOf(s, uber.id)).toBeUndefined();
  });

  it('a run started on the build before, which turned the first offer into the Uber level, is still read as one', async () => {
    const s = server();
    const p = await player(s, 'Warriv');
    await readyTier(s, p, 30, { pandemonium: KEYS });
    // That build took offer 0 as the level and named offer 0, with no `rows`.
    const uber = await offerRun(s, p, 30, 0, (run) => ({ ...testRecord(CLS, 30, run), act: 1 }), 21, { took: UBER_ROW });
    expect(uber.taken).toMatchObject({ uber: expect.any(String) });
    expect(objectDb(s, p).prepare('SELECT reason, ranked FROM runs WHERE id = ?').get(uber.id)).toEqual({ reason: 'won', ranked: 1 });
    expect(rowOf(s, uber.id)).toBeUndefined();
  });

  it("an honest record naming an uber keeps none either, and an uber's row kept before is taken off as the rows are written again", async () => {
    const s = server();
    const p = await player(s, 'Gheed');
    await readyTier(s, p, 40);
    const finale = await offerRun(s, p, 40, 1, (run) => ({ ...testRecord(CLS, 40, run), act: 'finale' }));
    expect(rowOf(s, finale.id)).toBeUndefined();
    // A Furnace of Pain clear kept before HOR-7815: its row on the board, its record in the object.
    const old = await offerRun(s, p, 40, 2, (run) => testRecord(CLS, 40, run), 90);
    await s.deliver();
    expect(ids((await s.lb('/boards/tier-40')).body.rows)).toEqual([old.id]);
    const db = objectDb(s, p);
    const kept = JSON.parse((db.prepare('SELECT record FROM run_records WHERE run = ?').get(old.id) as { record: string }).record);
    db.prepare('UPDATE run_records SET record = ? WHERE run = ?').run(JSON.stringify({ ...kept, act: 'furnace' }), old.id);
    expect((await s.mod('/republish', { account: p.id, reason: 'repair' })).status).toBe(200);
    expect(rowOf(s, old.id)).toBeUndefined();
    expect((await s.lb('/boards/tier-40')).body.rows).toEqual([]);
    expect((await s.lb('/tiers')).body).toEqual({ highest: 0, tiers: [] });
  });
});

// HOR-8515, live 23 Nov: the tier picker's query read every run of the mode (771,058 rows, 1.3 s of D1), 222 times an
// hour, and the players' calls queued behind it till D1 refused 1-3% of them. It's kept in D1 for every isolate now,
// computed by one request about once a minute, the viewer's own runs merged in as they stand.
describe('the tier picker, kept in D1 for every isolate (HOR-8515)', () => {
  /** A board written straight into D1: accounts and their rows, each with a session to read it as. */
  async function board(s: ReturnType<typeof testServer>) {
    const accounts = ['aAnyone', 'aRefused', 'aHidden', 'aBanned', 'aFirst', 'aPlain'];
    s.db.prepare("UPDATE accounts SET state = 'active'").run();
    for (const id of accounts) s.db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, 0, ?)').run(id, id.slice(1), id === 'aHidden' ? 'hidden' : id === 'aBanned' ? 'banned' : 'active');
    let n = 0;
    const row = (account: string, tier: number, time: number, proof: string, hidden = 0, mode = 'softcore') =>
      s.db
        .prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, ?, ?, 'sorceress', ?, 0, ?, ?, ?, ?, '{}', '{}')")
        .run(`r${String(++n).padStart(16, '0')}`, account, account, mode, tier, 10 + (n % 7), time, 1_000 + n, proof, hidden);
    row('aAnyone', 1, 300, 'proven');
    row('aAnyone', 1, 250, 'unchecked');
    row('aAnyone', 2, 400, 'proven');
    row('aAnyone', 3, 100, 'checking');
    row('aPlain', 1, 280, 'proven');
    row('aPlain', 2, 390, 'unchecked');
    // Refused (hidden, as a refused replay leaves it) and faster than anyone's: ranked for its own player alone.
    row('aRefused', 1, 200, 'refused', 1);
    row('aRefused', 2, 380, 'proven');
    row('aRefused', 5, 500, 'refused', 1);
    // A hidden account's: shown to her alone, the first on tier 2 for her, a tier of her own.
    row('aHidden', 2, 350, 'proven');
    row('aHidden', 7, 600, 'unchecked');
    row('aBanned', 1, 150, 'proven');
    // The first on her tier for everyone, and a hidden run of hers on another.
    row('aFirst', 4, 120, 'proven');
    row('aFirst', 2, 100, 'proven', 1);
    row('aFirst', 1, 260, 'proven', 0, 'hardcore');
    const auth = Object.fromEntries(await Promise.all(accounts.map(async (id) => [id, { authorization: `Bearer ${await s1Token(s, id)}` }])));
    return { accounts, auth };
  }

  it("answers each viewer what the whole query gives her: anyone, a refused run's, a hidden account's, a banned one's, a tier's first", async () => {
    const s = testServer();
    const { accounts, auth } = await board(s);
    const read = async (mode: string, headers: Record<string, string> = {}) => (await s.call('GET', `/v1/lb/tiers${mode === 'hardcore' ? '?mode=hc' : ''}`, { headers: { 'x-d2s-build': '', ...headers } })).json();
    for (const mode of ['softcore', 'hardcore'] as const) {
      expect(await read(mode)).toEqual(await tiersOf(s.env, '', mode));
      for (const id of accounts) expect(await read(mode, auth[id])).toEqual(await tiersOf(s.env, id, mode));
    }
    // What each sees, spelled out for the shadow-hidden: her refused run first on tier 1, her own tier 5 with it.
    const refused = (await read('softcore', auth.aRefused)) as { tiers: { tier: number; runs: number; players: number; best: { name: string } }[] };
    expect(refused.tiers.find((t) => t.tier === 1)).toMatchObject({ runs: 4, players: 3, best: { name: 'Refused' } });
    expect(refused.tiers.find((t) => t.tier === 5)).toMatchObject({ runs: 1, players: 1, best: { name: 'Refused' } });
    expect(((await read('softcore', auth.aHidden)) as { highest: number }).highest).toBe(7);
    expect(((await read('softcore')) as { highest: number }).highest).toBe(4);
  });

  it('computed once a minute for everyone; a new run shows a minute late to others, at once to its own player', async () => {
    const s = testServer();
    const { auth } = await board(s);
    const db = s.env.DB as unknown as { prepare(sql: string): unknown };
    const prepare = db.prepare.bind(db);
    let computed = 0;
    db.prepare = (sql: string) => {
      // A request's claim on computing it (0046: then computed a slice at a time).
      if (sql.startsWith('UPDATE tier_summary SET claimed')) computed++;
      return prepare(sql);
    };
    const read = async (headers: Record<string, string> = {}) => (await s.call('GET', '/v1/lb/tiers', { headers: { 'x-d2s-build': '', ...headers } })).json() as Promise<{ highest: number; tiers: { tier: number; runs: number }[] }>;
    const before = await read();
    for (let i = 0; i < 5; i++) await read(auth.aPlain);
    expect(computed).toBe(1);
    // Another isolate's request finds the kept row fresh: no second computation.
    expect(s.db.prepare("SELECT computed FROM tier_summary WHERE mode = 'softcore'").get()).toEqual({ computed: s.now });
    s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES ('rExampleRun000104', 'aPlain', 'aPlain', 'softcore', 9, 'sorceress', 5, 0, 90, 5000, 'proven', 0, '{}', '{}')").run();
    s.advance(TIERS_FRESH_MS - 1);
    expect(await read()).toEqual(before);
    expect((await read(auth.aPlain)).highest).toBe(9);
    expect(computed).toBe(1);
    s.advance(1);
    expect((await read()).highest).toBe(9);
    expect(computed).toBe(2);
    expect(await read()).toEqual(await tiersOf(s.env, '', 'softcore'));
  });

  it('two requests finding it a minute old at once: one computes it, the other answers with the row it read', async () => {
    const s = testServer();
    await board(s);
    const read = async () => (await s.call('GET', '/v1/lb/tiers', { headers: { 'x-d2s-build': '' } })).json();
    const db = s.env.DB as unknown as { prepare(sql: string): { bind(...args: unknown[]): { all(): Promise<{ results: unknown[] }> } } };
    const prepare = db.prepare.bind(db);
    let tried = 0;
    let wrote = 0;
    let racing = false;
    let second: Promise<unknown> | null = null;
    db.prepare = (sql: string) => {
      const statement = prepare(sql);
      if (!sql.startsWith('UPDATE tier_summary SET claimed')) return statement;
      return {
        bind: (...args: unknown[]) => ({
          all: async () => {
            tried++;
            // The first request's claim queued behind a second request that found the row as old, run whole meanwhile.
            if (racing && !second) await (second = read());
            const answer = await statement.bind(...args).all();
            if (answer.results.length) wrote++;
            return answer;
          },
        }),
      };
    };
    const before = await read();
    s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES ('rExampleRun000104', 'aPlain', 'aPlain', 'softcore', 9, 'sorceress', 5, 0, 90, 5000, 'proven', 0, '{}', '{}')").run();
    s.advance(TIERS_FRESH_MS);
    racing = true;
    const first = await read();
    // Both claimed; the second's computed it, and the first's WHERE found it fresh, so it computed nothing.
    expect({ tried, wrote }).toEqual({ tried: 3, wrote: 2 });
    expect(await second).toEqual(await tiersOf(s.env, '', 'softcore'));
    expect(first).toEqual(before);
  });

  it('a computing that failed holds the others off TIERS_CLAIM_MS, the kept picker shown meanwhile, then the next request computes it', async () => {
    const s = testServer();
    await board(s);
    const read = async () => (await s.call('GET', '/v1/lb/tiers', { headers: { 'x-d2s-build': '' } })).json();
    const db = s.env.DB as unknown as { prepare(sql: string): unknown };
    const prepare = db.prepare.bind(db);
    let slices = 0;
    let failing = false;
    db.prepare = (sql: string) => {
      if (sql.includes('GROUP BY b.tier')) {
        slices++;
        // D1 refusing a slice midway (0046: the picker computed a slice at a time).
        if (failing) throw new Error('D1_ERROR: overloaded');
      }
      return prepare(sql);
    };
    const before = await read();
    s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES ('rExampleRun000104', 'aPlain', 'aPlain', 'softcore', 9, 'sorceress', 5, 0, 90, 5000, 'proven', 0, '{}', '{}')").run();
    s.advance(TIERS_FRESH_MS);
    failing = true;
    expect(await read()).toEqual(before);
    const tried = slices;
    failing = false;
    // Claimed, and none computed it: the kept picker shown, and no request computes it till the claim is TIERS_CLAIM_MS old.
    s.advance(TIERS_CLAIM_MS - 1);
    expect(await read()).toEqual(before);
    expect(slices).toBe(tried);
    s.advance(1);
    expect(((await read()) as { highest: number }).highest).toBe(9);
    expect(slices).toBeGreaterThan(tried);
  });

  it("keeps a tier's best in the picker's order: ranked first, then the time to its tick, the lower level, the earlier end", async () => {
    const s = testServer();
    for (const id of ['aOne', 'aTwo', 'aThree', 'aFour']) s.db.prepare("INSERT INTO accounts (id, name, created, state) VALUES (?, ?, 0, 'active')").run(id, id.slice(1));
    let n = 0;
    const row = (account: string, tier: number, time: number, level: number, ended: number, proof = 'proven') =>
      s.db
        .prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, 'softcore', ?, 'sorceress', ?, 0, ?, ?, ?, 0, '{}', '{}')")
        .run(`r${String(++n).padStart(16, '0')}`, account, account, tier, level, time, ended, proof);
    // An unchecked run faster than the ranked one: the ranked one first.
    row('aOne', 1, 100, 10, 1_000, 'unchecked');
    row('aTwo', 1, 200, 10, 2_000);
    // A tick apart (1/25 s), the faster first.
    row('aOne', 2, 300 + 2 / 25, 10, 1_000);
    row('aTwo', 2, 300 + 1 / 25, 10, 2_000);
    // The same time: the lower level first.
    row('aOne', 3, 123.456, 12, 1_000);
    row('aTwo', 3, 123.456, 11, 2_000);
    // The same time and level: the earlier end first, a millisecond apart.
    row('aThree', 4, 50, 20, 1_763_000_000_002);
    row('aFour', 4, 50, 20, 1_763_000_000_001);
    // None ranked: the fastest of the rest.
    row('aOne', 5, 80.5, 30, 1_000, 'unchecked');
    row('aTwo', 5, 80.25, 30, 2_000, 'unchecked');
    const answer = (await (await s.call('GET', '/v1/lb/tiers', { headers: { 'x-d2s-build': '' } })).json()) as { tiers: { best: { name: string } }[] };
    expect(answer).toEqual(await tiersOf(s.env, '', 'softcore'));
    expect(answer.tiers.map((t) => t.best.name)).toEqual(['Two', 'Two', 'Two', 'Four', 'Two']);
  });

  it("computes it from the board's tier index alone, which no account's query by mode can use", async () => {
    const s = testServer();
    await board(s);
    const db = s.env.DB as unknown as { prepare(sql: string): unknown };
    const prepare = db.prepare.bind(db);
    const slices: { sql: string; args: unknown[] }[] = [];
    db.prepare = (sql: string) => {
      const statement = prepare(sql) as { bind: (...args: unknown[]) => unknown };
      if (!sql.includes('GROUP BY b.tier')) return statement;
      const bind = statement.bind.bind(statement);
      statement.bind = (...args: unknown[]) => (slices.push({ sql, args }), bind(...args));
      return statement;
    };
    await s.call('GET', '/v1/lb/tiers', { headers: { 'x-d2s-build': '' } });
    const plan = (sql: string, ...args: unknown[]) => (s.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(args as never[])) as { detail: string }[]).map((r) => r.detail);
    // Every read of the board's runs is the index's (no row, whose record makes it wide), by its mode and a slice of its
    // tiers (0046).
    expect(slices.length).toBeGreaterThan(0);
    for (const slice of slices) {
      expect(plan(slice.sql, ...slice.args).filter((d) => /^(SCAN|SEARCH) b\b/.test(d))).toEqual(['SEARCH b USING COVERING INDEX board_runs_tiers (mode=? AND tier>? AND tier<?)']);
    }
    // Partial, as the refresh's WHERE is: an account's runs of a mode, all of whose columns it holds, never read through it.
    expect(plan('SELECT tier, MIN(time) FROM board_runs WHERE account = ?1 AND mode = ?2 GROUP BY tier', 'aPlain', 'softcore').join(' ')).not.toContain('board_runs_tiers');
  });
});

// HOR-8311 (Discord #suggestion, 26 Nov): a class picked in the camp's book opens on its own highest tier, so the picker
// names each tier's classes, computed in the same pass over the tier index, once a minute, as the rest of it.
describe("the tier picker names each tier's classes (HOR-8311)", () => {
  async function board(s: ReturnType<typeof testServer>) {
    for (const [id, state] of [['aBarb', 'active'], ['aNecro', 'active'], ['aHid', 'hidden']]) s.db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, 0, ?)').run(id, id.slice(1), state);
    let n = 0;
    const row = (account: string, tier: number, cls: string, proof = 'proven', hidden = 0) =>
      s.db
        .prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record) VALUES (?, ?, ?, 'softcore', ?, ?, 20, 0, ?, ?, ?, ?, '{}', '{}')")
        .run(`r${String(++n).padStart(16, '0')}`, account, account, tier, cls, 300 + n, 1_000 + n, proof, hidden);
    row('aBarb', 400, 'barbarian');
    row('aBarb', 175, 'barbarian');
    row('aNecro', 175, 'necromancer', 'unchecked');
    row('aNecro', 150, 'necromancer');
    // Being checked: no tier counts it, nor its class.
    row('aNecro', 300, 'necromancer', 'checking');
    // Refused, so hidden: its class on the tier for its own player alone. A hidden account's: the same.
    row('aNecro', 400, 'necromancer', 'refused', 1);
    row('aHid', 400, 'amazon');
    const auth = Object.fromEntries(await Promise.all(['aNecro', 'aHid', 'aBarb'].map(async (id) => [id, { authorization: `Bearer ${await s1Token(s, id)}` }])));
    return auth;
  }
  const read = async (s: ReturnType<typeof testServer>, headers: Record<string, string> = {}) =>
    (await (await s.call('GET', '/v1/lb/tiers', { headers: { 'x-d2s-build': '', ...headers } })).json()) as { tiers: { tier: number; classes?: string[] }[] };
  const classes = (answer: { tiers: { tier: number; classes?: string[] }[] }) => Object.fromEntries(answer.tiers.map((t) => [t.tier, t.classes]));

  it('each tier its classes in the game\'s order, a refused or hidden run\'s for its own player alone, as the whole query has them', async () => {
    const s = testServer();
    const auth = await board(s);
    expect(classes(await read(s))).toEqual({ 150: ['necromancer'], 175: ['barbarian', 'necromancer'], 400: ['barbarian'] });
    expect(classes(await read(s, auth.aNecro))).toEqual({ 150: ['necromancer'], 175: ['barbarian', 'necromancer'], 400: ['barbarian', 'necromancer'] });
    expect(classes(await read(s, auth.aHid))).toEqual({ 150: ['necromancer'], 175: ['barbarian', 'necromancer'], 400: ['amazon', 'barbarian'] });
    for (const id of ['', 'aNecro', 'aHid', 'aBarb']) expect(await read(s, id ? auth[id] : {})).toEqual(await tiersOf(s.env, id, 'softcore'));
  });

  it("a picker kept before it, with no classes: none answered, the viewer's own not passed off as the tier's", async () => {
    const s = testServer();
    const auth = await board(s);
    await read(s);
    const kept = JSON.parse((s.db.prepare("SELECT tiers FROM tier_summary WHERE mode = 'softcore'").get() as { tiers: string }).tiers) as Record<string, unknown>[];
    s.db.prepare("UPDATE tier_summary SET tiers = ? WHERE mode = 'softcore'").run(JSON.stringify(kept.map(({ classes: _, ...t }) => t)));
    expect(classes(await read(s))).toEqual({ 150: undefined, 175: undefined, 400: undefined });
    expect(classes(await read(s, auth.aNecro))[400]).toBeUndefined();
  });
});

// HOR-8468, live 23 Nov: the hourly sweep's look for unchecked clears that would place walked, for each of 19,700 of them,
// its board's runs faster than it, about 6 million rows, and at :18 every hour D1 refused the players' calls for 15
// seconds. Each player's own best on a board is read once now, the same clears found.
describe("the hourly sweep's unchecked clears that would place, read in one pass (HOR-8468)", () => {
  /** What the sweep answered before: a look along the board for each clear, for her own run at least as fast. */
  const LOOK_ALONG = `WITH best AS (
       SELECT b.mode, b.tier, b.class, b.account, MIN(b.time) AS time FROM board_runs b JOIN accounts a ON a.id = b.account
       WHERE b.proof = 'proven' AND b.hidden = 0 AND a.state = 'active' GROUP BY b.mode, b.tier, b.class, b.account
     ), cut AS (
       SELECT mode, tier, class, time FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY mode, tier, class ORDER BY time) AS n FROM best) WHERE n = ?1
     )
     SELECT u.id FROM board_runs u JOIN accounts a ON a.id = u.account
     LEFT JOIN cut c ON c.mode = u.mode AND c.tier = u.tier AND c.class = u.class
     WHERE u.proof = 'unchecked' AND u.logs_gone = 0 AND a.state != 'banned' AND (c.time IS NULL OR u.time <= c.time)
       AND NOT EXISTS (SELECT 1 FROM board_runs b WHERE b.account = u.account AND b.mode = u.mode AND b.tier = u.tier AND b.class = u.class AND b.time <= u.time AND (b.proof IN ('proven', 'refused') OR b.proof = 'checking'))
     ORDER BY u.time LIMIT ?2`;

  /** Boards of every size, 300 players (some hidden or banned), runs of every proof, some ties with her own. */
  function boards(runs: number) {
    const { d1, db } = fakeD1();
    let seed = 8468;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
    const players = Array.from({ length: 300 }, (_, i) => `a${i}`);
    for (const [i, id] of players.entries()) db.prepare('INSERT INTO accounts (id, created, state) VALUES (?, 0, ?)').run(id, i % 17 === 0 ? 'hidden' : i % 23 === 0 ? 'banned' : 'active');
    const insert = db.prepare(
      "INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record, logs_gone) VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, 0, ?, ?, '{}', '{}', ?)",
    );
    // A small board, and one past BOARD_MOST players with a cut; a player's runs often on the same board.
    const where = [['softcore', 1, 'amazon'], ['softcore', 2, 'sorceress'], ['hardcore', 1, 'amazon'], ['softcore', 1, 'necromancer']] as const;
    for (let i = 0; i < runs; i++) {
      const [mode, tier, cls] = i % 3 === 0 ? where[0] : pick(where);
      const account = players[Math.floor(random() * random() * players.length)];
      // Whole seconds, so her own run is sometimes exactly as fast (`<=`).
      const time = 60 + Math.floor(random() * 600);
      insert.run(`r${i}`, account, account, mode, tier, cls, time, pick(['proven', 'proven', 'checking', 'refused', 'unchecked', 'unchecked']), random() < 0.1 ? 1 : 0, random() < 0.1 ? 1 : 0);
    }
    return { env: { DB: d1 } as unknown as Parameters<typeof placingUnchecked>[0], db, d1 };
  }

  it('finds the same clears as the look along each board did', async () => {
    const { env, db } = boards(4000);
    const before = (most: number) => (db.prepare(LOOK_ALONG).all(BOARD_MOST, most) as { id: string }[]).map((r) => r.id);
    const all = (await placingUnchecked(env, 100_000)).map((r) => r.id);
    expect(all.length).toBeGreaterThan(50);
    expect(new Set(all)).toEqual(new Set(before(100_000)));
    // The sweep's 500, fastest first: the same set (a tie on time may come in either order).
    expect(new Set((await placingUnchecked(env, 500)).map((r) => r.id))).toEqual(new Set(before(500)));
  });

  it('reads each table in one pass: no look along a board for each clear', async () => {
    const { env, db, d1 } = boards(400);
    const seen = statements(d1);
    await placingUnchecked(env, 500);
    // Terror's look, the last statement on its boards (The Siege's, on siege_runs, comes after it: HOR-8155).
    const { sql, args } = seen.filter((s) => !s.sql.includes('siege_runs')).at(-1)!;
    const plan = planOf(db, sql, args);
    expect(plan.some((step) => /CORRELATED/.test(step))).toBe(false);
    // The rows the old look walked, per clear, by the board's own index.
    expect(plan.some((step) => /board_runs_board/.test(step))).toBe(false);
    expect(new Set(db.prepare(`EXPLAIN QUERY PLAN ${LOOK_ALONG}`).all(BOARD_MOST, 500).map((r) => String(r.detail).split(' ')[0]))).toContain('CORRELATED');
  });

  // 23 Nov, live: the look read every row of the boards in one statement, about 2 s of D1 after the headline look's 6.
  it('reads a slice of whole boards a statement, the same clears found, and pauses between slices', async () => {
    const { env, db, d1 } = boards(4000);
    const before = (most: number) => (db.prepare(LOOK_ALONG).all(BOARD_MOST, most) as { id: string }[]).map((r) => r.id);
    const seen = statements(d1);
    let pauses = 0;
    const pause = async () => void pauses++;
    expect(new Set((await placingUnchecked(env, 100_000, { size: 300, pause })).map((r) => r.id))).toEqual(new Set(before(100_000)));
    // A slice a board here (each holds more than 300 rows), each its boards' rows alone, read by the boards' indexes.
    const slices = seen.filter((s) => s.sql.includes('own AS MATERIALIZED'));
    expect(slices.length).toBeGreaterThanOrEqual(4);
    expect(pauses).toBe(slices.length - 1);
    for (const { sql, args } of seen.filter((s) => !s.sql.includes('siege_runs'))) expect(wholeBoard(planOf(db, sql, args)), sql).toEqual([]);
    for (const most of [500, 20]) expect(new Set((await placingUnchecked(env, most, { size: 300 })).map((r) => r.id))).toEqual(new Set(before(most)));
  });
});

// HOR-8778, live 29 Nov on our own box (D1 in shard 0's process): each slice of the unchecked look and each statement of
// the headline's cut walk read the rows of board_runs themselves, ~10 KB each, 0.3 s a statement, and every save, run
// end and login on shard 0 waited behind them, 2.5 minutes each hour. They read the sweep's index alone now.
describe("the hourly sweep's looks read the boards from their own index (HOR-8778)", () => {
  function boards() {
    const { d1, db } = fakeD1();
    db.prepare("INSERT INTO accounts (id, created, state) VALUES ('a1', 0, 'active'), ('a2', 0, 'active')").run();
    const insert = db.prepare(
      "INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record, logs_gone) VALUES (?, ?, ?, 'softcore', ?, 'amazon', 1, 0, ?, 0, ?, 0, ?, '{}', 0)",
    );
    for (let i = 0; i < 40; i++) insert.run(`r${i}`, i % 2 ? 'a1' : 'a2', i % 2 ? 'a1' : 'a2', 1 + (i % 3), 60 + i, i % 4 ? 'proven' : 'unchecked', '{"accepted":true}');
    return { env: { DB: d1 } as unknown as Parameters<typeof placingUnchecked>[0], db, d1 };
  }

  it("reads each board's rows from the sweep's index, never the table's rows", async () => {
    const { env, db, d1 } = boards();
    const seen = statements(d1);
    await headlineAccepted(env, 500, { size: 10 });
    await placingUnchecked(env, 500, { size: 10 });
    const looks = seen.filter((s) => /MAX\(b\.tier\) AS tier|own AS MATERIALIZED/.test(s.sql));
    expect(looks.length).toBeGreaterThan(2);
    for (const { sql, args } of looks) {
      // The steps on board_runs (`o` is also the unchecked look's own best, a table it builds: AUTOMATIC).
      const plan = planOf(db, sql, args).filter((step) => /\b(SCAN|SEARCH) (b|o|u)\b/.test(step) && !/AUTOMATIC/.test(step));
      expect(plan.length, sql).toBeGreaterThan(0);
      // `u` reads its row's id from the table for the clears it answers alone.
      for (const step of plan) expect(step, sql).toMatch(/^SEARCH (b|o) USING COVERING INDEX board_runs_sweep|^SEARCH u USING INDEX board_runs_sweep/);
    }
    // A headline slice's look for her own faster runs and its boards' reach (the top 25's last player): the sweep's index alone.
    const slice = seen.find((s) => s.sql.includes('board_runs_accepted'))!;
    expect(slice.args[5]).toBe(HEADLINE_PLACES);
    const steps = planOf(db, slice.sql, slice.args);
    expect(steps.filter((step) => /SEARCH o\b/.test(step))).toEqual([expect.stringMatching(/COVERING INDEX board_runs_sweep/)]);
    expect(steps.filter((step) => /(SCAN|SEARCH) b\b/.test(step))).toEqual([expect.stringMatching(/^SEARCH b USING COVERING INDEX board_runs_sweep \(mode=\? AND tier=\? AND class=\?\)/)]);
  });
});

/** Every statement prepared on `d1` from now on, with what it was bound to. */
function statements(d1: D1Database) {
  const seen: { sql: string; args: unknown[] }[] = [];
  const prepare = d1.prepare.bind(d1);
  (d1 as { prepare: (text: string) => D1PreparedStatement }).prepare = (text: string) => {
    const statement = prepare(text);
    const bind = statement.bind.bind(statement);
    statement.bind = (...args: unknown[]) => (seen.push({ sql: text, args }), bind(...args));
    return statement;
  };
  return seen;
}

const planOf = (db: ReturnType<typeof fakeD1>['db'], sql: string, args: unknown[]) =>
  (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(args as never[])) as { detail: string }[]).map((r) => r.detail);

/** The steps of a plan that read the boards whole: board_runs scanned, or every row of one proof by its index. */
const wholeBoard = (plan: string[]) => plan.filter((step) => /\bSCAN (b|u|o|board_runs)\b/.test(step) || /board_runs_proof \(proof=\?\)/.test(step));

// HOR-8468, live 23 Nov 08:17 UTC: the hourly sweep's look for rows on their boards before their replay that are headline
// places now (HOR-8399) read every row of the boards for each board's fastest and each class's 10th deepest hero, 6 s of
// D1 in one statement, and D1 refused the players' calls for a minute. Those rows are read from their own index now, a
// slice a statement, each class's cut walked down from its deepest tier, the same rows found.
describe("the hourly sweep's headline look, from the rows on their boards before their replay (HOR-8468)", () => {
  /**
   * What the look answered before, every row of the boards read (its ties on time in their ids' order), at a reach of ?2
   * (`headline-places`): its board's ?2-th fastest player's best time, its class's ?2-th deepest hero's deepest tier. At 1
   * on the board and 10 deep, the rule of 21 Nov.
   */
  const READ_WHOLE = `WITH v AS (
       SELECT b.mode, b.tier, b.class, b.account, b.time FROM board_runs b JOIN accounts c ON c.id = b.account WHERE b.hidden = 0 AND c.state = 'active' AND b.proof IN ('proven', 'checking')
     ), deep AS (
       SELECT mode, class, account, MAX(tier) AS tier FROM v GROUP BY mode, class, account
     ), cut AS (
       SELECT mode, class, tier FROM (SELECT mode, class, tier, ROW_NUMBER() OVER (PARTITION BY mode, class ORDER BY tier DESC) AS n FROM deep) WHERE n = ?2
     ), fastest AS (
       SELECT mode, tier, class, time FROM (
         SELECT mode, tier, class, time, ROW_NUMBER() OVER (PARTITION BY mode, tier, class ORDER BY time) AS n
         FROM (SELECT mode, tier, class, account, MIN(time) AS time FROM v GROUP BY mode, tier, class, account)
       ) WHERE n = ?2
     )
     SELECT u.id, u.account, a.created, u.mode FROM board_runs u JOIN accounts a ON a.id = u.account
     LEFT JOIN fastest f ON f.mode = u.mode AND f.tier = u.tier AND f.class = u.class
     LEFT JOIN cut k ON k.mode = u.mode AND k.class = u.class
     WHERE u.proof = 'proven' AND json_extract(u.row, '$.accepted') = 1 AND u.hidden = 0 AND a.state = 'active'
       AND (f.time IS NULL OR u.time <= f.time OR k.tier IS NULL OR u.tier >= k.tier)
       AND NOT EXISTS (SELECT 1 FROM board_runs o WHERE o.account = u.account AND o.mode = u.mode AND o.tier = u.tier AND o.class = u.class AND o.time < u.time AND o.proof IN ('proven', 'checking'))
     ORDER BY u.tier DESC, u.time, u.id LIMIT ?1`;

  /**
   * Boards of 30 tiers in both modes, 300 players (some hidden or banned), runs of every proof, some hidden, many on their
   * boards before their replay; a class with fewer than 10 heroes in Hardcore, so it has no cut; ties on time.
   */
  function boards(runs: number) {
    const { d1, db } = fakeD1();
    let seed = 8399;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
    const players = Array.from({ length: 300 }, (_, i) => `a${i}`);
    for (const [i, id] of players.entries()) db.prepare('INSERT INTO accounts (id, created, state) VALUES (?, ?, ?)').run(id, i, i % 17 === 0 ? 'hidden' : i % 23 === 0 ? 'banned' : 'active');
    const insert = db.prepare(
      "INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, hidden, row, record, logs_gone) VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, 0, ?, ?, ?, '{}', 0)",
    );
    for (let i = 0; i < runs; i++) {
      const mode = random() < 0.7 ? 'softcore' : 'hardcore';
      // The druid's Hardcore heroes: 6 players alone.
      const cls = random() < 0.1 ? 'druid' : pick(['amazon', 'sorceress'] as const);
      const account = cls === 'druid' && mode === 'hardcore' ? players[Math.floor(random() * 6)] : players[Math.floor(random() * random() * players.length)];
      const tier = 1 + Math.floor(random() * random() * 30);
      const time = 60 + Math.floor(random() * 300);
      const proof = pick(['proven', 'proven', 'proven', 'checking', 'refused', 'unchecked'] as const);
      const row = proof === 'proven' && random() < 0.5 ? '{"continued":true,"accepted":true}' : random() < 0.1 ? '{"accepted":false}' : '{}';
      insert.run(`r${String(i).padStart(4, '0')}`, account, account, mode, tier, cls, time, proof, random() < 0.08 ? 1 : 0, row);
    }
    return { env: { DB: d1 } as unknown as Parameters<typeof headlineAccepted>[0], db, d1 };
  }

  it('finds the same rows as the look that read every row of the boards, in its order, whatever the slice and the reach', async () => {
    const { env, db } = boards(4000);
    const before = (most: number, places: number) => (db.prepare(READ_WHOLE).all(most, places) as { id: string }[]).map((r) => r.id);
    expect(before(100_000, 1).length).toBeGreaterThan(20);
    // The owner's 29 Nov, top 25: more rows than the board's first alone, fewer than every one.
    expect(before(100_000, HEADLINE_PLACES).length).toBeGreaterThan(before(100_000, 1).length);
    expect(before(100_000, HEADLINE_PLACES).length).toBeLessThan((db.prepare("SELECT COUNT(*) AS n FROM board_runs WHERE json_extract(row, '$.accepted') = 1").get() as { n: number }).n);
    // A Hardcore druid on a board where she isn't the fastest is a headline place: her class has no 10th deepest hero.
    expect(db.prepare("SELECT COUNT(DISTINCT account) AS n FROM board_runs WHERE mode = 'hardcore' AND class = 'druid'").get()).toEqual({ n: 6 });
    for (const places of [1, 3, 10, HEADLINE_PLACES]) {
      for (const size of [3, 50, undefined]) {
        for (const most of [100_000, 500, 7]) {
          expect((await headlineAccepted(env, most, { size }, places)).map((r) => r.id), `${places} ${size} ${most}`).toEqual(before(most, places));
        }
      }
    }
    // The reach unsaid: the dial's default.
    expect((await headlineAccepted(env, 100_000)).map((r) => r.id)).toEqual(before(100_000, HEADLINE_PLACES));
    // Rows hidden and accounts banned since: the boards' reach and the classes' cuts move, and the look follows them.
    db.prepare("UPDATE board_runs SET hidden = 1 WHERE account IN ('a1', 'a2', 'a3', 'a5')").run();
    db.prepare("UPDATE accounts SET state = 'banned' WHERE id IN ('a4', 'a6')").run();
    for (const places of [1, 10, HEADLINE_PLACES]) {
      expect(await headlineAccepted(env, 100_000, { size: 50 }, places)).toEqual(db.prepare(READ_WHOLE).all(100_000, places).map((r) => ({ ...r })));
    }
  });

  it('reads no board whole: the rows on their boards before their replay by their own index, the boards by theirs', async () => {
    const { env, db, d1 } = boards(800);
    const seen = statements(d1);
    let pauses = 0;
    await headlineAccepted(env, 100_000, { size: 20, pause: async () => void pauses++ });
    const slices = seen.filter((s) => s.sql.includes('board_runs_accepted'));
    expect(slices.length).toBeGreaterThan(3);
    expect(pauses).toBe(slices.length - 1);
    for (const { sql, args } of seen) expect(wholeBoard(planOf(db, sql, args)), sql).toEqual([]);
    expect(planOf(db, slices[0].sql, slices[0].args).some((step) => /USING (COVERING )?INDEX board_runs_accepted/.test(step))).toBe(true);
    // The look before read every row of one proof, twice.
    expect(wholeBoard(planOf(db, READ_WHOLE, [500, HEADLINE_PLACES])).length).toBeGreaterThan(0);
  });
});

describe('records and verdicts packed (HOR-9281, packed.ts)', () => {
  it("a won batch whose dial D1 can't read still ends and ranks the run, its record written as JSON (the review's F1)", async () => {
    const s = server();
    const p = await player(s, 'Tyrael');
    await setDial(s.env, 'packStored', 2, s.now);
    // The dials' reads fail from its last batch on, as D1 stalled at the hourly would, till the `pack-stored` dial's read
    // for the batch has failed every try (past d1Retry's); the dials' reads after it, as the run ends, go through (they're
    // older than HOR-9281 and keep their own handling).
    const db = s.env.DB as D1Database & { prepare: D1Database['prepare'] };
    const real = db.prepare.bind(db);
    let armed = false;
    let failed = 0;
    let packFailed = false;
    db.prepare = ((q: string) => {
      if (armed && q.startsWith("SELECT key, value FROM settings WHERE key LIKE 'replays.%'")) {
        const pack = new Error().stack?.includes('packStoredOn') === true;
        if (packFailed && !pack) armed = false;
        else {
          packFailed ||= pack;
          failed++;
          throw new Error('D1 stalled');
        }
      }
      return real(q);
    }) as D1Database['prepare'];
    const run = await tierRun(s, p, 3, undefined, 120, 0, () => {
      // Its last batch, the won one, next: the dials read anew (none held) and the read failing.
      void setDial(s.env, 'packStored', 2, s.now);
      armed = true;
    });
    db.prepare = real;
    expect(packFailed && failed > 0).toBe(true);
    const object = s.accounts.objects.get(`${p.id}:softcore`)!.storage.db;
    expect(object.prepare('SELECT state, reason FROM runs WHERE id = ?').get(run)).toMatchObject({ reason: 'won' });
    // Written as JSON by its batch: the run's end then swept it (the dial at 2), the one record from before it found.
    expect(object.prepare("SELECT rows, mismatches FROM store_sweep WHERE tbl = 'run_records:at'").get()).toEqual({ rows: 1, mismatches: 0 });
    const record = (object.prepare('SELECT record FROM run_records WHERE run = ?').get(run) as { record: string }).record;
    expect(JSON.parse(readRecord(s.accounts.objects.get(`${p.id}:softcore`)!.storage.sql as unknown as SqlStorage, record))).toMatchObject({ runId: run.padEnd(16, '0').slice(0, 32) });
    await s.deliver();
    expect((await s.lb('/boards/tier-3')).body.rows.map((r: { id: string }) => r.id)).toEqual([run]);
    expect((await s.lb(`/runs/${run}`)).body).toMatchObject({ runId: run.padEnd(16, '0').slice(0, 32), name: 'Tyrael' });
  });

  it('every reader answers the same once the rows from before are packed, and a run written packed reads as one written as JSON', async () => {
    const s = server();
    const p = await player(s, 'Tyrael');
    const object = () => s.accounts.objects.get(`${p.id}:softcore`)!.storage;
    // A won run proven, its verdict holding the keys her save held (most of a verdict's bytes on live, 8 Dec).
    const held = Array.from({ length: 300 }, (_, i) => `pk1:${i.toString(36).padStart(8, 'k')}mx00du53`);
    const run = await tierRun(s, p, 3);
    replayed.set(run, { marks: held });
    await s.deliver();
    replayed.delete(run);
    // Every reader of the record and the verdict: the run's page, its board, its player's runs, the moderators' looks
    // (repair.ts, replays.ts runProof), the website's top 20 (topUse.ts).
    const read = async (id: string) => ({
      page: (await s.lb(`/runs/${id}`)).body,
      board: (await s.lb('/boards/tier-3')).body,
      board4: (await s.lb('/boards/tier-4')).body,
      mine: (await s.lb(`/players/${p.player}`, p.auth)).body,
      look: (await s.look(`/run?run=${id}`)).body,
      state: (await s.look(`/run/state?run=${id}`)).body,
      top: await computeTop(s.env, 'softcore', {}),
    });
    const stored = (id: string) => ({
      record: (object().db.prepare('SELECT record FROM run_records WHERE run = ?').get(id) as { record: string }).record,
      verdict: (object().db.prepare("SELECT verdict FROM replay_jobs WHERE run = ? AND state = 'done'").get(id) as { verdict: string }).verdict,
      page: (s.db.prepare('SELECT record FROM board_runs WHERE id = ?').get(id) as { record: string }).record,
    });
    const before = await read(run);
    expect(before.page).toMatchObject({ runId: run.padEnd(16, '0').slice(0, 32), name: 'Tyrael', hero: { class: CLS } });
    // Its verdict's marks those its run claimed (none here), the dial off as on (HOR-9297).
    expect(before.look.jobs?.[0]?.verdict?.marks).toEqual([]);
    // The dial off (its default): written as JSON, as before.
    const json = stored(run);
    for (const text of Object.values(json)) expect(text.startsWith('{')).toBe(true);

    // On: the records from before kept against bases by the sweeps (D1's by the cron's, the object's as it plays), each
    // exactly as its JSON; the verdict left as it is.
    await setDial(s.env, 'packStored', 2, s.now);
    expect((await sweepBoards(s.env, s.now))?.written).toBe(1);
    expect(sweepObjectRows(object().sql as unknown as SqlStorage)?.written).toBe(1);
    const packed = stored(run);
    const d1 = async (page: string) => unpackJson(page, (await d1Bases(s.env, [{ account: p.id, record: page }]))(p.id));
    expect(packed.verdict).toBe(json.verdict);
    expect(isPacked(packed.record) && isPacked(packed.page)).toBe(true);
    expect(readRecord(object().sql as unknown as SqlStorage, packed.record)).toBe(json.record);
    expect(await d1(packed.page)).toBe(json.page);
    expect(await read(run)).toEqual(before);
    // Its board row, written again as the run's verdict or a moderator's repair writes it, is the same row (its hash):
    // not written again.
    const sent = object().db.prepare('SELECT hash FROM board_sent WHERE run = ?').get(run);
    expect((await s.mod('/run/repair', { run, reason: 'HOR-9281 test' })).status).toBeLessThan(500);
    expect(object().db.prepare('SELECT hash FROM board_sent WHERE run = ?').get(run)).toEqual(sent);
    expect(stored(run).page).toBe(packed.page);

    // A run played with the dial on: its record and row kept against its first record's base (the object's, sent to D1
    // with the row), its verdict's marks those its run claimed (none here), and read as a run written as JSON reads.
    const second = await tierRun(s, p, 4);
    replayed.set(second, { marks: held });
    await s.deliver();
    replayed.delete(second);
    const now = stored(second);
    expect(isPacked(now.record) && isPacked(now.page)).toBe(true);
    // Its base sent to D1 with its row (beside the one D1's sweep made of the first run's row).
    expect(s.db.prepare('SELECT key FROM record_bases WHERE account = ? ORDER BY key').all(p.id)).toEqual([{ key: `.${run}` }, { key: deltaKey(now.record) }]);
    // Its verdict slimmed, kept as JSON.
    expect(now.verdict.startsWith('{')).toBe(true);
    const verdict = JSON.parse(now.verdict) as { marks?: string[]; judged?: { kind: string } };
    expect(verdict.marks).toEqual([]);
    expect(verdict.judged?.kind).toBe('proven');
    const page = (await s.lb(`/runs/${second}`)).body;
    expect(page).toEqual({ ...(JSON.parse(await d1(now.page)) as object), name: 'Tyrael' });
    expect(page).toMatchObject({ runId: second.padEnd(16, '0').slice(0, 32), name: 'Tyrael', time: 120, hero: { class: CLS, gear: [] } });
    expect((await s.lb('/boards/tier-4')).body.rows.map((r: { id: string }) => r.id)).toEqual([second]);
    // Its bytes: its verdict far shorter than one kept whole, with every key her save held (before HOR-9297).
    expect(now.verdict.length).toBeLessThan(JSON.stringify({ ...(JSON.parse(json.verdict) as object), marks: held }).length / 4);
    // Its twin as JSON: its record and its row written as the JSON they hold, and every reader answers the same.
    const formed = await read(second);
    object().db.prepare('UPDATE run_records SET record = ? WHERE run = ?').run(readRecord(object().sql as unknown as SqlStorage, now.record), second);
    s.db.prepare('UPDATE board_runs SET record = ? WHERE id = ?').run(await d1(now.page), second);
    expect(stored(second).record.startsWith('{') && stored(second).page.startsWith('{')).toBe(true);
    expect(await read(second)).toEqual(formed);
    // Its bases are never pruned while a row reads by them (nothing prunes them but the account's deletion).
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM record_bases WHERE account = ?').get(p.id)).toEqual({ n: 2 });

    // Proven, each run's verdicts' detail comes due 30 days on (verdictPrune.ts); on a board, it's kept whole then, the
    // run asked again 30 days later, and every reader answers as before.
    const due = object().db.prepare('SELECT run, due FROM prune_due ORDER BY run').all() as { run: string; due: number }[];
    expect(due.map((d) => d.run).sort()).toEqual([run, second].sort());
    await setDial(s.env, 'pruneVerdicts', PRUNE_APPLY, s.now);
    const later = Math.max(...due.map((d) => d.due));
    expect(await pruneVerdicts(object().sql as unknown as SqlStorage, s.env, 'softcore', false, later)).toMatchObject({ runs: 2, pruned: 0, kept: 2 });
    expect(stored(run).verdict).toBe(json.verdict);
    const after = await read(run);
    // (The account's counts in the looks have the second run since.)
    expect({ page: after.page, jobs: after.look.jobs }).toEqual({ page: before.page, jobs: before.look.jobs });
  });
});
