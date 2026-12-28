// What a player can paste into a reply when something goes wrong (HOR-197): the last errors and warnings the page saw,
// and the few facts that tell one machine's trouble from another's (the build, the GPU, memory, where the run was).
// Options' COPY DIAGNOSTICS puts it on the clipboard. Nothing here leaves the page on its own.
//
// It also holds the two helpers that keep a failure in one part of a load from taking the rest down with it: attempt
// (a step that may throw) and settled (a load that may throw or reject), both of which note what went wrong and go on.

import { onlineBuild } from './online/config.ts';
import { ownStorageFunctions } from './previewStorage.ts';

export type DiagLevel = 'error' | 'warn' | 'note';

export interface DiagEntry {
  /** Seconds since the page opened. */
  at: number;
  level: DiagLevel;
  text: string;
  /** How many times in a row it came (an error every frame is one line, not the whole buffer). */
  count: number;
}

/** The last `size` errors, warnings and notes, oldest first. */
export class DiagLog {
  private items: DiagEntry[] = [];
  readonly size: number;
  constructor(size = 40) {
    this.size = size;
  }

  add(level: DiagLevel, text: string, at: number) {
    const clipped = text.length > 400 ? `${text.slice(0, 400)}…` : text;
    const last = this.items.at(-1);
    if (last && last.level === level && last.text === clipped) {
      last.count++;
      last.at = at;
      return;
    }
    this.items.push({ at, level, text: clipped, count: 1 });
    if (this.items.length > this.size) this.items.splice(0, this.items.length - this.size);
  }

  get entries(): readonly DiagEntry[] {
    return this.items;
  }

  clear() {
    this.items = [];
  }
}

/** An error, or whatever was thrown, as one line: its message and the first frame of its stack. */
export function describe(error: unknown): string {
  if (error instanceof Error) {
    const frame = error.stack
      ?.split('\n')
      .map((line) => line.trim())
      .find((line) => line.startsWith('at '));
    return `${error.name}: ${error.message}${frame ? ` (${frame.slice(3)})` : ''}`;
  }
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The text COPY DIAGNOSTICS copies: the facts, one a line, then the log, newest last. */
export function formatReport(facts: [string, string][], entries: readonly DiagEntry[]): string {
  const lines = ['D2 Survivors diagnostics', ...facts.map(([key, value]) => `${key}: ${value}`), '', entries.length ? 'Last errors and warnings:' : 'No errors or warnings.'];
  for (const e of entries) lines.push(`[${clock(e.at)}] ${e.level}: ${e.text}${e.count > 1 ? ` (x${e.count})` : ''}`);
  return lines.join('\n');
}

const now = () => (typeof performance === 'undefined' ? 0 : performance.now() / 1000);

type Scope = Record<string, unknown> & {
  WeakMap?: typeof WeakMap;
  Storage?: typeof Storage;
  CanvasRenderingContext2D?: typeof CanvasRenderingContext2D;
  EventTarget?: typeof EventTarget;
};

/** Built-ins the game never replaces (but the beta's storage, ownStorageFunctions), by the name the report gives them. */
const BUILT_INS: [string, (scope: Scope) => unknown][] = [
  ['WeakMap.get', (s) => s.WeakMap?.prototype.get],
  ['Storage.setItem', (s) => s.Storage?.prototype.setItem],
  ['drawImage', (s) => s.CanvasRenderingContext2D?.prototype.drawImage],
  ['putImageData', (s) => s.CanvasRenderingContext2D?.prototype.putImageData],
  ['addEventListener', (s) => s.EventTarget?.prototype.addEventListener],
  ['requestAnimationFrame', (s) => s.requestAnimationFrame],
  ['devicePixelRatio', (s) => Object.getOwnPropertyDescriptor(s, 'devicePixelRatio')?.get],
];

const isNative = (fn: unknown) => typeof fn !== 'function' || /\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(fn));

/** The built-ins in BUILT_INS no longer the browser's own (but the beta's storage's), by name. */
function replacedBuiltIns(scope: Scope): string[] {
  return BUILT_INS.filter(([, read]) => {
    try {
      const fn = read(scope);
      return !isNative(fn) && !ownStorageFunctions.has(fn as object);
    } catch {
      return false;
    }
  }).map(([name]) => name);
}

/** Hosts whose scripts the game's own page loads: Turnstile's (online/turnstile.ts) and the website's Umami. */
const OWN_SCRIPT_HOSTS = new Set(['challenges.cloudflare.com', 'analytics.example']);

/**
 * The page's script files the game never loads (HOR-9107), by file name: `script:ranked-game.js` for another app's
 * copy of the game that adds its own (another app's). The game's own come from its
 * bundle's assets/ on its own host (Vite's /src/ and /@vite/ in development), or OWN_SCRIPT_HOSTS; inline scripts have no
 * file and aren't named. Never throws: a page it can't read names none.
 */
function foreignScriptFiles(scope: Scope): string[] {
  const doc = scope.document as { scripts?: ArrayLike<{ src?: string }>; location?: { href?: string } } | undefined;
  const here = (scope.location as { href?: string } | undefined)?.href ?? doc?.location?.href;
  if (!doc?.scripts || !here) return [];
  const home = new URL(here);
  const names: string[] = [];
  for (const { src } of Array.from(doc.scripts)) {
    if (!src) continue;
    try {
      const url = new URL(src, home);
      const own = url.host === home.host && url.protocol === home.protocol && (url.pathname.includes('/assets/') || /^\/(src|@vite|@id|node_modules)\//.test(url.pathname));
      if (own || OWN_SCRIPT_HOSTS.has(url.host)) continue;
      const file = (url.pathname.split('/').pop() || url.host).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 32);
      const name = `script:${file || 'unnamed'}`;
      if (!names.includes(name)) names.push(name);
    } catch {
      // A src that isn't a URL names nothing.
    }
  }
  return names;
}

/**
 * outsideScripts as short names, for a run start's integrity note (integrityNote): `d2_zh` (with its version,
 * `d2_zh:V68`) for the bookmarklet, then each built-in replaced (`Storage.setItem`, `drawImage`), then each script file
 * the game's page never loads (`script:ranked-game.js`, HOR-9107); empty for none.
 */
export function outsideScriptNames(scope: Scope = globalThis as unknown as Scope): string[] {
  const version = typeof scope.__D2ZH_VERSION === 'string' ? scope.__D2ZH_VERSION.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 16) : '';
  let files: string[] = [];
  try {
    files = foreignScriptFiles(scope);
  } catch {
    // Nothing said of the page's files rather than nothing at all.
  }
  return [...(scope.__D2ZH ? [version ? `d2_zh:${version}` : 'd2_zh'] : []), ...replacedBuiltIns(scope), ...files];
}

/**
 * What an outside script loaded into the page has changed, or null (HOR-4307): the Traditional Chinese bookmarklet
 * (d2_zh.js, its `__D2ZH` global and its version) both phones that couldn't steer on 20261028.2 had, which replaces
 * WeakMap's get to find the hero and edit her, the canvas's drawing, localStorage's writes and, in its low performance
 * mode, devicePixelRatio; and any built-in in BUILT_INS no longer the browser's own, whoever replaced it, but for the
 * beta's own storage (previewStorage.ts, HOR-8284): its setItem is the game's, though an outside script's wrapping of it
 * is still named. `scope` is the page's globalThis, or a test's.
 */
export function outsideScripts(scope: Scope = globalThis as unknown as Scope): string | null {
  const replaced = replacedBuiltIns(scope);
  const version = scope.__D2ZH_VERSION;
  const bookmarklet = scope.__D2ZH ? `the d2_zh.js bookmarklet${typeof version === 'string' ? ` ${version}` : ''}` : null;
  const parts = [bookmarklet, replaced.length ? `replaced ${replaced.join(', ')}` : null].filter(Boolean);
  return parts.length ? parts.join('; ') : null;
}

/**
 * Whether WebGL's renderer string names a renderer that draws on the CPU: Chromium's SwiftShader, Windows' Basic Render
 * Driver (WARP, what a PC without a working graphics driver has), Mesa's llvmpipe and softpipe, Apple's software
 * renderer. Every frame then costs many times what the GPU would take (HOR-306).
 */
export function isSoftwareRenderer(renderer: string) {
  return /swiftshader|basic render driver|llvmpipe|lavapipe|softpipe|software renderer|software rasterizer/i.test(renderer);
}

/** The page's log, and the facts others add (the renderer's GPU, the run's act) as they become known. */
export const diagnostics = {
  log: new DiagLog(),
  facts: new Map<string, () => string | null>(),
  /** The game draws on the CPU (no WebGL, or isSoftwareRenderer's; display.ts sets it): Options says so (HOR-306). */
  software: false,
  note(level: DiagLevel, text: string) {
    this.log.add(level, text, now());
  },
  /** A fact read when the report is made (`read` returns null to leave it out). */
  fact(key: string, read: () => string | null) {
    this.facts.set(key, read);
  },
  report() {
    const facts: [string, string][] = [];
    for (const [key, read] of this.facts) {
      let value: string | null;
      try {
        value = read();
      } catch (error) {
        value = `? (${describe(error)})`;
      }
      if (value !== null) facts.push([key, value]);
    }
    return formatReport(facts, this.log.entries);
  },
};

/** Notes `error` as having happened in `where`, and logs it to the console as before. */
export function noteError(where: string, error: unknown) {
  diagnostics.note('error', `${where}: ${describe(error)}`);
  echoing = true;
  try {
    console.error(`[${where}]`, error);
  } finally {
    echoing = false;
  }
}

/** True while noteError writes to the console, so the console's own hook doesn't note it twice. */
let echoing = false;

/** Runs a step that may throw: what it returns, or undefined once its error is noted. */
export function attempt<T>(where: string, step: () => T): T | undefined {
  try {
    return step();
  } catch (error) {
    noteError(where, error);
    return undefined;
  }
}

/**
 * A ticker listener that can't stop the ticker (HOR-1246). Pixi's ticker asks for its next frame only after every
 * listener has run, so one that throws stops the game loop for good, the screen frozen on its last frame (HOR-197). This
 * one notes its error and lets the frame go on; an error that repeats frame after frame is noted once, until it changes
 * or stops, as the game's own frame does (Game.ts).
 */
export function guarded<A extends unknown[]>(where: string, listener: (...args: A) => void): (...args: A) => void {
  let last: string | null = null;
  return (...args: A) => {
    try {
      listener(...args);
      last = null;
    } catch (error) {
      const text = describe(error);
      if (text !== last) noteError(where, error);
      last = text;
    }
  };
}

/** Starts a load that may throw or reject: a promise that resolves either way, once its error is noted. */
export function settled(where: string, load: () => unknown): Promise<void> {
  try {
    return Promise.resolve(load()).then(
      () => undefined,
      (error) => noteError(where, error),
    );
  } catch (error) {
    noteError(where, error);
    return Promise.resolve();
  }
}

/** Resolves once `promise` settles, or after `ms` whatever it's doing; never rejects. */
export function within(promise: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)));
  return Promise.race([promise.then(() => undefined, () => undefined), limit]).finally(() => clearTimeout(timer));
}

/**
 * What `promise` gives, or null once it rejects or `ms` have gone by first; either is noted under `where`, with what
 * `pending` says was still loading (HOR-6360). Never rejects: for a load the screen waits on, which must not hold it for
 * good (HOR-2699).
 */
export function loadedWithin<T>(where: string, promise: Promise<T>, ms: number, pending?: () => string): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      const still = pending?.();
      diagnostics.note('warn', `${where}: not loaded after ${Math.round(ms / 1000)} s${still ? ` (still loading: ${still})` : ''}`);
      resolve(null);
    }, ms);
  });
  const loaded = promise.then(
    (value) => value,
    (error) => {
      noteError(where, error);
      return null;
    },
  );
  return Promise.race([loaded, limit]).finally(() => clearTimeout(timer));
}

const MB = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;

/**
 * Starts listening (main.ts, first thing): uncaught errors, unhandled rejections and the console's errors and warnings
 * go into the log, and the facts every report has (the build, the app, the screen, memory) are added.
 */
export function installDiagnostics(build: string) {
  addEventListener('error', (e) => diagnostics.note('error', e.error ? describe(e.error) : `${e.message} (${e.filename}:${e.lineno})`));
  addEventListener('unhandledrejection', (e) => diagnostics.note('error', `unhandled: ${describe(e.reason)}`));
  for (const level of ['error', 'warn'] as const) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      if (!echoing) diagnostics.note(level, args.map((a) => (typeof a === 'string' ? a : describe(a))).join(' '));
      original(...args);
    };
  }
  diagnostics.fact('build', () => build.replace(/^Build /, ''));
  diagnostics.fact('app', () => (location.protocol === 'app:' ? 'desktop' : `web (${location.host})`));
  diagnostics.fact('browser', () => navigator.userAgent);
  diagnostics.fact('screen', () => `${innerWidth}x${innerHeight} @${devicePixelRatio}x (${screen.width}x${screen.height})`);
  diagnostics.fact('memory', () => {
    const heap = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
    const device = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const parts = [heap ? `heap ${MB(heap.usedJSHeapSize)} of ${MB(heap.jsHeapSizeLimit)}` : null, device ? `device ${device} GB` : null].filter(Boolean);
    return parts.length ? parts.join(', ') : null;
  });
  diagnostics.fact('uptime', () => clock(now()));
  // An outside script in the page, which the game's own code can't account for (HOR-4307).
  diagnostics.fact('page', () => outsideScripts());
  installDesktopFacts();
  // The report a test drives the page for (dev builds): window.diagnostics.report().
  if (import.meta.env?.DEV) Object.assign(globalThis, { diagnostics });
}

/** desktop/api.ts's DesktopFacts: what the desktop app's main process knows (HOR-466). */
export interface DesktopFacts {
  memory: Record<string, { now: number; peak: number }>;
  gpu: Record<string, string>;
  gone: { type: string; reason: string; exitCode: number; atSeconds: number }[];
  /** The app's check of its own app.asar (desktop/asarIntegrity.ts describeAsar, HOR-4054): "ok", "unreadable (app.asar: EBUSY)". */
  asar?: string;
  data: { app?: string; audio?: string; at?: string; leftOut?: string[]; install?: string } | null;
}

/**
 * The desktop line: each process's memory now and at its peak (MB), whether WebGL and compositing are still on the
 * GPU, the processes that went away, how the game files were extracted, and its check of its own app.asar.
 */
export function formatDesktop(facts: DesktopFacts) {
  const memory = Object.entries(facts.memory)
    .map(([kind, m]) => `${kind} ${m.now} MB (peak ${m.peak})`)
    .join(', ');
  const gpu = Object.entries(facts.gpu)
    .map(([name, state]) => `${name.replace('gpu_', '')} ${state}`)
    .join(', ');
  const gone = facts.gone.length ? facts.gone.map((g) => `${g.type} ${g.reason} (${g.exitCode}) at ${clock(g.atSeconds)}`).join(', ') : 'none';
  // The files it left out for not decoding (HOR-2747): what plays without its art or sound.
  const left = facts.data?.leftOut?.length ? `; left out ${facts.data.leftOut.join(', ')}` : '';
  // What it was extracted from (HOR-5682): D2R, or classic with its heroes' MPQs' sizes.
  const from = facts.data?.install ? ` from ${facts.data.install}` : '';
  const data = facts.data ? `extracted by ${facts.data.app}${from}, audio ${facts.data.audio}${left}` : 'unknown';
  // Its check of its own app.asar (HOR-4054): a run from a patched one is refused; an unreadable one's isn't marked.
  const asar = facts.asar ? `; app.asar ${facts.asar}` : '';
  return `memory ${memory}; GPU ${gpu}; processes gone: ${gone}; data ${data}${asar}`;
}

/** The desktop app's bridge to its main process (desktop/preload.ts), or none on the website. */
const desktopApp = () => (globalThis as { d2app?: { facts(): Promise<DesktopFacts> } }).d2app ?? null;
let desktopFacts: string | null = null;

/**
 * A run start's integrity note (online/src/integrity.ts): the app's app.asar check's word, the page's outside scripts.
 * `foreign` (HOR-9107): the page runs in another app's copy of the game, whose runs the server replays nothing of.
 */
export interface IntegrityNote {
  asar: 'ok' | 'patched' | 'unknown' | 'foreign';
  page: string[];
}

/** The app.asar check's word as the main process last said it (asarWord); null till it has said one. */
let asarSeen: IntegrityNote['asar'] | null = null;

/**
 * DesktopFacts' asar line (desktop/asarIntegrity.ts describeAsar) as the note's word: `ok`, `patched`, `unknown` for an
 * unreadable one; null for the check not done yet ('?') or no line at all. HOR-9107: `foreign` for another app's
 * (`foreign (executable electron)`), and for Electron running a folder (`unpackaged`) on any `build` but our own
 * development's ("dev", onlineBuild: a release's page run from a folder is another app's copy of it).
 */
export function asarWord(line: string | undefined, build: string = onlineBuild()): IntegrityNote['asar'] | null {
  if (!line || line === '?') return null;
  if (line === 'unpackaged') return build === 'dev' ? 'ok' : 'foreign';
  return line === 'ok' ? 'ok' : line.startsWith('patched') ? 'patched' : line.startsWith('foreign') ? 'foreign' : 'unknown';
}

/**
 * The integrity note a run start sends (src/game/online/run.ts ticket), from what the page already knows: the desktop
 * app's check of its own app.asar, as its main process last said it (read again in the background, one call, only till
 * it has said one), and outsideScriptNames. The website's is `unknown`. A signal for a moderator alone: it never blocks
 * or changes play, the player is never shown it, and the server refuses a run for
 * one word alone, `foreign` (another app's copy of the game: HOR-9404).
 */
export function integrityNote(scope: Scope = globalThis as unknown as Scope): IntegrityNote {
  if (asarSeen === null && desktopApp()) void refreshDesktop();
  let page: string[] = [];
  try {
    page = outsideScriptNames(scope).slice(0, 12);
  } catch {
    // Nothing said of the page rather than a start held up.
  }
  return { asar: asarSeen ?? 'unknown', page };
}

/** For tests: the word as if the main process had said it. */
export function _setAsarSeen(word: IntegrityNote['asar'] | null) {
  asarSeen = word;
}

/** Reads the desktop app's facts again (at most a second's wait); nothing on the website. */
async function refreshDesktop() {
  const bridge = desktopApp();
  if (!bridge) return;
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const facts = await Promise.race([bridge.facts(), new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), 1000)))]);
    clearTimeout(timer);
    if (facts) {
      desktopFacts = formatDesktop(facts);
      asarSeen = asarWord(facts.asar) ?? asarSeen;
    }
  } catch (error) {
    desktopFacts = `? (${describe(error)})`;
  }
}

/** The desktop app's facts line, read from its main process when the report is copied (HOR-466). */
export function installDesktopFacts() {
  if (!desktopApp()) return;
  diagnostics.fact('desktop', () => desktopFacts);
  void refreshDesktop();
}

/** The COPY DIAGNOSTICS text, the desktop app's main process asked first (the website has nothing to wait for). */
export async function diagnosticsReport(): Promise<string> {
  if (desktopApp()) await refreshDesktop();
  return diagnostics.report();
}

/** Puts the report on the clipboard; true once it's there. */
export async function copyDiagnostics(): Promise<boolean> {
  const text = await diagnosticsReport();
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // An older browser, or a page without the clipboard permission: the old way, through a selected textarea.
    const area = document.createElement('textarea');
    area.value = text;
    Object.assign(area.style, { position: 'fixed', opacity: '0', pointerEvents: 'none' });
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}
