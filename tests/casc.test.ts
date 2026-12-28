// The CASC reader for D2R installs (HOR-492, tools/casc/): over a synthetic storage built in the test
// (tests/cascFixture.ts), through each file source it offers: in memory, Node's fs, the browser's picked files read
// with FileReaderSync, and OPFS sync access handles. The real install is checked by tools/casc-check.ts, not here.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { constants, deflateRawSync, deflateSync } from 'node:zlib';
import { afterAll, describe, expect, test } from 'vitest';
import { cascArchives, cascNames, isD2RFolder, openD2RArchives } from '../tools/casc/archives.ts';
import { decodeWav } from '../tools/wav.ts';
import { encodeFlac, pcmOf, signal } from './flacFixture.ts';
import { inflateRaw, inflateZlib } from '../tools/casc/inflate.ts';
import { nodeFileSource, nodeInflate, openCascFolder } from '../tools/casc/node.ts';
import { blobFileSource, pickedFiles, syncHandleSource, type BlobLike, type FileSource, type SyncAccessHandleLike } from '../tools/casc/source.ts';
import { decodeBlte, openCasc, parseBuildInfo, parseConfig, UnsupportedChunkError } from '../tools/casc/storage.ts';
import { blte, buildFixture, type Fixture, type FixtureFile } from './cascFixture.ts';

const bytes = (s: string) => new TextEncoder().encode(s);
const md5 = (data: Uint8Array) => createHash('md5').update(data).digest('hex');
/** Compressible but not trivial: words, repeats and runs, from a fixed seed. */
function sample(length: number, seed = 7): Uint8Array {
  const out = new Uint8Array(length);
  let s = seed;
  for (let i = 0; i < length; i++) {
    s = (s * 1103515245 + 12345) >>> 0;
    out[i] = i > 64 && s % 5 === 0 ? out[i - 1 - (s % 60)] : s % 7 === 0 ? 0 : 97 + ((s >>> 16) % 20);
  }
  return out;
}

const FILES: FixtureFile[] = [
  { path: 'data/global/palette/act1/pal.dat', content: sample(768, 1), blte: 'plain' },
  { path: 'data/global/palette/act2/pal.dat', content: sample(768, 2) },
  { path: 'data/global/monsters/fa/cof/faa1hth.cof', content: sample(2533, 3), blte: 'chunks' },
  { path: 'data/global/monsters/fa/a1/faa1hth.dcc', content: sample(40_000, 4), blte: 'nested' },
  { path: 'data/global/excel/monstats.txt', content: bytes('Id\tBaseId\tNameStr\nskeleton1\tskeleton1\tSkeleton\n') },
  { path: 'data/local/lng|eng|string.tbl', content: sample(5000, 5) },
  { path: 'data/global/sfx/misc/click.flac', content: sample(9000, 6), twoSpans: true },
  { path: 'locales/audio/dede/data/local/sfx/akara.flac', content: sample(100, 8), remote: true },
  { path: 'data/global/secret.key', content: sample(64, 9), blte: 'encrypted' },
  // HOR-493's path map: a sound whose 1.14 name has a space, the English loading screen, and a table in excel\base\
  // beside excel\.
  { path: 'data/global/sfx/cursor/intro/amazon_select.flac', content: encodeFlac([signal(5000, 16, 1)], 44100, 16, 4096, () => ({ assignment: 0, subframes: [{ type: 'verbatim' }] })) },
  { path: 'data/global/ui/loading/loadingscreen_eng.dc6', content: sample(300, 11) },
  { path: 'data/global/excel/base/skills.txt', content: bytes('skill\t*Id\tcharclass\r\nBlade Mastery\t127\tbar\r\nWarlock Skill\t357\twar\r\n') },
  { path: 'data/global/excel/skills.txt', content: bytes('skill\t*Id\tcharclass\r\nLadder Skill\t127\tbar\r\n') },
];
const LOOSE: FixtureFile[] = [{ path: 'binaries/d2r.exe', content: sample(300, 10), remote: true }];
const fixture = buildFixture(FILES, LOOSE);
const nameOf = (path: string) => `data:${path.replace(/[/|]/g, '\\')}`;

function memorySource(files: Fixture): FileSource {
  const lower = new Map([...files].map(([path, data]) => [path.toLowerCase(), data]));
  return {
    open(path) {
      const data = lower.get(path.toLowerCase());
      return data ? { size: data.length, read: (offset, length) => data.slice(offset, offset + length) } : null;
    },
    list: (dir) => [...files.keys()].filter((p) => p.toLowerCase().startsWith(`${dir.toLowerCase()}/`) && !p.slice(dir.length + 1).includes('/')).map((p) => p.slice(dir.length + 1)),
    close() {},
  };
}

describe('inflate (the browser path)', () => {
  test('matches node:zlib on stored, fixed and dynamic blocks', () => {
    const inputs = [new Uint8Array(0), sample(1), sample(100), sample(70_000), new Uint8Array(100_000).fill(42), new Uint8Array(sample(5000).map((b) => b * 37))];
    for (const input of inputs)
      for (const options of [{ level: 0 }, { level: 1 }, { level: 9 }, { strategy: constants.Z_FIXED }, { strategy: constants.Z_HUFFMAN_ONLY }, { strategy: constants.Z_RLE }]) {
        expect(md5(inflateZlib(deflateSync(input, options)))).toBe(md5(input));
        expect(md5(inflateRaw(deflateRawSync(input, options), input.length))).toBe(md5(input));
      }
  });

  test('rejects what is not zlib', () => {
    expect(() => inflateZlib(new Uint8Array([1, 2, 3]))).toThrow();
    expect(() => inflateRaw(new Uint8Array([0xff, 0xff, 0xff]))).toThrow();
  });
});

describe('BLTE', () => {
  const content = sample(10_000);
  test.each(['plain', 'zlib', 'chunks', 'nested'] as const)('decodes %s', (kind) => {
    expect(md5(decodeBlte(blte(content, kind)))).toBe(md5(content));
    expect(md5(decodeBlte(blte(content, kind), nodeInflate))).toBe(md5(content));
  });
  test('names an encrypted chunk', () => {
    expect(() => decodeBlte(blte(content, 'encrypted'))).toThrow(UnsupportedChunkError);
  });
});

describe('.build.info and the build config', () => {
  test('parse', () => {
    const rows = parseBuildInfo('Branch!STRING:0|Active!DEC:1|Build Key!HEX:16\neu|1|abc\nus|0|def\n');
    expect(rows).toEqual([
      { Branch: 'eu', Active: '1', 'Build Key': 'abc' },
      { Branch: 'us', Active: '0', 'Build Key': 'def' },
    ]);
    expect(parseConfig('# Build Configuration\n\nroot = 00ff\nvfs-root = aa bb\n')).toEqual({ root: '00ff', 'vfs-root': 'aa bb' });
  });
});

/** The checks every file source must pass. */
function checkStorage(source: FileSource) {
  const casc = openCasc(source);
  expect(casc.version).toBe('3.3.12345');
  expect(casc.buildConfig['build-name']).toBe('1234');

  const names = [...casc.files()].map((f) => f.name).sort();
  expect(names).toEqual([...FILES.map((f) => nameOf(f.path)), 'binaries\\d2r.exe'].sort());

  for (const file of FILES) {
    const name = nameOf(file.path);
    const entry = casc.file(name)!;
    expect(entry.size, name).toBe(file.content.length);
    expect(entry.local, name).toBe(!file.remote);
    expect(casc.has(name), name).toBe(!file.remote);
    if (file.remote) expect(casc.read(name)).toBeNull();
    else if (file.blte === 'encrypted') expect(() => casc.read(name)).toThrow(UnsupportedChunkError);
    else {
      const data = casc.read(name)!;
      expect(md5(data), name).toBe(md5(file.content));
      // The encoding table's CKey is the content's MD5.
      if (entry.spans.length === 1) expect(casc.encoding().ckeyOf(entry.spans[0].ekey)).toBe(md5(file.content));
    }
  }
  expect(casc.file(nameOf(FILES[6].path))!.spans).toHaveLength(2);
  expect(casc.read('binaries\\d2r.exe')).toBeNull();
  expect(casc.read('data:data\\global\\nothing.dc6')).toBeNull();
  expect(casc.has('data:data\\global\\nothing.dc6')).toBe(false);
  // Case and the separator don't matter.
  expect(md5(casc.read('DATA:data/Global/Palette/ACT1/pal.dat')!)).toBe(md5(FILES[0].content));
  casc.close();
}

describe('the storage', () => {
  test('in memory', () => checkStorage(memorySource(fixture)));

  test('the encoding table reads by CKey', () => {
    const casc = openCasc(memorySource(fixture));
    const entry = casc.encoding().byCKey(md5(FILES[1].content))!;
    expect(entry.size).toBe(FILES[1].content.length);
    expect(md5(casc.readEKey(Uint8Array.from(Buffer.from(entry.ekey, 'hex')))!)).toBe(md5(FILES[1].content));
  });

  const dirs: string[] = [];
  afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  test("on Node's fs, matching names without regard to case", () => {
    const dir = mkdtempSync(join(tmpdir(), 'casc-test-'));
    dirs.push(dir);
    // As on a Windows disk: the folders' case differs from the reader's (one case for each folder, as a Windows disk has it:
    // on Linux, DATA and data would be two folders).
    for (const [path, data] of fixture) {
      const out = join(dir, path.replace(/^Data\/data\//, 'DATA/Data/').replace(/^Data\/config\//, 'DATA/CONFIG/'));
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, data);
    }
    checkStorage(nodeFileSource(dir));
    expect(isD2RFolder(nodeFileSource(dir))).toBe(true);
    expect(isD2RFolder(nodeFileSource(join(dir, 'DATA')))).toBe(false);
    const casc = openCascFolder(dir);
    expect(md5(casc.read(nameOf(FILES[3].path))!)).toBe(md5(FILES[3].content));
    casc.close();
    // Reading never changed the folder.
    for (const [path, data] of fixture) if (path.endsWith('.000')) expect(md5(readFileSync(join(dir, 'DATA', 'Data', 'data.000')))).toBe(md5(data));
  });

  test("on the browser's picked files, read with FileReaderSync (a stand-in here)", () => {
    // Blob and FileReaderSync as the worker has them: slice() then a synchronous read of the slice.
    class FakeBlob implements BlobLike {
      private readonly data: Uint8Array;
      readonly webkitRelativePath: string;
      readonly name: string;
      constructor(data: Uint8Array, webkitRelativePath = '', name = '') {
        this.data = data;
        this.webkitRelativePath = webkitRelativePath;
        this.name = name;
      }
      get size() {
        return this.data.length;
      }
      slice(start: number, end: number) {
        return new FakeBlob(this.data.slice(start, end));
      }
      bytes() {
        return this.data;
      }
    }
    let reads = 0;
    const reader = {
      readAsArrayBuffer(blob: never) {
        reads++;
        const data = (blob as FakeBlob).bytes();
        return data.buffer.slice(data.byteOffset, data.byteOffset + data.length) as ArrayBuffer;
      },
    };
    // As <input webkitdirectory> gives them: each path starts with the picked folder's own name.
    const picked = [...fixture].map(([path, data]) => new FakeBlob(data, `My D2R/${path}`, path.split('/').pop()));
    const files = pickedFiles(picked as unknown as File[]);
    expect(files[0][0]).toBe('.build.info');
    checkStorage(blobFileSource(files as unknown as [string, BlobLike][], reader));
    expect(reads).toBeGreaterThan(0);
  });

  test('on OPFS files, read with sync access handles (stand-ins here)', () => {
    let closed = 0;
    const handles: [string, SyncAccessHandleLike][] = [...fixture].map(([path, data]) => [
      path,
      {
        getSize: () => data.length,
        read(buffer, { at }) {
          // A handle may return fewer bytes than asked; return at most 100 at a time.
          const part = data.subarray(at, Math.min(data.length, at + Math.min(100, buffer.length)));
          buffer.set(part);
          return part.length;
        },
        close: () => closed++,
      },
    ]);
    const source = syncHandleSource(handles);
    checkStorage(source);
    expect(closed).toBe(handles.length);
  });
});

describe('as Archives (tools/mpq.ts)', () => {
  test("serves 1.14's MPQ paths from the data mount", () => {
    const archives = openD2RArchives(memorySource(fixture));
    expect(md5(archives.read('data\\global\\palette\\ACT1\\pal.dat')!)).toBe(md5(FILES[0].content));
    expect(md5(archives.read('data\\local\\LNG\\eng\\string.tbl')!)).toBe(md5(FILES[5].content));
    expect(archives.has('data\\global\\excel\\monstats.txt')).toBe(true);
    expect(archives.has('data\\global\\excel\\uniqueitems.txt')).toBe(false);
    expect(archives.read('data\\global\\excel\\uniqueitems.txt')).toBeNull();
    archives.close();
    expect(cascArchives(openCasc(memorySource(fixture))).has('data\\global\\sfx\\misc\\click.flac')).toBe(true);
  });

  test("maps 1.14's names to D2R's and hands back 1.14's formats (HOR-493)", () => {
    expect(cascNames('data\\global\\sfx\\cursor\\intro\\Amazon Select.wav')).toEqual([
      'data:data\\global\\sfx\\cursor\\intro\\amazon select.flac',
      'data:data\\global\\sfx\\cursor\\intro\\amazon_select.flac',
    ]);
    expect(cascNames('data\\global\\excel\\Skills.txt')).toEqual(['data:data\\global\\excel\\base\\skills.txt', 'data:data\\global\\excel\\skills.txt']);
    const archives = openD2RArchives(memorySource(fixture));
    // The FLAC, decoded, as the PCM WAV 1.14 has.
    expect(archives.has('data\\global\\sfx\\cursor\\intro\\amazon select.wav')).toBe(true);
    const pcm = decodeWav(archives.read('data\\global\\sfx\\cursor\\intro\\amazon select.wav')!);
    expect(pcm).toMatchObject({ channels: 1, sampleRate: 44100, bitsPerSample: 16 });
    expect(pcm.data).toEqual(pcmOf([signal(5000, 16, 1)], 16));
    expect(archives.read('data\\global\\sfx\\cursor\\intro\\barbarian select.wav')).toBeNull();
    expect(md5(archives.read('data\\global\\ui\\Loading\\loadingscreen.dc6')!)).toBe(md5(FILES[10].content));
    // excel\base\ first, in 1.14's shape: Id, Sword Mastery, without D2R's rows past 1.14's 357.
    const skills = new TextDecoder().decode(archives.read('data\\global\\excel\\skills.txt')!);
    expect(skills.split('\r\n')).toEqual(['skill\tId\tcharclass', 'Sword Mastery\t127\tbar', 'Warlock Skill\t357\twar', '']);
    archives.close();
  });
});

test('the reader a worker bundles imports nothing from Node', () => {
  for (const file of ['casc/storage.ts', 'casc/source.ts', 'casc/inflate.ts', 'casc/archives.ts', 'casc/tables.ts', 'casc/pins.ts', 'flac.ts', 'wav.ts', 'archives.ts']) {
    const code = new TextDecoder().decode(readFileSync(join(import.meta.dirname, '..', 'tools', file)));
    expect(code, file).not.toMatch(/from ['"]node:|require\(|from ['"](fs|path|zlib)['"]/);
    // Nothing from tools/mpq.ts, which loads StormLib.
    expect(code, file).not.toMatch(/from ['"][./]*mpq\.ts['"]/);
  }
});
