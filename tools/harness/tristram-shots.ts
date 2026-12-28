/**
 * Screenshots of Tristram laid as D2's own map (HOR-2032), in one muted headless Chrome on the dev build: its way in as
 * the hero comes through the Cairn Stones' portal, its middle with Cain's gibbet at its preset spot, and his rescue (the
 * cage open, Cain out, his portal); then D2's Tristram itself, the whole of tristram.json's map drawn from its tiles and
 * objects as the DS1 lays them, with what blocks walking, the way in, the gibbet and where monsters come in marked on
 * a copy, to compare the run's shots with. The automap over its middle too.
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/tristram-shots.ts [--url http://localhost:5293/] [--port 9347] [--shots dir]
 *     [--class sorceress]
 * The run is a ?class= run under ?inifuss&god, taken to Tristram from the console as config.ts's ?inifuss says.
 */
import type { ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { untilPlaying, waitFor } from './page.ts';
import { ensureVite } from './vite.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

const root = decodeURIComponent(new URL('../..', import.meta.url).pathname);
const url = opt('url', 'http://localhost:5293/');
const port = Number(opt('port', '9347'));
const cls = opt('class', 'sorceress');
const shots = resolve(opt('shots', 'tools/harness/reports/hor-2032'));
mkdirSync(shots, { recursive: true });
const suffix = '-desktop';
const game = new URL('play/', url).href;

async function shot(cdp: Cdp, name: string) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const file = join(shots, `${name}${suffix}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`  ${file}`);
}

/**
 * The whole map as D2 lays it, drawn in the page from tristram.json at `scale`: its floors, their shadows at half, then
 * its walls, objects and roofs by their feet (a roof over whoever is under it). `marks` adds what blocks walking (red),
 * where monsters come in (blue), the way in (magenta) and the gibbet (green). A PNG, base64.
 */
const RENDER = (scale: number, marks: boolean) => `(async () => {
  const manifest = await (await fetch('/d2/tristram.json')).json();
  const map = manifest.maps[0];
  const pages = await Promise.all(manifest.pages.map((file) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = '/d2/' + file; })));
  const x0 = -map.height * 80 - 80, x1 = map.width * 80 + 80, y0 = -400, y1 = (map.width + map.height) * 40 + 80;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((x1 - x0) * ${scale});
  canvas.height = Math.ceil((y1 - y0) * ${scale});
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.scale(${scale}, ${scale});
  g.translate(-x0, -y0);
  const sheet = (s, x, y, frame) => {
    const f = frame % s.frames;
    const sx = s.x + (f % s.columns) * (s.frameWidth + manifest.gap);
    const sy = s.y + Math.floor(f / s.columns) * (s.frameHeight + manifest.gap);
    g.drawImage(pages[s.page], sx, sy, s.frameWidth, s.frameHeight, x - s.originX, y - s.originY, s.frameWidth, s.frameHeight);
    if (s.glow) {
      g.globalCompositeOperation = 'lighter';
      sheet(s.glow, x, y, frame);
      g.globalCompositeOperation = 'source-over';
    }
  };
  const draw = (index, x, y, frame = 0) => sheet(manifest.sheets[index], x, y, frame);
  for (const p of map.pieces) if (p.layer === 'floor') draw(p.sheet, p.x, p.y);
  g.globalAlpha = 0.5;
  for (const p of map.pieces) if (p.layer === 'shadow') draw(p.sheet, p.x, p.y);
  g.globalAlpha = 1;
  const standing = [
    ...map.pieces.filter((p) => p.layer === 'wall' || p.layer === 'roof').map((p) => ({ ...p, z: p.layer === 'roof' ? p.y + 160 : p.y })),
    ...map.objects.map((o) => ({ ...o, z: o.kind === 'wirt' ? -1e9 : o.y })),
  ].sort((a, b) => a.z - b.z);
  for (const p of standing) draw(p.sheet, p.x, p.y, 3);
  if (${marks}) {
    const walls = await import('/src/game/tristramMap.ts');
    const w = walls.MapWalls.of(map, { x: 0, y: 0 });
    g.fillStyle = 'rgba(255, 0, 0, 0.28)';
    for (let y = y0; y < y1; y += 8) for (let x = x0; x < x1; x += 16) if (w.blocked(x, y)) g.fillRect(x - 8, y - 4, 16, 8);
    g.fillStyle = 'rgba(40, 120, 255, 0.9)';
    for (const s of w.spawns) g.fillRect(s.x - 6, s.y - 3, 12, 6);
    const dot = (p, colour) => { g.fillStyle = colour; g.beginPath(); g.ellipse(p.x, p.y, 48, 24, 0, 0, Math.PI * 2); g.fill(); };
    if (map.entry) dot(map.entry, 'rgba(255, 0, 255, 0.9)');
    if (map.gibbet) dot(map.gibbet, 'rgba(0, 220, 0, 0.9)');
  }
  return canvas.toDataURL('image/png').split(',')[1];
})()`;

/** In play and staying so: any level-up card that comes up is taken (its first card), till none has for a moment. */
async function settle(cdp: Cdp) {
  for (let i = 0; i < 20; i++) {
    if (!(await untilPlaying(cdp, 30_000))) throw new Error(`stuck in ${await cdp.evaluate<string>('game.state')}`);
    await sleep(700);
    if ((await cdp.evaluate<string>('game.state')) === 'playing') return;
  }
}

let vite: ChildProcess | null = null;
const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'tristram-shots' });
const { cdp } = browser;
let failed = false;
try {
  vite = await ensureVite(root, url);
  await cdp.send('Page.navigate', { url: `${game}?home` });
  await sleep(2000);
  await cdp.evaluate(`(localStorage.clear(), localStorage.setItem('d2s:files', 'hosted'), 1)`);
  await cdp.send('Page.navigate', { url: `${game}?class=${cls}&god&inifuss=key` });
  if (!(await waitFor(cdp, "window.game && ['playing', 'levelUp'].includes(game.state)", 180_000))) throw new Error('the run never started');
  await settle(cdp);
  await cdp.evaluate("(game.travel('tristram'), 1)");
  if (!(await waitFor(cdp, "game.world.tristram && game.state === 'playing'", 60_000))) throw new Error('never into Tristram');
  if (!(await cdp.evaluate<boolean>('!!game.tristramMap'))) throw new Error("Tristram wasn't laid as D2's map (no tristram.json?)");
  await sleep(1500);
  await settle(cdp);
  await shot(cdp, '1-entrance');

  // Its middle: the hero a few strides south-east of the gibbet, the monsters come in round her.
  await cdp.evaluate(`(() => { const g = game.search.gibbet.logic; const p = game.world.walls.nearestOpen(g.x + 140, g.y + 90); game.world.player.x = p.x; game.world.player.y = p.y; game.walkTarget = null; })()`);
  await sleep(6000);
  await settle(cdp);
  await shot(cdp, '2-middle-gibbet');
  // The automap over it: D2's cels for the map's tiles (its room's, scenery.json's tristram).
  await cdp.evaluate("(game.automap.toggle(), 1)");
  await sleep(1200);
  await shot(cdp, '2b-automap');
  while ((await cdp.evaluate<string>('game.automap.toggle()')) !== 'off');

  // His rescue: she walks into the cage, it drops open, he steps out and opens his portal.
  await cdp.evaluate(`(() => { const g = game.search.gibbet.logic; game.walkTarget = { x: g.x, y: g.y }; })()`);
  if (!(await waitFor(cdp, '!!game.search.rescue', 30_000))) throw new Error('walking into the gibbet never dropped it open');
  await sleep(2300);
  await settle(cdp);
  await shot(cdp, '3-rescue');
  await sleep(1400);
  await settle(cdp);
  await shot(cdp, '4-rescue-portal');

  // D2's Tristram itself, from the map the run laid.
  writeFileSync(join(shots, 'd2-tristram.png'), Buffer.from(await cdp.evaluate<string>(RENDER(0.25, false)), 'base64'));
  writeFileSync(join(shots, 'd2-tristram-marked.png'), Buffer.from(await cdp.evaluate<string>(RENDER(0.25, true)), 'base64'));
  console.log(`  ${join(shots, 'd2-tristram.png')}`);
} catch (error) {
  failed = true;
  console.error((error as Error).message);
  await shot(cdp, 'failed').catch(() => {});
} finally {
  await browser.close();
  vite?.kill('SIGTERM');
}
process.exit(failed ? 1 : 0);
