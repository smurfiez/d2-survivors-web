// HOR-8775: the desktop app's PLAY ONLINE asks for Ko-fi now and then (the owner, 29 Nov): never on the first press,
// then at most once every 3 days, 30 days after KO-FI; never on the website, never where storage is refused, and only
// from the main menu's stone (PLAY ONLINE opening on its own never asks). DISMISS is the safe way, Enter's and Esc's.
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { KOFI, KOFI_ASK, KOFI_ASK_GAP, KOFI_ASK_KEY, KOFI_ASK_THANKED, kofiAskDue, kofiAskPress, kofiThanked, openKofi } from '../src/game/frontend/kofiAsk.ts';

const NOW = Date.UTC(2026, 10, 29, 12);
const HOUR = 60 * 60 * 1000;

function storage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('the first press never asks, and makes the next press due', () => {
  expect(kofiAskPress(null, NOW)).toEqual({ show: false, store: String(NOW) });
  expect(kofiAskPress(String(NOW), NOW + 1000).show).toBe(true);
});

test('once shown, it stays away 3 days', () => {
  const shown = kofiAskPress(String(NOW), NOW);
  expect(shown).toEqual({ show: true, store: String(NOW + KOFI_ASK_GAP) });
  expect(kofiAskPress(shown.store, NOW + KOFI_ASK_GAP - HOUR)).toEqual({ show: false, store: shown.store });
  expect(kofiAskPress(shown.store, NOW + KOFI_ASK_GAP).show).toBe(true);
});

test('after KO-FI it stays away 30 days; a clock moved back, or junk stored, asks', () => {
  const thanked = kofiThanked(NOW);
  expect(kofiAskPress(thanked, NOW + KOFI_ASK_THANKED - HOUR).show).toBe(false);
  expect(kofiAskPress(thanked, NOW + KOFI_ASK_THANKED).show).toBe(true);
  expect(kofiAskPress(String(NOW + KOFI_ASK_THANKED + HOUR), NOW).show).toBe(true);
  expect(kofiAskPress('junk', NOW).show).toBe(true);
});

test('the fork never asks for Ko-fi, desktop or web, refused storage or not', () => {
  const store = storage();
  vi.stubGlobal('localStorage', store);
  expect(kofiAskDue(false, NOW)).toBe(false);
  expect(store.items.size).toBe(0);
  expect(kofiAskDue(true, NOW)).toBe(false);
  expect(kofiAskDue(true, NOW + 1)).toBe(false);
  expect(kofiAskDue(true, NOW + 2)).toBe(false);
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('refused');
    },
  });
  expect(kofiAskDue(true, NOW)).toBe(false);
});

test('the legacy action opens the community Reddit link, never a tip page', () => {
  expect(KOFI).toBe('https://www.reddit.com/r/diablo2survivors/');
  const store = storage();
  const open = vi.fn();
  vi.stubGlobal('localStorage', store);
  vi.stubGlobal('window', { open });
  openKofi(NOW);
  expect(open).toHaveBeenCalledWith(KOFI, '_blank');
  expect(store.items.get(KOFI_ASK_KEY)).toBe(kofiThanked(NOW));
  expect(readFileSync('src/game/frontend/kofiAsk.ts', 'utf8')).not.toMatch(/ko-fi\.com/i);
});

test('the main menu carries no Ko-fi ask and credits D2 Survivors by framara', () => {
  expect(KOFI_ASK.title).toBe('D2 Survivors by framara');
  const screens = readFileSync('src/game/frontend/screens.ts', 'utf8');
  expect(screens).toMatch(/stone\('PLAY ONLINE', nav\.playOnline \?\? nav\.online\)/);
  expect(screens).toContain('https://github.com/framara');
  const front = readFileSync('src/game/frontend/index.ts', 'utf8');
  expect(front).not.toMatch(/kofiAskDue/);
  expect(front).not.toMatch(/withNote\(this\.context, menuScreen/);
  // The desktop app hands a window.open of http(s) to the system's browser.
  expect(readFileSync('desktop/main.ts', 'utf8')).toMatch(/if \(\/\^https\?:\/\.test\(url\)\) void shell\.openExternal\(url\);/);
});
