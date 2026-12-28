// A refused run's claimed items, and speed stops in the moderation log (HOR-8171). On 17 Nov a beta run claimed a Burning
// Essence stack of 99 where its replay made 2: the replay refused the run, but the save kept the stack, and it was spent
// at the Forge (99 to 76). And two sped-up runs of one account, three of another, were in no moderation line. Here:
// - the batches' guard on a run's essences (runs.ts, itemCheck.ts essencesMost), before any replay;
// - what a refusal faults and takes back (replays.ts faultRefused, applyCuts), never what the replay made as claimed;
// - each way it's undone (its replay proving it again, a moderator's settle past it, the account shown again);
// - the red team's attempts to keep a forged item past the gates, and to make an honest player lose a real one;
// - a speed stop's flag (runs.ts settle, replays.ts speedStopped), which hides and marks nothing.
// The replay service is stood in for, as in replays.test.ts; the game's own run client plays against fakes.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { itemHash, type ReplayJob, type ReplayVerdict } from '../src/replayJob.ts';
import { consume, pullReplays } from '../src/replayer.ts';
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
  actTail(commands: unknown[]): void;
  nextAct(): Promise<number | null>;
  send(extra?: Record<string, unknown>): Promise<void>;
  finish(end: string): Promise<void>;
}
interface Sync {
  version: number;
  save: Save;
  reload?(why: string): Promise<void>;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const paths = {
  sync: '../../src/game/online/sync.ts',
  api: '../../src/game/online/api.ts',
  run: '../../src/game/online/run.ts',
  items: '../../src/game/items.ts',
  pickups: '../../src/game/pickups.ts',
  check: '../../src/game/online/itemCheck.ts',
  patch: '../../src/game/online/runPatch.ts',
  pit: '../../src/game/pit.ts',
};
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};
const { bossEssences, thiefEssences, TERROR_ESSENCE, ESSENCE } = (await import(paths.items)) as { bossEssences(tier: number): number; thiefEssences(tier: number | null): number; TERROR_ESSENCE: string; ESSENCE: string };
const { actBossEssences } = (await import(paths.pickups)) as { actBossEssences(tier: number, act: number): number };
const { pitEssences, PIT } = (await import(paths.pit)) as { pitEssences(tier: number): number; PIT: { on: boolean } };
const { essencesMost, strayEssencesMost } = (await import(paths.check)) as { essencesMost(tier: number | null, acts: number, minutes: number, kind?: string, siegeTier?: number | null): Record<string, number>; strayEssencesMost(minutes: number): number };
const { essencesIn } = (await import(paths.patch)) as { essencesIn(save: unknown): Record<string, number> };

const CLS = 'sorceress';
const OTHER = 'barbarian';
const STILL = { move: { x: 0, y: 0 } };
const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A Burning Essence stack (or Larzuk's: `base`), at a cell. */
const essence = (id: string, count: number, at: { x: number; y: number }, base: string = TERROR_ESSENCE) => ({ id, base, type: 'essence', rarity: 'normal', name: base, level: 40, mods: [], ...(count > 1 && { count }), at });
/** A unique sword, one socket open. */
const sword = (id: string, at = { x: 0, y: 0 }) => ({ id, base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [], sockets: 1, at });
/** A jewel, as a run picks one up. */
const jewel = (id: string, at: { x: number; y: number }) => ({ id, base: 'Jewel', type: 'jewel', rarity: 'magic', name: 'Ruby Jewel', level: 30, mods: [{ stat: 'strength', value: 5 }], at });
/** A rare Cap with three lines a temper raises (forge.test.ts's), worn. */
const cap = () => ({ id: 'forge-cap', base: 'Cap', type: 'helm', rarity: 'rare', name: 'Grim Visor', level: 40, mods: [{ stat: 'strength', value: 10 }, { stat: 'life', value: 30 }, { stat: 'fireResist', value: 20 }] });

/** What the stood-in replay service answers a job with: set by each test. */
let service: (job: ReplayJob) => Partial<ReplayVerdict> = () => ({});

/** A server whose logs go to a bucket and whose replays go to the stood-in service (replays.test.ts's). */
function server() {
  const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
  const queue = fakeQueue();
  const s = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'all', ADMIN_KEY, REPLAY_REFUSED_ITEMS: '1' });
  const before = globalThis.fetch;
  const held = new Set(['dev']);
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
    const u = String(url);
    if (!u.startsWith('https://replay.test')) return before(url as string, init);
    const path = new URL(u).pathname;
    if (path === '/health') return Response.json({ packs: ['abc123'], builds: [...held] });
    if (init.method === 'PUT' && path.startsWith('/builds/')) {
      held.add(path.slice('/builds/'.length));
      return Response.json({ ok: true });
    }
    if (path === '/replay') {
      const job = JSON.parse(String(init.body)) as ReplayJob;
      const verdict: ReplayVerdict = { v: 1, id: job.id, parted: null, agreed: job.acts.map((a) => a.n), died: null, items: {}, gold: 1e9, xp: 1e9, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 600, ...service(job) };
      return Response.json(verdict);
    }
    return new Response('no', { status: 404 });
  });
  /** The queue delivered till it's empty, and as it runs dry the five-minute cron's pull of the jobs parked in D1 (HOR-8473). */
  const deliver = async () => {
    for (let i = 0; i < 20; i++) {
      if (!queue.sent.length) await pullReplays(s.env, s.now, true);
      if (!queue.sent.length) break;
      const { batch } = queue.take();
      await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
    }
  };
  return { ...s, deliver };
}

/** A player whose save `dress` sets up first (put in its object, as no call does), and a page on it. */
async function player(dress?: (save: Save) => void, mode: 'softcore' | 'hardcore' = 'softcore') {
  const s = server();
  const { body } = await signIn(s, 'refused@example.com', { session: 'bearer' });
  const token = body.session.token!;
  const auth = { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' };
  const load = async (m: string = mode) => (await (await s.call('GET', `/v1/save/${m}`, { headers: auth })).json()) as { version: number; save: Save; hash: string };
  const object = (m: string = mode) => [...s.accounts.objects.entries()].find(([name]) => name.endsWith(`:${m}`))![1];
  const fresh = (await load()).save;
  // Her Terror ladder open at tier 400, where essences drop (no run outside Terror finds one), its boss up to 11 of them:
  // the forged stacks of 10 below within the batches' guard (HOR-8179 took away the drops' share they fitted in at tier 1).
  fresh.unlocked = { ...fresh.unlocked, [CLS]: 'hell' };
  fresh.terror = { [CLS]: { open: 400, best: 399, cleared: 399, offers: [], waves: true } };
  dress?.(fresh);
  object().storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(fresh));
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      const answer = await s.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load(mode);
  const sync = new OnlineSync(client, mode, loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  /** Camp actions on the server's save as it stands. */
  const act = async (actions: Record<string, unknown>[], m: string = mode) => {
    const { version } = await load(m);
    return (await (await s.call('POST', `/v1/save/${m}/actions`, { headers: auth, body: { base: version, actions } })).json()) as Record<string, any>;
  };
  const admin = async (method: 'GET' | 'POST', path: string, b?: Record<string, unknown>) => (await (await s.call(method, `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN_KEY}` }, ...(b && { body: { actor: 'test', reason: 'looked at', ...b } }) })).json()) as Record<string, any>;
  const account = () => s.db.prepare('SELECT id, state FROM accounts').get() as { id: string; state: string };
  const rows = (sql: string, ...args: unknown[]) => object().storage.db.prepare(sql).all(...(args as never[])) as Record<string, any>[];
  const lines = (action?: string) => s.db.prepare(`SELECT actor, action, run, reason FROM moderation${action ? ' WHERE action = ?' : ''} ORDER BY id`).all(...(action ? [action] : [])) as { actor: string; action: string; run: string; reason: string }[];
  return { server: s, client, sync, load, act, admin, account, rows, lines, mode, auth };
}
type Player = Awaited<ReturnType<typeof player>>;

/** A Terror tier 400 run's ask. */
const TERROR_RUN = { cls: CLS, kind: 'terror', difficulty: 'hell', tier: 400, data: 'abc123' };

/** `seconds` of still play, the server's clock moving with them (`speed` ticks a real tick). */
function play(p: Player, run: Run, seconds: number, speed = 1) {
  for (let i = 0; i < Math.round(seconds * 30 * speed); i++) run.turn(STILL);
  p.server.advance(seconds * 1000);
}

/** A Terror tier's run (tier 400) that brings `items` into her inventory (`change`, any other change of the game's copy) in its minute, and ends. */
async function runWith(p: Player, items: Save[], change?: (save: Save) => void, end = 'quit', tier = 400) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { ...TERROR_RUN, tier });
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  play(p, run, 60);
  // On her grids, where a save from before the essences' count (HOR-8315) or a modded batch leaves them: the takeback
  // finds a stack wherever it lies.
  p.sync.save.inventoryByClass[CLS] = [...(p.sync.save.inventoryByClass[CLS] ?? []), ...items];
  change?.(p.sync.save);
  await run.send();
  play(p, run, 5);
  await run.finish(end);
  return { run: ticket.run as string, over: run.over };
}

/** A Terror run of two acts: `first` into her inventory in Act I, `second` in Act II; it ends Save and Exit. */
async function twoActs(p: Player, first: Save[], second: Save[]) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, TERROR_RUN);
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  play(p, run, 60);
  p.sync.save.inventoryByClass[CLS] = [...(p.sync.save.inventoryByClass[CLS] ?? []), ...first];
  await run.send();
  play(p, run, 5);
  run.actTail([{ game: 'portal', args: [] }]);
  await run.nextAct();
  run.actHeader({ act: 1, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  play(p, run, 60);
  p.sync.save.inventoryByClass[CLS] = [...(p.sync.save.inventoryByClass[CLS] ?? []), ...second];
  await run.send();
  play(p, run, 5);
  await run.finish('quit');
  return ticket.run as string;
}

/** The verdict's items: each item made as `made` holds it (itemHash, a stack's count in it). */
async function madeAs(...made: Save[]): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const item of made) (out[item.id] ??= []).push(await itemHash(item));
  return out;
}

/** The Burning Essences a save holds, in all. */
const terror = (save: Save) => essencesIn(save)[TERROR_ESSENCE] ?? 0;
const find = (save: Save, id: string) => {
  let found: Save | null = null;
  const walk = (v: unknown) => {
    if (found || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) return v.forEach(walk);
    if ((v as Save).id === id && typeof (v as Save).base === 'string') found = v as Save;
    else Object.values(v).forEach(walk);
  };
  walk(save);
  return found as Save | null;
};

describe("the essences a run finds with the Pit's switch off (HOR-8852, the owner, 30 Nov)", () => {
  // HOR-9721 raised the batches' items a minute to 250: the strays keep the 100 they were set at.
  it("keeps the strays' most as it was when the item bound rose (HOR-9721)", () => {
    expect([0, 1, 5, 30, 120].map((minutes) => strayEssencesMost(minutes))).toEqual([6, 10, 16, 37, 90]);
    expect([5, 30, 120].map((minutes) => essencesMost(100, 5, minutes)[TERROR_ESSENCE])).toEqual([49, 70, 123]);
  });
  it("holds a tier's to its bosses, its strays by the minutes played and its treasure thief", () => {
    for (const tier of [1, 50, 100, 300]) {
      expect(essencesMost(tier, 5, 30)[TERROR_ESSENCE]).toBe(5 * (bossEssences(tier) + 2 + pitEssences(tier)) + strayEssencesMost(30) + thiefEssences(tier));
      expect(essencesMost(tier, 1, 120)[TERROR_ESSENCE]).toBeGreaterThan(essencesMost(tier, 1, 0)[TERROR_ESSENCE]);
    }
  });

  it("holds The Siege's to its act bosses at the deepest tier its clock reached, a farm's King, its thieves and strays", () => {
    for (const tier of [1, 50, 300, 1200]) {
      for (const acts of [1, 4]) {
        const most = essencesMost(null, acts, 30, 'siege', tier);
        expect(most[TERROR_ESSENCE]).toBe((acts + 1) * (bossEssences(tier) + 2 + thiefEssences(tier)) + strayEssencesMost(30));
        expect(most[ESSENCE]).toBe(acts + 3);
        // Past every act boss's own drop at that tier, in any act, his chance's one more met.
        for (let act = 0; act < 5; act++) expect(most[TERROR_ESSENCE]).toBeGreaterThanOrEqual(acts * (actBossEssences(tier, act) + 1));
      }
    }
  });
});

describe("the essences a run finds, held to its bosses and drops before any replay (HOR-8171)", () => {
  // With the Pit's switch on (HOR-8852: off in the game since 30 Nov; the switch off, above).
  beforeEach(() => {
    PIT.on = true;
  });
  afterEach(() => {
    PIT.on = false;
  });

  it('holds a bound past every drop the game makes: each act boss at every tier and act, their one source (HOR-8179)', () => {
    for (const tier of [0, 1, 49, 50, 99, 100, 150, 300]) {
      for (let act = 0; act < 5; act++) {
        // An act boss's always and his one more at Larzuk's Essence's chance (pickups.ts dropTerrorEssences, the chance met).
        const most = actBossEssences(tier, act) + 1;
        expect(essencesMost(tier, 1, 0)[TERROR_ESSENCE], `tier ${tier} act ${act + 1}`).toBeGreaterThanOrEqual(most);
      }
      // A Pit boss one more from tier 100 (pit.ts pitEssences, the endgame economy).
      expect(essencesMost(tier, 5, 0)[TERROR_ESSENCE]).toBe(5 * (bossEssences(tier) + 2 + pitEssences(tier)));
      // No drop beside an item brings one any more (HOR-8179): the minutes played add nothing.
      expect(essencesMost(tier, 1, 120)).toEqual(essencesMost(tier, 1, 0));
    }
    // Larzuk's Essence: one an act boss at its chance (pickups.ts dropEssence).
    expect(essencesMost(1, 3, 0)[ESSENCE]).toBe(5);
    // Outside Terror only the treasure thief pays any (HOR-8313, items.ts thiefEssences): a Burning Essence a thief, one
    // a difficulty, the three a ticket can play; never Larzuk's.
    expect(essencesMost(null, 5, 60)).toEqual({ [TERROR_ESSENCE]: 3 * thiefEssences(null) });
    expect(thiefEssences(null)).toBe(1);
  });

  it("holds The Siege's to its thieves: one an act at most, each the deepest tier its clock reached pays (HOR-8313)", () => {
    for (const tier of [1, 50, 300, 1200]) {
      for (const acts of [1, 4]) expect(essencesMost(null, acts, 30, 'siege', tier)).toEqual({ [TERROR_ESSENCE]: acts * thiefEssences(tier) });
      // A tier's boss's own count, as the thief pays (thief.ts payThief).
      expect(thiefEssences(tier)).toBe(bossEssences(tier));
    }
    // An act at least: the ticket's first.
    expect(essencesMost(null, 0, 1, 'siege', 1)).toEqual({ [TERROR_ESSENCE]: 1 });
  });

  it("refuses a run's stack of 99 where its boss gives 12 at tier 400, and grown from the start save's alike", async () => {
    for (const [name, start, found] of [
      ['a stack of 99 picked up', null, essence('ess99aaaaaaaaaaa', 99, { x: 2, y: 0 })],
      ['a stack of 40 grown to 99', essence('ess40aaaaaaaaaaa', 40, { x: 2, y: 0 }), essence('ess40aaaaaaaaaaa', 99, { x: 2, y: 0 })],
      ['four stacks of 10, of 40 in all', null, [0, 1, 2, 3].map((i) => essence(`ess10aaaaaaaaaa${i}`, 10, { x: 2 + i, y: 0 }))],
    ] as const) {
      const p = await player(start ? (save) => (save.inventoryByClass = { [CLS]: [start] }) : undefined);
      const { over } = await runWith(p, [], (save) => {
        const kept = (save.inventoryByClass[CLS] as Save[]).filter((it) => it.id !== (start as Save | null)?.id);
        save.inventoryByClass[CLS] = [...kept, ...(Array.isArray(found) ? found : [found])];
      });
      expect(over, name).toMatchObject({ reason: 'refused' });
      const run = p.rows('SELECT why FROM runs')[0];
      expect(run.why, name).toMatch(/Burning Essence of Terror found in 1\.0 minutes, past the 12 its bosses and drops give/);
      // The batch isn't kept: the save holds what it held.
      expect(terror((await p.load()).save), name).toBe(start ? 40 : 0);
    }
  });

  it("keeps a run outside Terror's treasure thief's essence, and refuses more than its thieves can pay or Larzuk's (HOR-8313)", async () => {
    const normalRun = async (found: Save[]) => {
      const p = await player();
      const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
      const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
      run.sum = () => 0x1234;
      run.stop(null);
      play(p, run, 60);
      p.sync.save.inventoryByClass[CLS] = found;
      await run.send();
      return { p, run };
    };
    // A thief caught pays one (items.ts thiefEssences): kept.
    const honest = await normalRun([essence('essthiefaaaaaaaa', thiefEssences(null), { x: 2, y: 0 })]);
    expect(honest.run.over).toBeNull();
    expect(JSON.parse(honest.p.rows('SELECT essences FROM runs')[0].essences).most).toEqual({ [TERROR_ESSENCE]: 1 });
    // A stack of 4: past the three thieves a ticket can meet, one a difficulty.
    const forged = await normalRun([essence('essnormalaaaaaaa', 4, { x: 2, y: 0 })]);
    expect(forged.run.over).toMatchObject({ reason: 'refused' });
    expect(forged.p.rows('SELECT why FROM runs')[0].why).toMatch(/^4 Burning Essence of Terror found in 1\.0 minutes, past the 3 its bosses and drops give$/);
    // Larzuk's Essence: no thief pays one, so none outside Terror.
    const larzuk = await normalRun([essence('larzuknormalaaaa', 1, { x: 2, y: 0 }, ESSENCE)]);
    expect(larzuk.run.over).toMatchObject({ reason: 'refused' });
    expect(larzuk.p.rows('SELECT why FROM runs')[0].why).toMatch(/^1 Larzuk's Essence found in 1\.0 minutes, past the 0/);
  });

  it("keeps an honest run's essences: a deep tier's boss drop, a stack split or joined (no find), Larzuk's Essence within its own", async () => {
    // A run of Terror tier 120: its act boss drops bossEssences(120) + 2 at most, 5.
    const p = await player((save) => {
      save.unlocked = { ...save.unlocked, [CLS]: 'hell' };
      save.terror = { [CLS]: { open: 120, best: 119, cleared: 119, offers: [], waves: true } };
      save.inventoryByClass = { [CLS]: [essence('essstartaaaaaaaa', 30, { x: 2, y: 0 })] };
    });
    const { over } = await runWith(p, [essence('essbossaaaaaaaaa', 5, { x: 3, y: 0 }), essence('larzukaaaaaaaaaa', 1, { x: 4, y: 0 }, ESSENCE)], (save) => {
      // Her start's stack of 30 split in two: no find.
      const start = (save.inventoryByClass[CLS] as Save[]).find((it) => it.id === 'essstartaaaaaaaa')!;
      start.count = 20;
      save.inventoryByClass[CLS].push(essence('esssplitaaaaaaaa', 10, { x: 5, y: 0 }));
    }, 'quit', 120);
    expect(over).toMatchObject({ reason: 'quit' });
    expect(JSON.parse(p.rows('SELECT essences FROM runs')[0].essences).most).toEqual({ [TERROR_ESSENCE]: 5, [ESSENCE]: 1 });
    expect(terror((await p.load()).save)).toBe(35);
    // Larzuk's Essence past its own: one an act's boss, and two more.
    const q = await player();
    const { over: larzuk } = await runWith(q, [essence('larzukbbbbbbbbbb', 4, { x: 4, y: 0 }, ESSENCE)]);
    expect(larzuk).toMatchObject({ reason: 'refused' });
    expect(q.rows('SELECT why FROM runs')[0].why).toMatch(/4 Larzuk's Essence found in 1\.0 minutes, past the 3/);
  });
});

describe("the red team's second round on the batches' guard (HOR-8171)", () => {
  it("refuses an essence's name on another type, which the Forge would pay with and the guard never counted", async () => {
    const p = await player();
    const { over } = await runWith(p, [{ ...essence('essfakeaaaaaaaaa', 1, { x: 2, y: 0 }), type: 'weapon' }]);
    expect(over).toMatchObject({ reason: 'refused' });
    expect(p.rows('SELECT why FROM runs')[0].why).toMatch(/essfakeaaaaaaaaa: type/);
  });

  it("keeps and logs its why with no control character: an item's id is a modified client's to write (HOR-9113)", async () => {
    const p = await player();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      // Escape codes to erase the owner's line above and a line feed to forge one, as `online-mod rechain` printed it.
      const { over } = await runWith(p, [{ ...essence('ess\u001b[2K\u001b[1A\n    rForged: passes\u0007', 1, { x: 2, y: 0 }), type: 'weapon' }]);
      expect(over).toMatchObject({ reason: 'refused' });
      const why = p.rows('SELECT why FROM runs')[0].why as string;
      expect(why).toContain('rForged: passes: type');
      expect(why).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
      const logged = warn.mock.calls.map((call) => String(call[0])).filter((line) => line.startsWith('[runs] refused'));
      expect(logged).toHaveLength(1);
      expect(logged[0]).toContain('rForged: passes: type');
      expect(logged[0]).not.toMatch(/[\u0000-\u001f\u007f-\u009f]/);
    } finally {
      warn.mockRestore();
    }
  });

  it('keeps an honest run outside Terror whose essences from before it are dropped and picked up again: nothing found', async () => {
    const mine = essence('essminedropaaaaa', 5, { x: 2, y: 0 });
    const p = await player((save) => (save.inventoryByClass = { [CLS]: [mine] }));
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
    run.sum = () => 0x1234;
    run.stop(null);
    play(p, run, 30);
    // Dropped on the ground in one batch, picked up again in the next, twice over.
    for (let i = 0; i < 2; i++) {
      p.sync.save.inventoryByClass[CLS] = [];
      await run.send();
      play(p, run, 10);
      p.sync.save.inventoryByClass[CLS] = [{ ...mine }];
      await run.send();
      play(p, run, 10);
    }
    expect(p.rows('SELECT why FROM runs')[0].why ?? null).toBeNull();
    expect(run.over).toBeNull();
    expect(JSON.parse(p.rows('SELECT essences FROM runs')[0].essences)).toEqual({ net: { [TERROR_ESSENCE]: 0 }, most: {} });
  });
});

describe('a speed stop in the moderation log (HOR-8171)', () => {
  it("is a flag by `runs` with its game and real seconds, listed by `flagged` and `look`, and hides, marks and waves nothing", async () => {
    const p = await player();
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
    run.sum = () => 0x1234;
    run.stop(null);
    play(p, run, 30);
    await run.send();
    for (let i = 0; i < 4 && !run.over; i++) {
      play(p, run, 30, 2);
      await run.send();
    }
    expect(run.over).toMatchObject({ reason: 'speed' });
    const speed = p.lines('speed');
    expect(speed).toEqual([{ actor: 'runs', action: 'speed', run: ticket.run, reason: expect.stringMatching(/^the clock: game time \d+ s against \d+ s real; \d+ ticks, \d+ in this batch, paused \d+ ms, loading \d+ ms \(game time may run ahead of real time by 1% and 10 s at most\)$/) }]);
    // Once, however often its end is finished again.
    await p.load();
    expect(p.lines('speed')).toHaveLength(1);
    const flagged = (await p.admin('GET', '/flagged')).accounts;
    expect(flagged).toEqual([expect.objectContaining({ account: p.account().id, speed: 1, total: 1, lastFlag: expect.objectContaining({ action: 'speed', run: ticket.run }), moderatorLast: null })]);
    const look = (await p.admin('GET', `/account?id=${p.account().id}`)).accounts[0];
    expect(look.log).toContainEqual(expect.objectContaining({ actor: 'runs', action: 'speed', run: ticket.run }));
    // Nothing hides, marks or waves for it: the flag-days dial counts tier 2's own flags alone.
    expect(p.account().state).toBe('active');
    expect(p.server.db.prepare('SELECT * FROM ban_waves').all()).toEqual([]);
    expect(p.rows('SELECT * FROM flag_days')).toEqual([]);
    expect(p.rows('SELECT hidden, wave FROM marks')).toEqual([]);
  });
});

/** A plain sword a run picks up: one its replay makes, or forged (never made). */
const blade = (id: string, at: { x: number; y: number }) => ({ id, base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [], at });

/**
 * The ticket's run, small enough to pass the batches' guard: her cap worn and 4 Burning Essences in her stash; the run
 * brings a sword its replay makes, a forged one, and a stack claimed at 10 that its replay makes at 2. Before its
 * verdict she tempers the cap 5 times (the stack spent to 5), as 17 Nov's was spent at the Forge.
 */
async function ticketRun(options: { temper?: number; before?: (p: Player) => Promise<void>; freeze?: boolean } = {}) {
  const p = await player((save) => {
    save.equippedByClass = { [CLS]: { head: cap() } };
    // Her 4 in the save's essences' count (HOR-8315), where the Forge pays from.
    const { at: _at, ...stashed } = essence('esstashaaaaaaaaa', 4, { x: 0, y: 0 });
    save.essences = [stashed];
  });
  // The beta's dials: every refusal held for a moderator, nothing done to the account (docs/runbooks/moderation.md).
  p.server.env.ALERT_REFUSED_RUNS = '1';
  // The freeze is the `refused-items` dial's, off by default (the owner's 17 Nov); this file turns it on.
  if (options.freeze === false) p.server.env.REPLAY_REFUSED_ITEMS = '0';
  const made = blade('swordmadeaaaaaaa', { x: 0, y: 0 });
  const forged = blade('swordforgedaaaaa', { x: 1, y: 0 });
  const { at: _at, ...stack } = essence('essclaimedaaaaaa', 10, { x: 2, y: 0 });
  // The claimed stack into the save's count (HOR-8315), first, so the Forge spends it first, as 17 Nov's was.
  const { run } = await runWith(p, [made, forged], (save) => (save.essences = [stack, ...(save.essences ?? [])]));
  for (let i = 0; i < (options.temper ?? 5); i++) expect((await p.act([{ kind: 'forge', cls: CLS, item: 'forge-cap', act: 'temper' }])).refused).toBeUndefined();
  await options.before?.(p);
  // Its replay agrees with every checksum, makes the sword and the stack at 2, and no forged sword.
  const items = await madeAs(made, { ...stack, count: 2 });
  service = () => ({ items });
  await (p.server as ReturnType<typeof server>).deliver();
  return { p, run, made, forged, stack };
}

describe('what a refused run claimed and its replay never made (HOR-8171)', () => {
  it("faults the forged item, brings the stack back to what the replay made, and takes the spent ones from her other essences", async () => {
    const { p, run, made, forged, stack } = await ticketRun();
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof).toBe('refused');
    // Held for a moderator: the account untouched.
    expect(p.account().state).toBe('active');
    const { save } = await p.load();
    // The stack at 2, what its replay made; the 3 more it held and her stash's 4 taken for the 5 tempers' forged ones;
    // one was nowhere: the cap the Forge tempered with it is faulted.
    expect(find(save, stack.id)?.count).toBe(2);
    expect(find(save, 'esstashaaaaaaaaa')).toBeNull();
    expect(terror(save)).toBe(2);
    expect(p.rows('SELECT id, why FROM refused_items ORDER BY id')).toEqual([
      { id: 'forge-cap', why: expect.stringMatching(/tempered with Burning Essence of Terrors its replay never made/) },
      { id: forged.id, why: `run ${run} act 1: never made as claimed` },
    ]);
    expect(p.rows('SELECT state, made, want, short FROM refused_cuts')).toEqual([{ state: 'cut', made: 2, want: 8, short: 1 }]);
    // Charsi buys neither the forged sword nor the stack's... the stack is what the replay made: hers to sell. The Forge
    // takes no try on the cap. The sword the replay made is never touched.
    expect((await p.act([{ kind: 'sell', cls: CLS, item: forged.id }])).refused).toEqual({ at: 0, error: 'not_legit' });
    expect((await p.act([{ kind: 'forge', cls: CLS, item: 'forge-cap', act: 'clean' }])).refused).toEqual({ at: 0, error: 'not_legit' });
    expect((await p.act([{ kind: 'sell', cls: CLS, item: made.id }])).refused).toBeUndefined();
    // The stack lies in the count (HOR-8315), which nothing sells from.
    expect((await p.act([{ kind: 'sell', cls: CLS, item: stack.id }])).refused).toEqual({ at: 0, error: 'gone' });
    // For a moderator: what was faulted and what was taken, each naming the run.
    const faulted = p.lines('faulted');
    expect(faulted.map((l) => [l.actor, l.run])).toEqual([
      ['replays', run],
      ['replays', run],
    ]);
    expect(faulted[0].reason).toMatch(new RegExp(`faulted, Charsi's and the Forge refuse them: ${forged.id}; to take back: 8 Burning Essence of Terror \\(${stack.id} claimed at 10, its replay made 2\\)`));
    expect(faulted[1].reason).toMatch(/^7 Burning Essence of Terror taken back off the save \(3 from essclaimedaaaaaa, 4 from esstashaaaaaaaaa\); 1 nowhere \(spent or sold\), the items the Forge tempered since faulted: forge-cap$/);
  });

  it("with the refused-items dial off (its default, the owner's 17 Nov), touches nothing: no fault, no cut", async () => {
    const { p, run, forged, stack } = await ticketRun({ freeze: false });
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof).toBe('refused');
    expect(p.account().state).toBe('active');
    const { save } = await p.load();
    // As the run left it (its 5 tempers spent from it), not cut to the 2 its replay made.
    expect(find(save, stack.id)?.count).toBe(5);
    expect(find(save, 'esstashaaaaaaaaa')).not.toBeNull();
    expect(p.rows('SELECT id FROM refused_items')).toEqual([]);
    expect(p.lines('faulted')).toEqual([]);
    expect(find(save, forged.id)).not.toBeNull();
  });

  it('gives it all back once the account is shown again, in both modes', async () => {
    const { p, forged, stack } = await ticketRun();
    expect(await p.admin('POST', '/account/unhide', { account: p.account().id })).toMatchObject({ state: 'active', lifted: { softcore: 3, hardcore: 0 } });
    const { save } = await p.load();
    expect(terror(save)).toBe(9);
    expect(p.rows('SELECT * FROM refused_items')).toEqual([]);
    expect(p.rows('SELECT state FROM refused_cuts')).toEqual([{ state: 'back' }]);
    expect((await p.act([{ kind: 'sell', cls: CLS, item: forged.id }])).refused).toBeUndefined();
    expect((await p.act([{ kind: 'forge', cls: CLS, item: 'forge-cap', act: 'clean' }])).refused).toBeUndefined();
    expect(find(save, stack.id)?.count).toBe(9);
    expect(p.lines('unfaulted')).toEqual([
      expect.objectContaining({ actor: 'replays', reason: 'the account shown again by test: looked at: no longer faulted: swordforgedaaaaa, forge-cap; essences given back: essclaimedaaaaaa' }),
      expect.objectContaining({ actor: 'replays', reason: '7 Burning Essence of Terror given back' }),
    ]);
  });

  it("gives it back once its replay, asked again, proves it; refused again, it's never taken twice", async () => {
    const { p, run, made, forged, stack } = await ticketRun();
    const account = p.account().id;
    // Asked again (replay-run) and refused again: the same faults, nothing more taken.
    expect(await p.admin('POST', '/run/replay-again', { run, account, mode: 'softcore' })).toMatchObject({ was: 'refused', jobs: 1 });
    // While it's checked the faults stand: no window to sell what the replay never made.
    expect((await p.act([{ kind: 'sell', cls: CLS, item: forged.id }])).refused).toEqual({ at: 0, error: 'not_legit' });
    await (p.server as ReturnType<typeof server>).deliver();
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof).toBe('refused');
    expect(terror((await p.load()).save)).toBe(2);
    expect(p.rows('SELECT state, short FROM refused_cuts')).toEqual([{ state: 'cut', short: 1 }]);
    // Our bug found and fixed: the replay makes all of it as claimed, and proves it.
    expect(await p.admin('POST', '/run/replay-again', { run, account, mode: 'softcore' })).toMatchObject({ was: 'refused', jobs: 1 });
    const all = await madeAs(made, forged, stack);
    service = () => ({ items: all });
    await (p.server as ReturnType<typeof server>).deliver();
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof).toBe('proven');
    expect(terror((await p.load()).save)).toBe(9);
    expect(p.rows('SELECT * FROM refused_items')).toEqual([]);
    expect((await p.act([{ kind: 'sell', cls: CLS, item: forged.id }])).refused).toBeUndefined();
    expect(p.lines('unfaulted')[0].reason).toMatch(/^its replay made them \(job \S+, acts 1-1\)/);
  });

  it('gives it back once a moderator settles the clear behind it past its chain', async () => {
    const { p, run, forged } = await ticketRun();
    // A later clear, "being checked" behind the refused run (its replay not yet played).
    const { run: later } = await runWith(p, []);
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', later)[0].proof).toBe('checking');
    const settled = await p.admin('POST', '/run/settle', { run: later, account: p.account().id, mode: 'softcore', pastChain: true });
    expect(settled).toMatchObject({ run: later, was: 'checking' });
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof).toBe('refused');
    expect(terror((await p.load()).save)).toBe(9);
    expect((await p.act([{ kind: 'sell', cls: CLS, item: forged.id }])).refused).toBeUndefined();
    expect(p.lines('unfaulted')[0].reason).toMatch(new RegExp(`^settled by a moderator past it \\(run ${later}\\)`));
  });

  it('touches nothing where its replay parted: the act it parted in and after were never judged', async () => {
    const p = await player();
    const first = blade('swordactoneaaaaa', { x: 0, y: 0 });
    const second = blade('swordacttwoaaaaa', { x: 1, y: 0 });
    const stack = essence('essacttwoaaaaaaa', 3, { x: 2, y: 0 });
    const run = await twoActs(p, [first], [second, stack]);
    // A bug of ours: the checksum parts in Act II; Act I agreed, its sword made.
    const items = await madeAs(first);
    service = () => ({ parted: { act: 2, tick: 2000, why: "the world's checksum differs from batch 3's" }, agreed: [1], items });
    await (p.server as ReturnType<typeof server>).deliver();
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof).toBe('refused');
    expect(p.rows('SELECT * FROM refused_items')).toEqual([]);
    expect(p.rows('SELECT * FROM refused_cuts')).toEqual([]);
    expect(terror((await p.load()).save)).toBe(3);
    expect(p.lines('faulted')).toEqual([]);
  });

  it("waits for an open run to end before it takes essences back: the run's next batch is never refused for it", async () => {
    const p = await player();
    p.server.env.ALERT_REFUSED_RUNS = '1';
    const stack = essence('essopenrunaaaaaa', 10, { x: 2, y: 0 });
    await runWith(p, [stack]);
    // Another run starts before the verdict comes.
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const open = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
    open.sum = () => 0x1234;
    open.stop(null);
    open.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
    const items = await madeAs({ ...stack, count: 2 });
    service = () => ({ items });
    await (p.server as ReturnType<typeof server>).deliver();
    expect(p.rows('SELECT state FROM refused_cuts')).toEqual([{ state: 'due' }]);
    expect(terror((await p.load()).save)).toBe(10);
    play(p, open, 30);
    await open.send();
    expect(open.over).toBeNull();
    await open.finish('quit');
    // Ended, the account's next call takes them.
    expect(terror((await p.load()).save)).toBe(2);
    expect(p.rows('SELECT state FROM refused_cuts')).toEqual([{ state: 'cut' }]);
  });
});

// The red team (HOR-8171): (a) keep a forged item past the new gates; (b) make an honest player lose a real item. Each
// attempt that must fail, failing. What's left open is in the branch's report.
describe('the red team: a forged item kept past the gates (HOR-8171)', () => {
  /** A run that brings a forged sword (never made) and `more`; its replay makes `made` alone. */
  async function forgedRun(more: Save[] = [], made: Save[] = [], dress?: (save: Save) => void, before?: (p: Player) => Promise<void>) {
    const p = await player((save) => {
      save.gold = 100_000;
      dress?.(save);
    });
    p.server.env.ALERT_REFUSED_RUNS = '1';
    const forged = blade('swordforgedbbbbb', { x: 1, y: 0 });
    const { run } = await runWith(p, [forged, ...more]);
    await before?.(p);
    const items = await madeAs(...made);
    service = () => ({ items });
    await (p.server as ReturnType<typeof server>).deliver();
    return { p, run, forged };
  }

  it('moved to the stash and on to another hero before its verdict: the fault goes with its id', async () => {
    const { p, forged } = await forgedRun([], [], undefined, async (p) => {
      expect((await p.act([{ kind: 'toStash', cls: CLS, item: 'swordforgedbbbbb', page: 'shared1' }])).refused).toBeUndefined();
      expect((await p.act([{ kind: 'fromStash', cls: OTHER, item: 'swordforgedbbbbb' }])).refused).toBeUndefined();
    });
    expect(find((await p.load()).save.inventoryByClass[OTHER], forged.id)).not.toBeNull();
    expect((await p.act([{ kind: 'sell', cls: OTHER, item: forged.id }])).refused).toEqual({ at: 0, error: 'not_legit' });
  });

  it('the other mode: no action carries an item there, and its object knows none of them', async () => {
    const { p, forged } = await forgedRun();
    expect((await p.act([{ kind: 'sell', cls: CLS, item: forged.id }], 'hardcore')).refused).toEqual({ at: 0, error: 'gone' });
    expect(find((await p.load('hardcore')).save, forged.id)).toBeNull();
  });

  it('sold before its verdict and bought back after: it comes back faulted, and is never sold twice', async () => {
    const { p, forged } = await forgedRun([], [], undefined, async (p) => {
      expect((await p.act([{ kind: 'sell', cls: CLS, item: 'swordforgedbbbbb' }])).refused).toBeUndefined();
    });
    expect((await p.act([{ kind: 'buyBack', buyer: CLS, item: forged.id }])).refused).toBeUndefined();
    expect((await p.act([{ kind: 'sell', cls: CLS, item: forged.id }])).refused).toEqual({ at: 0, error: 'not_legit' });
  });

  it('a forged jewel set in a sword before its verdict: Charsi buys the sword no more, nor takes the Forge it', async () => {
    const gem = jewel('jewelforgedaaaaa', { x: 4, y: 0 });
    const holder = sword('swordholderaaaaa', { x: 5, y: 0 });
    const { p } = await forgedRun([gem, holder], [holder], undefined, async (p) => {
      const lifted = await p.act([{ kind: 'pickUp', cls: CLS, item: gem.id, from: { grid: 'inventory', x: 4, y: 0 } }]);
      expect(lifted.refused).toBeUndefined();
      expect((await p.act([{ kind: 'putDown', cls: CLS, grid: 'inventory', cell: { x: 5, y: 0 } }])).refused).toBeUndefined();
    });
    const { save } = await p.load();
    expect(find(save, holder.id)?.socketed?.map((j: Save) => j.id)).toEqual([gem.id]);
    expect(p.rows('SELECT id FROM refused_items ORDER BY id').map((r) => r.id)).toEqual([gem.id, 'swordforgedbbbbb']);
    expect((await p.act([{ kind: 'sell', cls: CLS, item: holder.id }])).refused).toEqual({ at: 0, error: 'not_legit' });
  });

  it("a forged stack joined to another, or sold to Charsi, before its verdict: the kind's count is taken back where it went", async () => {
    // Joined: carried to the stash and back, it joins her start's stack in her inventory (saveActions.ts fromStash).
    const joined = essence('essjoinedaaaaaaa', 10, { x: 2, y: 0 });
    const { p } = await forgedRun([joined], [{ ...joined, count: 2 }], (save) => (save.inventoryByClass = { [CLS]: [essence('essmineaaaaaaaaa', 4, { x: 8, y: 0 })] }), async (p) => {
      expect((await p.act([{ kind: 'toStash', cls: CLS, item: joined.id, page: 'personal' }])).refused).toBeUndefined();
      expect((await p.act([{ kind: 'fromStash', cls: CLS, item: joined.id }])).refused).toBeUndefined();
      const save = (await p.load()).save;
      expect(find(save, joined.id)).toBeNull();
      expect(find(save, 'essmineaaaaaaaaa')?.count).toBe(14);
    });
    const { save } = await p.load();
    // Her own 4 and the 2 the replay made: 8 taken from the stack they joined.
    expect(terror(save)).toBe(6);
    expect(find(save, 'essmineaaaaaaaaa')?.count).toBe(6);
    // Sold: the Buy Back page gives them back up (its gold, a sale before the verdict, stays: the report says so).
    const sold = essence('esssoldaaaaaaaaa', 10, { x: 2, y: 0 });
    const { p: q } = await forgedRun([sold], [{ ...sold, count: 2 }], undefined, async (q) => {
      expect((await q.act([{ kind: 'sell', cls: CLS, item: sold.id }])).refused).toBeUndefined();
    });
    const after = (await q.load()).save;
    expect(terror(after)).toBe(2);
    expect(after.sold.find((e: Save) => e.item.id === sold.id).item.count).toBe(2);
  });
});

describe("the red team's second round on a refusal's cut (HOR-8171)", () => {
  it('a forged stack a batch left on the Uniques tab is found and taken there', async () => {
    const p = await player();
    p.server.env.ALERT_REFUSED_RUNS = '1';
    const stack = essence('essuniquesaaaaaa', 10, { x: 0, y: 0 });
    await runWith(p, [], (save) => (save.uniques = [stack]));
    const items = await madeAs({ ...stack, count: 2 });
    service = () => ({ items });
    await (p.server as ReturnType<typeof server>).deliver();
    const { save } = await p.load();
    expect(save.uniques?.[0]?.count).toBe(2);
    expect(terror(save)).toBe(2);
  });

  it("a stack the replay made, the forged one joined to it while the cut waits for an open run: taken all the same; the Forge spends nothing meanwhile", async () => {
    const kept = essence('esskeptccccccccc', 3, { x: 8, y: 0 });
    const forged = essence('essforgedccccccc', 10, { x: 2, y: 0 });
    const p = await player((save) => {
      save.equippedByClass = { [CLS]: { head: cap() } };
      save.inventoryByClass = { [CLS]: [kept] };
    });
    p.server.env.ALERT_REFUSED_RUNS = '1';
    await runWith(p, [forged], (save) => ((save.inventoryByClass[CLS] as Save[]).find((it) => it.id === kept.id)!.count = 4));
    // Another run opens before the verdict: the cut waits for it.
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
    const open = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
    open.sum = () => 0x1234;
    open.stop(null);
    const items = await madeAs({ ...kept, count: 4 }, { ...forged, count: 2 });
    service = () => ({ items });
    await (p.server as ReturnType<typeof server>).deliver();
    expect(p.rows('SELECT state FROM refused_cuts')).toEqual([{ state: 'due' }]);
    // From the open run's page (a modded one): the Forge refused, the forged stack joined to the kept one.
    const asRun = async (actions: Record<string, unknown>[]) => {
      const { version } = await p.load();
      return (await (await p.server.call('POST', '/v1/save/softcore/actions', { headers: p.auth, body: { base: version, run: ticket.run, actions } })).json()) as Record<string, any>;
    };
    expect((await asRun([{ kind: 'forge', cls: CLS, item: 'forge-cap', act: 'temper' }])).refused).toEqual({ at: 0, error: 'not_legit' });
    expect((await asRun([{ kind: 'pickUp', cls: CLS, item: forged.id, from: { grid: 'inventory', x: 2, y: 0 } }, { kind: 'putDown', cls: CLS, grid: 'inventory', cell: { x: 8, y: 0 } }])).refused).toBeUndefined();
    expect(find((await p.load()).save, kept.id)?.count).toBe(14);
    await p.sync.reload?.('test');
    play(p, open, 30);
    await open.finish('quit');
    // Ended, the cut: the kept stack isn't as the replay made it any more, and gives what the forged one held past 2.
    const { save } = await p.load();
    expect(terror(save)).toBe(6);
  });

  it("touches no stack where the run's logs can't be read: what the replay made of one held before is unknown", async () => {
    const p = await player((save) => (save.inventoryByClass = { [CLS]: [essence('essbeforeaaaaaaa', 50, { x: 8, y: 0 })] }));
    p.server.env.ALERT_REFUSED_RUNS = '1';
    const forgedSword = blade('swordforgedddddd', { x: 1, y: 0 });
    await runWith(p, [forgedSword], (save) => ((save.inventoryByClass[CLS] as Save[]).find((it) => it.id === 'essbeforeaaaaaaa')!.count = 52));
    // The logs gone from R2 once the job is played (a bucket emptied by hand, say).
    const bucket = p.server.env.RUNS as unknown as { objects: Map<string, unknown> };
    service = () => {
      for (const key of [...bucket.objects.keys()]) if (key.startsWith('runs/')) bucket.objects.delete(key);
      return { items: {} };
    };
    await (p.server as ReturnType<typeof server>).deliver();
    expect(p.rows('SELECT id FROM refused_items')).toEqual([{ id: forgedSword.id }]);
    expect(p.rows('SELECT * FROM refused_cuts')).toEqual([]);
    expect(terror((await p.load()).save)).toBe(52);
  });
});

describe('the red team: an honest player never loses a real item (HOR-8171)', () => {
  it('her stacks exactly as its replay made them are never taken, even for essences spent', async () => {
    // She held 3; the run picked one up into them (made as claimed) and brought a stack claimed at 10, made at 2.
    const p = await player((save) => {
      save.equippedByClass = { [CLS]: { head: cap() } };
      const { at: _at, ...held } = essence('esskeptaaaaaaaaa', 3, { x: 8, y: 0 });
      save.essences = [held];
    });
    p.server.env.ALERT_REFUSED_RUNS = '1';
    const { at: _k, ...kept } = essence('esskeptaaaaaaaaa', 4, { x: 8, y: 0 });
    const { at: _s, ...stack } = essence('essclaimedbbbbbb', 10, { x: 2, y: 0 });
    await runWith(p, [], (save) => {
      // The claimed stack lies first in the count (HOR-8315), so the Forge spends it first.
      save.essences = [stack, { ...kept }];
    });
    // The Forge spends the count's stacks first to last, the claimed one first: 6 tempers, 10 to 4.
    for (let i = 0; i < 6; i++) await p.act([{ kind: 'forge', cls: CLS, item: 'forge-cap', act: 'temper' }]);
    const items = await madeAs(kept, { ...stack, count: 2 });
    service = () => ({ items });
    await (p.server as ReturnType<typeof server>).deliver();
    const { save } = await p.load();
    expect(find(save, kept.id)?.count).toBe(4);
    expect(find(save, stack.id)?.count).toBe(2);
    expect(p.rows('SELECT short FROM refused_cuts')).toEqual([{ short: 6 }]);
  });

  it("its essences given back where her grids are full: what has no room waits, and comes once there's room", async () => {
    const { takeEssences, giveEssencesBack } = (await import('../../src/game/online/refusedItems.ts' as string)) as {
      takeEssences(save: Save, cls: string, take: Record<string, unknown>): { save: Save; taken: Save[]; short: number };
      giveEssencesBack(save: Save, cls: string, taken: Save[]): { save: Save; left: Save[] };
    };
    const { INVENTORY, STASH } = (await import('../../src/game/itemGrid.ts' as string)) as Record<string, { columns: number; rows: number }>;
    // Every cell of a grid taken by a ring.
    const full = (tag: string, size: { columns: number; rows: number }) =>
      Array.from({ length: size.columns * size.rows }, (_, i) => ({ id: `${tag}${String(i).padStart(16 - tag.length, '0')}`, base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring', level: 3, mods: [], at: { x: i % size.columns, y: Math.floor(i / size.columns) } }));
    // A save from before the essences' count (version 20, HOR-8315): back onto her grids, as they have room.
    const save = { version: 20, gold: 0, inventoryByClass: { [CLS]: [essence('essgoneaaaaaaaaa', 10, { x: 0, y: 3 })] }, stashTabs: {} } as Save;
    const taken = takeEssences(save, CLS, { base: TERROR_ESSENCE, id: 'essgoneaaaaaaaaa', made: 0, want: 10 });
    expect(taken.taken).toEqual([expect.objectContaining({ id: 'essgoneaaaaaaaaa', count: 10 })]);
    expect(terror(taken.save)).toBe(0);
    // Every grid full: none back, all left; room again: back, under its own id.
    const crowded = { ...taken.save, inventoryByClass: { [CLS]: full('inv', INVENTORY) } } as Save;
    crowded.stashTabs = Object.fromEntries([CLS, 'shared1', 'shared2', 'shared3', 'shared4', 'shared5', 'shared6'].map((tab) => [tab, full(tab.slice(0, 4), STASH)]));
    const none = giveEssencesBack(crowded, CLS, taken.taken);
    expect(none.left).toEqual([expect.objectContaining({ count: 10 })]);
    const back = giveEssencesBack(taken.save, CLS, none.left);
    expect(back.left).toEqual([]);
    expect(find(back.save, 'essgoneaaaaaaaaa')?.count).toBe(10);
    // Since the count (version 21), it always has room: all back into it, every grid full or not.
    const counted = giveEssencesBack({ ...crowded, version: 21 } as Save, CLS, taken.taken);
    expect(counted.left).toEqual([]);
    expect(counted.save.essences).toEqual([expect.objectContaining({ id: 'essgoneaaaaaaaaa', count: 10 })]);
  });
});
