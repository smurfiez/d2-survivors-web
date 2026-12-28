// HOR-1245: the desktop app's game page died under its window (out of memory, a crash in Chromium) and the window
// stayed black and deaf until the player quit and started the app again; its "processes gone" line went with the quit.
// Electron reloads nothing by itself: the main process noted the death (desktop/main.ts watchProcesses) and did no more.
// Now the game's page is loaded again after a death, and a page that keeps dying is left alone rather than reloaded in
// a loop.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { PageCrashes, RELOAD_LIMIT, RELOAD_WINDOW_MS } from '../desktop/pageGone.ts';

describe('the game page gone (HOR-1245)', () => {
  test('a page that crashed, ran out of memory or was killed is loaded again', () => {
    const crashes = new PageCrashes();
    expect(crashes.gone('crashed', 0)).toBe(true);
    expect(crashes.gone('oom', 60_000)).toBe(true);
    expect(crashes.gone('killed', 200_000)).toBe(true);
  });

  test('a clean exit (the window closing, the app quitting) is no crash', () => {
    expect(new PageCrashes().gone('clean-exit', 0)).toBe(false);
  });

  test(`a page dying ${RELOAD_LIMIT + 1} times within ${RELOAD_WINDOW_MS / 1000} s is left alone, and reloaded again once that has passed`, () => {
    const crashes = new PageCrashes();
    for (let i = 0; i < RELOAD_LIMIT; i++) expect(crashes.gone('crashed', i * 1000)).toBe(true);
    expect(crashes.gone('crashed', RELOAD_LIMIT * 1000)).toBe(false);
    expect(crashes.gone('crashed', RELOAD_WINDOW_MS + 1000)).toBe(true);
  });

  test("the main process answers the game page's death by loading it again", () => {
    // Electron's main process can't run under Node: its handler is read as written.
    const main = readFileSync('desktop/main.ts', 'utf8');
    const handler = main.slice(main.indexOf("app.on('render-process-gone'"), main.indexOf('// The peaks'));
    expect(handler).toContain('pageCrashes.gone(details.reason');
    expect(handler).toContain('playGame()');
    expect(handler).toContain("startsWith('app://game/')");
  });
});
