// Where the official game is (HOR-1121). Other sites already show D2 Survivors as their own: some frame d2survivors.example's
// play/ in their pages, beside their ads, and a copy of the build could be served from another host. The page then
// says, in one quiet line on the title screen and the main menu, where the original is: no popup, nothing to click.
// Everywhere official it says nothing: d2survivors.example and its preview at /next/, the desktop app, a development host.
import { localHost } from './site.ts';

/** The game's one official address. */
export const OFFICIAL_HOST = 'd2survivors.example';
export const OFFICIAL_URL = `https://${OFFICIAL_HOST}/`;

/** The line, on another site only. */
export const OFFICIAL_LINE = 'The official game is at d2survivors.example';

/** d2survivors.example (www. too), or a host of our own: the desktop app's (app://game) or a development machine's. */
export function officialHost(hostname: string, protocol = 'https:') {
  if (protocol === 'app:') return true;
  return hostname === OFFICIAL_HOST || hostname === `www.${OFFICIAL_HOST}` || localHost(hostname);
}

/**
 * Whether this page plays on someone else's site: served from another host, or framed by a page of another host.
 * `framer` is the framing page's origin where the browser tells it (location.ancestorOrigins, else the referrer), null
 * where it doesn't (Firefox with no referrer): a frame from an unknown page counts as another site's.
 */
export function elsewhere({ hostname, protocol, framed, framer }: { hostname: string; protocol: string; framed: boolean; framer: string | null }) {
  if (!officialHost(hostname, protocol)) return true;
  if (!framed) return false;
  if (!framer) return true;
  try {
    const url = new URL(framer);
    return !officialHost(url.hostname, url.protocol);
  } catch {
    return true;
  }
}

/** The framing page's origin, where the browser tells it. */
function framerOrigin(): string | null {
  const ancestors = (location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  if (ancestors?.length) return ancestors[0];
  return document.referrer || null;
}

let cached: boolean | null = null;

/** This page, read once: whether to show OFFICIAL_LINE. */
export function playingElsewhere(): boolean {
  if (cached !== null) return cached;
  if (typeof location === 'undefined') return (cached = false);
  // ?elsewhere on a development host shows the line, to see it.
  if (localHost(location.hostname) && new URLSearchParams(location.search).has('elsewhere')) return (cached = true);
  let framed: boolean;
  try {
    framed = window.self !== window.top;
  } catch {
    framed = true;
  }
  return (cached = elsewhere({ hostname: location.hostname, protocol: location.protocol, framed, framer: framed ? framerOrigin() : null }));
}
