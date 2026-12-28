// HOR-2524: the stand-ins for D2's bitmap fonts cover every font the extraction writes, at D2's own sizes.
import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { FONT_LOOKS, FONT_NAMES, standInFont } from '../src/game/fontStandIn.ts';

afterEach(() => vi.unstubAllGlobals());

test('a stand-in for every font tools/extract-ui.ts extracts', () => {
  const source = readFileSync('tools/extract-ui.ts', 'utf8');
  const extracted = JSON.parse(/const FONT_NAMES = (\[[^\]]+\])/.exec(source)![1].replace(/'/g, '"')) as string[];
  expect([...FONT_NAMES].sort()).toEqual([...extracted].sort());
});

test("each stands on D2's baseline inside its cell, its capitals below the cell's top", () => {
  for (const look of Object.values(FONT_LOOKS)) {
    expect(look.baseline).toBeLessThanOrEqual(look.cell[1]);
    expect(look.baseline - look.cap).toBeGreaterThanOrEqual(0);
  }
});

// HOR-9237: a glyph drawn past its cell (`_`'s bar, a bracket's foot) landed on the letter in the cell below it.
test('each glyph is drawn clipped to its own cell of the atlas', () => {
  let clip: number[] | null = null;
  const drawn: { ch: string; clip: number[] | null }[] = [];
  let pending: number[] | null = null;
  const context = {
    font: '',
    fillStyle: '',
    textBaseline: '',
    measureText: (ch: string) => ({ width: ch === 'W' ? 12 : 6, actualBoundingBoxAscent: 70 }),
    save: () => {},
    restore: () => (clip = null),
    beginPath: () => (pending = null),
    rect: (...r: number[]) => (pending = r),
    clip: () => (clip = pending),
    fillText: (ch: string) => drawn.push({ ch, clip }),
    getImageData: (_x: number, _y: number, width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(0) }),
  };
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
  for (const name of FONT_NAMES) {
    drawn.length = 0;
    const { info } = standInFont(name, 'Any');
    expect(drawn.length).toBeGreaterThan(0);
    for (const { ch, clip } of drawn) {
      const code = ch.charCodeAt(0);
      expect(clip, `${name} ${ch}`).toEqual([(code % 16) * info.cellWidth, Math.floor(code / 16) * info.cellHeight, info.cellWidth, info.cellHeight]);
    }
  }
});
