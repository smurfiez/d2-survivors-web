/**
 * The Druid's fire kit against his wind kit in a Terror crowd, in a real Chrome window on the GPU (HOR-4484, HOR-711).
 * A player with an RTX 5090 got 3 fps from the slowest 5% of frames and 584 stalls in a run with Firestorm, Fissure,
 * Volcano and Molten Boulder, and none once Tornado took over. This plays one kit at a time from the dev server, at
 * that player's window (1282×962 at 1.25), and records what each kit puts in the world, the frames, the GPU process's
 * memory and the game's own COPY DIAGNOSTICS.
 *
 * `--target app` plays an installed desktop app instead (`--exe`, a release build, its game found over the DevTools
 * protocol: electron.ts exposeGame), on a data folder of its own (`--data`, which needs the app's extracted d2/ and
 * desktop.json), with D2S_ANGLE set to `--angle`.
 *
 *   node tools/perf/fireKit.ts --kit fire|wind [--target chrome|app] [--url http://localhost:5274] [--exe <path>]
 *     [--data <folder>] [--seconds 120] [--angle d3d11|d3d11on12] [--terror 40] [--act 5] [--power 1] [--json out.json]
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { exposeGame, launchApp } from './electron.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const kit = opt('kit', 'fire');
const base = opt('url', 'http://localhost:5274');
const seconds = Number(opt('seconds', '120'));
const angle = opt('angle', 'd3d11');
const json = opt('json', '');
const port = Number(opt('port', '24930'));

/** The reporter's skills (HOR-4484), and the same slots with the wind line in place of the fire one. */
const KITS: Record<string, Record<string, number>> = {
  fire: { firestorm: 8, eruption: 8, oakSage: 8, moltenBoulder: 1, volcano: 1, shockWave: 1 },
  wind: { twister: 8, tornado: 8, oakSage: 8, hurricane: 1, arcticBlast: 8, shockWave: 1 },
};
const skills = KITS[kit];
if (!skills) throw new Error(`--kit fire or wind, not ${kit}`);

const target = opt('target', 'chrome');
const query = `class=druid&terror=${opt('terror', '40')}&act=${opt('act', '5')}&god&first=oakSage&slots=10&power=${opt('power', '1')}`;
let cdp: Cdp;
let pid: number;
let close: () => Promise<void>;
if (target === 'app') {
  // A packaged app takes remote debugging only on a data folder of its own (HOR-9450, desktop/devTools.ts).
  if (!opt('data', '')) throw new Error('--target app needs --data <a fresh folder>: a packaged app quits on remote debugging on its own folder');
  const app = await launchApp({
    userData: opt('data', ''),
    port,
    binary: opt('exe', `${process.env.LOCALAPPDATA}\\Programs\\D2 Survivors\\D2 Survivors.exe`),
    query,
    env: { D2S_ANGLE: angle },
    args: ['--force-device-scale-factor=1.25'],
  });
  cdp = await app.page(/^app:\/\/game\//);
  await exposeGame(cdp);
  // The player's window: 1282×962 CSS pixels at 1.25 (the app opens its own size; a page target may not reach the window).
  try {
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal', width: 1282, height: 962 } });
  } catch (error) {
    console.warn(`Kept the app's own window size: ${(error as Error).message}`);
  }
  pid = app.proc.pid!;
  close = () => app.close();
} else {
  process.env.CHROME_PATH ??= 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const browser = await launch({
    port,
    width: 1282,
    height: 962,
    scale: 1.25,
    gpu: true,
    headed: true,
    name: 'firekit',
    args: [`--use-angle=${angle}`, '--force-device-scale-factor=1.25'],
  });
  cdp = browser.cdp;
  pid = browser.proc.pid!;
  close = () => browser.close();
  await cdp.send('Page.navigate', { url: `${base}/play/?${query}` });
}

/**
 * The GPU process's memory as Windows counts it: private bytes, and the GPU's dedicated and shared memory it holds. Its
 * parent is the browser process this started, so another Chrome or another copy of the app isn't taken for it.
 */
function gpuProcess() {
  const script = `
    $gpu = Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid}" | Where-Object { $_.CommandLine -match 'type=gpu-process' } | Select-Object -First 1
    if (-not $gpu) { 'none'; exit }
    $p = Get-Process -Id $gpu.ProcessId
    $c = Get-Counter -Counter "\\GPU Process Memory(pid_$($gpu.ProcessId)*)\\Dedicated Usage","\\GPU Process Memory(pid_$($gpu.ProcessId)*)\\Shared Usage" -ErrorAction SilentlyContinue
    $d = ($c.CounterSamples | Where-Object { $_.Path -match 'dedicated' } | Measure-Object CookedValue -Sum).Sum
    $s = ($c.CounterSamples | Where-Object { $_.Path -match 'shared' } | Measure-Object CookedValue -Sum).Sum
    "{0} {1} {2}" -f [math]::Round($p.PrivateMemorySize64/1MB), [math]::Round($d/1MB), [math]::Round($s/1MB)`;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim();
    if (out === 'none') return null;
    const [privateMb, dedicatedMb, sharedMb] = out.split(/\s+/).map(Number);
    return { privateMb, dedicatedMb, sharedMb };
  } catch {
    return null;
  }
}

for (let i = 0; i < 120; i++) {
  if (await cdp.evaluate('!!(window.game && game.world && game.world.player && game.world.time > 1)').catch(() => false)) break;
  await sleep(500);
}
// No level-ups: their screen pauses the run, and the kit stays the reporter's.
await cdp.evaluate('game.gainXp = () => {}; game.offerLevelUp = () => {}');
await cdp.evaluate(`(() => {
  const s = game.build.skills;
  for (const [id, level] of Object.entries(${JSON.stringify(skills)})) {
    const o = s.find((x) => x.id === id);
    if (o) o.level = level; else s.push({ id, level, cooldown: 0 });
  }
})()`);

// The page's own frame probe: every frame's gap, and what the world holds.
await cdp.evaluate(`(() => {
  window.__gaps = [];
  window.__draws = [];
  let last = performance.now();
  let draws = 0;
  const gl = WebGL2RenderingContext.prototype;
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const call = gl[name];
    gl[name] = function (...a) { draws++; return call.apply(this, a); };
  }
  const tick = (now) => { window.__gaps.push(now - last); window.__draws.push(draws); draws = 0; last = now; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
})()`);
const settle = 20;
console.log(`${kit}: settling ${settle} s, then ${seconds} s measured (ANGLE ${angle})`);
await sleep(settle * 1000);
await cdp.evaluate('window.__gaps = []');

const samples: unknown[] = [];
const started = Date.now();
while (Date.now() - started < seconds * 1000) {
  await sleep(10_000);
  const world = await cdp.evaluate(`(() => {
    const w = game.world;
    const count = (o) => (Array.isArray(o) ? o.length : o && typeof o.size === 'number' ? o.size : null);
    const lighting = game.lighting;
    const gl = game.app.renderer.gl;
    return {
      t: Math.round(w.time), kills: w.kills, enemies: count(w.enemies), zones: count(w.zones), missiles: count(w.missiles), projectiles: count(w.projectiles),
      flashes: count(w.flashes), rings: count(w.rings), stage: game.app.stage.children.length,
      layerKids: w.layer ? w.layer.children.length : null,
      textures: game.app.renderer.texture?.managedTextures?.length ?? null,
      renderTargets: game.app.renderer.renderTarget?._renderSurfaceToRenderTargetHash?.size ?? null,
      lights: lighting ? Object.fromEntries(Object.entries(lighting).filter(([, v]) => typeof v === 'number' || Array.isArray(v)).map(([k, v]) => [k, Array.isArray(v) ? v.length : v])) : null,
      heapMb: Math.round(performance.memory.usedJSHeapSize / 1048576),
      draws: (() => { const d = window.__draws.splice(0).sort((a, b) => a - b); return d.length ? { p50: d[d.length >> 1], max: d[d.length - 1] } : null; })(),
    };
  })()`);
  const gpu = gpuProcess();
  const gaps: number[] = await cdp.evaluate('window.__gaps.splice(0)');
  const sorted = [...gaps].sort((a, b) => a - b);
  const q = (p: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] * 10) / 10;
  const sample = { world, gpu, frames: gaps.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: Math.round(sorted.at(-1) ?? 0), over50: gaps.filter((g) => g > 50).length };
  samples.push(sample);
  console.log(JSON.stringify(sample));
}
const report = await cdp.evaluate(`import('/src/game/diagnostics.ts').then((m) => m.diagnosticsReport())`).catch((e) => `diagnostics failed: ${e}`);
console.log(report);
if (json) writeFileSync(json, JSON.stringify({ kit, angle, seconds, samples, report }, null, 2));
await close();
