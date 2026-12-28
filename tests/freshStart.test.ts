// HOR-1053: the offer of a fresh start shows once, over the main menu, to a player whose save is from before it and holds
// progress; never to a new player, an empty save, an imported one, or a page a tool drives. NO turns it down for good; YES
// asks again, and START OVER wipes the save, keeping the old one aside. Enter and Esc take the safe way each time.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { automated, freshStartDeclined, freshStartDue } from '../src/game/betaNote.ts';
import { withFreshStart } from '../src/game/frontend/betaNote.ts';
import type { Context } from '../src/game/frontend/screens.ts';
import type { Screen } from '../src/game/frontend/surface.ts';
import { BEFORE_FRESH_START_KEY, hasProgress, loadSave, readSaveCode, saveCode, startOver, writeSave } from '../src/game/meta.ts';

vi.mock('../src/game/audio.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/audio.ts')>()), play: () => {} }));

const SAVE_KEY = 'd2-survivors/save/v1';
const PLAYER = false;
/** A save from before HOR-1053: gold, a rank and a best time, and no word of the offer. */
const OLD = { version: 8, gold: 4200, ranks: { damage: 2 }, bestTimes: { normal: 1500, nightmare: 0, hell: 0 } };

beforeEach(() => localStorage.clear());

describe('the offer of a fresh start', () => {
  test('is never due now, not even for a save from before it with progress (HOR-1409), nor once turned down', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(OLD));
    const save = loadSave('sorceress');
    expect(hasProgress(save)).toBe(true);
    expect(freshStartDue(save, PLAYER)).toBe(false);
    freshStartDeclined(save);
    expect(freshStartDue(save, PLAYER)).toBe(false);
    writeSave(save);
    expect(freshStartDue(loadSave('barbarian'), PLAYER)).toBe(false);
  });

  test('is never due for a new player, nor once they have played on', () => {
    const save = loadSave('sorceress');
    expect(freshStartDue(save, PLAYER)).toBe(false);
    save.gold = 900;
    writeSave(save);
    expect(freshStartDue(loadSave('sorceress'), PLAYER)).toBe(false);
  });

  test('is never due for a stored save with nothing in it', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 8, gold: 0 }));
    expect(freshStartDue(loadSave('sorceress'), PLAYER)).toBe(false);
  });

  test('is never due on a page a tool drives', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(OLD));
    expect(freshStartDue(loadSave('sorceress'), true)).toBe(false);
    // Headless Chrome, as every harness, video and perf tool runs it.
    expect(automated({ webdriver: true }, '')).toBe(true);
    // The tools' knobs: ?god (every tool, the desktop app's D2S_QUERY too), the harness's ?carry and ?replay.
    expect(automated({ webdriver: false }, '?class=sorceress&god&t=30')).toBe(true);
    expect(automated({}, '?class=paladin&difficulty=nightmare&carry=modest')).toBe(true);
    expect(automated({}, '?class=amazon&replay')).toBe(true);
    // A player: a plain page, or a shared ?class= link (the offer waits for the menu after that run).
    expect(automated({ webdriver: false }, '')).toBe(false);
    expect(automated(undefined, '?class=sorceress')).toBe(false);
  });

  test('whatever the save says of it, it stays undue, and the save still loads (HOR-1409)', () => {
    for (const odd of ['yes', 1, {}, false, null]) {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ ...OLD, freshStartOffered: odd }));
      expect(freshStartDue(loadSave('sorceress'), PLAYER)).toBe(false);
    }
  });

  test("a save code doesn't carry it: the import turns it down instead (Game.transferSave)", async () => {
    const save = loadSave('sorceress');
    expect(save.freshStartOffered).toBe(true);
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && read.save.freshStartOffered).toBeUndefined();
  });

  test('START OVER wipes the save, keeps the old one aside, and is never offered again', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(OLD));
    const before = localStorage.getItem(SAVE_KEY);
    expect(startOver()).toBe(true);
    expect(localStorage.getItem(BEFORE_FRESH_START_KEY)).toBe(before);
    const save = loadSave('sorceress');
    expect(hasProgress(save)).toBe(false);
    expect(save.gold).toBe(0);
    expect(freshStartDue(save, PLAYER)).toBe(false);
  });
});

describe('the offer over the main menu', () => {
  const context = { surface: {}, manifest: { buttons: { wide: ['w', 'wd'], medium: ['m', 'md'] } } } as unknown as Context;
  const key = (code: string) => ({ code }) as KeyboardEvent;
  const setup = () => {
    const keys: string[] = [];
    const under: Screen = { draw: () => {}, key: (e) => (keys.push(e.code), true) };
    const no = vi.fn();
    const yes = vi.fn();
    let shown: Screen | null = null;
    const screen = withFreshStart(context, under, { no, yes }, (next) => (shown = next));
    return { under, keys, no, yes, screen, shown: () => shown };
  };

  test('Enter is NO: turned down once, the menu given back, and nothing reaches PLAY behind it', () => {
    const { under, keys, no, yes, screen, shown } = setup();
    expect(screen.key!(key('KeyQ'), 0)).toBe(false);
    expect(screen.key!(key('Enter'), 0)).toBe(true);
    expect(no).toHaveBeenCalledTimes(1);
    expect(yes).not.toHaveBeenCalled();
    expect(shown()).toBe(under);
    expect(keys).toEqual([]);
  });

  test('Esc is NO too', () => {
    const { no, screen } = setup();
    screen.key!(key('Escape'), 0);
    expect(no).toHaveBeenCalledTimes(1);
  });

  test('YES asks again, where Enter is CANCEL', () => {
    const { under, no, yes, screen, shown } = setup();
    // The arrows pick YES, under NO.
    screen.key!(key('ArrowDown'), 0);
    screen.key!(key('ArrowDown'), 0);
    screen.key!(key('Enter'), 0);
    expect(no).not.toHaveBeenCalled();
    const confirm = shown()!;
    expect(confirm).not.toBe(under);
    confirm.key!(key('Enter'), 0);
    expect(no).toHaveBeenCalledTimes(1);
    expect(yes).not.toHaveBeenCalled();
    expect(shown()).toBe(under);
  });

  test('START OVER on the confirmation starts over', () => {
    const { yes, screen, shown } = setup();
    screen.key!(key('ArrowDown'), 0);
    screen.key!(key('ArrowDown'), 0);
    screen.key!(key('Enter'), 0);
    const confirm = shown()!;
    confirm.key!(key('ArrowDown'), 0);
    confirm.key!(key('ArrowDown'), 0);
    confirm.key!(key('Enter'), 0);
    expect(yes).toHaveBeenCalledTimes(1);
  });
});
