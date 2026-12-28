// Online runs (HOR-7089; the design, section 5): the game's own run client (src/game/online/run.ts) against the
// Worker's handler on fakes.ts. A Softcore and a Hardcore run play to a boss's fall; a sped-up game, a pulled
// connection and a reload mid-run each end as designed; and the batches' checks refuse what a run can't do.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { creditStops, SPARE_MOST_MS } from '../src/runs.ts';
import { PENDING_FIRST_MS } from '../src/account.ts';
import { BATCH_EVERY_MS, BATCH_TICKS_MOST, gainsMost, ITEMS_A_MINUTE, SILENCE_GRACE_MS, SILENCE_MS, TICKET_AGAIN_MS } from '../src/runLimits.ts';
import { saveHash } from '../src/saveHash.ts';
const { SAVE_MOST } = (await import('../../src/game/online/runPatch.ts' as string)) as { SAVE_MOST: number };
const { buryHero } = (await import('../../src/game/meta.ts' as string)) as { buryHero(save: Record<string, any>, cls: string): void };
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
  replay?: string;
}
interface Run {
  ticket: Record<string, any>;
  act: number;
  over: Ended | null;
  ranked: boolean;
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  actTail(commands: unknown[], run?: string): void;
  event(kind: string, data?: Record<string, unknown>): void;
  stop(kind: 'pause' | 'load' | 'pick' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  nextAct(): Promise<number | null>;
  takeSeed(): number | null;
  finish(end: string): Promise<void>;
  leave(): void;
  hidden(): void;
  begin(): void;
  settle(): Promise<void>;
  abandon(): Promise<void>;
}
interface Sync {
  version: number;
  save: Save;
  reload(why: string): Promise<void>;
  flush(): Promise<void>;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient, CALL_WAIT_MS } = (await import(paths.api)) as { OnlineClient: new (transport: Transport) => { load(mode: string): Promise<Answer> } & Record<string, any>; CALL_WAIT_MS: number };
const { OnlineRun, recoverRuns, TAIL_KEY, TAILS_ASIDE_KEY, RUN_KEY } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run;
    ticket(client: unknown, sync: Sync, ask: Record<string, unknown>, wait?: (ms: number) => Promise<void>): Promise<Record<string, any>>;
  };
  recoverRuns(client: unknown, mode: string, ended?: (run: { locked: boolean }) => void): Promise<{ open: unknown; locked: { cls: string; replay: string | null }[] } | null>;
  TAIL_KEY(mode: string): string;
  TAILS_ASIDE_KEY(mode: string): string;
  RUN_KEY(mode: string): string;
};

const CLS = 'sorceress';
const STILL = { move: { x: 0, y: 0 } };
const TICKS_A_SECOND = 30;

/** localStorage as the device has it: where a Hardcore tail is kept. */
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

/** A plain item as the save holds one, picked up in the run. */
const item = (id: string) => ({ id, base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [] });

/** Never settles: a request the closed page dropped, or an answer it never heard. */
const never = () => new Promise<never>(() => {});

/**
 * A page of the game: its client, its copy and sync, and a connection the test can pull (`up`). `before` holds every
 * request on its way to the server and `after` every answer on its way back. Once the page is `gone` (closed) nothing
 * reaches it again: a request still on its way arrives only if it was sent with keepalive, as a browser's does, and no
 * answer is heard.
 */
async function page(server: ReturnType<typeof testServer>, token: string, mode: 'softcore' | 'hardcore') {
  // `lose`: the next answers lost on their way back, the server having taken the call (HOR-7491).
  const line: { up: boolean; gone: boolean; before: Promise<void> | null; after: Promise<void> | null; sent: number; lose: number } = { up: true, gone: false, before: null, after: null, sent: 0, lose: 0 };
  const transport: Transport = {
    async call(method, path, body, keepalive) {
      if (!line.up) return { status: null, body: {} };
      line.sent++;
      if (line.gone && !keepalive) return never();
      if (line.before && !(line.gone && keepalive)) await line.before;
      if (line.gone && !keepalive) return never();
      const answer = await server.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(body !== undefined && { body }) });
      const read = { status: answer.status, body: (await answer.json()) as Record<string, any> };
      if (line.after) await line.after;
      if (line.lose > 0) {
        line.lose--;
        return { status: null, body: {} };
      }
      return line.gone ? never() : read;
    },
  };
  const client = new OnlineClient(transport);
  const { body } = await client.load(mode);
  const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
  const sync = new OnlineSync(client, mode, body.save, body.version, hooks);
  return { client, sync, hooks, line, mode };
}

/** A player signed in, with a page in `mode`. */
async function player(mode: 'softcore' | 'hardcore' = 'softcore', env: Parameters<typeof testServer>[0] = {}) {
  const server = testServer(env);
  const { body } = await signIn(server, `${mode}@example.com`, { session: 'bearer' });
  const token = body.session.token!;
  return { server, token, page: await page(server, token, mode) };
}

type Page = Awaited<ReturnType<typeof page>>;

/** A run's ticket and its client, the run's clock the server's. */
async function startRun(server: ReturnType<typeof testServer>, p: Page, ask: Record<string, unknown> = {}) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', ...ask });
  if ('refused' in ticket) return { refused: ticket.refused as string, run: null as unknown as Run, ended: [] as Ended[], unranked: [] as string[] };
  const ended: Ended[] = [];
  // The rules the server said took the run off the board, as the game hears them (HOR-9459).
  const unranked: string[] = [];
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: (e: Ended) => ended.push(e), trouble: vi.fn(), unranked: (cause: string) => unranked.push(cause) }, () => server.now);
  run.sum = () => 0x1234;
  return { refused: null, run, ended, ticket, unranked };
}

/** `seconds` of play: a still turn a tick, the clock moving with them (`speed` ticks a real tick). */
function play(server: ReturnType<typeof testServer>, run: Run, seconds: number, speed = 1) {
  const ticks = Math.round(seconds * TICKS_A_SECOND * speed);
  for (let i = 0; i < ticks; i++) run.turn(STILL);
  server.advance(seconds * 1000);
}

/** What a run does to the hero as the game writes it: her saved run's experience and level, gold, items picked up. */
function gain(save: Save, { xp = 0, gold = 0, items = [] as string[] } = {}, cls = CLS) {
  save.heroes ??= {};
  const hero = (save.heroes[cls] ??= {});
  hero.run ??= { version: 1, cls, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
  hero.run.run.xp += xp;
  hero.run.run.level = 1 + Math.floor(hero.run.run.xp / 500);
  save.gold += gold;
  save.inventoryByClass[cls] = [...(save.inventoryByClass[cls] ?? []), ...items.map(item)];
}

/** The server's save and its runs, as stored. */
async function serverSide(server: ReturnType<typeof testServer>, token: string, mode = 'softcore') {
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const save = (await (await server.call('GET', `/v1/save/${mode}`, { headers: auth })).json()) as { version: number; save: Save; hash: string };
  const state = (await (await server.call('GET', `/v1/run/${mode}`, { headers: auth })).json()) as { open: Record<string, any> | null; locked: { cls: string; replay: string | null }[] };
  const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(`:${mode}`))![1];
  const runs = object.storage.db.prepare('SELECT * FROM runs').all() as Record<string, any>[];
  const turns = object.storage.db.prepare('SELECT * FROM turns_all ORDER BY tail, n').all() as Record<string, any>[];
  const events = object.storage.db.prepare('SELECT * FROM events_all').all() as Record<string, any>[];
  return { ...save, state, runs, turns, events };
}

/** How many times each id is held in a save. */
function idCounts(save: Save) {
  const ids = new Map<string, number>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    const r = v as Record<string, unknown>;
    if (typeof r.id === 'string' && typeof r.base === 'string' && Array.isArray(r.mods)) ids.set(r.id, (ids.get(r.id) ?? 0) + 1);
    Object.values(r).forEach(walk);
  };
  walk(save);
  return ids;
}

describe("a run's ticket", () => {
  it('hands out a run id, the run and first act seeds, the server time, the build, the data hash and the mode', async () => {
    const { server, page: p } = await player();
    const { run, ticket } = await startRun(server, p);
    expect(ticket).toMatchObject({ cls: CLS, kind: 'run', mode: 'softcore', difficulty: 'normal', tier: null, build: 'dev', data: 'abc123', now: server.now, every: BATCH_EVERY_MS.softcore, silence: SILENCE_MS.softcore });
    expect(ticket!.run).toMatch(/^r[A-Za-z0-9]{16}$/);
    expect(ticket!.seed).not.toBe(ticket!.act.seed);
    // The thresholds stay on the server: the ticket says how often to send and the pause cap the Esc menu shows (HOR-7092,
    // decision 8), never what's checked.
    expect(Object.keys(ticket!).sort()).toEqual(['act', 'build', 'chain', 'cls', 'data', 'difficulty', 'every', 'kind', 'mode', 'now', 'pause', 'run', 'seed', 'silence', 'tier']);
    expect(run.takeSeed()).toBe(ticket!.act.seed);
  });

  it('starts from the server save: a copy that moved on alone is brought back to it first', async () => {
    const { server, page: p } = await player();
    p.sync.save.gold = 999_999;
    const { ticket } = await startRun(server, p);
    expect(ticket).toBeTruthy();
    expect(p.sync.save.gold).toBe(0);
  });

  it("refuses a run the hero can't start: a difficulty she hasn't opened", async () => {
    const { server, page: p } = await player();
    expect((await startRun(server, p, { difficulty: 'hell' })).refused).toBe('run_refused');
  });
});

describe('a Softcore run to a boss’s fall', () => {
  it('sends batches every 30 s, the boss at once, the next act only then, and ends won and ranked', async () => {
    const { server, token, page: p } = await player('softcore');
    const { run, ended, ticket } = await startRun(server, p);
    run.stop(null);
    run.actHeader({ act: 0, start: { kind: 'run' } });
    for (let batch = 1; batch <= 4; batch++) {
      play(server, run, 30);
      gain(p.sync.save, { xp: 600, gold: 250, items: [`it${batch}aaaaaaaaaaaa`] });
      await run.send();
    }
    // Andariel falls: at once, between batches.
    play(server, run, 7);
    gain(p.sync.save, { xp: 900, gold: 400 });
    run.event('boss', { act: 1, last: false });
    await run.send();
    // Through her portal: Act II's seed, only now.
    const seed = await run.nextAct();
    expect(seed).toEqual(expect.any(Number));
    expect(seed).not.toBe(ticket!.act.seed);
    expect(run.act).toBe(2);
    play(server, run, 20);
    gain(p.sync.save, { xp: 300, items: ['it5aaaaaaaaaaaa'] });
    // The act's last boss falls (a win is his: HOR-7484), and the run ends won.
    run.event('boss', { act: 2, last: true });
    await run.finish('won');

    expect(ended).toEqual([{ reason: 'won', ranked: true, replay: 'queued' }]);
    const s = await serverSide(server, token);
    expect(s.runs).toHaveLength(1);
    // The last boss's batch and the win's end go as one: an end goes with every batch till one carrying it is answered
    // (HOR-7457), so the boss's batch, still in flight as the run finishes, carries it.
    expect(s.runs[0]).toMatchObject({ state: 'ended', reason: 'won', ranked: 1, replay: 'queued', locked: 0, acts: 2, batches: 7, ticks: (4 * 30 + 7 + 20) * TICKS_A_SECOND });
    expect(s.events.map((e) => e.kind)).toEqual(['boss', 'boss']);
    // Every tick's turn is kept for the replay, batch by batch, the act's header with its first.
    expect(s.turns.reduce((n, t) => n + t.ticks, 0)).toBe(s.runs[0].ticks);
    expect(JSON.parse(s.turns[0].log)).toMatchObject({ header: { act: 0 } });
    // The hero keeps it all, each item once, and the copy is the server's save, Charsi's wares rolled by the server.
    expect(s.save.gold).toBe(4 * 250 + 400);
    expect(s.save.heroes[CLS].run.run.xp).toBe(4 * 600 + 900 + 300);
    expect([...idCounts(s.save).entries()].filter(([id]) => id.startsWith('it'))).toEqual([1, 2, 3, 4, 5].map((n) => [`it${n}aaaaaaaaaaaa`, 1]));
    expect(s.save.stockByClass[CLS]?.length).toBeGreaterThan(0);
    expect(await saveHash(p.sync.save)).toBe(s.hash);
    expect(p.sync.version).toBe(s.version);
    expect(s.state.open).toBeNull();
  });
});

describe('a Hardcore run to a boss’s fall', () => {
  it('sends batches every 30 s, keeps the tail on the device between them, and ends won and ranked', async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run, ended, ticket } = await startRun(server, p);
    expect(ticket!.every).toBe(BATCH_EVERY_MS.hardcore);
    run.stop(null);
    for (let batch = 1; batch <= 9; batch++) {
      play(server, run, BATCH_EVERY_MS.hardcore / 1000);
      gain(p.sync.save, { xp: 200, gold: 50 });
      await run.send();
    }
    play(server, run, 4);
    run.event('boss', { act: 5, last: true });
    await run.send();
    play(server, run, 3);
    await run.finish('won');
    expect(ended).toEqual([{ reason: 'won', ranked: true, replay: 'queued' }]);
    const s = await serverSide(server, token, 'hardcore');
    expect(s.runs[0]).toMatchObject({ reason: 'won', ranked: 1, locked: 0, batches: 11 });
    expect(s.save.heroes[CLS].run.run.xp).toBe(9 * 200);
    expect(s.state.locked).toEqual([]);
    // A run ended as it should leaves no tail on the device.
    expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
  });

  it('buries a hero whose death the batch says, even where the changes left her standing', async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run, ended } = await startRun(server, p);
    play(server, run, 10);
    gain(p.sync.save, { xp: 200, items: ['dead1aaaaaaaaaaa'] });
    await run.send();
    play(server, run, 3);
    await run.finish('death');
    expect(ended).toEqual([{ reason: 'death', ranked: true, replay: 'queued' }]);
    const s = await serverSide(server, token, 'hardcore');
    expect(s.save.heroes?.[CLS]).toBeUndefined();
    expect(s.save.inventoryByClass?.[CLS]).toBeUndefined();
    expect(await saveHash(p.sync.save)).toBe(s.hash);
  });

  // HOR-8243 (the owner, 18 Nov): a Hardcore death clears her class's Siege record, as her bank and gear; another class's
  // stays. Both ways: the page burying her in the batch that says it (its changes take the record out), and the server
  // burying her where the page didn't.
  for (const pageBuries of [true, false]) {
    it(`takes her class's Siege record with her, ${pageBuries ? 'the page burying her' : 'the server burying her'} (HOR-8243)`, async () => {
      const { server, token } = await player('hardcore');
      const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':hardcore'))![1];
      const held = JSON.parse((object.storage.db.prepare('SELECT data FROM save').get() as { data: string }).data) as Save;
      held.siege = { [CLS]: { infernal: true, best: { tier: 64, time: 1934.5, kills: 2210 } }, barbarian: { infernal: true } };
      object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(held));
      const p = await page(server, token, 'hardcore');
      const { run, ended } = await startRun(server, p);
      play(server, run, 10);
      gain(p.sync.save, { xp: 200 });
      await run.send();
      play(server, run, 3);
      if (pageBuries) buryHero(p.sync.save, CLS);
      await run.finish('death');
      expect(ended).toEqual([{ reason: 'death', ranked: true, replay: 'queued' }]);
      const s = await serverSide(server, token, 'hardcore');
      expect(s.save.heroes?.[CLS]).toBeUndefined();
      expect(s.save.siege).toEqual({ barbarian: { infernal: true } });
      expect(await saveHash(p.sync.save)).toBe(s.hash);
    });
  }
});

describe('a sped-up game', () => {
  it('ends the run once its game time runs ahead of real time, unranked; the hero keeps what was confirmed', async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, 30);
    gain(p.sync.save, { gold: 300, xp: 100 });
    await run.send();
    // Twice as fast from here.
    for (let i = 0; i < 4 && !run.over; i++) {
      play(server, run, 30, 2);
      gain(p.sync.save, { gold: 300, xp: 100 });
      await run.send();
    }
    expect(ended).toEqual([{ reason: 'speed', ranked: false }]);
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ reason: 'speed', ranked: 0 });
    // The batch that ran ahead wasn't kept: what the batches before it confirmed is the hero's.
    expect(s.save.gold).toBeLessThan(5 * 300);
    expect(s.save.gold).toBeGreaterThanOrEqual(300);
    expect(await saveHash(p.sync.save)).toBe(s.hash);
  });

  it('a slow-motion run keeps going but no longer ranks, and says why once (HOR-9459)', async () => {
    const { server, token, page: p } = await player();
    const { run, unranked } = await startRun(server, p);
    run.stop(null);
    for (let i = 0; i < 6; i++) {
      play(server, run, 30, 0.6);
      await run.send();
    }
    expect(run.over).toBeNull();
    expect(run.ranked).toBe(false);
    expect((await serverSide(server, token)).runs[0]).toMatchObject({ state: 'open', ranked: 0 });
    // Said by the batch that took it off the board alone: the batches after it, still behind, say nothing more.
    expect(unranked).toEqual(['slow']);
  });

  it('pauses within the cap keep a run ranked; past the cap it no longer ranks, and says why (HOR-9459)', async () => {
    const { server, token, page: p } = await player();
    const { run, unranked } = await startRun(server, p);
    run.stop(null);
    play(server, run, 30);
    await run.send();
    run.stop('pause');
    server.advance(60_000);
    // Paused, the page still sends (the timer runs): the batch carries no ticks.
    await run.send();
    run.stop(null);
    play(server, run, 30);
    await run.send();
    expect(run.ranked).toBe(true);
    expect(unranked).toEqual([]);
    run.stop('pause');
    for (let i = 0; i < 12; i++) {
      server.advance(50_000);
      await run.send();
    }
    run.stop(null);
    play(server, run, 5);
    await run.send();
    expect(run.ranked).toBe(false);
    expect((await serverSide(server, token)).runs[0].why).toBe('paused past the cap');
    expect(unranked).toEqual(['paused']);
  });
});

describe("a stop's claim, never past the time its window stood (HOR-7901)", () => {
  it('is whole ms, rounded down, the fraction going with the next batch: an honest run is credited every ms it claims', async () => {
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 30);
    await run.send();
    // A frame on the level-up's cards at 60 fps, and nothing else in the window stood: 16.67 ms. Rounded to 17, the
    // claim passed the window's 16.67 unplayed, the server credited a share of it, and replayService's "a hero after
    // another" failed on 14 Nov's beta gate 1c (claimed 633, credited 616.67).
    run.stop('pick');
    server.advance(1000 / 60);
    run.stop(null);
    play(server, run, 30);
    await run.send();
    let row = (await serverSide(server, token)).runs[0];
    const credited = (stood: string) => {
      const { credit, owed } = JSON.parse(stood) as { credit: Record<string, number>; owed: Record<string, number> };
      return credit.picking + owed.picking;
    };
    expect(row.picking).toBe(16);
    expect(credited(row.stood)).toBe(16);
    // Two more frames of cards: the 0.67 left and these 33.33 make 34, claimed whole.
    run.stop('pick');
    server.advance(2000 / 60);
    run.stop(null);
    play(server, run, 30);
    await run.send();
    row = (await serverSide(server, token)).runs[0];
    expect(row.picking).toBe(50);
    expect(credited(row.stood)).toBe(50);
  });
});

/** A modified game: it times its stops and claims them, but logs none (HOR-7466). */
function unlogged(run: Run) {
  Object.defineProperty(run, 'marks', { get: () => [], set() {} });
}

describe("a slow page keeps its rank (HOR-7772, the round-3 soak: replayService's slow line)", () => {
  it('a run whose act took 8.3 s to load and whose first 6 s of play took 28.5 s on a loaded page still ranks', async () => {
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    // The act loads for 8.3 s before the first tick, marked as the load it is (run.ts: the time to the first tick).
    server.advance(8267);
    run.stop(null);
    // A loaded page: 6 s of game in 28.5 s, its first batch 36.8 s after the ticket, every stop it claimed credited.
    play(server, run, 28.5, 6 / 28.5);
    await run.send();
    expect(run.ranked).toBe(true);
    // At full speed after, it stays ranked.
    play(server, run, 30);
    await run.send();
    expect(run.ranked).toBe(true);
    const row = (await serverSide(server, token)).runs[0];
    expect(row.why).toBeNull();
    expect(JSON.parse(row.stood).credit.loading).toBeGreaterThanOrEqual(8267);
  });

  it('a slow motion past the slack still unranks: 120 s of game in 240 s, nothing claimed', async () => {
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    run.stop(null);
    for (let i = 0; i < 8; i++) {
      play(server, run, 30, 0.5);
      await run.send();
    }
    expect(run.ranked).toBe(false);
    expect((await serverSide(server, token)).runs[0].why).toMatch(/^game time \d+ s behind \d+ s real$/);
  });
});

describe('slow motion claimed as pauses (HOR-7466)', () => {
  it('a game at half speed claiming the other half as pauses, every tick played, no longer ranks', async () => {
    // The red team's proof (HOR-7460): 240 s of game in 480 s of real time, 240 s claimed paused, every batch partly
    // paused. A modified game logs no stop: the time it claims is credited nowhere.
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    unlogged(run);
    run.stop(null);
    for (let i = 0; i < 16; i++) {
      for (let t = 0; t < 15 * TICKS_A_SECOND; t++) {
        run.turn(STILL);
        server.advance(1000 / TICKS_A_SECOND);
        // Each tick takes twice its time: the game calls the other half a pause.
        run.stop('pause');
        server.advance(1000 / TICKS_A_SECOND);
        run.stop(null);
      }
      await run.send();
    }
    await run.finish('death');
    expect(ended).toEqual([expect.objectContaining({ reason: 'death', ranked: false })]);
    const row = (await serverSide(server, token)).runs[0];
    expect(row.paused).toBeGreaterThan(200_000);
    expect(row.why).toMatch(/behind .* s of stops the log doesn't show/);
    expect(JSON.parse(row.stood).credit.paused).toBe(0);
  });

  it('a stretch claimed as a batch goes, that the next turn never shows, is dropped', async () => {
    // A game that says a pause was under way as its batch went, and plays on with no stop in its next turn.
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 30);
    await run.send();
    play(server, run, 10);
    unlogged(run);
    run.stop('pause');
    server.advance(50_000);
    await run.send();
    expect(run.ranked).toBe(true);
    // Twice (HOR-7772: the keep-up's slack is the silence's 60 s now, so one such stretch alone stays within it).
    run.stop(null);
    play(server, run, 10);
    run.stop('pause');
    server.advance(50_000);
    await run.send();
    run.stop(null);
    play(server, run, 30);
    await run.send();
    expect(run.ranked).toBe(false);
    const row = (await serverSide(server, token)).runs[0];
    expect(JSON.parse(row.stood)).toMatchObject({ credit: { paused: 0 }, owed: { paused: 0 } });
  });

  it('honest stops keep a run ranked: a pause inside a batch, one under way as batches go, a hidden page, a long load', async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    // The run's first load, 20 s on a slow device.
    server.advance(20_000);
    run.stop(null);
    run.actHeader({ act: 0, start: { kind: 'run' } });
    play(server, run, 10);
    // A pause inside a batch: begun and ended between its turns.
    run.stop('pause');
    server.advance(40_000);
    run.stop(null);
    play(server, run, 20);
    await run.send();
    // A pause under way as the timer's batch goes (its stop not in the log yet), and as the next goes, no ticks.
    play(server, run, 10);
    run.stop('pause');
    server.advance(20_000);
    await run.send();
    server.advance(60_000);
    await run.send();
    run.stop(null);
    play(server, run, 30);
    await run.send();
    // A hidden page: its batch goes as it hides, and the stop shows as it plays again.
    play(server, run, 5);
    run.hidden();
    server.advance(90_000);
    run.stop(null);
    play(server, run, 25);
    await run.send();
    // Through a portal: a 25 s load the page was hidden for half of, which no act's log records.
    play(server, run, 5);
    await run.nextAct();
    run.stop('load');
    server.advance(12_000);
    run.stop('pause');
    server.advance(13_000);
    run.stop(null);
    run.actHeader({ act: 1, start: { kind: 'run' } });
    play(server, run, 30);
    await run.send();
    play(server, run, 10);
    await run.finish('death');
    expect(ended).toEqual([expect.objectContaining({ reason: 'death', ranked: true })]);
    const row = (await serverSide(server, token)).runs[0];
    const stood = JSON.parse(row.stood);
    // Every ms the game claimed was credited, none owed at the end.
    expect(stood.credit).toEqual({ paused: row.paused, loading: row.loading, picking: row.picking });
    expect(stood.owed).toEqual({ paused: 0, loading: 0, picking: 0 });
    expect(row.paused).toBeGreaterThanOrEqual(40_000 + 80_000 + 90_000 + 13_000);
  });
});

describe('creditStops (HOR-7466)', () => {
  const none = { paused: 0, loading: 0, picking: 0 };
  const shown = (o: Partial<Parameters<typeof creditStops>[1]> = {}) => ({ count: 900, window: 3_600_000, end: false, claims: none, first: new Set<never>(), all: new Set<never>(), tail: new Set<never>(), ...o });
  const fresh = { credit: none, owed: none };
  /** A Stood without its spare, for the cases that read the credit alone. */
  const bare = (x: { credit: unknown; owed: unknown }) => ({ credit: x.credit, owed: x.owed });

  it('credits nothing a batch claims where its turns show no stop, once the next turn shows none either', () => {
    const one = creditStops(fresh, shown({ claims: { paused: 15_000, loading: 3_000, picking: 9_000 } }));
    expect(bare(one)).toEqual({ credit: none, owed: { paused: 15_000, loading: 3_000, picking: 9_000 } });
    expect(bare(creditStops(one, shown()))).toEqual(fresh);
  });

  it('credits each kind its turns or its act’s tail show, and no other', () => {
    const pause = new Set(['pause'] as const);
    expect(creditStops(fresh, shown({ claims: { ...none, paused: 5_000, picking: 4_000 }, all: pause })).credit).toEqual({ ...none, paused: 5_000 });
    expect(creditStops(fresh, shown({ claims: { ...none, picking: 4_000 }, tail: new Set(['pick'] as const), end: true })).credit).toEqual({ ...none, picking: 4_000 });
  });

  it('owes what batches of no ticks claim, credited when the stretch shows as it ends, by its kinds', () => {
    let stood = creditStops(fresh, shown({ count: 0, claims: { ...none, loading: 20_000 } }));
    stood = creditStops(stood, shown({ count: 0, claims: { ...none, paused: 30_000 } }));
    expect(bare(stood)).toEqual({ credit: none, owed: { ...none, loading: 20_000, paused: 30_000 } });
    // A load the page was hidden in: both kinds show in the act's first turn.
    expect(bare(creditStops(stood, shown({ first: new Set(['load', 'pause'] as const), all: new Set(['load', 'pause'] as const) })))).toEqual({ credit: { ...none, loading: 20_000, paused: 30_000 }, owed: none });
    // A stop in its turns but not its first: not the stretch the owed time was claimed for.
    expect(bare(creditStops(stood, shown({ all: new Set(['load', 'pause'] as const) })))).toEqual(fresh);
  });

  it("credits a batch's stops no further than the wall time its window didn't play, however many it shows (HOR-7772's red team D)", () => {
    const pause = new Set(['pause'] as const);
    // A 30 s window that played 15 s of ticks: one Esc menu shown, 10 minutes claimed. Slow motion over a short clear
    // claimed its whole deficit this way; the window shows 15 s stood, no more.
    expect(creditStops(fresh, shown({ count: 450, window: 30_000, claims: { ...none, paused: 600_000 }, all: pause })).credit).toEqual({ ...none, paused: 15_000 });
    // Two stops in it: still the 15 s the window shows, never one window a stop.
    const both = new Set(['pause', 'load'] as const);
    const two = creditStops(fresh, shown({ count: 450, window: 30_000, claims: { ...none, paused: 20_000, loading: 20_000 }, all: both })).credit;
    expect(two.paused + two.loading).toBe(15_000);
    // What's owed is held to its own window as it's claimed: a batch of no ticks in a 30 s window owes 30 s at most.
    const owed = creditStops(fresh, shown({ count: 0, window: 30_000, claims: { ...none, paused: 90_000 } }));
    expect(owed.owed.paused).toBe(30_000);
    // A slow line's late answer: a window that stood 20 s claiming none, then a short one claiming 10 s, credited whole
    // from what the first left; never more than SPARE_MOST_MS carried, however many windows stood unclaimed.
    const late = creditStops(fresh, shown({ count: 300, window: 30_000, all: pause }));
    expect(late.spare).toBe(20_000);
    expect(creditStops(late, shown({ count: 900, window: 30_000, claims: { ...none, paused: 10_000 }, all: pause })).credit).toEqual({ ...none, paused: 10_000 });
    let slow = fresh as ReturnType<typeof creditStops>;
    for (let i = 0; i < 10; i++) slow = creditStops(slow, shown({ count: 450, window: 30_000 }));
    expect(slow.spare).toBe(60_000);
    expect(creditStops(slow, shown({ count: 450, window: 30_000, claims: { ...none, paused: 600_000 }, all: pause })).credit).toEqual({ ...none, paused: 75_000 });
    // An honest pause inside its window is credited whole.
    expect(creditStops(fresh, shown({ count: 600, window: 30_000, claims: { ...none, paused: 10_000 }, all: pause })).credit).toEqual({ ...none, paused: 10_000 });
  });

  it("credits a pause held through a line down: its batches held, then sent together, their windows near nothing (HOR-7772's red team, round 2)", () => {
    const pause = new Set(['pause'] as const);
    // 20 s played, then the Esc menu. The line went down for 50 s: the pause's batches of no ticks were held, and came
    // together as it came back, the first with the whole wait, the others with none; then the first turn shows the pause.
    let stood = creditStops(fresh, shown({ count: 600, window: 30_000, claims: { ...none, paused: 10_000 }, all: pause }));
    stood = creditStops(stood, shown({ count: 0, window: 80_000, claims: { ...none, paused: 30_000 } }));
    stood = creditStops(stood, shown({ count: 0, window: 20, claims: { ...none, paused: 30_000 } }));
    stood = creditStops(stood, shown({ count: 0, window: 20, claims: { ...none, paused: 20_000 } }));
    stood = creditStops(stood, shown({ count: 300, window: 10_000, first: pause, all: pause }));
    // 90 s paused, all of it credited: what the late batches' windows lack carries from the first's, up to the silence.
    expect(stood.credit.paused).toBe(90_000);
    expect(SPARE_MOST_MS).toBe(60_000);
  });

  it('settles what’s owed at the run’s end by its act’s tail', () => {
    const stood = { credit: none, owed: { ...none, paused: 7_000, picking: 3_000 } };
    expect(bare(creditStops(stood, shown({ count: 0, end: true, tail: new Set(['pause'] as const) })))).toEqual({ credit: { ...none, paused: 7_000 }, owed: none });
  });
});

describe('a pulled connection', () => {
  it('keeps the batches and sends them as it can, within the silence', async () => {
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 30);
    gain(p.sync.save, { gold: 100, items: ['keep1aaaaaaaaaaa'] });
    p.line.up = false;
    await run.send();
    play(server, run, 20);
    gain(p.sync.save, { gold: 100 });
    await run.send();
    p.line.up = true;
    play(server, run, 5);
    await run.send();
    expect(run.over).toBeNull();
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'open', batches: 1, ticks: 55 * TICKS_A_SECOND, ranked: 1 });
    expect(s.save.gold).toBe(200);
    expect(idCounts(s.save).get('keep1aaaaaaaaaaa')).toBe(1);
  });

  it('past its silence ends a Softcore run unranked: the hero keeps what was confirmed, nothing locked', async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, 30);
    gain(p.sync.save, { gold: 100, xp: 100 });
    await run.send();
    p.line.up = false;
    play(server, run, 30);
    gain(p.sync.save, { gold: 5000 });
    await run.send();
    play(server, run, 50);
    // The alarm set at the start finds it quiet less than its silence and comes again for it: then it ends.
    await server.fireAlarms({ silence: true });
    await server.fireAlarms({ silence: true });
    await run.send();
    expect(ended).toEqual([{ reason: 'silence', ranked: false }]);
    p.line.up = true;
    // The copy is the server's once it can be read again.
    await vi.waitFor(async () => expect(await saveHash(p.sync.save)).toBe((await serverSide(server, token)).hash), { timeout: 4000 });
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ reason: 'silence', ranked: 0, locked: 0 });
    expect(s.save.gold).toBe(100);
    expect(s.save.heroes[CLS].run.run.xp).toBe(100);
    // Her next run starts.
    expect((await startRun(server, p)).refused).toBeNull();
  });

  it('past its 60 s silence locks a Hardcore hero until her tail is sent; a disconnect never kills her', async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    gain(p.sync.save, { xp: 100, items: ['hc1aaaaaaaaaaaaa'] });
    await run.send();
    p.line.up = false;
    play(server, run, 8);
    // The timer keeps the tail on the device each second; here, as a batch fails.
    await run.send();
    play(server, run, 70);
    await server.fireAlarms({ silence: true });
    await run.send();
    expect(ended).toEqual([{ reason: 'silence', ranked: false, locked: true }]);
    expect(store.has(TAIL_KEY('hardcore'))).toBe(true);
    p.line.up = true;
    let s = await serverSide(server, token, 'hardcore');
    expect(s.runs[0]).toMatchObject({ reason: 'silence', locked: 1, replay: 'waiting' });
    // Alive, with what was confirmed.
    expect(s.save.heroes[CLS].run.run.xp).toBe(100);
    expect(idCounts(s.save).get('hc1aaaaaaaaaaaaa')).toBe(1);
    // Locked: no run, and no action touching her.
    expect((await startRun(server, p)).refused).toBe('locked');
    const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
    const acted = (await (await server.call('POST', '/v1/save/hardcore/actions', { headers: auth, body: { base: s.version, actions: [{ kind: 'unequip', cls: CLS, owner: 'hero', slot: 'weapon' }] } })).json()) as Record<string, any>;
    expect(acted.refused).toEqual({ at: 0, error: 'locked' });
    // The next page sends the tail kept on the device: stored, marked for its replay, and she waits for it.
    const state = await recoverRuns(p.client, 'hardcore');
    expect(state!.locked).toEqual([expect.objectContaining({ cls: CLS, replay: 'tail' })]);
    s = await serverSide(server, token, 'hardcore');
    const tail = s.turns.find((t) => t.tail === 1)!;
    expect(tail).toMatchObject({ from_tick: 10 * TICKS_A_SECOND, ticks: (8 + 70) * TICKS_A_SECOND });
    expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
  });
});

describe("a Hardcore tail kept on the device while another hero plays (HOR-8446)", () => {
  // A run given up on by the page (its line down past the silence, or a call refused) keeps its tail on the device for
  // the next page or the next start of her hero. The player plays another hero meanwhile, as the camp lets them: that
  // run's own tail took the device's one place, the first one's was gone, and her hero was locked for good.
  it('a run lost to a pulled line, then another hero played on the same page: her tail still reaches the server', async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    await run.send();
    p.line.up = false;
    play(server, run, 8);
    await run.send();
    // Past Hardcore's silence (SILENCE_MS: 90 s since the 30 s batches) since the last answer: the page gives up.
    play(server, run, 85);
    await run.send();
    expect(ended).toEqual([{ reason: 'silence', ranked: false, locked: true }]);
    expect(store.has(TAIL_KEY('hardcore'))).toBe(true);
    // The line back before the server's own silence: the player starts her sister, the Amazon, who plays a while.
    p.line.up = true;
    await p.sync.flush();
    const other = await startRun(server, p, { cls: 'amazon' });
    expect(other.refused).toBeNull();
    other.run.stop(null);
    play(server, other.run, 10);
    await other.run.send();
    play(server, other.run, 3);
    (other.run as unknown as { keepTail(): void }).keepTail();
    // The next page: the Amazon's run ends as a reload, and the first hero is never locked for good.
    server.advance(2000);
    const again = await page(server, token, 'hardcore');
    await recoverRuns(again.client, 'hardcore');
    const s = await serverSide(server, token, 'hardcore');
    const first = s.runs.find((r) => r.id === run.ticket.run)!;
    expect(first).toMatchObject({ locked: 1, replay: 'tail' });
    expect(s.turns.find((t) => t.tail === 1 && t.run === run.ticket.run)).toMatchObject({ from_tick: 10 * TICKS_A_SECOND, ticks: 93 * TICKS_A_SECOND });
    // The Amazon's own tail went too.
    expect(s.turns.find((t) => t.tail === 1 && t.run === other.run.ticket.run)).toMatchObject({ from_tick: 10 * TICKS_A_SECOND, ticks: 3 * TICKS_A_SECOND });
    expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
    expect(store.has(TAILS_ASIDE_KEY('hardcore'))).toBe(false);
  });

  it("the other hero's run sends it as it begins: she waits for her replay, not for the next page", async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    await run.send();
    p.line.up = false;
    // Past Hardcore's silence (SILENCE_MS: 90 s since the 30 s batches): the page gives up.
    play(server, run, 91);
    await run.send();
    expect(ended).toEqual([{ reason: 'silence', ranked: false, locked: true }]);
    p.line.up = true;
    await p.sync.flush();
    const other = await startRun(server, p, { cls: 'amazon' });
    other.run.begin();
    await vi.waitFor(async () => {
      const s = await serverSide(server, token, 'hardcore');
      expect(s.runs.find((r) => r.id === run.ticket.run)).toMatchObject({ locked: 1, replay: 'tail' });
    });
    await other.run.finish('quit');
    expect(other.ended).toEqual([expect.objectContaining({ reason: 'quit', ranked: false })]);
    // Nothing of either kept on the device.
    expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
    expect(store.has(TAILS_ASIDE_KEY('hardcore'))).toBe(false);
  });
});

describe('a reload mid-run', () => {
  it('Softcore: the new page ends the run unranked, the hero keeping what was confirmed, and a new run starts', async () => {
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    // This device's run, as begin() marks it.
    store.set(RUN_KEY('softcore'), run.ticket.run);
    run.stop(null);
    play(server, run, 30);
    gain(p.sync.save, { gold: 400, items: ['rl1aaaaaaaaaaaaa'] });
    await run.send();
    play(server, run, 12);
    gain(p.sync.save, { gold: 400, items: ['rl2aaaaaaaaaaaaa'] });
    // The page reloads with no last batch: a new page.
    server.advance(3000);
    const again = await page(server, token, 'softcore');
    // The camp is told the page before's run ended (HOR-7092: THE RUN ENDED), its hero not locked.
    const ended = vi.fn();
    const state = await recoverRuns(again.client, 'softcore', ended);
    expect(state).toEqual({ open: null, locked: [] });
    expect(ended).toHaveBeenCalledWith({ locked: false });
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ reason: 'reload', ranked: 0, locked: 0 });
    expect(s.save.gold).toBe(400);
    expect(idCounts(s.save).get('rl1aaaaaaaaaaaaa')).toBe(1);
    expect(idCounts(s.save).has('rl2aaaaaaaaaaaaa')).toBe(false);
    const fresh = await page(server, token, 'softcore');
    expect((await startRun(server, fresh)).refused).toBeNull();
  });

  it('the page closing sends its last batch: the run ends left, everything kept, no lock in Hardcore', async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    gain(p.sync.save, { xp: 50 });
    await run.send();
    play(server, run, 6);
    gain(p.sync.save, { xp: 50, items: ['left1aaaaaaaaaaa'] });
    run.leave();
    await vi.waitFor(() => expect(ended).toEqual([{ reason: 'left', ranked: false }]));
    const s = await serverSide(server, token, 'hardcore');
    expect(s.runs[0]).toMatchObject({ reason: 'left', locked: 0 });
    expect(s.save.heroes[CLS].run.run.xp).toBe(100);
    expect(idCounts(s.save).get('left1aaaaaaaaaaa')).toBe(1);
    expect(s.state.locked).toEqual([]);
  });

  // A page as the browser closes it (HOR-7090, the last batch): it dies with the close, its requests on their way
  // arriving only if they went with keepalive and no answer heard. A batch on its way as it closes, the run ends left
  // all the same, with every tick the page sent: no lock in Hardcore.
  async function closing(how: (p: Page, run: Run) => Promise<void>) {
    const { server, token, page: p } = await player('hardcore');
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    gain(p.sync.save, { xp: 50 });
    await run.send();
    play(server, run, 6);
    gain(p.sync.save, { xp: 50, items: ['left2aaaaaaaaaaa'] });
    await how(p, run);
    await vi.waitFor(async () => expect((await serverSide(server, token, 'hardcore')).runs[0]).toMatchObject({ state: 'ended', reason: 'left' }));
    const s = await serverSide(server, token, 'hardcore');
    expect(s.runs[0]).toMatchObject({ reason: 'left', locked: 0, ticks: 16 * TICKS_A_SECOND });
    expect(s.save.heroes[CLS].run.run.xp).toBe(100);
    expect(idCounts(s.save).get('left2aaaaaaaaaaa')).toBe(1);
    expect(s.state.locked).toEqual([]);
  }

  it("closed as a browser closes a tab, hidden then gone: the hidden page's batch ends the run left", async () => {
    await closing(async (p, run) => {
      // visibilitychange, then pagehide (Chrome's order on a tab's close): the hidden page's batch is on its way.
      run.hidden();
      run.leave();
      p.line.gone = true;
    });
  });

  it("a hidden page's batch carries the world as it was hidden, whatever the game does as it hides after (HOR-7503)", async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    await run.send();
    play(server, run, 5);
    // The world as the page hid; then the game's own hide work (its pause, its gold banked), in a listener that may run
    // first or after, before the batch's moment: anything it touched must not be in the batch's checksum.
    let world = 0xabc;
    run.sum = () => world;
    run.hidden();
    world = 0xdef;
    await run.settle();
    let s = await serverSide(server, token, 'hardcore');
    expect(s.turns.at(-1)).toMatchObject({ from_tick: 10 * TICKS_A_SECOND, ticks: 5 * TICKS_A_SECOND, sum: 0xabc });
    // Shown again, played on, hidden again and closed: the closing page's end, at the tick it hid, says the same world.
    run.stop(null);
    world = 0x123;
    play(server, run, 3);
    run.hidden();
    world = 0x456;
    await run.settle();
    run.leave();
    await vi.waitFor(async () => expect((await serverSide(server, token, 'hardcore')).runs[0]).toMatchObject({ state: 'ended', reason: 'left' }));
    s = await serverSide(server, token, 'hardcore');
    expect(s.turns.map((t: Record<string, any>) => [t.from_tick, t.ticks, t.sum])).toEqual([
      [0, 10 * TICKS_A_SECOND, 0x1234],
      [10 * TICKS_A_SECOND, 5 * TICKS_A_SECOND, 0xabc],
      [15 * TICKS_A_SECOND, 3 * TICKS_A_SECOND, 0x123],
      [18 * TICKS_A_SECOND, 0, 0x123],
    ]);
  });

  it("closed while a batch's answer is on its way: the batch is sent again as the run's end", async () => {
    await closing(async (p, run) => {
      p.line.after = never();
      void run.send();
      await vi.waitFor(() => expect(p.line.sent).toBe(4));
      run.leave();
      p.line.gone = true;
    });
  });

  it('closed while a batch is still on its way, and the browser drops it: its end goes in its place', async () => {
    await closing(async (p, run) => {
      p.line.before = never();
      void run.send();
      await vi.waitFor(() => expect(p.line.sent).toBe(4));
      p.line.gone = true;
      run.leave();
    });
  });

  it("a batch the server holds, sent again changed as the run's end, is refused: the run plays on", async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run } = await startRun(server, p);
    const sent: Record<string, any>[] = [];
    const runBatch = p.client.runBatch.bind(p.client);
    p.client.runBatch = (mode: string, body: Record<string, any>, keepalive?: boolean) => (sent.push(body), runBatch(mode, body, keepalive));
    run.stop(null);
    play(server, run, 10);
    await run.send();
    const answer = await runBatch('hardcore', { ...sent[0], sum: sent[0].sum + 1, end: 'left' }, true);
    expect(answer).toMatchObject({ status: 409, body: { error: 'behind' } });
    expect((await serverSide(server, token, 'hardcore')).runs[0]).toMatchObject({ state: 'open', reason: null, batches: 1 });
  });

  it('Hardcore without a last batch: the tail the device kept is sent, and the hero waits for its replay', async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    await run.send();
    play(server, run, 7);
    // The timer's second: the tail onto the device.
    (run as unknown as { keepTail(): void }).keepTail();
    server.advance(2000);
    const again = await page(server, token, 'hardcore');
    const ended = vi.fn();
    const state = await recoverRuns(again.client, 'hardcore', ended);
    expect(state!.locked).toEqual([expect.objectContaining({ cls: CLS, replay: 'tail' })]);
    // The camp says the run ended, and that the hero waits for her last seconds (HOR-7092).
    expect(ended).toHaveBeenCalledWith({ locked: true });
    const s = await serverSide(server, token, 'hardcore');
    expect(s.runs[0]).toMatchObject({ reason: 'reload', locked: 1, replay: 'tail' });
    expect(s.turns.find((t) => t.tail === 1)).toMatchObject({ from_tick: 10 * TICKS_A_SECOND, ticks: 7 * TICKS_A_SECOND });
  });

  it("another device's run still playing is left to it, and the camp is told nothing", async () => {
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    play(server, run, 10);
    await run.send();
    store.delete(RUN_KEY('softcore'));
    const other = await page(server, token, 'softcore');
    const ended = vi.fn();
    expect((await recoverRuns(other.client, 'softcore', ended))!.open).toMatchObject({ run: run.ticket.run });
    expect(ended).not.toHaveBeenCalled();
  });

  it('Hardcore, a tail the server refuses: the run still ends, her hero locked, never left open and unlocked', async () => {
    // Past BATCH_TICKS_MOST played with no batch confirmed: more turns than any tail may carry. A page in real
    // time never keeps so many (its own silence ends the run first); the replay check's sped-up page did, and the refused
    // tail left her run open, unlocked and never replayed (HOR-7092).
    const { server, token, page: p } = await player('hardcore');
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, BATCH_TICKS_MOST / TICKS_A_SECOND + 10);
    (run as unknown as { keepTail(): void }).keepTail();
    server.advance(2000);
    const again = await page(server, token, 'hardcore');
    const ended = vi.fn();
    const state = await recoverRuns(again.client, 'hardcore', ended);
    expect(state!.open).toBeNull();
    expect(state!.locked).toEqual([expect.objectContaining({ cls: CLS, replay: 'waiting' })]);
    expect(ended).toHaveBeenCalledWith({ locked: true });
    const s = await serverSide(server, token, 'hardcore');
    expect(s.runs[0]).toMatchObject({ reason: 'reload', locked: 1, replay: 'waiting' });
    // The tail no server takes is dropped: the next page doesn't send it again.
    expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
  });

  it('a new start ends a run left open, as a reload does', async () => {
    const { server, token, page: p } = await player();
    const first = await startRun(server, p);
    play(server, first.run, 30);
    await first.run.send();
    const second = await startRun(server, p);
    expect(second.refused).toBeNull();
    const s = await serverSide(server, token);
    expect(s.runs.map((r) => [r.state, r.reason])).toEqual(expect.arrayContaining([['ended', 'reload'], ['open', null]]));
  });
});

describe("a ticket's answer lost on the way (HOR-7491)", () => {
  /** A ticket asked for as the game asks, its waits between tries at once. */
  const ask = (p: Page, more: Record<string, unknown> = {}) => OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', ...more }, async () => {});
  /** The ask's raw call, its key as given. */
  const rawStart = async (server: ReturnType<typeof testServer>, token: string, p: Page, key: string) => {
    const hash = await saveHash(p.sync.save as never);
    const answer = await server.call('POST', `/v1/run/${p.mode}/start`, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, body: { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version: p.sync.version, hash, key } });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };

  it('Hardcore: the game asks again with the same key and gets the run its first try opened, nothing locked', async () => {
    const { server, token, page: p } = await player('hardcore');
    p.line.lose = 1;
    const ticket = await ask(p);
    expect('refused' in ticket).toBe(false);
    const s = await serverSide(server, token, 'hardcore');
    expect(s.runs).toHaveLength(1);
    expect(s.runs[0]).toMatchObject({ id: (ticket as { run: string }).run, state: 'open', locked: 0 });
    expect(s.state.locked).toEqual([]);
    // And it plays on from there: its batches are the run's.
    const run = new OnlineRun(ticket as never, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => server.now);
    run.sum = () => 0x1234;
    play(server, run, 10);
    await run.send();
    expect((await serverSide(server, token, 'hardcore')).runs[0]).toMatchObject({ state: 'open', batches: 1 });
  });

  it('every try lost, the player presses the start again: the same run, never locked; its ticket the first one', async () => {
    const { server, token, page: p } = await player('hardcore');
    // The first try and the game's four more (run.ts TICKET_AGAIN_AFTER).
    p.line.lose = 5;
    expect(await ask(p)).toEqual({ refused: 'offline' });
    const opened = (await serverSide(server, token, 'hardcore')).runs;
    expect(opened).toHaveLength(1);
    server.advance(8000);
    const again = await ask(p);
    expect(again).toMatchObject({ run: opened[0].id, now: opened[0].started, seed: opened[0].seed });
    const s = await serverSide(server, token, 'hardcore');
    expect(s.runs).toHaveLength(1);
    expect(s.state.locked).toEqual([]);
  });

  it("calls stalled till the page gives each up, the game's own tries after them: the same run, never locked (HOR-8929)", async () => {
    // Live, 2 Dec: a Hardcore tier's ticket call was taken and its answer stalled till the page gave it up (api.ts
    // CALL_WAIT_MS, 20 s); the game's next try, 1 s later with the same key, found the run it opened 21 s old with no
    // batch and ended it as a reload, past the 15 s window. Her hero locked for a tail no device held: the page never
    // had the ticket, so it never played a tick of that run.
    const { server, token, page: p } = await player('hardcore');
    // The first try and the next stalled, the third answered: tries at 0, 21 and 43 s.
    p.line.lose = 2;
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' }, async (ms) => void server.advance(CALL_WAIT_MS + ms));
    expect(ticket).not.toHaveProperty('refused');
    const s = await serverSide(server, token, 'hardcore');
    expect(s.runs).toHaveLength(1);
    expect(s.runs[0]).toMatchObject({ id: ticket.run, state: 'open', locked: 0 });
    expect(s.state.locked).toEqual([]);
  });

  it('the same key past TICKET_AGAIN_MS, or after a batch: the run began, so it ends as a reload and the tail rule stands', async () => {
    const late = await player('hardcore');
    const first = await rawStart(late.server, late.token, late.page, 'key0000000000001');
    expect(first.status).toBe(200);
    late.server.advance(TICKET_AGAIN_MS + 1000);
    expect((await rawStart(late.server, late.token, late.page, 'key0000000000001')).body.error).toBe('locked');
    const s = await serverSide(late.server, late.token, 'hardcore');
    expect(s.runs[0]).toMatchObject({ reason: 'reload', locked: 1 });

    const sent = await player('hardcore');
    const opened = await rawStart(sent.server, sent.token, sent.page, 'key0000000000002');
    const run = new OnlineRun(opened.body as never, sent.page.client, sent.page.sync, { ended: vi.fn(), trouble: vi.fn() }, () => sent.server.now);
    run.sum = () => 0x1234;
    play(sent.server, run, 5);
    await run.send();
    expect((await rawStart(sent.server, sent.token, sent.page, 'key0000000000002')).body.error).toBe('locked');
  });

  it('another ask (another key, or none) ends the open run as before', async () => {
    const { server, token, page: p } = await player();
    const first = await ask(p);
    // A fresh press: a new key (its last ask was answered), so the run left open ends.
    const second = await ask(p);
    expect('refused' in second).toBe(false);
    expect((second as { run: string }).run).not.toBe((first as { run: string }).run);
    const s = await serverSide(server, token);
    expect(s.runs.map((r) => [r.state, r.reason])).toEqual(expect.arrayContaining([['ended', 'reload'], ['open', null]]));
  });
});

describe('another device, and a new start while the last batch is unanswered', () => {
  it("a page opening leaves another device's run alone while it still sends, and ends one this device left", async () => {
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    play(server, run, 30);
    await run.send();
    // Another device (nothing of this run on it) opens 10 s later: the run goes on.
    server.advance(10_000);
    const other = await page(server, token, 'softcore');
    expect((await recoverRuns(other.client, 'softcore'))!.open).toMatchObject({ run: run.ticket.run });
    play(server, run, 10);
    await run.send();
    expect(run.over).toBeNull();
    // This device's own run, marked as it began, ends as its page opens again, however recent its last batch.
    // (begin() marks it so as the run's batches start.)
    store.set(RUN_KEY('softcore'), run.ticket.run);
    const again = await page(server, token, 'softcore');
    expect((await recoverRuns(again.client, 'softcore'))!.open).toBeNull();
    expect((await serverSide(server, token)).runs[0]).toMatchObject({ reason: 'reload' });
    (run as unknown as { close(e: unknown): void }).close({ reason: 'reload', ranked: false });
  });

  it("another device starting ends this one's Hardcore run: its tail is sent at once, the hero waits for the replay", async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run, ended } = await startRun(server, p);
    play(server, run, 10);
    await run.send();
    play(server, run, 4);
    const other = await page(server, token, 'hardcore');
    await OnlineRun.ticket(other.client, other.sync, { cls: 'amazon', kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    play(server, run, 4);
    await run.send();
    expect(ended).toEqual([{ reason: 'reload', ranked: false, locked: true, replay: 'waiting' }]);
    const s = await serverSide(server, token, 'hardcore');
    expect(s.state.locked).toEqual([expect.objectContaining({ cls: CLS, replay: 'tail' })]);
    expect(s.turns.find((t) => t.tail === 1)).toMatchObject({ from_tick: 10 * TICKS_A_SECOND, ticks: 8 * TICKS_A_SECOND });
  });

  it('a new start while the last run’s end is unanswered: that run is answered first, its end sent again (HOR-7703)', async () => {
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    play(server, run, 30);
    await run.send();
    p.line.up = false;
    await run.finish('quit');
    expect(run.over).toBeNull();
    p.line.up = true;
    await run.settle();
    if (!run.over) await run.abandon();
    expect(run.over).toMatchObject({ reason: 'quit' });
    const next = await startRun(server, p);
    expect(next.refused).toBeNull();
    const s = await serverSide(server, token);
    expect(s.runs.find((r) => r.id === run.ticket.run)).toMatchObject({ state: 'ended', reason: 'quit', locked: 0 });
  });
});

// A new start while the last run's end went unanswered once (HOR-7703): NEXT TIER, PLAY AGAIN or CONTINUE pressed
// as the end's call was lost on a flaky line, the line back by then. settle() waited only for a call in flight, found
// none between two tries, and the start left the run (abandon): the server ended it `reload` on its last batch, the end
// never sent again, and the next ticket's `differs` made the copy that save. What the run found since its last batch
// (a tier's boss and its clear, a death's gold and items) was gone.
describe("a new start while the last run's end went unanswered once (HOR-7703)", () => {
  const noWait = async () => {};
  for (const end of ['death', 'won', 'quit'] as const)
    it(`${end}: the end goes again before the start gives up on it, and everything the run found is kept`, async () => {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      gain(p.sync.save, { gold: 100, items: ['endlost1aaaaaaaa'] });
      await run.send();
      play(server, run, 20);
      gain(p.sync.save, { gold: 400, xp: 200, items: ['endlost2aaaaaaaa'] });
      if (end === 'won') run.event('boss', { act: 1, last: true });
      p.line.up = false;
      await run.finish(end);
      expect(run.over).toBeNull();
      p.line.up = true;
      // The next start, as Game.ts withTicket asks it.
      await (run.settle as (wait?: () => Promise<void>) => Promise<void>)(noWait);
      if (!run.over) await run.abandon();
      expect(ended.map((e) => e.reason)).toEqual([end]);
      const s = await serverSide(server, token);
      expect(s.runs[0]).toMatchObject({ state: 'ended', reason: end });
      expect(s.save.gold).toBe(500);
      expect(idCounts(s.save).get('endlost2aaaaaaaa')).toBe(1);
      const next = await startRun(server, p);
      expect(next.refused).toBeNull();
      expect(p.sync.save.gold).toBe(500);
    });

  it('the line still down: tried a few times, then left as before, and the server ends it', async () => {
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    play(server, run, 30);
    await run.send();
    p.line.up = false;
    await run.finish('quit');
    await (run.settle as (wait?: () => Promise<void>) => Promise<void>)(noWait);
    expect(run.over).toBeNull();
    p.line.up = true;
    await run.abandon();
    expect(run.over).toMatchObject({ reason: 'reload' });
    expect((await serverSide(server, token)).runs[0]).toMatchObject({ state: 'ended', reason: 'reload' });
  });
});

describe("an act's log beside its turns", () => {
  it("begun while a batch is on its way (a slow device's act loading) goes with the next batch, never lost", async () => {
    // Hardcore's batches every 10 s: on a slow line one is often on its way as the act's log begins (HOR-7090). Its
    // answer cleared the log it had sent, the header written into it since included, and the replay found none.
    const { server, token, page: p } = await player('hardcore');
    const { run } = await startRun(server, p);
    let answered!: () => void;
    p.line.before = new Promise<void>((done) => (answered = done));
    const sent = p.line.sent;
    const first = run.send();
    await vi.waitFor(() => expect(p.line.sent).toBe(sent + 1));
    run.actHeader({ act: 1, view: { halfW: 533, halfH: 300 } });
    p.line.before = null;
    answered();
    await first;
    play(server, run, 5);
    await run.send();
    const { turns } = await serverSide(server, token, 'hardcore');
    expect(turns.map((t) => t.log && JSON.parse(t.log).header)).toEqual([null, { act: 1, view: { halfW: 533, halfH: 300 } }]);
  });
});

describe('SAVE AND EXIT with a batch on its way (HOR-7630)', () => {
  it("ends with the world as she left it, however late its batch goes: never the camp's she's in by then", async () => {
    // A busy machine's last timer batch slow to be answered: the end waits behind it, and its checksum was taken only as it
    // went, from the camp's world SAVE AND EXIT had gone on to; the replay never met it and refused the honest run.
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, 20);
    let answered!: () => void;
    p.line.before = new Promise<void>((done) => (answered = done));
    const sent = p.line.sent;
    const first = run.send();
    await vi.waitFor(() => expect(p.line.sent).toBe(sent + 1));
    // She plays on a little, leaves (the world as she stands: 0x1234), and the game is in the camp before the answer.
    play(server, run, 2);
    const left = run.finish('quit');
    await Promise.resolve();
    run.sum = () => 0xcafe;
    p.line.before = null;
    answered();
    await first;
    await left;
    expect(ended).toEqual([{ reason: 'quit', ranked: false }]);
    const { turns } = await serverSide(server, token);
    expect(turns.map((t) => [t.from_tick, t.ticks, t.sum])).toEqual([
      [0, 20 * TICKS_A_SECOND, 0x1234],
      [20 * TICKS_A_SECOND, 2 * TICKS_A_SECOND, 0x1234],
    ]);
  });
});

describe("a batch's checks", () => {
  it('refuses gains its minutes can’t give: the run ends, the hero keeps what was confirmed', async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    gain(p.sync.save, { gold: 200 });
    await run.send();
    play(server, run, 30);
    gain(p.sync.save, { gold: 50_000_000 });
    await run.send();
    expect(ended).toEqual([{ reason: 'refused', ranked: false }]);
    const s = await serverSide(server, token);
    expect(s.runs[0].why).toMatch(/gold/);
    expect(s.save.gold).toBe(200);
  });

  it("in Hardcore locks her for her tail (HOR-7603): a forged batch as she's about to die never ends her run alive", async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    gain(p.sync.save, { xp: 100, items: ['hcforgeaaaaaaaaa'] });
    await run.send();
    // Low on life, a modded game sends a batch the server refuses: the run ends refused, and she's locked.
    play(server, run, 5);
    (p.sync.save as any).pandemonium = { pk1: ['forgedkeyaaaaaaa'] };
    await run.send();
    expect(ended).toEqual([{ reason: 'refused', ranked: false, locked: true, replay: 'waiting' }]);
    const s = await serverSide(server, token, 'hardcore');
    expect(s.runs[0]).toMatchObject({ reason: 'refused', locked: 1, replay: 'tail' });
    expect(String(s.runs[0].why)).toMatch(/pandemonium/);
    // Her last seconds went at once, from the last batch confirmed: the refused batch's ticks among them, for its replay.
    expect(s.turns.find((t) => t.tail === 1)).toMatchObject({ from_tick: 10 * TICKS_A_SECOND, ticks: 5 * TICKS_A_SECOND });
    expect(store.has(TAIL_KEY('hardcore'))).toBe(false);
    // Locked: no run starts for her till the replay settles it.
    expect((await startRun(server, p)).refused).toBe('locked');
    // An honest Hardcore run is unaffected, and Softcore's refusal locks nothing.
    const soft = await player();
    const other = await startRun(soft.server, soft.page);
    play(soft.server, other.run, 10);
    (soft.page.sync.save as any).pandemonium = { pk1: ['forgedkeyaaaaaaa'] };
    await other.run.send();
    expect(other.ended).toEqual([{ reason: 'refused', ranked: false }]);
  });

  it('refuses experience past what its acts give', async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    gain(p.sync.save, { xp: 3_000_000_000 });
    await run.send();
    expect(ended[0]).toMatchObject({ reason: 'refused' });
    expect((await serverSide(server, token)).runs[0].why).toMatch(/experience/);
  });

  it('refuses gold that is no number (HOR-7484): counted as none, it passed every bound', async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    (p.sync.save as unknown as { gold: unknown }).gold = '1e15';
    await run.send();
    expect(ended[0]).toMatchObject({ reason: 'refused' });
    const s = await serverSide(server, token);
    expect(s.runs[0].why).toMatch(/a run can't write gold that way/);
    expect(s.save.gold).toBe(0);
  });

  it("refuses a number written as text where the checks read one (HOR-7484): a Terror tier, Codex luck, a level", async () => {
    const changes: [string, (s: Save) => void, RegExp][] = [
      ['terror', (s) => ((s as any).terror = { [CLS]: { open: '500', best: 0, cleared: 0, offers: [], waves: true } }), /terror\.sorceress\.open/],
      ['codex', (s) => ((s as any).codexDry = '900'), /codexDry/],
      ['level', (s) => ((s.heroes![CLS]!.run!.run as any).level = '99'), /heroes\.sorceress\.run\.run\.level/],
      ['xp', (s) => ((s.heroes![CLS]!.run!.run as any).xp = '3520485254'), /heroes\.sorceress\.run\.run\.xp/],
      ['difficulty', (s) => ((s as any).unlocked = { [CLS]: 'Hell' }), /unlocked\.sorceress/],
    ];
    for (const [name, change, why] of changes) {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      gain(p.sync.save, { xp: 100 });
      change(p.sync.save);
      await run.send();
      expect(ended[0], name).toMatchObject({ reason: 'refused' });
      expect((await serverSide(server, token)).runs[0].why, name).toMatch(why);
    }
  });

  it("keeps the Codex's and the thief's luck of a start pressed twice (HOR-8706): two tickets from one save, each run counted", async () => {
    const { server, token, page: p } = await player();
    const count = () => {
      const save = p.sync.save as any;
      save.codexDry = (save.codexDry ?? 0) + 1;
      save.thiefDry = (save.thiefDry ?? 0) + 1;
    };
    // The second press asked its ticket while the first's was on its way: both from the same save, untouched yet.
    const both = await Promise.all([startRun(server, p), startRun(server, p)]);
    expect(both.map((b) => b.refused)).toEqual([null, null]);
    // The server's answer order isn't the calls' order under load: the run it kept open is the second press's.
    const open = (await serverSide(server, token)).runs.find((r) => r.state === 'open');
    const second = both.find((b) => b.ticket!.run === open!.id)!;
    // The first run played till the second's answer came (Game.ts reset, rollThief), then the second started.
    count();
    count();
    play(server, second.run, 30);
    gain(p.sync.save, { xp: 100 });
    await second.run.send();
    expect(second.ended).toEqual([]);
    const s = await serverSide(server, token);
    expect(s.runs.find((r) => r.id === second.ticket!.run)).toMatchObject({ state: 'open', ranked: 1 });
    expect((s.save as any).codexDry).toBe(2);
    // Still no further: a third count is past what the two runs can have made.
    count();
    play(server, second.run, 30);
    await second.run.send();
    expect(second.ended[0]).toMatchObject({ reason: 'refused' });
    expect(String((await serverSide(server, token)).runs.find((r) => r.id === second.ticket!.run)!.why)).toMatch(/codexDry/);
  });

  it('keeps an honest run whose numbers are numbers, and a save that held a fault before the run (HOR-7484)', async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    gain(p.sync.save, { xp: 600, gold: 250 });
    (p.sync.save as any).codexDry = 1;
    p.sync.save.bestTimes.normal = 30;
    await run.send();
    expect(ended).toEqual([]);
    expect((await serverSide(server, token)).runs[0]).toMatchObject({ state: 'open', ranked: 1 });
  });

  it("refuses another class's records (HOR-7484): her Terror ladder and Hell, her stash tab, Cain's quests of hers", async () => {
    const changes: [string, (s: Save) => void, RegExp][] = [
      ['terror', (s) => ((s as any).terror = { barbarian: { open: 500, best: 0, cleared: 0, offers: [], waves: true } }), /terror\.barbarian/],
      ['unlocked', (s) => ((s as any).unlocked = { ...s.unlocked, barbarian: 'hell' }), /unlocked\.barbarian/],
      ['skillMods', (s) => ((s as any).skillMods = { barbarian: { points: 10, on: {} } }), /skillMods\.barbarian/],
      ['stash', (s) => ((s as any).stashTabs = { ...s.stashTabs, barbarian: [item('tabaaaaaaaaaaaaa')] }), /stashTabs\.barbarian/],
      ['cain', (s) => ((s as any).cain = { freed: CLS, quests: { barbarian: { den: 'u' } } }), /cain\.quests\.barbarian/],
    ];
    for (const [name, change, why] of changes) {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      change(p.sync.save);
      await run.send();
      expect(ended[0], name).toMatchObject({ reason: 'refused' });
      expect((await serverSide(server, token)).runs[0].why, name).toMatch(why);
    }
    // And the Barbarian starts nothing a Sorceress's run wrote: her Hell isn't open.
    const { server, page: p } = await player();
    const { run } = await startRun(server, p);
    play(server, run, 30);
    (p.sync.save as any).unlocked = { ...p.sync.save.unlocked, barbarian: 'hell' };
    await run.send();
    const t = await OnlineRun.ticket(p.client, p.sync, { cls: 'barbarian', kind: 'run', difficulty: 'hell', tier: null, data: 'abc123' });
    expect('refused' in t && t.refused).toBe('run_refused');
  });

  it('keeps her own records and the shared stash, and an empty list where another class had none (HOR-7484)', async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    gain(p.sync.save, { items: ['ownaaaaaaaaaaaaa'] });
    (p.sync.save as any).stashTabs = { ...p.sync.save.stashTabs, shared1: [item('sharedaaaaaaaaaa')] };
    (p.sync.save as any).cain = { freed: CLS, quests: { [CLS]: { den: 'o' } } };
    await run.send();
    expect(ended).toEqual([]);
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'open' });
    expect((s.save as any).cain.quests[CLS]).toEqual({ den: 'o' });
  });

  it('Skill Modifier points rise by the Codexes read alone (HOR-7484)', async () => {
    const codex = (id: string) => ({ id, base: 'hcx', type: 'quest', rarity: 'unique', name: 'Horadric Codex', level: 0, mods: [] });
    // All ten at once, no Codex read: refused.
    {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      (p.sync.save as any).skillMods = { [CLS]: { points: 10, on: {} } };
      await run.send();
      expect(ended[0]).toMatchObject({ reason: 'refused' });
      expect((await serverSide(server, token)).runs[0].why).toMatch(/skillMods\.sorceress\.points/);
    }
    // A Codex found, then read: one point, kept.
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    p.sync.save.inventoryByClass[CLS] = [...(p.sync.save.inventoryByClass[CLS] ?? []), codex('codexaaaaaaaaaaa') as never];
    await run.send();
    play(server, run, 30);
    p.sync.save.inventoryByClass[CLS] = (p.sync.save.inventoryByClass[CLS] ?? []).filter((i: { id: string }) => i.id !== 'codexaaaaaaaaaaa');
    (p.sync.save as any).skillMods = { [CLS]: { points: 1, on: {} } };
    await run.send();
    expect(ended).toEqual([]);
    expect(((await serverSide(server, token)).save as any).skillMods[CLS].points).toBe(1);
  });

  it('a Codex the run found, picked up and read before the next batch: its point kept, one a run (HOR-7684)', async () => {
    const codexOf = (id: string) => ({ id, base: 'hcx', type: 'quest', rarity: 'unique', name: 'Horadric Codex', level: 0, mods: [] });
    // Dropped (the game's `codex` event), picked up and read between two batches: in no save the server held.
    {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      await run.send();
      play(server, run, 15);
      run.event('codex');
      play(server, run, 15);
      (p.sync.save as any).skillMods = { [CLS]: { points: 1, on: {} } };
      await run.send();
      expect(ended).toEqual([]);
      const s = await serverSide(server, token);
      expect((s.save as any).skillMods[CLS].points).toBe(1);
      // The run's `codex` event kept, for the replay to find the drop.
      const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
      expect(object.storage.db.prepare("SELECT COUNT(*) AS n FROM events_all WHERE kind = 'codex'").get()).toEqual({ n: 1 });
      // A second point in the same run, with no other Codex: refused.
      play(server, run, 30);
      (p.sync.save as any).skillMods = { [CLS]: { points: 2, on: {} } };
      await run.send();
      expect(ended[0]).toMatchObject({ reason: 'refused' });
      expect((await serverSide(server, token)).runs[0].why).toMatch(/skillMods\.sorceress\.points/);
    }
    // Two events claimed in one batch count as the one Codex a run finds: two points refused.
    {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      run.event('codex');
      run.event('codex');
      (p.sync.save as any).skillMods = { [CLS]: { points: 2, on: {} } };
      await run.send();
      expect(ended[0]).toMatchObject({ reason: 'refused' });
      expect((await serverSide(server, token)).runs[0].why).toMatch(/skillMods\.sorceress\.points/);
    }
    // The found Codex still held: no point for it.
    {
      const { server, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      run.event('codex');
      p.sync.save.inventoryByClass[CLS] = [...(p.sync.save.inventoryByClass[CLS] ?? []), codexOf('codexbbbbbbbbbbb') as never];
      (p.sync.save as any).skillMods = { [CLS]: { points: 1, on: {} } };
      await run.send();
      expect(ended[0]).toMatchObject({ reason: 'refused' });
    }
  });

  it("her hireling: none hired or renamed in a run, while his death comes and goes (HOR-7484)", async () => {
    const hired = (s: Save, dead: boolean) => ((s as any).mercs = { [CLS]: { active: 'rogue', hired: { rogue: { name: 3, picks: [], ...(dead && { dead: true }) } } } });
    const { server, token } = await player();
    // Hired at Kashya's, as the camp's save action would: on the server's save.
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    const row = object.storage.db.prepare('SELECT version, data FROM save').get() as { version: number; data: string };
    const save = JSON.parse(row.data);
    hired(save, false);
    object.storage.db.prepare('UPDATE save SET data = ?, version = ?').run(JSON.stringify(save), row.version + 1);
    const fresh = await page(server, token, 'softcore');
    const { run, ended } = await startRun(server, fresh);
    play(server, run, 30);
    hired(fresh.sync.save, true);
    await run.send();
    play(server, run, 30);
    hired(fresh.sync.save, false);
    await run.send();
    expect(ended).toEqual([]);
    play(server, run, 30);
    (fresh.sync.save as any).mercs[CLS].hired.desert = { name: 1, picks: [] };
    await run.send();
    expect(ended[0]).toMatchObject({ reason: 'refused' });
    expect((await serverSide(server, token)).runs[0].why).toMatch(/mercs\.sorceress\.hired/);
  });

  it("ranks no win with no last boss's fall in the run (HOR-7484), and refuses nothing for it", async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    await run.finish('won');
    expect(ended).toEqual([{ reason: 'won', ranked: false }]);
    expect((await serverSide(server, token)).runs[0]).toMatchObject({ reason: 'won', ranked: 0, why: "a win with no last boss's fall" });
  });

  it('refuses a new item no run makes: a stack past 99, a level no drop has, a stack counted as one (HOR-7484)', async () => {
    const essence = (id: string, count: number, level = 40) => ({ id, base: 'Burning Essence of Terror', type: 'essence', rarity: 'normal', name: 'Burning Essence of Terror', level, mods: [], count });
    // The stack in 10 s: its 99 items fit 30 s since the bound is 250 a minute (HOR-9721).
    const cases: [string, unknown, RegExp, number][] = [
      ['a million', essence('essmillionaaaaaa', 1_000_000), /essmillionaaaaaa: count/, 30],
      ['a level of 1e9', { ...item('levelaaaaaaaaaaa'), level: 1e9 }, /levelaaaaaaaaaaa: level/, 30],
      ['ninety-nine in 10 s', essence('essfiftyaaaaaaaa', 99), /99 items in/, 10],
    ];
    for (const [name, found, why, seconds] of cases) {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, seconds);
      p.sync.save.inventoryByClass[CLS] = [...(p.sync.save.inventoryByClass[CLS] ?? []), found as never];
      await run.send();
      expect(ended[0], name).toMatchObject({ reason: 'refused' });
      expect((await serverSide(server, token)).runs[0].why, name).toMatch(why);
    }
    // A Terror boss's two essences at once, in a Terror tier (no run outside Terror finds one, HOR-8171), as he falls
    // (none before him, HOR-8179): kept, two items.
    const { server, token } = await player();
    await server.call('POST', '/v1/save/softcore/smoke-terror', { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev', 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: 2 } });
    const p = await page(server, token, 'softcore');
    const { run, ended } = await startRun(server, p, { kind: 'terror', difficulty: 'hell', tier: 2 });
    play(server, run, 30);
    run.event('boss', { act: 1, last: true, tier: 2 });
    p.sync.save.inventoryByClass[CLS] = [...(p.sync.save.inventoryByClass[CLS] ?? []), essence('esstwoaaaaaaaaaa', 2) as never];
    await run.send();
    expect(ended).toEqual([]);
    expect((await serverSide(server, token)).runs[0]).toMatchObject({ items: 2 });
  });

  it("keeps a run's item outside its rolls unranked, queues its run's replay, and no smith buys it (HOR-7484)", async () => {
    // A ring with Enhanced Damage: no ring rolls it.
    const ring = { id: 'ringedaaaaaaaaaa', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of Maiming', level: 30, mods: [{ stat: 'enhancedDamage', value: 300 }] };
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    play(server, run, 30);
    p.sync.save.inventoryByClass[CLS] = [...(p.sync.save.inventoryByClass[CLS] ?? []), { ...ring, at: { x: 0, y: 0 } } as never];
    await run.send();
    await run.finish('quit');
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ ranked: 0, faulted: 1 });
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    expect(object.storage.db.prepare('SELECT reason FROM replay_jobs WHERE run = ?').all(s.runs[0].id)).toEqual([{ reason: 'flagged' }]);
    const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
    const sold = (await (await server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base: s.version, actions: [{ kind: 'sell', cls: CLS, item: ring.id }] } })).json()) as Record<string, any>;
    expect(sold.refused).toEqual({ at: 0, error: 'not_legit' });
    expect(sold.save.gold).toBe(s.save.gold);
  });

  it("takes no run's jewel outside its rolls into a socket (HOR-7601): set in an item, it would leave with it", async () => {
    // A jewel with Enhanced Damage 300%: no jewel rolls it. And a sword with an empty socket.
    const jewel = { id: 'jewelbadaaaaaaaa', base: 'Jewel', type: 'jewel', rarity: 'magic', name: 'Ruby Jewel', level: 30, mods: [{ stat: 'enhancedDamage', value: 300 }] };
    const sword = { ...item('sockettedaaaaaaa'), sockets: 1 };
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    play(server, run, 30);
    p.sync.save.inventoryByClass[CLS] = [...(p.sync.save.inventoryByClass[CLS] ?? []), { ...sword, at: { x: 0, y: 0 } } as never, { ...jewel, at: { x: 4, y: 0 } } as never];
    await run.send();
    await run.finish('quit');
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    expect(object.storage.db.prepare('SELECT id FROM faulted_items').all()).toContainEqual({ id: jewel.id });
    const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
    const act = async (base: number, actions: unknown[]) => (await (await server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base, actions } })).json()) as Record<string, any>;
    let s = await serverSide(server, token);
    // In hand, then down on the sword: refused there, the save as it was.
    const lifted = await act(s.version, [{ kind: 'pickUp', cls: CLS, item: jewel.id, from: { grid: 'inventory', x: 4, y: 0 } }]);
    expect(lifted.refused).toBeUndefined();
    const set = await act(lifted.version, [{ kind: 'putDown', cls: CLS, grid: 'inventory', cell: { x: 0, y: 0 } }]);
    expect(set.refused).toEqual({ at: 0, error: 'not_legit' });
    s = await serverSide(server, token);
    expect(s.save.cursor?.item?.id).toBe(jewel.id);
    expect(s.save.inventoryByClass[CLS].find((it: { id: string }) => it.id === sword.id).socketed ?? []).toEqual([]);
  });

  it('gives a run that played nothing no gains, and its first minute its floors as it plays (HOR-7484)', async () => {
    expect(gainsMost('normal', null, 0, 1)).toEqual({ gold: 0, xp: 0, items: 0 });
    const quarter = gainsMost('normal', null, 0.05, 1);
    const minute = gainsMost('normal', null, 1, 1);
    expect(quarter.items).toBe(Math.round(40 * 0.25 + ITEMS_A_MINUTE * 0.05));
    expect(quarter.gold).toBeGreaterThan(0);
    expect(quarter.gold).toBeLessThan(minute.gold / 3);
    expect(gainsMost('normal', null, 2, 1).items).toBe(40 + ITEMS_A_MINUTE * 2);
    // A batch of no ticks bringing gold: refused, as no play brings any.
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    server.advance(5000);
    gain(p.sync.save, { gold: 200 });
    await run.send();
    expect(ended[0]).toMatchObject({ reason: 'refused' });
    expect((await serverSide(server, token)).runs[0].why).toMatch(/200 gold in 0.0 minutes/);
  });

  it("refuses what a run never changes: Charsi's wares, another hero, the glow", async () => {
    for (const change of [(s: Save) => (s.stockByClass[CLS] = [item('stock1aaaaaaaaaa')]), (s: Save) => (s.heroes = { ...s.heroes, amazon: { glow: true } }), (s: Save) => (s.ranks = { magicFind: 10 })]) {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      change(p.sync.save);
      await run.send();
      expect(ended[0]).toMatchObject({ reason: 'refused' });
      expect((await serverSide(server, token)).runs[0].why).toMatch(/a run can't change/);
    }
  });

  it('her best time and her saved clock within the run\'s ticks (HOR-7458): kept; past them, refused', async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    // The run's own 30 s as a best, and her saved run where she stands (SAVE AND EXIT's).
    p.sync.save.bestTimes.normal = 30;
    gain(p.sync.save);
    p.sync.save.heroes![CLS]!.run!.time = 30;
    await run.send();
    expect(ended).toEqual([]);
    play(server, run, 30);
    // Charsi's and Akara's wares at a five-hour run's level, from a minute's.
    p.sync.save.bestTimes.normal = 5 * 3600;
    await run.send();
    expect(ended[0]).toMatchObject({ reason: 'refused' });
    const s = await serverSide(server, token);
    expect(s.runs[0].why).toMatch(/a run can't raise bestTimes.normal that way/);
    expect(s.save.bestTimes.normal).toBe(30);
  });

  it("refuses what a run never writes (HOR-7598): a Pandemonium key outside a Terror tier, her glow, a save padded past its most", async () => {
    const cases: [string, (save: any) => void, RegExp][] = [
      ['a Key of Terror in a Normal run', (save) => (save.pandemonium = { pk1: ['forgedkeyaaaaaaa'] }), /a run can't change pandemonium/],
      ['an Uber level set ahead', (save) => (save.pandemoniumDone = ['matron']), /a run can't change pandemoniumDone/],
      ['her own glow', (save) => ((save.heroes ??= {})[CLS] = { ...(save.heroes?.[CLS] ?? {}), glow: true }), /a run can't change heroes\.sorceress\.glow/],
      // (Not a seen note: the game's batches never send those, HOR-7748; the server still refuses one, runWrites.test.ts.)
      ['a place no run writes', (save) => (save.redraftsRepaired = true), /a run can't change redraftsRepaired/],
    ];
    for (const [what, forge, why] of cases) {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      gain(p.sync.save, { xp: 100 });
      forge(p.sync.save);
      await run.send();
      expect(ended[0], what).toMatchObject({ reason: 'refused' });
      const s = await serverSide(server, token);
      expect(String(s.runs[0].why), `${what}: ${JSON.stringify(s.runs[0])}`).toMatch(why);
      expect(JSON.stringify(s.save).length, what).toBeLessThan(100_000);
    }
    // A save padded batch by batch (each within a batch's body) till its writes would fail: refused past its most.
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    for (let n = 0; n < 12 && !ended.length; n++) {
      play(server, run, 30);
      // A record, said key by key: a list goes whole, and one past a batch's body would never be sent.
      const pad = ((p.sync.save as any).chase ??= {});
      for (let i = 0; i < 5_000; i++) pad[`pad${n}x${String(i).padStart(14, '0')}`] = 'x'.repeat(60);
      await run.send();
    }
    expect(ended[0]).toMatchObject({ reason: 'refused' });
    const s = await serverSide(server, token);
    expect(String(s.runs[0].why)).toMatch(/a save of \d+ bytes/);
    expect(JSON.stringify(s.save).length).toBeLessThan(SAVE_MOST);
  });

  it("keeps a Hardcore hero's gear on her (HOR-7598): moved to the stash, refused; moved as she dies, it dies with her", async () => {
    // Her gear moved to the shared stash while she lives: the batch is refused, the hero keeps what was confirmed.
    {
      const { server, token, page: p } = await player('hardcore');
      const { run, ended } = await startRun(server, p);
      play(server, run, 10);
      gain(p.sync.save, { items: ['hcgearaaaaaaaaaa'] });
      await run.send();
      play(server, run, 10);
      const bag = p.sync.save.inventoryByClass[CLS];
      (p.sync.save as any).stashTabs = { ...p.sync.save.stashTabs, shared1: bag.map((it: Save) => ({ ...it, at: { x: 0, y: 0 } })) };
      p.sync.save.inventoryByClass[CLS] = [];
      await run.send();
      expect(ended[0]).toMatchObject({ reason: 'refused' });
      expect((await serverSide(server, token, 'hardcore')).runs[0].why).toMatch(/a run can't change hcgearaaaaaaaaaa/);
    }
    // Moved as she dies: buried, and the stash holds none of it.
    const { server, token, page: p } = await player('hardcore');
    const { run, ended } = await startRun(server, p);
    play(server, run, 10);
    gain(p.sync.save, { items: ['hcgearbbbbbbbbbb'] });
    await run.send();
    play(server, run, 3);
    const bag = p.sync.save.inventoryByClass[CLS];
    (p.sync.save as any).stashTabs = { ...p.sync.save.stashTabs, shared1: bag.map((it: Save) => ({ ...it, at: { x: 0, y: 0 } })) };
    p.sync.save.inventoryByClass[CLS] = [];
    await run.finish('death');
    expect(ended).toEqual([{ reason: 'death', ranked: true, replay: 'queued' }]);
    const s = await serverSide(server, token, 'hardcore');
    expect(s.save.heroes?.[CLS]).toBeUndefined();
    expect(idCounts(s.save).get('hcgearbbbbbbbbbb')).toBeUndefined();
    expect(await saveHash(p.sync.save)).toBe(s.hash);
  });

  it('counts a Pandemonium key found in a Terror tier as an item found, and claims it for the replay (HOR-7598)', async () => {
    const { server, token } = await player();
    await server.call('POST', '/v1/save/softcore/smoke-terror', { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev', 'x-d2s-smoke': 'test-smoke-key' }, body: { cls: CLS, open: 2 } });
    const fresh = await page(server, token, 'softcore');
    const { run, ended } = await startRun(server, fresh, { kind: 'terror', difficulty: 'hell', tier: 2 });
    play(server, run, 30);
    (fresh.sync.save as any).pandemonium = { pk2: ['keyfoundaaaaaaaa'] };
    await run.send();
    expect(ended).toEqual([]);
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'open', items: 1 });
    expect(JSON.parse(s.turns[0].marks)).toEqual(['pk2:keyfoundaaaaaaaa']);
    expect((s.save as any).pandemonium).toEqual({ pk2: ['keyfoundaaaaaaaa'] });
  });

  it('refuses an item made twice', async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    gain(p.sync.save, { items: ['dup1aaaaaaaaaaaa'] });
    await run.send();
    play(server, run, 30);
    p.sync.save.stashTabs = { shared1: [{ ...item('dup1aaaaaaaaaaaa'), x: 0, y: 0 }] };
    await run.send();
    expect(ended[0]).toMatchObject({ reason: 'refused' });
    const s = await serverSide(server, token);
    expect(s.runs[0].why).toMatch(/made twice/);
    expect(idCounts(s.save).get('dup1aaaaaaaaaaaa')).toBe(1);
  });

  it('a batch moves an item the save holds, never changes it (HOR-7090): moved, the run plays on; edited, refused', async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    gain(p.sync.save, { items: ['keep1aaaaaaaaaaa'] });
    await run.send();
    play(server, run, 30);
    const held = () => p.sync.save.inventoryByClass[CLS].find((it: { id: string }) => it.id === 'keep1aaaaaaaaaaa');
    held().at = { x: 3, y: 1 };
    await run.send();
    expect(ended).toEqual([]);
    play(server, run, 30);
    held().mods = [{ stat: 'enhancedDamage', value: 300 }];
    await run.send();
    expect(ended[0]).toMatchObject({ reason: 'refused' });
    const s = await serverSide(server, token);
    expect(s.runs[0].why).toMatch(/an item changed \(keep1aaaaaaaaaaa: mods\)/);
    expect(s.save.inventoryByClass[CLS][0]).toMatchObject({ id: 'keep1aaaaaaaaaaa', at: { x: 3, y: 1 }, mods: [] });
  });

  it("stops sending again at once where the server holds the run further than this page played (HOR-7484)", async () => {
    const { server, page: p } = await player();
    const { run, ticket } = await startRun(server, p);
    run.stop(null);
    play(server, run, 60);
    await run.send();
    // A second copy of the run, ten seconds in: the server is a minute on, past anything it can follow.
    const copy = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => server.now);
    copy.sum = () => 0x1234;
    copy.stop(null);
    for (let i = 0; i < 10 * TICKS_A_SECOND; i++) copy.turn(STILL);
    const before = p.line.sent;
    await copy.send();
    // Sent at most a few times, then left to wait as for no answer: never a loop.
    expect(p.line.sent - before).toBeLessThanOrEqual(4);
    expect(copy.over).toBeNull();
  });

  it('an answer lost on the way: the server says where it stands, and the next batch follows from there', async () => {
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    play(server, run, 30);
    gain(p.sync.save, { gold: 100 });
    // The batch reaches the server; its answer doesn't.
    const real = p.client.transport.call.bind(p.client.transport);
    let lose = true;
    p.client.transport.call = async (...args: Parameters<Transport['call']>) => {
      const answer = await real(...args);
      if (lose && args[1].endsWith('/batch')) {
        lose = false;
        return { status: null, body: {} };
      }
      return answer;
    };
    await run.send();
    play(server, run, 30);
    gain(p.sync.save, { gold: 100 });
    await run.send();
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'open', batches: 2, ticks: 60 * TICKS_A_SECOND });
    expect(s.save.gold).toBe(200);
    expect(await saveHash(p.sync.save)).toBe(s.hash);
  });

  for (const lost of ['on the way', 'on the way back'] as const) {
    it(`the run's end, its call lost ${lost}: the batches after carry it till it's answered, and the run ends (HOR-7457)`, async () => {
      // Sent once, an end whose call went unanswered was dropped: the timer's next batch carried none, and the run stayed
      // open till the server's silence or her next start ended it, unranked (a Hardcore hero locked).
      for (const mode of ['softcore', 'hardcore'] as const) {
        const { server, token, page: p } = await player(mode);
        const { run, ended } = await startRun(server, p);
        play(server, run, 20);
        gain(p.sync.save, { gold: 100 });
        const real = p.client.transport.call.bind(p.client.transport);
        let lose = true;
        p.client.transport.call = async (...args: Parameters<Transport['call']>) => {
          if (lose && args[1].endsWith('/batch')) {
            lose = false;
            if (lost === 'on the way') return { status: null, body: {} };
            await real(...args);
            return { status: null, body: {} };
          }
          return real(...args);
        };
        await run.finish('quit');
        expect(ended).toEqual([]);
        // Meanwhile the world moved on (SAVE AND EXIT: the camp's): the try again carries the run's last checksum.
        run.sum = () => 0x5678;
        // The timer's try, as the next second's (OnlineRun.second) after its wait.
        server.advance(20_000);
        await run.send();
        expect(ended.map((e) => e.reason)).toEqual(['quit']);
        const s = await serverSide(server, token, mode);
        expect(s.runs[0]).toMatchObject({ state: 'ended', reason: 'quit', locked: 0 });
        expect(s.turns.at(-1)?.sum).toBe(0x1234);
        expect(s.state.open).toBeNull();
        expect(s.save.gold).toBe(100);
      }
    });
  }

  it('a camp action mid-run (a smith) and the batches agree on the save', async () => {
    const { server, token, page: p } = await player();
    await server.call('POST', '/v1/save/softcore/smoke-gold', { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev', 'x-d2s-smoke': 'test-smoke-key' }, body: { gold: 5000 } });
    await p.sync.reload('gold');
    const { run } = await startRun(server, p);
    play(server, run, 30);
    gain(p.sync.save, { gold: 100, items: ['smith1aaaaaaaaaa'] });
    await run.send();
    play(server, run, 10);
    gain(p.sync.save, { gold: 100 });
    // Sold at the act's smith: a save action, through the sync, between two batches.
    const sold = (p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act({ kind: 'sell', cls: CLS, item: 'smith1aaaaaaaaaa', from: { grid: 'inventory', x: 0, y: 0 } });
    expect(sold.ok).toBe(true);
    play(server, run, 20);
    await run.send();
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'open', batches: 2 });
    // Gone from her bag, once in Charsi's Buy Back.
    expect(s.save.inventoryByClass[CLS] ?? []).not.toContainEqual(expect.objectContaining({ id: 'smith1aaaaaaaaaa' }));
    expect(idCounts(s.save).get('smith1aaaaaaaaaa')).toBe(1);
    expect(s.save.gold).toBeGreaterThan(5200);
    expect(await saveHash(p.sync.save)).toBe(s.hash);
  });

  // HOR-7693: a move still waiting to go as the run ends (gear put on from her bag on the character screen, a death a
  // few seconds later). The end's batch carried the save the move was made on (pendingBase), so the server ended the run
  // there, the move never sent, and the copy, made the server's save, lost what the run found after the move.
  for (const end of ['death', 'quit'] as const)
    it(`a move waiting as the run ends (${end}): the move and everything the run did after it are kept`, async () => {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      gain(p.sync.save, { gold: 100, items: ['endmove1aaaaaaaa'] });
      await run.send();
      play(server, run, 10);
      const put = (p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act({ kind: 'equip', cls: CLS, owner: 'hero', item: 'endmove1aaaaaaaa', stash: false });
      expect(put.ok).toBe(true);
      play(server, run, 5);
      gain(p.sync.save, { gold: 500, xp: 300, items: ['endmove2aaaaaaaa'] });
      await run.finish(end);
      expect(ended.map((e) => e.reason)).toEqual([end]);
      const s = await serverSide(server, token);
      expect(s.runs[0]).toMatchObject({ state: 'ended', reason: end });
      expect(s.save.equippedByClass[CLS].weapon?.id).toBe('endmove1aaaaaaaa');
      expect(idCounts(s.save).get('endmove2aaaaaaaa')).toBe(1);
      expect(s.save.gold).toBe(600);
      expect(s.save.heroes[CLS].run.run.xp).toBe(300);
      expect(p.hooks.reset.mock.calls).toEqual([['run']]);
      expect(await saveHash(p.sync.save)).toBe(s.hash);
    });

  // The end held for those moves goes once she stands in the camp, which writes its own notes on the copy (the Dark
  // Wanderer's, once): a run may write none of them, and an end carrying the copy as it then was was refused.
  it("the end held for a move carries the copy as the run ended, never the camp's note written after", async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    gain(p.sync.save, { items: ['endnote1aaaaaaaa'] });
    await run.send();
    play(server, run, 10);
    expect((p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act({ kind: 'equip', cls: CLS, owner: 'hero', item: 'endnote1aaaaaaaa', stash: false }).ok).toBe(true);
    gain(p.sync.save, { gold: 70 });
    const done = run.finish('quit');
    // The end taken (its checksum, its copy), then the camp opens and names the Dark Wanderer.
    await Promise.resolve();
    p.sync.save.wandererNamed = true;
    await done;
    expect(ended).toEqual([expect.objectContaining({ reason: 'quit' })]);
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'ended', reason: 'quit' });
    expect(s.save.gold).toBe(70);
    expect(s.save.equippedByClass[CLS].weapon?.id).toBe('endnote1aaaaaaaa');
  });

  // HOR-8096 (a player's rAb4x, 16 Nov): a tier won, then on its screens she moved her gear (the stash's Uniques tab, a
  // weapon swapped and worn), each move a command logged for the next tick's turn, and the page hid. No tick came after:
  // the hidden page's batch and the ones after it, of no ticks, took the world's checksum with the moves on it, and
  // carried none of the commands that made them (they wait for a turn that never came). The replay, at that tick, stands
  // where the last tick left it and parted there: the honest run refused.
  describe('commands since the last tick (HOR-8096)', () => {
    async function standing() {
      const { server, token, page: p } = await player();
      const { run } = await startRun(server, p);
      let world = 0xabc;
      run.sum = () => world;
      play(server, run, 30);
      await run.send();
      play(server, run, 10);
      const runAt = run as unknown as { commanded(): void };
      // Her first command since the last tick: the world as it stands before it, then what the commands do.
      runAt.commanded();
      world = 0xdef;
      runAt.commanded();
      world = 0x123;
      return { server, token, p, run, setWorld: (w: number) => (world = w) };
    }
    const sums = async (server: Awaited<ReturnType<typeof player>>['server'], token: string) =>
      (await serverSide(server, token)).turns.map((t: Record<string, any>) => [t.from_tick, t.ticks, t.sum]);

    it("a batch of the turns played says the world as the last tick left it, never what the commands since did", async () => {
      const { server, token, run } = await standing();
      await run.send();
      // And one of no ticks after it (a pause's batch), the same.
      await run.send();
      expect(await sums(server, token)).toEqual([
        [0, 30 * TICKS_A_SECOND, 0xabc],
        [30 * TICKS_A_SECOND, 10 * TICKS_A_SECOND, 0xabc],
        [40 * TICKS_A_SECOND, 0, 0xabc],
      ]);
    });

    it("the page hidden after them: its batch, and the closing page's end, say the world before them", async () => {
      const { server, token, run } = await standing();
      run.hidden();
      await run.settle();
      run.leave();
      await vi.waitFor(async () => expect((await serverSide(server, token)).runs[0]).toMatchObject({ state: 'ended', reason: 'left' }));
      expect((await sums(server, token)).slice(1).map((t: number[]) => t[2])).toEqual([0xabc, 0xabc]);
    });

    it("once they go in the act's tail (its log ended: SAVE AND EXIT, END THE RUN past Baal), the world after them", async () => {
      const { server, token, run } = await standing();
      run.actTail([{ game: 'stop', args: ['pause'] } as never]);
      await run.send();
      expect((await sums(server, token)).at(-1)).toEqual([30 * TICKS_A_SECOND, 10 * TICKS_A_SECOND, 0x123]);
    });

    // HOR-8254 : CONTINUE TO NIGHTMARE past Baal, gear left on his floor. The press went in the
    // act's tail, and the floor was swept as the act's log ended. A batch went during the fade, carrying the tail and the
    // world after it; the next act's batch at the same tick carried no tail, and said the world from before the press.
    // The replay met the first after the press, and could never go back for the second: the honest run refused.
    it("once a batch has carried them in the act's tail, a batch after it at the same tick says the world after them too", async () => {
      const { server, token, run } = await standing();
      run.actTail([{ game: 'afterBaal', args: ['onward'] } as never]);
      await run.send();
      await run.send();
      expect((await sums(server, token)).slice(-2)).toEqual([
        [30 * TICKS_A_SECOND, 10 * TICKS_A_SECOND, 0x123],
        [40 * TICKS_A_SECOND, 0, 0x123],
      ]);
    });

    it('a tick played after them: the commands go in its turn, and its batch says the world after it', async () => {
      const { server, token, run, setWorld } = await standing();
      setWorld(0x777);
      play(server, run, 1);
      await run.send();
      expect((await sums(server, token)).at(-1)).toEqual([30 * TICKS_A_SECOND, 11 * TICKS_A_SECOND, 0x777]);
    });
  });

  // A buy at Charsi's from the death screen while the end is held for a move (HOR-7705): the move and the buy go to the
  // server between the end's batches, and the end, carrying the copy as the run ended (before the buy), took the rank
  // back, which no run may write: refused, and everything the run found after the held move was lost.
  for (const end of ['death', 'quit'] as const)
    it(`a buy at Charsi's while the end (${end}) is held for a move: the end keeps the buy and everything the run found`, async () => {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      gain(p.sync.save, { gold: 2000, items: ['endbuy1aaaaaaaaa'] });
      await run.send();
      play(server, run, 10);
      const act = (body: Record<string, unknown>) => (p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act(body);
      expect(act({ kind: 'equip', cls: CLS, owner: 'hero', item: 'endbuy1aaaaaaaaa', stash: false }).ok).toBe(true);
      play(server, run, 5);
      gain(p.sync.save, { gold: 500, xp: 300, items: ['endbuy2aaaaaaaaa'] });
      const done = run.finish(end);
      // The end taken, then Charsi's window from the death screen: a rank bought.
      await Promise.resolve();
      await Promise.resolve();
      expect(act({ kind: 'buyRank', id: 'goldFind' }).ok).toBe(true);
      const paid = 2500 - p.sync.save.gold;
      expect(paid).toBeGreaterThan(0);
      await done;
      await run.settle();
      await p.sync.flush();
      expect(ended.map((e) => e.reason)).toEqual([end]);
      const s = await serverSide(server, token);
      expect(s.runs[0]).toMatchObject({ state: 'ended', reason: end });
      expect(idCounts(s.save).get('endbuy2aaaaaaaaa')).toBe(1);
      expect(s.save.heroes[CLS].run.run.xp).toBe(300);
      expect(s.save.ranks).toEqual({ goldFind: 1 });
      expect(s.save.gold).toBe(2500 - paid);
      expect(await saveHash(p.sync.save)).toBe(s.hash);
    });

  // HOR-7990: a rank bought at Charsi's, then the run's end before the buy's answer (END THE RUN within a second of it).
  // The end's copy, taken with the buy on it, had the buy's answer put on it again (HOR-7725's step for a roll), so the
  // rank was bought twice there (a rank already at its maximum, the owner's, twice into extraRanks; here a first rank,
  // twice into ranks), which no run may write: the end refused, and with it everything the run found since its last batch.
  for (const end of ['won', 'quit'] as const)
    it(`a rank bought just before the run's end (${end}), its answer not in yet: bought once, the end taken`, async () => {
      const { server, token, page: p } = await player();
      const { run, ended } = await startRun(server, p);
      play(server, run, 30);
      gain(p.sync.save, { gold: 2000 });
      await run.send();
      play(server, run, 10);
      const act = (body: Record<string, unknown>) => (p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act(body);
      expect(act({ kind: 'buyRank', id: 'goldFind' }).ok).toBe(true);
      const paid = 2000 - p.sync.save.gold;
      expect(paid).toBeGreaterThan(0);
      gain(p.sync.save, { gold: 300, items: ['endrank1aaaaaaaa'] });
      // The run ends at once: the end taken with the buy on the copy, the buy still waiting to go.
      await run.finish(end);
      await run.settle();
      await p.sync.flush();
      expect(ended.map((e) => e.reason)).toEqual([end]);
      const s = await serverSide(server, token);
      expect(s.runs[0]).toMatchObject({ state: 'ended', reason: end });
      expect(s.save.ranks).toEqual({ goldFind: 1 });
      expect(s.save.extraRanks ?? {}).toEqual({});
      expect(s.save.gold).toBe(2300 - paid);
      expect(idCounts(s.save).get('endrank1aaaaaaaa')).toBe(1);
      expect(await saveHash(p.sync.save)).toBe(s.hash);
    });

  // The page closed while an end is on its way: the run's own end, never `left`, which locks no Hardcore hero (HOR-7603's
  // kind of hole: a death held for a move, then the tab closed, and she lived).
  it('Hardcore: a death with a move waiting, the page closed as its batch is on its way: the run ends death, the hero buried', async () => {
    const { server, token, page: p } = await player('hardcore');
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    gain(p.sync.save, { xp: 50, items: ['hcmove1aaaaaaaaa'] });
    await run.send();
    play(server, run, 5);
    expect((p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act({ kind: 'equip', cls: CLS, owner: 'hero', item: 'hcmove1aaaaaaaaa', stash: false }).ok).toBe(true);
    gain(p.sync.save, { xp: 50 });
    p.line.after = never();
    const sent = p.line.sent;
    void run.finish('death');
    await vi.waitFor(() => expect(p.line.sent).toBeGreaterThan(sent));
    run.leave();
    p.line.gone = true;
    await vi.waitFor(async () => expect((await serverSide(server, token, 'hardcore')).runs[0]).toMatchObject({ state: 'ended' }));
    const s = await serverSide(server, token, 'hardcore');
    expect(s.runs[0]).toMatchObject({ reason: 'death' });
    expect(s.save.heroes?.[CLS]).toBeUndefined();
  });

  it('a death with a move waiting, the page closed and the browser dropping the batch held for it: the end goes as death', async () => {
    const { server, token, page: p } = await player();
    const { run } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    gain(p.sync.save, { xp: 50, items: ['scmove1aaaaaaaaa'] });
    await run.send();
    play(server, run, 5);
    expect((p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act({ kind: 'equip', cls: CLS, owner: 'hero', item: 'scmove1aaaaaaaaa', stash: false }).ok).toBe(true);
    p.line.before = never();
    const sent = p.line.sent;
    void run.finish('death');
    await vi.waitFor(() => expect(p.line.sent).toBeGreaterThan(sent));
    p.line.gone = true;
    run.leave();
    await vi.waitFor(async () => expect((await serverSide(server, token)).runs[0]).toMatchObject({ state: 'ended' }));
    expect((await serverSide(server, token)).runs[0]).toMatchObject({ reason: 'death', ticks: 15 * TICKS_A_SECOND });
  });
});

describe('a camp action from another page while a run is open (HOR-7601)', () => {
  type Acts = { act(body: Record<string, unknown>): { ok: boolean }; flush(): Promise<void> };

  it("is refused, any hero's, the item in hand's too; the run's own page acts, the run plays on ranked, and once it ends the other page's goes", async () => {
    const { server, token, page: a } = await player();
    await server.call('POST', '/v1/save/softcore/smoke-gold', { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev', 'x-d2s-smoke': 'test-smoke-key' }, body: { gold: 5000 } });
    await a.sync.reload('gold');
    a.hooks.reset.mockClear();
    const { run, ended } = await startRun(server, a);
    play(server, run, 30);
    gain(a.sync.save, { gold: 100, items: ['twopage1aaaaaaaa', 'twopage2aaaaaaaa'] });
    await run.send();
    // The second page (another device) opens on the server's save, the run's first batch in it.
    const b = await page(server, token, 'softcore');
    const before = await serverSide(server, token);
    // Her class's move, another hero's buy (the gold is every hero's), and a class-less one: each refused, nothing applied.
    for (const body of [
      { kind: 'toStash', cls: CLS, item: 'twopage1aaaaaaaa', page: 'shared1' },
      { kind: 'sell', cls: CLS, item: 'twopage2aaaaaaaa', from: { grid: 'inventory', x: 0, y: 0 } },
      { kind: 'putBack' },
    ]) {
      (b.sync as unknown as Acts).act(body);
      await (b.sync as unknown as Acts).flush();
    }
    const after = await serverSide(server, token);
    expect(after.version).toBe(before.version);
    expect(after.hash).toBe(before.hash);
    expect(b.hooks.reset).toHaveBeenCalledWith('run_open');
    expect(await saveHash(b.sync.save)).toBe(after.hash);
    // The run's own page sells at its smith mid-run, its call naming the run.
    play(server, run, 10);
    const sold = (a.sync as unknown as Acts).act({ kind: 'sell', cls: CLS, item: 'twopage2aaaaaaaa', from: { grid: 'inventory', x: 1, y: 0 } });
    expect(sold.ok).toBe(true);
    await (a.sync as unknown as Acts).flush();
    expect(a.hooks.reset).not.toHaveBeenCalled();
    // Its next batch agrees with the server at once (no `differs`, nothing made again over another page's change).
    play(server, run, 20);
    gain(a.sync.save, { gold: 50 });
    await run.send();
    let s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'open', batches: 2, ranked: 1 });
    expect(await saveHash(a.sync.save)).toBe(s.hash);
    expect(idCounts(s.save).get('twopage1aaaaaaaa')).toBe(1);
    expect(s.save.inventoryByClass[CLS].map((it: { id: string }) => it.id)).toContain('twopage1aaaaaaaa');
    await run.finish('quit');
    expect(ended.map((e) => e.reason)).toEqual(['quit']);
    // The run over, the other page's move goes.
    await b.sync.reload('ended');
    const moved = (b.sync as unknown as Acts).act({ kind: 'toStash', cls: CLS, item: 'twopage1aaaaaaaa', page: 'shared1' });
    expect(moved.ok).toBe(true);
    await (b.sync as unknown as Acts).flush();
    s = await serverSide(server, token);
    expect(s.save.stashTabs.shared1.map((it: { id: string }) => it.id)).toEqual(['twopage1aaaaaaaa']);
    expect(await saveHash(b.sync.save)).toBe(s.hash);
  });
});

describe('a camp move mid-run whose answer is lost (HOR-7487)', () => {
  /** The next call to `path` reaches the server (`arrives`) or not; either way its answer never comes back. */
  function loseNext(p: Page, path: string, arrives: boolean) {
    const real = p.client.transport.call.bind(p.client.transport);
    let lose = true;
    p.client.transport.call = async (...args: Parameters<Transport['call']>) => {
      if (lose && args[1].endsWith(path)) {
        lose = false;
        if (arrives) await real(...args);
        return { status: null, body: {} };
      }
      return real(...args);
    };
  }

  /** A run with an item picked up and confirmed, then moved to the stash (a smith's window), its answer lost. */
  async function movedAndLost(arrives: boolean) {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    gain(p.sync.save, { items: ['lostmove1aaaaaaa'] });
    await run.send();
    loseNext(p, '/actions', arrives);
    const moved = (p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act({ kind: 'toStash', cls: CLS, item: 'lostmove1aaaaaaa', page: 'shared1' });
    expect(moved.ok).toBe(true);
    await (p.sync as unknown as { flush(): Promise<void> }).flush();
    // The run plays on: gold and an item found while the move's answer is unknown.
    play(server, run, 30);
    gain(p.sync.save, { gold: 50, items: ['lostmove2aaaaaaa'] });
    await (p.sync as unknown as { flush(): Promise<void> }).flush();
    await run.send();
    play(server, run, 30);
    await run.send();
    return { server, token, p, run, ended };
  }

  it("a batch due while the call's answer is still unknown is held back, then goes once it's settled", async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    play(server, run, 30);
    gain(p.sync.save, { items: ['lostmove1aaaaaaa'] });
    await run.send();
    loseNext(p, '/actions', true);
    (p.sync as unknown as { act(body: Record<string, unknown>): { ok: boolean } }).act({ kind: 'toStash', cls: CLS, item: 'lostmove1aaaaaaa', page: 'shared1' });
    await (p.sync as unknown as { flush(): Promise<void> }).flush();
    play(server, run, 30);
    gain(p.sync.save, { gold: 50, items: ['lostmove2aaaaaaa'] });
    // The line drops the call's answer again: the batch, taken, isn't sent.
    loseNext(p, '/actions', false);
    await run.send();
    expect((await serverSide(server, token)).runs[0]).toMatchObject({ state: 'open', batches: 1 });
    // The call settled (its timer, or the next try), the batch goes with what the run found.
    await (p.sync as unknown as { flush(): Promise<void> }).flush();
    await run.send();
    expect(ended).toEqual([]);
    expect(p.hooks.reset).not.toHaveBeenCalled();
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'open', batches: 2, ticks: 60 * TICKS_A_SECOND });
    expect(idCounts(s.save).get('lostmove1aaaaaaa')).toBe(1);
    expect(idCounts(s.save).get('lostmove2aaaaaaa')).toBe(1);
    expect(s.save.gold).toBe(50);
    expect(await saveHash(p.sync.save)).toBe(s.hash);
  });

  for (const arrives of [true, false]) {
    it(`${arrives ? 'the server applied it' : 'it never arrived'}: settled once, the copy keeps what the run did since, and the batches go on`, async () => {
      const { server, token, p, ended } = await movedAndLost(arrives);
      expect(ended).toEqual([]);
      expect(p.hooks.reset).not.toHaveBeenCalled();
      const s = await serverSide(server, token);
      expect(s.runs[0]).toMatchObject({ state: 'open', batches: 3 });
      expect(s.save.stashTabs.shared1.map((it: { id: string }) => it.id)).toEqual(['lostmove1aaaaaaa']);
      expect(idCounts(s.save).get('lostmove1aaaaaaa')).toBe(1);
      expect(idCounts(s.save).get('lostmove2aaaaaaa')).toBe(1);
      expect(s.save.gold).toBe(50);
      expect(await saveHash(p.sync.save)).toBe(s.hash);
      expect(p.sync.version).toBe(s.version);
    });
  }
});

// HOR-7676: mid-run, W is the run's own input (Game.ts swapWeaponSet: a direct change, carried by the run's batch), and
// her hireling's panel moves are save actions. Her set II's weapon, swapped in in the run, handed to him from his panel.
describe("the hero's weapon handed to her hireling mid-run (HOR-7676)", async () => {
  const { hirelingsTable } = await import('./bindings.ts');
  const HIRELINGS = hirelingsTable();
  const game = {
    meta: '../../src/game/meta.ts',
    doll: '../../src/game/mercDollOn.ts',
    mercGear: '../../src/game/mercGear.ts',
    paperDoll: '../../src/game/paperDoll.ts',
    items: '../../src/game/items.ts',
    swap: '../../src/game/weaponSwap.ts',
  };
  const { heroGear } = (await import(game.meta)) as { heroGear(save: Save): (cls: string, owner: string) => unknown };
  const { hirelingDoll } = (await import(game.doll)) as { hirelingDoll(save: Save, cls: string, owner: string, hirelings: unknown): unknown };
  const { mercOwner } = (await import(game.mercGear)) as { mercOwner(type: string): string };
  const { HERO } = (await import(game.paperDoll)) as { HERO: string };
  const { rollBase } = (await import(game.items)) as { rollBase(base: string, rarity: string, level: number, ilvl: number, playing?: string): Save };
  const { swapWeapons } = (await import(game.swap)) as { swapWeapons(save: Save, cls: string): void };
  const ENV = { gear: (save: Save) => (cls: string, owner: string) => (owner === HERO ? heroGear(save)(cls, owner) : hirelingDoll(save, cls, owner, HIRELINGS)) };
  const SETS: Record<string, { one: string; two: string; off?: string }> = {
    rogue: { one: 'Short Bow', two: 'Short Bow' },
    desert: { one: 'Spear', two: 'Pike' },
    ironWolf: { one: 'Short Sword', two: 'Scimitar', off: 'Buckler' },
    barbarian: { one: 'Short Sword', two: 'Two-Handed Sword' },
  };
  type Act = { act(body: Record<string, unknown>, env?: unknown): { ok: boolean; error?: string }; flush(): Promise<void> };

  for (const [type, kit] of Object.entries(SETS))
    it.skipIf(!HIRELINGS)(`the ${type}: set II swapped in in the run, its weapon onto him and back, set I's too`, async () => {
      const { server, token } = await player();
      // Her set I in her hands, set II put away, and the hireling fighting for her: the object's save as the camp left it.
      const one = rollBase(kit.one, 'magic', 3, 3, CLS);
      const two = rollBase(kit.two, 'magic', 3, 3, CLS);
      const off = kit.off ? rollBase(kit.off, 'magic', 3, 3, CLS) : null;
      const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
      const row = object.storage.db.prepare('SELECT data, version FROM save').get() as { data: string; version: number };
      const save = JSON.parse(row.data) as Save;
      (save.equippedByClass[CLS] ??= {}).weapon = one;
      save.weaponSets = { [CLS]: { active: 1, weapon: two, ...(off && { shield: off }) } };
      save.mercs = { [CLS]: { active: type, hired: { [type]: { name: 0, picks: [] } } } };
      object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(save));
      const p = await page(server, token, 'softcore');
      const { run, ended } = await startRun(server, p);
      const sync = p.sync as unknown as Act & { save: Save };
      const owner = mercOwner(type);
      const move = (body: Record<string, unknown>) => {
        const r = sync.act(body, ENV);
        expect(r, JSON.stringify(body)).toMatchObject({ ok: true });
      };
      play(server, run, 10);
      // W in the run: set II in her hands, as Game.ts swapWeaponSet's changeGear does it.
      swapWeapons(sync.save, CLS);
      play(server, run, 5);
      // His panel: set II's weapon off her onto him (her doll's hand, then his slot), and back.
      move({ kind: 'pickUp', cls: CLS, item: two.id, from: { slot: 'weapon' } });
      move({ kind: 'wear', cls: CLS, owner, slot: 'weapon' });
      if (off) {
        move({ kind: 'pickUp', cls: CLS, item: off.id, from: { slot: 'shield' } });
        move({ kind: 'wear', cls: CLS, owner, slot: 'shield' });
      }
      await sync.flush();
      play(server, run, 5);
      await run.send();
      let s = await serverSide(server, token);
      expect(s.save.mercs[CLS].hired[type].worn?.weapon?.id).toBe(two.id);
      // W again in the run, set I in her hands; then her bag and a right-click: set I's onto him, set II's off him.
      swapWeapons(sync.save, CLS);
      play(server, run, 5);
      move({ kind: 'unequip', cls: CLS, owner: HERO, slot: 'weapon' });
      move({ kind: 'equip', cls: CLS, owner, item: one.id, stash: false });
      await sync.flush();
      play(server, run, 5);
      await run.send();
      expect(ended).toEqual([]);
      expect(p.hooks.reset).not.toHaveBeenCalled();
      s = await serverSide(server, token);
      expect(s.runs[0]).toMatchObject({ state: 'open' });
      expect(s.save.mercs[CLS].hired[type].worn?.weapon?.id).toBe(one.id);
      expect(idCounts(s.save).get(one.id)).toBe(1);
      expect(idCounts(s.save).get(two.id)).toBe(1);
      expect(await saveHash(sync.save)).toBe(s.hash);
    });

  // HOR-7676: the server ends her run (a batch it refuses) while she moves gear on his panel, before her device hears,
  // the batch on its way. Those moves are the run before's or the camp's, never the next run's: its start save is her
  // copy as it starts, and none of its actions are them. (A guard: a run's actions its start save lacks would part its
  // replay at its first batch.)
  it.skipIf(!HIRELINGS)("moves made as the server ends her run never become the next run's", async () => {
    const { server, token } = await player();
    const two = rollBase('Pike', 'magic', 3, 3, CLS);
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    const row = object.storage.db.prepare('SELECT data FROM save').get() as { data: string };
    const save = JSON.parse(row.data) as Save;
    save.weaponSets = { [CLS]: { active: 1, weapon: two } };
    save.mercs = { [CLS]: { active: 'desert', hired: { desert: { name: 0, picks: [] } } } };
    object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(save));
    const p = await page(server, token, 'softcore');
    const sync = p.sync as unknown as Act & { save: Save };
    const first = await startRun(server, p);
    play(server, first.run, 30);
    await first.run.send();
    // Her batch the server will refuse (more gold than its minutes give), and, before its answer, set II's weapon onto him.
    play(server, first.run, 10);
    gain(sync.save, { gold: 50_000_000 });
    const refused = first.run.send();
    swapWeapons(sync.save, CLS);
    expect(sync.act({ kind: 'pickUp', cls: CLS, item: two.id, from: { slot: 'weapon' } }, ENV)).toMatchObject({ ok: true });
    expect(sync.act({ kind: 'wear', cls: CLS, owner: mercOwner('desert'), slot: 'weapon' }, ENV)).toMatchObject({ ok: true });
    await refused;
    expect(first.ended).toEqual([{ reason: 'refused', ranked: false }]);
    // Her next run: its ticket, its first batch.
    const next = await startRun(server, p);
    expect(next.refused).toBeNull();
    const startHash = await saveHash(sync.save);
    play(server, next.run, 10);
    await next.run.send();
    await sync.flush();
    play(server, next.run, 5);
    await next.run.send();
    const s = await serverSide(server, token);
    const actions = object.storage.db.prepare('SELECT run, key FROM run_actions').all() as { run: string; key: string }[];
    // None of the next run's: her copy as it started is the save the server started it from.
    expect(actions.filter((a) => a.run === next.ticket!.run)).toEqual([]);
    const started = s.runs.find((r) => r.id === next.ticket!.run)!;
    expect(await saveHash(JSON.parse(started.start_save) as Save)).toBe(startHash);
    expect(next.ended).toEqual([]);
  });

  // The report's video (HOR-7676), mid-run in Act III: W on her own screen to her empty set II; on his panel his
  // weapon lifted off him and put in her hands (set II's); W back to set I (a bow and its quiver), his weapon put away
  // with set II; then a spear from her bag right-clicked onto him. Staging ended that run at the next batch; here, on
  // a made-up save, the server keeps it going.
  for (const [cls, quivered] of [['sorceress', false], ['amazon', true]] as const)
    it.skipIf(!HIRELINGS)(`the report's moves (the ${cls}${quivered ? ', a bow and its quiver' : ''}): his weapon kept in her set II, a spear from her bag onto him`, async () => {
    const { server, token } = await player();
    const { RUNEWORDS } = (await import('../../src/game/runewordList.ts' as string)) as { RUNEWORDS: { name: string }[] };
    const { makeRuneword } = (await import(game.items)) as { makeRuneword(def: unknown, on: string, ethereal: boolean, level: number, ilvl: number): Save };
    const bow = rollBase('Short Bow', 'magic', 3, 3, cls);
    const moon = makeRuneword(RUNEWORDS.find((r) => r.name === 'Crescent Moon'), 'Bardiche', false, 60, 60);
    const spetum: Save = { ...rollBase('Spetum', 'magic', 20, 20, cls), at: { x: 6, y: 0 } };
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    const row = object.storage.db.prepare('SELECT data FROM save').get() as { data: string };
    const save = JSON.parse(row.data) as Save;
    (save.equippedByClass[cls] ??= {}).weapon = bow;
    if (quivered) save.equippedByClass[cls].shield = rollBase('Arrows', 'normal', 1, 1, cls);
    save.inventoryByClass[cls] = [...(save.inventoryByClass[cls] ?? []), spetum];
    save.mercs = { [cls]: { active: 'desert', hired: { desert: { name: 0, picks: [], worn: { weapon: moon } } } } };
    object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(save));
    const p = await page(server, token, 'softcore');
    const { run, ended } = await startRun(server, p, { cls });
    const sync = p.sync as unknown as Act & { save: Save };
    const owner = mercOwner('desert');
    const move = (body: Record<string, unknown>) => expect(sync.act(body, ENV), JSON.stringify(body)).toMatchObject({ ok: true });
    play(server, run, 10);
    gain(sync.save, { xp: 100, gold: 20 }, cls);
    // Her own screen: W, her empty set II in her hands.
    swapWeapons(sync.save, cls);
    // His panel: his weapon off him, into her hands.
    move({ kind: 'pickUp', cls: cls, item: moon.id, from: { slot: 'weapon', owner } });
    move({ kind: 'wear', cls: cls, owner: HERO, slot: 'weapon' });
    await sync.flush();
    // Back to the fight, W in the world: set I's bow in her hands, his weapon put away with set II.
    play(server, run, 4);
    gain(sync.save, { xp: 50, items: ['videoloot1aaaaaa'] }, cls);
    swapWeapons(sync.save, cls);
    play(server, run, 2);
    gain(sync.save, { xp: 10 }, cls);
    // His panel again: the spear from her bag right-clicked onto him.
    move({ kind: 'equip', cls: cls, owner, item: spetum.id, stash: false });
    await sync.flush();
    play(server, run, 3);
    gain(sync.save, { xp: 10 }, cls);
    await run.send();
    expect(ended).toEqual([]);
    expect(p.hooks.reset).not.toHaveBeenCalled();
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'open' });
    expect(s.save.mercs[cls].hired.desert.worn?.weapon?.id).toBe(spetum.id);
    expect(s.save.weaponSets[cls]).toMatchObject({ active: 1, weapon: { id: moon.id } });
    expect(await saveHash(sync.save)).toBe(s.hash);
  });
});

// HOR-7676's cause: the server ended a run mid-run (its replay refused it) while the hero had her hireling's panel open;
// that run's act log was left open, and the next run's start (CONTINUE) ended it, its last commands sent as the new
// run's first act's tail. The new run's replay played moves it never made (her panel opened, gear moved) and refused it.
describe("an ended run's last commands never go with the next run (HOR-7676)", () => {
  it("takes a tail only from its own act's log", async () => {
    const { server, token, page: p } = await player('softcore');
    const { run, ticket } = await startRun(server, p);
    run.stop(null);
    // The run before's log, ended as this one starts: not this run's.
    run.actTail([{ game: 'merc', args: [] }], 'rExampleRun000106');
    run.actHeader({ act: 0, start: { kind: 'run' } });
    play(server, run, 5);
    await run.send();
    // Its own act's, at its portal: carried.
    run.actTail([{ game: 'portal', args: [] }], ticket!.run);
    play(server, run, 5);
    await run.send();
    const s = await serverSide(server, token);
    const logs = s.turns.map((t) => (t.log ? JSON.parse(t.log) : null));
    expect(logs[0]).toEqual({ header: { act: 0, start: { kind: 'run' } } });
    expect(logs.flatMap((l) => l?.tail ?? [])).toEqual([{ game: 'portal', args: [] }]);
  });
});

// A Terror run gone before its first act was saved (HOR-7702): the offer taken as the start goes (Game.ts startTerror,
// cowLevel.ts takeOffer) marks the tier under way, and her saved run comes only as the act begins. A page closed or
// reloaded on the loading screen ended the run on that save: the tier under way, nothing saved. Offline the next page
// settles it for nothing (terror.ts settleTiers, HOR-2242); online that page's settling was its copy's alone, the
// ticket's `differs` put the server's save back, and the next start cost her a tier death (tierLost: the tier open
// down one, a tenth of her bank's level).
describe('a Terror run gone before its first act was saved (HOR-7702)', async () => {
  const { takeOffer } = (await import('../../src/game/cowLevel.ts' as string)) as { takeOffer(save: Save, cls: string, index: number): unknown };
  const OFFERS = [0, 1, 2].map((act) => ({ tier: 3, act, affixes: [] }));

  async function onTheLoadingScreen() {
    const { server, token } = await player();
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    const row = object.storage.db.prepare('SELECT version, data FROM save').get() as { version: number; data: string };
    const save = JSON.parse(row.data);
    save.unlocked = { ...save.unlocked, [CLS]: 'hell' };
    save.terror = { [CLS]: { open: 3, best: 2, cleared: 2, offers: OFFERS, waves: true } };
    object.storage.db.prepare('UPDATE save SET data = ?, version = ?').run(JSON.stringify(save), row.version + 1);
    const p = await page(server, token, 'softcore');
    const { run, ended } = await startRun(server, p, { kind: 'terror', difficulty: 'hell', tier: 3 });
    store.set(RUN_KEY('softcore'), run.ticket.run);
    // As the start goes: the offer taken, before the act loads and her run is saved.
    expect(takeOffer(p.sync.save, CLS, 0)).toBeTruthy();
    expect(p.sync.save.terror[CLS].playing).toBe(0);
    return { server, token, p, run, ended };
  }

  /** The next start as the game plays it, a Terror offer (beginTier): what it leaves of the tier open. */
  const nextStart = (save: Save) => {
    const copy = structuredClone(save);
    takeOffer(copy, CLS, 1);
    return copy.terror[CLS].open;
  };

  it('closed on the loading screen: the run ends left, the tier no longer under way, and the next start costs nothing', async () => {
    const { server, token, run, ended } = await onTheLoadingScreen();
    run.hidden();
    run.leave();
    await vi.waitFor(() => expect(ended).toEqual([{ reason: 'left', ranked: false }]));
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'ended', reason: 'left' });
    expect(s.save.terror[CLS]).toMatchObject({ open: 3, best: 2 });
    expect(s.save.terror[CLS].playing).toBeUndefined();
    expect(nextStart(s.save)).toBe(3);
  });

  it('reloaded on the loading screen: the new page ends it, the tier no longer under way, and the next start costs nothing', async () => {
    const { server, token, p, run } = await onTheLoadingScreen();
    run.hidden();
    await run.settle();
    p.line.gone = true;
    server.advance(3000);
    const again = await page(server, token, 'softcore');
    await recoverRuns(again.client, 'softcore');
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'ended', reason: 'reload' });
    expect(s.save.terror[CLS].playing).toBeUndefined();
    expect(nextStart(s.save)).toBe(3);
  });

  it('left with her tier run saved (SAVE AND EXIT, a reload mid-act): kept under way for CONTINUE, as offline keeps it', async () => {
    const { server, token, p, run, ended } = await onTheLoadingScreen();
    run.stop(null);
    play(server, run, 30);
    // The act begun: her saved run, a tier's (runSave.ts), as the act's checkpoint writes it.
    gain(p.sync.save);
    p.sync.save.heroes[CLS].run.difficulty = 'hell';
    p.sync.save.heroes[CLS].run.run.terror = 3;
    await run.send();
    expect(ended).toEqual([]);
    p.sync.save.terror[CLS].left = true;
    await run.finish('quit');
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'ended', reason: 'quit' });
    expect(s.save.terror[CLS]).toMatchObject({ playing: 0, left: true });
  });
});

// Hell's Baal's first fall on an account (HOR-7707): the game opens her Terror tiers and marks the save's ladders as
// the waves' (win.ts winAtFall: terror.ts openTerror, meta.ts markWaves, `wavesRestart` set once), and a run may write
// no `wavesRestart`: the batch was refused, the run ended, and Terror never opened online.
describe("Hell's Baal's first fall on an account (HOR-7707)", async () => {
  const { openTerror } = (await import('../../src/game/terror.ts' as string)) as { openTerror(save: Save, cls: string): boolean };
  const { markWaves } = (await import('../../src/game/meta.ts' as string)) as { markWaves(save: Save): void };
  it('opens her Terror tiers: the batch is kept and the run plays on to its win', async () => {
    const { server, token } = await player();
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    const row = object.storage.db.prepare('SELECT version, data FROM save').get() as { version: number; data: string };
    const save = JSON.parse(row.data);
    save.unlocked = { ...save.unlocked, [CLS]: 'hell' };
    object.storage.db.prepare('UPDATE save SET data = ?, version = ?').run(JSON.stringify(save), row.version + 1);
    const p = await page(server, token, 'softcore');
    expect(p.sync.save.wavesRestart).toBeUndefined();
    const { run, ended } = await startRun(server, p, { difficulty: 'hell' });
    run.stop(null);
    play(server, run, 30);
    run.event('boss', { act: 5, last: true });
    // As Baal falls on Hell (win.ts winAtFall).
    expect(openTerror(p.sync.save, CLS)).toBe(true);
    markWaves(p.sync.save);
    expect(p.sync.save.wavesRestart).toEqual({ deep: 0 });
    await run.send();
    expect((await serverSide(server, token)).runs[0].why ?? null).toBeNull();
    expect(ended).toEqual([]);
    await run.finish('won');
    expect(ended.map((e) => e.reason)).toEqual(['won']);
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'ended', reason: 'won' });
    expect(s.save.terror[CLS]).toMatchObject({ open: 1, waves: true });
    expect(s.save.wavesRestart).toEqual({ deep: 0 });
  });
});

// CONTINUE of a saved Terror tier run (HOR-7708): the game asks for it as `continue` with the tier its saved run
// plays (Game.ts onlineAsk), and the server refused every `continue` naming a tier (`mayStart`). Let through, its keys
// and organs (runFault) and its clear (reachFault) were each counted only for a `terror` run, and refused too. The tier
// run left by SAVE AND EXIT, a closed tab or a run the server ended mid-tier could never be played on, and her next
// start counted it lost (a tier death).
describe('CONTINUE of a saved Terror tier run (HOR-7708)', () => {
  const OFFERS = [0, 1, 2].map((act) => ({ tier: 3, act, affixes: [] }));
  async function savedTier(tier: number) {
    const { server, token } = await player();
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    const row = object.storage.db.prepare('SELECT version, data FROM save').get() as { version: number; data: string };
    const save = JSON.parse(row.data);
    save.unlocked = { ...save.unlocked, [CLS]: 'hell' };
    save.terror = { [CLS]: { open: 3, best: 2, cleared: 2, offers: OFFERS, waves: true, playing: 0, left: true } };
    gain(save);
    save.heroes[CLS].run.difficulty = 'hell';
    save.heroes[CLS].run.run.terror = tier;
    object.storage.db.prepare('UPDATE save SET data = ?, version = ?').run(JSON.stringify(save), row.version + 1);
    return { server, token, p: await page(server, token, 'softcore') };
  }

  it('starts, finds a key, clears the tier: every batch kept, the tier open past it', async () => {
    const { server, token, p } = await savedTier(3);
    const { refused, run, ended } = await startRun(server, p, { kind: 'continue', difficulty: 'hell', tier: 3 });
    expect(refused).toBeNull();
    run.stop(null);
    play(server, run, 30);
    (p.sync.save as any).pandemonium = { pk2: ['keycontaaaaaaaaa'] };
    await run.send();
    expect((await serverSide(server, token)).runs[0].why ?? null).toBeNull();
    play(server, run, 30);
    run.event('boss', { act: 1, last: true, tier: 3 });
    // As the tier's boss falls (terror.ts tierCleared): the next tier open, its best and cleared, the run no longer under way.
    Object.assign(p.sync.save.terror[CLS], { open: 4, best: 3, cleared: 3 });
    delete p.sync.save.terror[CLS].playing;
    delete p.sync.save.terror[CLS].left;
    await run.finish('won');
    expect(ended.map((e) => e.reason)).toEqual(['won']);
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ state: 'ended', reason: 'won', why: null });
    expect(s.save.terror[CLS]).toMatchObject({ open: 4, best: 3, cleared: 3 });
    expect(s.save.pandemonium).toEqual({ pk2: ['keycontaaaaaaaaa'] });
  });

  it('a tier no saved run of hers plays is refused, as before', async () => {
    const { server, p } = await savedTier(3);
    expect((await startRun(server, p, { kind: 'continue', difficulty: 'hell', tier: 2 })).refused).toBe('run_refused');
  });
});

// A run taken on past Baal (HOR-7709): CONTINUE TO NIGHTMARE, then Hell, on the same ticket (Game.ts continueRunTo).
// Its experience was bounded by the ticket's difficulty for the whole run (runs.ts gainsMost), Normal's most an act
// for Nightmare's and Hell's acts, and an honest run on past two Baals was refused by Hell's first act at the balance
// harness's own most an act gave (actXp.ts).
describe('a run taken on past Baal (HOR-7709)', async () => {
  const { ACT_XP } = (await import('../../src/leaderboard/actXp.ts' as string)) as { ACT_XP: Record<string, number> };
  it("Normal to Hell in one run: each act's experience, at the most the harness's acts gave, keeps every batch", async () => {
    const { server, token, page: p } = await player();
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    gain(p.sync.save);
    let xp = 0;
    const acts = ['normal:1', 'normal:2', 'normal:3', 'normal:4', 'normal:5', 'nightmare:1', 'nightmare:2', 'nightmare:3', 'nightmare:4', 'nightmare:5', 'hell:1', 'hell:2'];
    for (const [i, where] of acts.entries()) {
      play(server, run, 90);
      xp += ACT_XP[where];
      p.sync.save.heroes[CLS].run.run.xp = xp;
      p.sync.save.heroes[CLS].run.difficulty = where.split(':')[0];
      // Baal falls, and the run goes on into the next difficulty.
      if (where.endsWith(':5')) run.event('boss', { act: 5, last: true });
      if (i < acts.length - 1) await run.nextAct();
      else await run.send();
      expect([where, (await serverSide(server, token)).runs[0].why ?? null]).toEqual([where, null]);
    }
    expect(ended).toEqual([]);
    // Its end's statistics by the same bound: no flag for the experience Nightmare's and Hell's acts gave.
    await run.finish('quit');
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    const stats = object.storage.db.prepare('SELECT flags FROM run_stats').all() as { flags: string }[];
    expect(stats.map((r) => JSON.parse(r.flags))).toEqual([[]]);
  });
});

// HOR-8125 (a player's Barbarian, 16 Nov): one Larzuk's Essence of four lifted off its stack and spent on a socket mid-run, by
// save actions the server applied at once; the next batch, its copy taken before the page heard of them, wrote the
// stack back to four. The server kept both the socket and the four (an essence made twice), and the run's claim of the
// four, which its replay, spending it as the run did, never held, refused the honest run. A batch says the save version
// its copy was taken at (`builtOn`); an item a save action of the run changed after it is the server's, never claimed,
// and the save goes back to the page. What the run did after the copy was taken is its own (an essence picked up).
// Larzuk's socket on the sword needs its base's sockets, from the extraction's item tables: without public/d2 (a cloud
// checkout) the sword holds none and every case here stops at its socket (HOR-8183).
const ITEM_TABLES = existsSync(join(import.meta.dirname, '../../public/d2/itemstats.json'));
describe.skipIf(!ITEM_TABLES)("a batch's copy taken before a save action the server applied mid-run (HOR-8125)", () => {
  const ESSENCE = 'larzukstackaaaaa';
  const LONE = 'larzukloneaaaaaa';
  const SWORD = 'swordtosocketaaa';
  const essence = (id: string, count: number) => ({ id, base: "Larzuk's Essence", type: 'essence', rarity: 'normal', name: "Larzuk's Essence", level: 50, mods: [], count });
  const stackIn = (save: Save, id = ESSENCE) => save.inventoryByClass[CLS].find((it: { id: string }) => it.id === id) as { count: number } | undefined;
  const socketsIn = (save: Save) => (save.equippedByClass[CLS].weapon as { sockets?: number }).sockets ?? 0;
  const ACT = { gear: (save: Save) => (cls: string, owner: string) => (heroGearOf(save) as (cls: string, owner: string) => unknown)(cls, owner) };
  let heroGearOf: (save: Save) => unknown;

  /** A player whose hero holds `held` and wears a plain sword with no sockets, a run under way with one batch in. */
  async function setUp(held = [{ ...essence(ESSENCE, 4), at: { x: 8, y: 3 } }]) {
    const metaPath = '../../src/game/meta.ts';
    heroGearOf ??= ((await import(metaPath)) as { heroGear(save: Save): unknown }).heroGear;
    const { server, token } = await player();
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    const row = object.storage.db.prepare('SELECT data, version FROM save').get() as { data: string; version: number };
    const save = JSON.parse(row.data) as Save;
    save.inventoryByClass[CLS] = held;
    save.equippedByClass = { ...save.equippedByClass, [CLS]: { ...(save.equippedByClass?.[CLS] ?? {}), weapon: item(SWORD) } };
    // A Terror tier's run, where essences drop (HOR-8171: a run outside Terror finds none).
    save.unlocked = { ...save.unlocked, [CLS]: 'hell' };
    save.terror = { [CLS]: { open: 1, best: 0, cleared: 0, offers: [], waves: true } };
    object.storage.db.prepare('UPDATE save SET data = ?, version = ?').run(JSON.stringify(save), row.version + 1);
    const p = await page(server, token, 'softcore');
    const started = await startRun(server, p, { kind: 'terror', difficulty: 'hell', tier: 1 });
    play(server, started.run, 30);
    await started.run.send();
    const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
    /** One essence of `id` lifted and spent on the sword's sockets, applied on the server alone: the page never hears. */
    const spendUnheard = async (id = ESSENCE) => {
      const s = await serverSide(server, token);
      const acted = (await (await server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base: s.version, run: started.ticket!.run, actions: [{ kind: 'liftToUse', cls: CLS, item: id, stash: false }, { kind: 'wear', cls: CLS, owner: 'hero', slot: 'weapon' }] } })).json()) as Record<string, any>;
      expect(acted.refused).toBeUndefined();
    };
    /** The same through the page, as her right-click and her click on the sword make it: the page hears it. */
    const spendHeard = async () => {
      const sync = p.sync as unknown as { act(body: Record<string, unknown>, env?: unknown): { ok: boolean; error?: string }; flush(): Promise<void> };
      expect(sync.act({ kind: 'liftToUse', cls: CLS, item: ESSENCE, stash: false }, ACT).error).toBe('pending');
      for (let i = 0; i < 4; i++) await sync.flush();
      expect(sync.act({ kind: 'wear', cls: CLS, owner: 'hero', slot: 'weapon' }, ACT)).toMatchObject({ ok: true });
      for (let i = 0; i < 4; i++) await sync.flush();
    };
    const claimed = async (id: string) => {
      const { itemHash } = await import('../src/replayJob.ts');
      const rows = object.storage.db.prepare('SELECT hash FROM items_all WHERE run = ? AND id = ?').all(started.ticket!.run, id) as { hash: string }[];
      return { rows: rows.map((r) => r.hash), hash: itemHash };
    };
    return { server, token, p, ...started, spendUnheard, spendHeard, claimed };
  }

  it('a stack partly used, then a batch from a copy taken before: the stack stays used, the socket stays, nothing of it claimed', async () => {
    const { server, token, p, run, ended, spendUnheard, claimed } = await setUp();
    await spendUnheard();
    expect(stackIn(p.sync.save)?.count).toBe(4);
    play(server, run, 10);
    await run.send();
    expect(ended).toEqual([]);
    const s = await serverSide(server, token);
    expect([stackIn(s.save)?.count, socketsIn(s.save) > 0]).toEqual([3, true]);
    // The page took the server's save: its copy is the used stack and the socketed sword.
    expect([stackIn(p.sync.save)?.count, socketsIn(p.sync.save) > 0]).toEqual([3, true]);
    const { rows, hash } = await claimed(ESSENCE);
    expect(rows).not.toContain(await hash(essence(ESSENCE, 4)));
    // The run goes on from it.
    play(server, run, 10);
    await run.send();
    expect([ended, stackIn((await serverSide(server, token)).save)?.count]).toEqual([[], 3]);
  });

  it('a stack grown in play and then partly used: a batch from a copy taken before can never raise it back', async () => {
    const { server, token, p, run, ended, spendUnheard } = await setUp();
    stackIn(p.sync.save)!.count = 5;
    play(server, run, 10);
    await run.send();
    expect(stackIn((await serverSide(server, token)).save)?.count).toBe(5);
    await spendUnheard();
    play(server, run, 10);
    await run.send();
    expect(ended).toEqual([]);
    expect([stackIn((await serverSide(server, token)).save)?.count, stackIn(p.sync.save)?.count]).toEqual([4, 4]);
  });

  // Its replay holds that four only since HOR-8449 (play.ts ItemNotes, tests/replayItemNotes.test.ts): noted against the start
  // save alone, the start's own stack was never noted, and three honest Terror clears were refused for this claim.
  it('a stack used, then an essence picked up in the run: four again, kept and claimed as the replay holds it', async () => {
    const { server, token, p, run, ended, spendHeard, claimed } = await setUp();
    await spendHeard();
    expect([stackIn(p.sync.save)?.count, socketsIn(p.sync.save) > 0]).toEqual([3, true]);
    // An essence she picks up joins her stack: back to four, the stack as it started, after the use.
    stackIn(p.sync.save)!.count = 4;
    play(server, run, 10);
    await run.send();
    expect(ended).toEqual([]);
    const s = await serverSide(server, token);
    expect([stackIn(s.save)?.count, socketsIn(s.save) > 0]).toEqual([4, true]);
    expect(stackIn(p.sync.save)?.count).toBe(4);
    const { rows, hash } = await claimed(ESSENCE);
    expect(rows).toContain(await hash(essence(ESSENCE, 4)));
  });

  it("an item a save action used up whole: a batch from a copy taken before can't bring it back", async () => {
    const { server, token, p, run, ended, spendUnheard } = await setUp([{ ...essence(LONE, 1), at: { x: 8, y: 3 } }]);
    await spendUnheard(LONE);
    expect(stackIn((await serverSide(server, token)).save, LONE)).toBeUndefined();
    expect(stackIn(p.sync.save, LONE)?.count).toBe(1);
    play(server, run, 10);
    await run.send();
    expect(ended).toEqual([]);
    const s = await serverSide(server, token);
    expect([stackIn(s.save, LONE), socketsIn(s.save) > 0, stackIn(p.sync.save, LONE)]).toEqual([undefined, true, undefined]);
  });

  it('an honest flip back keeps its gain, and a stale copy after it is still caught', async () => {
    const { server, token, p, run, ended, spendHeard, spendUnheard } = await setUp();
    // Used through the page (three), an essence picked up (four, as it started): the batch is the run's own.
    await spendHeard();
    stackIn(p.sync.save)!.count = 4;
    play(server, run, 10);
    await run.send();
    expect(stackIn((await serverSide(server, token)).save)?.count).toBe(4);
    // Then one used with the page unaware (three on the server), and a batch from its copy of four.
    p.sync.save.equippedByClass[CLS].weapon.sockets = 0;
    const s0 = await serverSide(server, token);
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    s0.save.equippedByClass[CLS].weapon.sockets = 0;
    object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(s0.save));
    await spendUnheard();
    play(server, run, 10);
    await run.send();
    expect(ended).toEqual([]);
    expect([stackIn((await serverSide(server, token)).save)?.count, stackIn(p.sync.save)?.count]).toEqual([3, 3]);
  });
});

describe("a revocation kept for the sibling and a run's silence (HOR-7592)", () => {
  it('share the one alarm, the earlier first: a batch leaves the sooner time, the retry lands, the silence is asked for again', async () => {
    const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
    const server = testServer({ ADMIN_KEY, SESSIONS_IN_OBJECTS: 'on' });
    const { body } = await signIn(server, 'hidden@example.com', { session: 'bearer' });
    const p = await page(server, body.session.token!, 'softcore');
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, 10);
    await run.send();
    const storage = server.accounts.objects.get(`${body.account.id}:softcore`)!.storage;
    const sibling = `${body.account.id}:hardcore`;
    expect(storage.alarm!).toBeGreaterThan(server.now + PENDING_FIRST_MS);
    // Hidden while the Hardcore object refuses its write: kept here, and the alarm brought forward for it.
    server.accounts.failing.set(sibling, new Set(['setState']));
    const hide = await server.call('POST', '/v1/admin/account/hide', { headers: { authorization: `Bearer ${ADMIN_KEY}` }, body: { account: body.account.id, reason: 'the test' } });
    expect(hide.status).toBeGreaterThanOrEqual(500);
    const due = server.now + PENDING_FIRST_MS;
    expect(storage.alarm).toBe(due);
    // A hidden account plays on: its next batch asks for the silence's alarm, and the sooner time stays.
    play(server, run, 2);
    await run.send();
    expect(storage.alarm).toBe(due);
    // The sibling back: the alarm fires, the retry lands, and the run's silence is asked for again from its last batch.
    server.accounts.failing.delete(sibling);
    server.advance(due - server.now);
    await server.fireAlarms();
    // Given, it's no longer kept: the table goes with its last row.
    expect(storage.tables()).not.toContain('auth_pending');
    expect(storage.alarm!).toBeGreaterThan(server.now + PENDING_FIRST_MS);
    expect(ended).toEqual([]);
    const state = server.accounts.objects.get(sibling)!.storage.db.prepare('SELECT state FROM auth_state').get();
    expect(state).toEqual({ state: 'hidden' });
  });
});

// HOR-8460: a batch's refusal by the server was the account object's alone (runs.why), which live's export can't read:
// 92 runs on 28 accounts refused so in a day (22 Nov), a player's Uber Tristram among them, with nobody able to say why.
// Each now goes into the log with its run, account and why, and the admin's GET /v1/admin/run reads it from the object.
describe("a run the server refused at a batch: its why read (HOR-8460)", () => {
  it('is said in the log as it ends, with its run, account and why', async () => {
    const { server, token, page: p } = await player();
    const { run, ended, ticket } = await startRun(server, p);
    const warned: string[] = [];
    const spy = vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => void warned.push(a.map(String).join(' ')));
    try {
      play(server, run, 30);
      gain(p.sync.save, { gold: 50_000_000 });
      await run.send();
    } finally {
      spy.mockRestore();
    }
    expect(ended).toEqual([{ reason: 'refused', ranked: false }]);
    const account = (await serverSide(server, token)).runs[0];
    const line = warned.find((w) => w.includes(ticket!.run));
    expect(line).toMatch(/^\[runs\] refused softcore run r\w+ of a[\w-]+ \(sorceress, run, batch 1\): 50000000 gold in 0\.5 minutes/);
    expect(line).toContain(account.why);
  });

  it("says what a place it can't change held both ways: Pandemonium's organs gone with no Uber Tristram taken", async () => {
    const { server, token } = await player();
    const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    const row = object.storage.db.prepare('SELECT data, version FROM save').get() as { data: string; version: number };
    const save = JSON.parse(row.data) as Save;
    save.pandemonium = { mbr: ['brainaaaaaaaaaaa'], dhn: ['hornaaaaaaaaaaaa'], bey: ['eyeaaaaaaaaaaaaa'] };
    object.storage.db.prepare('UPDATE save SET data = ?, version = ?').run(JSON.stringify(save), row.version + 1);
    const p = await page(server, token, 'softcore');
    const { run, ended } = await startRun(server, p);
    const warned: string[] = [];
    const spy = vi.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => void warned.push(a.map(String).join(' ')));
    try {
      play(server, run, 10);
      delete p.sync.save.pandemonium;
      await run.send();
    } finally {
      spy.mockRestore();
    }
    expect(ended).toEqual([{ reason: 'refused', ranked: false }]);
    expect((await serverSide(server, token)).runs[0].why).toBe("a run can't change pandemonium");
    expect(warned.find((w) => w.includes("a run can't change pandemonium"))).toContain('; pandemonium: {"bey":["eyeaaaaaaaaaaaaa"],"dhn":["hornaaaaaaaaaaaa"],"mbr":["brainaaaaaaaaaaa"]} → null; offers:  → ; playing null → null');
  });

  it("is read by the admin from the run's account object, its account and mode from its facts", async () => {
    const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
    const server = testServer({ ADMIN_KEY });
    const { body } = await signIn(server, 'refused@example.com', { session: 'bearer' });
    const p = await page(server, body.session.token!, 'softcore');
    const { run, ended, ticket } = await startRun(server, p);
    // A first batch kept, as live's refused runs had (a run refused at its first keeps no facts: nothing to replay).
    play(server, run, 30);
    gain(p.sync.save, { gold: 200 });
    await run.send();
    play(server, run, 30);
    gain(p.sync.save, { gold: 50_000_000 });
    await run.send();
    expect(ended).toEqual([{ reason: 'refused', ranked: false }]);
    const admin = { authorization: `Bearer ${ADMIN_KEY}` };
    const read = await server.call('GET', `/v1/admin/run?run=${ticket!.run}`, { headers: admin });
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ account: body.account.id, mode: 'softcore', run: ticket!.run, reason: 'refused', why: expect.stringMatching(/^50000200 gold in 1\.0 minutes$/) });
    // Not the moderator's: no such call (moderation.ts admitted).
    expect((await server.call('GET', `/v1/admin/run?run=${ticket!.run}`)).status).toBe(404);
    // Named: the same.
    expect(await (await server.call('GET', `/v1/admin/run?run=${ticket!.run}&account=${body.account.id}&mode=softcore`, { headers: admin })).json()).toMatchObject({ run: ticket!.run, reason: 'refused' });
    // A run nothing knows: its account and mode named, or 404.
    expect((await server.call('GET', '/v1/admin/run?run=rAAAAAAAAAAAAAAAA', { headers: admin })).status).toBe(404);
  });
});

describe("Softcore's 5-minute batches and Hardcore's 30 s (the owner's go to stop the spending, 24 Nov; HOR-8536): told by the ticket", () => {
  /** Softcore's batch rhythm, in seconds. */
  const S = BATCH_EVERY_MS.softcore / 1000;
  const objectOf = (server: ReturnType<typeof testServer>, mode: string) => [...server.accounts.objects.entries()].find(([name]) => name.endsWith(`:${mode}`))![1];
  /** The object's alarm fired now, whenever it was set for: what an alarm's round finds. */
  const alarmNow = async (server: ReturnType<typeof testServer>, mode: string) => {
    objectOf(server, mode).storage.alarm = server.now;
    await server.fireAlarms();
  };
  const ids = (batch: number, n: number) => Array.from({ length: n }, (_, i) => `b${batch}i${i}`.padEnd(16, 'a'));

  it('an honest run on 5-minute batches, its gold near its bound and its answers late, is never refused and ends won and ranked', async () => {
    const { server, token, page: p } = await player('softcore');
    const { run, ended, ticket } = await startRun(server, p);
    expect(ticket).toMatchObject({ every: BATCH_EVERY_MS.softcore, silence: SILENCE_MS.softcore });
    expect([BATCH_EVERY_MS.softcore, SILENCE_MS.softcore]).toEqual([300_000, 600_000]);
    run.stop(null);
    run.actHeader({ act: 0, start: { kind: 'run' } });
    let gold = 0;
    for (let batch = 1; batch <= 5; batch++) {
      play(server, run, S);
      // 90% of the gold its minutes allow, all of it found in this one batch: the bounds are the run's minutes', not a batch's.
      const most = gainsMost('normal', null, (batch * S) / 60, 1);
      const more = Math.floor(most.gold * 0.9) - gold;
      gold += more;
      gain(p.sync.save, { gold: more, xp: 300, items: ids(batch, 1) });
      await run.send();
      // Its answer late on a slow line: real time ahead of game time, as a batch's round trip leaves it.
      server.advance(800);
      expect(run.over).toBeNull();
    }
    play(server, run, 9);
    run.event('boss', { act: 1, last: true });
    await run.finish('won');
    expect(ended).toEqual([{ reason: 'won', ranked: true, replay: 'queued' }]);
    const s = await serverSide(server, token);
    expect(s.runs[0]).toMatchObject({ reason: 'won', ranked: 1, batches: 6, ticks: (5 * S + 9) * TICKS_A_SECOND });
    expect(s.runs[0].why).toBeNull();
    expect(s.save.gold).toBe(gold);
    // Every tick's turn kept for the replay.
    expect(s.turns.reduce((n, t) => n + t.ticks, 0)).toBe(s.runs[0].ticks);
  });

  it('a 5-minute batch past its minutes\' gold is refused, and a sped-up game at its first batch: the checks hold per minute', async () => {
    const greedy = await player('softcore');
    const a = await startRun(greedy.server, greedy.page);
    a.run.stop(null);
    play(greedy.server, a.run, S);
    gain(greedy.page.sync.save, { gold: Math.ceil(gainsMost('normal', null, S / 60, 1).gold * 1.1) });
    await a.run.send();
    expect(a.ended).toEqual([{ reason: 'refused', ranked: false }]);

    const fast = await player('softcore');
    const b = await startRun(fast.server, fast.page);
    b.run.stop(null);
    play(fast.server, b.run, S, 1.5);
    await b.run.send();
    expect(b.ended).toEqual([{ reason: 'speed', ranked: false }]);
  });

  it('one batch lost on the way is sent again within the silence: the run plays on, ranked, its turns whole', async () => {
    const { server, token, page: p } = await player('softcore');
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, S);
    await run.send();
    p.line.up = false;
    play(server, run, S);
    await run.send();
    play(server, run, S - 10);
    await run.send();
    expect(run.over).toBeNull();
    p.line.up = true;
    play(server, run, 5);
    await run.send();
    expect(ended).toEqual([]);
    const s = await serverSide(server, token);
    // The batch that got through carries the 595 s since the last confirmed: within BATCH_TICKS_MOST.
    expect(s.runs[0]).toMatchObject({ state: 'open', batches: 2, ticks: (3 * S - 5) * TICKS_A_SECOND, ranked: 1 });
  });

  it('the game gives up past its 10 minutes, not at 5', async () => {
    const { server, page: p } = await player('softcore');
    const { run, ended } = await startRun(server, p);
    run.stop(null);
    play(server, run, S);
    await run.send();
    p.line.up = false;
    play(server, run, S + 1);
    await run.send();
    expect(run.over).toBeNull();
    play(server, run, S);
    await run.send();
    expect(ended).toEqual([{ reason: 'silence', ranked: false }]);
  });

  it('the silence ends a dead run 10 minutes after its last batch, the alarm 15 s on: written through, and at an alarm round while held', async () => {
    const through = await player('softcore', { HOLD_BATCHES: '0' });
    const a = await startRun(through.server, through.page);
    a.run.stop(null);
    play(through.server, a.run, S);
    await a.run.send();
    const last = through.server.now;
    // The page gone. Alarms up to its silence on find it still alive, and set the next for its silence and grace.
    through.server.advance(SILENCE_MS.softcore - 1);
    await through.server.fireAlarms();
    expect((await serverSide(through.server, through.token)).state.open).toMatchObject({ run: a.run.ticket.run });
    expect(objectOf(through.server, 'softcore').storage.alarm).toBe(last + SILENCE_MS.softcore + SILENCE_GRACE_MS);
    through.server.advance(SILENCE_GRACE_MS + 1);
    await through.server.fireAlarms();
    expect((await serverSide(through.server, through.token)).runs[0]).toMatchObject({ reason: 'silence', ranked: 0 });

    const held = await player('softcore');
    const b = await startRun(held.server, held.page);
    b.run.stop(null);
    play(held.server, b.run, S);
    await b.run.send();
    held.server.advance(SILENCE_MS.softcore - 1000);
    await alarmNow(held.server, 'softcore');
    expect((await serverSide(held.server, held.token)).state.open).not.toBeNull();
    held.server.advance(1000);
    await alarmNow(held.server, 'softcore');
    expect((await serverSide(held.server, held.token)).runs[0]).toMatchObject({ reason: 'silence', ranked: 0 });
  });

  it("another device's Softcore run quiet 400 s (between its batches) is left to it: its quiet told on the 30 s rhythm, a tenth", async () => {
    const { server, token, page: p } = await player('softcore');
    const { run } = await startRun(server, p);
    play(server, run, S);
    await run.send();
    store.delete(RUN_KEY('softcore'));
    server.advance(400_000);
    const other = await page(server, token, 'softcore');
    const state = await recoverRuns(other.client, 'softcore');
    expect(state!.open).toMatchObject({ run: run.ticket.run, quiet: 40_000 });
    expect((await serverSide(server, token)).runs[0]).toMatchObject({ state: 'open' });
  });

  it('Hardcore: 30 s batches, a 90 s silence, its alarm 105 s on, its quiet told as it is', async () => {
    const { server, token, page: p } = await player('hardcore', { HOLD_BATCHES: '0' });
    const { run, ticket } = await startRun(server, p);
    expect(ticket).toMatchObject({ every: 30_000, silence: 90_000 });
    run.stop(null);
    play(server, run, 30);
    await run.send();
    const last = server.now;
    server.advance(30_000);
    expect((await serverSide(server, token, 'hardcore')).state.open).toMatchObject({ quiet: 30_000 });
    server.advance(59_999);
    await alarmNow(server, 'hardcore');
    expect((await serverSide(server, token, 'hardcore')).state.open).not.toBeNull();
    expect(objectOf(server, 'hardcore').storage.alarm).toBe(last + 105_000);
    server.advance(1);
    await alarmNow(server, 'hardcore');
    expect((await serverSide(server, token, 'hardcore')).runs[0]).toMatchObject({ reason: 'silence', locked: 1 });
  });

  it("an old build that sends every 30 s whatever the ticket says still plays, never refused, and ranks", async () => {
    const { server, token, page: p } = await player('softcore');
    const { run, ended } = await startRun(server, p);
    // The old rhythm and silence, as a build that ignored the ticket's would keep them.
    Object.assign(run.ticket, { every: 30_000, silence: 60_000 });
    run.stop(null);
    run.actHeader({ act: 0, start: { kind: 'run' } });
    for (let batch = 1; batch <= 6; batch++) {
      play(server, run, 30);
      gain(p.sync.save, { gold: 200, xp: 300, items: ids(batch, 1) });
      await run.send();
    }
    play(server, run, 5);
    run.event('boss', { act: 1, last: true });
    await run.finish('won');
    expect(ended).toEqual([{ reason: 'won', ranked: true, replay: 'queued' }]);
    expect((await serverSide(server, token)).runs[0]).toMatchObject({ reason: 'won', ranked: 1, batches: 7 });
  });
});
