// Tools of the Trade online (HOR-8111): the account object opens the craft from its own seed, deals and takes every step
// from the craft's seed (saveActions.ts craftOpen, craftStep), and makes the item from its own record alone, once a run
// proven by its replay played the craft to The Smith's fall (craftClaim, account.ts craftProven). The page never hands
// over a finished item: a batch that brings one is refused, and an item whose lines aren't its recipe's is not legit.
// Run in Node on fakes.ts, the game's rules put in as the Worker's entry puts them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReplayJob, ReplayVerdict } from '../src/replayJob.ts';
import { consume, pullReplays } from '../src/replayer.ts';
import { fakeBucket, fakeQueue, fakeTables, itemStats, signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;
type Item = Record<string, any>;
interface Answer {
  version: number;
  applied: { seed: number; stamp: number }[];
  refused?: { at: number; error: string };
  save?: Save;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const game = {
  craft: '../../src/game/craft.ts',
  craftSave: '../../src/game/craftSave.ts',
  items: '../../src/game/items.ts',
  check: '../../src/game/online/itemCheck.ts',
  rules: '../../src/game/online/serverRules.ts',
  itemStats: '../../src/game/itemStats.ts',
  sync: '../../src/game/online/sync.ts',
  api: '../../src/game/online/api.ts',
  run: '../../src/game/online/run.ts',
  actionCheck: '../../src/game/online/actionCheck.ts',
};
const { craftedItem, craftRecipe, CARD_COUNT, CRAFT_PICKS, HORNS_LINES_FROM, raiseCost } = (await import(game.craft)) as {
  CARD_COUNT: number;
  craftedItem(base: string, cls: string, recipe: unknown, id: string, level: number, before?: boolean): Item | null;
  HORNS_LINES_FROM: number;
  craftRecipe(state: unknown): { lines: [string, number][]; seed: number };
  CRAFT_PICKS: number;
  raiseCost(tier: number): number;
};
const { readCraftStep } = (await import(game.actionCheck)) as { readCraftStep(v: Record<string, unknown>): unknown };
const { craftOf } = (await import(game.craftSave)) as { craftOf(cls: string, record: unknown): { picks: { line: string }[]; before?: true } | null };
const { makeEssence, HATRED_ESSENCE, DESTRUCTION_ESSENCE } = (await import(game.items)) as { makeEssence(level: number, count: number, base: string): Item; HATRED_ESSENCE: string; DESTRUCTION_ESSENCE: string };
const { onlineItemFault, addedItemFault } = (await import(game.check)) as { onlineItemFault(raw: unknown): string | null; addedItemFault(raw: unknown): string | null };
const { hasItemStats, useItemStats } = (await import(game.itemStats)) as { hasItemStats(): boolean; useItemStats(tables: unknown): void };
const { serverRules } = (await import(game.rules)) as {
  serverRules: {
    mayStart(save: unknown, cls: string, kind: string, difficulty: string, tier: number | null): string | null;
    endRun(save: unknown, cls: string, difficulty: string, minutes: number, seed: number, stamp: number, run?: { kind: string; won: boolean; started: number }): Save;
  };
};

type SyncResult = { ok: true; done: { item?: Item } } | { ok: false; error: string };
const { OnlineSync } = (await import(game.sync)) as {
  OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => { act(body: Body, env?: unknown, again?: () => void): SyncResult; flush(): Promise<void>; rolling: boolean };
};
const { OnlineClient } = (await import(game.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: { version: number; save: Save } }> } };
interface Run {
  over: Record<string, unknown> | null;
  sum: () => number;
  turn(intent: unknown): void;
  actHeader(header: unknown): void;
  stop(kind: 'pause' | 'load' | null): void;
  send(): Promise<void>;
  finish(end: string): Promise<void>;
}
const { OnlineRun } = (await import(game.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: unknown, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: unknown, ask: Record<string, unknown>): Promise<Record<string, any>> };
};

const CLS = 'sorceress';

/**
 * A player whose hero has cleared Terror `best`, `hatred` and `destruction` of the mode's essences in her bag. `at`: the
 * server's clock from then on (fakes.ts starts it on 7 Nov 2026, before HORNS_LINES_FROM: a craft opened there is dealt
 * as before 20261205.1). `seedKey`: her object's seed key (seeds.ts), for a test pinned to the seeds it hands out.
 */
async function player(best: number, hatred = 0, destruction = 0, { at, seedKey }: { at?: number; seedKey?: number[] } = {}) {
  const server = testServer();
  if (at !== undefined) server.advance(at - server.now);
  const { body } = await signIn(server, 'craft@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}` };
  const load = async () => (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Save };
  const fresh = (await load()).save;
  fresh.terror = { ...fresh.terror, [CLS]: { open: best + 1, best, cleared: best, offers: [], waves: true } };
  // A hero who cleared a tier killed Hell's Baal first.
  fresh.unlocked = { ...fresh.unlocked, [CLS]: 'hell' };
  // Her essences in the save's count (HOR-8315), off every grid.
  fresh.essences = [
    ...(hatred ? [{ ...makeEssence(40, hatred, HATRED_ESSENCE), id: 'hatredaaaaaaaaaa' }] : []),
    ...(destruction ? [{ ...makeEssence(40, destruction, DESTRUCTION_ESSENCE), id: 'destructaaaaaaaa' }] : []),
  ];
  const object = server.accounts.objects.get(`${body.account.id}:softcore`)!;
  object.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(fresh));
  if (seedKey) {
    object.storage.db.prepare('DELETE FROM seeds').run();
    object.storage.db.prepare('INSERT INTO seeds (one, key, next) VALUES (1, ?, 0)').run(JSON.stringify(seedKey));
  }
  let version = 0;
  const act = async (actions: Body[]) => {
    const answer = await server.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base: version, actions } });
    const out = (await answer.json()) as Answer & { status?: number };
    version = out.version ?? version;
    return { ...out, status: answer.status };
  };
  /** A craft run of hers the replay proved, won (The Smith fallen), ended at `ended`. */
  const proven = (id: string, ended: number, reason = 'won', proof = 'proven') =>
    object.storage.db
      .prepare(
        `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, reason, ranked, why, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, locked, replay, start_save, proof)
         VALUES (?, ?, 'craft', 'hell', 100, 'dev', 'd', 1, ?, 'ended', ?, ?, 1, NULL, 1, 'c', 900, ?, 1, 0, 0, 0, 0, 0, 0, NULL, '', ?)`,
      )
      .run(id, CLS, ended - 600_000, ended, reason, ended, proof);
  /** The server's end of the hero's won craft run, as runs.ts end makes it (serverRules.ts endRun): the save it writes. */
  const ended = async (started: number) => {
    const { save, version: at } = await load();
    const out = serverRules.endRun(save, CLS, 'hell', 5, 99, started + 600_000, { kind: 'craft', won: true, started });
    object.storage.db.prepare('UPDATE save SET data = ?, version = ? WHERE one = 1').run(JSON.stringify(out), at + 1);
    version = at + 1;
  };
  /** A run's proof as its replay leaves it (a refusal re-asked and proven, HOR-8618's follow-up). */
  const proof = (id: string, state: string) => object.storage.db.prepare('UPDATE runs SET proof = ? WHERE id = ?').run(state, id);
  /** A tab of the game on her account (on `build`), its copy loaded and following the server through the game's own sync. */
  const tab = async (build = 'dev') => {
    const transport = {
      async call(method: string, path: string, body?: unknown) {
        const answer = await server.call(method, path, { headers: { ...auth, 'x-d2s-build': build }, ...(body !== undefined && { body }) });
        return { status: answer.status, body: (await answer.json()) as Record<string, unknown> };
      },
    };
    const client = new OnlineClient(transport);
    const loaded = await client.load('softcore');
    const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
    return { client, sync: new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, hooks), save: loaded.body.save, hooks };
  };
  return { server, auth, load, act, proven, ended, proof, tab };
}

const open: Body = { kind: 'craftOpen', cls: CLS };
const step = (s: Record<string, unknown>): Body => ({ kind: 'craftStep', cls: CLS, step: s });
const claim: Body = { kind: 'craftClaim', cls: CLS };
const refusedMark: Body = { kind: 'craftRefused', cls: CLS };
const picks = () => Array.from({ length: CRAFT_PICKS }, () => step({ kind: 'pick', card: 0 }));

describe('Tools of the Trade through the account object (HOR-8111)', () => {
  it('opens only once her hero has cleared Terror 100, and its run starts only then, at Terror 100', async () => {
    const shut = await player(99);
    expect((await shut.act([open])).refused?.error).toBe('craft:shut');
    const opened = await player(100);
    expect((await opened.act([open])).refused).toBeUndefined();
    const save = (await opened.load()).save;
    expect(serverRules.mayStart(save, CLS, 'craft', 'hell', 100)).toBeNull();
    expect(serverRules.mayStart(save, CLS, 'craft', 'hell', 150)).toBe('tier');
    const fresh = (await shut.load()).save;
    expect(serverRules.mayStart(fresh, CLS, 'craft', 'hell', 100)).toBe('tier');
  });

  // Played on both sides of 20261205.1 (HOR-9196): fakes.ts's clock starts on 7 Nov, so the craft is dealt and made as
  // before it (craft.ts dealtBefore), and the server's clock past HORNS_LINES_FROM deals it as now. The item made again
  // here takes the craft's `before` as saveActions.ts craftClaim does: made as now, a helm's All Skills differed (1 to 2).
  it.each([
    ['dealt as now, the clock past 20261205.1', HORNS_LINES_FROM + 3_600_000, false],
    ['dealt as before 20261205.1, the craft opened on 7 Nov', undefined, true],
  ] as const)("an honest craft (%s): its seed the server's, its steps the server's, its item made from the server's record once the run is proven", async (_, at, dealtBefore) => {
    const p = await player(100, 2, 3, { at });
    const opened = await p.act([open]);
    expect(opened.refused).toBeUndefined();
    const record = (await p.load()).save.crafts[CLS];
    expect(!!craftOf(CLS, record)?.before).toBe(dealtBefore);
    // The craft's seed is the action's own draw from the server's seed: the page never chose it.
    expect(record.seed).toBeGreaterThanOrEqual(0);
    expect(record.at).toBe(opened.applied[0].stamp);
    // A reroll and a raise spend the essences, the steps the server's to keep.
    expect((await p.act([step({ kind: 'reroll' })])).refused).toBeUndefined();
    expect((await p.act([step({ kind: 'pick', card: 1 })])).refused).toBeUndefined();
    // A line's card below unique, raised a tier: 1, 2 or 3 Festering Essences by its tier.
    const offer = (craftOf(CLS, (await p.load()).save.crafts[CLS]) as unknown as { offer: { tier: number }[] }).offer;
    const raisable = offer.findIndex((c) => c.tier < 3);
    const cost = raisable >= 0 ? raiseCost(offer[raisable].tier) : 0;
    // Three unique cards dealt (rare: 5% each at 0% Magic Find) leave none to raise.
    if (raisable >= 0) expect((await p.act([step({ kind: 'raise', card: raisable })])).refused).toBeUndefined();
    // Too few Festering Essences left for the next raise: refused for want of them.
    const next = (craftOf(CLS, (await p.load()).save.crafts[CLS]) as unknown as { offer: { tier: number }[] }).offer;
    const low = next.findIndex((c) => c.tier < 3 && raiseCost(c.tier) > 3 - cost);
    if (low >= 0) expect((await p.act([step({ kind: 'raise', card: low })])).refused?.error).toBe('craft:essence');
    expect((await p.act(picks().slice(1))).refused).toBeUndefined();
    const before = (await p.load()).save;
    expect(before.crafts[CLS].steps).toHaveLength(1 + (raisable >= 0 ? 2 : 1) + CRAFT_PICKS - 1);
    // The reroll's one Charged Essence and the raise's cost spent from her bag.
    const held = (base: string) => ((before.essences ?? []) as Item[]).filter((i) => i.base === base).reduce((n, i) => n + (i.count ?? 1), 0);
    expect(held(HATRED_ESSENCE)).toBe(1);
    expect(held(DESTRUCTION_ESSENCE)).toBe(3 - cost);
    // No run proven: no item. A run that ended before the craft opened, or one not proven, or not won, proves nothing.
    expect((await p.act([claim])).refused?.error).toBe('craft:unproven');
    p.proven('r-before', record.at - 1);
    p.proven('r-refused', record.at + 1, 'won', 'refused');
    p.proven('r-died', record.at + 2, 'death');
    // Its won run refused by its replay, none proven: no item, and Collect says so (HOR-8618's follow-up).
    expect((await p.act([claim])).refused?.error).toBe('craft:refused');
    // Its run proven: the item, made from the server's record alone.
    p.proven('r-won', record.at + 3);
    const claimed = await p.act([claim]);
    expect(claimed.refused).toBeUndefined();
    const after = (await p.load()).save;
    const item = (after.inventoryByClass[CLS] as Item[]).find((i) => i.rarity === 'crafted')!;
    const state = craftOf(CLS, after.crafts[CLS])!;
    const made = craftedItem(state.picks[0].line, CLS, craftRecipe(state), item.id, item.level, !!state.before)!;
    expect(item.stats).toEqual(made.stats);
    expect(item.name).toBe(made.name);
    expect(item.craft).toEqual(made.craft);
    // Legit where the item tables are in; without them nothing can make it again, so it's refused (fails closed).
    if (hasItemStats()) expect(onlineItemFault(item)).toBeNull();
    else expect(onlineItemFault(item)).toMatch(/recipe/);
    // Once.
    expect((await p.act([claim])).refused?.error).toBe('craft:claimed');
  });

  it("a craft opened before 20261205.1 makes that build's item, a helm's All Skills at its old tier (HOR-9196's seed)", async (ctx) => {
    // The seed key the honest craft above failed on, made again as now: a Casque, All Skills at the rare tier, +1 as it
    // was dealt and +2 as now. Without the item tables no unique line is dealt (a cloud session without public/d2).
    const seedKey = [2801732076, 550752857, 3133643970, 884500783, 3467391896, 1216412677, 3279210094, 1567133915];
    const p = await player(100, 2, 3, { seedKey });
    if (!hasItemStats()) ctx.skip();
    // The honest craft's steps: a reroll, the second base, its first line card below unique raised, then the rest.
    await p.act([open]);
    await p.act([step({ kind: 'reroll' })]);
    await p.act([step({ kind: 'pick', card: 1 })]);
    const offer = (craftOf(CLS, (await p.load()).save.crafts[CLS]) as unknown as { offer: { tier: number }[] }).offer;
    expect((await p.act([step({ kind: 'raise', card: offer.findIndex((c) => c.tier < 3) })])).refused).toBeUndefined();
    await p.act(picks().slice(1));
    const record = (await p.load()).save.crafts[CLS];
    p.proven('r-won', record.at + 1);
    expect((await p.act([claim])).refused).toBeUndefined();
    const after = (await p.load()).save;
    const item = (after.inventoryByClass[CLS] as Item[]).find((i) => i.rarity === 'crafted')!;
    const state = craftOf(CLS, after.crafts[CLS])!;
    expect(state.before).toBe(true);
    const skills = (made: Item) => made.stats.find((s: Item) => s.stat === 'item_allskills')?.value;
    const recipe = craftRecipe(state);
    expect(item.base).toBe('Casque');
    expect(skills(item)).toBe(1);
    expect(item.stats).toEqual(craftedItem(state.picks[0].line, CLS, recipe, item.id, item.level, true)!.stats);
    expect(skills(craftedItem(state.picks[0].line, CLS, recipe, item.id, item.level)!)).toBe(2);
    // Legit to the check either way (craft.ts craftMatches).
    expect(onlineItemFault(item)).toBeNull();
  });

  it('a won item waiting for its proof is never wiped by a new craft (HOR-8618); one whose run was lost is (HOR-8624)', async () => {
    const p = await player(100);
    const opened = await p.act([open]);
    await p.act(picks());
    const record = (await p.load()).save.crafts[CLS];
    expect(record.won).toBe(false);
    // Its run ended without The Smith's fall: lost, and a new craft opens over it.
    const lost = await player(100);
    await lost.act([open]);
    await lost.act(picks());
    expect((await lost.act([open])).refused).toBeUndefined();
    // Won: the server's end of the run marks it, and a new craft is refused while its proof is waited for.
    await p.ended(opened.applied[0].stamp - 1000);
    expect((await p.load()).save.crafts[CLS].won).toBe(true);
    expect((await p.act([open])).refused?.error).toBe('craft:waiting');
    expect((await p.load()).save.crafts[CLS].steps).toEqual(record.steps);
    // Proven and collected: the next craft opens.
    p.proven('r-won', record.at + 1);
    if (hasItemStats()) {
      expect((await p.act([claim])).refused).toBeUndefined();
      expect((await p.act([open])).refused).toBeUndefined();
    }
  });

  it("a won item whose run its replay refused waits no more: said, marked, and a new craft opens (HOR-8618's follow-up)", async () => {
    const p = await player(100);
    const opened = await p.act([open]);
    await p.act(picks());
    const record = (await p.load()).save.crafts[CLS];
    await p.ended(opened.applied[0].stamp - 1000);
    // Its run's end not yet the server's: it waits, and no page may mark it refused.
    expect((await p.act([claim])).refused?.error).toBe('craft:unproven');
    expect((await p.act([refusedMark])).refused?.error).toBe('craft:unproven');
    expect((await p.act([open])).refused?.error).toBe('craft:waiting');
    // Refused by its replay before Collect (a false refusal happens, HOR-8421): Collect says so, and the page marks it,
    // which the server takes now; the class may craft again.
    p.proven('r-won', record.at + 1, 'won', 'refused');
    expect((await p.act([claim])).refused?.error).toBe('craft:refused');
    expect((await p.act([refusedMark])).refused).toBeUndefined();
    const marked = (await p.load()).save.crafts[CLS];
    expect(marked.refused).toBe(true);
    expect(marked.steps).toEqual(record.steps);
    // Re-asked and proven before a new craft replaced it: Charsi still hands it over.
    p.proof('r-won', 'proven');
    if (hasItemStats()) expect((await p.act([claim])).refused).toBeUndefined();
    // Or, refused for good, a new craft replaces it.
    const q = await player(100);
    const qOpened = await q.act([open]);
    await q.act(picks());
    await q.ended(qOpened.applied[0].stamp - 1000);
    q.proven('q-won', (await q.load()).save.crafts[CLS].at + 1, 'won', 'refused');
    expect((await q.act([claim])).refused?.error).toBe('craft:refused');
    expect((await q.act([refusedMark])).refused).toBeUndefined();
    expect((await q.act([open])).refused).toBeUndefined();
    expect((await q.load()).save.crafts[CLS]).toMatchObject({ steps: [], won: false });
  });

  it('hands the item over at once while its run is still being checked or not yet asked (HOR-8811)', async () => {
    if (!hasItemStats()) return;
    for (const proof of ['checking', null]) {
      const p = await player(100);
      const opened = await p.act([open]);
      await p.act(picks());
      await p.ended(opened.applied[0].stamp - 1000);
      p.proven('r-won', (await p.load()).save.crafts[CLS].at + 1, 'won', proof as string);
      expect((await p.act([claim])).refused, String(proof)).toBeUndefined();
      expect(((await p.load()).save.inventoryByClass[CLS] as Item[]).some((i) => i.rarity === 'crafted')).toBe(true);
    }
  });

  it("a step the craft refuses changes nothing: a card that isn't dealt, a raise on the base's card, a leave before the base", async () => {
    const p = await player(100);
    await p.act([open]);
    expect((await p.act([step({ kind: 'leave' })])).refused?.error).toBe('craft:no_base');
    expect((await p.act([step({ kind: 'raise', card: 0 })])).refused?.error).toBe('craft:base');
    // The server reads a step strictly: a card past the four dealt (CARD_COUNT) is no action at all.
    const strict = await p.act([step({ kind: 'pick', card: CARD_COUNT })]);
    expect(strict.status !== 200 || !!strict.refused).toBe(true);
    expect((await p.load()).save.crafts[CLS].steps).toEqual([]);
  });

  it('the fourth card dealt can be picked and raised (HOR-8813: the step was read as card 0-2 only)', async () => {
    const p = await player(100);
    await p.act([open]);
    // The base: the fourth of the four bases dealt.
    expect((await p.act([step({ kind: 'pick', card: CARD_COUNT - 1 })])).refused).toBeUndefined();
    expect((await p.load()).save.crafts[CLS].steps).toEqual([{ kind: 'pick', card: CARD_COUNT - 1 }]);
    expect(readCraftStep({ kind: 'raise', card: CARD_COUNT - 1 })).toEqual({ kind: 'raise', card: CARD_COUNT - 1 });
    expect(readCraftStep({ kind: 'pick', card: CARD_COUNT })).toBeNull();
  });

  it('a crafted item with a line its recipe never made is not legit; one a batch brings is refused', async () => {
    const p = await player(100);
    await p.act([open]);
    await p.act(picks());
    const save = (await p.load()).save;
    const state = craftOf(CLS, save.crafts[CLS])!;
    const item = craftedItem(state.picks[0].line, CLS, craftRecipe(state), 'craftbbbbbbbbbbb', 905)!;
    // Its recipe's own item passes where the item tables are in to make it again (without them it can't be checked:
    // refused, the test below).
    if (hasItemStats()) expect(onlineItemFault(item)).toBeNull();
    else expect(onlineItemFault(item)).toMatch(/recipe/);
    // A line raised by hand.
    const forged = { ...item, stats: item.stats.map((s: Item, i: number) => (i === 0 ? { ...s, value: s.value + 5 } : s)) };
    expect(onlineItemFault(forged)).toMatch(/recipe/);
    // A line added that the recipe hasn't.
    const added = { ...item, stats: [...item.stats, { stat: 'item_allskills', value: 3 }] };
    expect(onlineItemFault(added)).toMatch(/recipe/);
    // A recipe edited to say a better tier, its stats left: not what it makes.
    const retiered = { ...item, craft: { ...item.craft, lines: item.craft.lines.map(([k, t]: [string, number], i: number) => [k, i === 0 ? Math.min(3, t + 1) : t]) } };
    if (retiered.craft.lines[0][1] !== item.craft.lines[0][1]) expect(onlineItemFault(retiered)).toMatch(/recipe/);
    // Brought by a run's batch: never, whatever its lines.
    expect(addedItemFault(item)).toBe('crafted');
  });

  it("fails closed: without the item tables a crafted item can't be made again, so it's refused, a forged one too", async () => {
    const p = await player(100);
    await p.act([open]);
    await p.act(picks());
    const state = craftOf(CLS, (await p.load()).save.crafts[CLS])!;
    const item = craftedItem(state.picks[0].line, CLS, craftRecipe(state), 'craftcccccccccccc', 905)!;
    const forged = { ...item, stats: item.stats.map((s: Item, i: number) => (i === 0 ? { ...s, value: s.value + 5 } : s)) };
    useItemStats(null);
    try {
      expect(hasItemStats()).toBe(false);
      expect(onlineItemFault(forged)).toMatch(/craft/);
      expect(onlineItemFault(item)).toMatch(/craft/);
    } finally {
      // The checkout's tables back (public/d2's, or none), as the Worker's entry puts them.
      useItemStats(itemStats());
    }
  });
});

describe("the game's copy at Charsi's Collect (HOR-8759)", () => {
  // A player on the beta, 28 Nov: Collect froze the game, and the item stayed with Charsi. Online the claim's item id
  // draws, so the copy waits for the server ('pending'): Game.ts craftCollect hands its own press as `again`, said once
  // the item is in, and a refusal comes back as the reset's reason, which it says and, for a refused run, marks.
  async function won() {
    const p = await player(100);
    const opened = await p.act([open]);
    await p.act(picks());
    await p.ended(opened.applied[0].stamp - 1000);
    return { p, record: (await p.load()).save.crafts[CLS] };
  }

  it('a run not proven yet: the claim waits, then the server refuses it and the reset says why; the copy keeps no item', async () => {
    const { p } = await won();
    const t = await p.tab();
    let pressed = 0;
    const press = () => {
      pressed++;
      return t.sync.act(claim, {}, press);
    };
    expect(press()).toMatchObject({ ok: false, error: 'pending' });
    await t.sync.flush();
    expect(t.sync.rolling).toBe(false);
    // Refused: its press never runs again; the reset carries the refusal, the copy the server's save.
    expect(pressed).toBe(1);
    expect(t.hooks.reset).toHaveBeenCalledWith('craft:unproven');
    expect(t.save.crafts[CLS].claimed).toBeUndefined();
    expect(((t.save.inventoryByClass[CLS] ?? []) as Item[]).some((i) => i.rarity === 'crafted')).toBe(false);
  });

  it("a refused run's: the reset says craft:refused, and the page's mark is taken", async () => {
    const { p, record } = await won();
    p.proven('r-won', record.at + 1, 'won', 'refused');
    const t = await p.tab();
    t.sync.act(claim, {}, () => undefined);
    await t.sync.flush();
    expect(t.hooks.reset).toHaveBeenCalledWith('craft:refused');
    expect(t.sync.act(refusedMark)).toMatchObject({ ok: true });
    await t.sync.flush();
    expect((await p.load()).save.crafts[CLS].refused).toBe(true);
  });

  it('a proven run: its press runs again once the seed is in and gets the item, said there', async () => {
    const { p, record } = await won();
    // The item is made where the item tables are in (the Worker's entry puts the checkout's, public/d2's, or none).
    if (!hasItemStats()) return;
    p.proven('r-won', record.at + 1);
    const t = await p.tab();
    const results: SyncResult[] = [];
    const press = () => void results.push(t.sync.act(claim, {}, press));
    press();
    await t.sync.flush();
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ ok: false, error: 'pending' });
    const got = results[1];
    expect(got.ok && got.done.item?.rarity).toBe('crafted');
    expect(t.hooks.reset).not.toHaveBeenCalled();
    expect(t.save.crafts[CLS].claimed).toBe(got.ok && got.done.item?.id);
  });
});

describe('a craft run under way across an online update that raises the minimum build (HOR-9153)', () => {
  // 5 Dec: three players' crafts were lost across the release's hold (11:57) and the hotfix's (13:25). Each update
  // raised MIN_BUILD; the run under way played on, its batches and end let through on its own build (the owner's
  // decision 10), but its picks at Charsi's cards are save actions, which the Worker refused as an old build's (426),
  // and the page kept sending them, turned away each time. The server's craft never had its picks, so the item was
  // never made, and the essences paid into it before the hold were gone.
  const OLD = '20261107.1';
  const NEW = '20261108.1';

  async function underWay() {
    const p = await player(100, 2, 0);
    expect((await p.act([open])).refused).toBeUndefined();
    // A reroll paid before the update: its Charged Essence spent on the server.
    expect((await p.act([step({ kind: 'reroll' })])).refused).toBeUndefined();
    const t = await p.tab(OLD);
    const ticket = await OnlineRun.ticket(t.client, t.sync, { cls: CLS, kind: 'craft', difficulty: 'hell', tier: 100, data: 'abc123' });
    expect(ticket.refused).toBeUndefined();
    // The update's hold: the new server starts with the minimum raised past the run's build.
    p.server.env.MIN_BUILD = NEW;
    const call = async (method: string, path: string, build: string, body?: unknown) => {
      const answer = await p.server.call(method, path, { headers: { ...p.auth, 'x-d2s-build': build }, ...(body !== undefined && { body }) });
      return { status: answer.status, body: (await answer.json()) as Answer & Record<string, any> };
    };
    const saved = async () => (await call('GET', '/v1/save/softcore', NEW)).body as unknown as { version: number; save: Save };
    const act = async (build: string, actions: Body[], run?: string) => call('POST', '/v1/save/softcore/actions', build, { base: (await saved()).version, actions, ...(run && { run }) });
    return { p, ticket, call, saved, act };
  }

  it("the run's picks go through on its own build, so the craft it plays is the server's whole", async () => {
    const { ticket, saved, act } = await underWay();
    const sent = await act(OLD, [step({ kind: 'reroll' }), ...picks()], ticket.run as string);
    expect(sent.status).toBe(200);
    expect(sent.body.refused).toBeUndefined();
    const { save } = await saved();
    expect(save.crafts[CLS].steps).toHaveLength(2 + CRAFT_PICKS);
    expect(((save.essences ?? []) as Item[]).some((i) => i.base === HATRED_ESSENCE)).toBe(false);
  });

  it("nothing else of the old build's goes: an action from outside the run, another old build's, or the run's once it's over", async () => {
    const { ticket, call, act } = await underWay();
    const run = ticket.run as string;
    expect(await act(OLD, [step({ kind: 'pick', card: 0 })])).toMatchObject({ status: 426, body: { error: 'build_old' } });
    expect(await act('20261107.2', [step({ kind: 'pick', card: 0 })], run)).toMatchObject({ status: 426, body: { error: 'build_old' } });
    expect(await act(OLD, [step({ kind: 'pick', card: 0 })], 'rAAAAAAAAAAAAAAAA')).toMatchObject({ status: 426, body: { error: 'build_old' } });
    expect((await call('POST', '/v1/run/softcore/end', OLD, { run })).status).toBe(200);
    expect(await act(OLD, [step({ kind: 'pick', card: 0 })], run)).toMatchObject({ status: 426, body: { error: 'build_old' } });
  });

  it('its item is made once the page is on the new build, as any craft won', async () => {
    const { p, ticket, call, saved, act } = await underWay();
    expect((await act(OLD, picks(), ticket.run as string)).status).toBe(200);
    expect((await call('POST', '/v1/run/softcore/end', OLD, { run: ticket.run })).status).toBe(200);
    // Where the item tables are in (the Worker's entry puts the checkout's, public/d2's, or none).
    if (!hasItemStats()) return;
    const record = (await saved()).save.crafts[CLS];
    p.proven('r-won', record.at + 1);
    const claimed = await act(NEW, [claim]);
    expect(claimed.body.refused).toBeUndefined();
    expect(((await saved()).save.inventoryByClass[CLS] as Item[]).some((i) => i.rarity === 'crafted')).toBe(true);
  });
});

describe('Charsi hands the item over at once, and a refusal takes it back (HOR-8811)', () => {
  // The owner, 30 Nov: "items need to be ready asap. can we just hand the item and validate it later? if runs comes
  // "dirty" we can reject item later". Collect gives it while the run is still checked (account.ts craftProven); the
  // replay's refusal takes it back off the save wherever it lies, once no run is open (replays.ts applyCraftTakes).
  // The replay service is stood in for, as in refusedItems.test.ts; the game's own run client plays against fakes.ts.
  const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  /** What the stood-in replay service answers a job with: proven, unless a test refuses it. */
  let service: (job: ReplayJob) => Partial<ReplayVerdict> = () => ({});
  const REFUSED = { parted: { act: 1, tick: 100, why: "the world's checksum differs from batch 1's" }, agreed: [] } as unknown as Partial<ReplayVerdict>;

  /** With take-backs on (the `craft-takes` dial, paused by default since HOR-9100) unless `dials` says otherwise. */
  async function crafter(dials: Record<string, string> = { REPLAY_CRAFT_TAKES: '1' }) {
    service = () => ({});
    const runs = fakeBucket({ 'builds/dev.sim.gz': 'sim' });
    const queue = fakeQueue();
    // The beta's dials: a refusal held for a moderator, nothing done to the account; the refused-items dial off (its
    // default): the take-back doesn't wait on it.
    const s = testServer({ RUNS: runs, TABLES: fakeTables(['abc123']), REPLAYS: queue as unknown as Queue<unknown>, REPLAY_PLACE: 'url', REPLAY_URL: 'https://replay.test', REPLAY_SAMPLE: 'all', ADMIN_KEY, ALERT_REFUSED_RUNS: '1', ...dials });
    const before = globalThis.fetch;
    const builds = new Set(['dev']);
    vi.stubGlobal('fetch', async (url: unknown, init: RequestInit = {}) => {
      const u = String(url);
      if (!u.startsWith('https://replay.test')) return before(url as string, init);
      const path = new URL(u).pathname;
      if (path === '/health') return Response.json({ packs: ['abc123'], builds: [...builds] });
      if (init.method === 'PUT' && path.startsWith('/builds/')) {
        builds.add(path.slice('/builds/'.length));
        return Response.json({ ok: true });
      }
      if (path === '/replay') {
        const job = JSON.parse(String(init.body)) as ReplayJob;
        return Response.json({ v: 1, id: job.id, parted: null, agreed: job.acts.map((a) => a.n), died: null, items: {}, gold: 1e9, xp: 1e9, ticks: 0, seconds: 1, bootSeconds: 1, maxRssMB: 600, ...service(job) });
      }
      return new Response('no', { status: 404 });
    });
    const deliver = async () => {
      for (let i = 0; i < 20; i++) {
        if (!queue.sent.length) await pullReplays(s.env, s.now, true);
        if (!queue.sent.length) break;
        const { batch } = queue.take();
        await consume(batch as unknown as MessageBatch<never>, s.env, () => s.now);
      }
    };
    const { body } = await signIn(s, 'crafter@example.com', { session: 'bearer' });
    const auth = { authorization: `Bearer ${body.session.token!}`, 'x-d2s-build': 'dev' };
    const load = async () => (await (await s.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Save };
    const object = [...s.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
    const fresh = (await load()).save;
    fresh.terror = { [CLS]: { open: 101, best: 100, cleared: 100, offers: [], waves: true } };
    fresh.unlocked = { ...fresh.unlocked, [CLS]: 'hell' };
    object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(fresh));
    const client = new OnlineClient({
      async call(method: string, path: string, b?: unknown) {
        const answer = await s.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
        return { status: answer.status, body: (await answer.json()) as Record<string, any> };
      },
    });
    const loaded = await client.load('softcore');
    const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
    const act = async (actions: Body[]) => {
      const { version } = await load();
      return (await (await s.call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base: version, actions } })).json()) as Answer;
    };
    const rows = (sql: string, ...args: unknown[]) => object.storage.db.prepare(sql).all(...(args as never[])) as Record<string, any>[];
    /** The save as the object holds it, changed by `change` (what no call here does: an item worn, a mercenary's). */
    const dress = async (change: (save: Save) => void) => {
      const { save } = await load();
      change(save);
      object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(save));
    };
    const lines = (action: string) => s.db.prepare('SELECT run, reason FROM moderation WHERE action = ? ORDER BY id').all(action) as { run: string; reason: string }[];
    const admin = async (path: string, b: Record<string, unknown>) =>
      (await (await s.call('POST', `/v1/admin${path}`, { headers: { authorization: `Bearer ${ADMIN_KEY}` }, body: { actor: 'test', reason: 'looked at', ...b } })).json()) as Record<string, any>;
    const accountId = body.account.id as string;
    /** A run of hers, open: its ticket, played a little and its batch sent. */
    const start = async () => {
      const ticket = await OnlineRun.ticket(client, sync, { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123' });
      const run = new OnlineRun(ticket, client, sync, { ended: vi.fn(), trouble: vi.fn() }, () => s.now);
      run.sum = () => 0x1234;
      run.stop(null);
      run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
      for (let i = 0; i < 30 * 31; i++) run.turn({ move: { x: 0, y: 0 } });
      s.advance(31_000);
      await run.send();
      return { id: ticket.run as string, run };
    };
    /**
     * Her craft's run, won (The Smith fallen) and ended, its replay not played yet; the craft opened in it, its picks
     * taken (the object's own craft run, as replayCost.test.ts makes one: a craft's start needs its whole camp).
     */
    const craftRun = async () => {
      const { id, run } = await start();
      object.storage.db.prepare("UPDATE runs SET kind = 'craft' WHERE id = ?").run(id);
      await run.finish('won');
      const started = rows('SELECT started FROM runs WHERE id = ?', id)[0].started as number;
      expect((await act([open])).refused).toBeUndefined();
      expect((await act(picks())).refused).toBeUndefined();
      // Opened as the run started, won as it ended (serverRules.ts endRun, craftWonBy).
      await dress((save) => Object.assign(save.crafts[CLS], { at: started + 1, won: true }));
      return id;
    };
    const held = async (id: string) => itemsWith((await load()).save, id);
    const exec = (sql: string, ...args: unknown[]) => object.storage.db.prepare(sql).run(...(args as never[]));
    return { server: s, deliver, load, act, rows, exec, dress, lines, admin, accountId, start, craftRun, held, setService: (f: typeof service) => (service = f) };
  }

  /** Where item `id` lies in `save`: each place, as a path. */
  function itemsWith(save: Save, id: string): string[] {
    const at: string[] = [];
    const walk = (v: unknown, path: string) => {
      if (!v || typeof v !== 'object') return;
      if (Array.isArray(v)) return v.forEach((x) => walk(x, path));
      if ((v as Item).id === id && typeof (v as Item).base === 'string') at.push(path);
      else for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
    };
    walk(save, '');
    return at;
  }

  it('hands it over while its run is still being checked', async () => {
    if (!hasItemStats()) return;
    const p = await crafter();
    const run = await p.craftRun();
    expect([null, 'checking']).toContain(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof);
    const claimed = await p.act([claim]);
    expect(claimed.refused).toBeUndefined();
    const id = (await p.load()).save.crafts[CLS].claimed as string;
    expect(await p.held(id)).toEqual([`inventoryByClass.${CLS}`]);
    // Proven later: never touched.
    await p.deliver();
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof).toBe('proven');
    expect(await p.held(id)).toEqual([`inventoryByClass.${CLS}`]);
    expect(p.rows('SELECT * FROM craft_takes')).toEqual([]);
    expect(p.lines('faulted')).toEqual([]);
  });

  it.each([
    ['her inventory', null, `inventoryByClass.${CLS}`],
    ['the stash', (save: Save, item: Item) => (save.stashTabs.shared2 = [{ ...item, at: { x: 0, y: 0 } }]), 'stashTabs.shared2'],
    ['her worn gear', (save: Save, item: Item) => (save.equippedByClass = { ...save.equippedByClass, [CLS]: { ...save.equippedByClass?.[CLS], head: { ...item, at: undefined } } }), `equippedByClass.${CLS}.head`],
  ] as const)('takes it back from %s once its replay refuses the run, logged for a moderator; the class may craft again', async (_name, move, where) => {
    if (!hasItemStats()) return;
    const p = await crafter();
    const run = await p.craftRun();
    expect((await p.act([claim])).refused).toBeUndefined();
    const id = (await p.load()).save.crafts[CLS].claimed as string;
    if (move)
      await p.dress((save) => {
        const item = (save.inventoryByClass[CLS] as Item[]).find((i) => i.id === id)!;
        save.inventoryByClass[CLS] = (save.inventoryByClass[CLS] as Item[]).filter((i) => i.id !== id);
        move(save, item);
      });
    expect(await p.held(id)).toEqual([where]);
    const before = (await p.load()).version;
    p.setService(() => REFUSED);
    await p.deliver();
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof).toBe('refused');
    const after = await p.load();
    expect(itemsWith(after.save, id)).toEqual([]);
    expect(after.version).toBe(before + 1);
    expect(p.rows('SELECT run, cls, item, state FROM craft_takes')).toEqual([{ run, cls: CLS, item: id, state: 'taken' }]);
    expect(p.lines('faulted')).toEqual([{ run, reason: expect.stringMatching(new RegExp(`^the crafted item ${id} taken back off the save \\(${where.replace(/\./g, '\\.')}\\)`)) }]);
    // The account untouched: held for a moderator, never hidden here.
    expect(p.server.db.prepare('SELECT state FROM accounts').get()).toEqual({ state: 'active' });
    // Tools of the Trade opens again.
    expect((await p.act([open])).refused).toBeUndefined();
  });

  it('touches nothing while a run is open, then takes it once that run ends', async () => {
    if (!hasItemStats()) return;
    const p = await crafter();
    await p.craftRun();
    expect((await p.act([claim])).refused).toBeUndefined();
    const id = (await p.load()).save.crafts[CLS].claimed as string;
    const { run } = await p.start();
    p.setService(() => REFUSED);
    await p.deliver();
    expect(p.rows('SELECT state FROM craft_takes')).toEqual([{ state: 'due' }]);
    expect(await p.held(id)).toEqual([`inventoryByClass.${CLS}`]);
    expect(p.lines('faulted')).toEqual([]);
    for (let i = 0; i < 30 * 5; i++) run.turn({ move: { x: 0, y: 0 } });
    p.server.advance(5_000);
    await run.send();
    expect(run.over).toBeNull();
    await run.finish('quit');
    expect(await p.held(id)).toEqual([]);
    expect(p.rows('SELECT state FROM craft_takes')).toEqual([{ state: 'taken' }]);
  });

  it('a refusal before Collect: Charsi says craft:refused, as before, and nothing is taken', async () => {
    const p = await crafter();
    const run = await p.craftRun();
    p.setService(() => REFUSED);
    await p.deliver();
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof).toBe('refused');
    expect((await p.act([claim])).refused?.error).toBe('craft:refused');
    expect(p.rows('SELECT * FROM craft_takes')).toEqual([]);
  });

  it('gives it back once the run is cleared (the account shown again)', async () => {
    if (!hasItemStats()) return;
    const p = await crafter();
    await p.craftRun();
    expect((await p.act([claim])).refused).toBeUndefined();
    const id = (await p.load()).save.crafts[CLS].claimed as string;
    p.setService(() => REFUSED);
    await p.deliver();
    expect(await p.held(id)).toEqual([]);
    await p.admin('/account/unhide', { account: p.accountId });
    expect(await p.held(id)).toEqual([`inventoryByClass.${CLS}`]);
    expect(p.rows('SELECT state FROM craft_takes')).toEqual([{ state: 'back' }]);
    expect(p.lines('unfaulted').map((l) => l.reason)).toContainEqual(expect.stringMatching(new RegExp(`the crafted item ${id} given back`)));
  });

  // HOR-9278: a player's items taken off Charsi's Buy Back (sold, the gold paid) came back into his stash and sold again for
  // 2010 each. One taken off Buy Back goes back on Buy Back.
  it.each([
    ['a row that kept where it was taken from', false],
    ['a row made before that was kept (the logged place says)', true],
  ] as const)("an item taken off Charsi's Buy Back goes back on Buy Back, never into the stash: %s (HOR-9278)", async (_name, legacy) => {
    if (!hasItemStats()) return;
    const p = await crafter();
    await p.craftRun();
    expect((await p.act([claim])).refused).toBeUndefined();
    const id = (await p.load()).save.crafts[CLS].claimed as string;
    // Sold to Charsi: off the grid onto her Buy Back page, the gold already paid.
    await p.dress((save) => {
      const inv = save.inventoryByClass[CLS] as Item[];
      const item = inv.find((i) => i.id === id)!;
      save.inventoryByClass[CLS] = inv.filter((i) => i.id !== id);
      delete item.at;
      save.sold = [{ item, cls: CLS }];
    });
    expect(await p.held(id)).toEqual(['sold.item']);
    p.setService(() => REFUSED);
    await p.deliver();
    expect(await p.held(id)).toEqual([]);
    expect(p.rows('SELECT state FROM craft_takes')).toEqual([{ state: 'taken' }]);
    expect(p.lines('faulted')[0].reason).toMatch(new RegExp(`^the crafted item ${id} taken back off the save \\(Charsi's Buy Back\\)`));
    // A row from before the shelf was kept: the column is empty, only the log line says where it was.
    if (legacy) p.exec('UPDATE craft_takes SET shelf = NULL');
    const gold = (await p.load()).save.gold;
    await p.admin('/account/unhide', { account: p.accountId });
    const after = (await p.load()).save;
    expect(await p.held(id)).toEqual(['sold.item']);
    expect(after.sold?.map((x: { item: Item }) => x.item.id)).toEqual([id]);
    expect(after.gold).toBe(gold);
    expect(p.rows('SELECT state FROM craft_takes')).toEqual([{ state: 'back' }]);
    expect(p.lines('unfaulted').map((l) => l.reason)).toContainEqual(expect.stringMatching(new RegExp(`the crafted item ${id} given back`)));
  });

  // HOR-9100, the owner's 4 Dec: "give [the player] the items back and pause take-back", while HOR-9034's refusals are our
  // replay's. The `craft-takes` dial, paused by default.
  it('paused by default: a refusal after Collect leaves the item where it is, logged for a moderator', async () => {
    if (!hasItemStats()) return;
    const p = await crafter({});
    const run = await p.craftRun();
    expect((await p.act([claim])).refused).toBeUndefined();
    const id = (await p.load()).save.crafts[CLS].claimed as string;
    const before = (await p.load()).version;
    p.setService(() => REFUSED);
    await p.deliver();
    expect(p.rows('SELECT proof FROM runs WHERE id = ?', run)[0].proof).toBe('refused');
    expect(await p.held(id)).toEqual([`inventoryByClass.${CLS}`]);
    expect((await p.load()).version).toBe(before);
    expect(p.rows('SELECT * FROM craft_takes')).toEqual([]);
    expect(p.lines('faulted')).toEqual([]);
    expect(p.lines('unfaulted')).toEqual([{ run, reason: `the crafted item ${id} not taken back though its run was refused: take-backs are paused (the craft-takes dial)` }]);
    // The refusal itself stands: held for a moderator as before, the account untouched.
    expect(p.server.db.prepare('SELECT state FROM accounts').get()).toEqual({ state: 'active' });
  });

  it('paused while one waits for a run to end: it is let go, and the item stays when that run ends', async () => {
    if (!hasItemStats()) return;
    const p = await crafter();
    const craft = await p.craftRun();
    expect((await p.act([claim])).refused).toBeUndefined();
    const id = (await p.load()).save.crafts[CLS].claimed as string;
    const { run } = await p.start();
    p.setService(() => REFUSED);
    await p.deliver();
    expect(p.rows('SELECT state FROM craft_takes')).toEqual([{ state: 'due' }]);
    expect((await p.admin('/replays', { dial: 'craft-takes', value: 0 })).error).toBeUndefined();
    for (let i = 0; i < 30 * 5; i++) run.turn({ move: { x: 0, y: 0 } });
    p.server.advance(5_000);
    await run.send();
    await run.finish('quit');
    expect(await p.held(id)).toEqual([`inventoryByClass.${CLS}`]);
    expect(p.rows('SELECT * FROM craft_takes')).toEqual([]);
    expect(p.lines('faulted')).toEqual([]);
    expect(p.lines('unfaulted')).toContainEqual({ run: craft, reason: `the crafted item ${id} no longer to take back: take-backs are paused (the craft-takes dial)` });
    // On again: the next refusal takes as before.
    expect((await p.admin('/replays', { dial: 'craft-takes', value: 1 })).error).toBeUndefined();
  });

  it('paused after one was taken: it stays taken till its faults are lifted, then comes back', async () => {
    if (!hasItemStats()) return;
    const p = await crafter();
    await p.craftRun();
    expect((await p.act([claim])).refused).toBeUndefined();
    const id = (await p.load()).save.crafts[CLS].claimed as string;
    p.setService(() => REFUSED);
    await p.deliver();
    expect(await p.held(id)).toEqual([]);
    await p.admin('/replays', { dial: 'craft-takes', value: 0 });
    await p.deliver();
    expect(await p.held(id)).toEqual([]);
    expect(p.rows('SELECT state FROM craft_takes')).toEqual([{ state: 'taken' }]);
    await p.admin('/account/unhide', { account: p.accountId });
    expect(await p.held(id)).toEqual([`inventoryByClass.${CLS}`]);
    expect(p.rows('SELECT state FROM craft_takes')).toEqual([{ state: 'back' }]);
  });
});

// HOR-8931: a trade run drops no gold (craftRun.ts craftLoot); its gold is all sales, a Barbarian's Find Item gear sold
// as The Smith falls (pickups.ts takeEndGear) at the hero's own Sell Price ranks. Its batches were held to Terror 100's
// flood rate, though only a hero past Terror 100 plays it: an honest deep Terror Barbarian was
// refused for his sales, and the replay made that gold exactly.
// A trade run's gold is now held to the rate of the account's deepest tier (HOR-9725; the hero's own first), as it could be banked there.
describe("a trade run's gold, by the hero's own depth (HOR-8931)", () => {
  const STILL = { move: { x: 0, y: 0 } };
  const TICKS = 30;

  /** A trade run of a hero who cleared Terror `best`, `gold` sold after `seconds` of play: how it ended, if it did. */
  async function trade(best: number, gold: number, seconds = 105) {
    const p = await player(best);
    expect((await p.act([open])).refused).toBeUndefined();
    const t = await p.tab();
    const ticket = await OnlineRun.ticket(t.client, t.sync, { cls: CLS, kind: 'craft', difficulty: 'hell', tier: 100, data: 'abc123' });
    expect(ticket.refused).toBeUndefined();
    const ended: Record<string, unknown>[] = [];
    const run = new OnlineRun(ticket, t.client, t.sync, { ended: (e: Record<string, unknown>) => ended.push(e), trouble: vi.fn() }, () => p.server.now);
    run.sum = () => 0x1234;
    for (let i = 0; i < seconds * TICKS; i++) run.turn(STILL);
    p.server.advance(seconds * 1000);
    t.save.gold += gold;
    await run.send();
    return ended;
  }

  it("passes honest sale gold for a Terror 850 hero", async () => {
    expect(await trade(850, 3_370_000)).toEqual([]);
  });

  // Six times the 99th percentile since HOR-9217 (Terror 100's 165M an hour, 4.86M in 1.75 minutes): her gold fits it
  // now; twice it still doesn't, where her Terror 850 rate does.
  it('still refuses twice it for a hero who has cleared Terror 100 alone, at that rate', async () => {
    expect(await trade(850, 2 * 3_370_000)).toEqual([]);
    expect(await trade(100, 2 * 3_370_000)).toEqual([{ reason: 'refused', ranked: false }]);
  });

  // Ten times the 99th percentile at her depth (about 99.7M in 1.75 minutes; the bound is six times it since HOR-9217).
  it("still refuses a save edit's gold at the deep hero's rate", async () => {
    expect(await trade(850, 100_000_000)).toEqual([{ reason: 'refused', ranked: false }]);
  });
});
