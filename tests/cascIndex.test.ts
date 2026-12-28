// HOR-2063: Battle.net's index can name a key more than once, the first a stale location that now holds another
// blob ("CASC: data header doesn't match <ekey>"), or one whose header holds the key over bytes since rewritten (zlib's
// "invalid distance too far back"). The reader keeps every entry for a key and tries them in turn, prefers the index
// versions Data/data/shmem names, and a failure says what each location held. Over tests/cascFixture.ts's storage,
// with its .idx files rewritten here.
import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { adviceFor } from '../desktop/setup/failure.ts';
import type { FileSource } from '../tools/casc/source.ts';
import { md5 as md5Ts } from '../tools/casc/md5.ts';
import { checkBlte, indexFiles, openCasc, parseShmem, toHex } from '../tools/casc/storage.ts';
import { buildFixture, type Fixture, type FixtureFile } from './cascFixture.ts';

const md5 = (data: Uint8Array) => createHash('md5').update(data).digest('hex');
const bytes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed * 7) % 251);
const FILES: FixtureFile[] = [
  { path: 'data/global/palette/act1/pal.dat', content: bytes(768, 1) },
  { path: 'data/global/palette/act2/pal.dat', content: bytes(768, 2), blte: 'chunks' },
  { path: 'data/global/excel/monstats.txt', content: bytes(3000, 3) },
];
const PAL = 'data:data\\global\\palette\\act1\\pal.dat';
const OTHER = 'data:data\\global\\palette\\act2\\pal.dat';
const ACTIVE = ['Data/data/0000000002.idx', 'Data/data/0100000003.idx'];

function memorySource(files: Fixture): FileSource {
  return {
    open(path) {
      const data = files.get(path);
      return data ? { size: data.length, read: (offset, length) => data.slice(offset, offset + length) } : null;
    },
    list: (dir) => [...files.keys()].filter((p) => p.startsWith(`${dir}/`) && !p.slice(dir.length + 1).includes('/')).map((p) => p.slice(dir.length + 1)),
    close() {},
  };
}

/** An .idx file's 18-byte entries: the key (9), the location (5, archive 0 here), the size (LE 32). */
const rowsOf = (idx: Uint8Array) => {
  const length = idx[0x20] | (idx[0x21] << 8) | (idx[0x22] << 16);
  return Array.from({ length: length / 18 }, (_, i) => idx.slice(0x28 + i * 18, 0x28 + (i + 1) * 18));
};
const withRows = (idx: Uint8Array, rows: Uint8Array[]) => {
  const out = new Uint8Array(0x28 + rows.length * 18);
  out.set(idx.subarray(0, 0x20));
  const n = rows.length * 18;
  out.set([n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24], 0x20);
  rows.forEach((row, i) => out.set(row, 0x28 + i * 18));
  return out;
};
const row = (key: Uint8Array, offset: number, size: number) =>
  Uint8Array.from([...key.subarray(0, 9), 0, offset >>> 24, (offset >> 16) & 255, (offset >> 8) & 255, offset & 255, size & 255, (size >> 8) & 255, (size >> 16) & 255, size >>> 24]);
const offsetOf = (r: Uint8Array) => ((r[10] << 24) | (r[11] << 16) | (r[12] << 8) | r[13]) >>> 0;
const sizeOf = (r: Uint8Array) => (r[14] | (r[15] << 8) | (r[16] << 16) | (r[17] << 24)) >>> 0;
const keyOf = (r: Uint8Array) => toHex(r.subarray(0, 9));

/** The fixture, the EKeys of two of its files, and where each one's index entry is. */
function setup() {
  const files = buildFixture(FILES);
  const casc = openCasc(memorySource(files));
  const pal = casc.file(PAL)!.spans[0].ekey;
  const other = casc.file(OTHER)!.spans[0].ekey;
  casc.close();
  const find = (ekey: Uint8Array) => {
    for (const path of ACTIVE) {
      const rows = rowsOf(files.get(path)!);
      const at = rows.findIndex((r) => keyOf(r) === toHex(ekey, 9));
      if (at >= 0) return { path, rows, at, offset: offsetOf(rows[at]), size: sizeOf(rows[at]) };
    }
    throw new Error('not in the index');
  };
  return { files, pal, other, find };
}

describe('a key with several index entries', () => {
  test('the first stale, pointing at another blob: the next one is read', () => {
    const { files, pal, other, find } = setup();
    const entry = find(pal);
    const elsewhere = find(other);
    const rows = [...entry.rows];
    rows.splice(entry.at, 0, row(pal, elsewhere.offset, elsewhere.size));
    files.set(entry.path, withRows(files.get(entry.path)!, rows));
    const casc = openCasc(memorySource(files));
    expect(md5(casc.read(PAL)!)).toBe(md5(FILES[0].content));
    expect(md5(casc.read(OTHER)!)).toBe(md5(FILES[1].content));
  });

  test('the first one’s header holds the key, its BLTE rewritten since: the next one is read', () => {
    const { files, pal, find } = setup();
    const entry = find(pal);
    const data = files.get('Data/data/data.000')!;
    // A copy of the blob's 30-byte header over a zlib stream that doesn't inflate.
    const header = data.slice(entry.offset, entry.offset + 30);
    const broken = Uint8Array.from([...'BLTE'].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0, 0x5a, 0x78, 0x9c, 0xff, 0xff, 0xff, 0xff]));
    const size = 30 + broken.length;
    header.set([size & 255, size >> 8, 0, 0], 16);
    const grown = new Uint8Array(data.length + size);
    grown.set(data);
    grown.set(header, data.length);
    grown.set(broken, data.length + 30);
    files.set('Data/data/data.000', grown);
    const rows = [...entry.rows];
    rows.splice(entry.at, 0, row(pal, data.length, size));
    files.set(entry.path, withRows(files.get(entry.path)!, rows));
    const casc = openCasc(memorySource(files));
    expect(md5(casc.read(PAL)!)).toBe(md5(FILES[0].content));
  });

  test('the active .idx stale, an older one of the bucket right: the older one is read', () => {
    const { files, pal, other, find } = setup();
    const entry = find(pal);
    const elsewhere = find(other);
    const rows = [...entry.rows];
    rows[entry.at] = row(pal, elsewhere.offset, elsewhere.size);
    const bucket = entry.path.slice('Data/data/'.length, 'Data/data/'.length + 2);
    files.set(`Data/data/${bucket}00000001.idx`, withRows(files.get(entry.path)!, entry.rows));
    files.set(entry.path, withRows(files.get(entry.path)!, rows));
    const casc = openCasc(memorySource(files));
    expect(md5(casc.read(PAL)!)).toBe(md5(FILES[0].content));
  });

  test('a key only an older .idx has isn’t local', () => {
    const { files, pal, find } = setup();
    const entry = find(pal);
    const bucket = entry.path.slice('Data/data/'.length, 'Data/data/'.length + 2);
    files.set(`Data/data/${bucket}00000001.idx`, withRows(files.get(entry.path)!, entry.rows));
    files.set(entry.path, withRows(files.get(entry.path)!, entry.rows.filter((_, i) => i !== entry.at)));
    const casc = openCasc(memorySource(files));
    expect(casc.has(PAL)).toBe(false);
    expect(casc.read(PAL)).toBeNull();
  });

  test('none reads: the failure names the build, the .idx files and what each location held', () => {
    const { files, pal, other, find } = setup();
    const entry = find(pal);
    const elsewhere = find(other);
    const rows = [...entry.rows];
    rows[entry.at] = row(pal, elsewhere.offset, elsewhere.size);
    files.set(entry.path, withRows(files.get(entry.path)!, rows));
    const casc = openCasc(memorySource(files));
    let message = '';
    try {
      casc.read(PAL);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(new RegExp(`^CASC: data header doesn't match ${toHex(pal, 9)} \\(D2R 3\\.3\\.12345; index `));
    expect(message).toContain('0000000002.idx');
    expect(message).toContain(`data.000 at ${elsewhere.offset} (${elsewhere.size} bytes, ${entry.path.slice('Data/data/'.length)}) holds ${toHex(other, 9)}`);
    // Still the advice to repair the game.
    expect(adviceFor({ message }).problem).toBe('Your Diablo II: Resurrected files don’t match each other.');
  });
});

// HOR-2247: since July 2023 Battle.net's agent can leave a blob's 30-byte data header zeros or garbage over its BLTE,
// and index the key at the BLTE itself too, past the header (CascLib reads on when the BLTE signature is there).
// Players' reports: the one entry's header zeros, or two in one .idx, `offset` (zeros) and `offset + 30` (a BLTE whose
// header the error printed as another key's, "1b0e00000100000f24"). The BLTE's MD5s say whose it is and that it's whole.
describe('a data header Battle.net left zeros', () => {
  const zeroHeader = (files: Fixture, offset: number) => files.get('Data/data/data.000')!.fill(0, offset, offset + 30);
  const failureOf = (casc: ReturnType<typeof openCasc>, name: string) => {
    try {
      casc.read(name);
    } catch (error) {
      return (error as Error).message;
    }
    return '';
  };

  test('the one entry’s header zeros: its BLTE is read', () => {
    const { files, pal, other, find } = setup();
    zeroHeader(files, find(pal).offset);
    // A chunk-table blob too, whose EKey is the MD5 of its header.
    zeroHeader(files, find(other).offset);
    const casc = openCasc(memorySource(files));
    expect(md5(casc.read(PAL)!)).toBe(md5(FILES[0].content));
    expect(md5(casc.read(OTHER)!)).toBe(md5(FILES[1].content));
  });

  test('two entries, the header zeros and the BLTE past it: either reads', () => {
    const { files, pal, other, find } = setup();
    for (const ekey of [pal, other]) {
      const entry = find(ekey);
      zeroHeader(files, entry.offset);
      const rows = [...find(ekey).rows];
      rows.splice(entry.at + 1, 0, row(ekey, entry.offset + 30, entry.size - 30));
      files.set(entry.path, withRows(files.get(entry.path)!, rows));
    }
    expect(md5(openCasc(memorySource(files)).read(PAL)!)).toBe(md5(FILES[0].content));
    expect(md5(openCasc(memorySource(files)).read(OTHER)!)).toBe(md5(FILES[1].content));
    // The BLTE's entry alone.
    const entry = find(pal);
    const rows = [...entry.rows];
    rows.splice(entry.at, 1);
    files.set(entry.path, withRows(files.get(entry.path)!, rows));
    expect(md5(openCasc(memorySource(files)).read(PAL)!)).toBe(md5(FILES[0].content));
  });

  test('a header of garbage over the key’s BLTE: read', () => {
    const { files, pal, find } = setup();
    const offset = find(pal).offset;
    files.get('Data/data/data.000')!.set(bytes(30, 9), offset);
    expect(md5(openCasc(memorySource(files)).read(PAL)!)).toBe(md5(FILES[0].content));
  });

  test('a header of zeros over another blob’s BLTE isn’t the key’s', () => {
    const { files, pal, other, find } = setup();
    const entry = find(pal);
    const elsewhere = find(other);
    zeroHeader(files, elsewhere.offset);
    const rows = [...entry.rows];
    rows[entry.at] = row(pal, elsewhere.offset, elsewhere.size);
    files.set(entry.path, withRows(files.get(entry.path)!, rows));
    const message = failureOf(openCasc(memorySource(files)), PAL);
    expect(message).toMatch(new RegExp(`^CASC: data header doesn't match ${toHex(pal, 9)} `));
    expect(message).toContain(`holds 000000000000000000, over another blob's BLTE`);
  });

  test('zeros all through: the install isn’t finished, and the setup says so', () => {
    const { files, pal, find } = setup();
    const entry = find(pal);
    files.get('Data/data/data.000')!.fill(0, entry.offset, entry.offset + entry.size);
    const message = failureOf(openCasc(memorySource(files)), PAL);
    expect(message).toMatch(new RegExp(`^CASC: data of ${toHex(pal, 9)} is incomplete \\(D2R 3\\.3\\.12345; `));
    expect(message).toContain(`(${entry.size} bytes, ${entry.path.slice('Data/data/'.length)}) holds zeros`);
    const advice = adviceFor({ message });
    expect(advice.problem).toBe('Part of your Diablo II: Resurrected hasn’t finished downloading.');
    expect(advice.tips.join(' ')).toMatch(/Scan and Repair/);
  });

  test('a chunk zeros under a sound header, or a zero header: unfinished too, and a stale entry doesn’t hide it', () => {
    for (const header of ['kept', 'zeros']) {
      const { files, pal, other, find } = setup();
      const entry = find(other);
      const data = files.get('Data/data/data.000')!;
      // The chunks' bytes past the BLTE's header (12 + 24 per chunk), as Battle.net preallocates a blob it hasn't
      // downloaded.
      data.fill(0, entry.offset + 30 + 12 + 24 * 3, entry.offset + entry.size);
      if (header === 'zeros') zeroHeader(files, entry.offset);
      // A stale entry first, at another blob.
      const rows = [...entry.rows];
      rows.splice(entry.at, 0, row(other, find(pal).offset, find(pal).size));
      files.set(entry.path, withRows(files.get(entry.path)!, rows));
      const message = failureOf(openCasc(memorySource(files)), OTHER);
      expect(message, header).toMatch(new RegExp(`^CASC: data of ${toHex(other, 9)} is incomplete `));
    }
  });

  test('checkBlte: the key’s, another’s, or cut short', () => {
    const { files, pal, other, find } = setup();
    const data = files.get('Data/data/data.000')!;
    const at = find(other);
    const blte = data.slice(at.offset + 30, at.offset + at.size);
    expect(checkBlte(blte, toHex(other, 9))).toBeNull();
    expect(checkBlte(blte, toHex(pal, 9))).toBe('another');
    expect(checkBlte(blte.subarray(0, blte.length - 1), toHex(other, 9))).toBe('incomplete');
    expect(checkBlte(new Uint8Array(40), toHex(other, 9))).toBe('another');
  });

  test('the TypeScript MD5 is MD5', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 1000, 70000]) expect(toHex(md5Ts(bytes(n, n)))).toBe(md5(bytes(n, n)));
  });
});

describe('shmem', () => {
  /** A shmem file as Battle.net's agent writes it: block type 5, one free-space pair, then the sixteen versions. */
  const shmem = (versions: number[]) => {
    const out = new Uint8Array(0x200);
    const view = new DataView(out.buffer);
    view.setUint32(0, 5, true);
    view.setUint32(4, 0x154, true);
    out.set(new TextEncoder().encode('Global\\c:/Program Files (x86)/Diablo II Resurrected/Data/data'), 8);
    view.setUint32(0x108, 0x2ab8, true);
    view.setUint32(0x10c, 0x1000, true);
    versions.forEach((v, i) => view.setUint32(0x110 + i * 4, v, true));
    return out;
  };

  test('parses the sixteen buckets’ versions', () => {
    const versions = parseShmem(shmem([0x10, 0x0e, 0x0c, ...new Array(13).fill(0x0b)]))!;
    expect(versions.get('00')).toBe('00000010');
    expect(versions.get('01')).toBe('0000000e');
    expect(versions.get('0f')).toBe('0000000b');
    expect(parseShmem(new Uint8Array(100))).toBeNull();
    expect(parseShmem(new Uint8Array(0x200))).toBeNull();
  });

  test('the version it names is the active .idx; else the highest', () => {
    const names = ['0000000001.idx', '0000000002.idx', '0100000003.idx', 'data.000', 'shmem'];
    expect(indexFiles(names)).toEqual({ active: ['0000000002.idx', '0100000003.idx'], older: ['0000000001.idx'] });
    expect(indexFiles(names, parseShmem(shmem([1, 3])))).toEqual({ active: ['0000000001.idx', '0100000003.idx'], older: ['0000000002.idx'] });
    // A version whose file isn't there leaves the highest.
    expect(indexFiles(names, parseShmem(shmem([9, 3])))).toEqual({ active: ['0000000002.idx', '0100000003.idx'], older: ['0000000001.idx'] });
  });

  test('the storage reads shmem’s versions first', () => {
    const { files } = setup();
    files.set('Data/data/shmem', shmem([1, 3]));
    const casc = openCasc(memorySource(files));
    expect(casc.indexFiles).toEqual(['0000000001.idx', '0100000003.idx', '0000000002.idx']);
    // 0000000001.idx points every key a few bytes off (cascFixture.ts): each read falls back to 0000000002.idx's.
    for (const file of FILES) expect(md5(casc.read(`data:${file.path.replace(/\//g, '\\')}`)!)).toBe(md5(file.content));
  });
});

// HOR-8673: a player's D2R held an .idx whose version bytes read the text "-1" ("index version 12589 not supported"),
// and the whole setup stopped. A damaged .idx now costs only itself.
describe('a damaged .idx', () => {
  const damaged = (idx: Uint8Array) => {
    const out = idx.slice();
    out.set([0x2d, 0x31], 8);
    return out;
  };
  const readsAll = (files: Fixture) => {
    const casc = openCasc(memorySource(files));
    for (const file of FILES) expect(md5(casc.read(`data:${file.path.replace(/\//g, '\\')}`)!)).toBe(md5(file.content));
  };

  test('an older one left behind is skipped', () => {
    const { files } = setup();
    files.set('Data/data/0000000001.idx', damaged(files.get('Data/data/0000000001.idx')!));
    readsAll(files);
  });

  test('the active one gives way to its bucket’s older one', () => {
    const { files } = setup();
    files.set('Data/data/0000000001.idx', files.get('Data/data/0000000002.idx')!);
    files.set('Data/data/0000000002.idx', damaged(files.get('Data/data/0000000002.idx')!));
    readsAll(files);
  });

  test('a bucket with none readable stops, naming the file, and the setup says to repair', () => {
    const { files } = setup();
    files.set('Data/data/0100000003.idx', damaged(files.get('Data/data/0100000003.idx')!));
    let message = '';
    try {
      openCasc(memorySource(files));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe('CASC: index damaged (0100000003.idx: index version 12589 not supported)');
    expect(adviceFor({ message }).problem).toBe('Your Diablo II: Resurrected files don’t match each other.');
  });
});
