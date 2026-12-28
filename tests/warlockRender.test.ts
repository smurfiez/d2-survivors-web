// The Warlock body renderer (tools/warlock/render, HOR-4429): its pieces on known values without game files, and the
// model read from a D2R install when this Mac has one (skipped elsewhere).
import { existsSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { clockwise } from '../src/d2/cof.ts';
import { decodeBc3 } from '../tools/warlock/render/bc3.ts';
import { decompressBitKnit2, encodeBitKnit2Raw } from '../tools/warlock/render/bitknit2.ts';
import { decodeCurve, knotScaleFromTrunc, sampleCurve } from '../tools/warlock/render/curves.ts';
import { BODY_MODES, paletteLookup, quantize } from '../tools/warlock/render/index.ts';
import { fromRotationTranslation, identity, multiply, normalizeQuat } from '../tools/warlock/render/math.ts';
import { lanczos3, resizeRgba } from '../tools/warlock/render/resample.ts';

const near = (a: ArrayLike<number>, b: number[]) => b.forEach((v, i) => expect(a[i]).toBeCloseTo(v, 5));

describe('resampling', () => {
  test('the Lanczos-3 kernel', () => {
    expect(lanczos3(0)).toBe(1);
    for (const x of [1, 2, 3, -3, 4]) expect(lanczos3(x)).toBeCloseTo(0, 12);
    expect(lanczos3(0.5)).toBeCloseTo(0.6079271, 6);
    expect(lanczos3(-1.5)).toBeCloseTo(lanczos3(1.5), 12);
  });

  test('a flat opaque colour stays flat', () => {
    const src = new Uint8Array(64 * 48 * 4);
    for (let i = 0; i < src.length; i += 4) src.set([200, 100, 50, 255], i);
    const out = resizeRgba(src, 64, 48, 16, 12);
    for (let i = 0; i < out.length; i += 4) expect([...out.subarray(i, i + 4)]).toEqual([200, 100, 50, 255]);
  });

  test('a clear image stays clear', () => {
    expect(resizeRgba(new Uint8Array(40 * 40 * 4), 40, 40, 10, 10).every((v) => v === 0)).toBe(true);
  });

  // An opaque row with one red pixel, 4x down: sharp (libvips 8.18) gives 17, 57, 0, 2 around it, as the prototype's
  // sheets were made; the box half of the shrink means the pixel beside gives the same.
  test("an impulse downscales to libvips' values", () => {
    for (const at of [512, 513]) {
      const src = new Uint8Array(1024 * 4 * 4);
      for (let i = 0; i < src.length; i += 4) src[i + 3] = 255;
      for (let y = 0; y < 4; y++) src[(y * 1024 + at) * 4] = 255;
      const out = resizeRgba(src, 1024, 4, 256, 1);
      expect([126, 127, 128, 129, 130, 131].map((x) => out[x * 4])).toEqual([0, 17, 57, 0, 2, 0]);
    }
  });

  // Colour is filtered premultiplied: a red square's soft edge stays red, not darkened toward the clear black.
  test('edges keep their colour', () => {
    const src = new Uint8Array(160 * 8 * 4);
    for (let y = 0; y < 8; y++) for (let x = 64; x < 100; x++) src.set([100, 200, 20, 255], (y * 160 + x) * 4);
    const out = resizeRgba(src, 160, 8, 40, 2);
    const edge = [...out.subarray(15 * 4, 16 * 4)];
    expect(edge[3]).toBeGreaterThan(0);
    expect(edge[3]).toBeLessThan(40);
    expect(edge[1]).toBeGreaterThan(180);
  });
});

describe('BC3 textures', () => {
  test('a block of endpoints, colour and alpha selectors', () => {
    const block = new Uint8Array(16);
    block[0] = 255; // alpha endpoint 0
    block[1] = 0; // alpha endpoint 1: a > d, eight-step mode
    // Alpha selectors (3 bits each, pixel 0 first): 0, 1, 2 (6/7 of the way back to a), then zeros.
    const alphaBits = 0 | (1 << 3) | (2 << 6);
    block[2] = alphaBits & 255;
    block[3] = alphaBits >> 8;
    new DataView(block.buffer).setUint16(8, 0xf800, true); // colour 0: red
    new DataView(block.buffer).setUint16(10, 0x001f, true); // colour 1: blue
    // Colour selectors (2 bits each): 0, 1, 2 (2/3 red), 3 (1/3 red).
    block[12] = 0 | (1 << 2) | (2 << 4) | (3 << 6);
    const out = decodeBc3(block, 4, 4);
    expect([...out.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...out.subarray(4, 8)]).toEqual([0, 0, 255, 0]);
    expect([...out.subarray(8, 12)]).toEqual([170, 0, 85, 218]);
    expect([...out.subarray(12, 16)]).toEqual([85, 0, 170, 255]);
  });
});

describe('BitKnit2', () => {
  test('raw quanta round-trip, odd lengths and past one quantum', () => {
    for (const size of [1, 7, 0x10000, 0x10001, 150_001]) {
      const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 31 + (i >> 9)) & 255);
      expect(decompressBitKnit2(encodeBitKnit2Raw(bytes), size)).toEqual(bytes);
    }
  });

  test('refuses a stream without its magic', () => {
    expect(() => decompressBitKnit2(new Uint8Array([0, 0, 0, 0]), 2)).toThrow(/magic/);
  });
});

describe('curves', () => {
  test('a linear float curve samples between its knots', () => {
    const curve = decodeCurve({ format: 1, degree: 1, knots: [0, 1], controls: [0, 0, 0, 2, 4, 6] }, 3);
    near(sampleCurve(new Float32Array(3), curve, 0.5), [1, 2, 3]);
    near(sampleCurve(new Float32Array(3), curve, 1), [2, 4, 6]);
  });

  test('constant and identity curves', () => {
    const constant = decodeCurve({ format: 4, degree: 0, controls: [1, 2, 3] }, 3);
    near(sampleCurve(new Float32Array(3), constant, 5), [1, 2, 3]);
    const identityScale = decodeCurve({ format: 2, degree: 0, dimension: 9 }, 9);
    near(sampleCurve(new Float32Array(9), identityScale, 0), [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

  test("a truncated knot scale is a float's top 16 bits", () => {
    expect(knotScaleFromTrunc(0x3f80)).toBe(1);
    expect(knotScaleFromTrunc(0x4100)).toBe(8);
  });

  test('a packed 8-bit quaternion curve decodes to unit quaternions', () => {
    // Two knots, then two controls of three bytes; the selector picks D4n scale/offset table entries 0 to 3.
    const curve = decodeCurve({ format: 9, degree: 1, oneOverKnotScale: 1, scaleOffsetTableEntries: 0x3210, knotsControls: [0, 1, 0, 0, 0, 64, 64, 64] }, 4);
    for (const t of [0, 1]) {
      const q = sampleCurve(new Float32Array(4), curve, t);
      expect(Math.hypot(...q)).toBeCloseTo(1, 5);
    }
  });
});

describe('matrices', () => {
  test('a quarter turn about z, then a move', () => {
    const s = Math.SQRT1_2;
    const m = fromRotationTranslation(identity(), [0, 0, s, s], [1, 2, 3]);
    // Column-major: x goes to y, y to -x.
    near(m, [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1]);
    near(multiply(identity(), m, identity()), [...m]);
    // Two quarter turns make a half turn.
    const r = fromRotationTranslation(identity(), [0, 0, s, s], [0, 0, 0]);
    near(multiply(identity(), r, r), [-1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });

  test('normalizing a quaternion', () => {
    near(normalizeQuat(new Float32Array([0, 0, 3, 4])), [0, 0, 0.6, 0.8]);
    near(normalizeQuat(new Float32Array(4)), [0, 0, 0, 0]);
  });
});

describe('sheets', () => {
  test('directions draw clockwise from the camera into D2 DCC rows', () => {
    expect(clockwise(16)).toEqual([4, 8, 0, 9, 5, 10, 1, 11, 6, 12, 2, 13, 7, 14, 3, 15]);
  });

  test('the eight modes, their frames and anchors', () => {
    expect(BODY_MODES.map((m) => [m.mode, m.frames, m.width, m.height, m.originX, m.originY])).toEqual([
      ['NU', 25, 156, 144, 78, 108],
      ['RN', 13, 156, 144, 78, 108],
      ['SC', 16, 156, 144, 78, 108],
      ['A1', 15, 264, 212, 132, 144],
      ['DT', 22, 220, 184, 110, 120],
      ['GH', 8, 220, 184, 110, 120],
      ['KK', 12, 220, 184, 110, 120],
      ['BL', 8, 220, 184, 110, 120],
    ]);
  });

  test('quantizing snaps to the palette and clears faint pixels', () => {
    // A grey ramp; index 0 (transparent) is never chosen.
    const palette = Array.from({ length: 256 }, (_, i) => [i, i, i, 255]);
    palette[0] = [0, 0, 0, 0];
    const lut = paletteLookup(palette);
    expect(lut.every((i) => i > 0)).toBe(true);
    const rgba = new Uint8Array([128, 128, 128, 255, 128, 128, 128, 89, 0, 0, 0, 255]);
    quantize(rgba, palette, lut);
    // 128 brightened: 128 * 1.17 - 16 = 133.76, to the 5-bit step 16 (128 + 4).
    expect([...rgba.subarray(0, 4)]).toEqual([132, 132, 132, 255]);
    expect([...rgba.subarray(4, 8)]).toEqual([0, 0, 0, 0]);
    expect([...rgba.subarray(8, 12)]).toEqual([4, 4, 4, 255]);
  });
});

// The real model, from this Mac's D2R install (the owner's); skipped where there's none.
const INSTALL = process.env.D2R_INSTALL ?? '/path/to/Diablo II Resurrected';
describe.skipIf(!existsSync(INSTALL))('the D2R Warlock', () => {
  test('loads, poses and draws a frame', async () => {
    const { openCascFolder } = await import('../tools/casc/node.ts');
    const { animate, loadWarlock } = await import('../tools/warlock/render/model.ts');
    const { rasterize } = await import('../tools/warlock/render/raster.ts');
    const casc = openCascFolder(INSTALL);
    try {
      const model = loadWarlock((path) => casc.read(path), ['1hs_neutral']);
      expect(model.bones.length).toBeGreaterThan(100);
      expect(model.meshes.length).toBeGreaterThan(5);
      animate(model, '1hs_neutral', 0);
      const pixels = rasterize(model, { angle: 0, scale: 10.35, width: 156, height: 144, originX: 78, originY: 108 });
      const drawn = pixels.filter((v, i) => (i & 3) === 3 && v === 255).length;
      expect(drawn).toBeGreaterThan(500);
      expect(() => loadWarlock((path) => (path.endsWith('.skeleton') ? null : casc.read(path)), ['1hs_neutral'])).toThrow(
        /no data:data\/hd\/character\/player\/warlock\/skeleton\/warlock\.skeleton/,
      );
    } finally {
      casc.close();
    }
  }, 60_000);
});
