// Finding Diablo II on Linux and the Steam Deck (desktop/linuxInstalls.ts, HOR-1602): Wine's, Proton's, Lutris's and
// Bottles' prefixes and Steam's libraries, and a picked prefix looked into through its drive_c.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { linuxCandidates, prefixDrives, steamLibraries, steamRoots, type LinuxFs } from '../desktop/linuxInstalls.ts';
import { findInstallDir } from '../tools/install.ts';

const HOME = '/home/deck';

/** A file system of folders (their entries) and files (their text). */
function fakeFs(folders: Record<string, string[]>, files: Record<string, string> = {}): LinuxFs {
  return { list: (dir) => folders[dir] ?? [], read: (file) => files[file] ?? null };
}

describe('Linux install candidates', () => {
  test("Wine's own prefix: classic Diablo II in Program Files (x86), then D2R", () => {
    const found = linuxCandidates(HOME, {}, fakeFs({}));
    const classic = found.indexOf(`${HOME}/.wine/drive_c/Program Files (x86)/Diablo II`);
    const d2r = found.indexOf(`${HOME}/.wine/drive_c/Program Files (x86)/Diablo II Resurrected`);
    expect(classic).toBeGreaterThanOrEqual(0);
    expect(d2r).toBeGreaterThan(classic);
    expect(found).toContain(`${HOME}/.wine/drive_c/Program Files/Diablo II`);
  });

  test('WINEPREFIX comes first', () => {
    const found = linuxCandidates(HOME, { WINEPREFIX: '/games/d2' }, fakeFs({}));
    expect(found[0]).toBe('/games/d2/drive_c/Program Files (x86)/Diablo II');
  });

  test("a Steam Deck: Proton's prefix of a non-Steam game, the SD card's library, and steamapps/common for D2R", () => {
    const steam = `${HOME}/.local/share/Steam`;
    const card = '/run/media/mmcblk0p1';
    const fs = fakeFs(
      { [`${steam}/steamapps/compatdata`]: ['2861045823', '1245620'], [`${card}/steamapps/compatdata`]: ['3001'] },
      { [`${steam}/steamapps/libraryfolders.vdf`]: `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"${steam}"\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"${card}"\n\t}\n}` },
    );
    const found = linuxCandidates(HOME, {}, fs);
    expect(found).toContain(`${steam}/steamapps/compatdata/2861045823/pfx/drive_c/Program Files (x86)/Diablo II`);
    expect(found).toContain(`${steam}/steamapps/compatdata/2861045823/pfx/drive_c/Program Files (x86)/Diablo II Resurrected`);
    expect(found).toContain(`${card}/steamapps/compatdata/3001/pfx/drive_c/Program Files (x86)/Diablo II`);
    expect(found).toContain(`${steam}/steamapps/common`);
    expect(found).toContain(`${card}/steamapps/common`);
    // Steam's commons come last: after every classic and D2R guess.
    expect(found.indexOf(`${steam}/steamapps/common`)).toBeGreaterThan(found.indexOf(`${card}/steamapps/compatdata/3001/pfx/drive_c/Program Files (x86)/Diablo II Resurrected`));
    expect(new Set(found).size).toBe(found.length);
  });

  test("Lutris's prefixes under ~/Games, Bottles', the Flatpak Steam's, and a copied folder", () => {
    const fs = fakeFs({ [`${HOME}/Games`]: ['diablo-ii', 'battlenet'], [`${HOME}/.local/share/bottles/bottles`]: ['D2'] });
    const found = linuxCandidates(HOME, {}, fs);
    expect(found).toContain(`${HOME}/Games/diablo-ii/drive_c/Program Files (x86)/Diablo II`);
    expect(found).toContain(`${HOME}/Games/battlenet/drive_c/Program Files (x86)/Diablo II Resurrected`);
    expect(found).toContain(`${HOME}/.local/share/bottles/bottles/D2/drive_c/Program Files (x86)/Diablo II`);
    expect(found).toContain(`${HOME}/.var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common`);
    expect(found).toContain(`${HOME}/Games/Diablo II`);
  });

  test("Steam's roots follow XDG_DATA_HOME, and a library listed twice is looked in once", () => {
    expect(steamRoots(HOME, { XDG_DATA_HOME: '/data' })[0]).toBe('/data/Steam');
    const vdf = `"path" "${HOME}/.local/share/Steam"\n"path" "/mnt/games"`;
    const libraries = steamLibraries([`${HOME}/.local/share/Steam`], fakeFs({}, { [`${HOME}/.local/share/Steam/steamapps/libraryfolders.vdf`]: vdf }));
    expect(libraries).toEqual([`${HOME}/.local/share/Steam`, '/mnt/games']);
  });
});

describe('a picked prefix', () => {
  const root = mkdtempSync(join(tmpdir(), 'd2s-prefix-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  test("compatdata/<id>, a Proton prefix's own folder: the install is found through pfx/drive_c, too deep for the plain search", () => {
    const prefix = join(root, 'compatdata', '2861045823');
    const game = join(prefix, 'pfx', 'drive_c', 'Program Files (x86)', 'Diablo II');
    mkdirSync(game, { recursive: true });
    writeFileSync(join(game, 'd2data.mpq'), '');
    expect(findInstallDir(prefix)).toBeNull();
    const found = prefixDrives(prefix).map((drive) => findInstallDir(drive)).find((at) => at);
    expect(found).toBe(game);
  });

  test("a Wine prefix (~/.wine): its drive_c", () => {
    const wine = join(root, '.wine');
    const game = join(wine, 'drive_c', 'Program Files', 'Diablo II');
    mkdirSync(game, { recursive: true });
    writeFileSync(join(game, 'd2data.mpq'), '');
    expect(prefixDrives(wine).map((drive) => findInstallDir(drive)).find((at) => at)).toBe(game);
  });
});
