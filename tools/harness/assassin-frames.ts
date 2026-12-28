/**
 * Where a trap Assassin's frames go in Chrome (HOR-919): a run at the reporting player's point (Normal, Act IV at
 * 29 minutes, ?god) with her kit, played for `--seconds` on the page's own clock, once with the whole kit and once
 * without each of her skills in turn. Each frame's game step (Game.update), scene prep (Game.render, less Pixi's
 * render), Pixi's render and WebGL draw calls are timed in the page; frame gaps come from requestAnimationFrame.
 *
 * Usage (starts its own Vite on --url's port if nothing answers there):
 *   node tools/harness/assassin-frames.ts [--seconds 20] [--url http://localhost:5356/] [--port 9336] [--only all,-shockField]
 *
 * WebGL runs on SwiftShader here, so the frame gap is fill-bound and much slower than a real GPU; the CPU columns
 * (step, prep, Pixi's submission) and the draw calls are what compare.
 */
import type { ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { untilPlaying, waitFor } from './page.ts';
import { ensureVite } from './vite.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = fileURLToPath(new URL('../..', import.meta.url));
const url = opt('url', 'http://localhost:5356/');
const port = Number(opt('port', '9336'));
const seconds = Number(opt('seconds', '20'));

// The player's report (HOR-919).
const SKILLS: [string, number][] = [
  ['infernoSentry', 1],
  ['bladeShield', 1],
  ['shockField', 2],
  ['cloakOfShadows', 4],
  ['psychicHammer', 8],
  ['chargedBoltSentry', 4],
];
const PASSIVES = { fcr: 5, telekinesis: 3, quickness: 5, replenish: 4, vitality: 1, fade: 3 };
const VARIANTS = ['all', ...SKILLS.map(([id]) => `-${id}`)];
const only = opt('only', '').split(',').filter(Boolean);

/** Installs the page's meters once: wrappers on the game's step and render, Pixi's render and WebGL's draws. */
const METERS = `(() => {
  if (window.__m) return;
  const m = (window.__m = { on: false, frames: [], step: 0, prep: 0, pixi: 0, draws: 0, last: 0 });
  const g = window.game;
  const now = () => performance.now();
  const update = g.update.bind(g);
  g.update = (dt) => { const t = now(); update(dt); m.step += now() - t; };
  const render = g.render.bind(g);
  g.render = () => { const t = now(); const p0 = m.pixi; render(); m.prep += now() - t - (m.pixi - p0); };
  const renderer = g.app.renderer;
  const pixi = renderer.render.bind(renderer);
  renderer.render = (...a) => { const t = now(); pixi(...a); m.pixi += now() - t; };
  for (const C of [WebGL2RenderingContext, WebGLRenderingContext]) for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const orig = C.prototype[f];
    if (orig) C.prototype[f] = function (...a) { m.draws++; return orig.apply(this, a); };
  }
  const tick = (t) => {
    if (m.on) {
      if (m.last) m.frames.push({ gap: t - m.last, step: m.step, prep: m.prep, pixi: m.pixi, draws: m.draws, layer: g.world?.layer?.children?.length ?? 0, enemies: g.world?.enemies?.length ?? 0, missiles: (g.world?.missiles?.length ?? 0) + (g.world?.projectiles?.length ?? 0) + (g.world?.zones?.length ?? 0) });
      m.last = t;
    }
    m.step = m.prep = m.pixi = 0;
    m.draws = 0;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;

const kit = (skip: string) => `(() => {
  const g = game;
  g.build.skills = ${JSON.stringify(SKILLS)}.filter(([id]) => id !== ${JSON.stringify(skip)}).map(([id, level]) => ({ id, level, cooldown: 0 }));
  Object.assign(g.build.passives, ${JSON.stringify(PASSIVES)});
  g.pendingLevelUps = 0; g.slotPicks = []; if (g.state === 'levelUp') g.state = 'playing';
})()`;

async function measure(cdp: Cdp, variant: string) {
  const page = `${new URL('play/', url).href}?class=assassin&god&smoke&t=1750&slots=6`;
  await cdp.send('Page.navigate', { url: page });
  if (!(await untilPlaying(cdp, 180_000))) throw new Error('the run never started');
  await cdp.evaluate(kit(variant.slice(1)));
  await cdp.evaluate(`import('/src/game/upgrades.ts').then((u) => u.syncPassives(game.world.player, game.build.passives))`);
  await cdp.evaluate(METERS);
  // Let her traps and the horde build up, keeping the kit as cards come.
  for (let i = 0; i < 20; i++) {
    await cdp.evaluate(kit(variant.slice(1)));
    await sleep(500);
  }
  await cdp.evaluate('(window.__m.frames = [], window.__m.last = 0, window.__m.on = true)');
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    await cdp.evaluate(kit(variant.slice(1)));
    await sleep(500);
  }
  const frames = await cdp.evaluate<any[]>('(window.__m.on = false, window.__m.frames)');
  const mean = (k: string) => frames.reduce((s, f) => s + f[k], 0) / frames.length;
  const p95 = (k: string) => [...frames.map((f) => f[k])].sort((a, b) => a - b)[Math.floor(frames.length * 0.95)];
  const r = (v: number) => Math.round(v * 10) / 10;
  return { variant, frames: frames.length, gap: r(mean('gap')), gapP95: r(p95('gap')), step: r(mean('step')), prep: r(mean('prep')), pixi: r(mean('pixi')), cpuP95: r([...frames.map((f) => f.step + f.prep + f.pixi)].sort((a, b) => a - b)[Math.floor(frames.length * 0.95)]), draws: r(mean('draws')), layer: Math.round(mean('layer')), enemies: Math.round(mean('enemies')), missiles: Math.round(mean('missiles')) };
}

let vite: ChildProcess | null = null;
const rows = [];
try {
  vite = await ensureVite(root, url);
  const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'assassin-frames' });
  try {
    await browser.cdp.send('Page.navigate', { url: new URL('play/', url).href });
    await waitFor(browser.cdp, 'true', 60_000);
    for (const variant of only.length ? only : VARIANTS) {
      const row = await measure(browser.cdp, variant);
      rows.push(row);
      console.log(JSON.stringify(row));
    }
  } finally {
    await browser.close();
  }
} finally {
  vite?.kill('SIGTERM');
}
console.log('\n| Kit | Frames | Gap ms | Gap p95 | Step | Prep | Pixi | CPU p95 | Draws | Layer | Monsters | Missiles |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.variant} | ${r.frames} | ${r.gap} | ${r.gapP95} | ${r.step} | ${r.prep} | ${r.pixi} | ${r.cpuP95} | ${r.draws} | ${r.layer} | ${r.enemies} | ${r.missiles} |`);
process.exit(0);
