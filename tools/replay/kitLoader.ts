/**
 * The replay kit's loader (HOR-8447): the desktop app replays other players' runs with the box's own replay
 * (worker.ts's play.ts, its page and its headless env), and this is modules.ts's `cachedLoader` sealed. Every game
 * module comes from the kit's modules file, each as Vite's `fetchModule` answered it when the app was built (kit.ts
 * `makeKit`, the same transform and defines the box's processes use for that build), so the app runs no Vite and the
 * code each page evaluates is the code the box evaluates. A module the file lacks is an error, never a guess.
 *
 * The same order as `cachedLoader`: Vite's module runner (bundled into the kit's worker, `vite/module-runner`), the
 * browser's own generator module first, then the headless env, then Pixi (the kit's one copy, which the game's
 * `pixi.js` import is pointed at too). Paths in the file are the build machine's root's, put on this kit's own root.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { ESModulesEvaluator, ModuleRunner, createNodeImportMeta } from 'vite/module-runner';
import type { Loader } from '../harness/headless/boot.ts';
import { installEnv } from '../harness/headless/env.ts';
import { runnerTransport } from './modules.ts';

/** What Vite's `fetchModule` answers, as the kit keeps it: `file` and `id` under `${ROOT}`, an external Node loads. */
export type KitFetched = { code: string; file: string | null; id: string; url: string; invalidate?: boolean } | { externalize: string; type: string };

/** The kit's modules file (kit.ts writes it, gzipped). */
export interface KitModules {
  v: 1;
  /** The build its modules were made for: their `__BUILD__`, and for a release import.meta.env's DEV false. */
  build: string;
  vite: string;
  builtins: unknown[];
  /** Each module by the request the game's code makes for it (its resolved id, or `pixi.js`). */
  modules: Record<string, KitFetched>;
}

/** Where the build machine's root stood in a path, and the one Pixi file every import of it goes to. */
export const ROOT_MARK = '${ROOT}/';
export const PIXI_MARK = '${PIXI}';

/** The `//# sourceURL=` line Vite ends a module's code on: its id, whitespace percent-encoded (vite encodeSourceURL). */
const SOURCE_URL = /^\/\/# sourceURL=(.*)$/m;
const encodeSourceURL = (id: string) => id.replace(/\s/g, encodeURIComponent);

/**
 * A module as the kit keeps it (kit.ts kitModules): its file, id and code's sourceURL, each under `${ROOT}` where it is in
 * the checkout at `root`, so the kit holds no path of the machine that made it and the same build's kit is the same bytes
 * on any machine (HOR-8581). `root` as the machine gives it: on Windows with backslashes, where Vite's paths have slashes
 * (C:\Repos\x\ for C:/Repos/x/), and that root matched none of them, so a Windows kit kept every path and its builder's
 * name. The sourceURL line, the module's absolute path, no machine's kit put under it before.
 */
export function kept(fetched: KitFetched, root: string): KitFetched {
  if ('externalize' in fetched) return fetched;
  const slashed = root.replace(/\\/g, '/');
  const rooted = slashed.endsWith('/') ? slashed : `${slashed}/`;
  const under = (p: string | null) => (p && p.startsWith(rooted) ? `${ROOT_MARK}${p.slice(rooted.length)}` : p);
  const at = encodeSourceURL(rooted);
  const code = fetched.code.replace(SOURCE_URL, (line, url: string) => (url.startsWith(at) ? `//# sourceURL=${ROOT_MARK}${url.slice(at.length)}` : line));
  return { ...fetched, code, file: under(fetched.file), id: under(fetched.id) ?? fetched.id };
}

/** A kept module put on this kit's root: its file, id and sourceURL, and Pixi's place. */
export function placed(fetched: KitFetched, root: string, pixi: string): KitFetched {
  if ('externalize' in fetched) return fetched.externalize === PIXI_MARK ? { ...fetched, externalize: pixi } : fetched;
  const on = (p: string | null) => (p && p.startsWith(ROOT_MARK) ? `${root}${p.slice(ROOT_MARK.length)}` : p);
  const code = fetched.code.replace(SOURCE_URL, (line, url: string) => (url.startsWith(ROOT_MARK) ? `//# sourceURL=${encodeSourceURL(root)}${url.slice(ROOT_MARK.length)}` : line));
  return { ...fetched, code, file: on(fetched.file), id: on(fetched.id) ?? fetched.id };
}

/**
 * The sealed loader on the kit at `root` (its folder, with a slash): its modules file `modules.json.gz` and `pixi.mjs`.
 * `build` must be the file's.
 */
export async function kitLoader(root: string, build: string): Promise<Loader> {
  const natives = { random: Math.random, sin: Math.sin, cos: Math.cos, pow: Math.pow };
  const file = JSON.parse(gunzipSync(readFileSync(join(root, 'modules.json.gz'))).toString('utf8')) as KitModules;
  if (file.v !== 1 || file.build !== build) throw new Error(`the replay kit was made for build ${file.build}, not ${build}`);
  const pixiUrl = pathToFileURL(join(root, 'pixi.mjs')).href;
  const kept = (name: string, data: unknown[]): unknown => {
    if (name === 'getBuiltins') return file.builtins;
    if (name !== 'fetchModule') return undefined;
    const [url, , options] = data as [string, string | undefined, { cached?: boolean }];
    if (options?.cached) return { cache: true };
    const fetched = file.modules[url];
    return fetched && placed(fetched, root, pixiUrl);
  };
  const missing = async (name: string, data: unknown[]): Promise<unknown> => {
    throw new Error(`the replay kit holds no ${name === 'fetchModule' ? String(data[0]) : name}`);
  };
  class Runner extends ModuleRunner {
    async directRequest(url: string, mod: { meta?: { id?: string } }, callstack: string[]) {
      return (ModuleRunner.prototype as unknown as { directRequest(u: string, m: unknown, c: string[]): Promise<unknown> }).directRequest.call(this, mod.meta?.id || url, mod, callstack);
    }
  }
  const runner = new Runner({ transport: runnerTransport(kept, missing, natives.random), createImportMeta: createNodeImportMeta, sourcemapInterceptor: false, hmr: false } as never, new ESModulesEvaluator());
  await runner.import('/src/game/cosmeticRandom.ts');
  const before = new Set(Object.getOwnPropertyNames(globalThis));
  installEnv({ root, url: 'http://localhost/', width: 1280, height: 720 });
  const pixi: typeof import('pixi.js') = await import(pixiUrl);
  const globals = new Set([...before, ...Object.getOwnPropertyNames(globalThis).filter((k) => !before.has(k) && !['game', '__harness', '__probe', '__checkpoints', '__seedTrace'].includes(k))]);
  return { root, load: (id) => runner.import(id), forget: () => runner.evaluatedModules.clear(), pixi, globals, natives, runs: 0 };
}
