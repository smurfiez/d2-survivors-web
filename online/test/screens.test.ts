// The rules behind the online screens (HOR-7092; docs/design/2026-11-08-online-screens.md, the owner's 11 decisions of
// 8 Nov): a shut server and the owner's line (3), the Training Ground's copy put back (5), the lost connection's
// countdown (7), the pause cap without the level-up's cards (8), LAY TO REST (9), an open run on its own build across a
// release (10) and unique names (11). The game's own run client and sync against the Worker's handler on fakes.ts, as
// runs.test.ts plays them.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveHash } from '../src/saveHash.ts';
import { forgetTables } from '../src/tables.ts';
import { PAUSE_MOST_MS, PICK_A_CARD_MS, REST_AFTER_MS, SILENCE_MS } from '../src/runLimits.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Transport {
  call(method: string, path: string, body?: unknown, keepalive?: boolean): Promise<Answer>;
}
interface Ended {
  reason: string;
  ranked: boolean;
  locked?: boolean;
}
interface Run {
  ticket: Record<string, any>;
  over: Ended | null;
  ranked: boolean;
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  stop(kind: 'pause' | 'load' | 'pick' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  finish(end: string): Promise<void>;
  pauseLeftMs(): number;
  cutOffAt(): number | null;
}
interface Sync {
  version: number;
  save: Save;
  act(body: Record<string, unknown>): { ok: boolean };
  flush(): Promise<void>;
  matchServer(why: string): Promise<void>;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: Transport) => Record<string, any> };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run;
    ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
};

const CLS = 'sorceress';
const STILL = { move: { x: 0, y: 0 } };
const TICKS_A_SECOND = 30;
const ADMIN = 'admin-key-for-the-tests-0123456789abcdef';
/** A level-up card picked, as Game.command logs it (commands.ts SCREEN_CALLS). */
const PICK = { screen: 'levelUp', call: 'pick', args: [0] };

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

type Server = ReturnType<typeof testServer>;

/** A page of the game on `build`, with a connection the test can pull (`line.up`). */
async function page(server: Server, token: string, mode: 'softcore' | 'hardcore', line: { up: boolean; build: string; page?: string } = { up: true, build: 'dev' }) {
  const transport: Transport = {
    async call(method, path, body) {
      if (!line.up) return { status: null, body: {} };
      const answer = await server.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': line.build, ...(line.page && { 'x-d2s-page': line.page }) }, ...(body !== undefined && { body }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  };
  const client = new OnlineClient(transport);
  const { body } = await client.load(mode);
  const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
  const sync = new OnlineSync(client, mode, body.save, body.version, hooks);
  return { client, sync, hooks, line, mode };
}
type Page = Awaited<ReturnType<typeof page>>;

/** A player signed in on a fresh server (`overrides` its env), with a page in `mode`. */
async function player(mode: 'softcore' | 'hardcore' = 'softcore', overrides: Parameters<typeof testServer>[0] = {}, build = 'dev') {
  const server = testServer({ ADMIN_KEY: ADMIN, ...overrides });
  const { body } = await signIn(server, `${mode}@example.com`, { session: 'bearer' });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': build };
  return { server, token, auth, page: await page(server, token, mode, { up: true, build }) };
}

async function startRun(server: Server, p: Page) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  if ('refused' in ticket) return { refused: ticket.refused as string, run: null as unknown as Run, ended: [] as Ended[], ticket };
  const ended: Ended[] = [];
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: (e: Ended) => ended.push(e), trouble: vi.fn() }, () => server.now);
  run.sum = () => 0x1234;
  return { refused: null, run, ended, ticket };
}

/** `seconds` of play: a still turn a tick, the clock moving with them. */
function play(server: Server, run: Run, seconds: number) {
  for (let i = 0; i < Math.round(seconds * TICKS_A_SECOND); i++) run.turn(STILL);
  server.advance(seconds * 1000);
}

/** What a run does to the hero as the game writes it: her saved run, its experience, gold. */
function gain(save: Save, { xp = 0, gold = 0 } = {}) {
  save.heroes ??= {};
  const hero = (save.heroes[CLS] ??= {});
  hero.run ??= { version: 1, cls: CLS, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
  hero.run.run.xp += xp;
  save.gold += gold;
}

/** A call's status and JSON body. */
async function json(response: Response | Promise<Response>) {
  const answer = await response;
  return { status: answer.status, body: (await answer.json()) as Record<string, any> };
}

/** The owner's admin call: a POST with `body`, or a GET (null). */
const mod = (server: Server, path: string, body: Record<string, unknown> | null) =>
  json(
    body
      ? server.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, body: { actor: 'test', ...body } })
      : server.call('GET', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` } }),
  );

/** The object's runs, as stored. */
function runsOf(server: Server, mode: string) {
  const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(`:${mode}`))![1];
  // A table the object hasn't made yet (no run ever) reads as none.
  const rows = (sql: string) => {
    try {
      return object.storage.db.prepare(sql).all() as Record<string, any>[];
    } catch {
      return [];
    }
  };
  return { runs: rows('SELECT * FROM runs'), jobs: rows('SELECT * FROM replay_jobs') };
}

/** A Hardcore hero locked by the tail rule: her run's batches cut off past the silence, her tail kept on the device. */
async function lockedHero() {
  const p = await player('hardcore');
  const { run } = await startRun(p.server, p.page);
  run.stop(null);
  play(p.server, run, 10);
  gain(p.page.sync.save, { xp: 100 });
  await run.send();
  p.page.line.up = false;
  play(p.server, run, 8);
  await run.send();
  play(p.server, run, 70);
  await p.server.fireAlarms({ silence: true });
  await run.send();
  p.page.line.up = true;
  return { ...p, run };
}

describe('decision 3: a shut server, and the line the owner sets', () => {
  it('shut, what starts or changes play is 503 closed, with the line once set; the account, a run under way and the boards go on', async () => {
    const { server, auth, page: p } = await player();
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 30);
    await run.send();

    expect((await mod(server, '/shut', { shut: true, reason: 'a new build is going up' })).body).toEqual({ shut: true, line: null });
    let place = await json(await server.call('POST', '/v1/place', { headers: auth }));
    expect(place).toMatchObject({ status: 503, body: { error: 'closed' } });
    expect(place.body.line).toBeUndefined();

    const line = { en: 'Back by 18:00 UTC: a new build is going up.', ko: 'UTC 18:00까지 돌아옵니다. 새 빌드를 올리는 중입니다.' };
    expect((await mod(server, '/shut-line', { line, reason: 'set' })).body).toEqual({ shut: true, line });
    place = await json(await server.call('POST', '/v1/place', { headers: auth }));
    expect(place).toMatchObject({ status: 503, body: { error: 'closed', line } });
    for (const [method, path, body] of [
      ['GET', '/v1/save/softcore', undefined],
      ['POST', '/v1/save/softcore/actions', { base: 0, actions: [{ kind: 'putBack' }] }],
      ['POST', '/v1/run/softcore/start', { cls: CLS }],
      ['POST', '/v1/me/name', { name: 'Dana' }],
      ['POST', '/v1/claim', { saves: [] }],
      ['POST', '/v1/run/hardcore/lay-to-rest', { cls: CLS }],
    ] as const) {
      expect(await json(await server.call(method, path, { headers: auth, ...(body && { body }) }))).toMatchObject({ status: 503, body: { error: 'closed', line } });
    }
    // The run under way finishes: its batches and end go through, and nothing is lost or locked.
    play(server, run, 30);
    await run.send();
    expect(run.over).toBeNull();
    await run.finish('quit');
    expect(run.over).toMatchObject({ reason: 'quit' });
    expect((await server.call('GET', '/v1/me', { headers: auth })).status).toBe(200);
    expect((await server.call('GET', '/v1/run/softcore', { headers: auth })).status).toBe(200);
    expect((await server.call('GET', '/v1/lb/boards/hell', { headers: { 'x-d2s-build': '' } })).status).toBe(200);

    // The line cleared, then online open again; each change logged.
    expect((await mod(server, '/shut-line', { line: null, reason: 'cleared' })).body).toEqual({ shut: true, line: null });
    expect((await mod(server, '/shut', { shut: false, reason: 'back' })).body).toEqual({ shut: false, line: null });
    expect((await json(await server.call('POST', '/v1/place', { headers: auth }))).status).toBe(200);
    const log = (await mod(server, '/log', null)).body.log as { action: string; reason: string }[];
    expect(log.map((l) => l.action)).toEqual(['open', 'shut-line', 'shut-line', 'shut']);
    expect(log[2].reason).toContain(line.ko);
  });

  it('shut, COPY TO OFFLINE still reads the signed-in account’s own save (HOR-8637), and nothing else opens', async () => {
    const { server, auth, page: p } = await player();
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 30);
    await run.send();
    await run.finish('quit');
    const before = await json(await server.call('GET', '/v1/save/softcore', { headers: auth }));
    expect(before.status).toBe(200);

    const line = { en: 'Online play has closed for good. Take your heroes to offline play.', ko: '온라인 플레이가 완전히 닫혔습니다. 영웅을 오프라인 플레이로 옮기세요.' };
    await mod(server, '/shut', { shut: true, reason: 'closing online' });
    await mod(server, '/shut-line', { line, reason: 'set' });
    // The copy's read: the save as it stands, its version and hash the same, nothing moved on.
    const copied = await json(await server.call('GET', '/v1/save/softcore?copy=1', { headers: auth }));
    expect(copied.status).toBe(200);
    expect(copied.body).toMatchObject({ mode: 'softcore', version: before.body.version, hash: before.body.hash });
    expect(await saveHash(copied.body.save)).toBe(before.body.hash);
    // Hardcore's, never played: a fresh save, read and never written.
    expect((await json(await server.call('GET', '/v1/save/hardcore?copy=1', { headers: auth }))).status).toBe(200);
    // Signed out, nothing; the plain load, its actions and every play call stay shut.
    expect((await server.call('GET', '/v1/save/softcore?copy=1', { headers: { 'x-d2s-build': 'dev' } })).status).toBe(401);
    for (const [method, path, body] of [
      ['GET', '/v1/save/softcore', undefined],
      ['POST', '/v1/save/softcore/actions?copy=1', { base: 0, actions: [{ kind: 'putBack' }] }],
      ['POST', '/v1/run/softcore/start', { cls: CLS }],
      ['POST', '/v1/place', undefined],
    ] as const) {
      expect(await json(await server.call(method, path, { headers: auth, ...(body && { body }) }))).toMatchObject({ status: 503, body: { error: 'closed', line } });
    }
    // Open again, the save is as the copy read it.
    await mod(server, '/shut', { shut: false, reason: 'back' });
    expect((await json(await server.call('GET', '/v1/save/softcore', { headers: auth }))).body.hash).toBe(before.body.hash);
  });

  it('shut for good, an app older than the oldest served signs in and takes its save (HOR-9749); nothing else, and never during an update', async () => {
    const { server, auth } = await player('softcore', {}, '20261216.1');
    server.env.MIN_BUILD = '20261222.1';
    const as = (build: string) => ({ ...auth, 'x-d2s-build': build });
    const status = async (method: string, path: string, headers: Record<string, string>, body?: unknown) => (await server.call(method, path, { headers, ...(body !== undefined && { body }) })).status;
    const OLD = as('20261216.1');
    // Open: the old build hears of the new one everywhere, as ever.
    for (const path of ['/v1/me', '/v1/save/softcore?copy=1']) expect(await status('GET', path, OLD)).toBe(426);
    // Shut for an update: the same.
    const now = server.now;
    expect((await mod(server, '/update', { update: { at: now, back: now + 600_000 }, reason: 'update' })).status).toBe(200);
    await mod(server, '/shut', { shut: true, reason: 'update' });
    expect(await status('GET', '/v1/save/softcore?copy=1', OLD)).toBe(426);
    expect((await mod(server, '/update', { update: null, reason: 'closing' })).status).toBe(200);
    // For good: the account, both modes' saves, a sign-in by email.
    expect(await status('GET', '/v1/me', OLD)).toBe(200);
    for (const mode of ['softcore', 'hardcore']) {
      const copied = await json(await server.call('GET', `/v1/save/${mode}?copy=1`, { headers: OLD }));
      expect(copied).toMatchObject({ status: 200, body: { mode } });
      expect(copied.body.save).toBeTruthy();
    }
    const signedOut = { 'x-d2s-build': '20261216.1' };
    expect(await status('POST', '/v1/auth/email/code', signedOut, { address: 'late@example.com', turnstile: 'pass' })).toBe(202);
    expect(await status('POST', '/v1/auth/email/verify', signedOut, { attempt: server.lastAttempt(), address: 'late@example.com', code: server.lastCode() })).toBe(200);
    // Nothing that plays, and no plain load.
    for (const [method, path] of [['GET', '/v1/save/softcore'], ['GET', '/v1/run/softcore'], ['POST', '/v1/run/softcore/start'], ['POST', '/v1/place']] as const) expect([path, await status(method, path, OLD)]).toEqual([path, 426]);
    // A build from before COPY TO OFFLINE hears of the new one; the first with it copies.
    expect(await status('GET', '/v1/me', as('20261125.1'))).toBe(426);
    expect(await status('GET', '/v1/save/softcore?copy=1', as('20261130.1'))).toBe(200);
  });

  it('the line goes with live’s tables_missing too; a line must carry both languages', async () => {
    const { server, auth } = await player('softcore', { TABLES: undefined });
    // The tables are read once an isolate: an earlier test's are forgotten.
    forgetTables();
    const line = { en: 'Online play opens on Friday.', ko: '온라인 플레이는 금요일에 열립니다.' };
    await mod(server, '/shut-line', { line, reason: 'opening day' });
    const acted = await json(await server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base: 0, actions: [{ kind: 'putBack' }] } }));
    expect(acted).toMatchObject({ status: 503, body: { error: 'tables_missing', line } });
    expect((await mod(server, '/shut-line', { line: { en: 'English only' }, reason: 'x' })).body.error).toBe('bad_line');
    expect((await mod(server, '/shut-line', { line: { en: 'a\nb', ko: '가' }, reason: 'x' })).body.error).toBe('bad_line');
    expect((await mod(server, '/shut', { shut: 'yes', reason: 'x' })).body.error).toBe('bad_shut');
  });
});

describe('decision 5: the Training Ground keeps nothing', () => {
  it("the copy goes back to the server's save as it's left: the camp's moves kept, what the copy took alone gone", async () => {
    const { server, auth, page: p } = await player();
    const before = await json(await server.call('GET', '/v1/save/softcore', { headers: auth }));
    // What the training ground's copy took alone: gold banked as the page hid, a re-draft. No ticket, no batch.
    p.sync.save.gold += 5000;
    p.sync.save.lootFilter = { ...(p.sync.save.lootFilter ?? {}), training: true };
    await p.sync.matchServer('training');
    expect(await saveHash(p.sync.save)).toBe(before.body.hash);
    expect(p.hooks.reset).toHaveBeenCalledWith('training');
    expect(runsOf(server, 'softcore').runs).toEqual([]);
    // Nothing to put back: the copy is left alone.
    p.hooks.reset.mockClear();
    await p.sync.matchServer('training');
    expect(p.hooks.reset).not.toHaveBeenCalled();
  });
});

describe('decision 7: the lost connection’s countdown', () => {
  it('none while the batches get through; from the first unanswered, the last confirmed batch and the silence; none once over', async () => {
    const { server, page: p } = await player();
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 30);
    await run.send();
    expect(run.cutOffAt()).toBeNull();
    const confirmed = server.now;
    p.line.up = false;
    play(server, run, 10);
    await run.send();
    expect(run.cutOffAt()).toBe(confirmed + SILENCE_MS.softcore);
    p.line.up = true;
    play(server, run, 5);
    await run.send();
    expect(run.cutOffAt()).toBeNull();
    await run.finish('quit');
    expect(run.cutOffAt()).toBeNull();
  });
});

describe('decision 8: the pause cap without the level-up’s cards', () => {
  it("cards held 12 minutes over 15 picks keep a run ranked; the Esc menu's pause still counts, and pauseLeftMs says what's left", async () => {
    const { server, page: p } = await player();
    const { run, ticket } = await startRun(server, p);
    expect(ticket.pause).toBe(PAUSE_MOST_MS);
    expect(run.pauseLeftMs()).toBe(PAUSE_MOST_MS);
    run.stop(null);
    play(server, run, 30);
    await run.send();
    // 15 cards, each read for 48 s: 12 minutes, past the pause cap, none of it a pause.
    for (let card = 0; card < 15; card++) {
      run.stop('pick');
      server.advance(48_000);
      run.stop(null);
      run.turn(STILL, [PICK]);
      play(server, run, 10);
      if (card % 3 === 2) await run.send();
    }
    await run.send();
    expect(run.ranked).toBe(true);
    expect(run.pauseLeftMs()).toBe(PAUSE_MOST_MS);
    const stored = runsOf(server, 'softcore').runs[0];
    expect(stored).toMatchObject({ cards: 15, ranked: 1, paused: 0 });
    expect(stored.picking).toBeGreaterThanOrEqual(15 * 48_000);
    // The Esc menu: 3 minutes, said as it runs and as the server confirms it.
    run.stop('pause');
    server.advance(60_000);
    expect(run.pauseLeftMs()).toBe(PAUSE_MOST_MS - 60_000);
    await run.send();
    server.advance(120_000);
    run.stop(null);
    expect(run.pauseLeftMs()).toBe(PAUSE_MOST_MS - 180_000);
    play(server, run, 10);
    await run.send();
    expect(run.pauseLeftMs()).toBe(PAUSE_MOST_MS - 180_000);
    expect(run.ranked).toBe(true);
  });

  it('a card held past its minute counts as a pause: cards claimed with no pick in the turns no longer rank', async () => {
    const { server, page: p } = await player();
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 30);
    await run.send();
    // 12 minutes "on the cards" and not one picked: one card's minute is play, the rest a pause past the cap.
    run.stop('pick');
    for (let i = 0; i < 12; i++) {
      server.advance(60_000);
      await run.send();
    }
    run.stop(null);
    play(server, run, 5);
    await run.send();
    expect(run.ranked).toBe(false);
    expect(runsOf(server, 'softcore').runs[0].why).toBe('paused past the cap');
    expect(PICK_A_CARD_MS).toBe(60_000);
  });
});

describe('decision 9: LAY TO REST', () => {
  it('a locked hero says since when; refused before 24 hours; then buried as a death, nothing of the tail, her class free', async () => {
    const { server, auth, page: p, run } = await lockedHero();
    const lockedAt = runsOf(server, 'hardcore').runs[0].ended as number;
    const loaded = await json(await server.call('GET', '/v1/save/hardcore', { headers: auth }));
    expect(loaded.body.locked).toEqual([expect.objectContaining({ cls: CLS, replay: 'waiting', lockedSince: lockedAt, restAt: lockedAt + REST_AFTER_MS })]);
    const state = await json(await server.call('GET', '/v1/run/hardcore', { headers: auth }));
    expect(state.body.locked[0]).toMatchObject({ lockedSince: lockedAt, restAt: lockedAt + REST_AFTER_MS });

    server.advance(REST_AFTER_MS - 60_000 - (server.now - lockedAt));
    const early = await p.client.layToRest(CLS);
    expect(early).toMatchObject({ status: 409, body: { error: 'too_soon', lockedSince: lockedAt, restAt: lockedAt + REST_AFTER_MS } });
    expect((await p.client.layToRest('paladin')).body.error).toBe('not_locked');

    server.advance(60_000);
    const rested = await p.client.layToRest(CLS);
    expect(rested).toMatchObject({ status: 200, body: { cls: CLS, buried: true } });
    expect(rested.body.save.heroes?.[CLS]).toBeUndefined();
    const saved = await json(await server.call('GET', '/v1/save/hardcore', { headers: auth }));
    expect(saved.body.hash).toBe(rested.body.hash);
    expect(saved.body.locked).toEqual([]);
    expect(runsOf(server, 'hardcore').runs[0]).toMatchObject({ locked: 0, replay: 'died', why: 'laid to rest' });
    // On the ladder as dead.
    const ladder = server.db.prepare('SELECT dead FROM board_heroes WHERE class = ?').all(CLS) as { dead: string | null }[];
    expect(ladder).toHaveLength(1);
    expect(ladder[0].dead).not.toBeNull();
    // The tail come too late counts for nothing; the hero's class starts a new hero.
    const tail = await p.client.runTail('hardcore', { run: run.ticket.run, act: 1, from: 10 * TICKS_A_SECOND, count: 0, turns: '' });
    expect(tail).toMatchObject({ status: 200, body: { stored: false, locked: false } });
    expect((await p.client.layToRest(CLS)).body.error).toBe('not_locked');
    const fresh = await page(server, (auth.authorization as string).slice(7), 'hardcore');
    expect((await startRun(server, fresh)).refused).toBeNull();
  });

  it("a tail whose replay still waits is no longer waited for once she's laid to rest", async () => {
    const { server, page: p, run } = await lockedHero();
    const kept = JSON.parse(store.get('d2s:online-tail:hardcore')!);
    expect((await p.client.runTail('hardcore', kept)).body).toMatchObject({ stored: true, locked: true, replay: 'tail' });
    expect(runsOf(server, 'hardcore').jobs).toEqual([expect.objectContaining({ tail: 1, state: 'queued' })]);
    server.advance(REST_AFTER_MS);
    expect((await p.client.layToRest(CLS)).status).toBe(200);
    expect(runsOf(server, 'hardcore').jobs).toEqual([expect.objectContaining({ tail: 1, state: 'dropped' })]);
    expect(run.over).toMatchObject({ reason: 'silence', locked: true });
  });

  it('Softcore has no lock to rest', async () => {
    const { server, auth } = await player();
    const answer = await json(await server.call('POST', '/v1/run/softcore/lay-to-rest', { headers: auth, body: { cls: CLS } }));
    expect(answer).toMatchObject({ status: 409, body: { error: 'not_locked' } });
  });
});

describe('decision 10: an open run finishes on its own build across a release', () => {
  it('raising the minimum build lets the run’s batches and end through on its build; a new run, another run’s and the camp need the new one', async () => {
    const { server, auth, page: p } = await player('softcore', {}, '20261107.1');
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 30);
    gain(p.sync.save, { gold: 100 });
    await run.send();
    server.env.MIN_BUILD = '20261108.1';
    play(server, run, 30);
    gain(p.sync.save, { gold: 100 });
    await run.send();
    expect(run.over).toBeNull();
    expect(runsOf(server, 'softcore').runs[0]).toMatchObject({ batches: 2, ranked: 1, build: '20261107.1' });
    // Another build's call for this run (a second old build, not the run's own) is refused.
    const other = await json(await server.call('POST', '/v1/run/softcore/end', { headers: { ...auth, 'x-d2s-build': '20261107.2' }, body: { run: run.ticket.run } }));
    expect(other).toMatchObject({ status: 426, body: { error: 'build_old', minBuild: '20261108.1' } });
    // The camp's calls and a new start need the new build.
    expect((await server.call('GET', '/v1/save/softcore', { headers: auth })).status).toBe(426);
    await run.finish('quit');
    expect(run.over).toMatchObject({ reason: 'quit' });
    expect((await server.call('GET', '/v1/run/softcore', { headers: auth })).status).toBe(426);
    expect((await startRun(server, p)).refused).toBe('build_old');
  });

  it('a Hardcore tail kept by an old build goes from the new one, as the page reloads into it', async () => {
    const p = await player('hardcore', {}, '20261107.1');
    const { run } = await startRun(p.server, p.page);
    run.stop(null);
    play(p.server, run, 10);
    await run.send();
    p.page.line.up = false;
    play(p.server, run, 70);
    await p.server.fireAlarms();
    await run.send();
    p.server.env.MIN_BUILD = '20261108.1';
    const kept = JSON.parse(store.get('d2s:online-tail:hardcore')!);
    const sent = await json(await p.server.call('POST', '/v1/run/hardcore/tail', { headers: { ...p.auth, 'x-d2s-build': '20261108.1' }, body: kept }));
    expect(sent).toMatchObject({ status: 200, body: { stored: true, locked: true } });
  });
});

describe("HOR-8106: the beta's page minimum, raised by the update and put back by its rollback", () => {
  // The beta's pages all call as `dev`; each says its commit and the commit's time (X-D2S-Page).
  const BEFORE = { commit: 'aaaaaaa', at: 1_763_200_000 };
  const AFTER = { commit: 'bbbbbbb', at: 1_763_300_000 };
  const says = (c: { commit: string; at: number }) => `${c.commit}@${c.at}`;
  const setMin = async (server: Server, pageMin: { commit: string; at: number } | null) =>
    json(await server.call('POST', '/v1/admin/page-min', { headers: { authorization: `Bearer ${ADMIN}` }, body: { actor: 'deploy', reason: 'test', pageMin } }));

  it("a page older than the one /next/ serves is refused but for its open run's batches and end; the served page, a newer one and a page saying none pass", async () => {
    const server = testServer({ ADMIN_KEY: ADMIN });
    const token = (await signIn(server, 'beta@example.com', { session: 'bearer' })).body.session.token!;
    const old = await page(server, token, 'softcore', { up: true, build: 'dev', page: says(BEFORE) });
    const { run } = await startRun(server, old);
    run.stop(null);
    play(server, run, 30);
    await run.send();
    // The update publishes AFTER's page and raises the minimum to it.
    expect(await setMin(server, AFTER)).toMatchObject({ status: 200, body: { pageMin: AFTER } });
    expect(await json(await server.call('GET', '/v1/admin/page-min', { headers: { authorization: `Bearer ${ADMIN}` } }))).toMatchObject({ body: { pageMin: AFTER } });
    // The run under way on the old page plays to its end.
    play(server, run, 30);
    gain(old.sync.save, { gold: 50 });
    await run.send();
    expect(run.over).toBeNull();
    const oldHeaders = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev', 'x-d2s-page': says(BEFORE) };
    // The camp's calls and a new run need the new page: 426 build_old, naming the commit served.
    expect(await json(await server.call('GET', '/v1/save/softcore', { headers: oldHeaders }))).toMatchObject({ status: 426, body: { error: 'build_old', minPage: AFTER.commit } });
    expect(runsOf(server, 'softcore').runs[0]).toMatchObject({ batches: 2, build: 'dev' });
    await run.finish('quit');
    expect(run.over).toMatchObject({ reason: 'quit' });
    expect((await startRun(server, old)).refused).toBe('build_old');
    // The page served now, a newer one, and a page that says none (a dev build, a tool's) play.
    for (const said of [says(AFTER), says({ commit: 'ccccccc', at: AFTER.at + 60 }), undefined]) {
      const p = await page(server, token, 'softcore', { up: true, build: 'dev', page: said });
      const started = await startRun(server, p);
      expect(started.refused, said ?? 'none').toBeNull();
      await started.run.finish('quit');
    }
  });

  it("the rollback puts the build before back: its pages play again at once; cleared, nothing is old", async () => {
    const server = testServer({ ADMIN_KEY: ADMIN });
    const token = (await signIn(server, 'beta@example.com', { session: 'bearer' })).body.session.token!;
    const headers = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev', 'x-d2s-page': says(BEFORE) };
    await setMin(server, AFTER);
    expect((await server.call('GET', '/v1/save/softcore', { headers })).status).toBe(426);
    await setMin(server, BEFORE);
    expect((await server.call('GET', '/v1/save/softcore', { headers })).status).toBe(200);
    const older = { ...headers, 'x-d2s-page': says({ commit: '9999999', at: BEFORE.at - 60 }) };
    expect((await server.call('GET', '/v1/save/softcore', { headers: older })).status).toBe(426);
    expect(await setMin(server, null)).toMatchObject({ status: 200, body: { pageMin: null } });
    expect((await server.call('GET', '/v1/save/softcore', { headers: older })).status).toBe(200);
    // Logged, as the deploy's.
    const log = (await json(await server.call('GET', '/v1/admin/log', { headers: { authorization: `Bearer ${ADMIN}` } }))).body.log as { action: string }[];
    expect(log.filter((e) => e.action === 'page-min')).toHaveLength(3);
    // A malformed minimum is refused; the browser may send the page's header.
    expect(await setMin(server, { commit: 'nothex!', at: 1 })).toMatchObject({ status: 400, body: { error: 'bad_page_min' } });
    const pre = await server.call('OPTIONS', '/v1/save/softcore', { headers: { origin: 'https://d2survivors.example', 'access-control-request-method': 'GET' } });
    expect(pre.headers.get('access-control-allow-headers')).toContain('x-d2s-page');
  });
});

describe('decision 11: unique names, any case', () => {
  it("a name another account holds, in any case, is 409 name_taken; one's own is kept; a name let go or deleted is free", async () => {
    const server = testServer();
    const a = (await signIn(server, 'a@example.com', { session: 'bearer' })).body.session.token!;
    const b = (await signIn(server, 'b@example.com', { session: 'bearer' })).body.session.token!;
    const name = (token: string, value: string) => json(server.call('POST', '/v1/me/name', { headers: { authorization: `Bearer ${token}` }, body: { name: value } }));
    expect((await name(a, 'Dana')).status).toBe(200);
    expect(await name(b, 'DANA')).toMatchObject({ status: 409, body: { error: 'name_taken', message: 'That name is taken.' } });
    expect(await name(b, 'dana')).toMatchObject({ status: 409 });
    // Her own name, in another case: hers.
    expect((await name(a, 'DANA')).body.account.name).toBe('DANA');
    expect((await name(a, 'Izual')).status).toBe(200);
    expect((await name(b, 'dana')).status).toBe(200);
    expect(await name(a, 'IZUAL')).toMatchObject({ status: 200 });
    // A deleted account's name is free; a first sign-in with a taken name makes the account with none.
    expect((await server.call('DELETE', '/v1/me', { headers: { authorization: `Bearer ${b}` } })).status).toBe(200);
    const c = await signIn(server, 'c@example.com', { session: 'bearer', name: 'Izual' });
    expect(c.body.account.name).toBeNull();
    expect((await name(c.body.session.token!, 'Dana')).status).toBe(200);
    expect(server.db.prepare('SELECT key FROM names ORDER BY key').all()).toEqual([{ key: 'dana' }, { key: 'izual' }]);
  });

  it('the migration keeps the first of an old shared name; the later one keeps its name, holding no key', () => {
    const db = new DatabaseSync(':memory:');
    const dir = join(import.meta.dirname, '../migrations');
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files.filter((f) => f < '0007')) db.exec(readFileSync(join(dir, file), 'utf8'));
    db.exec("INSERT INTO accounts (id, address, name, created) VALUES ('a2', 'x2', 'DANA', 2), ('a1', 'x1', 'Dana', 1), ('a3', 'x3', NULL, 3)");
    for (const file of files.filter((f) => f >= '0007')) db.exec(readFileSync(join(dir, file), 'utf8'));
    expect(db.prepare('SELECT key, account FROM names').all()).toEqual([{ key: 'dana', account: 'a1' }]);
    expect(db.prepare("SELECT name FROM accounts WHERE id = 'a2'").get()).toEqual({ name: 'DANA' });
  });
});
