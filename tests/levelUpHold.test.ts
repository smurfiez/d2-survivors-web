// HOR-3603: a player left the level-up's cards up overnight and, back, was killed in
// three seconds by the pack round her. Nothing runs the world under the cards: the frame steps the run only in
// 'playing' (Game.tick), and the page hidden (Game.pause, from runSave.ts onPageHidden), a lost display
// (holdForDisplay, HOR-900) and the Esc menu's resume act only on a run in play or one they paused. So the pack she
// met was the one round her as she levelled, held where it stood until the pick. This holds the cards' state against
// every one of those, through hours of frames.
import { beforeAll, describe, expect, test } from 'vitest';
import { TICK } from '../src/game/config.ts';
import { DisplayHold } from '../src/game/display.ts';
import { Interpolation } from '../src/game/interpolate.ts';

type Bare = Record<string, unknown> & {
  state: string;
  tick(seconds: number): void;
  pause(): void;
  resume(): void;
  holdForDisplay(held: boolean): void;
};
let make: () => { game: Bare; steps: () => number };
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  (globalThis as Record<string, unknown>).document ??= { hidden: false };
  const { Game } = await import('../src/game/Game.ts');
  make = () => {
    let steps = 0;
    const game = Object.create(Game.prototype) as Bare;
    Object.assign(game, {
      state: 'levelUp',
      world: { time: 100, act: 1, actStart: 0, layer: { children: [] }, player: { x: 0, y: 0 } },
      // What Game's own fields hold for the fixed tick (HOR-1649), which Object.create leaves out.
      tickCarry: 0,
      interpolation: new Interpolation(),
      intents: [],
      heroBefore: null,
      drawAlpha: 1,
      sampleIntent: () => ({ move: { x: 0, y: 0 } }),
      camp: null,
      director: {},
      displayHeld: false,
      displayHold: new DisplayHold(),
      deathTime: null,
      updateNotice: null,
      freshStartNotice: null,
      padPicked: null,
      skillsWereOpen: false,
      purse: { running: false },
      terrorDebug: false,
      hud: { skillsOpen: false, questLogOpen: false, banner: () => {}, hidePause: () => {} },
      input: { release: () => {} },
      frameGuard: { run: (_: string, frame: () => void) => frame() },
      frontend: null,
      layout: () => {},
      render: () => {},
      showMenu: () => {},
      update: () => void steps++,
    });
    return { game, steps: () => steps };
  };
});

describe('nothing moves while the level-up cards are up (HOR-3603)', () => {
  test('eight hours of frames step the world not once', () => {
    const { game, steps } = make();
    for (let i = 0; i < 8 * 3600 * 60; i += 60) game.tick(1);
    expect(steps()).toBe(0);
    expect(game.state).toBe('levelUp');
  });

  test("the page hidden and shown, the display lost and back, Esc's resume: the cards still hold it", () => {
    const { game, steps } = make();
    game.pause();
    game.tick(1);
    game.holdForDisplay(true);
    game.tick(1);
    game.holdForDisplay(false);
    game.resume();
    game.tick(1);
    expect(game.state).toBe('levelUp');
    expect(steps()).toBe(0);
  });

  test('a pick lets it go on: the next frame steps it', () => {
    const { game, steps } = make();
    game.state = 'playing';
    game.tick(TICK);
    expect(steps()).toBeGreaterThan(0);
  });
});
