// The Siege online (HOR-8155): the server starts one only where the hero has it open, ends one whose game time falls
// behind real time (slow motion, as running ahead), holds what its batches write of the class's record to what its
// clock can have reached, keeps the keys its holders drop, and bounds its gains by the tier its clock stands at. The
// game's own run client (src/game/online/run.ts) against the Worker's handler on fakes.ts, as runs.test.ts plays it.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Answer {
  status: number | null;
  body: Record<string, any>;
}
interface Run {
  over: unknown;
  sum: () => number;
  turn(intent: unknown, commands?: unknown[]): void;
  stop(kind: 'pause' | 'load' | 'pick' | null): void;
  send(extra?: Record<string, unknown>): Promise<void>;
  finish(end: string): Promise<void>;
}
interface Sync {
  save: Save;
}

const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts', check: '../../src/game/online/siegeCheck.ts', items: '../../src/game/items.ts', itemCheck: '../../src/game/online/itemCheck.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: { call(method: string, path: string, body?: unknown): Promise<Answer> }) => { load(mode: string): Promise<Answer> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: {
    new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run;
    ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>>;
  };
};
const { essencesMost } = (await import(paths.itemCheck)) as { essencesMost(tier: number | null, acts: number, minutes: number, kind?: string, siegeTier?: number | null): Record<string, number> };
const { siegeFault, siegeMostTier, siegeRunOf } = (await import(paths.check)) as {
  siegeFault(before: unknown, after: unknown, cls: string, run: unknown, seconds: number, acts: number): string | null;
  siegeMostTier(run: unknown, seconds: number, acts: number): number;
  siegeRunOf(start: unknown, cls: string, kind: string, tier: number | null): { infernal: boolean; played: number; jumps: number; level?: number } | null;
};

const { TERROR_ESSENCE, thiefEssences } = (await import(paths.items)) as { TERROR_ESSENCE: string; thiefEssences(tier: number | null): number };

const CLS = 'sorceress';
const STILL = { move: { x: 0, y: 0 } };
const TICKS_A_SECOND = 30;
const SMOKE = { 'x-d2s-build': 'dev', 'x-d2s-smoke': 'test-smoke-key' };

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});

async function page(server: ReturnType<typeof testServer>, token: string) {
  const client = new OnlineClient({
    async call(method, path, body) {
      const answer = await server.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(body !== undefined && { body }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const { body } = await client.load('softcore');
  return { client, sync: new OnlineSync(client, 'softcore', body.save, body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() }) };
}

/** A player whose hero has beaten Hell's Baal (the smoke key opens her tiers), with a page. */
async function siegePlayer(open = true) {
  const server = testServer();
  const { body } = await signIn(server, 'siege@example.com', { session: 'bearer' });
  const token = body.session.token!;
  if (open) await server.call('POST', '/v1/save/softcore/smoke-terror', { headers: { authorization: `Bearer ${token}`, ...SMOKE }, body: { cls: CLS, open: 1 } });
  return { server, token, p: await page(server, token) };
}

async function startSiege(server: ReturnType<typeof testServer>, p: Awaited<ReturnType<typeof page>>, tier = 1) {
  const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'siege', difficulty: 'hell', tier, data: 'abc123' });
  if ('refused' in ticket) return { refused: ticket.refused as string, run: null as unknown as Run, ended: [] as { reason: string }[] };
  const ended: { reason: string }[] = [];
  const run = new OnlineRun(ticket, p.client, p.sync, { ended: (e: { reason: string }) => ended.push(e), trouble: vi.fn() }, () => server.now);
  run.sum = () => 0x1234;
  return { refused: null, run, ended };
}

function play(server: ReturnType<typeof testServer>, run: Run, seconds: number, speed = 1) {
  const ticks = Math.round(seconds * TICKS_A_SECOND * speed);
  for (let i = 0; i < ticks; i++) run.turn(STILL);
  server.advance(seconds * 1000);
}

async function serverRun(server: ReturnType<typeof testServer>) {
  const object = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
  return object.storage.db.prepare('SELECT * FROM runs').all()[0] as Record<string, any>;
}

describe('a Siege start', () => {
  it("is refused before Hell's Baal, taken after it from Terror 1, and The Infernal Siege only once opened", async () => {
    const shut = await siegePlayer(false);
    expect((await startSiege(shut.server, shut.p)).refused).toBeTruthy();
    const { server, p } = await siegePlayer();
    expect((await startSiege(server, p, 100)).refused).toBeTruthy();
    expect((await startSiege(server, p, 7)).refused).toBeTruthy();
    expect((await startSiege(server, p, 1)).refused).toBeNull();
  });
});

describe("a Siege run's clock", () => {
  it('ends the run in slow motion, as running ahead does: it ranks by time survived', async () => {
    const { server, p } = await siegePlayer();
    const { run, ended } = await startSiege(server, p);
    run.stop(null);
    for (let i = 0; i < 6 && !run.over; i++) {
      play(server, run, 30, 0.6);
      await run.send();
    }
    expect(ended).toEqual([expect.objectContaining({ reason: 'speed' })]);
    expect((await serverRun(server)).why ?? '').not.toMatch(/ahead/);
  });
});

describe("what a Siege run writes of the class's record", () => {
  it('keeps an honest best and refuses one deeper than its clock reached', async () => {
    const { server, p } = await siegePlayer();
    const { run, ended } = await startSiege(server, p);
    play(server, run, 60);
    // A minute in: Terror 4 at the curve, Terror 1,000 nowhere near it.
    p.sync.save.siege = { [CLS]: { best: { tier: 4, time: 59, kills: 80 } } };
    await run.send();
    expect(ended).toEqual([]);
    play(server, run, 30);
    p.sync.save.siege = { [CLS]: { best: { tier: 1000, time: 89, kills: 90 } } };
    await run.send();
    expect(ended).toEqual([expect.objectContaining({ reason: 'refused' })]);
    expect((await serverRun(server)).why).toMatch(/siege\.sorceress\.best/);
  });

  it("refuses a run writing the record's old Infernal flag: the Pit's Terror 300 opens it now (HOR-8728)", async () => {
    const { server, p } = await siegePlayer();
    const { run, ended } = await startSiege(server, p);
    play(server, run, 60);
    p.sync.save.siege = { [CLS]: { infernal: true } };
    await run.send();
    expect(ended).toEqual([expect.objectContaining({ reason: 'refused' })]);
    expect((await serverRun(server)).why).toMatch(/siege\.sorceress\.infernal/);
  });

  it('keeps the keys its holders drop, as a Terror tier does', async () => {
    const { server, p } = await siegePlayer();
    const { run, ended } = await startSiege(server, p);
    play(server, run, 60);
    p.sync.save.pandemonium = { pk1: ['keyaaaaaaaaaaaaa'] };
    await run.send();
    expect(ended).toEqual([]);
    expect((await serverRun(server)).items).toBe(1);
  });
});

describe("a Siege run's treasure thief (HOR-8313)", () => {
  /** A Burning Essence stack of `count`, as a caught thief lays it (thief.ts payThief). */
  const burning = (id: string, count: number) => ({ id, base: TERROR_ESSENCE, type: 'essence', rarity: 'normal', name: TERROR_ESSENCE, level: 40, mods: [], ...(count > 1 && { count }), at: { x: 2, y: 0 } });

  it('keeps the Burning Essences he pays at the tier its clock reached, and refuses a stack past them', async () => {
    // A minute in, the deepest tier its clock can have reached, one act begun: one thief's essences at that tier.
    const most = thiefEssences(siegeMostTier({ infernal: false, played: 0, jumps: 0 }, 60, 1));
    expect(most).toBeGreaterThanOrEqual(1);
    const honest = await siegePlayer();
    const kept = await startSiege(honest.server, honest.p);
    play(honest.server, kept.run, 60);
    honest.p.sync.save.inventoryByClass = { ...honest.p.sync.save.inventoryByClass, [CLS]: [burning('essthiefsiegeaaa', most)] };
    await kept.run.send();
    expect(kept.ended).toEqual([]);
    expect(JSON.parse((await serverRun(honest.server)).essences).most).toEqual({ [TERROR_ESSENCE]: most });
    // A stack of 20 a minute in: past its act bosses', a farm's King's, its thieves' and its strays' at the tier its clock
    // can have reached (HOR-8852: The Siege's bosses drop a tier's essences), where the clock stands near 4.
    const bound = essencesMost(null, 1, 1, 'siege', siegeMostTier({ infernal: false, played: 0, jumps: 0 }, 60, 1))[TERROR_ESSENCE];
    expect(bound).toBeLessThan(20);
    const forged = await siegePlayer();
    const refused = await startSiege(forged.server, forged.p);
    play(forged.server, refused.run, 60);
    forged.p.sync.save.inventoryByClass = { ...forged.p.sync.save.inventoryByClass, [CLS]: [burning('essforgedsiegeaa', 20)] };
    await refused.run.send();
    expect(refused.ended).toEqual([expect.objectContaining({ reason: 'refused' })]);
    expect((await serverRun(forged.server)).why).toBe(`20 Burning Essence of Terror found in 1.0 minutes, past the ${bound} its bosses and drops give`);
  });
});

describe('the checks themselves', () => {
  const start = { heroes: { [CLS]: { run: { time: 1000, run: { siege: { infernal: false, began: 400, jumps: 120, acts: 3, deepest: 30 } } } } } };

  it("read a CONTINUE's saved run as one of The Siege's, what it played and jumped", () => {
    expect(siegeRunOf(start, CLS, 'continue', null)).toEqual({ infernal: false, played: 600, jumps: 120, level: 0 });
    expect(siegeRunOf({}, CLS, 'continue', null)).toBeNull();
    expect(siegeRunOf({}, CLS, 'siege', 300)).toEqual({ infernal: true, played: 0, jumps: 0, level: 0 });
    expect(siegeRunOf({}, CLS, 'terror', 5)).toBeNull();
  });

  it('bound the tier by the clock, its jumps the most each act could have had', () => {
    const fresh = { infernal: false, played: 0, jumps: 0 };
    // 5:00 on the run's clock, 6:15 of the fit's curve (pace.ts SIEGE_PACE.speed, 1.25).
    expect(siegeMostTier(fresh, 300, 0)).toBe(37);
    // 5:00 and one act's most, 2 minutes (pace.ts SIEGE_PACE.jumps): 7:00 on the clock.
    expect(siegeMostTier(fresh, 300, 1)).toBe(71);
    expect(siegeMostTier({ infernal: true, played: 0, jumps: 0 }, 0, 0)).toBe(300);
  });

  it('let a run of The Siege write only its own record, and no other run any of it', () => {
    const run = { infernal: false, played: 0, jumps: 0 };
    const after = { siege: { [CLS]: { best: { tier: 10, time: 200, kills: 5 } } } };
    expect(siegeFault({}, after, CLS, run, 300, 1)).toBeNull();
    expect(siegeFault({}, after, CLS, null, 300, 1)).toBe('siege.sorceress');
    expect(siegeFault({}, after, CLS, run, 100, 1)).toBe('siege.sorceress.best');
    // A worse run never replaces the best.
    expect(siegeFault({ siege: { [CLS]: { best: { tier: 50, time: 900, kills: 5 } } } }, after, CLS, run, 300, 1)).toBe('siege.sorceress.best');
    // The record's old Infernal flag (HOR-8728): the Pit's Terror 300 opens The Infernal Siege now, so no run writes it.
    const opened = { siege: { [CLS]: { infernal: true } } };
    expect(siegeFault({}, opened, CLS, run, 25 * 60, 5)).toBe('siege.sorceress.infernal');
    expect(siegeFault({}, opened, CLS, { ...run, infernal: true }, 25 * 60, 5)).toBe('siege.sorceress.infernal');
  });
});

// HOR-8622: a CONTINUE's Siege fields come from the saved run the start save holds, which the client's own batches
// wrote. A batch that forges that saved run (its clock's start, its boons, its Reroll, Skip and Banish) is refused, so
// no CONTINUE starts from it: its replay, from the same save, would agree with every forged boon.
describe("a saved run of The Siege a batch writes (HOR-8622)", () => {
  /** A saved run of Act II of The Siege, as runSave.ts keeps one, with the Siege fields `siege`, at world time `time`. */
  const saved = (siege: Record<string, unknown>, time = 20) => ({
    version: 1,
    cls: CLS,
    difficulty: 'hell',
    act: 2,
    time,
    run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, continuedAt: 0, pastBaal: 1, siege },
    hero: { revives: 0 },
    world: { kills: 0, belt: null },
  });
  const boons = (more: Record<string, unknown> = {}) => ({ cls: CLS, level: 1, kills: 12, owed: 0, held: { 'damage:fire': 10 }, picks: [{ key: 'damage:fire', rarity: 'normal', value: 10 }], banished: [], rerolls: 2, skips: 2, banishes: 2, ...more });
  const honest = (more: Record<string, unknown> = {}) => ({ infernal: false, began: 0, jumps: 0, acts: 1, deepest: 2, boons: boons(), ...more });

  async function writes(siege: Record<string, unknown>, time = 20) {
    const { server, token, p } = await siegePlayer();
    const { run, ended } = await startSiege(server, p);
    run.stop(null);
    play(server, run, 30);
    p.sync.save.heroes ??= {};
    p.sync.save.heroes[CLS] = { ...p.sync.save.heroes[CLS], run: saved(siege, time) };
    await run.send();
    return { server, token, p, run, ended };
  }

  it('keeps an honest one', async () => {
    const { ended } = await writes(honest());
    expect(ended).toEqual([]);
  });

  const forged: [string, Record<string, unknown>, number?][] = [
    ['its clock started long before the run did', honest({ began: -100_000 })],
    ['its boons held past their picks', honest({ boons: boons({ held: { 'damage:fire': 100_000 } }) })],
    ['a pick past its colour', honest({ boons: boons({ held: { 'damage:fire': 1000 }, picks: [{ key: 'damage:fire', rarity: 'normal', value: 1000 }] }) })],
    ['more picks than run levels', honest({ boons: boons({ level: 0 }) })],
    ['run levels its kills never made', honest({ boons: boons({ level: 400, held: { 'damage:fire': 4000 }, picks: Array.from({ length: 400 }, () => ({ key: 'damage:fire', rarity: 'normal', value: 10 })) }) })],
    ['Rerolls past what Charsi gives', honest({ boons: boons({ rerolls: 1_000_000 }) })],
    ["a boon of the hero's own class", honest({ boons: boons({ held: { 'skill:fireBall': 1 }, picks: [{ key: 'skill:fireBall', rarity: 'normal', value: 1 }] }) })],
    ['The Infernal Siege on a ticket of The Siege', honest({ infernal: true, deepest: 300 })],
    ['a tier deeper than its clock', honest({ deepest: 500 })],
  ];
  for (const [what, siege, time] of forged) {
    it(`refuses one with ${what}`, async () => {
      const { server, ended } = await writes(siege, time);
      expect(ended).toEqual([expect.objectContaining({ reason: 'refused' })]);
      expect((await serverRun(server)).why).toMatch(/heroes\.sorceress\.run\.siege/);
    });
  }

  it("and a CONTINUE from an honest one plays at the clock its batches were held to", async () => {
    const { server, p, run, ended } = await writes(honest({ began: -5 }), 20);
    expect(ended).toEqual([]);
    await run.finish('quit');
    const ticket = await OnlineRun.ticket(p.client, p.sync, { cls: CLS, kind: 'continue', difficulty: 'hell', tier: null, data: 'abc123' });
    expect(ticket.refused).toBeUndefined();
    const next = new OnlineRun(ticket, p.client, p.sync, { ended: vi.fn(), trouble: vi.fn() }, () => server.now);
    next.sum = () => 0x1234;
    next.stop(null);
    play(server, next, 30);
    // 25 s played before it, 30 since: Terror 4 at the most, never Terror 500.
    expect(siegeRunOf(p.sync.save, CLS, 'continue', null)).toMatchObject({ played: 25 });
    p.sync.save.siege = { [CLS]: { best: { tier: 500, time: 55, kills: 90 } } };
    await next.send();
    expect((await serverRun(server)).why ?? '').toBe('');
    const rows = [...server.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1].storage.db.prepare('SELECT why FROM runs ORDER BY started').all() as { why: string | null }[];
    expect(rows.at(-1)?.why).toMatch(/siege\.sorceress\.best/);
  });
});
