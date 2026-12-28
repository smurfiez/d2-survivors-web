// HOR-2747 and HOR-3089: one file whose bytes don't decode stopped the desktop app's whole extraction, a classic
// install's object at Scenery ("Not a DCC file", objectArt → composite) and a D2R sound at Sounds and music ("FLAC:
// reserved subframe type 21"). Every step now reads such a file through lib.ts decodedOrSkip: it's left out with a
// warning, as a file the install lacks is, and named in the step's timing (Timing.leftOut) for the stamp and COPY
// DIAGNOSTICS. What the disk or the system fails (a ReadError, ENOSPC) still stops the extraction, for the setup to say.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DamagedFileError, type Archives } from '../tools/archives.ts';
import { objectArt } from '../tools/extract-scenery.ts';
import { composite, decodedOrSkip, fileFault, takeLeftOut, type Context } from '../tools/lib.ts';
import { ReadError } from '../tools/read-retry.ts';
import { formatDesktop } from '../src/game/diagnostics.ts';

beforeEach(() => {
  takeLeftOut();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const FOLDER = 'data\\global\\objects\\BR';
/** A COF of one layer (HD, LIT in HTH), one direction of one frame: D2's layout (src/d2/cof.ts parseCof). */
function cof() {
  const data = new Uint8Array(28 + 9 + 1 + 1);
  data.set([1, 1, 1]);
  data.set([0, 1, 0, 0, 0, ...[...'HTH'].map((c) => c.charCodeAt(0)), 0], 28);
  return data;
}
const archivesOf = (files: Record<string, Uint8Array>): Archives => ({ read: (path) => files[path] ?? null, has: (path) => path in files, close() {} });

describe('a file that does not decode is left out, not the extraction (HOR-2747, HOR-3089)', () => {
  test("Scenery: an object whose layer isn't DCC draws as one the install lacks", () => {
    const archives = archivesOf({ [`${FOLDER}\\COF\\BRNUHTH.cof`]: cof(), [`${FOLDER}\\HD\\BRHDLITNUHTH.dcc`]: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]) });
    expect(objectArt({ archives } as Context, { Start0: '0', FrameCnt0: '1' }, 'BR', 'NU')).toBeNull();
    expect(takeLeftOut()).toEqual([expect.stringMatching(/^data\\global\\objects\\BR\\HD\\BRHDLITNUHTH\.dcc \(.+\)$/)]);
  });

  test("a COF that doesn't parse is left out too", () => {
    const archives = archivesOf({ [`${FOLDER}\\COF\\BRNUHTH.cof`]: new Uint8Array([1, 1, 1, 0, 0]) });
    expect(composite(archives, FOLDER, 'BR', 'NU', 'HTH', () => 'LIT')).toBeNull();
    expect(takeLeftOut()).toEqual([expect.stringContaining('BRNUHTH.cof (Unexpected COF size')]);
  });

  test("Sounds and music: a sound that won't decode as it's read (D2R's FLAC) is left out", () => {
    const flac = () => {
      throw new Error('FLAC: reserved subframe type 21');
    };
    expect(decodedOrSkip('data\\global\\sfx\\monster\\fallen\\death1.wav', flac)).toBeNull();
    expect(takeLeftOut()).toEqual(['data\\global\\sfx\\monster\\fallen\\death1.wav (FLAC: reserved subframe type 21)']);
    // Taken once: the next step starts with none.
    expect(takeLeftOut()).toEqual([]);
  });

  test("a file the archive holds damaged is left out, but the disk's and the system's failures still stop it", () => {
    expect(decodedOrSkip('a.dcc', () => { throw new DamagedFileError('a.dcc', 'd2data.mpq', 'error 1004'); })).toBeNull();
    expect(fileFault(new RangeError('Offset is outside the bounds of the DataView'))).toBe(true);
    expect(fileFault(Object.assign(new Error('incorrect header check'), { code: 'Z_DATA_ERROR' }))).toBe(true);
    const disk = new ReadError(Object.assign(new Error('i/o error'), { code: 'EIO', syscall: 'read' }), 'd2data.mpq');
    expect(() => decodedOrSkip('b.dcc', () => { throw disk; })).toThrow(disk);
    const full = Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
    expect(() => decodedOrSkip('c.png', () => { throw full; })).toThrow(full);
    expect(fileFault(Object.assign(new Error('tables'), { code: 'EGAMEDATA' }))).toBe(false);
  });

  test("COPY DIAGNOSTICS' desktop line names what the extraction left out", () => {
    const facts = { memory: {}, gpu: {}, gone: [], data: { app: '2026.1026.1', audio: 'wav', leftOut: ['a.dcc (Not a DCC file)'] } };
    expect(formatDesktop(facts)).toContain('data extracted by 2026.1026.1, audio wav; left out a.dcc (Not a DCC file)');
    expect(formatDesktop({ ...facts, data: { app: '2026.1026.1', audio: 'wav' } })).toMatch(/audio wav$/);
  });

  test('every step reads its art and sounds through it, or through composite, which does', () => {
    const steps = ['audio', 'automap', 'classes', 'frontend', 'gear', 'hirelings', 'items', 'missiles', 'monsters', 'scenery', 'tiles', 'town', 'tristram', 'ui', 'units', 'weather'];
    for (const step of steps) {
      const source = readFileSync(`tools/extract-${step}.ts`, 'utf8');
      expect(/decodedOrSkip\(|composite\(|readLayer\(/.test(source), step).toBe(true);
    }
  });
});
