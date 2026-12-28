// A popup of online play's over the camp (HOR-7092): "CONNECTION LOST" after a run the server ended holds the hero
// where she stands and takes the camp's keys until its OK, while the game stays in the camp, so a tool waiting for the
// camp finds it (the replay check's clock case waited for ever while the popup set the game to 'paused'). Game's own
// methods, on a stand-in for the rest of it.
import { readFileSync } from 'node:fs';
import { beforeAll, expect, test, vi } from 'vitest';

// Her step taken as asked, with no camp map under the stand-in.
vi.mock('../src/game/camp.ts', async (original) => ({ ...(await original<object>()), slide: (_grid: unknown, x: number, y: number, dx: number, dy: number) => ({ x: x + dx, y: y + dy }) }));

/** The online page the stand-in plays on (online/page.ts onlineHere). */
let here: Record<string, any> | null = null;
vi.mock('../src/game/online/page.ts', async (original) => ({ ...(await original<object>()), onlineHere: () => here }));

let Game: { prototype: object };
let lostEnded: (locked: boolean) => { title: string };

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
  ({ lostEnded } = await import('../src/game/online/lines.ts'));
});

/** Where the frame stops: the steering's watch, with what this frame steered her. */
class Watched extends Error {
  seen: { held: boolean; want: { x: number; y: number } };
  constructor(seen: { held: boolean; want: { x: number; y: number } }) {
    super('watched');
    this.seen = seen;
  }
}

/** The hero in the online camp, a key held to walk her east, the front end hidden. */
function inCamp() {
  const popup = vi.fn();
  const game = Object.create(Game.prototype) as Record<string, any>;
  Object.assign(game, {
    stateNow: 'camp',
    cowTrip: { stop() {} },
    input: { release() {} },
    camp: { view: { grid: {}, obstacles: [] } },
    world: { time: 0, player: { x: 100, y: 100, speed: 6, life: 1, maxLife: 1 } },
    hud: { skillsOpen: false, questLogOpen: false, banner() {} },
    frontend: { open: false, popup },
    onlineNotes: [],
    onlinePopupUp: false,
    swapping: false,
    walkTarget: null,
    sampleIntent: () => ({}),
    steer: () => ({ x: 1, y: 0 }),
    watchSteering(seen: { held: boolean; want: { x: number; y: number } }) {
      throw new Watched(seen);
    },
  });
  /** One camp frame, and what it steered her. */
  const frame = () => {
    try {
      game.updateCamp(1 / 30);
    } catch (e) {
      if (e instanceof Watched) return e.seen;
      throw e;
    }
    throw new Error('the frame never steered');
  };
  return { game, popup, frame };
}

test('"CONNECTION LOST" over the camp holds the hero until OK, the game in the camp all the while', () => {
  const { game, popup, frame } = inCamp();
  game.onlineSay(lostEnded(false), { key: 'online-run-over' });
  expect(popup).toHaveBeenCalledTimes(1);
  expect(popup.mock.calls[0][0].title).toBe('CONNECTION LOST');
  expect(game.state).toBe('camp');
  expect(game.onlinePopupUp).toBe(true);
  // A key held under it walks her nowhere.
  expect(frame()).toMatchObject({ held: true, want: { x: 0, y: 0 } });
  expect(game.world.player.x).toBe(100);
  // OK: she walks again.
  popup.mock.calls[0][1]();
  expect(game.onlinePopupUp).toBe(false);
  expect(frame()).toMatchObject({ held: false, want: { x: 1, y: 0 } });
  expect(game.world.player.x).toBeGreaterThan(100);
});

test("the camp's keys go to the popup while it's up", () => {
  const source = readFileSync('src/game/Game.ts', 'utf8');
  const keys = source.slice(source.indexOf("addEventListener('keydown', (e) => {"), source.indexOf("addEventListener('keydown', (e) => {") + 600);
  // The game's own key handler stands aside before it reads a key, in the camp, while the popup is up.
  expect(keys).toContain("if (this.onlinePopupUp && this.state === 'camp') return;");
  expect(keys.indexOf('onlinePopupUp')).toBeLessThan(keys.indexOf("e.code === 'Escape'"));
});

test('a second popup waits for the first, and one left unanswered goes with the camp', () => {
  const { game, popup } = inCamp();
  game.onlineSay(lostEnded(false));
  game.frontend.open = true;
  game.onlineSay({ title: 'THE RUN DIDN\'T START', text: '' });
  expect(popup).toHaveBeenCalledTimes(1);
  game.frontend.open = false;
  popup.mock.calls[0][1]();
  expect(popup).toHaveBeenCalledTimes(2);
  expect(popup.mock.calls[1][0].title).toBe("THE RUN DIDN'T START");
  // The camp left under it (a run started over it): its hold goes with it.
  Object.assign(game.camp, { view: { remove() {} }, heroes: [], glows: new Map() });
  try {
    game.leaveCamp();
  } catch {
    // The rest of leaving the camp needs what the stand-in hasn't: the hold went first.
  }
  expect(game.onlinePopupUp).toBe(false);
});

test("her tail's replay read back only in a quiet camp: never a save replaced under a run or unsent moves", async () => {
  const kept = new Map<string, string>([['d2s:online-locked', JSON.stringify({ barbarian: 'r1' })]]);
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  const saved = { heroes: { barbarian: { level: 30 } } };
  const replace = vi.fn();
  const load = vi.fn(async () => ({ status: 200, body: { version: 9, save: saved } }));
  here = { mode: 'hardcore', run: null, client: { runState: async () => ({ status: 200, body: { open: null, locked: [] } }), load }, sync: { busy: false, replace } };
  const banner = vi.fn();
  const { game } = inCamp();
  Object.assign(game, { save: saved, onlineRun: null, onlineReady: false, hud: { ...game.hud, banner } });
  try {
    // A run under way (a start taken straight after the camp opened): nothing read, nothing replaced, still waited for.
    game.state = 'playing';
    game.onlineRun = { ticket: { run: 'r2' } };
    await game.onlineTails();
    expect([load.mock.calls.length, replace.mock.calls.length]).toEqual([0, 0]);
    expect(kept.has('d2s:online-locked')).toBe(true);
    // Moves waiting in the camp: the same.
    game.state = 'camp';
    game.onlineRun = null;
    here.sync.busy = true;
    await game.onlineTails();
    expect(replace).not.toHaveBeenCalled();
    // A quiet camp: her save read again, she lives, said in a banner.
    here.sync.busy = false;
    await game.onlineTails();
    expect(replace).toHaveBeenCalledWith(saved, 9, 'tail');
    expect(kept.has('d2s:online-locked')).toBe(false);
    expect(banner).toHaveBeenCalledWith("Your hero's last run is saved. It can play again.", 'normal', expect.anything());
  } finally {
    here = null;
  }
});

test('a run the server still holds open is no tail replayed: the camp waits, its save untouched, nothing said', async () => {
  // The page gave up on its run by its own silence (the connection cut), so the hero is waited for; the server hasn't
  // ended that run yet, so it's open there and she isn't locked yet either. That is no replay: the replay check's next
  // run started from a save read back in the middle of it, and "YOUR HERO HAS DIED" was said of a hero who lived.
  const kept = new Map<string, string>([['d2s:online-locked', JSON.stringify({ sorceress: 'r1' })]]);
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  const replace = vi.fn();
  const load = vi.fn(async () => ({ status: 200, body: { version: 9, save: { heroes: {} } } }));
  let state = { open: { run: 'r1', cls: 'sorceress' } as Record<string, unknown> | null, locked: [] as { cls: string; run: string }[] };
  here = { mode: 'hardcore', run: null, client: { runState: async () => ({ status: 200, body: state }), load }, sync: { busy: false, replace } };
  const banner = vi.fn();
  const { game, popup } = inCamp();
  Object.assign(game, { save: { heroes: { sorceress: { level: 9 } } }, onlineRun: null, onlineReady: false, hud: { ...game.hud, banner } });
  // The sync makes the copy the save it's given, as OnlineSync.replace does.
  replace.mockImplementation((save: unknown) => (game.save = save));
  try {
    await game.onlineTails();
    expect([load.mock.calls.length, replace.mock.calls.length, popup.mock.calls.length, banner.mock.calls.length]).toEqual([0, 0, 0, 0]);
    expect(kept.has('d2s:online-locked')).toBe(true);
    // The server ends it by its silence: locked, her tail waited for. Still nothing.
    state = { open: null, locked: [{ cls: 'sorceress', run: 'r1' }] };
    await game.onlineTails();
    expect(replace).not.toHaveBeenCalled();
    // Her tail replayed: unlocked, the run no longer open. Now her save is read, and she's buried: said in D2's popup.
    state = { open: null, locked: [] };
    await game.onlineTails();
    expect(replace).toHaveBeenCalledTimes(1);
    expect(popup.mock.calls.at(-1)![0].title).toBe('YOUR HERO HAS DIED');
  } finally {
    here = null;
  }
});
