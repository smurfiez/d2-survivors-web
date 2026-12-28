// A monster page drawn as another page in other colours (HOR-706): the build's palette for it (tools/recolor.ts) put
// into the base's PNG (src/game/recolor.ts) decodes to the variant's own pixels, and pages that aren't a colour swap of
// each other get none.
import { existsSync, readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { encodeIndexed } from '../tools/png.ts';
import { encodePalette, paletteOf, recolorPalette } from '../tools/recolor.ts';
import { decodePng } from '../src/game/png.ts';
import { recolorPng } from '../src/game/recolor.ts';
import { fileURLToPath } from 'node:url';

const unzip = async (data: Uint8Array) => new Uint8Array(inflateSync(data));
const pixels = async (png: Uint8Array) => Array.from((await decodePng(png, unzip)).data);

/** A 6×4 sheet: see-through round the edge, three colours inside. */
const W = 6;
const H = 4;
const INDICES = Uint8Array.from({ length: W * H }, (_, i) => {
  const x = i % W;
  const y = Math.floor(i / W);
  return x === 0 || y === 0 ? 0 : 1 + ((x + y) % 3);
});
const BASE = [[0, 0, 0, 0], [200, 30, 30], [30, 200, 30], [30, 30, 200]];

describe('recolours', () => {
  it('draws a colour-swapped variant from its base, to the pixel', async () => {
    const base = encodeIndexed(W, H, INDICES, BASE);
    // Each colour swapped for another, one of them for a colour the base also has.
    const variant = encodeIndexed(W, H, INDICES, [[0, 0, 0, 0], [30, 30, 200], [250, 250, 10], [90, 0, 90]]);
    const palette = await recolorPalette(base, variant);
    expect(palette).not.toBeNull();
    expect(palette).toHaveLength(paletteOf(base)!.length);
    const drawn = recolorPng(base, encodePalette(palette!));
    expect(await pixels(drawn)).toEqual(await pixels(variant));
  });

  it('keeps the see-through pixels see-through, and a variant that makes one opaque gets its tRNS', async () => {
    const base = encodeIndexed(W, H, INDICES, BASE);
    const variant = encodeIndexed(W, H, Uint8Array.from(INDICES, (i) => (i === 3 ? 0 : i)), BASE);
    // The base's blue becomes see-through: a colour swap all the same.
    const palette = await recolorPalette(base, variant);
    expect(palette).not.toBeNull();
    expect(await pixels(recolorPng(base, encodePalette(palette!)))).toEqual(await pixels(variant));
  });

  it('finds none where one base colour meets two variant colours', async () => {
    const base = encodeIndexed(W, H, INDICES, BASE);
    const split = Uint8Array.from(INDICES, (index, i) => (index === 1 && i % 2 ? 2 : index));
    expect(await recolorPalette(base, encodeIndexed(W, H, split, [[0, 0, 0, 0], [1, 2, 3], [4, 5, 6], [7, 8, 9]]))).toBeNull();
  });

  it('finds none between pages of different sizes', async () => {
    const base = encodeIndexed(W, H, INDICES, BASE);
    const other = encodeIndexed(H, W, INDICES, BASE);
    expect(await recolorPalette(base, other)).toBeNull();
  });

  it("refuses a palette that doesn't fit the PNG", () => {
    const base = encodeIndexed(W, H, INDICES, BASE);
    expect(() => recolorPng(base, encodePalette([0, 0]))).toThrow();
  });

  // With the extraction in place (never in CI): a super unique's pages from its kind's (Web Mage the Burning is a
  // Sand Fisher in other colours).
  const d2 = fileURLToPath(new URL('../public/d2/sprites/monsters/', import.meta.url));
  it.skipIf(!existsSync(`${d2}arach1-A1.png`) || !existsSync(`${d2}su-web-mage-the-burning-A1.png`))('draws an extracted variant page from its base', async () => {
    const base = new Uint8Array(readFileSync(`${d2}arach1-A1.png`));
    const variant = new Uint8Array(readFileSync(`${d2}su-web-mage-the-burning-A1.png`));
    const palette = await recolorPalette(base, variant);
    expect(palette).not.toBeNull();
    expect(await pixels(recolorPng(base, encodePalette(palette!)))).toEqual(await pixels(variant));
    // Decoding real pages takes more than vitest's 5 s on some PCs (it ran past it on Windows, HOR-727).
  }, 30_000);
});
