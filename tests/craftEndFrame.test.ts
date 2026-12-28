// An honest Tools of the Trade win refused by its replay (HOR-8850, 30 Nov: three runs of 20261130.1 and .2). The Smith's
// fall ends the act's log inside a tick (Game.ts craftWon) and the run's end (bankGold, run.ts finish), whose checksum
// is taken once that tick is done, in a microtask. The frame went on stepping its catch-up ticks meanwhile, in no log,
// so the end's checksum was the world a tick or two past the log's last turn: its replay parted at the clock ("time ...
// (by -0.0333)"), and the crafted item was taken back (HOR-8811). Game's own frame, on a stand-in for the rest of it.
import { beforeAll, expect, test, vi } from 'vitest';
import { TICK } from '../src/game/config.ts';
import { Interpolation } from '../src/game/interpolate.ts';

let Game: { prototype: object };

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
});

type Stand = Record<string, unknown> & { world: { time: number }; stepped: number; endAt: number | null };

/** A run in play whose `fallAt`'th tick (from 1) is The Smith's fall: the act's log ends and the end's checksum is asked for. */
function craftRun(fallAt: number): Stand {
  const game = Object.create(Game.prototype) as Stand;
  Object.assign(game, {
    stateNow: 'playing',
    input: { release() {}, moveVector: () => ({ x: 0, y: 0 }), pointer: { x: 0, y: 0, down: false, pressed: false } },
    cowTrip: { stop() {} },
    hud: { skillsOpen: false, questLogOpen: false, weaponSet() {}, banner() {} },
    kit: { id: 'amazon' },
    camp: null,
    director: {},
    world: { time: 0, actStart: 0, player: { cls: 'amazon', level: 90, x: 0, y: 0 }, layer: { children: [] }, view: { halfW: 400, halfH: 300 } },
    runView: () => ({ halfW: 400, halfH: 300 }),
    tickCarry: 0,
    drawAlpha: 1,
    heroBefore: null,
    wasStepping: true,
    interpolation: new Interpolation(),
    intents: [],
    save: { inventoryHinted: true },
    layout() {},
    render() {},
    displayHeld: false,
    padPicked: null,
    deathTime: null,
    frameGuard: { run: (_: string, step: () => unknown) => step() },
    purse: { running: false },
    inputLog: {},
    stepped: 0,
    endAt: null,
    // One tick of the run (Game.update): its clock on; at the fall, the log ends there and the run's end asks for its
    // checksum once the tick is done, as craftWon, bankGold and run.ts finish do (takeEnd, in a microtask).
    update(dt: number) {
      game.world.time += dt;
      game.stepped++;
      if (game.stepped !== fallAt) return;
      game.inputLog = null;
      void Promise.resolve().then(() => (game.endAt = game.world.time));
    },
  });
  return game;
}

const tick = (game: Stand, seconds: number) => (game.tick as (s: number) => void).call(game, seconds);

test("a frame of three ticks whose first is The Smith's fall steps no further: the end's checksum is the world at the fall", async () => {
  const game = craftRun(1);
  tick(game, 3 * TICK + 0.001);
  await Promise.resolve();
  await Promise.resolve();
  expect(game.stepped).toBe(1);
  expect(game.endAt).toBeCloseTo(TICK, 9);
});

test('the frames after it step on, the world under his portals no run of the log', async () => {
  const game = craftRun(2);
  tick(game, 3 * TICK + 0.001);
  await Promise.resolve();
  expect(game.stepped).toBe(2);
  expect(game.endAt).toBeCloseTo(2 * TICK, 9);
  tick(game, 3 * TICK);
  expect(game.stepped).toBe(5);
});

test('a frame with the log open steps all its ticks', () => {
  const game = craftRun(99);
  tick(game, 3 * TICK + 0.001);
  expect(game.stepped).toBe(3);
});
