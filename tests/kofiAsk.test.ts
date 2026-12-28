// HOR-8775: the desktop app's PLAY ONLINE asks for Ko-fi now and then (the owner, 29 Nov): never on the first press,
// then at most once every 3 days, 30 days after KO-FI; never on the website, never where storage is refused, and only
// from the main menu's stone (PLAY ONLINE opening on its own never asks). DISMISS is the safe way, Enter's and Esc's.
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { KOFI, KOFI_ASK, KOFI_ASK_GAP, KOFI_ASK_KEY, KOFI_ASK_THANKED, kofiAskDue, kofiAskPress, kofiThanked, openKofi } from '../src/game/frontend/kofiAsk.ts';
import { KOFI as SITE_KOFI } from '../src/landing/siteText.ts';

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

test('only the desktop app asks, and refused storage never does', () => {
  const store = storage();
  vi.stubGlobal('localStorage', store);
  expect(kofiAskDue(false, NOW)).toBe(false);
  expect(store.items.size).toBe(0);
  expect(kofiAskDue(true, NOW)).toBe(false);
  expect(kofiAskDue(true, NOW + 1)).toBe(true);
  expect(kofiAskDue(true, NOW + 2)).toBe(false);
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('refused');
    },
  });
  expect(kofiAskDue(true, NOW)).toBe(false);
});

test("KO-FI opens the website's own Ko-fi link and keeps the ask away", () => {
  expect(KOFI).toBe(SITE_KOFI);
  const store = storage();
  const open = vi.fn();
  vi.stubGlobal('localStorage', store);
  vi.stubGlobal('window', { open });
  openKofi(NOW);
  expect(open).toHaveBeenCalledWith(KOFI, '_blank');
  expect(store.items.get(KOFI_ASK_KEY)).toBe(kofiThanked(NOW));
});

test("the main menu's PLAY ONLINE asks, DISMISS the safe way; nothing else that opens PLAY ONLINE does", () => {
  expect(KOFI_ASK.title).toBe('Made by one developer');
  const screens = readFileSync('src/game/frontend/screens.ts', 'utf8');
  expect(screens).toMatch(/stone\('PLAY ONLINE', nav\.playOnline \?\? nav\.online\)/);
  const front = readFileSync('src/game/frontend/index.ts', 'utf8');
  expect(front).toMatch(/kofiAskDue\(IN_APP\)/);
  expect(front).toMatch(/withNote\(this\.context, menuScreen\(this\.context\), KOFI_ASK, kofi, \{ label: 'DISMISS', press: go \}, undefined, 'KO-FI'\)/);
  expect(front.match(/playOnline/g)).toHaveLength(1);
  // The desktop app hands a window.open of http(s) to the system's browser.
  expect(readFileSync('desktop/main.ts', 'utf8')).toMatch(/if \(\/\^https\?:\/\.test\(url\)\) void shell\.openExternal\(url\);/);
});
