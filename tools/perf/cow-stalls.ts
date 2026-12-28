/**
 * The Cow tier's stalls (HOR-8153: stalls of up to 0.5 s in the Cow tier, and in a window but not full screen): a Terror Cow tier played in one muted headless Chrome at
 * each window size, every tick and every frame's draw timed with their systems, and what ran in the slowest.
 *
 *   node tools/perf/cow-stalls.ts [--sizes 1827x947@1,1920x1080@1] [--tier 14] [--seconds 420] [--real 2400]
 *     [--url http://localhost:5193/] [--port 9351] [--profile dir] [--json out.json] [--gpu] [--ab-at 100] [--ab-only]
 *
 * It starts its own Vite on --url's port if nothing answers there (the dev build: window.game and the harness's hand).
 * The account's save is the harness's Hell's-Baal Assassin (tools/harness/heroes/assassin-terror.json), her build swapped
 * for the reporter's traps (Death Sentry, Lightning Sentry, Shock Web 8, Fire Blast 8, Cloak 8...), in god mode, so she
 * stands and kills the herd as it comes, wave after wave, to the Cow King: `?class=assassin&terror=14&farm&god`. It
 * plays to `--seconds` of the tier's clock or `--real` seconds, whichever comes first.
 *
 * - Ticks: each Game.update timed with its systems (frameGuard.run); the slowest printed, with what the CPU profile
 *   (`--profile dir`, a .cpuprofile per size, set against performance.now() by a marked busy loop) sampled in them.
 * - Draws: each frame's work outside its ticks (Game's render and Pixi's), the slowest likewise.
 * - Texture uploads and files fetched by the tier's clock, long animation frames, the field's counts once a second.
 * - `--ab-at N`: at N seconds of the tier's clock, the world held still, the field drawn with the hue filter and without
 *   it in turns (frame gap, CPU draw, draw calls), and the same frame under the game's hue filter and Pixi's own
 *   ColorMatrixFilter set side by side, pixel by pixel, beside two grabs of the same filter (what still moves).
 *   `--ab-only` stops there.
 *
 * SwiftShader draws on the CPU, so frames take hundreds of ms and the game's stall count means nothing here: read ticks,
 * draws and draw calls. `--gpu` drives the machine's GPU instead (the owner's Windows PC, HOR-711's ground).
 */
import type { ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, sleep } from '../video/browser.ts';
import { ensureVite } from '../harness/vite.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const sizes = opt('sizes', '1827x947@1,1920x1080@1')
  .split(',')
  .map((s) => {
    const [, w, h, dpr] = /^(\d+)x(\d+)@([\d.]+)$/.exec(s)!;
    return { width: Number(w), height: Number(h), dpr: Number(dpr), label: s };
  });
const tier = Number(opt('tier', '14'));
const seconds = Number(opt('seconds', '420'));
const url = opt('url', 'http://localhost:5193/');
const port = Number(opt('port', '9351'));
const profileDir = opt('profile', '');
const json = opt('json', '');
/** `--ab-at 150`: at that clock of the tier, the field drawn with the hue filter and without it, in turns (filterTest). */
const abAt = Number(opt('ab-at', '-1'));

/**
 * The Cow tier's hue filter against none, on the same fight: 8 s each, in turns, three rounds, the world held still
 * (?god's hero, the field as it stands, its clock stopped) so only the drawing differs. The gap between frames is the
 * GPU's on SwiftShader; draw calls are counted.
 */
async function filterTest(evaluate: (e: string) => Promise<any>, out: Record<string, { gap: number; draw: number; calls: number; frames: number }>) {
  await evaluate(`(() => { const g = window.game; g.__update = g.update; g.update = () => {}; g.__paint = g.paintHue; })()`);
  const rows: Record<string, { gap: number[]; draw: number[]; calls: number[] }> = { hue: { gap: [], draw: [], calls: [] }, none: { gap: [], draw: [], calls: [] } };
  for (let round = 0; round < 3; round++) {
    for (const mode of ['hue', 'none'] as const) {
      await evaluate(mode === 'none' ? `(() => { const g = window.game; g.__paint.call(g, 0); g.paintHue = () => {}; })()` : `(() => { const g = window.game; g.paintHue = g.__paint; g.paintHue(20); })()`);
      await sleep(3000);
      await evaluate(`window.__cow.abFrom = window.__cow.gaps.length; window.__cow.abCalls = window.__cow.callLog.length`);
      await sleep(8000);
      const r = await evaluate(`(() => { const f = window.__cow; return { gap: f.gaps.slice(f.abFrom), draw: f.frames.slice(f.abFrom), calls: f.callLog.slice(f.abCalls) }; })()`);
      rows[mode].gap.push(...r.gap);
      rows[mode].draw.push(...r.draw);
      rows[mode].calls.push(...r.calls);
    }
  }
  // The same frozen frame under the field's hue filter and under Pixi's own ColorMatrixFilter at the same turn (which
  // has the world drawn in Pixi's batches): how many pixels differ, and by how much at most.
  const same = await evaluate(`(async () => { try {
    const g = window.game;
    const { rebatch } = await import('/src/game/rebatch.ts');
    const frames = (n) => new Promise((r) => { const step = () => (n-- <= 0 ? r() : requestAnimationFrame(step)); step(); });
    const grab = () => g.app.renderer.extract.pixels({ target: g.app.stage, frame: g.app.screen.clone() }).pixels;
    g.paintHue = g.__paint;
    g.paintHue(20);
    rebatch();
    await frames(3);
    const ours = grab();
    await frames(3);
    const again = grab();
    const Stock = Object.getPrototypeOf(g.hueFilter.constructor);
    const stock = new Stock();
    stock.hue(20, false);
    g.scene.filters = [stock];
    rebatch();
    await frames(3);
    const pixis = grab();
    g.paintHue(20);
    rebatch();
    const diff = (x, y) => {
      let differ = 0, most = 0;
      for (let i = 0; i < x.length; i += 4) {
        const d = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
        if (d > 2) differ++;
        most = Math.max(most, d);
      }
      return { differ, most };
    };
    const noise = diff(ours, again);
    return { pixels: ours.length / 4, ...diff(ours, pixis), noise: noise.differ, noiseMost: noise.most, filter: g.hueFilter.constructor.name };
  } catch (e) { return { pixels: 0, differ: -1, most: -1, filter: String(e) }; } })()`);
  console.log(`    the same frame, ${same.filter} against Pixi's ColorMatrixFilter: ${same.differ} of ${same.pixels} pixels differ by more than 2 of 255, at most by ${same.most} (the same filter 3 frames apart: ${same.noise}, at most ${same.noiseMost})`);
  await evaluate(`(() => { const g = window.game; g.paintHue = g.__paint; g.update = g.__update; })()`);
  for (const mode of ['hue', 'none'] as const) {
    const r = rows[mode];
    out[mode] = { gap: percentile(r.gap, 50), draw: percentile(r.draw, 50), calls: percentile(r.calls, 50), frames: r.gap.length };
    console.log(`    filter ${mode}: gap p50 ${out[mode].gap.toFixed(1)} ms, CPU draw p50 ${out[mode].draw.toFixed(1)} ms, ${out[mode].calls} draw calls a frame (p50), ${out[mode].frames} frames`);
  }
}

/** The reporter's skills (HOR-8153's build line), by the game's ids: traps, Cloak, Blades of Ice, Phoenix Strike. */
const SKILLS = {
  infernoSentry: 1,
  shockField: 8,
  bladeShield: 1,
  cloakOfShadows: 8,
  wakeOfFireSentry: 1,
  deathSentry: 1,
  royalStrike: 1,
  fireTrauma: 8,
  lightningSentry: 1,
  bladesOfIce: 1,
};

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;
};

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

/**
 * The hooks: each tick of the world (Game.update) timed with its systems (frameGuard.run), each frame's draw (Game's
 * 'render' and Pixi's) apart, long animation frames, and the field's counts once a second. A busy function named
 * __calibrate marks a known performance.now() in the CPU profile, so a slow tick's samples can be found in it.
 */
const HOOKS = `(() => {
  const g = window.game;
  const f = (window.__cow = { ticks: [], slow: [], slowDraws: [], frames: [], gaps: [], loaf: [], counts: [], sys: null, on: true, last: 0, mark: 0 });
  const guard = g.frameGuard;
  const run = guard.run.bind(guard);
  guard.run = (where, step) => {
    if (!f.sys) return run(where, step);
    const t0 = performance.now();
    try { return run(where, step); } finally { f.sys[where] = (f.sys[where] ?? 0) + performance.now() - t0; }
  };
  const update = g.update.bind(g);
  g.update = (dt) => {
    const t0 = performance.now();
    f.sys = {};
    try { return update(dt); } finally {
      const ms = performance.now() - t0;
      const sys = f.sys;
      f.sys = null;
      if (f.on) {
        f.ticks.push(ms);
        const w = g.world;
        // Only the slowest ticks keep their systems, so a long run fits.
        f.slow.push({ at: +(w.time - w.actStart).toFixed(2), t0, ms: +ms.toFixed(1), sys, enemies: w.enemies.length, pickups: w.pickups.length });
        if (f.slow.length > 400) { f.slow.sort((a, b) => b.ms - a.ms); f.slow.length = 200; }
      }
    }
  };
  const renderer = g.app.renderer;
  const render = renderer.render.bind(renderer);
  let pixi = 0;
  renderer.render = (...a) => {
    const t0 = performance.now();
    try { return render(...a); } finally { pixi += performance.now() - t0; }
  };
  const ticker = g.app.ticker;
  const tickerUpdate = ticker.update.bind(ticker);
  ticker.update = (time) => {
    const t0 = performance.now();
    pixi = 0;
    const before = f.ticks.length;
    tickerUpdate(time);
    if (!f.on) return;
    const work = performance.now() - t0;
    let ticks = 0;
    for (let i = before; i < f.ticks.length; i++) ticks += f.ticks[i];
    f.callLog.push(f.calls);
    f.calls = 0;
    if (f.last) {
      f.gaps.push(t0 - f.last);
      f.frames.push(work - ticks);
      const w = g.world;
      f.slowDraws.push({ at: +(w.time - w.actStart).toFixed(2), t0, work, ms: +(work - ticks).toFixed(1), pixi: +pixi.toFixed(1), enemies: w.enemies.length, pickups: w.pickups.length });
      if (f.slowDraws.length > 400) { f.slowDraws.sort((a, b) => b.ms - a.ms); f.slowDraws.length = 200; }
    }
    f.last = t0;
  };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.duration < 150) continue;
        f.loaf.push({ at: +(g.world.time - g.world.actStart).toFixed(2), ms: Math.round(e.duration),
          scripts: (e.scripts ?? []).filter((s) => s.duration > 20).map((s) => ({ ms: Math.round(s.duration), what: s.invoker + ' ' + (s.sourceFunctionName || '') + ' ' + String(s.sourceURL || '').replace(/^.*\\/(src|deps)\\//, '$1/').replace(/\\?.*$/, '') })) });
      }
    }).observe({ type: 'long-animation-frame', buffered: false });
  } catch {}
  f.timer = setInterval(() => {
    const w = g.world;
    if (!w || !f.on) return;
    f.counts.push({ at: +(w.time - w.actStart).toFixed(1), enemies: w.enemies.filter((e) => !e.dead).length, all: w.enemies.length, pickups: w.pickups.filter((p) => !p.dead).length, kills: w.kills, heap: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6) });
  }, 1000);
  // Texture uploads, and the files fetched, by the tier's clock.
  const gl = g.app.renderer.gl;
  f.uploads = [];
  for (const name of ['texImage2D', 'texSubImage2D', 'compressedTexImage2D']) {
    const original = gl[name].bind(gl);
    gl[name] = (...a) => {
      const t0 = performance.now();
      const r = original(...a);
      if (!f.on) return r;
      const src = a.find((x) => x && typeof x === 'object' && 'width' in x && !ArrayBuffer.isView(x));
      const w = src ? src.width : typeof a[3] === 'number' ? a[3] : 0;
      const h = src ? src.height : typeof a[4] === 'number' ? a[4] : 0;
      f.uploads.push({ at: +(g.world.time - g.world.actStart).toFixed(1), px: w * h, ms: +(performance.now() - t0).toFixed(2) });
      return r;
    };
  }
  f.calls = 0;
  f.callLog = [];
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const original = gl[name].bind(gl);
    gl[name] = (...a) => { f.calls++; return original(...a); };
  }
  f.fetched = [];
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) { const at = e.name.indexOf('/d2/'); if (f.on && at >= 0) f.fetched.push({ at: +(g.world.time - g.world.actStart).toFixed(1), file: e.name.slice(at + 4).split('?')[0], bytes: e.transferSize || e.encodedBodySize || 0 }); }
    }).observe({ type: 'resource', buffered: false });
  } catch {}
  const __calibrate = () => { const t0 = performance.now(); let x = 0; while (performance.now() - t0 < 30) x += Math.sqrt(x + 1); return t0 + x * 0; };
  f.mark = __calibrate();
})()`;

/** Samples of `profile` between `from` and `to` (performance.now() ms, `offset` to the profile's µs clock): self time by function, and the hottest short stacks. */
function samplesIn(profile: any, offset: number, from: number, to: number) {
  const nodes = new Map<number, any>(profile.nodes.map((n: any) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const self = new Map<string, number>();
  const stacks = new Map<string, number>();
  let t = profile.startTime;
  for (let i = 0; i < profile.samples.length; i++) {
    t += profile.timeDeltas[i];
    const at = t / 1000 - offset;
    if (at < from || at > to) continue;
    const dt = (profile.timeDeltas[i + 1] ?? 0) / 1000;
    const n = nodes.get(profile.samples[i]);
    const f = n.callFrame;
    const key = `${f.functionName || '(anon)'} ${String(f.url).replace(/^.*\/(src|deps)\//, '$1/').replace(/\?.*$/, '')}${f.url ? ':' + (f.lineNumber + 1) : ''}`;
    self.set(key, (self.get(key) ?? 0) + dt);
    const chain: string[] = [];
    for (let id: number | undefined = n.id, d = 0; id !== undefined && d < 7; id = parent.get(id), d++) chain.push(nodes.get(id).callFrame.functionName || '(anon)');
    const sk = chain.join(' < ');
    stacks.set(sk, (stacks.get(sk) ?? 0) + dt);
  }
  const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${v.toFixed(1)} ${k}`);
  return { self: top(self, 6), stacks: top(stacks, 4) };
}

/** The profile's µs clock against performance.now(): where __calibrate's first sample falls, less its mark. */
function calibration(profile: any, mark: number) {
  const ids = new Set(profile.nodes.filter((n: any) => n.callFrame.functionName === '__calibrate').map((n: any) => n.id));
  let t = profile.startTime;
  for (let i = 0; i < profile.samples.length; i++) {
    t += profile.timeDeltas[i];
    if (ids.has(profile.samples[i])) return t / 1000 - mark;
  }
  return null;
}

let vite: ChildProcess | null = null;
const results: any[] = [];
const hero = JSON.parse(readFileSync(join(ROOT, 'tools/harness/heroes/assassin-terror.json'), 'utf8')).checkpoint;
try {
  vite = await ensureVite(ROOT, url);
  for (const size of sizes) {
    const browser = await launch({ port, width: size.width, height: size.height, scale: size.dpr, gpu: args.includes('--gpu'), name: 'cow-stalls' });
    const { cdp } = browser;
    const evaluate = <T = any>(expression: string) => cdp.evaluate<T>(expression);
    const until = async (expression: string, timeout = 180_000) => {
      const t0 = Date.now();
      for (;;) {
        const value = await evaluate(expression).catch(() => null);
        if (value) return value;
        if (Date.now() - t0 > timeout) throw new Error(`Timed out waiting for ${expression}`);
        await sleep(250);
      }
    };
    try {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.dpr, mobile: false });
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${seededRandom.toString()})(7); try { localStorage.setItem('d2s:files', 'hosted'); } catch {}` });
      // The account's save: the harness's Hell's-Baal Assassin, kept for the tiers.
      await cdp.send('Page.navigate', { url: `${url}?class=assassin` });
      await until(`!!window.__hand && !!window.game`);
      await evaluate(`window.__hand.loadSave(${JSON.stringify(JSON.stringify(hero))})`);
      await cdp.send('Page.navigate', { url: `${url}?class=assassin&terror=${tier}&farm&god` });
      await until(`!!window.game?.world?.terror && ['playing', 'levelUp'].includes(window.game.state)`);
      await evaluate(`(async () => {
        const g = window.game;
        g.pendingLevelUps = 0;
        for (let i = 0; i < 100 && g.state === 'levelUp'; i++) { document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 100)); }
        g.build.skills = Object.entries(${JSON.stringify(SKILLS)}).map(([id, level]) => ({ id, level, cooldown: Math.random() }));
        g.keepClassArt?.();
        for (let i = 0; i < 300 && !Object.keys(${JSON.stringify(SKILLS)}).every((id) => g.classArt.ready(id)); i++) await new Promise((r) => setTimeout(r, 100));
      })()`);
      if (profileDir) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
        await cdp.send('Profiler.start');
      }
      await evaluate(HOOKS);
      const filterAB: Record<string, { gap: number; draw: number; calls: number; frames: number }> = {};
      const t0 = Date.now();
      let last = '';
      for (;;) {
        await sleep(5000);
        const s = await evaluate(`(() => { const g = window.game, w = g.world; return { state: g.state, at: w ? +(w.time - w.actStart).toFixed(0) : -1, cow: !!w?.farm, enemies: w ? w.enemies.filter((e) => !e.dead).length : 0 }; })()`).catch(() => null);
        const line = s ? `${s.state} ${s.at}s ${s.enemies} monsters` : 'no answer';
        if (line !== last) console.log(`  ${size.label}: ${line} (${Math.round((Date.now() - t0) / 1000)} s)`);
        last = line;
        if (abAt >= 0 && s && s.at >= abAt && !Object.keys(filterAB).length) {
          await filterTest(evaluate, filterAB);
          if (args.includes('--ab-only')) break;
        }
        if (s && s.state === 'levelUp') await evaluate(`window.game.pendingLevelUps = 0; document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true, cancelable: true }))`).catch(() => {});
        if (!s || !s.cow || s.at >= seconds || !['playing', 'levelUp', 'paused'].includes(s.state) || Date.now() - t0 > Number(opt('real', '2400')) * 1000) break;
      }
      const data = await evaluate(`(() => { const f = window.__cow; f.on = false; clearInterval(f.timer); const r = window.game.app.renderer; return { uploads: f.uploads, fetched: f.fetched, ticks: f.ticks, slow: f.slow, slowDraws: f.slowDraws, frames: f.frames, gaps: f.gaps, loaf: f.loaf, counts: f.counts, mark: f.mark, backbuffer: r.canvas.width + 'x' + r.canvas.height, resolution: r.resolution }; })()`);
      let profile: any = null;
      if (profileDir) {
        ({ profile } = await cdp.send('Profiler.stop'));
        mkdirSync(resolve(profileDir), { recursive: true });
        writeFileSync(join(resolve(profileDir), `cow-${size.label.replace('@', '-')}.cpuprofile`), JSON.stringify(profile));
      }
      const offset = profile ? calibration(profile, data.mark) : null;
      const ticks: number[] = data.ticks;
      const draws: number[] = data.frames;
      const median = percentile(ticks, 50);
      const slowest = data.slow.sort((a: any, b: any) => b.ms - a.ms).slice(0, 12);
      const result = {
        size: size.label,
        backbuffer: data.backbuffer,
        resolution: data.resolution,
        ticks: ticks.length,
        frames: data.frames.length,
        gapP50: percentile(data.gaps, 50),
        tickP50: median,
        tickP95: percentile(ticks, 95),
        tickP99: percentile(ticks, 99),
        tickMax: Math.max(...ticks),
        ticksOver: { 16: ticks.filter((t) => t > 16).length, 33: ticks.filter((t) => t > 33).length, 50: ticks.filter((t) => t > 50).length, 100: ticks.filter((t) => t > 100).length },
        drawP50: percentile(draws, 50),
        drawP95: percentile(draws, 95),
        drawMax: Math.max(...draws),
        loaf: data.loaf.length,
        peakEnemies: Math.max(0, ...data.counts.map((c: any) => c.enemies)),
        peakPickups: Math.max(0, ...data.counts.map((c: any) => c.pickups)),
        kills: data.counts.at(-1)?.kills ?? 0,
        slowest: slowest.map((t: any) => ({
          at: t.at,
          ms: t.ms,
          enemies: t.enemies,
          pickups: t.pickups,
          top: Object.entries(t.sys as Record<string, number>)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([k, v]) => `${k} ${v.toFixed(1)}`)
            .join(', '),
          ...(offset !== null && profile && t.ms > 30 ? { profile: samplesIn(profile, offset, t.t0, t.t0 + t.ms) } : {}),
        })),
        slowDraws: data.slowDraws
          .sort((a: any, b: any) => b.ms - a.ms)
          .slice(0, 8)
          .map((d: any) => ({ ...d, ...(offset !== null && profile && d.ms > 30 ? { profile: samplesIn(profile, offset, d.t0, d.t0 + d.work) } : {}) })),
        filterAB,
        uploads: { count: data.uploads.length, mpx: data.uploads.reduce((a: number, u: any) => a + u.px, 0) / 1e6, ms: data.uploads.reduce((a: number, u: any) => a + u.ms, 0), maxMs: Math.max(0, ...data.uploads.map((u: any) => u.ms)), big: data.uploads.filter((u: any) => u.px >= 1e6).length },
        fetched: { count: data.fetched.length, mb: data.fetched.reduce((a: number, x: any) => a + x.bytes, 0) / 1e6, byFolder: Object.entries(data.fetched.reduce((m: Record<string, number>, x: any) => ((m[x.file.split('/').slice(0, 2).join('/')] = (m[x.file.split('/').slice(0, 2).join('/')] ?? 0) + 1), m), {})).sort((a: any, b: any) => b[1] - a[1]).slice(0, 8), again: Object.entries(data.fetched.reduce((m: Record<string, number>, x: any) => ((m[x.file] = (m[x.file] ?? 0) + 1), m), {})).filter(([, n]: any) => n > 1).length },
        uploadsByTen: Object.entries(data.uploads.reduce((m: Record<string, number>, u: any) => ((m[Math.floor(u.at / 10) * 10] = (m[Math.floor(u.at / 10) * 10] ?? 0) + u.px / 1e6), m), {})).map(([k, v]: any) => `${k}:${v.toFixed(1)}`).join(' '),
        loafs: data.loaf.sort((a: any, b: any) => b.ms - a.ms).slice(0, 6),
        counts: data.counts,
      };
      results.push(result);
      console.log(
        `${size.label} (${result.backbuffer} @${result.resolution}): ${result.ticks} ticks in ${result.frames} frames (gap p50 ${result.gapP50.toFixed(0)} ms); tick p50 ${median.toFixed(1)} / p95 ${result.tickP95.toFixed(1)} / p99 ${result.tickP99.toFixed(1)} / max ${result.tickMax.toFixed(1)} ms; ticks over 16/33/50/100 ms: ${Object.values(result.ticksOver).join('/')}; a frame's draw p50 ${result.drawP50.toFixed(1)} / p95 ${result.drawP95.toFixed(1)} / max ${result.drawMax.toFixed(1)} ms; ${result.loaf} long animation frames over 150 ms; peak ${result.peakEnemies} monsters, ${result.peakPickups} pickups, ${result.kills} kills`,
      );
      for (const t of result.slowest) {
        console.log(`    ${String(t.at).padStart(6)} s  tick ${t.ms} ms (${t.enemies} monsters, ${t.pickups} pickups): ${t.top}`);
        if (t.profile) for (const line of [...t.profile.self, ...t.profile.stacks.map((s: string) => '^ ' + s)]) console.log(`             ${line}`);
      }
      for (const d of result.slowDraws) {
        console.log(`    ${String(d.at).padStart(6)} s  draw ${d.ms} ms (Pixi's render ${d.pixi}; ${d.enemies} monsters, ${d.pickups} pickups)`);
        if (d.profile) for (const line of [...d.profile.self, ...d.profile.stacks.map((s: string) => '^ ' + s)]) console.log(`             ${line}`);
      }
      console.log(`    uploads: ${result.uploads.count} (${result.uploads.mpx.toFixed(1)} MP, ${result.uploads.big} of 1 MP or more), ${result.uploads.ms.toFixed(0)} ms on the main thread, the longest ${result.uploads.maxMs.toFixed(1)} ms; MP by 10 s of the clock: ${result.uploadsByTen}`);
      console.log(`    fetched: ${result.fetched.count} files (${result.fetched.mb.toFixed(1)} MB), ${result.fetched.again} of them more than once; by folder ${result.fetched.byFolder.map(([k, v]: any) => `${k} ${v}`).join(', ')}`);
      for (const l of result.loafs) console.log(`    loaf ${String(l.at).padStart(6)} s  ${l.ms} ms: ${l.scripts.map((s: any) => `${s.ms} ${s.what}`).join(' | ')}`);
    } finally {
      await browser.close();
    }
  }
} finally {
  vite?.kill();
}
if (json) {
  mkdirSync(join(resolve(json), '..'), { recursive: true });
  writeFileSync(resolve(json), JSON.stringify(results, null, 2));
}
