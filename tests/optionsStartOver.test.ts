// HOR-1221: Options regrouped as D2's own option pages are, SOUND OPTIONS and VIDEO OPTIONS, then the game's own on
// GAME OPTIONS, then CONTROLLER: five lines on its first page, no page over six, every setting still reached, and a
// line whose label doesn't say what it does says it on one line under the menu.
// HOR-1220: START OVER, two deliberate steps in D2's popup (what is lost and that a save code keeps a copy; then "Are
// you sure?") wipe the save through meta.ts startOver, which keeps the old one aside; NO or CANCEL at either step changes
// nothing. HOR-7547: it left GAME OPTIONS for SAVES, on PLAY OFFLINE's screen, all offline save management in one place;
// an online page reaches no wipe.
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { START_OVER, START_OVER_CONFIRM } from '../src/game/betaNote.ts';
import { withStartOver } from '../src/game/frontend/betaNote.ts';
import { optionRows, type OptionsPage, type OptionsPlace } from '../src/game/frontend/optionRows.ts';
import type { Context } from '../src/game/frontend/screens.ts';
import type { Screen } from '../src/game/frontend/surface.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { BEFORE_FRESH_START_KEY, hasProgress, loadSave, startOver, writeSave, type Save } from '../src/game/meta.ts';

vi.mock('../src/game/audio.ts', async (actual) => ({ ...(await actual<typeof import('../src/game/audio.ts')>()), play: () => {} }));

const SAVE_KEY = 'd2-survivors/save/v1';
/** A save with progress: gold, a rank and a best time. */
const OLD = { version: 8, gold: 4200, ranks: { damage: 2 }, bestTimes: { normal: 1500, nightmare: 0, hell: 0 } };

const MENU: OptionsPlace = { inGame: false, updates: false, files: true };
const APP: OptionsPlace = { inGame: false, updates: true, files: false };
const RUN: OptionsPlace = { inGame: true, updates: false, files: true };
const APP_RUN: OptionsPlace = { inGame: true, updates: true, files: false };
const labels = (page: OptionsPage, where: OptionsPlace) => optionRows(page, where).map((row) => row.label);
/** Every line a player reaches from the first page, one page down. */
const reachable = (where: OptionsPlace) => optionRows('main', where).flatMap((row) => [row.label, ...(row.page ? labels(row.page, where) : [])]);

describe("Options' pages (HOR-1221)", () => {
  test("the first page is D2's: SOUND OPTIONS, VIDEO OPTIONS, then the game's own, KEYBOARD (HOR-5672), CONTROLLER and PREVIOUS MENU", () => {
    for (const where of [MENU, APP, RUN, APP_RUN]) expect(labels('main', where)).toEqual(['SOUND OPTIONS', 'VIDEO OPTIONS', 'GAME OPTIONS', 'KEYBOARD', 'CONTROLLER', 'PREVIOUS MENU']);
    // The pad harness's way to CONTROLLER (tools/harness/pad.ts): two up from SOUND OPTIONS wraps to it.
    const first = labels('main', MENU);
    expect(first[(0 - 2 + first.length) % first.length]).toBe('CONTROLLER');
  });

  test('every setting is still reached, each where a player looks for it', () => {
    const before = ['SOUND', 'MUSIC', 'MUTE', 'SKILL EFFECTS', 'SHOW ITEMS', 'AUTO STATS', 'LANGUAGE', 'GAME FILES', 'CONTROLLER'];
    expect(reachable(MENU)).toEqual(expect.arrayContaining(before));
    // The desktop app's UPDATES, named for what it does now.
    expect(reachable(APP)).toEqual(expect.arrayContaining([...before.filter((l) => l !== 'GAME FILES'), 'AUTO UPDATE']));
    expect(labels('sound', MENU)).toEqual(['SOUND', 'MUSIC', 'MUTE', 'PREVIOUS MENU']);
    // SUMMONS and MERCENARY under SKILL EFFECTS (HOR-8666).
    expect(labels('video', MENU)).toEqual(['SKILL EFFECTS', 'SUMMONS', 'MERCENARY', 'SHOW ITEMS', 'STAT RANGES', 'SHOW DAMAGE', 'WEATHER', 'PREVIOUS MENU']);
    // LOOT FILTER under AUTO STATS, in AUTO SELL's place (HOR-1265, HOR-1641), PULL LOOT under it (HOR-8113), AUTO
    // OPEN CHESTS under that, AUTO SWAP (HOR-6746) and AUTO POTION after it.
    // START OVER is SAVES' since HOR-7547: no line of Options' wipes the save, anywhere.
    expect(labels('game', MENU)).toEqual(['AUTO STATS', 'LOOT FILTER', 'PULL LOOT', 'AUTO OPEN CHESTS', 'AUTO SWAP', 'AUTO POTION', 'LANGUAGE', 'GAME FILES', 'PREVIOUS MENU']);
    expect(labels('game', APP)).toEqual(['AUTO STATS', 'LOOT FILTER', 'PULL LOOT', 'AUTO OPEN CHESTS', 'AUTO SWAP', 'AUTO POTION', 'LANGUAGE', 'AUTO UPDATE', 'PREVIOUS MENU']);
    for (const where of [MENU, APP, RUN, APP_RUN]) expect(reachable(where)).not.toContain('START OVER');
  });

  test('no page has more than six lines, wherever it opens, but GAME OPTIONS nine and VIDEO OPTIONS eight', () => {
    // AUTO UPDATE is the desktop app's and GAME FILES the website's (canImport is false on its app:// page): never both
    // on one page, so with LOOT FILTER (HOR-1641), PULL LOOT (HOR-8113), AUTO OPEN CHESTS, AUTO SWAP (HOR-6746) and
    // AUTO POTION GAME OPTIONS has nine at most, spaced as the desktop app's VIDEO OPTIONS (screens.ts).
    for (const where of [MENU, APP, RUN, APP_RUN]) {
      for (const page of ['main', 'sound', 'video', 'game'] as const) expect(optionRows(page, where).length, `${page}`).toBeLessThanOrEqual(page === 'game' ? 9 : page === 'video' ? 8 : 6);
    }
  });

  test("the desktop app's VIDEO OPTIONS alone has a ninth, FULL SCREEN (HOR-4486)", () => {
    for (const where of [APP, APP_RUN]) {
      const app = { ...where, fullScreen: true };
      expect(optionRows('video', app).length).toBe(9);
      for (const page of ['main', 'sound', 'game'] as const) expect(optionRows(page, app).length, `${page}`).toBeLessThanOrEqual(page === 'game' ? 9 : 6);
    }
  });

  test('over a run, nothing that reloads or leaves the page', () => {
    expect(labels('game', RUN)).toEqual(['AUTO STATS', 'LOOT FILTER', 'PULL LOOT', 'AUTO OPEN CHESTS', 'AUTO SWAP', 'AUTO POTION', 'PREVIOUS MENU']);
    expect(labels('game', APP_RUN)).toEqual(['AUTO STATS', 'LOOT FILTER', 'PULL LOOT', 'AUTO OPEN CHESTS', 'AUTO SWAP', 'AUTO POTION', 'AUTO UPDATE', 'PREVIOUS MENU']);
  });

  test('a line whose label needs it says what it does, on one short line, in Korean too', () => {
    const translator = new Translator([ko as Record<string, string>]);
    const hinted = new Map<string, string>();
    for (const page of ['main', 'sound', 'video', 'game'] as const) for (const row of optionRows(page, { inGame: false, updates: true, files: true })) if (row.hint) hinted.set(row.label, row.hint);
    expect([...hinted.keys()].sort()).toEqual(['AUTO OPEN CHESTS', 'AUTO POTION', 'AUTO STATS', 'AUTO SWAP', 'AUTO UPDATE', 'GAME FILES', 'GAME OPTIONS', 'LOOT FILTER', 'MERCENARY', 'PULL LOOT', 'SHOW DAMAGE', 'SHOW ITEMS', 'SKILL EFFECTS', 'STAT RANGES', 'SUMMONS', 'WEATHER']);
    for (const [label, hint] of hinted) {
      // A short line: about 30 of font16's letters; AUTO UPDATE, the desktop app's alone, up to 40.
      expect(hint.length, hint).toBeLessThanOrEqual(label === 'AUTO UPDATE' ? 40 : 30);
      expect(translator.translate(hint), hint).not.toBe(hint);
    }
  });
});

describe("START OVER's confirmation (HOR-1220)", () => {
  test('says what is lost and that a save code from SAVES keeps a copy, and reads in Korean', () => {
    for (const lost of ['hero', 'item', 'gold', "Charsi's rank", 'Terror tier', 'best time']) expect(START_OVER.text).toContain(lost);
    expect(START_OVER.text).toMatch(/export a save code from SAVES first/);
    expect(START_OVER_CONFIRM.text).toMatch(/can't be undone/);
    const translator = new Translator([ko as Record<string, string>]);
    for (const text of [...Object.values(START_OVER), ...Object.values(START_OVER_CONFIRM)]) expect(translator.translate(text), text).not.toBe(text);
  });

  const context = { surface: {}, manifest: { buttons: { wide: ['w', 'wd'], medium: ['m', 'md'] } } } as unknown as Context;
  const key = (code: string) => ({ code }) as KeyboardEvent;
  const setup = () => {
    const under: Screen = { draw: () => {}, key: () => true };
    const no = vi.fn();
    const yes = vi.fn();
    let shown: Screen | null = null;
    const screen = withStartOver(context, under, { no, yes }, (next) => (shown = next));
    return { under, no, yes, screen, shown: () => shown };
  };
  /** The arrows onto the popup's YES (START OVER), under NO (CANCEL), and Enter on it. */
  const pickYes = (screen: Screen) => {
    screen.key!(key('ArrowDown'), 0);
    screen.key!(key('ArrowDown'), 0);
    screen.key!(key('Enter'), 0);
  };

  test('Enter or Esc on the first step is NO: the page is given back and nothing is wiped', () => {
    for (const code of ['Enter', 'Escape']) {
      const { under, no, yes, screen, shown } = setup();
      screen.key!(key(code), 0);
      expect(no).toHaveBeenCalledTimes(1);
      expect(yes).not.toHaveBeenCalled();
      expect(shown()).toBe(under);
    }
  });

  test('YES asks "Are you sure?", where Enter or Esc is CANCEL and nothing is wiped', () => {
    for (const code of ['Enter', 'Escape']) {
      const { under, no, yes, screen, shown } = setup();
      pickYes(screen);
      const confirm = shown()!;
      expect(confirm).not.toBe(under);
      confirm.key!(key(code), 0);
      expect(no).toHaveBeenCalledTimes(1);
      expect(yes).not.toHaveBeenCalled();
      expect(shown()).toBe(under);
    }
  });

  test('START OVER on the second step starts over, once', () => {
    const { yes, screen, shown } = setup();
    pickYes(screen);
    pickYes(shown()!);
    expect(yes).toHaveBeenCalledTimes(1);
  });
});

/** A stand-in for the page's DOM, enough for SAVES' dialog (saveTransfer.ts): its nodes, their text and their clicks. */
class Node {
  children: Node[] = [];
  className = '';
  textContent = '';
  hidden = false;
  onclick: (() => void) | null = null;
  style: Record<string, string> = {};
  readonly tagName: string;
  constructor(tagName: string) {
    this.tagName = tagName;
  }
  readonly classList = {
    set: new Set<string>(),
    add: (...names: string[]) => names.forEach((n) => this.classList.set.add(n)),
    remove: (...names: string[]) => names.forEach((n) => this.classList.set.delete(n)),
    toggle: (name: string, on?: boolean) => ((on ?? !this.classList.set.has(name)) ? this.classList.set.add(name) : this.classList.set.delete(name)),
    contains: (name: string) => this.classList.set.has(name),
  };
  append(...nodes: Node[]) {
    this.children.push(...nodes);
  }
  setAttribute() {}
  addEventListener() {}
  /** Every node under this one, itself first. */
  all(): Node[] {
    return [this, ...this.children.flatMap((child) => child.all())];
  }
}

let IMPORT_REFUSED = '';

describe("SAVES' START OVER (HOR-7547: the owner moved it from GAME OPTIONS)", () => {
  const dialog = async (startOver?: () => void, replace: (save: Save) => boolean | void = () => {}) => {
    const body = new Node('body');
    vi.stubGlobal('document', { createElement: (name: string) => new Node(name), body });
    vi.stubGlobal('addEventListener', () => {});
    vi.stubGlobal('removeEventListener', () => {});
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 Chrome/130.0' });
    const { SaveTransfer } = await import('../src/game/saveTransfer.ts');
    IMPORT_REFUSED = (await import('../src/game/saveTransfer.ts')).IMPORT_REFUSED;
    const transfer = new SaveTransfer({ current: () => loadSave('sorceress'), replace, ...(startOver && { startOver }) });
    const views = body.all().filter((node) => node.className.includes('transfer-view'));
    const startButtons = (view: Node) => view.all().filter((node) => node.tagName === 'button' && node.textContent === 'Start over');
    return { transfer, views, startButtons };
  };

  test("under Export and Import in Softcore's SAVES, and in Hardcore's, which has only why it has no codes", async () => {
    const { views, startButtons } = await dialog(() => {});
    // The main view, the replace's confirmation, Hardcore's: START OVER in the first and the last.
    expect(views.map((view) => startButtons(view).length)).toEqual([1, 0, 1]);
    const main = views[0].all().map((node) => node.textContent);
    expect(main.indexOf('Start over')).toBeGreaterThan(main.indexOf('Import'));
    expect(main).toContain('Wipes your progress for good');
  });

  // HOR-8266: on a full browser store the imported save was refused, SAVES said "Save imported." all the same, and
  // every reload went back to the save it had replaced.
  test('an import storage refused is said so, never "Save imported."', async () => {
    const said = async (stored: boolean | void) => {
      const { transfer } = await dialog(undefined, () => stored);
      const view = transfer as unknown as { pending: Save | null; replace(): void; message: Node };
      view.pending = loadSave('sorceress');
      view.replace();
      return view.message;
    };
    const refused = await said(false);
    expect(refused.textContent).toBe(IMPORT_REFUSED);
    expect(refused.className).toContain('error');
    expect(new Translator([ko as Record<string, string>]).translate(IMPORT_REFUSED)).not.toBe(IMPORT_REFUSED);
    expect((await said(true)).textContent).toBe('Save imported.');
    expect((await said(undefined)).textContent).toBe('Save imported.');
  });

  test('pressed, SAVES closes and the wipe is asked for, D2\'s two questions to come', async () => {
    const startOver = vi.fn();
    const { transfer, views, startButtons } = await dialog(startOver);
    const closed = vi.spyOn(transfer, 'close');
    startButtons(views[0])[0].onclick!();
    expect(closed).toHaveBeenCalled();
    expect(startOver).toHaveBeenCalledTimes(1);
  });

  test('none where SAVES has no front end to ask with (the plain class select, the plain page)', async () => {
    const { views, startButtons } = await dialog();
    expect(views.flatMap(startButtons)).toEqual([]);
  });

  test("an online page reaches no wipe: no SAVES, the fresh start's offer never due, its START OVER refused", () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain("// Online the server holds the only copy: no export or import (the design, section 1).\n    if (onlineHere()) return;");
    expect(game).toContain('due: () => !onlineHere() && !offerAnswered && freshStartDue(');
    expect(game).toContain('offerAnswered = true;\n          if (onlineHere()) return;\n          startFresh(game?.save);');
    // SAVES asks through the front end alone; PLAY OFFLINE from an online page goes back to offline play first.
    expect(game).toContain('...(this.frontend && { startOver: () => this.frontend?.askStartOver() }),');
    expect(readFileSync('src/game/frontend/index.ts', 'utf8')).toContain('offline: () => (actions.online?.account ? actions.online.offline() : this.surface.show(offlineScreen(this.context))),');
  });
});

describe('the wipe and the copy kept aside (meta.ts startOver)', () => {
  test('wipes every hero, gold, rank and best time, keeping the stored save aside untouched', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(OLD));
    const before = localStorage.getItem(SAVE_KEY);
    expect(startOver()).toBe(true);
    expect(localStorage.getItem(BEFORE_FRESH_START_KEY)).toBe(before);
    const save = loadSave('sorceress');
    expect(hasProgress(save)).toBe(false);
    expect(save.gold).toBe(0);
    expect(save.ranks).toEqual({});
    expect(save.bestTimes).toEqual({ normal: 0, nightmare: 0, hell: 0 });
  });

  test('START OVER again before anything is played keeps the first copy, not an empty one', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(OLD));
    const before = localStorage.getItem(SAVE_KEY);
    startOver();
    // The page loads again, as after the reload, and the player starts over once more at once.
    writeSave(loadSave('sorceress'));
    startOver();
    expect(localStorage.getItem(BEFORE_FRESH_START_KEY)).toBe(before);
  });

  test('START OVER after playing on keeps that newer save aside instead', () => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(OLD));
    startOver();
    const save = loadSave('sorceress');
    save.gold = 900;
    writeSave(save);
    const played = localStorage.getItem(SAVE_KEY);
    startOver();
    expect(localStorage.getItem(BEFORE_FRESH_START_KEY)).toBe(played);
    expect(loadSave('sorceress').gold).toBe(0);
  });
});
