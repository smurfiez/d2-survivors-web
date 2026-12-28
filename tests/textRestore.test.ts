// HOR-4230: a GPU process crash takes the page's 2D canvases too, and each comes back blank. D2's text is drawn once
// into a canvas per line (BitmapFont.canvas), the HUD's labels and the Esc menu's lines among them: after a lost display
// they stayed blank, a menu with no words. A text canvas now draws itself again as its context comes back.
import { afterEach, expect, test, vi } from 'vitest';
import { BitmapFont, type FontInfo } from '../src/game/ui.ts';

const info: FontInfo = { file: '', cellWidth: 7, cellHeight: 12, top: 1, height: 10, peak: 200, advance: Array.from({ length: 256 }, () => 6) };

/** A canvas as the font uses it: its pixels as last put, and its listeners. */
class FakeCanvas {
  width = 0;
  height = 0;
  className = '';
  textContent = '';
  pixels: Uint8ClampedArray | null = null;
  puts = 0;
  private listeners = new Map<string, (() => void)[]>();
  getContext() {
    return {
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (image: { data: Uint8ClampedArray }) => {
        this.pixels = image.data.slice();
        this.puts++;
      },
    };
  }
  addEventListener(type: string, listener: () => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  dispatch(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

afterEach(() => vi.unstubAllGlobals());

test('a line of D2 text lost with the GPU draws itself again, the same pixels, as its canvas comes back', () => {
  vi.stubGlobal('document', { createElement: () => new FakeCanvas() });
  const width = 16 * info.cellWidth;
  const height = 16 * info.cellHeight;
  const atlas = { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
  const font = new BitmapFont(info, atlas as unknown as ImageData);
  const canvas = font.canvas('RESUME', { color: [199, 179, 119] }) as unknown as FakeCanvas;
  expect(canvas.puts).toBe(1);
  const drawn = canvas.pixels!;
  expect(drawn.some((v) => v > 0)).toBe(true);
  // The GPU's loss empties it; Chrome gives the context back blank.
  canvas.pixels = new Uint8ClampedArray(drawn.length);
  canvas.dispatch('contextlost');
  expect(canvas.puts).toBe(1);
  canvas.dispatch('contextrestored');
  expect(canvas.puts).toBe(2);
  expect(canvas.pixels).toEqual(drawn);
});
