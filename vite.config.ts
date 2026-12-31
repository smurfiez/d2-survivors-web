/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { siteChrome } from './src/landing/chrome.ts';
import { wiki } from './src/wiki/build.ts';
import { ONLINE_OPEN } from './src/game/online/opening.ts';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { recolorTable, type RecolorTable } from './tools/recolor.ts';
import { buildLabel, pageDefines } from './tools/page-stamps.ts';
import { provenance } from './tools/provenance/notice.ts';
import { CODE_BANNER } from './tools/code-notice.ts';

// Forward slashes on Windows too: Vite's module ids use them (the dev check below), and fs takes them.
const ROOT = fileURLToPath(new URL('.', import.meta.url)).replaceAll('\\', '/');

/**
 * Each public/d2 folder's content hash (its files' names and bytes), by its path under public/d2 ('' for the
 * manifests at the top): 10 hex digits, so a folder whose files all stay the same through a re-extraction keeps its.
 * And the folders whose PNGs all have a WebP twin written after them (tools/webp.ts). And every file with its size,
 * for d2/files.json (HOR-225).
 */
function d2Files(root: string) {
  const hashes: Record<string, string> = {};
  const webp: string[] = [];
  const list: [string, number][] = [];
  const walk = (dir: string, path: string) => {
    const hash = createHash('sha256');
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
    const names = new Set(entries.map((entry) => entry.name));
    let files = 0;
    let pngs = 0;
    let twins = 0;
    for (const entry of entries) {
      const file = `${dir}/${entry.name}`;
      // fonts/: Exocet from a D2R install (tools/extract-ui.ts), the player's own, never served (writeBundle drops it).
      if (!path && entry.name === 'fonts') continue;
      // public/d2 entries can be symlinks into the player's own extraction; Dirent.isDirectory() is false for symlinks.
      if (entry.isSymbolicLink() && !existsSync(file)) continue;
      if (entry.isDirectory() || (entry.isSymbolicLink() && statSync(file).isDirectory())) walk(file, path ? `${path}/${entry.name}` : entry.name);
      else if (entry.name !== '.DS_Store') {
        const bytes = readFileSync(file);
        hash.update(`${entry.name}\0${bytes.length}\0`).update(bytes);
        list.push([path ? `${path}/${entry.name}` : entry.name, bytes.length]);
        files++;
        if (!entry.name.endsWith('.png')) continue;
        pngs++;
        const twin = `${entry.name.slice(0, -4)}.webp`;
        if (names.has(twin) && statSync(`${dir}/${twin}`).mtimeMs >= statSync(file).mtimeMs) twins++;
      }
    }
    if (files) hashes[path] = hash.digest('hex').slice(0, 10);
    if (pngs && twins === pngs) webp.push(path);
    else if (twins) console.warn(`public/d2/${path}: ${pngs - twins} of ${pngs} PNGs have no up-to-date WebP twin (node tools/webp.ts), so it loads as PNG`);
  };
  walk(root, '');
  return { hashes, webp, list };
}

/**
 * The website's build puts every public/d2 folder's hash, and the folders with WebP twins, into index.html (HOR-196):
 * d2url.ts adds the hash to each d2/ URL, and the server lets browsers keep a file under its hash for good
 * (deploy/Caddyfile.d2survivors). index.html itself is always revalidated, so a deploy with re-extracted files hands
 * out new URLs for just the folders that changed. D2_HASHES=off leaves them out: the desktop app (desktop/build.ts)
 * serves the player's own extraction, not this one.
 *
 * It also writes d2/files.json beside them: every file under d2/ with its size in bytes, `{ files: [[path, size], …] }`
 * in path order, which tools/fetch-d2.ts mirrors into a checkout without Diablo II (a cloud session's, HOR-225). It
 * names only files the site serves anyway, and isn't one of public/d2's own, so it's in no folder's hash.
 */
function d2Hashes(): Plugin {
  let files: ReturnType<typeof d2Files> | null = null;
  let recolors: RecolorTable = {};
  return {
    name: 'd2-hashes',
    apply: 'build',
    async buildStart() {
      const d2 = `${ROOT}public/d2`;
      files = process.env.D2_HASHES === 'off' || !existsSync(d2) ? null : d2Files(d2);
      recolors = files?.hashes['sprites/monsters'] ? await recolorsFor(d2, files.hashes['sprites/monsters']) : {};
      if (files && Object.keys(recolors).length) files.hashes.recolors = createHash('sha256').update(JSON.stringify(recolors)).digest('hex').slice(0, 10);
    },
    transformIndexHtml(_html, { path }) {
      // The game's page (play/, HOR-730) and the leaderboards, whose opened run wears D2's panels, its pictures and
      // skill icons (HOR-2716); the landing at the root loads no d2/ file.
      if (!files) return;
      // The wiki's pages (HOR-3881) load ui.json for their skill icons, and its ui/ sheets: those folders' hashes alone.
      if (path.includes('/wiki/')) {
        const children = JSON.stringify({ hashes: { '': files.hashes[''], ui: files.hashes.ui }, webp: files.webp.filter((folder) => folder === 'ui') });
        return [{ tag: 'script', attrs: { type: 'application/json', id: 'd2-files' }, children, injectTo: 'head' }];
      }
      if (!(path.includes('/play/') || path.includes('/leaderboards/'))) return;
      const { hashes, webp } = files;
      const looks = Object.keys(recolors).sort();
      return [{ tag: 'script', attrs: { type: 'application/json', id: 'd2-files' }, children: JSON.stringify({ hashes, webp, ...(looks.length && { recolors: looks }) }), injectTo: 'head' }];
    },
    generateBundle() {
      if (!files) return;
      const bytes = files.list.reduce((sum, [, size]) => sum + size, 0);
      const source = JSON.stringify({ count: files.list.length, bytes, files: files.list });
      this.emitFile({ type: 'asset', fileName: 'd2/files.json', source });
      for (const [look, pages] of Object.entries(recolors)) this.emitFile({ type: 'asset', fileName: `d2/recolors/${look}.json`, source: JSON.stringify(pages) });
    },
    writeBundle(options) {
      // Exocet is a commercial font: a public/d2 extracted from a D2R install has it (fonts/exocet.otf, HOR-494), and
      // the site must never serve it. Vite copied public/ whole; it comes out again.
      const fonts = `${options.dir}/d2/fonts`;
      if (existsSync(fonts)) {
        rmSync(fonts, { recursive: true, force: true });
        console.warn('Left out d2/fonts (Exocet from a D2R install): never hosted');
      }
    },
  };
}

/**
 * The website's own-files import (HOR-491, tools/web/build.ts): the service worker that serves the player's stored
 * files at d2/ (sw.js) and the workers that extract them (import/worker.js, import/lane.js, with import/parts.json),
 * bundled with esbuild beside the site. The dev server builds them on the first request, and again after a change
 * under tools/ or desktop/parts.ts. D2_IMPORT=off leaves them out: the desktop app (desktop/build.ts) extracts its own.
 */
function ownFiles(): Plugin {
  type Built = { files: Record<string, Uint8Array> };
  const load = (minify: boolean): Promise<Built> =>
    import(/* @vite-ignore */ pathToFileURL(`${ROOT}tools/web/build.ts`).href).then((m: { buildOwnFiles(root: string, options: { minify: boolean }): Promise<Built> }) => m.buildOwnFiles(ROOT, { minify }));
  let dev: Promise<Built> | null = null;
  const off = process.env.D2_IMPORT === 'off';
  return {
    name: 'own-files',
    configureServer(server) {
      if (off) return;
      server.watcher.on('change', (file: string) => {
        if (file.startsWith(`${ROOT}tools/`) || file.startsWith(`${ROOT}desktop/parts.ts`) || file.startsWith(`${ROOT}src/d2/`)) dev = null;
      });
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0].replace(/^\//, '');
        if (!['sw.js', 'import/worker.js', 'import/lane.js', 'import/parts.json'].includes(path)) return next();
        (dev ??= load(false))
          .then(({ files }) => {
            res.setHeader('Content-Type', path.endsWith('.json') ? 'application/json' : 'text/javascript');
            res.setHeader('Cache-Control', 'no-cache');
            res.end(files[path]);
          })
          .catch((error: Error) => {
            dev = null;
            next(error);
          });
      });
    },
    async generateBundle() {
      if (off) return;
      const { files } = await load(true);
      for (const [fileName, source] of Object.entries(files)) this.emitFile({ type: 'asset', fileName, source });
    },
  };
}

/**
 * The landing's screenshots (public/landing/, tools/landing-shots.ts, HOR-730) under their content's hash, as d2/'s
 * files are: index.html names each ./landing/<name>.webp?h=<hash>, so a browser or the CDN keeps one for good and a
 * new capture hands out new URLs (deploy/Caddyfile.d2survivors). Without the folder (a cloud checkout) the names stay
 * bare and the page shows its stone where they'd be.
 */
function landingArt(): Plugin {
  return {
    name: 'landing-art',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { path }) {
        if (path.includes('/play/')) return;
        return html.replace(/(\.\/landing\/)([\w-]+\.webp)/g, (whole, folder: string, name: string) => {
          const file = `${ROOT}public/landing/${name}`;
          return existsSync(file) ? `${folder}${name}?h=${createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10)}` : whole;
        });
      },
    },
  };
}

/** Bump when tools/recolor.ts finds or writes recolours differently: builds then work them out again. */
const RECOLOR_VERSION = 2;

/**
 * The monster pages that are another page in other colours (tools/recolor.ts, HOR-706), by look: each look's go into
 * d2/recolors/<look>.json, and index.html lists the looks (d2url.ts recolored), so a page loads as its base's PNG with
 * its own palette instead of as a file of its own. Finding them reads every monster page (most of a minute), so the
 * table is kept in node_modules/.cache under sprites/monsters' hash and comes back at once while that's unchanged.
 */
async function recolorsFor(d2: string, monstersHash: string): Promise<RecolorTable> {
  const dir = `${ROOT}node_modules/.cache/d2-recolors`;
  const cached = `${dir}/${monstersHash}-v${RECOLOR_VERSION}.json`;
  if (existsSync(cached)) return JSON.parse(readFileSync(cached, 'utf8')) as RecolorTable;
  const table = await recolorTable(d2);
  mkdirSync(dir, { recursive: true });
  writeFileSync(cached, JSON.stringify(table));
  return table;
}

/**
 * The site's pages (HOR-730): the landing at the root (index.html, src/landing/), its FAQ, privacy and legal pages
 * (faq/, privacy/, legal/), the leaderboards (leaderboards/, HOR-2716), the wiki (wiki/, HOR-3881), and at play/ the game (play/index.html) and the setup that brings the player's own files
 * in (play/setup.html, HOR-491), with d2/, the fonts, changelog.json, sw.js, import/ and download/ at the root beside
 * them, where play/ reaches them as ../. Every page but the game's wears the site's header bar and footer
 * (src/landing/chrome.ts). The desktop app (desktop/build.ts, D2_DESKTOP=1) builds the game's page and the wiki's
 * (HOR-8613) alone: it opens play/index.html itself, and wiki/ in a window of its own.
 */
const desktop = process.env.D2_DESKTOP === '1';
// Which build a page is running (tools/page-stamps.ts buildLabel: "<id> ·<commit>"), shown on the main menu and the pause
// screen, and the other stamps the front end reads (pageDefines), which the desktop app's setup screen gets too (HOR-9151).
const build = buildLabel(ROOT);
/**
 * Whether this build plays PLAY ONLINE on live's server (src/game/online/config.ts onlineApi, HOR-7540): the release's
 * switch (opening.ts) or a rehearsal's VITE_ONLINE=1, never the preview's (staging's).
 */
const onlineLive = !process.env.VITE_PREVIEW && (ONLINE_OPEN || process.env.VITE_ONLINE === '1');

/**
 * The latest balance release (public/changelog.json's newest entry with `balance`, HOR-3851): the release deploy.sh
 * folded just before this build already has its entry. None while no release is one.
 */
function balanceRelease(): string | undefined {
  try {
    const log = JSON.parse(readFileSync(`${ROOT}public/changelog.json`, 'utf8')) as { build?: string; balance?: boolean }[];
    return log.find((entry) => entry.balance === true)?.build;
  } catch {
    return undefined;
  }
}

/**
 * The release from which Terror runs need its build to rank (HOR-5971: the changelog's newest entry with `checks`): an
 * older tab is told, as for a balance release, though `balance` stays as it is.
 */
function checksRelease(): string | undefined {
  try {
    const log = JSON.parse(readFileSync(`${ROOT}public/changelog.json`, 'utf8')) as { build?: string; checks?: boolean }[];
    return log.find((entry) => entry.checks === true)?.build;
  } catch {
    return undefined;
  }
}

/**
 * build.json beside the site's pages (HOR-2079): the label this build runs under, which an open page asks for every few
 * minutes (src/game/frontend/webBuild.ts) to hear that another is live, and the latest balance release, before which a
 * tab's Terror runs no longer count (HOR-3851), and the release from which they need its build to rank (`checks`,
 * HOR-5971). `online`: PLAY ONLINE on, on live's server (HOR-7540), which deploy/deploy.sh reads off the live site to
 * ask for opening day by name the first time. Caddy never lets it be cached. Not in the desktop app's, whose updater
 * looks for builds itself.
 */
function buildFile(): Plugin {
  return {
    name: 'build-file',
    apply: 'build',
    generateBundle() {
      const balance = balanceRelease();
      const checks = checksRelease();
      if (!desktop) this.emitFile({ type: 'asset', fileName: 'build.json', source: `${JSON.stringify({ build, ...(balance && { balance }), ...(checks && { checks }), ...(onlineLive && { online: true }) })}\n` });
    },
  };
}
const pages: Record<string, string> = {
  ...(!desktop && { landing: `${ROOT}index.html` }),
  game: `${ROOT}play/index.html`,
  ...(!desktop && { setup: `${ROOT}play/setup.html`, faq: `${ROOT}faq/index.html`, privacy: `${ROOT}privacy/index.html`, legal: `${ROOT}legal/index.html`, leaderboards: `${ROOT}leaderboards/index.html` }),
};

export default defineConfig({
  // Relative base so the built site works from any path on the VPS.
  base: './',
  define: pageDefines(ROOT, build),
  // The wiki (HOR-3881): its pages written from the game's code into wiki/ and added to the build's pages
  // (src/wiki/build.ts). The desktop app's build has them too (HOR-8613), its main menu's WIKI opening them in a window
  // of their own; not the tests' (Vitest loads this config too).
  // provenance (HOR-9404, tools/provenance/notice.ts): the pages' marks, and the ownership notice on styles.
  plugins: [siteChrome(ROOT), d2Hashes(), ownFiles(), landingArt(), buildFile(), ...(!process.env.VITEST ? [wiki(ROOT, build, desktop)] : []), provenance(ROOT)],
  // postBanner: after minification and before a chunk is named, so the ownership notice stays at the top of every chunk
  // and one name is one content (tools/code-notice.ts).
  build: { rollupOptions: { input: pages, output: { postBanner: CODE_BANNER } } },
  // Agent worktrees live under this checkout's .claude/; don't watch them. An absolute path, so a dev server
  // started inside a worktree (whose own path also contains .claude) still watches its own files.
  // REPORT (HOR-510): with D2S_REPORT_PROXY=http://127.0.0.1:8787 the dev server passes /api/report to a local report
  // service (server/main.ts), as Caddy does on the VPS (docs/report.md); without it, the form's sends are refused.
  server: {
    watch: { ignored: [`${ROOT}.claude/**`, `${ROOT}reference/**`, `${ROOT}wiki/**`, `${ROOT}online/.wrangler/**`] },
    // An agent worktree's node_modules is a link to the main checkout's: its fonts (and the rest) are served from there.
    fs: { allow: [ROOT, ...(existsSync(`${ROOT}node_modules`) ? [realpathSync(`${ROOT}node_modules`)] : [])] },
    proxy: {
      ...(process.env.D2S_REPORT_PROXY && { '/api/report': process.env.D2S_REPORT_PROXY }),
    },
  },
  // npm test. Only tests/, so a run here doesn't also run the worktrees' copies under .claude/.
  // No fsModuleCache: Vitest 5 turns it on and never prunes it, every worktree's run lands in the main
  // checkout's node_modules through the link (13 GB in 12 days), and a warm run was no faster.
  // Three concurrent tests at most (vitest's default is five): tests/replayService.test.ts, the one concurrent file, runs
  // a check.ts a test, each a local server, the replay service and headless pages, and five at once beside the rest of
  // the suite ran its pages out of time (HOR-7725).
  test: {
    include: ['tests/**/*.test.ts', 'online/test/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    // The d2s- temp folders a run before left behind, swept first (HOR-8073, tools/tempDir.ts).
    globalSetup: ['tests/sweepTemp.setup.ts'],
    fsModuleCache: false,
    maxConcurrency: 3,
    // A test's own limit catches a hang, not a slow Mac: at vitest's 5 s, tests that roll thousands of items (items,
    // legitFuzz, onlineItemCheck) ran out beside other jobs and stopped the release of 22 Dec at gate 1. One that needs
    // a tighter limit, or a longer one, says so itself.
    testTimeout: 30_000,
    // The replay benchmark (HOR-7989, tests/replayBench.test.ts) plays only where it's named alone (the Windows runner's
    // `file` order): never in the full suite, which it would hold for most of an hour.
    env: { D2S_BENCH: process.argv.some((a) => a.includes('replayBench')) ? '1' : '' },
  },
});
