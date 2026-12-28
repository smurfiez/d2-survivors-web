// Lossless WebP twins of the extracted PNGs, for the website (HOR-196): D2's sheets come out 15-25% smaller as
// lossless WebP than as the smallest PNG zlib makes of them, the same pixels to the bit. Every x.png under public/d2
// gets an x.webp beside it; the site's build lists the folders whose PNGs all have an up-to-date twin
// (vite.config.ts), and the page loads those as WebP where the browser decodes it (src/game/d2url.ts). The PNGs stay:
// the desktop app, the dev server without twins and older browsers load them.
//
// Google's cwebp encodes them (brew install webp), as afconvert or ffmpeg encode the audio (encode.ts); without it the
// site keeps loading PNGs. The extraction runs this at its end (extract.ts, extract-one.ts), and it can run alone:
//   node tools/webp.ts [folder under public/d2 …] [--verify] [--jobs N]
// It only encodes PNGs whose twin is missing or older, drops twins whose PNG is gone, and with --verify decodes every
// twin (dwebp) and checks it against its PNG pixel for pixel.
import { execFile, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { inflateSync } from 'node:zlib';

const run = promisify(execFile);

/**
 * cwebp's lossless effort: -z 6 is within 1% of its slowest (-z 9), at a fiftieth of the time (a 1350×1415 monster
 * page: 0.3 s against 16 s). -exact keeps see-through pixels' colour as it is, so the twin decodes to the PNG's bytes.
 */
const CWEBP_ARGS = ['-quiet', '-lossless', '-z', '6', '-exact', '-metadata', 'none'];

/** cwebp (or dwebp) processes at once: half the cores, the extraction's share of the machine. */
const PARALLEL = Math.max(1, Math.floor(availableParallelism() / 2));

/** Whether cwebp is installed. */
export function webpEncoder() {
  return spawnSync('cwebp', ['-version'], { stdio: 'ignore' }).status === 0;
}

/** Every PNG under `dir` with its twin's path, and the twins whose PNG is gone. */
function scan(dir: string, pngs: string[] = [], orphans: string[] = []) {
  const names = new Set(readdirSync(dir));
  for (const name of names) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) scan(path, pngs, orphans);
    else if (name.endsWith('.png')) pngs.push(path);
    else if (name.endsWith('.webp') && !names.has(`${name.slice(0, -5)}.png`)) orphans.push(path);
  }
  return { pngs, orphans };
}

/** The twin of x.png: x.webp. */
const twinOf = (png: string) => `${png.slice(0, -4)}.webp`;

/** Whether `png` has a twin written after it. */
export function twinFresh(png: string) {
  try {
    return statSync(twinOf(png)).mtimeMs >= statSync(png).mtimeMs;
  } catch {
    return false;
  }
}

/**
 * Writes the missing or stale twins of the PNGs under each of `dirs`, `parallel` cwebp at once (niced), and drops the
 * orphans. Returns the PNG and WebP bytes of the twins written.
 */
export async function writeWebpTwins(dirs: string[], { log = true, parallel = PARALLEL } = {}) {
  const pngs: string[] = [];
  const orphans: string[] = [];
  for (const dir of dirs) scan(dir, pngs, orphans);
  for (const orphan of orphans) rmSync(orphan);
  const todo = pngs.filter((png) => !twinFresh(png));
  let pngBytes = 0;
  let webpBytes = 0;
  let done = 0;
  const work = async () => {
    for (let png = todo.pop(); png; png = todo.pop()) {
      const twin = twinOf(png);
      await run('nice', ['-n', '10', 'cwebp', ...CWEBP_ARGS, png, '-o', twin]);
      pngBytes += statSync(png).size;
      webpBytes += statSync(twin).size;
      if (log && ++done % 250 === 0) console.log(`  webp: ${done} written, ${todo.length} to go`);
    }
  };
  await Promise.all(Array.from({ length: parallel }, work));
  if (log && (done || orphans.length)) {
    console.log(`WebP twins: ${done} written (${mb(pngBytes)} of PNG as ${mb(webpBytes)}), ${orphans.length} orphans dropped`);
  }
  return { written: done, pngBytes, webpBytes };
}

const mb = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;

/** Decodes one of the extractor's PNGs (png.ts: any colour type, 1-8 bits, no interlacing) to RGBA. */
export function decodePng(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let width = 0;
  let height = 0;
  let depth = 8;
  let type = 6;
  let palette: Uint8Array = new Uint8Array();
  let alphas: Uint8Array = new Uint8Array();
  const idat: Uint8Array[] = [];
  for (let at = 8; at < png.length; ) {
    const length = view.getUint32(at);
    const kind = String.fromCharCode(...png.subarray(at + 4, at + 8));
    const body = png.subarray(at + 8, at + 8 + length);
    if (kind === 'IHDR') {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      depth = body[8];
      type = body[9];
    } else if (kind === 'PLTE') palette = body;
    else if (kind === 'tRNS') alphas = body;
    else if (kind === 'IDAT') idat.push(body);
    at += 12 + length;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type]!;
  const bpp = Math.max(1, (channels * depth) >> 3);
  const stride = Math.ceil((width * channels * depth) / 8);
  const raw = inflateSync(Buffer.concat(idat));
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = rows.subarray(y * stride, (y + 1) * stride);
    const prior = y ? rows.subarray((y - 1) * stride, y * stride) : new Uint8Array(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? out[i - bpp] : 0;
      const b = prior[i];
      const c = i >= bpp ? prior[i - bpp] : 0;
      let predicted = 0;
      if (filter === 1) predicted = a;
      else if (filter === 2) predicted = b;
      else if (filter === 3) predicted = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        predicted = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[i] = (line[i] + predicted) & 255;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  const sample = (y: number, x: number) => {
    if (depth === 8) return rows[y * stride + x];
    const bit = x * depth;
    return (rows[y * stride + (bit >> 3)] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
  };
  const key = alphas.length === 6 ? [alphas[1], alphas[3], alphas[5]] : null;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (type === 3) {
        const index = sample(y, x);
        rgba[o] = palette[index * 3];
        rgba[o + 1] = palette[index * 3 + 1];
        rgba[o + 2] = palette[index * 3 + 2];
        rgba[o + 3] = index < alphas.length ? alphas[index] : 255;
      } else if (type === 0 || type === 4) {
        rgba[o] = rgba[o + 1] = rgba[o + 2] = rows[y * stride + x * channels];
        rgba[o + 3] = type === 4 ? rows[y * stride + x * 2 + 1] : 255;
      } else {
        const at = y * stride + x * channels;
        rgba[o] = rows[at];
        rgba[o + 1] = rows[at + 1];
        rgba[o + 2] = rows[at + 2];
        rgba[o + 3] = type === 6 ? rows[at + 3] : key && rows[at] === key[0] && rows[at + 1] === key[1] && rows[at + 2] === key[2] ? 0 : 255;
      }
    }
  }
  return { width, height, rgba };
}

/** Decodes a WebP with dwebp to RGBA. */
async function decodeWebp(path: string) {
  const { stdout } = await run('dwebp', ['-quiet', path, '-pam', '-o', '-'], { encoding: 'buffer', maxBuffer: 1 << 30 });
  const end = stdout.indexOf('ENDHDR\n') + 7;
  const header = stdout.subarray(0, end).toString('latin1');
  const width = Number(/WIDTH (\d+)/.exec(header)![1]);
  const height = Number(/HEIGHT (\d+)/.exec(header)![1]);
  return { width, height, rgba: new Uint8Array(stdout.buffer, stdout.byteOffset + end, width * height * 4) };
}

/** Checks every twin under `dirs` against its PNG, pixel for pixel (see-through pixels by alpha alone); the mismatches. */
export async function verifyWebpTwins(dirs: string[], parallel = PARALLEL) {
  const pngs: string[] = [];
  for (const dir of dirs) scan(dir, pngs);
  const bad: string[] = [];
  const work = async () => {
    for (let png = pngs.pop(); png; png = pngs.pop()) {
      if (!twinFresh(png)) continue;
      const a = decodePng(readFileSync(png));
      const b = await decodeWebp(twinOf(png));
      let same = a.width === b.width && a.height === b.height;
      for (let i = 0; same && i < a.rgba.length; i += 4) {
        if (a.rgba[i + 3] !== b.rgba[i + 3]) same = false;
        else if (a.rgba[i + 3] && (a.rgba[i] !== b.rgba[i] || a.rgba[i + 1] !== b.rgba[i + 1] || a.rgba[i + 2] !== b.rgba[i + 2])) same = false;
      }
      if (!same) bad.push(png);
    }
  };
  await Promise.all(Array.from({ length: parallel }, work));
  return bad;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const jobs = args.indexOf('--jobs');
  const parallel = jobs >= 0 ? Math.max(1, Number(args.splice(jobs, 2)[1]) || 1) : PARALLEL;
  const root = join(import.meta.dirname, '..', 'public', 'd2');
  const dirs = args.filter((a) => !a.startsWith('--')).map((dir) => join(root, dir));
  if (!dirs.length) dirs.push(root);
  if (!webpEncoder()) throw new Error('cwebp is not installed (brew install webp)');
  await writeWebpTwins(dirs, { parallel });
  if (args.includes('--verify')) {
    const bad = await verifyWebpTwins(dirs, parallel);
    if (bad.length) {
      console.error(`${bad.length} twins differ from their PNGs:\n  ${bad.join('\n  ')}`);
      process.exit(1);
    }
    console.log('Every twin decodes to its PNG’s pixels.');
  }
}
