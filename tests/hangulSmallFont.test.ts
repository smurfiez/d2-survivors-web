// HOR-8084: a Korean player read the third stat page as garbled. With more lines than font8 fits (a Barbarian's hit
// recovery and block tables both), the page draws in font6, whose line canvas is 11 px tall; the Hangul over it is
// Galmuri's 12 px, set on the capitals' row (9), so its top strokes stood above the canvas and were cut: 프 drew as 쓰,
// 다음 as 나음 (a headless Chrome at the player's 1024×812, no D2R fonts). The Hangul now stands low enough to fit.
import { afterEach, expect, test, vi } from 'vitest';
import { BitmapFont, type FontInfo } from '../src/game/ui.ts';

// font6's cell (ui.json): 11 tall, its capitals' ink on rows 2 to 8.
const info: FontInfo = { file: 'ui/font-font6.png', cellWidth: 9, cellHeight: 11, top: 0, height: 11, peak: 244, advance: Array.from({ length: 256 }, () => 7) };
const ASCENT = 10;

const texts: { text: string; y: number }[] = [];
class FakeCanvas {
  width = 0;
  height = 0;
  className = '';
  textContent = '';
  getContext() {
    return {
      font: '',
      textBaseline: '',
      fillStyle: '',
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => {},
      measureText: () => ({ width: 12, actualBoundingBoxAscent: ASCENT }),
      fillText: (text: string, _x: number, y: number) => texts.push({ text, y }),
    };
  }
  addEventListener() {}
}

afterEach(() => vi.unstubAllGlobals());

test("font6's Hangul keeps its top strokes inside the line's canvas", () => {
  vi.stubGlobal('document', { createElement: () => new FakeCanvas() });
  const width = 16 * info.cellWidth;
  const height = 16 * info.cellHeight;
  const data = new Uint8ClampedArray(width * height * 4);
  // 'H' (72): ink on rows 2-8 of its cell.
  const [cx, cy] = [(72 % 16) * info.cellWidth, Math.floor(72 / 16) * info.cellHeight];
  for (let y = 2; y <= 8; y++) for (let x = 1; x < 7; x++) data.set([240, 240, 240, 255], ((cy + y) * width + cx + x) * 4);
  const font = new BitmapFont(info, { width, height, data } as unknown as ImageData);
  const canvas = font.canvas('프레임 구간') as unknown as FakeCanvas;
  const drawn = texts.filter((t) => t.text === '프');
  expect(drawn.length).toBeGreaterThan(0);
  for (const { y } of drawn) {
    // Its top (baseline less the ascent) at or below the canvas's top, and its baseline inside it.
    expect(y - ASCENT).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(canvas.height);
  }
});
