/**
 * A replay process's game modules without transforming them again (replay throughput, 18 Nov): what Vite made of each
 * module the first time, kept in a file and handed to the next process, so a process neither starts Vite nor transforms
 * the game's TypeScript (on 4 cores, 1.3 s for Vite's server and 4.0-4.4 s for the first page's transforms: a process's
 * whole start, paid once in every REPLAY_JOBS_A_PROCESS jobs).
 *
 * The same loader as the harness's (tools/harness/headless/boot.ts `loader`: the same Loader, the same env.ts and Pixi,
 * the same runner and import.meta), but its module runner asks a cache first: each module as Vite's `fetchModule`
 * answered it (the code it evaluates, its file and ids), under the module's request and its importer. A module the cache
 * lacks, or whose file's bytes have changed since (each entry holds its file's hash, checked as the cache is read), is
 * fetched from Vite, started then and only then, and kept for the next process. Nothing that plays can tell: every page
 * evaluates the same code as Vite's own runner would hand it, afresh, as ever.
 *
 * A cache names the build it was made for (its id sets `__BUILD__` and, for a release, import.meta.env), Vite's version,
 * and the root its paths are under: one made for another is never read.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as realSetTimeout } from 'node:timers';
import { pathToFileURL } from 'node:url';
import type { Loader } from '../harness/headless/boot.ts';
import { installEnv } from '../harness/headless/env.ts';

/** What Vite's `fetchModule` answers: a module's code and where it is, or a module Node loads itself. */
type Fetched = { code: string; file: string | null; id: string; url: string; invalidate?: boolean } | { externalize: string; type: string };
interface Entry {
  fetched: Fetched;
  /** Its file's sha1 as it was transformed (none for a module Node loads itself). */
  hash?: string;
}
interface CacheFile {
  v: 1;
  build: string;
  vite: string;
  root: string;
  builtins: unknown[];
  modules: Record<string, Entry>;
}

const sha1 = (bytes: Uint8Array) => createHash('sha1').update(bytes).digest('hex');

/** A cache's entries still true of the files: each one whose file reads as it did. */
export function validEntries(modules: Record<string, Entry>, read: (file: string) => Uint8Array | null = (f) => (existsSync(f) ? readFileSync(f) : null)): Map<string, Entry> {
  const valid = new Map<string, Entry>();
  const hashes = new Map<string, string | null>();
  for (const [key, entry] of Object.entries(modules)) {
    const file = 'file' in entry.fetched ? entry.fetched.file : null;
    if (file) {
      if (!hashes.has(file)) {
        const bytes = read(file);
        hashes.set(file, bytes ? sha1(bytes) : null);
      }
      if (!entry.hash || hashes.get(file) !== entry.hash) continue;
    }
    valid.set(key, entry);
  }
  return valid;
}

/** The key a module is kept under: its request and the module that asked for it. */
export const moduleKey = (url: string, importer: string | undefined) => `${url}\n${importer ?? ''}`;

/**
 * The module runner's transport: what the cache holds at once, else Vite's answer. While Vite's call starts, the native
 * Math.random and the real setTimeout stand in for the page's, as the harness's loader has them (boot.ts, 23 Oct: a
 * request never draws from the page's seeded numbers, and Vite's timers are the real clock's); for that synchronous start
 * alone. Held across its await, the page's own code that ran meanwhile armed real timers, which the page's clock then
 * waited out (15.6 ms each on Windows: a replay 3 times as long), and drew the native generator.
 */
export function runnerTransport(kept: (name: string, data: unknown[]) => unknown, fromVite: (name: string, data: unknown[]) => Promise<unknown>, nativeRandom: () => number) {
  const failed = (error: unknown) => {
    const e = error as Error & { code?: string };
    return { error: { message: e.message, stack: e.stack, name: e.name, code: e.code } };
  };
  return {
    invoke(payload: { data: { name: string; data: unknown[] } }): Promise<unknown> {
      const { name, data } = payload.data;
      const hit = kept(name, data);
      if (hit !== undefined) return Promise.resolve({ result: hit });
      const seeded = Math.random;
      const virtual = globalThis.setTimeout;
      Math.random = nativeRandom;
      globalThis.setTimeout = realSetTimeout as unknown as typeof setTimeout;
      try {
        return fromVite(name, data).then((result) => ({ result }), failed);
      } catch (error) {
        return Promise.resolve(failed(error));
      } finally {
        Math.random = seeded;
        globalThis.setTimeout = virtual;
      }
    },
  };
}

export interface CachedLoader extends Loader {
  /** Writes the cache where something new was fetched since it was read (whole, or not at all). */
  save(): void;
}

/**
 * The harness's loader (boot.ts `loader`) with its modules from `cacheFile` where it holds them. `build` as there: the
 * checkout's vite.config.ts left out, the build's id set.
 */
export async function cachedLoader(root: string, { build, cacheFile }: { build: string; cacheFile: string }): Promise<CachedLoader> {
  const natives = { random: Math.random, sin: Math.sin, cos: Math.cos, pow: Math.pow };
  const { ModuleRunner, ESModulesEvaluator, createNodeImportMeta } = await import(pathToFileURL(join(root, 'node_modules/vite/dist/node/module-runner.js')).href);
  const viteVersion = (JSON.parse(readFileSync(join(root, 'node_modules/vite/package.json'), 'utf8')) as { version: string }).version;
  let read: CacheFile | null = null;
  try {
    const file = JSON.parse(readFileSync(cacheFile, 'utf8')) as CacheFile;
    if (file.v === 1 && file.build === build && file.vite === viteVersion && file.root === root) read = file;
  } catch {
    // None yet, or unreadable: made afresh.
  }
  const modules = read ? validEntries(read.modules) : new Map<string, Entry>();
  let builtins: unknown[] | null = read?.builtins.length ? read.builtins : null;
  let added = 0;

  // Vite, only for what the cache lacks: started as the harness's loader starts it.
  let server: Promise<any> | null = null;
  const vite = () =>
    (server ??= (async () => {
      const { createServer } = await import(pathToFileURL(join(root, 'node_modules/vite/dist/node/index.js')).href);
      return createServer({
        root,
        configFile: false,
        define: { __BUILD__: JSON.stringify(build), ...(build !== 'dev' && { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' }) },
        logLevel: 'error',
        appType: 'custom',
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
        optimizeDeps: { noDiscovery: true, include: [] },
      });
    })());
  /** What the cache answers at once: a module this page already evaluated, or one kept; undefined where Vite must. */
  const kept = (name: string, data: unknown[]): unknown => {
    if (name === 'getBuiltins') return builtins ?? undefined;
    if (name !== 'fetchModule') return undefined;
    const [url, importer, options] = data as [string, string | undefined, { cached?: boolean }];
    // A module this page has already evaluated (none after `forget`): the runner keeps what it has.
    if (options?.cached) return { cache: true };
    return modules.get(moduleKey(url, importer))?.fetched;
  };
  /** What Vite answers, kept for the next process. */
  const fromVite = async (name: string, data: unknown[]): Promise<unknown> => {
    const s = await vite();
    if (name === 'getBuiltins') {
      builtins = (s.environments.ssr.config.resolve.builtins as (string | RegExp)[]).map((b) => (typeof b === 'string' ? { type: 'string', value: b } : { type: 'RegExp', source: b.source, flags: b.flags }));
      added++;
      return builtins;
    }
    if (name !== 'fetchModule') throw new Error(`the replay's module runner can't answer ${name}`);
    const [url, importer, options] = data as [string, string | undefined, { startOffset?: number }];
    // Its own `cached` false: every page evaluates its modules afresh, so the whole answer is always wanted.
    const fetched = (await s.environments.ssr.fetchModule(url, importer, { ...options, cached: false })) as Fetched;
    const file = 'file' in fetched ? fetched.file : null;
    modules.set(moduleKey(url, importer), { fetched, ...(file && existsSync(file) && { hash: sha1(readFileSync(file)) }) });
    added++;
    return fetched;
  };
  // Vite's SSR runner for ssrLoadModule (its SSRCompatModuleRunner): Node's import.meta, no source map interceptor, no
  // HMR, and each module requested by its id once the runner knows it.
  class Runner extends ModuleRunner {
    async directRequest(url: string, mod: { meta?: { id?: string } }, callstack: string[]) {
      return super.directRequest(mod.meta?.id || url, mod, callstack);
    }
  }
  const runner = new Runner({ transport: runnerTransport(kept, fromVite, natives.random), createImportMeta: createNodeImportMeta, sourcemapInterceptor: false, hmr: false }, new ESModulesEvaluator());
  // The runner starts with the first module loaded (the browser's own generator, kept for sounds and lights), as there.
  await runner.import('/src/game/cosmeticRandom.ts');
  const before = new Set(Object.getOwnPropertyNames(globalThis));
  installEnv({ root, url: 'http://localhost/', width: 1280, height: 720 });
  // Pixi as the checkout's game has it, its texture sources registered as there (boot.ts `loader`).
  const pixi: typeof import('pixi.js') = await import(pathToFileURL(join(root, 'node_modules/pixi.js/lib/index.mjs')).href);
  await import(pathToFileURL(join(root, 'node_modules/pixi.js/lib/rendering/init.mjs')).href);
  const globals = new Set([...before, ...Object.getOwnPropertyNames(globalThis).filter((k) => !before.has(k) && !['game', '__harness', '__probe', '__checkpoints', '__seedTrace'].includes(k))]);
  return {
    root,
    load: (id) => runner.import(id),
    forget: () => runner.evaluatedModules.clear(),
    pixi,
    globals,
    natives,
    runs: 0,
    save() {
      if (!added) return;
      const out: CacheFile = { v: 1, build, vite: viteVersion, root, builtins: builtins ?? [], modules: Object.fromEntries(modules) };
      const temp = `${cacheFile}.${process.pid}.part`;
      writeFileSync(temp, JSON.stringify(out));
      renameSync(temp, cacheFile);
      added = 0;
    },
  };
}
