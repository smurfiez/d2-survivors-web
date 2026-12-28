// fetch-d2's file list, checked against the site's game page (HOR-1302). Pure helpers, so tests can hold them.
//
// Cloudflare keeps d2/ at its edge for a month (a cache rule, not the server's s-maxage), so a bare d2/files.json came
// back three days old after a deploy: ~930 files failed "got N bytes, expected M" and the camp's town/ wasn't listed.
// So the list is asked for under a key made of the game page's folder hashes (no-cache, never cached at the edge): the
// same key, and the edge's copy, for as long as no d2/ folder changes; a new key, and the server's own list, the
// moment one does. Then its folders are checked against the page's: a list whose folders aren't the page's is stale.

/** The manifests at public/d2's top that the game loads (each `d2Url('<name>.json')` in src/game): the walk's start. */
export const TOP = ['units.json', 'monsters.json', 'monster-catalog.json', 'monster-missiles.json', 'missiles.json', 'classes.json', 'gear.json', 'items.json', 'itemstats.json', 'tiles.json', 'scenery.json', 'ui.json', 'frontend.json', 'audio.json', 'automap.json', 'npcs.json', 'town.json', 'tristram.json', 'hirelings.json', 'weather.json', 'timings.json', 'warlock.json'];

/** The folders under d2/ the build writes itself (vite.config.ts d2Hashes: the recolours), which files.json doesn't list. */
const BUILT = new Set(['recolors']);

/**
 * The query files.json is asked for under: the page's folder hashes, digested (FNV-1a, 8 hex digits), as `h`, so the
 * server and the edge treat it as the immutable copy of that build's list (deploy/Caddyfile.d2survivors's ?h= rule).
 * Without hashes (a site from before HOR-196, a local server), `t` and the time instead: never a cached copy.
 */
export function listQuery(hashes: Record<string, string>, now = Date.now()): [string, string] {
  const keys = Object.keys(hashes).sort();
  if (!keys.length) return ['t', String(now)];
  let h = 0x811c9dc5;
  for (const c of keys.map((k) => `${k}\0${hashes[k]}\0`).join('')) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return ['h', h.toString(16).padStart(8, '0')];
}

/**
 * How a list disagrees with the page's folder hashes: the folders the page has and the list doesn't (a list from before
 * they were added: the camp's town/ in HOR-1302), and the ones the list has and the page doesn't. Both empty when it
 * agrees, or when the page has no hashes to check against.
 */
export function listDrift(list: readonly (readonly [string, number])[], hashes: Record<string, string>) {
  const pageFolders = new Set(Object.keys(hashes).filter((folder) => !BUILT.has(folder)));
  if (!pageFolders.size) return { missing: [] as string[], extra: [] as string[] };
  const listFolders = new Set(list.map(([path]) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')));
  return {
    missing: [...pageFolders].filter((folder) => !listFolders.has(folder)).sort(),
    extra: [...listFolders].filter((folder) => !pageFolders.has(folder)).sort(),
  };
}
