// HOR-8242: an option turned on and off again in one tick, its run's replay leaving it on. GAME OPTIONS' AUTO STATS and
// PULL LOOT reach a run's log through their watchers (Game.ts: each change, `autoStatsOn` / `endPullOn`), never the
// command door. A replay pressing one set it, its watcher logged it again in the press's own course, and that went on
// the list of what the log holds next to pass over (replayCommand, HOR-7724): the log's next press of the same option at
// the same moment, turning it back, was passed over. A player's Barbarian ticked AUTO STATS on and off while
// paused; his page banked a later level-up's points, his replay put them on Strength, and it parted at the next batch.
import { afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { Command } from '../src/game/commands.ts';
import { autoStats, setAutoStats, watchAutoStats } from '../src/game/autoStats.ts';
import { endPull, reloadEndPull, setEndPull, watchEndPull } from '../src/game/endPull.ts';
import { openChests, reloadOpenChests, setOpenChests, watchOpenChests } from '../src/game/openChests.ts';

type Bare = Record<string, any> & { replayCommand: (c: Command) => unknown; logCommand: (c: unknown, args: readonly unknown[]) => void };
let Game: { prototype: object };

beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
});

const clear = () => {
  watchAutoStats(null);
  watchEndPull(null);
  watchOpenChests(null);
  setAutoStats(false);
  localStorage.removeItem('d2s:auto-stats');
  localStorage.removeItem('d2s:end-pull');
  localStorage.removeItem('d2s:auto-open-chests');
  reloadEndPull();
  reloadOpenChests();
};
beforeEach(clear);
afterEach(clear);

/** A bare Game in a run, its log kept, its options' watchers logging as the Game's own do. */
function inRun() {
  const commands: Command[] = [];
  const game = Object.create(Game.prototype) as Bare;
  Object.assign(game, {
    stateNow: 'playing',
    camp: null,
    world: { act: 0, time: 12.5, player: { x: 0, y: 0 }, pickups: [] },
    save: {},
    kit: { id: 'barbarian' },
    inputLog: { command: (c: Command) => void commands.push(c) },
    onlineRun: { commanded: () => {} },
    passOver: { at: -1, commands: [] },
    loggedInReplay: null,
  });
  // As Game's constructor wires them.
  watchAutoStats((on) => game.logCommand({ game: 'autoStatsOn' }, [on]));
  watchEndPull((on) => game.logCommand({ game: 'endPullOn' }, [on]));
  watchOpenChests((on) => game.logCommand({ game: 'openChestsOn' }, [on]));
  return { game, commands };
}

describe('an option turned on and off in one tick, replayed (HOR-8242)', () => {
  test('AUTO STATS: the page logs both presses, and the replay ends with it off as the page did', () => {
    const page = inRun();
    setAutoStats(true);
    setAutoStats(false);
    expect(page.commands).toEqual([
      { game: 'autoStatsOn', args: [true] },
      { game: 'autoStatsOn', args: [false] },
    ]);

    clear();
    const replay = inRun();
    for (const c of page.commands) replay.game.replayCommand(c);
    expect(autoStats()).toBe(false);
    // The replay's own presses log nothing (it keeps no log of its own here), and pass nothing over.
    expect(replay.commands).toEqual([]);
  });

  test('PULL LOOT: off and on again in one tick, the replay ends with it on', () => {
    const page = inRun();
    setEndPull(false);
    setEndPull(true);
    expect(page.commands).toEqual([
      { game: 'endPullOn', args: [false] },
      { game: 'endPullOn', args: [true] },
    ]);

    clear();
    const replay = inRun();
    for (const c of page.commands) replay.game.replayCommand(c);
    expect(endPull()).toBe(true);
  });

  test('AUTO OPEN CHESTS: off and on again in one tick, the replay ends with it on', () => {
    const page = inRun();
    setOpenChests(false);
    setOpenChests(true);
    expect(page.commands).toEqual([
      { game: 'openChestsOn', args: [false] },
      { game: 'openChestsOn', args: [true] },
    ]);

    clear();
    const replay = inRun();
    for (const c of page.commands) replay.game.replayCommand(c);
    expect(openChests()).toBe(true);
  });

  test('a replayed press still passes over what its own course logs that the log holds next (HOR-7724)', () => {
    const { game } = inRun();
    // A command door's call whose own course logs another: the log's entry for that one is passed over, not played twice.
    let spent = 0;
    game.gameCall = function (call: string) {
      if (call === 'spend') {
        spent++;
        this.logCommand({ game: 'autoStats' }, []);
      }
      if (call === 'autoStats') spent += 100;
    };
    game.replayCommand({ game: 'spend', args: ['strength', 1] } as Command);
    game.replayCommand({ game: 'autoStats', args: [] } as Command);
    expect(spent).toBe(1);
  });
});
