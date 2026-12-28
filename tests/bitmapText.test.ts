// HOR-350: D2's bitmap fonts draw from glyphs worked out once in each colour, byte for byte what they drew before,
// pixel by pixel from the atlas.
import { simRandom } from '../src/game/simRandom.ts';
import { describe, expect, test } from 'vitest';
import { BitmapFont, type FontInfo, type Rgb } from '../src/game/ui.ts';
import { seedRandom } from './random.ts';

type Pixels = { width: number; height: number; data: Uint8ClampedArray };

const info: FontInfo = { file: '', cellWidth: 7, cellHeight: 12, top: 1, height: 10, peak: 200, advance: Array.from({ length: 256 }, (_, i) => (i % 5 === 0 ? 0 : 4 + (i % 4))) };

/** The drawing as it was: every pixel worked out from the atlas each time. */
function drawBefore(atlas: Pixels, out: Pixels, line: string, x: number, y: number, color: Rgb | null, code: (ch: string) => number) {
  const { cellWidth, cellHeight, top, height, peak, advance } = info;
  for (const ch of line) {
    const c = code(ch);
    const cx = (c % 16) * cellWidth;
    const cy = Math.floor(c / 16) * cellHeight + top;
    for (let gy = 0; gy < height; gy++) {
      const oy = y + gy;
      if (oy < 0 || oy >= out.height) continue;
      for (let gx = 0; gx < cellWidth; gx++) {
        const ox = x + gx;
        if (ox >= out.width) break;
        const from = ((cy + gy) * atlas.width + cx + gx) * 4;
        if (atlas.data[from + 3] === 0) continue;
        const to = (oy * out.width + ox) * 4;
        if (color) {
          const k = Math.min(1, Math.max(atlas.data[from], atlas.data[from + 1], atlas.data[from + 2]) / peak);
          out.data[to] = color[0] * k;
          out.data[to + 1] = color[1] * k;
          out.data[to + 2] = color[2] * k;
        } else {
          out.data[to] = atlas.data[from];
          out.data[to + 1] = atlas.data[from + 1];
          out.data[to + 2] = atlas.data[from + 2];
        }
        out.data[to + 3] = 255;
      }
    }
    x += advance[c];
  }
}

describe('BitmapFont drawing', () => {
  test('draws the same bytes as before, in every colour, shadowed, clipped at the edges, again and again', () => {
    seedRandom(350);
    const random = simRandom;
    const width = 16 * info.cellWidth;
    const height = 16 * info.cellHeight;
    const atlas: Pixels = { width, height, data: new Uint8ClampedArray(width * height * 4) };
    for (let i = 0; i < atlas.data.length; i += 4) {
      const ink = random() < 0.4;
      atlas.data[i] = random() * 256;
      atlas.data[i + 1] = random() * 256;
      atlas.data[i + 2] = random() * 256;
      atlas.data[i + 3] = ink ? 1 + random() * 255 : 0;
    }
    const font = new BitmapFont(info, atlas as unknown as ImageData);
    const code = (ch: string) => (font as unknown as { code(ch: string): number }).code(ch);
    const draw = (out: Pixels, line: string, x: number, y: number, color: Rgb | null) => (font as unknown as { draw(...a: unknown[]): void }).draw(out, line, x, y, color);
    const colors: (Rgb | null)[] = [null, [0, 0, 0], [255, 255, 255], [199, 179, 119], [105, 105, 255]];
    const lines = ['Act IV - Level 54 - 8220 kills', 'Experience: 1234567 / 2345678', 'Life: 0 / 412', '·…’?éÿĀ'];
    for (let round = 0; round < 3; round++) {
      for (const color of colors) {
        for (const line of lines) {
          for (const [w, h, x, y] of [
            [200, 14, 1, 1],
            [60, 8, 0, 0],
            [120, 30, 3, -4],
          ]) {
            const before: Pixels = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
            const after: Pixels = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
            // A shadow under the text, as the HUD draws it.
            drawBefore(atlas, before, line, x + 1, y + 1, [0, 0, 0], code);
            drawBefore(atlas, before, line, x, y, color, code);
            draw(after, line, x + 1, y + 1, [0, 0, 0]);
            draw(after, line, x, y, color);
            expect(Buffer.from(after.data).equals(Buffer.from(before.data))).toBe(true);
          }
        }
      }
    }
  });
});
