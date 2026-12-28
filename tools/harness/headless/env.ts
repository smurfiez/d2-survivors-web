/**
 * What the game's modules ask of a browser, for Node (HOR-513, the headless harness): enough of `window`, `document`,
 * the canvas, images and `fetch` for Game to build its world and step it, with nothing drawn.
 *
 * - **Files.** `fetch` of a page-relative URL reads public/ from disk, synchronously, so a load is done in a few
 *   microtasks: no real I/O is ever pending while the clock below moves on. Sounds answer 404 (the game plays silent).
 * - **Images.** Only a PNG's size is read (its IHDR): a texture is the right size and holds no pixels. Frame counts and
 *   anchors come from the JSON manifests, as in the browser.
 * - **Time.** setTimeout, setInterval, requestAnimationFrame and performance.now run on a virtual clock that jumps to
 *   the next timer whenever nothing else is left to do (`pump`), so a fade between acts, the driver's sleeps and a
 *   loading screen's polls cost no real time.
 * - **The DOM.** Elements are inert stand-ins that keep what's set on them; `document` and `window` dispatch events,
 *   a key pressed on the document bubbling to the window as a browser's does.
 *
 * Install it before any game module loads (config.ts reads location and matchMedia as it loads). Installed again with
 * the clock reset (resetClock), it's a new page: a new window's events, document and storage.
 */
import { appendFileSync, closeSync, openSync, readFileSync, readSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The folder a page's files come from: the checkout's public/, or `D2S_PUBLIC_DIR` where the process is given one (the
 * replay service's sim pack, unpacked: HOR-7090, tools/replay/). `D2S_FETCH_LOG` names a file each fetched path is added
 * to, a line each (what a sim pack must hold: tools/replay/pack.ts).
 */
export function publicDir(root: string) {
  return process.env.D2S_PUBLIC_DIR || join(root, 'public');
}

/**
 * The file a page's path (`/d2/units.json`) reads: under publicDir, but a `/d2/` path under `D2S_D2_DIR` where the
 * process is given one (HOR-8447: the desktop app's replay reads the player's extraction where it lies, the kit's own
 * files in place, so nothing is copied or linked, and nothing is ever removed). Unset (the box, the harness): unchanged.
 */
export function publicFile(root: string, pathname: string) {
  const d2 = process.env.D2S_D2_DIR;
  return d2 && pathname.startsWith('/d2/') ? join(d2, pathname.slice('/d2/'.length)) : join(publicDir(root), pathname);
}

/** A stand-in for any DOM object: whatever is read off it is another, whatever is set on it is kept, calls do nothing. */
export function inert(proto: object | null = null): any {
  const store = new Map<PropertyKey, unknown>();
  const target = function () {};
  return new Proxy(target, {
    get(_, key) {
      if (store.has(key)) return store.get(key);
      if (key === Symbol.toPrimitive) return (hint: string) => (hint === 'string' ? '' : 0);
      if (key === 'then' || key === Symbol.iterator || key === Symbol.asyncIterator) return undefined;
      if (key === 'toString') return () => '';
      if (key === 'length' || key === 'width' || key === 'height' || key === 'offsetWidth' || key === 'offsetHeight') return 0;
      if (key === 'hidden' || key === 'matches' || key === 'checked' || key === 'open') return false;
      const value = inert();
      store.set(key, value);
      return value;
    },
    set(_, key, value) {
      store.set(key, value);
      return true;
    },
    apply: () => inert(),
    construct: () => inert(),
    getPrototypeOf: (t) => proto ?? Object.getPrototypeOf(t),
  });
}

/** A 2d context that measures text as 0.6 em a character and draws nothing. */
function context2d(canvas: any) {
  const ctx = inert();
  ctx.canvas = canvas;
  ctx.measureText = (text: string) => {
    const size = Number(/(\d+(?:\.\d+)?)px/.exec(String(ctx.font ?? ''))?.[1] ?? 10);
    return { width: String(text).length * size * 0.6, actualBoundingBoxAscent: size * 0.8, actualBoundingBoxDescent: size * 0.2, fontBoundingBoxAscent: size * 0.8, fontBoundingBoxDescent: size * 0.2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: String(text).length * size * 0.6 };
  };
  ctx.getImageData = (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(0, w * h * 4)) });
  ctx.createImageData = (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(0, w * h * 4)) });
  ctx.getTransform = () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  return ctx;
}

/** Element classes the game and Pixi test `instanceof` against. */
const ELEMENT_CLASSES: Record<string, any> = {};

/**
 * What the document's own body, head and html are made as: they come before the page's element classes, so they're
 * none of them. They took the last page's, as their class was then, and so held its window, its listeners and its whole
 * game: a process kept every page it had played, about 35 MB each (HOR-7535). This class is the process's, not a page's.
 */
class Earlier {}
const EARLIER = { any: Earlier };

function element(tag: string, made = ELEMENT_CLASSES): any {
  const el = inert((tag === 'canvas' ? made.canvas : tag === 'img' ? made.img : made.any)?.prototype ?? null);
  const classes = new Set<string>();
  const children: any[] = [];
  el.tagName = tag.toUpperCase();
  el.nodeName = el.tagName;
  el.style = inert();
  el.dataset = {};
  el.children = children;
  el.childNodes = children;
  el.classList = { add: (...c: string[]) => c.forEach((x) => classes.add(x)), remove: (...c: string[]) => c.forEach((x) => classes.delete(x)), toggle: (c: string, on?: boolean) => ((on ?? !classes.has(c)) ? classes.add(c) : classes.delete(c), classes.has(c)), contains: (c: string) => classes.has(c) };
  el.append = el.appendChild = (...nodes: any[]) => (children.push(...nodes), nodes[0]);
  el.prepend = (...nodes: any[]) => children.unshift(...nodes);
  el.remove = () => {};
  el.removeChild = (n: any) => n;
  el.replaceChildren = (...nodes: any[]) => children.splice(0, children.length, ...nodes);
  el.querySelector = () => null;
  el.querySelectorAll = () => [];
  el.getAttribute = () => null;
  el.hasAttribute = () => false;
  el.contains = () => false;
  el.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 });
  el.addEventListener = () => {};
  el.removeEventListener = () => {};
  // A click runs the element's onclick, as a browser's does (HOR-7724): the game closes the character screen by clicking
  // its close button (hud.ts closeCharacter, for the hireling's panel to open in its place), and a replay whose click did
  // nothing kept the hero's screen up, never opened his, and failed the run's next move on his doll.
  el.onclick = null;
  el.click = () => {
    const handler = el.onclick;
    if (typeof handler === 'function') handler.call(el, { type: 'click', target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} });
  };
  el.textContent = '';
  el.innerHTML = '';
  // Read by Pixi as "is this an options object?": an element has neither.
  el.resource = undefined;
  el.source = undefined;
  if (tag === 'canvas') {
    el.width = 300;
    el.height = 150;
    const ctx = context2d(el);
    el.getContext = (kind: string) => (kind === '2d' ? ctx : null);
    el.toDataURL = () => 'data:,';
  }
  return el;
}

/** The size of the PNG at `file` (its IHDR), or null. */
export function pngSize(file: string) {
  if (!existsSync(file)) return null;
  const fd = openSync(file, 'r');
  try {
    const head = Buffer.alloc(24);
    readSync(fd, head, 0, 24, 0);
    return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
  } finally {
    closeSync(fd);
  }
}

/** An ImageBitmap with no pixels: the game tests `instanceof ImageBitmap` (sprites.ts cutOutFrame, fitSource). */
class HeadlessBitmap {
  width = 0;
  height = 0;
  close() {}
}

/** An image of `width` × `height`, as createImageBitmap would give: no pixels. */
export function bitmap(width: number, height: number) {
  return Object.assign(new HeadlessBitmap(), { width, height });
}

// ---- The virtual clock ----
interface Timer {
  id: number;
  at: number;
  seq: number;
  fn: (...a: unknown[]) => void;
  args: unknown[];
  every: number | null;
}
const timers = new Map<number, Timer>();
let now = 0;
let nextId = 1;
let seq = 0;
const real = { setTimeout: globalThis.setTimeout, setImmediate: globalThis.setImmediate, clearTimeout: globalThis.clearTimeout, now: performance.now.bind(performance) };

let loadingModules = false;
/** Whether the game's modules are evaluating (boot.ts): the page's clock stands still, so a late file waits in real time. */
export function modulesLoading(on: boolean) {
  loadingModules = on;
}

/** Virtual milliseconds since the environment went in. */
export const clock = () => now;

/** The clock back to 0 with no timers, for the next run in the same process (boot.ts). */
export function resetClock() {
  timers.clear();
  now = 0;
  nextId = 1;
  seq = 0;
}

function addTimer(fn: (...a: unknown[]) => void, ms: number, args: unknown[], every: boolean) {
  const id = nextId++;
  const delay = Math.max(0, Number(ms) || 0);
  timers.set(id, { id, at: now + delay, seq: seq++, fn, args, every: every ? Math.max(1, delay) : null });
  return id;
}

/** The next timer due, earliest first, then in the order set. */
function nextTimer() {
  let best: Timer | null = null;
  for (const t of timers.values()) if (!best || t.at < best.at || (t.at === best.at && t.seq < best.seq)) best = t;
  return best;
}

/**
 * Real time: the virtual clock never runs ahead of the real one (`pace(true)`), as a page against a real server must
 * play (tools/replay/onlinePlay.ts, HOR-7090: the server checks a run's game time against its own clock). Off by
 * default: the clock jumps to the next timer.
 */
let paced: { real: number; virtual: number } | null = null;
export function pace(on: boolean) {
  paced = on ? { real: real.now(), virtual: now } : null;
}

/** Lets every promise settle (a real macrotask turn), then runs the next timer, the clock moved on to it. */
export async function step(): Promise<boolean> {
  await new Promise((r) => real.setImmediate(r));
  const t = nextTimer();
  if (!t) return false;
  // Read once: the run's end can turn the pace off while this waits (HOR-7457: a paced hero's death threw here).
  const p = paced;
  if (p) {
    const wait = t.at - p.virtual - (real.now() - p.real);
    if (wait > 0) await new Promise((r) => real.setTimeout(r, Math.min(wait, 50)));
    if (t.at - p.virtual > real.now() - p.real) return true;
  }
  now = Math.max(now, t.at);
  if (t.every) {
    t.at = now + t.every;
    t.seq = seq++;
  } else timers.delete(t.id);
  t.fn(...t.args);
  return true;
}

/**
 * A hold on the page's clock (HOR-8447: the desktop app pauses its replay of another player's run while the player's
 * own frames slow, tools/replay/kitWorker.ts): while it answers a promise the pump waits it out in real time and fires
 * nothing, so the page stands still as on a machine that's merely slower. None set (the box, the harness): unchanged.
 */
let hold: (() => Promise<void> | null) | null = null;
export function holdClock(h: (() => Promise<void> | null) | null) {
  hold = h;
}

/** Steps the clock until `done()` or nothing is left to run. */
export async function pump(done: () => boolean) {
  while (!done()) {
    const held = hold?.();
    if (held) await held;
    if (!(await step())) await new Promise((r) => real.setImmediate(r));
  }
}

/**
 * An EventTarget whose removeEventListener takes `true` for a capturing listener, as a browser's does: Node 22's reads
 * only `{ capture }`, so a screen's key listener stayed on after the screen had gone.
 */
function eventTarget(): EventTarget {
  const target = new EventTarget();
  const remove = target.removeEventListener.bind(target);
  target.removeEventListener = (type, listener, options) => remove(type, listener, typeof options === 'boolean' ? { capture: options } : options);
  return target;
}

// ---- Install ----
export function installEnv({ root, url, width = 1280, height = 720 }: { root: string; url: string; width?: number; height?: number }) {
  const g = globalThis as any;
  const win = eventTarget();
  const doc = eventTarget();
  for (const name of ['addEventListener', 'removeEventListener'] as const) g[name] = (win as any)[name].bind(win);
  g.dispatchEvent = (e: Event) => win.dispatchEvent(e);
  g.window = g;
  g.self = g;
  g.innerWidth = width;
  g.innerHeight = height;
  g.devicePixelRatio = 1;
  g.screen = { width, height, orientation: { type: 'landscape-primary', angle: 0, addEventListener() {} } };
  g.visualViewport = { width, height, scale: 1, offsetTop: 0, offsetLeft: 0, addEventListener() {} };
  g.location = new URL(url);
  g.history = { replaceState() {}, pushState() {} };
  g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const items = new Map<string, string>();
  const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, String(v)), removeItem: (k: string) => void items.delete(k), clear: () => items.clear(), key: (i: number) => [...items.keys()][i] ?? null, get length() { return items.size; } };
  Object.defineProperty(g, 'localStorage', { value: storage, configurable: true, writable: true });
  Object.defineProperty(g, 'sessionStorage', { value: { ...storage }, configurable: true, writable: true });
  Object.defineProperty(g, 'navigator', { value: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140 headless-harness', language: 'en-US', languages: ['en-US'], maxTouchPoints: 0, hardwareConcurrency: 4, platform: 'Linux x86_64', locks: undefined, serviceWorker: undefined, getGamepads: () => [] }, configurable: true, writable: true });

  const body = element('body', EARLIER);
  const document: any = {
    body,
    head: element('head', EARLIER),
    documentElement: element('html', EARLIER),
    hidden: false,
    visibilityState: 'visible',
    readyState: 'complete',
    fullscreenElement: null,
    fonts: { load: async () => [], ready: Promise.resolve(), add() {}, check: () => true, addEventListener() {} },
    createElement: (tag: string) => element(String(tag).toLowerCase()),
    createElementNS: (_ns: string, tag: string) => element(String(tag).toLowerCase()),
    createTextNode: (text: string) => ({ textContent: text }),
    createDocumentFragment: () => element('fragment'),
    getElementById: (id: string) => {
      const el = element('div');
      el.id = id;
      return el;
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    elementFromPoint: () => null,
    elementsFromPoint: () => [],
    addEventListener: doc.addEventListener.bind(doc),
    removeEventListener: doc.removeEventListener.bind(doc),
    // A key pressed on the document bubbles to the window, as a browser's does.
    dispatchEvent: (e: Event) => {
      const result = doc.dispatchEvent(e);
      if (e.bubbles && !(e as any).cancelBubble) win.dispatchEvent(e);
      return result && !e.defaultPrevented;
    },
  };
  g.document = document;
  g.HTMLElement = class {};
  g.HTMLCanvasElement = class extends g.HTMLElement {};
  g.HTMLImageElement = class extends g.HTMLElement {};
  ELEMENT_CLASSES.any = g.HTMLElement;
  ELEMENT_CLASSES.canvas = g.HTMLCanvasElement;
  ELEMENT_CLASSES.img = g.HTMLImageElement;
  g.HTMLVideoElement = class {};
  g.Image = class {
    width = 0;
    height = 0;
    onload: any = null;
    onerror: any = null;
    set src(_v: string) {
      setTimeout(() => this.onerror?.(new Event('error')), 0);
    }
    decode() {
      return Promise.reject(new Error('no images headless'));
    }
  };
  g.ImageData = class {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    constructor(data: Uint8ClampedArray, width: number, height: number) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  };
  g.OffscreenCanvas = class {
    width: number;
    height: number;
    constructor(w: number, h: number) {
      this.width = w;
      this.height = h;
    }
    getContext() {
      return context2d(this);
    }
  };
  g.KeyboardEvent = class KeyboardEvent extends Event {
    key: string;
    code: string;
    repeat: boolean;
    shiftKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    metaKey: boolean;
    constructor(type: string, init: any = {}) {
      super(type, init);
      // Stamped on the page's clock, as a browser stamps its events on its own: the HUD takes only keys pressed after its
      // screen opened, by performance.now(), the virtual clock here (keyRoute.ts). Node's Event stamps its real uptime, so
      // once a page's waits had run its clock past that, every key was pressed "before" the screen opened (23 Oct:
      // careers and climbs stuck on the level-up screen under load).
      Object.defineProperty(this, 'timeStamp', { value: now, enumerable: true });
      this.key = init.key ?? '';
      this.code = init.code ?? '';
      this.repeat = !!init.repeat;
      this.shiftKey = !!init.shiftKey;
      this.ctrlKey = !!init.ctrlKey;
      this.altKey = !!init.altKey;
      this.metaKey = !!init.metaKey;
    }
  };
  g.PointerEvent = class extends Event {};
  g.MouseEvent = class extends Event {};
  g.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  g.IntersectionObserver = g.ResizeObserver;
  g.MutationObserver = g.ResizeObserver;
  g.getComputedStyle = () => inert();
  g.CSS = { supports: () => false, escape: (s: string) => s };
  g.ImageBitmap = HeadlessBitmap;
  g.createImageBitmap = async (source: any, ...rest: any[]) => {
    if (typeof rest[0] === 'number') return bitmap(rest[2], rest[3]);
    const resize = rest[0];
    if (resize?.resizeWidth) return bitmap(resize.resizeWidth, resize.resizeHeight);
    return bitmap(source?.__png?.width ?? source?.width ?? 1, source?.__png?.height ?? source?.height ?? 1);
  };

  // Files: public/ from disk, at once.
  const fetchLog = process.env.D2S_FETCH_LOG;
  const notFound = () => ({ ok: false, status: 404, json: async () => null, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), blob: async () => ({ size: 0 }) });
  // D2S_FILE_LATE (ms): a slow line's files (HOR-7090), each answered that much later on the page's clock, so an act's
  // loading takes as long as a slow connection's can.
  const fileLate = Number(process.env.D2S_FILE_LATE ?? 0);
  // D2S_ART_WITHHELD (HOR-7987): no picture of D2's ever comes (every file under d2/sprites/, a sheet's index too, is
  // refused), the tables and manifests as ever: a page whose art never loaded. What plays must play the same.
  const artWithheld = !!process.env.D2S_ART_WITHHELD;
  // D2S_FILE_REFUSED (a regular expression, HOR-8157): every file whose path it matches is refused, as a page on a failing
  // line never gets one (the red portal's picture, scenery/fx/redportal): what plays must play the same without it.
  const refused = process.env.D2S_FILE_REFUSED ? new RegExp(process.env.D2S_FILE_REFUSED) : null;
  g.fetch = async (input: any) => {
    // While the game's modules evaluate (modulesLoading), nothing moves the page's clock: a file a module awaits as it
    // loads (warlockInstalled.ts's warlock.json, HOR-4429) comes that much later in real time, as a page's scripts on a
    // slow line wait, and no run's clock moves for it.
    if (fileLate > 0) await new Promise((done) => (loadingModules ? real.setTimeout(done, fileLate) : addTimer(done, fileLate, [], false)));
    const href = typeof input === 'string' ? input : (input?.href ?? input?.url);
    const u = new URL(href, g.location.href);
    if (u.origin !== g.location.origin) return notFound();
    const file = publicFile(root, decodeURIComponent(u.pathname));
    if (fetchLog) appendFileSync(fetchLog, `${decodeURIComponent(u.pathname)}\n`);
    if (artWithheld && /\/d2\/sprites\//.test(decodeURIComponent(u.pathname))) return notFound();
    if (refused?.test(decodeURIComponent(u.pathname))) return notFound();
    if (/\.(m4a|ogg|mp3|wav|webm|mp4)$/.test(file) || !existsSync(file)) return notFound();
    if (file.endsWith('.png')) {
      const size = pngSize(file)!;
      // Its bytes only when asked: the font atlases decode theirs (ui.ts fontPixels), and an empty one failed every
      // boot with "not a PNG".
      const read = async () => {
        const bytes = readFileSync(file);
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      };
      const blob = { size: 1, type: 'image/png', __png: size, arrayBuffer: read };
      return { ok: true, status: 200, blob: async () => blob, arrayBuffer: read, json: async () => null, text: async () => '' };
    }
    const bytes = readFileSync(file);
    const utf8 = () => new TextDecoder().decode(bytes);
    return {
      ok: true,
      status: 200,
      json: async () => JSON.parse(utf8()),
      text: async () => utf8(),
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      // A real Blob, as a browser's: sprites.ts fetchBlob hands it on, and a sheets index is read with its text() (HOR-698).
      blob: async () => new Blob([new Uint8Array(bytes)]),
    };
  };

  // Time: the virtual clock.
  g.setTimeout = (fn: any, ms?: number, ...args: unknown[]) => addTimer(fn, ms ?? 0, args, false);
  g.setInterval = (fn: any, ms?: number, ...args: unknown[]) => addTimer(fn, ms ?? 0, args, true);
  g.clearTimeout = g.clearInterval = (id: number) => void timers.delete(id);
  // D2S_FRAME_JITTER (ms): a slow, uneven device's frames (HOR-7090): each frame up to that much later than 60 Hz's,
  // and one in a hundred two seconds late, as a tab hidden and shown again. Seeded by D2S_FRAME_SEED, the same each run.
  const jitter = Number(process.env.D2S_FRAME_JITTER ?? 0);
  let frameSeed = Number(process.env.D2S_FRAME_SEED ?? 1) >>> 0 || 1;
  const frameRandom = () => ((frameSeed = (Math.imul(frameSeed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const frameGap = () => (jitter > 0 ? 1000 / 60 + (frameRandom() < 0.01 ? 2000 : frameRandom() * jitter) : 1000 / 60);
  // D2S_FRAME_COST (ms): each frame also costs that much real time, as a slow device's do: real time then outruns the
  // page's, as it does on a loaded machine (what keeps to real time, a server's silence, comes sooner in play).
  const cost = Number(process.env.D2S_FRAME_COST ?? 0);
  const burn = () => {
    for (const end = real.now() + cost; real.now() < end; );
  };
  g.requestAnimationFrame = (fn: (t: number) => void) =>
    addTimer(() => {
      if (cost > 0) burn();
      fn(now);
    }, frameGap(), [], false);
  g.cancelAnimationFrame = g.clearTimeout;
  g.requestIdleCallback = (fn: any) => addTimer(() => fn({ didTimeout: false, timeRemaining: () => 50 }), 1, [], false);
  performance.now = () => now;
  performance.mark = (() => undefined) as any;
  performance.measure = (() => undefined) as any;
  return { real };
}
