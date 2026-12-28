// HOR-8144: a press that does nothing while the run is paused is never logged. A pause (the Esc menu, a hidden page) is
// no command, so a run's replay plays on, 'playing', where the page stood paused, and played every logged press there.
// A player's honest Barbarian (17 Nov): O pressed on the Esc menu, the page did nothing and played on, and
// the replay opened the mercenary's panel and stood in it, the run refused ("the run steps a tick where the replay stands
// in 'character'"). Every key and button below calls the game's command door (Game.command): O and D2's Party button
// (merc), W and the I / II toggle (swap), a belt's potion clicked (drink) and the pad's interact.
import { beforeAll, describe, expect, test } from 'vitest';
import type { Command } from '../src/game/commands.ts';

type Bare = Record<string, unknown> & { command: (call: string, ...args: unknown[]) => unknown; state: string; mercOpen: boolean };
let Game: { prototype: object };

beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
});

/**
 * A bare Game in an online run, standing `state`, its log kept: what its mercenary's panel, its swap and its belt did
 * noted (`did`), as the page's own would act.
 */
function inRun(state: 'playing' | 'paused') {
  const commands: Command[] = [];
  const did: string[] = [];
  const game = Object.create(Game.prototype) as Bare;
  Object.assign(game, {
    stateNow: state,
    camp: null,
    kit: { id: 'barbarian' },
    save: { cursor: null, mercs: {} },
    world: { player: { cls: 'barbarian' }, belt: [[], [], [], []] },
    input: { release: () => {} },
    cowTrip: { stop: () => {} },
    inputLog: { command: (c: Command) => void commands.push(c) },
    onlineRun: { commanded: () => {} },
    mercOpen: false,
    // His panel as the page opens and shuts it (Game.ts openMerc, its close): the run held while it's open.
    mercOf: () => ({ type: 'rogue' }),
    openMerc: () => {
      did.push('merc open');
      game.mercOpen = true;
      game.stateNow = 'character';
    },
    hud: {
      closeCharacter: () => {
        if (game.stateNow !== 'character') return;
        did.push('merc close');
        game.mercOpen = false;
        game.stateNow = 'playing';
      },
      closeQuestLog: () => {},
      banner: () => {},
    },
    swapWeaponSet: function (this: Bare) {
      if (this.stateNow !== 'playing') return false;
      did.push('swap');
      return true;
    },
    drinkFrom: function (this: Bare, column: number) {
      if (this.stateNow !== 'playing') return;
      did.push(`drink ${column}`);
    },
    padInteract: function (this: Bare) {
      if (this.stateNow !== 'playing') return;
      did.push('interact');
    },
  });
  return { game, commands, did };
}

const calls = (commands: Command[]) => commands.map((c) => ('game' in c ? c.game : c.screen));

describe('a press while the run is paused is never logged (HOR-8144)', () => {
  test('O or the Party button on the Esc menu: nothing opens and nothing is logged', () => {
    const { game, commands, did } = inRun('paused');
    game.command('merc');
    expect(did).toEqual([]);
    expect(commands).toEqual([]);
  });

  test('O in play opens his panel and O again shuts it, each logged for the replay', () => {
    const { game, commands, did } = inRun('playing');
    game.command('merc');
    expect(did).toEqual(['merc open']);
    game.command('merc');
    expect(did).toEqual(['merc open', 'merc close']);
    expect(calls(commands)).toEqual(['merc', 'merc']);
  });

  test('W or the I / II toggle while paused: no swap, nothing logged; in play, swapped and logged', () => {
    const paused = inRun('paused');
    expect(paused.game.command('swap')).toBe(false);
    expect(paused.game.command('swap', true)).toBe(false);
    expect(paused.did).toEqual([]);
    expect(paused.commands).toEqual([]);
    const playing = inRun('playing');
    expect(playing.game.command('swap')).toBe(true);
    expect(playing.did).toEqual(['swap']);
    expect(calls(playing.commands)).toEqual(['swap']);
  });

  test("a belt's potion clicked while paused: nothing drunk, nothing logged; in play, drunk and logged", () => {
    const paused = inRun('paused');
    paused.game.command('drink', 2);
    expect(paused.did).toEqual([]);
    expect(paused.commands).toEqual([]);
    const playing = inRun('playing');
    playing.game.command('drink', 2);
    expect(playing.did).toEqual(['drink 2']);
    expect(calls(playing.commands)).toEqual(['drink']);
  });

  test("the pad's interact while paused: nothing, nothing logged", () => {
    const { game, commands, did } = inRun('paused');
    game.command('interact');
    expect(did).toEqual([]);
    expect(commands).toEqual([]);
  });

  test('what does act while paused is logged as ever: the loot filter set from Options, a skill rested', () => {
    const { game, commands } = inRun('paused');
    Object.assign(game, { gameCall: () => undefined });
    game.command('rest', 'bash');
    game.command('lootFilter', 'magic');
    expect(calls(commands)).toEqual(['rest', 'lootFilter']);
  });
});
