// An online run the server ends while its start's art still loads (HOR-7704): its batches' refusal, its silence
// (the line gone on the loading screen) or another device's start. startClass went on once the art was in, into a
// fresh reset() or a saved run's, with no run open: a run the server never heard of, as HOR-7693's PLAY AGAIN played,
// whose first save action naming one of its items loaded the server's save over the copy, the items and the gold gone.
// Game's own methods, on a stand-in for the rest of it.
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';

let here: Record<string, unknown> | null = null;
vi.mock('../src/game/online/page.ts', async (original) => ({ ...(await original<object>()), onlineHere: () => here }));
/** The class's art, held till the test lets it in. */
let artIn: () => void = () => {};
vi.mock('../src/game/classes/art.ts', async (original) => ({
  ...(await original<object>()),
  loadClass: () => new Promise((done) => (artIn = () => done({ anims: { stand: {} } }))),
}));
vi.mock('../src/game/classes/gear.ts', async (original) => ({ ...(await original<object>()), loadHeroLook: async () => ({ anims: {} }), keepOnly: () => {} }));

let Game: { prototype: object };
let kitFor: (cls: string) => unknown;

function stubPage() {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
}
beforeEach(stubPage);

beforeAll(async () => {
  stubPage();
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
  ({ kitFor } = (await import('../src/game/classes/index.ts')) as unknown as { kitFor: (cls: string) => unknown });
});

/** The game as an online start's ticket came in (withTicket), about to load the run's art from the camp. */
function startingOnline() {
  const game = Object.create(Game.prototype) as Record<string, any>;
  const calls = { reset: vi.fn(), resumeRun: vi.fn(), toMenu: vi.fn(), onlineSay: vi.fn() };
  const run = { begin() {}, over: null, ticket: { run: 'r1', cls: 'sorceress' }, mode: 'softcore' };
  const page = { client: {}, sync: {}, run };
  here = page;
  Object.assign(game, {
    kit: kitFor('sorceress'),
    save: { version: 18, gold: 0, heroes: {}, unlocked: {}, inventoryByClass: {}, equippedByClass: {} },
    world: null,
    camp: null,
    campOn: true,
    frontend: { loading: (p: Promise<unknown>) => p, hide() {}, open: false },
    onlineRun: run,
    onlineReady: true,
    lookVersion: 0,
    cowTrip: { stop() {} },
    forgeSynced: {},
    syncForge: () => {},
    classArt: { start: async () => {}, keep() {} },
    build: { skills: [] },
    hud: { hidePause() {} },
    putBack() {},
    leaveCamp() {},
    trainingOnline() {},
    takeBoughtPotions() {},
    hcActBegan() {},
    keepLockedSeen() {},
    lockedSeen: () => ({}),
    ...calls,
  });
  return { game, calls, run, page };
}

test('online, a run the server ends while its art loads plays nothing: the camp says so', async () => {
  const { game, calls, run } = startingOnline();
  const starting = game.startClass(game.kit, 'normal');
  expect(game.state).toBe('loading');
  // Its first batch refused, or the line gone past its silence, on the loading screen.
  game.onlineEnded(run, { reason: 'refused', ranked: false });
  artIn();
  await starting;
  expect(calls.reset).not.toHaveBeenCalled();
  expect(calls.resumeRun).not.toHaveBeenCalled();
  expect(calls.toMenu).toHaveBeenCalledTimes(1);
  expect(calls.onlineSay).toHaveBeenCalledTimes(1);
  here = null;
});

test('online, a run still open as its art comes in starts as ever', async () => {
  const { game, calls } = startingOnline();
  const starting = game.startClass(game.kit, 'normal');
  artIn();
  await starting;
  expect(calls.reset).toHaveBeenCalledTimes(1);
  expect(calls.toMenu).not.toHaveBeenCalled();
  here = null;
});
