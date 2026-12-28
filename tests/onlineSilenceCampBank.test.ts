// HOR-8338: a tier run the server ends itself (its silence, a refused batch) after its boss fell left the page's run
// as it was: onlineEnded took her to the camp with the purse still running and the win still held. The camp has a world
// of its own (its clock from 0, no belt), and the next time the page hid there bankHidden banked her through the
// portal from it (win.ts winAtPortal): her kept hero's clock went to the camp's and her belt to none. Hidden while the
// next tier's ticket was asked, that bank came after the ticket's hash, and the run started from it: an honest
// Barbarian's run played from 18.48 s and an empty belt where the server's start save had
// many hours and a full one, and its replay parted at act 2's first checksum.
// Game's own methods, on a stand-in for the rest of it.
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { Belt } from '../src/game/belt.ts';

let here: Record<string, unknown> | null = null;
vi.mock('../src/game/online/page.ts', async (original) => ({ ...(await original<object>()), onlineHere: () => here }));

let Game: { prototype: object };
let meta: typeof import('../src/game/meta.ts');
let RunGold: typeof import('../src/game/runSave.ts').RunGold;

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
  meta = await import('../src/game/meta.ts');
  ({ RunGold } = await import('../src/game/runSave.ts'));
});

// The online page's save is the sync's copy, never the device's (online/page.ts).
beforeEach(() => meta.useSaveStore({ load: () => ({}) as never, write: () => {} }));
afterEach(() => meta.useSaveStore(null));

const BUILD = { level: 99, skills: [], passives: {}, banished: [], attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 }, trees: [0, 0, 0], rerolls: 0, skips: 0, banishes: 0, history: [] };
const FULL: Belt = { rows: 4, columns: [0, 1, 2, 3].map(() => ['potion', 'potion', 'potion', 'potion']) } as unknown as Belt;
/** A world as the game holds it, as far as a bank reads it. */
const world = (time: number, belt: Belt | null, more: Record<string, unknown> = {}) => ({ time, actStart: time, act: 4, belt, kills: 0, gold: 0, player: { revives: 0 }, ...more });

/** A T1190 run whose boss has fallen, the hero banked as he fell (157,348 s, her belt full), the page about to hear its end. */
function wonTierRun() {
  const save = { version: 19, gold: 0, unlocked: { barbarian: 'hell' }, inventoryByClass: {}, equippedByClass: {} } as unknown as import('../src/game/meta.ts').Save;
  const kept = { version: 1, cls: 'barbarian', difficulty: 'hell', act: 5, time: 157_348, run: { xp: 5_865_600, level: 99, pendingLevelUps: 0, pendingChests: [], buildFullAt: null, continuedAt: 157_094, pastBaal: 2 }, build: BUILD, hero: { revives: 0 }, world: { kills: 0, belt: FULL } };
  save.heroes = { barbarian: { kept: structuredClone(kept) } } as never;
  const game = Object.create(Game.prototype) as Record<string, any>;
  const purse = new RunGold();
  purse.started();
  const run = { ticket: { run: 'rAb5xyz', cls: 'barbarian' }, mode: 'softcore', over: null };
  here = { run, sync: {}, client: {} };
  /** The camp she's taken to (enterCamp): a world of its own, its clock from 0, no belt. */
  const camp = world(18.48, null);
  Object.assign(game, {
    kit: { id: 'barbarian' },
    save,
    difficulty: 'hell',
    whose: 'hero',
    stateNow: 'playing',
    input: { release() {} },
    cowTrip: { stop() {} },
    training: false,
    terrorDebug: false,
    world: world(157_348, FULL, { pastBaal: 2, terror: { tier: 1190, affixes: [] } }),
    build: BUILD,
    xp: 5_865_600,
    level: 99,
    pendingLevelUps: 0,
    slotPicks: [],
    pendingChests: [],
    buildFullAt: null,
    continuedAt: 157_094,
    redraftOwed: 0,
    tainted: false,
    purse,
    won: { kind: 'tier', at: 157_300, tier: 1190, best: 1191, open: 1192 },
    onlineRun: run,
    campOn: true,
    frontend: {},
    notices: { shut: false },
    hud: { hidePause() {} },
    onlineSay() {},
    keepLockedSeen() {},
    lockedSeen: () => ({}),
    toMenu() {
      game.world = camp;
      game.state = 'camp';
    },
  });
  return { game, run, kept };
}

test('a won tier run the server ends by its silence banks nothing from the camp the page goes to (HOR-8338)', () => {
  const { game, run, kept } = wonTierRun();
  game.onlineEnded(run, { reason: 'silence', ranked: false });
  expect(game.world.time).toBe(18.48);
  // The page hidden in the camp (another window over it), or as the next tier's ticket is asked.
  game.bankHidden();
  const now = meta.keptHero(game.save, 'barbarian');
  expect(now?.time).toBe(kept.time);
  expect(now?.world.belt).toEqual(FULL);
  expect(now?.run.pastBaal).toBe(2);
  // Nor is a run marked under way from the camp's clock: the server ended it.
  expect(game.save.underway).toBeUndefined();
});

test('so does one the server refused: the page holds no run of its own once the server ended it', () => {
  const { game, run, kept } = wonTierRun();
  game.onlineEnded(run, { reason: 'refused', ranked: false });
  game.bankHidden();
  expect(meta.keptHero(game.save, 'barbarian')?.time).toBe(kept.time);
  expect(game.purse.running).toBe(false);
  expect(game.won).toBeNull();
});
