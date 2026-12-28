/**
 * Screenshots of Deckard Cain in the camp and D2's Quest Log (HOR-1635, HOR-1637), in one muted headless Chrome on the
 * dev build: the camp before his rescue (no Cain) with the log holding the Search for Cain alone; the camp after it, his
 * name lit under the pointer; a click on him handing over what he holds and opening the log; its tabs and its states
 * (owed, done, a gift used in blue, progress), a reward's item box; and a run with the log over it, then a quest's
 * completion: its gold line and the Quest Log's button flashing.
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/quest-shots.ts [--lang en|ko] [--url http://localhost:5191/] [--port 9337]
 *     [--shots dir] [--class sorceress]
 * The save is written in the page by the game's own modules: Cain's record is questLog.ts devCainRecord's 'log'.
 */
import type { ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { press, untilPlaying, waitFor } from './page.ts';
import { ensureVite } from './vite.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

const root = decodeURIComponent(new URL('../..', import.meta.url).pathname);
const url = opt('url', 'http://localhost:5191/');
const port = Number(opt('port', '9337'));
const lang = opt('lang', 'en');
const cls = opt('class', 'sorceress');
const shots = resolve(opt('shots', 'tools/harness/reports/hor-1637'));
mkdirSync(shots, { recursive: true });
const suffix = `-desktop${lang === 'en' ? '' : `-${lang}`}`;
const game = new URL('play/', url).href;

async function shot(cdp: Cdp, name: string) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const file = join(shots, `${name}${suffix}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`  ${file}`);
}

/** The save written in the page: Cain's record `mode` ('none', 'free' or 'log'), the class remembered. */
const SAVE = (mode: string) => `(async () => {
  const meta = await import('/src/game/meta.ts');
  const log = await import('/src/game/questLog.ts');
  const save = meta.loadSave(${JSON.stringify(cls)});
  // The camp's first-visit hint off, so the shots show Cain's name clear.
  save.waypointFound = true;
  if (${JSON.stringify(mode)} === 'none') delete save.cain;
  else save.cain = log.devCainRecord([${JSON.stringify(cls)}], ${JSON.stringify(mode)});
  meta.writeSave(save, true);
  localStorage.setItem('d2-survivors/class/v1', ${JSON.stringify(cls)});
  return 1;
})()`;

/** A world point's place in the page (CSS px). */
const pagePoint = (cdp: Cdp, at: string) =>
  cdp.evaluate<{ x: number; y: number }>(`(() => {
    const p = ${at};
    const rect = game.app.canvas.getBoundingClientRect();
    const k = rect.width / game.app.screen.width;
    return { x: rect.left + (game.layer.position.x + p.x * game.scale) * k, y: rect.top + (game.layer.position.y + p.y * game.scale) * k };
  })()`);

/** An element's middle in the page, or null. */
const middle = (cdp: Cdp, selector: string) =>
  cdp.evaluate<{ x: number; y: number } | null>(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);

async function hover(cdp: Cdp, { x, y }: { x: number; y: number }) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
}

/** A real click. */
async function click(cdp: Cdp, { x, y }: { x: number; y: number }) {
  await hover(cdp, { x, y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(80);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function clickSelector(cdp: Cdp, selector: string) {
  const at = await middle(cdp, selector);
  if (!at) throw new Error(`nothing at ${selector}`);
  await click(cdp, at);
  await sleep(500);
}

/** Into the camp with Cain's record `mode`, as the class: the title, then PLAY. */
async function camp(cdp: Cdp, mode: string) {
  await cdp.evaluate(SAVE(mode));
  await cdp.send('Page.navigate', { url: `${game}?camp` });
  if (!(await waitFor(cdp, 'window.game && game.frontend?.open', 120_000))) throw new Error('the title never came');
  await cdp.evaluate('game.frontend.context.nav.heroSelect()');
  if (!(await waitFor(cdp, `game.state === 'camp' && game.camp && game.camp.heroes.length > 0`, 120_000))) throw new Error('PLAY never led into the camp');
  await sleep(2500);
}

const QUESTLOG_OPEN = "!document.getElementById('quest-log').classList.contains('hidden')";

let vite: ChildProcess | null = null;
const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'quest-shots' });
const { cdp } = browser;
let failed = false;
try {
  vite = await ensureVite(root, url);
  await cdp.send('Page.navigate', { url: `${game}?home` });
  await sleep(2000);
  await cdp.evaluate(`(localStorage.clear(), localStorage.setItem('d2s:lang', ${JSON.stringify(lang)}), localStorage.setItem('d2s:files', 'hosted'), 1)`);

  // Before the rescue: no Cain by the fire, and the log holds the Search for Cain alone.
  await camp(cdp, 'none');
  if (await cdp.evaluate<boolean>("!!game.camp.view.npc('cain2')")) throw new Error('Cain stands in the camp before his rescue');
  await cdp.evaluate(`(() => { game.world.player.x = 1600; game.world.player.y = 1900; })()`);
  await sleep(800);
  await shot(cdp, '1-camp-before-rescue');
  await press(cdp, 'Q');
  if (!(await waitFor(cdp, QUESTLOG_OPEN, 10_000))) throw new Error('Q never opened the Quest Log');
  await sleep(800);
  await shot(cdp, '2-log-before-rescue');

  // Freed, with a log of every state: Cain stands by the fire, named under the pointer.
  await camp(cdp, 'log');
  if (!(await cdp.evaluate<boolean>("!!game.camp.view.npc('cain2')"))) throw new Error('Cain never stood in the camp once freed');
  await cdp.evaluate(`(() => { const c = game.camp.view.npc('cain2'); game.world.player.x = c.x + 64; game.world.player.y = c.y + 40; game.walkTarget = null; })()`);
  await sleep(800);
  // Before he's talked to: the rewards he holds, owed.
  await press(cdp, 'Q');
  if (!(await waitFor(cdp, QUESTLOG_OPEN, 10_000))) throw new Error('Q never opened the Quest Log in the camp');
  await sleep(500);
  await shot(cdp, '3a-log-owed');
  await press(cdp, 'Escape');
  const cain = await pagePoint(cdp, "(() => { const c = game.camp.view.npc('cain2'); return { x: c.x, y: c.y - 40 }; })()");
  await hover(cdp, cain);
  await sleep(600);
  await shot(cdp, '3-camp-cain');
  // A click on him: his rewards owed handed over, then the log, on the tab whose reward he just handed.
  await click(cdp, cain);
  if (!(await waitFor(cdp, QUESTLOG_OPEN, 15_000))) throw new Error('a click on Cain never opened the Quest Log');
  await sleep(300);
  await shot(cdp, '4-log-completing');
  await sleep(1500);
  await shot(cdp, '5-log-handed');
  // Each tab, and on Normal the quests that show each state.
  for (const [i, name] of [[0, 'normal'], [1, 'nightmare'], [2, 'hell'], [3, 'terror']] as const) {
    await clickSelector(cdp, `#quest-log .ql-tab:nth-of-type(${i + 1})`);
    await sleep(300);
    await shot(cdp, `6-log-${name}`);
  }
  await clickSelector(cdp, '#quest-log .ql-tab:nth-of-type(1)');
  for (const id of ['N1', 'N3', 'N5']) {
    await clickSelector(cdp, `#quest-log .ql-quest[data-quest="${id}"]`);
    await shot(cdp, `7-log-${id}`);
  }
  // A reward's item box.
  await clickSelector(cdp, '#quest-log .ql-quest[data-quest="N5"]');
  await clickSelector(cdp, '#quest-log .ql-quest[data-quest="N4"]');
  await clickSelector(cdp, '#quest-log .ql-tab:nth-of-type(2)');
  await clickSelector(cdp, '#quest-log .ql-quest[data-quest="M4"]');
  const reward = await middle(cdp, '#quest-log .ql-reward');
  if (reward) {
    await hover(cdp, reward);
    await sleep(400);
    await shot(cdp, '8-log-reward-box');
  }
  await press(cdp, 'Escape');
  if (await cdp.evaluate<boolean>(QUESTLOG_OPEN)) throw new Error('Esc never shut the Quest Log');

  // A run: the log over it on its tier's tab, the run held; then a quest's completion.
  await cdp.send('Page.navigate', { url: `${game}?class=${cls}&god` });
  if (!(await waitFor(cdp, "window.game && ['playing', 'levelUp'].includes(game.state)", 180_000))) throw new Error('the run never started');
  await sleep(3000);
  if (!(await untilPlaying(cdp))) throw new Error('the run never came into play');
  await sleep(1500);
  if (!(await untilPlaying(cdp))) throw new Error('the run never came into play');
  await press(cdp, 'Q');
  if (!(await waitFor(cdp, QUESTLOG_OPEN, 10_000))) throw new Error('Q never opened the Quest Log in the run');
  const held = await cdp.evaluate<number>('game.world.time');
  await sleep(1500);
  if ((await cdp.evaluate<number>('game.world.time')) !== held) throw new Error('the run went on under the Quest Log');
  await clickSelector(cdp, '#quest-log .ql-quest[data-quest="N2"]');
  await shot(cdp, '9-run-log');
  await press(cdp, 'Escape');
  await cdp.evaluate("(game.questCompleted('N4'), 1)");
  // The mini panel open, its Quest Log button flashing.
  await clickSelector(cdp, '#mini-toggle');
  await sleep(700);
  await shot(cdp, '10-run-quest-completed');
} catch (error) {
  failed = true;
  console.error((error as Error).message);
  await shot(cdp, 'failed').catch(() => {});
} finally {
  await browser.close();
  vite?.kill('SIGTERM');
}
process.exit(failed ? 1 : 0);
