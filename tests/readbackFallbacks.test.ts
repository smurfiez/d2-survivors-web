// HOR-408: the hero invisible in Brave, sprites drawn as boxes on small GPUs. What the fallbacks decide: whether canvas
// readback is what was drawn (Brave's farbling, a blocker's noise), the canvas renderer's blend modes put back where
// its readback probe was fooled, the scale that fits an image in the GPU's limit, the fonts' PNGs decoded in JS, and
// a layered hero that loaded nothing.
import { mapCanvasBlendModesToPixi } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { encodePng } from '../tools/png.ts';
import { drawsAnything, type HeroAnim } from '../src/game/classes/gear.ts';
import { decodePng } from '../src/game/png.ts';
import { classifyReadback, compositeSupported, probePattern, restoreBlends, samePixels } from '../src/game/readback.ts';
import { fitScale, gpuTextureLimit, SAFE_TEXTURE, setTextureLimit, textureLimit } from '../src/game/textureLimit.ts';

/** Brave's standard farbling (brave-core PerturbPixels): the low bit of R, G or B of some pixels flipped, alpha kept. */
function farble(data: Uint8ClampedArray, seed = 7) {
  const out = new Uint8ClampedArray(data);
  let v = seed;
  for (let k = 0; k < 512; k++) {
    v = (v * 1103515245 + 12345) >>> 0;
    out[4 * (v % (out.length / 4)) + (v % 3)] ^= (v >>> 7) & 1;
  }
  return out;
}

describe('canvas readback', () => {
  const drawn = probePattern();

  it('draws opaque pixels, which every canvas stores exactly', () => {
    expect(drawn.length).toBe(8 * 8 * 4);
    for (let i = 3; i < drawn.length; i += 4) expect(drawn[i]).toBe(255);
    expect(new Set(Array.from({ length: 64 }, (_, i) => drawn.slice(i * 4, i * 4 + 3).join())).size).toBeGreaterThan(48);
  });

  it('is exact when it reads back what was drawn', () => {
    expect(samePixels(drawn, new Uint8ClampedArray(drawn))).toBe(true);
    expect(classifyReadback(drawn, new Uint8ClampedArray(drawn))).toBe('exact');
  });

  it("is farbled under Brave's standard Shields: low bits of colour flipped, alpha intact", () => {
    const read = farble(drawn);
    expect(samePixels(drawn, read)).toBe(false);
    expect(classifyReadback(drawn, read)).toBe('farbled');
  });

  it('is garbled as noise, as blanks, with alpha touched, or the wrong size', () => {
    const noise = drawn.map((_, i) => (i * 7919) & 255);
    expect(classifyReadback(drawn, noise)).toBe('garbled');
    expect(classifyReadback(drawn, new Uint8ClampedArray(drawn.length))).toBe('garbled');
    const alpha = new Uint8ClampedArray(drawn);
    alpha[7] = 254;
    expect(classifyReadback(drawn, alpha)).toBe('garbled');
    expect(classifyReadback(drawn, drawn.slice(4))).toBe('garbled');
    expect(classifyReadback(drawn, null)).toBe('garbled');
  });
});

describe("the canvas renderer's blend modes", () => {
  /** A 2D context's globalCompositeOperation: an operation it doesn't do is ignored when set. */
  const context = (does: string[]) => {
    let op = 'source-over';
    return {
      get globalCompositeOperation() {
        return op;
      },
      set globalCompositeOperation(value: string) {
        if (value === 'source-over' || does.includes(value)) op = value;
      },
    };
  };

  it('asks the context, not a readback, whether it composites an operation', () => {
    const g = context(['multiply']);
    expect(compositeSupported(g, 'multiply')).toBe(true);
    expect(compositeSupported(g, 'screen')).toBe(false);
  });

  it("puts 'multiply' back where Pixi's fooled probe left 'source-over' (the light map covered the world)", () => {
    // Without a canvas to read back (as under farbling), Pixi maps every advanced mode to 'source-over'.
    const map = mapCanvasBlendModesToPixi() as Record<string, string>;
    expect(map.multiply).toBe('source-over');
    const g = context(['multiply', 'screen', 'lighten', 'color-burn']);
    const changed = restoreBlends(map, (op) => compositeSupported(g, op));
    expect(map.multiply).toBe('multiply');
    expect(map.screen).toBe('screen');
    expect(map['screen-npm']).toBe('screen');
    expect(map['linear-burn']).toBe('color-burn');
    // What it can't do stays as Pixi had it, and the rest is untouched.
    expect(map.overlay).toBe('source-over');
    expect(map.add).toBe('lighter');
    expect(map.normal).toBe('source-over');
    expect(changed).toContain('multiply');
    // Already right: nothing to change.
    expect(restoreBlends(map, (op) => compositeSupported(g, op))).toEqual([]);
  });
});

describe("the GPU's texture limit", () => {
  it('scales an image down by halves until it fits', () => {
    expect(fitScale(4096, 4096, 4096)).toBe(1);
    expect(fitScale(4096, 4096, 2048)).toBe(0.5);
    expect(fitScale(2048, 2049, 2048)).toBe(0.5);
    expect(fitScale(6120, 204, 4096)).toBe(0.5);
    expect(fitScale(7080, 3776, 2048)).toBe(0.25);
    expect(fitScale(6120, 204, Infinity)).toBe(1);
  });

  it('splits sheets at 4096, or at a smaller GPU limit', () => {
    try {
      expect(textureLimit()).toBe(SAFE_TEXTURE);
      setTextureLimit(2048);
      expect(textureLimit()).toBe(2048);
      expect(gpuTextureLimit()).toBe(2048);
      setTextureLimit(16384);
      expect(textureLimit()).toBe(SAFE_TEXTURE);
      expect(gpuTextureLimit()).toBe(16384);
      // Not known (no context, a blocked getParameter): kept as it was.
      setTextureLimit(null);
      setTextureLimit(0);
      expect(gpuTextureLimit()).toBe(16384);
      // The canvas renderer: no limit of its own.
      setTextureLimit(Infinity);
      expect(textureLimit()).toBe(SAFE_TEXTURE);
      expect(fitScale(6120, 204)).toBe(1);
    } finally {
      setTextureLimit(SAFE_TEXTURE);
    }
  });
});

describe('PNGs decoded in JS', () => {
  /** RGBA pixels of `count` colours (with see-through ones when `clear`), varied enough to pick each colour type. */
  function image(width: number, height: number, color: (i: number) => [number, number, number, number]) {
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) rgba.set(color(i), i * 4);
    return rgba;
  }

  /** Decodes what tools/png.ts wrote and checks every pixel: a see-through one by its alpha alone. */
  async function roundTrip(width: number, height: number, rgba: Uint8Array) {
    const png = encodePng(width, height, rgba);
    const decoded = await decodePng(png);
    expect([decoded.width, decoded.height]).toEqual([width, height]);
    for (let i = 0; i < width * height; i++) {
      const want = Array.from(rgba.subarray(i * 4, i * 4 + 4));
      const got = Array.from(decoded.data.subarray(i * 4, i * 4 + 4));
      if (want[3] === 0) expect(got[3], `pixel ${i}`).toBe(0);
      else expect(got, `pixel ${i}`).toEqual(want);
    }
    // Its colour type and bit depth (IHDR).
    return [png[25], png[24]];
  }

  it('reads indexed PNGs at 1, 2, 4 and 8 bits, with see-through entries', async () => {
    const two = image(13, 5, (i) => (i % 3 ? [200, 30, 10, 255] : [0, 0, 0, 0]));
    const four = image(9, 7, (i) => [[0, 0, 0, 0], [10, 20, 30, 255], [90, 80, 70, 255], [255, 255, 0, 128]][i % 4] as [number, number, number, number]);
    const sixteen = image(17, 3, (i) => [i % 16, (i * 3) % 16, 200, 255]);
    const many = image(31, 11, (i) => [i % 200, 7, 5, i % 5 ? 255 : 0]);
    expect(await roundTrip(13, 5, two)).toEqual([3, 1]);
    expect(await roundTrip(9, 7, four)).toEqual([3, 2]);
    expect(await roundTrip(17, 3, sixteen)).toEqual([3, 4]);
    expect(await roundTrip(31, 11, many)).toEqual([3, 8]);
  });

  it('reads RGB, RGB with a see-through colour key, grey with alpha and RGBA', async () => {
    const rgb = image(40, 20, (i) => [i & 255, i >> 8, 77, 255]);
    const keyed = image(40, 20, (i) => (i % 7 ? [i & 255, i >> 8, 77, 255] : [0, 0, 0, 0]));
    const greyAlpha = image(40, 20, (i) => [i % 256, i % 256, i % 256, ((i * 37) % 255) + 1]);
    const rgba = image(40, 20, (i) => [i & 255, i >> 8, 77, ((i * 3) % 255) + 1]);
    expect(await roundTrip(40, 20, rgb)).toEqual([2, 8]);
    expect(await roundTrip(40, 20, keyed)).toEqual([2, 8]);
    expect(await roundTrip(40, 20, greyAlpha)).toEqual([4, 8]);
    expect(await roundTrip(40, 20, rgba)).toEqual([6, 8]);
  });

  it('refuses what is not a PNG', async () => {
    await expect(decodePng(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).rejects.toThrow('not a PNG');
  });
});

describe('a layered hero', () => {
  const anim = (frames: (null | object)[][]): HeroAnim => ({
    directions: 1,
    framesPerDirection: 2,
    layers: frames.map((f, i) => ({ component: `L${i}`, frames: f as HeroAnim['layers'][number]['frames'], shadow: false })),
    order: [Uint8Array.of(0), Uint8Array.of(0)],
  });

  it('draws nothing when none of its layers loaded, so the game draws her composite sheets instead', () => {
    expect(drawsAnything(undefined)).toBe(false);
    expect(drawsAnything(anim([[null, null], [null, null]]))).toBe(false);
    expect(drawsAnything(anim([[null, null], [null, { x: 0, y: 0 }]]))).toBe(true);
  });
});
