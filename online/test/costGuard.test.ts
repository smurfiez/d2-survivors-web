// Work refused before it's done, for copies of the game (HOR-9409, costGuard.ts): a browser page on another origin
// calling /v1/, and a new run from a client that says it's another app's copy. Each counted at `count` (the default)
// and answered as before; refused at `enforce` before any D1 or account object is asked; never with the switch `off`.
// The kits' own: playerReplays.test.ts ("who may fetch a kit").
import { describe, expect, it, vi } from 'vitest';
import { FOREIGN_MESSAGE, outcomeOf, routeClass, switchOf } from '../src/costGuard.ts';
import { d1Of } from '../src/d1Retry.ts';
import { checkAlerts, countAnswer, countRoute, flushAnswers, measure, ROUTE_KEYS_MOST } from '../src/opsCheck.ts';
import { signIn, testServer } from './fakes.ts';

const OTHER = 'https://play.d2survivors.example';
const agent = (name: string, electron: string) => `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ${name}/20261204.1 Chrome/152.0.7977.149 Electron/${electron} Safari/537.36`;

/** The counts by route class and outcome, flushed. */
async function counts(s: ReturnType<typeof testServer>) {
  await flushAnswers(s.env, s.now, true);
  return s.db.prepare('SELECT class, outcome, SUM(n) AS n FROM route_minutes GROUP BY class, outcome ORDER BY class, outcome').all() as { class: string; outcome: string; n: number }[];
}

/** A server with HOR-9409's switches as given. */
const watched = (env: Record<string, string> = {}) => testServer(env);

describe('the switches (HOR-9409)', () => {
  it('read off, count or enforce, any case; anything else is the fallback', () => {
    expect(switchOf(undefined, 'count')).toBe('count');
    expect(switchOf(' Enforce ', 'count')).toBe('enforce');
    expect(switchOf('OFF', 'count')).toBe('off');
    expect(switchOf('refuse', 'count')).toBe('count');
  });

  it('class every route the counts know, and nothing of who called', () => {
    expect(routeClass('/v1/run/softcore/start')).toBe('run-start');
    expect(routeClass('/v1/run/hardcore/batch')).toBe('run-play');
    expect(routeClass('/v1/run/hardcore/tail')).toBe('run-play');
    expect(routeClass('/v1/run/softcore/end')).toBe('run-end');
    expect(routeClass('/v1/run/softcore')).toBe('run-read');
    expect(routeClass('/v1/lb/softcore/amazon')).toBe('board');
    expect(routeClass('/v1/replays/kit/20261120.1')).toBe('replay-kit');
    expect(routeClass('/v1/replays/lease')).toBe('replay-lease');
    expect(routeClass('/v1/save/softcore')).toBe('save');
    expect(routeClass('/auth/google/start')).toBe('auth');
    expect(routeClass('/v1/auth/email/code')).toBe('auth');
    expect(routeClass('/v1/notice')).toBe('notice');
    expect(routeClass('/health')).toBe('other');
    expect(outcomeOf('replay-kit', 404, 'no_kit')).toBe('kit-refused');
    expect(outcomeOf('board', 403, 'forbidden_origin', true)).toBe('refused-origin');
    expect(outcomeOf('auth', 403, 'forbidden_origin')).toBe('refused-session-origin');
    expect(outcomeOf('run-start', 403, 'official_app_needed')).toBe('refused-foreign');
    expect(outcomeOf('save', 200, null)).toBe('ok');
    expect(outcomeOf('save', 503, 'closed')).toBe('error');
  });
});

describe('a browser page on another origin (ORIGIN_EARLY)', () => {
  it('at count (unset): answered as before, counted as one it would refuse', async () => {
    const s = watched();
    const answer = await s.call('GET', '/v1/lb/softcore/amazon', { headers: { origin: OTHER } });
    expect(answer.status).not.toBe(403);
    expect(answer.headers.get('access-control-allow-origin')).toBeNull();
    // No such board here: a 404, so one the switch would refuse that was refused anyway.
    expect(await counts(s)).toContainEqual({ class: 'board', outcome: 'would-origin-rejected', n: 1 });
  });

  it('at enforce: refused before D1 or any account object is asked, GET or POST', async () => {
    const s = watched({ ORIGIN_EARLY: 'enforce' });
    const { body } = await signIn(s, 'p@example.com', { session: 'bearer' });
    const prepare = vi.spyOn(s.env.DB, 'prepare');
    const ask = vi.spyOn(s.env.ACCOUNTS, 'get');
    for (const [method, path] of [['GET', '/v1/lb/softcore/amazon'], ['GET', '/v1/notice'], ['POST', '/v1/run/softcore/start'], ['GET', '/v1/replays/kit/20261120.1']] as const) {
      const answer = await s.call(method, path, { headers: { origin: OTHER, authorization: `Bearer ${body.session.token}` }, ...(method === 'POST' && { body: {} }) });
      expect(answer.status, path).toBe(403);
      expect(((await answer.json()) as { error: string }).error).toBe('forbidden_origin');
    }
    expect(prepare).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
    prepare.mockRestore();
    expect(await counts(s)).toEqual(expect.arrayContaining([{ class: 'board', outcome: 'refused-origin', n: 1 }, { class: 'run-start', outcome: 'refused-origin', n: 1 }]));
  });

  it('at enforce: never a call with no Origin (the desktop app, tools), an allowed one, the sign-in pages, a preflight or /health', async () => {
    const s = watched({ ORIGIN_EARLY: 'enforce' });
    // Answered as the boards answer it (no such board here), never refused for its origin.
    expect((await s.call('GET', '/v1/lb/softcore/amazon')).status).not.toBe(403);
    expect((await s.call('GET', '/v1/lb/softcore/amazon', { headers: { origin: 'https://d2survivors.example' } })).status).not.toBe(403);
    expect((await s.call('GET', '/v1/lb/softcore/amazon', { headers: { origin: 'http://localhost:5173' } })).status).not.toBe(403);
    expect((await s.call('GET', '/health', { headers: { origin: OTHER } })).status).toBe(200);
    const signInPage = await s.call('GET', '/auth/google/start?to=https%3A%2F%2Fd2survivors.example%2F', { headers: { origin: OTHER } });
    expect(((await signInPage.clone().json().catch(() => ({}))) as { error?: string }).error).not.toBe('forbidden_origin');
    // A preflight answers as ever: refused for another origin, allowed for ours.
    expect((await s.call('OPTIONS', '/v1/lb/softcore/amazon', { headers: { origin: OTHER } })).status).toBe(403);
    expect((await s.call('OPTIONS', '/v1/lb/softcore/amazon', { headers: { origin: 'https://d2survivors.example' } })).status).toBe(204);
  });

  it('at off: nothing refused, nothing counted as it', async () => {
    const s = watched({ ORIGIN_EARLY: 'off' });
    expect((await s.call('GET', '/v1/lb/softcore/amazon', { headers: { origin: OTHER } })).status).not.toBe(403);
    expect((await counts(s)).filter((c) => c.outcome.endsWith('-origin'))).toEqual([]);
  });
});

describe("a new run from a client that says it's another app's copy (FOREIGN_RUNS)", () => {
  async function player(s: ReturnType<typeof watched>) {
    const { body } = await signIn(s, 'p@example.com', { session: 'bearer' });
    return { authorization: `Bearer ${body.session.token}` };
  }

  it("at enforce: its integrity note or its User-Agent refused with the official app's line, the note's account marked so its save is refused too", async () => {
    const s = watched({ FOREIGN_RUNS: 'enforce' });
    const auth = await player(s);
    const marks = () => (s.db.prepare("SELECT COUNT(*) AS n FROM moderation WHERE action = 'foreign-app'").get() as { n: number }).n;
    const start = (headers: Record<string, string>, integrity?: unknown) => s.call('POST', '/v1/run/softcore/start', { headers: { ...auth, ...headers }, body: { ...(integrity !== undefined && { integrity }) } });
    const save = async (agentIs?: string) => (await s.call('GET', '/v1/save/softcore', { headers: { ...auth, 'x-d2s-build': 'dev', ...(agentIs && { 'user-agent': agentIs }) } })).status;
    const foreign = { asar: 'foreign', page: [] };
    const ask = vi.spyOn(s.env.ACCOUNTS, 'get');
    expect((await start({ 'user-agent': agent('AnotherSurvivors', '45.5.0') })).status).toBe(403);
    // Our own app's User-Agent with a foreign note (its file renamed): refused, nothing marked.
    expect((await start({ 'user-agent': agent('D2Survivors', '44.7.1') }, foreign)).status).toBe(403);
    expect(ask).not.toHaveBeenCalled();
    expect(marks()).toBe(0);
    expect(await save()).toBe(200);
    const byNote = await start({}, foreign);
    expect(byNote.status).toBe(403);
    expect(await byNote.json()).toMatchObject({ error: 'official_app_needed', message: FOREIGN_MESSAGE });
    expect(marks()).toBe(1);
    expect(await save()).toBe(403);
    expect(await save(agent('D2Survivors', '44.7.1'))).toBe(200);
    expect((await counts(s)).filter((c) => c.class === 'run-start')).toEqual([{ class: 'run-start', outcome: 'refused-foreign', n: 3 }]);
  });

  it("at enforce: never our app or the beta's, a browser's page, or a run already under way", async () => {
    const s = watched({ FOREIGN_RUNS: 'enforce' });
    const auth = await player(s);
    const notRefused = async (path: string, headers: Record<string, string>, body: unknown = {}) => {
      const answer = await s.call('POST', path, { headers: { ...auth, ...headers }, body });
      return ((await answer.json().catch(() => ({}))) as { error?: string }).error !== 'official_app_needed';
    };
    expect(await notRefused('/v1/run/softcore/start', { 'user-agent': agent('D2Survivors', '44.7.1') })).toBe(true);
    expect(await notRefused('/v1/run/softcore/start', { 'user-agent': agent('D2SurvivorsBeta', '44.7.1') })).toBe(true);
    expect(await notRefused('/v1/run/softcore/start', { 'user-agent': agent('SomeBrowser', '45.5.0'), origin: 'https://d2survivors.example' })).toBe(true);
    for (const path of ['/v1/run/softcore/batch', '/v1/save/softcore/actions', '/v1/place']) expect(await notRefused(path, { 'user-agent': agent('D2Survivors', '44.7.1') })).toBe(true);
  });

  it('at count: counted as one it would refuse, and asked of its object as before', async () => {
    const s = watched({ FOREIGN_RUNS: 'count' });
    const auth = await player(s);
    const ask = vi.spyOn(s.env.ACCOUNTS, 'get');
    const answer = await s.call('POST', '/v1/run/softcore/start', { headers: auth, body: { integrity: { asar: 'foreign', page: [] } } });
    expect(((await answer.json()) as { error?: string }).error).not.toBe('official_app_needed');
    expect(ask).toHaveBeenCalled();
    // Counted once answered, by what came of the start.
    expect((await counts(s)).filter((c) => c.class === 'run-start' && c.outcome.startsWith('would-foreign')).map((c) => c.n)).toEqual([1]);
  });
});

describe('the counts (route_minutes)', () => {
  it('hold a minute, a class, an outcome, a count and bytes: nothing of who called', async () => {
    const s = watched();
    await s.call('GET', '/v1/notice');
    await s.call('GET', '/v1/notice');
    const columns = (s.db.prepare('PRAGMA table_info(route_minutes)').all() as { name: string }[]).map((c) => c.name);
    expect(columns).toEqual(['minute', 'class', 'outcome', 'n', 'bytes', 'sized']);
    expect(await counts(s)).toContainEqual({ class: 'notice', outcome: 'ok', n: 2 });
  });
});

describe("the two controls that answer forbidden_origin, counted apart (HOR-9409's review)", () => {
  it("a cookie session's write from another origin is refused-session-origin, never ORIGIN_EARLY's, with the switch off", async () => {
    const s = watched({ ORIGIN_EARLY: 'off' });
    const { cookie } = await signIn(s);
    const answer = await s.call('POST', '/v1/auth/sign-out', { headers: { cookie, origin: OTHER } });
    expect(answer.status).toBe(403);
    expect(((await answer.json()) as { error: string }).error).toBe('forbidden_origin');
    const all = await counts(s);
    expect(all).toContainEqual({ class: 'auth', outcome: 'refused-session-origin', n: 1 });
    expect(all.filter((c) => c.outcome === 'refused-origin' || c.outcome.startsWith('would-'))).toEqual([]);
  });

  it('at count: each call another origin sent counted by what came of it, sizes only where the answer said them', async () => {
    const s = watched();
    const { cookie } = await signIn(s);
    await s.call('POST', '/v1/auth/sign-out', { headers: { cookie, origin: OTHER } });
    await s.call('GET', '/v1/notice', { headers: { origin: OTHER } });
    await s.call('GET', '/v1/no-such-call', { headers: { origin: OTHER } });
    await flushAnswers(s.env, s.now, true);
    const rows = s.db.prepare("SELECT class, outcome, n, sized FROM route_minutes WHERE outcome LIKE 'would-%' OR outcome LIKE 'refused-%origin' ORDER BY class, outcome").all();
    expect(rows).toEqual([
      { class: 'auth', outcome: 'refused-session-origin', n: 1, sized: 0 },
      { class: 'auth', outcome: 'would-origin-session', n: 1, sized: 0 },
      { class: 'notice', outcome: 'would-origin', n: 1, sized: 0 },
      { class: 'other', outcome: 'would-origin-rejected', n: 1, sized: 0 },
    ]);
  });

  it("a size the answer says is counted with it; none said is unknown, never a zero", async () => {
    const s = watched();
    countAnswer(s.env, 200, null, s.now);
    countRoute(s.env, 'board', 'ok', 120, s.now);
    countRoute(s.env, 'board', 'ok', null, s.now);
    countRoute(s.env, 'board', 'ok', 0, s.now);
    await flushAnswers(s.env, s.now, true);
    expect(s.db.prepare("SELECT n, bytes, sized FROM route_minutes WHERE class = 'board'").get()).toEqual({ n: 3, bytes: 120, sized: 2 });
  });
});

describe("a run start both switches would refuse (HOR-9409's second review)", () => {
  it('is counted under each, by what came of it, and once as their overlap', async () => {
    const s = watched({ FOREIGN_RUNS: 'count' });
    const { body } = await signIn(s, 'p@example.com', { session: 'bearer' });
    await s.call('POST', '/v1/run/softcore/start', { headers: { authorization: `Bearer ${body.session.token}`, origin: OTHER }, body: { integrity: { asar: 'foreign', page: [] } } });
    const all = await counts(s);
    const would = all.filter((c) => c.class === 'run-start' && c.outcome.startsWith('would-'));
    expect(would.map((c) => c.outcome).sort()).toEqual(expect.arrayContaining(['would-both']));
    expect(would.filter((c) => c.outcome.startsWith('would-origin')).length).toBe(1);
    expect(would.filter((c) => c.outcome.startsWith('would-foreign')).length).toBe(1);
    expect(would.find((c) => c.outcome === 'would-both')!.n).toBe(1);
  });
});

describe("the route counts' minutes and their isolation (HOR-9409's review)", () => {
  const MIN = 60_000;
  const byMinute = (s: ReturnType<typeof watched>) =>
    s.db.prepare("SELECT minute, n, bytes FROM route_minutes WHERE class = 'board' ORDER BY minute").all() as { minute: number; n: number; bytes: number }[];

  it('a quiet five-minute flush spreads the calls over their own minutes, totals and bytes kept', async () => {
    const s = watched();
    const t0 = Math.floor(s.now / MIN) * MIN;
    countAnswer(s.env, 200, null, t0);
    for (const [at, bytes] of [[t0, 100], [t0 + 30_000, 50], [t0 + MIN - 1, 1], [t0 + MIN, 7], [t0 + 4 * MIN + 59_000, 3]] as const) countRoute(s.env, 'board', 'ok', bytes, at);
    // Not yet: quiet, under QUIET_FLUSH_MS.
    await flushAnswers(s.env, t0 + 4 * MIN);
    expect(byMinute(s)).toEqual([]);
    await flushAnswers(s.env, t0 + 5 * MIN);
    const m = t0 / MIN;
    expect(byMinute(s)).toEqual([
      { minute: m, n: 3, bytes: 151 },
      { minute: m + 1, n: 1, bytes: 7 },
      { minute: m + 4, n: 1, bytes: 3 },
    ]);
    // The answers as before: all on the flush's minute.
    expect(s.db.prepare('SELECT minute, answers FROM answer_minutes').all()).toEqual([{ minute: m + 5, answers: 1 }]);
  });

  it("an error's one-minute flush, and a forced one, each keep their calls' minutes; flushed again, nothing counted twice", async () => {
    const s = watched();
    const t0 = Math.floor(s.now / MIN) * MIN;
    countAnswer(s.env, 500, 'internal', t0);
    countRoute(s.env, 'board', 'error', 0, t0 + 10_000);
    await flushAnswers(s.env, t0 + MIN);
    countAnswer(s.env, 200, null, t0 + MIN + 5_000);
    countRoute(s.env, 'board', 'ok', 9, t0 + MIN + 5_000);
    countRoute(s.env, 'board', 'ok', 1, t0 + 2 * MIN);
    await flushAnswers(s.env, t0 + 2 * MIN + 1, true);
    await flushAnswers(s.env, t0 + 3 * MIN, true);
    const m = t0 / MIN;
    expect(byMinute(s)).toEqual([
      { minute: m, n: 1, bytes: 0 },
      { minute: m + 1, n: 1, bytes: 9 },
      { minute: m + 2, n: 1, bytes: 1 },
    ]);
  });

  it('calls at once around a minute boundary each land in their own', async () => {
    const s = watched();
    const t0 = Math.floor(s.now / MIN) * MIN + MIN;
    countAnswer(s.env, 200, null, t0 - 1);
    await Promise.all([s.call('GET', '/v1/notice'), s.call('GET', '/v1/notice')]);
    for (const at of [t0 - 2, t0 - 1, t0, t0 + 1]) countRoute(s.env, 'board', 'ok', 1, at);
    await flushAnswers(s.env, t0 + 1, true);
    expect(byMinute(s)).toEqual([
      { minute: t0 / MIN - 1, n: 2, bytes: 2 },
      { minute: t0 / MIN, n: 2, bytes: 2 },
    ]);
  });

  it('with route_minutes gone (an update before its migration), the answers and the error alert are counted as ever, the route counts let go once', async () => {
    const s = watched({ ALERT_ERROR_LEAST: '1' });
    s.db.exec('DROP TABLE route_minutes');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (let i = 0; i < 3; i++) countAnswer(s.env, 500, 'internal', s.now);
    countAnswer(s.env, 200, null, s.now);
    countRoute(s.env, 'board', 'error', 0, s.now);
    await flushAnswers(s.env, s.now, true);
    expect(s.db.prepare('SELECT answers, errors FROM answer_minutes').all()).toEqual([{ answers: 4, errors: 3 }]);
    expect((await measure(s.env, s.now)).find((f) => f.name === 'errors')).toMatchObject({ firing: true });
    // The alert check goes on, its stamp and the answers' prune written.
    await expect(checkAlerts(s.env, s.now, (async () => new Response('{}')) as unknown as typeof fetch)).resolves.toBeTruthy();
    expect(errors.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('route'))).toHaveLength(2);
    expect(errors.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('answers uncounted') || l.includes('stamp unwritten'))).toEqual([]);
    // Back: none of the counts let go come again; new ones are written.
    s.db.exec('CREATE TABLE route_minutes (minute INTEGER NOT NULL, class TEXT NOT NULL, outcome TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0, sized INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (minute, class, outcome))');
    await flushAnswers(s.env, s.now, true);
    expect(byMinute(s)).toEqual([]);
    countAnswer(s.env, 200, null, s.now);
    countRoute(s.env, 'board', 'ok', 5, s.now);
    await flushAnswers(s.env, s.now, true);
    expect(byMinute(s)).toEqual([{ minute: Math.floor(s.now / MIN), n: 1, bytes: 5 }]);
    errors.mockRestore();
  });

  it('a failed route write leaves the answers written and is never retried', async () => {
    const s = watched();
    const batch = vi.spyOn(d1Of(s.env.DB), 'batch').mockRejectedValueOnce(new Error('D1 busy'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    countAnswer(s.env, 200, null, s.now);
    countRoute(s.env, 'board', 'ok', 1, s.now);
    await flushAnswers(s.env, s.now, true);
    expect(s.db.prepare('SELECT answers FROM answer_minutes').all()).toEqual([{ answers: 1 }]);
    batch.mockRestore();
    await flushAnswers(s.env, s.now, true);
    expect(byMinute(s)).toEqual([]);
    errors.mockRestore();
  });

  it(`holds at most ROUTE_KEYS_MOST keys between flushes, and writes them all in statements of 20 rows`, async () => {
    const s = watched();
    const t0 = Math.floor(s.now / MIN) * MIN;
    countAnswer(s.env, 200, null, t0);
    for (let i = 0; i < ROUTE_KEYS_MOST + 50; i++) countRoute(s.env, 'board', 'ok', 1, t0 + i * MIN);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    await flushAnswers(s.env, t0, true);
    expect(s.db.prepare("SELECT COUNT(*) AS rows, SUM(n) AS n FROM route_minutes WHERE class = 'board'").get()).toEqual({ rows: ROUTE_KEYS_MOST, n: ROUTE_KEYS_MOST });
    expect(errors.mock.calls.some((c) => String(c[0]).includes('dropped at 2000 keys: 50'))).toBe(true);
    errors.mockRestore();
  });
});

describe('play from a copy of the game by its User-Agent (FOREIGN_RUNS, HOR-9404)', () => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
  const ANDROID = 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';
  const refused = async (s: ReturnType<typeof watched>, method: 'GET' | 'POST', path: string, ua: string) => {
    const answer = await s.call(method, path, { headers: { 'user-agent': ua }, ...(method === 'POST' && { body: {} }) });
    return ((await answer.json().catch(() => ({}))) as { error?: string }).error === 'official_app_needed';
  };

  it('refuses every play call at the door, unset; none of our app, and nothing where it is off or count', async () => {
    const s = watched();
    const ask = vi.spyOn(s.env.ACCOUNTS, 'get');
    for (const ua of [IPHONE, ANDROID, agent('AnotherSurvivors', '45.5.0'), agent('AnotherSurvivors', '44.7.1'), agent('D2Survivors', '43.8.6')]) {
      for (const path of ['/v1/run/softcore/start', '/v1/run/hardcore/batch', '/v1/save/softcore/actions', '/v1/replays/lease', '/v1/place', '/v1/claim']) expect(await refused(s, 'POST', path, ua)).toBe(true);
      for (const path of ['/v1/save/softcore', '/v1/save/hardcore?copy=1', '/v1/run/softcore']) expect(await refused(s, 'GET', path, ua)).toBe(true);
    }
    expect(ask).not.toHaveBeenCalled();
    expect(await refused(s, 'POST', '/v1/run/softcore/start', agent('D2Survivors', '44.7.1'))).toBe(false);
    for (const off of ['off', 'count']) expect(await refused(watched({ FOREIGN_RUNS: off }), 'POST', '/v1/run/softcore/start', IPHONE)).toBe(false);
  });

  it("leaves a phone the website's boards and the notice", async () => {
    const s = watched();
    for (const path of ['/v1/lb/softcore', '/v1/notice']) expect(await refused(s, 'GET', path, IPHONE)).toBe(false);
  });
});
