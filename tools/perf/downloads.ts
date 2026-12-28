/**
 * What a website player downloads (HOR-706): one player's session from an empty cache, in one muted headless Chrome,
 * the bytes counted phase by phase from the DevTools protocol's Network events (each response's encodedDataLength:
 * headers and body as they came over the wire) and checked against the server's own log.
 *
 *   node tools/perf/downloads.ts [--dist dir] [--json out.json] [--pace 6] [--seed 1] [--minutes 45] [--port 21600]
 *     [--no-wait]
 *   --dist    a production build (npx vite build) to measure. By default it builds one (without copying public/,
 *             whose d2/ is served in place, as serve.ts does): the very bundle players get, its index.html naming the
 *             d2/ hashes and WebP folders the build reads from public/d2
 *   --json    every request with its phase, bytes and kind, for a closer look
 *   --pace    after the first minute, the world's clock at most this many times real time (the harness's stepping,
 *             held back by playing stretches on the game's own ticker), so an act's art has a player's time to come
 *
 * The site is served as Caddy serves it (serve.ts: HTTP/2, the Caddyfile's Cache-Control lines, its 304s, zstd for
 * what `encode` compresses), so a URL without `?h=` revalidates as it does live. The session, on ?smoke&god (the build's
 * `window.game` hook, nothing else changed):
 *
 *   title      the page up to its title (d2s:title), and what loads behind it
 *   menu       Enter: the main menu
 *   campfire   SINGLE PLAYER: the campfire, its heroes and their lines
 *   act1 0-1   the first hero lit, picked and started (→, Space, Enter): the run's loading screen and its first minute, played
 *              in real time by the balance harness's driver (tools/harness/driver.ts: kiting, the first card each time)
 *   act1 rest  the rest of Act I stepped as the harness steps it (real time passes while an act's art loads and between
 *              acts), at most --pace times real time, through its boss and portal
 *   act2..5    each act from its arrival to the next one's, Act V to Baal's screen
 *
 * Each phase's bytes are split by what they are (sprites/monsters, music, sounds, ...), with the requests and the
 * ones that came back 304, and the d2/ URLs asked for without their folder's ?h= (which Caddy's `immutable` misses).
 * One Chrome; it waits while the machine's other headless Chromes number more than 6 (pgrep), unless --no-wait.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { driver, leavingAct } from '../harness/driver.ts';
import { decide } from '../harness/picker.ts';
import { launch, sleep } from '../video/browser.ts';
import { serveSite } from './serve.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const given = opt('dist', '');
const port = Number(opt('port', '21600'));
const minutes = Number(opt('minutes', '45'));
const pace = Number(opt('pace', '6'));
const seed = Number(opt('seed', '1'));
const json = opt('json', '');

/** The production build, without public/d2 (served in place) but with public's own files (changelog.json, icons). */
async function buildSite() {
  const out = mkdtempSync(join(tmpdir(), 'd2s-downloads-'));
  await build({ root: ROOT, logLevel: 'warn', build: { outDir: out, emptyOutDir: true, copyPublicDir: false } });
  for (const name of readdirSync(join(ROOT, 'public'))) if (statSync(join(ROOT, 'public', name)).isFile()) cpSync(join(ROOT, 'public', name), join(out, name));
  return out;
}
const dist = given ? resolve(given) : await buildSite();
if (!existsSync(join(dist, 'index.html'))) throw new Error(`${dist} has no index.html: build first (npx vite build)`);

/** Headless Chromes running now (their processes: each Chrome is several). */
function headless() {
  try {
    return execFileSync('pgrep', ['-f', 'chrome.*headless'], { encoding: 'utf8' }).split('\n').filter(Boolean).length;
  } catch {
    return 0;
  }
}
if (!flag('no-wait')) for (let n = headless(); n > 6; n = headless()) {
  console.log(`${n} headless Chrome processes running: waiting 30 s`);
  await sleep(30_000);
}

/** What a request is, for the table: d2/'s folder (two deep under sprites and sounds), the bundle, or the page. */
export function kindOf(path: string) {
  const p = path.split('?')[0];
  if (!p.startsWith('/d2/')) return p.startsWith('/assets/') ? 'bundle' : 'page';
  const parts = p.slice(4).split('/');
  if (parts.length === 1) return 'manifests';
  if (parts[0] === 'sprites' || parts[0] === 'sounds') return `${parts[0]}/${parts[1]}`;
  return parts[0];
}

interface Request {
  id: string;
  url: string;
  path: string;
  phase: string;
  status: number;
  bytes: number;
  cached: boolean;
  failed?: string;
  done: boolean;
  /** An <audio> element's: it streams as it plays, so it may never be done. */
  media: boolean;
}

const site = await serveSite({ dist, d2: join(ROOT, 'public', 'd2'), port: port + 1, caddyfile: join(ROOT, 'deploy', 'Caddyfile.d2survivors') });
const size = { width: 1280, height: 800, scale: 1 };
const browser = await launch({ port, ...size, gpu: process.platform === 'darwin', args: site.chromeArgs, name: 'downloads' });
const { cdp } = browser;
const requests = new Map<string, Request>();
let phase = 'title';
cdp.on('Network.requestWillBeSent', (e) => {
  if (!e.request.url.startsWith(site.url)) return;
  const url = new URL(e.request.url);
  // A redirect reuses the id: the request starts over.
  requests.set(e.requestId, { id: e.requestId, url: e.request.url, path: url.pathname + url.search, phase, status: 0, bytes: 0, cached: false, done: false, media: e.type === 'Media' });
});
cdp.on('Network.responseReceived', (e) => {
  const r = requests.get(e.requestId);
  if (!r) return;
  r.status = e.response.status;
  r.cached = !!(e.response.fromDiskCache || e.response.fromMemoryCache || e.response.fromServiceWorker);
});
cdp.on('Network.requestServedFromCache', (e) => {
  const r = requests.get(e.requestId);
  if (r) r.cached = true;
});
// What a request has received so far: a streamed track's whole count when it never finishes.
cdp.on('Network.dataReceived', (e) => {
  const r = requests.get(e.requestId);
  if (r && !r.done && !r.cached) r.bytes += e.encodedDataLength;
});
cdp.on('Network.loadingFinished', (e) => {
  const r = requests.get(e.requestId);
  if (!r) return;
  r.bytes = r.cached ? 0 : Math.max(r.bytes, e.encodedDataLength);
  r.done = true;
});
cdp.on('Network.loadingFailed', (e) => {
  const r = requests.get(e.requestId);
  if (!r) return;
  r.failed = e.errorText;
  r.done = true;
});
await cdp.send('Network.enable', { maxTotalBufferSize: 0, maxResourceBufferSize: 0 });
await cdp.send('Network.clearBrowserCache');
// The game pauses a hidden page; the harness's tab counts as seen and focused.
await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });

/** An evaluation in the page, given up after 15 s (one sent as the page reloads may never be answered). */
const evaluate = <T = any>(expression: string) =>
  Promise.race([cdp.evaluate<T>(expression), new Promise<never>((_, fail) => setTimeout(() => fail(new Error(`no answer in 15 s: ${expression.slice(0, 80)}`)), 15_000))]);
// A reload (a lost display reloads the page, display.ts) would start the session over: said, so it's seen.
let loads = 0;
cdp.on('Page.frameNavigated', (e) => {
  if (e.frame.parentId || e.frame.url === 'about:blank') return;
  if (++loads > 1) console.log(`  (the page loaded again: ${e.frame.url}, in ${phase})`);
});
async function until<T = any>(expression: string, timeout = 120_000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const value = await evaluate<T>(expression).catch(() => null);
    if (value) return value;
    if (Date.now() - start > timeout) throw new Error(`timed out waiting for ${expression}`);
    await sleep(100);
  }
}
/** Waits till nothing has been asked for or is still coming (music streaming as it plays aside) for `quiet` ms. */
async function idle(quiet = 2500, timeout = 120_000) {
  const start = Date.now();
  let seen = -1;
  let since = Date.now();
  for (;;) {
    const busy = requests.size !== seen || [...requests.values()].some((r) => !r.done && !r.media);
    if (busy) {
      seen = requests.size;
      since = Date.now();
    }
    if (Date.now() - since >= quiet || Date.now() - start > timeout) return;
    await sleep(100);
  }
}
const CODES = { Enter: 13, Space: 32, ArrowRight: 39 };
async function key(name: keyof typeof CODES) {
  const k = { key: name === 'Space' ? ' ' : name, code: name, windowsVirtualKeyCode: CODES[name], nativeVirtualKeyCode: CODES[name] };
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
  await sleep(60);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
}
const mark = (name: string, timeout?: number) => until<number>(`performance.getEntriesByName(${JSON.stringify(name)})[0]?.startTime ?? null`, timeout);

/** Seeds the page's Math.random (mulberry32), as report.ts does. */
function seededRandom(value: number) {
  let state = value >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const order: string[] = ['title'];
const started = Date.now();
const enter = (name: string) => {
  phase = name;
  order.push(name);
  console.log(`  ${name} (${((Date.now() - started) / 1000).toFixed(0)} s)`);
};

let hero = '';
let bank: { worn: string[]; looks: number; unused: number; unusedAhead: number; unusedLooks: string[]; peak: number } | null = null;
try {
  console.log(`downloads: ${dist} on ${site.url}`);
  console.log('  title');
  // A seeded Math.random, so two builds' sessions meet much the same monsters (their art arriving sooner or later
  // still shifts what comes when).
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${seededRandom.toString()})(${seed})` });
  await cdp.send('Page.navigate', { url: `${site.game}?smoke&god` });
  await mark('d2s:title', 60_000);
  await idle();
  enter('menu');
  await key('Enter');
  await mark('d2s:menu', 30_000);
  await idle();
  enter('campfire');
  await evaluate('game.frontend.context.nav.heroSelect()');
  await mark('d2s:campfire', 30_000);
  await sleep(1500);
  await idle();
  enter('act1 0-1 min');
  // The first hero lit (→), picked (Space: she steps into the firelight), and START (Enter).
  await key('ArrowRight');
  await sleep(300);
  await key('Space');
  await sleep(2500);
  await key('Enter');
  await until("['playing', 'levelUp'].includes(game.state) && !!game.world", 120_000);
  hero = await evaluate<string>('game.kit.id');
  // Every look a monster wore (the MonsterBank's tally, HOR-201), to tell its bytes from those fetched for nothing.
  await evaluate('(() => { const s = game.bank.stats; const wear = s.wear.bind(s); window.__worn = new Set(); s.wear = (look) => { window.__worn.add(look); wear(look); }; })()');
  await evaluate(`(${driver.toString()})(${JSON.stringify({ maxMinutes: minutes, keep: ['barbarian', 'paladin'].includes(hero) ? 25 : 140, plan: null, realTime: true })}, ${decide.toString()}, ${leavingAct.toString()})`);
  const at = () => evaluate<{ act: number; actTime: number; time: number; state: string; done: boolean; pastBaal: number }>(
    '({ act: game.world.act, actTime: game.world.time - game.world.actStart, time: game.world.time, state: game.state, done: window.__harness.done, pastBaal: game.world.pastBaal ?? 0 })',
  );
  for (;;) {
    const now = await at();
    if (now.time >= 60 || now.done) break;
    if (Date.now() - started > 10 * 60_000) throw new Error('the first minute took more than 10 real minutes');
    await sleep(250);
  }
  enter('act1 rest');
  let act = 0;
  const paced = { wall: Date.now(), world: (await at()).time, stepping: false };
  for (;;) {
    const now = await at();
    // Stepped while the world is behind --pace times the real time gone by, on the game's own ticker while ahead.
    const stepping = now.time - paced.world < ((Date.now() - paced.wall) / 1000) * pace;
    if (stepping !== paced.stepping) {
      paced.stepping = stepping;
      await evaluate(`window.__harness.realTime = ${!stepping}`);
    }
    if (now.done || now.state === 'dead' || now.pastBaal) break;
    if (now.act !== act) {
      act = now.act;
      enter(`act${act + 1}`);
    }
    if (Date.now() - started > 40 * 60_000) throw new Error(`no end of the run in 40 real minutes (act ${now.act + 1}, ${Math.floor(now.actTime)} s in)`);
    await sleep(250);
  }
  await idle(4000);
  bank = await evaluate('(() => { const s = game.bank.stats; return { worn: [...window.__worn], looks: s.looks, unused: s.unused, unusedAhead: s.unusedAhead, unusedLooks: s.unusedLooks, peak: s.peak }; })()');
  const error = await evaluate<string | null>('window.__harness.error');
  if (error) console.error(`the driver: ${error}`);
} finally {
  await cdp.send('Page.navigate', { url: 'about:blank' }).catch(() => {});
  await browser.close();
  await site.close();
  if (!given) rmSync(dist, { recursive: true, force: true });
}

// ---- The table --------------------------------------------------------------------------------------------------------

const all = [...requests.values()];
const mb = (n: number) => (n / 1e6).toFixed(2);
const bare = (r: Request) => r.path.startsWith('/d2/') && !new URL(r.url).searchParams.has('h');
const rows = order.map((name) => {
  const list = all.filter((r) => r.phase === name);
  const kinds: Record<string, number> = {};
  for (const r of list) kinds[kindOf(r.path)] = (kinds[kindOf(r.path)] ?? 0) + r.bytes;
  return {
    phase: name,
    bytes: list.reduce((n, r) => n + r.bytes, 0),
    requests: list.length,
    network: list.filter((r) => !r.cached).length,
    notModified: list.filter((r) => r.status === 304).length,
    bare: list.filter(bare).length,
    failed: list.filter((r) => r.failed && r.failed !== 'net::ERR_ABORTED').length,
    kinds,
  };
});
const total = rows.reduce((n, r) => n + r.bytes, 0);
const served = site.log.reduce((n, r) => n + r.bytes, 0);
console.log(`\n${hero}: ${mb(total)} MB over the wire (the server sent ${mb(served)} MB of bodies), ${all.length} requests, ${((Date.now() - started) / 60_000).toFixed(1)} real minutes\n`);
console.log('| Phase | MB | requests | over the network | 304 | without ?h= |');
console.log('|---|---:|---:|---:|---:|---:|');
for (const r of rows) console.log(`| ${r.phase} | ${mb(r.bytes)} | ${r.requests} | ${r.network} | ${r.notModified} | ${r.bare} |`);
console.log(`| **session** | **${mb(total)}** | ${all.length} | ${all.filter((r) => !r.cached).length} | ${all.filter((r) => r.status === 304).length} | ${all.filter(bare).length} |`);
const kinds = [...new Set(rows.flatMap((r) => Object.keys(r.kinds)))].sort((a, b) => rows.reduce((n, r) => n + (r.kinds[b] ?? 0), 0) - rows.reduce((n, r) => n + (r.kinds[a] ?? 0), 0));
console.log(`\n| Kind | ${order.join(' | ')} | session |`);
console.log(`|---|${order.map(() => '---:').join('|')}|---:|`);
for (const kind of kinds) console.log(`| ${kind} | ${rows.map((r) => mb(r.kinds[kind] ?? 0)).join(' | ')} | ${mb(rows.reduce((n, r) => n + (r.kinds[kind] ?? 0), 0))} |`);
const bareKinds: Record<string, number> = {};
for (const r of all.filter(bare)) bareKinds[kindOf(r.path)] = (bareKinds[kindOf(r.path)] ?? 0) + 1;
if (Object.keys(bareKinds).length) console.log(`\nwithout ?h=: ${Object.entries(bareKinds).map(([k, n]) => `${k} ${n}`).join(', ')}`);
const failed = all.filter((r) => r.failed && r.failed !== 'net::ERR_ABORTED');
if (failed.length) console.log(`failed: ${failed.slice(0, 10).map((r) => `${r.path} (${r.failed})`).join(', ')}`);
if (bank) {
  // A look's own pages and manifest are named for it (sprites/monsters/<look>-<mode>.webp, <look>.json); a page shared
  // with another look (HOR-366) is named for the first, so this counts it to that one.
  const worn = new Set(bank.worn);
  const lookOf = (path: string) => /\/d2\/sprites\/monsters\/(.+?)(-(NU|WL|RN|A1|A2|S1|S2|S3|S4|SC|GH|DT)(-\d+)?)?\.(webp|png|json)$/.exec(path.split('?')[0])?.[1] ?? null;
  let wornBytes = 0;
  let unworn = 0;
  const unwornLooks = new Map<string, number>();
  for (const r of all) {
    const look = lookOf(r.path);
    if (!look || !r.bytes) continue;
    if (worn.has(look)) wornBytes += r.bytes;
    else {
      unworn += r.bytes;
      unwornLooks.set(look, (unwornLooks.get(look) ?? 0) + r.bytes);
    }
  }
  const top = [...unwornLooks].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([look, n]) => `${look} ${mb(n)}`);
  console.log(`\nmonsters: ${mb(wornBytes)} MB for the ${worn.size} looks worn, ${mb(unworn)} MB for ${unwornLooks.size} looks no monster wore (${top.join(', ')})`);
  console.log(`the bank: ${bank.looks} stays, ${bank.unused} ended unworn (${bank.unusedAhead} only ever asked for ahead), peak ${mb(bank.peak)} MB decoded`);
}
if (json) writeFileSync(json, JSON.stringify({ hero, total, served, rows, bank, requests: all }, null, 1));
