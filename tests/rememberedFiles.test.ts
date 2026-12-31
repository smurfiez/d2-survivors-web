// HOR-867: once the game files are known, never ask for them again. What the desktop app does at launch with its data
// folder and the install it remembers (desktop/parts.ts launchPlan()), and what the website's setup does with the
// stored files and the folder handle it kept (src/game/ownFiles/refresh.ts): re-extract on its own, after one click,
// or show the setup.
import { describe, expect, test } from 'vitest';
import { checkData, fingerprintsOf, launchPlan, partFingerprints, stampAfter, type PartInfo, type Stamp } from '../tools/extract/parts.ts';
import { refreshPlan, type KeptAccess } from '../src/game/ownFiles/refresh.ts';

const NAMES = ['Units', 'Items', 'Monsters', 'Missiles', 'Interface', 'Title and menus'];
const READS: Record<string, string[]> = { Missiles: ['Monsters'] };
const MANIFESTS: Record<string, string[]> = {
  Units: ['units.json'],
  Items: ['items.json'],
  Monsters: ['monsters.json'],
  Missiles: ['missiles.json'],
  Interface: ['ui.json'],
  'Title and menus': ['frontend.json'],
};
const CODE = Object.fromEntries(NAMES.map((name) => [name, `code of ${name}`]));

function partsOf(code: Record<string, string>): Record<string, PartInfo> {
  const fingerprints = partFingerprints(code, READS);
  return Object.fromEntries(NAMES.map((name) => [name, { fingerprint: fingerprints[name], manifests: MANIFESTS[name] }]));
}

const parts = partsOf(CODE);
const stamp: Stamp = stampAfter(null, fingerprintsOf(parts), NAMES, { installDir: '/D2' });
const ALL = new Set(Object.values(MANIFESTS).flat());
const hasAll = (file: string) => ALL.has(file);
const hasAllBut = (gone: string) => (file: string) => file !== gone && ALL.has(file);

/** The folder as a new build with `code` finds it. */
const some = checkData(stamp, true, partsOf({ ...CODE, Items: 'runewords' }), hasAll);
const every = checkData(stamp, true, partsOf(Object.fromEntries(NAMES.map((name) => [name, `${CODE[name]} + new reader`]))), hasAll);
const lost = checkData(stamp, true, parts, hasAllBut('monsters.json'));
const unfinished = checkData(null, true, parts, hasAll);
const gone = checkData(null, false, parts, hasAll);
const ok = checkData(stamp, true, parts, hasAll);

describe('the desktop app at launch', () => {
  test('plays a whole, current folder', () => {
    expect(launchPlan(ok, true)).toEqual({ action: 'play' });
    expect(launchPlan(ok, false)).toEqual({ action: 'play' });
  });

  test('re-extracts every part when an update changed one, from the remembered install, without asking (HOR-8391)', () => {
    expect(some.state).toBe('outdated');
    expect(some.outdated).toEqual(['Items']);
    expect(launchPlan(some, true)).toEqual({ action: 'all' });
  });

  test('re-extracts every part when an update outdates them all, still without the setup screen', () => {
    expect(every.outdated).toEqual(NAMES);
    expect(launchPlan(every, true)).toEqual({ action: 'all' });
  });

  test('re-extracts everything when files are missing, an extraction never finished, or the folder is gone', () => {
    expect(lost.state).toBe('missing');
    for (const check of [lost, unfinished, gone]) expect(launchPlan(check, true)).toEqual({ action: 'all' });
  });

  test('shows the setup only when the install is unknown, gone, or no longer an install', () => {
    for (const check of [some, every, lost, unfinished, gone]) expect(launchPlan(check, false)).toEqual({ action: 'setup' });
  });
});

describe('the website’s setup', () => {
  const access: KeptAccess[] = ['granted', 'prompt', 'denied', 'none'];

  test('plays whole, current stored files whatever the handle', () => {
    for (const kept of access) expect(refreshPlan(ok, true, kept)).toEqual({ action: 'play' });
  });

  test('a folder the browser still lets the page read: updated at once, no click', () => {
    expect(refreshPlan(some, true, 'granted')).toEqual({ action: 'refresh', how: 'silent', steps: ['Items'] });
    expect(refreshPlan(lost, true, 'granted')).toEqual({ action: 'refresh', how: 'silent', steps: undefined });
  });

  test('a folder the browser asks for first (Chrome, Edge on a later visit): one click', () => {
    expect(refreshPlan(some, true, 'prompt')).toEqual({ action: 'refresh', how: 'click', steps: ['Items'] });
    expect(refreshPlan(every, true, 'prompt')).toEqual({ action: 'refresh', how: 'click', steps: NAMES });
    expect(refreshPlan(lost, true, 'prompt')).toEqual({ action: 'refresh', how: 'click', steps: undefined });
  });

  test('no handle (Firefox, Safari) or one refused: that folder picked again, not the whole setup', () => {
    for (const kept of ['none', 'denied'] as const) {
      expect(refreshPlan(some, true, kept)).toEqual({ action: 'refresh', how: 'pick', steps: ['Items'] });
      expect(refreshPlan(lost, true, kept)).toEqual({ action: 'refresh', how: 'pick', steps: undefined });
    }
  });

  test('stored files all gone (the browser cleared them) after playing with them: read again, everything', () => {
    expect(refreshPlan(gone, true, 'granted')).toEqual({ action: 'refresh', how: 'silent', steps: undefined });
    expect(refreshPlan(gone, true, 'none')).toEqual({ action: 'refresh', how: 'pick', steps: undefined });
  });

  test('a first visit, or a first extraction that never finished with no folder to read, is the setup', () => {
    for (const kept of access) expect(refreshPlan(gone, false, kept)).toEqual({ action: 'setup' });
    expect(refreshPlan(unfinished, false, 'none')).toEqual({ action: 'setup' });
    // Its folder kept, the unfinished extraction picks up from it.
    expect(refreshPlan(unfinished, false, 'prompt')).toEqual({ action: 'refresh', how: 'click', steps: undefined });
  });
});
