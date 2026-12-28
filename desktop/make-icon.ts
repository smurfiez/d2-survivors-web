// Makes desktop/icon.ico, the Windows icon (installer, uninstaller, the .exe and the window), from our
// public/icon-512.png. The .ico is committed, so a build needs only this when the icon changes. Resizes with sips, so
// it runs on a Mac:
//   node desktop/make-icon.ts
// Every size below 256 is a 32-bit BMP (with alpha), which every Windows reader takes, NSIS's included; 256 is a PNG,
// as Windows Vista and later expect.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

const root = join(import.meta.dirname, '..');
const source = join(root, 'public', 'icon-512.png');
const out = join(import.meta.dirname, 'icon.ico');
const SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];

/** An 8-bit RGBA PNG (what sips writes for our icon) as raw RGBA rows, top to bottom. */
function decodePng(png: Buffer) {
  let at = 8;
  let width = 0;
  let height = 0;
  const data: Buffer[] = [];
  while (at < png.length) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 6 || body[12] !== 0) throw new Error('Expected a non-interlaced 8-bit RGBA PNG');
    } else if (type === 'IDAT') data.push(body);
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? pixels[y * stride + x - 4] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? pixels[(y - 1) * stride + x - 4] : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      const predictor = [0, a, b, (a + b) >> 1, paeth][filter];
      if (predictor === undefined) throw new Error(`Unknown PNG filter ${filter}`);
      pixels[y * stride + x] = (line[x] + predictor) & 0xff;
    }
  }
  return { width, height, pixels };
}

/** An icon entry's 32-bit BMP: the header, BGRA rows bottom to top, and an all-clear AND mask (alpha does the work). */
function bmpEntry(png: Buffer) {
  const { width, height, pixels } = decodePng(png);
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(width, 4);
  header.writeInt32LE(height * 2, 8); // XOR image and AND mask, stacked
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const xor = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      const to = ((height - 1 - y) * width + x) * 4;
      xor[to] = pixels[from + 2];
      xor[to + 1] = pixels[from + 1];
      xor[to + 2] = pixels[from];
      xor[to + 3] = pixels[from + 3];
    }
  }
  const maskStride = Math.ceil(width / 32) * 4;
  return Buffer.concat([header, xor, Buffer.alloc(maskStride * height)]);
}

const work = mkdtempSync(join(tmpdir(), 'd2s-icon-'));
try {
  const entries = SIZES.map((size) => {
    const file = join(work, `${size}.png`);
    execFileSync('sips', ['-z', String(size), String(size), source, '--out', file], { stdio: 'ignore' });
    const png = readFileSync(file);
    return { size, data: size >= 256 ? png : bmpEntry(png) };
  });
  const head = Buffer.alloc(6 + 16 * entries.length);
  head.writeUInt16LE(1, 2); // an icon
  head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    head[at] = size >= 256 ? 0 : size;
    head[at + 1] = size >= 256 ? 0 : size;
    head.writeUInt16LE(1, at + 4); // planes
    head.writeUInt16LE(32, at + 6); // bits per pixel
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  writeFileSync(out, Buffer.concat([head, ...entries.map((e) => e.data)]));
  console.log(`Wrote ${out}: ${SIZES.join(', ')} px, ${offset} bytes`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
