// RIFF WAVE in and out. Browsers' decodeAudioData only takes PCM WAV, so IMA ADPCM gets decoded here.

export interface Pcm {
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  /** Interleaved little-endian samples. */
  data: Uint8Array;
  /** Sustain loop from the smpl chunk, in sample frames (D2's looping sounds have one). */
  loop?: [number, number];
}

const PCM = 0x1;
const IMA_ADPCM = 0x11;

/** Reads a WAV file into raw PCM, decoding IMA ADPCM to 16-bit. Throws on anything else. */
export function decodeWav(bytes: Uint8Array): Pcm {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a RIFF WAVE file');

  let format = 0;
  let channels = 0;
  let sampleRate = 0;
  let blockAlign = 0;
  let bitsPerSample = 0;
  let data: Uint8Array | null = null;
  let loop: [number, number] | undefined;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = tag(at);
    // Some files declare a data chunk longer than what's left; take what's there.
    const size = Math.min(view.getUint32(at + 4, true), bytes.length - at - 8);
    if (id === 'fmt ') {
      format = view.getUint16(at + 8, true);
      channels = view.getUint16(at + 10, true);
      sampleRate = view.getUint32(at + 12, true);
      blockAlign = view.getUint16(at + 20, true);
      bitsPerSample = view.getUint16(at + 22, true);
    } else if (id === 'data') {
      data = bytes.subarray(at + 8, at + 8 + size);
    } else if (id === 'smpl' && size >= 60 && view.getUint32(at + 36, true) > 0) {
      // 36 bytes of sampler header, then loops of 24 bytes: id, type, start, end, fraction, play count.
      loop = [view.getUint32(at + 52, true), view.getUint32(at + 56, true)];
    }
    at += 8 + size + (size & 1);
  }
  if (!data || !channels) throw new Error('no fmt or data chunk');
  if (format === PCM) return { channels, sampleRate, bitsPerSample, data, loop };
  if (format === IMA_ADPCM) return { channels, sampleRate, bitsPerSample: 16, data: decodeImaAdpcm(data, channels, blockAlign), loop };
  throw new Error(`unsupported WAV format 0x${format.toString(16)}`);
}

/** A plain 44-byte-header PCM WAV, without the cue, smpl and LIST chunks D2's files carry. */
export function encodeWav({ channels, sampleRate, bitsPerSample, data }: Pcm): Uint8Array {
  const out = new Uint8Array(44 + data.length);
  const view = new DataView(out.buffer);
  const blockAlign = (channels * bitsPerSample) / 8;
  out.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
  view.setUint32(4, 36 + data.length, true);
  out.set([...'WAVEfmt '].map((c) => c.charCodeAt(0)), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, PCM, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  out.set([...'data'].map((c) => c.charCodeAt(0)), 36);
  view.setUint32(40, data.length, true);
  out.set(data, 44);
  return out;
}

export function durationOf({ channels, sampleRate, bitsPerSample, data }: Pcm) {
  return data.length / ((channels * bitsPerSample) / 8) / sampleRate;
}

const STEPS = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157,
  173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707,
  1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635,
  13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];
const INDEX_SHIFT = [-1, -1, -1, -1, 2, 4, 6, 8];

/**
 * Microsoft IMA ADPCM: blocks of `blockAlign` bytes, each starting with a 4-byte header per channel
 * (first sample, step index), then 4-byte runs of eight 4-bit codes per channel, low nibble first.
 */
function decodeImaAdpcm(input: Uint8Array, channels: number, blockAlign: number): Uint8Array {
  const perBlock = ((blockAlign - 4 * channels) * 8) / (4 * channels) + 1;
  const blocks = Math.ceil(input.length / blockAlign);
  const out = new Int16Array(blocks * perBlock * channels);
  let written = 0;
  for (let b = 0; b < blocks; b++) {
    const block = input.subarray(b * blockAlign, Math.min((b + 1) * blockAlign, input.length));
    if (block.length < 4 * channels) break;
    const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
    const predictor: number[] = [];
    const index: number[] = [];
    for (let c = 0; c < channels; c++) {
      predictor[c] = view.getInt16(c * 4, true);
      index[c] = Math.min(88, block[c * 4 + 2]);
      out[written + c] = predictor[c];
    }
    // Samples this block actually holds; the last block is usually short.
    const frames = Math.min(perBlock, 1 + Math.floor(((block.length - 4 * channels) * 2) / channels));
    for (let c = 0; c < channels; c++) {
      for (let i = 1; i < frames; i++) {
        const n = i - 1;
        const byte = block[4 * channels + Math.floor(n / 8) * 4 * channels + c * 4 + Math.floor((n % 8) / 2)];
        const code = n % 2 === 0 ? byte & 0x0f : byte >> 4;
        const step = STEPS[index[c]];
        let diff = step >> 3;
        if (code & 4) diff += step;
        if (code & 2) diff += step >> 1;
        if (code & 1) diff += step >> 2;
        predictor[c] = Math.max(-32768, Math.min(32767, predictor[c] + (code & 8 ? -diff : diff)));
        index[c] = Math.max(0, Math.min(88, index[c] + INDEX_SHIFT[code & 7]));
        out[written + i * channels + c] = predictor[c];
      }
    }
    written += frames * channels;
  }
  return new Uint8Array(out.buffer, 0, written * 2);
}
