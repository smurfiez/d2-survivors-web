// HOR-8710: a screen left open from the camp into a CONTINUE. A player's honest Hardcore CONTINUE rExampleRun000107 (27 Nov)
// was refused in half a second: "act 2: a command failed: no gear screen to press close on". The character screen was
// opened in the camp, where nothing is logged, stayed open as the saved run started, and its close was logged at act 2's
// first tick; the replay never showed that screen and threw. Four Softcore runs of another account were refused the same
// way on the trade window's leave ("no town screen to press leave on"). Now the replay passes over a way out of a screen
// it never showed (any other press there still fails), the page logs no press of a screen shown before its run began,
// and a run's start shuts any screen still open.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import type { Command, ScreenName } from '../src/game/commands.ts';

type Bare = Record<string, unknown> & {
  runId: number;
  logged: <T extends object>(screen: ScreenName, actions: T) => T;
  replayCommand: (c: Command) => unknown;
};
let Game: { prototype: object };
let Hud: { prototype: object };

beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
  ({ Hud } = await import('../src/game/hud.ts'));
});

/** A bare Game in the run's act (state as a level-up stands), its log's commands kept, at the run `runId`. */
function page(runId: number) {
  const commands: Command[] = [];
  const game = Object.create(Game.prototype) as Bare;
  Object.assign(game, {
    save: { inventoryByClass: {}, stashByClass: {} },
    camp: null,
    stateNow: 'levelUp',
    world: { time: 0, player: { cls: 'barbarian' }, pickups: [] },
    inputLog: { command: (c: Command) => void commands.push(JSON.parse(JSON.stringify(c))) },
    onlineRun: { commanded: () => {} },
    passOver: { at: -1, commands: [] },
    loggedInReplay: null,
    runId,
  });
  return { game, commands };
}

/** The run's replay (tools/replay/play.ts): a bare Game standing where the log's act begins, no screen ever shown. */
function replay() {
  const game = Object.create(Game.prototype) as Bare;
  Object.assign(game, {
    save: { inventoryByClass: {}, stashByClass: {} },
    camp: null,
    stateNow: 'playing',
    world: { time: 1 / 60, player: { cls: 'barbarian', life: 400 }, pickups: [], gold: 12 },
    inputLog: null,
    passOver: { at: -1, commands: [] },
    loggedInReplay: null,
    runId: 0,
  });
  return game;
}

/** What a replayed command may have touched: the world and where the page stands. */
const stands = (game: Bare) => JSON.stringify({ world: game.world, state: game.stateNow, save: game.save });

describe('a camp screen left open into a CONTINUE', () => {
  test("the page: a screen shown before the run began logs none of its presses, though they're done; one shown in the run logs them", () => {
    // Shown in the camp (layCamp's run), then CONTINUE's reset began the run (runId one on) and its act's log.
    const { game, commands } = page(4);
    const pressed: string[] = [];
    const camp = game.logged('gear', { close: () => void pressed.push('camp close'), equip: () => void pressed.push('camp equip') });
    game.runId = 5;
    camp.close();
    camp.equip();
    expect(pressed).toEqual(['camp close', 'camp equip']);
    expect(commands).toEqual([]);
    // The same screen shown again in the run is the run's.
    const run = game.logged('gear', { close: () => void pressed.push('run close') });
    run.close();
    expect(commands).toEqual([{ screen: 'gear', call: 'close', args: [] }]);
    // And the trade window's leave the same way.
    const town = game.logged('town', { buy: () => {}, leave: () => {}, inventory: () => {} });
    game.runId = 6;
    town.leave();
    expect(commands).toHaveLength(1);
  });

  test.each([
    ['gear', 'close'],
    ['mercGear', 'close'],
    ['town', 'leave'],
  ] as const)('the replay: %s %s on a screen it never showed does nothing, the world as it was', (screen, call) => {
    // The log as the runs already out carry it: the close at the act's first tick, a level-up's pick after it.
    const game = replay();
    const before = stands(game);
    expect(() => game.replayCommand({ screen, call, args: [] })).not.toThrow();
    expect(game.replayCommand({ screen, call, args: [] })).toBeUndefined();
    expect(stands(game)).toBe(before);
  });

  test.each([
    ['gear', 'equip'],
    ['gear', 'sell'],
    ['mercGear', 'equip'],
    ['town', 'buy'],
    ['craft', 'leave'],
    ['levelUp', 'pick'],
  ] as const)('the replay stays strict: %s %s on a screen it never showed still refuses', (screen, call) => {
    const game = replay();
    expect(() => game.replayCommand({ screen, call, args: [0] })).toThrow(`no ${screen} screen to press ${call} on`);
  });

  test('a shown screen\'s close is still pressed in the replay', () => {
    const game = replay();
    let closed = 0;
    game.logged('gear', { close: () => void closed++ });
    game.replayCommand({ screen: 'gear', call: 'close', args: [] });
    expect(closed).toBe(1);
  });

  test("a run's start shuts the character screen and the trade window, the inventory opened from it too, before its save is sealed", () => {
    const hud = Object.create(Hud.prototype) as Record<string, unknown> & { closeScreens: () => void };
    const shown = (open: boolean) => {
      const classes = new Set(open ? [] : ['hidden']);
      return { classList: { contains: (c: string) => classes.has(c), add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) } };
    };
    const character = shown(true);
    const town = shown(false);
    const pressed: string[] = [];
    // The inventory opened from the trade window: its close goes back to the window (Game.openCharacter's 'town').
    const charClose = { click: () => (pressed.push('character'), character.classList.add('hidden'), town.classList.remove('hidden')) };
    const townClose = { click: () => (pressed.push('town'), town.classList.add('hidden')) };
    Object.assign(hud, { character, town, charClose, townClose });
    hud.closeScreens();
    expect(pressed).toEqual(['character', 'town']);
    hud.closeScreens();
    expect(pressed).toEqual(['character', 'town']);
    // Game.reset shuts them (shutScreens, which drops a trade scope left over too: HOR-8953) after the last run's log ends
    // and before this run's start save is sealed.
    const source = readFileSync('src/game/Game.ts', 'utf8');
    expect(source).toMatch(/private shutScreens\(\) \{\s*this\.hud\.closeScreens\(\);\s*this\.trade = null;/);
    expect(source).toMatch(/private reset\(\) \{[^]*?this\.finishInputLog\(\);[^]*?this\.shutScreens\(\);[^]*?this\.runStartSave = /);
  });
});
