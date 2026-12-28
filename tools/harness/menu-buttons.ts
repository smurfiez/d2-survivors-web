/**
 * The campfire's START and the main menu's stones (HOR-506, HOR-507, HOR-497): opens both screens in a headless Chrome on
 * the dev build and checks their rows by the tap targets the dev build lists (window.frontend.targets()).
 *
 * - Campfire: EXIT, START and INVENTORY left to right; START greyed out and
 *   Enter doing nothing until a hero is picked, however long one is lit; then a click on the
 *   Sorceress picks her, START comes alive, and Enter starts her run.
 * - The main menu: PLAY, OPTIONS, SAVES and EXIT in the column, and WEBSITE (where the credits went, HOR-497) and DISCORD
 *   beside NEWS in the top right corner.
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/menu-buttons.ts [--lang en|ko] [--url http://localhost:5355/] [--port 9334] [--shots dir]
 *   --lang    the game's language (default en)
 *   --shots   a screenshot of each screen checked, into dir
 * Exits 1 if any check fails.
 */
import type { ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { ensureVite } from './vite.ts';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

const root = fileURLToPath(new URL('../..', import.meta.url));
const url = opt('url', 'http://localhost:5355/');
const port = Number(opt('port', '9334'));
const lang = opt('lang', 'en');
const shots = flag('shots') ? resolve(opt('shots', '.')) : null;
if (shots) mkdirSync(shots, { recursive: true });
const tag = `desktop-${lang}`;

interface Target {
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  disabled: boolean;
  client: { x: number; y: number; width: number; height: number };
}

const failures: string[] = [];
const expect = (ok: boolean, label: string) => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failures.push(`${tag}: ${label}`);
};

const targets = (cdp: Cdp) => cdp.evaluate<Target[]>('window.frontend ? frontend.targets() : []');
const find = async (cdp: Cdp, label: string) => (await targets(cdp)).find((t) => t.label === label);

async function waitFor(cdp: Cdp, test: string, ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cdp.evaluate<boolean>(`!!(${test})`).catch(() => false)) return true;
    await sleep(250);
  }
  return false;
}

async function enter(cdp: Cdp) {
  const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key });
  await sleep(80);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
}

/** A click at a page point. */
async function press(cdp: Cdp, x: number, y: number) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(80);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function shot(cdp: Cdp, name: string) {
  if (!shots) return;
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(shots, `${tag}-${name}.png`), Buffer.from(data, 'base64'));
}

const centre = (t: Target) => t.x + t.width / 2;

async function campfire(cdp: Cdp) {
  console.log('campfire');
  await cdp.evaluate('game.frontend.context.nav.heroSelect()');
  await waitFor(cdp, "window.frontend && frontend.targets().some((t) => t.label === 'START')", 30_000);
  // Past the fade-in, and long enough for the lit hero to settle.
  await sleep(2500);
  const [exit, start, inventory] = await Promise.all(['EXIT', 'START', 'INVENTORY'].map((l) => find(cdp, l)));
  expect(!!exit && !!start && !!inventory, 'EXIT, START and INVENTORY are drawn');
  expect(!(await find(cdp, 'OK')), 'no OK button');
  if (!exit || !start || !inventory) return;
  expect(exit.y === start.y && start.y === inventory.y && exit.x < start.x && start.x < inventory.x, 'EXIT, START, INVENTORY left to right');
  expect(start.width === inventory.width && Math.abs(centre(start) - 400) < 1, 'START on the medium stone, in the middle (HOR-497)');
  expect(inventory.x === 630 && inventory.width === exit.width, "INVENTORY on a medium stone where D2's OK stood");
  expect(start.disabled, 'START greyed out with no hero picked');
  expect(!inventory.disabled, 'INVENTORY live for the lit hero');

  // Enter waits for a pick too: nothing walks out and no run starts.
  await enter(cdp);
  await sleep(1500);
  expect((await cdp.evaluate<string>('game.state')) === 'select', 'Enter with no hero picked starts nothing');
  expect(!!(await find(cdp, 'START'))?.disabled, 'START still greyed out after Enter');
  await shot(cdp, 'campfire-1-no-hero');

  // The Sorceress (lit, as the last pick) at the fire: her hit box's middle.
  const point = await cdp.evaluate<{ x: number; y: number }>(`(() => {
    const [x, y, w, h] = game.frontend.context.manifest.heroSelect.heroes.sorceress.hit;
    return frontend.client(x + w / 2, y + h / 2);
  })()`);
  await press(cdp, point.x, point.y);
  // A click picks her.
  await sleep(2500);
  expect(!(await find(cdp, 'START'))?.disabled, 'START live once a hero is picked');
  expect((await cdp.evaluate<string>('game.state')) === 'select', 'the pick alone starts nothing');
  await shot(cdp, 'campfire-2-picked');

  await enter(cdp);
  const started = await waitFor(cdp, "['playing', 'levelUp', 'loading'].includes(game.state) || !game.frontend?.open", 60_000);
  expect(started, 'Enter starts the picked hero');
}

async function menu(cdp: Cdp) {
  console.log('menu');
  await waitFor(cdp, "window.frontend && frontend.targets().some((t) => t.label === 'WEBSITE')", 30_000);
  await sleep(1500);
  const [play, options, website, discord] = await Promise.all(['PLAY', 'OPTIONS', 'WEBSITE', 'DISCORD'].map((l) => find(cdp, l)));
  expect(!!play && !!options, 'PLAY and OPTIONS are in the column');
  // No EXIT on the website (the owner, 10 Nov, HOR-7616): a tab closes with the browser. The desktop app's (HOR-7714)
  // stands under OPTIONS: tests/onlineScreen.test.ts.
  expect(!(await find(cdp, 'EXIT')), 'no EXIT stone (HOR-7616)');
  expect(!!website && !!discord, 'WEBSITE and DISCORD are drawn');
  for (const gone of ['CREDITS', "CHARSI'S WARES", 'GET THE DESKTOP APP']) expect(!(await find(cdp, gone)), `no ${gone} stone (HOR-497)`);
  if (play && website) expect(website.y < play.y && website.width < play.width, 'WEBSITE on a small stone above the column');
  await shot(cdp, 'menu');
}

let vite: ChildProcess | null = null;
try {
  vite = await ensureVite(root, url);
  const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'menu-buttons' });
  const { cdp } = browser;
  try {
    // The game's page (HOR-730): the dev server's root is the landing.
    const page = new URL('play/', url).href;
    await cdp.send('Page.navigate', { url: page });
    await waitFor(cdp, 'window.game', 60_000);
    // The language, and the Sorceress as the last pick, so she's the one lit at the fire.
    await cdp.evaluate(`(localStorage.setItem('d2s:lang', '${lang}'), localStorage.setItem('d2-survivors/class/v1', 'sorceress'))`);
    await cdp.send('Page.navigate', { url: page });
    if (!(await waitFor(cdp, 'window.game && game.frontend?.open', 120_000))) throw new Error('the menu never opened');
    await sleep(1500);
    await menu(cdp);
    await campfire(cdp);
  } catch (error) {
    failures.push(`${tag}: ${(error as Error).message}`);
  } finally {
    await browser.close();
  }
} finally {
  vite?.kill('SIGTERM');
}
if (failures.length) {
  console.error(`\n${failures.length} failed:\n${failures.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(`\n${tag}: all checks pass`);
