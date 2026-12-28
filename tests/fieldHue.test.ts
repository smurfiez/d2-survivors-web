// The Cow tier's hue over the field reads no alpha (HOR-8153, src/game/fieldHue.ts), so the world layer keeps its
// merged batches under it (worldBatch.ts, tested in worldBatch.test.ts). Pixi's ColorMatrixFilter divides a pixel by its
// alpha and multiplies back; a hue turn is linear and has no offset, so turning the premultiplied colour as it comes is
// the same pixel wherever the alpha is above 0, and keeps added art's colour where the merged batch wrote alpha 0.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ColorMatrixFilter, DOMAdapter } from 'pixi.js';
import { describe, expect, test } from 'vitest';
import { FieldHue } from '../src/game/fieldHue.ts';

// No WebGL here: a shader's program asks a canvas for its precision (worldBatch.test, monsterBar.test).
DOMAdapter.set({ ...DOMAdapter.get(), createCanvas: () => ({ getContext: () => null }) as unknown as HTMLCanvasElement });

type Rgba = [number, number, number, number];

/** Pixi's colorMatrixFilter.frag at uAlpha 1, on a premultiplied pixel. */
function pixis(m: number[], [r, g, b, a]: Rgba): Rgba {
  const [ur, ug, ub] = a > 0 ? [r / a, g / a, b / a] : [r, g, b];
  const row = (i: number) => m[i] * ur + m[i + 1] * ug + m[i + 2] * ub + m[i + 3] * a + m[i + 4];
  const out = row(15);
  return [row(0) * out, row(5) * out, row(10) * out, out];
}

/** FieldHue's shader at uAlpha 1: the 3x3 turn on the premultiplied colour, alpha kept. */
function ours(m: number[], [r, g, b, a]: Rgba): Rgba {
  const row = (i: number) => m[i] * r + m[i + 1] * g + m[i + 2] * b;
  return [row(0), row(5), row(10), a];
}

describe("the Cow tier's hue (FieldHue)", () => {
  test('turns the hue with no offset and no alpha terms, as hue() makes it', () => {
    for (const degrees of [-25, -7.5, 3, 25]) {
      const hue = new FieldHue();
      hue.turn(degrees);
      const plain = new ColorMatrixFilter();
      plain.hue(degrees, false);
      expect(hue.matrix).toEqual(plain.matrix);
      const m = hue.matrix;
      expect([m[3], m[4], m[8], m[9], m[13], m[14]]).toEqual([0, 0, 0, 0, 0, 0]);
      expect(m.slice(15)).toEqual([0, 0, 0, 1, 0]);
    }
  });

  test("gives Pixi's pixel wherever the field has alpha, and keeps added art's colour where it has none", () => {
    const hue = new FieldHue();
    hue.turn(25);
    const m = hue.matrix;
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 500; i++) {
      const a = i % 5 === 0 ? 1 : random();
      const pixel: Rgba = [random() * a, random() * a, random() * a, a];
      const [p, o] = [pixis(m, pixel), ours(m, pixel)];
      for (let k = 0; k < 4; k++) expect(o[k]).toBeCloseTo(p[k], 9);
    }
    // Added art drawn in a merged batch over nothing: colour, alpha 0. Pixi's shader blacks it out.
    const added: Rgba = [0.6, 0.3, 0.1, 0];
    expect(pixis(m, added).slice(0, 3)).toEqual([0, 0, 0]);
    expect(ours(m, added).slice(0, 3).some((c) => c > 0.1)).toBe(true);
  });

  test("its WebGL shader is its own, says it reads no alpha, and divides by none", () => {
    const hue = new FieldHue();
    expect(hue.alphaBlind).toBe(true);
    const fragment = hue.glProgram.fragment;
    expect(fragment).toMatch(/finalColor = vec4\(mix\(c\.rgb, turned, uAlpha\), c\.a\)/);
    expect(fragment).not.toMatch(/\/=\s*c(olor)?\.a/);
  });

  test('is what Game paints the field with', () => {
    const game = readFileSync(fileURLToPath(new URL('../src/game/Game.ts', import.meta.url)), 'utf8');
    expect(game).toMatch(/this\.hueFilter \?\?= new FieldHue\(\);/);
    expect(game).not.toMatch(/new ColorMatrixFilter\(\)/);
  });
});
