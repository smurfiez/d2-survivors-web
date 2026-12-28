// D2's bitmap fonts stood in for by a regular font (HOR-2524), where the player's extraction has none of them: a D2R
// whose fonts the extraction couldn't read showed the plain class select and Charsi's plain card, D2's menus and store
// panel needing them. Each stand-in is drawn into an atlas shaped as the extraction writes one (tools/extract-ui.ts
// fonts: a 16×16 grid of cells by character code, the advances beside), at D2's own sizes, so BitmapFont draws it as it
// draws D2's: in D2R's own Exocet from the player's install when it's there, else in AvQest, an Exocet look-alike that
// ships with the game (fonts/AvQest-LICENSE.txt), else in Cinzel, the page's own.
import type { FontInfo, FontName, Rgb } from './ui.ts';

/** How D2's font looks (measured on its extraction): its cell, the row its capitals stand on, their height, its colour. */
interface FontLook {
  cell: [width: number, height: number];
  baseline: number;
  cap: number;
  face: Rgb;
  /** A dark outline round the letters: the gold title fonts' and the buttons' carved Exocet. */
  outline: boolean;
}

const GOLD: Rgb = [145, 131, 98];
export const FONT_LOOKS: Record<FontName, FontLook> = {
  font6: { cell: [9, 11], baseline: 9, cap: 7, face: [224, 224, 223], outline: false },
  font8: { cell: [15, 14], baseline: 11, cap: 8, face: [195, 195, 195], outline: false },
  font16: { cell: [14, 16], baseline: 14, cap: 10, face: [184, 183, 183], outline: false },
  font24: { cell: [22, 26], baseline: 20, cap: 12, face: GOLD, outline: true },
  font30: { cell: [29, 30], baseline: 23, cap: 15, face: GOLD, outline: true },
  font42: { cell: [39, 41], baseline: 31, cap: 22, face: GOLD, outline: true },
  fontexocet10: { cell: [17, 18], baseline: 14, cap: 11, face: [158, 157, 157], outline: true },
  fontformal12: { cell: [35, 30], baseline: 26, cap: 11, face: [188, 187, 187], outline: false },
};

/** Every font D2's interface draws with, as the extraction names them. */
export const FONT_NAMES = Object.keys(FONT_LOOKS) as FontName[];

/** The size `family` is drawn at for capitals `cap` px tall: its H measured at 100 px. */
function sizeFor(g: CanvasRenderingContext2D, family: string, cap: number) {
  g.font = `100px "${family}"`;
  const h = g.measureText('H');
  const tall = h.actualBoundingBoxAscent || 70;
  return Math.max(6, Math.round((cap * 100) / tall));
}

/** Font `name` drawn in `family` (loaded already), as an atlas and its FontInfo. */
export function standInFont(name: FontName, family: string): { info: FontInfo; atlas: ImageData } {
  const look = FONT_LOOKS[name];
  const measure = document.createElement('canvas').getContext('2d')!;
  const size = sizeFor(measure, family, look.cap);
  measure.font = `${size}px "${family}"`;
  const chars = Array.from({ length: 256 }, (_, code) => (code < 32 || (code >= 127 && code < 160) ? '' : String.fromCharCode(code)));
  // An advance of the letter's width and a pixel between letters, as D2's tables give.
  const advance = chars.map((ch) => (ch ? Math.round(measure.measureText(ch).width) + 1 : 0));
  const pad = look.outline ? 1 : 0;
  const cellWidth = Math.max(look.cell[0], ...advance.map((a) => a + 2 * pad));
  const cellHeight = look.cell[1];
  const canvas = document.createElement('canvas');
  canvas.width = cellWidth * 16;
  canvas.height = cellHeight * 16;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.font = measure.font;
  g.textBaseline = 'alphabetic';
  chars.forEach((ch, code) => {
    if (!ch) return;
    const left = (code % 16) * cellWidth;
    const top = Math.floor(code / 16) * cellHeight;
    const x = left + pad;
    const y = top + look.baseline;
    // Each glyph kept to its own cell (HOR-9237): what hangs past it (`_`'s bar, a bracket's foot, g's tail) landed in
    // the cell beside or below, on another letter: a bar over every o ("Poisan"), marks over k, m and w.
    g.save();
    g.beginPath();
    g.rect(left, top, cellWidth, cellHeight);
    g.clip();
    if (look.outline) {
      g.fillStyle = 'rgb(16,12,8)';
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.fillText(ch, x + dx, y + dy);
    }
    g.fillStyle = `rgb(${look.face.join(',')})`;
    g.fillText(ch, x, y);
    g.restore();
  });
  const atlas = g.getImageData(0, 0, canvas.width, canvas.height);
  const peak = Math.max(...look.face);
  const info: FontInfo = { file: `stand-in:${name}`, cellWidth, cellHeight, top: 0, height: cellHeight, peak, advance };
  return { info, atlas };
}
