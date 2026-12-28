// Where the website's leaderboards page reads its boards (HOR-7091; the design, section 10): the old leaderboard's
// (/api/leaderboard, src/leaderboard/api.ts), the default until the day online opens, or the online boards, the same
// paths and answers under the online server's /v1/lb (online/src/boards.ts), with the session's cookie so a signed-in
// player sees her own runs as the camp's book shows them (shadow hiding is the server's). The switch:
//
// - `?boards=online` or `?boards=old` on the page's URL, for a look at either, anywhere (a read changes nothing);
// - else `"boards": "online"` in /site.json, the site's own switch outside the releases (src/game/site.ts), so the day
//   online opens flips it with no release; anything else there (no field, no file, a slow answer) is the old boards.
import { API_BASE, ONLINE_BASE } from '../leaderboard/api.ts';
import { LIVE_API, onlineApi } from '../game/online/config.ts';
import { SITE_URL } from '../game/site.ts';

export interface BoardsSource {
  /** What a path is put after: `${base}/boards/tier-3`. */
  base: string;
  online: boolean;
}

/** The query's word, or the site file's, or the old boards. */
export function boardsOnline(search: string, siteText: string | null): boolean {
  const asked = new URLSearchParams(search).get('boards');
  if (asked === 'online') return true;
  if (asked === 'old') return false;
  if (!siteText || siteText.length > 4096) return false;
  try {
    const raw: unknown = JSON.parse(siteText);
    return !!raw && typeof raw === 'object' && (raw as Record<string, unknown>).boards === 'online';
  } catch {
    return false;
  }
}

/** The page's own origin, when there is one (a browser, not a test's bare Node global). */
function pageOrigin(): string | null {
  const origin = globalThis.location?.origin;
  return typeof origin === 'string' && origin && origin !== 'null' ? origin : null;
}

/**
 * The runtime API base injected by the web build (window.__d2ApiBase): undefined when the property is absent (the
 * stock build and unit tests), a base when set, and this page's origin when the build injected an empty string (same
 * origin), matching transformSiteAsset's `${__d2ApiBase || location.origin}/v1/lb` expression.
 */
function runtimeApiBase(): string | null | undefined {
  const holder = globalThis as { __d2ApiBase?: unknown };
  if (!Object.prototype.hasOwnProperty.call(holder, '__d2ApiBase')) return undefined;
  const base = holder.__d2ApiBase;
  if (typeof base === 'string' && base.trim()) return base.trim().replace(/\/+$/, '');
  return pageOrigin();
}

/**
 * The boards' base for an answer of the switch: under /v1/lb, at the runtime-configured API base or this origin, else
 * the online server the build plays (or live's).
 */
export const sourceOf = (online: boolean, api: string | null = onlineApi()): BoardsSource => {
  if (!online) return { base: API_BASE, online: false };
  const runtime = runtimeApiBase();
  const base = runtime !== undefined ? (runtime ?? LIVE_API) : (api ?? LIVE_API);
  return { base: `${base}${ONLINE_BASE}`, online: true };
};

/** The page's source, read once as it starts: the query, else /site.json past every cache (3 s at most). */
export async function readBoardsSource(search = location.search, get: typeof fetch = fetch): Promise<BoardsSource> {
  const asked = new URLSearchParams(search).get('boards');
  if (asked === 'online' || asked === 'old') return sourceOf(asked === 'online');
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 3000);
  try {
    // At the site's root, as the game reads it (src/game/site.ts SITE_URL): the build's base is relative ('./'), so
    // `${BASE_URL}site.json` asked /leaderboards/site.json from this page, a 404 that kept the old boards on opening day
    // (20 Nov, deploy/opening.sh's smoke). Caddy serves /site.json for every build, a preview's too, and the smoke
    // gate stands its build's copy in for it.
    const response = await get(SITE_URL, { cache: 'no-store', signal: abort.signal, credentials: 'omit' });
    return sourceOf(boardsOnline('', response.ok ? await response.text() : null));
  } catch {
    return sourceOf(false);
  } finally {
    clearTimeout(timer);
  }
}
