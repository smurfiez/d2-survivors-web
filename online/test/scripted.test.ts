// HOR-9748: runs steered by a script, noted as they end. Two signs read off a run's turns: a logged `walk` (the harness's
// steering call, which no shipped page sends), and presses in a trade window at a tier's end that nothing in the act's
// log could have brought the hero to. Each is one line a run in the moderation log by the actor `server`, for
// `online-mod unpressed`: nothing hides, holds or refuses by it. Every log here is made up.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LISTED_ACTIONS, OUTSIDE_ACTIONS, scanArchiveScripted, scriptedPageName, scriptedSigns, WALK_ACTION, WINDOW_ACTION } from '../src/unpressed.ts';
import { Replays } from '../src/replays.ts';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Intent {
  move: { x: number; y: number };
  press?: { x: number; y: number };
  hold?: { x: number; y: number };
  loot?: true;
  view?: { halfW: number; halfH: number };
}
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  diag: () => unknown;
  turn(intent: Intent, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | 'load' | 'pick' | null): void;
  send(): Promise<void>;
  finish(end: string): Promise<void>;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts', log: '../../src/game/inputLog.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => unknown };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: { call(method: string, path: string, body?: unknown): Promise<Answer> }) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): Run;
    ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
};
const { TurnWriter } = (await import(paths.log)) as { TurnWriter: new () => { count: number; write(intent: Intent, commands?: unknown[]): void; bytes(): Uint8Array } };

const ADMIN = 'an-admin-key-for-the-scripted-test-01234567';
const STILL: Intent = { move: { x: 0, y: 0 } };
const EAST: Intent = { move: { x: 1, y: 0 } };
const CLICK: Intent = { ...STILL, press: { x: 40, y: 12 } };
const STOP = { game: 'stop', args: ['pause'] };
const SELL = { screen: 'gear', call: 'sell', args: [{ $r: 12 }] };
const LEAVE = { screen: 'town', call: 'leave', args: [] };
const WALK = { game: 'walk', args: [{ x: 44, y: -56 }] };
/** A smith's window as the log holds it: the run's stand, the presses, the way out, all in one turn. */
const WINDOW = [STOP, SELL, SELL, LEAVE];

type Tick = number | [Intent, ...unknown[]];
/** A batch of act `act` from tick `from`, written as the page writes it: a number is that many still ticks. */
function batch(act: number, from: number, ticks: Tick[]) {
  const w = new TurnWriter();
  for (const t of ticks) {
    if (typeof t === 'number') for (let i = 0; i < t; i++) w.write(STILL);
    else w.write(t[0], t.slice(1));
  }
  return { act, from, count: w.count, bytes: w.bytes() };
}
const TIER = { tier: 246, build: '20261222.1' };
const windowOf = (ticks: Tick[], run: { tier: number | null; build: string } = TIER) => scriptedSigns([batch(2, 0, ticks)], run).window;

describe('a logged walk (HOR-9748, unpressed.ts scriptedSigns)', () => {
  it('is noted in any run, of any build, with how many and the first', () => {
    const batches = [batch(1, 0, [300]), batch(2, 300, [20, [STILL, WALK], 9, [STILL, STOP, { game: 'walk', args: [null] }], 5])];
    for (const run of [TIER, { tier: null, build: '20261120.1' }]) expect(scriptedSigns(batches, run).walk).toEqual({ count: 2, act: 2, tick: 320 });
  });

  it("is none of a page's own commands, nor a walk named in another command's words", () => {
    const own = ['character', 'merc', 'interact', 'drink', 'swap', 'spend', 'portal', 'lootFilter', 'leave', 'exitPortal', 'seed'].map((game) => [STILL, { game, args: ['walk'] }] as Tick);
    expect(scriptedSigns([batch(1, 0, [[EAST], [CLICK], ...own, [STILL, { screen: 'levelUp', call: 'pick', args: [{ game: 'walk' }] }]])], TIER).walk).toBeNull();
  });
});

describe('a trade window nothing brought the hero to (HOR-9748)', () => {
  it("a smith's window pressed at a tier's end with no input before it in the act", () => {
    expect(windowOf([4000, [STILL, ...WINDOW], 60])).toEqual({ act: 2, tick: 4000, calls: { sell: 2 } });
    // Cards picked, stats spent, a flask drunk, her own gear screen: none of them moves her.
    const busy: Tick[] = [900, [STILL, { game: 'stop', args: ['pick'] }, { screen: 'levelUp', call: 'pick', args: [0] }], 40, [STILL, STOP, { game: 'character', args: ['playing'] }, SELL, { screen: 'gear', call: 'close', args: [] }], 80, [STILL, { game: 'drink', args: [0] }], 500];
    expect(windowOf([...busy, [STILL, ...WINDOW]])).toMatchObject({ calls: { sell: 2 } });
    // Bought, bought back, revived, gambled there.
    for (const [screen, call] of [['town', 'buy'], ['sold', 'buy'], ['resurrect', 'run'], ['gamble', 'buy']]) expect(windowOf([100, [STILL, STOP, { screen, call, args: [0] }]])).toMatchObject({ tick: 100 });
    // A crafted call's name is counted as any other, and what a person reads of it is bounded.
    expect(windowOf([5, [STILL, { screen: 'gear', call: 'constructor', args: [] }, LEAVE]])!.calls.constructor).toBe(1);
    const many = Array.from({ length: 500 }, (_, i) => ({ screen: 'gear', call: `made-up-${i}`, args: [] }));
    expect(scriptedPageName({ walk: null, window: windowOf([5, [STILL, ...many, LEAVE]]) }).length).toBeLessThanOrEqual(200);
    // SHOW ITEMS held and a window resized move nobody.
    expect(windowOf([[{ ...STILL, loot: true, view: { halfW: 500, halfH: 300 } }], 100, [STILL, ...WINDOW]])).not.toBeNull();
  });

  it('is quiet after any input that could have brought her there: a key, a stick, a click, a held button, the pad, a walk', () => {
    const ways: Tick[] = [[EAST], [{ move: { x: 0.02, y: 0 } }], [CLICK], [{ ...STILL, hold: { x: 3, y: 3 } }], [STILL, { game: 'interact', args: [] }], [STILL, WALK], [STILL, { game: 'portal', args: [] }], [STILL, { game: 'afterBaal', args: ['town'] }]];
    for (const way of ways) {
      expect(windowOf([3000, way, 200, [STILL, ...WINDOW]]), JSON.stringify(way)).toBeNull();
      // The same tick as the window, and an earlier batch of the act.
      expect(scriptedSigns([batch(2, 0, [30, way, 9]), batch(2, 40, [300, [STILL, ...WINDOW]])], TIER).window, JSON.stringify(way)).toBeNull();
    }
    expect(windowOf([100, [EAST, ...WINDOW]])).toBeNull();
    // Steered only after it: the window came first.
    expect(windowOf([100, [STILL, ...WINDOW], [EAST], 50])).not.toBeNull();
    // Steered in the act before alone.
    expect(scriptedSigns([batch(1, 0, [[EAST], 99]), batch(2, 100, [100, [STILL, ...WINDOW]])], TIER).window).toMatchObject({ act: 2, tick: 200 });
  });

  it('is quiet for her own gear screen, and for a window shut with nothing pressed in it', () => {
    expect(windowOf([100, [STILL, STOP, { game: 'character', args: ['playing'] }, SELL, { screen: 'gear', call: 'close', args: [] }]])).toBeNull();
    expect(windowOf([100, [STILL, STOP, { screen: 'gear', call: 'release', args: [] }, LEAVE]])).toBeNull();
    expect(windowOf([[STILL, LEAVE], 100])).toBeNull();
    // A sale from the character screen in another turn than the window's way out.
    expect(windowOf([100, [STILL, STOP, SELL], 5, [STILL, STOP, LEAVE]])).toBeNull();
  });

  it("is read at a tier's end alone, and on builds whose windows never opened by themselves", () => {
    // A campaign act's smith stands by the boss's fall: an idle hero can be in her reach (an honest barbarian, 22 Dec).
    expect(windowOf([100, [STILL, ...WINDOW]], { tier: null, build: '20261222.1' })).toBeNull();
    expect(windowOf([100, [STILL, ...WINDOW]], { tier: 40, build: '20261202.3' })).toBeNull();
    expect(windowOf([100, [STILL, ...WINDOW]], { tier: 40, build: 'no build' })).toBeNull();
    expect(windowOf([100, [STILL, ...WINDOW]], { tier: 40, build: '20261203.1' })).not.toBeNull();
  });

  it("is quiet where part of the act's log is missing or doesn't read: what brought her may be in it", () => {
    const end = (from: number) => batch(2, from, [100, [STILL, ...WINDOW]]);
    expect(scriptedSigns([batch(2, 0, [50]), end(90)], TIER).window).toBeNull();
    expect(scriptedSigns([end(90)], TIER).window).toBeNull();
    const cut = { ...batch(2, 0, [[STILL, SELL], 49]), bytes: Uint8Array.from([16, 9]) };
    expect(scriptedSigns([cut, end(50)], TIER).window).toBeNull();
    expect(scriptedSigns([{ ...batch(2, 0, [50]), bytes: null }, end(50)], TIER).window).toBeNull();
    // The act after a gap is whole again.
    expect(scriptedSigns([batch(1, 40, [10]), end(50)], TIER).window).not.toBeNull();
  });
});

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A signed-in player's page on a server with the admin key, a Softcore run started on it. */
async function aRun(email: string) {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const server = testServer({ ADMIN_KEY: ADMIN, RUNS: runs, TABLES: fakeTables(['abc123']), REPLAYS: fakeQueue() as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none', REPLAY_BACKGROUND: '1' });
  const token = (await signIn(server, email, { session: 'bearer' })).body.session.token!;
  const client = new OnlineClient({
    async call(method, path, sent) {
      const answer = await server.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(sent !== undefined && { body: sent }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load('softcore');
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(client, sync, { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
  const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, start: { kind: 'run' } });
  run.diag = () => ({ ticks: 0, timed: true, flip: null, catchUp: 0, gear: [1, 0, 0], cls: [1, 0, 0], up: 60, runs: 1 });
  const press = async (ticks: number, commands: Record<number, unknown[]>, intent = STILL) => {
    for (let i = 0; i < ticks; i++) run.turn(intent, commands[i]);
    server.advance((ticks / 30) * 1000);
    await run.send();
  };
  const db = () => [...server.accounts.objects.values()].find((o) => o.storage.db.prepare("SELECT name FROM sqlite_master WHERE name = 'runs'").get())!.storage.db;
  const lines = () => server.db.prepare('SELECT actor, action, mode, run, reason FROM moderation').all() as Record<string, any>[];
  const admin = async (path: string) => (await (await server.call('GET', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN}` } })).json()) as Record<string, any>;
  const state = () => (server.db.prepare('SELECT state FROM accounts').get() as { state: string }).state;
  return { server, run, press, db, lines, admin, state };
}

describe('the signs on the server (HOR-9748)', () => {
  it('a run with a walk: one line as it ends, listed by online-mod unpressed, nothing done to it', async () => {
    const { server, run, press, lines, admin, state, db } = await aRun('walks@example.com');
    await press(300, { 12: [WALK], 25: [{ game: 'walk', args: [null] }] });
    expect(lines()).toEqual([]);
    await press(300, { 40: [WALK] });
    await run.finish('quit');
    const line = { actor: 'server', action: WALK_ACTION, mode: 'softcore', run: run.ticket.run, reason: expect.stringMatching(/a note, nothing done.*3 walk.*act 1.*tick 12/) };
    expect(lines()).toEqual([line]);
    expect((await admin(`/unpressed?since=${server.now - 3_600_000}`)).accounts).toEqual([expect.objectContaining({ runs: [expect.objectContaining({ run: run.ticket.run, action: WALK_ACTION })] })]);
    expect(state()).toBe('active');
    expect(JSON.parse((db().prepare('SELECT flags FROM run_stats WHERE run = ?').get(run.ticket.run) as { flags: string }).flags)).toEqual([]);
    // The back-scan finds it in the archive and writes nothing.
    server.advance(1000);
    const page = await admin('/unpressed/scan?days=1');
    expect(page.found).toEqual([expect.objectContaining({ run: run.ticket.run, note: expect.stringContaining('walk×3') })]);
    expect(lines()).toHaveLength(1);
  });

  it("a tier run's window nobody walked to: one line; the same run walked there: none", async () => {
    for (const [email, intent, found] of [['still@example.com', STILL, 1], ['person@example.com', EAST, 0]] as const) {
      const { run, press, lines, db } = await aRun(email);
      db().prepare('UPDATE runs SET tier = 246 WHERE id = ?').run(run.ticket.run);
      await press(300, {}, intent);
      run.stop('pause');
      await press(300, { 0: [SELL, LEAVE] });
      run.stop(null);
      await run.finish('quit');
      expect(lines().filter((l) => l.action === WINDOW_ACTION), email).toHaveLength(found);
      if (found) expect(lines()[0].reason).toMatch(/a note, nothing done.*act 1.*sell×1.*tick 300/);
    }
  });

  it("a D1 that fails costs the line, never the run's end", async () => {
    const { server, run, press, lines, db } = await aRun('down@example.com');
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await press(300, { 12: [WALK] });
    server.db.exec("CREATE TRIGGER no_lines BEFORE INSERT ON moderation BEGIN SELECT RAISE(FAIL, 'down'); END");
    await run.finish('quit');
    expect(lines()).toEqual([]);
    expect(db().prepare('SELECT state, archived FROM runs WHERE id = ?').get(run.ticket.run)).toMatchObject({ state: 'ended', archived: 1 });
    spy.mockRestore();
  });

  it("is noted after its statistics' row, which says they were read: an end taken up again never notes it twice", async () => {
    const { run, press, lines, db } = await aRun('twice@example.com');
    const rows = () => (db().prepare('SELECT COUNT(*) AS n FROM run_stats WHERE run = ?').get(run.ticket.run) as { n: number }).n;
    const proto = Replays.prototype as unknown as { noteScripted(...args: unknown[]): Promise<void> };
    const real = proto.noteScripted;
    const seen: number[] = [];
    const spy = vi.spyOn(proto, 'noteScripted').mockImplementation(function (this: unknown, ...args) {
      seen.push(rows());
      return real.apply(this, args);
    });
    await press(300, { 12: [WALK] });
    await run.finish('quit');
    spy.mockRestore();
    expect(seen).toEqual([1]);
    expect(lines()).toHaveLength(1);
  });

  it("the outside-script alert doesn't count them until they're measured; the listing does", () => {
    expect(OUTSIDE_ACTIONS).not.toContain(WALK_ACTION);
    expect(OUTSIDE_ACTIONS).not.toContain(WINDOW_ACTION);
    expect(LISTED_ACTIONS).toEqual([...OUTSIDE_ACTIONS, WALK_ACTION, WINDOW_ACTION]);
  });

  it("an archive is scanned by its run's tier and the build its first act header names", () => {
    const { count, bytes } = batch(2, 0, [100, [STILL, ...WINDOW]]);
    const archive = (build: string) => ({ batches: [{ n: 1, act: 2, from_tick: 0, ticks: count, turns: btoa(String.fromCharCode(...bytes)), log: JSON.stringify({ header: { build } }) }] });
    expect(scanArchiveScripted(archive('20261222.1 ·8bebe20cc'), 246)).toMatchObject({ walk: null, window: { act: 2, tick: 100 } });
    expect(scanArchiveScripted(archive('20261120.1 ·8bebe20cc'), 246)).toBeNull();
    expect(scanArchiveScripted(archive('20261222.1 ·8bebe20cc'), null)).toBeNull();
    expect(scanArchiveScripted(null, 246)).toBeNull();
    expect(scanArchiveScripted({ batches: [null, { turns: '%%%' }] }, 246)).toBeNull();
  });
});
