/**
 * The perf report (HOR-196): what a player downloads and waits for, and how smoothly a full screen of monsters draws.
 *
 *   npm run perf [-- --only load,phases,frames] [--runs 3] [--json out.json] [--dist dir] [--port 17600]
 *
 * It builds the game (with the dev build's `window.game` hook, which the report drives; public/d2 is served in place)
 * and serves it as Caddy does (serve.ts: HTTP/2, the Caddyfile's caching, zstd), then drives one muted headless Chrome
 * on the GPU:
 *
 *   load     time to the title and to a run's first frame (?class=), each cold (empty cache) and warm (a second
 *            visit), at loopback speed and on "Fast 4G" with the CPU slowed 4×; the median of --runs. A cold run
 *            also has the time its opening monsters are in and it gets under way (d2s:play, HOR-201)
 *   phases   one player's session from an empty cache (Math.random seeded): bytes and requests for the title, the
 *            main menu, the campfire and Act I's start, then each act played through (its clock stepped a minute at a
 *            time, so the Director asks for all of its monsters) and the next one's arrival; texture memory and the
 *            MonsterBank's peak at each act's end, and the looks it fetched that no monster wore (bankTally.ts)
 *   frames   frame times with 300 and 450 monsters closing in on the hero (the Director stood down, her skills put
 *            away), and the GC pauses meanwhile
 *
 * It prints a table and fails (exit 1) when a number is past its budget below. The machine's other work shows in the
 * times: compare runs made on a quiet machine. Chrome on `--port`, the site on the port after it.
 */
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { build } from 'vite';
import { launch, sleep, type Browser } from '../video/browser.ts';
import { FAST_4G, serveSite, type Served, type Site } from './serve.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const only = new Set(opt('only', 'load,phases,frames').split(','));
const runs = Number(opt('runs', '3'));
const port = Number(opt('port', '17600'));
const d2 = opt('d2', join(ROOT, 'public', 'd2'));

/**
 * The budgets: past any of these, the report fails. Bytes are what goes over the wire (compressed), times in ms, from
 * the 2026-10-14 numbers (docs/perf/2026-10-14.md) with room for a busy machine and for the session's randomness: its
 * Math.random is seeded, but art arriving sooner or later still changes what spawns, so a session's bytes move by a few
 * percent, and an act's more (the next act's looks load during one act or the other). Frame times are the work of a
 * frame (the ticker's update: the game's step and Pixi's draw calls) at its 95th percentile; 60 fps leaves 16.7 ms.
 */
const BUDGETS = {
  bytes: { toTitle: 1.2e6, title: 3.5e6, menu: 2.5e6, campfire: 1e6, act1: 48e6, act2: 48e6, act3: 45e6, act4: 45e6, act5: 60e6, run: 225e6 } as Record<string, number>,
  /** Requests a warm visit (the second) makes up to the title: cached files shouldn't ask the server again. */
  warmRequests: 5,
  load: {
    'title cold': 1000,
    'run cold': 3000,
    'title cold, Fast 4G': 3500,
    'title warm, Fast 4G': 1000,
    'run cold, Fast 4G': 10000,
    'run warm, Fast 4G': 3000,
  } as Record<string, number>,
  frameP95: { 'desktop 300': 6, 'desktop 450': 8 } as Record<string, number>,
};

const failures: string[] = [];
const results: Record<string, unknown> = { date: new Date().toISOString() };

function check(kind: string, name: string, value: number, budget: number | undefined, unit: (n: number) => string) {
  if (budget !== undefined && value > budget) failures.push(`${kind} ${name}: ${unit(value)} is past its budget of ${unit(budget)}`);
}

const mb = (bytes: number) => `${(bytes / 1e6).toFixed(2)} MB`;
const ms = (n: number) => `${Math.round(n)} ms`;
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
};

/** The game built as the site serves it, with the dev hooks the report drives (window.game, window.frontend). */
async function buildSite() {
  const dist = opt('dist', '');
  if (dist) return dist;
  const out = join(ROOT, 'node_modules', '.cache', 'd2-perf', 'dist');
  await build({ root: ROOT, logLevel: 'warn', define: { 'import.meta.env.DEV': 'true' }, build: { outDir: out, emptyOutDir: true, copyPublicDir: false } });
  return out;
}

/** public/d2 by top-level folder and by file type. */
function assetSizes() {
  const byArea: Record<string, number> = {};
  const byType: Record<string, number> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const stat = statSync(path);
      if (stat.isDirectory()) walk(path);
      else {
        const parts = relative(d2, path).split('/');
        const area = parts.length > 2 ? `${parts[0]}/${parts[1]}` : parts.length > 1 ? parts[0] : '(manifests)';
        byArea[area] = (byArea[area] ?? 0) + stat.size;
        const type = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '?';
        byType[type] = (byType[type] ?? 0) + stat.size;
      }
    }
  };
  walk(d2);
  return { byArea, byType };
}

class Driver {
  readonly browser: Browser;
  readonly site: Site;
  constructor(browser: Browser, site: Site) {
    this.browser = browser;
    this.site = site;
  }

  get cdp() {
    return this.browser.cdp;
  }

  async eval<T = any>(expression: string): Promise<T> {
    return this.cdp.evaluate<T>(expression);
  }

  /** Waits for `expression` to be truthy in the page; its value. */
  async until<T = any>(expression: string, timeout = 120_000): Promise<T> {
    const start = Date.now();
    for (;;) {
      const value = await this.eval<T>(expression).catch(() => null);
      if (value) return value;
      if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${expression}`);
      await sleep(50);
    }
  }

  /** When the page made the mark `name` (ms from navigation start), waiting for it. */
  mark(name: string, timeout?: number) {
    return this.until<number>(`performance.getEntriesByName(${JSON.stringify(name)})[0]?.startTime ?? null`, timeout);
  }

  /** Waits till the site has had nothing to send for `quiet` ms. */
  async idle(quiet = 1500, timeout = 120_000) {
    const start = Date.now();
    let seen = -1;
    let since = Date.now();
    for (;;) {
      const busy = this.site.log.length !== seen || this.site.log.some((r) => !r.done);
      if (busy) {
        seen = this.site.log.length;
        since = Date.now();
      }
      if (Date.now() - since >= quiet) return;
      if (Date.now() - start > timeout) return;
      await sleep(100);
    }
  }

  async navigate(path: string) {
    await this.cdp.send('Page.navigate', { url: 'about:blank' });
    await sleep(300);
    await this.cdp.send('Page.navigate', { url: this.site.game + path });
  }

  async emptyCache() {
    await this.cdp.send('Network.clearBrowserCache');
    await this.cdp.send('Storage.clearDataForOrigin', { origin: this.site.url.replace(/\/$/, ''), storageTypes: 'all' });
  }

  async key(code: string, key: string, keyCode: number) {
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode });
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
  }

  /** Clicks the front end's button labelled `label` (its dev build lists them: surface.ts target()). */
  async click(label: string) {
    const target = await this.until(`window.frontend?.targets().find((t) => t.label === ${JSON.stringify(label)})?.client ?? null`, 30_000);
    await this.clickAt(target.x + target.width / 2, target.y + target.height / 2);
  }

  async clickAt(x: number, y: number) {
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  /** What the page holds: GPU textures (Pixi's, decoded RGBA), the MonsterBank now and at its peak, the JS heap. */
  async memory() {
    const page = await this.eval(`(() => {
      const textures = game.app.renderer.texture.managedTextures;
      let gpu = 0;
      for (const t of textures) if (t) gpu += (t.pixelWidth || 0) * (t.pixelHeight || 0) * 4;
      const { looks, bytes, unused, unusedBytes, unusedAhead, unusedAheadBytes } = game.bank.stats;
      return { textures: textures.filter(Boolean).length, textureBytes: gpu, bank: game.bank.bytes, bankPeak: game.bank.peak, bankTally: { looks, bytes, unused, unusedBytes, unusedAhead, unusedAheadBytes } };
    })()`);
    const heap = await this.cdp.send('Runtime.getHeapUsage');
    return { ...page, heap: heap.usedSize };
  }
}

/** Requests and bytes in `log` from `from` on (performance.now() ms), till `to`. */
function tally(log: Served[], from: number, to = Infinity) {
  const entries = log.filter((r) => r.at >= from && r.at < to);
  return {
    requests: entries.length,
    notModified: entries.filter((r) => r.status === 304).length,
    bytes: entries.reduce((n, r) => n + r.bytes + 200, 0),
  };
}

async function loadTimes(driver: Driver) {
  const times: Record<string, number> = {};
  const warm: Record<string, number> = {};
  /** What the cold title waited for on Fast 4G: the run's assets load behind it, but its own come first. */
  const toTitle: ReturnType<typeof tally>[] = [];
  for (const slow of [false, true]) {
    driver.site.shape = slow ? FAST_4G : null;
    await driver.cdp.send('Emulation.setCPUThrottlingRate', { rate: slow ? 4 : 1 });
    const suffix = slow ? ', Fast 4G' : '';
    for (const [what, path, mark] of [
      ['title', '', 'd2s:title'],
      ['run', '?class=sorceress&god&first=fireBolt', 'd2s:run'],
    ] as const) {
      const cold: number[] = [];
      const again: number[] = [];
      /** A run's opening monsters in, the run under way (d2s:play), cold. */
      const play: number[] = [];
      for (let i = 0; i < runs; i++) {
        await driver.emptyCache();
        const start = performance.now();
        await driver.navigate(path);
        cold.push(await driver.mark(mark));
        if (what === 'run') play.push(await driver.mark('d2s:play'));
        if (what === 'title' && slow) toTitle.push(tally(driver.site.log, start));
        await driver.idle(1000);
        const from = performance.now();
        await driver.navigate(path);
        again.push(await driver.mark(mark));
        if (what === 'title') warm[`requests${suffix}`] = tally(driver.site.log, from).requests;
        await driver.idle(1000);
      }
      times[`${what} cold${suffix}`] = median(cold);
      times[`${what} warm${suffix}`] = median(again);
      if (play.length) times[`play cold${suffix}`] = median(play);
      console.log(`  ${what}${suffix}: cold ${ms(median(cold))}, warm ${ms(median(again))}${play.length ? `, under way (d2s:play) cold ${ms(median(play))}` : ''}`);
    }
  }
  driver.site.shape = null;
  await driver.cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  for (const [name, value] of Object.entries(times)) check('load', name, value, BUDGETS.load[name], ms);
  check('warm visit', 'requests to the title', warm.requests, BUDGETS.warmRequests, String);
  const before = toTitle.sort((a, b) => a.bytes - b.bytes)[Math.floor(toTitle.length / 2)];
  console.log(`  the cold title on Fast 4G waited for ${mb(before.bytes)} in ${before.requests} requests`);
  check('bytes', 'to the title, Fast 4G', before.bytes, BUDGETS.bytes.toTitle, mb);
  return { times, warmTitleRequests: warm, toTitle: before };
}

async function phases(driver: Driver) {
  const log = driver.site.log;
  const out: Record<string, ReturnType<typeof tally>> = {};
  const memory: Record<string, unknown> = {};
  let from = performance.now();
  const phase = (name: string) => {
    const now = performance.now();
    out[name] = tally(log, from, now);
    console.log(`  ${name}: ${mb(out[name].bytes)} in ${out[name].requests} requests`);
    from = now;
  };
  await driver.emptyCache();
  // A seeded Math.random, so the session meets much the same monsters each time (their art arriving sooner or later
  // still shifts what's drawn when).
  const { identifier } = await driver.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${seededRandom.toString()})(1)` });
  await driver.navigate('?god');
  await driver.cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  await driver.mark('d2s:title');
  await driver.idle();
  phase('title');
  await driver.key('Enter', 'Enter', 13);
  await driver.mark('d2s:menu');
  await driver.idle();
  phase('menu');
  await driver.click('PLAY');
  // PLAY OFFLINE's screen (HOR-7547): START into the camp.
  await driver.click('START');
  await driver.mark('d2s:campfire');
  await driver.idle();
  phase('campfire');
  // The Sorceress steps out of the circle (where she stands in D2's 800×600 scene, on the 1280×800 page); OK sends
  // her into the run.
  await driver.clickAt(106.7 + 617 * (800 / 600), 315 * (800 / 600));
  await sleep(2500);
  await driver.click('OK');
  await driver.mark('d2s:run');
  for (let act = 1; act <= 5; act++) {
    // The act's arrival, then its clock a minute at a time to its boss, each minute's monsters in before the next.
    await driver.idle();
    for (let minute = 1; minute <= 6; minute++) {
      await driver.eval(`(() => { const w = game.world; w.time = Math.max(w.time, w.actStart + ${minute * 60 + (minute === 6 ? 5 : 0)}); })()`);
      await driver.idle();
    }
    memory[`act${act}`] = await driver.memory();
    phase(`act${act}`);
    if (act < 5) {
      await driver.eval(`void game.travel()`);
      await driver.mark(`d2s:act${act + 1}`);
    }
  }
  const run = Object.values(out).reduce((n, p) => n + p.bytes, 0);
  console.log(`  session: ${mb(run)} in ${Object.values(out).reduce((n, p) => n + p.requests, 0)} requests`);
  for (const [name, p] of Object.entries(out)) check('bytes', name, p.bytes, BUDGETS.bytes[name], mb);
  check('bytes', 'run', run, BUDGETS.bytes.run, mb);
  // Looks the bank fetched that no monster wore (HOR-201): what its lookahead costs.
  const tally = (memory.act5 as { bankTally?: Record<string, number> } | undefined)?.bankTally;
  if (tally) console.log(`  MonsterBank: ${tally.looks} looks fetched (${mb(tally.bytes)} decoded), ${tally.unused} never worn (${mb(tally.unusedBytes)}; ${tally.unusedAhead} of them only asked for ahead)`);
  const standIns = log.filter((r) => r.path.startsWith('/d2/sprites/units/')).length;
  if (standIns) console.log(`  (the stand-ins were fetched: ${standIns} requests)`);
  return { phases: out, run, memory };
}

/** Seeds the page's Math.random (mulberry32), as tools/video/vtime.ts does, without touching its clock. */
function seededRandom(seed: number) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Frame times with `counts` monsters closing in, on the page already loaded at `path`. */
async function frames(driver: Driver, label: string, path: string, counts: number[]) {
  await driver.navigate(path);
  await driver.mark('d2s:run');
  await driver.until(`game.state === 'playing' && game.world.monsters.settled`);
  await sleep(4000);
  await driver.idle(1000);
  // The Director stands down; the hero puts her skills away, so the horde survives to surround her.
  await driver.eval(`(() => {
    window.__kinds = [...new Set(game.world.enemies.filter((e) => !e.dead && e.rank === 'normal' && e.type.behaviour !== 'nest' && e.type.behaviour !== 'prop').map((e) => e.kind))];
    game.director.update = () => {};
    game.build.skills = ${process.env.PERF_SKILLS ?? '[]'};
    // Frame work: the ticker's whole update (the game's step and Pixi's render), and the time between frames.
    const ticker = game.app.ticker;
    const update = ticker.update.bind(ticker);
    window.__frames = { work: [], gaps: [], last: 0, on: false };
    ticker.update = (time) => {
      const f = window.__frames;
      const start = performance.now();
      update(time);
      if (!f.on) return;
      f.work.push(performance.now() - start);
      if (f.last) f.gaps.push(start - f.last);
      f.last = start;
    };
    return window.__kinds.length;
  })()`);
  const out: Record<string, unknown> = {};
  for (const count of counts) {
    const fill = `(() => {
      const w = game.world;
      let alive = w.enemies.filter((e) => !e.dead && e.rank !== 'breakable').length;
      for (let tries = 0; alive < ${count} && tries < 400; tries++) {
        const kind = window.__kinds[Math.floor(Math.random() * window.__kinds.length)];
        alive += game.director.spawnPack(w, kind, ${count} - alive);
      }
      const p = w.player;
      const { halfW, halfH } = w.view;
      return w.enemies.filter((e) => !e.dead && Math.abs(e.x - p.x) < halfW && Math.abs(e.y - p.y) < halfH).length;
    })()`;
    // They come in from off-screen: a few seconds to close in, topped up as they go.
    for (let i = 0; i < 16; i++) {
      await driver.eval(fill);
      await sleep(500);
    }
    await driver.cdp.send('Tracing.start', { categories: 'devtools.timeline,v8,disabled-by-default-v8.gc', transferMode: 'ReportEvents' });
    const events: any[] = [];
    const collect = (params: any) => events.push(...params.value);
    driver.cdp.on('Tracing.dataCollected', collect);
    await driver.eval(`(() => { const f = window.__frames; f.work = []; f.gaps = []; f.last = 0; f.on = true; })()`);
    const onScreen: number[] = [];
    for (let i = 0; i < 16; i++) {
      onScreen.push(await driver.eval(fill));
      await sleep(500);
    }
    const sample = await driver.eval(`(() => { const f = window.__frames; f.on = false; return { work: f.work, gaps: f.gaps }; })()`);
    const done = new Promise((resolve) => driver.cdp.on('Tracing.tracingComplete', resolve));
    await driver.cdp.send('Tracing.end');
    await done;
    driver.cdp.off('Tracing.dataCollected', collect);
    const gc = events.filter((e) => (e.name === 'MinorGC' || e.name === 'MajorGC') && e.ph === 'X' && typeof e.dur === 'number');
    const gcMs = gc.map((e) => e.dur / 1000);
    const result = {
      onScreen: median(onScreen),
      frames: sample.work.length,
      fps: sample.gaps.length ? 1000 / (sample.gaps.reduce((a: number, b: number) => a + b, 0) / sample.gaps.length) : 0,
      workP50: percentile(sample.work, 50),
      workP95: percentile(sample.work, 95),
      workP99: percentile(sample.work, 99),
      gapP95: percentile(sample.gaps, 95),
      longFrames: sample.gaps.filter((g: number) => g > 33.4).length,
      gcCount: gc.length,
      gcTotal: gcMs.reduce((a, b) => a + b, 0),
      gcMax: Math.max(0, ...gcMs),
      seconds: 8,
    };
    out[count] = result;
    console.log(
      `  ${label} ${count}: ${result.onScreen} on screen, ${result.fps.toFixed(1)} fps, work p50 ${result.workP50.toFixed(1)} / p95 ${result.workP95.toFixed(1)} / p99 ${result.workP99.toFixed(1)} ms, ${result.longFrames} frames over 33 ms, GC ${result.gcCount}× ${result.gcTotal.toFixed(0)} ms (longest ${result.gcMax.toFixed(1)} ms)`,
    );
    check('frame p95', `${label} ${count}`, result.workP95, BUDGETS.frameP95[`${label} ${count}`], (n) => `${n.toFixed(1)} ms`);
  }
  return out;
}

const dist = await buildSite();
const site = await serveSite({ dist, d2, port: port + 1, caddyfile: join(ROOT, 'deploy', 'Caddyfile.d2survivors') });
const browser = await launch({ port, width: 1280, height: 800, scale: 1, gpu: !args.includes('--swiftshader'), args: [...site.chromeArgs, '--enable-precise-memory-info'] });
const driver = new Driver(browser, site);
try {
  await driver.cdp.send('Network.enable');
  results.assets = assetSizes();
  if (only.has('load')) {
    console.log('First load (median of', runs, 'runs, ms from navigation):');
    results.load = await loadTimes(driver);
  }
  if (only.has('phases')) {
    console.log('A session from an empty cache, by phase:');
    results.phases = await phases(driver);
  }
  if (only.has('frames')) {
    console.log('Frames, desktop (1280×800):');
    results.frames = await frames(driver, 'desktop', process.env.PERF_PATH ?? '?class=sorceress&god&first=fireBolt', [300, 450]);
  }
} finally {
  await browser.close();
  await site.close();
}

// --log keeps every response the site sent, for a closer look.
if (args.includes('--log')) results.log = site.log;
const json = opt('json', '');
if (json) {
  mkdirSync(join(json, '..'), { recursive: true });
  writeFileSync(json, JSON.stringify({ ...results, failures }, null, 2));
}
if (failures.length) {
  console.error(`\nPast budget:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
console.log('\nAll within budget.');
