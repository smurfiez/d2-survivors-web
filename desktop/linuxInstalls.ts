// Where Diablo II lives on Linux and the Steam Deck (HOR-1602), apart from Electron for tests. Neither game runs
// natively there, so it sits in a Wine prefix's drive_c: Wine's own (~/.wine, or WINEPREFIX), one Proton made for a
// non-Steam game in Steam (steamapps/compatdata/<id>/pfx: the classic installer, or Battle.net for D2R), Lutris's
// (~/Games/<game>) or Bottles'. D2R bought on Steam is the exception: Steam keeps its files in steamapps/common like
// any game's, and only its prefix in compatdata. A Steam Deck's SD card is another library in libraryfolders.vdf.

import { join } from 'node:path';

/** What the search reads, lent by main.ts (the real file system) or a test. */
export interface LinuxFs {
  /** A folder's entries' names, or [] for none or no folder. */
  list(dir: string): string[];
  /** A file's text, or null. */
  read(file: string): string | null;
}

/** The folder names an install is under in a prefix's drive_c, classic Diablo II's first. */
const CLASSIC = 'Diablo II';
const D2R = 'Diablo II Resurrected';
const PROGRAM_FILES = ['Program Files (x86)', 'Program Files'];

/**
 * Steam's folders: the native client's (~/.steam/steam and ~/.steam/root link to ~/.local/share/Steam) and the
 * Flatpak's. The same library reached twice is looked in once (`candidates` drops repeats).
 */
export function steamRoots(home: string, env: NodeJS.ProcessEnv = {}) {
  const data = env.XDG_DATA_HOME || join(home, '.local', 'share');
  const flatpak = join(home, '.var', 'app', 'com.valvesoftware.Steam');
  return [join(data, 'Steam'), join(home, '.steam', 'steam'), join(home, '.steam', 'root'), join(flatpak, '.local', 'share', 'Steam'), join(flatpak, 'data', 'Steam')];
}

/** Each Steam library: the root's own, and the others its libraryfolders.vdf lists ("path" "/run/media/mmcblk0p1"). */
export function steamLibraries(roots: string[], fs: LinuxFs) {
  const libraries: string[] = [];
  for (const root of roots) {
    libraries.push(root);
    const vdf = fs.read(join(root, 'steamapps', 'libraryfolders.vdf'));
    for (const m of vdf?.matchAll(/"path"\s+"([^"]+)"/g) ?? []) libraries.push(m[1].replace(/\\\\/g, '\\'));
  }
  return [...new Set(libraries)];
}

/** Every Wine prefix's drive_c worth looking in: Wine's, Proton's per non-Steam game, Lutris's and Bottles'. */
export function wineDrives(home: string, env: NodeJS.ProcessEnv, libraries: string[], fs: LinuxFs) {
  const drives: string[] = [];
  if (env.WINEPREFIX) drives.push(join(env.WINEPREFIX, 'drive_c'));
  drives.push(join(home, '.wine', 'drive_c'));
  for (const library of libraries) {
    const compat = join(library, 'steamapps', 'compatdata');
    for (const id of fs.list(compat)) drives.push(join(compat, id, 'pfx', 'drive_c'));
  }
  // Lutris installs each game in a prefix of its own under ~/Games (diablo-ii, battlenet, ...).
  for (const game of fs.list(join(home, 'Games'))) drives.push(join(home, 'Games', game, 'drive_c'));
  const data = env.XDG_DATA_HOME || join(home, '.local', 'share');
  for (const bottles of [join(data, 'bottles', 'bottles'), join(home, '.var', 'app', 'com.usebottles.bottles', 'data', 'bottles', 'bottles')]) {
    for (const bottle of fs.list(bottles)) drives.push(join(bottles, bottle, 'drive_c'));
  }
  return [...new Set(drives)];
}

/**
 * The folders to try on Linux, best guesses first: classic Diablo II in every prefix and as a copied folder, then
 * D2R in every prefix, then each Steam library's steamapps/common (D2R from Steam, found below it by checkInstall).
 * They may not exist: main.ts's detectInstall keeps those that do, and takes D2R first (installChoice.ts).
 */
export function linuxCandidates(home: string, env: NodeJS.ProcessEnv, fs: LinuxFs) {
  const libraries = steamLibraries(steamRoots(home, env), fs);
  const drives = wineDrives(home, env, libraries, fs);
  const inDrives = (game: string) => drives.flatMap((drive) => [...PROGRAM_FILES.map((dir) => join(drive, dir, game)), join(drive, game)]);
  const copied = (game: string) => [join(home, 'Games', game), join(home, game)];
  return [
    ...new Set([
      ...inDrives(CLASSIC),
      ...copied(CLASSIC),
      ...inDrives(D2R),
      ...copied(D2R),
      ...libraries.map((library) => join(library, 'steamapps', 'common')),
    ]),
  ];
}

/**
 * Where to look for an install inside a picked folder that is a Wine prefix, or a Proton one's compatdata/<id>: its
 * drive_c (the search below a picked folder goes three deep, which a prefix's own two would spend). Any platform:
 * CrossOver on a Mac keeps bottles the same way.
 */
export function prefixDrives(dir: string) {
  return [join(dir, 'drive_c'), join(dir, 'pfx', 'drive_c')];
}
