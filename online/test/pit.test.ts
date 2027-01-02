// The Pit's bounds on a Terror tier's run (HOR-8179): its monsters drop nothing but potions and keys, and its boss pays
// it all as he falls (pit.ts pitTier, combat.ts kill). So the batches hold a tier's run to it before any replay
// (runs.ts, rules.ts pitRun, itemCheck.ts pitLoot and pitItemsMost, runLimits.ts pitGoldMost): an item, an essence or
// gold claimed before his fall is refused, and after it no more than he pays at the tier. An honest tier keeps all he
// paid; the Cow tier, a farm by nature, keeps the bounds every run has. The game's own run client plays against fakes.ts,
// as refusedItems.test.ts's.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pitGoldMost } from '../src/runLimits.ts';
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
  items: '../../src/game/items.ts',
  check: '../../src/game/online/itemCheck.ts',
  find: '../../src/leaderboard/find.ts',
  quest: '../../src/game/questItems.ts',
  pit: '../../src/game/pit.ts',
};
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};
const { bossEssences, bossPicks, TERROR_ESSENCE, ESSENCE } = (await import(paths.items)) as { bossEssences(tier: number): number; bossPicks(tier: number): number; TERROR_ESSENCE: string; ESSENCE: string };
const { pitItemsMost } = (await import(paths.check)) as { pitItemsMost(tier: number): number };
const { PIT } = (await import(paths.pit)) as { PIT: { on: boolean } };
const { pitGold } = (await import(paths.find)) as { pitGold(tier: number): number };
const { searchItem } = (await import(paths.quest)) as { searchItem(kind: string): Save };

const CLS = 'sorceress';
const STILL = { move: { x: 0, y: 0 } };
const TIER = 50;

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A Burning Essence stack (or Larzuk's: `base`). */
const essence = (id: string, count: number, base: string = TERROR_ESSENCE) => ({ id, base, type: 'essence', rarity: 'normal', name: base, level: 40, mods: [], ...(count > 1 && { count }) });
/** A plain sword, as a boss's pick stands in here (the replay judges what it is). */
const sword = (id: string) => ({ id, base: 'Short Sword', type: 'weapon', rarity: 'normal', name: 'Short Sword', level: 3, mods: [] });
/** Ids of 16 characters, as the game's. */
const id = (stem: string, n: number) => `${stem}${String(n).padStart(16 - stem.length, '0')}`;

/** A player whose save holds a Terror ladder open at TIER with `offers` (one plain offer at TIER, Act I, by default). */
async function player(offers: Save[] = [{ tier: TIER, act: 0, affixes: [] }], dress?: (save: Save) => void) {
  const s = testServer({ RUNS: fakeBucket({ 'builds/dev.sim.gz': 'sim' }), TABLES: fakeTables(['abc123']), REPLAYS: fakeQueue() as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'none' });
  const { body } = await signIn(s, 'pit@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}`, 'x-d2s-build': 'dev' };
  const load = async () => (await (await s.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Save };
  const object = () => [...s.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
  const fresh = (await load()).save;
  fresh.unlocked = { ...fresh.unlocked, [CLS]: 'hell' };
  fresh.terror = { [CLS]: { open: TIER, best: TIER - 1, cleared: TIER - 1, offers, waves: true } };
  dress?.(fresh);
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
  return { server: s, client, sync, load, rows, object };
}
type Player = Awaited<ReturnType<typeof player>>;

/** `seconds` of still play, the server's clock moving with them. */
function play(p: Player, run: Run, seconds: number) {
  for (let i = 0; i < seconds * 30; i++) run.turn(STILL);
  p.server.advance(seconds * 1000);
}

/**
 * Offer 0's tier run: a minute of the tier, `during` changing the game's copy before its batch, then the boss's fall,
 * `after` changing it with what he paid, picked up in the batch that follows, and its end.
 */
async function tierRun(p: Player, during: (save: Save) => void, after: (save: Save) => void, kind = 'terror', began?: (run: string) => void) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind, difficulty: 'hell', tier: TIER, data: 'abc123' });
  began?.(ticket.run as string);
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => p.server.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'terror' }, online: { offer: 0 } });
  play(p, run, 60);
  during(p.sync.save);
  await run.send();
  if (run.over) return { over: run.over, why: p.rows('SELECT why FROM runs')[0].why as string | null };
  play(p, run, 30);
  // The tier's boss falls (Game.ts bossDown: `boss`, `last`), and she picks up what he paid.
  run.event('boss', { act: 1, last: true, tier: TIER });
  await run.send();
  play(p, run, 10);
  after(p.sync.save);
  await run.send();
  if (!run.over) {
    play(p, run, 5);
    await run.finish('quit');
  }
  return { over: run.over, why: p.rows('SELECT why FROM runs')[0].why as string | null };
}

const bag = (save: Save) => (save.inventoryByClass[CLS] ??= []) as Save[];
/** All the boss pays at TIER, at most: his picks and his chest's item, his essences and Larzuk's, his gold at a Gold Find of 300%. */
const bossPay = (save: Save) => {
  for (let i = 0; i < pitItemsMost(TIER); i++) bag(save).push(sword(id('pick', i)));
  bag(save).push(essence(id('burn', 0), bossEssences(TIER) + 1), essence(id('larz', 0), 1, ESSENCE));
  save.gold = (save.gold ?? 0) + Math.round(pitGold(TIER) * (1 + 3 + 1.3));
};

describe("a Pit tier's run online (HOR-8179)", () => {
  // With the Pit's switch on (HOR-8852: off in the game since 30 Nov, when no run is held to these bounds).
  beforeEach(() => {
    PIT.on = true;
  });
  afterEach(() => {
    PIT.on = false;
  });

  it('pays at most his picks and chest at a tier: 3 at tier 50 (his quest drop, his ordinary one, his chest), 8 at 500', () => {
    expect(bossPicks(1)).toBe(2);
    expect(bossPicks(TIER)).toBe(2);
    expect(pitItemsMost(TIER)).toBe(3);
    expect(pitItemsMost(500)).toBe(8);
    // His gold at the most Gold Find a sheet shows (6,000%) and his items sold, over what a pile at Charsi's ten ranks pays.
    expect(pitGoldMost(TIER, 0)).toBeGreaterThan(pitGold(TIER) * 60);
    expect(pitGoldMost(TIER, 3) - pitGoldMost(TIER, 0)).toBe(3 * 25_000);
  });

  it('keeps an honest tier: nothing before his fall but a quest item and her own sword put down and picked up, then all he pays', async () => {
    const mine = sword(id('mine', 0));
    const p = await player(undefined, (save) => (save.inventoryByClass = { [CLS]: [mine] }));
    const { over, why } = await tierRun(
      p,
      (save) => {
        // Her own sword dropped in the batch before and picked up again: no find. And Inifuss's scroll, a quest's.
        bag(save).push(searchItem('inifuss'));
      },
      bossPay,
    );
    expect(why).toBeNull();
    expect(over).toMatchObject({ reason: 'quit' });
    expect(JSON.parse(p.rows('SELECT pit_loot FROM runs')[0].pit_loot)).toHaveLength(pitItemsMost(TIER));
    const kept = (await p.load()).save;
    expect(kept.gold).toBe(Math.round(pitGold(TIER) * 5.3));
    expect(kept.inventoryByClass[CLS].filter((it: Save) => it.base === 'Short Sword')).toHaveLength(pitItemsMost(TIER) + 1);
  });

  it('refuses an item claimed before the boss fell', async () => {
    const p = await player();
    const { over, why } = await tierRun(p, (save) => bag(save).push(sword(id('early', 0))), () => {});
    expect(over).toMatchObject({ reason: 'refused' });
    expect(why).toBe("1 items found before the tier's boss fell");
    expect((await p.load()).save.inventoryByClass?.[CLS] ?? []).toEqual([]);
  });

  it('refuses an essence claimed before the boss fell', async () => {
    const p = await player();
    const { over, why } = await tierRun(p, (save) => bag(save).push(essence(id('early', 0), 1)), () => {});
    expect(over).toMatchObject({ reason: 'refused' });
    expect(why).toBe(`1 ${TERROR_ESSENCE} found before the tier's boss fell`);
  });

  it('refuses gold claimed before the boss fell', async () => {
    const p = await player();
    const { over, why } = await tierRun(p, (save) => (save.gold = (save.gold ?? 0) + 120), () => {});
    expect(over).toMatchObject({ reason: 'refused' });
    expect(why).toBe("120 gold found before the tier's boss fell");
  });

  it('refuses more than he pays after his fall: an item past his picks, gold past his pile at the most Gold Find, essences past his', async () => {
    const items = await player();
    const one = await tierRun(items, () => {}, (save) => {
      bossPay(save);
      bag(save).push(sword(id('more', 0)));
    });
    expect(one.over).toMatchObject({ reason: 'refused' });
    expect(one.why).toBe(`4 items from a tier ${TIER} boss, past the 3 he pays`);
    const gold = await player();
    // His items and essences sold: his Burning Essences (bossEssences + 2) and Larzuk's (an act's 1 + 2), itemCheck.ts essencesMost.
    const most = pitGoldMost(TIER, pitItemsMost(TIER) + bossEssences(TIER) + 2 + 3);
    const two = await tierRun(gold, () => {}, (save) => (save.gold = (save.gold ?? 0) + most + 1));
    expect(two.over).toMatchObject({ reason: 'refused' });
    expect(two.why).toBe(`${most + 1} gold from a tier ${TIER} boss, past the ${most} he pays`);
    const essences = await player();
    const three = await tierRun(essences, () => {}, (save) => bag(save).push(essence(id('burn', 0), bossEssences(TIER) + 3)));
    expect(three.over).toMatchObject({ reason: 'refused' });
    expect(three.why).toMatch(new RegExp(`^${bossEssences(TIER) + 3} ${TERROR_ESSENCE} found in .* minutes, past the ${bossEssences(TIER) + 2} its bosses and drops give$`));
  });

  it("keeps a tier run its page began on the build before the Pit, under way across the update: loot all run, the bounds every run has", async () => {
    // The release that brings the Pit (28 Nov): a 20261125.1 page's tier run, begun before the update on the save at
    // version 19 (the build before reads no save at 20, HOR-7766, and the server brings none up while a run is open,
    // account.ts upgrade), plays on after it on its own build, whose monsters drop loot all run (decision 10). Judged as
    // a Pit run, its first batch after the update was refused for the gold it picked up, and every such run with it.
    const p = await player();
    const before = (run: string) => {
      const db = p.object().storage.db;
      db.prepare("UPDATE save SET data = json_set(data, '$.version', 19)").run();
      db.prepare("UPDATE runs SET start_save = json_set(start_save, '$.version', 19) WHERE id = ?").run(run);
      p.sync.save.version = 19;
    };
    const found = sword(id('found', 0));
    const { over, why } = await tierRun(
      p,
      (save) => {
        bag(save).push(found);
        save.gold = (save.gold ?? 0) + 120;
        // Burning Essences beside its drops (that build's 1 in 550), past what the Pit's bosses alone give.
        bag(save).push(essence(id('stray', 0), bossEssences(TIER) + 5));
      },
      (save) => bag(save).push(sword(id('boss', 0))),
      'terror',
      before,
    );
    expect(why).toBeNull();
    expect(over).toMatchObject({ reason: 'quit' });
    expect(p.rows('SELECT pit_loot FROM runs')[0].pit_loot).toBeNull();
    // Its end settled, the next load brings the save up (version 22's migration, then 23's, 24's and 25's), with all the run found.
    const kept = (await p.load()).save;
    expect(kept.version).toBe(27);
    expect(kept.gold).toBe(120);
    expect(kept.inventoryByClass[CLS].filter((it: Save) => it.base === 'Short Sword').map((it: Save) => it.id)).toEqual([found.id, id('boss', 0)]);
    // Its essences off the grid into the count, as version 21 moves them (essences.ts moveEssencesIn).
    expect((kept.essences as Save[]).map((e) => [e.base, e.count])).toEqual([[TERROR_ESSENCE, bossEssences(TIER) + 5]]);
  });

  it("keeps the Cow tier to the bounds every run has: its herd drops loot all run", async () => {
    const p = await player([{ tier: TIER, act: 0, affixes: [], cow: true }]);
    const { over, why } = await tierRun(p, (save) => bag(save).push(sword(id('herd', 0)), sword(id('herd', 1))), () => {});
    expect(why).toBeNull();
    expect(over).toMatchObject({ reason: 'quit' });
  });
});

describe("the Pit's switch off (HOR-8852): no tier run is the Pit, REPLAY TERROR N's neither", () => {
  // 30 Nov night: runs.ts pitRun answered a replay before the switch, so 20261130.3's replays, dropping loot all run,
  // were refused at their first batch ("N items found before the tier's boss fell"), 178 runs on 78 accounts.
  for (const kind of ['terror', 'replay']) {
    it(`keeps a ${kind} run's loot, gold and an essence found before the boss fell`, async () => {
      expect(PIT.on).toBe(false);
      const p = await player(undefined, (save) => {
        const record = (save.terror ??= {})[CLS] ?? {};
        save.terror[CLS] = { ...record, best: Math.max(record.best ?? 0, TIER), cleared: Math.max(record.cleared ?? 0, TIER) };
      });
      const { over, why } = await tierRun(
        p,
        (save) => {
          bag(save).push(sword(id(`early${kind[0]}`, 0)), essence(id(`burn${kind[0]}`, 0), 1));
          save.gold = (save.gold ?? 0) + 500;
        },
        () => {},
        kind,
      );
      expect(why).toBeNull();
      expect(over).toMatchObject({ reason: 'quit' });
    });
  }
});
