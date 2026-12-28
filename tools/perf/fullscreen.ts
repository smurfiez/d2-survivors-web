/**
 * Frame times of a dense late fight at several window sizes and pixel densities (HOR-218: "full screen lags to death
 * past Act 3; windowed square plays perfectly").
 *
 *   node tools/perf/fullscreen.ts [--sizes 1280x720@1,1920x1080@1,1920x1080@2,2560x1440@2] [--runs 2] [--t 1700]
 *     [--query '&res=2'] [--seconds 5] [--settle 8] [--weak 40] [--probe '<js>'] [--json out.json] [--dist dir]
 *     [--port 19600]
 *
 * It builds the game as `npm run perf` does (the dev build's window.game hook; public/d2 served in place, serve.ts) and
 * drives one muted headless Chrome on the GPU (Metal through ANGLE). For each size it opens `?class=sorceress&god&t=`
 * (t=1700 is Act V, 260 s in) with Math.random seeded, gives the Sorceress a late build that lights the screen up
 * (Meteor, Frozen Orb, Chain Lightning, Blizzard, Hydra, Fire Wall, cast fast), stands the Director down and keeps 400
 * monsters closing in on her. Then, over a few seconds each:
 *
 *   free     as the page runs: the time between frames (what a player sees), the CPU's work in a frame (the ticker's
 *            update: the game's step and Pixi's draw submission), draw calls a frame, and what's on screen
 *   synced   the same with a 1-pixel gl.readPixels() after each frame, which waits for the GPU to finish it: a frame's
 *            time is then CPU + GPU
 *   no light, no shadow   synced again with the lighting, then the unit shadows, turned off: their share of it
 *
 * `--weak N` stands in for a slower GPU: N faint full-screen quads over everything, from 3 s into the fight, so the GPU's
 * time grows with the backbuffer. `--query '&res=2'` holds the resolution (no cap, no adaptive steps). `--probe` prints
 * what a JavaScript expression comes to in the page once the fight has settled.
 *
 * The backbuffer's size and resolution are reported with each. The
 * machine's other work shows in the times: compare sizes measured in the same run, and repeat. Chrome on `--port`, the
 * site on the port after it.
 */
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { build } from 'vite';
import { launch, sleep } from '../video/browser.ts';
import { serveSite } from './serve.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const sizes = opt('sizes', '1280x720@1,1920x1080@1,1920x1080@2,2560x1440@2')
  .split(',')
  .map((s) => {
    const [, w, h, dpr] = /^(\d+)x(\d+)@([\d.]+)$/.exec(s)!;
    return { width: Number(w), height: Number(h), dpr: Number(dpr), label: s };
  });
const runs = Number(opt('runs', '2'));
const start = Number(opt('t', '1700'));
const extra = opt('query', '');
const port = Number(opt('port', '19600'));
const seconds = Number(opt('seconds', '5'));
const MONSTERS = 400;
/** A weaker GPU, roughly: this many extra full-screen fills a frame, so the GPU's time grows with the backbuffer. */
const weak = Number(opt('weak', '0'));
/** Seconds the scene runs before it's measured (the horde closing in; the render scale finding its rung). */
const settle = Number(opt('settle', '8'));
/** JavaScript evaluated in the page once the scene has settled, printed. */
const probe = opt('probe', '');

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
};
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);

async function buildSite() {
  const dist = opt('dist', '');
  if (dist) return dist;
  const out = join(ROOT, 'node_modules', '.cache', 'd2-perf-fullscreen', 'dist');
  await build({ root: ROOT, logLevel: 'warn', define: { 'import.meta.env.DEV': 'true' }, build: { outDir: out, emptyOutDir: true, copyPublicDir: false } });
  return out;
}

/** Seeds the page's Math.random (mulberry32), as report.ts does. */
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

const dist = await buildSite();
const site = await serveSite({ dist, d2: join(ROOT, 'public', 'd2'), port: port + 1, caddyfile: join(ROOT, 'deploy', 'Caddyfile.d2survivors') });
const widest = sizes.reduce((a, s) => ({ width: Math.max(a.width, s.width), height: Math.max(a.height, s.height) }), { width: 0, height: 0 });
const browser = await launch({ port, width: widest.width, height: widest.height, scale: 1, gpu: !args.includes('--swiftshader'), args: site.chromeArgs, name: 'fullscreen' });
const { cdp } = browser;
const evaluate = <T = any>(expression: string) => cdp.evaluate<T>(expression);
async function until(expression: string, timeout = 120_000) {
  const t0 = Date.now();
  for (;;) {
    const value = await evaluate(expression).catch(() => null);
    if (value) return value;
    if (Date.now() - t0 > timeout) throw new Error(`Timed out waiting for ${expression}`);
    await sleep(100);
  }
}

/** Opens the late fight at `size`, with the hooks the measurements read. */
async function openScene(size: (typeof sizes)[number]) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.dpr, mobile: false });
  await cdp.send('Page.navigate', { url: 'about:blank' });
  await sleep(300);
  const { identifier } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${seededRandom.toString()})(7)` });
  await cdp.send('Page.navigate', { url: `${site.game}?class=sorceress&god&first=fireBolt&t=${start}${extra}` });
  await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  await until(`window.game?.state === 'playing' && game.world?.monsters?.settled`);
  await evaluate(`(async () => {
    const skills = { meteor: 1, frozenOrb: 1, chainLightning: 1, blizzard: 1, hydra: 8, fireWall: 1 };
    game.pendingLevelUps = 0;
    game.gainXp = () => {};
    game.build.skills = Object.entries(skills).map(([id, level]) => ({ id, level, cooldown: Math.random() }));
    game.world.player.castSpeed *= 0.5;
    game.keepClassArt();
    for (let i = 0; i < 300 && !Object.keys(skills).every((id) => game.classArt.ready(id)); i++) await new Promise((r) => setTimeout(r, 100));
    window.__kinds = [...new Set(game.world.enemies.filter((e) => !e.dead && e.rank === 'normal' && e.type.behaviour !== 'nest' && e.type.behaviour !== 'prop').map((e) => e.kind))];
    game.director.update = () => {};
    // Hooks: frame work and gaps (the ticker's update), a 1-pixel readPixels after it when synced, draw calls a frame.
    const ticker = game.app.ticker;
    const update = ticker.update.bind(ticker);
    const gl = game.app.renderer.gl;
    const pixel = new Uint8Array(4);
    window.__timerQuery = !!gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const f = (window.__frames = { work: [], gaps: [], draws: [], last: 0, on: false, sync: false, calls: 0 });
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = gl[name].bind(gl);
      gl[name] = (...a) => { f.calls++; return original(...a); };
    }
    ticker.update = (time) => {
      const t0 = performance.now();
      f.calls = 0;
      update(time);
      if (f.sync) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (!f.on) return;
      f.work.push(performance.now() - t0);
      f.draws.push(f.calls);
      if (f.last) f.gaps.push(t0 - f.last);
      f.last = t0;
    };
  })()`);
}

const fill = `(() => {
  const w = game.world;
  let alive = w.enemies.filter((e) => !e.dead && e.rank !== 'breakable').length;
  for (let tries = 0; alive < ${MONSTERS} && tries < 400; tries++) {
    const kind = window.__kinds[Math.floor(Math.random() * window.__kinds.length)];
    alive += game.director.spawnPack(w, kind, ${MONSTERS} - alive);
  }
  const p = w.player;
  const { halfW, halfH } = w.view;
  return { on: w.enemies.filter((e) => !e.dead && Math.abs(e.x - p.x) < halfW && Math.abs(e.y - p.y) < halfH).length, alive };
})()`;

/** `weak` faint white quads over the whole screen, drawn after everything: fill the GPU must do at every pixel. */
const weakGpu = `(() => {
  const stage = game.app.stage;
  const proto = game.lighting.glow;
  const extra = [];
  for (let i = 0; i < ${weak}; i++) {
    const s = new proto.constructor(game.lighting.glow.texture.constructor.WHITE);
    s.alpha = 0.002;
    extra.push(s);
    stage.addChild(s);
  }
  game.app.ticker.add(() => { for (const s of extra) s.setSize(game.app.screen.width, game.app.screen.height); });
})()`;

async function sample(mode: 'free' | 'synced' | 'no light' | 'no shadow') {
  await evaluate(`(() => {
    game.lighting.enabled = ${mode !== 'no light'};
    game.shadows.enabled = ${mode !== 'no shadow'};
    const f = window.__frames; f.work = []; f.gaps = []; f.draws = []; f.last = 0; f.sync = ${mode !== 'free'}; f.on = true;
  })()`);
  const counts: { on: number; alive: number }[] = [];
  for (let i = 0; i < seconds * 2; i++) {
    counts.push(await evaluate(fill));
    await sleep(500);
  }
  const s = await evaluate(`(() => {
    const f = window.__frames; f.on = false; f.sync = false;
    game.lighting.enabled = true; game.shadows.enabled = true;
    const r = game.app.renderer;
    const w = game.world;
    const visible = (list) => list.filter((x) => !x.dead).length;
    return { work: f.work, gaps: f.gaps, draws: f.draws, resolution: r.resolution, pixels: r.canvas.width * r.canvas.height,
      bb: r.canvas.width + 'x' + r.canvas.height, scale: game.renderScale?.resolution ?? null,
      effects: { projectiles: visible(w.projectiles), missiles: visible(w.missiles), zones: visible(w.zones), corpses: visible(w.corpses) } };
  })()`);
  return {
    mode,
    resolution: s.resolution,
    backbuffer: s.bb,
    mp: s.pixels / 1e6,
    fps: s.gaps.length ? 1000 / mean(s.gaps) : 0,
    gapP50: percentile(s.gaps, 50),
    gapP95: percentile(s.gaps, 95),
    workP50: percentile(s.work, 50),
    workP95: percentile(s.work, 95),
    draws: percentile(s.draws, 50),
    onScreen: percentile(counts.map((c) => c.on), 50),
    alive: percentile(counts.map((c) => c.alive), 50),
    effects: s.effects,
    frames: s.work.length,
  };
}

const results: any[] = [];
try {
  await cdp.send('Network.enable');
  for (let run = 1; run <= runs; run++) {
    for (const size of sizes) {
      await openScene(size);
      // They come in from off-screen: a few seconds to close in, topped up as they go. The weak GPU's load comes in
      // 3 s on, as a fight's does.
      for (let i = 0; i < settle * 2; i++) {
        if (weak && i === 6) await evaluate(weakGpu);
        await evaluate(fill);
        await sleep(500);
      }
      if (probe) console.log(`${size.label} probe:`, JSON.stringify(await evaluate(probe)));
      for (const mode of ['free', 'synced', 'no light', 'no shadow'] as const) {
        const r = { run, size: size.label, ...(await sample(mode)) };
        results.push(r);
        console.log(
          `${size.label.padEnd(12)} run ${run} ${mode.padEnd(9)} res ${r.resolution.toFixed(2)} ${r.backbuffer.padEnd(10)} (${r.mp.toFixed(1)} MP): ${r.fps.toFixed(1)} fps, gap p50 ${r.gapP50.toFixed(1)} / p95 ${r.gapP95.toFixed(1)} ms, work p50 ${r.workP50.toFixed(1)} / p95 ${r.workP95.toFixed(1)} ms, ${r.draws} draws, ${r.onScreen} on screen of ${r.alive}, fx ${JSON.stringify(r.effects)}`,
        );
      }
    }
  }
} finally {
  await browser.close();
  await site.close();
}
const json = opt('json', '');
if (json) {
  mkdirSync(join(json, '..'), { recursive: true });
  writeFileSync(json, JSON.stringify(results, null, 2));
}
