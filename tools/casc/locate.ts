// Finding the install inside the folder a player picked (HOR-865). Diablo II: Resurrected from Steam lives under
// steamapps/common, where a player may pick the library or `common` rather than the game's own folder. Its storage is
// CASC's static storage (Data/.build.config and Data/NN-XXXXXXXX.data, tools/casc/static.ts, HOR-916), which is
// what marks it here; Battle.net's is its indices in Data/data. Nothing here reads the storage itself, and nothing is
// imported, so the website's page and the install check use it as the reader does.

/** An archive of Steam's static storage, in its Data folder: `NN-XXXXXXXX.data`, its group in decimal, its part in hex. */
export const STATIC_ARCHIVE = /^\d{2}-[0-9a-f]{8}\.data$/i;

/** How many folders below the picked one an install is looked for (the library, steamapps, common, the game). */
export const INSTALL_SEARCH_DEPTH = 3;

/**
 * The folders worth looking into on the way down: Steam's and Blizzard's, and any named for the game. Anything else
 * (another game, a user's documents) is passed over, so picking a whole library doesn't read it all.
 */
export const LOOK_INTO = /^(steamapps|common|steamlibrary|steam|games|program files( \(x86\))?|battle\.net|blizzard( entertainment)?|.*diablo.*|.*d2r.*|.*resurrected.*)$/i;

const segments = (path: string) => path.replace(/\\/g, '/').toLowerCase().split('/').filter(Boolean);

/**
 * Where in a picked tree (paths relative to the picked folder) the install sits: '' when it's the picked folder, else
 * its folder's path, the shallowest within INSTALL_SEARCH_DEPTH; null when there's none. An install is a classic one's
 * d2data.mpq, or D2R's storage: Battle.net's, Data/data's indices with Data/config or .build.info beside them, or
 * Steam's, Data/.build.config beside the Data/NN-XXXXXXXX.data archives.
 */
export function installRoot(paths: Iterable<string>): string | null {
  type Marks = { mpq: boolean; idx: boolean; config: boolean; info: boolean; staticConfig: boolean; staticData: boolean; spelled: string };
  const found = new Map<string, Marks>();
  let spelled: string[] = [];
  const at = (prefix: string[]) => {
    const key = prefix.join('/');
    let entry = found.get(key);
    if (!entry) found.set(key, (entry = { mpq: false, idx: false, config: false, info: false, staticConfig: false, staticData: false, spelled: spelled.slice(0, prefix.length).join('/') }));
    return entry;
  };
  for (const path of paths) {
    spelled = path.replace(/\\/g, '/').split('/').filter(Boolean);
    const parts = segments(path);
    const name = parts[parts.length - 1];
    if (name === 'd2data.mpq' && parts.length - 1 <= INSTALL_SEARCH_DEPTH) at(parts.slice(0, -1)).mpq = true;
    if (name === '.build.info' && parts.length - 1 <= INSTALL_SEARCH_DEPTH) at(parts.slice(0, -1)).info = true;
    // Steam's static storage: the install's Data folder holds its build config and archives.
    const depth = parts.length - 2;
    if (depth >= 0 && depth <= INSTALL_SEARCH_DEPTH && parts[depth] === 'data') {
      if (name === '.build.config') at(parts.slice(0, depth)).staticConfig = true;
      if (STATIC_ARCHIVE.test(name)) at(parts.slice(0, depth)).staticData = true;
    }
    for (let i = 0; i + 2 < parts.length && i <= INSTALL_SEARCH_DEPTH; i++) {
      if (parts[i] !== 'data') continue;
      if (parts[i + 1] === 'data' && /\.idx$/.test(name)) at(parts.slice(0, i)).idx = true;
      if (parts[i + 1] === 'config') at(parts.slice(0, i)).config = true;
    }
  }
  // As the folders are spelled on disk, for the setup screen to name.
  const roots = [...found.values()].filter((e) => e.mpq || (e.idx && (e.config || e.info)) || (e.staticConfig && e.staticData)).map((e) => e.spelled);
  if (!roots.length) return null;
  return roots.sort((a, b) => segments(a).length - segments(b).length || (a < b ? -1 : 1))[0];
}

/** `files` below `root` (installRoot's), their paths relative to it; all of them for ''. */
export function underRoot<T>(files: readonly (readonly [string, T])[], root: string): [string, T][] {
  if (!root) return files.map(([path, file]) => [path, file]);
  const prefix = segments(root);
  const out: [string, T][] = [];
  for (const [path, file] of files) {
    const parts = path.replace(/\\/g, '/').split('/').filter(Boolean);
    if (parts.length > prefix.length && parts.slice(0, prefix.length).every((p, i) => p.toLowerCase() === prefix[i])) out.push([parts.slice(prefix.length).join('/'), file]);
  }
  return out;
}
