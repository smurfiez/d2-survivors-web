// A hero's own state in a slot (HOR-1656, brought to main by HOR-7085, src/game/heroSlot.ts): Game keeps this machine's
// player's kit, build, experience, level, owed hands and chests and walk target in its hero slot, through accessors, so
// solo reads and writes them as before; a tick's turn holds her intent at slot 0 (intent.ts).
import { beforeAll, expect, test } from 'vitest';
import { newHeroSlot } from '../src/game/heroSlot.ts';
import { OWN_SLOT, STILL, type Turn } from '../src/game/intent.ts';

type Bare = Record<string, unknown>;
let bare: () => Bare;
beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  (globalThis as Record<string, unknown>).document ??= { hidden: false };
  const { Game } = await import('../src/game/Game.ts');
  bare = () => Object.create(Game.prototype) as Bare;
});

test('a new slot is a level 1 hero owed nothing, going nowhere', () => {
  expect(newHeroSlot()).toMatchObject({ xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], slotPicks: [], walkTarget: null });
});

test("Game's per-hero fields are its hero slot's, read and written as fields, even on a Game built without its constructor", () => {
  const game = bare();
  expect([game.xp, game.level, game.pendingLevelUps, game.walkTarget]).toEqual([0, 1, 0, null]);
  Object.assign(game, { xp: 1200, level: 7, pendingLevelUps: 2, pendingChests: [true], walkTarget: { x: 3, y: 4 } });
  expect(game.heroSlot).toMatchObject({ xp: 1200, level: 7, pendingLevelUps: 2, pendingChests: [true], walkTarget: { x: 3, y: 4 } });
  expect(game.level).toBe(7);
});

test("solo's turn holds her intent alone, at her slot", () => {
  const turn: Turn = [STILL];
  expect(OWN_SLOT).toBe(0);
  expect(turn[OWN_SLOT]).toBe(STILL);
});

test("the screen's view rides in the tick's intent only when it changes (HOR-7085): a replay of the turns gets it", () => {
  const game = bare();
  let view = { halfW: 640, halfH: 360 };
  Object.assign(game, {
    input: { moveVector: () => ({ x: 0, y: 0 }), pointer: { down: false, pressed: false } },
    runView: () => ({ ...view }),
    sentView: { halfW: 640, halfH: 360 },
  });
  const sample = () => (game.sampleIntent as () => { view?: unknown })();
  expect(sample().view).toBeUndefined();
  view = { halfW: 300, halfH: 650 };
  expect(sample().view).toEqual({ halfW: 300, halfH: 650 });
  expect(sample().view).toBeUndefined();
});
