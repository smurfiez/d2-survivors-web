// The Siege's board online (HOR-8155): a run of The Siege played through the game's own run client (as siege.test.ts
// and boards.test.ts play), the best it writes kept by the account object, its row written to D1 and read back by the
// API as the camp's book reads it. Only a proven run ranks; the order is the deeper tier, the more kills, the shorter
// time; a hidden account and a hidden run are off it for all but their player; its pages; its reset, kept for good.
// The replay service is stood in for; it reports the place each run reached (`reached`: its best unless a test forges
// one). Where a test asks for no sample (REPLAY_SAMPLE none), a run is replayed only as a placing run (HOR-8155: replays.ts
// standing, at a Terror board's priority). Its board is on here (the `siege-board` dial at 1, HOR-8821) but where a test
// turns it off: the owner's 30 Nov took it away, and the dial is off by default.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReplayJob, ReplayVerdict, SiegePlace } from '../src/replayJob.ts';
import { placePriority, REASONS, SPARE_PLACE, TOP_PLACES } from '../src/replayRules.ts';
import { consume } from '../src/replayer.ts';
import { BOARD_MOST, placingUnchecked } from '../src/boards.ts';
import { hourly } from '../src/index.ts';
import { askAccount } from '../src/account.ts';
import { playerOf } from '../src/player.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  sum: () => number;
  turn(intent: unknown): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | 'load' | null): void;
  send(): Promise<void>;
  finish(end: string): Promise<void>;
}
interface Sync {
  save: Save;
}

const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};

const CLS = 'sorceress';
const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** The runs whose stood-in replay parts from their batches. */
let parts = new Set<string>();
/** The runs ended by a death: their replay dies where their batches did. */
let dies = new Set<string>();
/** The place each run's replay reached (replayJob.ts ReplayVerdict `siege`): its batches' best, or a forger's truth. */
let reached = new Map<string, SiegePlace>();
/** The gold each run's replay made (HOR-9072): one that parts made none before its part unless named here; one that agrees all. */
let replayedGold = new Map<string, number>();

function server(env: Record<string, string> = {}) {
  parts = new Set();
  dies = new Set();
  reached = new Map();
  replayedGold = new Map();
  const queue = fakeQueue();
  const s = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'all', ADMIN_KEY: ADMIN, REPLAY_SIEGE_BOARD: '1', ...env });
  const before = globalThis.fetch;
  /** The jobs the stood-in replay service played. */
  const played: string[] = [];
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    const path = new URL(u).pathname;
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: ['dev'] });
    if (init.method === 'PUT') return Response.json({ ok: true });
    const job = JSON.parse(String(init.body)) as ReplayJob;
    played.push(job.id);
    const parted = parts.has(job.run) ? { act: 1, tick: 30, why: "the world's checksum differs" } : null;
    const last = job.batches.at(-1);
    const died = dies.has(job.run) && last ? last.from + last.count : null;
    const siege = reached.get(job.run);
    const verdict: ReplayVerdict = { v: 1, id: job.id, parted, agreed: parted ? [] : job.acts.map((a) => a.n), died, items: {}, gold: replayedGold.get(job.run) ?? (parted ? 0 : 1e9), xp: parted ? 0 : 1e9, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 600, ...(siege && { siege }) };
    return Response.json(verdict);
  });
  const deliver = async () => {
    for (let i = 0; i < 20 && queue.sent.length; i++) await consume(queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
  };
  const lb = async (path: string, auth: Record<string, string> = {}) => {
    const answer = await s.call('GET', `/v1/lb${path}`, { headers: { 'x-d2s-build': '', ...auth } });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  const mod = async (path: string, body: Record<string, unknown> = {}) => {
    const answer = await s.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, body: { actor: 'test', ...body } });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  /** The object's replay jobs. */
  const jobs = (p: { id: string }) =>
    s.accounts.objects.get(`${p.id}:softcore`)!.storage.db.prepare('SELECT run, reason, priority, board, state FROM replay_jobs ORDER BY rowid').all() as { run: string; reason: string; priority: number; board: string | null; state: string }[];
  /** The `siege-board` dial set by the owner's call (HOR-8821). */
  const siegeBoard = async (value: number) => expect((await mod('/replays', { dial: 'siege-board', value, reason: 'test' })).status).toBe(200);
  return { ...s, deliver, lb, mod, jobs, queue, played, siegeBoard };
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
  // Hell's Baal beaten: The Siege open (staging's smoke call opens the tiers).
  await s.call('POST', '/v1/save/softcore/smoke-terror', { headers: { ...auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: 1 } });
  return { id: body.account.id as string, name, auth, client, player: await playerOf(body.account.id) };
}
type Player = Awaited<ReturnType<typeof player>>;

/**
 * A run of The Siege of `seconds`, ended `end` (a death, or the blue portal's 'won'), its last batch writing her class's
 * best (`best`; none: the save's left as it was). Its replay reaches `truth` (the best itself where none is given: an
 * honest run). Its id.
 */
async function siegeRun(s: Server, p: Player, best: { tier: number; kills: number; time: number } | null, end = 'death', seconds = 60, truth?: SiegePlace, gold = 0) {
  const loaded = await p.client.load('softcore');
  const sync = new OnlineSync(p.client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'siege', difficulty: 'hell', tier: 1, data: 'abc123' });
  expect(ticket.run).toMatch(/^r/);
  const run = new OnlineRun(ticket, p.client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'siege' } });
  for (let left = seconds; left > 0; left -= 30) {
    const now = Math.min(30, left);
    for (let i = 0; i < now * 30; i++) run.turn({ move: { x: 0, y: 0 } });
    s.advance(now * 1000);
    if (left > 30) await run.send();
  }
  if (best) sync.save.siege = { ...sync.save.siege, [CLS]: { ...sync.save.siege?.[CLS], best } };
  if (gold) sync.save.gold = (sync.save.gold ?? 0) + gold;
  if (end === 'death') dies.add(ticket.run as string);
  reached.set(ticket.run as string, truth ?? (best ? { ...best } : { tier: 1, kills: 0, time: seconds }));
  await run.finish(end);
  return ticket.run as string;
}

const { buryHero } = (await import('../../src/game/meta.ts' as string)) as { buryHero(save: Record<string, any>, cls: string): void };

const ids = (rows: { id: string }[] | undefined) => (rows ?? []).map((r) => r.id);

describe("The Siege's board", () => {
  it('ranks a run only once its replay agrees: its tier, kills, time, class and level', async () => {
    const s = server();
    const p = await player(s, 'Tyrael');
    const run = await siegeRun(s, p, { tier: 4, kills: 80, time: 58 });
    expect(s.db.prepare('SELECT tier, kills, time, proof, hidden FROM siege_runs WHERE id = ?').get(run)).toEqual({ tier: 4, kills: 80, time: 58, proof: 'checking', hidden: 0 });
    // Being checked: on no one's board, its own player's neither.
    expect((await s.lb('/siege')).body).toEqual({ board: 'siege', total: 0, page: 1, pages: 1, rows: [] });
    expect((await s.lb('/siege', p.auth)).body.rows).toEqual([]);
    // Nothing of it on Terror's boards.
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM board_runs').get()).toEqual({ n: 0 });
    await s.deliver();
    const board = await s.lb('/siege');
    expect(board.body).toMatchObject({ board: 'siege', total: 1, page: 1, pages: 1 });
    expect(board.body.rows).toEqual([{ rank: 1, id: run, player: p.player, name: 'Tyrael', class: CLS, tier: 4, kills: 80, time: 58, level: 1, endedAt: expect.any(String) }]);
    expect((await s.lb(`/siege?class=${CLS}`)).body.rows).toHaveLength(1);
    expect((await s.lb('/siege?class=paladin')).body.rows).toHaveLength(0);
    // Softcore's alone: Hardcore's board is its own.
    expect((await s.lb('/siege?mode=hc')).body).toMatchObject({ board: 'hc-siege', total: 0, rows: [] });
  });

  it("never ranks a run its replay refused, but shows it to its own player as shadow hiding does", async () => {
    const s = server();
    const p = await player(s, 'Tyrael');
    const run = await siegeRun(s, p, { tier: 4, kills: 80, time: 58 });
    parts.add(run);
    await s.deliver();
    expect(s.db.prepare('SELECT proof, hidden FROM siege_runs WHERE id = ?').get(run)).toEqual({ proof: 'refused', hidden: 1 });
    expect((await s.lb('/siege')).body.rows).toEqual([]);
    expect(ids((await s.lb('/siege', p.auth)).body.rows)).toEqual([run]);
  });

  it('places nothing for a run that wrote no best, nor one that ended any other way than a death or the blue portal', async () => {
    const s = server();
    const p = await player(s, 'Tyrael');
    await siegeRun(s, p, null);
    await siegeRun(s, p, { tier: 3, kills: 10, time: 50 }, 'quit');
    await s.deliver();
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM siege_runs').get()).toEqual({ n: 0 });
    expect((await s.lb('/siege')).body.rows).toEqual([]);
  });

  it("orders each player's best with each class: the deeper tier, then the more kills, then the shorter time", async () => {
    const s = server();
    const [a, b, c, d] = await Promise.all(['Akara', 'Kashya', 'Charsi', 'Gheed'].map((n) => player(s, n)));
    const ra = await siegeRun(s, a, { tier: 4, kills: 50, time: 58 });
    const rb = await siegeRun(s, b, { tier: 4, kills: 80, time: 58 });
    const rc = await siegeRun(s, c, { tier: 3, kills: 999, time: 40 });
    const rd = await siegeRun(s, d, { tier: 4, kills: 50, time: 50 });
    // A better run of Akara's: her best alone shows, her older one no longer.
    const ra2 = await siegeRun(s, a, { tier: 4, kills: 90, time: 59 }, 'won');
    await s.deliver();
    const rows = (await s.lb('/siege')).body.rows as { id: string; rank: number }[];
    expect(ids(rows)).toEqual([ra2, rb, rd, rc]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(ids(rows)).not.toContain(ra);
  });

  it("pages its rows: `limit` a page, `page` from 1, the total and the pages", async () => {
    const s = server();
    const players = await Promise.all(['Akara', 'Kashya', 'Charsi'].map((n) => player(s, n)));
    const runs = [];
    for (const [i, p] of players.entries()) runs.push(await siegeRun(s, p, { tier: 4 - i, kills: 10, time: 50 }));
    await s.deliver();
    const first = await s.lb('/siege?limit=2');
    expect(first.body).toMatchObject({ total: 3, page: 1, pages: 2 });
    expect(first.body.rows.map((r: { id: string; rank: number }) => [r.id, r.rank])).toEqual([[runs[0], 1], [runs[1], 2]]);
    const second = await s.lb('/siege?limit=2&page=2');
    expect(second.body).toMatchObject({ total: 3, page: 2, pages: 2 });
    expect(second.body.rows.map((r: { id: string; rank: number }) => [r.id, r.rank])).toEqual([[runs[2], 3]]);
    // Past the last: no rows, the board still counted. A page that isn't one reads as the first.
    expect((await s.lb('/siege?limit=2&page=3')).body).toMatchObject({ total: 3, page: 3, pages: 2, rows: [] });
    expect((await s.lb('/siege?limit=2&page=x')).body.page).toBe(1);
    expect((await s.lb('/siege?class=nobody')).status).toBe(400);
  });

  it("keeps a hidden account's runs and a hidden run off it for all but their player, and a moderator's unhide brings them back", async () => {
    const s = server();
    const a = await player(s, 'Akara');
    const b = await player(s, 'Kashya');
    const ra = await siegeRun(s, a, { tier: 4, kills: 50, time: 58 });
    const rb = await siegeRun(s, b, { tier: 3, kills: 50, time: 58 });
    await s.deliver();
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([ra, rb]);
    // The account hidden (shadow hiding): gone for anyone else, ranked for her.
    await s.mod('/account/hide', { account: a.id, reason: 'suspicious pace' });
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([rb]);
    expect(ids((await s.lb('/siege', a.auth)).body.rows)).toEqual([ra, rb]);
    await s.mod('/account/unhide', { account: a.id, reason: 'honest' });
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([ra, rb]);
    // A run hidden and shown again, found by its id on The Siege's board.
    expect((await s.mod('/run/hide', { run: rb, reason: 'report' })).body).toMatchObject({ run: rb, hidden: true, was: false });
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([ra]);
    expect(ids((await s.lb('/siege', b.auth)).body.rows)).toEqual([ra, rb]);
    expect((await s.mod('/run/unhide', { run: rb, reason: 'checked' })).body).toMatchObject({ run: rb, hidden: false, was: true });
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([ra, rb]);
    // A moderator's look-up lists her runs on it.
    const look = await s.call('GET', `/v1/admin/account?id=${b.id}`, { headers: { authorization: `Bearer ${ADMIN}` } });
    expect(((await look.json()) as Record<string, any>).accounts[0].siege).toEqual([expect.objectContaining({ id: rb, tier: 3, proof: 'proven', hidden: 0 })]);
    // A banned account's runs are off it too.
    await s.mod('/account/ban', { account: a.id, reason: 'cheat' });
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([rb]);
  });

  it('starts over on its own: a dry run first, then archived and off for good, a repair never writing them back', async () => {
    const s = server();
    const a = await player(s, 'Akara');
    const b = await player(s, 'Kashya');
    const ra = await siegeRun(s, a, { tier: 4, kills: 50, time: 58 });
    const rb = await siegeRun(s, b, { tier: 2, kills: 50, time: 58 });
    await s.deliver();
    const dry = await s.mod('/board-reset', { board: 'siege', above: 3, reason: 'a new curve' });
    expect(dry.body).toMatchObject({ apply: false, board: 'siege', above: 3, runs: { total: 1, byMode: { softcore: 1 }, byProof: { proven: 1 } } });
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([ra, rb]);
    const done = await s.mod('/board-reset', { board: 'siege', above: 3, reason: 'a new curve', apply: true });
    expect(done.body).toMatchObject({ apply: true, runs: { total: 1 } });
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([rb]);
    expect(s.db.prepare('SELECT id, tier, proof FROM siege_runs_reset').all()).toEqual([{ id: ra, tier: 4, proof: 'proven' }]);
    expect(s.db.prepare("SELECT action, reason FROM moderation WHERE action = 'siege-reset'").all()).toEqual([{ action: 'siege-reset', reason: 'The Siege past tier 3: 1 runs off its board: a new curve' }]);
    // The account object is the truth: a repair writes every run again, but never one a reset took off.
    await s.mod('/republish', { account: a.id, reason: 'repair' });
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([rb]);
    // A deeper run played after it places as any.
    const ra2 = await siegeRun(s, a, { tier: 4, kills: 60, time: 58 });
    await s.deliver();
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([ra2, rb]);
    // Terror's boards are untouched by it, and Terror's reset leaves The Siege's be.
    await s.mod('/board-reset', { above: 1, reason: 'terror', apply: true });
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([ra2, rb]);
    // The whole board, with no tier.
    expect((await s.mod('/board-reset', { board: 'siege', reason: 'all', apply: true })).body).toMatchObject({ above: 0, runs: { total: 2 } });
    expect((await s.lb('/siege')).body.rows).toEqual([]);
  });

  it("goes with its account: DELETE ACCOUNT takes its rows and its archived ones", async () => {
    const s = server();
    const a = await player(s, 'Akara');
    await siegeRun(s, a, { tier: 4, kills: 50, time: 58 });
    await s.deliver();
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM siege_runs').get()).toEqual({ n: 1 });
    expect((await s.call('DELETE', '/v1/me', { headers: a.auth })).status).toBe(200);
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM siege_runs').get()).toEqual({ n: 0 });
  });
});

// HOR-8155's red team: a run of The Siege that would place goes at a place's priority, as a Terror clear does, held
// "being checked" till proven; its replay checks the best itself (replayJob.ts judge against the verdict's `siege`), so
// a best forged deeper, with more kills or a shorter time than the replay reached is refused and off the board.
describe("The Siege's runs as the boards' others: proven at a place's priority, the best checked by its replay", () => {
  /** What the run's replay judged, as its job kept it. */
  const judged = (s: Server, p: Player, run: string) => {
    const row = s.accounts.objects.get(`${p.id}:softcore`)!.storage.db.prepare('SELECT verdict FROM replay_jobs WHERE run = ? AND verdict IS NOT NULL ORDER BY rowid DESC').get(run) as { verdict: string } | undefined;
    return row ? (JSON.parse(row.verdict) as { judged: { kind: string; why?: string } }).judged : null;
  };

  it("queues a placing run at a place's priority on The Siege's board, as a Terror clear's, and holds it till proven", async () => {
    // No sample: a run is replayed only because it would place.
    const s = server({ REPLAY_SAMPLE: 'none' });
    const a = await player(s, 'Tyrael');
    const ra = await siegeRun(s, a, { tier: 4, kills: 80, time: 58 });
    expect(s.jobs(a)).toEqual([expect.objectContaining({ run: ra, reason: 'place', board: 'siege', state: 'queued', priority: placePriority(1, 'siege', 4) })]);
    // A Terror board's priority at the same place and tier: its top 10 over the ladder's, under a locked hero's tail.
    expect(placePriority(1, 'siege', 4)).toBe(placePriority(1, 'tier', 4));
    expect(placePriority(1, 'siege', 4)).toBeGreaterThan(placePriority(1, 'ladder'));
    expect(placePriority(1, 'siege', 10_000)).toBeLessThan(REASONS.tail);
    // HOR-8305: only the top 10 at a place's priority; places 11 to 100 in spare room, The Siege's as a Terror board's.
    expect(placePriority(TOP_PLACES, 'siege', 4)).toBeGreaterThanOrEqual(REASONS.place);
    expect(placePriority(TOP_PLACES + 1, 'siege', 4)).toBe(placePriority(TOP_PLACES + 1, 'tier', 4));
    expect(placePriority(TOP_PLACES + 1, 'siege', 4)).toBeLessThan(REASONS.place);
    expect(placePriority(BOARD_MOST, 'siege', 4)).toBeGreaterThanOrEqual(SPARE_PLACE + 10);
    expect(placePriority(TOP_PLACES + 1, 'siege', 4)).toBeGreaterThan(placePriority(TOP_PLACES + 1, 'ladder'));
    // Held "being checked": on no one's board till its replay agrees.
    expect(s.db.prepare('SELECT proof FROM siege_runs WHERE id = ?').get(ra)).toEqual({ proof: 'checking' });
    expect((await s.lb('/siege')).body.rows).toEqual([]);
    await s.deliver();
    expect(judged(s, a, ra)).toMatchObject({ kind: 'proven' });
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([ra]);
    // A second player's run under it: place 2, its priority under the first's.
    const b = await player(s, 'Cain');
    const rb = await siegeRun(s, b, { tier: 3, kills: 80, time: 58 });
    expect(s.jobs(b)).toEqual([expect.objectContaining({ run: rb, reason: 'place', board: 'siege', priority: placePriority(2, 'siege', 3) })]);
    await s.deliver();
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([ra, rb]);
    // Her better run after her ranked one places too (boards.ts siegePlaceOf counts her own runs at least as good, never
    // those under it): to place 1, over Tyrael's.
    const rb2 = await siegeRun(s, b, { tier: 4, kills: 90, time: 58 });
    expect(s.jobs(b).find((j) => j.run === rb2)).toMatchObject({ reason: 'place', board: 'siege', priority: placePriority(1, 'siege', 4) });
    await s.deliver();
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([rb2, ra]);
  });

  it('asks no place for a run that wrote no best (no row), nor one ended any other way', async () => {
    const s = server({ REPLAY_SAMPLE: 'none' });
    const p = await player(s, 'Tyrael');
    await siegeRun(s, p, null);
    await siegeRun(s, p, { tier: 3, kills: 10, time: 50 }, 'quit');
    expect(s.jobs(p).filter((j) => j.reason === 'place')).toEqual([]);
  });

  it("drops an older placing run of hers that a better one makes needless: her board shows her best alone", async () => {
    const s = server({ REPLAY_SAMPLE: 'none', REPLAY_CHAIN_RUNS: '0', REPLAY_HERO_ACTS: '0' });
    const p = await player(s, 'Tyrael');
    // A place of hers proven already: no new hero's backlog holds the older run's job (HOR-7467).
    await siegeRun(s, p, { tier: 2, kills: 50, time: 58 });
    await s.deliver();
    const first = await siegeRun(s, p, { tier: 3, kills: 50, time: 58 });
    const second = await siegeRun(s, p, { tier: 4, kills: 50, time: 58 });
    const jobs = s.jobs(p);
    expect(jobs.find((j) => j.run === first)).toMatchObject({ state: 'dropped' });
    expect(jobs.find((j) => j.run === second)).toMatchObject({ state: 'queued', board: 'siege', reason: 'place' });
    await s.deliver();
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([second]);
  });

  it("queues by the hourly sweep a run that comes to place later, a run above it gone, as it does a Terror clear's", async () => {
    // No sample, no chain, no hero's acts: a run is replayed only because it would place (replays.ts placeLater).
    const s = server({ REPLAY_SAMPLE: 'none', REPLAY_CHAIN_RUNS: '0', REPLAY_HERO_ACTS: '0' });
    // The board full: BOARD_MOST other players' proven runs at Terror 5, each above any run at 4.
    for (let i = 0; i < BOARD_MOST; i++) {
      s.db.prepare("INSERT INTO accounts (id, name, created, state) VALUES (?, ?, 0, 'active')").run(`aTop${i}`, `Top${i}`);
      s.db.prepare(
        "INSERT INTO siege_runs (id, account, player, mode, class, infernal, tier, kills, time, level, ended, proof, hidden) VALUES (?, ?, ?, 'softcore', ?, 0, 5, ?, 60, 90, 0, 'proven', 0)",
      ).run(`rTop${i}`, `aTop${i}`, `pTop${i}`, CLS, 100 + i);
    }
    const p = await player(s, 'Tyrael');
    const run = await siegeRun(s, p, { tier: 4, kills: 80, time: 58 });
    // Under the board's last: nothing replays it, its row unchecked.
    expect(s.jobs(p).filter((j) => j.run === run)).toEqual([]);
    expect(s.db.prepare('SELECT proof FROM siege_runs WHERE id = ?').get(run)).toEqual({ proof: 'unchecked' });
    expect(await placingUnchecked(s.env, 10)).toEqual([]);
    await hourly(s.env, s.now);
    expect(s.jobs(p).filter((j) => j.run === run)).toEqual([]);
    // A run above it hidden (a moderator, a refusal): it would place 100th now. The hourly sweep finds it and asks its
    // object, which queues it as a placing run on The Siege's board, its row "being checked".
    s.db.prepare("UPDATE siege_runs SET hidden = 1 WHERE id = 'rTop0'").run();
    expect(await placingUnchecked(s.env, 10)).toEqual([expect.objectContaining({ id: run, account: p.id, mode: 'softcore' })]);
    await hourly(s.env, s.now);
    expect(s.jobs(p).filter((j) => j.run === run)).toEqual([expect.objectContaining({ reason: 'place', board: 'siege', state: 'queued', priority: placePriority(BOARD_MOST, 'siege', 4) })]);
    expect(s.db.prepare('SELECT proof FROM siege_runs WHERE id = ?').get(run)).toEqual({ proof: 'checking' });
    // Being checked: the sweep leaves it be.
    expect(await placingUnchecked(s.env, 10)).toEqual([]);
    await s.deliver();
    const rows = (await s.lb(`/siege?class=${CLS}&limit=100`)).body.rows as { id: string; rank: number }[];
    expect(rows.find((r) => r.id === run)).toMatchObject({ rank: BOARD_MOST });
  });

  it("leaves to the hourly sweep no run of hers a better one of hers already stands above, ranked or being checked", async () => {
    const s = server({ REPLAY_SAMPLE: 'none', REPLAY_CHAIN_RUNS: '0', REPLAY_HERO_ACTS: '0' });
    const p = await player(s, 'Tyrael');
    const good = await siegeRun(s, p, { tier: 4, kills: 80, time: 58 });
    // An older, lesser run of hers left unchecked (as a coalesced one is): her better one stands, so it needs no proof.
    s.db.prepare(
      "INSERT INTO siege_runs (id, account, player, mode, class, infernal, tier, kills, time, level, ended, proof, hidden) VALUES ('rLess', ?, ?, 'softcore', ?, 0, 3, 50, 58, 1, 0, 'unchecked', 0)",
    ).run(p.id, p.player, CLS);
    // Being checked, then proven: neither time is it asked of.
    expect(s.db.prepare('SELECT proof FROM siege_runs WHERE id = ?').get(good)).toEqual({ proof: 'checking' });
    expect(await placingUnchecked(s.env, 10)).toEqual([]);
    await s.deliver();
    expect(s.db.prepare('SELECT proof FROM siege_runs WHERE id = ?').get(good)).toEqual({ proof: 'proven' });
    expect(await placingUnchecked(s.env, 10)).toEqual([]);
  });

  const forged: [string, { tier: number; kills: number; time: number }, SiegePlace, string][] = [
    ['deeper than its replay reached', { tier: 4, kills: 80, time: 58 }, { tier: 3, kills: 80, time: 58 }, 'Siege tier 4 claimed, 3 replayed'],
    ['with more kills than its replay made', { tier: 4, kills: 80, time: 58 }, { tier: 4, kills: 61, time: 58 }, '80 Siege kills claimed, 61 replayed'],
    ['in a shorter time than its replay took', { tier: 4, kills: 80, time: 40 }, { tier: 4, kills: 80, time: 58 }, 'a Siege best at 40 s claimed, 58 s replayed'],
  ];
  for (const [what, best, truth, why] of forged) {
    it(`refuses a best forged ${what}, and keeps it off the board for all but its player`, async () => {
      const s = server({ REPLAY_SAMPLE: 'none' });
      const p = await player(s, 'Tyrael');
      const honest = await player(s, 'Cain');
      const fair = await siegeRun(s, honest, { tier: 3, kills: 10, time: 58 });
      const run = await siegeRun(s, p, best, 'death', 60, truth);
      // It would place first: queued as a placing run, held being checked.
      expect(s.jobs(p)).toEqual([expect.objectContaining({ run, reason: 'place', board: 'siege' })]);
      await s.deliver();
      expect(judged(s, p, run)).toEqual(expect.objectContaining({ kind: 'refused', why }));
      expect(s.db.prepare('SELECT proof, hidden FROM siege_runs WHERE id = ?').get(run)).toEqual({ proof: 'refused', hidden: 1 });
      expect(ids((await s.lb('/siege')).body.rows)).toEqual([fair]);
      expect(ids((await s.lb('/siege', p.auth)).body.rows)).toEqual([run, fair]);
    });
  }

  it("refuses a best whose replay never played a Siege run, and proves one a frame's catch-up off", async () => {
    const s = server({ REPLAY_SAMPLE: 'none' });
    const p = await player(s, 'Tyrael');
    const never = await siegeRun(s, p, { tier: 4, kills: 80, time: 58 });
    reached.delete(never);
    await s.deliver();
    expect(judged(s, p, never)).toEqual(expect.objectContaining({ kind: 'refused', why: 'a Siege best the replay never played' }));
    const q = await player(s, 'Cain');
    const close = await siegeRun(s, q, { tier: 4, kills: 80, time: 58 }, 'won', 60, { tier: 4, kills: 80, time: 58.9 });
    await s.deliver();
    expect(judged(s, q, close)).toMatchObject({ kind: 'proven' });
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([close]);
  });
});

describe("The Siege's runs on a player's page and in a search (HOR-8155)", () => {
  it("lists her runs of The Siege beside her Terror clears, being checked to her alone, a refused one to her alone; and finds a player with Siege runs only", async () => {
    const s = server();
    const p = await player(s, 'Tyrael');
    const other = await player(s, 'Cain');
    const proven = await siegeRun(s, p, { tier: 3, kills: 50, time: 58 });
    await s.deliver();
    const checking = await siegeRun(s, p, { tier: 4, kills: 50, time: 58 }, 'won');
    const page = (auth: Record<string, string> = {}) => s.lb(`/players/${p.player}`, auth);
    // To anyone: the proven one, and the one being checked marked so (the pages leave it out); her Terror runs none.
    const seen = (await page(other.auth)).body;
    expect(seen.runs).toEqual([]);
    expect(seen.siege).toEqual([
      { rank: 0, id: checking, player: p.player, name: 'Tyrael', class: CLS, tier: 4, kills: 50, time: 58, level: 1, endedAt: expect.any(String), checking: true },
      { rank: 0, id: proven, player: p.player, name: 'Tyrael', class: CLS, tier: 3, kills: 50, time: 58, level: 1, endedAt: expect.any(String) },
    ]);
    // Found by name with no Terror clear: her class and her Siege runs counted.
    expect((await s.lb('/players?name=tyr')).body.players).toEqual([{ player: p.player, name: 'Tyrael', classes: [CLS], level: 1, runs: 2, last: expect.any(String) }]);
    // Refused: the run and her account hidden (shadow hiding), from everyone else, all of it still hers.
    parts.add(checking);
    await s.deliver();
    expect((await page(other.auth)).body.siege).toEqual([]);
    expect((await s.lb('/players?name=tyr', other.auth)).body.players).toEqual([]);
    expect(ids((await page(p.auth)).body.siege)).toEqual([checking, proven]);
    // Hardcore's page holds none of Softcore's.
    expect((await s.lb(`/players/${p.player}?mode=hc`)).body.siege).toEqual([]);
  });
});

describe("a Hardcore death's place in The Siege (HOR-8621)", () => {

  /**
   * A Hardcore run of The Siege of 60 s ended by a death, as Game.dieForGood ends one: its place written as the class's
   * best, then the hero buried with the record (HOR-8243), the place riding on the end's `death` event. Its id.
   */
  async function hardcoreDeath(s: Server, name: string, place: { tier: number; kills: number; time: number }) {
    const { body } = await signIn(s, `${name.toLowerCase()}@example.com`, { session: 'bearer', name });
    const auth = { authorization: `Bearer ${body.session.token!}` };
    const client = new OnlineClient({
      async call(method: string, path: string, b?: unknown) {
        const answer = await s.call(method, path, { headers: { ...auth, 'x-d2s-build': 'dev' }, ...(b !== undefined && { body: b }) });
        return { status: answer.status, body: (await answer.json()) as Record<string, any> };
      },
    });
    await s.call('POST', '/v1/save/hardcore/smoke-terror', { headers: { ...auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: 1 } });
    const loaded = await client.load('hardcore');
    const sync = new OnlineSync(client, 'hardcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    const ticket = await OnlineRun.ticket(client, sync, { cls: CLS, kind: 'siege', difficulty: 'hell', tier: 1, data: 'abc123' });
    expect(ticket.run).toMatch(/^r/);
    const ended: unknown[] = [];
    const run = new OnlineRun(ticket, client, sync, { ended: (e: unknown) => ended.push(e), trouble: vi.fn() }, () => s.now) as Run & { event(kind: string, data?: Record<string, unknown>, now?: boolean): void };
    run.sum = () => 0x1234;
    run.stop(null);
    run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'siege' } });
    for (let i = 0; i < 30 * 30; i++) run.turn({ move: { x: 0, y: 0 } });
    s.advance(30_000);
    await run.send();
    for (let i = 0; i < 30 * 30; i++) run.turn({ move: { x: 0, y: 0 } });
    s.advance(30_000);
    // The death: the place on the save as its best, then the burial, in the one batch.
    sync.save.siege = { ...sync.save.siege, [CLS]: { best: place } };
    buryHero(sync.save, CLS);
    run.event('death', { siege: place }, false);
    dies.add(ticket.run as string);
    reached.set(ticket.run as string, { ...place });
    await run.finish('death');
    expect(ended).toEqual([expect.objectContaining({ reason: 'death' })]);
    const object = s.accounts.objects.get(`${body.account.id}:hardcore`)!;
    const held = JSON.parse((object.storage.db.prepare('SELECT data FROM save').get() as { data: string }).data) as Save;
    // The record is gone with the hero, as the owner decided (HOR-8243).
    expect(held.siege?.[CLS]).toBeUndefined();
    return { run: ticket.run as string, player: await playerOf(body.account.id) };
  }

  it('reaches the Hardcore board though the burial cleared the record, once its replay agrees', async () => {
    const s = server();
    const { run, player: who } = await hardcoreDeath(s, 'Tyrael', { tier: 4, kills: 80, time: 58 });
    expect(s.db.prepare('SELECT tier, kills, time, proof FROM siege_runs WHERE id = ?').get(run)).toEqual({ tier: 4, kills: 80, time: 58, proof: 'checking' });
    await s.deliver();
    const rows = (await s.lb('/siege?mode=hc')).body.rows as { id: string; player: unknown; tier: number }[];
    expect(rows).toEqual([expect.objectContaining({ id: run, player: who, tier: 4, kills: 80, time: 58 })]);
    expect((await s.lb('/siege')).body.rows).toEqual([]);
  });

  it('places nothing for a death whose place is further than its clock reached', async () => {
    const s = server();
    const { run } = await hardcoreDeath(s, 'Tyrael', { tier: 1000, kills: 80, time: 58 });
    await s.deliver();
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM siege_runs WHERE id = ?').get(run)).toEqual({ n: 0 });
    expect((await s.lb('/siege?mode=hc')).body.rows).toEqual([]);
  });
});

describe("The Siege's board off (HOR-8821, the `siege-board` dial; the owner's 30 Nov: boards for the Terror tiers and Hardcore's ladder alone)", () => {
  it('is off by default: its board answers the same shape with no rows, a player\'s page and a search none of its runs; 1 brings them back', async () => {
    const s = server();
    const p = await player(s, 'Tyrael');
    const run = await siegeRun(s, p, { tier: 4, kills: 80, time: 58 });
    await s.deliver();
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([run]);
    // Off by the owner's call: an app that still has the tab shows it empty, never an error.
    await s.siegeBoard(0);
    for (const path of ['/siege', `/siege?class=${CLS}`, '/siege?mode=hc', '/siege?limit=2&page=2']) {
      const answer = await s.lb(path, p.auth);
      expect(answer.status).toBe(200);
      expect(answer.body).toMatchObject({ total: 0, pages: 1, rows: [] });
    }
    expect((await s.lb('/siege')).body).toEqual({ board: 'siege', total: 0, page: 1, pages: 1, rows: [] });
    expect((await s.lb(`/players/${p.player}`, p.auth)).body).toEqual({ player: p.player, runs: [], siege: [] });
    expect((await s.lb('/players?name=tyr')).body.players).toEqual([]);
    // Its row kept as it stands: on again, it's back.
    expect(s.db.prepare('SELECT proof FROM siege_runs WHERE id = ?').get(run)).toEqual({ proof: 'proven' });
    await s.siegeBoard(1);
    expect(ids((await s.lb('/siege')).body.rows)).toEqual([run]);
    // And the dial's default is off: a server with no setting.
    const t = server({ REPLAY_SIEGE_BOARD: '' });
    const view = (await t.call('GET', '/v1/admin/replays', { headers: { authorization: `Bearer ${ADMIN}` } }).then((r) => r.json())) as { dials: Record<string, { value: number }> };
    expect(view.dials['siege-board']).toMatchObject({ value: 0 });
  });

  it("writes no row for a run of The Siege and asks no place's replay; its best is kept on the save as ever", async () => {
    const s = server({ REPLAY_SIEGE_BOARD: '0', REPLAY_SAMPLE: 'none', REPLAY_BACKGROUND: '0' });
    const p = await player(s, 'Tyrael');
    const run = await siegeRun(s, p, { tier: 4, kills: 80, time: 58 });
    await siegeRun(s, p, { tier: 5, kills: 90, time: 59 }, 'won');
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM siege_runs').get()).toEqual({ n: 0 });
    expect(s.jobs(p)).toEqual([]);
    await s.deliver();
    expect(s.played).toEqual([]);
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM replay_waiting').get()).toEqual({ n: 0 });
    // Save.siege as the run wrote it: the class's best, and the run its own.
    const loaded = await p.client.load('softcore');
    expect(loaded.body.save.siege[CLS].best).toMatchObject({ tier: 5, kills: 90, time: 59 });
    expect(run).toMatch(/^r/);
    // The hourly sweep finds none of its runs to place.
    expect(await placingUnchecked(s.env, 10)).toEqual([]);
    // Unranked, it's replayed as any unranked run is: the sample picks it.
    const t = server({ REPLAY_SIEGE_BOARD: '0', REPLAY_SAMPLE: 'all', REPLAY_BACKGROUND: '0' });
    const q = await player(t, 'Cain');
    const sampled = await siegeRun(t, q, { tier: 4, kills: 80, time: 58 });
    expect(t.jobs(q)).toEqual([expect.objectContaining({ run: sampled, reason: 'sample', board: null })]);
  });

  it('drops, unplayed, a Siege place already waiting when the board goes off, its holds let go and its row unchecked; on again, the sweep asks it again', async () => {
    const s = server({ REPLAY_SAMPLE: 'none', REPLAY_HERO_ACTS: '0', REPLAY_BACKGROUND: '0' });
    const p = await player(s, 'Tyrael');
    // An earlier run of hers, unproven: the place's chain holds its job (HOR-7772), at a place's priority too.
    const earlier = await siegeRun(s, p, null);
    const run = await siegeRun(s, p, { tier: 4, kills: 80, time: 58 });
    expect(s.jobs(p)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ run, reason: 'place', board: 'siege', state: 'queued' }),
        expect.objectContaining({ run: earlier, reason: 'chain', state: 'queued' }),
      ]),
    );
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM replay_waiting WHERE priority >= ?').get(REASONS.place)).toEqual({ n: 2 });
    // Off before the box gets to them: both answered as no job, never played, their notes in D1 gone.
    await s.siegeBoard(0);
    // Players' apps are never handed it either, even with their top places on.
    const created = (s.db.prepare('SELECT created FROM accounts WHERE id = ?').get(p.id) as { created: number }).created;
    const placeJob = s.accounts.objects.get(`${p.id}:softcore`)!.storage.db.prepare("SELECT id FROM replay_jobs WHERE run = ? AND reason = 'place'").get(run) as { id: string };
    await s.mod('/replays', { dial: 'player-top-places', value: 1, reason: 'test' });
    const asked = await askAccount(s.env, { op: 'playerJob', job: placeJob.id, account: { id: p.id, created }, mode: 'softcore', now: s.now } as never);
    expect(((await asked.json()) as { job: unknown }).job).toBeNull();
    await s.deliver();
    expect(s.played).toEqual([]);
    expect(s.jobs(p).filter((j) => j.state === 'queued')).toEqual([]);
    expect(s.jobs(p).find((j) => j.run === run)).toMatchObject({ reason: 'place', state: 'dropped' });
    expect(s.jobs(p).find((j) => j.run === earlier)).toMatchObject({ reason: 'chain', state: 'dropped' });
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM replay_waiting').get()).toEqual({ n: 0 });
    expect(s.db.prepare('SELECT proof FROM siege_runs WHERE id = ?').get(run)).toEqual({ proof: 'unchecked' });
    expect(await placingUnchecked(s.env, 10)).toEqual([]);
    // On again: the hourly sweep finds it would place, and asks it again as before.
    await s.siegeBoard(1);
    expect((await placingUnchecked(s.env, 10)).map((r) => r.id)).toEqual([run]);
  });

  it("leaves Terror's boards and their places' replays as they were", async () => {
    // boards.test.ts plays Terror's boards with the dial at its default (off); here a Terror clear's place beside it.
    const s = server({ REPLAY_SIEGE_BOARD: '0', REPLAY_SAMPLE: 'none' });
    expect((await s.lb('/tiers')).status).toBe(200);
    expect((await s.lb('/boards/tier-1')).body).toMatchObject({ rows: [] });
    expect((await s.lb('/hc/ladder')).status).toBe(200);
  });
});

describe('a refused Siege run in the proven chain (HOR-9072)', () => {
  /**
   * Her first place proven, a run that raises nothing refused by a replay mismatch (claiming `gold`, its replay at
   * `truth`, `change`d on her object), then a deeper place.
   */
  async function between(change: (db: any, run: string) => void = () => {}, gold = 0, truth?: SiegePlace) {
    const s = server({ ALERT_REFUSED_RUNS: '1' });
    expect((await s.mod('/replays', { dial: 'hero-acts', value: 0, reason: 'the test' })).status).toBe(200);
    const p = await player(s, 'Tyrael');
    const db = () => s.accounts.objects.get(`${p.id}:softcore`)!.storage.db;
    const first = await siegeRun(s, p, { tier: 4, kills: 80, time: 58 });
    await s.deliver();
    const refused = await siegeRun(s, p, null, 'quit', 90, truth, gold);
    parts.add(refused);
    await s.deliver();
    parts.delete(refused);
    expect(db().prepare('SELECT proof FROM runs WHERE id = ?').get(refused)).toEqual({ proof: 'refused' });
    change(db(), refused);
    const deeper = await siegeRun(s, p, { tier: 6, kills: 120, time: 88 }, 'death', 90);
    await s.deliver();
    await s.deliver();
    return { s, p, db, first, refused, deeper, proof: (run: string) => (s.db.prepare('SELECT proof FROM siege_runs WHERE id = ?').get(run) as { proof: string }).proof };
  }

  it('a mismatch within honest play no longer holds her deeper place; the refused run stays refused, the pass logged', async () => {
    const { s, refused, deeper, proof } = await between();
    expect(proof(deeper)).toBe('proven');
    expect(ids((await s.lb('/siege')).body.rows)).toContain(deeper);
    expect(s.db.prepare("SELECT run FROM moderation WHERE action = 'chain-pass'").all()).toEqual([{ run: refused }]);
  });

  it("its luck flags nothing (HOR-9071, the owner's ok to option 3): a Terror tier's table isn't The Siege's", async () => {
    // As runStats wrote it, read against a Terror tier's odds: The Siege's own aren't measured.
    const { proof, deeper, db, refused } = await between((d, run) => d.prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['luck']), run));
    expect(proof(deeper)).toBe('proven');
    expect(db().prepare('SELECT pass FROM chain_soft WHERE run = ?').get(refused)).toEqual({ pass: 1 });
  });

  it("a CONTINUE of a saved Siege run is read as The Siege (its replay's world held it): its luck flags nothing either", async () => {
    const { proof, deeper, db, refused } = await between((d, run) => {
      d.prepare("UPDATE runs SET kind = 'continue' WHERE id = ?").run(run);
      d.prepare('UPDATE run_stats SET flags = ? WHERE run = ?').run(JSON.stringify(['luck']), run);
    });
    expect(db().prepare('SELECT pass FROM chain_soft WHERE run = ?').get(refused)).toEqual({ pass: 1 });
    expect(proof(deeper)).toBe('proven');
  });

  // 400,000 gold in its 90 s: under the batches' bound at tier 1 (24M an hour four times real players' 99th percentile,
  // 650,000 in 90 s), past real players' 99th percentile there (150,000), within tier 250's (440M an hour over four).
  const GOLD = 400_000;
  it("its gold past its replay's read at the tier its replay reached, never the best it claimed: tier 1's, it holds", async () => {
    const { proof, deeper, db, refused } = await between((d, run) => d.prepare('INSERT OR REPLACE INTO siege_results (run, tier, time, kills, infernal, level, at) VALUES (?, 250, 80, 900, 0, 90, 0)').run(run), GOLD);
    expect(proof(deeper)).toBe('checking');
    expect(db().prepare('SELECT pass, why FROM chain_soft WHERE run = ?').get(refused)).toEqual({ pass: 0, why: expect.stringContaining(`${GOLD} gold past the replay's`) });
  });

  it('the same gold where its replay reached tier 250 passes: honest play there', async () => {
    const { proof, deeper, db, refused } = await between(() => {}, GOLD, { tier: 250, kills: 900, time: 80 });
    expect(db().prepare('SELECT pass FROM chain_soft WHERE run = ?').get(refused)).toEqual({ pass: 1 });
    expect(proof(deeper)).toBe('proven');
  });
});
