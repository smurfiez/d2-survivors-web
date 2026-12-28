// HOR-8936 online: a Pandemonium level is done this cycle once its uber falls (pandemonium.ts uberDown, win.ts
// winAtFall), and the server takes the change in the batch of the fall, the run's own level alone (runPatch.ts ruleFault
// with serverRules.ts runTaken). Release 20261204.1 refused every honest fall ("a run can't change pandemoniumDone", 35
// runs in 75 minutes): the account object read the run's take (runs.ts runTake) only for a 'pandemonium' fault, so the
// rule ran with no take and no level was the run's own. Here the game's own flow plays it against fakes.ts, as
// pit.test.ts's: the ticket, the uber row taken on the save as Game.ts startTerror takes it, a batch, the uber's fall
// with the game's win (its offers re-rolled), the batch after it, and the end.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBucket, fakeQueue, fakeTables, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  ticket: Record<string, any>;
  sum: () => number;
  over: Record<string, unknown> | null;
  turn(intent: unknown, commands?: unknown[]): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | 'load' | null): void;
  event(kind: string, data?: Record<string, unknown>): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  finish(end: string): Promise<void>;
}
interface Sync {
  version: number;
  save: Save;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = {
  sync: '../../src/game/online/sync.ts',
  api: '../../src/game/online/api.ts',
  run: '../../src/game/online/run.ts',
  skills: '../../src/game/skills.ts',
  cow: '../../src/game/cowLevel.ts',
  pandemonium: '../../src/game/pandemonium.ts',
  terror: '../../src/game/terror.ts',
  win: '../../src/game/win.ts',
};
await import(paths.skills);
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};
const { takeOffer, UBER_ROW } = (await import(paths.cow)) as { takeOffer(save: Save, cls: string, index: number, random?: () => number): Save | null; UBER_ROW: number };
const { pandemoniumItem, takePandemonium } = (await import(paths.pandemonium)) as { pandemoniumItem(code: string, id: string): Save; takePandemonium(save: Save, item: Save): string | null };
const { freshTierHero, startRoll } = (await import(paths.terror)) as { freshTierHero(cls: string): Save; startRoll(seed: number): () => number };
const { winAtFall } = (await import(paths.win)) as { winAtFall(save: Save, run: Record<string, unknown>): unknown };

const CLS = 'sorceress';
const STILL = { move: { x: 0, y: 0 } };
const TIER = 50;

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A player whose save holds a Terror ladder open at TIER, three plain offers, a key set, and the levels `done`. */
async function player(done?: string[], saved?: 'uber' | 'plain') {
  const s = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']), REPLAYS: fakeQueue() as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none' });
  const { body } = await signIn(s, 'uber@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}`, 'x-d2s-build': 'dev' };
  const load = async () => (await (await s.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Save };
  const object = () => [...s.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
  const fresh = (await load()).save;
  fresh.unlocked = { ...fresh.unlocked, [CLS]: 'hell' };
  fresh.terror = { [CLS]: { open: TIER, best: TIER - 1, cleared: TIER - 1, offers: [0, 1, 2].map((act) => ({ tier: TIER, act, affixes: [] })), waves: true } };
  (fresh.heroes ??= {})[CLS] = { ...(fresh.heroes[CLS] ?? {}), kept: freshTierHero(CLS) };
  for (const code of ['pk1', 'pk2', 'pk3']) takePandemonium(fresh, pandemoniumItem(code, `${code}keyaaaaaaaaaaaaa`.slice(0, 16)));
  if (done) fresh.pandemoniumDone = done;
  // A tier run left by SAVE AND EXIT (terror.ts `left`): its row taken (the set's level: the keys spent), her run saved.
  if (saved) {
    const taken = takeOffer(fresh, CLS, saved === 'uber' ? UBER_ROW : 0, startRoll(1));
    expect(!!taken?.uber).toBe(saved === 'uber');
    fresh.terror[CLS].left = true;
    fresh.heroes[CLS].run = { version: 1, cls: CLS, difficulty: 'hell', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, terror: TIER }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
  }
  object().storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(fresh));
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      const answer = await s.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load('softcore');
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const rows = (sql: string) => object().storage.db.prepare(sql).all() as Record<string, any>[];
  return { server: s, client, sync, load, rows };
}
type Player = Awaited<ReturnType<typeof player>>;

/** `seconds` of still play, the server's clock moving with them. */
function play(p: Player, run: Run, seconds: number) {
  for (let i = 0; i < seconds * 30; i++) run.turn(STILL);
  p.server.advance(seconds * 1000);
}

/**
 * The key set's level, as the game plays it: the ticket, then the uber row taken on the page's save with the run's seed
 * (Game.ts startTerror), a minute's batch, the uber's fall with the game's win in the batch after (`together`: the take
 * and the fall in one batch), and the end.
 */
async function uberRun(p: Player, together = false, mark?: (save: Save, level: string) => void) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier: TIER, data: 'abc123' });
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  const offer = takeOffer(p.sync.save, CLS, UBER_ROW, startRoll(ticket.seed as number));
  const level = offer?.uber as string;
  expect(level).toBeTruthy();
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' }, online: { offer: UBER_ROW, rows: true } });
  play(p, run, 60);
  if (!together) {
    await run.send();
    expect(run.over).toBeNull();
    play(p, run, 30);
  }
  // The uber falls (Game.ts bossDown), and the game's win clears the tier: the level done, her offers rolled anew.
  run.event('boss', { act: 0, last: true, tier: TIER });
  winAtFall(p.sync.save, { cls: CLS, difficulty: 'hell', time: 90, continuedAt: null, tier: TIER, tierTime: 90, counts: true, snapshot: () => freshTierHero(CLS) });
  mark?.(p.sync.save, level);
  await run.send();
  const over = run.over;
  if (!run.over) {
    play(p, run, 5);
    await run.finish('quit');
  }
  return { level, over, why: p.rows('SELECT why FROM runs')[0].why as string | null, done: (await p.load()).save.pandemoniumDone as string[] | undefined };
}

describe("a Pandemonium level's uber falling online (HOR-8936)", () => {
  it('takes the first level of the cycle done, in the batch after its take', async () => {
    const p = await player();
    const { level, over, why, done } = await uberRun(p);
    expect(why).toBeNull();
    expect(over).toBeNull();
    expect(done).toEqual([level]);
  });

  it('takes a second level done beside the first', async () => {
    const p = await player(['furnace']);
    const { level, over, why, done } = await uberRun(p);
    expect(why).toBeNull();
    expect(over).toBeNull();
    expect(done).toEqual(['furnace', level]);
  });

  it("takes the cycle's third level, which starts the next cycle (none done)", async () => {
    const p = await player(['furnace', 'matron']);
    const { level, over, why, done } = await uberRun(p);
    expect(level).toBe('sands');
    expect(why).toBeNull();
    expect(over).toBeNull();
    expect(done).toBeUndefined();
  });

  it('takes the take and the fall in one batch', async () => {
    const p = await player(['sands']);
    const { level, over, why, done } = await uberRun(p, true);
    expect(why).toBeNull();
    expect(over).toBeNull();
    expect(done).toEqual(['sands', level]);
  });

  it("still refuses a level its run's own uber didn't fall in", async () => {
    const p = await player();
    const { why } = await uberRun(p, false, (save, level) => (save.pandemoniumDone = [level === 'matron' ? 'sands' : 'matron']));
    expect(why).toBe("a run can't change pandemoniumDone");
  });

  it('still refuses a level done by a plain tier run', async () => {
    const p = await player();
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'terror', difficulty: 'hell', tier: TIER, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
    run.sum = () => 0x1234;
    run.stop(null);
    expect(takeOffer(p.sync.save, CLS, 0, startRoll(ticket.seed as number))?.uber).toBeUndefined();
    run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' }, online: { offer: 0, rows: true } });
    play(p, run, 60);
    p.sync.save.pandemoniumDone = ['matron'];
    await run.send();
    expect(p.rows('SELECT why FROM runs')[0].why).toBe("a run can't change pandemoniumDone");
  });

  // A saved Pandemonium run CONTINUEd (Game.ts onlineAsk `continue`, its saved tier): the take was the saved run's, so
  // the continue's own run has none, and its level is the offer under way in its start save (terror.ts `playing`).
  async function continued(done?: string[], saved: 'uber' | 'plain' = 'uber', mark?: (save: Save) => void) {
    const p = await player(done, saved);
    const level = p.sync.save.terror[CLS].offers[p.sync.save.terror[CLS].playing].uber as string;
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'continue', difficulty: 'hell', tier: TIER, data: 'abc123' });
    expect(ticket.refused).toBeUndefined();
    const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
    run.sum = () => 0x1234;
    run.stop(null);
    play(p, run, 60);
    await run.send();
    expect(run.over).toBeNull();
    play(p, run, 30);
    run.event('boss', { act: 0, last: true, tier: TIER });
    winAtFall(p.sync.save, { cls: CLS, difficulty: 'hell', time: 90, continuedAt: null, tier: TIER, tierTime: 90, counts: true, snapshot: () => freshTierHero(CLS) });
    mark?.(p.sync.save);
    await run.send();
    const over = run.over;
    if (!run.over) {
      play(p, run, 5);
      await run.finish('quit');
    }
    return { level, over, why: p.rows('SELECT why FROM runs')[0].why as string | null, done: (await p.load()).save.pandemoniumDone as string[] | undefined };
  }

  it("takes a CONTINUEd saved level's fall done", async () => {
    const { level, over, why, done } = await continued(['furnace']);
    expect(why).toBeNull();
    expect(over).toBeNull();
    expect(done).toEqual(['furnace', level]);
  });

  it("takes a CONTINUEd cycle's third level, which starts the next cycle", async () => {
    const { level, over, why, done } = await continued(['furnace', 'matron']);
    expect(level).toBe('sands');
    expect(why).toBeNull();
    expect(over).toBeNull();
    expect(done).toBeUndefined();
  });

  it("still refuses a CONTINUEd level marking another level done", async () => {
    const { why } = await continued(undefined, 'uber', (save) => {
      const own = save.pandemoniumDone?.[0];
      save.pandemoniumDone = [own === 'matron' ? 'sands' : 'matron'];
    });
    expect(why).toBe("a run can't change pandemoniumDone");
  });

  it('still refuses a CONTINUEd plain tier run marking a level done', async () => {
    const { why } = await continued(undefined, 'plain', (save) => (save.pandemoniumDone = ['matron']));
    expect(why).toBe("a run can't change pandemoniumDone");
  });
});
