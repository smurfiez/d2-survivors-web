// Which install the desktop app's setup works from when the computer has more than one (HOR-9513): Diablo II:
// Resurrected before the classic game, whose files have no Warlock, but never over the install a player already has.
import { describe, expect, it } from 'vitest';
import type { InstallCheck } from '../src/setup/types.ts';
import { chooseInstall } from '../desktop/installChoice.ts';
import { linuxCandidates } from '../desktop/linuxInstalls.ts';

const check = (dir: string, kind: 'classic' | 'd2r'): InstallCheck => ({ dir, ok: true, kind, message: null, warning: null });
const bad = (dir: string): InstallCheck => ({ dir, ok: false, message: 'patch_d2.mpq is missing', warning: null });

const HOME = '/home/deck';
const DRIVE = `${HOME}/.wine/drive_c/Program Files (x86)`;
const linux = linuxCandidates(HOME, {}, { list: () => [], read: () => null });

/** Each system's usual places with both games in them, in main.ts's order: the classic game's first. */
const BOTH: [system: string, found: InstallCheck[], d2r: string][] = [
  ['Windows, Battle.net', [check('C:\\Program Files (x86)\\Diablo II', 'classic'), check('C:\\Program Files (x86)\\Diablo II Resurrected', 'd2r')], 'C:\\Program Files (x86)\\Diablo II Resurrected'],
  [
    'Windows, Steam',
    [check('D:\\Diablo II', 'classic'), bad('C:\\Program Files (x86)\\Steam\\steamapps\\common'), check('E:\\SteamLibrary\\steamapps\\common\\Diablo II Resurrected', 'd2r')],
    'E:\\SteamLibrary\\steamapps\\common\\Diablo II Resurrected',
  ],
  ['Mac', [check('/Applications/Diablo II', 'classic'), check('/Volumes/Games/Diablo II', 'classic'), check('/Volumes/Games/Diablo II Resurrected', 'd2r')], '/Volumes/Games/Diablo II Resurrected'],
  [
    'Linux',
    linux.filter((dir) => dir.startsWith(DRIVE)).map((dir) => check(dir, dir.endsWith('Resurrected') ? 'd2r' : 'classic')),
    `${DRIVE}/Diablo II Resurrected`,
  ],
];

describe('the install the desktop setup starts from', () => {
  it.each(BOTH)('%s, both games: Resurrected, though the classic game is listed first', (_, found, d2r) => {
    expect(found[0].kind).toBe('classic');
    expect(chooseInstall([], found)?.dir).toBe(d2r);
  });

  it.each(BOTH)('%s: the install a player already has stays, classic or not', (_, found) => {
    for (const kept of found.filter((c) => c.ok)) expect(chooseInstall([kept], found)).toBe(kept);
  });

  it('D2S_INSTALL comes before the remembered install', () => {
    const [classic, d2r] = BOTH[0][1];
    expect(chooseInstall([classic, d2r], [d2r])).toBe(classic);
    expect(chooseInstall([bad('/tmp/other'), classic], [d2r])).toBe(classic);
  });

  it('a remembered install that no longer checks out gives way to the usual places, Resurrected first', () => {
    const [classic, d2r] = BOTH[0][1];
    expect(chooseInstall([bad('F:\\Diablo II')], [classic, d2r])).toBe(d2r);
  });

  it('a Resurrected folder that won’t do gives way to a classic game that will', () => {
    const [classic] = BOTH[0][1];
    expect(chooseInstall([], [bad('C:\\Games\\Diablo II Resurrected'), classic])).toBe(classic);
  });

  it('only one game: that one, the first of them listed', () => {
    const [one, two] = BOTH[2][1];
    expect(chooseInstall([], [one, two])).toBe(one);
    expect(chooseInstall([], [BOTH[2][1][2]])).toBe(BOTH[2][1][2]);
  });

  it('none that will do: the first folder found, to say what’s wrong with it, or null for none', () => {
    const [remembered, usual] = [bad('F:\\Diablo II'), bad('C:\\Diablo II')];
    expect(chooseInstall([remembered], [usual])).toBe(remembered);
    expect(chooseInstall([], [usual])).toBe(usual);
    expect(chooseInstall([], [])).toBeNull();
  });
});
