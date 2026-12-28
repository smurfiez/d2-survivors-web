// HOR-9217: the server's gold bound (runs.ts, runLimits.ts gainsMost) refused honest Barbarians' runs outside Tools of
// the Trade, each replay-proven: a Replay T100, a Terror T67, Nightmare runs on a Terror 1200 hero and a Replay T10. Two faults: every kind but Tools of the Trade
// was held to its ticket's band, whoever played it (goldTier), and four times real players' 99th percentile, every class
// together, was under a Barbarian's quick clears with Find Item (GOLD_OVER_P99, six now). Each run here is its ticket,
// its hero's depth, its minutes and the gold it was refused for, sent in one batch as a run's gold comes at its end.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GOLD_OVER_P99, goldP99AnHour, tierCountShare } from '../src/runLimits.ts';
import { ensureBoardTables } from '../src/boardRows.ts';
import { ensureChainTables } from '../src/chain.ts';
import { ensureReplayTables, Replays } from '../src/replays.ts';
import { ensureRunTables } from '../src/runs.ts';
import { ensureSiegeTables } from '../src/siegeRows.ts';
import { FakeStorage } from './bindings.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
interface Sync {
  save: Save;
}
interface Run {
  sum: () => number;
  turn(intent: unknown): void;
  stop(kind: 'pause' | 'load' | null): void;
  actHeader(header: unknown): void;
  send(): Promise<void>;
}

const paths = { sync: '../../src/game/online/sync.ts', api: '../../src/game/online/api.ts', run: '../../src/game/online/run.ts' };
const { OnlineSync } = (await import(paths.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(paths.api)) as { OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: { version: number; save: Save } }> } };
const { OnlineRun } = (await import(paths.run)) as {
  OnlineRun: { new (ticket: unknown, client: unknown, sync: Sync, hooks: unknown, clock?: () => number): Run; ticket(client: unknown, sync: Sync, ask: Record<string, unknown>): Promise<Record<string, any>> };
};

const CLS = 'barbarian';
const STILL = { move: { x: 0, y: 0 } };

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** A class's ladder with Terror `best` cleared. */
const ladder = (best: number) => ({ open: best + 1, best, cleared: best, offers: [], waves: true });

/**
 * A run of a Barbarian who has cleared Terror `best`, on ticket `ask`, `gold` banked after `seconds` of play: how it
 * ended, if it did. `rest` lays the account's other heroes in the save the server holds.
 */
async function runOf(best: number, ask: { kind: string; difficulty: string; tier: number | null }, seconds: number, gold: number, rest: (save: Save) => void = () => undefined) {
  const s = testServer();
  const { body } = await signIn(s, 'gold@example.com', { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token!}` };
  const object = [...s.accounts.objects.entries()].find(([name]) => name.endsWith(':softcore'))![1];
  const fresh = ((await (await s.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { save: Save }).save;
  fresh.unlocked = { ...fresh.unlocked, [CLS]: 'hell' };
  fresh.terror = { [CLS]: ladder(best) };
  rest(fresh);
  object.storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(fresh));
  const client = new OnlineClient({
    async call(method: string, path: string, b?: unknown) {
      const answer = await s.call(method, path, { headers: auth, ...(b !== undefined && { body: b }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  });
  const loaded = await client.load('softcore');
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() });
  const ticket = await OnlineRun.ticket(client, sync, { cls: CLS, data: 'abc123', ...ask });
  expect(ticket.refused, 'the run starts').toBeUndefined();
  const ended: Record<string, unknown>[] = [];
  const run = new OnlineRun(ticket, client, sync, { ended: (e: Record<string, unknown>) => ended.push(e), trouble: vi.fn() }, () => s.now);
  run.sum = () => 0x1234;
  run.stop(null);
  run.actHeader({ act: 0, view: { halfW: 533, halfH: 300 }, field: 'whole', lockstep: true, start: { kind: 'run' } });
  // A batch every four minutes at most, inside the server's silence, the gold in the last.
  for (let left = seconds; left > 0; left -= 240) {
    const part = Math.min(240, left);
    for (let i = 0; i < Math.round(part * 30); i++) run.turn(STILL);
    s.advance(part * 1000);
    if (left <= 240) sync.save.gold = (sync.save.gold ?? 0) + gold;
    await run.send();
  }
  // Refused for its gold, never for something else of the test's.
  if (ended.length) expect(object.storage.db.prepare('SELECT why FROM runs').get()).toMatchObject({ why: expect.stringContaining(`${gold} gold in `) });
  return ended;
}

const REFUSED = [{ reason: 'refused', ranked: false }];
const REPLAY = (tier: number) => ({ kind: 'replay', difficulty: 'hell', tier });
const TERROR = (tier: number) => ({ kind: 'terror', difficulty: 'hell', tier });
const NIGHTMARE = { kind: 'run', difficulty: 'nightmare', tier: null };

describe("honest Barbarians' gold passes the bound (HOR-9217)", () => {
  it("a player's Replay T100: 5,030,693 gold in 2.6 minutes, a Terror 102 hero", async () => {
    expect(await runOf(102, REPLAY(100), 156, 5_030_693)).toEqual([]);
  });

  it("a player's Terror T67: 1,955,507 gold in 2.3 minutes, a Terror 69 hero", async () => {
    expect(await runOf(69, TERROR(67), 138, 1_955_507)).toEqual([]);
  });

  // His refused run was a CONTINUE of a Nightmare run, his other four Nightmare runs; the bound reads no kind.
  it("a player's Nightmare run: 3,120,000 gold in 6.2 minutes, a Terror 1200 hero", async () => {
    expect(await runOf(1200, NIGHTMARE, 372, 3_120_000)).toEqual([]);
  });

  it("a player's Replay T10: 1,370,520 gold in 3.3 minutes, a Terror 15 hero", async () => {
    expect(await runOf(15, REPLAY(10), 198, 1_370_520)).toEqual([]);
  });
});

describe('the bound still refuses what no honest run banks (HOR-9217)', () => {
  /** Ten times real players' 99th percentile an hour at `tier`, over `minutes`. */
  const tenP99 = (tier: number, minutes: number) => Math.ceil(10 * goldP99AnHour(tier) * tierCountShare(tier) * (minutes / 60));

  it('is six times the 99th percentile, under ten', () => {
    expect(GOLD_OVER_P99).toBe(6);
  });

  it("refuses ten times the 99th percentile at the hero's own depth", async () => {
    expect(await runOf(69, TERROR(67), 138, tenP99(69, 2.3))).toEqual(REFUSED);
    expect(await runOf(1200, NIGHTMARE, 372, tenP99(1200, 6.2))).toEqual(REFUSED);
  });

  it("refuses a save edit's gold", async () => {
    expect(await runOf(102, REPLAY(100), 156, 40_000_000)).toEqual(REFUSED);
  });

  it('holds a hero who never went past Hell to Normal to Hell\'s band, and a deep one to hers', async () => {
    expect(await runOf(0, NIGHTMARE, 372, 5_000_000)).toEqual(REFUSED);
    expect(await runOf(1200, NIGHTMARE, 372, 5_000_000)).toEqual([]);
  });
});

// HOR-9725: a new Barbarian on an account whose Druid is deep in Terror wears the account's gear and its Gold
// Find ranks, and was held to his own depth's band, the lowest. Three honest runs of the kind that
// were refused: T13, T1 and a Hell run past its Baal.
const DEEP = 1800;
const HELL = { kind: 'run', difficulty: 'hell', tier: null };
const NEW_HEROES: readonly [name: string, best: number, ask: { kind: string; difficulty: string; tier: number | null }, seconds: number, gold: number][] = [
  ['Terror T13: 4,150,000 gold in 2.3 minutes', 12, TERROR(13), 138, 4_150_000],
  ['Terror T1: 2,740,000 gold in 2.5 minutes', 0, TERROR(1), 150, 2_740_000],
  ['Hell: 71,700,000 gold in 19.4 minutes', 0, HELL, 1164, 71_700_000],
];
/** Another class's living hero deep in Terror, or one retired there. */
const liveDruid = (save: Save) => void (save.terror.druid = ladder(DEEP));
const retiredDruid = (save: Save) => void (save.retired = { druid: [{ reached: { unlocked: 'hell', terror: ladder(DEEP) }, why: 'restart' }] });

describe("a new hero's gold on a deep account is held to the account's deepest tier (HOR-9725)", () => {
  it.each(NEW_HEROES)('%s, with a living Terror 1800 hero', async (_name, best, ask, seconds, gold) => {
    expect(await runOf(best, ask, seconds, gold, liveDruid)).toEqual([]);
  });

  it.each(NEW_HEROES)('%s, with a retired Terror 1800 hero', async (_name, best, ask, seconds, gold) => {
    expect(await runOf(best, ask, seconds, gold, retiredDruid)).toEqual([]);
  });

  it.each(NEW_HEROES)('%s, still refused on a shallow account', async (_name, best, ask, seconds, gold) => {
    expect(await runOf(best, ask, seconds, gold)).toEqual(REFUSED);
  });

  // A run's batch may write Hardcore's fallen, and nothing checks the tiers it names there (runPatch.ts ACCOUNT).
  it("never by a fallen hero's record, which a batch writes", async () => {
    const fell = (save: Save) => void (save.fallen = [{ cls: 'druid', level: 99, xp: 0, difficulty: 'hell', tier: DEEP, best: DEEP, act: 1, at: 4_000_000_000, time: 60 }]);
    expect(await runOf(12, TERROR(13), 138, 4_150_000, fell)).toEqual(REFUSED);
  });
});

/** The flags of a Hell run of `seconds` that banked `gold`, its statistics read with the account's save as `rest` leaves it. */
async function flagsFor(seconds: number, gold: number, rest: (save: Save) => void = () => undefined) {
  const s = testServer({ REPLAY_SAMPLE: 'none' });
  const at = Date.UTC(2026, 11, 22);
  const account = { id: 'aCCCCCCCCCCCC', created: at };
  s.db.prepare('INSERT INTO accounts (id, name, created, state) VALUES (?, ?, ?, ?)').run(account.id, 'nCCCCC', at, 'active');
  const sql = new FakeStorage().sql as unknown as SqlStorage;
  for (const ensure of [ensureRunTables, ensureReplayTables, ensureChainTables, ensureBoardTables, ensureSiegeTables]) ensure(sql);
  const now = at + seconds * 1000;
  sql.exec(
    `INSERT INTO runs (id, cls, kind, difficulty, tier, build, data, seed, started, state, ended, reason, ranked, why, batches, chain, ticks, last, acts, paused, loading, gold, xp, items, locked, replay, start_save, proof, hidden)
     VALUES ('rg1', ?, 'run', 'hell', NULL, 'dev', 'd', 1, ?, 'ended', ?, 'quit', 1, NULL, 1, 'c', ?, ?, 1, 0, 0, ?, 0, 0, 0, NULL, '', 'checking', 0)`,
    CLS, at, now, seconds * 30, now, gold,
  );
  const { freshSave } = (await import('../../src/game/meta.ts' as string)) as { freshSave(hardcore: boolean, born: number): Save };
  const save = freshSave(false, at);
  save.terror = { [CLS]: ladder(0) };
  rest(save);
  const replays = new Replays({ sql, env: s.env, account, mode: 'softcore', load: () => ({ version: 1, save }), write: () => undefined, state: () => 'active' } as never);
  return replays.runStats(sql.exec('SELECT * FROM runs WHERE id = ?', 'rg1').one() as never, now, { flagDays: 99 } as never);
}

describe("the gold flag reads the account's deepest tier too (HOR-9725)", () => {
  it('passes the Hell run on a deep account, its deep hero living or retired', async () => {
    expect(await flagsFor(1164, 71_700_000, liveDruid)).not.toContain('gold near the cap');
    expect(await flagsFor(1164, 71_700_000, retiredDruid)).not.toContain('gold near the cap');
  });

  it('still flags it on a shallow account', async () => {
    expect(await flagsFor(1164, 71_700_000)).toContain('gold near the cap');
  });
});

describe('the deepest tier the rules read from a save (HOR-9725)', () => {
  it('is a number whatever the save holds, passing by what does not read', async () => {
    const { serverRules } = (await import('../../src/game/online/serverRules.ts' as string)) as { serverRules: { deepTier(save: Save): number } };
    expect(serverRules.deepTier({})).toBe(0);
    expect(serverRules.deepTier({ terror: { druid: { best: 'x' }, paladin: { best: Infinity }, amazon: { best: -5 } }, wavesRestart: 'x', fallen: 7 })).toBe(0);
    expect(serverRules.deepTier({ terror: { druid: { best: NaN }, paladin: { best: 40 } }, retired: { druid: [null, 7, {}, { reached: { terror: { best: 90 } } }], amazon: 'x', paladin: null } })).toBe(90);
    expect(serverRules.deepTier({ terror: null, heroes: null, retired: null, tierBoxes: { deep: 464 } })).toBe(464);
  });
});
