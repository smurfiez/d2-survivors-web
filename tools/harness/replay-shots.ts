/**
 * Screenshots of replaying a cleared Terror tier (HOR-1333), in one muted headless Chrome on the dev build: the camp's
 * waypoint panel with its "Replay a cleared tier" row for a hero whose tier open is 50 and best 49, tier 47 replayed
 * last; the replay panel it opens, on its 41-49 tab with 47 lit; its 21-30 tab; a destination's hover box; then a hero
 * whose best is 87, the panel's page arrows at its foot, and the older page they lead to.
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/replay-shots.ts [--lang en|ko] [--url http://localhost:5193/] [--port 9338]
 *     [--shots dir] [--class sorceress]
 * The saves are built in the page by the game's own calls: Hell's Baal opens the tiers for a banked hero (a level-1
 * one, which the save reads as any), each tier is taken and cleared up to the best (terror.ts beginTier, tierCleared),
 * and a replay of 47 begun and cleared (beginReplay, replayCleared).
 */
import type { ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { waitFor } from './page.ts';
import { ensureVite } from './vite.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

const root = decodeURIComponent(new URL('../..', import.meta.url).pathname);
const url = opt('url', 'http://localhost:5193/');
const port = Number(opt('port', '9338'));
const lang = opt('lang', 'en');
const cls = opt('class', 'sorceress');
const shots = resolve(opt('shots', 'tools/harness/reports/hor-1333/v2'));
mkdirSync(shots, { recursive: true });
const suffix = `-desktop${lang === 'en' ? '' : `-${lang}`}`;
const game = new URL('play/', url).href;

async function shot(cdp: Cdp, name: string) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const file = join(shots, `${name}${suffix}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`  ${file}`);
}

/** The save, by the game's own calls: the tiers climbed to `best`, tier `best + 1` open, tier `last` replayed last. */
const SAVE = (best: number, last: number) => `(async () => {
  const meta = await import('/src/game/meta.ts');
  const terror = await import('/src/game/terror.ts');
  const cls = ${JSON.stringify(cls)};
  localStorage.removeItem('d2-survivors/save/v1');
  const save = meta.loadSave(cls);
  save.waypointFound = true;
  save.unlocked = { ...save.unlocked, [cls]: 'hell' };
  meta.bankHero(save, terror.freshTierHero(cls));
  terror.openTerror(save, cls);
  for (let tier = 1; tier <= ${best}; tier++) {
    terror.beginTier(save, cls, 0);
    terror.tierCleared(save, cls, tier);
  }
  terror.beginReplay(save, cls, ${last});
  terror.replayCleared(save, cls);
  meta.writeSave(save, true);
  localStorage.setItem('d2-survivors/class/v1', cls);
  const record = terror.terrorOf(save, cls);
  return JSON.stringify({ open: record.open, best: record.best, pick: record.pick });
})()`;

/** An element's middle in the page, or null. */
const middle = (cdp: Cdp, selector: string, index = 0) =>
  cdp.evaluate<{ x: number; y: number } | null>(`(() => {
    const node = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);

/** A real click. */
async function click(cdp: Cdp, { x, y }: { x: number; y: number }) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(80);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function clickSelector(cdp: Cdp, selector: string, index = 0) {
  const at = await middle(cdp, selector, index);
  if (!at) throw new Error(`nothing at ${selector} #${index}`);
  await click(cdp, at);
  await sleep(600);
}

/** The pointer off the panel, so no hover box stands over a shot that isn't one's. */
const away = (cdp: Cdp) => cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 300 }).then(() => sleep(300));

/** The labels of the rows and tabs in view, for the log. */
const shown = (cdp: Cdp) =>
  cdp.evaluate<string>(`[...document.querySelectorAll('#waypoint-panel .wp-tab')].map((t) => t.getAttribute('aria-label') + (t.classList.contains('open') ? '*' : '')).join(' ') + ' | ' + [...document.querySelectorAll('#waypoint-panel .wp-row')].map((r) => r.getAttribute('aria-label') + (r.classList.contains('current') ? '*' : '')).join(', ')`);

/** Into the camp as the class with the save `best`/`last`, and up to its waypoint, its panel on the tiers' offers. */
async function waypoint(cdp: Cdp, best: number, last: number) {
  await cdp.send('Page.navigate', { url: `${game}?home` });
  if (!(await waitFor(cdp, 'true', 60_000))) throw new Error('the page never came');
  console.log(`ladder: ${await cdp.evaluate<string>(SAVE(best, last))}`);
  await cdp.send('Page.navigate', { url: `${game}?camp` });
  if (!(await waitFor(cdp, 'game.frontend?.open', 120_000))) throw new Error('the title never came');
  await cdp.evaluate('game.frontend.context.nav.heroSelect()');
  if (!(await waitFor(cdp, `game.state === 'camp' && game.camp && game.camp.heroes.length > 0`, 120_000))) throw new Error('PLAY never led into the camp');
  await sleep(2500);
  await cdp.evaluate("(game.takeWaypoint('terror'), 1)");
  if (!(await waitFor(cdp, "[...document.querySelectorAll('#waypoint-panel .wp-row')].some((r) => r.getAttribute('aria-label')?.startsWith('Replay a cleared tier'))", 10_000))) throw new Error('no replay row on the panel');
  await sleep(800);
}

const replayRow = `[...document.querySelectorAll('#waypoint-panel .wp-row')].findIndex((r) => r.getAttribute('aria-label')?.startsWith('Replay a cleared tier'))`;

let vite: ChildProcess | null = null;
const browser = await launch({ port, width: 800, height: 600, scale: 1, gpu: false, name: 'replay-shots' });
const { cdp } = browser;
let failed = false;
try {
  vite = await ensureVite(root, url);
  await cdp.send('Page.navigate', { url: `${game}?home` });
  await sleep(2000);
  await cdp.evaluate(`(localStorage.clear(), localStorage.setItem('d2s:lang', ${JSON.stringify(lang)}), localStorage.setItem('d2s:files', 'hosted'), 1)`);

  // Best 49, tier 50 open, 47 replayed last.
  await waypoint(cdp, 49, 47);
  console.log(`  ${await shown(cdp)}`);
  await shot(cdp, '1-terror-panel-row');
  await clickSelector(cdp, '#waypoint-panel .wp-row', await cdp.evaluate<number>(replayRow));
  console.log(`  ${await shown(cdp)}`);
  await away(cdp);
  await shot(cdp, '2-replay-41-49');
  await clickSelector(cdp, '#waypoint-panel .wp-tab', 2);
  console.log(`  ${await shown(cdp)}`);
  await away(cdp);
  await shot(cdp, '3-replay-21-30');
  // A destination's hover box: a mouse over Terror 25.
  const at = await middle(cdp, '#waypoint-panel .wp-row', 4);
  if (!at) throw new Error('no Terror 25');
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
  await sleep(600);
  await shot(cdp, '4-hover');

  // Best 87: the five groups nearest it, and the page arrows to the older ones.
  await waypoint(cdp, 87, 85);
  await clickSelector(cdp, '#waypoint-panel .wp-row', await cdp.evaluate<number>(replayRow));
  console.log(`  ${await shown(cdp)} | arrows ${await cdp.evaluate<string>("[...document.querySelectorAll('#waypoint-panel .page-arrow')].map((a) => a.getAttribute('aria-label') + (a.disabled ? ' (shut)' : '')).join(', ')")}`);
  await away(cdp);
  await shot(cdp, '5-best-87-arrows');
  await clickSelector(cdp, '#waypoint-panel .page-arrow', 0);
  console.log(`  ${await shown(cdp)}`);
  await away(cdp);
  await shot(cdp, '6-best-87-older');
} catch (error) {
  failed = true;
  console.error((error as Error).message);
  await shot(cdp, 'failed').catch(() => {});
} finally {
  await browser.close();
  vite?.kill('SIGTERM');
}
process.exit(failed ? 1 : 0);
