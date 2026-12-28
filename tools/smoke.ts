/**
 * The smoke gate (HOR-512): plays the built site, the very files a deploy uploads, through every screen a player meets
 * in a run's life, once per class in the desktop layout, and fails on the first thing that
 * breaks. deploy/deploy.sh runs it after building and refuses to deploy on a failure (docs/release.md).
 *
 * Usage:
 *   node tools/smoke.ts [--dist dist] [--d2 public/d2] [--base /] [--classes amazon,druid] [--layouts desktop] [--speed 6]
 *     [--act-seconds 60] [--port 24800] [--chrome-port 24810] [--shots dir] [--swiftshader] [--serial] [--no-wait]
 *     [--keep-going] [--boss-all] [--no-stall] [--no-journey] [--journey-only] [--saves dir] [--search-only] [--repeat N]
 *   --dist         the built site (npx vite build), served as the server would, but for d2/: the website hosts none
 *                  (HOR-497), so the gate serves it itself, beside the page or at /d2/, from the build's d2/ (its
 *                  files.json and recolors/ besides public/d2's) and else from public/d2
 *   --d2           the extracted files it serves at d2/ when the build has no copy (default public/d2)
 *   --base         the path the build was made for (--base /next/ for the preview: deploy.sh --preview)
 *   --speed        the run's ?speed= (the simulation that many times faster, default 6): Act I's minute in 10 s
 *   --act-seconds  the game seconds of Act I it plays before the screens
 *   --shots        a screenshot of each failure, into dir (default tools/harness/reports/smoke/<time>)
 *   --swiftshader  WebGL on the CPU, as on a VM without a GPU (the default there); a Mac uses its GPU
 *   --serial       the layouts one after the other (default: side by side, two tabs of the one Chrome)
 *   --no-wait      start without waiting for a harness slot
 *   --keep-going   every class after a failure too (by default the first failure ends the gate)
 *   --boss-all     the act boss's real death and the next act (step 8) for every class, not only the first
 *   --no-stall     serve Andariel's walk straight: without step 8's stalled first request (STALL_PAGE)
 *   --no-journey   without the player journey (below); --journey-only plays the landing and the journey alone
 *   --saves        real saves for the journey too, each file a save code (.txt) or a stored save's JSON (.json); by
 *                  default tools/harness/reports/smoke-saves/ where it exists (git-ignored: a player's own saves)
 *   --search-only  step 10 alone (the Search for Cain) for each class, no landing, no journey, from a tab with no save:
 *                  the waypoint's Normal starts her at level 1 either way, as in the gate
 *   --repeat       each class's run this many times over (default 1), for a step that flakes (HOR-8123)
 *
 * First, in each layout, the landing at the build's root (HOR-730): it draws, its PLAY FOR FREE leads to play/, and its
 * NEWS lists the changelog's lines. Then the player journey (HOR-2395, tools/smoke-journey.ts): the camp as returning
 * players come to it, from the saves tools/smoke-saves.ts builds with the game's own code (a fresh one, a kept hero with
 * a saved run from version 9, a ring owed with a full inventory through SAVES' import, a restarted hero, a hero on the
 * Terror ladder, the desktop app's save copy) and any in --saves: every person's menu, their safe choices, a run and
 * back, its menus' greyed lines each saying why, and the camp never frozen or in play. Then each class, on the game's page (play/) with ?class=<class>&god&smoke&texturecheck (smoke
 * puts the running game on `game` for it, src/game/config.ts; texturecheck logs a console error, with the stack that
 * freed it, the first frame anything is drawn with a freed texture: src/game/textureCheck.ts, HOR-523). On this local server that plays the d2/ beside the
 * page, as a tool's query does (site.ts):
 *   1. a fresh Normal run starts, its first card (a build that opens with one) taken;
 *   2. Act I plays for --act-seconds, the hero walking about, each level-up card taken with 1 (one is given if the
 *      minute brought none);
 *   3. the inventory (I) opens and closes; Esc's menu opens and Esc goes back;
 *   4. the act changes (game.travel, the portal's own way: the loading screen, Act II's terrain and art);
 *   5. SAVE AND EXIT, then the campfire's CONTINUE, back in Act II (resume.ts);
 *   6. on through Acts III and IV to Act V, each through its loading screen;
 *   7. Baal's screen (the run's victory()), Charsi's wares from it (T) and back (Esc), then on into Nightmare (Enter),
 *      as tools/harness/after-baal.ts plays it;
 *   8. for the first class of each layout (every class with --boss-all), the real way out of an act (HOR-698): a run of
 *      its own just short of Andariel's time, she arrives drawn in her own art, dies of an ordinary hit, the hero walks
 *      into her portal (Charsi's window on the way closed with Esc), and Act II's first minute plays, its monsters
 *      coming and the hero moving when walked. The server stalls the first request for her walk (STALL_PAGE), as a
 *      saturated server does: the game must recover and draw her as herself all the same.
 *   9. the Rogue Encampment (HOR-1134, on the hub branch, ?camp): PLAY leads into it as that class, drawn with no freed
 *      texture and the hero walking when walked, the other classes' heroes round its bonfire (the first class swaps to
 *      one and back); a click on Charsi opens her menu, its Trade her window (Esc back); Deckard Cain, freed in the save, stands there and a
 *      click on him opens the Quest Log (Esc back, HOR-1635); for the first class, a click on the Dark Wanderer at the
 *      bonfire and his line take her to Hardcore's camp (the warning's second click the first time), and the same
 *      back to Softcore's, each through the page's reload (HOR-3538); a click on the waypoint opens its panel, whose
 *      Normal starts a run, in play as step 1's; the hero dies in it for real (her life gone, an unused shrine
 *      standing), its death screen's Esc leads back to the camp, a click there walks her (HOR-1934), and the waypoint
 *      starts a new run.
 *  10. for the first class of each layout, the Search for Cain (HOR-1634), once, under ?inifuss (which counts for no quest,
 *      quests.ts PLAY_PARAMS, so nothing is credited): Akara takes the Scroll ?inifuss=scroll gave and gives back the Key;
 *      the waypoint's Normal starts a run at 3:25 (?t=205); Rakanishu falls, his five Cairn Stones light as the hero
 *      stands on each, and their red portal leads into Tristram; walking into the gibbet frees Cain (the engine reports
 *      N1, the Key is used up), he walks off through his own portal, and Tristram's portal back leads to Act I where
 *      she left it.
 * After the first class of each layout, whose run left a save, the landing must still show for that returning player
 * (the landing is always shown; only an old deep link with a query goes on to play/).
 * Throughout: no console error, uncaught exception or failed load; the HUD and the control panel visible whenever the run is
 * in play; frames drawn and game time moving; nothing drawn with a freed texture in any frame (HOR-522, HOR-523); and every step reaching its state in time, or it's stuck. Exits 1 on any
 * failure. One Chrome (muted) with a tab per layout, each on its own origin (localhost and 127.0.0.1) so their saves
 * and the one-tab lock stay apart. It counts as one of the machine's two harness slots and waits for one.
 */
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { leaderboardHandler, PREFIX as LEADERBOARD_API } from '../server/leaderboard.ts';
import { MemoryStore } from '../server/leaderboardStore.ts';
import { CardWait, HUD_SETTLE_MS, hudSettling, judgeLook, screenNote, stepLine, type Step } from './harness/look.ts';
import { clearJourney, playJourney, type JourneyKit } from './smoke-journey.ts';
import type { JourneySave } from './smoke-saves.ts';
import { hudProblems, keyDown, keyUp, press, readHud, stateOf, untilPlaying, waitFor, type KeyName } from './harness/page.ts';
import { Cdp, launch, sleep, type Browser } from './video/browser.ts';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

/** The seven classes, as plrtype.txt names them (src/game/classes/index.ts ROSTER). */
const CLASSES = ['amazon', 'assassin', 'necromancer', 'barbarian', 'paladin', 'sorceress', 'druid'];
// The desktop layout alone (the owner, 29 Nov).
const LAYOUTS = ['desktop'] as const;
type Layout = (typeof LAYOUTS)[number];

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = resolve(opt('dist', 'dist'));
const d2 = resolve(opt('d2', join(root, 'public', 'd2')));
const base = `/${opt('base', '/').replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/');
const classes = opt('classes', CLASSES.join(',')).split(',');
const layouts = opt('layouts', LAYOUTS.join(',')).split(',') as Layout[];
const speed = Number(opt('speed', '6'));
const actSeconds = Number(opt('act-seconds', '60'));
/** The other heroes round the camp's bonfire: every class but the one played, the Warlock too where the extraction has
 * him (warlock.json, D2R's: src/game/classes/index.ts ROSTER). On 16 Dec the release's smoke waited for six of seven. */
const STANDING = CLASSES.length - 1 + (existsSync(join(d2, 'warlock.json')) ? 1 : 0);
const swiftshader = flag('swiftshader') || process.platform !== 'darwin';
const shots = resolve(opt('shots', join(root, 'tools/harness/reports/smoke', new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'))));
for (const cls of classes) if (!CLASSES.includes(cls)) throw new Error(`no class ${cls}: ${CLASSES.join(', ')}`);
for (const layout of layouts) if (!LAYOUTS.includes(layout)) throw new Error(`no layout ${layout}: ${LAYOUTS.join(', ')}`);
for (const page of ['index.html', 'play/index.html']) if (!existsSync(join(dist, page))) throw new Error(`${dist} has no ${page}: build first (npx vite build)`);
/** The game's page (HOR-730): play/ under the base, the landing at the base itself. */
const game = `${base}play/`;
/** A blank page on each origin, where the journey puts a save in place with no game to read it first (smoke-journey.ts). */
const BLANK = '/__blank';
const journey = !flag('no-journey');
const savesDir = resolve(opt('saves', join(root, 'tools/harness/reports/smoke-saves')));
const searchOnly = flag('search-only');
const repeat = Math.max(1, Number(opt('repeat', '1')) || 1);

// ---- The server: dist as the site serves it -------------------------------------------------------------------------

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

/**
 * The file a request path names: under the base, the build's own; elsewhere /d2/ (a build made for another base). A
 * d2/ file the build has no copy of (deploy.sh takes its d2/ out after the gate; a build may come without) comes from
 * --d2, the checkout's extraction: the website serves none (HOR-497).
 */
function fileFor(pathname: string): string | null {
  let rel: string | null = null;
  // The site's switch (src/game/site.ts SITE_URL, HOR-718) is served at the site's root for every build, a preview at
  // /next/ or /candidate/ too (deploy/Caddyfile.d2survivors): the build's own copy stands in for it here. Unserved, a
  // build made for another base read a 404 at /site.json, a console error the landing's check failed on (18 Nov).
  if (pathname === '/site.json') rel = 'site.json';
  else if (pathname.startsWith(base)) rel = pathname.slice(base.length);
  else if (pathname.startsWith('/d2/')) rel = pathname.slice(1);
  if (rel === null) return null;
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  const file = normalize(join(dist, rel));
  if (!file.startsWith(dist + sep)) return null;
  if (rel.startsWith('d2/') && !existsSync(file)) {
    const extracted = normalize(join(d2, rel.slice(3)));
    return extracted.startsWith(d2 + sep) ? extracted : null;
  }
  return file;
}

/** The tabs (by Host) whose next request for STALL_PAGE is to stall: armed as their boss run starts (playBossPath). */
const stalling = new Set<string>();

/**
 * The old leaderboard's API (HOR-2716, server/leaderboard.ts; the VPS's service is retired since 19 Dec 2026), empty
 * and in memory: this build's leaderboards page reads it unless the site's switch says online (src/landing/lbSource.ts),
 * and a 404 there is a console error the gate fails on.
 */
const leaderboard = leaderboardHandler({ origins: [], acceptDev: false }, { store: new MemoryStore(), now: () => Date.now(), log: () => {} });

function serve(port: number): Promise<Server> {
  const server = createServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    if (pathname.startsWith(LEADERBOARD_API)) {
      const header = (name: string) => (typeof req.headers[name] === 'string' ? (req.headers[name] as string) : undefined);
      const result = await leaderboard({
        method: req.method ?? '',
        url: req.url ?? '',
        address: '127.0.0.1',
        headers: { contentType: header('content-type'), contentLength: header('content-length'), origin: header('origin'), fetchSite: header('sec-fetch-site') },
        body: req,
      });
      res.writeHead(result.status, result.headers).end(req.method === 'HEAD' ? undefined : result.body);
      return;
    }
    // With an icon of its own: a tab whose first page it is (--search-only) asks for no /favicon.ico, which 404s here.
    if (pathname === BLANK) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }).end('<!doctype html><title>blank</title><link rel="icon" href="data:,">');
      return;
    }
    if (pathname === base.slice(0, -1) && base !== '/') {
      res.writeHead(308, { Location: base }).end();
      return;
    }
    const file = fileFor(pathname);
    const stat = file && existsSync(file) ? statSync(file) : null;
    // A folder without its slash (/play) goes to it with one, as Caddy's file_server sends it.
    if (stat?.isDirectory() && !pathname.endsWith('/')) {
      res.writeHead(308, { Location: `${pathname}/${new URL(req.url ?? '/', 'http://x').search}` }).end();
      return;
    }
    if (!file || !stat?.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': 'no-cache' });
    const host = req.headers.host ?? '';
    if (req.method === 'HEAD') res.end();
    else if (STALL_PAGE.test(pathname) && stalling.has(host)) {
      // The boss run's first request for it: a few bytes, then nothing (STALL_PAGE).
      stalling.delete(host);
      res.write(readFileSync(file).subarray(0, 100));
    }
    else createReadStream(file).pipe(res);
  });
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => ok(server));
  });
}

/** `from` or the next port up that nothing listens on. */
async function freePort(from: number) {
  for (let port = from; port < from + 50; port++) {
    const free = await new Promise<boolean>((ok) => {
      const probe = createNetServer();
      probe.once('error', () => ok(false));
      probe.listen(port, '127.0.0.1', () => probe.close(() => ok(true)));
    });
    if (free) return port;
  }
  throw new Error(`no free port from ${from}`);
}

// ---- A harness slot ---------------------------------------------------------------------------------------------------

/** The headless-browser jobs running now besides this one: pacing checks and other smoke runs (two at most a machine). */
function browserJobs() {
  const count = (pattern: string) => {
    try {
      return execFileSync('pgrep', ['-f', pattern], { encoding: 'utf8' }).split('\n').filter((pid) => pid && Number(pid) !== process.pid).length;
    } catch {
      return 0;
    }
  };
  return count('^node tools/harness/pacing-check.ts') + count('^node tools/smoke.ts');
}

async function waitForSlot() {
  for (let jobs = browserJobs(); jobs >= 2; jobs = browserJobs()) {
    console.log(`${jobs} headless-browser jobs running: waiting a minute for a slot`);
    await sleep(60_000);
  }
}

// ---- A tab per layout -------------------------------------------------------------------------------------------------

interface Tab {
  layout: Layout;
  cdp: Cdp;
  origin: string;
  /** Console errors, uncaught exceptions and failed loads since the run began, each with the step it came in. */
  errors: string[];
  step: string;
  /** What the step's time went on, said beside it (screenNote: an act change's loading screen and the cards after). */
  note?: string;
  /** Its page's target in Chrome, for --search-only to close it (freshTab). */
  target?: string;
}

const DESKTOP = { width: 1280, height: 720, scale: 1 };

/**
 * Navigates `tab` to `url` as the gate's own way off its page: the run's "Leave site?" guard (src/game/leaveGuard.ts)
 * is taken down first, as the game's own ways off the page are (leaveOnPurpose). Chrome driven over CDP alone keeps
 * navigator.webdriver false, so the guard stands in the gate's tabs, and a navigation from a run that's up waits on a
 * prompt headless Chrome never shows: the page stopped answering for good at the boss step (18 Nov, from Nightmare's run).
 */
/** Run first on each of the gate's pages: a window's beforeunload listener is never added (see setUp). */
const NO_LEAVE_GUARD = `(() => {
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, ...rest) {
    if (type === 'beforeunload' && this === window) return;
    return add.call(this, type, ...rest);
  };
})()`;

async function leaveFor(tab: Tab, url: string) {
  const expression = "for (const l of getEventListeners(window).beforeunload ?? []) window.removeEventListener('beforeunload', l.listener, l.useCapture)";
  await tab.cdp.send('Runtime.evaluate', { expression, includeCommandLineAPI: true }).catch(() => {});
  return tab.cdp.send('Page.navigate', { url });
}

async function setUp(cdp: Cdp, layout: Layout, origin: string): Promise<Tab> {
  const tab: Tab = { layout, cdp, origin, errors: [], step: 'start' };
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Log.enable');
  // The run's "Leave site?" guard (src/game/leaveGuard.ts) never stands in the gate's tabs: Chrome driven over CDP keeps
  // navigator.webdriver false, so it would, and a navigation from a run that's up waits for good on a prompt headless
  // Chrome never shows. leaveFor takes it down before the gate's own navigations; this covers every page from its first
  // script on, the player journey's (smoke-journey.ts) included, whose navigation to its blank page hung the beta
  // update's gate 1d on 19 Nov.
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: NO_LEAVE_GUARD });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: DESKTOP.width, height: DESKTOP.height, deviceScaleFactor: DESKTOP.scale, mobile: false });
  // Both tabs count as seen and focused, as a played tab is: the game pauses a hidden page.
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const note = (text: string) => tab.errors.push(`[${tab.step}] ${text.split('\n').slice(0, 3).join(' | ')}`);
  cdp.on('Runtime.consoleAPICalled', (e) => {
    if (e.type === 'error' || e.type === 'assert') note(`console.${e.type}: ${(e.args ?? []).map((a: any) => a.value ?? a.description ?? a.type).join(' ')}`);
  });
  cdp.on('Runtime.exceptionThrown', (e) => note(`uncaught: ${e.exceptionDetails?.exception?.description ?? e.exceptionDetails?.text}`));
  cdp.on('Log.entryAdded', (e) => {
    if (e.entry?.level === 'error') note(`${e.entry.source}: ${e.entry.text}${e.entry.url ? ` (${e.entry.url})` : ''}`);
  });
  return tab;
}

async function openTabs(browser: Browser, chromePort: number, port: number): Promise<Tab[]> {
  const origins = ['http://localhost', 'http://127.0.0.1'];
  const tabs: Tab[] = [];
  for (const [i, layout] of layouts.entries()) {
    let cdp = browser.cdp;
    let id = ((await (await fetch(`http://127.0.0.1:${chromePort}/json/list`)).json()) as { id: string; type: string }[]).find((t) => t.type === 'page')?.id;
    if (i > 0) {
      const target = (await (await fetch(`http://127.0.0.1:${chromePort}/json/new?about:blank`, { method: 'PUT' })).json()) as { id: string; webSocketDebuggerUrl: string };
      cdp = await Cdp.connect(target.webSocketDebuggerUrl);
      id = target.id;
    }
    // The tab itself, not a copy: its listeners note into its own errors (setUp).
    const tab = await setUp(cdp, layout, `${origins[i % 2]}:${port}`);
    tab.target = id;
    tabs.push(tab);
  }
  return tabs;
}

/**
 * A new tab in `old`'s place, on its origin and in its layout, and `old` closed: --search-only's every Search after the
 * first. On a Linux VM a page that had played Tristram never went (HOR-8123): a navigation off it never returned, its
 * main thread waiting as it unloaded beside its audio output's, with nothing on the CPU.
 */
async function freshTab(old: Tab, chromePort: number): Promise<Tab> {
  const target = (await (await fetch(`http://127.0.0.1:${chromePort}/json/new?about:blank`, { method: 'PUT' })).json()) as { id: string; webSocketDebuggerUrl: string };
  if (old.target) await fetch(`http://127.0.0.1:${chromePort}/json/close/${old.target}`).catch(() => {});
  old.cdp.close();
  const tab = await setUp(await Cdp.connect(target.webSocketDebuggerUrl), old.layout, old.origin);
  tab.target = target.id;
  return tab;
}

// ---- The checks -------------------------------------------------------------------------------------------------------

class Stuck extends Error {}

/** Back in the run: in play, or at a level-up card that came at once (inPlay takes it). */
const IN_RUN = "['playing', 'levelUp'].includes(game.state)";

/** Whether the tab has had an error: a wait for a state gives up then, as the step fails on it anyway. */
const failing = (tab: Tab) => () => tab.errors.length > 0;

/**
 * Frames the page drew in `ms`, and the game seconds that passed meanwhile (null outside a run). `play` is the part the
 * run spent in play, between two frames that both found it playing: its ms and the game seconds that passed in it, so
 * a level-up card that comes up during the look (time stands still behind it) is told from a frozen game (HOR-553).
 */
const frames = (cdp: Cdp, ms: number) =>
  cdp.evaluate<{ ms: number; frames: number; time: number | null; play: { ms: number; time: number } }>(`new Promise((done) => {
    const now = () => ({ at: performance.now(), time: window.game?.world?.time ?? null, playing: window.game?.state === 'playing' });
    const first = now();
    const play = { ms: 0, time: 0 };
    let n = 0;
    let last = first;
    const tick = () => {
      const at = now();
      if (last.playing && at.playing) {
        play.ms += at.at - last.at;
        if (at.time !== null && last.time !== null) play.time += at.time - last.time;
      }
      last = at;
      if (at.at - first.at < ${ms}) {
        n++;
        requestAnimationFrame(tick);
      } else done({ ms: ${ms}, frames: n, time: first.time === null || at.time === null ? null : at.time - first.time, play });
    };
    requestAnimationFrame(tick);
  })`);

/**
 * Whatever the page draws whose texture was already freed (HOR-522): each visible sprite (under visible parents) whose
 * texture or its source is destroyed, by its place on the stage and its size. Pixi fails one frame on such a sprite and
 * then draws it black, a GPU texture that's never freed, so the console's one error is all that would show of it.
 */
const freedDrawn = (cdp: Cdp) =>
  cdp.evaluate<string[]>(`(() => {
    const found = [];
    const walk = (node, path) => {
      if (!node.visible || !node.renderable) return;
      // A Pixi texture (Graphics and the like have a 'texture' of their own: not one that's freed).
      const t = node.texture;
      if (t && typeof t.destroyed === 'boolean' && (t.destroyed || t.source?.destroyed)) found.push(path + ' ' + (t.source?.label || '') + ' ' + Math.round(t.frame?.width ?? 0) + 'x' + Math.round(t.frame?.height ?? 0));
      (node.children ?? []).forEach((child, i) => walk(child, path + '/' + i));
    };
    if (window.game?.app) walk(game.app.stage, '');
    return found;
  })()`);

/** How long inPlay waits, in all, for a look at the run in play that no level-up card cut short (HOR-553). */
const IN_PLAY_MS = 60_000;

/**
 * In play: the HUD and the control panel to see, frames drawn and game time moving, and nothing drawn with a freed
 * texture. The cards that come meanwhile are taken, and the look made again, until one finds the run in play (after
 * the act change they come one after the other: HOR-553), for IN_PLAY_MS in all. A game whose time stands still in
 * play fails at once.
 */
async function inPlay(tab: Tab, cards: { taken: number }) {
  const end = Date.now() + IN_PLAY_MS;
  for (let looks = 0; ; looks++) {
    const cutShort = async () => new Stuck(`no look at the run in play in ${IN_PLAY_MS / 1000} s: ${looks} cut short by a card or a screen (${cards.taken} cards taken), now ${await stateOf(tab.cdp)}`);
    if (Date.now() >= end) throw await cutShort();
    if (!(await untilPlaying(tab.cdp, Math.min(30_000, end - Date.now()), cards, failing(tab)))) {
      throw Date.now() >= end && looks > 0 ? await cutShort() : new Stuck(`not in play: state ${await stateOf(tab.cdp)}`);
    }
    // A card just taken uncovers the HUD at its next frame (look.ts hudSettling, HOR-7934).
    let hud = await readHud(tab.cdp);
    for (const until = Date.now() + HUD_SETTLE_MS; hudSettling(hud) && Date.now() < until; ) {
      await sleep(50);
      hud = await readHud(tab.cdp);
    }
    const look = await frames(tab.cdp, 800);
    const verdict = judgeLook({ hudState: hud.state, ...look, after: await stateOf(tab.cdp) });
    if (verdict === 'again') continue;
    const problems = [...(hud.state === 'playing' ? hudProblems(hud, true) : []), ...verdict];
    const freed = await freedDrawn(tab.cdp);
    if (freed.length) problems.push(`${freed.length} drawn with a freed texture (${freed.slice(0, 3).join(', ')})`);
    if (problems.length) throw new Error(problems.join(', '));
    return;
  }
}

/**
 * From play, `action` and then `test` within `ms`. A level-up card that comes first takes the key or the call the action
 * meant for the run (the druid's minute brings many): the card is taken and the action made again, three times at most.
 */
async function fromPlay(tab: Tab, cards: { taken: number }, action: () => Promise<unknown>, test: string, ms: number, what: string) {
  for (let attempt = 1; ; attempt++) {
    if (!(await untilPlaying(tab.cdp, 30_000, cards, failing(tab)))) throw new Stuck(`${what}: not in play first, still ${await stateOf(tab.cdp)}`);
    await action();
    if (await waitFor(tab.cdp, `(${test}) || game.state === 'levelUp'`, ms, failing(tab))) {
      if (await tab.cdp.evaluate<boolean>(`!!(${test})`)) return;
      if (attempt < 3) continue;
    }
    throw new Stuck(`${what}: still ${await stateOf(tab.cdp)} after ${ms / 1000} s`);
  }
}

/**
 * Seconds from now until the page leaves `waiting` (the loading screen's states), at most 90: the act change's or
 * CONTINUE's own time, apart from the cards that come after it (screenNote, HOR-3293).
 */
async function screenSeconds(tab: Tab, waiting: string[]) {
  const t0 = Date.now();
  for (let i = 0; i < 900 && waiting.includes(await stateOf(tab.cdp)); i++) await sleep(100);
  return (Date.now() - t0) / 1000;
}

/** Waits for `test` in the page, or it's stuck: the state the page is in, said. */
async function reach(tab: Tab, test: string, ms: number, what: string) {
  if (!(await waitFor(tab.cdp, test, ms, failing(tab)))) throw new Stuck(`${what}: still ${await stateOf(tab.cdp)} after ${ms / 1000} s`);
}

/** Act I for `actSeconds` of game time: walking a square, each card taken. The cards it took. */
async function playActOne(tab: Tab, cards: { taken: number }) {
  const walk: KeyName[] = ['Right', 'Down', 'Left', 'Up'];
  const wallLimit = Date.now() + ((actSeconds / speed) * 3 + 60) * 1000;
  let last = -1;
  let still = Date.now();
  for (let i = 0; !tab.errors.length; i++) {
    const { state, time, act } = await tab.cdp.evaluate<{ state: string; time: number; act: number }>('({ state: game.state, time: game.world.time, act: game.world.act })');
    if (act !== 0) throw new Error(`left Act I on its own (act ${act + 1})`);
    if (time >= actSeconds) return;
    if (Date.now() > wallLimit) throw new Stuck(`Act I reached ${Math.floor(time)} s of ${actSeconds} in time`);
    if (time > last) {
      last = time;
      still = Date.now();
    } else if (state === 'playing' && Date.now() - still > 15_000) throw new Stuck(`game time stood at ${Math.floor(time)} s for 15 s in play`);
    if (state === 'levelUp') {
      await press(tab.cdp, '1', 300);
      cards.taken++;
    } else if (state === 'playing') {
      const key = walk[i % walk.length];
      await keyDown(tab.cdp, key);
      await sleep(500);
      await keyUp(tab.cdp, key);
    } else if (state !== 'loading' && state !== 'travel') throw new Stuck(`in Act I the state went to ${state}`);
    else await sleep(250);
  }
}

/**
 * The real way out of an act (HOR-698): a fresh run started just short of Andariel's time, she arrives and must be
 * drawn in her own D2 art (not a placeholder shape or a stand-in), she dies of an ordinary hit (the boss-death code:
 * the field's wave, her loot, the portal, Charsi beside it), the hero walks into the portal (Charsi's window, if
 * walking past her opens it, is closed with Esc), and Act II's first minute plays: its monsters come, the hero moves
 * when walked, game time goes on. The act change above takes game.travel's shortcut and never kills an act boss.
 */
const BOSS_START = 345;
/**
 * The boss run's ?speed=: slow enough that her doom (140 game seconds on Normal) leaves time for her art to come
 * through the stalled first request (STALL_PAGE) and its retry, about 35 s, before she ebbs away.
 */
const BOSS_SPEED = 2;
const BOSS_ART_MS = 90_000;
/**
 * The page the server stalls on its first request in each boss run (HOR-698), as a saturated server's transfer stalls:
 * a few bytes and then nothing, for good. The game must give up on it and ask again, and Andariel must still be drawn
 * as herself; before, she fought as her placeholder shape and an act's start could hold the run for good. --no-stall
 * serves it straight.
 */
const STALL_PAGE = /\/sprites\/monsters\/andariel-WL\.(png|webp)$/;

/** Whether the act boss stands drawn in his own D2 art: one of his look's frames, on a texture that's alive. */
const BOSS_DRAWN = `(() => {
  const b = game.world.actBoss;
  if (!b || b.dead || !b.look || b.look !== b.type.look || !b.anims) return false;
  const t = b.sprite.texture;
  if (!t || t.destroyed || t.source?.destroyed) return false;
  return Object.values(b.anims).some((anim) => anim?.frames.some((row) => row.includes(t)));
})()`;

async function playBossPath(tab: Tab, cls: string, cards: { taken: number }) {
  if (!flag('no-stall')) stalling.add(new URL(tab.origin).host);
  await leaveFor(tab, `${tab.origin}${game}?class=${cls}&difficulty=normal&god&smoke&texturecheck&speed=${BOSS_SPEED}&t=${BOSS_START}`);
  await reach(tab, IN_RUN, 90_000, 'the run near Andariel never started');
  if (!(await untilPlaying(tab.cdp, 30_000, cards, failing(tab)))) throw new Stuck(`its first card: still ${await stateOf(tab.cdp)}`);
  // She comes once her art is in (stage.ts BOSS_ART_WAIT): drawn as herself, within the wait.
  const end = Date.now() + BOSS_ART_MS;
  while (!(await tab.cdp.evaluate<boolean>(`!!game.world.actBoss`))) {
    if (Date.now() > end || tab.errors.length) throw new Stuck(`Andariel never came: game time ${await tab.cdp.evaluate<number>('Math.floor(game.world.time)')} s, state ${await stateOf(tab.cdp)}`);
    if ((await stateOf(tab.cdp)) === 'levelUp') {
      await press(tab.cdp, '1', 300);
      cards.taken++;
    } else await sleep(250);
  }
  // Level-up cards hold the run (and with it the bank's asking again): each is taken as it comes.
  const drawnEnd = Date.now() + BOSS_ART_MS;
  while (!(await tab.cdp.evaluate<boolean>(BOSS_DRAWN)) && Date.now() < drawnEnd && !tab.errors.length) {
    if ((await stateOf(tab.cdp)) === 'levelUp') {
      await press(tab.cdp, '1', 300);
      cards.taken++;
    } else await sleep(250);
  }
  if (!(await tab.cdp.evaluate<boolean>(BOSS_DRAWN))) {
    const seen = await tab.cdp.evaluate<string>(`(() => { const b = game.world.actBoss; const t = b?.sprite.texture; return b ? 'look ' + b.look + ', ' + Math.round(t?.frame?.width ?? 0) + 'x' + Math.round(t?.frame?.height ?? 0) : 'gone'; })()`);
    throw new Error(`Andariel isn't drawn in her own art (${seen})`);
  }
  // An ordinary hit kills her: the hero walks up, and she's left a point of life.
  const killEnd = Date.now() + 60_000;
  while (!(await tab.cdp.evaluate<boolean>('!!game.world.actBoss?.dead'))) {
    if (Date.now() > killEnd || tab.errors.length) throw new Stuck(`Andariel never fell: state ${await stateOf(tab.cdp)}`);
    const state = await stateOf(tab.cdp);
    if (state === 'levelUp') {
      await press(tab.cdp, '1', 300);
      cards.taken++;
      continue;
    }
    await tab.cdp.evaluate(`(() => { const b = game.world.actBoss; if (!b || b.dead) return; b.life = Math.min(b.life, 1); game.walkTarget = { x: b.x, y: b.y }; })()`);
    await sleep(300);
  }
  // Her portal opens; the hero walks into it, Charsi's window closed if it opens on the way, and Act II comes in.
  const portalEnd = Date.now() + 90_000;
  for (;;) {
    if (Date.now() > portalEnd || tab.errors.length) throw new Stuck(`never through Andariel's portal: state ${await stateOf(tab.cdp)}, act ${(await tab.cdp.evaluate<number>('game.world.act')) + 1}`);
    const { state, act, portal } = await tab.cdp.evaluate<{ state: string; act: number; portal: boolean }>('({ state: game.state, act: game.world.act, portal: !!game.clearing?.portal })');
    if (act === 1 && state === 'playing') break;
    if (state === 'levelUp') {
      await press(tab.cdp, '1', 300);
      cards.taken++;
    } else if (state === 'town') {
      await press(tab.cdp, 'Escape', 600);
      await reach(tab, IN_RUN, 5_000, "Charsi's window by the portal never went back to the run");
    } else if (state === 'playing' && portal) {
      await tab.cdp.evaluate('(() => { const p = game.clearing.portal; game.walkTarget = { x: p.x, y: p.y }; })()');
      await sleep(300);
    } else await sleep(250);
  }
  await inPlay(tab, cards);
  // Act II's first minute: the hero walks, time goes on, and its monsters come.
  const walk: KeyName[] = ['Right', 'Down', 'Left', 'Up'];
  const start = await tab.cdp.evaluate<number>('game.world.time');
  const wallEnd = Date.now() + ((60 / BOSS_SPEED) * 3 + 60) * 1000;
  let moved = 0;
  let most = 0;
  for (let i = 0; ; i++) {
    if (tab.errors.length) return;
    const { state, time, act, alive } = await tab.cdp.evaluate<{ state: string; time: number; act: number; alive: number }>(
      "({ state: game.state, time: game.world.time, act: game.world.act, alive: game.world.enemies.filter((e) => !e.dead && e.rank !== 'breakable').length })",
    );
    if (act !== 1) throw new Error(`left Act II on its own (act ${act + 1})`);
    most = Math.max(most, alive);
    if (time - start >= 60) break;
    if (Date.now() > wallEnd) throw new Stuck(`Act II's first minute reached ${Math.floor(time - start)} s in time (${most} monsters at most)`);
    if (state === 'levelUp') {
      await press(tab.cdp, '1', 300);
      cards.taken++;
    } else if (state === 'playing') {
      const before = await tab.cdp.evaluate<[number, number]>('[game.world.player.x, game.world.player.y]');
      const key = walk[i % walk.length];
      await keyDown(tab.cdp, key);
      await sleep(500);
      await keyUp(tab.cdp, key);
      const after = await tab.cdp.evaluate<[number, number, string]>('[game.world.player.x, game.world.player.y, game.state]');
      if (after[2] === 'playing') moved = Math.max(moved, Math.hypot(after[0] - before[0], after[1] - before[1]));
    } else await sleep(250);
  }
  if (moved < 20) throw new Error(`the hero didn't move in Act II (${Math.round(moved)} px at most for a held key)`);
  if (most < 10) throw new Error(`Act II's monsters never came (${most} at most in its first minute)`);
  await inPlay(tab, cards);
}

interface Outcome {
  cls: string;
  layout: Layout;
  failure: string | null;
  seconds: number;
  steps: Step[];
}

/** `expression` on the page, polled until it's true or `ms` pass; false on a page that throws (navigating, or no game). */
async function until(tab: Tab, expression: string, ms: number) {
  const end = Date.now() + ms;
  for (;;) {
    if (await tab.cdp.evaluate<boolean>(`(() => { try { return !!(${expression}); } catch { return false; } })()`).catch(() => false)) return true;
    if (Date.now() > end || tab.errors.length) return false;
    await sleep(250);
  }
}

/**
 * The landing (HOR-730), on a tab with no save yet: it stays (no save, no query), draws its title, PLAY FOR FREE leads
 * to play/, and NEWS lists lines from changelog.json. With `returning`, after a run left a save: the landing stays, as
 * it does for everyone.
 */
async function smokeLanding(tab: Tab, returning: boolean): Promise<Outcome> {
  const started = Date.now();
  const name = returning ? 'landing (a save)' : 'landing';
  tab.errors = [];
  tab.step = name;
  let failure: string | null = null;
  try {
    await leaveFor(tab, `${tab.origin}${base}`);
    if (returning) {
      // The landing is always shown, returning players too (the user, 18 Oct): with a save it stays and draws.
      if (!(await until(tab, "document.documentElement.classList.contains('ready') && !!document.querySelector('.title')", 15_000))) throw new Stuck('the landing never drew for a returning player');
      const path = await tab.cdp.evaluate<string>('location.pathname');
      if (path !== base) throw new Error(`a returning player was sent on to ${path}`);
    } else {
      // NEWS draws as its tablet comes near the screen (landing.ts watchNews).
      await until(tab, "document.documentElement.classList.contains('ready') && (document.getElementById('news').scrollIntoView(), true)", 15_000);
      if (!(await until(tab, "document.querySelector('#news li, #news .quiet')", 15_000))) throw new Stuck('the landing never drew its NEWS');
      const page = await tab.cdp.evaluate<{ path: string; title: string; play: string; news: number; width: number }>(
        "({ path: location.pathname, title: document.querySelector('.title')?.textContent ?? '', play: document.querySelector('.cta-play')?.href ?? '', news: document.querySelectorAll('#news li').length, width: document.documentElement.scrollWidth - innerWidth })",
      );
      const problems = [
        ...(page.path !== base ? [`left for ${page.path}`] : []),
        ...(!/D2 Survivors/i.test(page.title) ? ['no title'] : []),
        ...(page.play !== `${tab.origin}${game}` ? [`PLAY FOR FREE leads to ${page.play}`] : []),
        ...(page.news === 0 ? ['NEWS lists no line'] : []),
        ...(page.width > 0 ? [`${page.width} px wider than the screen`] : []),
      ];
      if (problems.length) throw new Error(problems.join(', '));
      // The site's other pages: each draws its header bar and its text, and fits the screen. The leaderboards draw their
      // tabs, from the smoke's own empty leaderboard API (serve). The wiki (HOR-3882): its front page, a skill's page four
      // folders down and the Terror page, whose tier dial draws its tiles.
      for (const path of ['faq/', 'privacy/', 'legal/', 'leaderboards/', 'wiki/', 'wiki/skills/sorceress/fire-ball/', 'wiki/terror/']) {
        await leaveFor(tab, `${tab.origin}${base}${path}`);
        if (!(await until(tab, "document.documentElement.classList.contains('ready') && document.querySelector('.site-bar') && document.querySelector('.doc-body h2, .doc-body h3, .lb-tabs .lb-tab')", 15_000))) throw new Stuck(`${path} never drew`);
        const width = await tab.cdp.evaluate<number>('document.documentElement.scrollWidth - innerWidth');
        if (width > 0) throw new Error(`${path} is ${width} px wider than the screen`);
        if (path === 'wiki/terror/' && !(await until(tab, "document.querySelectorAll('.wiki-tiles .wiki-tile').length > 0", 5_000))) throw new Stuck("the wiki's Terror page never drew its tier dial");
      }
    }
    if (tab.errors.length) throw new Error(`console: ${tab.errors[0]}`);
  } catch (error) {
    // An error that came while it waited is what went wrong, more than the wait it cut short.
    failure = tab.errors.length && !(error as Error).message.startsWith('console: ') ? `${name}: console: ${tab.errors[0]}` : `${name}: ${error instanceof Stuck ? 'stuck: ' : ''}${(error as Error).message}`;
  }
  return { cls: name, layout: tab.layout, failure, seconds: (Date.now() - started) / 1000, steps: [[name, (Date.now() - started) / 1000]] };
}

async function smokeClass(tab: Tab, cls: string): Promise<Outcome> {
  const started = Date.now();
  const steps: Step[] = [];
  const cards = { taken: 0 };
  let failure: string | null = null;
  tab.errors = [];
  const step = stepper(tab, steps);
  try {
    await step('run start', async () => {
      await leaveFor(tab, `${tab.origin}${game}?class=${cls}&god&smoke&texturecheck&speed=${speed}`);
      await reach(tab, "['playing', 'levelUp'].includes(game.state)", 90_000, 'the run never started');
    });
    await step('first card', async () => {
      if (!(await untilPlaying(tab.cdp, 30_000, cards, failing(tab)))) throw new Stuck(`its first card: still ${await stateOf(tab.cdp)}`);
      await inPlay(tab, cards);
    });
    const before = cards.taken;
    await step('Act I', () => playActOne(tab, cards));
    await step('level-up card', async () => {
      if (cards.taken === before) {
        // The minute brought no card (a build whose level-ups were points alone): one more level, and its card.
        await tab.cdp.evaluate('{ for (let i = 0; i < 2000 && !game.pendingLevelUps; i++) game.gainXp(25); }');
        await reach(tab, "game.state === 'levelUp'", 10_000, 'no level-up card came');
        await press(tab.cdp, '1');
        cards.taken++;
      }
      await inPlay(tab, cards);
    });
    await step('inventory', async () => {
      await fromPlay(tab, cards, () => press(tab.cdp, 'I', 400), "game.state === 'character'", 5_000, 'the inventory never opened');
      await press(tab.cdp, 'Escape', 400);
      await reach(tab, IN_RUN, 5_000, 'the inventory never closed');
      await inPlay(tab, cards);
    });
    await step('Esc menu', async () => {
      await fromPlay(tab, cards, () => press(tab.cdp, 'Escape', 400), "game.state === 'paused'", 5_000, "Esc's menu never opened");
      await press(tab.cdp, 'Escape', 400);
      await reach(tab, IN_RUN, 5_000, "Esc's menu never went back to the run");
      await inPlay(tab, cards);
    });
    await step('act change', async () => {
      await fromPlay(tab, cards, () => tab.cdp.evaluate("void game.travel('act')"), "game.state === 'travel'", 5_000, 'the act change never began');
      const screen = await screenSeconds(tab, ['travel']);
      const before = cards.taken;
      if (!(await untilPlaying(tab.cdp, 90_000, cards, failing(tab)))) throw new Stuck(`Act II never came in: still ${await stateOf(tab.cdp)}`);
      const act = await tab.cdp.evaluate<number>('game.world.act');
      if (act !== 1) throw new Error(`the act change led to act ${act + 1}`);
      await inPlay(tab, cards);
      tab.note = screenNote(screen, cards.taken - before);
    });
    // The second call answers SAVE AND EXIT's popup (HOR-2313: it always asks), as its own way out does.
    await step('save and exit', async () => {
      await fromPlay(tab, cards, () => tab.cdp.evaluate('(game.pause(), game.saveAndExit(), game.saveAndExit())'), "game.state === 'select'", 10_000, 'Save and Exit never reached the menu');
    });
    await step('continue', async () => {
      await tab.cdp.evaluate('void game.continueRun(game.kit)');
      const screen = await screenSeconds(tab, ['select', 'loading', 'travel']);
      const before = cards.taken;
      if (!(await untilPlaying(tab.cdp, 90_000, cards, failing(tab)))) throw new Stuck(`the saved run never came back: still ${await stateOf(tab.cdp)}`);
      const act = await tab.cdp.evaluate<number>('game.world.act');
      if (act !== 1) throw new Error(`CONTINUE resumed act ${act + 1}, not Act II`);
      await inPlay(tab, cards);
      tab.note = screenNote(screen, cards.taken - before);
    });
    await step('to Act V', async () => {
      // On through Acts III and IV, each through its loading screen, to Baal's act, where a player meets his screen.
      for (let act = 2; act <= 4; act++) {
        await fromPlay(tab, cards, () => tab.cdp.evaluate("void game.travel('act')"), "game.state === 'travel'", 5_000, `the way to Act ${act + 1} never began`);
        if (!(await untilPlaying(tab.cdp, 90_000, cards, failing(tab)))) throw new Stuck(`Act ${act + 1} never came in: still ${await stateOf(tab.cdp)}`);
        const now = await tab.cdp.evaluate<number>('game.world.act');
        if (now !== act) throw new Error(`the act change led to act ${now + 1}, not ${act + 1}`);
      }
      await inPlay(tab, cards);
    });
    await step("Baal's screen", async () => {
      await fromPlay(tab, cards, () => tab.cdp.evaluate('game.victory()'), "game.state === 'dead'", 5_000, "Baal's screen never came");
      await sleep(800);
      const problems = hudProblems(await readHud(tab.cdp), false);
      if (problems.length) throw new Error(problems.join(', '));
    });
    await step("Charsi's wares", async () => {
      await press(tab.cdp, 'T');
      await reach(tab, "game.state === 'town'", 10_000, "Charsi's wares never opened");
      await press(tab.cdp, 'Escape');
      await reach(tab, "game.state === 'dead'", 10_000, "Charsi's never went back to Baal's screen");
      const problems = hudProblems(await readHud(tab.cdp), false);
      if (problems.length) throw new Error(problems.join(', '));
    });
    await step('on to Nightmare', async () => {
      await press(tab.cdp, 'Enter');
      if (!(await untilPlaying(tab.cdp, 120_000, cards, failing(tab)))) throw new Stuck(`Nightmare never came in: still ${await stateOf(tab.cdp)}`);
      const difficulty = await tab.cdp.evaluate<string>('game.difficulty');
      if (difficulty !== 'nightmare') throw new Error(`went on into ${difficulty}`);
      await sleep(800);
      await inPlay(tab, cards);
    });
    // The real way out of an act (HOR-698), for the first class of each layout: it takes a run of its own.
    if (cls === classes[0] || flag('boss-all')) await step("Andariel's death and Act II", () => playBossPath(tab, cls, cards));
    // The Rogue Encampment (HOR-1134): into it as this class, its people, its heroes, the waypoint's run and back.
    await smokeCamp(tab, cls, cards, step);
  } catch (error) {
    failure = await failureOf(tab, cls, error);
  }
  return { cls, layout: tab.layout, failure, seconds: (Date.now() - started) / 1000, steps };
}

/** A step's failure as the gate reports it: what went wrong, the state the page was left in, and a screenshot of it. */
async function failureOf(tab: Tab, name: string, error: unknown) {
  // An error that came while a step waited is what went wrong, more than the wait it cut short.
  const message = (error as Error).message;
  let failure = tab.errors.length && !message.startsWith('console: ') ? `${tab.step}: console: ${tab.errors[0]}${tab.errors.length > 1 ? ` (and ${tab.errors.length - 1} more)` : ''}` : `${tab.step}: ${error instanceof Stuck ? 'stuck: ' : ''}${message}`;
  // Whether the page got over it: the state it's in and the frames it still draws.
  const after = await frames(tab.cdp, 1000).catch(() => null);
  if (after) failure += ` (then: ${await stateOf(tab.cdp)}, ${after.frames} frames in 1 s${after.time !== null ? `, ${after.time.toFixed(1)} game s` : ''})`;
  try {
    mkdirSync(shots, { recursive: true });
    const { data } = await tab.cdp.send('Page.captureScreenshot', { format: 'png' });
    const file = join(shots, `${name}-${tab.layout}-${tab.step.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    failure += `\n      screenshot: ${file}`;
  } catch {
    // The page is gone too far for a picture.
  }
  return failure;
}

/** A tab's step: named for the failure, timed, and failed on any error that came during it. */
const stepper = (tab: Tab, steps: Step[]) => async (name: string, body: () => Promise<void>) => {
  tab.step = name;
  tab.note = undefined;
  const t0 = Date.now();
  await body();
  if (tab.errors.length) throw new Error(`console: ${tab.errors[0]}${tab.errors.length > 1 ? ` (and ${tab.errors.length - 1} more)` : ''}`);
  steps.push([name, (Date.now() - t0) / 1000, tab.note]);
  if (process.env.SMOKE_STEPS) console.log(`    ${tab.layout} ${name} ${((Date.now() - t0) / 1000).toFixed(1)} s`);
};

/**
 * The player journey (HOR-2395, tools/smoke-journey.ts) in this tab, from each of `saves`: what each state's walk read
 * of the menus is logged, greyed lines with what they say.
 */
async function smokeJourney(tab: Tab, saves: JourneySave[]): Promise<Outcome> {
  const started = Date.now();
  const steps: Step[] = [];
  tab.errors = [];
  const kit: JourneyKit = {
    game,
    blank: BLANK,
    Stuck,
    step: stepper(tab, steps),
    reach: (t, test, ms, what) => reach(t as Tab, test, ms, what),
    clickAt: (t, at) => clickAt(t as Tab, at),
    pagePoint: (t, at) => pagePoint(t as Tab, at),
    campLooks: (t, what) => campLooks(t as Tab, what),
    inPlay: (t, cards) => inPlay(t as Tab, cards),
  };
  const failures: string[] = [];
  try {
    const records = await playJourney(tab, saves, kit, flag('keep-going') ? async (error) => void failures.push(await failureOf(tab, 'journey', error)) : undefined);
    for (const record of records) {
      const greyed = Object.entries(record.menus).flatMap(([menu, lines]) => lines.filter((l) => l.disabled).map((l) => `${menu}: ${l.label}`));
      if (greyed.length) console.log(`       ${tab.layout} journey, ${record.state}: greyed ${greyed.join(' | ')}`);
    }
  } catch (error) {
    failures.push(await failureOf(tab, 'journey', error));
  }
  const failure = failures.length ? failures.join('\n    ') : null;
  // Whatever the journey left, the tab is clean for the class runs.
  await clearJourney(tab, kit);
  // A state's steps in one: "saved-run 21s".
  const states = new Map<string, number>();
  for (const [name, seconds] of steps) {
    const state = name.split(': ')[1];
    states.set(state, (states.get(state) ?? 0) + seconds);
  }
  return { cls: 'journey', layout: tab.layout, failure, seconds: (Date.now() - started) / 1000, steps: [...states] };
}

/** A world point's place in the page (CSS px), for a real click on it: through the stage's camera and the canvas's size. */
const pagePoint = (tab: Tab, at: string) =>
  tab.cdp.evaluate<{ x: number; y: number }>(`(() => {
    const p = ${at};
    const rect = game.app.canvas.getBoundingClientRect();
    const k = rect.width / game.app.screen.width;
    return { x: rect.left + (game.layer.position.x + p.x * game.scale) * k, y: rect.top + (game.layer.position.y + p.y * game.scale) * k };
  })()`);

/** A real click at a page point, as a player's. */
async function clickAt(tab: Tab, { x, y }: { x: number; y: number }) {
  await tab.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await tab.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(80);
  await tab.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

/** The camp in view: frames drawn, its clock going, nothing drawn with a freed texture, its name at the top right. */
async function campLooks(tab: Tab, what: string) {
  const look = await frames(tab.cdp, 800);
  const problems = [
    ...(look.frames < 3 ? [`${look.frames} frames in 0.8 s`] : []),
    ...(look.time !== null && look.time <= 0 ? ['its clock stood still'] : []),
    ...(!(await tab.cdp.evaluate<boolean>("document.body.classList.contains('in-camp') && !document.body.classList.contains('no-run')")) ? ['no in-camp HUD'] : []),
  ];
  const freed = await freedDrawn(tab.cdp);
  if (freed.length) problems.push(`${freed.length} drawn with a freed texture (${freed.slice(0, 3).join(', ')})`);
  if (problems.length) throw new Error(`${what}: ${problems.join(', ')}`);
}

/**
 * The hero set down by `spot` (an expression for one of the camp's spots), a subtile off, then a real click on it: what
 * a player's walk up and click does, without walking the camp between them.
 */
async function clickInCamp(tab: Tab, spot: string) {
  await tab.cdp.evaluate(`(() => { const s = ${spot}; game.world.player.x = s.x + 16; game.world.player.y = s.y + 8; game.walkTarget = null; })()`);
  await sleep(300);
  // A person's body, over her feet; the waypoint's and the stash's middles.
  await clickAt(tab, await pagePoint(tab, `(() => { const s = ${spot}; return { x: s.x, y: s.y - (s.id === 'waypoint' || s.id === 'stash' ? 4 : 40) }; })()`));
}

/** Step 9 (HOR-1134): the Rogue Encampment as `cls`, its people, its heroes and the waypoint's run, then back in it. */
async function smokeCamp(tab: Tab, cls: string, cards: { taken: number }, step: (name: string, body: () => Promise<void>) => Promise<void>) {
  const spot = (id: string) => `game.camp.view.spots().find((s) => s.id === ${JSON.stringify(id)})`;
  await step('camp: PLAY', async () => {
    await tab.cdp.evaluate(`localStorage.setItem('d2-survivors/class/v1', ${JSON.stringify(cls)})`);
    await leaveFor(tab, `${tab.origin}${game}?camp&smoke&texturecheck`);
    await reach(tab, 'game.frontend?.open', 60_000, 'the title never came');
    // Deckard Cain free in the save (HOR-1635), so he stands in the camp for the step after Charsi's.
    await tab.cdp.evaluate(`(game.save.cain ??= { freed: ${JSON.stringify(cls)} }, 1)`);
    await tab.cdp.evaluate('game.frontend.context.nav.heroSelect()');
    await reach(tab, `game.state === 'camp' && game.kit.id === ${JSON.stringify(cls)}`, 90_000, 'PLAY never led into the camp');
    await campLooks(tab, 'the camp');
    const before = await tab.cdp.evaluate<[number, number]>('[game.world.player.x, game.world.player.y]');
    await keyDown(tab.cdp, 'Down');
    await sleep(600);
    await keyUp(tab.cdp, 'Down');
    const after = await tab.cdp.evaluate<[number, number]>('[game.world.player.x, game.world.player.y]');
    if (Math.hypot(after[0] - before[0], after[1] - before[1]) < 20) throw new Error(`the hero didn't walk in the camp (${Math.round(Math.hypot(after[0] - before[0], after[1] - before[1]))} px for a held key)`);
  });
  await step('camp: heroes', async () => {
    await reach(tab, `game.camp.heroes.length === ${STANDING}`, 30_000, 'the heroes never all stood round the bonfire');
    if (cls !== classes[0]) return;
    // The first class swaps to another and back: a click on her, then on the first again.
    const other = await tab.cdp.evaluate<string>('game.camp.heroes[0].cls');
    const hero = (c: string) => `(() => { const h = game.camp.heroes.find((h) => h.cls === ${JSON.stringify(c)}); return { id: 'hero', x: h.x, y: h.y + 40 }; })()`;
    for (const c of [other, cls]) {
      await tab.cdp.evaluate(`(() => { const h = ${hero(c)}; game.world.player.x = h.x + 48; game.world.player.y = h.y - 16; })()`);
      await sleep(300);
      await clickAt(tab, await pagePoint(tab, `(() => { const h = ${hero(c)}; return { x: h.x, y: h.y - 80 }; })()`));
      // Swapped in once the change's fade has lifted (HOR-1223), the ring whole again.
      await reach(tab, `game.state === 'camp' && game.kit.id === ${JSON.stringify(c)} && game.camp.heroes.length === ${STANDING} && !game.swapping`, 30_000, `the ${c} was never swapped in`);
    }
    await campLooks(tab, 'the camp after the swaps');
  });
  await step("camp: Charsi", async () => {
    await clickInCamp(tab, spot('charsi'));
    // Her menu first (HOR-6256), its first line Trade, which opens her window.
    await reach(tab, "game.state === 'town' && !document.getElementById('npc-menu').classList.contains('hidden')", 10_000, "a click on Charsi never opened her menu");
    const trade = await tab.cdp.evaluate<{ x: number; y: number } | null>(`(() => {
      const line = [...document.querySelectorAll('#npc-menu:not(.hidden) .npc-line')].find((b) => /^Trade/.test(b.getAttribute('aria-label') ?? ''));
      if (!line) return null;
      const r = line.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + 12 };
    })()`);
    if (!trade) throw new Error("Charsi's menu has no Trade line");
    await clickAt(tab, trade);
    await reach(tab, "game.state === 'town' && !document.getElementById('character').classList.contains('hidden')", 10_000, "Charsi's Trade never opened her window");
    await press(tab.cdp, 'Escape');
    await reach(tab, "game.state === 'camp'", 10_000, "Charsi's window never went back to the camp");
    await campLooks(tab, 'the camp after Charsi');
  });
  await step('camp: Cain', async () => {
    // A click on him hands over what he holds and opens the Quest Log (HOR-1635, HOR-1637); Esc shuts it.
    await clickInCamp(tab, spot('cain2'));
    await reach(tab, "!document.getElementById('quest-log').classList.contains('hidden') && document.querySelectorAll('#quest-log .ql-quest').length > 0", 10_000, 'a click on Cain never opened the Quest Log');
    await press(tab.cdp, 'Escape');
    await reach(tab, "game.state === 'camp' && document.getElementById('quest-log').classList.contains('hidden')", 10_000, 'Esc never shut the Quest Log');
    await campLooks(tab, 'the camp after Cain');
  });
  // The Dark Wanderer (HOR-3538): to Hardcore's camp through him and back, once a layout.
  if (cls === classes[0]) await step('camp: Hardcore and back', () => throughWanderer(tab, spot));
  await step('camp: the waypoint', () => waypointRun(tab, cards, spot));
  await step('camp: back after the run', async () => {
    // A real death (HOR-1934): her life gone in play, with one of the act's shrines standing unused, as a player's run
    // has them. Its art and name went with the run's layer as the camp came, and a click there threw on them.
    await tab.cdp.evaluate('game.scenery.shrines.timer = 0');
    await reach(tab, 'game.scenery.shrines.standing.length > 0', 30_000, 'no shrine came to stand in the run');
    // Well below 0: the waypoint's Normal starts the class's one hero from her bank (HOR-2240), here banked at step 7's
    // Baal, whose life regenerates past 0 within a frame, and whose monsters on Normal may die before they hit her.
    await fromPlay(tab, cards, () => tab.cdp.evaluate('(game.world.player.revives = 0, game.world.player.life = -1e9)'), "game.state === 'dead'", 10_000, 'the hero never died');
    await sleep(1500);
    await press(tab.cdp, 'Escape');
    await reach(tab, "game.state === 'camp'", 30_000, "the death screen's Esc never led back to the camp");
    await campLooks(tab, 'the camp after the run');
  });
  await step('camp: a walk after the death', async () => {
    // A click on the floor a little way off walks her there.
    const before = await tab.cdp.evaluate<[number, number]>('[game.world.player.x, game.world.player.y]');
    await clickAt(tab, await pagePoint(tab, '({ x: game.world.player.x + 60, y: game.world.player.y + 30 })'));
    await sleep(1000);
    const after = await tab.cdp.evaluate<[number, number]>('[game.world.player.x, game.world.player.y]');
    if (Math.hypot(after[0] - before[0], after[1] - before[1]) < 20) throw new Error(`a click didn't walk her in the camp after the death (${Math.round(Math.hypot(after[0] - before[0], after[1] - before[1]))} px)`);
    await campLooks(tab, 'the camp after a walk');
  });
  await step('camp: a new run after the death', () => waypointRun(tab, cards, spot));
  if (cls === classes[0]) await smokeSearch(tab, cls, cards, step);
}

/**
 * Through the Dark Wanderer (HOR-3538): a click on him, then his menu's line (a second click on it under the warning
 * the first time to Hardcore), into the other camp through the page's reload; to Hardcore's, then back to Softcore's.
 */
async function throughWanderer(tab: Tab, spot: (id: string) => string) {
  const line = async () => {
    const at = await tab.cdp.evaluate<{ x: number; y: number } | null>(`(() => {
      const line = document.querySelector('#npc-menu:not(.hidden) .npc-line');
      if (!line) return null;
      const r = line.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + 12 };
    })()`);
    if (!at) throw new Error("no line in the Dark Wanderer's menu");
    await clickAt(tab, at);
    await sleep(500);
  };
  for (const to of ['hardcore', 'softcore'] as const) {
    await clickInCamp(tab, spot('darkwanderer'));
    await reach(tab, "game.state === 'town' && !document.getElementById('npc-menu').classList.contains('hidden')", 10_000, "a click on the Dark Wanderer never opened his menu");
    await line();
    // The first time to Hardcore, his line asks again under its warning in red.
    if (await tab.cdp.evaluate<boolean>("!document.getElementById('npc-menu').classList.contains('hidden')")) await line();
    const there = `game.state === 'camp' && game.camp?.heroes.length > 0 && !game.swapping && ${to === 'hardcore' ? '' : '!'}document.body.classList.contains('hardcore-camp')`;
    await reach(tab, there, 120_000, `the Dark Wanderer never led into ${to}'s camp`);
    await campLooks(tab, `${to}'s camp`);
  }
}

/**
 * A click on the camp's waypoint, then its Normal row on Act I (a second click where it would end a saved run: the row
 * asks again), into a run in play as step 1's.
 */
async function waypointRun(tab: Tab, cards: { taken: number }, spot: (id: string) => string) {
  await clickInCamp(tab, spot('waypoint'));
  await reach(tab, "!document.getElementById('waypoint').classList.contains('hidden')", 10_000, "a click on the waypoint never opened its panel");
  // Act I's tab: the panel opens on a saved run's act (this class's, saved in Act II as step 5 left it).
  const tab1 = await tab.cdp.evaluate<{ x: number; y: number } | null>(`(() => {
    const t = document.querySelector('#waypoint .wp-tab[aria-label="Act I"]');
    if (!t || t.classList.contains('open')) return null;
    const r = t.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (tab1) {
    await clickAt(tab, tab1);
    await sleep(500);
  }
  // Normal, its first row on Act I; a second click where it would end a saved run (the row asks again).
  for (let i = 0; i < 2; i++) {
    const row = await tab.cdp.evaluate<{ x: number; y: number } | null>(`(() => {
      const row = [...document.querySelectorAll('#waypoint .wp-row')].find((r) => /^Normal/.test(r.getAttribute('aria-label') ?? ''));
      if (!row || document.getElementById('waypoint').classList.contains('hidden')) return null;
      const r = row.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!row) break;
    await clickAt(tab, row);
    await sleep(600);
  }
  await reach(tab, IN_RUN, 90_000, "the waypoint's Normal never started the run");
  if (!(await untilPlaying(tab.cdp, 30_000, cards, failing(tab)))) throw new Stuck(`its first card: still ${await stateOf(tab.cdp)}`);
  await inPlay(tab, cards);
  const difficulty = await tab.cdp.evaluate<string>('game.difficulty');
  if (difficulty !== 'normal') throw new Error(`the waypoint's Normal started ${difficulty}`);
}

/** The waypoint's panel opened by a click on it, and its Normal row on Act I taken: the run starts, in play. */
async function waypointNormal(tab: Tab, cards: { taken: number }) {
  const spot = `game.camp.view.spots().find((s) => s.id === 'waypoint')`;
  await clickInCamp(tab, spot);
  await reach(tab, "!document.getElementById('waypoint').classList.contains('hidden')", 10_000, 'a click on the waypoint never opened its panel');
  const tab1 = await tab.cdp.evaluate<{ x: number; y: number } | null>(`(() => {
    const t = document.querySelector('#waypoint .wp-tab[aria-label="Act I"]');
    if (!t || t.classList.contains('open')) return null;
    const r = t.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (tab1) {
    await clickAt(tab, tab1);
    await sleep(500);
  }
  for (let i = 0; i < 2; i++) {
    const row = await tab.cdp.evaluate<{ x: number; y: number } | null>(`(() => {
      const row = [...document.querySelectorAll('#waypoint .wp-row')].find((r) => /^Normal/.test(r.getAttribute('aria-label') ?? ''));
      if (!row || document.getElementById('waypoint').classList.contains('hidden')) return null;
      const r = row.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (!row) break;
    await clickAt(tab, row);
    await sleep(600);
  }
  await reach(tab, IN_RUN, 90_000, "the waypoint's Normal never started the run");
  if (!(await untilPlaying(tab.cdp, 30_000, cards, failing(tab)))) throw new Stuck(`its first card: still ${await stateOf(tab.cdp)}`);
}

/** `test` on the page, polled until it's true, each card taken as it comes: false past `ms`. */
async function untilIn(tab: Tab, cards: { taken: number }, test: string, ms: number, poke: string | null = null) {
  const wait = new CardWait(ms);
  for (;;) {
    const at = Date.now();
    if (await tab.cdp.evaluate<boolean>(`(() => { try { return !!(${test}); } catch { return false; } })()`)) return true;
    if (wait.over || tab.errors.length) return false;
    if ((await stateOf(tab.cdp)) === 'levelUp') {
      await press(tab.cdp, '1', 300);
      cards.taken++;
      // The run stood behind the card: no time of the wait's (look.ts CardWait, HOR-7934).
      wait.stood(at);
      continue;
    }
    if (poke) await tab.cdp.evaluate(`(() => { try { ${poke} } catch {} })()`);
    await sleep(250);
  }
}

/** Why stone `i` didn't light, as the page has it: the hero's feet from it, what stands near, the run's state. */
async function stoneNote(tab: Tab, i: number) {
  return tab.cdp.evaluate<string>(`(() => {
    const stones = game.search?.stones;
    if (!stones) return 'the stones are gone';
    const s = stones.logic.spots[${i}];
    const p = game.world.player;
    const far = (o) => Math.round(Math.hypot(o.x - s.x, (o.y - s.y) * 2));
    const near = game.world.enemies.filter((e) => !e.dead && far(e) < 120).map((e) => (e.name ?? e.type?.id ?? e.kind) + ' ' + far(e));
    const props = (game.scenery.obstacles ?? []).filter((o) => far(o) < o.kind.block + 40).map((o) => (o.kind.name || 'a prop') + ' ' + far(o) + ' (block ' + o.kind.block + ')');
    return 'the hero ' + far(p) + ' from it (radius ' + p.radius + '), ' + game.state + ', lit ' + stones.logic.lit.map(Number).join('') + ', ' + near.length + ' monsters within 120' + (near.length ? ': ' + near.slice(0, 6).join(', ') : '') + (props.length ? ', blocked by ' + props.join(', ') : '');
  })()`).catch((e) => `unread (${(e as Error).message})`);
}

/**
 * The stones a player couldn't light (HOR-8123): her feet set on each, pushed out of the scenery's blocking objects and
 * its wells as a frame does (scenery.ts collide, wells.ts), and left past its reach (cainSearch.ts STONE_TOUCH, 14, and
 * her radius). Each named with how far off it she'd stand.
 */
async function underObjects(tab: Tab) {
  return tab.cdp.evaluate<string[]>(`(() => {
    const p = game.world.player;
    const far = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 2);
    const blocks = [
      ...(game.scenery.obstacles ?? []).map((o) => ({ x: o.x, y: o.y, block: o.kind.block })),
      ...(game.scenery.wells?.standing ?? []).map((w) => ({ x: w.well.x, y: w.well.y, block: w.art.block })),
    ];
    return game.search.stones.logic.spots.slice(0, 5).flatMap((s, i) => {
      const body = { x: s.x, y: s.y };
      for (const o of blocks) {
        const min = o.block + p.radius;
        const d = far(body, o);
        if (d >= min) continue;
        const nx = d ? (body.x - o.x) / d : 1;
        const ny = d ? ((body.y - o.y) * 2) / d : 0;
        body.x = o.x + nx * min;
        body.y = o.y + (ny * min) / 2;
      }
      const off = far(body, s);
      return off > 14 + p.radius ? ['stone ' + (i + 1) + ' (' + Math.round(off) + ' off it)'] : [];
    });
  })()`).catch(() => []);
}

/** --search-only (HOR-8123): step 10 alone as `cls`, from a tab with no save. */
async function smokeSearchAlone(tab: Tab, cls: string): Promise<Outcome> {
  const started = Date.now();
  const steps: Step[] = [];
  const cards = { taken: 0 };
  let failure: string | null = null;
  tab.errors = [];
  const step = stepper(tab, steps);
  try {
    await step('cain: the save', async () => {
      await leaveFor(tab, `${tab.origin}${BLANK}`).catch(() => {});
      await sleep(500);
      await tab.cdp.evaluate(`(async () => {
        localStorage.clear();
        sessionStorage.clear();
        // A database the page before still holds may answer neither way: none is waited on for more than 2 s.
        const within = (p) => Promise.race([p, new Promise((done) => setTimeout(done, 2000))]);
        for (const db of (await within(indexedDB.databases?.())) ?? []) {
          if (db.name) await within(new Promise((done) => { const r = indexedDB.deleteDatabase(db.name); r.onsuccess = r.onerror = r.onblocked = done; }));
        }
        localStorage.setItem('d2-survivors/class/v1', ${JSON.stringify(cls)});
        return 1;
      })()`);
    });
    await smokeSearch(tab, cls, cards, step);
  } catch (error) {
    failure = await failureOf(tab, cls, error);
  }
  return { cls, layout: tab.layout, failure, seconds: (Date.now() - started) / 1000, steps };
}

/** Step 10 (HOR-1634): the Search for Cain, Akara's Key to Tristram's gibbet and back, under ?inifuss. */
async function smokeSearch(tab: Tab, cls: string, cards: { taken: number }, step: (name: string, body: () => Promise<void>) => Promise<void>) {
  const carries = (base: string) => `(game.save.inventoryByClass[${JSON.stringify(cls)}] ?? []).some((i) => i.base === ${JSON.stringify(base)})`;
  await step('cain: Akara', async () => {
    await leaveFor(tab, `${tab.origin}${game}?camp&smoke&texturecheck&god&inifuss=scroll&t=205&speed=${BOSS_SPEED}`);
    await reach(tab, 'game.frontend?.open', 60_000, 'the title never came');
    await tab.cdp.evaluate('game.frontend.context.nav.heroSelect()');
    await reach(tab, `game.state === 'camp' && game.kit.id === ${JSON.stringify(cls)}`, 90_000, 'PLAY never led into the camp');
    if (!(await tab.cdp.evaluate<boolean>(carries('bks')))) throw new Error('?inifuss=scroll gave no Scroll of Inifuss');
    await clickInCamp(tab, `game.camp.view.spots().find((s) => s.id === 'akara')`);
    await reach(tab, `${carries('bkd')} && !${carries('bks')}`, 10_000, "Akara never made the Scroll the Key");
    await reach(tab, "game.state === 'camp'", 10_000, 'Akara held the camp');
  });
  await step('cain: the Cairn Stones', async () => {
    await waypointNormal(tab, cards);
    const kill = `const b = game.world.enemies.find((e) => e.name === 'Rakanishu' && !e.dead); if (b) { b.life = Math.min(b.life, 1); game.walkTarget = { x: b.x, y: b.y }; }`;
    if (!(await untilIn(tab, cards, 'game.search.stones', 90_000, kill))) throw new Stuck(`Rakanishu's stones never stood: game time ${await tab.cdp.evaluate<number>('Math.floor(game.world.time)')} s`);
    // She stands on each stone in the frame itself, just before the stones read her feet (cainSearchView.ts
    // SearchScene.update, CairnStones.touch), whether it lights still the game's own update's to say (HOR-8123). Set
    // there between frames only, the frame's own steps could put her off it first: a preset room's blocking object under
    // a stone (Act I's footprints reach 36 from their feet, and the ring is cleared only at its middle, Game.clearSpot)
    // pushed her out past the stone's reach every frame (scenery.ts collide), and the stone never lit. The monsters on
    // the ring don't move her: thirty of them crowded onto a stone, it lit the next frame.
    await tab.cdp.evaluate(`(() => {
      const search = game.search;
      const update = search.update;
      search.update = function (dt) {
        const at = window.__smokeStone;
        if (at) {
          game.world.player.x = at.x;
          game.world.player.y = at.y;
        }
        return update.call(this, dt);
      };
      window.__smokeStonesDone = () => {
        delete search.update;
        window.__smokeStone = null;
      };
    })()`);
    const under = await underObjects(tab);
    try {
      for (let i = 0; i < 5; i++) {
        const stand = `const s = game.search.stones.logic.spots[${i}]; window.__smokeStone = { x: s.x, y: s.y }; game.world.player.x = s.x; game.world.player.y = s.y; game.walkTarget = null;`;
        if (!(await untilIn(tab, cards, `game.search.stones.logic.lit[${i}]`, 10_000, stand))) throw new Error(`stone ${i + 1} never lit: ${await stoneNote(tab, i)}`);
      }
    } finally {
      await tab.cdp.evaluate('window.__smokeStonesDone?.()').catch(() => {});
    }
    // A stone no player could light (HOR-8123): a blocking object or a well under it pushes her past its reach. Said, not
    // failed.
    if (under.length) tab.note = `${under.join(', ')} under a blocking object`;
    await reach(tab, 'game.search.portal', 5_000, 'the five stones opened no portal');
    const walkIn = `const p = game.search.portal.portal; game.walkTarget = { x: p.x, y: p.y };`;
    if (!(await untilIn(tab, cards, "game.world.tristram && game.state === 'playing'", 60_000, walkIn))) throw new Stuck(`never into Tristram: state ${await stateOf(tab.cdp)}`);
    await inPlay(tab, cards);
  });
  await step('cain: the gibbet', async () => {
    const actTime = await tab.cdp.evaluate<number>('game.director.left.actTime');
    const walkUp = `const g = game.search.gibbet.logic; game.walkTarget = { x: g.x, y: g.y };`;
    if (!(await untilIn(tab, cards, 'game.search.rescue', 30_000, walkUp))) throw new Error('walking into the gibbet never dropped it open');
    if (!(await tab.cdp.evaluate<boolean>("game.questsReported.includes('N1')"))) throw new Error('the gibbet reported no Search for Cain');
    if (await tab.cdp.evaluate<boolean>(carries('bkd'))) throw new Error('the Key was never used up');
    if (!(await untilIn(tab, cards, '!game.search.rescue && game.clearing?.portal', 60_000))) throw new Stuck(`Cain never left, or no portal back: state ${await stateOf(tab.cdp)}`);
    // Act I's clock read the first frame she's back in play: a poll's read came a frame or more after (HOR-8123), and
    // on a VM's few frames a second its clock had moved past the second this allows by then.
    await tab.cdp.evaluate(`(() => {
      window.__smokeBack = null;
      const look = () => {
        if (!game.world.farm && !game.world.tristram && game.world.act === 0 && game.state === 'playing') window.__smokeBack = game.world.time - game.world.actStart;
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    })()`);
    const walkBack = `const p = game.clearing.portal; game.walkTarget = { x: p.x, y: p.y };`;
    if (!(await untilIn(tab, cards, "!game.world.farm && game.world.act === 0 && game.state === 'playing' && window.__smokeBack !== null", 60_000, walkBack))) throw new Stuck(`never back to Act I: state ${await stateOf(tab.cdp)}`);
    const back = await tab.cdp.evaluate<number>('window.__smokeBack');
    if (Math.abs(back - actTime) > 1) throw new Error(`Act I's clock moved in Tristram: ${Math.round(actTime)} s in, back at ${Math.round(back)} s`);
    await inPlay(tab, cards);
  });
}

// ---- The journey's saves ----------------------------------------------------------------------------------------------

/**
 * The journey's saves (smoke-saves.ts), built by the game's own code through Vite in Node, with any real ones from
 * --saves: in a process of its own, as the headless harness's stand-in browser takes over the process's timers and fetch.
 */
function buildSaves(): JourneySave[] {
  const real = existsSync(savesDir) ? readdirSync(savesDir).filter((f) => /\.(txt|json)$/.test(f)).map((f) => ({ name: f, text: readFileSync(join(savesDir, f), 'utf8') })) : [];
  const script = `
    const { loader } = await import(${JSON.stringify(new URL('./harness/headless/boot.ts', import.meta.url).href)});
    const l = await loader(${JSON.stringify(root)});
    const built = await l.load('/tools/smoke-saves.ts');
    const real = JSON.parse(await new Promise((done) => { let text = ''; process.stdin.on('data', (d) => (text += d)).on('end', () => done(text)); }));
    process.stdout.write(JSON.stringify([...(await built.journeySaves()), ...(await built.realSaves(real))]));
    process.exit(0);`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: root, input: JSON.stringify(real), encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['pipe', 'pipe', 'inherit'] });
  return JSON.parse(out) as JourneySave[];
}

// ---- The run ----------------------------------------------------------------------------------------------------------

const began = Date.now();
if (!flag('no-wait')) await waitForSlot();
const journeySaves = journey && !searchOnly ? buildSaves() : [];
const port = await freePort(Number(opt('port', '24800')));
const chromePort = await freePort(Number(opt('chrome-port', '24810')));
const server = await serve(port);
let browser: Browser | null = null;
const outcomes: Outcome[] = [];
console.log(`smoke: ${dist} at ${base} on :${port}, ${classes.length} classes × ${layouts.join(' + ')}, ?speed=${speed}, ${swiftshader ? 'SwiftShader' : 'GPU'}`);
try {
  browser = await launch({ port: chromePort, ...DESKTOP, gpu: !swiftshader, name: 'smoke' });
  const tabs = await openTabs(browser, chromePort, port);
  const report = (tab: Tab, outcome: Outcome) => {
    outcomes.push(outcome);
    const line = stepLine(outcome.steps);
    console.log(`  ${outcome.failure ? 'FAIL' : 'ok  '} ${outcome.cls.padEnd(11)} ${tab.layout.padEnd(7)} ${outcome.seconds.toFixed(0).padStart(3)} s  ${outcome.failure ?? line}`);
  };
  const play = async (first: Tab) => {
    let tab = first;
    // The landing first, on a tab with no save yet (HOR-730).
    if (!searchOnly) report(tab, await smokeLanding(tab, false));
    // The player journey (HOR-2395), its saves cleared after it.
    if (journey && !searchOnly && (flag('keep-going') || !outcomes.some((o) => o.failure))) report(tab, await smokeJourney(tab, journeySaves));
    const queue = (flag('journey-only') ? [] : classes).flatMap((cls) => Array.from({ length: repeat }, () => cls));
    for (const [i, cls] of queue.entries()) {
      // One failure fails the gate: the rest is skipped unless --keep-going.
      if (!flag('keep-going') && outcomes.some((o) => o.failure)) break;
      if (searchOnly) {
        if (i > 0) tab = await freshTab(tab, chromePort);
        report(tab, await smokeSearchAlone(tab, cls));
        continue;
      }
      report(tab, await smokeClass(tab, cls));
      // The first run left a save: the landing still shows for this returning player.
      if (i === 0 && (flag('keep-going') || !outcomes.some((o) => o.failure))) report(tab, await smokeLanding(tab, true));
    }
    // The last page goes, so its pagehide runs before the browser closes; not one that has played Tristram (freshTab).
    if (!searchOnly) await leaveFor(tab, 'about:blank').catch(() => {});
  };
  if (flag('serial')) for (const tab of tabs) await play(tab);
  else await Promise.all(tabs.map(play));
} finally {
  await browser?.close();
  server.close();
  // A stalled response the browser never gave up on mustn't keep the gate running.
  server.closeAllConnections();
}

const failed = outcomes.filter((o) => o.failure);
const runs = outcomes.filter((o) => !o.cls.startsWith('landing') && o.cls !== 'journey');
const total = ((Date.now() - began) / 1000).toFixed(0);
if (failed.length) {
  console.error(`\nsmoke FAILED: ${failed.length} of ${outcomes.length} checks (${runs.length} runs played of ${flag('journey-only') ? 0 : classes.length * layouts.length * repeat}), in ${total} s:`);
  for (const o of failed) console.error(`  ${o.cls} ${o.layout}: ${o.failure}`);
  process.exit(1);
}
const played = flag('journey-only')
  ? 'the landing and the journey'
  : searchOnly
    ? `${runs.length} Searches for Cain (${classes.length} classes × ${layouts.length} layouts × ${repeat})`
    : `${runs.length} runs (${classes.length} classes × ${layouts.length} layouts${repeat > 1 ? ` × ${repeat}` : ''}), the landing${journey ? ` and the journey (${journeySaves.length} saves)` : ''}`;
console.log(`\nsmoke passed: ${played} in ${total} s`);
