// The wiki in the desktop app (HOR-8613): the site's wiki pages, built into the app beside the game (vite.config.ts),
// shown in a window of their own when the main menu's WIKI opens app://game/wiki/. That window shows the wiki's pages
// and nothing else: the site's other pages (the bar's and footer's links: the leaderboards, the FAQ, PLAY) aren't in
// the app and open on the website in the player's browser, as do the links out (Discord, X). Runs in the main process.

/** The wiki's front page in the app. */
export const WIKI_HOME = 'app://game/wiki/';
/** The website, where the site's pages the app doesn't carry are. */
const SITE = 'https://d2survivors.example/';

/** Where a link from the game or the wiki goes: the wiki's window, the player's browser, or nowhere. */
export type WikiRoute = { to: 'wiki'; url: string } | { to: 'browser'; url: string } | { to: 'none' };

/** The way `url` goes from the wiki's window, or the game's window.open (a wiki page, the browser, nowhere). */
export function wikiRoute(url: string): WikiRoute {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { to: 'none' };
  }
  if (parsed.protocol === 'app:') {
    if (parsed.host !== 'game') return { to: 'none' };
    if (parsed.pathname === '/wiki' || parsed.pathname.startsWith('/wiki/')) return { to: 'wiki', url: parsed.href };
    // The site's own page at the same place on the website (the landing for its ?home, the leaderboards, PLAY).
    return { to: 'browser', url: `${SITE}${parsed.pathname.slice(1)}${parsed.search}${parsed.hash}` };
  }
  if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') return { to: 'browser', url: parsed.href };
  return { to: 'none' };
}
