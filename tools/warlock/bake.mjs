import { animate, shot } from './render.mjs';
import fs from 'node:fs';
import sharp from 'sharp';
import { read, close, version } from './source.mjs';
import { clockwise } from '../../src/d2/cof.ts';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const parent = fileURLToPath(new URL('../../.playwright-mcp/', import.meta.url));
const output = fs.mkdtempSync(join(parent, 'warlock-sheets-'));
console.log('D2R', version, 'rendering to', output);
let pal = read('global/palette/act1/pal.dat');
close();
let lut = new Uint16Array(32 ** 3);
for (let i = 0; i < lut.length; i++) {
  let r = (i >> 10) * 8 + 4,
    g = ((i >> 5) & 31) * 8 + 4,
    b = (i & 31) * 8 + 4,
    best = Infinity;
  for (let j = 1; j < 256; j++) {
    let v = 3 * (pal[j * 3 + 2] - r) ** 2 + 4 * (pal[j * 3 + 1] - g) ** 2 + 2 * (pal[j * 3] - b) ** 2;
    if (v < best) {
      best = v;
      lut[i] = j * 3;
    }
  }
}
const SS = 4;
function pixels(buf) {
  let out = Buffer.alloc(buf.length);
  for (let i = 0; i < buf.length; i += 4) {
    if (buf[i + 3] < 90) continue;
    let a = buf[i],
      b = buf[i + 1],
      c = buf[i + 2],
      avg = (a + b + c) / 3;
    let ch = (n) => Math.min(255, Math.max(0, n * 1.17 + (n - avg) * 0.22 - 16)) >> 3;
    let ix = lut[(ch(a) << 10) + (ch(b) << 5) + ch(c)];
    out[i] = pal[ix + 2];
    out[i + 1] = pal[ix + 1];
    out[i + 2] = pal[ix];
    out[i + 3] = 255;
  }
  return out;
}
// Frame size and foot anchor are fixed across all 16 directions for each mode.
// The levitated attack covers a wider arc than the hero's running and casting poses.
const modes = {
  neutral: [25, 156, 144, 78, 108],
  run: [13, 156, 144, 78, 108],
  cast: [16, 156, 144, 78, 108],
  attack1: [15, 264, 212, 132, 144],
  death: [22, 220, 184, 110, 120],
  gethit: [8, 220, 184, 110, 120],
  kick: [12, 220, 184, 110, 120],
  block: [8, 220, 184, 110, 120],
};
const meta = {},
  order = clockwise(16);
for (let [mode, [n, W, H, X, Y]] of Object.entries(modes)) {
  let out = Buffer.alloc(W * H * 4 * n * 16),
    clipped = 0;
  for (let f = 0; f < n; f++) {
    animate((mode === 'death' ? 'hth_' : '1hs_') + mode, f / n);

    for (let d = 0; d < 16; d++) {
      let buf = pixels(
        await shot((-d * Math.PI) / 8, 10.35 * SS, W * SS, H * SS, X * SS, Y * SS)
          .resize(W, H, { kernel: 'lanczos3' })
          .raw()
          .toBuffer(),
      );
      if (!buf.some((v, i) => i % 4 === 3 && v)) throw Error('Empty frame ' + [mode, d, f]);
      for (let y = 0; y < H; y++) {
        if (buf[4 * y * W + 3] || buf[4 * (y + 1) * W - 1]) clipped++;
        if (y === 0 || y === H - 1) for (let x = 0; x < W; x++) if (buf[(y * W + x) * 4 + 3]) clipped++;
        buf.copy(out, 4 * ((order[d] * H + y) * W * n + f * W), 4 * y * W, 4 * (y + 1) * W);
      }
    }
  }
  if (clipped) throw Error(mode + ' clipped pixels: ' + clipped);
  console.log(mode, n * 16, 'frames');
  await sharp(out, { raw: { width: W * n, height: H * 16, channels: 4 } })
    .png()
    .toFile(join(output, mode + '.png'));
  meta[mode] = { frameWidth: W, frameHeight: H, originX: X, originY: Y, framesPerDirection: n, directions: 16 };
}
// Write the manifest last. An interrupted bake is never a playable cache.
fs.writeFileSync(join(output, 'baked.json'), JSON.stringify(meta));
console.log('Ready:', output);
