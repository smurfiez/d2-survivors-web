/**
 * Screenshots of the two camps for the owner's review of Hardcore's look (HOR-3538), in one muted headless Chrome on the
 * dev build: Softcore's camp with the Dark Wanderer by its bonfire, by day (him named under the pointer, his menu, his
 * warning the first time to Hardcore, his walk off into the dark); Hardcore's camp at night, reached through him (its torches and
 * bonfire lit, "Hardcore" in red at the top right, the ring's names in red, the graves of its fallen with one named,
 * his menu back to Softcore); and Softcore's camp again, back through him.
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/hc-camp-shots.ts [--lang en|ko] [--url http://localhost:5193/] [--port 9338]
 *     [--shots dir] [--class sorceress]
 * Hardcore's fallen are written into its save in the page by the game's own modules (FALLEN below); the saves start
 * empty but for them, the camp's hints taken.
 */
import type { ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { waitFor } from './page.ts';
import { ensureVite } from './vite.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

const root = fileURLToPath(new URL('../..', import.meta.url));
const url = opt('url', 'http://localhost:5193/');
const port = Number(opt('port', '9338'));
const lang = opt('lang', 'en');
const cls = opt('class', 'sorceress');
const shots = resolve(opt('shots', 'tools/harness/reports/hor-3538'));
mkdirSync(shots, { recursive: true });
const suffix = `-desktop${lang === 'en' ? '' : `-${lang}`}`;
const game = new URL('play/', url).href;
const taken: string[] = [];

async function shot(cdp: Cdp, name: string) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const file = join(shots, `${name}${suffix}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  taken.push(file);
  console.log(`  ${file}`);
}

/** Hardcore's dead for its graves (fallen.ts FallenHero), the newest first: a death of each kind its graves tell. */
const day = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const FALLEN = [
  { cls: 'sorceress', level: 48, xp: 160_000_000, difficulty: 'hell', act: 4, at: day('2026-10-26T21:00:00Z'), time: 1500, by: 'Venom Lord' },
  { cls: 'barbarian', level: 71, xp: 900_000_000, difficulty: 'hell', tier: 3, act: 2, at: day('2026-10-25T20:00:00Z'), time: 900, by: 'Bishibosh' },
  { cls: 'amazon', level: 33, xp: 20_000_000, difficulty: 'nightmare', act: 1, side: 'tristram', at: day('2026-10-24T19:00:00Z'), time: 700, by: 'Fallen Shaman' },
  { cls: 'necromancer', level: 22, xp: 3_000_000, difficulty: 'normal', act: 3, at: day('2026-10-23T18:00:00Z'), time: 1300 },
  { cls: 'paladin', level: 60, xp: 400_000_000, difficulty: 'hell', act: 5, at: day('2026-10-22T17:00:00Z'), time: 1700, end: 'startOver' },
  { cls: 'druid', level: 12, xp: 200_000, difficulty: 'normal', act: 1, at: day('2026-10-21T16:00:00Z'), time: 400, by: 'Corpsefire' },
  { cls: 'assassin', level: 40, xp: 70_000_000, difficulty: 'nightmare', act: 2, at: day('2026-10-20T15:00:00Z'), time: 1100, by: 'Sand Maggot' },
];

/** The page's save made ready for the shots: the camp's hints taken, the class remembered; in Hardcore, its fallen. */
const PREPARE = `(async () => {
  const meta = await import('/src/game/meta.ts');
  const mode = await import('/src/game/saveMode.ts');
  const save = game.save;
  save.waypointFound = true;
  save.wandererNamed = true;
  if (mode.hardcore()) {
    save.fallen = ${JSON.stringify(FALLEN)};
    // Baal fallen in Nightmare to the Barbarian, for his Hardcore title (Conqueror) in the ring.
    save.baalSlain = { ...(save.baalSlain ?? {}), barbarian: 'nightmare' };
  }
  meta.writeSave(save, true);
  localStorage.setItem(mode.saveKeys().classPick, ${JSON.stringify(cls)});
  return mode.saveMode();
})()`;

/** A world point's place in the page (CSS px). */
const pagePoint = (cdp: Cdp, at: string) =>
  cdp.evaluate<{ x: number; y: number }>(`(() => {
    const p = ${at};
    const rect = game.app.canvas.getBoundingClientRect();
    const k = rect.width / game.app.screen.width;
    return { x: rect.left + (game.layer.position.x + p.x * game.scale) * k, y: rect.top + (game.layer.position.y + p.y * game.scale) * k };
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

/** The middle of the Dark Wanderer's menu line (the first), or null. */
const menuLine = (cdp: Cdp) =>
  cdp.evaluate<{ x: number; y: number } | null>(`(() => {
    const line = document.querySelector('#npc-menu:not(.hidden) .npc-line');
    if (!line) return null;
    const r = line.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + 12 };
  })()`);

/** The title, then PLAY into the camp of the stored mode; the save prepared, then PLAY again so the camp shows it. */
async function intoCamp(cdp: Cdp) {
  await cdp.send('Page.navigate', { url: `${game}?camp` });
  if (!(await waitFor(cdp, 'window.game && game.frontend?.open', 120_000))) throw new Error('the title never came');
  await cdp.evaluate(PREPARE);
  await cdp.evaluate('game.frontend.context.nav.heroSelect()');
  await campStands(cdp);
}

async function campStands(cdp: Cdp) {
  if (!(await waitFor(cdp, `game.state === 'camp' && game.camp && game.camp.heroes.length > 0 && !game.swapping`, 120_000))) throw new Error('PLAY never led into the camp');
  await sleep(2500);
}

const WANDERER = "game.camp.view.npc('darkwanderer')";

/** The hero set down `dx`, `dy` off the Dark Wanderer, the camera on her. */
async function standByWanderer(cdp: Cdp, dx: number, dy: number) {
  await cdp.evaluate(`(() => { const w = ${WANDERER}; game.world.player.x = w.x + ${dx}; game.world.player.y = w.y + ${dy}; game.walkTarget = null; })()`);
  await sleep(900);
}

/** A click on him, then his menu's line; `twice` for the warned line's second click. Returns once the menu's up. */
async function talkToWanderer(cdp: Cdp) {
  await click(cdp, await pagePoint(cdp, `(() => { const w = ${WANDERER}; return { x: w.x, y: w.y - 40 }; })()`));
  if (!(await waitFor(cdp, "!document.getElementById('npc-menu').classList.contains('hidden')", 10_000))) throw new Error("the Dark Wanderer's menu never opened");
  await sleep(400);
}

async function takeLine(cdp: Cdp) {
  const at = await menuLine(cdp);
  if (!at) throw new Error("no line in the Dark Wanderer's menu");
  await click(cdp, at);
  await sleep(500);
}

/** Through him into the other camp: his walk off (a shot of it), the fade, the reload, the other camp standing. */
async function crossOver(cdp: Cdp, name: string, to: 'hardcore' | 'softcore') {
  await sleep(500);
  await shot(cdp, name);
  if (flag('debug')) {
    for (let i = 0; i < 8; i++) {
      await sleep(1000);
      console.log(await cdp.evaluate<string>(`JSON.stringify({ state: window.game?.state, swapping: window.game?.swapping, mode: localStorage.getItem('d2-survivors/mode/v1'), veil: window.game?.veil?.shown ?? null, w: (() => { const w = window.game?.camp?.view.npc('darkwanderer'); return w && [Math.round(w.x), Math.round(w.y), w.leaving]; })() })`).catch((e) => String(e)));
    }
  }
  if (!(await waitFor(cdp, `window.game && game.state === 'camp' && game.camp && game.camp.heroes.length > 0 && !game.swapping && ${to === 'hardcore' ? '' : '!'}document.body.classList.contains('hardcore-camp')`, 120_000))) {
    throw new Error(`the switch never reached ${to}'s camp`);
  }
  await sleep(2500);
}

let vite: ChildProcess | null = null;
const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'hc-camp-shots' });
const { cdp } = browser;
let failed = false;
// The page's errors, said as they come: a shot of a camp that threw isn't the camp.
await cdp.send('Runtime.enable');
cdp.on('Runtime.exceptionThrown', (e) => console.error(`  page: ${e.exceptionDetails?.exception?.description ?? e.exceptionDetails?.text}`));
cdp.on('Runtime.consoleAPICalled', (e) => {
  if (e.type === 'error' || e.type === 'warning') console.error(`  page ${e.type}: ${(e.args ?? []).map((a: { value?: unknown; description?: string }) => a.value ?? a.description).join(' ')}`);
});
try {
  vite = await ensureVite(root, url);
  await cdp.send('Page.navigate', { url: `${game}?home` });
  await sleep(2000);
  await cdp.evaluate(`(localStorage.clear(), localStorage.setItem('d2s:lang', ${JSON.stringify(lang)}), localStorage.setItem('d2s:files', 'hosted'), 1)`);

  // Softcore's camp by day: the Dark Wanderer by the bonfire.
  await intoCamp(cdp);
  await standByWanderer(cdp, -150, -40);
  await shot(cdp, '01-softcore-gate');
  await hover(cdp, await pagePoint(cdp, `(() => { const w = ${WANDERER}; return { x: w.x, y: w.y - 40 }; })()`));
  await sleep(500);
  await shot(cdp, '02-softcore-wanderer-named');
  await talkToWanderer(cdp);
  await shot(cdp, '03-softcore-menu');
  // The first time to Hardcore: the warning in red over a second click.
  await takeLine(cdp);
  await shot(cdp, '04-softcore-warning');
  await takeLine(cdp);
  await crossOver(cdp, '05-softcore-walk-off', 'hardcore');

  // Hardcore's camp at night: the fallen written into its save, then PLAY again for its graves.
  await intoCamp(cdp);
  await shot(cdp, '06-hardcore-arrival');
  await cdp.evaluate(`(() => { const fire = game.camp.art.manifest.objects.find((o) => o.kind === 'bonfire'); game.world.player.x = fire.x + 40; game.world.player.y = fire.y + 140; game.walkTarget = null; })()`);
  await sleep(900);
  const ring = await cdp.evaluate<{ x: number; y: number } | null>(`(() => { const h = game.camp.heroes.find((h) => h.cls === 'barbarian') ?? game.camp.heroes[0]; return h ? { x: h.x, y: h.y - 40 } : null; })()`);
  if (ring) await hover(cdp, await pagePoint(cdp, JSON.stringify(ring)));
  await sleep(500);
  await shot(cdp, '07-hardcore-bonfire');
  await cdp.evaluate(`(() => { const g = game.camp.view.graves[2] ?? game.camp.view.graves[0]; game.world.player.x = g.x - 40; game.world.player.y = g.y - 90; game.walkTarget = null; })()`);
  await sleep(900);
  await hover(cdp, await pagePoint(cdp, `(() => { const g = game.camp.view.graves[0]; return { x: g.x, y: g.y - 20 }; })()`));
  await sleep(500);
  await shot(cdp, '08-hardcore-graves');
  await standByWanderer(cdp, -150, -40);
  await talkToWanderer(cdp);
  await shot(cdp, '09-hardcore-menu');
  await cdp.evaluate("document.querySelector('#npc-menu .npc-line:last-child')?.click()");
  await sleep(500);

  // Back to Softcore through him: one click, no warning.
  await cdp.send('Page.navigate', { url: `${game}?camp` });
  if (!(await waitFor(cdp, 'window.game && game.frontend?.open', 120_000))) throw new Error('the title never came');
  await sleep(1500);
  await cdp.evaluate('game.frontend.context.nav.heroSelect()');
  await campStands(cdp);
  await standByWanderer(cdp, -150, -40);
  await talkToWanderer(cdp);
  await takeLine(cdp);
  await crossOver(cdp, '11-hardcore-walk-off', 'softcore');
  await shot(cdp, '12-softcore-back');
} catch (error) {
  failed = true;
  console.error(error);
  await shot(cdp, 'failure').catch(() => {});
} finally {
  await browser.close();
  vite?.kill('SIGTERM');
}
console.log(`${taken.length} shots in ${shots}`);
process.exit(failed ? 1 : 0);
