// An online update (HOR-7716; the owner, 11 Nov: one update, one warned and announced interruption, and no run lost):
// the update's notice, said to every player through `GET /v1/notice` and each batch's answer; no new run in its last 2
// minutes; staging's smoke key passing while an update holds online play; and a run going across the shut and the
// Worker's swap: its silence never ends or locks it, its own moves still go, and it ends kept. The game's own run client
// and sync against the Worker's handler on fakes.ts, as runs.test.ts plays them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountObject } from '../src/account.ts';
import { UPDATE_NO_START_MS } from '../src/shut.ts';
import { saveHash } from '../src/saveHash.ts';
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
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  stop(kind: 'pause' | 'load' | 'pick' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  finish(end: string): Promise<void>;
  cutOffAt(): number | null;
}
interface Sync {
  version: number;
  save: Save;
  act(body: Record<string, unknown>): { ok: boolean };
  flush(): Promise<void>;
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
const SMOKE = { 'x-d2s-smoke': 'test-smoke-key' };
const MINUTE = 60_000;

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

type Server = ReturnType<typeof testServer>;

/** A player signed in on a fresh server, with a page in `mode` whose connection the test can pull (`line.up`). */
async function player(mode: 'softcore' | 'hardcore' = 'softcore') {
  const server = testServer({ ADMIN_KEY: ADMIN });
  const { body } = await signIn(server, `${mode}@example.com`, { session: 'bearer' });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const line = { up: true };
  const transport: Transport = {
    async call(method, path, sent) {
      if (!line.up) return { status: null, body: {} };
      const answer = await server.call(method, path, { headers: auth, ...(sent !== undefined && { body: sent }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  };
  const client = new OnlineClient(transport);
  const loaded = await client.load(mode);
  const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
  const sync = new OnlineSync(client, mode, loaded.body.save, loaded.body.version, hooks);
  return { server, auth, client, sync, hooks, line, mode };
}
type Player = Awaited<ReturnType<typeof player>>;

/** A run's ticket and its client, the run's clock the server's; what it heard of online play's notice. */
async function startRun(p: Player) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  if ('refused' in ticket) return { refused: ticket.refused as string, ticket, run: null as unknown as Run, ended: [] as Ended[], notices: [] as unknown[] };
  const ended: Ended[] = [];
  const notices: unknown[] = [];
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: (e: Ended) => ended.push(e), trouble: vi.fn(), notice: (n: unknown) => notices.push(n) }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  return { refused: null, ticket, run, ended, notices };
}

/** `seconds` of play: a still turn a tick, the clock moving with them. */
function play(server: Server, run: Run, seconds: number) {
  for (let i = 0; i < Math.round(seconds * TICKS_A_SECOND); i++) run.turn(STILL);
  server.advance(seconds * 1000);
}

/** A plain item as the save holds one, picked up in the run. */
const item = (id: string) => ({ id, base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [] });

/** What a run does to the hero as the game writes it: her saved run, gold, items picked up. */
function gain(save: Save, { gold = 0, items = [] as string[] } = {}) {
  save.heroes ??= {};
  const hero = (save.heroes[CLS] ??= {});
  hero.run ??= { version: 1, cls: CLS, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
  save.gold += gold;
  save.inventoryByClass[CLS] = [...(save.inventoryByClass[CLS] ?? []), ...items.map(item)];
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
      ? server.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` }, body: { actor: 'test', reason: 'the test', ...body } })
      : server.call('GET', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` } }),
  );

/** The object's rows, as stored (read past the shut, which refuses the save's load). */
function stored(server: Server, mode: string) {
  const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(`:${mode}`))![1];
  const rows = (sql: string) => object.storage.db.prepare(sql).all() as Record<string, any>[];
  return { runs: rows('SELECT * FROM runs'), save: JSON.parse(rows('SELECT data FROM save')[0].data) as Save };
}

/** The Worker swapped, as a deploy does: every account object made again on its storage, its memory gone. */
function swapWorker(server: Server) {
  for (const [name, held] of server.accounts.objects) {
    const state = { storage: held.storage, id: { name, toString: () => name } } as unknown as DurableObjectState;
    server.accounts.objects.set(name, { object: new AccountObject(state, server.env), storage: held.storage });
  }
}

describe("an online update's notice", () => {
  it('is set and cleared by the owner, logged, and said to anyone by GET /v1/notice and to a run by its batches', async () => {
    const p = await player();
    const { run, notices } = await startRun(p);
    expect(await json(p.server.call('GET', '/v1/notice', { headers: { 'x-d2s-build': '' } }))).toEqual({ status: 200, body: { shut: false, update: null, line: null, now: p.server.now } });
    play(p.server, run, 10);
    await run.send();
    // Nothing coming: the batch's answer carries no notice, and the run hears none.
    expect(notices).toEqual([null]);

    const update = { at: p.server.now + 10 * MINUTE, back: p.server.now + 25 * MINUTE };
    expect((await mod(p.server, '/update', { update })).body).toEqual({ shut: false, line: null, update });
    expect((await json(p.server.call('GET', '/v1/notice'))).body).toEqual({ shut: false, update, line: null, now: p.server.now });
    play(p.server, run, 10);
    await run.send();
    expect(notices.at(-1)).toEqual({ shut: false, update, line: null, now: p.server.now });

    // Cleared: none again. Each change in the moderation log, with its times.
    expect((await mod(p.server, '/update', { update: null })).body).toEqual({ shut: false, line: null });
    expect((await json(p.server.call('GET', '/v1/notice'))).body.update).toBeNull();
    const log = (await mod(p.server, '/log', null)).body.log as { action: string; reason: string }[];
    expect(log.map((l) => l.action)).toEqual(['update-clear', 'update']);
    expect(log[1].reason).toContain('UTC');
  });

  it('refuses an update that does not read: a time in the past of its own start, past a day, or not a number', async () => {
    const { server } = await player();
    for (const update of [{ at: 'soon' }, { at: server.now, back: server.now - 1 }, { at: server.now, back: server.now + 25 * 3600_000 }, { at: server.now + 25 * 3600_000, back: null }]) {
      expect((await mod(server, '/update', { update })).body.error).toBe('bad_update');
    }
    expect((await mod(server, '/update', { update: { at: server.now + MINUTE, back: null } })).body.update).toEqual({ at: server.now + MINUTE, back: null });
  });
});

describe("an update's last 2 minutes", () => {
  it('start no new run, said with the update and the server time; a run started before plays on', async () => {
    const p = await player();
    const at = p.server.now + 10 * MINUTE;
    await mod(p.server, '/update', { update: { at, back: at + 15 * MINUTE } });
    const early = await startRun(p);
    expect(early.refused).toBeNull();
    play(p.server, early.run, 30);
    await early.run.send();
    await early.run.finish('quit');

    p.server.advance(at - UPDATE_NO_START_MS - p.server.now);
    const late = await json(p.server.call('POST', '/v1/run/softcore/start', { headers: p.auth, body: { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version: p.sync.version, hash: await saveHash(p.sync.save) } }));
    expect(late).toMatchObject({ status: 503, body: { error: 'update_soon', update: { at, back: at + 15 * MINUTE }, now: p.server.now } });
    // The game's own ticket says why.
    expect((await startRun(p)).refused).toBe('update_soon');
    // Past its time, not yet shut: still none. Cleared: runs start again.
    p.server.advance(5 * MINUTE);
    expect((await startRun(p)).refused).toBe('update_soon');
    await mod(p.server, '/update', { update: null });
    expect((await startRun(p)).refused).toBeNull();
  });

  it("let staging's smoke key through while an update holds online play, never through the owner's own shut", async () => {
    const p = await player();
    const loaded = (await json(p.server.call('GET', '/v1/save/softcore', { headers: p.auth }))).body;
    const start = () => json(p.server.call('POST', '/v1/run/softcore/start', { headers: { ...p.auth, ...SMOKE }, body: { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: '0123abcd', version: loaded.version, hash: loaded.hash } }));
    // The owner's shut (and the smoke's own shut drill): refused, the key or not.
    await mod(p.server, '/shut', { shut: true });
    expect(await start()).toMatchObject({ status: 503, body: { error: 'closed' } });
    expect((await json(p.server.call('GET', '/v1/save/softcore', { headers: { ...p.auth, ...SMOKE } }))).status).toBe(503);
    // An update holding it: the update's checks play; a player is still refused, told when online is back.
    const update = { at: p.server.now, back: p.server.now + 15 * MINUTE };
    await mod(p.server, '/update', { update });
    expect((await start()).status).toBe(200);
    expect((await json(p.server.call('GET', '/v1/save/softcore', { headers: { ...p.auth, ...SMOKE } }))).status).toBe(200);
    expect((await json(p.server.call('POST', '/v1/place', { headers: { ...p.auth, ...SMOKE } }))).status).toBe(200);
    // The smoke's every call carries its key as X-D2S-Past-Shut: past the update's shut too, and nothing else.
    expect((await json(p.server.call('GET', '/v1/save/softcore', { headers: { ...p.auth, 'x-d2s-past-shut': 'test-smoke-key' } }))).status).toBe(200);
    expect((await json(p.server.call('GET', '/v1/save/softcore', { headers: { ...p.auth, 'x-d2s-past-shut': 'not-the-key' } }))).status).toBe(503);
    expect(await json(p.server.call('GET', '/v1/save/softcore', { headers: p.auth }))).toMatchObject({ status: 503, body: { error: 'closed', update, now: p.server.now } });
  });
});

describe('a run across the shut (HOR-7716)', () => {
  it('a Hardcore run: warned, shut, its calls dropped past the silence as the Worker swaps; never ended or locked, and it ends kept', async () => {
    const p = await player('hardcore');
    const { run, ended, notices } = await startRun(p);
    play(p.server, run, 10);
    gain(p.sync.save, { gold: 50 });
    await run.send();
    // The update, warned, then online shut for it: the run hears both in its batches.
    const update = { at: p.server.now + MINUTE, back: p.server.now + 16 * MINUTE };
    await mod(p.server, '/update', { update });
    play(p.server, run, 10);
    await run.send();
    expect(notices.at(-1)).toMatchObject({ shut: false, update });
    await mod(p.server, '/shut', { shut: true });
    play(p.server, run, 10);
    gain(p.sync.save, { gold: 50 });
    await run.send();
    expect(notices.at(-1)).toMatchObject({ shut: true, update });

    // The Worker swaps and nothing gets through for 100 s, past the silence and its grace: the alarm fires on the way.
    p.line.up = false;
    for (let i = 0; i < 10; i++) {
      play(p.server, run, 10);
      if (i === 5) swapWorker(p.server);
      await p.server.fireAlarms();
      await run.send();
    }
    expect(ended).toEqual([]);
    expect(stored(p.server, 'hardcore').runs[0]).toMatchObject({ state: 'open', locked: 0 });

    // Back: what it held goes in one batch, and the run plays on.
    p.line.up = true;
    play(p.server, run, 5);
    gain(p.sync.save, { gold: 50 });
    await run.send();
    expect(ended).toEqual([]);
    expect(stored(p.server, 'hardcore').runs[0]).toMatchObject({ state: 'open', locked: 0 });

    // Open again, the update cleared: the next batch says nothing more, and a minute's silence counts from the open.
    await mod(p.server, '/update', { update: null });
    await mod(p.server, '/shut', { shut: false });
    p.server.advance(30_000);
    await p.server.fireAlarms();
    play(p.server, run, 10);
    await run.send();
    expect(notices.at(-1)).toBeNull();
    await run.finish('quit');
    expect(ended).toEqual([expect.objectContaining({ reason: 'quit' })]);
    const after = stored(p.server, 'hardcore');
    expect(after.runs[0]).toMatchObject({ state: 'ended', reason: 'quit', locked: 0 });
    // Her hero and her gold kept: the 150 the run found.
    expect(after.save.gold).toBe(150);
    expect(after.save.heroes[CLS]).toBeTruthy();
  });

  it('a Hardcore run that heard the warning, never the shut: once the update is due it waits as held, and ends kept (HOR-8688)', async () => {
    const p = await player('hardcore');
    const { run, ended, notices } = await startRun(p);
    play(p.server, run, 10);
    await run.send();
    // Warned of an update 15 s on: the batch hears it. Online shuts at its time, and the line goes down before the
    // run's next batch (30 s on) can hear the shut.
    const update = { at: p.server.now + 15_000, back: p.server.now + 15 * MINUTE };
    await mod(p.server, '/update', { update });
    play(p.server, run, 10);
    gain(p.sync.save, { gold: 50 });
    await run.send();
    expect(notices.at(-1)).toMatchObject({ shut: false, update });
    play(p.server, run, 15);
    await mod(p.server, '/shut', { shut: true });
    p.line.up = false;
    // 150 s with nothing through, past the ticket's 90 s silence (and the server's grace): the run gave up at it before,
    // locked. Due, the update holds it: never ended, its countdown the held one.
    for (let i = 0; i < 15; i++) {
      play(p.server, run, 10);
      if (i === 5) swapWorker(p.server);
      await p.server.fireAlarms();
      await run.send();
    }
    expect(ended).toEqual([]);
    expect(run.cutOffAt()).toBeGreaterThan(p.server.now);
    expect(stored(p.server, 'hardcore').runs[0]).toMatchObject({ state: 'open', locked: 0 });

    // Back: it hears the shut, then the open, and ends as the game ended it, her gold kept.
    p.line.up = true;
    play(p.server, run, 5);
    await run.send();
    expect(notices.at(-1)).toMatchObject({ shut: true, update });
    await mod(p.server, '/update', { update: null });
    await mod(p.server, '/shut', { shut: false });
    play(p.server, run, 10);
    await run.send();
    expect(notices.at(-1)).toBeNull();
    await run.finish('quit');
    expect(ended).toEqual([expect.objectContaining({ reason: 'quit' })]);
    expect(stored(p.server, 'hardcore').runs[0]).toMatchObject({ state: 'ended', reason: 'quit', locked: 0 });
    expect(stored(p.server, 'hardcore').save.gold).toBe(50);
  });

  it('a Hardcore run warned of an update not yet due still gives up at its own silence', async () => {
    const p = await player('hardcore');
    const { run, ended } = await startRun(p);
    play(p.server, run, 10);
    await run.send();
    await mod(p.server, '/update', { update: { at: p.server.now + 10 * MINUTE, back: null } });
    play(p.server, run, 10);
    await run.send();
    // The line down long before the update: its silence is the ticket's, as for any lost connection.
    p.line.up = false;
    for (let i = 0; i < 10 && !ended.length; i++) {
      play(p.server, run, 10);
      await run.send();
    }
    expect(ended).toEqual([expect.objectContaining({ reason: 'silence', locked: true })]);
  });

  it("the run's own move mid-run (the smith's window) goes while shut; any other is refused, said when it's back", async () => {
    const p = await player();
    const { run, ended } = await startRun(p);
    play(p.server, run, 30);
    gain(p.sync.save, { gold: 100, items: ['smith1aaaaaaaaaa'] });
    await run.send();
    const update = { at: p.server.now, back: p.server.now + 15 * MINUTE };
    await mod(p.server, '/update', { update });
    await mod(p.server, '/shut', { shut: true });
    play(p.server, run, 10);
    // Sold at the act's smith while shut: a save action through the sync, from inside the run.
    expect(p.sync.act({ kind: 'sell', cls: CLS, item: 'smith1aaaaaaaaaa', from: { grid: 'inventory', x: 0, y: 0 } }).ok).toBe(true);
    await p.sync.flush();
    play(p.server, run, 10);
    await run.send();
    expect(p.hooks.trouble).not.toHaveBeenCalled();
    const s = stored(p.server, 'softcore');
    expect(s.runs[0]).toMatchObject({ state: 'open' });
    expect(s.save.inventoryByClass[CLS] ?? []).not.toContainEqual(expect.objectContaining({ id: 'smith1aaaaaaaaaa' }));
    expect(await saveHash(p.sync.save)).toBe(await saveHash(s.save));

    // Not the run's: no run named, or another run's id.
    for (const extra of [{}, { run: 'r0000000000000000' }]) {
      const refused = await json(p.server.call('POST', '/v1/save/softcore/actions', { headers: p.auth, body: { base: p.sync.version, actions: [{ kind: 'putBack' }], ...extra } }));
      expect(refused).toMatchObject({ status: 503, body: { error: 'closed', update } });
    }
    // Its end while shut: kept, the hero's gold with it.
    await run.finish('quit');
    expect(ended).toEqual([expect.objectContaining({ reason: 'quit' })]);
    expect(stored(p.server, 'softcore').runs[0]).toMatchObject({ state: 'ended', reason: 'quit' });
    expect(stored(p.server, 'softcore').save.gold).toBeGreaterThan(100);
  });

  it("the owner's open after a shut: a run silent since before it is given a minute from the open, then ends as before", async () => {
    const p = await player('hardcore');
    const { run } = await startRun(p);
    play(p.server, run, 10);
    await run.send();
    await mod(p.server, '/shut', { shut: true });
    // Its page gone quiet (closed), through a long shut: nothing ends it.
    p.line.up = false;
    p.server.advance(5 * MINUTE);
    await p.server.fireAlarms();
    expect(stored(p.server, 'hardcore').runs[0]).toMatchObject({ state: 'open' });
    await mod(p.server, '/shut', { shut: false });
    p.server.advance(45_000);
    await p.server.fireAlarms();
    expect(stored(p.server, 'hardcore').runs[0]).toMatchObject({ state: 'open' });
    // A minute and its grace past the open: the silence ends it, as any silent run (and locks the Hardcore hero).
    p.server.advance(31_000);
    await p.server.fireAlarms({ silence: true });
    expect(stored(p.server, 'hardcore').runs[0]).toMatchObject({ state: 'ended', reason: 'silence', locked: 1 });
  });
});
