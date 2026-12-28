/**
 * Which of a page's requests are the game's own static files (HOR-7493): what an offline session may ask for, and all it
 * may (offline.ts, tests/offlineNoServer.test.ts). Anything else, the old leaderboard's API, the online API or another
 * host, is a call to a server.
 */

/** The build's own files a page may ask for beside d2/: its version, the site's switches, the changelog, its fonts and icons. */
export const STATIC = [/^\/build\.json$/, /^\/site\.json$/, /^\/changelog\.json$/, /^\/fonts(-ko)?\//, /^\/[\w.-]+\.(png|svg|ico|webmanifest|woff2?)$/];

/** Whether a request is the game's own file: this page's origin, under d2/ (D2's art and data) or STATIC. */
export function ownFile(url: URL, origin: string) {
  if (url.origin !== origin) return false;
  const path = decodeURIComponent(url.pathname);
  return /(^|\/)d2\//.test(path) || STATIC.some((r) => r.test(path));
}
