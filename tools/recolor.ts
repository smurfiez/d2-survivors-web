// The monster pages that are another page in other colours (HOR-706). D2 draws a monster's variants (a Fallen and a
// Carver, Bishibosh and the Fallen Shamans he leads) from one DCC through different colour maps, so the extractor's
// pages of a variant are often the same shape as another look's, pixel for pixel, with each colour swapped for one other.
// The website's build (vite.config.ts) finds them, and writes for each such page its base page and the colour each of
// the base's palette entries becomes: the page then loads as the base's PNG with that palette put in its PLTE and tRNS
// (src/game/recolor.ts), decoded by the browser as any PNG, the same pixels as its own file to the bit. A variant
// costs its base's download once, not a file of its own: about 35% of the monster pages' bytes.
//
// It reads what tools/png.ts writes: an indexed page keeps only the colours it draws, each once, so a page is a colour
// swap of another exactly when each base colour always meets the same variant colour, pixel by pixel.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { decodePng } from '../src/game/png.ts';
import type { PageRecolor } from '../src/game/recolor.ts';

export type { PageRecolor };

/**
 * Look → its pages that load from a PNG, by page file (under public/d2): its recolours, and the bases they're drawn
 * from (as themselves: `base` is the page and `palette` empty).
 */
export type RecolorTable = Record<string, Record<string, PageRecolor>>;

/** An indexed PNG's palette (with tRNS's alpha) as RGBA words, or null for any other PNG. */
export function paletteOf(png: Uint8Array): number[] | null {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let type = -1;
  let plte: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  for (let p = 8; p + 8 <= png.length; ) {
    const length = view.getUint32(p);
    const kind = String.fromCharCode(...png.subarray(p + 4, p + 8));
    const body = png.subarray(p + 8, p + 8 + length);
    if (kind === 'IHDR') type = body[9];
    else if (kind === 'PLTE') plte = body;
    else if (kind === 'tRNS') trns = body;
    else if (kind === 'IDAT') break;
    p += 12 + length;
  }
  if (type !== 3 || !plte) return null;
  return Array.from({ length: plte.length / 3 }, (_, i) => ((plte[i * 3] << 24) | (plte[i * 3 + 1] << 16) | (plte[i * 3 + 2] << 8) | (trns && i < trns.length ? trns[i] : 255)) >>> 0);
}

const unzip = async (data: Uint8Array) => new Uint8Array(inflateSync(data));

/** RGBA words of a decoded PNG. */
async function wordsOf(png: Uint8Array) {
  const { width, height, data } = await decodePng(png, unzip);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return { width, height, words: Uint32Array.from({ length: width * height }, (_, i) => view.getUint32(i * 4)) };
}

/**
 * The palette that draws `variant` from `base`'s indices: for each of the base's palette entries, the colour its pixels
 * have in the variant. Null unless both are indexed PNGs of the same size and every base colour meets one variant colour.
 */
export async function recolorPalette(base: Uint8Array, variant: Uint8Array): Promise<number[] | null> {
  const palette = paletteOf(base);
  if (!palette || !paletteOf(variant)) return null;
  const [a, b] = await Promise.all([wordsOf(base), wordsOf(variant)]);
  return swapPalette(palette, a, b);
}

type Words = Awaited<ReturnType<typeof wordsOf>>;

/** recolorPalette on decoded pages: `palette` is the base's. */
function swapPalette(palette: number[], a: Words, b: Words): number[] | null {
  if (a.width !== b.width || a.height !== b.height) return null;
  const to = new Map<number, number>();
  for (let i = 0; i < a.words.length; i++) {
    const seen = to.get(a.words[i]);
    if (seen === undefined) to.set(a.words[i], b.words[i]);
    else if (seen !== b.words[i]) return null;
  }
  // A base colour no pixel has (never, as tools/png.ts writes them) keeps its own.
  return palette.map((color) => to.get(color) ?? color);
}

/** RGBA words as base64, 4 bytes a colour (recolor.ts recolorPng reads it). */
export function encodePalette(palette: number[]) {
  const bytes = new Uint8Array(palette.length * 4);
  const view = new DataView(bytes.buffer);
  palette.forEach((color, i) => view.setUint32(i * 4, color));
  return btoa(String.fromCharCode(...bytes));
}

/**
 * Every monster look's pages that are recolours of another page, from public/d2's sprites/monsters (its looks' sheet
 * manifests and their pages). A page is matched against the pages of its size before it in file order; the first it
 * recolours is its base. A page that is itself a recolour is never a base, so a recolour is one fetch away.
 */
export async function recolorTable(d2: string): Promise<RecolorTable> {
  const dir = join(d2, 'sprites', 'monsters');
  const names = readdirSync(dir).sort();
  // Each page's looks (a page may be several looks', HOR-366).
  const looksOf = new Map<string, string[]>();
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const look = name.slice(0, -5);
    const sheets = JSON.parse(readFileSync(join(dir, name), 'utf8')) as Record<string, { pages?: string[] }>;
    for (const sheet of Object.values(sheets)) for (const page of sheet.pages ?? []) looksOf.set(page, [...new Set([...(looksOf.get(page) ?? []), look])]);
  }
  const bySize = new Map<string, string[]>();
  for (const name of names) {
    if (!name.endsWith('.png')) continue;
    const file = `sprites/monsters/${name}`;
    if (!looksOf.has(file)) continue;
    const head = readFileSync(join(dir, name)).subarray(0, 26);
    if (head.length < 26 || head[25] !== 3) continue; // indexed pages only
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    const size = `${view.getUint32(16)}x${view.getUint32(20)}`;
    bySize.set(size, [...(bySize.get(size) ?? []), file]);
  }
  const table: RecolorTable = {};
  for (const files of bySize.values()) {
    if (files.length < 2) continue;
    const bases: { file: string; palette: number[]; words: Words; used?: boolean }[] = [];
    for (const file of files) {
      const png = new Uint8Array(readFileSync(join(d2, file)));
      const palette = paletteOf(png);
      if (!palette) continue;
      const words = await wordsOf(png);
      let found: PageRecolor | null = null;
      for (const base of bases) {
        const swapped = swapPalette(base.palette, base.words, words);
        if (swapped) {
          found = { base: base.file, palette: encodePalette(swapped) };
          break;
        }
      }
      if (!found) {
        bases.push({ file, palette, words });
        continue;
      }
      for (const look of looksOf.get(file) ?? []) (table[look] ??= {})[file] = found;
      bases.find((base) => base.file === found.base)!.used = true;
    }
    // A base page loads as its PNG for its own looks too (no palette: its own colours), so the one download draws it
    // and its recolours: its WebP twin as well would be the same pixels twice.
    for (const base of bases) if (base.used) for (const look of looksOf.get(base.file) ?? []) (table[look] ??= {})[base.file] = { base: base.file, palette: '' };
  }
  return table;
}
