// HOR-8286: one way to leave an endgame level, the same online. Each mode's portals (exitPortals.ts) are taken only by a
// press on one (Game.pressExit) or the pad's interact, through the command door as `exitPortal`, so the act's log holds
// the press and its replay takes the same portal at the same moment (The Siege's first, HOR-8155, as `siegeDoor`, which
// a log of its runs may still hold). Played here on a bare Game: the page's press logged by the door, then a replay
// pressing the log's command alone, each mode's way taken alike. And in a lockstep run the portals are the world's
// (their places from the run's view and the hero alone, their gates missiles the checksum counts), whatever this page's
// art or text scale.
import { Container, Texture, TextureSource } from 'pixi.js';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { plainFields } from '../src/game/checksum.ts';
import type { Command } from '../src/game/commands.ts';
import { knowPortalSheets, Portal } from '../src/game/portal.ts';
import { timeLockstep } from '../src/game/timings.ts';
import type { World } from '../src/game/types.ts';

// The labels as a sprite of the text's own width at the page's text scale: Node has no canvas to draw font16 on.
const text = vi.hoisted(() => ({ scale: 1 }));
vi.mock('../src/game/worldText.ts', () => ({
  worldTextScale: () => text.scale,
  worldLabel: (words: string, _color: string, maxWidth?: number) => {
    const width = Math.min(words.length * 8, maxWidth ?? Infinity) * text.scale;
    const label = new Container() as Container & { destroyed: boolean; width: number; height: number };
    Object.defineProperty(label, 'width', { value: width });
    Object.defineProperty(label, 'height', { value: 16 * text.scale });
    return label;
  },
}));

// Where D2's blue Town Portal's own art isn't in, the red one's through a hue filter, a WebGL program Node can't build:
// drawn only.
vi.mock('pixi.js', async (actual) => ({
  ...(await actual<typeof import('pixi.js')>()),
  ColorMatrixFilter: class {
    hue() {}
  },
}));

const { ExitPortalsView } = await import('../src/game/exitPortals.ts');

type Bare = Record<string, any>;
let Game: { prototype: object };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
});
afterEach(() => {
  timeLockstep(false);
  text.scale = 1;
});

/** The portals as a stand-in: where a press lands is the index it names. */
const exitsOf = (count: number) => ({
  portals: Array.from({ length: count }, (_, i) => ({ x: i * 100, y: 0 })),
  under: (x: number) => (x >= 0 && x < count * 100 ? Math.floor(x / 100) : -1),
  nearest: () => 0,
  remove: vi.fn(),
  arm: vi.fn(),
});

/** Each portal's waypoint row (Game.ts clearing.rows): the "Terror N+1" ones the offers' 0, 1, 2 in order. */
const rowsOf = (ways: string[]) => {
  let next = 0;
  return ways.map((way) => (way === 'next' ? next++ : undefined));
};

/** A press at (x, 0) landing on nothing but the portals (Intent.hit, as the page's screen hit-tests it). */
const pressAt = (x: number, hit: Record<string, unknown> = { none: true }) => ({ press: { x, y: 0 }, move: { x: 0, y: 0 }, hit });

/**
 * A bare Game standing at a level's end in `mode`, its portals open: on the page (its door logging into `log`) or as
 * its replay (no log of its own). What each way does is noted in `done`, in order.
 */
function atEnd(mode: 'pit' | 'siege' | 'craft', ways: string[], replaying: boolean) {
  const log: Command[] = [];
  const done: string[] = [];
  const tails: number[] = [];
  const note = (what: string) => () => void done.push(what);
  const game = Object.create(Game.prototype) as Bare;
  const world = {
    time: 50,
    player: { x: 0, y: 0 },
    pickups: [],
    terror: { tier: 7 },
    ...(mode === 'siege' && { siege: { acts: 1 } }),
    ...(mode === 'craft' && { craft: { won: true } }),
  };
  Object.assign(game, {
    stateNow: 'playing',
    camp: null,
    world,
    kit: { id: 'sorceress' },
    input: { release() {} },
    cowTrip: { stop() {} },
    hud: { noticesClearOf() {}, banner() {} },
    // A Pit tier's "Terror N+1" portals each the waypoint's row of its offer, in order (HOR-9240).
    clearing: { exits: exitsOf(ways.length), ways, rows: rowsOf(ways), siege: [{ act: 1 }, { act: 2, thief: 30 }, { act: 4 }] },
    inputLog: replaying ? null : { command: (c: Command) => void log.push(JSON.parse(JSON.stringify(c))) },
    passOver: { at: -1, commands: [] },
    loggedInReplay: null,
    terrorDebug: false,
    holdExitWay: false,
    tierDone: null as { tier: number; open: number } | null,
    // The act's log ends (HOR-8345): noted, and on the page the commands it holds by then, its tail.
    finishInputLog() {
      done.push('log ended');
      tails.push(log.length);
      return null;
    },
    // What each way leads to, noted.
    tierVictory() {
      this.stateNow = 'dead';
      this.tierDone = { tier: 7, open: 8 };
      done.push('run ended');
    },
    siegeExit: note('siege: home'),
    siegeDoor: (i: number) => void done.push(`siege: door ${i}`),
    toMenu: note('camp'),
    nextRows: () => [0, 1, 2],
    backToTerror: note('waypoint'),
    startAt: (_kit: unknown, start: unknown) => void done.push(`start ${JSON.stringify(start)}`),
  });
  return { game, log, done, tails };
}

/** The page presses portal `index`; its replay presses the log's commands: both note the same ways, the same order. */
function pressAndReplay(mode: 'pit' | 'siege' | 'craft', ways: string[], index: number) {
  const page = atEnd(mode, ways, false);
  // The first press arms it (HOR-8738), no command; the second goes through.
  expect(page.game.pressExit(pressAt(index * 100 + 10))).toBe(false);
  expect(page.log).toEqual([]);
  expect(page.game.pressExit(pressAt(index * 100 + 10))).toBe(true);
  expect(page.log).toEqual([{ game: 'exitPortal', args: [index] }]);
  const replay = atEnd(mode, ways, true);
  for (const c of page.log) replay.game.replayCommand(c);
  expect(replay.done).toEqual(page.done);
  return page;
}

describe('each mode’s portals, pressed on the page and in its replay (HOR-8286)', () => {
  test('the Pit: the blue one home, "Terror N+1" into the next tier at once, "Replay Terror N" the tier again', () => {
    const ways = ['home', 'next', 'replay'];
    expect(pressAndReplay('pit', ways, 0).done).toEqual(['log ended', 'run ended', 'camp']);
    expect(pressAndReplay('pit', ways, 1).done).toEqual(['log ended', 'run ended', 'start {"kind":"terror","offer":0}']);
    expect(pressAndReplay('pit', ways, 2).done).toEqual(['log ended', 'run ended', 'start {"kind":"replay","tier":7}']);
  });

  test('the Pit: a "Terror N+1" by each offer, each starting its own row; the replay last on a climb (HOR-9240)', () => {
    const ways = ['home', 'next', 'next', 'next', 'replay'];
    for (const row of [0, 1, 2]) expect(pressAndReplay('pit', ways, row + 1).done).toEqual(['log ended', 'run ended', `start {"kind":"terror","offer":${row}}`]);
    expect(pressAndReplay('pit', ways, 4).done).toEqual(['log ended', 'run ended', 'start {"kind":"replay","tier":7}']);
    // A row that may no longer start as she goes through: the camp's waypoint instead, nothing spent.
    const page = atEnd('pit', ways, false);
    page.game.nextRows = () => [0, 1];
    page.game.command('exitPortal', 3);
    expect(page.done).toEqual(['log ended', 'run ended', 'waypoint']);
  });

  test("the Pit's run ends at the same press in a replay that would show fewer red ones (its replay row's facts the page's)", () => {
    for (const [ways, x] of [
      [['home', 'next', 'replay'], 210],
      // The fourth red one, past three offers (HOR-9240).
      [['home', 'next', 'next', 'next', 'replay'], 410],
    ] as const) {
      const page = atEnd('pit', [...ways], false);
      page.game.pressExit(pressAt(x));
      page.game.pressExit(pressAt(x));
      const replay = atEnd('pit', ['home', 'next'], true);
      for (const c of page.log) replay.game.replayCommand(c);
      expect(replay.done.slice(0, 2)).toEqual(['log ended', 'run ended']);
      expect(replay.game.stateNow).toBe('dead');
    }
    // Past the most a tier's end opens, nothing.
    const past = atEnd('pit', ['home', 'next'], true);
    past.game.replayCommand({ game: 'exitPortal', args: [5] });
    expect(past.done).toEqual([]);
  });

  test('The Siege: the blue one home, each red one its own act; a portal it never had does nothing', () => {
    const ways = ['home', 'door', 'door', 'door'];
    expect(pressAndReplay('siege', ways, 0).done).toEqual(['log ended', 'siege: home']);
    expect(pressAndReplay('siege', ways, 2).done).toEqual(['siege: door 1']);
    const replay = atEnd('siege', ways, true);
    replay.game.replayCommand({ game: 'exitPortal', args: [4] });
    expect(replay.done).toEqual([]);
    // A log of its runs from before (siegeDoor) is taken as it was.
    const old = atEnd('siege', ways, true);
    old.game.replayCommand({ game: 'siegeDoor', args: [3] });
    expect(old.done).toEqual(['siege: door 2']);
  });

  test('Tools of the Trade: the blue one to the camp, "Again" into another craft', () => {
    const ways = ['home', 'again'];
    expect(pressAndReplay('craft', ways, 0).done).toEqual(['camp']);
    expect(pressAndReplay('craft', ways, 1).done).toEqual(['start {"kind":"craft"}']);
  });

  test('a press off the portals is no command, and none is taken twice: the first ends the level', () => {
    const page = atEnd('pit', ['home', 'next'], false);
    expect(page.game.pressExit(pressAt(900))).toBe(false);
    page.game.pressExit(pressAt(110));
    page.game.pressExit(pressAt(110));
    page.game.command('exitPortal', 0);
    expect(page.done).toEqual(['log ended', 'run ended', 'start {"kind":"terror","offer":0}']);
  });

  test('a portal asks a second press, and loot under the press is the loot\'s (HOR-8738, a player on the beta)', () => {
    const page = atEnd('siege', ['home', 'door', 'door', 'door'], false);
    const first = pressAt(210);
    expect(page.game.pressExit(first)).toBe(false);
    // Armed: "Click again to enter" over its label; the turn plays without the press, so she doesn't walk off to it.
    expect(page.game.clearing.exits.arm).toHaveBeenLastCalledWith(2, 'Click again to enter');
    expect(first.press).toBeUndefined();
    // A press off the portals lets it go: the next press on it arms it again, none goes through.
    expect(page.game.pressExit(pressAt(900))).toBe(false);
    expect(page.game.clearing.exits.arm).toHaveBeenLastCalledWith(null, '');
    expect(page.game.pressExit(pressAt(210))).toBe(false);
    // Another portal's press arms that one instead.
    expect(page.game.pressExit(pressAt(110))).toBe(false);
    expect(page.game.clearing.exits.arm).toHaveBeenLastCalledWith(1, 'Click again to enter');
    // Loot lying in a portal's box: the press is the loot's, and it lets the armed one go.
    const onLoot = pressAt(110, { item: 0 });
    expect(page.game.pressExit(onLoot)).toBe(false);
    expect(onLoot.press).toEqual({ x: 110, y: 0 });
    expect(page.game.pressExit(pressAt(110))).toBe(false);
    expect(page.log).toEqual([]);
    // The second press on the armed one goes through; a touch screen's words are its own.
    expect(page.game.pressExit(pressAt(110))).toBe(true);
    expect(page.log).toEqual([{ game: 'exitPortal', args: [1] }]);
    const touch = atEnd('pit', ['home', 'next'], false);
    touch.game.pressExit({ ...pressAt(110), touch: true });
    expect(touch.game.clearing.exits.arm).toHaveBeenLastCalledWith(1, 'Tap again to enter');
  });

  test("a tool's hold (driver.ts endPortal): the run ends through the portal, its way waits for the tool", () => {
    const page = atEnd('pit', ['home', 'next'], false);
    page.game.holdExitWay = true;
    page.game.command('exitPortal', 1);
    expect(page.done).toEqual(['log ended', 'run ended']);
    page.game.heldWay();
    expect(page.done).toEqual(['log ended', 'run ended', 'start {"kind":"terror","offer":0}']);
  });
  // HOR-8345: a portal that ends the run takes the floor's gold and chests as it ends it. Its press must be in the act's
  // tail before the end goes (its checksum, its save), as SAVE AND EXIT's `leave` is (leaveRun), or the replay never
  // presses it, never takes the floor, and the honest run is refused for the gold it claimed. A held way (a tool's) or
  // one that starts the next run came too late for the end.
  test('a portal that ends the run ends the act’s log first, its press in the tail; a Siege door and the craft’s leave it to their way (HOR-8345)', () => {
    for (const index of [0, 1, 2]) {
      const page = pressAndReplay('pit', ['home', 'next', 'replay'], index);
      expect(page.done.slice(0, 2)).toEqual(['log ended', 'run ended']);
      // The press itself is in the tail the end goes with.
      expect(page.tails).toEqual([1]);
    }
    const home = pressAndReplay('siege', ['home', 'door'], 0);
    expect(home.done).toEqual(['log ended', 'siege: home']);
    expect(home.tails).toEqual([1]);
    // A door's travel ends the act's log itself (Game.travel); The Smith's fall ended the craft's (craftWon).
    expect(pressAndReplay('siege', ['home', 'door'], 1).done).toEqual(['siege: door 0']);
    expect(pressAndReplay('craft', ['home', 'again'], 0).done).toEqual(['camp']);
  });
});

/** scenery.json's red portal and its swirl, as the extraction has them (portalLockstep.test.ts), and the blue one's (HOR-8286). */
const SHEETS = {
  redportal: { directions: 1, framesPerDirection: 30, frameWidth: 46, frameHeight: 90, originX: 23, originY: 85, fps: 19.53125, blend: 'normal' as const, loopStart: 15, loopEnd: 29, light: { radius: 19, color: 16742520 } },
  'redportal.glow': { directions: 1, framesPerDirection: 30, frameWidth: 204, frameHeight: 204, originX: 101, originY: 139, fps: 19.53125, blend: 'add' as const, loopStart: 15, loopEnd: 29 },
  blueportal: { directions: 1, framesPerDirection: 30, frameWidth: 46, frameHeight: 90, originX: 23, originY: 85, fps: 19.53125, blend: 'normal' as const, loopStart: 15, loopEnd: 29, light: { radius: 19, color: 7895295 } },
  'blueportal.glow': { directions: 1, framesPerDirection: 30, frameWidth: 188, frameHeight: 202, originX: 93, originY: 141, fps: 19.53125, blend: 'add' as const, loopStart: 15, loopEnd: 29 },
};

function picture(info: (typeof SHEETS)[keyof typeof SHEETS]) {
  const source = new TextureSource({ width: info.frameWidth, height: info.frameHeight });
  return {
    frames: [Array.from({ length: info.framesPerDirection }, () => new Texture({ source }))],
    directions: 1,
    framesPerDirection: info.framesPerDirection,
    anchorX: info.originX / info.frameWidth,
    anchorY: info.originY / info.frameHeight,
    fps: info.fps,
    blend: info.blend,
    loop: [info.loopStart, info.loopEnd] as [number, number],
    explosion: null,
    overlay: null,
    light: 'light' in info ? info.light : null,
  };
}

/**
 * A run's world round a hero at (0, 0) on a desktop's view (D2's 800×600), the portals' pictures loaded on this page or not:
 * `art` the red one's, `blue` the blue one's (an extraction from before HOR-8286 has the red one's alone).
 */
function runWorld(art: boolean, blue = art): World {
  const pictures = (names: (keyof typeof SHEETS)[]) => Object.fromEntries(names.map((n) => [n, picture(SHEETS[n])]));
  return {
    time: 0,
    layer: new Container(),
    player: { x: 0, y: 0, radius: 12, stillFor: 1 },
    view: { halfW: 400, halfH: 300 },
    missiles: [],
    art: { missiles: { ...(art ? pictures(['redportal', 'redportal.glow']) : {}), ...(blue ? pictures(['blueportal', 'blueportal.glow']) : {}) } },
  } as unknown as World;
}

/** Where on a grid round its foot a press lands on it, as a string of 0 and 1 (portalLockstep.test.ts). */
function footprint(portal: Portal) {
  let marks = '';
  for (let dy = -110; dy <= 20; dy += 5) for (let dx = -40; dx <= 40; dx += 4) marks += portal.under(portal.x + dx, portal.y + dy) ? '1' : '0';
  return marks;
}

function missilesSum(world: World) {
  const out: string[] = [String(world.missiles.length)];
  plainFields({ num: (v) => void out.push(String(v)), str: (s) => void out.push(String(s)) }, world.missiles, 3);
  return out.join(',');
}

describe('in a lockstep run the portals are the world’s (HOR-8157, HOR-8286)', () => {
  test("the same gates in the same places with this page's art or without, at any text scale", () => {
    knowPortalSheets(SHEETS);
    timeLockstep(true);
    const reds = [
      { text: 'Terror 8', color: 'white' as const },
      { text: 'Replay Terror 7', color: 'white' as const },
    ];
    const page = runWorld(true);
    text.scale = 1.6;
    const pageView = new ExitPortalsView(page, reds, { x: 40, y: -120 }, (p) => p, true);
    const replay = runWorld(false);
    text.scale = 1;
    const replayView = new ExitPortalsView(replay, reds, { x: 40, y: -120 }, (p) => p, true);
    expect(page.missiles).toHaveLength(6);
    expect(missilesSum(replay)).toBe(missilesSum(page));
    expect(replayView.portals.map((p) => [p.x, p.y])).toEqual(pageView.portals.map((p) => [p.x, p.y]));
    expect(replayView.smithAt).toEqual(pageView.smithAt);
    // A press on a gate lands on the same portal in both.
    for (const [i, p] of pageView.portals.entries()) {
      expect(pageView.under(p.x, p.y - 40)).toBe(i);
      expect(replayView.under(p.x, p.y - 40)).toBe(i);
    }
  });
});

describe("the blue portal is D2's Town Portal, played as the red one (HOR-8286)", () => {
  test("drawn in its own art where it's in, no filter; the red one's turned blue where it isn't", () => {
    knowPortalSheets(SHEETS);
    const own = runWorld(true);
    new Portal(own, 0, 150, false, { blue: true });
    expect(own.missiles.map((m) => m.anim)).toEqual([own.art.missiles.blueportal, own.art.missiles['blueportal.glow']]);
    expect(own.missiles.every((m) => !m.sprite.filters?.length)).toBe(true);
    expect(own.missiles[0].anim.light?.color).toBe(SHEETS.blueportal.light.color);
    // An extraction from before it: the red art, turned blue.
    const older = runWorld(true, false);
    new Portal(older, 0, 150, false, { blue: true });
    expect(older.missiles.map((m) => m.anim)).toEqual([older.art.missiles.redportal, older.art.missiles['redportal.glow']]);
    expect(older.missiles.every((m) => m.sprite.filters?.length === 1)).toBe(true);
  });

  test('in a lockstep run the same missiles and footprint with its art, the red art alone, or none', () => {
    knowPortalSheets(SHEETS);
    timeLockstep(true);
    const worlds = [runWorld(true), runWorld(true, false), runWorld(false), runWorld(false, true)];
    const portals = worlds.map((w) => new Portal(w, 0, 150, false, { blue: true }));
    for (const w of worlds) expect(w.missiles).toHaveLength(2);
    for (const w of worlds) expect(missilesSum(w)).toBe(missilesSum(worlds[0]));
    for (const p of portals) expect(footprint(p)).toBe(footprint(portals[0]));
    // And as the red one's.
    const red = runWorld(true);
    expect(footprint(new Portal(red, 0, 150))).toBe(footprint(portals[0]));
    expect(missilesSum(red)).toBe(missilesSum(worlds[0]));
  });
});

// HOR-8808 (a player on Discord, live 20261130.1): where The Smith fell by one of the River of Flame's lava pools, the
// blue portal could open in the lava (clearSpot keeps it off props and wells, not the craft's pools), the hero stopped
// at its edge; and after the fall the Esc menu and SAVE AND EXIT still said the item would be lost.
describe('Tools of the Trade where The Smith fell (HOR-8808)', () => {
  /** A pool near the craft's start, wide enough that a portal BLUE_NEAR from a hero by its edge lands in it. */
  async function widePool(seed: number) {
    const { poolOf } = await import('../src/game/craftRun.ts');
    for (let cx = -3; cx <= 3; cx++) for (let cy = -3; cy <= 3; cy++) {
      const pool = poolOf(seed, { x: 0, y: 0 }, cx, cy);
      if (pool && pool.r > 110) return pool;
    }
    throw new Error('no wide pool');
  }

  /** A bare Game at the craft's end, the hero at `hero` where The Smith fell: its portals as openExits opens them. */
  function craftExits(hero: { x: number; y: number }, seed: number) {
    knowPortalSheets(SHEETS);
    const world = runWorld(true) as World & Bare;
    Object.assign(world.player, hero);
    Object.assign(world, { pickups: [], craft: { state: { seed }, origin: { x: 0, y: 0 }, won: true } });
    const game = Object.create(Game.prototype) as Bare;
    Object.assign(game, {
      world,
      won: null,
      clearing: { at: 0, x: hero.x, y: hero.y, portal: null, portalAt: 0, told: 0 },
      scenery: { openSpot: (x: number, y: number) => ({ x, y }) },
      hud: { banner() {}, bannerLines() {}, noticesClearOf() {} },
      exitReds: () => ({ labels: [{ text: 'Craft Again', color: 'white' }], ways: ['again'] }),
    });
    game.openExits();
    return { world, portals: game.clearing.exits.portals as Portal[] };
  }

  test('no portal opens in a lava pool, the hero able to stand at each; the same spots every time', async () => {
    const { inPool } = await import('../src/game/craftRun.ts');
    const seed = 12345;
    const pool = await widePool(seed);
    let raw = 0;
    // By the pool's edge on each side: the blue portal BLUE_NEAR up or down the screen from her lies over the lava.
    for (const side of [-1, 1]) {
      const hero = { x: pool.x, y: pool.y + (side * (pool.r + 40)) / 2 };
      const craft = { state: { seed }, origin: { x: 0, y: 0 } } as Parameters<typeof inPool>[0];
      if (inPool(craft, hero.x, hero.y - side * 100)) raw++;
      const { world, portals } = craftExits(hero, seed);
      for (const p of portals) expect(inPool(craft, p.x, p.y, world.player.radius)).toBe(false);
      // Placed from the world alone: again, the same.
      expect(craftExits(hero, seed).portals.map((p) => [p.x, p.y])).toEqual(portals.map((p) => [p.x, p.y]));
    }
    // The case that bit: a spot laid by the hero alone lay in the pool.
    expect(raw).toBeGreaterThan(0);
  });

  test('after the fall, leaving says nothing of the item lost; before it, it does', async () => {
    const { freshSave } = await import('../src/game/meta.ts');
    const game = Object.create(Game.prototype) as Bare;
    Object.assign(game, {
      world: { craft: { won: undefined } },
      won: null,
      training: false,
      save: freshSave(false, 0),
      runSaver: { act: 0 },
      purse: { running: false },
    });
    expect(game.saveNote()).toMatch(/item and the essences spent on it are lost/);
    expect(game.exitWarning()?.title).toBe('Leave the craft?');
    game.world.craft.won = true;
    expect(game.saveNote()).not.toMatch(/lost/);
    expect(game.exitWarning()?.title).not.toBe('Leave the craft?');
  });
});
