// The FLAC decoder (tools/flac.ts, HOR-493), on streams this test encodes itself: every subframe type (constant,
// verbatim, fixed, LPC), wasted bits, Rice partitions with and without escapes, both Rice parameter sizes, the four
// channel assignments, 8/16/24-bit and a short last block. D2R's own FLACs were checked sample for sample against
// ffmpeg's decode (docs/design/2026-10-18-d2r-tables.md); none of them is here.
import { describe, expect, test } from 'vitest';
import { decodeFlac, isFlac } from '../tools/flac.ts';
import { decodeWav } from '../tools/wav.ts';
import { pinAnimdata, soundWav } from '../tools/casc/archives.ts';
import { encodeFlac, pcmOf, signal, type Subframe } from './flacFixture.ts';

describe('FLAC', () => {
  const lpc = (partitionOrder: number): Subframe => ({ type: 'lpc', coefficients: [1900, -1100, 300, -60], precision: 13, shift: 10, partitionOrder });
  const kinds: Subframe[] = [
    { type: 'verbatim' },
    { type: 'fixed', order: 0, partitionOrder: 0 },
    { type: 'fixed', order: 1, partitionOrder: 2 },
    { type: 'fixed', order: 2, partitionOrder: 3, param5: true },
    { type: 'fixed', order: 3, partitionOrder: 1, escape: true },
    { type: 'fixed', order: 4, partitionOrder: 4 },
    lpc(0),
    lpc(3),
  ];

  test.each([8, 16, 24])('decodes mono %i-bit through every subframe type', (depth) => {
    const samples = [signal(4096 * kinds.length - 123, depth, 3)];
    const flac = encodeFlac(samples, 44100, depth, 4096, (f) => ({ assignment: 0, subframes: [kinds[f % kinds.length]] }));
    expect(isFlac(flac)).toBe(true);
    const pcm = decodeFlac(flac);
    expect(pcm).toMatchObject({ channels: 1, sampleRate: 44100, bitsPerSample: depth });
    expect(pcm.data).toEqual(pcmOf(samples, depth));
  });

  test.each([1, 8, 9, 10])('decodes stereo with channel assignment %i', (assignment) => {
    const samples = [signal(3000, 16, 5), signal(3000, 16, 9)];
    const flac = encodeFlac(samples, 22050, 16, 1152, (f) => ({ assignment, subframes: [kinds[(f + 1) % kinds.length], kinds[(f + 4) % kinds.length]] }));
    const pcm = decodeFlac(flac);
    expect(pcm).toMatchObject({ channels: 2, sampleRate: 22050, bitsPerSample: 16 });
    expect(pcm.data).toEqual(pcmOf(samples, 16));
  });

  test('decodes constant subframes, wasted bits, 300 frames and a stream of unknown length', () => {
    const samples = [signal(300 * 64, 16, 2, 3)];
    const flac = encodeFlac(samples, 44100, 16, 64, (f) => ({ assignment: 0, subframes: [kinds[f % kinds.length]], wasted: 3 }), false);
    expect(decodeFlac(flac).data).toEqual(pcmOf(samples, 16));
    const silence = [new Array(1000).fill(-7)];
    expect(decodeFlac(encodeFlac(silence, 44100, 16, 256, () => ({ assignment: 0, subframes: [{ type: 'constant' }] }))).data).toEqual(pcmOf(silence, 16));
  });

  test('rejects what is not FLAC', () => {
    expect(isFlac(new Uint8Array([0x52, 0x49, 0x46, 0x46]))).toBe(false);
    expect(() => decodeFlac(new Uint8Array([1, 2, 3, 4, 5]))).toThrow();
  });
});

describe('D2R sounds as 1.14 WAVs', () => {
  const samples = [signal(30390, 16, 4)];
  const flac = encodeFlac(samples, 44100, 16, 4096, (f) => ({ assignment: 0, subframes: [kinds(f)] }));
  function kinds(f: number): Subframe {
    return f % 2 ? { type: 'fixed', order: 2, partitionOrder: 2 } : { type: 'verbatim' };
  }

  test('a sound 1.14 loops gets its loop back, at its time in the 44.1 kHz file, to the end', () => {
    // 1.14's magicarrow1.wav loops from frame 7214 of 22,050 Hz (tools/casc/pins.ts).
    const pcm = decodeWav(soundWav('data\\global\\sfx\\skill\\amazon\\magicarrow1.wav', flac));
    expect(pcm).toMatchObject({ channels: 1, sampleRate: 44100, bitsPerSample: 16, loop: [14428, 30389] });
    expect(pcm.data).toEqual(pcmOf(samples, 16));
  });

  test('a sound 1.14 plays once has no loop', () => {
    expect(decodeWav(soundWav('data\\global\\sfx\\cursor\\button.wav', flac)).loop).toBeUndefined();
  });
});

test("animdata.d2 gets 1.14's speeds back and loses D2R's records", () => {
  const record = (name: string, frames: number, speed: number) => {
    const r = new Uint8Array(160);
    r.set([...name].map((c) => c.charCodeAt(0)));
    new DataView(r.buffer).setUint32(8, frames, true);
    new DataView(r.buffer).setUint32(12, speed, true);
    r[16 + 6] = 1;
    return r;
  };
  const buckets: Uint8Array[][] = Array.from({ length: 256 }, () => []);
  buckets[3] = [record('AIA2HT1', 12, 227), record('FAA1HTH', 16, 256)];
  buckets[9] = [record('WKA1STF', 14, 256), record('WKNUHTH', 8, 128)];
  const file = (list: Uint8Array[][]) => {
    const parts = list.flatMap((b) => [new Uint8Array(new Uint32Array([b.length]).buffer), ...b]);
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let at = 0;
    for (const p of parts) out.set(p, (at += p.length) - p.length);
    return out;
  };
  const expected = buckets.map((b) => [...b]);
  expected[3] = [record('AIA2HT1', 12, 208), record('FAA1HTH', 16, 256)];
  expected[9] = [record('WKNUHTH', 1, 256)];
  expect(pinAnimdata(file(buckets))).toEqual(file(expected));
});
