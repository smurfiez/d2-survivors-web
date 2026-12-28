// The alerts (HOR-7538: alerts.ts, opsCheck.ts; HOR-7874: the players-blocked ones): each forced and seen to
// fire, sent once as it starts, again after `remind-hours` and once as it clears; the players-blocked ones to the
// owner's email (ALERT_BLOCKED_TO), the rest where ALERT_TO says (the log, a webhook, an email), a dial at 0 the drill's
// and the log's, a reminder taking them all in one email, a flap the same incident; the Worker's crons; the admin calls and the staging drill's dials at 0.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALERTS, BLOCKED, BLOCKING, alertDials, clearingNow, deliver, firingNow, raise, setAlertDial, type Finding, type Note } from '../src/alerts.ts';
import worker, { handle } from '../src/index.ts';
import { RESEND_FROM, RESEND_URL } from '../src/mail.ts';
import { BOX_DOWN_KEY, CHECK_CRON, checkAlerts, countAnswer, flushAnswers, measure } from '../src/opsCheck.ts';
import { JUDGED_KEY, noteJudged } from '../src/replayCost.ts';
import { SPARE_WAIT_MOST_MS, TOP_PLACES } from '../src/replayRules.ts';
import { askGate } from '../src/gate.ts';
import { fakeBucket, fakeTables, signIn, testServer } from './fakes.ts';

const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const MIN = 60_000;
const HOUR = 3_600_000;
const admin = { authorization: `Bearer ${ADMIN_KEY}` };
/** The owner's email for the players-blocked alerts, as staging's wrangler.toml and its secret set it. */
const OWNER = { ALERT_BLOCKED_TO: 'email', ALERT_EMAIL: 'owner@example.com' };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A test server with the admin key, its log lines kept quiet and caught. */
function setUp(overrides: Parameters<typeof testServer>[0] = {}) {
  const s = testServer({ ADMIN_KEY, ...overrides });
  const errors: string[] = [];
  const logs: string[] = [];
  vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void errors.push(a.map(String).join(' ')));
  vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(' ')));
  /** The alerts emailed (the sign-in codes apart). */
  const mailed = () => s.sent.filter((m) => (m.from as { name?: string }).name === 'D2 Survivors alerts');
  return { s, errors, logs, mailed };
}

const named = (findings: Finding[], name: string) => findings.find((f) => f.name === name);
const firing = (findings: Finding[]) => findings.filter((f) => f.firing).map((f) => f.name).sort();
const states = (notes: Note[]) => notes.map((n) => [n.name, n.state, !!n.blocked]);
/** A fetch that must not be called. */
const noFetch = (() => {
  throw new Error('nothing is sent anywhere');
}) as unknown as typeof fetch;

/** A replay job waiting, as noteSent keeps it. */
function waiting(s: ReturnType<typeof testServer>) {
  const insert = s.db.prepare('INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent, reason) VALUES (?, ?, 0, ?, ?, ?, ?, ?)');
  return (job: string, reason: string | null, priority: number, askedAgo: number) => insert.run(job, `acc-${job}`, 'softcore', priority, s.now - askedAgo, s.now - askedAgo, reason);
}

/** A Terror clear on D1's boards, "being checked" or not, that ended `ago` ms before now. */
function boardRun(s: ReturnType<typeof testServer>) {
  const insert = s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, row, record) VALUES (?, 'a', 'p', 'softcore', 2, 'sorceress', 1, 0, 60, ?, ?, '{}', '{}')");
  return (id: string, ago: number, proof = 'checking') => insert.run(id, s.now - ago, proof);
}

describe('each alert, forced', () => {
  it('nothing fires on a quiet server', async () => {
    const { s } = setUp();
    const { findings, notes } = await checkAlerts(s.env, s.now, noFetch);
    expect(findings.map((f) => f.name).sort()).toEqual(['checking', 'containers', 'door', 'errors', 'place-waiting', 'queue-jobs', 'queue-oldest', 'queue-stuck', 'refusals', 'starts-refused', 'gapped-runs', 'outside-script', 'save-missing'].sort());
    expect(firing(findings)).toEqual([]);
    expect(notes).toEqual([]);
  });

  it('errors: the share of server errors over the window, the 5xx the owner chose not counted, the answers added once a minute', async () => {
    const { s } = setUp({ ALERT_ERROR_LEAST: '20' });
    for (let i = 0; i < 30; i++) expect((await s.call('GET', '/health')).status).toBe(200);
    // Not yet added: an isolate adds what it counted once a minute.
    await flushAnswers(s.env, s.now);
    expect(named(await measure(s.env, s.now), 'errors')).toMatchObject({ firing: false, value: 0 });
    // Shut is the owner's 503, not a fault.
    const { body } = await signIn(s, 'ops@example.com', { session: 'bearer' });
    const auth = { authorization: `Bearer ${body.session.token}` };
    await s.call('POST', '/v1/admin/shut', { headers: admin, body: { shut: true, reason: 'the test' } });
    expect((await s.call('POST', '/v1/place', { headers: auth })).status).toBe(503);
    await s.call('POST', '/v1/admin/shut', { headers: admin, body: { shut: false, reason: 'the test' } });
    s.advance(61_000);
    await flushAnswers(s.env, s.now);
    expect(named(await measure(s.env, s.now), 'errors')).toMatchObject({ firing: false, value: 0 });
    // The account objects fail: each load is an unhandled error, a 500. (A failing gate lets players in, HOR-7725: the
    // door's alert says it.)
    s.env.ACCOUNTS = { idFromName: () => ({}), get: () => ({ fetch: async () => { throw new Error('the objects are down'); } }) } as unknown as DurableObjectNamespace;
    for (let i = 0; i < 3; i++) expect((await s.call('GET', '/v1/save/softcore', { headers: { ...auth, 'x-d2s-build': 'dev' } })).status).toBe(500);
    s.advance(61_000);
    await flushAnswers(s.env, s.now);
    const errors = named(await measure(s.env, s.now), 'errors')!;
    expect(errors.firing).toBe(true);
    expect(errors.value).toBeGreaterThan(0.02);
    expect(errors.line).toMatch(/server errors \d+(\.\d)?% of \d+ answers in the last 15 min \(3;/);
    // Past the window, gone.
    s.advance(16 * 60_000);
    expect(named(await measure(s.env, s.now), 'errors')).toMatchObject({ firing: false });
  });

  it('errors: a body cut off mid-upload is the client closing, a 499, not a server error (HOR-8536)', async () => {
    const { s, errors } = setUp({ ALERT_ERROR_LEAST: '1' });
    // The first chunk arrives, then the connection drops, as workerd reads it: "Network connection lost".
    const body = new ReadableStream<Uint8Array>({
      start: (c) => c.enqueue(new TextEncoder().encode('{"address":"a@exa')),
      pull: (c) => c.error(new Error('Network connection lost.')),
    });
    const cut = new Request('https://api-staging.d2survivors.example/v1/auth/email/code', { method: 'POST', headers: { 'content-type': 'application/json', 'x-d2s-build': '20261107.1', 'cf-connecting-ip': '203.0.113.7' }, body, duplex: 'half' } as RequestInit);
    const answer = await handle(cut, s.env, s.now);
    expect(answer.status).toBe(499);
    expect(await answer.json()).toMatchObject({ error: 'client_closed' });
    expect(errors.filter((e) => e.startsWith('unhandled'))).toEqual([]);
    await flushAnswers(s.env, s.now, true);
    expect(named(await measure(s.env, s.now), 'errors')).toMatchObject({ firing: false, value: 0 });
  });

  it('errors: a few calls with one error is no outage (error-least)', async () => {
    const { s } = setUp();
    for (let i = 0; i < 5; i++) countAnswer(s.env, 200, null, s.now);
    countAnswer(s.env, 500, 'internal', s.now);
    await flushAnswers(s.env, s.now, true);
    expect(named(await measure(s.env, s.now), 'errors')).toMatchObject({ firing: false });
    expect(named(await measure(s.env, s.now, { ...(await alertDials(s.env)), errorLeast: 5 }), 'errors')).toMatchObject({ firing: true });
  });

  it("the replay queue: its depth, and its oldest job's wait", async () => {
    const { s } = setUp({ ALERT_QUEUE_JOBS: '3' });
    const job = s.db.prepare('INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent) VALUES (?, ?, 0, ?, ?, ?, ?)');
    job.run('j1', 'a1', 'softcore', 500, s.now - 2 * HOUR, s.now - 2 * HOUR);
    job.run('j2', 'a1', 'softcore', 100, s.now - HOUR, s.now - HOUR);
    let found = await measure(s.env, s.now);
    expect(named(found, 'queue-jobs')).toMatchObject({ firing: false, value: 2 });
    expect(named(found, 'queue-oldest')).toMatchObject({ firing: false, value: 2 });
    job.run('j3', 'a2', 'hardcore', 100, s.now, s.now);
    s.advance(23 * HOUR);
    found = await measure(s.env, s.now);
    expect(named(found, 'queue-jobs')).toMatchObject({ firing: true, value: 3 });
    expect(named(found, 'queue-jobs')!.line).toContain('3 replays waiting for a verdict, 1 of them placing runs');
    expect(named(found, 'queue-oldest')).toMatchObject({ firing: true, value: 25 });
  });

  it('checking: by default any place "being checked" past half an hour fires it (HOR-7858)', async () => {
    const { s } = setUp();
    boardRun(s)('r1', 20 * MIN);
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ firing: false, value: 0 });
    s.advance(11 * 60_000);
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ firing: true, value: 1 });
  });

  it('checking: Terror clears "being checked" too long', async () => {
    const { s } = setUp({ ALERT_CHECKING_RUNS: '2', ALERT_CHECKING_HOURS: '3' });
    const run = boardRun(s);
    run('r1', 4 * HOUR);
    run('r2', 1 * HOUR);
    run('r3', 9 * HOUR, 'proven');
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ firing: false, value: 1 });
    s.advance(2 * HOUR);
    const checking = named(await measure(s.env, s.now), 'checking')!;
    expect(checking).toMatchObject({ firing: true, value: 2 });
    expect(checking.line).toContain('the oldest 6.0 h');
  });

  it('checking: runs of The Siege "being checked" too long count beside Terror clears, and name what they wait behind (HOR-8155)', async () => {
    // The Siege's board on (HOR-8821: the `siege-board` dial, off by default).
    const { s } = setUp({ ALERT_CHECKING_RUNS: '2', ALERT_CHECKING_HOURS: '3', REPLAY_SIEGE_BOARD: '1' });
    boardRun(s)('r1', 4 * HOUR);
    const siege = s.db.prepare("INSERT INTO siege_runs (id, account, player, mode, class, tier, kills, time, level, ended, proof) VALUES (?, 'a', 'p', 'softcore', 'sorceress', 300, 9000, 960, 90, ?, ?)");
    siege.run('s1', s.now - 7 * HOUR, 'checking');
    siege.run('s2', s.now - 1 * HOUR, 'checking');
    siege.run('s3', s.now - 9 * HOUR, 'proven');
    const checking = named(await measure(s.env, s.now), 'checking')!;
    expect(checking).toMatchObject({ firing: true, value: 2 });
    expect(checking.line).toMatch(/^1 Terror clears and 1 Siege run "being checked" over 3 h in a top 10, or 12 h below it, the oldest 7\.0 h/);
    // The Siege's alone fires it too.
    s.db.exec("UPDATE board_runs SET proof = 'proven'");
    s.advance(2 * HOUR);
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ firing: true, value: 2, line: expect.stringContaining('0 Terror clears and 2 Siege runs') });
    // Its board off (HOR-8821): nothing replays its places, so none of its rows counts.
    await s.call('POST', '/v1/admin/replays', { headers: { authorization: `Bearer ${ADMIN_KEY}` }, body: { actor: 'test', dial: 'siege-board', value: 0, reason: 'off' } });
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ firing: false, value: 0 });
  });

  it('checking: a run of The Siege placing 11 to 100 waits in spare room as a Terror clear does (HOR-8305 with HOR-8155)', async () => {
    const { s } = setUp({ REPLAY_SIEGE_BOARD: '1' });
    const siege = s.db.prepare("INSERT INTO siege_runs (id, account, player, mode, class, tier, kills, time, level, ended, proof) VALUES (?, ?, 'p', 'softcore', 'sorceress', ?, 9000, 960, 90, ?, ?)");
    // Ten proven runs by other players deeper than T300: a run to T300 would be the 11th.
    for (let i = 0; i < TOP_PLACES; i++) {
      s.db.prepare("INSERT INTO accounts (id, created, state) VALUES (?, 0, 'active')").run(`deep${i}`);
      siege.run(`d${i}`, `deep${i}`, 400 + i, 0, 'proven');
    }
    s.db.prepare("INSERT OR IGNORE INTO accounts (id, created, state) VALUES ('a', 0, 'active')").run();
    siege.run('s1', 'a', 300, s.now - 2 * HOUR, 'checking');
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ firing: false, value: 0 });
    s.advance(SPARE_WAIT_MOST_MS);
    const found = named(await measure(s.env, s.now), 'checking')!;
    expect(found).toMatchObject({ firing: true, value: 1 });
    expect(found.line).toContain('0 Terror clears and 1 Siege run');
    // One of the ten hidden since: the run is now in the top 10, counted after checking-hours.
    s.db.prepare("UPDATE siege_runs SET ended = ? WHERE id = 's1'").run(s.now - HOUR);
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ value: 0 });
    s.db.prepare("UPDATE siege_runs SET hidden = 1 WHERE id = 'd0'").run();
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ firing: true, value: 1 });
  });

  it('checking: a place 11 to 100 waits in spare room, counted only past SPARE_WAIT_MOST_MS (HOR-8305)', async () => {
    const { s } = setUp();
    // Ten proven clears faster than 60 s by other players: a clear of 60 s would be the 11th.
    for (let i = 0; i < TOP_PLACES; i++) {
      s.db.prepare("INSERT INTO accounts (id, created, state) VALUES (?, 0, 'active')").run(`fast${i}`);
      s.db.prepare("INSERT INTO board_runs (id, account, player, mode, tier, class, level, xp, time, ended, proof, row, record) VALUES (?, ?, 'q', 'softcore', 2, 'sorceress', 1, 0, ?, 0, 'proven', '{}', '{}')").run(`f${i}`, `fast${i}`, 50 + i);
    }
    boardRun(s)('r1', 2 * HOUR);
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ firing: false, value: 0 });
    s.advance(SPARE_WAIT_MOST_MS);
    const found = named(await measure(s.env, s.now), 'checking')!;
    expect(found).toMatchObject({ firing: true, value: 1 });
    expect(found.line).toContain(`or ${SPARE_WAIT_MOST_MS / HOUR} h below it`);
    // One of the ten hidden (refused since): the clear is now in the top 10, counted after checking-hours.
    s.db.prepare("UPDATE board_runs SET proof = 'checking', ended = ? WHERE id = 'r1'").run(s.now - HOUR);
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ value: 0 });
    s.db.prepare("UPDATE board_runs SET hidden = 1 WHERE id = 'f0'").run();
    expect(named(await measure(s.env, s.now), 'checking')).toMatchObject({ firing: true, value: 1 });
  });

  it('place-waiting: a place 11 to 100 in spare room is not counted till the sweep lifts it to a place\'s priority (HOR-8305)', async () => {
    const { s } = setUp();
    const job = waiting(s);
    job('s1', 'place', 125, 3 * HOUR);
    expect(named(await measure(s.env, s.now), 'place-waiting')).toMatchObject({ firing: false });
    s.db.prepare("UPDATE replay_waiting SET priority = 500 WHERE job = 's1'").run();
    expect(named(await measure(s.env, s.now), 'place-waiting')).toMatchObject({ firing: true, value: 180 });
  });

  it('place-waiting: a placing clear (or a locked hero) waiting for its replay past place-minutes; a job lifted from another reason, or the background, never (HOR-7874)', async () => {
    const { s } = setUp();
    const job = waiting(s);
    job('p1', 'place', 520, 19 * MIN);
    // A chain's job lifted to a place's priority after waiting two hours: left to `checking`, never a fresh clear.
    job('c1', 'chain', 599.5, 2 * HOUR);
    job('b1', 'background', 50, 5 * HOUR);
    let found = named(await measure(s.env, s.now), 'place-waiting')!;
    expect(found).toMatchObject({ firing: false, value: 0, threshold: 20 });
    expect(found.line).toBe('no placing clear waiting over 20 min for its replay.');
    s.advance(2 * MIN);
    found = named(await measure(s.env, s.now), 'place-waiting')!;
    expect(found).toMatchObject({ firing: true, value: 21 });
    expect(found.line).toBe('placing clears (or locked Hardcore heroes) waiting over 20 min for their replay: 1, the oldest 21 min (alert at 20 min).');
    // A locked Hardcore hero's tail, and a job from before reasons were kept at a place's priority, count too.
    job('t1', 'tail', 1000, 30 * MIN);
    job('n1', null, 500, 25 * MIN);
    expect(named(await measure(s.env, s.now), 'place-waiting')).toMatchObject({ firing: true, value: 30, line: expect.stringContaining('their replay: 3, the oldest 30 min') });
    // Judged: quiet.
    s.db.exec("DELETE FROM replay_waiting WHERE reason IS NULL OR reason IN ('place', 'tail')");
    expect(named(await measure(s.env, s.now), 'place-waiting')).toMatchObject({ firing: false });
  });

  it('queue-stuck: replays waiting past stuck-minutes and no verdict for as long; the background never (HOR-7874)', async () => {
    const { s } = setUp();
    const judged = () => s.db.prepare('SELECT at FROM notices WHERE key = ?').get(JUDGED_KEY);
    // No verdict stamped yet (a new environment): its clock starts at the first look.
    expect(named(await measure(s.env, s.now), 'queue-stuck')).toMatchObject({ firing: false, value: 0 });
    expect(judged()).toEqual({ at: s.now });
    const job = waiting(s);
    job('j1', 'sample', 100, 0);
    job('b1', 'background', 50, 5 * HOUR);
    s.advance(29 * MIN);
    expect(named(await measure(s.env, s.now), 'queue-stuck')).toMatchObject({ firing: false, value: 29 });
    s.advance(2 * MIN);
    const stuck = named(await measure(s.env, s.now), 'queue-stuck')!;
    expect(stuck).toMatchObject({ firing: true, value: 31, threshold: 30 });
    expect(stuck.line).toBe('replays waiting over 30 min: 1, and no verdict for 31 min (alert at 30 min of both).');
    // A verdict judged: moving again, the job waiting all the same.
    await noteJudged(s.env, s.now);
    expect(named(await measure(s.env, s.now), 'queue-stuck')).toMatchObject({ firing: false, value: 0 });
    s.advance(31 * MIN);
    expect(named(await measure(s.env, s.now), 'queue-stuck')).toMatchObject({ firing: true });
    // The background alone left: parked by design while the box is busy, never stuck.
    s.db.exec("DELETE FROM replay_waiting WHERE reason = 'sample'");
    expect(named(await measure(s.env, s.now), 'queue-stuck')).toMatchObject({ firing: false });
  });

  it("box-down: the replay box's /health failing for box-minutes, as the Worker reaches it, with its key; measured only where replays go to it (HOR-7874)", async () => {
    const { s } = setUp({ REPLAY_PLACE: 'url,containers', REPLAY_URL: 'https://replay.test/', REPLAY_KEY: 'box-key', REPLAYER: {} as DurableObjectNamespace });
    const asked: { url: string; auth: string | null }[] = [];
    let box: 'up' | 'down' | 'proxy' | 'broken' = 'up';
    const fetcher = (async (url: string, init: RequestInit) => {
      asked.push({ url: String(url), auth: new Headers(init.headers).get('authorization') });
      if (box === 'down') throw new TypeError('fetch failed');
      if (box === 'proxy') return new Response('<html>a page</html>', { status: 200 });
      if (box === 'broken') return new Response('no', { status: 502 });
      return Response.json({ packs: [], builds: [], full: true });
    }) as unknown as typeof fetch;
    const look = async () => named(await measure(s.env, s.now, undefined, fetcher), 'box-down')!;
    // Up, and full: it answers.
    expect(await look()).toMatchObject({ firing: false, value: 0, threshold: 10, line: 'the replay box answers its health check (alert at 10 min without).' });
    expect(asked).toEqual([{ url: 'https://replay.test/health', auth: 'Bearer box-key' }]);
    box = 'down';
    expect(await look()).toMatchObject({ firing: false, value: 0 });
    s.advance(5 * MIN);
    box = 'broken';
    expect(await look()).toMatchObject({ firing: false, value: 5 });
    // Something else answering there (a proxy's page) is the box down too.
    s.advance(5 * MIN);
    box = 'proxy';
    const down = await look();
    expect(down).toMatchObject({ firing: true, value: 10 });
    expect(down.line).toBe("the replay box has failed its health check for 10 min: its answer isn't the replay service's, Cloudflare's Containers taking its jobs meanwhile (alert at 10 min).");
    // It answers: quiet, and its clock gone.
    box = 'up';
    expect(await look()).toMatchObject({ firing: false, value: 0 });
    expect(s.db.prepare('SELECT * FROM notices WHERE key = ?').get(BOX_DOWN_KEY)).toBeUndefined();
    // Replays not going to a box: nothing asked, nothing measured.
    Object.assign(s.env, { REPLAY_PLACE: 'containers' });
    expect(named(await measure(s.env, s.now, undefined, noFetch), 'box-down')).toBeUndefined();
  });

  it('starts-refused: run starts refused for want of their simulation, counted as each is refused; an old build, which a reload gets past, never (HOR-7874)', async () => {
    const { s } = setUp({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']) });
    const { body } = await signIn(s, 'loop@example.com', { session: 'bearer' });
    const start = (data: string, build = 'dev') =>
      s.call('POST', '/v1/run/softcore/start', { headers: { authorization: `Bearer ${body.session.token}`, 'x-d2s-build': build }, body: { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data } });
    for (let i = 0; i < 2; i++) expect(await (await start('deadbeef')).json()).toMatchObject({ error: 'build_old', why: 'no_simulation' });
    expect(named(await measure(s.env, s.now), 'starts-refused')).toMatchObject({ firing: false, value: 2, threshold: 3 });
    expect((await start('deadbeef')).status).toBe(426);
    const refused = named(await measure(s.env, s.now), 'starts-refused')!;
    expect(refused).toMatchObject({ firing: true, value: 3 });
    expect(refused.line).toBe('run starts refused in the last 15 min: 3, for a build or game data the server holds no simulation for (alert at 3).');
    // Each counted by its game data in D1 (`refused_data`, 21 Nov), so which data players send is seen without the log.
    expect(s.db.prepare('SELECT data, build, count FROM refused_data').all()).toEqual([{ data: 'deadbeef', build: 'dev', count: 3 }]);
    // An old build's 426: the game reloads onto the new one.
    Object.assign(s.env, { MIN_BUILD: '20991231.1' });
    expect(await (await start('abc123', '20261107.1')).json()).toMatchObject({ error: 'build_old' });
    expect(named(await measure(s.env, s.now), 'starts-refused')).toMatchObject({ value: 3 });
    // Past the window, quiet.
    s.advance(16 * MIN);
    expect(named(await measure(s.env, s.now), 'starts-refused')).toMatchObject({ firing: false, value: 0 });
  });

  it("containers: today's seconds near the ceiling, the owner's ceiling or the setting's", async () => {
    const { s } = setUp({ REPLAY_CONTAINER_SECONDS_A_DAY: '100000' });
    const day = new Date(s.now).toISOString().slice(0, 10);
    s.db.prepare('INSERT INTO replay_days (day, seconds, jobs, held) VALUES (?, 79000, 900, 0)').run(day);
    expect(named(await measure(s.env, s.now), 'containers')).toMatchObject({ firing: false, value: 0.79 });
    s.db.prepare('UPDATE replay_days SET seconds = 81000, held = 4').run();
    const containers = named(await measure(s.env, s.now), 'containers')!;
    expect(containers).toMatchObject({ firing: true, value: 0.81 });
    expect(containers.line).toContain('81,000 of its 100,000 seconds (81%; 4 jobs held');
    // The owner's ceiling of 0 turns Containers off: nothing to be near.
    await s.call('POST', '/v1/admin/replays', { headers: admin, body: { dial: 'container-seconds', value: 0, reason: 'off' } });
    expect(named(await measure(s.env, s.now), 'containers')).toMatchObject({ firing: false });
  });

  it("door: players waiting at the cap's door, and a gate that doesn't answer", async () => {
    const { s } = setUp({ ALERT_DOOR_WAITING: '2' });
    await askGate(s.env.GATE!, { op: 'most', most: 1, now: s.now });
    for (const account of ['a1', 'a2', 'a3']) await askGate(s.env.GATE!, { op: 'enter', account, now: s.now });
    let door = named(await measure(s.env, s.now), 'door')!;
    expect(door).toMatchObject({ firing: true, value: 2 });
    expect(door.line).toContain('2 players waiting at the door, 1 online of the cap\'s 1');
    s.env.GATE = { idFromName: () => ({}), get: () => ({ fetch: async () => { throw new Error('gone'); } }) } as unknown as DurableObjectNamespace;
    door = named(await measure(s.env, s.now), 'door')!;
    expect(door).toMatchObject({ firing: true, value: -1 });
    expect(door.line).toContain("the cap's gate didn't answer: gone");
  });

  it('refusals: runs refused or accounts hidden by the replays within the hour, never a moderator\'s (HOR-7718)', async () => {
    const { s } = setUp();
    const log = s.db.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const refuse = (account: string, run: string, ago = 0) => log.run(s.now - ago, 'replays', 'refused', account, 'softcore', run, `run ${run} act 2: the world's checksum differs from batch 2's`);
    // A cheater: one account, a few runs. A moderator's hides and the replays' flags don't count.
    for (let i = 0; i < 4; i++) refuse('cheat', `r${i}`);
    log.run(s.now, 'owner', 'hide-account', 'x', null, null, 'by hand');
    log.run(s.now, 'replays', 'flag', 'y', 'softcore', 'r9', 'luck');
    expect(named(await measure(s.env, s.now), 'refusals')).toMatchObject({ firing: false, value: 4, threshold: 5 });
    // A second account the replays hid: two accounts in the hour fire it.
    log.run(s.now, 'replays', 'hide-account', 'desk', 'softcore', null, 'for a moderator: a silent end');
    const two = named(await measure(s.env, s.now), 'refusals')!;
    expect(two).toMatchObject({ firing: true, value: 4 });
    expect(two.line).toMatch(/^4 runs refused by their replays in the last hour, 2 accounts refused or hidden \(alert at 5 runs or 2 accounts\)\. .*look before any ban wave/);
    // An hour on, it clears; five runs of one account fire it alone.
    s.advance(HOUR + 1);
    expect(named(await measure(s.env, s.now), 'refusals')).toMatchObject({ firing: false, value: 0 });
    for (let i = 0; i < 5; i++) refuse('cheat', `s${i}`);
    expect(named(await measure(s.env, s.now), 'refusals')).toMatchObject({ firing: true, value: 5 });
    // The dials, the owner's: here 20 runs or 3 accounts.
    await s.call('POST', '/v1/admin/alerts', { headers: admin, body: { dial: 'refused-runs', value: 20, reason: 'x' } });
    expect(named(await measure(s.env, s.now), 'refusals')).toMatchObject({ firing: false, threshold: 20 });
  });

  it('outside-script: any run the server noted with an outside script within the hour fires it, by account id (HOR-8849)', async () => {
    const { s } = setUp();
    const log = (at: number, action: string, account: string, actor = 'server') => s.db.prepare('INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?, ?, ?, ?, ?, ?, ?)').run(at, actor, action, account, 'softcore', 'r', 'the test');
    log(s.now - 2 * 3_600_000, 'unpressed', 'aOld');
    log(s.now - 60_000, 'flag', 'aOther', 'replays');
    expect(named(await measure(s.env, s.now), 'outside-script')).toMatchObject({ firing: false, value: 0, threshold: 1 });
    log(s.now - 60_000, 'pressed-running', 'aWest');
    log(s.now - 30_000, 'unpressed', 'aWest');
    log(s.now - 10_000, 'quick-screens', 'aNext');
    const found = named(await measure(s.env, s.now), 'outside-script');
    expect(found).toMatchObject({ firing: true, value: 3 });
    expect(found?.line).toContain('3 runs of 2 accounts');
    expect(found?.line).toContain('aNext (1), aWest (2)');
  });

  it("gapped-runs: runs the server lost held batches of within the hour (HOR-8536)", async () => {
    const { s } = setUp();
    const log = (at: number) => s.db.prepare("INSERT INTO moderation (at, actor, action, account, mode, run, reason) VALUES (?, 'runs', 'gapped', 'a', 'softcore', 'r', 'the test')").run(at);
    for (let i = 0; i < 19; i++) log(s.now - 60_000);
    log(s.now - 2 * 3_600_000);
    expect(named(await measure(s.env, s.now), 'gapped-runs')).toMatchObject({ firing: false, value: 19, threshold: 20 });
    log(s.now);
    expect(named(await measure(s.env, s.now), 'gapped-runs')).toMatchObject({ firing: true, value: 20 });
  });

  it('a measure that fails is left out, its alert as it was', async () => {
    const { s, errors } = setUp();
    s.db.exec('DROP TABLE board_runs');
    const found = await measure(s.env, s.now);
    expect(named(found, 'checking')).toBeUndefined();
    expect(found).toHaveLength(12);
    expect(errors.some((e) => e.includes('[alerts] the runs being checked unmeasured'))).toBe(true);
  });
});

describe('sent once, again while it lasts, once as it clears', () => {
  it('a firing alert is sent as it starts, every remind-hours while it lasts, and once cleared', async () => {
    const { s, errors, logs } = setUp({ ALERT_QUEUE_JOBS: '1', ALERT_REMIND_HOURS: '6' });
    s.db.prepare("INSERT INTO replay_waiting (job, account, created, mode, priority, asked, sent) VALUES ('j1', 'a', 0, 'softcore', 100, ?1, ?1)").run(s.now);
    const jobs = (notes: Note[]) => notes.filter((n) => n.name === 'queue-jobs').map((n) => n.state);
    let { notes } = await checkAlerts(s.env, s.now, noFetch);
    expect(jobs(notes)).toEqual(['firing']);
    expect(JSON.parse(errors.find((e) => e.startsWith('{"alert":"queue-jobs"'))!)).toMatchObject({ alert: 'queue-jobs', state: 'firing', environment: 'staging', value: 1, threshold: 1 });
    s.advance(5 * 60_000);
    ({ notes } = await checkAlerts(s.env, s.now, noFetch));
    expect(notes).toEqual([]);
    s.advance(6 * HOUR);
    ({ notes } = await checkAlerts(s.env, s.now, noFetch));
    expect(jobs(notes)).toEqual(['still']);
    s.db.exec('DELETE FROM replay_waiting');
    s.advance(5 * 60_000);
    ({ notes } = await checkAlerts(s.env, s.now, noFetch));
    expect(jobs(notes)).toEqual(['cleared']);
    expect(logs.some((l) => l.startsWith('{"alert":"queue-jobs","state":"cleared"'))).toBe(true);
    // An alert the lead's log alone hears clears at once: no clear-minutes.
    expect(s.db.prepare("SELECT COUNT(*) AS n FROM alerts WHERE name = 'queue-jobs'").get()).toEqual({ n: 0 });
  });

  it('D1 down: what fires is sent anyway, every check', async () => {
    const { s } = setUp();
    const finding: Finding = { name: 'health', firing: true, value: 0, threshold: 1, line: 'down' };
    s.db.exec('DROP TABLE alerts');
    for (let i = 0; i < 2; i++) expect((await raise(s.env, [finding], s.now, noFetch)).map((n) => [n.state, n.blocked])).toEqual([['firing', true]]);
  });
});

describe("players blocked: the owner's email (HOR-7874)", () => {
  it('the players-blocked ones go to ALERT_BLOCKED_TO, short and plain; the rest where ALERT_TO says; each in the log', async () => {
    const { s, errors, mailed } = setUp({ ...OWNER, ALERT_QUEUE_JOBS: '1' });
    waiting(s)('p1', 'place', 520, 25 * MIN);
    const { notes } = await checkAlerts(s.env, s.now, noFetch);
    expect(states(notes).sort()).toEqual([['place-waiting', 'firing', true], ['queue-jobs', 'firing', false]]);
    expect(mailed()).toHaveLength(1);
    expect(mailed()[0]).toMatchObject({ to: 'owner@example.com', from: { email: 'sign-in@d2survivors.example', name: 'D2 Survivors alerts' }, subject: '[d2s staging] Players blocked: New clears waiting' });
    expect(mailed()[0].text).toBe(
      [
        'Players are blocked on the beta (staging).',
        '',
        'New clears waiting',
        'Players see: a new clear shows "being checked" on the board, and its place doesn\'t count yet.',
        'The server: placing clears (or locked Hardcore heroes) waiting over 20 min for their replay: 1, the oldest 25 min (alert at 20 min).',
        'Since 2026-11-07 12:00 UTC.',
        '',
        'While it lasts you get a reminder every few hours, and an email when it clears.',
        '',
      ].join('\n'),
    );
    expect(JSON.parse(errors.find((e) => e.startsWith('{"alert":"place-waiting"'))!)).toMatchObject({ state: 'firing', blocked: true });
    expect(JSON.parse(errors.find((e) => e.startsWith('{"alert":"queue-jobs"'))!).blocked).toBeUndefined();
  });

  it("each of the seven is players blocked, with what players see; every other alert the lead's", () => {
    expect([...BLOCKING].sort()).toEqual(['box-down', 'checking', 'health', 'place-waiting', 'queue-stuck', 'save-missing', 'starts-refused']);
    for (const name of BLOCKING) expect(ALERTS).toContain(name);
    for (const { title, players } of Object.values(BLOCKED)) {
      expect(title.length).toBeGreaterThan(5);
      expect(players).toMatch(/^[a-z].*\.$/);
    }
  });

  it("unset, they go where ALERT_TO says: the log by default, as live's", async () => {
    const { s } = setUp();
    const note: Note = { name: 'checking', firing: true, value: 1, threshold: 1, line: '1 clear.', state: 'firing', since: s.now, blocked: true };
    expect(await deliver(s.env, [note], s.now, noFetch)).toEqual({ to: 'log', blocked: 'log' });
    expect(await deliver({ ...s.env, ALERT_TO: 'email', ALERT_EMAIL: 'lead@example.com' }, [note], s.now, noFetch)).toEqual({ to: 'log', blocked: 'email' });
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]).toMatchObject({ to: 'lead@example.com', subject: '[d2s staging] Players blocked: Clears stuck "being checked"' });
  });

  it("a dial at 0 is the drill's: the log alone, its clear too; back at its dial and still firing, a start for the owner", async () => {
    const { s, mailed } = setUp(OWNER);
    await setAlertDial(s.env, 'placeMinutes', 0, s.now);
    let { notes } = await checkAlerts(s.env, s.now, noFetch);
    expect(states(notes)).toEqual([['place-waiting', 'firing', false]]);
    await setAlertDial(s.env, 'placeMinutes', null, s.now);
    ({ notes } = await checkAlerts(s.env, s.now, noFetch));
    expect(states(notes)).toEqual([['place-waiting', 'cleared', false]]);
    expect(mailed()).toEqual([]);
    // The drill while a clear truly waits: once its dial is back, the owner hears of it.
    waiting(s)('p1', 'place', 520, 30 * MIN);
    await setAlertDial(s.env, 'placeMinutes', 0, s.now);
    ({ notes } = await checkAlerts(s.env, s.now, noFetch));
    expect(states(notes)).toEqual([['place-waiting', 'firing', false]]);
    await setAlertDial(s.env, 'placeMinutes', null, s.now);
    ({ notes } = await checkAlerts(s.env, s.now, noFetch));
    expect(states(notes)).toEqual([['place-waiting', 'firing', true]]);
    expect(mailed().map((m) => m.subject)).toEqual(['[d2s staging] Players blocked: New clears waiting']);
  });

  it('reminds every remind-hours at most, every players-blocked one still firing in the one email', async () => {
    const { s, mailed } = setUp({ ...OWNER, ALERT_REMIND_HOURS: '6' });
    const check = async () => {
      // The replays moving all along: queue-stuck stays quiet.
      await noteJudged(s.env, s.now);
      return states((await checkAlerts(s.env, s.now, noFetch)).notes);
    };
    waiting(s)('p1', 'place', 520, 25 * MIN);
    expect(await check()).toEqual([['place-waiting', 'firing', true]]);
    s.advance(10 * MIN);
    boardRun(s)('r1', 31 * MIN);
    expect(await check()).toEqual([['checking', 'firing', true]]);
    for (let i = 0; i < 69; i++) {
      s.advance(5 * MIN);
      expect(await check()).toEqual([]);
    }
    // 6 h after the first, 5 h 50 after the second: one reminder takes both.
    s.advance(5 * MIN);
    expect(await check()).toEqual([['checking', 'still', true], ['place-waiting', 'still', true]]);
    expect(mailed().map((m) => m.subject)).toEqual([
      '[d2s staging] Players blocked: New clears waiting',
      '[d2s staging] Players blocked: Clears stuck "being checked"',
      '[d2s staging] Players blocked: Clears stuck "being checked", New clears waiting',
    ]);
    expect(mailed()[2].text).toContain('New clears waiting, still (6 h)\nPlayers see:');
    s.advance(5 * MIN);
    expect(await check()).toEqual([]);
  });

  it('clears once it has stayed fine clear-minutes: a flap is the same incident, its clear one email', async () => {
    const { s, mailed } = setUp(OWNER);
    const job = waiting(s);
    const check = async () => states((await checkAlerts(s.env, s.now, noFetch)).notes);
    job('p1', 'place', 520, 25 * MIN);
    expect(await check()).toEqual([['place-waiting', 'firing', true]]);
    // Judged: fine, but not cleared yet; the admin view shows it clearing, not firing.
    s.db.exec('DELETE FROM replay_waiting');
    s.advance(5 * MIN);
    expect(await check()).toEqual([]);
    expect(await firingNow(s.env)).toEqual([]);
    expect(await clearingNow(s.env)).toEqual([expect.objectContaining({ name: 'place-waiting', fine: s.now, blocked: 1 })]);
    // Another clear stuck five minutes on: the same incident, nothing sent.
    s.advance(5 * MIN);
    job('p2', 'place', 520, 21 * MIN);
    expect(await check()).toEqual([]);
    expect(await clearingNow(s.env)).toEqual([]);
    s.db.exec('DELETE FROM replay_waiting');
    for (const wait of [5, 5, 5]) {
      s.advance(wait * MIN);
      expect(await check()).toEqual([]);
    }
    s.advance(5 * MIN);
    expect(await check()).toEqual([['place-waiting', 'cleared', true]]);
    expect(mailed().map((m) => m.subject)).toEqual(['[d2s staging] Players blocked: New clears waiting', '[d2s staging] Cleared: New clears waiting']);
    expect(mailed()[1].text).toBe(['Players are no longer blocked on the beta (staging).', '', 'New clears waiting: cleared after 30 min.', 'The server now: no placing clear waiting over 20 min for its replay.', ''].join('\n'));
  });

  it('the email goes as the sign-in codes do: Resend first, Email Service where Resend failed; neither, logged and the check goes on', async () => {
    const { s, errors } = setUp();
    const note: Note = { name: 'queue-stuck', firing: true, value: 31, threshold: 30, line: 'replays waiting.', state: 'firing', since: s.now, blocked: true };
    const posted: { url: string; auth: string | null; body: Record<string, unknown> }[] = [];
    const resend = (async (url: string, init: RequestInit) => {
      posted.push({ url: String(url), auth: new Headers(init.headers).get('authorization'), body: JSON.parse(String(init.body)) });
      return Response.json({ id: 're_1' });
    }) as unknown as typeof fetch;
    const env = { ...s.env, ...OWNER, RESEND_API_KEY: 'resend-key' };
    expect(await deliver(env, [note], s.now, resend)).toEqual({ to: 'log', blocked: 'email' });
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ url: RESEND_URL, auth: 'Bearer resend-key', body: { from: `D2 Survivors alerts <${RESEND_FROM}>`, to: ['owner@example.com'], subject: '[d2s staging] Players blocked: Replays not moving' } });
    expect(posted[0].body.html).toBeUndefined();
    expect(s.sent).toEqual([]);
    // Resend down: Email Service sends it, from the sign-in address.
    const down = (async () => Response.json({ name: 'internal_server_error' }, { status: 500 })) as unknown as typeof fetch;
    expect(await deliver(env, [note], s.now, down)).toEqual({ to: 'log', blocked: 'email' });
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]).toMatchObject({ to: 'owner@example.com', from: { email: 'sign-in@d2survivors.example', name: 'D2 Survivors alerts' }, subject: '[d2s staging] Players blocked: Replays not moving' });
    // Neither, or no key and Email Service's quota spent, or no address: logged.
    s.mail.fail = 'E_DAILY_LIMIT_EXCEEDED';
    expect(await deliver(env, [note], s.now, down)).toEqual({ to: 'log', blocked: 'log' });
    expect(await deliver({ ...env, RESEND_API_KEY: undefined }, [note], s.now, noFetch)).toEqual({ to: 'log', blocked: 'log' });
    expect(await deliver({ ...env, ALERT_EMAIL: undefined }, [note], s.now, noFetch)).toEqual({ to: 'log', blocked: 'log' });
    expect(errors.filter((e) => e.startsWith('[alerts] not sent'))).toEqual([
      '[alerts] not sent: neither Resend (500 internal_server_error) nor Email Service (refused) sent it',
      "[alerts] not sent: Email Service didn't send it (refused), and RESEND_API_KEY is unset",
      '[alerts] not sent: alerts go by email, and ALERT_EMAIL is unset',
    ]);
  });

  it("the box's email names neither its address nor its key", async () => {
    const { s, mailed } = setUp({ ...OWNER, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_KEY: 'box-key-secret' });
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    for (let i = 0; i < 3; i++) {
      await checkAlerts(s.env, s.now, down);
      s.advance(5 * MIN);
    }
    expect(mailed().map((m) => m.subject)).toEqual(['[d2s staging] Players blocked: Replay box down']);
    expect(mailed()[0].text).toContain('Players see: nothing at first: Cloudflare checks clears in its place until its daily cap');
    expect(mailed()[0].text).not.toMatch(/replay\.test|box-key-secret/);
  });

  it("staging's settings send them to the email, live's (the box's) and dev's to the log; no address in any file", () => {
    const text = (file: string) => readFileSync(join(import.meta.dirname, '..', file), 'utf8');
    const vars = (file: string, section: string) => text(file).split(`${section}\n`)[1]!.split(/\n\[/)[0]!;
    expect(vars('wrangler.toml', '[env.staging.vars]')).toMatch(/\nALERT_TO = "log"\nALERT_BLOCKED_TO = "email"\n/);
    expect(vars('selfhost.wrangler.toml', '[vars]')).toContain('ALERT_TO = "log"');
    for (const file of ['wrangler.toml', 'selfhost.wrangler.toml']) {
      expect(vars(file, '[vars]')).not.toMatch(/^ALERT_BLOCKED_TO\s*=/m);
      // The owner's address is a secret: no ALERT_EMAIL here, and no address but our own domain's.
      expect(text(file)).not.toMatch(/ALERT_EMAIL\s*=/);
      expect(text(file).match(/[\w.+-]+@[\w-]+\.[\w.]+/g)?.filter((a) => !a.endsWith('@d2survivors.example')) ?? []).toEqual([]);
    }
  });
});

describe('the test email (HOR-7874): each path proven without an incident', () => {
  const testEmail = (s: ReturnType<typeof testServer>, reason: unknown = 'after the beta update') => s.call('POST', '/v1/admin/alerts/test-email', { headers: admin, body: { actor: 'lead', reason } });
  const look = async (s: ReturnType<typeof testServer>) => (await (await s.call('GET', '/v1/admin/alerts', { headers: admin })).json()) as Record<string, any>;

  it("the server's at once, through the players-blocked path, labelled a test, logged", async () => {
    const { s, mailed } = setUp(OWNER);
    const asked = await testEmail(s);
    expect(asked.status).toBe(200);
    const body = (await asked.json()) as Record<string, any>;
    expect(body).toMatchObject({ to: 'log', blockedTo: 'email', test: { asked: s.now, reason: 'after the beta update', server: { to: 'email', via: 'email-service', at: s.now } } });
    expect(mailed()).toHaveLength(1);
    expect(mailed()[0]).toMatchObject({ to: 'owner@example.com', from: { email: 'sign-in@d2survivors.example', name: 'D2 Survivors alerts' }, subject: '[d2s staging] Test: alerts reach you' });
    expect(mailed()[0].text).toBe(
      [
        'This is a test, sent by the online server. Nothing is wrong.',
        '',
        'When players are blocked on the beta (staging), an email like this one says what they see, and another says when it clears.',
        '',
        'Asked for at 2026-11-07 12:00 UTC: after the beta update',
        '',
      ].join('\n'),
    );
    expect((await look(s)).test).toMatchObject({ server: { to: 'email', via: 'email-service', at: s.now } });
    expect((await look(s)).test.watcher).toBeUndefined();
    const log = (await (await s.call('GET', '/v1/admin/log?limit=5', { headers: admin })).json()) as { log: { action: string; actor: string; reason: string }[] };
    expect(log.log.find((l) => l.action === 'alerts-test')).toMatchObject({ actor: 'lead', reason: "the server's email by email-service: after the beta update" });
  });

  it('says which sender took it (Resend first), and why not where it went nowhere', async () => {
    const { s, mailed } = setUp({ ...OWNER, RESEND_API_KEY: 'resend-key' });
    const posted: Record<string, unknown>[] = [];
    s.network.push(async (url, init) => (url === RESEND_URL ? (posted.push(JSON.parse(String(init.body))), Response.json({ id: 're_1' })) : null));
    expect(((await (await testEmail(s)).json()) as Record<string, any>).test.server).toEqual({ to: 'email', via: 'resend', at: s.now });
    expect(posted).toEqual([expect.objectContaining({ to: ['owner@example.com'], subject: '[d2s staging] Test: alerts reach you' })]);
    expect(mailed()).toEqual([]);
    // No address put yet: nothing sent, and why.
    Object.assign(s.env, { ALERT_EMAIL: undefined });
    expect(((await (await testEmail(s)).json()) as Record<string, any>).test.server).toEqual({ to: 'log', error: 'alerts go by email, and ALERT_EMAIL is unset', at: s.now });
  });

  it("staging's alone, and with a reason", async () => {
    const { s, mailed } = setUp(OWNER);
    expect((await testEmail(s, '')).status).toBe(400);
    Object.assign(s.env, { ENVIRONMENT: 'live' });
    const refused = await testEmail(s);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: 'staging_only' });
    expect(mailed()).toEqual([]);
    expect((await s.call('POST', '/v1/admin/alerts/test-email', { body: { reason: 'x' } })).status).toBe(404);
  });
});

describe('where alerts go', () => {
  const note: Note = { name: 'errors', firing: true, value: 0.05, threshold: 0.02, line: 'server errors 5% of 400 answers.', state: 'firing', since: 0 };

  it("the log by default, and staging's: nothing sent anywhere", async () => {
    const { s } = setUp();
    expect(await deliver(s.env, [note], s.now, noFetch)).toEqual({ to: 'log', blocked: 'log' });
    expect(await deliver({ ...s.env, ALERT_TO: 'log' }, [note], s.now, noFetch)).toEqual({ to: 'log', blocked: 'log' });
    expect(s.sent).toEqual([]);
  });

  it("a webhook: one POST a check, in Discord's shape, mentioning no one", async () => {
    const { s } = setUp();
    const posted: { url: string; body: Record<string, unknown> }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      posted.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    const env = { ...s.env, ALERT_TO: 'webhook', ALERT_WEBHOOK: 'https://hooks.example/abc' };
    expect(await deliver(env, [note, { ...note, name: 'door', state: 'cleared', since: s.now - 30 * 60_000 }], s.now, fetcher)).toEqual({ to: 'webhook', blocked: 'log' });
    expect(posted).toHaveLength(1);
    expect(posted[0].url).toBe('https://hooks.example/abc');
    expect(posted[0].body).toEqual({ content: `[d2s staging] ALERT errors: server errors 5% of 400 answers.\n[d2s staging] CLEARED (after 30 min) door: server errors 5% of 400 answers.`, allowed_mentions: { parse: [] } });
    // The players-blocked ones too, where ALERT_TO says and ALERT_BLOCKED_TO doesn't: the owner's text, in its own post.
    expect(await deliver(env, [{ ...note, name: 'checking', blocked: true }], s.now, fetcher)).toEqual({ to: 'log', blocked: 'webhook' });
    expect(String(posted[1].body.content)).toMatch(/^\[d2s staging\] Players blocked: Clears stuck "being checked"\n\nPlayers are blocked on the beta \(staging\)\./);
  });

  it('a webhook that fails, or none set, is logged and the check goes on', async () => {
    const { s, errors } = setUp();
    const fetcher = (async () => new Response('no', { status: 500 })) as unknown as typeof fetch;
    expect((await deliver({ ...s.env, ALERT_TO: 'webhook', ALERT_WEBHOOK: 'https://hooks.example/abc' }, [note], s.now, fetcher)).to).toBe('log');
    expect((await deliver({ ...s.env, ALERT_TO: 'webhook' }, [note], s.now, noFetch)).to).toBe('log');
    expect((await deliver({ ...s.env, ALERT_TO: 'pager' }, [note], s.now, noFetch)).to).toBe('log');
    expect(errors.filter((e) => e.startsWith('[alerts] not sent'))).toHaveLength(3);
  });

  it('an email through Email Service, from the sign-in address', async () => {
    const { s } = setUp();
    expect(await deliver({ ...s.env, ALERT_TO: 'email', ALERT_EMAIL: 'owner@example.com' }, [note], s.now, noFetch)).toEqual({ to: 'email', blocked: 'log' });
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]).toMatchObject({ to: 'owner@example.com', from: { email: 'sign-in@d2survivors.example', name: 'D2 Survivors alerts' }, subject: '[d2s staging] errors' });
    expect(s.sent[0].text).toContain('ALERT errors: server errors 5%');
  });
});

describe("the Worker's crons", () => {
  it('the five-minute cron runs the check and stamps it; the hourly one the sweep', async () => {
    const { s } = setUp();
    await worker.scheduled({ cron: '17 * * * *' } as ScheduledController, s.env);
    expect(s.db.prepare("SELECT COUNT(*) AS n FROM notices WHERE key = 'alerts.checked'").get()).toEqual({ n: 0 });
    await worker.scheduled({ cron: CHECK_CRON } as ScheduledController, s.env);
    expect(s.db.prepare("SELECT COUNT(*) AS n FROM notices WHERE key = 'alerts.checked'").get()).toEqual({ n: 1 });
  });

  it("the fetch handler adds the answers it counted after the answer: every five minutes an isolate with no error, each minute with one (HOR-8536)", async () => {
    const { s } = setUp();
    const waits: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void waits.push(p) } as unknown as ExecutionContext;
    const health = () => worker.fetch(new Request('https://api-staging.d2survivors.example/health'), s.env, ctx);
    await health();
    await health();
    await Promise.all(waits);
    // Its first minute isn't over: nothing added yet.
    expect(s.db.prepare('SELECT COALESCE(SUM(answers), 0) AS n FROM answer_minutes').get()).toEqual({ n: 0 });
    // A minute on, no error: still nothing.
    const t = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(t + 61_000);
    await health();
    await Promise.all(waits);
    expect(s.db.prepare('SELECT COALESCE(SUM(answers), 0) AS n FROM answer_minutes').get()).toEqual({ n: 0 });
    vi.spyOn(Date, 'now').mockReturnValue(t + 301_000);
    await health();
    await Promise.all(waits);
    expect(s.db.prepare('SELECT SUM(answers) AS n, SUM(errors) AS e FROM answer_minutes').get()).toEqual({ n: 4, e: 0 });
    // An error counted: added a minute on.
    countAnswer(s.env, 500, 'internal', t + 302_000);
    vi.spyOn(Date, 'now').mockReturnValue(t + 362_000);
    await health();
    await Promise.all(waits);
    expect(s.db.prepare('SELECT SUM(answers) AS n, SUM(errors) AS e FROM answer_minutes').get()).toEqual({ n: 6, e: 1 });
  });
});

describe('the admin calls, and the staging drill', () => {
  it('alerts: where they go, what the check finds now (nothing sent), those firing and clearing, its last run, the dials', async () => {
    const { s } = setUp();
    const look = (await (await s.call('GET', '/v1/admin/alerts', { headers: admin })).json()) as Record<string, any>;
    expect(look.to).toBe('log');
    expect(look.blockedTo).toBe('log');
    expect(look.blocking).toHaveLength(7);
    expect(look.checked).toBeNull();
    expect(look.now.map((f: Finding) => f.name)).toContain('errors');
    expect(look.firing).toEqual([]);
    expect(look.clearing).toEqual([]);
    expect(look.dials['queue-jobs']).toEqual({ value: 2000, from: 'default', default: 2000, setting: 'ALERT_QUEUE_JOBS' });
    expect(look.dials['place-minutes']).toEqual({ value: 20, from: 'default', default: 20, setting: 'ALERT_PLACE_MINUTES' });
    expect(Object.keys(look.dials)).toHaveLength(20);
    expect((await s.call('GET', '/v1/admin/alerts')).status).toBe(404);
    Object.assign(s.env, OWNER);
    expect(((await (await s.call('GET', '/v1/admin/alerts', { headers: admin })).json()) as Record<string, any>).blockedTo).toBe('email');
  });

  it("the drill: every dial at 0 fires the Worker's ten, each sent and logged, none to the owner; back to default, each clears at once", async () => {
    const { s, errors, mailed } = setUp(OWNER);
    const set = (dial: string, value: number | null) => s.call('POST', '/v1/admin/alerts', { headers: admin, body: { dial, value, reason: 'the drill' } });
    const DRILL = ['error-share', 'error-least', 'queue-jobs', 'queue-hours', 'checking-hours', 'checking-runs', 'place-minutes', 'stuck-minutes', 'box-minutes', 'starts-refused', 'containers-share', 'door-waiting', 'refused-runs', 'refused-accounts', 'gapped-runs', 'outside-script'];
    for (const dial of DRILL) expect((await set(dial, 0)).status).toBe(200);
    const fired = (await (await s.call('POST', '/v1/admin/alerts/check', { headers: admin, body: { reason: 'the drill' } })).json()) as Record<string, any>;
    expect(fired.to).toBe('log');
    expect(fired.blockedTo).toBe('email');
    const TEN = ['checking', 'containers', 'door', 'errors', 'gapped-runs', 'outside-script', 'place-waiting', 'queue-jobs', 'queue-oldest', 'queue-stuck', 'refusals', 'starts-refused'];
    expect(fired.sent.map((n: Note) => `${n.name} ${n.state}`).sort()).toEqual(TEN.map((name) => `${name} firing`));
    expect(fired.sent.filter((n: Note) => n.blocked)).toEqual([]);
    expect(errors.filter((e) => e.startsWith('{"alert":'))).toHaveLength(12);
    const look = (await (await s.call('GET', '/v1/admin/alerts', { headers: admin })).json()) as Record<string, any>;
    expect(look.firing).toHaveLength(12);
    expect(look.dials['queue-jobs']).toMatchObject({ value: 0, from: 'owner' });
    for (const dial of DRILL) await set(dial, null);
    const cleared = (await (await s.call('POST', '/v1/admin/alerts/check', { headers: admin, body: { reason: 'the drill' } })).json()) as Record<string, any>;
    expect(cleared.sent.map((n: Note) => n.state)).toEqual(Array(12).fill('cleared'));
    expect(mailed()).toEqual([]);
    const log = (await (await s.call('GET', '/v1/admin/log?limit=50', { headers: admin })).json()) as { log: { action: string; reason: string }[] };
    expect(log.log.filter((l) => l.action === 'alerts')).toHaveLength(32);
    expect(log.log.filter((l) => l.action === 'alerts-check').map((l) => l.reason)[1]).toMatch(/^.*errors firing.*: the drill$/);
  });

  it('a dial refused out of its range, or one that isnt', async () => {
    const { s } = setUp();
    const set = (dial: string, value: unknown) => s.call('POST', '/v1/admin/alerts', { headers: admin, body: { dial, value, reason: 'x' } });
    expect((await set('error-share', 2)).status).toBe(400);
    expect((await set('queue-jobs', -1)).status).toBe(400);
    expect((await set('pager', 1)).status).toBe(400);
    expect((await s.call('POST', '/v1/admin/alerts', { headers: admin, body: { dial: 'queue-jobs', value: 5 } })).status).toBe(400);
  });

  it('every alert is named once, the checks raising each', () => {
    expect(new Set(ALERTS).size).toBe(16);
  });
});
