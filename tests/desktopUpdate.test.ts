// HOR-8391: after the 20261120.1 update the owner's PC held a data folder half from 2026.1018.5, and players' online
// starts were refused as "a new build is out". Till then an update re-extracted only the parts whose extractor had
// changed, in place, over the rest: from 20261105.3, ten parts over five kept, the kept ones only as current as the
// install was when they were extracted. An update now extracts every part again, beside the folder, and swaps it in;
// over the folder only without the room for a second copy, its stamp forgetting every part first. Played here on real
// folders with the parts' real fingerprints of 2026.1018.5 (the owner's PC's stamp), 20261105.3 and 20261120.1 (the
// next build's, unchanged since), each step's manifests written by a stand-in for the extractor. The app's steps are
// main.ts refreshFiles(), extract() and finish().
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { checkData, extractionPlan, fingerprintsOf, launchPlan, stampAfter, type PartInfo, type Stamp } from '../tools/extract/parts.ts';
import { removeTree, swapIn } from '../desktop/swap.ts';
import { STEPS } from '../tools/extract-all.ts';
import { removeTempDir, tempDir } from '../tools/tempDir.ts';

/** The stamp's parts on the owner's PC, extracted by 2026.1018.5 on 18 Oct: no Town, Hirelings or Weather yet. */
const B1018: Record<string, string> = {
  Units: 'cb60fc37c627b020',
  'Floor tiles': '31075fb6b4a71adc',
  Items: 'a9fbcd1901d55818',
  Monsters: '5d238cd4d89c87d1',
  Missiles: '0986269aac0474ac',
  'Sounds and music': '23b865a2fdd9cd00',
  Heroes: 'eb7f7ef50d2ef36e',
  Gear: '59f12468b1be3b7c',
  Interface: '39a6d08271da655d',
  Scenery: 'd9733052a133dd4e',
  Automap: '9825ec3a08dc8284',
  'Title and menus': '14756c8cf10419fd',
};
/** 20261105.3's extract-parts.json, measured from its tag. */
const B1105: Record<string, string> = {
  Units: '8da0d97eb7f17ecb',
  'Floor tiles': '5ecb9b36b177415e',
  Items: 'fecf8c5df5fc5739',
  Monsters: '24d2ef04da63535f',
  Missiles: 'f87a0842e43d13e4',
  'Sounds and music': '1721effbeb611d11',
  Heroes: 'a4471aeb7a602d88',
  Gear: 'a44196eb2b337d60',
  Interface: '532d2f5b77d18c79',
  Scenery: 'b1dbc4abade32808',
  Automap: '2f4f3dd0796135f0',
  'Title and menus': '7a910851107be4e4',
  Town: '01452fbb09497e24',
  Hirelings: 'a2c768510d96a06c',
  Weather: 'a08d6d2b95b65fd2',
};
/** 20261120.1's, measured from its tag; the next build's are the same (no extractor changed since). */
const B1120: Record<string, string> = {
  'Floor tiles': '5ecb9b36b177415e',
  Items: '7ea9dcd03075ae61',
  Monsters: '276e2fe2b4133100',
  Units: 'a494720339a265bb',
  Missiles: '66627b5a619f1c0d',
  'Sounds and music': '559d09096d99b533',
  Heroes: 'e867ab65490f61fb',
  Gear: '5c0756b40ba35c85',
  Interface: '532d2f5b77d18c79',
  Scenery: '237d3b2c7631e40d',
  Automap: '75ba28f9f47a5146',
  'Title and menus': '7a910851107be4e4',
  Town: '01452fbb09497e24',
  Hirelings: 'd99520b7d4059296',
  Weather: 'a08d6d2b95b65fd2',
};
/** The ten parts 20261120.1 moved from 20261105.3's: what its update re-extracted in place. */
const MOVED = Object.keys(B1120).filter((name) => B1105[name] !== B1120[name]);

const STAMP = 'desktop-stamp.json';
/** Each step's manifests as the extraction writes them (2026.1018.5's Units wrote no timings.json yet). */
const manifestsOf = (name: string, build = '') => {
  const files = STEPS.find((step) => step.name === name)!.manifests.map((manifest) => `${manifest}.json`);
  return build === '2026.1018.5' && name === 'Units' ? files.filter((file) => file !== 'timings.json') : files;
};
/** A build's parts as its extract-parts.json describes them. */
const partsOf = (fingerprints: Record<string, string>): Record<string, PartInfo> =>
  Object.fromEntries(Object.entries(fingerprints).map(([name, fingerprint]) => [name, { fingerprint, manifests: manifestsOf(name) }]));
/** A stamp as main.ts finish() writes it: the app's version and the steps the extraction ran beside the parts. */
const details = (app: string, ran: readonly string[]) => ({ app, installDir: 'C:\\Games\\Diablo II', steps: ran.map((name) => ({ name, seconds: 1 })) });

/** The extractor as extract-worker runs it: every step, or those named, each writing its manifests as `app` makes them. */
function extractInto(out: string, app: string, names: readonly string[] | undefined, fingerprints: Record<string, string>, stopAfter = Infinity) {
  mkdirSync(out, { recursive: true });
  let ran = 0;
  for (const name of Object.keys(fingerprints)) {
    if (names && !names.includes(name)) continue;
    if (ran++ >= stopAfter) throw new Error('The extractor died');
    for (const file of manifestsOf(name, app)) writeFileSync(join(out, file), JSON.stringify({ app }));
  }
}

let user = '';
afterEach(() => {
  if (user) removeTempDir(user);
  user = '';
});

/** The app's folder with a data folder `app` extracted whole (`fingerprints`), stamped as its finish() did. */
function folderOf(app: string, fingerprints: Record<string, string>) {
  user = tempDir('hor-8391');
  const data = join(user, 'd2');
  extractInto(data, app, undefined, fingerprints);
  const names = Object.keys(fingerprints);
  writeFileSync(join(data, STAMP), JSON.stringify(stampAfter(null, fingerprints, names, details(app, names))));
  return data;
}

const read = (data: string) => (existsSync(join(data, STAMP)) ? (JSON.parse(readFileSync(join(data, STAMP), 'utf8')) as Stamp) : null);
const check = (data: string, parts: Record<string, PartInfo>) => checkData(read(data), existsSync(data), parts, (file) => existsSync(join(data, file)));

/**
 * The app as it opens with the next build's `parts`: main.ts refreshFiles() (the remembered install there), extract()
 * and finish(), the stand-in extractor stopping after `stopAfter` steps. What it did.
 */
async function launch(data: string, parts: Record<string, PartInfo>, { app = '2026.1123.1', room = true, stopAfter = Infinity } = {}) {
  const plan = launchPlan(check(data, parts), true);
  if (plan.action !== 'all') return plan.action;
  const previous = read(data);
  const where = extractionPlan(room, existsSync(data), previous, parts);
  if (!where) return 'no-room';
  if (where.stampBefore) writeFileSync(join(data, STAMP), JSON.stringify(where.stampBefore));
  const out = where.into === 'data' ? data : join(user, 'd2-extracting');
  if (where.into === 'staging') removeTree(out);
  const current = fingerprintsOf(parts);
  const names = where.names ?? Object.keys(current);
  try {
    extractInto(out, app, where.names, current, stopAfter);
  } catch {
    return 'stopped';
  }
  writeFileSync(join(out, STAMP), JSON.stringify(stampAfter(previous, current, names, details(app, names))));
  if (where.into === 'staging') await swapIn(out, data, join(user, 'd2-old'));
  return 'extracted';
}

/** Every manifest the build's parts write, and the app whose extraction wrote each. */
const written = (data: string, parts: Record<string, PartInfo>) =>
  Object.fromEntries(Object.values(parts).flatMap((part) => part.manifests.map((file) => [file, existsSync(join(data, file)) ? (JSON.parse(readFileSync(join(data, file), 'utf8')) as { app: string }).app : null])));
const allBy = (parts: Record<string, PartInfo>, app: string) => Object.fromEntries(Object.values(parts).flatMap((part) => part.manifests.map((file) => [file, app])));

const NEXT = partsOf(B1120);

describe('an update of the desktop app ends with the data folder extracted whole, stamped by the new build', () => {
  for (const room of [true, false]) {
    const where = room ? 'beside the folder, then swapped in' : 'over the folder, with no room beside it';
    test(`from 2026.1018.5's folder (the owner's PC): every part, ${where}`, async () => {
      const data = folderOf('2026.1018.5', B1018);
      expect(check(data, NEXT)).toEqual({ state: 'outdated', outdated: Object.keys(B1120) });
      expect(await launch(data, NEXT, { room })).toBe('extracted');
      expect(written(data, NEXT)).toEqual(allBy(NEXT, '2026.1123.1'));
      expect(read(data)).toMatchObject({ app: '2026.1123.1', parts: B1120 });
      expect(check(data, NEXT)).toEqual({ state: 'ok', outdated: [] });
      expect(existsSync(join(user, 'd2-old'))).toBe(false);
      expect(await launch(data, NEXT)).toBe('play');
    });

    test(`from 20261105.3's folder: every part, not only the ten the build moved, ${where}`, async () => {
      const data = folderOf('2026.1105.3', B1105);
      expect(check(data, NEXT).outdated).toEqual(MOVED);
      expect(MOVED).toHaveLength(10);
      expect(await launch(data, NEXT, { room })).toBe('extracted');
      // Floor tiles, Interface, Title and menus, Town and Weather too: no file of 20261105.3's is left.
      expect(written(data, NEXT)).toEqual(allBy(NEXT, '2026.1123.1'));
      expect(read(data)).toMatchObject({ app: '2026.1123.1', parts: B1120 });
      expect(await launch(data, NEXT)).toBe('play');
    });
  }

  test('an update that stops leaves nothing that passes for current, and the next launch extracts it all again', async () => {
    // Beside the folder: the old one as it was, still outdated.
    const data = folderOf('2026.1105.3', B1105);
    expect(await launch(data, NEXT, { stopAfter: 7 })).toBe('stopped');
    expect(written(data, NEXT)['monsters.json']).toBe('2026.1105.3');
    expect(check(data, NEXT).state).toBe('outdated');
    // Over the folder: half the parts rewritten, the stamp calling none of them current.
    expect(await launch(data, NEXT, { room: false, stopAfter: 7 })).toBe('stopped');
    expect(written(data, NEXT)['items.json']).toBe('2026.1123.1');
    expect(check(data, NEXT)).toEqual({ state: 'outdated', outdated: Object.keys(B1120) });
    expect(await launch(data, NEXT)).toBe('extracted');
    expect(written(data, NEXT)).toEqual(allBy(NEXT, '2026.1123.1'));
    expect(check(data, NEXT).state).toBe('ok');
  });

  test('with no room and no folder to write over, nothing starts (the setup says how much to free)', () => {
    expect(extractionPlan(false, false, null, NEXT)).toBeNull();
    expect(extractionPlan(true, false, null, NEXT)).toEqual({ into: 'staging' });
  });
});

// A folder link as each system makes one without rights: a junction on Windows, where a symlink to a folder needs
// Developer Mode (EPERM on the owner's PC) and a junction is what a player's d2 there would be.
const LINK = process.platform === 'win32' ? 'junction' : 'dir';

describe('removing an old data folder (swap.ts removeTree)', () => {
  test('removes a link in it as a link, never what it leads to', async () => {
    user = tempDir('hor-8391');
    const elsewhere = join(user, 'elsewhere');
    mkdirSync(join(elsewhere, 'saves'), { recursive: true });
    writeFileSync(join(elsewhere, 'saves', 'hero.json'), 'keep');
    const old = join(user, 'd2-old');
    mkdirSync(join(old, 'sprites'), { recursive: true });
    writeFileSync(join(old, 'sprites', 'a.png'), 'x');
    // A Windows junction reads as a symbolic link to lstat, as this one does.
    symlinkSync(elsewhere, join(old, 'linked'), LINK);
    removeTree(old);
    expect(existsSync(old)).toBe(false);
    expect(readFileSync(join(elsewhere, 'saves', 'hero.json'), 'utf8')).toBe('keep');
    // Nothing there is no error.
    expect(() => removeTree(old)).not.toThrow();
  });

  test('a data folder that is itself a link is swapped out as a link, its target kept', async () => {
    user = tempDir('hor-8391');
    const elsewhere = join(user, 'D-drive-d2');
    mkdirSync(elsewhere, { recursive: true });
    writeFileSync(join(elsewhere, 'items.json'), 'old');
    symlinkSync(elsewhere, join(user, 'd2'), LINK);
    mkdirSync(join(user, 'd2-extracting'), { recursive: true });
    writeFileSync(join(user, 'd2-extracting', 'items.json'), 'new');
    await swapIn(join(user, 'd2-extracting'), join(user, 'd2'), join(user, 'd2-old'));
    expect(readFileSync(join(user, 'd2', 'items.json'), 'utf8')).toBe('new');
    expect(readFileSync(join(elsewhere, 'items.json'), 'utf8')).toBe('old');
    expect(existsSync(join(user, 'd2-old'))).toBe(false);
  });

  test('the main process removes its folders with it, never with a recursive rm', () => {
    // Electron's main process can't run under Node: it's read as written.
    const main = readFileSync('desktop/main.ts', 'utf8');
    expect(main).not.toMatch(/rmSync\(/);
    expect(readFileSync('desktop/swap.ts', 'utf8')).not.toMatch(/rmSync\(/);
  });
});
