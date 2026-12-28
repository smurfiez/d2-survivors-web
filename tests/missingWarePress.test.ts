// A press on a ware her window doesn't show does nothing in its replay, as it did on the page (HOR-8520). The page logs
// every press of a screen's button before it does anything (commands.ts, Game.logged), and a tile can stand for a ware
// already gone: Charsi's Imbue bought, its base cleared (imbueOn), her window redrawn with nothing on it while the next
// base waits for the server's seed (showTown's `rolling`). A player's honest REPLAY run (live
// build 20261122.1) pressed her Imbue tile (`town.buy 6`) 13 times in one tick after the act boss: the server applied
// one imbue. The replay pressed the second on the window as it stood, where `wares[6]` was undefined, read its
// `canBuy` and threw ("a command failed: Cannot read properties of undefined (reading 'canBuy')"), and the run was
// refused. On the page the same press did nothing. Her gamble's and Akara's handlers already did nothing on a missing
// ware; held here too.
import { beforeAll, describe, expect, test } from 'vitest';
import type { ClassName } from '../src/game/classes/kit.ts';
import type { Command } from '../src/game/commands.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { newRunIds } from '../src/game/runIds.ts';

const CLS: ClassName = 'barbarian';

type Bare = Record<string, unknown> & { showTown: () => void; replayCommand: (c: Command) => unknown };
let Game: { prototype: object };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
});

/**
 * A bare Game replaying a run, standing in a smith's window mid-run once the act is won (`scope`), every roll its window
 * shows still waiting for the server's seed: the window drawn as showTown draws it, its wares and its gamble empty.
 */
function rolling(scope: Record<string, unknown>) {
  const save: Save = loadSave(CLS);
  save.gold = 5_000_000;
  const acts: string[] = [];
  let wares: unknown[] | null = null;
  let gamble: unknown[] | null = null;
  const say = () => {};
  const game = Object.create(Game.prototype) as Bare;
  Object.assign(game, {
    save,
    camp: null,
    stateNow: 'town',
    trade: { cls: CLS, back: () => {}, ...scope },
    forgeUp: false,
    anvil: null,
    anvilFocus: false,
    gambled: null,
    world: { player: { cls: CLS, level: 30 }, pickups: [], runIds: newRunIds(), time: 0 },
    inputLog: null,
    replaySeeds: [],
    passOver: { at: -1, commands: [] },
    loggedInReplay: null,
    // Every action waits for the server's seed, as the page's copy answers a roll before it's in (sync.ts act).
    act: (action: { kind: string }) => (acts.push(action.kind), { ok: false, error: 'pending' }),
    hud: {
      banner: say,
      note: say,
      refuse: say,
      charLine: say,
      revealCharms: () => true,
      showTown: (_gold: number, shown: unknown[], _town: unknown, gear: { gamble?: { wares: unknown[] } } | null) => {
        wares = shown;
        gamble = gear?.gamble?.wares ?? null;
      },
    },
    refilter: () => {},
    art: {},
    // The hero's paper doll beside the wares: no press here reads it.
    characterView: () => ({}),
  });
  game.showTown();
  return { game, acts, wares: () => wares, gamble: () => gamble };
}

const press = (screen: 'town' | 'gamble', call: 'buy', ...args: unknown[]): Command => ({ screen, call, args }) as Command;

describe('a press on a ware her window no longer shows (HOR-8520)', () => {
  test("a player's Imbue tile pressed while Charsi's next base waits: nothing done, nothing thrown", () => {
    const { game, acts, wares } = rolling({ smith: 'charsi' });
    // Her window waits on the server's seed: no ware on it.
    expect(acts).toEqual(['shopShown']);
    expect(wares()).toEqual([]);
    // The logged press on her Imbue tile, pressed again on the window as it stands.
    expect(() => game.replayCommand(press('town', 'buy', 6))).not.toThrow();
    expect(acts).toEqual(['shopShown']);
  });

  test("her gamble's tile pressed while its offer waits: nothing done, nothing thrown", () => {
    const { game, acts, gamble } = rolling({ smith: 'charsi' });
    expect(gamble()).toEqual([]);
    expect(() => game.replayCommand(press('gamble', 'buy', 2))).not.toThrow();
    expect(acts).toEqual(['shopShown']);
  });

  test("Akara's tile past her wares pressed while her stock waits: nothing done, nothing thrown", () => {
    const { game, acts, wares } = rolling({ only: 'akara' });
    const shown = wares()!.length;
    expect(() => game.replayCommand(press('town', 'buy', shown + 3))).not.toThrow();
    expect(acts).toEqual(['shopShown']);
  });
});
