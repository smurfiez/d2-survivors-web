// A trade window mid-run, every press that changes the run through the command door (commands.ts, Game.logged), so its
// replay presses it too. Charsi's Buy Back page (HOR-261), in the act's smith's window mid-run as in hers, went
// unlogged: its `sold.buy` sits a page down in the window's actions, where the door never looked. A player's honest Terror
// clear (HOR-7877) had a Stone of Jordan sold in play (its loot filter's sale, which called the Clone), bought
// it back at Fara's, sold three other items and Ctrl-clicked the Stone into a shared tab: on his page and on the server
// it was bought back (the server's save actions hold the buyBack), while the replay, never told, still had it on Fara's
// page and found nothing for his `gear.toStash` ("act 2: a command failed: Cannot read properties of null (reading
// 'id')"), and refused the run. A player's Death Cleaver of 12 Nov was the same: sold, bought back, picked up again.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { CharacterActions } from '../src/game/character.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Command } from '../src/game/commands.ts';
import { INVENTORY, stow } from '../src/game/itemGrid.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { readItem, rollItem, type Item } from '../src/game/items.ts';
import { loadSave, stashTab, type Save } from '../src/game/meta.ts';
import { enterRun, newRunIds, type RunIds } from '../src/game/runIds.ts';
import { seedRandom } from './random.ts';

const TABLES = existsSync('public/d2/itemstats.json') ? (JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData) : null;
const CLS: ClassName = 'sorceress';

interface Shown {
  town: Record<string, unknown>;
  gear: { actions: CharacterActions; gamble?: Record<string, unknown> } | null;
}
type Bare = Record<string, unknown> & {
  gearActions: (cls: ClassName, refresh: () => void, stash?: boolean) => CharacterActions;
  buyBackPage: (cls: ClassName | null, level: number | undefined, refresh: () => void) => { wares: unknown[]; buy: (index: number) => void };
  showTradeWindow: (gold: number, wares: unknown[], actions: Record<string, unknown>, gear: Record<string, unknown> | null) => void;
  replayCommand: (c: Command) => unknown;
};
let Game: { prototype: object };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
  useItemStats(TABLES);
});
afterAll(() => useItemStats(null));

/**
 * A bare Game in a run, standing in an act smith's window (Fara's, TradeScope.smith): the window's actions as the HUD
 * gets them through the command door, built again on each refresh as the game's are. `replaying`: a replay's page (its
 * save actions applied with the server's seeds, Game.replaySeeds), which presses the logged commands.
 */
function atSmith(save: Save, runIds: RunIds, replaying: boolean) {
  const commands: Command[] = [];
  const lines: string[] = [];
  const say = (text: string) => void lines.push(text);
  let shown: Shown | null = null;
  const game = Object.create(Game.prototype) as Bare;
  Object.assign(game, {
    save,
    camp: null,
    stateNow: 'town',
    trade: { cls: CLS, smith: 'fara', back: () => {} },
    forgeUp: false,
    anvil: null,
    // Another class's hero in the field, so no world is re-dressed (gearCommands.test.ts).
    world: { player: { cls: 'barbarian' }, pickups: [], runIds, time: 0 },
    inputLog: replaying ? null : { command: (c: Command) => void commands.push(c) },
    replaySeeds: replaying ? [] : null,
    // Game's own fields, which a bare one never ran (replayCommand's).
    passOver: { at: -1, commands: [] },
    loggedInReplay: null,
    hud: { banner: say, note: say, refuse: say, charLine: say, revealCharms: () => true, showTown: (_gold: number, _wares: unknown[], town: Shown['town'], gear: Shown['gear']) => void (shown = { town, gear }) },
    refilter: () => {},
    // No extraction's art: the wares' pictures are none.
    art: {},
  });
  const open = () =>
    game.showTradeWindow(
      save.gold,
      [],
      { buy: () => {}, leave: () => {}, leaveLabel: 'Leave', vendor: 'Fara', sold: game.buyBackPage(CLS, 99, open) },
      { view: {}, actions: game.gearActions(CLS, open, true), gamble: { wares: [], buy: () => {}, revealed: null } },
    );
  open();
  return { game, commands, lines, shown: () => shown! };
}

/** A Stone of Jordan, its D2 properties as the game reads them (buyback.test.ts). */
const soj = () =>
  readItem({
    id: 'jordan0stone0001',
    base: 'Ring',
    type: 'ring',
    rarity: 'unique',
    name: 'The Stone of Jordan',
    level: 99,
    mods: [{ stat: 'allSkills', value: 1 }],
    stats: [
      { stat: 'item_allskills', value: 1 },
      { stat: 'item_maxmana_percent', value: 25 },
    ],
  } as Item)!;

function sellable(): Item {
  for (let i = 0; i < 400; i++) {
    const item = rollItem(40, 0, { minRarity: 'magic', difficulty: 'nightmare', itemLevel: 40, cls: CLS });
    if (item.type !== 'charm' && item.type !== 'jewel') return item;
  }
  throw new Error('nothing rolled');
}

/**
 * a player's run as it stood at Fara's (13 Nov): a Stone of Jordan found in the run and sold in play (on Charsi's Buy Back
 * page, its run id kept), and an item in his bag to sell. Each item entered the run in the same order on both pages, so
 * each has the same run id on both.
 */
function deskAtFara() {
  seedRandom(7877);
  const save = loadSave(CLS);
  save.gold = 5_000_000;
  const bag: Item[] = (save.inventoryByClass[CLS] = []);
  const stone = soj();
  const other = sellable();
  expect(stow(bag, [other], INVENTORY)).toBe(true);
  save.sold = [{ cls: CLS, item: stone }];
  return save;
}

/** `save` and its run's ids, and a copy of both: the player's page and the replay's, from one start. */
function twoPages(save: Save) {
  const copy = JSON.parse(JSON.stringify(save)) as Save;
  const ids = (s: Save) => {
    const runIds = newRunIds();
    enterRun({ runIds }, s.sold![0].item);
    for (const item of s.inventoryByClass[CLS]!) enterRun({ runIds }, item);
    return runIds;
  };
  return { page: { save, runIds: ids(save) }, replay: { save: copy, runIds: ids(copy) } };
}

/** What a replay's claims are held to: her bag, her stash, her gold and Charsi's page. */
const held = (save: Save) => JSON.stringify({ gold: save.gold, bag: save.inventoryByClass[CLS], stash: save.stashTabs, sold: save.sold ?? [] });

describe("a buy back in a smith's window mid-run is the run's, and its replay buys it back too", () => {
  test.skipIf(!TABLES)("a player's Stone of Jordan: bought back at Fara's, a sale, then into a shared tab, replayed the same", () => {
    const { page, replay } = twoPages(deskAtFara());
    const player = atSmith(page.save, page.runIds, false);
    const stone = page.save.sold![0].item;
    const other = page.save.inventoryByClass[CLS]![0];
    // Bought back from the Buy Back page: into his bag, paid for.
    (player.shown().town.sold as { buy: (i: number) => void }).buy(0);
    expect(page.save.inventoryByClass[CLS]).toContain(stone);
    expect(page.save.sold ?? []).toEqual([]);
    // A sale, then the Stone Ctrl-clicked into a shared tab.
    player.shown().gear!.actions.sell(other);
    (player.shown().gear!.actions as unknown as { openStashTab: (tab: string) => void }).openStashTab('shared1');
    player.shown().gear!.actions.toStash!(stone);
    expect(stashTab(page.save, CLS, 'shared1')).toContain(stone);

    // The replay presses the log on its own page, from the same start: no command fails (unlogged, the buy back never
    // happened there, and `gear.toStash` found no Stone: "Cannot read properties of null (reading 'id')"), and it holds
    // what his page did.
    const again = atSmith(replay.save, replay.runIds, true);
    for (const c of player.commands) again.game.replayCommand(JSON.parse(JSON.stringify(c)) as Command);
    expect(held(replay.save)).toBe(held(page.save));
    expect(stashTab(replay.save, CLS, 'shared1').map((item) => item.id)).toEqual([stone.id]);
    // Each press logged, the buy back among them, before the moves that name what it bought.
    expect(player.commands.map((c) => ('screen' in c ? `${c.screen}.${c.call}` : c.game))).toEqual(['sold.buy', 'gear.sell', 'gear.openStashTab', 'gear.toStash']);
  });

  test.skipIf(!TABLES)('a buy back refused (no gold) is refused on the replay too, and the log stays the same', () => {
    const { page, replay } = twoPages(deskAtFara());
    page.save.gold = replay.save.gold = 0;
    const player = atSmith(page.save, page.runIds, false);
    (player.shown().town.sold as { buy: (i: number) => void }).buy(0);
    expect(page.save.sold).toHaveLength(1);
    const again = atSmith(replay.save, replay.runIds, true);
    for (const c of player.commands) again.game.replayCommand(c);
    expect(held(replay.save)).toBe(held(page.save));
  });
});

/** TownActions' members, as hud.ts declares them: every one has its place below, so a new one needs one too. */
function townMembers(): string[] {
  const source = readFileSync('src/game/hud.ts', 'utf8');
  const block = /export interface TownActions \{\n([\s\S]*?)\n\}/.exec(source)?.[1] ?? '';
  return [...block.matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1]).sort();
}

describe('every press of a trade window mid-run goes through the command door', () => {
  test("each of its pages' buttons is logged, and only the camp's alone and its reads are not", () => {
    const called: string[] = [];
    const press = (name: string) => () => void called.push(name);
    const save = loadSave(CLS);
    const { game, commands } = atSmith(save, newRunIds(), false);
    let shown: Shown | null = null;
    (game.hud as Record<string, unknown>).showTown = (_g: number, _w: unknown[], town: Shown['town'], gear: Shown['gear']) => void (shown = { town, gear });
    // Every member TownActions has, each a stand-in that says it was pressed.
    const actions: Record<string, unknown> = {
      busy: press('busy'),
      buy: press('buy'),
      leave: press('leave'),
      leaveLabel: 'Leave',
      vendor: 'Fara',
      again: { start: press('again.start'), text: 'Another run' },
      inventory: press('inventory'),
      sold: { wares: [], buy: press('sold.buy') },
      resurrect: { name: 'Hazade', price: 1, canPay: true, run: press('resurrect.run') },
      note: '',
      forge: { view: () => null, showing: press('forge.showing'), clear: press('forge.clear'), essences: () => 0, act: press('forge.act') },
    };
    expect(Object.keys(actions).sort()).toEqual(townMembers());
    game.showTradeWindow(0, [], actions, { view: {}, actions: {}, gamble: { wares: [], buy: press('gamble.buy'), revealed: null, reroll: press('gamble.reroll') } });
    const got = shown!;
    const logged: string[] = [];
    const pressAll = (name: string, fn: unknown) => {
      if (typeof fn !== 'function') return;
      const before = commands.length;
      (fn as (...a: unknown[]) => unknown)(0);
      if (commands.length > before) logged.push(name);
    };
    for (const [key, value] of Object.entries(got.town)) {
      if (typeof value === 'function') pressAll(key, value);
      else if (value && typeof value === 'object') for (const [inner, fn] of Object.entries(value)) pressAll(`${key}.${inner}`, fn);
    }
    for (const [inner, fn] of Object.entries(got.gear!.gamble ?? {})) pressAll(`gamble.${inner}`, fn);
    // Every press reached its own button, through the door or not.
    expect(called.sort()).toEqual(['again.start', 'busy', 'buy', 'forge.act', 'forge.clear', 'forge.showing', 'gamble.buy', 'gamble.reroll', 'inventory', 'leave', 'resurrect.run', 'sold.buy'].sort());
    // Logged: each that changes the run in a smith's window mid-run. Not: whether a Forge try is out (a read), the
    // Forge's own buttons (its window is the camp's alone, with no run), and New Run (from a run's end, a run of its own).
    expect(logged.sort()).toEqual(['buy', 'gamble.buy', 'gamble.reroll', 'inventory', 'leave', 'resurrect.run', 'sold.buy'].sort());
  });
});
