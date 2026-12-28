// A FLAC decoder in plain TypeScript (HOR-493): D2R keeps its SD sounds as FLAC, and the extraction wants the PCM a
// 1.14 WAV holds. No Node import, so it runs the same in Node and in the browser's worker.
//
// It follows the format as xiph.org documents it (RFC 9639): the STREAMINFO block, then frames of one block of samples
// each, every channel a subframe (CONSTANT, VERBATIM, FIXED or LPC, with partitioned Rice residuals), and the stereo
// decorrelations (left/side, side/right, mid/side). Other metadata blocks are skipped. The frame and file checksums
// (CRC-8, CRC-16, MD5) are not checked: CASC has already checked the file's bytes against their MD5.

import type { Pcm } from './wav.ts';

export const isFlac = (bytes: Uint8Array) => bytes.length >= 4 && bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43;

class Bits {
  private readonly bytes: Uint8Array;
  private at: number;
  /** Up to 32 bits not yet read, the next ones highest. */
  private cache = 0;
  private count = 0;
  constructor(bytes: Uint8Array, start: number) {
    this.bytes = bytes;
    this.at = start;
  }
  /** The byte the next read starts in, once aligned. */
  get position() {
    return this.at - (this.count >> 3);
  }
  private fill() {
    while (this.count <= 24) {
      const byte = this.at < this.bytes.length ? this.bytes[this.at] : 0;
      this.at++;
      this.cache = (this.cache | (byte << (24 - this.count))) >>> 0;
      this.count += 8;
    }
  }
  /** `n` bits (0-32) as an unsigned number. */
  read(n: number): number {
    if (n === 0) return 0;
    if (n > 24) {
      const high = this.read(n - 16);
      return high * 65536 + this.read(16);
    }
    if (this.count < n) this.fill();
    const value = this.cache >>> (32 - n);
    this.cache = (this.cache << n) >>> 0;
    this.count -= n;
    return value;
  }
  /** `n` bits as a two's-complement number. */
  signed(n: number): number {
    if (n === 0) return 0;
    const value = this.read(n);
    return n === 32 ? value | 0 : value >= 2 ** (n - 1) ? value - 2 ** n : value;
  }
  /** The zeros before the next 1, and the 1. */
  unary(): number {
    let zeros = 0;
    for (;;) {
      if (this.count === 0) this.fill();
      if (this.cache === 0) {
        zeros += this.count;
        this.count = 0;
        this.cache = 0;
        continue;
      }
      const lead = Math.clz32(this.cache);
      if (lead < this.count) {
        zeros += lead;
        // A shift by 32 is a shift by 0 in JavaScript.
        this.cache = lead === 31 ? 0 : (this.cache << (lead + 1)) >>> 0;
        this.count -= lead + 1;
        return zeros;
      }
      zeros += this.count;
      this.count = 0;
      this.cache = 0;
    }
  }
  align() {
    const drop = this.count & 7;
    this.cache = (this.cache << drop) >>> 0;
    this.count -= drop;
  }
}

export interface FlacInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  /** Samples per channel, or 0 when STREAMINFO doesn't say. */
  samples: number;
}

/** STREAMINFO's numbers, and where the first frame starts. */
function readStreamInfo(bytes: Uint8Array): FlacInfo & { framesAt: number } {
  if (!isFlac(bytes)) throw new Error('not a FLAC stream');
  let at = 4;
  let info: FlacInfo | null = null;
  for (;;) {
    if (at + 4 > bytes.length) throw new Error('FLAC: metadata runs past the end');
    const last = bytes[at] & 0x80;
    const type = bytes[at] & 0x7f;
    const size = (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3];
    if (type === 0) {
      const b = bytes.subarray(at + 4, at + 4 + size);
      info = {
        sampleRate: (b[10] << 12) | (b[11] << 4) | (b[12] >> 4),
        channels: ((b[12] >> 1) & 7) + 1,
        bitsPerSample: (((b[12] & 1) << 4) | (b[13] >> 4)) + 1,
        samples: (b[13] & 15) * 2 ** 32 + ((b[14] << 24) | (b[15] << 16) | (b[16] << 8) | b[17]) >>> 0,
      };
    }
    at += 4 + size;
    if (last) break;
  }
  if (!info) throw new Error('FLAC: no STREAMINFO');
  return { ...info, framesAt: at };
}

const BLOCK_SIZES = [0, 192, 576, 1152, 2304, 4608, 0, 0, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768];
const SAMPLE_SIZES = [0, 8, 12, 0, 16, 20, 24, 32];

/** Decodes a whole FLAC stream to interleaved little-endian PCM, at its own rate, channels and bit depth. */
export function decodeFlac(bytes: Uint8Array): Pcm {
  const info = readStreamInfo(bytes);
  const { channels, bitsPerSample } = info;
  if (bitsPerSample > 24) throw new Error(`FLAC: ${bitsPerSample}-bit samples are not supported`);
  const bytesPerSample = (bitsPerSample + 7) >> 3;
  // Grown as frames come when STREAMINFO doesn't give the length.
  let capacity = info.samples || 1 << 16;
  let out = new Uint8Array(capacity * channels * bytesPerSample);
  let written = 0;
  const bits = new Bits(bytes, info.framesAt);
  const work: Int32Array[] = [];
  while (bits.position + 2 <= bytes.length) {
    const start = bits.position;
    // The sync code, 14 bits of 1s then a 0 and the blocking strategy.
    if (bytes[start] !== 0xff || (bytes[start + 1] & 0xfe) !== 0xf8) {
      // Past the last frame there may be a tag; anywhere else a frame was misread.
      if (info.samples && written >= info.samples) break;
      throw new Error(`FLAC: lost frame sync at byte ${start}`);
    }
    bits.read(16);
    const sizeCode = bits.read(4);
    const rateCode = bits.read(4);
    const assignment = bits.read(4);
    const depthCode = bits.read(3);
    bits.read(1);
    // The frame or sample number, UTF-8 coded: skipped.
    const lead = bits.read(8);
    for (let more = lead >= 0xfe ? 6 : lead >= 0xfc ? 5 : lead >= 0xf8 ? 4 : lead >= 0xf0 ? 3 : lead >= 0xe0 ? 2 : lead >= 0xc0 ? 1 : 0; more > 0; more--) bits.read(8);
    let blockSize = BLOCK_SIZES[sizeCode];
    if (sizeCode === 1) blockSize = 192;
    else if (sizeCode >= 2 && sizeCode <= 5) blockSize = 576 << (sizeCode - 2);
    else if (sizeCode === 6) blockSize = bits.read(8) + 1;
    else if (sizeCode === 7) blockSize = bits.read(16) + 1;
    if (rateCode === 12) bits.read(8);
    else if (rateCode === 13 || rateCode === 14) bits.read(16);
    const depth = depthCode === 0 ? bitsPerSample : SAMPLE_SIZES[depthCode];
    // The header's CRC-8.
    bits.read(8);
    const frameChannels = assignment <= 7 ? assignment + 1 : 2;
    if (frameChannels !== channels) throw new Error('FLAC: a frame with another channel count');
    for (let c = 0; c < frameChannels; c++) {
      if (!work[c] || work[c].length < blockSize) work[c] = new Int32Array(blockSize);
      // The side channel carries one more bit.
      const extra = (assignment === 8 && c === 1) || (assignment === 9 && c === 0) || (assignment === 10 && c === 1) ? 1 : 0;
      readSubframe(bits, work[c], blockSize, depth + extra);
    }
    if (assignment >= 8) {
      const a = work[0];
      const b = work[1];
      for (let i = 0; i < blockSize; i++) {
        if (assignment === 8) b[i] = a[i] - b[i];
        else if (assignment === 9) a[i] = a[i] + b[i];
        else {
          const side = b[i];
          const mid = (a[i] << 1) | (side & 1);
          a[i] = (mid + side) >> 1;
          b[i] = (mid - side) >> 1;
        }
      }
    }
    bits.align();
    // The frame's CRC-16.
    bits.read(16);
    if (written + blockSize > capacity) {
      capacity = Math.max(capacity * 2, written + blockSize);
      const grown = new Uint8Array(capacity * channels * bytesPerSample);
      grown.set(out);
      out = grown;
    }
    let o = written * channels * bytesPerSample;
    // 8-bit WAV is unsigned; 12- and 20-bit samples are written in 16 and 24 bits, shifted up as WAV wants.
    const shift = bytesPerSample * 8 - bitsPerSample;
    for (let i = 0; i < blockSize; i++) {
      for (let c = 0; c < channels; c++) {
        const s = work[c][i] << shift;
        if (bytesPerSample === 1) out[o++] = (s + 128) & 0xff;
        else if (bytesPerSample === 2) {
          out[o++] = s & 0xff;
          out[o++] = (s >> 8) & 0xff;
        } else {
          out[o++] = s & 0xff;
          out[o++] = (s >> 8) & 0xff;
          out[o++] = (s >> 16) & 0xff;
        }
      }
    }
    written += blockSize;
  }
  const frames = info.samples ? Math.min(info.samples, written) : written;
  return { channels, sampleRate: info.sampleRate, bitsPerSample: bytesPerSample * 8, data: out.subarray(0, frames * channels * bytesPerSample) };
}

const FIXED: number[][] = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]];

function readSubframe(bits: Bits, out: Int32Array, blockSize: number, depth: number) {
  bits.read(1);
  const type = bits.read(6);
  let wasted = 0;
  if (bits.read(1)) wasted = bits.unary() + 1;
  const size = depth - wasted;
  if (type === 0) {
    const value = bits.signed(size);
    out.fill(value, 0, blockSize);
  } else if (type === 1) {
    for (let i = 0; i < blockSize; i++) out[i] = bits.signed(size);
  } else if (type >= 8 && type <= 12) {
    const order = type - 8;
    for (let i = 0; i < order; i++) out[i] = bits.signed(size);
    readResidual(bits, out, blockSize, order);
    predict(out, blockSize, FIXED[order], 0, order);
  } else if (type >= 32) {
    const order = type - 31;
    for (let i = 0; i < order; i++) out[i] = bits.signed(size);
    const precision = bits.read(4) + 1;
    if (precision === 16) throw new Error('FLAC: invalid LPC precision');
    const shift = bits.signed(5);
    const coefficients: number[] = [];
    for (let i = 0; i < order; i++) coefficients.push(bits.signed(precision));
    readResidual(bits, out, blockSize, order);
    predict(out, blockSize, coefficients, Math.max(0, shift), order);
  } else {
    throw new Error(`FLAC: reserved subframe type ${type}`);
  }
  if (wasted) for (let i = 0; i < blockSize; i++) out[i] <<= wasted;
}

/** Adds each sample's prediction from the `order` before it to its residual, in place. */
function predict(out: Int32Array, blockSize: number, coefficients: number[], shift: number, order: number) {
  if (order === 0) return;
  // Sums can pass 2^31 at 24 bits with long predictors; Numbers hold them exactly up to 2^53.
  for (let i = order; i < blockSize; i++) {
    let sum = 0;
    for (let j = 0; j < order; j++) sum += coefficients[j] * out[i - 1 - j];
    out[i] += Math.floor(sum / 2 ** shift);
  }
}

/** The residual after `order` warm-up samples, into out[order..]. */
function readResidual(bits: Bits, out: Int32Array, blockSize: number, order: number) {
  const method = bits.read(2);
  if (method > 1) throw new Error('FLAC: reserved residual coding');
  const paramBits = method === 0 ? 4 : 5;
  const escape = method === 0 ? 15 : 31;
  const partitionOrder = bits.read(4);
  const partitions = 1 << partitionOrder;
  const perPartition = blockSize >> partitionOrder;
  let i = order;
  for (let p = 0; p < partitions; p++) {
    const count = p === 0 ? perPartition - order : perPartition;
    const param = bits.read(paramBits);
    if (param === escape) {
      const size = bits.read(5);
      for (let n = 0; n < count; n++) out[i++] = bits.signed(size);
      continue;
    }
    for (let n = 0; n < count; n++) {
      const value = bits.unary() * 2 ** param + bits.read(param);
      // Zigzag: even values are positive, odd ones negative.
      out[i++] = value % 2 === 0 ? value / 2 : -(value + 1) / 2;
    }
  }
}
