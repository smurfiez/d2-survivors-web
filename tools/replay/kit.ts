/**
 * The replay kit (HOR-8447): what the desktop app carries to replay other players' runs on its own build, as the box
 * replays them, with no Vite, no TypeScript and no node_modules at run time. desktop/build.ts makes it into
 * desktop/dist/replay-kit, which electron-builder puts beside the app (its resources' replay-kit/).
 *
 *   modules.json.gz   every game module the replay loads, as Vite's `fetchModule` answers it with the box's own defines
 *                     for this build (modules.ts `cachedLoader`: `__BUILD__`, and DEV false for a release): walked from
 *                     the modules the replay's boot and play load by name (boot.ts, play.ts), through each one's
 *                     imports. Read by kitLoader.ts, which never asks for more.
 *   pixi.mjs          Pixi, one file (its index and its renderers' registration, as the loader imports both)
 *   tools/replay/worker.mjs   kitWorker.ts with play.ts, the headless page and kitLoader.ts, one file (worker.cjs,
 *                     its CommonJS door, is what the app forks)
 *   tools/replay/sim.json     the commit, as a build's simulation says it (play.ts simulationCommit)
 *   public/           the site's own small files a replay reads (bundle.ts makeBuild's), beside which the app puts the
 *                     player's extraction as d2/
 *   kit.json          its build and commit (and `hooked`, a build from before the kit: kitHooks.ts)
 *
 * A kit of another build than this checkout's (`--root`, a checkout of that build: a release's `build/<id>` tag): that
 * build's own replay, the box's code for it, and from a build before the kit (20261120.1) with the player's hooks put in
 * (kitHooks.ts). Players' apps fetch such kits from the server (kitPack.ts) to replay that build's runs.
 *
 *   node tools/replay/kit.ts <out dir> [--build <id>] [--root <checkout>]     (desktop/build.ts calls makeKit)
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build as esbuild } from 'esbuild';
import { carriesKit, hookedBuild, removeHooked } from './kitHooks.ts';
import { kept, PIXI_MARK, type KitFetched, type KitModules } from './kitLoader.ts';

const here = fileURLToPath(new URL('../..', import.meta.url));

/** The modules the replay loads by name (boot.ts, play.ts): every `'/src/…'` and `'/tools/…'` module named in them. */
export function namedModules(root = here): string[] {
  const named = new Set<string>();
  for (const file of ['tools/harness/headless/boot.ts', 'tools/replay/play.ts']) {
    for (const m of readFileSync(join(root, file), 'utf8').matchAll(/'(\/(?:src|tools)\/[A-Za-z0-9_/.-]+\.ts)'/g)) named.add(m[1]);
  }
  return ['/src/game/cosmeticRandom.ts', ...[...named].filter((id) => id !== '/src/game/cosmeticRandom.ts')];
}

/** The requests a transformed module makes: each import's and dynamic import's literal, comments before it skipped. */
export function requestsIn(code: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(/__vite_ssr_(?:dynamic_)?import__\(\s*(?:\/\*[\s\S]*?\*\/\s*)*(["'`])([^"'`]+)\1/g)) out.push(m[2]);
  return out;
}

/** Whether a module Node loads itself is one the kit can take: Node's own (`node:…`, a builtin), or Pixi. */
const nodeOwn = (id: string) => id.startsWith('node:') || /^[a-z_]+$/.test(id);

/**
 * The modules file: Vite started as the box's processes start it for `build` (modules.ts cachedLoader `vite`), each
 * module the replay reaches fetched once by its request, paths put under ROOT_MARK and Pixi under PIXI_MARK.
 */
export async function kitModules(root: string, build: string): Promise<KitModules> {
  const { createServer } = await import('vite');
  const viteVersion = (JSON.parse(readFileSync(join(root, 'node_modules/vite/package.json'), 'utf8')) as { version: string }).version;
  const server = await createServer({
    root,
    configFile: false,
    define: { __BUILD__: JSON.stringify(build), ...(build !== 'dev' && { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' }) },
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const ssr = server.environments.ssr;
    const modules: Record<string, KitFetched> = {};
    const queue: { url: string; importer: string | undefined }[] = namedModules(root).map((url) => ({ url, importer: undefined }));
    while (queue.length) {
      const { url, importer } = queue.shift()!;
      if (modules[url]) continue;
      const fetched = (await ssr.fetchModule(url, importer, { cached: false })) as KitFetched;
      if ('externalize' in fetched) {
        if (fetched.externalize.includes('/node_modules/pixi.js/')) modules[url] = { ...fetched, externalize: PIXI_MARK };
        else if (nodeOwn(fetched.externalize)) modules[url] = fetched;
        else throw new Error(`the replay reaches ${url} (${fetched.externalize}), which the kit doesn't carry`);
        continue;
      }
      modules[url] = kept(fetched, root);
      for (const next of requestsIn(fetched.code)) if (!modules[next]) queue.push({ url: next, importer: fetched.file ?? undefined });
    }
    const builtins = (ssr.config.resolve.builtins as (string | RegExp)[]).map((b) => (typeof b === 'string' ? { type: 'string', value: b } : { type: 'RegExp', source: b.source, flags: b.flags }));
    return { v: 1, build, vite: viteVersion, builtins, modules };
  } finally {
    await server.close();
  }
}

/** The site's own small files a replay reads (bundle.ts makeBuild's public/ filter). */
export function smallPublic(root: string, dir = join(root, 'public'), base = dir): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = join(dir, e.name);
    const path = relative(base, full).split('\\').join('/');
    if (e.isDirectory()) return path === 'd2' || path === 'download' ? [] : smallPublic(root, full, base);
    return e.isFile() && /\.(json|txt|xml)$/.test(path) ? [path] : [];
  });
}

/**
 * The kit into `out` (emptied first), for `build`, from the checkout at `root` (this one by default). A checkout from
 * before the kit is made into its build's simulation with the player's hooks first (kitHooks.ts hookedBuild), and the
 * kit made from that.
 */
export async function makeKit(out: string, { build, root = here }: { build: string; root?: string }): Promise<{ modules: number; bytes: number; hooked: boolean }> {
  const hooked = !carriesKit(root);
  // In a folder named by the build alone, as the modules name their files by it: the same kit packs to the same bytes,
  // so kitPut.ts check can say the server serves exactly what this checkout makes.
  const from = hooked ? await hookedBuild(root, build, hookedDir(build)) : root;
  try {
    return { ...(await kitFrom(out, build, from, root, hooked)), hooked };
  } finally {
    if (hooked) removeHooked(from);
  }
}

/** Where a build from before the kit is made into its hooked simulation (kitHooks.ts): the same folder each time, emptied. */
function hookedDir(build: string): string {
  const dir = join(realpathSync(tmpdir()), `d2s-replay-kit-build-${build}`);
  if (existsSync(dir)) removeHooked(dir);
  mkdirSync(dir);
  return dir;
}

/** The kit into `out` from `root` (a checkout carrying the kit, or a hooked build), its commit `commitOf`'s. */
async function kitFrom(out: string, build: string, root: string, commitOf: string, hooked: boolean): Promise<{ modules: number; bytes: number }> {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'tools', 'replay'), { recursive: true });
  const modules = await kitModules(root, build);
  const packed = gzipSync(JSON.stringify(modules), { level: 9 });
  writeFileSync(join(out, 'modules.json.gz'), packed);
  // Paths in its comments from the kit's root, whatever the shell's folder: the same kit packs to the same bytes.
  const node = { bundle: true, platform: 'node', target: 'node22', format: 'esm', logLevel: 'warning', absWorkingDir: root } as const;
  // Some of Pixi's and the replay's dependencies are CommonJS inside: their require is Node's.
  const banner = { js: "import { createRequire as __kitRequire } from 'node:module'; const require = __kitRequire(import.meta.url);" };
  await esbuild({
    ...node,
    stdin: { contents: `export * from ${JSON.stringify(join(root, 'node_modules/pixi.js/lib/index.mjs'))};\nimport ${JSON.stringify(join(root, 'node_modules/pixi.js/lib/rendering/init.mjs'))};\n`, resolveDir: root, loader: 'js' },
    outfile: join(out, 'pixi.mjs'),
    banner,
  });
  await esbuild({
    ...node,
    entryPoints: [join(root, 'tools', 'replay', 'kitWorker.ts')],
    outfile: join(out, 'tools', 'replay', 'worker.mjs'),
    banner,
    // The harness's Vite loader (boot.ts `loader`) is never called here: the kit's loader stands in for it, and `vite`
    // itself is a stub that says so (its module runner, `vite/module-runner`, is bundled).
    plugins: [
      {
        name: 'no-vite',
        setup(b) {
          b.onResolve({ filter: /^vite$/ }, () => ({ path: 'vite', namespace: 'no-vite' }));
          b.onLoad({ filter: /.*/, namespace: 'no-vite' }, () => ({ contents: "export const createServer = () => { throw new Error('the replay kit runs no Vite'); };", loader: 'js' }));
        },
      },
    ],
    logOverride: { 'empty-import-meta': 'silent' },
  });
  // A CommonJS door to it, for a utility process of any Electron (an ES module entry is newer than some).
  writeFileSync(join(out, 'tools', 'replay', 'worker.cjs'), "'use strict';\nimport(require('node:url').pathToFileURL(require('node:path').join(__dirname, 'worker.mjs')).href);\n");
  let commit = 'unknown';
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: commitOf, encoding: 'utf8' }).trim();
  } catch {
    // No git: the kit says so.
  }
  writeFileSync(join(out, 'tools', 'replay', 'sim.json'), `${JSON.stringify({ commit })}\n`);
  for (const path of smallPublic(root)) {
    mkdirSync(dirname(join(out, 'public', path)), { recursive: true });
    copyFileSync(join(root, 'public', path), join(out, 'public', path));
  }
  writeFileSync(join(out, 'kit.json'), `${JSON.stringify({ build, commit, modules: Object.keys(modules.modules).length, ...(hooked && { hooked }) }, null, 2)}\n`);
  return { modules: Object.keys(modules.modules).length, bytes: packed.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const out = args[0];
  if (!out) throw new Error('node tools/replay/kit.ts <out dir> [--build <id>] [--root <checkout>]');
  const opt = (name: string) => (args.indexOf(`--${name}`) >= 0 ? args[args.indexOf(`--${name}`) + 1] : undefined);
  const made = await makeKit(out, { build: opt('build') ?? 'dev', ...(opt('root') && { root: opt('root') }) });
  console.log(`the replay kit in ${out}: ${made.modules} modules, ${Math.round(made.bytes / 1e5) / 10} MB${made.hooked ? ", the player's hooks put in" : ''}`);
}
