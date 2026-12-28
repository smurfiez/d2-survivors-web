// Mirrors an extracted d2/ folder into public/d2 (HOR-225) from a server you run, for a checkout with no Diablo II to
// extract from. It never writes anywhere but --out. Git ignores public/d2; never commit it.
//
// The website serves none of Diablo II's files, and no server of ours hosts them for the cloud (the owner, 15 Dec: "we
// should not be serving d2 files on the hosted"). So a cloud session has no game files, by design (docs/cloud.md):
// without --base-url this says so and exits 0, and a cloud setup that runs it goes on without them.
//
//   npm run fetch-d2 -- --base-url <url> [--all] [--concurrency 8] [--retries 5] [--out public/d2] [--manifests]
//                       [--limit N] [--dry-run]
//
// --base-url names the folder whose d2/ it mirrors: a local server's (http://localhost:5173/, a checkout with the
// extraction) or another one you run.
//
// What to fetch comes from the site's d2/files.json (every file and its size, written by the build: vite.config.ts
// d2Hashes). A site built before that has none, so the list is walked out of the manifests instead (--manifests forces
// it): every path any of their JSON names, each monster look's sheet index (monsters.json's keys), and each class's
// gear (gear.json's classes, gear/<class>.json's sheets). The list is asked for under a key made of the game page's folder
// hashes, never bare (a CDN kept a bare one for days, HOR-1302), and one whose folders aren't the page's is walked
// past the same way (tools/fetch-d2-list.ts).
//
// By default it fetches what the dev server and the balance harness load: everything but the PNGs' WebP twins. Those
// load only on a built site whose index.html lists them (src/game/d2url.ts), and a build of a public/d2 without them
// loads the PNGs. --all fetches the twins too (about 380 MB more).
//
// It's resumable (a file already here at the listed size is kept; each file lands under its name only once whole),
// fetches --concurrency files at a time (8; at most 16 from a remote server), retries failures with backoff, and fetches
// the JSON first, so a partial mirror already has every manifest. --limit stops after N downloads, and --dry-run
// fetches nothing: it reports what's missing and HEAD-checks a few of the missing files.
import { spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { listDrift, listQuery, TOP } from './fetch-d2-list.ts';

// Behind an HTTPS proxy (a cloud session's: outbound HTTPS goes through HTTPS_PROXY), Node's own fetch ignores it unless
// NODE_USE_ENV_PROXY is set, and then every file "fails" (HOR-233). So it runs itself again with it, on a Node that has
// it (22.21 and 24.5 on); NO_PROXY still keeps a local --base-url direct.
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
if (proxy && !process.env.NODE_USE_ENV_PROXY) {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (!(major > 24 || (major === 24 && minor >= 5) || (major === 22 && minor >= 21))) {
    console.error(`[fetch-d2] HTTPS_PROXY is set, and Node ${process.versions.node}'s fetch can't use it: run it on Node 22.21+ or 24.5+.`);
    process.exit(1);
  }
  const env = { ...process.env, NODE_USE_ENV_PROXY: '1' };
  const { status, signal } = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit', env });
  process.exit(status ?? (signal ? 1 : 0));
}

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
// `npm run fetch-d2 --all` (without the `--`) hands its flags over as npm_config_* instead.
const npmConfig = (name: string) => process.env[`npm_config_${name.replaceAll('-', '_')}`];
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  if (i >= 0 && args[i + 1] && !args[i + 1].startsWith('--')) return args[i + 1];
  const env = npmConfig(name);
  return env && env !== 'true' ? env : fallback;
};
const flag = (name: string) => args.includes(`--${name}`) || npmConfig(name) === 'true';

// `npm run fetch-d2 --base-url <url>` leaves the URL behind as a plain argument (npm takes --base-url for a switch).
const bare = args.find((arg, i) => /^https?:\/\//.test(arg) && !args[i - 1]?.startsWith('--'));
const given = opt('base-url', bare ?? '');
if (!given) {
  console.log('[fetch-d2] No game files to fetch: the website hosts none of Diablo II\'s files, on purpose, and there is no');
  console.log('[fetch-d2] mirror. This checkout goes on without public/d2 (docs/cloud.md): the tests pass, and what needs the');
  console.log('[fetch-d2] game seen or played goes to a session on the owner\'s Mac. --base-url <url> mirrors a server you run.');
  process.exit(0);
}
const base = new URL(given.replace(/\/?$/, '/'));
const d2Base = new URL('d2/', base);
const out = resolve(opt('out', join(root, 'public/d2')));
const all = flag('all');
const manifestsOnly = flag('manifests');
const dryRun = flag('dry-run');
const limit = Number(opt('limit', '0')) || Infinity;
const retries = Math.max(0, Number(opt('retries', '5')));
const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) || base.hostname.endsWith('.localhost');
// Polite to a remote server: a modest number of downloads at once.
const concurrency = Math.min(local ? 64 : 16, Math.max(1, Number(opt('concurrency', '8'))));

const USER_AGENT = 'd2-survivors fetch-d2 (HOR-225)';
const PART = '.fetch-d2.part';
/** A string in a manifest that names a file under d2/. */
const FILE = /^[^\0\\:?#]+\.(png|webp|bin|m4a|wav|json)$/;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** An error's message, with what lies under fetch's bare "fetch failed" (a refused connection, a bad certificate). */
const reason = (e: unknown) => {
  const { message, cause } = e as Error & { cause?: { code?: string; message?: string } };
  return cause ? `${message} (${cause.code ?? cause.message})` : message;
};
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;

/** A relative path that stays inside d2/: no empty, '.' or '..' segment, nothing absolute. */
function safe(path: string) {
  if (typeof path !== 'string' || !FILE.test(path) || path.startsWith('/')) return false;
  if (path.split('/').some((s) => !s || s === '.' || s === '..')) return false;
  return resolve(out, path).startsWith(out + sep);
}
/**
 * The site's d2/ folder hashes (its game page's, play/index.html, vite.config.ts d2Hashes), which every URL the game asks for carries
 * (d2url.ts): asked for under them too, a file comes from the server, or a CDN in front of it, as the immutable copy
 * players get (HOR-706), not as a bare URL that's revalidated every time and that a CDN can't keep. Empty for a site
 * without them.
 */
let hashes: Record<string, string> = {};
/**
 * The game's page, which carries them: play/ since the landing took the root (HOR-730), the root on a site from before.
 */
let gamePage: Promise<string> | null = null;
function sitePage(): Promise<string> {
  const read = async (url: URL) => {
    const response = await request(url);
    const html = await response.text();
    return response.ok && html.includes('id="d2-files"') ? html : '';
  };
  gamePage ??= read(new URL('play/', base))
    .catch(() => '')
    .then((html) => html || read(base).catch(() => ''));
  return gamePage;
}
async function siteHashes(): Promise<Record<string, string>> {
  try {
    const page = await sitePage();
    const json = /<script type="application\/json" id="d2-files">([^<]*)<\/script>/.exec(page)?.[1];
    const parsed = json ? (JSON.parse(json) as { hashes?: Record<string, string> }) : null;
    return parsed?.hashes && typeof parsed.hashes === 'object' ? parsed.hashes : {};
  } catch {
    return {};
  }
}
const urlOf = (path: string) => {
  const url = new URL(path.split('/').map(encodeURIComponent).join('/'), d2Base);
  const hash = hashes[path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''];
  if (typeof hash === 'string' && /^[0-9a-f]+$/.test(hash)) url.searchParams.set('h', hash);
  return url;
};
const here = (path: string) => join(out, path);

/** What a file at `path` already here weighs, or -1. */
function sizeHere(path: string) {
  try {
    return statSync(here(path)).size;
  } catch {
    return -1;
  }
}

/** Drops the partial files an interrupted run left. */
function dropParts(dir: string) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) dropParts(file);
    else if (entry.name.endsWith(PART)) rmSync(file, { force: true });
  }
}

class Permanent extends Error {}

/** A GET or HEAD with retries: on network errors, timeouts, 429 and 5xx, after 1, 2, 4, 8… s (or Retry-After). */
async function request(url: URL, method: 'GET' | 'HEAD' = 'GET'): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    let wait = 1000 * 2 ** attempt * (0.75 + Math.random() / 2);
    try {
      const response = await fetch(url, {
        method,
        headers: { 'user-agent': USER_AGENT, ...(method === 'HEAD' && { 'accept-encoding': 'identity' }) },
        signal: AbortSignal.timeout(5 * 60_000),
      });
      if (response.ok) return response;
      await response.body?.cancel();
      if (response.status !== 429 && response.status < 500) throw new Permanent(`HTTP ${response.status}`);
      const after = Number(response.headers.get('retry-after'));
      if (after > 0) wait = Math.min(after, 60) * 1000;
      if (attempt >= retries) throw new Error(`HTTP ${response.status}`);
    } catch (e) {
      if (e instanceof Permanent || attempt >= retries) throw e;
    }
    await sleep(wait);
  }
}

const stats = { fetched: 0, bytes: 0, kept: 0, failed: [] as string[], skipped: 0, attempted: 0 };
const started = Date.now();

/** Downloads `path` into --out under a temporary name, renamed once whole (at `size` bytes when that's known). */
async function download(path: string, size: number | null) {
  const response = await request(urlOf(path));
  const file = here(path);
  const part = file + PART;
  mkdirSync(dirname(file), { recursive: true });
  try {
    await pipeline(Readable.fromWeb(response.body as any), createWriteStream(part));
    const got = statSync(part).size;
    // Content-Length is the encoded size when the server compresses (Caddy does JSON), so it only counts without.
    const length = response.headers.get('content-encoding') ? null : Number(response.headers.get('content-length') ?? NaN);
    const want = size ?? (Number.isFinite(length) ? length : null);
    if (want !== null && got !== want) throw new Error(`got ${got} bytes, expected ${want}`);
    renameSync(part, file);
    stats.fetched++;
    stats.bytes += got;
  } catch (e) {
    rmSync(part, { force: true });
    throw e;
  }
}

/** Fetches what isn't here yet, `concurrency` at a time; calls `then` with each path that's here once done. */
async function fetchAll(entries: [string, number | null][], then?: (path: string) => void) {
  const queue = [...entries];
  const worker = async () => {
    while (queue.length) {
      const [path, size] = queue.shift()!;
      const have = sizeHere(path);
      if (have >= 0 && (size === null || have === size)) {
        stats.kept++;
        then?.(path);
        continue;
      }
      if (dryRun || stats.attempted >= limit) {
        stats.skipped++;
        missing.push(path);
        continue;
      }
      stats.attempted++;
      try {
        await download(path, size);
        then?.(path);
      } catch (e) {
        stats.failed.push(`${path}: ${reason(e)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
}

/** The files the dry run (or --limit) left out, for the HEAD checks. */
const missing: string[] = [];

/** Set when the site's file list disagreed with its game page, so the manifests were walked instead. */
let stale = false;
/** The site's file list, or null when it has none (a build from before HOR-225) or it's stale. */
async function fileList(): Promise<[string, number][] | null> {
  if (manifestsOnly) return null;
  try {
    // Under the build's key, never bare: a CDN may keep a bare d2/ URL for a month (fetch-d2-list.ts, HOR-1302).
    const url = new URL('files.json', d2Base);
    url.searchParams.set(...listQuery(hashes));
    const response = await request(url);
    const data = (await response.json()) as { files?: unknown };
    if (!Array.isArray(data.files)) return null;
    const list = data.files.filter((e): e is [string, number] => Array.isArray(e) && safe(e[0]) && Number.isInteger(e[1]) && e[1] >= 0);
    const dropped = data.files.length - list.length;
    if (dropped) console.error(`[fetch-d2] ignoring ${dropped} entries of files.json that aren't plain paths under d2/`);
    // A list whose folders aren't the game page's is from another build: its sizes would fail and its new folders go
    // unfetched. The manifests the page's build serves are walked instead.
    const { missing, extra } = listDrift(list, hashes);
    if (missing.length || extra.length) {
      const names = (folders: string[]) => folders.map((f) => f || '(top)').join(', ');
      console.error(`[fetch-d2] files.json is stale against the game page (${[missing.length && `lacks ${names(missing)}`, extra.length && `lists ${names(extra)}, which the page doesn't`].filter(Boolean).join('; ')}): walking the manifests instead`);
      stale = true;
      return null;
    }
    return list;
  } catch (e) {
    if (!(e instanceof Permanent)) console.error(`[fetch-d2] files.json: ${reason(e)}`);
    return null;
  }
}

/** Every file path a manifest names, by the rules the game reads them with (see the top of this file). */
function referenced(path: string, data: unknown): string[] {
  const found: string[] = [];
  const visit = (value: unknown) => {
    if (typeof value === 'string') {
      if (safe(value)) found.push(value);
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  };
  visit(data);
  const record = (data ?? {}) as Record<string, any>;
  // src/game/monsterBank.ts fetchSheets: each look's frame index.
  if (path === 'monsters.json') found.push(...Object.keys(record).map((look) => `sprites/monsters/${look}.json`));
  // src/game/classes/gear.ts: each class's gear manifest, and its layers' sheets.
  if (path === 'gear.json' && Array.isArray(record.classes)) found.push(...record.classes.map((c: string) => `gear/${c}.json`));
  const gear = /^gear\/([^/]+)\.json$/.exec(path)?.[1];
  if (gear && record.sheets && typeof record.sheets === 'object') found.push(...Object.values(record.sheets).map((f) => `sprites/gear/${gear}/${f}.bin`));
  return found.filter(safe);
}

/** The folders whose PNGs the site serves WebP twins of, from its game page (vite.config.ts), for --all. */
async function webpFolders(): Promise<Set<string>> {
  try {
    const html = await sitePage();
    const json = /<script[^>]*id="d2-files"[^>]*>([^<]*)<\/script>/.exec(html)?.[1];
    return new Set(json ? (JSON.parse(json).webp as string[]) : []);
  } catch {
    return new Set();
  }
}

/** The list walked out of the manifests: their JSON fetched first, as found, the rest returned. */
async function walkManifests(): Promise<[string, number | null][]> {
  const seen = new Set<string>();
  const assets = new Set<string>();
  let layer = TOP;
  while (layer.length) {
    const next: string[] = [];
    const walk = (path: string) => {
      try {
        for (const ref of referenced(path, JSON.parse(readFileSync(here(path), 'utf8')))) {
          if (seen.has(ref)) continue;
          seen.add(ref);
          if (ref.endsWith('.json')) next.push(ref);
          else assets.add(ref);
        }
      } catch (e) {
        stats.failed.push(`${path}: ${reason(e)}`);
      }
    };
    for (const path of layer) seen.add(path);
    await fetchAll(
      layer.map((path) => [path, null]),
      walk,
    );
    layer = next;
  }
  if (all) {
    const folders = await webpFolders();
    if (!folders.size) console.error('[fetch-d2] --all: the site lists no WebP folders, so only PNGs');
    for (const path of [...assets]) {
      const folder = path.slice(0, Math.max(0, path.lastIndexOf('/')));
      if (path.endsWith('.png') && folders.has(folder)) assets.add(`${path.slice(0, -4)}.webp`);
    }
  }
  return [...assets].map((path) => [path, null]);
}

/** JSON first (the manifests at the top before the rest), then the art and sounds, sprites last. */
function order(path: string) {
  if (path.endsWith('.json')) return path.includes('/') ? 1 : 0;
  return path.startsWith('sprites/') ? 3 : 2;
}

// Progress: one line kept up to date on a terminal, a line every 10 s in a log.
const tty = process.stderr.isTTY;
let total: { files: number; bytes: number | null } = { files: 0, bytes: null };
function progress(final = false) {
  const seconds = (Date.now() - started) / 1000;
  const done = stats.fetched + stats.kept + stats.failed.length + stats.skipped;
  const line = `[fetch-d2] ${done}/${total.files || '?'} files, ${mb(stats.bytes)}${total.bytes !== null ? ` of ${mb(total.bytes)} to fetch` : ' fetched'}, ${mb(stats.bytes / Math.max(1, seconds))}/s${stats.failed.length ? `, ${stats.failed.length} failed` : ''}`;
  if (tty) process.stderr.write(`\r${line}\x1b[K${final ? '\n' : ''}`);
  else if (!final) console.error(line);
}
const ticker = setInterval(progress, tty ? 250 : 10_000);

console.error(`[fetch-d2] ${d2Base.href} -> ${out}${dryRun ? ' (dry run)' : ''}${all ? ' (PNGs and WebP twins)' : ' (PNGs, no WebP twins)'}, ${concurrency} at a time`);
mkdirSync(out, { recursive: true });
dropParts(out);

hashes = await siteHashes();
const list = await fileList();
let manifests = 'the site\'s d2/files.json';
if (list) {
  const wanted = list.filter(([path]) => all || !path.endsWith('.webp')).sort((a, b) => order(a[0]) - order(b[0]) || (a[0] < b[0] ? -1 : 1));
  total = { files: wanted.length, bytes: wanted.reduce((sum, [path, size]) => sum + (sizeHere(path) === size ? 0 : size), 0) };
  await fetchAll(wanted);
} else {
  manifests = manifestsOnly ? 'the manifests (--manifests)' : stale ? 'the manifests (d2/files.json was stale)' : 'the manifests (the site has no d2/files.json)';
  console.error(`[fetch-d2] walking ${manifests}`);
  const assets = await walkManifests();
  assets.sort((a, b) => order(a[0]) - order(b[0]) || (a[0] < b[0] ? -1 : 1));
  total.files = stats.fetched + stats.kept + stats.failed.length + stats.skipped + assets.length;
  await fetchAll(assets);
}
clearInterval(ticker);
progress(true);

if (dryRun && missing.length) {
  // A few HEAD requests, to see the missing files are there to fetch.
  const sample = missing.filter((_, i) => i % Math.ceil(missing.length / 5) === 0).slice(0, 5);
  for (const path of sample) {
    try {
      const response = await request(urlOf(path), 'HEAD');
      console.error(`[fetch-d2] HEAD ${path}: ${response.status}, ${response.headers.get('content-length') ?? '?'} bytes`);
    } catch (e) {
      console.error(`[fetch-d2] HEAD ${path}: ${reason(e)}`);
    }
  }
}

const seconds = (Date.now() - started) / 1000;
console.error(
  `[fetch-d2] ${dryRun ? 'dry run: ' : ''}listed by ${manifests}: ${stats.fetched} fetched (${mb(stats.bytes)}), ${stats.kept} already here, ${stats.skipped ? `${stats.skipped} left to fetch${dryRun ? '' : ' (--limit)'}, ` : ''}${stats.failed.length} failed, in ${seconds.toFixed(1)} s`,
);
for (const failure of stats.failed.slice(0, 20)) console.error(`[fetch-d2]   failed: ${failure}`);
if (stats.failed.length > 20) console.error(`[fetch-d2]   … and ${stats.failed.length - 20} more`);
// Files that came whole but at another size than the list's: the list is older than the files (HOR-1302, HOR-1304).
const sized = stats.failed.filter((f) => f.includes(' bytes, expected ')).length;
if (sized && list) console.error(`[fetch-d2] ${sized} files differ in size from d2/files.json, which looks older than the files: run again with --manifests`);
process.exit(stats.failed.length ? 1 : 0);
