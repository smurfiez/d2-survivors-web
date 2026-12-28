// HOR-9234: the game draws in the player's own font (src/game/playerFont.ts) where the desktop app has one, and in D2's
// everywhere else: the website, D2's font chosen, a font that won't load, and a page that's never drawn (a replay's).
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadPlayerFont, PLAYER_FONT, playerFontFamily, playerFontName, resetPlayerFont, wearPlayerFont } from '../src/game/playerFont.ts';
import { drawAgain, stopDrawing } from '../src/game/drawless.ts';

const added: { family: string }[] = [];

class FakeFace {
  family: string;
  source: Uint8Array;
  constructor(family: string, source: Uint8Array) {
    this.family = family;
    this.source = source;
  }
  async load() {
    if (this.source[0] === 0xff) throw new Error('not a font');
    return this;
  }
}

beforeEach(() => {
  resetPlayerFont();
  added.length = 0;
  vi.stubGlobal('FontFace', FakeFace);
  vi.stubGlobal('document', { fonts: { add: (face: { family: string }) => added.push(face) } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetPlayerFont();
});

const bridge = (font: { name: string; bytes: Uint8Array } | null) => ({ font: async () => font });

test("no bridge (the website, an older app) or D2's font chosen: D2's fonts", async () => {
  expect(await loadPlayerFont(null)).toBeNull();
  expect(await loadPlayerFont({})).toBeNull();
  expect(await loadPlayerFont(bridge(null))).toBeNull();
  expect(playerFontFamily()).toBeNull();
  expect(added).toEqual([]);
});

test("the player's font loads once as its own family, and the HTML text's Exocet can wear it", async () => {
  const font = bridge({ name: 'NanumGothic', bytes: Uint8Array.from([0, 1, 0, 0]) });
  expect(await loadPlayerFont(font)).toBe('NanumGothic');
  expect(playerFontFamily()).toBe(PLAYER_FONT);
  expect(playerFontName()).toBe('NanumGothic');
  expect(await loadPlayerFont(font)).toBe('NanumGothic');
  expect(added.map((f) => f.family)).toEqual([PLAYER_FONT]);
  expect(await wearPlayerFont('D2 Exocet')).toBe(true);
  expect(added.map((f) => f.family)).toEqual([PLAYER_FONT, 'D2 Exocet']);
});

test("a font that won't load leaves D2's, and the app hears it to tell the player", async () => {
  const fontFailed = vi.fn();
  expect(await loadPlayerFont({ ...bridge({ name: 'Broken', bytes: Uint8Array.from([0xff, 0, 0, 0]) }), fontFailed })).toBeNull();
  expect(fontFailed).toHaveBeenCalledOnce();
  expect(playerFontFamily()).toBeNull();
  expect(await wearPlayerFont('D2 Exocet')).toBe(false);
});

test("a page that's never drawn (a replay's) never asks for it: nothing that plays can read it", async () => {
  const font = vi.fn(async () => ({ name: 'Any', bytes: Uint8Array.from([0, 1, 0, 0]) }));
  stopDrawing();
  try {
    expect(await loadPlayerFont({ font })).toBeNull();
  } finally {
    drawAgain();
  }
  expect(font).not.toHaveBeenCalled();
});
