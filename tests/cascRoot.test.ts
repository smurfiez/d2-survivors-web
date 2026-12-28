// Where an install keeps its TVFS root (HOR-2600). Players' D2R installs, Battle.net's and Steam's, stopped before any
// step on "CASC: TVFS directory <ekey> isn't local": the build config .build.info names wasn't the one whose root the
// indices hold, or wasn't there at all (Steam's .build.info named 3.1.2's), or the root sat under another encoding
// than the config names. The reader tries .build.info's builds, then every build config in Data/config, and finds each
// root by its own EKey, by the EKeys the encoding table gives its CKey (as CascLib does), or in an older .idx. When
// none opens, the error says what the folder looks like. Hand-made storage (cascFixture.ts), no game files.
import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { d2rLayout, openD2RCasc } from '../tools/casc/archives.ts';
import { blobFileSource, syncHandleSource, type FileSource } from '../tools/casc/source.ts';
import { parseBuildInfo, parseIndex, type Location } from '../tools/casc/storage.ts';
import { adviceFor } from '../desktop/setup/failure.ts';
import { buildFixture, type Fixture } from './cascFixture.ts';

const sample = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + seed * 11) & 255);
const md5 = (data: Uint8Array | null) => createHash('md5').update(data ?? new Uint8Array(0)).digest('hex');
const text = (data: Uint8Array | undefined) => new TextDecoder().decode(data);
const bytes = (s: string) => new TextEncoder().encode(s);

const PALETTE = sample(768, 1);
const TABLE = sample(2000, 2);
const PALETTE_NAME = 'data:data\\global\\palette\\act1\\pal.dat';
const fixture = buildFixture([
  { path: 'data/global/palette/act1/pal.dat', content: PALETTE },
  { path: 'data/global/excel/monstats.txt', content: TABLE, blte: 'chunks' },
]);
const buildKey = parseBuildInfo(text(fixture.get('.build.info'))).find((row) => row.Active === '1')!['Build Key'];
const configPath = (key: string) => `Data/config/${key.slice(0, 2)}/${key.slice(2, 4)}/${key}`;
const config = text(fixture.get(configPath(buildKey)));
const OTHER_KEY = 'ee'.repeat(16);
const FAKE_EKEY = 'ab'.repeat(16);

/** Files by path, matched without regard to case, listing folders as Node's source does. */
function memorySource(files: Fixture): FileSource {
  const lower = new Map([...files].map(([path, data]) => [path.toLowerCase(), data]));
  return {
    open(path) {
      const data = lower.get(path.toLowerCase());
      return data ? { size: data.length, read: (offset, length) => data.slice(offset, offset + length) } : null;
    },
    list: (dir) => {
      const prefix = dir ? `${dir.toLowerCase()}/` : '';
      const names = new Set<string>();
      for (const path of files.keys()) if (path.toLowerCase().startsWith(prefix)) names.add(path.slice(prefix.length).split('/')[0]);
      return [...names];
    },
    close() {},
  };
}

/** The fixture with `.build.info`'s active row naming `key`, and `changes` made. */
function variant(key: string, changes: [string, Uint8Array | null][] = []): Fixture {
  const out: Fixture = new Map(fixture);
  out.set('.build.info', bytes(text(fixture.get('.build.info')).replace(buildKey, key)));
  for (const [path, data] of changes) {
    if (data) out.set(path, data);
    else out.delete(path);
  }
  return out;
}

/** A version 7 .idx of `entries` (cascFixture.ts's layout: 30 segment bits, everything in data.000). */
function idx(entries: [string, Location][]): Uint8Array {
  const rows = entries.flatMap(([key, at]) => [...Buffer.from(key, 'hex'), 0, ...[24, 16, 8, 0].map((s) => (at.offset >>> s) & 255), ...[0, 8, 16, 24].map((s) => (at.size >>> s) & 255)]);
  const le32 = (n: number) => [0, 8, 16, 24].map((s) => (n >>> s) & 255);
  return Uint8Array.from([...le32(16), ...le32(0), 7, 0, 0, 0, 4, 5, 9, 30, ...new Array(8).fill(0), ...new Array(8).fill(0), ...le32(rows.length), ...le32(0), ...rows]);
}

const opens = (files: Fixture) => {
  const casc = openD2RCasc(memorySource(files));
  expect(md5(casc.read(PALETTE_NAME))).toBe(md5(PALETTE));
  expect(md5(casc.read('data:data\\global\\excel\\monstats.txt'))).toBe(md5(TABLE));
  return casc;
};

describe('the build config the root is under (HOR-2600)', () => {
  test('a .build.info naming a config that isn\'t there opens the one in Data/config', () => {
    // Steam's left-behind .build.info named 3.1.2's config, missing from the player's data/config (HOR-2728).
    const casc = opens(variant(OTHER_KEY));
    expect(casc.buildInfo['Build Key']).toBe(buildKey);
    expect(casc.version).toBe('build 1234');
  });

  test("a .build.info naming another build's config, whose root isn't local, opens the build whose root is", () => {
    // Its rows first, then Data/config: here the stale build's config is there, its vfs-root in no index.
    const stale = config.replace(/^build-name = .*$/m, 'build-name = 999').replace(/^vfs-root = .*$/m, `vfs-root = ${'cd'.repeat(16)} ${FAKE_EKEY}`);
    const casc = opens(variant(OTHER_KEY, [[configPath(OTHER_KEY), bytes(stale)]]));
    expect(casc.buildConfig['build-name']).toBe('1234');
  });

  test('a root stored under another EKey than the config names is found by its CKey', () => {
    // The config's EKey is no index's; the encoding table maps the root's CKey to the EKey that's local.
    const moved = config.replace(/^((?:vfs-root|vfs-1) = \S+) \S+$/gm, `$1 ${FAKE_EKEY}`);
    expect(moved).not.toBe(config);
    const casc = opens(variant(buildKey, [[configPath(buildKey), bytes(moved)]]));
    expect([...casc.files()].length).toBe(2);
  });

  test('a root only an older .idx has is read when its data header says it is the key\'s', () => {
    const files = new Map(fixture);
    const rootKey = /^vfs-root = \S+ (\S{18})/m.exec(config)![1];
    // Bucket 01's current .idx without the root; an older one beside it that still has it.
    const bucket = new Map<string, Location[]>();
    parseIndex(fixture.get('Data/data/0100000003.idx')!, bucket);
    expect(bucket.has(rootKey)).toBe(true);
    const all = [...bucket].map(([key, at]): [string, Location] => [key, at[0]]);
    files.set('Data/data/0100000003.idx', idx(all.filter(([key]) => key !== rootKey)));
    files.set('Data/data/0100000002.idx', idx(all));
    opens(files);
    // With the older one gone too, it isn't local.
    files.delete('Data/data/0100000002.idx');
    expect(() => openD2RCasc(memorySource(files))).toThrow(/^CASC: TVFS directory [0-9a-f]+ isn't local/);
  });

  test('a root no build config finds says so, the builds tried, and what the folder looks like', () => {
    const lost = config.replace(/^(vfs-root = \S+) \S+$/m, `$1 ${FAKE_EKEY}`).replace(/^vfs-root = \S+/m, `vfs-root = ${'cd'.repeat(16)}`);
    const files = variant(buildKey, [
      [configPath(buildKey), bytes(lost)],
      ['steam_api64.dll', new Uint8Array(1)],
    ]);
    let message = '';
    try {
      openD2RCasc(memorySource(files));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(new RegExp(`^CASC: TVFS directory ${FAKE_EKEY} isn't local \\(D2R 3\\.3\\.12345; ${buildKey.slice(0, 8)} \\(build 1234\\): root not local, encoding local;`));
    // .build.info's other row names a config that isn't there.
    expect(message).toMatch(/: no config;/);
    expect(message).toContain("The folder looks like Steam's install (.build.info there; 3 .idx in Data/data;");
    expect(message).toContain('Data/.build.config missing; 0 static archives; Data holds config, data)');
    // The setup's advice is Steam's, not "something went wrong".
    expect(adviceFor({ message }).tips.join(' ')).toMatch(/Verify integrity/);
    const battleNet = message.replace("Steam's install", "Battle.net's install");
    expect(adviceFor({ message: battleNet }).tips.join(' ')).toMatch(/Scan and Repair/);
    expect(adviceFor({ message: battleNet }).problem).toBe(adviceFor({ message }).problem);
  });

  test('the layout names Battle.net\'s install by its .battle.net folder and .product.db', () => {
    const files = new Map([...fixture, ['.product.db', new Uint8Array(1)] as [string, Uint8Array]]);
    expect(d2rLayout(memorySource(files))).toMatch(/^Battle\.net's install \(/);
    expect(d2rLayout(memorySource(fixture))).toMatch(/^an unknown install \(/);
  });

  test('a .build.info whose row names no build opens the build config in Data/config (HOR-2822)', () => {
    const casc = opens(variant(''));
    expect(casc.buildInfo['Build Key']).toBe(buildKey);
    expect(casc.read(PALETTE_NAME)).toEqual(PALETTE);
    // With none there either, it says what it said, and the advice is still the store's check.
    const [header, ...rows] = text(fixture.get('.build.info')).trim().split('\n');
    const active = rows.find((row) => row.includes(buildKey))!.replace(buildKey, '');
    let message = '';
    try {
      openD2RCasc(memorySource(variant('', [[configPath(buildKey), null], ['.build.info', bytes(`${header}\n${active}\n`)]])));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/^CASC: \.build\.info names no build \(D2R 3\.3\.12345; .*\) The folder looks like /);
    expect(adviceFor({ message }).tips.join(' ')).toMatch(/Scan and Repair/);
  });

  test("the install's own root still opens first, as it always did", () => {
    const casc = opens(fixture);
    expect(casc.buildInfo['Build Key']).toBe(buildKey);
    expect(casc.version).toBe('3.3.12345');
  });

  test("the browser's sources list folders as a folder on disk does, so the reader can walk Data/config", () => {
    const paths = ['Data/config/1e/e5/1ee5', 'Data/config/62/3f/623f', 'Data/data/0000000001.idx', '.build.info'];
    const blob = { size: 0, slice: () => new Blob() };
    const handle = { getSize: () => 0, read: () => 0, close() {} };
    for (const source of [blobFileSource(paths.map((path) => [path, blob]), { readAsArrayBuffer: () => new ArrayBuffer(0) }), syncHandleSource(paths.map((path) => [path, handle]))]) {
      expect(source.list('').sort()).toEqual(['.build.info', 'Data']);
      expect(source.list('data').sort()).toEqual(['config', 'data']);
      expect(source.list('Data/config').sort()).toEqual(['1e', '62']);
      expect(source.list('Data/config/1e/e5')).toEqual(['1ee5']);
      expect(source.list('Data/data')).toEqual(['0000000001.idx']);
    }
  });
});
