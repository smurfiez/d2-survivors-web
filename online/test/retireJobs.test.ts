// Old builds' replay jobs retired at a release (retire.ts; the owner's 28 Nov: "keep what matters", "Don't tell me later
// we deleted data we needed"): the dry run changes nothing; each keep-rule holds (a sub-250 board clear's job, a top-100
// hero's, a refused account's, a place's); a retired job only leaves the queue, its run unchecked (never refused, never
// flagged), its logs, start save and rows all kept, passed by the background; after the board reset a later place's
// chain asks it again and it's replayed from its kept data and proven, and `unretire` asks one back the same way. The
// tool's loop (tools/online-retire.ts) is paced, stops where the server slows, never resends a call left unanswered,
// and goes on from where it stopped.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { consume } from '../src/replayer.ts';
import { auditPick, keepRule, type AccountFacts, type JobFacts, type RetireJob } from '../src/retire.ts';
import { applyPlan, dryRun, type Plan, type Post, type RetireState } from '../../tools/online-retire.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';
import { testRecord } from './record.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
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
const { rollOffers } = (await import('../../src/game/terror.ts' as string)) as { rollOffers(tier: number): unknown[] };

const CLS = 'sorceress';
const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A server whose every run is sampled (each ends with a job), its replays agreeing with every run. */
function server() {
  const queue = fakeQueue();
  const played: string[] = [];
  const bucket = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const s = testServer({ RUNS: bucket, TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'all', REPLAY_BACKGROUND: '1', ADMIN_KEY: ADMIN });
  const before = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    const path = new URL(u).pathname;
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: ['dev'] });
    if (init.method === 'PUT') return Response.json({ ok: true });
    const job = JSON.parse(String(init.body)) as ReplayJob;
    played.push(job.run);
    const verdict: ReplayVerdict = { v: 1, id: job.id, parted: null, agreed: job.acts.map((a) => a.n), died: null, items: {}, gold: 1e9, xp: 1e9, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 600 };
    return Response.json(verdict);
  });
  const deliver = async () => {
    for (let i = 0; i < 20 && queue.sent.length; i++) await consume(queue.take().batch as unknown as MessageBatch<never>, s.env, () => s.now);
  };
  const mod = async (path: string, body: Record<string, unknown>) => {
    const answer = await s.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, body: { actor: 'test', reason: 'the release of 28 Nov', ...body } });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  return { ...s, queue, played, deliver, mod, bucket };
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
  const rows = (sql: string, ...v: unknown[]) => object().storage.db.prepare(sql).all(...(v as string[])) as Record<string, any>[];
  return { id: body.account.id as string, auth, client, object, rows };
}
type Player = Awaited<ReturnType<typeof player>>;

/** Board `tier` given `n` other players' proven clears faster than any of the tests' (10 s and up): full to them. */
function fill(s: Server, tier: number, n = 100) {
  for (let i = 0; i < n; i++) {
    s.db.prepare("INSERT OR IGNORE INTO accounts (id, created, state) VALUES (?, 0, 'active')").run(`aFast${String(i).padStart(6, '0')}`);
    s.db
      .prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, row, record) VALUES (?, ?, 'q', 'softcore', ?, ?, 1, 0, ?, 0, 'proven', '{}', '{}')")
      .run(`rFast${tier}x${String(i).padStart(6, '0')}`, `aFast${String(i).padStart(6, '0')}`, tier, CLS, 10 + i / 10);
  }
}

/** A Terror tier's run of `seconds` to its boss's fall and the win, its tier opened first. Its id. */
async function tierRun(s: Server, p: Player, tier: number, seconds = 120): Promise<string> {
  await p.client.load('softcore');
  const db = p.object().storage.db;
  const save = JSON.parse((db.prepare('SELECT data FROM save').get() as { data: string }).data) as Save;
  save.unlocked = { ...save.unlocked, [CLS]: 'hell' };
  save.terror = { ...save.terror, [CLS]: { ...save.terror?.[CLS], open: tier, best: tier - 1, cleared: tier - 1, offers: rollOffers(tier), waves: true } };
  db.prepare('UPDATE save SET data = ?, version = version + 1 WHERE one = 1').run(JSON.stringify(save));
  const loaded = await p.client.load('softcore');
  const sync = new OnlineSync(p.client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(p.client, sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier, data: 'abc123' });
  if ('refused' in ticket) throw new Error(`refused: ${JSON.stringify(ticket)}`);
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
  s.advance(60_000);
  return id;
}

/** The dry run's pages, all of them: each job's rule by its run. */
async function dryRules(s: Server, extra: Record<string, unknown> = {}) {
  const rules: Record<string, string> = {};
  let after = '';
  for (;;) {
    const page = await s.mod('/replays/retire', { builds: ['dev'], share: 0, after, page: 2, ...extra });
    expect(page.status).toBe(200);
    for (const j of page.body.jobs as { run: string; rule: string }[]) rules[j.run] = j.rule;
    if (!page.body.next) return rules;
    after = page.body.next;
  }
}

describe('retiring old builds\' replay jobs at a release', () => {
  it('keeps what matters, retires the rest without loss, and a retired run is asked again, replayed from its kept data and proven', async () => {
    const s = server();
    // Before the release: the T300 and T100 boards full of faster clears, so a clear there places nowhere.
    fill(s, 300);
    fill(s, 302);
    fill(s, 100);
    const grinder = await player(s, 'Grinder');
    const top = await player(s, 'Top');
    const low = await player(s, 'Low');
    const flagged = await player(s, 'Flagged');
    const ground = await tierRun(s, grinder, 300); // places nowhere, a top 100 nowhere: retired
    const placed = await tierRun(s, top, 301); // first on its board: a place
    const topSide = await tierRun(s, top, 302); // places nowhere, but she's top 100 on T301
    const lowRun = await tierRun(s, low, 100); // places nowhere; T100 stays on the boards
    const flaggedRun = await tierRun(s, flagged, 300); // places nowhere, but the account was refused once
    s.db.prepare("INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?, 'replays', 'refused', ?, 'softcore', 'rOther0000000000', 'checksum differs')").run(s.now, flagged.id);
    for (const p of [grinder, top, low, flagged]) expect(p.rows("SELECT state FROM replay_jobs WHERE state = 'queued'").length).toBeGreaterThan(0);
    expect(top.rows('SELECT reason FROM replay_jobs WHERE run = ?', placed).map((r) => r.reason)).toContain('place');
    expect(grinder.rows('SELECT proof FROM runs WHERE id = ?', ground)[0].proof).toBe('checking');

    // The release: the boards past 249 start over.
    expect((await s.mod('/board-reset', { above: 249, apply: true })).status).toBe(200);
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM board_runs WHERE tier > 249').get()).toEqual({ n: 0 });

    // The dry run, every page: each job's rule; nothing anywhere changes.
    const snapshot = () => ({
      waiting: s.db.prepare('SELECT * FROM replay_waiting ORDER BY job').all(),
      moderation: s.db.prepare('SELECT COUNT(*) AS n FROM moderation').get(),
      board: s.db.prepare('SELECT id, proof FROM board_runs UNION ALL SELECT id, proof FROM board_runs_reset ORDER BY id').all(),
      jobs: [grinder, top, low, flagged].map((p) => p.rows('SELECT id, state FROM replay_jobs ORDER BY id')),
      runs: [grinder, top, low, flagged].map((p) => p.rows('SELECT id, proof FROM runs ORDER BY id')),
    });
    const before = snapshot();
    const rules = await dryRules(s);
    expect(rules[ground]).toBe('retire');
    expect(rules[placed]).toBe('place');
    expect(rules[topSide]).toBe('hero');
    expect(rules[lowRun]).toBe('board');
    expect(rules[flaggedRun]).toBe('account');
    // An account object asked without --apply: the same rules, nothing done.
    for (const p of [grinder, top, low, flagged]) {
      const asked = await s.mod('/replays/retire', { builds: ['dev'], share: 0, account: p.id, mode: 'softcore' });
      expect(asked.status).toBe(200);
      expect(asked.body.retired).toEqual([]);
      for (const j of asked.body.jobs as { run: string; rule: string }[]) expect(j.rule).toBe(rules[j.run]);
    }
    // A keep list (the lead's watched accounts) keeps an account's whole.
    expect((await dryRules(s, { keep: [grinder.id] }))[ground]).toBe('account');
    // Applying without an account is refused: it goes one object at a time.
    expect((await s.mod('/replays/retire', { builds: ['dev'], apply: true })).status).toBe(400);
    expect(snapshot()).toEqual(before);

    // Applied: only Grinder's job goes; the others' objects retire nothing.
    const logBefore = (s.bucket.objects as Map<string, Uint8Array>).size;
    const job = grinder.rows('SELECT id FROM replay_jobs WHERE run = ? AND state = ?', ground, 'queued')[0].id as string;
    const done = await s.mod('/replays/retire', { builds: ['dev'], share: 0, account: grinder.id, mode: 'softcore', apply: true });
    expect(done.body.retired).toEqual([job]);
    for (const p of [top, low, flagged]) expect((await s.mod('/replays/retire', { builds: ['dev'], share: 0, account: p.id, mode: 'softcore', apply: true })).body.retired).toEqual([]);
    // Asked again: nothing more goes, and no second line.
    expect((await s.mod('/replays/retire', { builds: ['dev'], share: 0, account: grinder.id, mode: 'softcore', apply: true })).body.retired).toEqual([]);

    // What a retired run looks like: its job `retired` (its build and why), off D1's queue; the run unchecked, never
    // refused or flagged; its board row and archive, its start save and its logs all kept.
    const row = grinder.rows('SELECT state, verdict FROM replay_jobs WHERE id = ?', job)[0];
    expect(row.state).toBe('retired');
    expect(JSON.parse(row.verdict)).toMatchObject({ retired: 'the release of 28 Nov', build: 'dev' });
    expect(s.db.prepare('SELECT 1 FROM replay_waiting WHERE job = ?').get(job)).toBeUndefined();
    expect(grinder.rows('SELECT proof, hidden FROM runs WHERE id = ?', ground)[0]).toEqual({ proof: null, hidden: 0 });
    expect(grinder.rows("SELECT * FROM act_proofs WHERE state = 'refused'")).toEqual([]);
    expect(grinder.rows('SELECT refused, flags, hidden FROM marks')[0] ?? { refused: 0, flags: 0, hidden: 0 }).toMatchObject({ refused: 0, hidden: 0 });
    expect(s.db.prepare('SELECT state FROM accounts WHERE id = ?').get(grinder.id)).toEqual({ state: 'active' });
    expect(s.db.prepare("SELECT action, reason FROM moderation WHERE account = ? AND action != 'retire-jobs'").all(grinder.id)).toEqual([]);
    expect(s.db.prepare("SELECT reason FROM moderation WHERE account = ? AND action = 'retire-jobs'").all(grinder.id)).toEqual([{ reason: '1 jobs of dev: the release of 28 Nov' }]);
    expect(s.db.prepare('SELECT id FROM board_runs_reset WHERE id = ?').get(ground)).toEqual({ id: ground });
    expect((s.bucket.objects as Map<string, Uint8Array>).size).toBe(logBefore);
    expect([...(s.bucket.objects as Map<string, Uint8Array>).keys()]).toContain(`runs/${grinder.id}/softcore/${ground}.json`);
    expect(grinder.rows('SELECT archived FROM runs WHERE id = ?', ground)[0].archived).toBe(1);
    // The background passes it by: another run's end (placing nowhere) asks nothing of it.
    const later = await tierRun(s, grinder, 100, 150);
    expect(grinder.rows("SELECT id FROM replay_jobs WHERE run = ? AND state != 'retired'", ground)).toEqual([]);
    expect(grinder.rows("SELECT reason FROM replay_jobs WHERE reason = 'background' AND run = ?", ground)).toEqual([]);

    // After the reset she places on the fresh T260 board: her chain asks the retired run again, it's replayed from its
    // kept logs and start save and proven, and her place counts.
    const place = await tierRun(s, grinder, 260);
    expect(grinder.rows('SELECT reason FROM replay_jobs WHERE run = ?', place).map((r) => r.reason)).toContain('place');
    expect(grinder.rows('SELECT state, reason FROM replay_jobs WHERE id = ?', job)[0]).toEqual({ state: 'queued', reason: 'chain' });
    for (let i = 0; i < 6 && s.queue.sent.length; i++) await s.deliver();
    expect(s.played).toContain(ground);
    expect(grinder.rows('SELECT proof FROM runs WHERE id IN (?, ?, ?)', ground, later, place).map((r) => r.proof)).toEqual(['proven', 'proven', 'proven']);
    expect(s.db.prepare('SELECT proof, hidden FROM board_runs WHERE id = ?').get(place)).toEqual({ proof: 'proven', hidden: 0 });
  });

  it('asks a retired job back with `unretire` or `replay-run`: queued again, replayed from its kept data and proven', async () => {
    const s = server();
    fill(s, 300);
    const p = await player(s, 'Back');
    const run = await tierRun(s, p, 300);
    const other = await tierRun(s, p, 300, 150);
    await s.mod('/board-reset', { above: 249, apply: true });
    const job = p.rows("SELECT id, reason, priority FROM replay_jobs WHERE run = ? AND state = 'queued'", run)[0];
    const otherJob = p.rows("SELECT id FROM replay_jobs WHERE run = ? AND state = 'queued'", other)[0].id as string;
    expect((await s.mod('/replays/retire', { builds: ['dev'], share: 0, account: p.id, mode: 'softcore', apply: true })).body.retired).toEqual([job.id, otherJob].sort());
    // One run asked again whole by a moderator's `replay-run`: a retired job counts as none.
    expect((await s.mod('/run/replay-again', { run: other, account: p.id, mode: 'softcore' })).body).toMatchObject({ run: other, was: null, jobs: 1 });
    expect(p.rows('SELECT state, reason FROM replay_jobs WHERE id = ?', otherJob)[0]).toEqual({ state: 'queued', reason: 'full' });
    // The tool's list: every account and mode a retire-jobs line names.
    expect((await s.mod('/replays/unretire', {})).body.retired).toMatchObject([{ account: p.id, mode: 'softcore' }]);
    const back = await s.mod('/replays/unretire', { account: p.id, builds: ['dev'] });
    expect(back.body.modes).toEqual([
      { account: p.id, mode: 'softcore', jobs: 1 },
      { account: p.id, mode: 'hardcore', jobs: 0 },
    ]);
    expect(p.rows('SELECT state, reason, priority, asked FROM replay_jobs WHERE id = ?', job.id)[0]).toEqual({ state: 'queued', reason: job.reason, priority: job.priority, asked: 'moderator' });
    expect(s.db.prepare('SELECT job FROM replay_waiting WHERE job = ?').get(job.id)).toEqual({ job: job.id });
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof).toBe('checking');
    // Asked back by a moderator: a later retirement keeps it.
    expect((await s.mod('/replays/retire', { builds: ['dev'], share: 0, account: p.id, mode: 'softcore', apply: true })).body.retired).toEqual([]);
    for (let i = 0; i < 6 && s.queue.sent.length; i++) await s.deliver();
    expect(p.rows('SELECT proof FROM runs WHERE id IN (?, ?)', run, other).map((r) => r.proof)).toEqual(['proven', 'proven']);
    expect(s.db.prepare("SELECT reason FROM moderation WHERE action = 'unretire-jobs'").all()).toEqual([{ reason: '1 jobs of dev asked again: the release of 28 Nov' }]);
  });
});

describe('the keep rules', () => {
  const job = (over: Partial<RetireJob> = {}): RetireJob => ({ job: 'aX:softcore:rY:1', account: 'aX', mode: 'softcore', run: 'rY', reason: 'climb', priority: 250, build: '20261125.1', kind: 'terror', cls: 'barbarian', tier: 300, ...over });
  const account = (over: Partial<AccountFacts> = {}): AccountFacts => ({ state: 'active', flagged: [], asked: false, canary: false, kept: false, ...over });
  const facts = (over: Partial<JobFacts> = {}): JobFacts => ({ row: null, siege: false, playing: false, ...over });

  it('names the first rule that keeps a job, and retires the rest', () => {
    expect(keepRule(job(), account(), facts(), false, 0)).toBe('retire');
    expect(keepRule(job({ mode: 'hardcore' }), account(), facts(), false, 0)).toBe('hardcore');
    expect(keepRule(job({ object: { asked: null, held: false, board: null, tail: true } }), account(), facts(), false, 0)).toBe('hardcore');
    for (const reason of ['place', 'chain', 'backlog', 'item', 'tail']) expect(keepRule(job({ reason }), account(), facts(), false, 0)).toBe('place');
    expect(keepRule(job({ priority: 800 }), account(), facts(), false, 0)).toBe('place');
    expect(keepRule(job({ object: { asked: null, held: true, board: null, tail: false } }), account(), facts(), false, 0)).toBe('place');
    expect(keepRule(job({ object: { asked: null, held: false, board: 'tier', tail: false } }), account(), facts(), false, 0)).toBe('place');
    expect(keepRule(job({ object: { asked: 'moderator', held: false, board: null, tail: false } }), account(), facts(), false, 0)).toBe('asked');
    expect(keepRule(job(), account({ asked: true }), facts(), false, 0)).toBe('asked');
    expect(keepRule(job(), account(), facts({ playing: true }), false, 0)).toBe('playing');
    for (const a of [account({ state: 'hidden' }), account({ state: 'banned' }), account({ flagged: ['flag'] }), account({ flagged: ['held'] }), account({ canary: true }), account({ kept: true })]) expect(keepRule(job(), a, facts(), false, 0)).toBe('account');
    expect(keepRule(job(), account(), facts(), true, 0)).toBe('hero');
    expect(keepRule(job(), account(), facts({ row: 'proven' }), false, 0)).toBe('board');
    expect(keepRule(job(), account(), facts({ row: 'checking' }), false, 0)).toBe('board');
    expect(keepRule(job(), account(), facts({ row: 'unchecked' }), false, 0)).toBe('retire');
    expect(keepRule(job(), account(), facts({ siege: true }), false, 0)).toBe('board');
    expect(keepRule(job({ cls: null }), account(), facts(), false, 0)).toBe('facts');
    expect(keepRule(job(), account({ state: null }), facts(), false, 0)).toBe('gone');
  });

  it('keeps an audit share picked by job id, the same every run, about the share asked', () => {
    const ids = Array.from({ length: 20_000 }, (_, i) => `aAccount${i}:softcore:r${i}:1`);
    const picked = ids.filter((id) => auditPick(id, 0.02));
    expect(picked.length / ids.length).toBeGreaterThan(0.015);
    expect(picked.length / ids.length).toBeLessThan(0.025);
    expect(ids.filter((id) => auditPick(id, 0.02))).toEqual(picked);
    expect(keepRule(job({ job: picked[0] }), account(), facts(), false, 0.02)).toBe('audit');
    expect(ids.some((id) => auditPick(id, 0))).toBe(false);
  });
});

describe('the tool\'s loop (tools/online-retire.ts)', () => {
  const plan: Plan = { total: 4, byRule: { retire: 4 }, byBuild: {}, byKind: {}, byReason: {}, sample: [], objects: ['aOne00000', 'aTwo00000', 'aThree000', 'aFour0000'].map((account) => ({ account, mode: 'softcore', jobs: 1 })) };
  const ask = { builds: ['20261125.1'], reason: 'r', keep: [], paceMs: 1500 };

  it('asks one object at a time, spaced at least the pace and the last call\'s time, and goes on from where it stopped', async () => {
    const calls: string[] = [];
    const slept: number[] = [];
    let healthMs = 50;
    const post: Post = async (_path, body) => {
      calls.push(String(body.account));
      return { status: 200, body: { retired: ['j'] }, ms: body.account === 'aTwo00000' ? 3000 : 100 };
    };
    const health = async () => {
      // The server slows after the second object: it stops before the third.
      if (calls.length === 2) healthMs = 5000;
      return { ok: true, ms: healthMs };
    };
    const state: RetireState = { env: 'live', builds: ask.builds, done: {} };
    const saved: string[] = [];
    const first = await applyPlan(post, health, async (ms) => void slept.push(ms), plan, ask, state, (s) => saved.push(JSON.stringify(s)));
    expect(calls).toEqual(['aOne00000', 'aTwo00000']);
    expect(slept).toEqual([1500, 3000]);
    expect(first.stopped).toMatch(/health took 5000 ms/);
    expect(Object.keys(JSON.parse(saved.at(-1)!).done)).toEqual(['aOne00000:softcore', 'aTwo00000:softcore']);
    // The same command later: the two done passed by, the rest asked, --limit holding it to one.
    healthMs = 50;
    const second = await applyPlan(post, async () => ({ ok: true, ms: 50 }), async (ms) => void slept.push(ms), plan, { ...ask, limit: 1 }, state, () => {});
    expect(calls).toEqual(['aOne00000', 'aTwo00000', 'aThree000']);
    expect(second.stopped).toMatch(/--limit 1/);
  });

  it('never sends a call again that went unanswered: it stops, names it, and the next session asks it again', async () => {
    const calls: string[] = [];
    const post: Post = async (_path, body) => {
      calls.push(String(body.account));
      return body.account === 'aTwo00000' && calls.length < 3 ? null : { status: 200, body: { retired: [] }, ms: 10 };
    };
    const state: RetireState = { env: 'live', builds: ask.builds, done: {} };
    const first = await applyPlan(post, async () => ({ ok: true, ms: 10 }), async () => {}, plan, ask, state, () => {});
    expect(calls).toEqual(['aOne00000', 'aTwo00000']);
    expect(first.stopped).toMatch(/aTwo00000:softcore didn't answer/);
    expect(state.unknown).toBe('aTwo00000:softcore');
    const second = await applyPlan(post, async () => ({ ok: true, ms: 10 }), async () => {}, plan, ask, state, () => {});
    expect(calls).toEqual(['aOne00000', 'aTwo00000', 'aTwo00000', 'aThree000', 'aFour0000']);
    expect(second.stopped).toBeNull();
    expect(state.unknown).toBeUndefined();
  });

  it('dry-runs the queue page by page, counting by rule, build, kind and reason, and stops where the server slows', async () => {
    const pages = [
      { jobs: [{ job: 'aA:softcore:r1:1', account: 'aA', mode: 'softcore', run: 'r1', reason: 'climb', build: 'b1', kind: 'terror', cls: 'amazon', tier: 300, rule: 'retire' }, { job: 'aB:softcore:r2:1', account: 'aB', mode: 'softcore', run: 'r2', reason: 'flagged', build: 'b1', kind: 'run', cls: 'amazon', tier: null, rule: 'account' }], next: 'aB:softcore:r2:1' },
      { jobs: [{ job: 'aC:softcore:r3:1', account: 'aC', mode: 'softcore', run: 'r3', reason: 'climb', build: 'b2', kind: 'terror', cls: 'druid', tier: 300, rule: 'retire' }], next: null },
    ];
    const afters: string[] = [];
    const post: Post = async (_path, body) => {
      afters.push(String(body.after));
      return { status: 200, body: pages[afters.length - 1], ms: 10 };
    };
    const plan2 = await dryRun(post, async () => ({ ok: true, ms: 10 }), async () => {}, { builds: ['b1', 'b2'], reason: 'r', keep: [] });
    expect(afters).toEqual(['', 'aB:softcore:r2:1']);
    expect(plan2).toMatchObject({ total: 3, byRule: { retire: 2, account: 1 }, byBuild: { b1: { retire: 1, account: 1 }, b2: { retire: 1 } }, byReason: { climb: { retire: 2 }, flagged: { account: 1 } } });
    expect(plan2.objects).toEqual([
      { account: 'aA', mode: 'softcore', jobs: 1 },
      { account: 'aC', mode: 'softcore', jobs: 1 },
    ]);
    await expect(dryRun(post, async () => ({ ok: true, ms: 9000 }), async () => {}, { builds: ['b1'], reason: 'r', keep: [] })).rejects.toThrow(/health took 9000 ms/);
  });
});
