// The website's switch for the hosted Diablo II files (HOR-718): /site.json, one small file on the server, outside the
// releases, else the release's own default (public/site.json); deploy/Caddyfile.d2survivors serves it uncached, and
// docs/release.md has how to flip it. Read once as the page starts.
//
// Off is the default, and no server of ours holds Diablo II's files: the page asks the website for nothing under d2/, and
// a player without their own files gets the page that says the hosted version has ended (ownFiles/gate.ts, HOR-497,
// HOR-5702). On was the first website's, before 20 November 2026. Never turn it on for a public site: the files are
// Blizzard's (LEGAL.md). The file is data only: anything but a small JSON object whose hostedFiles is a boolean (no
// file, a slow or failed answer, the dev server's page in its place) is the default.
//
// On a local development host (localhost, 127.0.0.1, the smoke gate's and the harness's servers) the page plays from the
// d2/ served beside it, the checkout's public/d2, unless ?hosted=0. Anywhere else ?hosted=1 is ignored, so no link turns
// the hosted files on; ?hosted=0 works everywhere.

export interface Site {
  /** Whether the website serves Diablo II's extracted files (d2/) to play with. */
  hostedFiles: boolean;
}

export const SITE_DEFAULT: Site = { hostedFiles: false };

/**
 * The website's landing, from inside the game: ?home is its bypass (the landing forwards a returning player, one with a
 * save or d2s:files, to the game, so the bare root would bounce them straight back). The preview's at /next/.
 */
export const SITE_HOME: string = import.meta.env?.VITE_PREVIEW ? '/next/?home' : 'https://d2survivors.example/?home';

/** Where the switch is: the site's root, so the preview at /next/ follows the live site's. */
export const SITE_URL = '/site.json';
/** The most the file may be; it's one line. */
const MAX_BYTES = 4096;
/** How long the page waits for it before going on with the default. */
const WAIT_MS = 3000;

/** The switch in `text`, or the default for anything unexpected. Fields it doesn't know are left alone. */
export function parseSite(text: string): Site {
  if (text.length > MAX_BYTES) return SITE_DEFAULT;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return SITE_DEFAULT;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return SITE_DEFAULT;
  const hosted = (raw as Record<string, unknown>).hostedFiles;
  return typeof hosted === 'boolean' ? { hostedFiles: hosted } : SITE_DEFAULT;
}

/** ?hosted=1 or ?hosted=0 (true or false too), for testing either way; null without it or with anything else. */
export function hostedOverride(search: string): boolean | null {
  const value = new URLSearchParams(search).get('hosted');
  if (value === '1' || value === 'true') return true;
  if (value === '0' || value === 'false') return false;
  return null;
}

/** A development machine's own server: the dev server, the smoke gate's, the harness's. */
export function localHost(hostname: string) {
  return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname) || hostname.endsWith('.localhost') || hostname.endsWith('.test');
}

/**
 * Whether the page puts the running game in the console as `game` (HOR-8105): in a dev build, and otherwise only with
 * ?smoke on a page this machine serves itself over http(s) at localhost, 127.0.0.1 or [::1], as the smoke gate
 * (tools/smoke.ts), the harness's pages and the perf tools serve the build they drive. Never on the website, the
 * preview at /next/, a candidate's host, a look-alike or `*.localhost`/`*.test` name, a saved page (file://) or the
 * desktop app (app://game, whatever D2S_QUERY says). Decided once, from the URL the page loaded with.
 */
export function exposesGame(href: string, dev: boolean): boolean {
  if (dev) return true;
  return servedHere(href) && new URL(href).searchParams.has('smoke');
}

/**
 * Whether the page reads config.ts's dev knobs from its address (HOR-8172: ?speed, ?god, ?t=, ?terror=, ?class= and the
 * rest): in a dev build, and otherwise only on a page this machine serves itself (servedHere), as the smoke gate serves
 * the very build it ships and the replay service and the Node harness play a release's build. Never on the website, the
 * beta at /next/, a candidate's page or the desktop app (app://game, whatever D2S_QUERY says): there every knob is off.
 */
export function honoursKnobs(href: string, dev: boolean): boolean {
  return dev || servedHere(href);
}

/**
 * A page this machine serves itself over http(s), at exactly localhost, 127.0.0.1 or [::1] (HOR-8105): never a
 * look-alike, a `*.localhost` or `*.test` name, a saved page (file://), the app (app://) or anything unparseable.
 */
function servedHere(href: string): boolean {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  return (url.protocol === 'http:' || url.protocol === 'https:') && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

/**
 * Whether the URL alone decides: ?hosted=0 anywhere; on a local host anything else plays its public/d2.
 * Null: ask the file.
 */
export function urlDecides(search: string, hostname: string): boolean | null {
  if (hostedOverride(search) === false) return false;
  return localHost(hostname) ? true : null;
}

/**
 * The site's switch as the page starts: what the URL decides (urlDecides), else /site.json asked for past every
 * cache, else the default (off). `inApp`: the desktop app's d2/ is the player's own extraction, served by the app
 * itself, so it plays from it and asks the website nothing.
 */
export async function readSite({
  search = location.search,
  hostname = location.hostname,
  inApp = false,
  get = fetch,
}: { search?: string; hostname?: string; inApp?: boolean; get?: typeof fetch } = {}): Promise<Site> {
  if (inApp) return { hostedFiles: true };
  const decided = urlDecides(search, hostname);
  if (decided !== null) return { hostedFiles: decided };
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), WAIT_MS);
  try {
    const response = await get(SITE_URL, { cache: 'no-store', signal: abort.signal, credentials: 'omit' });
    if (!response.ok) return SITE_DEFAULT;
    const size = Number(response.headers.get('content-length'));
    if (size > MAX_BYTES) return SITE_DEFAULT;
    return parseSite(await response.text());
  } catch {
    return SITE_DEFAULT;
  } finally {
    clearTimeout(timer);
  }
}

let current: Site = SITE_DEFAULT;

/**
 * Whether this page may play from the d2/ beside it (readSite, as main.ts read it): the desktop app's own extraction,
 * a local development server's public/d2, or the website's hosted copy while the switch is on.
 */
export function hostedFiles() {
  return current.hostedFiles;
}

/** main.ts, once it has read the switch. */
export function useSite(site: Site) {
  current = site;
}
