// The game's own subtitle under the burning logo, where LoD paints "Expansion Set / Lord of Destruction" (the
// extractor lifts that out of the backdrops): SURVIVORS lettered like DIABLO above it (HOR-147). D2's logo letters
// are lit only by the fire around them, so these are D2's own Exocet (its font42 bitmap, read from the player's
// install, in its own carved gold) glowing like embers, with the logo's own fire frames licking up off their tops.
// Without D2's fonts (the desktop setup before its first read of the install), near-black iron in a serif stands in.
//
// The letters, rim and the mask the flames show through are drawn once; each frame only the fire is drawn again:
// windows of the logo's fire layers, cut where no DIABLO letter sits in them, side by side along the word.

import type { BitmapFont } from '../ui.ts';
import { canvasReadback } from '../readback.ts';

/** Draws the logo's fire layers (additively, as the logo does) at their own place on D2's 800×600 screen. */
export type LogoFire = (g: CanvasRenderingContext2D, t: number) => void;

const TEXT = 'SURVIVORS';
// Centred under the logo, as wide as the logo's letters, where LoD's two subtitle lines sat.
const CENTER = { x: 400, y: 206 };
const WIDTH = 330;
const TRACKING = 0.2;
const PAD = 16;
/** Room over the letters for the flames. */
const HEADROOM = 22;
/** How far the flames rise off the letters. */
const RISE = 20;
/** Without D2's fonts (the desktop setup before its first read of the install), a serif stands in. */
const FONT = (size: number) => `${size}px 'Palatino Linotype', Palatino, Georgia, serif`;

// Flames from the logo's fire with no letter in them, in its D2 screen coordinates: above the D and above the O,
// down to `FIRE_BASE`, where those letters' tops start.
const FIRE_WINDOWS = [
  { x: 224, width: 62 },
  { x: 512, width: 64 },
];
const FIRE_BASE = 96;
/** The flames shrunk to the subtitle's letters. */
const FIRE_SCALE = 0.6;
/** Each window this much further on in the fire's loop than the last, so no two burn alike. */
const FIRE_STAGGER = 0.37;

interface Lettering {
  /** The dark halo behind, so the letters read over snow and sky. */
  halo: HTMLCanvasElement;
  /** The burning rim, added. */
  rim: HTMLCanvasElement;
  /** The iron letters. */
  letters: HTMLCanvasElement;
  /** Where the flames show: off the letters and up, fading as they rise. */
  mask: HTMLCanvasElement;
  /** Scratch for each frame's flames. */
  fire: HTMLCanvasElement;
  /** The letters' middle in these canvases, where the flames stand. */
  middle: number;
}

let lettering: Lettering | null = null;
let loading = false;

/**
 * Draws the subtitle in D2's font42 (`font`), or in the stand-in serif without it. `fire` draws the logo's fire
 * layers, which then burn on the letters; without it they keep only their rim.
 */
export function drawSubtitle(g: CanvasRenderingContext2D, t: number, fire?: LogoFire, font?: BitmapFont) {
  if (!lettering) {
    if (font) lettering = render(bitmapGlyphs(font));
    else if (!loading) {
      loading = true;
      void document.fonts
        .load(FONT(40), TEXT)
        .catch(() => [])
        .then(() => (lettering = lettering ?? render(serifGlyphs())));
    }
    return;
  }
  const { halo, rim, letters } = lettering;
  const x = Math.round(CENTER.x - letters.width / 2);
  const y = Math.round(CENTER.y - letters.height / 2);
  g.drawImage(halo, x, y);
  // The rim breathes with the fire: a slow swell plus a quicker flicker, never quite still.
  const flicker = 0.5 + 0.3 * Math.sin(t * 1.7) + 0.2 * Math.sin(t * 7.3 + Math.sin(t * 2.9));
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.75 + 0.25 * flicker;
  g.drawImage(rim, x, y);
  if (fire) {
    g.globalAlpha = 1;
    g.drawImage(flames(lettering, t, fire), x, y);
  }
  g.restore();
  g.drawImage(letters, x, y);
}

/** This frame's flames: the logo's fire windows along the word, cut to the mask. */
function flames({ fire: canvas, mask, middle }: Lettering, t: number, fire: LogoFire) {
  const f = canvas.getContext('2d')!;
  f.globalCompositeOperation = 'source-over';
  f.clearRect(0, 0, canvas.width, canvas.height);
  for (let i = 0, x = 0; x < canvas.width; i++) {
    const slot = FIRE_WINDOWS[i % FIRE_WINDOWS.length];
    const width = slot.width * FIRE_SCALE;
    f.save();
    f.beginPath();
    f.rect(x, 0, width, canvas.height);
    f.clip();
    f.setTransform(FIRE_SCALE, 0, 0, FIRE_SCALE, x - slot.x * FIRE_SCALE, middle - FIRE_BASE * FIRE_SCALE);
    fire(f, t + i * FIRE_STAGGER);
    f.restore();
    x += width;
  }
  f.globalCompositeOperation = 'destination-in';
  f.drawImage(mask, 0, 0);
  return canvas;
}

/** The word's letters as white silhouettes, each at its place along the word, `size` tall in em terms. */
interface Glyphs {
  chars: HTMLCanvasElement[];
  /** Each letter's left edge from the word's start. */
  at: number[];
  width: number;
  /** The letters' height, for the canvases' room. */
  size: number;
  /** D2's own shading of each letter (font42's carved, grained gold), when the letters are D2's. */
  faces?: HTMLCanvasElement[];
}

/** D2's font42, scaled so the word spans WIDTH, smoothly: at 1.3× or so, whole pixels would step unevenly. */
function bitmapGlyphs(font: BitmapFont): Glyphs {
  const chars = [...TEXT];
  const shaded = chars.map((ch) => unshadow(font.canvas(ch)));
  const native = shaded.map(silhouette);
  const advance = chars.map((ch) => font.width(ch));
  const sum = advance.reduce((a, b) => a + b, 0);
  const scale = WIDTH / (sum * (1 + (TRACKING * (chars.length - 1)) / chars.length));
  const gap = (TRACKING * sum * scale) / chars.length;
  const at: number[] = [];
  let x = 0;
  chars.forEach((_, i) => {
    at.push(x);
    x += advance[i] * scale + (i < chars.length - 1 ? gap : 0);
  });
  const enlarge = (glyph: HTMLCanvasElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(glyph.width * scale);
    canvas.height = Math.ceil(glyph.height * scale);
    const g = canvas.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(glyph, 0, 0, canvas.width, canvas.height);
    return canvas;
  };
  const scaled = native.map(enlarge);
  return { chars: scaled, faces: shaded.map(enlarge), at, width: x, size: Math.max(...scaled.map((c) => c.height)) };
}

/**
 * font42 draws each letter with its own dark outline and drop shadow, under a fifth of its gold's light (nothing of
 * the letter itself is that dark). Over the fire they read as a second word behind this one, so they go.
 */
function unshadow(glyph: HTMLCanvasElement) {
  // Read back as noise (a fingerprint blocker, HOR-408), the letter would be rubbed out: it keeps its shadow.
  if (canvasReadback() === 'garbled') return glyph;
  const g = glyph.getContext('2d')!;
  const image = g.getImageData(0, 0, glyph.width, glyph.height);
  const { data } = image;
  let peak = 1;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3]) peak = Math.max(peak, data[i], data[i + 1], data[i + 2]);
  for (let i = 0; i < data.length; i += 4) if (Math.max(data[i], data[i + 1], data[i + 2]) < peak * 0.2) data[i + 3] = 0;
  g.putImageData(image, 0, 0);
  return glyph;
}

/** A letter in plain white, for the halo, rim and flames to follow. */
function silhouette(glyph: HTMLCanvasElement) {
  const canvas = document.createElement('canvas');
  canvas.width = glyph.width;
  canvas.height = glyph.height;
  const g = canvas.getContext('2d')!;
  g.drawImage(glyph, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The stand-in serif, sized so the word spans WIDTH. */
function serifGlyphs(): Glyphs {
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = FONT(100);
  const chars = [...TEXT];
  const at100 = chars.map((ch) => probe.measureText(ch).width);
  const sum = at100.reduce((a, b) => a + b, 0);
  // Letter gaps are TRACKING of the average letter, so the word with its gaps comes out WIDTH wide.
  const size = Math.floor((100 * WIDTH) / (sum * (1 + (TRACKING * (chars.length - 1)) / chars.length)));
  const advance = at100.map((w) => (w * size) / 100);
  const gap = (TRACKING * advance.reduce((a, b) => a + b, 0)) / chars.length;
  const at: number[] = [];
  let x = 0;
  const glyphs = chars.map((ch, i) => {
    at.push(x);
    x += advance[i] + (i < chars.length - 1 ? gap : 0);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(advance[i]) + 2;
    canvas.height = Math.ceil(size * 1.2);
    const g = canvas.getContext('2d')!;
    g.font = FONT(size);
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.fillText(ch, 0, canvas.height / 2);
    return canvas;
  });
  return { chars: glyphs, at, width: x, size: Math.ceil(size * 1.2) };
}

/** The letters, their rim, halo and flame mask, sized so the word spans WIDTH. */
function render(glyphs: Glyphs): Lettering {
  const width = Math.ceil(glyphs.width + PAD * 2);
  const height = Math.ceil(glyphs.size + PAD * 2) + HEADROOM;
  const middle = height / 2 + HEADROOM / 2;
  const make = () => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return { canvas, g: canvas.getContext('2d')! };
  };
  /** The word's silhouette, filled with `style`, drawn onto `g` (with g's shadow) moved by dx, dy. */
  const scratch = make();
  const fill = (g: CanvasRenderingContext2D, style: string | CanvasGradient, dx = 0, dy = 0) => {
    const s = scratch.g;
    s.globalCompositeOperation = 'source-over';
    s.clearRect(0, 0, width, height);
    glyphs.chars.forEach((glyph, i) => s.drawImage(glyph, Math.round(PAD + glyphs.at[i] + dx), Math.round(middle - glyph.height / 2 + dy)));
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = style;
    s.fillRect(0, 0, width, height);
    g.drawImage(scratch.canvas, 0, 0);
  };
  /** An outline `thickness` wide around the letters: the silhouette spread to every side. */
  const stroke = (g: CanvasRenderingContext2D, style: string, thickness: number) => {
    const r = thickness / 2;
    for (let a = 0; a < 16; a++) fill(g, style, r * Math.cos((a * Math.PI) / 8), r * Math.sin((a * Math.PI) / 8));
  };

  const { canvas: halo, g: h } = make();
  h.shadowColor = 'rgb(0 0 0 / 0.95)';
  h.shadowBlur = 8;
  fill(h, '#000');
  fill(h, '#000');

  const { canvas: rim, g: r } = make();
  const { canvas: letters, g: l } = make();
  if (glyphs.faces) {
    // D2's own letters in their own carved gold, as D2 colours its big titles, glowing like embers.
    r.shadowColor = '#ff5a00';
    r.shadowBlur = 7;
    fill(r, '#b04008');
    // An even dark edge in place of font42's own outline, which sat to one side as a drop shadow.
    stroke(l, '#0a0604', 2.5);
    glyphs.faces.forEach((glyph, i) => l.drawImage(glyph, Math.round(PAD + glyphs.at[i]), Math.round(middle - glyph.height / 2)));
  } else {
    // The rim: an ember glow, and a hot line right at the edge, as the fire hugs DIABLO's letters.
    r.shadowColor = '#ff5a00';
    r.shadowBlur = 5;
    stroke(r, '#d86818', 4);
    r.shadowBlur = 0;
    stroke(r, '#ffc860', 2);
    // The letters: a dull bronze bevel lit from above, shadowed below, over near-black iron grained with soot.
    fill(l, '#5a3a1c', -1, -1);
    fill(l, '#000', 1, 1);
    const { canvas: face, g: fc } = make();
    const iron = fc.createLinearGradient(0, middle - glyphs.size * 0.36, 0, middle + glyphs.size * 0.36);
    iron.addColorStop(0, '#1e1813');
    iron.addColorStop(0.5, '#0c0908');
    iron.addColorStop(1, '#030202');
    fill(fc, iron);
    soot(face);
    l.drawImage(face, 0, 0);
  }

  // Where the flames show: up off each column's top edge, fading as they rise, and blurred sideways, so the fire
  // stands on the letters without taking their shapes (stacked copies of the word read as more words behind it).
  const { canvas: mask, g: m } = make();
  fill(m, '#fff');
  // Where readback comes back as noise (HOR-408), the flames stand on the letters' own shapes instead.
  if (canvasReadback() === 'garbled') {
    const fire = document.createElement('canvas');
    fire.width = width;
    fire.height = height;
    return { halo, rim, letters, mask, fire, middle };
  }
  const word = m.getImageData(0, 0, width, height).data;
  m.clearRect(0, 0, width, height);
  const { canvas: flameMask, g: fm } = make();
  for (let x = 0; x < width; x++) {
    let top = -1;
    for (let y = 0; y < height && top < 0; y++) if (word[(y * width + x) * 4 + 3] > 64) top = y;
    if (top < 0) continue;
    const rise = fm.createLinearGradient(0, top - RISE, 0, top + 4);
    rise.addColorStop(0, 'rgb(255 255 255 / 0)');
    rise.addColorStop(0.35, 'rgb(255 255 255 / 0.85)');
    rise.addColorStop(1, '#fff');
    fm.fillStyle = rise;
    fm.fillRect(x, top - RISE, 1, RISE + 4);
  }
  m.filter = 'blur(2px)';
  m.drawImage(flameMask, 0, 0);
  m.filter = 'none';

  const fire = document.createElement('canvas');
  fire.width = width;
  fire.height = height;
  return { halo, rim, letters, mask, fire, middle };
}

/** Darkens a face in blotches and specks, like soot on old iron. */
function soot(canvas: HTMLCanvasElement) {
  if (canvasReadback() === 'garbled') return;
  const g = canvas.getContext('2d')!;
  const image = g.getImageData(0, 0, canvas.width, canvas.height);
  const { data, width, height } = image;
  let seed = 147;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Blotches from a coarse grid of random values, interpolated, plus a speck of grain per pixel.
  const cell = 4;
  const columns = Math.ceil(width / cell) + 2;
  const coarse = Array.from({ length: columns * (Math.ceil(height / cell) + 2) }, random);
  const at = (column: number, row: number) => coarse[row * columns + column];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!data[i + 3]) continue;
      const column = Math.floor(x / cell);
      const row = Math.floor(y / cell);
      const fx = x / cell - column;
      const fy = y / cell - row;
      const top = at(column, row) * (1 - fx) + at(column + 1, row) * fx;
      const bottom = at(column, row + 1) * (1 - fx) + at(column + 1, row + 1) * fx;
      const blotch = top * (1 - fy) + bottom * fy;
      const k = 1 - 0.4 * (0.65 * blotch + 0.35 * random());
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * k);
    }
  }
  g.putImageData(image, 0, 0);
}
