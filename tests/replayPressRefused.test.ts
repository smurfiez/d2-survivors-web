// A press the player's page refused, replayed as refused (HOR-7913). Online, a roll waits for the server's seed, and the
// page's copy takes nothing else meanwhile (sync.ts act: 'pending'), though the press is logged all the same (the screen's
// door, Game.logged, logs before it calls). A player's honest Hell CONTINUE gambled at Lut
// Gholein's smith clicking fast: a buy pressed while the one before waited for its seed was refused on her page and
// never reached the server, whose save actions go on with the sales she made next, then that gamble's offer bought
// later. The replay found every seed at hand by its key and bought it at once, before the sales: the item went into
// another cell, her logged pick-up of it found nothing ("gone"), and seven presses on a sale named an item the replay
// never made ("act 2: a command failed: Cannot read properties of null (reading 'id')"). Her run was refused. A press
// whose action isn't the next the server applied did nothing on her page, and does nothing in the replay.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import { INVENTORY, stow } from '../src/game/itemGrid.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { makeUnique, rollItem, uniqueList, type Item } from '../src/game/items.ts';
import { gambleFor, loadSave, type Save } from '../src/game/meta.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { commit, type ActionBody, type ActionResult } from '../src/game/saveActions.ts';
import { stableJson } from '../online/src/saveHash.ts';
import { seedRandom } from './random.ts';

const TABLES = existsSync('public/d2/itemstats.json') ? (JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData) : null;
const CLS: ClassName = 'amazon';

type Applied = { key: string; seed: number; stamp: number };
type Bare = { save: Save; replaySeeds: Applied[] | null; act: (action: ActionBody) => ActionResult };
let Game: { prototype: object };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
  useItemStats(TABLES);
});
afterAll(() => useItemStats(null));

function sellable(): Item {
  for (let i = 0; i < 400; i++) {
    const item = rollItem(40, 0, { minRarity: 'magic', difficulty: 'nightmare', itemLevel: 40, cls: CLS });
    if (item.type !== 'charm' && item.type !== 'jewel') return item;
  }
  throw new Error('nothing rolled');
}

/** Her save at the smith's window: gold to gamble, two items in her bag, and her gamble's offer rolled as it opened. */
function atTheSmith(): Save {
  seedRandom(7913);
  const save = loadSave(CLS);
  save.gold = 50_000_000;
  save.bestTimes.hell = 1800;
  save.unlocked[CLS] = 'hell';
  const bag: Item[] = (save.inventoryByClass[CLS] = []);
  expect(stow(bag, [sellable(), sellable()], INVENTORY)).toBe(true);
  const shown = commit(save, { kind: 'shopShown', cls: CLS, stock: false, imbue: false, gamble: true, akara: false, seed: 41, stamp: 1_794_394_200_000 });
  expect(shown.ok).toBe(true);
  return save;
}

/**
 * The server's side of her window (online/src/account.ts act): the actions her page's copy took, in its order, each
 * applied with the next seed and the call's time, and noted with the run (replays.ts noteAction).
 */
function server(save: Save) {
  const applied: Applied[] = [];
  let seed = 100;
  let stamp = 1_794_394_271_585;
  return {
    applied,
    take(body: ActionBody) {
      const read = readAction(body)!;
      const result = commit(save, { ...read, seed: ++seed, stamp: (stamp += 350) });
      expect(result.ok).toBe(true);
      applied.push({ key: stableJson(read), seed, stamp });
    },
  };
}

/** The replay's page (tools/replay/play.ts): her save actions applied with the server's seeds, Game.replaySeeds. */
function replaying(save: Save, applied: Applied[]): Bare {
  const game = Object.create(Game.prototype) as Bare;
  Object.assign(game, { save, replaySeeds: [...applied], camp: null, world: null });
  return game;
}

const cellOf = (item: Item) => ({ grid: 'inventory' as const, x: item.at!.x, y: item.at!.y });
/** What a replay's claims are held to: her gold, her bag and the gamble's offer. */
const held = (save: Save) => JSON.stringify({ gold: save.gold, bag: save.inventoryByClass[CLS], offer: save.gambleByClass[CLS] });
/** The first offer's buy, as her window's gamble.buy(0) makes it (Game.ts gambleBuy). */
/** A move in the camp the server applied with the run's actions, which no replay presses (a player's was Akara's re-draft). */
const CAMP: ActionBody = { kind: 'lootFilter', filter: {} };
const buyFirst = (save: Save): ActionBody => ({ kind: 'gamble', cls: CLS, item: gambleFor(save, CLS)[0].id });

describe('a press her page refused while a roll waited is refused in the replay too', () => {
  test.skipIf(!TABLES)("a player's gamble pressed twice, a sale, then the next offer bought: the replay buys as she did", () => {
    const start = atTheSmith();
    const page = structuredClone(start);
    const [sold] = page.inventoryByClass[CLS]!;
    const from = cellOf(sold);
    // Her page: the first offer bought (its seed came), the same press again while it waited (refused, never sent), an
    // item from her bag sold, then the offer that took the first one's place bought.
    const at = server(page);
    at.take(buyFirst(page));
    at.take({ kind: 'pickUp', cls: CLS, item: sold.id, from });
    at.take({ kind: 'sellHeld' });
    const second = buyFirst(page);
    at.take(second);

    // The replay presses what her log holds, in its order.
    const replay = replaying(structuredClone(start), at.applied);
    expect(replay.act(buyFirst(replay.save)).ok).toBe(true);
    const after = held(replay.save);
    // The press her page refused: the offer now first is the one she bought later, its seed further on.
    expect(buyFirst(replay.save)).toEqual(second);
    expect(replay.act(buyFirst(replay.save))).toMatchObject({ ok: false, error: 'pending' });
    expect(held(replay.save)).toBe(after);
    expect(replay.act({ kind: 'pickUp', cls: CLS, item: sold.id, from }).ok).toBe(true);
    expect(replay.act({ kind: 'sellHeld' }).ok).toBe(true);
    expect(replay.act(buyFirst(replay.save)).ok).toBe(true);
    // Every action the server applied, as it applied them: the same save, every seed taken.
    expect(held(replay.save)).toBe(held(page));
    expect(replay.replaySeeds).toEqual([]);
  });

  test.skipIf(!TABLES)('a sale pressed while a gamble waited for its seed: her page kept the item, and so does the replay', () => {
    const start = atTheSmith();
    const page = structuredClone(start);
    const kept = page.inventoryByClass[CLS]![1];
    const at = server(page);
    at.take(buyFirst(page));

    const replay = replaying(structuredClone(start), at.applied);
    expect(replay.act(buyFirst(replay.save)).ok).toBe(true);
    // Pressed before the gamble's seed came: refused on her page, so never applied by the server.
    expect(replay.act({ kind: 'sell', cls: CLS, item: kept.id })).toMatchObject({ ok: false, error: 'pending' });
    expect(held(replay.save)).toBe(held(page));
  });

  test.skipIf(!TABLES)('a sale with no roll waiting is done, as on her page, though the server never got it (a Hardcore tail)', () => {
    // Her page's copy takes a move at once and sends it a few seconds later: a line gone down before then (a Hardcore
    // hero's tail) leaves it with the server none the wiser, and her tail's replay does it as her page did. Refused,
    // the replay's stat points and skill modifiers stayed unspent, her next level-up dealt cards her page never showed,
    // and check.ts `tail` refused her ("the run steps a tick where the replay stands in 'levelUp'").
    const start = atTheSmith();
    const page = structuredClone(start);
    const sold = page.inventoryByClass[CLS]![0];
    const replay = replaying(structuredClone(start), []);
    expect(commit(page, { kind: 'sell', cls: CLS, item: sold.id, seed: 0 }).ok).toBe(true);
    expect(replay.act({ kind: 'sell', cls: CLS, item: sold.id }).ok).toBe(true);
    expect(held(replay.save)).toBe(held(page));
  });
  test.skipIf(!TABLES)("a player's window: a press its rule refused once the roll was in, then the swap it called, then a sale, as on her page", () => {
    // A player's honest Terror clear at an act's smith: the window's stock rolled as it opened, its
    // seed in 5 s later; then her Ctrl-click of a better twin to the Uniques tab, refused by its rule ('better') and
    // swapped in (Game.ts toStash, swapIn: the swapTwin the server applied next), then her sales. The replay, its stock's
    // roll still taken as waiting, answered the Ctrl-click 'pending' (its key isn't the next seed's): the swap never
    // ran, its seed stayed first, and every sale behind it was refused too. Her bag stayed full, she picked up less, and
    // her next presses on the floor named other items: act 2 batch 21.
    const start = atTheSmith();
    const crest = (defense: number) => Object.assign(makeUnique(uniqueList().find((u) => u.name === 'Harlequin Crest')!, 60, 85), { defense });
    const kept = crest(110);
    start.uniques = [kept];
    const twin = crest(140);
    const bag = start.inventoryByClass[CLS]!;
    expect(stow(bag, [twin], INVENTORY)).toBe(true);
    const page = structuredClone(start);
    const [sold] = page.inventoryByClass[CLS]!;
    const at = server(page);
    // Her page: the stock's roll in, then her Ctrl-click refused by its rule (no action sent), the swap it called, a sale.
    at.take({ kind: 'shopShown', cls: CLS, stock: true, imbue: false, gamble: false, akara: false });
    expect(commit(structuredClone(page), { kind: 'toStash', cls: CLS, item: twin.id, page: 'uniques', seed: 0 })).toMatchObject({ ok: false, error: 'better' });
    at.take({ kind: 'swapTwin', cls: CLS, item: twin.id });
    at.take({ kind: 'sell', cls: CLS, item: sold.id });

    const replay = replaying(structuredClone(start), at.applied);
    expect(replay.act({ kind: 'shopShown', cls: CLS, stock: true, imbue: false, gamble: false, akara: false }).ok).toBe(true);
    // Her rule's answer, as her page gave it with nothing waiting: her window's handler goes on to the swap.
    expect(replay.act({ kind: 'toStash', cls: CLS, item: twin.id, page: 'uniques' })).toMatchObject({ ok: false, error: 'better' });
    expect(replay.act({ kind: 'swapTwin', cls: CLS, item: twin.id }).ok).toBe(true);
    expect(replay.act({ kind: 'sell', cls: CLS, item: sold.id }).ok).toBe(true);
    expect(held(replay.save)).toBe(held(page));
    expect(replay.save.uniques).toEqual(page.uniques);
    expect(replay.replaySeeds).toEqual([]);
  });

  test.skipIf(!TABLES)("a player's window: an action the server applied before the run's roll, which the replay never presses, doesn't hold the sales after it", () => {
    // A player's honest Terror clear: Akara's re-draft opened in the camp just after the run's
    // ticket (redraftOpen, onRun false; here CAMP), the first of the run's save actions, which no replay presses; then after the
    // boss the smith's window, its stock rolled as it opened, and seven sales. The wait for that roll ended only at the
    // list's first action, the re-draft: never pressed, it held every sale 'pending' while the window's clock stood.
    // Nothing was sold, the hero's bag stayed full and took less off the floor, and the replay parted at act 2 batch 13.
    const start = atTheSmith();
    const page = structuredClone(start);
    const [first, second] = page.inventoryByClass[CLS]!;
    const at = server(page);
    at.take(CAMP);
    const camp = at.applied[0];
    const window = structuredClone(page);
    at.take({ kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: false });
    at.take({ kind: 'sell', cls: CLS, item: first.id });
    at.take({ kind: 'sell', cls: CLS, item: second.id });

    // The replay's hero reaches the window with the camp's move already made (the run's start save): it never presses it.
    const replay = replaying(window, at.applied);
    expect(replay.act({ kind: 'shopShown', cls: CLS, stock: true, imbue: true, gamble: true, akara: false }).ok).toBe(true);
    expect(replay.act({ kind: 'sell', cls: CLS, item: first.id }).ok).toBe(true);
    expect(replay.act({ kind: 'sell', cls: CLS, item: second.id }).ok).toBe(true);
    expect(held(replay.save)).toBe(held(page));
    expect(replay.replaySeeds).toEqual([camp]);
  });

  test.skipIf(!TABLES)("a player's window: a gamble whose seed came only after the run stepped on, then the same buy, two sales and a buy", () => {
    // A player's run at act 4's smith (HOR-8459): her gamble's seed hadn't come when she
    // left the window and the run stepped on, and she opened it again. Her next press of the same buy came while it still
    // waited (the same offer: refused on her page, never sent); then its seed came, her two sales went, and the buy after
    // them took the next offer. The replay ended the wait at the run's next tick: that press bought the next offer at
    // once (its seed taken from further on), the sales behind it were refused 'pending', her bag kept both items, and the
    // gambled weapon she picked up next was "gone". She never wore it, and the replay parted at batch 138 (her gear).
    const start = atTheSmith();
    const page = structuredClone(start);
    const [first, second] = page.inventoryByClass[CLS]!;
    const at = server(page);
    at.take(buyFirst(page));
    at.take({ kind: 'sell', cls: CLS, item: first.id });
    at.take({ kind: 'sell', cls: CLS, item: second.id });
    const next = buyFirst(page);
    at.take(next);

    const replay = replaying(structuredClone(start), at.applied);
    const world = { time: 3458.5 };
    Object.assign(replay, { world });
    expect(replay.act(buyFirst(replay.save)).ok).toBe(true);
    // The window left, the run steps on, the window opened again: her seed still on its way.
    world.time = 3459.2;
    // The same buy again, refused on her page while it waited: the offer the replay shows now is the one she bought later.
    expect(buyFirst(replay.save)).toEqual(next);
    expect(replay.act(buyFirst(replay.save))).toMatchObject({ ok: false, error: 'pending' });
    // Its seed in: her sales, then the next offer bought.
    expect(replay.act({ kind: 'sell', cls: CLS, item: first.id }).ok).toBe(true);
    expect(replay.act({ kind: 'sell', cls: CLS, item: second.id }).ok).toBe(true);
    expect(replay.act(buyFirst(replay.save)).ok).toBe(true);
    expect(held(replay.save)).toBe(held(page));
    expect(replay.replaySeeds).toEqual([]);
  });

  test.skipIf(!TABLES)('a roll the server applied last: a press once the run stepped on is done as on her page', () => {
    // With nothing the server applied after the roll, its wait ends as the run steps on (before HOR-8459, as ever): a
    // Hardcore tail's sale after it, which never reached the server, is done.
    const start = atTheSmith();
    const page = structuredClone(start);
    const [sold] = page.inventoryByClass[CLS]!;
    const at = server(page);
    at.take(buyFirst(page));
    expect(commit(page, { kind: 'sell', cls: CLS, item: sold.id, seed: 0 }).ok).toBe(true);

    const replay = replaying(structuredClone(start), at.applied);
    const world = { time: 10 };
    Object.assign(replay, { world });
    expect(replay.act(buyFirst(replay.save)).ok).toBe(true);
    world.time = 11;
    expect(replay.act({ kind: 'sell', cls: CLS, item: sold.id }).ok).toBe(true);
    expect(held(replay.save)).toBe(held(page));
  });

  test.skipIf(!TABLES)('with an action the replay never presses ahead, a sale pressed while the roll waited is still refused', () => {
    const start = atTheSmith();
    const page = structuredClone(start);
    const kept = page.inventoryByClass[CLS]![1];
    const at = server(page);
    at.take(CAMP);
    const window = structuredClone(page);
    at.take(buyFirst(page));

    const replay = replaying(window, at.applied);
    expect(replay.act(buyFirst(replay.save)).ok).toBe(true);
    // Pressed before the gamble's seed came: refused on her page, so never applied by the server.
    expect(replay.act({ kind: 'sell', cls: CLS, item: kept.id })).toMatchObject({ ok: false, error: 'pending' });
    expect(held(replay.save)).toBe(held(page));
  });
});
