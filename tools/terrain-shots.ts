/**
 * Screenshots of every area's ground and scenery, and of the hero walking over each act's borders (HOR-221), for
 * reviewing terrain against D2. Starts the dev server and one muted headless Chrome (tools/video/browser.ts), opens
 * the game at each area's time (`?t=`), takes the monsters off the field so the land shows, and saves PNGs.
 *
 *   node tools/terrain-shots.ts <out dir> [--port 19700] [--vite <port>] [--only areas|borders] [--every]
 *     [--match <name part>[,<name part>…]] [--measure]
 *
 * Chrome listens on --port, the dev server on --vite (else the port after Chrome's). --every walks into every border
 * that changes the floor, not just each act's first that changes the look (HOR-263). --measure counts, with each area's
 * shot, the draw calls a frame (over 60 frames), the sprites in the world layer and the textures' GPU bytes, all and the
 * floor's and the scenery's pages apart (HOR-4917), into terrain.json beside the land's state.
 *
 * Dev only: it drives the dev build's `window.game`. public/d2 must be extracted.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, sleep } from './video/browser.ts';
import { actStretches } from '../src/game/terrain.ts';
import { ACT_LENGTH } from '../src/game/acts/index.ts';

const args = process.argv.slice(2);
const out = args.find((a) => !a.startsWith('--') && !/^\d+$/.test(a));
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
if (!out) throw new Error('usage: node tools/terrain-shots.ts <out dir> [--port 19700] [--vite <port>] [--only areas|borders] [--every] [--match name,…]');
const port = Number(flag('port') ?? 19700);
const vitePort = Number(flag('vite') ?? port + 1);
const every = args.includes('--every');
const only = flag('only');
const measure = args.includes('--measure');
const match = flag('match')?.toLowerCase().split(',');
mkdirSync(out, { recursive: true });

const WIDTH = 1280;
const HEIGHT = 800;

interface Shot {
  name: string;
  /** Run time to open at. */
  t: number;
  /** For a border: walk this way (screen x, y) and shoot at these seconds of walking after the border shows. */
  walk?: { x: number; y: number; at: number[] };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const shots: Shot[] = [];
for (let act = 0; act < 5; act++) {
  const stretches = actStretches(act);
  for (const s of stretches) {
    const end = Number.isFinite(s.end) ? s.end : ACT_LENGTH + 20;
    // Well inside the stretch, so no border of the last one is still closing.
    const at = Math.min(end - 2, s.start + Math.max(6, (end - s.start) * 0.6));
    shots.push({ name: `a${act + 1}-${String(s.index).padStart(2, '0')}-${slug(s.area.name)}`, t: act * ACT_LENGTH + at });
  }
  // A border each act: the first that changes the look (or with --every, each that changes the floor), walked into
  // toward the lower right.
  const borders = every
    ? stretches.filter((s, i) => i > 0 && s.area.floor !== stretches[i - 1].area.floor)
    : stretches.filter((s, i) => i > 0 && (s.area.floor !== stretches[i - 1].area.floor || s.area.scenery !== stretches[i - 1].area.scenery)).slice(0, 1);
  for (const border of borders) {
    shots.push({
      name: `a${act + 1}-border-${slug(stretches[border.index - 1].area.name)}-to-${slug(border.area.name)}`,
      t: act * ACT_LENGTH + border.start - 1.5,
      walk: { x: 1, y: 0.5, at: [3, 5, 7] },
    });
  }
}
const wanted = shots.filter((s) => (!only || (only === 'borders') === !!s.walk) && (!match || match.some((m) => s.name.includes(m))));

const vite = spawn('npx', ['vite', '--port', String(vitePort), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
const base = `http://localhost:${vitePort}/`;
for (let i = 0; ; i++) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {
    // Not up yet.
  }
  if (i > 200) throw new Error('vite did not come up');
  await sleep(100);
}
const browser = await launch({ port, width: WIDTH, height: HEIGHT, scale: 1, gpu: true, name: 'terrain' });
const { cdp } = browser;

/** In the page: no monsters, no level-ups, the hero steered by `window.__steer`. */
const quiet = `(() => {
  const game = window.game;
  game.director.update = () => {};
  game.gainXp = () => {};
  window.__steer = { x: 0, y: 0 };
  game.input.moveVector = () => window.__steer;
  const clear = () => {
    for (const e of game.world.enemies) if (!e.dead) { e.dead = true; e.sprite.destroy(); }
  };
  clear();
  setInterval(clear, 100);
  return true;
})()`;

/**
 * In the page: draw calls a frame over 60 frames (the WebGL context's draw calls, counted), the sprites in the world
 * layer, and the GPU bytes of every texture Pixi holds (decoded RGBA), and of the floor's and the scenery's apart.
 */
const MEASURE = `(async () => {
  const game = window.game;
  const gl = game.app.renderer.gl;
  const counts = [];
  let calls = 0;
  const originals = {};
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    originals[name] = gl[name];
    gl[name] = (...a) => { calls++; return originals[name].apply(gl, a); };
  }
  for (let i = 0; i < 60; i++) {
    calls = 0;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    counts.push(calls);
  }
  for (const name in originals) gl[name] = originals[name];
  const bytes = { all: 0, tiles: 0, scenery: 0 };
  for (const s of Object.values(game.app.renderer.texture._managedTextures.items)) {
    if (!s) continue;
    const n = s.pixelWidth * s.pixelHeight * 4;
    const label = String(s.label ?? s.resource?.src ?? s.resource?.currentSrc ?? '');
    bytes.all += n;
    if (label.includes('/tiles/')) bytes.tiles += n;
    if (label.includes('/scenery/')) bytes.scenery += n;
  }
  counts.sort((a, b) => a - b);
  const mb = (n) => Math.round(n / 1e5) / 10;
  return { draws: counts[counts.length >> 1], drawsMax: counts[counts.length - 1], sprites: game.world.layer.children.length, gpuMB: mb(bytes.all), tilesMB: mb(bytes.tiles), sceneryMB: mb(bytes.scenery) };
})()`;

const report: Record<string, unknown> = {};
try {
  for (const shot of wanted) {
    try {
      await take(shot);
    } catch (e) {
      console.warn(`${shot.name}: ${(e as Error).message}`);
    }
  }
} finally {
  writeFileSync(join(out, 'terrain.json'), JSON.stringify(report, null, 1));
  await browser.close();
  vite.kill('SIGTERM');
}

/** One shot: the game opened at its time with the monsters off, then the land, a room, or a border walked into. */
async function take(shot: Shot) {
  // His first card taken as Double Swing, his start before HOR-420 (config.ts ?first), so the shot isn't held on it.
  await cdp.send('Page.navigate', { url: `${base}?class=barbarian&god&t=${shot.t.toFixed(1)}&first=doubleSwing` });
  await sleep(1500);
  let ok = false;
  for (let i = 0; i < 600; i++) {
    ok = await cdp.evaluate(`!!(window.game && window.game.world && window.game.state === 'playing')`).catch(() => false);
    if (ok) break;
    await sleep(100);
  }
  if (!ok) throw new Error('never got to playing');
  await cdp.evaluate(quiet);
  const save = async (name: string) => {
    const png = await cdp.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `${name}.png`), Buffer.from(png.data, 'base64'));
    report[name] = await cdp.evaluate(`window.game.terrainState()`);
    if (measure) report[`${name}.measure`] = await cdp.evaluate(MEASURE);
    console.log(name, JSON.stringify(report[name]), measure ? JSON.stringify(report[`${name}.measure`]) : '');
  };
  if (!shot.walk) {
    // The floor's and the scenery's art in, and a moment for it to settle.
    await sleep(6000);
    await save(shot.name);
    // The nearest of the area's preset rooms (presets.ts), if it has any: the hero steps beside it.
    const room = await cdp.evaluate(`import('/src/game/presets.ts').then((m) => {
      const plan = window.game.scenery.set?.plan;
      if (!plan) return null;
      let best = null;
      for (let px = -3; px <= 3; px++) for (let py = -3; py <= 3; py++) {
        const site = m.siteOf(plan, px, py);
        if (!site) continue;
        const r = plan.rooms[site.room];
        const at = m.toWorld(site.tx + r.width / 2, site.ty + r.height / 2);
        const d = Math.hypot(at.x, at.y);
        if (!best || d < best.d) best = { ...at, d };
      }
      if (!best) return null;
      const p = window.game.world.player;
      p.x = best.x;
      p.y = best.y + 60;
      return best;
    })`);
    if (room) {
      await sleep(2500);
      await save(`${shot.name}-room`);
    }
    return;
  }
  // Wait for the border to be laid out (its art in), then walk into it.
  for (let i = 0; i < 200; i++) {
    if (await cdp.evaluate(`window.game.terrainState()?.radius != null`)) break;
    await sleep(100);
  }
  await sleep(300);
  await cdp.evaluate(`window.__steer = { x: ${shot.walk.x}, y: ${shot.walk.y} }`);
  let walked = 0;
  for (const at of shot.walk.at) {
    await sleep((at - walked) * 1000);
    walked = at;
    await save(`${shot.name}-${at}s`);
  }
}
