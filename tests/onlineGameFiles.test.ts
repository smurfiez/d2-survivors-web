// HOR-8373 (and HOR-8391): the desktop app's online start refused for game data the server has no simulation for (426
// build_old, why no_simulation) said "A NEW BUILD IS OUT ... restart", which no restart changed: the player's extraction
// was the trouble (files from an earlier build or install, or a modded install). It now says to extract the game files
// again, with RE-EXTRACT opening the setup screen's re-extraction (preload.ts d2app.reextract), and that online play
// needs an unmodded Diablo II, in English and Korean. Game's own method, on a stand-in for the rest of it, on an app://
// page.
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';
import { CAMP_APP_FILES, CAMP_OLD_APP } from '../src/game/online/lines.ts';

let Game: { prototype: object };
const reextract = vi.fn(async () => {});
beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  // The desktop app's page (ownFiles/moved.ts IN_APP reads it as the module loads).
  vi.stubGlobal('location', new URL('app://game/play/index.html'));
  vi.stubGlobal('d2app', { reextract });
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
});
afterAll(() => void vi.unstubAllGlobals());

/** The game in the app's menus, its popups waiting for the camp. */
function inApp() {
  const game = Object.create(Game.prototype) as Record<string, any>;
  Object.assign(game, { stateNow: 'menu', camp: null, frontend: { open: true, popup: vi.fn() }, hud: { banner: vi.fn(), hidePause() {} }, onlineNotes: [], onlinePopupUp: false, onlineRun: null, forgeWaiting: null });
  const notes = () => game.onlineNotes as { note: { title: string; text: string }; ways: { key?: string; okLabel?: string; cancel?: string; ok?: () => void } }[];
  return { game, notes };
}

describe("the desktop app's online start refused for its game files", () => {
  test('says to extract them again, and RE-EXTRACT opens the re-extraction', async () => {
    const { game, notes } = inApp();
    await game.onlineTicketRefused('sorceress', { refused: 'build_old', why: 'no_simulation' });
    expect(notes()).toHaveLength(1);
    const [{ note, ways }] = notes();
    expect(note).toEqual(CAMP_APP_FILES);
    expect(note.title).not.toBe(CAMP_OLD_APP.title);
    expect(ways).toMatchObject({ key: 'online-build', okLabel: 'RE-EXTRACT', cancel: 'CANCEL' });
    ways.ok!();
    expect(reextract).toHaveBeenCalledTimes(1);
  });

  test('a start refused for an old build still says a new build is out', async () => {
    const { game, notes } = inApp();
    await game.onlineTicketRefused('sorceress', { refused: 'build_old' });
    expect(notes().map((n) => n.note)).toEqual([CAMP_OLD_APP]);
  });

  test('every line of it reads in Korean', () => {
    const korean = new Translator([ko as Record<string, string>]);
    for (const line of [CAMP_APP_FILES.title, CAMP_APP_FILES.text, ...(CAMP_APP_FILES.lines ?? []).map((l) => l.text), 'RE-EXTRACT']) expect(korean.translate(line), line).toMatch(/[가-힣]/);
  });
});
