/**
 * Screenshots of the Charms window (HOR-1367), in one muted headless Chrome on the dev build: the camp's character
 * screen with a hero's panel holding a Grand Charm skiller of her class, Gheed's Fortune, a Large Charm and Small
 * Charms, another Grand Charm in her inventory: the screen with the window shut and its button up close, the window open
 * in the paper doll's place, a charm's item box, its name's hover box of what the charms give, that Grand Charm held over
 * the window, and shut again. The charms are rolled in the page by the game's own items.ts.
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/charm-shots.ts [--lang en|ko] [--url http://localhost:5191/] [--port 9338]
 *     [--shots dir] [--class sorceress]
 */
import type { ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { press, waitFor } from './page.ts';
import { ensureVite } from './vite.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

const root = decodeURIComponent(new URL('../..', import.meta.url).pathname);
const url = opt('url', 'http://localhost:5191/');
const port = Number(opt('port', '9338'));
const lang = opt('lang', 'en');
const cls = opt('class', 'sorceress');
const shots = resolve(opt('shots', 'tools/harness/reports/hor-1367'));
mkdirSync(shots, { recursive: true });
const suffix = `-desktop${lang === 'en' ? '' : `-${lang}`}`;
const game = new URL('play/', url).href;
/** The Charms window's button, on the frame's ornament. */
const BUTTON = '.charms-button.on-frame';

async function shot(cdp: Cdp, name: string) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const file = join(shots, `${name}${suffix}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`  ${file}`);
}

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
  await sleep(600);
}

/** The hero's charms, rolled by the game's items.ts and laid in her window and inventory. */
const CHARMS = `(async () => {
  const items = await import('/src/game/items.ts');
  const cls = game.kit.id;
  const roll = (base, ok) => {
    for (let i = 0; i < 50000; i++) {
      const item = items.rollBase(base, 'magic', 0, 99, cls);
      if (ok(item)) return item;
    }
    throw new Error('no ' + base);
  };
  const two = (item) => item.mods.length >= 2;
  const skiller = roll('Grand Charm', (it) => it.mods.some((m) => /^skilltab/.test(m.stat)) && items.itemClasses(it).includes(cls) && two(it));
  const large = roll('Large Charm', (it) => two(it) && it.mods.some((m) => m.stat === 'life'));
  const small = [0, 1, 2].map(() => roll('Small Charm', (it) => two(it)));
  const gheed = items.makeUnique(items.uniqueList().find((u) => u.name === "Gheed's Fortune"), 0, 80);
  const spare = roll('Grand Charm', (it) => it.mods.some((m) => /^skilltab/.test(m.stat)) && !items.itemClasses(it).includes(cls));
  skiller.at = { x: 0, y: 0 };
  gheed.at = { x: 1, y: 0 };
  large.at = { x: 2, y: 0 };
  small[0].at = { x: 3, y: 0 };
  small[1].at = { x: 3, y: 1 };
  small[2].at = { x: 4, y: 0 };
  game.save.charmsByClass = { ...(game.save.charmsByClass ?? {}), [cls]: [skiller, gheed, large, ...small] };
  const inv = (game.save.inventoryByClass[cls] ??= []);
  delete spare.at;
  inv.push(spare);
  return skiller.name;
})()`;

let vite: ChildProcess | null = null;
const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'charm-shots' });
const { cdp } = browser;
let failed = false;
try {
  vite = await ensureVite(root, url);
  await cdp.send('Page.navigate', { url: `${game}?home` });
  await sleep(2000);
  await cdp.evaluate(
    `(localStorage.clear(), localStorage.setItem('d2s:lang', ${JSON.stringify(lang)}), localStorage.setItem('d2s:files', 'hosted'), localStorage.setItem('d2-survivors/class/v1', ${JSON.stringify(cls)}), 1)`,
  );
  await cdp.send('Page.navigate', { url: `${game}?camp` });
  if (!(await waitFor(cdp, 'window.game && game.frontend?.open', 120_000))) throw new Error('the title never came');
  await cdp.evaluate('game.frontend.context.nav.heroSelect()');
  if (!(await waitFor(cdp, `game.state === 'camp' && game.camp && game.camp.heroes.length > 0`, 120_000))) throw new Error('PLAY never led into the camp');
  await sleep(2500);
  console.log(`  her skiller: ${await cdp.evaluate<string>(CHARMS)}`);

  await press(cdp, 'I');
  if (!(await waitFor(cdp, "!document.getElementById('character').classList.contains('hidden')", 10_000))) throw new Error('the character screen never opened');
  await sleep(800);
  await shot(cdp, '1-character');
  // Its button up close, on the frame's ornament.
  const at = await cdp.evaluate<{ x: number; y: number; width: number; height: number }>(
    `(() => { const r = document.querySelector(${JSON.stringify(BUTTON)}).getBoundingClientRect(); return { x: r.left - 40, y: r.top - 40, width: r.width + 80, height: r.height + 80 }; })()`,
  );
  const close = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { ...at, scale: 4 } });
  writeFileSync(join(shots, `8-button-closeup${suffix}.png`), Buffer.from(close.data, 'base64'));
  await clickSelector(cdp, BUTTON);
  if (!(await waitFor(cdp, "document.getElementById('charm-panel').checkVisibility() && document.querySelectorAll('#charms .item').length === 6", 10_000))) throw new Error('the Charms window never showed its charms');
  await sleep(600);
  await shot(cdp, '2-charms-window');
  // A charm's box: the skiller's, then Gheed's Fortune's.
  const tiles = await cdp.evaluate<{ x: number; y: number }[]>(
    `[...document.querySelectorAll('#charms .item')].map((n) => { const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })`,
  );
  for (const [i, name] of [[0, '3-box-skiller'], [1, '4-box-gheed']] as const) {
    await hover(cdp, tiles[i]);
    await sleep(700);
    await shot(cdp, name);
  }
  // What its charms give: the hover box of its name.
  await hover(cdp, { x: 5, y: 5 });
  await sleep(300);
  const title = await middle(cdp, '.charms-title');
  if (!title) throw new Error('no Charms title');
  await hover(cdp, title);
  await sleep(700);
  await shot(cdp, '5-summary');
  // A charm on its way: the Grand Charm in her inventory picked up and held over the window's free cells.
  await hover(cdp, { x: 5, y: 5 });
  await sleep(300);
  await clickSelector(cdp, '#inventory .item');
  const free = await cdp.evaluate<{ x: number; y: number }>(
    `(() => { const r = document.getElementById('charms').getBoundingClientRect(); return { x: r.right - r.width / 10, y: r.top + r.height / 2 }; })()`,
  );
  await hover(cdp, free);
  await sleep(700);
  await shot(cdp, '6-moving-charm');
  // Put back, then shut again by its button.
  await press(cdp, 'Escape');
  await hover(cdp, { x: 5, y: 5 });
  await clickSelector(cdp, BUTTON);
  if (!(await waitFor(cdp, "!document.getElementById('charm-panel').checkVisibility()", 10_000))) throw new Error('the Charms window never shut');
  await hover(cdp, { x: 5, y: 5 });
  await sleep(600);
  await shot(cdp, '7-button-closed');
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  vite?.kill();
}
process.exit(failed ? 1 : 0);
