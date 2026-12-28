// A press on an item the run no longer has does nothing in its replay, as it did on the page (HOR-8079). The page logs
// every press of a screen's button before it does anything (commands.ts, Game.logged), and a button can stand for an
// item already gone: a Horadric Codex read, its square still drawn on the screen until it redraws. A player's honest
// Terror clear (16 Nov, rAb3, at Lut Gholein's smith once the act was won) right-clicked his Codex twice while the
// window's roll waited for the server's seed: the first did nothing (HOR-7913), the second read it, and he pressed its
// old square twice more. The server holds one Codex read. The replay can't tell which of the two right-clicks the page
// took (each is the server's next action), so it read it at the first, and at the second the Codex was gone:
// `find` gave null for its run id and the press threw ("a command failed: Cannot read properties of null (reading
// 'type')"), and the run was refused. On the page the same press found nothing to read and did nothing.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { CharacterActions } from '../src/game/character.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { decodeArgs, namesGone, type Command, type ItemIndex } from '../src/game/commands.ts';
import { INVENTORY, stow } from '../src/game/itemGrid.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import type { Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { codexItem } from '../src/game/questItems.ts';
import { enterRun, newRunIds, type RunIds } from '../src/game/runIds.ts';

const TABLES = existsSync('public/d2/itemstats.json') ? (JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData) : null;
const CLS: ClassName = 'assassin';

type Bare = Record<string, unknown> & {
  gearActions: (cls: ClassName, refresh: () => void, stash?: boolean) => CharacterActions;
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

/** A bare Game at an act smith's window once the act is won (buyBackMidRun.test.ts atSmith): its gear's hands logged. */
function atSmith(save: Save, runIds: RunIds, replaying: boolean) {
  const commands: Command[] = [];
  const say = () => {};
  let actions: CharacterActions | null = null;
  const game = Object.create(Game.prototype) as Bare;
  Object.assign(game, {
    save,
    camp: null,
    stateNow: 'town',
    trade: { cls: CLS, smith: 'fara', back: () => {} },
    forgeUp: false,
    anvil: null,
    world: { player: { cls: 'barbarian' }, pickups: [], runIds, time: 0 },
    inputLog: replaying ? null : { command: (c: Command) => void commands.push(c) },
    replaySeeds: replaying ? [] : null,
    passOver: { at: -1, commands: [] },
    loggedInReplay: null,
    hud: { banner: say, note: say, refuse: say, charLine: say, revealCharms: () => true, showTown: (_g: number, _w: unknown[], _t: unknown, gear: { actions: CharacterActions } | null) => void (actions = gear!.actions) },
    refilter: () => {},
    art: {},
  });
  const open = () =>
    game.showTradeWindow(
      save.gold,
      [],
      { buy: () => {}, leave: () => {}, leaveLabel: 'Leave', vendor: 'Fara', sold: { wares: [], buy: () => {} } },
      { view: {}, actions: game.gearActions(CLS, open, true), gamble: { wares: [], buy: () => {}, revealed: null } },
    );
  open();
  return { game, commands, actions: () => actions! };
}

/** The page's save and the replay's, from one start: a Codex in her bag, entered in the run (the same run id on both). */
function twoPages() {
  const save = loadSave(CLS);
  const bag: Item[] = (save.inventoryByClass[CLS] = []);
  expect(stow(bag, [codexItem()], INVENTORY)).toBe(true);
  const copy = JSON.parse(JSON.stringify(save)) as Save;
  const ids = (s: Save) => {
    const runIds = newRunIds();
    enterRun({ runIds }, s.inventoryByClass[CLS]![0]);
    return runIds;
  };
  return { page: { save, runIds: ids(save) }, replay: { save: copy, runIds: ids(copy) } };
}

const held = (save: Save) => JSON.stringify({ bag: save.inventoryByClass[CLS], mods: save.skillMods ?? null, stash: save.stashTabs });

describe('a press on an item the run no longer has (HOR-8079)', () => {
  test.skipIf(!TABLES)("a player's Codex: read, then its old square pressed again, replays as his page did, with nothing thrown", () => {
    const { page, replay } = twoPages();
    const player = atSmith(page.save, page.runIds, false);
    const codex = page.save.inventoryByClass[CLS]![0];
    const at = { grid: 'inventory' as const, x: codex.at!.x, y: codex.at!.y };
    // Read: gone from her bag. Then the square the screen still drew pressed twice more: nothing happens on the page.
    player.actions().equip(codex);
    expect(page.save.inventoryByClass[CLS]).toEqual([]);
    expect(page.save.skillMods?.[CLS]?.points).toBe(1);
    player.actions().pickUp(codex, at);
    player.actions().equip(codex);
    expect(page.save.cursor).toBeUndefined();
    expect(player.commands.map((c) => ('screen' in c ? `${c.screen}.${c.call}` : c.game))).toEqual(['gear.equip', 'gear.pickUp', 'gear.equip']);

    // The replay presses the log from the same start: the Codex read once, the two presses after it nothing.
    const again = atSmith(replay.save, replay.runIds, true);
    for (const c of player.commands) again.game.replayCommand(JSON.parse(JSON.stringify(c)) as Command);
    expect(held(replay.save)).toBe(held(page.save));
  });

  test('a command names a gone item only where one of its references finds nothing', () => {
    const there = { id: 'here' } as Item;
    const index: ItemIndex = { refOf: () => null, find: (ref) => ('$s' in ref && ref.$s === 'here' ? there : null) };
    expect(namesGone([{ $s: 'here' }, 3, 'inventory', { x: 1, y: 2 }, { $u: 1 }], index)).toBe(false);
    expect(namesGone([{ $r: 22 }, { grid: 'inventory', x: 2, y: 2 }], index)).toBe(true);
    expect(namesGone([[{ $s: 'here' }, { $s: 'gone' }]], index)).toBe(true);
    expect(namesGone([], index)).toBe(false);
    expect(decodeArgs([{ $s: 'here' }], index)).toEqual([there]);
  });
});
