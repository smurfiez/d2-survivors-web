// The per-part fingerprints and the data folder's stamp (desktop/parts.ts, HOR-219): which parts a build extracts
// differently. The website's own-files import re-extracts only those (canUpdateParts); the desktop app extracts every
// part again once any is outdated (HOR-8391, tests/desktopUpdate.test.ts).
import { describe, expect, test } from 'vitest';
import { canUpdateParts, checkData, fingerprintsOf, forgetParts, frontEndCurrent, outdatedParts, partFingerprints, stampAfter, type PartInfo, type Stamp } from '../tools/extract/parts.ts';

// The steps as tools/extract-all.ts has them: what reads what.
const READS: Record<string, string[]> = { Missiles: ['Monsters'], 'Sounds and music': ['Monsters', 'Missiles'] };
const NAMES = ['Units', 'Floor tiles', 'Items', 'Monsters', 'Missiles', 'Sounds and music', 'Heroes', 'Gear', 'Interface', 'Scenery', 'Title and menus'];
const CODE = Object.fromEntries(NAMES.map((name) => [name, `code of ${name}`]));
const MANIFESTS: Record<string, string[]> = {
  Units: ['units.json'],
  'Floor tiles': ['tiles.json'],
  Items: ['items.json', 'itemstats.json'],
  Monsters: ['monster-catalog.json', 'monsters.json'],
  Missiles: ['missiles.json', 'monster-missiles.json'],
  'Sounds and music': ['audio.json'],
  Heroes: ['classes.json'],
  Gear: ['gear.json'],
  Interface: ['ui.json'],
  Scenery: ['scenery.json'],
  'Title and menus': ['frontend.json'],
};
const FRONT_END = ['Interface', 'Title and menus'];

/** The parts as a build with `code` would describe them. */
function partsOf(code: Record<string, string>): Record<string, PartInfo> {
  const fingerprints = partFingerprints(code, READS);
  return Object.fromEntries(NAMES.map((name) => [name, { fingerprint: fingerprints[name], manifests: MANIFESTS[name] }]));
}

/** Which fingerprints differ between two builds. */
function changed(a: Record<string, string>, b: Record<string, string>) {
  return NAMES.filter((name) => a[name] !== b[name]);
}

const ALL_FILES = new Set(Object.values(MANIFESTS).flat());
const hasAll = (file: string) => ALL_FILES.has(file);

describe('part fingerprints', () => {
  test('are the same for the same code, whatever order the reads are listed in', () => {
    const a = partFingerprints(CODE, READS);
    const b = partFingerprints(CODE, { ...READS, 'Sounds and music': ['Missiles', 'Monsters'] });
    expect(a).toEqual(b);
    expect(new Set(Object.values(a)).size).toBe(NAMES.length);
  });

  test("a change to one part's code changes only it", () => {
    const before = partFingerprints(CODE, READS);
    expect(changed(before, partFingerprints({ ...CODE, Interface: 'new ui code' }, READS))).toEqual(['Interface']);
    expect(changed(before, partFingerprints({ ...CODE, Gear: 'new gear code' }, READS))).toEqual(['Gear']);
  });

  test('a part that reads another is outdated with it', () => {
    const before = partFingerprints(CODE, READS);
    expect(changed(before, partFingerprints({ ...CODE, Monsters: 'elemental damage' }, READS))).toEqual(['Monsters', 'Missiles', 'Sounds and music']);
    expect(changed(before, partFingerprints({ ...CODE, Missiles: 'new missiles' }, READS))).toEqual(['Missiles', 'Sounds and music']);
    expect(changed(before, partFingerprints({ ...CODE, 'Sounds and music': 'new audio' }, READS))).toEqual(['Sounds and music']);
  });

  test("shared code (an MPQ reader, a decoder) is in every part's code, so every part using it changes", () => {
    // build.ts bundles each part with what it imports: a decoder change shows up in each bundle that has it.
    const withDecoder = (decoder: string) => Object.fromEntries(NAMES.map((name) => [name, `${CODE[name]} + ${name === 'Units' ? '' : decoder}`]));
    expect(changed(partFingerprints(withDecoder('dcc v1'), READS), partFingerprints(withDecoder('dcc v2'), READS))).toEqual(NAMES.filter((name) => name !== 'Units'));
  });

  test('a part read but never described, or a circle of reads, fails the build', () => {
    expect(() => partFingerprints({ Missiles: 'x' }, READS)).toThrow(/Monsters/);
    expect(() => partFingerprints({ A: 'a', B: 'b' }, { A: ['B'], B: ['A'] })).toThrow(/circle/);
  });
});

describe('the data folder stamp', () => {
  const parts = partsOf(CODE);
  const current = fingerprintsOf(parts);
  const stamp: Stamp = { parts: current, installDir: '/D2' };

  test('with no stamp, the folder is new or broken', () => {
    expect(checkData(null, false, parts, hasAll)).toEqual({ state: 'first', outdated: NAMES });
    expect(checkData(null, true, parts, hasAll)).toEqual({ state: 'missing', outdated: NAMES });
  });

  test('a stamp from before parts counts every part outdated', () => {
    const legacy: Stamp = { extractor: '0123456789abcdef', installDir: '/D2' };
    expect(outdatedParts(legacy, current)).toEqual(NAMES);
    const check = checkData(legacy, true, parts, hasAll);
    expect(check).toEqual({ state: 'outdated', outdated: NAMES });
    // Every part: the setup screen, as before, not an update of a few.
    expect(canUpdateParts(check, parts)).toBe(false);
  });

  test("…but only once: what's extracted then is stamped by part, without the old fingerprint", () => {
    const after = stampAfter({ extractor: 'old', installDir: '/D2' }, current, NAMES, { installDir: '/D2' });
    expect(after.extractor).toBeUndefined();
    expect(after.parts).toEqual(current);
    expect(checkData(after, true, parts, hasAll)).toEqual({ state: 'ok', outdated: [] });
  });

  test('an up-to-date folder is ok', () => {
    expect(checkData(stamp, true, parts, hasAll)).toEqual({ state: 'ok', outdated: [] });
  });

  test('a build that changed some extractors outdates only those parts, and an update re-extracts them', () => {
    const next = partsOf({ ...CODE, Interface: 'mini panel', Gear: 'GH', Heroes: 'velocity', Monsters: 'elemental damage' });
    const check = checkData(stamp, true, next, hasAll);
    expect(check.state).toBe('outdated');
    expect(check.outdated).toEqual(['Monsters', 'Missiles', 'Sounds and music', 'Heroes', 'Gear', 'Interface']);
    expect(canUpdateParts(check, next)).toBe(true);
    // Once they're extracted again, the folder is current, the rest of the stamp kept.
    const after = stampAfter(stamp, fingerprintsOf(next), check.outdated, { installDir: '/D2' });
    expect(after.parts!.Units).toBe(stamp.parts!.Units);
    expect(after.parts!.Interface).toBe(next.Interface.fingerprint);
    expect(checkData(after, true, next, hasAll)).toEqual({ state: 'ok', outdated: [] });
  });

  test('an update stopped halfway leaves its parts outdated, and only them', () => {
    const next = partsOf({ ...CODE, Interface: 'mini panel', Gear: 'GH' });
    const during = forgetParts(stamp, ['Gear', 'Interface']);
    expect(stamp.parts!.Gear).toBeDefined(); // the stamp it came from is left as it was
    expect(checkData(during, true, next, hasAll)).toEqual({ state: 'outdated', outdated: ['Gear', 'Interface'] });
    // Even were their code back as it was, a part forgotten mid-extraction is extracted again.
    expect(checkData(during, true, parts, hasAll)).toEqual({ state: 'outdated', outdated: ['Gear', 'Interface'] });
    // Finished, the stamp is whole again.
    expect(checkData(stampAfter(during, fingerprintsOf(next), ['Gear', 'Interface'], {}), true, next, hasAll).state).toBe('ok');
  });

  test('a build that changed code every part runs is a whole extraction', () => {
    const next = partsOf(Object.fromEntries(NAMES.map((name) => [name, `${CODE[name]} + new MPQ reader`])));
    const check = checkData(stamp, true, next, hasAll);
    expect(check).toEqual({ state: 'outdated', outdated: NAMES });
    expect(canUpdateParts(check, next)).toBe(false);
  });

  test('a new part is outdated; one gone from the build is no matter', () => {
    const next = { ...parts, Runes: { fingerprint: 'abc', manifests: ['runes.json'] } };
    // Its manifest isn't there yet, and needn't be: extracting it writes it.
    expect(checkData(stamp, true, next, hasAll)).toEqual({ state: 'outdated', outdated: ['Runes'] });
    const fewer = Object.fromEntries(Object.entries(parts).filter(([name]) => name !== 'Scenery'));
    expect(checkData(stamp, true, fewer, hasAll)).toEqual({ state: 'ok', outdated: [] });
  });

  test("a missing manifest of an up-to-date part means missing, whatever's outdated", () => {
    const noGear = (file: string) => file !== 'gear.json' && hasAll(file);
    expect(checkData(stamp, true, parts, noGear)).toEqual({ state: 'missing', outdated: NAMES });
    const next = partsOf({ ...CODE, Interface: 'mini panel' });
    expect(checkData(stamp, true, next, noGear)).toEqual({ state: 'missing', outdated: NAMES });
    // One of a part being extracted again anyway comes back with it.
    const nextGear = partsOf({ ...CODE, Gear: 'GH' });
    expect(checkData(stamp, true, nextGear, noGear)).toEqual({ state: 'outdated', outdated: ['Gear'] });
  });

  test("a part stamped by a newer extractor than this build's is outdated too (a downgrade)", () => {
    const newer = stampAfter(stamp, { ...current, Gear: 'from the future' }, ['Gear'], {});
    expect(checkData(newer, true, parts, hasAll)).toEqual({ state: 'outdated', outdated: ['Gear'] });
  });

  test("the setup screen's front end is current only when both its parts are", () => {
    expect(frontEndCurrent(stamp, parts, FRONT_END)).toBe(true);
    expect(frontEndCurrent(stampAfter(null, current, FRONT_END, {}), parts, FRONT_END)).toBe(true);
    expect(frontEndCurrent({ extractor: 'old' }, parts, FRONT_END)).toBe(false);
    expect(frontEndCurrent(null, parts, FRONT_END)).toBe(false);
    expect(frontEndCurrent(stamp, partsOf({ ...CODE, Interface: 'mini panel' }), FRONT_END)).toBe(false);
  });
});
