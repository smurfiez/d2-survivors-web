// HOR-8421: a run's log marks where each roll's wait ended on the page (the `seed` command, sync.ts `settled`), and its
// replay waits for the mark, as the page waited for the server. A player's honest run (on
// 20261122.1) left Charsi's window with her stock's seed (shopShown) still out; it came some 20 s and three windows
// later, and every press meanwhile was refused on her page (Collect three times, six clicks on what it would take, a
// sale). The replay ended the wait at the first press of the action the server applied next (HOR-8459's rule): it ran
// her first Collect, 500 ticks before the one the server holds, took Blinkbat's Form off the floor her full bag left,
// and the floor's order parted. Replayed with the mark where the seed came (any tick from 5120 to 5250), it agrees
// with every batch; a log with no mark (a build before it) keeps the old rule.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { INVENTORY, stow } from '../src/game/itemGrid.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { rollItem, type Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { marksSeeds } from '../src/game/commands.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { commit, type ActionBody, type ActionResult } from '../src/game/saveActions.ts';
import { stableJson } from '../online/src/saveHash.ts';
import { seedRandom } from './random.ts';

const TABLES = existsSync('public/d2/itemstats.json') ? (JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData) : null;
const CLS: ClassName = 'necromancer';

type Applied = { key: string; seed: number; stamp: number };
type Bare = {
  save: Save;
  replaySeeds: Applied[] | null;
  replaySeedMarks: boolean;
  act: (action: ActionBody, again?: () => void) => ActionResult;
  command: (call: 'seed') => unknown;
  seedSettled: () => void;
};
let Game: { prototype: object };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
  useItemStats(TABLES);
});
afterAll(() => useItemStats(null));

function sellable(): Item {
  for (let i = 0; i < 400; i++) {
    const item = rollItem(40, 0, { minRarity: 'magic', difficulty: 'hell', itemLevel: 40, cls: CLS });
    if (item.type !== 'charm' && item.type !== 'jewel') return item;
  }
  throw new Error('nothing rolled');
}

/** Her save as Charsi's window opens mid-run: two items in her bag, her stock not rolled yet. */
function atCharsi(): Save {
  seedRandom(8421);
  const save = loadSave(CLS);
  save.gold = 1_000_000;
  const bag: Item[] = (save.inventoryByClass[CLS] = []);
  expect(stow(bag, [sellable(), sellable()], INVENTORY)).toBe(true);
  return save;
}

/** The server's side (online/src/account.ts act): the actions her page's copy took, in order, each with its seed. */
function server(save: Save) {
  const applied: Applied[] = [];
  let seed = 100;
  let stamp = 1_795_426_125_766;
  return {
    applied,
    take(body: ActionBody) {
      const read = readAction(body)!;
      expect(commit(save, { ...read, seed: ++seed, stamp: (stamp += 350) }).ok).toBe(true);
      applied.push({ key: stableJson(read), seed, stamp });
    },
  };
}

/**
 * The replay's page (tools/replay/play.ts): the server's seeds, and whether the run's log marks its seeds. Mid-run, an
 * act's log open (`inputLog`), as at a smith's window; `before`, no act's log yet, as the run's start in the camp.
 */
function replaying(save: Save, applied: Applied[], marks: boolean, before = false): Bare {
  return Object.assign(Object.create(Game.prototype) as Bare, { save, replaySeeds: [...applied], replaySeedMarks: marks, camp: null, world: null, inputLog: before ? null : {}, inputLogs: [] });
}

const STOCK: ActionBody = { kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: false };
/** Akara's caster weapons, another roll (Game.ts showAkaraTown). */
const AKARA: ActionBody = { kind: 'shopShown', cls: CLS, stock: false, imbue: false, gamble: false, akara: true };
const held = (save: Save) => JSON.stringify({ gold: save.gold, bag: save.inventoryByClass[CLS], stock: save.stockByClass[CLS] ?? null });

describe("a replay waits for the log's mark of a roll's seed, as her page waited for the server (HOR-8421)", () => {
  test.skipIf(!TABLES)("a player's window: a sale pressed before the seed came is refused, the one pressed after is done", () => {
    const start = atCharsi();
    const page = structuredClone(start);
    const [sold, other] = page.inventoryByClass[CLS]!;
    // Her page: the stock's roll sent as the window opened; a sale of `other` pressed while its seed was out (refused,
    // never sent, no handler to run again); the seed in (the log's mark); then her sale of `sold`.
    const at = server(page);
    at.take(STOCK);
    at.take({ kind: 'sell', cls: CLS, item: sold.id });

    const replay = replaying(structuredClone(start), at.applied, true);
    const before = held(replay.save);
    expect(replay.act(STOCK)).toMatchObject({ ok: false, error: 'pending' });
    expect(replay.act({ kind: 'sell', cls: CLS, item: other.id })).toMatchObject({ ok: false, error: 'pending' });
    // Nothing done till the mark: her stock unrolled, her bag as it was.
    expect(held(replay.save)).toBe(before);
    replay.command('seed');
    expect(replay.act({ kind: 'sell', cls: CLS, item: sold.id }).ok).toBe(true);
    expect(held(replay.save)).toBe(held(page));
    expect(replay.replaySeeds).toEqual([]);
  });

  test.skipIf(!TABLES)('a press with a handler kept behind the roll runs at the mark, after the roll, as the sync runs it', () => {
    const start = atCharsi();
    const page = structuredClone(start);
    const [sold] = page.inventoryByClass[CLS]!;
    const at = server(page);
    at.take(STOCK);
    at.take({ kind: 'sell', cls: CLS, item: sold.id });

    const replay = replaying(structuredClone(start), at.applied, true);
    const sell: ActionBody = { kind: 'sell', cls: CLS, item: sold.id };
    const answers: ActionResult[] = [];
    const press = () => void answers.push(replay.act(sell, press));
    expect(replay.act(STOCK)).toMatchObject({ ok: false, error: 'pending' });
    press();
    press();
    expect(answers.map((a) => a.ok)).toEqual([false, false]);
    replay.command('seed');
    // Kept once (a double click isn't kept twice), done once the roll is in.
    expect(answers.map((a) => a.ok)).toEqual([false, false, true]);
    expect(held(replay.save)).toBe(held(page));
  });

  test.skipIf(!TABLES)('a log with no mark (a build before it) keeps the rule it was proven by: the wait ends at the next action applied', () => {
    const start = atCharsi();
    const page = structuredClone(start);
    const [sold] = page.inventoryByClass[CLS]!;
    const at = server(page);
    at.take(STOCK);
    at.take({ kind: 'sell', cls: CLS, item: sold.id });

    const replay = replaying(structuredClone(start), at.applied, false);
    expect(replay.act(STOCK).ok).toBe(true);
    expect(replay.act({ kind: 'sell', cls: CLS, item: sold.id }).ok).toBe(true);
    expect(held(replay.save)).toBe(held(page));
  });

  // HOR-8111: Tools of the Trade opens with a roll from Charsi's menu (craftOpen), in the camp before the run's first act,
  // where nothing is logged: no mark ever comes for it. Held for one, every craft run's replay waited at the camp for
  // good ("act 1 never began") once its log held any mark.
  test.skipIf(!TABLES)("a roll taken before the run's first act, no act's log yet, commits at once with the server's seed", () => {
    const start = atCharsi();
    const page = structuredClone(start);
    const at = server(page);
    at.take(STOCK);
    const replay = replaying(structuredClone(start), at.applied, true, true);
    expect(replay.act(STOCK).ok).toBe(true);
    expect(held(replay.save)).toBe(held(page));
    expect(replay.replaySeeds).toEqual([]);
  });

  test.skipIf(!TABLES)("the roll's own handler commits it at the mark, with the server's seed", () => {
    const start = atCharsi();
    const page = structuredClone(start);
    const at = server(page);
    at.take(STOCK);
    const replay = replaying(structuredClone(start), at.applied, true);
    const answers: ActionResult[] = [];
    const show = () => void answers.push(replay.act(STOCK, show));
    show();
    expect(answers.map((a) => a.ok)).toEqual([false]);
    replay.command('seed');
    expect(answers.map((a) => a.ok)).toEqual([false, true]);
    expect(held(replay.save)).toBe(held(page));
    expect(replay.replaySeeds).toEqual([]);
  });

  test.skipIf(!TABLES)('a roll the server refused (no seed of it) commits nothing at its mark, and what was kept behind it runs', () => {
    const start = atCharsi();
    const page = structuredClone(start);
    const [sold] = page.inventoryByClass[CLS]!;
    // The server refused her roll and applied only her sale, run behind it on its save (sync.ts send's refusal).
    const at = server(page);
    at.take({ kind: 'sell', cls: CLS, item: sold.id });
    const replay = replaying(structuredClone(start), at.applied, true);
    expect(replay.act(STOCK)).toMatchObject({ ok: false, error: 'pending' });
    const answers: ActionResult[] = [];
    const sell: ActionBody = { kind: 'sell', cls: CLS, item: sold.id };
    const press = () => void answers.push(replay.act(sell, press));
    press();
    replay.command('seed');
    expect(answers.map((a) => a.ok)).toEqual([false, true]);
    expect(replay.save.stockByClass[CLS]).toBeUndefined();
    expect(held(replay.save)).toBe(held(page));
  });

  test.skipIf(!TABLES)('a roll kept behind another becomes the next wait at its mark, and what was behind waits on it in turn', () => {
    const start = atCharsi();
    const page = structuredClone(start);
    const [sold] = page.inventoryByClass[CLS]!;
    const at = server(page);
    at.take(STOCK);
    at.take(AKARA);
    at.take({ kind: 'sell', cls: CLS, item: sold.id });
    const replay = replaying(structuredClone(start), at.applied, true);
    const log: string[] = [];
    const pressOf = (name: string, body: ActionBody) => {
      const press = () => {
        const r = replay.act(body, press);
        log.push(`${name} ${r.ok ? 'ok' : (r as { error: string }).error}`);
      };
      return press;
    };
    pressOf('stock', STOCK)();
    pressOf('akara', AKARA)();
    pressOf('sell', { kind: 'sell', cls: CLS, item: sold.id })();
    replay.command('seed');
    // Her stock in; Akara's roll waits now, the sale behind it again.
    expect(log).toEqual(['stock pending', 'akara pending', 'sell pending', 'stock ok', 'akara pending', 'sell pending']);
    replay.command('seed');
    expect(log.slice(6)).toEqual(['akara ok', 'sell ok']);
    expect(held(replay.save)).toBe(held(page));
    expect(replay.save.akaraByClass?.[CLS]).toEqual(page.akaraByClass?.[CLS]);
    expect(replay.replaySeeds).toEqual([]);
  });

  test.skipIf(!TABLES)("a re-draft's step (ON_A_HAND) pressed while a roll waits is never kept behind it", () => {
    const start = atCharsi();
    const at = server(structuredClone(start));
    at.take(STOCK);
    const replay = replaying(structuredClone(start), at.applied, true);
    expect(replay.act(STOCK)).toMatchObject({ ok: false, error: 'pending' });
    let again = 0;
    expect(replay.act({ kind: 'redraftSkip', cls: CLS }, () => void again++)).toMatchObject({ ok: false, error: 'pending' });
    replay.command('seed');
    expect(again).toBe(0);
  });

  test.skipIf(!TABLES)('a roll in flight as she steps into the portal: its mark, carried into the next act, settles it there', () => {
    const start = atCharsi();
    const page = structuredClone(start);
    const [sold] = page.inventoryByClass[CLS]!;
    const at = server(page);
    at.take(STOCK);
    at.take({ kind: 'sell', cls: CLS, item: sold.id });
    const replay = replaying(structuredClone(start), at.applied, true);
    // The act ends with the stock's seed out; a sale pressed at her window before then was refused.
    expect(replay.act(STOCK)).toMatchObject({ ok: false, error: 'pending' });
    expect(replay.act({ kind: 'sell', cls: CLS, item: sold.id })).toMatchObject({ ok: false, error: 'pending' });
    // The next act's first turn: the mark the run carried (run.ts mark), then her sale at its first smith's window.
    replay.command('seed');
    expect(replay.act({ kind: 'sell', cls: CLS, item: sold.id }).ok).toBe(true);
    expect(held(replay.save)).toBe(held(page));
  });
});

describe("the page marks a roll's wait over where it ended (HOR-8421, Game.ts seedSettled)", () => {
  type Wired = Bare & Record<string, unknown>;
  const page = (fields: Record<string, unknown>): Wired => Object.assign(Object.create(Game.prototype) as Wired, { save: loadSave(CLS), camp: null, ...fields });
  const run = () => ({ marks: [] as unknown[], commanded() {}, mark(c: unknown) { this.marks.push(c); } });

  test("in a run, into the act's log", () => {
    const logged: unknown[] = [];
    const online = run();
    const game = page({ world: { pickups: [] }, stateNow: 'playing', inputLog: { command: (c: unknown) => logged.push(c) }, onlineRun: online });
    game.seedSettled();
    expect(logged).toEqual([{ game: 'seed', args: [] }]);
    expect(online.marks).toEqual([]);
  });

  test('at a smith\'s window mid-run too', () => {
    const logged: unknown[] = [];
    const game = page({ world: { pickups: [] }, stateNow: 'town', inputLog: { command: (c: unknown) => logged.push(c) }, onlineRun: run() });
    game.seedSettled();
    expect(logged).toEqual([{ game: 'seed', args: [] }]);
  });

  test("between two acts (the portal's travel, no act's log): carried by the run into its next turn", () => {
    const online = run();
    const game = page({ world: { pickups: [] }, stateNow: 'travel', inputLog: null, onlineRun: online });
    game.seedSettled();
    expect(online.marks).toEqual([{ game: 'seed', args: [] }]);
  });

  test('outside a run, nothing', () => {
    const game = page({ world: null, stateNow: 'camp', inputLog: null, onlineRun: null });
    expect(() => game.seedSettled()).not.toThrow();
  });
});

describe("a replay reads the marks from the run's log (commands.ts marksSeeds, tools/replay/play.ts)", () => {
  test('a mark in any act\'s turns or tail; none in a log from before it', () => {
        const turns = (commands?: unknown[]) => ({ turns: [{ intent: { move: { x: 0, y: 0 } } }, { intent: { move: { x: 0, y: 0 } }, ...(commands && { commands }) }] });
    const stop = { game: 'stop', args: ['pause'] };
    const seed = { game: 'seed', args: [] };
    expect(marksSeeds(new Map([[2, turns([stop])]]) as never, [[stop]])).toBe(false);
    expect(marksSeeds(new Map([[2, turns([stop])], [3, turns([stop, seed])]]) as never, [])).toBe(true);
    expect(marksSeeds(new Map([[2, turns()]]) as never, [undefined, [stop, seed]])).toBe(true);
  });
});
