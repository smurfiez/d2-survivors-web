// The camp frozen (HOR-2517): on 20261023.1 a player's camp stood still, every frame throwing "Cannot read
// properties of undefined (reading 'ready')" from Game.update's first line. The run's frame ran over the camp, before
// any run had made a Director. A Book of Skill read from the mercenary's panel there reopened the hero's screen to go
// back to characterReturn, which only the hero's screen set: never opened, it was still 'playing', so closing it put the
// camp in play. Game's own methods, on a stand-in for the rest of it.
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { Interpolation } from '../src/game/interpolate.ts';

type Close = { close: () => void };
type Stand = Record<string, unknown> & {
  state: string;
  hud: { closed: Close[]; tree: ((page: number) => void) | null };
  updated: number;
  campFrames: number;
};

let Game: { prototype: object };
let diagnostics: { log: { entries: readonly { text: string }[]; clear: () => void } };

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
  ({ diagnostics } = (await import('../src/game/diagnostics.ts')) as unknown as typeof import('../src/game/diagnostics.ts') & { diagnostics: typeof diagnostics });
});

beforeEach(() => diagnostics.log.clear());

/** The Amazon standing in the camp with her Rogue, no run yet on this page: no Director. */
function inCamp(): Stand {
  const shown: Close[] = [];
  const hud = {
    closed: shown,
    tree: null as ((page: number) => void) | null,
    skillsOpen: false,
    questLogOpen: false,
    hasSkillTree: true,
    closeQuestLog() {},
    inventoryFound() {},
    banner() {},
    refuse() {},
    showCharacter(_view: unknown, actions: Close) {
      shown.push(actions);
    },
    // Closing the left panel runs its close, as hud.ts's does.
    closeCharacter() {
      shown.at(-1)?.close();
    },
    treeLine() {},
    // The weapon set's I / II (HOR-5670), drawn as the frame starts.
    weaponSet() {},
    chooseTree(_kit: unknown, _taken: number[], pick: (page: number) => void) {
      hud.tree = pick;
    },
  };
  const game = Object.create(Game.prototype) as Stand;
  Object.assign(game, {
    stateNow: 'camp',
    // As a page opens: no screen has set it yet.
    characterReturn: 'playing',
    input: { release() {}, moveVector: () => ({ x: 0, y: 0 }), pointer: { x: 0, y: 0, down: false, pressed: false } },
    // The state setter ends the Cow trip on entering the camp (HOR-2596).
    cowTrip: { stop() {} },
    hud,
    kit: { id: 'amazon' },
    camp: {},
    world: { player: { cls: 'amazon', level: 12, x: 0, y: 0 }, layer: { children: [] }, view: { halfW: 400, halfH: 300 } },
    // The screen's view as a turn carries it (HOR-7085, sampleIntent), without a Pixi application to read it off.
    runView: () => ({ halfW: 400, halfH: 300 }),
    // The run's ticks and their drawing (HOR-1649), as the constructor makes them.
    tickCarry: 0,
    drawAlpha: 1,
    heroBefore: null,
    interpolation: new Interpolation(),
    // And the intents' queue (HOR-1656).
    intents: [],
    save: { inventoryHinted: true },
    hirelings: { types: { rogue: {} } },
    xp: 0,
    level: 12,
    updated: 0,
    campFrames: 0,
    mercOf: () => ({ type: 'rogue', record: { picks: [] } }),
    mercViewOf: () => ({ base: {}, level: 12 }),
    mercGear: () => ({ worn: {}, doll: {} }),
    characterView: () => ({}),
    gearActions: () => ({}),
    putBack() {},
    // The Book read: its tree taken.
    regift: () => ({ kind: 'used' }),
    questUsed() {},
    // A frame's other work, none of it the question here.
    layout() {},
    render() {},
    displayHeld: false,
    padPicked: null,
    deathTime: null,
    frameGuard: { run: (_: string, step: () => unknown) => step() },
    purse: { running: false },
    update() {
      // The live build's first line: there's no Director to ask.
      (game.director as { ready: () => boolean }).ready();
      game.updated++;
    },
    updateCamp() {
      game.campFrames++;
    },
  });
  return game;
}

const call = (game: Stand, name: string, ...args: unknown[]) => (game[name] as (...a: unknown[]) => unknown).apply(game, args);

test("a Book of Skill read from the mercenary's panel in the camp goes back to the camp, not into play", () => {
  const game = inCamp();
  call(game, 'openMerc', 'camp');
  expect(game.state).toBe('character');
  call(game, 'readBook', 'amazon', { name: 'Book of Skill' }, []);
  // His panel gives way to the skill tree, and the tree picked reopens the hero's screen.
  expect(game.state).toBe('camp');
  game.hud.tree!(0);
  expect(game.state).toBe('character');
  game.hud.closed.at(-1)!.close();
  expect(game.state).toBe('camp');
});

test("a Book of Skill read from the hero's own screen in the camp goes back to the camp too", () => {
  const game = inCamp();
  call(game, 'openCharacter', 'camp');
  call(game, 'readBook', 'amazon', { name: 'Book of Skill' }, []);
  game.hud.tree!(0);
  game.hud.closed.at(-1)!.close();
  expect(game.state).toBe('camp');
});

test("'playing' over the camp never runs the run's frame: the camp takes its frames back, and REPORT says so", () => {
  const game = inCamp();
  game.state = 'playing';
  expect(() => call(game, 'tick', 1 / 60)).not.toThrow();
  expect(game.updated).toBe(0);
  expect(game.state).toBe('camp');
  expect(game.campFrames).toBeGreaterThan(0);
  expect(diagnostics.log.entries.map((e) => e.text)).toContain("state: 'playing' over the camp, back to the camp");
});

test("'playing' with no Director and no camp waits, noted once", () => {
  const game = inCamp();
  game.camp = null;
  game.state = 'playing';
  for (let i = 0; i < 3; i++) expect(() => call(game, 'tick', 1 / 60)).not.toThrow();
  expect(game.updated).toBe(0);
  expect(game.state).toBe('playing');
  expect(diagnostics.log.entries.filter((e) => e.text.includes('no run')).length).toBe(1);
});

test('a run with its Director plays its frame', () => {
  const game = inCamp();
  game.camp = null;
  game.director = { ready: () => true };
  game.state = 'playing';
  // A whole tick's frame (HOR-1649: a 60 Hz frame is half a tick, and plays one every other frame).
  call(game, 'tick', 1 / 30);
  expect(game.updated).toBeGreaterThan(0);
  expect(diagnostics.log.entries).toEqual([]);
});
