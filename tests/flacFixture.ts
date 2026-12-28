// A FLAC encoder for tests (HOR-493): synthetic streams for tools/flac.ts to decode, with every subframe type, Rice
// partitions with and without escapes, both Rice parameter sizes and the four channel assignments. Not a good encoder,
// only a valid one: no Blizzard sound is in the repo.

class BitWriter {
  private bytes: number[] = [];
  private acc = 0;
  private count = 0;
  write(value: number, bits: number) {
    for (let i = bits - 1; i >= 0; i--) {
      this.acc = (this.acc << 1) | (Math.floor(value / 2 ** i) & 1);
      if (++this.count === 8) {
        this.bytes.push(this.acc);
        this.acc = 0;
        this.count = 0;
      }
    }
  }
  signed(value: number, bits: number) {
    this.write(value < 0 ? value + 2 ** bits : value, bits);
  }
  unary(zeros: number) {
    for (let i = 0; i < zeros; i++) this.write(0, 1);
    this.write(1, 1);
  }
  align() {
    if (this.count) this.write(0, 8 - this.count);
  }
  get length() {
    return this.bytes.length;
  }
  done() {
    this.align();
    return this.bytes;
  }
}

export type Subframe =
  | { type: 'constant' }
  | { type: 'verbatim' }
  | { type: 'fixed'; order: number; partitionOrder: number; param5?: boolean; escape?: boolean }
  | { type: 'lpc'; coefficients: number[]; precision: number; shift: number; partitionOrder: number };

const zigzag = (v: number) => (v >= 0 ? v * 2 : -v * 2 - 1);
const FIXED = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]];

function writeResidual(w: BitWriter, residual: number[], order: number, wantedOrder: number, param5 = false, escape = false) {
  // The partitions must divide the block, and the first must hold the warm-up samples: a short last block takes fewer.
  let partitionOrder = wantedOrder;
  const blockSize = residual.length + order;
  while (partitionOrder > 0 && (blockSize % (1 << partitionOrder) || blockSize >> partitionOrder <= order)) partitionOrder--;
  w.write(param5 ? 1 : 0, 2);
  w.write(partitionOrder, 4);
  const partitions = 1 << partitionOrder;
  const per = (residual.length + order) >> partitionOrder;
  let at = 0;
  for (let p = 0; p < partitions; p++) {
    const part = residual.slice(at, at + (p === 0 ? per - order : per));
    at += part.length;
    if (escape && p === 0) {
      w.write(param5 ? 31 : 15, param5 ? 5 : 4);
      // Unencoded: each residual in the bits the largest needs.
      const size = Math.max(...part.map((v) => Math.ceil(Math.log2(Math.abs(v) + 1)) + 1));
      w.write(size, 5);
      for (const v of part) w.signed(v, size);
      continue;
    }
    const mean = part.reduce((s, v) => s + zigzag(v), 0) / Math.max(1, part.length);
    const param = Math.min(param5 ? 30 : 14, Math.max(0, Math.floor(Math.log2(mean + 1))));
    w.write(param, param5 ? 5 : 4);
    for (const v of part) {
      const z = zigzag(v);
      w.unary(Math.floor(z / 2 ** param));
      w.write(z % 2 ** param, param);
    }
  }
}

function writeSubframe(w: BitWriter, samples: number[], depth: number, spec: Subframe, wasted = 0) {
  const shifted = samples.map((s) => s / 2 ** wasted);
  const size = depth - wasted;
  const typeCode = spec.type === 'constant' ? 0 : spec.type === 'verbatim' ? 1 : spec.type === 'fixed' ? 8 + spec.order : 31 + spec.coefficients.length;
  w.write(0, 1);
  w.write(typeCode, 6);
  if (wasted) {
    w.write(1, 1);
    w.unary(wasted - 1);
  } else w.write(0, 1);
  if (spec.type === 'constant') w.signed(shifted[0], size);
  else if (spec.type === 'verbatim') for (const s of shifted) w.signed(s, size);
  else {
    const coefficients = spec.type === 'fixed' ? FIXED[spec.order] : spec.coefficients;
    const shift = spec.type === 'fixed' ? 0 : spec.shift;
    const order = coefficients.length;
    for (let i = 0; i < order; i++) w.signed(shifted[i], size);
    if (spec.type === 'lpc') {
      w.write(spec.precision - 1, 4);
      w.signed(spec.shift, 5);
      for (const c of spec.coefficients) w.signed(c, spec.precision);
    }
    const residual: number[] = [];
    for (let i = order; i < shifted.length; i++) {
      let sum = 0;
      for (let j = 0; j < order; j++) sum += coefficients[j] * shifted[i - 1 - j];
      residual.push(shifted[i] - Math.floor(sum / 2 ** shift));
    }
    if (spec.type === 'fixed') writeResidual(w, residual, order, spec.partitionOrder, spec.param5, spec.escape);
    else writeResidual(w, residual, order, spec.partitionOrder, depth > 16);
  }
}

export interface FrameSpec {
  /** 0-7 independent channels, 8 left/side, 9 side/right, 10 mid/side. */
  assignment: number;
  subframes: Subframe[];
  wasted?: number;
}

/** A FLAC stream of `channels` channels (each samples[c]), cut into frames of `blockSize`. */
export function encodeFlac(samples: number[][], sampleRate: number, depth: number, blockSize: number, frameSpec: (frame: number) => FrameSpec, streamInfoSamples = true) {
  const channels = samples.length;
  const total = samples[0].length;
  const out: number[] = [...'fLaC'].map((c) => c.charCodeAt(0));
  const info = new BitWriter();
  info.write(blockSize, 16);
  info.write(blockSize, 16);
  info.write(0, 24);
  info.write(0, 24);
  info.write(sampleRate, 20);
  info.write(channels - 1, 3);
  info.write(depth - 1, 5);
  info.write(streamInfoSamples ? total : 0, 36);
  for (let i = 0; i < 16; i++) info.write(0, 8);
  const body = info.done();
  // A padding block before STREAMINFO is last, to check other blocks are skipped.
  out.push(0x00, 0, 0, body.length, ...body);
  out.push(0x81, 0, 0, 4, 0, 0, 0, 0);
  const depthCode = { 8: 1, 12: 2, 16: 4, 20: 5, 24: 6 }[depth] ?? 0;
  for (let f = 0, start = 0; start < total; f++, start += blockSize) {
    const n = Math.min(blockSize, total - start);
    const spec = frameSpec(f);
    const w = new BitWriter();
    w.write(0x3ffe, 14);
    w.write(0, 2);
    // Block size: 7 (16 bits follow) for the general case.
    w.write(7, 4);
    w.write(0, 4);
    w.write(spec.assignment, 4);
    w.write(depthCode, 3);
    w.write(0, 1);
    // The frame number, UTF-8: one byte under 128, two bytes above.
    if (f < 128) w.write(f, 8);
    else {
      w.write(0xc0 | (f >> 6), 8);
      w.write(0x80 | (f & 63), 8);
    }
    w.write(n - 1, 16);
    w.write(0, 8);
    const chans = samples.map((s) => s.slice(start, start + n));
    let coded = chans;
    if (spec.assignment >= 8) {
      const [l, r] = chans;
      const side = l.map((v, i) => v - r[i]);
      if (spec.assignment === 8) coded = [l, side];
      else if (spec.assignment === 9) coded = [side, r];
      else coded = [l.map((v, i) => Math.floor((v + r[i]) / 2)), side];
    }
    coded.forEach((c, i) => {
      const extra = (spec.assignment === 8 && i === 1) || (spec.assignment === 9 && i === 0) || (spec.assignment === 10 && i === 1) ? 1 : 0;
      writeSubframe(w, c, depth + extra, spec.subframes[i % spec.subframes.length], spec.wasted ?? 0);
    });
    w.align();
    w.write(0, 16);
    for (const byte of w.done()) out.push(byte);
  }
  return new Uint8Array(out);
}

/** A tone with noise from a fixed seed, in `depth` bits, a multiple of 2^wasted. */
export function signal(length: number, depth: number, seed: number, wasted = 0) {
  let s = seed;
  const peak = 2 ** (depth - 1) - 1;
  return Array.from({ length }, (_, i) => {
    s = (s * 1103515245 + 12345) >>> 0;
    const v = Math.round(0.6 * peak * Math.sin(i / (7 + seed)) + 0.05 * peak * ((s >>> 8) / 2 ** 24 - 0.5));
    return Math.max(-peak, Math.min(peak, Math.round(v / 2 ** wasted) * 2 ** wasted));
  });
}

/** The interleaved little-endian PCM a WAV of these samples holds (8-bit unsigned). */
export function pcmOf(samples: number[][], depth: number) {
  const bytes = Math.ceil(depth / 8);
  const shift = bytes * 8 - depth;
  const out: number[] = [];
  for (let i = 0; i < samples[0].length; i++)
    for (const c of samples) {
      const v = c[i] * 2 ** shift;
      if (bytes === 1) out.push((v + 128) & 0xff);
      else for (let b = 0; b < bytes; b++) out.push(Math.floor(v / 2 ** (8 * b)) & 0xff);
    }
  return new Uint8Array(out);
}
