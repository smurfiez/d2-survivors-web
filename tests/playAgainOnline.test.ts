// PLAY AGAIN online (HOR-7693): the death screen's (and Charsi's window after it) next run takes its ticket, as the
// menu's start does. On Normal with no hero kept for it, playAgain began the run with a bare reset, so an online run
// played with no ticket and no batches: the server never heard of what it found, the first save action naming one of
// its items (boots put on, mid-run or back in the camp) was refused `gone`, and the copy, loaded again from the
// server's save, lost the items and the gold. Game's own method, on a stand-in for the rest of it.
import { beforeAll, expect, test, vi } from 'vitest';
import { NoticeBoard } from '../src/game/online/notice.ts';
import { campUpdating, startSoon } from '../src/game/online/lines.ts';
import { clockText } from '../src/game/online/notice.ts';

/** The online page the stand-in plays on (online/page.ts onlineHere), or none offline. */
let here: Record<string, unknown> | null = null;
vi.mock('../src/game/online/page.ts', async (original) => ({ ...(await original<object>()), onlineHere: () => here }));

let Game: { prototype: object };

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2s.smurfiez.com/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
});

/** The game on the death screen of a Normal run, a fresh Sorceress with no hero kept: what's called to start the next. */
function onDeathScreen() {
  const game = Object.create(Game.prototype) as Record<string, any>;
  const calls = { reset: vi.fn(), withTicket: vi.fn(), startClass: vi.fn() };
  Object.assign(game, {
    kit: { id: 'sorceress' },
    difficulty: 'normal',
    save: { version: 18, gold: 640, heroes: {}, unlocked: {}, inventoryByClass: {}, equippedByClass: {} },
    onlineRun: null,
    onlineReady: false,
    reset: calls.reset,
    withTicket: calls.withTicket,
    startClass: calls.startClass,
    takeBoughtPotions: () => {},
  });
  return { game, calls };
}

test('online, PLAY AGAIN on Normal with no hero kept asks for its ticket first, never a bare reset', () => {
  here = { client: {}, sync: {} };
  const { game, calls } = onDeathScreen();
  game.playAgain();
  expect(calls.reset).not.toHaveBeenCalled();
  expect(calls.withTicket).toHaveBeenCalledTimes(1);
  expect(calls.withTicket.mock.calls[0][0]).toEqual({ cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null });
  // Once the ticket's in (withTicket runs it), the start is the menu's (startRun), which plays it through startClass.
  game.onlineReady = true;
  game.onlineRun = { begin() {} };
  calls.withTicket.mock.calls[0][1]();
  expect(calls.startClass).toHaveBeenCalledWith(game.kit, 'normal');
  here = null;
});

test('offline, PLAY AGAIN on Normal with no hero kept starts at once, as before', () => {
  here = null;
  const { game, calls } = onDeathScreen();
  game.playAgain();
  expect(calls.reset).toHaveBeenCalledTimes(1);
  expect(calls.withTicket).not.toHaveBeenCalled();
});

// The beta, 12 Nov: PLAY AGAIN on the death screen in an online update's last minutes. The start, refused (503
// `update_soon`, or `closed` once the update shut online), hid the death screen, and its popup waited for a camp she
// wasn't in: the page stood on a dead hero with nothing to press. Now she goes to the camp, where the popup says why.
test.each([
  ['update_soon', (at: number) => ({ error: 'update_soon', update: { at, back: at + 15 * 60_000 }, now: at - 90_000 }), () => startSoon(2)],
  ['closed', (at: number) => ({ error: 'closed', update: { at, back: at + 15 * 60_000 }, now: at }), (at: number) => campUpdating(clockText(at + 15 * 60_000))],
])('online, PLAY AGAIN refused (%s) from the death screen goes to the camp, where the popup says why', async (_, body, popup) => {
  const at = Date.now();
  // What the HUD shows is read off the page's classes (Game.ts hudShown).
  vi.stubGlobal('document', { body: { classList: { contains: () => false } } });
  const runStart = vi.fn(async () => ({ status: 503, body: body(at) }));
  here = { mode: 'softcore', client: { runStart }, sync: { mode: 'softcore', newer: false, busy: false, save: { version: 18 }, version: 3, flush: async () => {} } };
  const { game } = onDeathScreen();
  const shown = vi.fn();
  const enterCamp = vi.fn();
  Object.assign(game, {
    state: 'dead',
    camp: null,
    campOn: true,
    dataHashed: 'data',
    frontend: { open: true, hide: vi.fn(), starting: vi.fn(), popup: shown },
    hud: { banner: vi.fn(), hidePause() {} },
    notices: new NoticeBoard(),
    onlineNotes: [],
    onlinePopupUp: false,
    forgeWaiting: null,
    cowTrip: { stop() {} },
    deposits: { arrive() {} },
    enterCamp,
  });
  // The game's own withTicket, not onDeathScreen's spy.
  delete game.withTicket;
  await game.withTicket({ cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null }, vi.fn());
  expect(runStart).toHaveBeenCalledTimes(1);
  // The death screen went with the start; she's taken to the camp, the popup waiting for her there.
  expect(game.frontend.hide).toHaveBeenCalled();
  expect(enterCamp).toHaveBeenCalledWith(game.kit, null, true);
  expect(shown).not.toHaveBeenCalled();
  // In the camp (enterCamp's onlineCampArrived): the popup comes up, saying why.
  Object.assign(game, { state: 'camp', camp: {}, frontend: { ...game.frontend, open: false } });
  game.onlineNext();
  expect(shown).toHaveBeenCalledTimes(1);
  expect(shown.mock.calls[0][0]).toMatchObject({ title: popup(at).title, text: popup(at).text });
  here = null;
});
