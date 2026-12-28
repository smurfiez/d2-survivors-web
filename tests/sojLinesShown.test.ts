// A Stone of Jordan sold at Charsi's (HOR-406): D2's two lines, "1 Stone of Jordan Sold to Merchants" and "Diablo Walks
// the Earth", went to the HUD behind her window and ran out before it closed, so the hero never knew he was coming
// (found playing the ubers end to end, 4 Nov). They wait till no window hides the HUD, then show with Diablo's roar.
// Game's own methods, on a stand-in for the rest of it (as campStrayPlay.test.ts).
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';

const played: string[] = [];
vi.mock('../src/game/audio.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/audio.ts')>()),
  play: (key: string) => played.push(key),
  loadSounds: () => {},
}));
vi.mock('../src/game/meta.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/meta.ts')>()), writeSave: () => true }));

type Stand = Record<string, unknown> & {
  state: string;
  trade: object | null;
  world: { time: number; actStart: number };
  shown: string[];
  sojLines(lines: string[] | null): void;
  sojSale(cls: string, item: object, soj: string[] | null | undefined): void;
  releaseSojLines(): void;
};

let Game: { prototype: object };
let WALKS_LINE: string;
let soldLine: (n: number) => string;
let UNCOUNTED_LINE: string;

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
  ({ WALKS_LINE, soldLine, UNCOUNTED_LINE } = await import('../src/game/clone.ts'));
});

beforeEach(() => {
  played.length = 0;
});

/** The hero at Charsi's in the camp: her window open over the HUD. */
function atCharsis(): Stand {
  const shown: string[] = [];
  const game = Object.create(Game.prototype) as Stand;
  Object.assign(game, {
    // `state` sets stateNow, stopping the cow trip's scene on the way out of a run.
    stateNow: 'town',
    cowTrip: { stop() {} },
    trade: { only: 'store' },
    world: { time: 0, actStart: 0 },
    save: {},
    shown,
    hud: { banner: (text: string) => shown.push(text) },
  });
  return game;
}

test('the lines wait while her window is open, and show with his roar once it closes onto the camp', () => {
  const game = atCharsis();
  game.sojLines([soldLine(1), WALKS_LINE]);
  game.releaseSojLines();
  expect(game.shown).toEqual([]);
  expect(played).toEqual([]);
  // Another Stone sold while they wait counts on in them; he's still coming.
  game.sojLines([soldLine(2)]);
  game.trade = null;
  game.state = 'camp';
  game.releaseSojLines();
  expect(game.shown).toEqual([soldLine(2), WALKS_LINE]);
  expect(played).toEqual(['diablo.yell']);
  // Once.
  game.releaseSojLines();
  expect(game.shown).toHaveLength(2);
});

test("a Stone sold while he already waits only counts, and calls up no roar", () => {
  const game = atCharsis();
  game.sojLines([soldLine(3)]);
  game.trade = null;
  game.state = 'camp';
  game.releaseSojLines();
  expect(game.shown).toEqual([soldLine(3)]);
  expect(played).toEqual([]);
});

test("AUTO SELL's in a run show past the act's card, the HUD being up", () => {
  const game = atCharsis();
  Object.assign(game, { trade: null, stateNow: 'playing', world: { time: 600.5, actStart: 600 } });
  game.sojLines([soldLine(1), WALKS_LINE]);
  game.releaseSojLines();
  expect(game.shown).toEqual([]);
  game.world.time = 601;
  game.releaseSojLines();
  expect(game.shown).toEqual([soldLine(1), WALKS_LINE]);
  expect(played).toEqual(['diablo.yell']);
});

// HOR-9525: a Stone sold by a hero with no Terror tier open counts for nothing (the owner's rule, 3 Nov: "only TZ"), and
// the sale said nothing. Its one line waits behind her window as D2's do, and calls up no roar.
test('a Stone sold with no Terror tier open says it counted for nothing, once her window closes', () => {
  const game = atCharsis();
  const soj = { id: 'soj00001mhj2k000', base: 'Ring', type: 'ring', rarity: 'unique', name: 'The Stone of Jordan', level: 50, mods: [] };
  game.sojSale('amazon', soj, undefined);
  game.releaseSojLines();
  expect(game.shown).toEqual([]);
  game.trade = null;
  game.state = 'camp';
  game.releaseSojLines();
  expect(game.shown).toEqual([UNCOUNTED_LINE]);
  expect(played).toEqual([]);
  // Another item sold says nothing.
  game.sojSale('amazon', { ...soj, id: 'ring0001mhj2k000', name: 'Nagelring' }, undefined);
  game.releaseSojLines();
  expect(game.shown).toEqual([UNCOUNTED_LINE]);
});
