/**
 * What a long run does to the frame (HOR-286: the game slows after a while): one session played
 * for many minutes, sampled as it goes, to see whether the frame, the heap or anything the world holds grows with it.
 *
 *   node tools/perf/longrun.ts [--mode real|stepped] [--minutes 20] [--every 60] [--class sorceress] [--pick smart]
 *     [--from-act N] [--to-act N] [--size 1280x800@1] [--measure 6] [--seed 7] [--json out.json] [--dist dir]
 *     [--port 20200] [--site-port 20290] [--init '<js run before the game loads>'] [--profile] [--shots]
 *     [--throttle 4] [--weak 40] [--checkpoint god|kite] [--query 'difficulty=hell&t=1080&slots=10']
 *     [--target chrome|app] [--app-exe <exe>] [--data <folder>] [--headed] [--fullscreen] [--no-sync]
 *
 * It builds the game as `npm run perf` does (the dev build's window.game hook; public/d2 served in place, serve.ts) and
 * drives one muted headless Chrome on the GPU. The hero is played by the balance harness's driver
 * (tools/harness/driver.ts) in god mode, kiting and taking the build's cards (`--pick`, builds.ts; smart by default).
 *
 *   real      the game's own ticker runs the whole time and the driver steers each frame: `--minutes` of real time,
 *             sampled every `--every` real seconds. Frame times are a player's.
 *   stepped   the driver steps the world (as the balance harness does) to get through the acts fast; every `--every`
 *             seconds of world time it hands the run to the ticker for `--measure` real seconds and samples then.
 *             `--from-act N` starts at Act N from a harness checkpoint (tools/harness/checkpoints.ts, the smart god
 *             run's), `--minutes` is world minutes from the start, `--to-act` stops as that act ends.
 *
 * Each sample has: the frame (the time between frames, the CPU's work in a frame: the ticker's update, i.e. the game's
 * step and Pixi's draw submission; and over the last 2 s a 1-pixel readPixels after each frame, which waits for the GPU,
 * so CPU + GPU), draw calls, the JS heap after a forced GC (CDP HeapProfiler.collectGarbage, Runtime.getHeapUsage),
 * DOM nodes and JS event listeners (CDP Memory.getDOMCounters), the stage's display objects, what's in the world layer,
 * pickups by kind and their labels, corpses, zones, missiles, timers, remains, the scenery's lights and placed pieces,
 * Pixi's GPU textures and their bytes, the MonsterBank's bytes, and the ticker's listeners. The world layer's children
 * are counted by kind (pickups, labels, bodies, monsters, the rest), with how many lie 150 units or more off the screen
 * and how many are drawn.
 *
 * A slow machine (HOR-350): `--throttle N` slows the page's CPU N times (CDP Emulation.setCPUThrottlingRate) while
 * each sample is taken, and `--weak N` stands in for a slow GPU as fullscreen.ts's does (N faint full-screen quads over
 * everything). Each sample then also splits the CPU's work in a frame into the game's update (all its steps), the
 * game's render (camera, cull, shadows, lights, HUD) and the rest (Pixi's draw submission), with the steps a frame,
 * and counts each kind of effect alive on and well off the screen. `--checkpoint kite` starts from a kite run's
 * checkpoint instead of the god run's: a hero who has had to fight for it, weaker, with more of the act alive around
 * her (played in god mode all the same).
 *
 * `--profile` records a CPU profile of each sample (a build with its names kept) and prints the functions with the most
 * time of their own; with `--json` each is saved beside it as a .cpuprofile. `--shots` saves a screenshot of each.
 * The JSON has every sample's numbers (`rows`). One Chrome on `--port`, the site on `--site-port`. `--query` adds the
 * game's debug parameters to its URL (docs/reference/debug.md): with a stepped run from Act I, `difficulty=hell&t=1080&slots=10` plays
 * Hell's Act IV with a continued run's 10/10 slots (HOR-375). `--continue N` takes CONTINUE past Baal N times: with
 * `--from-act 5 --continue 2`, a Normal Act V hero played on into Nightmare and Hell, its slots 8/8 then 10/10.
 *
 * On Windows (HOR-727) each sample's `procMB` also has each process type's dedicated and shared GPU memory and its 3D
 * engine's load (`gpu-process.gpuDedicated`, Task Manager's columns), and the private bytes are Windows'. `--target app
 * --data <D2S_USER_DATA>` plays the desktop app instead of Chrome: this checkout's (`npm run desktop:build` first) or,
 * with `--app-exe <path>`, an installed one, the very build players run (its game found over CDP: electron.ts
 * exposeGame). `--headed` gives
 * Chrome a real window (the app always has one), `--fullscreen` takes the page full screen as F11 does, and
 * `--no-sync` leaves out the readPixels after each frame of a sample's last 2 s.
 *
 * A soak (HOR-525: FPS falls over a long session, even paused): `--mode real --query speed=3 --continue 1 --every 20
 * --pause 5` plays a fresh Normal on into Nightmare at three times the pace, every frame drawn, then holds it behind
 * Esc's menu for five minutes. Each sample also counts what the page holds below Pixi (`gl`: WebGL's textures,
 * buffers, framebuffers and renderbuffers alive and their bytes, the canvases made, audio nodes made and buffer
 * sources playing, timers pending), so a GPU texture Pixi has lost track of shows too.
 */
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync, type ChildProcess } from 'node:child_process';
import { build } from 'vite';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { exposeGame, launchApp } from './electron.ts';
import { serveSite } from './serve.ts';
import { buildFor } from '../harness/builds.ts';
import { checkpointRoots, findCheckpoint, restoreInPage, sourceStamp } from '../harness/checkpoints.ts';
import { driver, leavingAct } from '../harness/driver.ts';
import { decide } from '../harness/picker.ts';
import { firstQuery } from '../first-skill.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const mode = opt('mode', 'real') as 'real' | 'stepped';
const minutes = Number(opt('minutes', mode === 'real' ? '20' : '60'));
const every = Number(opt('every', mode === 'real' ? '60' : '90'));
const measure = Number(opt('measure', '6'));
const cls = opt('class', 'sorceress');
const pick = opt('pick', 'smart');
const fromAct = Number(opt('from-act', '1'));
const toAct = Number(opt('to-act', '0')) || undefined;
const port = Number(opt('port', '20200'));
const sitePort = Number(opt('site-port', '20290'));
const seed = Number(opt('seed', '7'));
const init = opt('init', '');
const query = opt('query', '');
/** Goes on past Baal this many times (HOR-375: the driver's continueRun): with --from-act 5, on into Nightmare and Hell. */
const continueRun = Number(opt('continue', '0'));
/** Minutes held behind Esc's menu once the run's minutes are up, sampled as it holds (HOR-525). */
const pauseMinutes = Number(opt('pause', '0'));
/** Wears the best of what she finds (the driver's equip, HOR-282): the character screen and gear swaps, as a player's. */
const equipGear = args.includes('--equip');
/**
 * Puts on something she carries every `--swap-gear` real seconds, as the game's right-click does (Game.ts gearActions
 * equip), so the hero is re-dressed and the sheets taken off are freed (gear.ts keepOnly) while she's drawn. The
 * driver's own --equip needs the dev server (it imports tools/harness/gear.ts); this works on any build.
 */
const swapGear = Number(opt('swap-gear', '0'));
const wardrobe = `(() => {
  window.__swaps = 0;
  setInterval(() => {
    if (game.state !== 'playing' || !game.kit) return;
    const carried = (game.save.inventoryByClass[game.kit.id] ?? []).filter((item) => item.base);
    if (!carried.length) return;
    const item = carried[Math.floor(Math.random() * carried.length)];
    game.gearActions(game.kit.id, () => {}).equip(item);
    if (!(game.save.inventoryByClass[game.kit.id] ?? []).includes(item)) window.__swaps++;
  }, ${swapGear * 1000});
})()`;
/** Into the cow portal where Griswold falls (the driver's cow, HOR-375). */
const cowLevel = args.includes('--cow');
/** A CPU profile of each sample's frames: the functions taking the most time of their own, printed. */
const profile = args.includes('--profile');
/** The CPU slowed this many times while samples are taken (1: not at all). */
const throttle = Number(opt('throttle', '1'));
/** A weaker GPU, roughly: this many faint full-screen quads drawn over everything (fullscreen.ts's --weak). */
const weak = Number(opt('weak', '0'));
const [, sw, sh, sdpr] = /^(\d+)x(\d+)@([\d.]+)$/.exec(opt('size', '1280x800@1'))!;
const size = { width: Number(sw), height: Number(sh), dpr: Number(sdpr) };
/**
 * Where it plays (HOR-727): `chrome` (the website, served by serve.ts), or `app`, the desktop app on its data folder
 * (`--data`, a D2S_USER_DATA with d2/ extracted): this checkout's (desktop/dist, `npm run desktop:build` first) or an
 * installed one (`--app-exe`, the build players run). The app's page is a release build, which sets no window.game
 * (?smoke only on a local server, HOR-8105), so electron.ts exposeGame finds it over the DevTools protocol.
 */
const target = opt('target', 'chrome') as 'chrome' | 'app';
const appExe = opt('app-exe', '');
const appData = opt('data', '');
if (target === 'app' && !appData) throw new Error('--target app needs --data <folder> (a D2S_USER_DATA with d2/ extracted)');
/**
 * A real window instead of headless Chrome (always, for the app): a player's present path, the compositor and the
 * display's refresh, which a headless Chrome skips. `--size` is then the window's, at the display's own scale.
 */
const headed = target === 'app' || args.includes('--headed');
/** Full screen through the page's own Fullscreen API (as F11 does in the app): the HOR-666 report. */
const fullscreen = args.includes('--fullscreen');

const buildDef = pick === 'first' ? undefined : buildFor(cls, pick);
const plan = buildDef ? { ...buildDef, ranged: !buildDef.melee || !!buildDef.caster } : null;
const keep = buildDef?.melee || cls === 'barbarian' || cls === 'paladin' ? 25 : 140;

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
};
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);

async function buildSite() {
  const dist = opt('dist', '');
  if (dist) return dist;
  // Profiled, the bundle keeps its names.
  const out = join(ROOT, 'node_modules', '.cache', profile ? 'd2-perf-longrun-names' : 'd2-perf-longrun', 'dist');
  await build({ root: ROOT, logLevel: 'warn', define: { 'import.meta.env.DEV': 'true' }, build: { outDir: out, emptyOutDir: true, copyPublicDir: false, minify: !profile } });
  return out;
}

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

/** The frame hooks: work and gaps from the ticker's update, a readPixels after it when synced, draw calls a frame. */
const hooks = `(() => {
  if (window.__frames) return;
  // A GL texture made for a source already destroyed (HOR-522, HOR-525): Pixi makes and sizes one, fails the frame
  // ("reading 'addressModeU'") and never frees it. Each is kept with where the source was destroyed and drawn again.
  const textures = game.app.renderer.texture;
  const initSource = textures._initSource.bind(textures);
  const freedInits = (window.__freedInits = []);
  // Who draws it: each sprite on the stage on that source, by its place (class names from the stage down) and the
  // world's list that holds it, if any.
  const lists = () => Object.entries(game.world ?? {}).filter(([, v]) => Array.isArray(v) && v.length && typeof v[0] === 'object');
  const holders = (source) => {
    const found = [];
    const walk = (node, path) => {
      if (node.texture?.source === source) {
        const owner = lists().flatMap(([name, list]) => list.filter((x) => x && (x.sprite === node || x.gfx === node || x.label === node)).map((x) => name + (x.dead ? '(dead)' : '') + (x.anim ? ' anim ' + (x.anim.frames?.length ?? '?') + 'x' + (x.anim.framesPerDirection ?? '?') : '')));
        found.push({ path: path + '/' + (node.constructor?.name ?? '?') + (node.label ? '"' + node.label + '"' : ''), visible: node.visible, owner, frame: node.texture.frame ? node.texture.frame.width + 'x' + node.texture.frame.height : null, textureDestroyed: node.texture.destroyed });
      }
      (node.children ?? []).forEach((child, i) => walk(child, path + '/' + (node.constructor?.name ?? '?') + (node === game.world?.layer ? '(layer)' : '') + '[' + i + ']'));
    };
    walk(game.app.stage, '');
    return found.slice(0, 5);
  };
  textures._initSource = (source) => {
    if (source.destroyed) freedInits.push({ label: source.label, size: (source.pixelWidth || source.width) + 'x' + (source.pixelHeight || source.height), at: { state: game.state, act: game.world?.act, difficulty: game.world?.difficulty, time: Math.round(game.world?.time ?? -1) }, holders: holders(source), framesFreedAt: source.__framesFreedAt ?? null, destroyedAt: source.__destroyedAt ?? null, drawnAt: new Error().stack.split('\\n').slice(2, 9).map((l) => l.trim()).join(' < ') });
    return initSource(source);
  };
  // Where a texture on it was let go (sprites.ts unloadAnim frees the frames first, then the page in a promise).
  const TextureProto = Object.getPrototypeOf(game.world.player.sprite.children[0]?.texture ?? game.app.stage);
  if (TextureProto && Object.prototype.hasOwnProperty.call(TextureProto, 'destroy') && !TextureProto.__marked) {
    TextureProto.__marked = true;
    const destroyTexture = TextureProto.destroy;
    TextureProto.destroy = function (...a) {
      if (this.source && !this.source.destroyed && !this.source.__framesFreedAt) this.source.__framesFreedAt = new Error().stack.split('\\n').slice(2, 10).map((l) => l.trim()).join(' < ');
      return destroyTexture.apply(this, a);
    };
  }
  let Source = game.app.renderer.texture.constructor && Object.getPrototypeOf(game.world.player.sprite.children[0]?.texture?.source ?? {});
  while (Source && !Object.prototype.hasOwnProperty.call(Source, 'destroy')) Source = Object.getPrototypeOf(Source);
  if (Source && !Source.__marked) {
    Source.__marked = true;
    const destroy = Source.destroy;
    Source.destroy = function () {
      if (!this.destroyed) this.__destroyedAt = new Error().stack.split('\\n').slice(2, 9).map((l) => l.trim()).join(' < ');
      return destroy.call(this);
    };
  }
  const ticker = game.app.ticker;
  const update = ticker.update.bind(ticker);
  const gl = game.app.renderer.gl;
  const pixel = new Uint8Array(4);
  const f = (window.__frames = { work: [], gaps: [], draws: [], synced: [], upd: [], scene: [], steps: [], last: 0, sync: false, calls: 0, u: 0, s: 0, n: 0 });
  // The game's update (each of a frame's steps) and its render, timed apart from Pixi's draw (HOR-350).
  const gameUpdate = game.update.bind(game);
  game.update = (dt) => { const t = performance.now(); gameUpdate(dt); f.u += performance.now() - t; f.n++; };
  const gameRender = game.render.bind(game);
  game.render = () => { const t = performance.now(); gameRender(); f.s += performance.now() - t; };
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const original = gl[name].bind(gl);
    gl[name] = (...a) => { f.calls++; return original(...a); };
  }
  ticker.update = (time) => {
    const t0 = performance.now();
    f.calls = 0;
    f.u = 0;
    f.s = 0;
    f.n = 0;
    update(time);
    if (f.sync) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const work = performance.now() - t0;
    if (f.sync) f.synced.push(work);
    else {
      f.work.push(work);
      f.upd.push(f.u);
      f.scene.push(f.s);
      f.steps.push(f.n);
    }
    f.draws.push(f.calls);
    if (f.last && t0 - f.last < 1000) f.gaps.push(t0 - f.last);
    f.last = t0;
  };
})()`;

/**
 * What the page holds below Pixi (HOR-525), counted from before the game loads: the WebGL textures, buffers,
 * framebuffers and renderbuffers alive and their bytes (level 0, 4 bytes a pixel), as the GPU process holds them
 * whatever Pixi's own lists say; the canvases made; the audio nodes made and the buffer sources playing; and the
 * timers pending.
 */
function counters() {
  const w = window as any;
  if (w.__gl) return;
  const g = (w.__gl = { textures: 0, textureBytes: 0, texturesMade: 0, buffers: 0, bufferBytes: 0, framebuffers: 0, renderbuffers: 0, renderbufferBytes: 0, canvases: 0, audioNodes: 0, sourcesPlaying: 0, timeouts: 0, intervals: 0 });
  const size = new WeakMap<object, number>();
  const textureOf = new Map<string, object>();
  let unit = 0;
  const live = new WeakSet<object>();
  for (const Ctx of [w.WebGL2RenderingContext, w.WebGLRenderingContext].filter(Boolean)) {
    const p = Ctx.prototype;
    const wrap = (name: string, after: (ctx: any, result: any, a: any[]) => void) => {
      const original = p[name];
      if (!original) return;
      p[name] = function (this: any, ...a: any[]) {
        const result = original.apply(this, a);
        after(this, result, a);
        return result;
      };
    };
    wrap('createTexture', (_c, t) => t && (live.add(t), g.textures++, g.texturesMade++, size.set(t, 0)));
    wrap('deleteTexture', (_c, _r, [t]) => {
      if (!t || !live.has(t)) return;
      live.delete(t);
      g.textures--;
      g.textureBytes -= size.get(t) ?? 0;
    });
    wrap('activeTexture', (c, _r, [u]) => (unit = u - c.TEXTURE0));
    wrap('bindTexture', (_c, _r, [target, t]) => textureOf.set(`${unit}:${target}`, t));
    const allocate = (target: number, width: number, height: number, depth = 1) => {
      const t = textureOf.get(`${unit}:${target}`) ?? textureOf.get(`${unit}:${3553}`);
      if (!t || !live.has(t)) return;
      const bytes = Math.max(0, width * height * depth * 4);
      g.textureBytes += bytes - (size.get(t) ?? 0);
      size.set(t, bytes);
    };
    wrap('texImage2D', (_c, _r, a) => {
      if (a[1] !== 0) return;
      if (a.length >= 9) allocate(a[0], a[3], a[4]);
      else {
        const s = a[5];
        allocate(a[0], s?.naturalWidth || s?.videoWidth || s?.displayWidth || s?.width || 0, s?.naturalHeight || s?.videoHeight || s?.displayHeight || s?.height || 0);
      }
    });
    wrap('texStorage2D', (_c, _r, a) => allocate(a[0], a[3], a[4]));
    wrap('texImage3D', (_c, _r, a) => a[1] === 0 && allocate(a[0], a[3], a[4], a[5]));
    wrap('texStorage3D', (_c, _r, a) => allocate(a[0], a[3], a[4], a[5]));
    const bufferOf = new Map<number, object>();
    wrap('createBuffer', (_c, b) => b && (live.add(b), g.buffers++, size.set(b, 0)));
    wrap('deleteBuffer', (_c, _r, [b]) => {
      if (!b || !live.has(b)) return;
      live.delete(b);
      g.buffers--;
      g.bufferBytes -= size.get(b) ?? 0;
    });
    wrap('bindBuffer', (_c, _r, [target, b]) => bufferOf.set(target, b));
    wrap('bufferData', (_c, _r, [target, data]) => {
      const b = bufferOf.get(target);
      if (!b || !live.has(b)) return;
      const bytes = typeof data === 'number' ? data : (data?.byteLength ?? 0);
      g.bufferBytes += bytes - (size.get(b) ?? 0);
      size.set(b, bytes);
    });
    wrap('createFramebuffer', (_c, f) => f && (live.add(f), g.framebuffers++));
    wrap('deleteFramebuffer', (_c, _r, [f]) => f && live.has(f) && (live.delete(f), g.framebuffers--));
    let renderbuffer: object | null = null;
    wrap('createRenderbuffer', (_c, r) => r && (live.add(r), g.renderbuffers++, size.set(r, 0)));
    wrap('deleteRenderbuffer', (_c, _r, [r]) => {
      if (!r || !live.has(r)) return;
      live.delete(r);
      g.renderbuffers--;
      g.renderbufferBytes -= size.get(r) ?? 0;
    });
    wrap('bindRenderbuffer', (_c, _r, [, r]) => (renderbuffer = r));
    const storage = (samples: number, width: number, height: number) => {
      if (!renderbuffer || !live.has(renderbuffer)) return;
      const bytes = width * height * 4 * Math.max(1, samples);
      g.renderbufferBytes += bytes - (size.get(renderbuffer) ?? 0);
      size.set(renderbuffer, bytes);
    };
    wrap('renderbufferStorage', (_c, _r, a) => storage(1, a[2], a[3]));
    wrap('renderbufferStorageMultisample', (_c, _r, a) => storage(a[1], a[3], a[4]));
  }
  const createElement = Document.prototype.createElement;
  Document.prototype.createElement = function (this: Document, name: string, ...rest: any[]) {
    if (String(name).toLowerCase() === 'canvas') g.canvases++;
    return (createElement as any).call(this, name, ...rest);
  } as any;
  if (w.OffscreenCanvas) {
    const Offscreen = w.OffscreenCanvas;
    w.OffscreenCanvas = function (...a: any[]) {
      g.canvases++;
      return new Offscreen(...a);
    };
    w.OffscreenCanvas.prototype = Offscreen.prototype;
  }
  const Base = w.BaseAudioContext?.prototype;
  if (Base) {
    for (const name of Object.getOwnPropertyNames(Base).filter((n) => /^create/.test(n))) {
      const original = Base[name];
      if (typeof original !== 'function') continue;
      Base[name] = function (this: any, ...a: any[]) {
        const node = original.apply(this, a);
        if (node && typeof node.connect === 'function') g.audioNodes++;
        if (name === 'createBufferSource' && node) {
          const start = node.start;
          node.start = function (...s: any[]) {
            g.sourcesPlaying++;
            node.addEventListener('ended', () => g.sourcesPlaying--, { once: true });
            return start.apply(node, s);
          };
        }
        return node;
      };
    }
  }
  const pending = new Set<unknown>();
  const setT = w.setTimeout;
  const clearT = w.clearTimeout;
  w.setTimeout = (fn: any, ms?: number, ...a: any[]) => {
    const id = setT(
      (...b: any[]) => {
        pending.delete(id);
        g.timeouts = pending.size;
        return typeof fn === 'function' ? fn(...b) : undefined;
      },
      ms,
      ...a,
    );
    pending.add(id);
    g.timeouts = pending.size;
    return id;
  };
  w.clearTimeout = (id: unknown) => {
    pending.delete(id);
    g.timeouts = pending.size;
    return clearT(id);
  };
  const intervals = new Set<unknown>();
  const setI = w.setInterval;
  const clearI = w.clearInterval;
  w.setInterval = (...a: any[]) => {
    const id = setI(...a);
    intervals.add(id);
    g.intervals = intervals.size;
    return id;
  };
  w.clearInterval = (id: unknown) => {
    intervals.delete(id);
    g.intervals = intervals.size;
    return clearI(id);
  };
}

/**
 * Each of Chrome's (or the app's) processes under `root` by type, on Windows (HOR-727), from one PowerShell call:
 * private bytes (what the app's `desktop:` line and Task Manager's commit column show), the GPU's dedicated and
 * shared memory each process holds (Task Manager's "Dedicated GPU memory"), and the 3D engine's busy share, summed by
 * process type. MB and percent.
 */
function processMemoryWindows(root: number) {
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$procs = Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CommandLine,PrivatePageCount
$mine = @{ ${root} = $true }
do { $grew = $false; foreach ($p in $procs) { if (-not $mine[[int]$p.ProcessId] -and $mine[[int]$p.ParentProcessId]) { $mine[[int]$p.ProcessId] = $true; $grew = $true } } } while ($grew)
$gpu = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -Property Name,DedicatedUsage,SharedUsage
$eng = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Property Name,UtilizationPercentage
$out = foreach ($p in $procs) { if (-not $mine[[int]$p.ProcessId]) { continue }
  $id = [int]$p.ProcessId; $tag = "pid_$($id)_"
  $ded = 0; $sh = 0; foreach ($g in $gpu) { if ($g.Name.StartsWith($tag)) { $ded += [double]$g.DedicatedUsage; $sh += [double]$g.SharedUsage } }
  $busy = 0; foreach ($e in $eng) { if ($e.Name.StartsWith($tag) -and $e.Name.EndsWith('engtype_3D')) { $busy += [double]$e.UtilizationPercentage } }
  $type = 'browser'; if ($p.CommandLine -match '--type=(\\S+)') { $type = $Matches[1] }
  if ($p.CommandLine -match 'crashpad') { continue }
  [pscustomobject]@{ type = $type; priv = [double]$p.PrivatePageCount; ded = $ded; shared = $sh; busy = $busy } }
$out | ConvertTo-Json -Compress`;
  try {
    const text = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'ignore'] });
    const list = [JSON.parse(text || '[]')].flat() as { type: string; priv: number; ded: number; shared: number; busy: number }[];
    const out: Record<string, number> = {};
    const add = (key: string, value: number) => (out[key] = Math.round((out[key] ?? 0) + value));
    for (const p of list) {
      add(p.type, p.priv / 1048576);
      add(`${p.type}.gpuDedicated`, p.ded / 1048576);
      add(`${p.type}.gpuShared`, p.shared / 1048576);
      if (p.busy) add(`${p.type}.gpu3d%`, p.busy);
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Each of Chrome's processes under `root` by type (browser, gpu-process, renderer, utility), MB: macOS's
 * phys_footprint, which counts what the GPU holds in unified memory (desktop.ts's way), else RSS. The GPU process's is
 * what COPY DIAGNOSTICS' `desktop:` line calls GPU (HOR-525's reports: 1.6 and 3.3 GB).
 */
function processMemory(root: number) {
  if (process.platform === 'win32') return processMemoryWindows(root);
  const rows = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,rss=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n')
    .flatMap((line) => {
      const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line);
      return m ? [{ pid: +m[1], ppid: +m[2], rss: +m[3] / 1024, type: /--type=(\S+)/.exec(m[4])?.[1] ?? 'browser', crashpad: /crashpad/.test(m[4]) }] : [];
    });
  const mine = new Set([root]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const r of rows) if (!mine.has(r.pid) && mine.has(r.ppid)) (mine.add(r.pid), (grew = true));
  }
  const procs = rows.filter((r) => mine.has(r.pid) && !r.crashpad);
  const footprint = new Map<number, number>();
  if (process.platform === 'darwin') {
    try {
      const text = execFileSync('footprint', ['--noCategories', '-f', 'bytes', ...procs.map((p) => String(p.pid))], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      for (const [, pid, bytes] of text.matchAll(/\[(\d+)\]: \d+-bit\s+Footprint: (\d+) B/g)) footprint.set(+pid, +bytes / 1048576);
    } catch {
      // A process gone meanwhile: RSS for this sample.
    }
  }
  const out: Record<string, number> = {};
  for (const p of procs) out[p.type] = Math.round((out[p.type] ?? 0) + (footprint.get(p.pid) ?? p.rss));
  return out;
}

const resetFrames = `(() => { const f = window.__frames; f.work = []; f.gaps = []; f.draws = []; f.synced = []; f.upd = []; f.scene = []; f.steps = []; f.last = 0; f.sync = false; })()`;

/** fullscreen.ts's weak GPU: \`weak\` faint white quads over the whole screen, drawn after everything. */
const weakGpu = `(() => {
  const stage = game.app.stage;
  const proto = game.lighting.glow;
  const extra = [];
  for (let i = 0; i < ${weak}; i++) {
    const s = new proto.constructor(proto.texture.constructor.WHITE);
    s.alpha = 0.002;
    extra.push(s);
    stage.addChild(s);
  }
  game.app.ticker.add(() => { for (const s of extra) s.setSize(game.app.screen.width, game.app.screen.height); });
})()`;

/** What the world and the page hold now. */
const census = `(() => {
  const w = game.world;
  const alive = (list) => list.filter((x) => !x.dead).length;
  let stage = 0;
  let hidden = 0;
  // Drawn with a freed texture (HOR-522, smoke.ts freedDrawn): Pixi fails a frame on it and keeps a GL texture for good.
  let freed = 0;
  const walk = (o, shown = true) => {
    stage++;
    if (!o.visible) hidden++;
    const on = shown && o.visible && o.renderable;
    const t = o.texture;
    if (on && t && typeof t.destroyed === 'boolean' && (t.destroyed || t.source?.destroyed)) freed++;
    for (const c of o.children ?? []) walk(c, on);
  };
  walk(game.app.stage);
  const kinds = {};
  let labels = 0, labelsShown = 0;
  for (const p of w.pickups) {
    if (p.dead) continue;
    const kind = p.item ? 'item:' + p.item.rarity : p.kind;
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    if (p.label) { labels++; if (p.label.visible) labelsShown++; }
  }
  const textures = game.app.renderer.texture.managedTextures.filter(Boolean);
  let gpu = 0;
  for (const t of textures) gpu += (t.pixelWidth || 0) * (t.pixelHeight || 0) * 4;
  let tickers = 0;
  for (let l = game.app.ticker._head?.next; l; l = l.next) tickers++;
  // What's in the world layer, by kind, and how much of each lies well off the screen.
  const kindOf = new Map();
  for (const p of w.pickups) if (!p.dead) { kindOf.set(p.sprite, 'pickup'); if (p.label) kindOf.set(p.label, 'label'); }
  for (const c of w.corpses) if (!c.dead) kindOf.set(c.sprite, 'corpse');
  for (const e of w.enemies) if (!e.dead) kindOf.set(e.sprite, 'enemy');
  const { x: px, y: py } = w.player;
  const { halfW, halfH } = w.view;
  const layerKinds = {};
  for (const child of w.layer.children) {
    const kind = kindOf.get(child) ?? 'other';
    const off = Math.abs(child.x - px) > halfW + 150 || Math.abs(child.y - py) > halfH + 150;
    const k = layerKinds[kind] ??= { all: 0, off: 0, drawn: 0 };
    k.all++;
    if (off) k.off++;
    if (child.visible && child.renderable && child.alpha > 0) k.drawn++;
  }
  // Each kind of effect alive, and how many of them lie well (150 units) off the screen (HOR-350).
  const far = (x) => Math.abs(x.x - px) > halfW + 150 || Math.abs(x.y - py) > halfH + 150;
  const offscreen = {};
  for (const [name, list] of Object.entries({ projectiles: w.projectiles, rings: w.rings, zones: w.zones, missiles: w.missiles, hostiles: w.hostiles, enemies: w.enemies, corpses: w.corpses })) {
    let all = 0, off = 0;
    for (const x of list) if (!x.dead) { all++; if (far(x)) off++; }
    offscreen[name] = all + '/' + off;
  }
  // The batch breaks in the world layer: switches of blend mode between the sprites drawn in their drawing order, and
  // by what they are (HOR-306 found most of the draw calls are these).
  const owner = new Map(kindOf);
  for (const m of w.missiles) if (!m.dead && m.sprite) owner.set(m.sprite, 'missile');
  for (const p of w.projectiles) if (!p.dead && p.sprite) owner.set(p.sprite, 'projectile');
  for (const m of w.hostiles) if (!m.dead && m.sprite) owner.set(m.sprite, 'hostile');
  for (const z of w.zones) if (!z.dead && z.gfx) owner.set(z.gfx, 'zone');
  let blend = null, breaks = 0, leaves = 0;
  const additive = {};
  const visit = (o, mode, kind) => {
    if (!o.visible || !o.renderable || o.alpha <= 0) return;
    const m = o.blendMode && o.blendMode !== 'inherit' ? o.blendMode : mode;
    if (o.texture && !(o.children?.length)) {
      leaves++;
      if (blend !== null && m !== blend) breaks++;
      blend = m;
      if (m !== 'normal') additive[kind] = (additive[kind] ?? 0) + 1;
    }
    for (const c of o.children ?? []) visit(c, m, kind);
  };
  for (const child of w.layer.children) visit(child, 'normal', owner.get(child) ?? 'other');
  const sc = game.scenery;
  let placed = 0;
  for (const cell of sc.cells?.values?.() ?? []) placed += cell.placed?.length ?? 0;
  return {
    time: Math.round(w.time), act: w.act + 1, difficulty: w.difficulty, slots: game.build?.slots ?? 6, skills: game.build?.skills.length, passives: Object.keys(game.build?.passives ?? {}).length, farm: !!w.farm, level: game.level, state: game.state, kills: w.kills,
    enemies: alive(w.enemies), enemiesList: w.enemies.length, projectiles: alive(w.projectiles), rings: alive(w.rings),
    zones: alive(w.zones), flashes: alive(w.flashes), missiles: alive(w.missiles), hostiles: alive(w.hostiles),
    corpses: alive(w.corpses), remains: w.remains.length, timers: w.timers.length, events: w.events.length,
    pickups: alive(w.pickups), pickupsList: w.pickups.length, kinds, labels, labelsShown, gems: w.gemCount,
    layer: w.layer.children.length, layerKinds, stage, hidden, freed,
    sceneryCells: sc.cells?.size ?? null, sceneryPlaced: placed, sceneryLights: sc.lights?.size ?? null, vanishing: sc.vanishing?.length ?? null,
    textures: textures.length, textureMB: +(gpu / 1048576).toFixed(1), bankMB: +((game.bank.bytes ?? 0) / 1048576).toFixed(1),
    tickers, dom: document.getElementsByTagName('*').length, resolution: game.app.renderer.resolution,
    // Below Pixi (HOR-525): what WebGL holds, canvases, audio nodes and timers (counters()), and Pixi's GC's list.
    gl: window.__gl ? { ...window.__gl, textureMB: +(window.__gl.textureBytes / 1048576).toFixed(1), bufferMB: +(window.__gl.bufferBytes / 1048576).toFixed(1) } : null,
    gcResources: game.app.renderer.gc?._managedResources?.length ?? null,
    // The effects on screen: lights drawn this frame (of MAX_LIGHTS), notices and overhead texts up, and every effect.
    lights: game.lighting.used ?? null, notices: game.hud.notices?.items?.length ?? null,
    offscreen, blendBreaks: breaks, drawnLeaves: leaves, additive,
    effects: alive(w.projectiles) + alive(w.rings) + alive(w.zones) + alive(w.flashes) + alive(w.missiles) + alive(w.hostiles),
  };
})()`;

const gameQuery = `class=${cls}&god${firstQuery(cls)}&checkpoints${query ? `&${query}` : ''}`;
const site = target === 'chrome' ? await serveSite({ dist: await buildSite(), d2: join(ROOT, 'public', 'd2'), port: sitePort, caddyfile: join(ROOT, 'deploy', 'Caddyfile.d2survivors') }) : null;
const browser: { proc: ChildProcess; cdp: Cdp; close(): Promise<void> } = site
  ? await launch({ port, width: size.width, height: size.height, scale: size.dpr, gpu: !args.includes('--swiftshader'), args: [...site.chromeArgs, '--enable-precise-memory-info', ...(process.env.LONGRUN_CHROME_ARGS ?? '').split(' ').filter(Boolean)], name: 'longrun', headed })
  : await (async () => {
      const app = await launchApp({ userData: appData, port, query: gameQuery, binary: appExe || undefined, args: ['--enable-precise-memory-info', ...(process.env.LONGRUN_CHROME_ARGS ?? '').split(' ').filter(Boolean)] });
      return { proc: app.proc, cdp: await app.page(/^app:\/\/game\//), close: () => app.close() };
    })();
const { cdp } = browser;
/** The page's console errors and uncaught exceptions, by message (HOR-525: the reports' 'addressModeU' error). */
const pageErrors = new Map<string, number>();
const noteError = (text: string) => pageErrors.set(text.slice(0, 160), (pageErrors.get(text.slice(0, 160)) ?? 0) + 1);
cdp.on('Runtime.consoleAPICalled', (e) => {
  if (e.type === 'error') noteError(e.args.map((a: any) => a.value ?? a.description ?? '').join(' '));
});
cdp.on('Runtime.exceptionThrown', (e) => noteError(e.exceptionDetails?.exception?.description ?? e.exceptionDetails?.text ?? 'exception'));
const evaluate = <T = any>(expression: string) => cdp.evaluate<T>(expression);
async function until(expression: string, timeout = 180_000) {
  const t0 = Date.now();
  for (;;) {
    const value = await evaluate(expression).catch(() => null);
    if (value) return value;
    if (Date.now() - t0 > timeout) throw new Error(`Timed out waiting for ${expression}`);
    await sleep(200);
  }
}

/** The CPU slowed `throttle` times (on), or at full speed again. */
const slow = (on: boolean) => (throttle > 1 ? cdp.send('Emulation.setCPUThrottlingRate', { rate: on ? throttle : 1 }) : Promise.resolve());

/** Measures the frame for `seconds` (the last 2 of them synced) and takes the census. */
async function sample(label: string, seconds: number) {
  await slow(true);
  if (profile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
  }
  await evaluate(resetFrames);
  await sleep(Math.max(1, seconds - 2) * 1000);
  if (!args.includes('--no-sync')) await evaluate(`window.__frames.sync = true`);
  await sleep(2000);
  const f = await evaluate(`(() => { const f = window.__frames; f.sync = false; return { work: f.work, gaps: f.gaps, draws: f.draws, synced: f.synced, upd: f.upd, scene: f.scene, steps: f.steps }; })()`);
  // The census, the GC and the screenshot at full speed (in real mode the run goes on throttled).
  if (mode !== 'real') await slow(false);
  const cpu = profile ? (await cdp.send('Profiler.stop')).profile : null;
  const hot = cpu ? topFunctions(cpu) : null;
  // Beside the JSON, each sample's profile, for DevTools' Performance panel.
  if (cpu && opt('json', '')) writeFileSync(opt('json', '').replace(/\.json$/, '') + `-${rows.length}.cpuprofile`, JSON.stringify(cpu));
  const c = await evaluate(census);
  // A look at the screen beside the JSON (--shots), to see what the sample saw.
  if (args.includes('--shots') && opt('json', '')) {
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(opt('json', '').replace(/\.json$/, '') + `-${rows.length}.png`, Buffer.from(shot.data, 'base64'));
  }
  const before = await cdp.send('Runtime.getHeapUsage');
  await cdp.send('HeapProfiler.collectGarbage');
  const after = await cdp.send('Runtime.getHeapUsage');
  // After the GC, so detached nodes and their listeners waiting to be collected don't count.
  const dom = await cdp.send('Memory.getDOMCounters');
  const row = {
    label,
    real: Math.round((Date.now() - started) / 1000),
    fps: f.gaps.length ? +(1000 / mean(f.gaps)).toFixed(1) : 0,
    gapP95: +percentile(f.gaps, 95).toFixed(1),
    long: f.gaps.filter((g: number) => g > 33).length,
    workP50: +percentile(f.work, 50).toFixed(2),
    workP95: +percentile(f.work, 95).toFixed(2),
    workP99: +percentile(f.work, 99).toFixed(2),
    gapP50: +percentile(f.gaps, 50).toFixed(1),
    fpsP5: f.gaps.length ? +(1000 / percentile(f.gaps, 95)).toFixed(1) : 0,
    updMean: +mean(f.upd).toFixed(2),
    sceneMean: +mean(f.scene).toFixed(2),
    pixiMean: +(mean(f.work) - mean(f.upd) - mean(f.scene)).toFixed(2),
    workMean: +mean(f.work).toFixed(2),
    steps: +mean(f.steps).toFixed(2),
    syncP50: +percentile(f.synced, 50).toFixed(2),
    syncP95: +percentile(f.synced, 95).toFixed(2),
    draws: percentile(f.draws, 50),
    frames: f.work.length + f.synced.length,
    heapMB: +(before.usedSize / 1048576).toFixed(1),
    heapAfterGcMB: +(after.usedSize / 1048576).toFixed(1),
    listeners: dom.jsEventListeners,
    nodes: dom.nodes,
    procMB: processMemory(browser.proc.pid!),
    errors: [...pageErrors.values()].reduce((a, b) => a + b, 0),
    freedInits: await evaluate<number>(`window.__freedInits?.length ?? 0`),
    swaps: await evaluate<number>(`window.__swaps ?? 0`),
    ...c,
    hot,
  };
  console.log(
    `${label.padEnd(10)} [update ${row.updMean} + render ${row.sceneMean} + pixi ${row.pixiMean} = ${row.workMean} ms mean, ${row.steps} steps; gap p50 ${row.gapP50} / p95 ${row.gapP95} ms; on/off ${JSON.stringify(row.offscreen)}; ${row.blendBreaks} blend breaks of ${row.drawnLeaves} drawn, additive ${JSON.stringify(row.additive)}]`,
  );
  console.log(
    `${label.padEnd(10)} real ${String(row.real).padStart(5)}s act ${row.act} ${row.difficulty ?? ''} ${row.skills ?? ''}/${row.passives ?? ''} of ${row.slots ?? ''} t=${row.time}s L${row.level}: ${row.fps} fps, work p50 ${row.workP50} / p95 ${row.workP95} ms, synced p50 ${row.syncP50} / p95 ${row.syncP95} ms, ${row.long} long, ${row.draws} draws | heap ${row.heapMB} (${row.heapAfterGcMB} after GC) MB, tex ${row.textures} ${row.textureMB} MB, bank ${row.bankMB} MB | stage ${row.stage} layer ${row.layer} ${JSON.stringify(row.layerKinds)} | pickups ${row.pickups}/${row.pickupsList} ${JSON.stringify(row.kinds)} labels ${row.labels} (${row.labelsShown} shown) | enemies ${row.enemies}/${row.enemiesList} corpses ${row.corpses} zones ${row.zones} missiles ${row.missiles} proj ${row.projectiles} hostiles ${row.hostiles} timers ${row.timers} remains ${row.remains} effects ${row.effects} lights ${row.lights} notices ${row.notices} | scenery ${row.sceneryCells} cells ${row.sceneryPlaced} placed ${row.sceneryLights} lights | dom ${row.dom} nodes ${row.nodes} listeners ${row.listeners} tickers ${row.tickers}`,
  );
  if (row.gl) console.log(`${label.padEnd(10)} gl tex ${row.gl.textures} ${row.gl.textureMB} MB (made ${row.gl.texturesMade}), buffers ${row.gl.buffers} ${row.gl.bufferMB} MB, fbos ${row.gl.framebuffers}, rbos ${row.gl.renderbuffers} | canvases ${row.gl.canvases} audio nodes ${row.gl.audioNodes} playing ${row.gl.sourcesPlaying} timeouts ${row.gl.timeouts} intervals ${row.gl.intervals} | pixi gc ${row.gcResources} | freed drawn ${row.freed} | MB ${JSON.stringify(row.procMB)} | errors ${row.errors} | GL textures for freed sources ${row.freedInits} | gear swaps ${row.swaps}`);
  if (hot) console.log(`           hot: ${hot.map((h) => `${h.name} ${h.ms}ms`).join(', ')}`);
  return row;
}

/** The functions with the most self time in a CPU profile (ms over the sample), idle left out, GC kept. */
function topFunctions(p: { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }[]; samples: number[]; timeDeltas: number[] }, count = 14) {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const self = new Map<string, number>();
  p.samples.forEach((id, i) => {
    const frame = byId.get(id)!.callFrame;
    const file = frame.url.split('/').pop()?.split('?')[0] ?? '';
    const key = `${frame.functionName || '(anon)'}@${file}:${frame.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + (p.timeDeltas[i] ?? 0) / 1000);
  });
  return [...self.entries()]
    .filter(([k]) => !/^\((idle|program)\)/.test(k))
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([name, ms]) => ({ name, ms: Math.round(ms) }));
}

const rows: any[] = [];
const started = Date.now();
try {
  if (!headed) await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.dpr, mobile: false });
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${seededRandom.toString()})(${seed})` });
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${counters.toString()})()` });
  if (init) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
  // The app has loaded its page with the query already (D2S_QUERY): again, now that the scripts above go first.
  if (site) await cdp.send('Page.navigate', { url: `${site.game}?${gameQuery}` });
  else await cdp.send('Page.reload', {});
  if (!site) await exposeGame(cdp);
  await until(`window.game?.state === 'playing' && game.world?.monsters?.settled`);
  if (fullscreen) {
    await cdp.send('Runtime.evaluate', { expression: `document.documentElement.requestFullscreen()`, userGesture: true, awaitPromise: true });
    await sleep(1500);
  }
  console.error(`playing in ${target}${appExe ? ` (${appExe})` : ''}, ${await evaluate(`innerWidth + 'x' + innerHeight + ' @' + devicePixelRatio + ', canvas ' + game.app.canvas.width + 'x' + game.app.canvas.height + (document.fullscreenElement ? ', full screen' : '') + ', ' + (() => { const gl = game.app.renderer.gl; const i = gl.getExtension('WEBGL_debug_renderer_info'); return i ? gl.getParameter(i.UNMASKED_RENDERER_WEBGL) : '?'; })()`)}`);
  if (fromAct > 1) {
    const root = ROOT;
    const from = findCheckpoint(checkpointRoots(root), { cls, build: pick, mode: opt('checkpoint', 'god') as 'god' | 'kite', difficulty: 'normal', run: 1, act: fromAct }, sourceStamp(root));
    if (!from) throw new Error(`no Act ${fromAct} checkpoint for ${cls} ${pick} god: run the harness's kite.ts --god --pick ${pick} first`);
    for (const note of from.notes) console.error(`checkpoint: ${note}`);
    await restoreInPage((e) => evaluate(e), from.data.checkpoint);
    console.error(`from Act ${fromAct} (${from.file})`);
  }
  await evaluate(hooks);
  if (weak) await evaluate(weakGpu);
  if (swapGear) await evaluate(wardrobe);
  await evaluate(`(${driver.toString()})(${JSON.stringify({ maxMinutes: mode === 'real' ? 1e9 : minutes, keep, plan, toAct, realTime: true, ...(continueRun && { continueRun }), ...(equipGear && { equip: true, caster: !buildDef?.melee }), ...(cowLevel && { cow: true }) })}, ${decide.toString()}, ${leavingAct.toString()})`);
  // Dead past Baal goes on into the next difficulty when asked (--continue): only the driver's end ends it then.
  const over = async () => evaluate<boolean>(`window.__harness.done || ['select', 'town'].includes(game.state) || (game.state === 'dead' && !${continueRun})`);
  if (mode === 'real') {
    rows.push(await sample('start', measure));
    for (let next = every; next <= minutes * 60; next += every) {
      const wait = started + next * 1000 - Date.now() - measure * 1000;
      if (wait > 0) await sleep(wait);
      if (await over()) break;
      rows.push(await sample(`${(next / 60).toFixed(1)} min`, measure));
    }
  } else {
    // Stepped: the world runs fast and is measured in real time every `every` world seconds.
    await sleep(2000);
    rows.push(await sample('start', measure));
    await evaluate(`window.__harness.realTime = false`);
    let at = await evaluate<number>(`game.world.time`);
    for (;;) {
      at += every;
      for (;;) {
        await sleep(500);
        if (await over()) break;
        const t = await evaluate<number>(`game.world.time`);
        if (t >= at) break;
      }
      if (await over()) break;
      await evaluate(`window.__harness.realTime = true`);
      await slow(true);
      // A second for the ticker to take over (and the travel's loading screen to pass, if one is up).
      await sleep(1500);
      await until(`game.state !== 'travel'`, 60_000).catch(() => {});
      const t = await evaluate<number>(`game.world.time`);
      rows.push(await sample(`t=${Math.round(t / 60)}m`, measure));
      await evaluate(`window.__harness.realTime = false`);
    }
  }
  // Held behind Esc's menu for --pause minutes, sampled every --every seconds (HOR-525: "even when I pause").
  if (pauseMinutes > 0) {
    await until(`['playing', 'paused'].includes(game.state)`, 120_000).catch(() => {});
    await evaluate(`game.state === 'playing' && game.pause()`);
    console.error(`paused for ${pauseMinutes} min (state ${await evaluate('game.state')})`);
    const held = Date.now();
    for (let next = every; next <= pauseMinutes * 60; next += every) {
      const wait = held + next * 1000 - Date.now() - measure * 1000;
      if (wait > 0) await sleep(wait);
      rows.push(await sample(`pause ${(next / 60).toFixed(1)}m`, measure));
    }
  }
  const h = await evaluate(`({ end: window.__harness.end, error: window.__harness.error })`);
  console.error('end:', JSON.stringify(h));
  for (const [text, n] of pageErrors) console.error(`page error x${n}: ${text}`);
  const freedInits = await evaluate<any[]>(`window.__freedInits ?? []`);
  for (const f of freedInits.slice(0, 20)) console.error(`GL texture for a freed source: ${JSON.stringify(f)}`);
  if (opt('json', '')) writeFileSync(opt('json', '').replace(/\.json$/, '') + '-freed.json', JSON.stringify(freedInits, null, 1));
} finally {
  await browser.close();
  await site?.close();
}
const json = opt('json', '');
if (json) {
  mkdirSync(join(json, '..'), { recursive: true });
  writeFileSync(json, JSON.stringify({ mode, cls, pick, size, minutes, every, fromAct, rows }, null, 1));
}
