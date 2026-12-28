/**
 * Frame times with no GPU (HOR-9279: a 2015 4K iMac whose GPU Chromium 152 can't use draws the game at 13 fps): the
 * game on Pixi's canvas renderer in a headless Chrome with no GPU and no WebGL, at a 4K screen's window, by the
 * resolution the world is drawn at.
 *
 *   node tools/perf/software.ts [--size 2048x1152@2] [--res auto,1.38,0.521p] [--scenes calm,fight] [--seconds 10]
 *     [--settle 8] [--runs 1] [--monsters 120] [--shots <folder>] [--profile <file.cpuprofile>] [--json out.json]
 *     [--dist dir] [--port 19700] [--query '&noshadows'] [--throttle 1] [--uncapped]
 *     [--map] [--electron]
 *
 * `--res` lists what each pass holds the resolution at (?res=); `auto` leaves it to renderScale.ts, and a `p` after it
 * (0.521p) scales the canvas up by whole pixels, not smoothly. `--throttle 4` slows the page's own thread (DevTools' CPU
 * throttling) to stand in for an older processor; `--uncapped` draws past 60 frames a second, so a frame's gap is all
 * its cost. `--map` puts the corner map up. `--electron` plays it in the desktop app's own Electron (web-shell.cjs, a
 * window on this screen); give it one scene and one resolution a launch: a second load in its window has stalled, on
 * the old build too.
 *
 * The scenes are `calm` (Act I, a minute in, a dozen monsters) and `fight` (Act V, `--monsters` closing in on a late
 * Sorceress). Reported for each: the frame rate at the median and the slowest 5% of the gaps between frames (as COPY
 * DIAGNOSTICS says it), the game's step, Pixi's draw calls into the canvas, and the rest of the gap (the canvas's pixels
 * and the page's compositing, both on the CPU). It builds and serves the game as fullscreen.ts does; a `--dist` that's
 * already built is played as it is. The machine's other work shows in the times: compare passes of one run.
 */
import { join } from 'node:path';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { build } from 'vite';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { launchApp } from './electron.ts';
import { serveSite } from './serve.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const [, sw, sh, sdpr] = /^(\d+)x(\d+)@([\d.]+)$/.exec(opt('size', '2048x1152@2'))!;
const size = { width: Number(sw), height: Number(sh), dpr: Number(sdpr) };
const levels = opt('res', 'auto,1.38,0.521p').split(',');
const scenes = opt('scenes', 'calm,fight').split(',') as ('calm' | 'fight')[];
const seconds = Number(opt('seconds', '10'));
const settle = Number(opt('settle', '8'));
const runs = Number(opt('runs', '1'));
const monsters = Number(opt('monsters', '120'));
const shots = opt('shots', '');
const profile = opt('profile', '');
const port = Number(opt('port', '19700'));
const extra = opt('query', '');
const throttle = Number(opt('throttle', '1'));

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
};

const dist = opt('dist', join(tmpdir(), 'd2s-perf-software', 'dist'));
if (!opt('dist', '') || !existsSync(join(dist, 'index.html'))) {
  await build({ root: ROOT, logLevel: 'warn', define: { 'import.meta.env.DEV': 'true' }, build: { outDir: dist, emptyOutDir: true, copyPublicDir: false } });
}
/** The page's Math.random seeded (mulberry32), so every pass plays the same scene. */
const SEED = `(() => { let s = 7; Math.random = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })()`;

const site = await serveSite({ dist, d2: join(ROOT, 'public', 'd2'), port: port + 1, caddyfile: join(ROOT, 'deploy', 'Caddyfile.d2survivors') });
// No GPU at all, as Chromium leaves such a Mac: compositing in software, and no WebGL or WebGPU for the page.
const NO_GPU = ['--disable-gpu', '--disable-3d-apis', '--disable-features=WebGPU', ...(args.includes('--uncapped') ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])];
let cdp: Cdp;
let close: () => Promise<void>;
if (args.includes('--electron')) {
  const userData = mkdtempSync(join(tmpdir(), 'd2s-software-'));
  const app = await launchApp({ userData, port, entry: join(import.meta.dirname, 'web-shell.cjs'), env: { D2S_URL: 'about:blank' }, args: NO_GPU });
  cdp = await app.page(/^about:blank/);
  close = async () => {
    await app.close();
    rmSync(userData, { recursive: true, force: true });
  };
} else {
  const browser = await launch({ port, width: size.width, height: size.height, scale: 1, gpu: false, args: [...site.chromeArgs, ...NO_GPU], name: 'software' });
  ({ cdp } = browser);
  close = () => browser.close();
}
const evaluate = <T = any>(expression: string) => cdp.evaluate<T>(expression);
async function until(expression: string, timeout = 60_000) {
  const t0 = Date.now();
  for (;;) {
    const value = await evaluate(expression).catch(() => null);
    if (value) return value;
    if (Date.now() - t0 > timeout) throw new Error(`Timed out waiting for ${expression}: ${await evaluate(`[document.visibilityState, window.game?.state, document.body.innerText.slice(0, 300)].join(' | ')`)}`);
    await sleep(200);
  }
}

const fill = `(() => {
  const w = game.world;
  let alive = w.enemies.filter((e) => !e.dead && e.rank !== 'breakable').length;
  for (let tries = 0; alive < ${monsters} && tries < 200; tries++) {
    alive += game.director.spawnPack(w, window.__kinds[Math.floor(Math.random() * window.__kinds.length)], ${monsters} - alive);
  }
})()`;

async function openScene(scene: 'calm' | 'fight', res: string) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.dpr, mobile: false });
  await cdp.send('Page.navigate', { url: 'about:blank' });
  await sleep(300);
  const { identifier } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: SEED });
  const held = res === 'auto' ? '' : `&res=${parseFloat(res)}`;
  await cdp.send('Page.navigate', { url: `${site.game}?class=sorceress&god&first=fireBolt&t=${scene === 'calm' ? 60 : 1700}${held}${extra}` });
  await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  await until(`window.game?.state === 'playing' && game.world?.monsters?.settled`);
  await evaluate(`(async () => {
    if (game.app.renderer.name !== 'canvas') throw new Error('drawn by ' + game.app.renderer.name + ', not the canvas renderer');
    ${res.endsWith('p') ? "game.app.canvas.style.imageRendering = 'pixelated';" : ''}
    game.pendingLevelUps = 0;
    game.gainXp = () => {};
    if (${args.includes('--map')}) while (game.automap.mode !== 'corner') game.automap.toggle();
    if (${scene === 'fight'}) {
      const skills = { meteor: 1, frozenOrb: 1, chainLightning: 1, blizzard: 1, hydra: 8, fireWall: 1 };
      game.build.skills = Object.entries(skills).map(([id, level]) => ({ id, level, cooldown: Math.random() }));
      game.keepClassArt();
      for (let i = 0; i < 300 && !Object.keys(skills).every((id) => game.classArt.ready(id)); i++) await new Promise((r) => setTimeout(r, 100));
      window.__kinds = [...new Set(game.world.enemies.filter((e) => !e.dead && e.rank === 'normal' && e.type.behaviour !== 'nest' && e.type.behaviour !== 'prop').map((e) => e.kind))];
      game.director.update = () => {};
    }
    const f = (window.__frames = { step: [], draw: [], gaps: [], last: 0, on: false });
    const { ticker, renderer } = game.app;
    const update = ticker.update.bind(ticker);
    const render = renderer.render.bind(renderer);
    let drawn = 0;
    renderer.render = (...a) => { const t = performance.now(); try { return render(...a); } finally { drawn += performance.now() - t; } };
    ticker.update = (time) => {
      const t0 = performance.now();
      drawn = 0;
      update(time);
      if (!f.on) return;
      f.draw.push(drawn);
      f.step.push(performance.now() - t0 - drawn);
      if (f.last) f.gaps.push(t0 - f.last);
      f.last = t0;
    };
  })()`);
}

const results: object[] = [];
try {
  for (let run = 1; run <= runs; run++) {
    for (const scene of scenes) {
      for (const res of levels) {
        await openScene(scene, res);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
        for (let i = 0; i < settle; i++) {
          if (scene === 'fight') await evaluate(fill);
          await sleep(1000);
        }
        if (profile) {
          await cdp.send('Profiler.enable');
          await cdp.send('Profiler.start');
        }
        await evaluate('Object.assign(__frames, { step: [], draw: [], gaps: [], last: 0, on: true })');
        for (let i = 0; i < seconds; i++) {
          if (scene === 'fight') await evaluate(fill);
          await sleep(1000);
        }
        const s = await evaluate(`(() => {
          const f = __frames; f.on = false;
          const w = game.world, p = w.player, v = w.view, r = game.app.renderer;
          return { ...f, backbuffer: r.canvas.width + 'x' + r.canvas.height, resolution: r.resolution,
            onScreen: w.enemies.filter((e) => !e.dead && Math.abs(e.x - p.x) < v.halfW && Math.abs(e.y - p.y) < v.halfH).length };
        })()`);
        if (profile) writeFileSync(profile, JSON.stringify((await cdp.send('Profiler.stop')).profile));
        if (shots) {
          mkdirSync(shots, { recursive: true });
          const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
          writeFileSync(join(shots, `${scene}-${res}.png`), Buffer.from(data, 'base64'));
        }
        const gap = percentile(s.gaps, 50);
        const r = {
          run,
          scene,
          res,
          resolution: s.resolution,
          backbuffer: s.backbuffer,
          fpsMedian: 1000 / gap,
          fpsSlowest5: 1000 / percentile(s.gaps, 95),
          stepMs: percentile(s.step, 50),
          drawMs: percentile(s.draw, 50),
          restMs: gap - percentile(s.step, 50) - percentile(s.draw, 50),
          frames: s.gaps.length,
          onScreen: s.onScreen,
        };
        results.push(r);
        console.log(
          `run ${run} ${scene.padEnd(5)} res ${res.padEnd(5)} ${r.backbuffer.padEnd(10)}: ${r.fpsMedian.toFixed(1)} fps median, ${r.fpsSlowest5.toFixed(1)} slowest 5%; step ${r.stepMs.toFixed(1)}, draw ${r.drawMs.toFixed(1)}, rest ${r.restMs.toFixed(1)} ms; ${r.frames} frames, ${r.onScreen} on screen`,
        );
      }
    }
  }
} finally {
  await close();
  await site.close();
}
const json = opt('json', '');
if (json) writeFileSync(json, JSON.stringify(results, null, 2));
