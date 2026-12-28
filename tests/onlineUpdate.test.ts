// An online update as the game says it (HOR-7716; the owner, 11 Nov: "good communication. clear messages."): the
// notice's board (online/notice.ts: a warning at 10, 5 and 1 minutes, each once, the shut, online open again, the
// player's own clock), the Game's banners and popups before, during and after, the shut's popup dropped once online is
// open again (it sent players to the main menu from an open server), and every line in Korean. Game's own methods, on a
// stand-in for the rest of it.
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { campUpdating, ONLINE_BACK, RUN_UPDATING, runKeptUpdating, startSoon, tooManyRuns, updateCountdown, updateIn, updatingCountdown, UPDATING_TITLE, BACK_TITLE } from '../src/game/online/lines.ts';
import { clockText, minutesTo, NoticeBoard, readNotice } from '../src/game/online/notice.ts';
import type { OnlineNotice } from '../src/game/online/api.ts';
import { Notices } from '../src/game/notices.ts';

const MINUTE = 60_000;
/** The server's clock in these tests; the device's runs 90 s ahead of it. */
const SERVER = Date.UTC(2026, 10, 11, 20, 0, 0);
const AHEAD = 90_000;
const notice = (n: Partial<OnlineNotice>, now = SERVER): OnlineNotice => ({ shut: false, update: null, line: null, now, ...n });

describe("the notice's board", () => {
  test('warns at 10, 5 and 1 minutes, each once, saying the minutes left as first heard within each', () => {
    const board = new NoticeBoard();
    const update = { at: SERVER + 12 * MINUTE, back: SERVER + 27 * MINUTE };
    const at = (left: number) => board.heard(notice({ update }, update.at - left * MINUTE), update.at - left * MINUTE + AHEAD);
    expect(at(12)).toEqual([]);
    expect(at(9.5)).toEqual([{ kind: 'warn', minutes: 10 }]);
    expect(at(8)).toEqual([]);
    expect(at(3)).toEqual([{ kind: 'warn', minutes: 3 }]);
    expect(at(2)).toEqual([]);
    expect(at(0.5)).toEqual([{ kind: 'warn', minutes: 1 }]);
    expect(at(0.2)).toEqual([]);
    // Its time passed and not shut yet: nothing more.
    expect(at(-1)).toEqual([]);
  });

  test('says the shut once, with when online is back in the device clock, and online open again once', () => {
    const board = new NoticeBoard();
    const update = { at: SERVER, back: SERVER + 15 * MINUTE };
    expect(board.heard(notice({ shut: true, update }), SERVER + AHEAD)).toEqual([{ kind: 'shut', update: true, back: SERVER + 15 * MINUTE + AHEAD }]);
    expect(board.updating).toBe(true);
    expect(board.heard(notice({ shut: true, update }), SERVER + AHEAD + MINUTE)).toEqual([]);
    // A batch's answer with no notice: open, nothing coming.
    expect(board.heard(null)).toEqual([{ kind: 'open', update: true }]);
    expect(board.heard(null)).toEqual([]);
    expect(board.shut).toBe(false);
    // The owner's own shut and open: no update said.
    expect(board.heard(notice({ shut: true }))).toEqual([{ kind: 'shut', update: false, back: null }]);
    expect(board.heard(notice({}))).toEqual([{ kind: 'open', update: false }]);
  });

  test('reads a shut answer, a batch notice and GET /v1/notice alike; times in the player clock', () => {
    const update = { at: SERVER, back: SERVER + 15 * MINUTE };
    expect(readNotice({ error: 'closed', update, now: SERVER }, 0, true)).toEqual({ shut: true, update, line: null, now: SERVER });
    expect(readNotice({ shut: false, update: null, line: { en: 'a', ko: 'b' }, now: SERVER })).toEqual({ shut: false, update: null, line: { en: 'a', ko: 'b' }, now: SERVER });
    expect(readNotice({ error: 'not_found' })).toBeNull();
    expect(readNotice(undefined)).toBeNull();
    // Rounded up to the next 5 minutes, in this device's own clock (its time zone).
    expect(clockText(new Date(2026, 10, 11, 21, 11).getTime())).toBe('21:15');
    expect(clockText(new Date(2026, 10, 11, 9, 0).getTime())).toBe('09:00');
    expect(minutesTo(SERVER + 90_000, SERVER)).toBe(2);
    expect(minutesTo(SERVER - 1000, SERVER)).toBe(1);
  });
});

// HOR-9147 (the owner, 5 Dec): from the announcement until online opens again, one line at the top of every screen.
describe("the countdown line, from the notice's board", () => {
  const update = { at: SERVER + 10 * MINUTE, back: SERVER + 25 * MINUTE };
  /** The board as a page hears the notice `left` ms before the update, the device 90 s ahead of the server. */
  const heard = (left: number, n: Partial<OnlineNotice> = { update }) => {
    const board = new NoticeBoard();
    board.heard(notice(n, update.at - left), update.at - left + AHEAD);
    return board;
  };

  test("ticks in minutes and seconds from the notice's time, moved by the server's clock", () => {
    const board = heard(7 * MINUTE + 42_000);
    // Read at the same moment it was heard (the device's clock), and a second and a half later.
    const local = update.at - 7 * MINUTE - 42_000 + AHEAD;
    expect(board.countdown(local)).toEqual({ text: 'ONLINE UPDATE IN 7:42', red: false });
    expect(board.countdown(local + 1500)).toEqual({ text: 'ONLINE UPDATE IN 7:41', red: false });
    expect(board.countdown(local + 7 * MINUTE + 37_000)).toEqual({ text: 'ONLINE UPDATE IN 0:05', red: true });
    expect(heard(65 * MINUTE).countdown(update.at - 65 * MINUTE + AHEAD)?.text).toBe('ONLINE UPDATE IN 65:00');
  });

  test('turns red in the last 2 minutes, when new runs are refused', () => {
    const board = heard(3 * MINUTE);
    const local = update.at - 3 * MINUTE + AHEAD;
    expect(board.countdown(local + MINUTE - 1000)).toEqual({ text: 'ONLINE UPDATE IN 2:01', red: false });
    expect(board.countdown(local + MINUTE)).toEqual({ text: 'ONLINE UPDATE IN 2:00', red: true });
    expect(board.countdown(local + 2 * MINUTE + 30_000)).toEqual({ text: 'ONLINE UPDATE IN 0:30', red: true });
  });

  test('while shut, or past its time and not shut yet, says when online is back in the device clock', () => {
    const back = clockText(update.back + AHEAD);
    expect(heard(0, { shut: true, update }).countdown(update.at + AHEAD)).toEqual({ text: `ONLINE IS UPDATING · back at about ${back}`, red: true });
    expect(heard(10_000).countdown(update.at + AHEAD + 5000)).toEqual({ text: `ONLINE IS UPDATING · back at about ${back}`, red: true });
    expect(heard(0, { shut: true, update: { at: update.at, back: null } }).countdown(update.at + AHEAD)).toEqual({ text: 'ONLINE IS UPDATING · back in a few minutes', red: true });
  });

  test("goes away once online opens, and shows nothing for an owner's shut, no update or no notice (offline)", () => {
    const board = heard(0, { shut: true, update });
    board.heard(null, update.at + 5 * MINUTE);
    expect(board.countdown(update.at + 5 * MINUTE)).toBeNull();
    // Opened with the notice not cleared yet: that update counts down nothing again.
    const lingering = heard(0, { shut: true, update });
    lingering.heard(notice({ update }, update.at + 5 * MINUTE), update.at + 5 * MINUTE + AHEAD);
    expect(lingering.countdown(update.at + 5 * MINUTE + AHEAD)).toBeNull();
    expect(heard(0, { shut: true }).countdown()).toBeNull();
    expect(heard(5 * MINUTE, {}).countdown()).toBeNull();
    // Offline play never hears a notice.
    expect(new NoticeBoard().countdown()).toBeNull();
  });

  test('every countdown line reads in Korean, Simplified and Traditional Chinese, the time carried over', () => {
    const tables = [ko, zh, zhTW].map((table) => new Translator([table as Record<string, string>]));
    for (const t of tables) {
      for (const line of [updateCountdown(462), updatingCountdown('13:30'), updatingCountdown(null)]) expect(t.translate(line), line).toMatch(/[가-힣一-鿿]/);
      expect(t.translate(updateCountdown(462))).toContain('7:42');
      expect(t.translate(updatingCountdown('13:30'))).toContain('13:30');
    }
  });
});

describe('the lines, in English and Korean', () => {
  const korean = new Translator([ko as Record<string, string>]);
  const hangul = /[가-힣]/;
  test('each is the ticket’s words, and each has its Korean, the numbers and the time carried over', () => {
    expect(updateIn(10)).toBe('Online update in 10 minutes. Finish your run or SAVE AND EXIT: your hero is kept.');
    expect(startSoon(2).text).toBe("Online update in 2 minutes. New runs can start once it's done.");
    expect(campUpdating('21:15')).toMatchObject({ title: 'ONLINE IS UPDATING', text: 'Back at about 21:15. Your hero is safe on the server. Offline play is open meanwhile.' });
    expect(RUN_UPDATING).toBe('Online is updating. Your run goes on and is kept: play it out.');
    expect(runKeptUpdating('21:15')).toEqual({ title: 'ONLINE IS UPDATING', text: 'Your run is kept. Online is back at about 21:15.' });
    expect(ONLINE_BACK).toBe('Online is back, with a new version. RELOAD to play it.');
    const lines = [updateIn(10), updateIn(1), startSoon(2).text, startSoon(1).text, UPDATING_TITLE, BACK_TITLE, campUpdating('21:15').text, campUpdating(null).text, RUN_UPDATING, runKeptUpdating('09:05').text, runKeptUpdating(null).text, ONLINE_BACK];
    for (const line of lines) expect(korean.translate(line), line).toMatch(hangul);
    expect(korean.translate(campUpdating('21:15').text)).toContain('21:15');
    expect(korean.translate(runKeptUpdating('09:05').text)).toContain('09:05');
    expect(korean.translate(updateIn(5))).toContain('5분');
    // A start refused for short runs (HOR-7772's red team, round 3): the wait carried over.
    expect(tooManyRuns(25).text).toBe('Too many short runs this hour. Your hero can start a new run in 25 minutes.');
    for (const line of [tooManyRuns(25).text, tooManyRuns(1).text]) expect(korean.translate(line), line).toMatch(hangul);
    expect(korean.translate(tooManyRuns(25).text)).toContain('25분');
  });
});

/** The page's classes: what the HUD's banners show under. */
const classes = new Set<string>();
const page = () => ({
  style: {},
  classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c), toggle() {}, contains: (c: string) => classes.has(c) },
  appendChild() {},
  addEventListener() {},
  setAttribute() {},
});
beforeEach(() => {
  classes.clear();
  vi.stubGlobal('document', { getElementById: () => null, createElement: page, body: page(), documentElement: page(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
});

let Game: { prototype: object };
beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
});

/** The game on an online page, away from the camp (its popups wait for it), or in a run (`run`). */
function online(run = false) {
  const game = Object.create(Game.prototype) as Record<string, any>;
  const banner = vi.fn();
  Object.assign(game, {
    stateNow: run ? 'playing' : 'menu',
    camp: null,
    frontend: { open: true, popup: vi.fn() },
    hud: { banner, hidePause() {} },
    notices: new NoticeBoard(),
    onlineNotes: [],
    onlinePopupUp: false,
    onlineRun: run ? { mode: 'softcore', ticket: { run: 'r1', cls: 'sorceress' } } : null,
    forgeWaiting: null,
  });
  const notes = () => (game.onlineNotes as { note: { title: string; text: string }; ways: { key?: string; okLabel?: string } }[]).map((n) => ({ key: n.ways.key, title: n.note.title, text: n.note.text, okLabel: n.ways.okLabel }));
  return { game, banner, notes };
}

describe('the game says it', () => {
  test('before: the warnings as banners, in the camp and in a run', () => {
    const { game, banner } = online(true);
    game.onlineNotice(notice({ update: { at: SERVER + 10 * MINUTE, back: SERVER + 25 * MINUTE } }));
    expect(banner).toHaveBeenCalledWith(updateIn(10), 'rare', { key: 'online-update', ms: 10_000, hold: true });
  });

  // HOR-9147 (the owner, 5 Dec): the countdown line says it over every menu, so a warning heard under one is said
  // there, once, and the next run's batches don't say it again.
  test('a warning heard in a menu or under an end screen is said once, in the warning colour, and not again', () => {
    const { game, banner } = online(true);
    const update = { at: SERVER + 10 * MINUTE, back: SERVER + 25 * MINUTE };
    classes.add('frontend-open');
    game.onlineNotice(notice({ update }, SERVER + 0.5 * MINUTE));
    classes.delete('frontend-open');
    classes.add('no-run');
    game.onlineNotice(notice({ update }, SERVER + 1.5 * MINUTE));
    classes.clear();
    game.onlineNotice(notice({ update }, SERVER + 2.5 * MINUTE));
    expect(banner.mock.calls).toEqual([[updateIn(10), 'rare', { key: 'online-update', ms: 10_000, hold: true }]]);
  });

  test("a held warning stays its whole time over a busy run's banners, and is the last to give way", () => {
    vi.useFakeTimers();
    vi.stubGlobal('addEventListener', () => {});
    vi.stubGlobal('window', globalThis);
    // A DOM just big enough for the column: nodes in a list, the box with no height of its own (only the count fits).
    type Node = { className: string; classList: { add(c: string): void; toggle(): void }; texts: string[]; remove(): void; append(...n: unknown[]): void };
    const shown: Node[] = [];
    const node = (): Node => {
      const n: Node = { className: '', classList: { add() {}, toggle() {} }, texts: [], remove: () => void shown.splice(shown.indexOf(n) >>> 0, shown.includes(n) ? 1 : 0), append: (...lines) => n.texts.push(...(lines as string[])) };
      return n;
    };
    vi.stubGlobal('document', { createElement: node });
    const root = { clientHeight: 0, append: (n: Node) => shown.push(n), querySelector: () => null, replaceChildren() {}, classList: { toggle() {}, add() {}, remove() {} }, style: {}, offsetParent: null };
    const column = new Notices(root as unknown as HTMLElement, (line) => line.text as unknown as HTMLElement);
    const up = () => shown.map((n) => n.texts.join(' '));
    column.push([{ text: updateIn(5), tone: 'normal' }], { key: 'online-update', ms: 10_000, hold: true });
    // A Terror run's loot and elites, one a second: four more banners, more than the column holds.
    for (const text of ['Shako', 'Champions arrive', 'Stone of Jordan', 'Grand Charm']) {
      vi.advanceTimersByTime(1000);
      column.push([{ text, tone: text === 'Champions arrive' ? 'unique' : 'rare' }]);
    }
    expect(up()).toContain(updateIn(5));
    vi.advanceTimersByTime(5000);
    expect(up()).toContain(updateIn(5));
    // Its 10 s over, it goes.
    vi.advanceTimersByTime(1500);
    expect(up()).not.toContain(updateIn(5));
    vi.useRealTimers();
  });

  test('during, a run: a banner once, and its end while shut says it is kept and when online is back', () => {
    const { game, banner, notes } = online(true);
    const now = Date.now();
    const update = { at: now, back: now + 15 * MINUTE };
    game.onlineNotice(notice({ shut: true, update }, now));
    game.onlineNotice(notice({ shut: true, update }, now));
    expect(banner.mock.calls.filter(([text]) => text === RUN_UPDATING)).toHaveLength(1);
    expect(notes()).toEqual([]);
    // The run ends (Save and Exit) while shut: the camp's popup, the same key as the shut's.
    const run = game.onlineRun;
    game.onlineEnded(run, { reason: 'quit', ranked: false });
    expect(notes()).toEqual([{ key: 'online-closed', title: UPDATING_TITLE, text: runKeptUpdating(clockText(now + 15 * MINUTE)).text, okLabel: undefined }]);
  });

  test('during, the camp and the menus: the popup with when online is back; a start refused in the last 2 minutes says why', () => {
    const { game, notes } = online();
    const now = Date.now();
    game.onlineNotice(notice({ shut: true, update: { at: now, back: now + 15 * MINUTE } }, now));
    expect(notes()).toEqual([{ key: 'online-closed', title: UPDATING_TITLE, text: campUpdating(clockText(now + 15 * MINUTE)).text, okLabel: undefined }]);
    const other = online();
    void other.game.onlineTicketRefused('sorceress', { refused: 'update_soon', update: { at: SERVER + 90_000, back: null }, now: SERVER });
    expect(other.notes()).toEqual([{ key: 'online-start', title: startSoon(2).title, text: startSoon(2).text, okLabel: undefined }]);
    // Too many short runs in the hour (HOR-7772): why, and the wait from the server's retryAfter, for that refusal alone.
    const third = online();
    void third.game.onlineTicketRefused('sorceress', { refused: 'too_many_runs', retryAfter: 1_441 });
    expect(third.notes()).toEqual([{ key: 'online-start', title: tooManyRuns(25).title, text: tooManyRuns(25).text, okLabel: undefined }]);
  });

  test('after: the shut popup still waiting is dropped, and online back is said once, with RELOAD', () => {
    const { game, notes } = online();
    // A camp action refused while shut (the sync's trouble), its popup waiting for the camp.
    game.onlineShutAnswer({ error: 'closed', update: { at: SERVER, back: SERVER + 15 * MINUTE }, now: SERVER });
    expect(notes().map((n) => n.key)).toEqual(['online-closed']);
    game.onlineNotice(notice({}));
    expect(notes()).toEqual([{ key: 'online-back', title: BACK_TITLE, text: ONLINE_BACK, okLabel: 'RELOAD' }]);
    game.onlineNotice(notice({}));
    expect(notes()).toHaveLength(1);
  });

  test("the owner's shut and open: the closed popup, dropped once open, and no new version said", () => {
    const { game, notes } = online();
    game.onlineNotice(notice({ shut: true }));
    expect(notes().map((n) => [n.key, n.title])).toEqual([['online-closed', 'ONLINE PLAY IS CLOSED']]);
    game.onlineNotice(notice({}));
    expect(notes()).toEqual([]);
  });
});
