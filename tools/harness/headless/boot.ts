/**
 * The game booted in Node with nothing drawn (HOR-513, HOR-515): its own modules, loaded through Vite's SSR loader with
 * the browser stood in for (env.ts), built as main.ts builds it, and handed back as a `Page` (job.ts) that the matrix's
 * own playJob drives as it drives a Chrome tab.
 *
 * A process plays several runs (headless/worker.ts). `loader` starts Vite once: loading the game's modules the first
 * time is most of the 6-7 s a run used to spend before playing, transforming the TypeScript. Each `boot` after is a new
 * page: env.ts installed again on a reset clock, the last run's globals gone, Math's natives back, and every game module
 * evaluated afresh from Vite's transforms (about 0.2 s), so no run sees another's state.
 */
import { join } from 'node:path';
import { setTimeout as realSetTimeout } from 'node:timers';
import { pathToFileURL } from 'node:url';
import type { Page } from '../job.ts';
import { clock, installEnv, publicFile, pump, resetClock } from './env.ts';

export interface Loader {
  root: string;
  load<T = any>(id: string): Promise<T>;
  /** Forgets every game module evaluated, so the next load evaluates it afresh (Vite keeps its transforms). */
  forget(): void;
  pixi: typeof import('pixi.js');
  /** What globalThis had before any game module ran: the rest is a run's, and goes before the next one. */
  globals: Set<string>;
  natives: Pick<Math, 'random' | 'sin' | 'cos' | 'pow'>;
  runs: number;
}

/**
 * Vite's SSR loader and Pixi, once a process. `build`: the checkout's vite.config.ts left out, and the build id the
 * game's BUILD_ID says set as given (the replay service's build, HOR-7090: no git, no site plugins in its image); a
 * release's build plays as the live site's does, import.meta.env.DEV false, and only "dev" as a dev server's.
 */
export async function loader(root: string, { build }: { build?: string } = {}): Promise<Loader> {
  const natives = { random: Math.random, sin: Math.sin, cos: Math.cos, pow: Math.pow };
  // Vite first, on the real clock: it loads the game's modules (TypeScript, import.meta.env.DEV) as the dev server does.
  const { createServer } = await import('vite');
  const server = await createServer({
    root,
    ...(build === undefined ? { configFile: join(root, 'vite.config.ts') } : { configFile: false, define: { __BUILD__: JSON.stringify(build), ...(build !== 'dev' && { 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' }) } }),
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  // The module runner starts with the first module loaded (the browser's own generator, kept for sounds and lights).
  await server.ssrLoadModule('/src/game/cosmeticRandom.ts');
  const runner = (server as any)._ssrCompatModuleRunner;
  // Vite's module runner names each request with Math.random (nanoid): a module the driver imports mid-run would draw
  // from the run's seeded numbers, which the browser never does. Its requests draw the native ones.
  const transport = runner.transport;
  const invoke = transport.invoke.bind(transport);
  // And its timeout on the real clock: the runner arms its 60 s with the global setTimeout, which here is the page's
  // virtual one, and a page pumping its clock fast (a career waiting for the harness's hand) timed out a first fetch that
  // takes real seconds; the game's `void import()` then rejected unhandled and took the worker with it (23 Oct:
  // "transport invoke timed out", a career errored with no record).
  transport.invoke = (...a: unknown[]) => {
    const seeded = Math.random;
    const virtual = globalThis.setTimeout;
    Math.random = natives.random;
    globalThis.setTimeout = realSetTimeout as unknown as typeof setTimeout;
    try {
      return invoke(...a);
    } finally {
      Math.random = seeded;
      globalThis.setTimeout = virtual;
    }
  };
  const before = new Set(Object.getOwnPropertyNames(globalThis));
  installEnv({ root, url: 'http://localhost/', width: 1280, height: 720 });
  // Pixi as the checkout's game has it (its node_modules'), not this file's: a read of another checkout's code
  // (hero-damage.ts --parity) runs this file from here, and the stand-ins below must go on the Pixi its game imports.
  const pixi: typeof import('pixi.js') = await import(pathToFileURL(join(root, 'node_modules/pixi.js/lib/index.mjs')).href);
  // The texture sources (a canvas, an image) are Pixi's to register as a renderer starts: none starts here.
  // As a file URL: import() takes no Windows path.
  await import(pathToFileURL(join(root, 'node_modules/pixi.js/lib/rendering/init.mjs')).href);
  // env.ts's globals are set again by each boot; what Pixi added stays.
  const globals = new Set([...before, ...Object.getOwnPropertyNames(globalThis).filter((k) => !before.has(k) && !['game', '__harness', '__probe', '__checkpoints', '__seedTrace'].includes(k))]);
  return { root, load: (id) => server.ssrLoadModule(id) as Promise<any>, forget: () => runner.evaluatedModules.clear(), pixi, globals, natives, runs: 0 };
}

export interface BootOptions {
  /** The page's query (job.ts pageQuery): the class, difficulty and ?flags. */
  query: string;
  seed: number | null;
  trace?: number;
  traceDetail?: [number, number] | null;
  pinMath?: boolean;
  width?: number;
  height?: number;
  /**
   * The page's storage before the game loads, as a returning player's browser holds it: key to text (the replay's
   * save, HOR-7086).
   */
  storage?: Record<string, string>;
  /**
   * Run after the seed's hook and before the game is built: what an online page does as it opens (HOR-7090: the save
   * held in memory, the page's mode fixed), on this page's own modules.
   */
  before?: (load: Loader['load']) => Promise<void>;
}

export interface Booted {
  page: Page;
  /** Runs `work` while the virtual clock moves on, until it settles: whatever it waits for (the page's sleeps, a
   *  restore's polls, the driver's steps) is played out on the clock. */
  play<T>(work: () => Promise<T>): Promise<T>;
  /** The real seconds the game's modules took to load (transformed by Vite on a process's first run, after evaluated). */
  bootSeconds: number;
  /** Where the game's build stands (main.ts's steps), for a boot that never opens its camp to say (waitForCamp). */
  step(): string;
}

export async function boot(l: Loader, { query, seed, trace = 0, traceDetail = null, pinMath = false, width = 1280, height = 720, storage = {}, before }: BootOptions): Promise<Booted> {
  const started = Date.now();
  const { root, load, pixi } = l;
  if (l.runs++) {
    // A new page: the last run's timers and globals gone, Math's own functions back, every game module evaluated again.
    resetClock();
    for (const key of Object.getOwnPropertyNames(globalThis)) if (!l.globals.has(key)) delete (globalThis as any)[key];
    Object.assign(Math, l.natives);
    l.forget();
    // Pixi's cache is the process's: a page's textures made from its canvases (Texture.from) stayed in it, and through
    // what redraws them, the page's whole game (HOR-7535). A new page starts with none, as a new tab does.
    l.pixi.Cache.reset();
  }
  installEnv({ root, url: `http://localhost/${query}`, width, height });
  for (const [key, text] of Object.entries(storage)) localStorage.setItem(key, text);
  await load('/src/game/cosmeticRandom.ts');
  const { Assets, Container, ImageSource, Texture } = pixi;
  const { pngSize, bitmap, modulesLoading } = await import('./env.ts');

  // Images: the right size, no pixels (env.ts). Pixi's own loader would want a real image element.
  const textureOf = (path: string) => {
    const size = pngSize(publicFile(root, decodeURIComponent(new URL(path, location.href).pathname))) ?? { width: 1, height: 1 };
    return new Texture({ source: new ImageSource({ resource: bitmap(size.width, size.height) as any }) });
  };
  const loaded = new Map<string, any>();
  // D2S_FILE_REFUSED (env.ts, HOR-8157): a picture it matches never comes, as Pixi's loader rejects a file it can't get.
  const refused = process.env.D2S_FILE_REFUSED ? new RegExp(process.env.D2S_FILE_REFUSED) : null;
  (Assets as any).load = async (urls: string | string[]) => {
    const one = (u: string) => {
      if (refused?.test(decodeURIComponent(new URL(u, location.href).pathname))) throw new Error(`Couldn't load ${u}: refused`);
      let t = loaded.get(u);
      if (!t) loaded.set(u, (t = textureOf(u)));
      return t;
    };
    if (Array.isArray(urls)) return Object.fromEntries(urls.map((u) => [u, one(u)]));
    return one(urls);
  };
  (Assets as any).unload = async (urls: string | string[]) => {
    for (const u of [urls].flat()) loaded.delete(u);
  };
  (Assets as any).setPreferences = () => {};

  const renderer = {
    generateTexture: () => new Texture({ source: Texture.WHITE.source }),
    render() {},
    resize() {},
    extract: { pixels: () => ({ pixels: new Uint8ClampedArray(4), width: 1, height: 1 }), canvas: () => document.createElement('canvas') },
    textureGenerator: { generateTexture: () => new Texture({ source: Texture.WHITE.source }) },
    texture: { initSource() {} },
    gl: null,
    type: 0,
    resolution: 1,
    width,
    height,
    canvas: document.createElement('canvas'),
    on() {},
    off() {},
    runners: {},
  };
  const ticker = new Ticker();
  const app: any = {
    stage: new Container(),
    ticker,
    renderer,
    canvas: renderer.canvas,
    screen: { x: 0, y: 0, width, height },
    render() {},
    resize() {},
  };

  // What a draw does to the scene that memory depends on (HOR-876): Pixi queues each changed object on its render group
  // until the next render (RenderGroup.childrenToUpdate), and with nothing drawn the queues held every sprite a run had
  // ever made: a Terror climb grew ~250 MB a tier in one process, where a browser tab stays flat.
  ticker.afterFrames = () => flushRenderQueues(app.stage);

  // The seed's hook before any game module, as a page has it before its scripts: --pin-math's functions are in place
  // for whatever a module works out as it loads.
  const { seedRuns } = await load('/tools/harness/seed.ts');
  if (seed !== null) seedRuns(seed, trace, traceDetail, pinMath);
  // Nor is an unseeded one a Christmas run by the calendar (christmas.ts offlineDay, HOR-9086): Node's runs play alike all year.
  (globalThis as { __d2sToday?: null }).__d2sToday = null;
  // A module that awaits a file as it loads (warlockInstalled.ts) gets it on a slow line too (env.ts modulesLoading).
  modulesLoading(true);
  const { Game } = await (async () => {
    if (before) await before(load);
    return load('/src/game/Game.ts');
  })().finally(() => modulesLoading(false));
  const { loadD2Assets, loadFrontAssets } = await load('/src/game/assets.ts');
  const { driver, hitContext, leavingAct, standsStill } = await load('/tools/harness/driver.ts');
  const { decide } = await load('/tools/harness/picker.ts');
  // The math she steers by, the simulation's own (HOR-1651), as matrix.ts hands a page's driver.
  const { SimMath } = await load('/src/game/simMath.ts');
  // What the driver and the game import as they go, in now: a module load later would be real I/O mid-run.
  await Promise.all(['/src/game/skills.ts', '/src/game/experience.ts', '/src/game/checkpoint.ts', '/tools/harness/gear.ts', '/src/game/carryOver.ts'].map((id) => load(id)));

  // The game, as main.ts builds it. Nothing is drawn.
  let failed: unknown = null;
  let step = "loading the front end's files";
  void (async () => {
    const front = await loadFrontAssets();
    step = 'opening the front end';
    const early = await Game.openFrontend(front);
    step = `loading D2's files (${early.camp ? 'into the camp' : early.continuing ? 'into a saved run' : 'to the title'})`;
    const d2 = await loadD2Assets(front);
    step = 'building the game';
    const game = new Game(app, d2, early, null);
    step = 'built';
    game.render = () => {};
    // The page's game as `game`, in any build (HOR-7721): the game sets it itself only in a dev build or with ?smoke,
    // and a release's replay (DEV off, its query the run's view alone) never found its camp, so every live run's
    // replay would have been an error. Set here, by what drives the page: nothing the game reads, nothing that plays.
    (globalThis as any).game = game;
  })().catch((e) => (failed = e));
  const bootSeconds = Math.round((Date.now() - started) / 100) / 10;

  const play = async <T>(work: () => Promise<T>): Promise<T> => {
    let settled = false;
    const result = work().finally(() => (settled = true));
    // Its error is the caller's once the clock has played it out: not an unhandled rejection meanwhile, which ends the
    // worker's process with no record of why (HOR-836).
    result.catch(() => {});
    await pump(() => settled || !!failed);
    if (failed) throw failed;
    return result;
  };
  const page: Page = {
    // The page's script is this process's: window is globalThis.
    evaluate: async (expression) => (0, eval)(expression),
    // As the browser gets it, through JSON: the plan's functions, if it ever had any, wouldn't reach a page either.
    driver: async (options) => {
      driver(JSON.parse(JSON.stringify(options)), decide, leavingAct, standsStill, hitContext, SimMath);
    },
    sleep: (ms) => {
      const at = clock() + ms;
      return new Promise<void>((done) => setTimeout(done, Math.max(0, at - clock())));
    },
  };
  return { page, play, bootSeconds, step: () => step };
}

/**
 * A page whose camp never opened (waitForCamp): its boot, never what a run did, so a caller may try a fresh page
 * (HOR-7457). Its message says where the game stood.
 */
export class BootError extends Error {
  override name = 'BootError';
}

/**
 * Waits, inside `booted.play`, for the game to stand in its camp: an online page's way in, every replay's start, and
 * each run's end on a page that plays several. The page's sleeps run on its virtual clock while its boot can wait on
 * real work (a module Vite transforms, the server's answer, a machine busy with other pages), so 2,400 sleeps alone
 * could race past in a few real seconds, as they did at a run's start (job.ts playJob, HOR-2673): each has a real pause
 * beside it, and the camp is given up only after 2,400 of them (10 minutes of the page's clock) and a real minute both.
 * Then it throws `what`, with the game's state, its build's step and the last lines its diagnostics noted: a BootError
 * where `boot`, else a plain Error (a page that played a run and never came back to its camp: the game's, not the boot's).
 */
export async function waitForCamp(l: Loader, booted: Booted, what: string, { boot: booting = true }: { boot?: boolean } = {}) {
  const g = globalThis as any;
  // The game's last states and what set each (a diagnosis: the round-3 soak's camp that never came back), watched from
  // the first wait on (its boot's, while the game is made) so a run's own states are kept for the next wait to say.
  const watch = () => {
    if (!g.game || g.game.__states) return;
    // The game's own accessor (Game.ts `state`: its setter lets go of the input and stops the Cow tier's wobble), called
    // through, so watching changes nothing it does.
    let proto = Object.getPrototypeOf(g.game);
    let own: PropertyDescriptor | undefined;
    while (proto && !(own = Object.getOwnPropertyDescriptor(proto, 'state'))) proto = Object.getPrototypeOf(proto);
    if (!own?.get || !own.set) return;
    const { get, set } = own;
    const states: string[] = [];
    Object.defineProperty(g.game, '__states', { value: states });
    Object.defineProperty(g.game, 'state', {
      configurable: true,
      get() {
        return get.call(this);
      },
      set(next) {
        const by = (new Error().stack ?? '').split('\n').slice(2, 5).map((f) => f.trim().replace(/^at /, '').replace(/ \(.*$/, '')).join(' < ');
        if (next !== get.call(this)) states.push(`${next} by ${by} at ${Math.round(clock() / 1000)} s`);
        if (states.length > 8) states.shift();
        set.call(this, next);
      },
    });
  };
  for (let i = 0, since = Date.now(); (watch(), !(g.game && g.game.state === 'camp')); i++) {
    if (i > 2400 && Date.now() - since > 60_000) {
      const { diagnostics } = await l.load('/src/game/diagnostics.ts');
      const notes = (diagnostics.log.entries as { level: string; text: string }[]).slice(-4).map((e) => `${e.level}: ${e.text}`);
      // A trade window still set (Game.trade) names its keeper: the run's end answer redraws it (Game.onlineRedraw).
      const trade = (g.game?.trade ? `, a trade window set (${g.game.trade.smith ?? g.game.trade.only ?? g.game.trade.cls ?? 'the camp'})` : '') + (g.game?.__states?.length ? `, its last states: ${g.game.__states.join(', then ')}` : '');
      const said = `${what} (${g.game ? `the game in '${g.game.state}'${trade}` : `no game: ${booted.step()}`}, ${Math.round(clock() / 1000)} s of the page's clock, ${Math.round((Date.now() - since) / 1000)} s real${notes.length ? `; noted: ${notes.join(' | ')}` : ''})`;
      throw booting ? new BootError(said) : new Error(said);
    }
    await booted.page.sleep(250);
    await new Promise((done) => realSetTimeout(done, 2));
  }
}

/**
 * Empties the update queues of `stage`'s render groups, as a render does (Pixi's RenderGroup.childrenToUpdate and
 * childrenRenderablesToUpdate). Nothing
 * here is drawn, so nothing reads them: they're only references that keep removed sprites alive.
 */
export function flushRenderQueues(stage: { children?: unknown[] }) {
  const walk = (node: any) => {
    const group = node.renderGroup;
    if (group) {
      for (const queue of [...Object.values(group.childrenToUpdate ?? {}), group.childrenRenderablesToUpdate] as ({ list: unknown[]; index: number } | undefined)[]) {
        if (!queue) continue;
        queue.list.length = 0;
        queue.index = 0;
      }
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(stage);
}

/** How often (in frames) the ticker empties the render groups' queues (flushRenderQueues). */
const FLUSH_EVERY = 30;

/** Pixi's ticker, on the virtual clock: 60 frames a second while started, as requestAnimationFrame would give. */
class Ticker {
  started = false;
  /** Run every FLUSH_EVERY frames: what a draw would do (flushRenderQueues). */
  afterFrames: (() => void) | null = null;
  private frames = 0;
  deltaMS = 1000 / 60;
  deltaTime = 1;
  minFPS = 10;
  maxFPS = 0;
  private listeners: { fn: (t: Ticker) => void; ctx: unknown; priority: number }[] = [];
  private timer: any = null;
  add(fn: (t: Ticker) => void, ctx: unknown = null, priority = 0) {
    this.listeners.push({ fn, ctx, priority });
    this.listeners.sort((a, b) => b.priority - a.priority);
    return this;
  }
  addOnce(fn: (t: Ticker) => void, ctx: unknown = null, priority = 0) {
    const once = (t: Ticker) => {
      this.remove(once);
      fn.call(ctx, t);
    };
    return this.add(once, null, priority);
  }
  remove(fn: (t: Ticker) => void) {
    this.listeners = this.listeners.filter((l) => l.fn !== fn);
    return this;
  }
  start() {
    if (this.started) return;
    this.started = true;
    this.schedule();
  }
  stop() {
    this.started = false;
    clearTimeout(this.timer);
  }
  private schedule() {
    this.timer = setTimeout(() => {
      if (!this.started) return;
      for (const l of [...this.listeners]) l.fn.call(l.ctx, this);
      if (this.afterFrames && ++this.frames % FLUSH_EVERY === 0) this.afterFrames();
      this.schedule();
    }, this.deltaMS);
  }
}
