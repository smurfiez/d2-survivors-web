/**
 * Screenshots of the Terror tiers (HOR-548): the campfire's TERROR panel with its offers and their affixes, a tier
 * run's title card and HUD with its affixes, and its boss's portals as the tier is cleared (HOR-8286), in one muted
 * headless Chrome on the dev build.
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/terror-shots.ts [--lang en|ko] [--url http://localhost:5185/] [--port 9336]
 *     [--shots dir] [--tier 5] [--affixes strong,fire,conviction] [--class sorceress]
 * The panel's save is written in the page (the class's tiers open at --tier, the best one below it, a hero kept for
 * them: a level-1 one, which the save reads as any); the run is ?terror=<tier>&god with --affixes, so its card lists them.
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
const url = opt('url', 'http://localhost:5185/');
const port = Number(opt('port', '9336'));
const lang = opt('lang', 'en');
const tier = Number(opt('tier', '5'));
const affixes = opt('affixes', 'strong,fire,conviction');
const cls = opt('class', 'sorceress');
// --farm: the Cow tier (HOR-551): the hero carries Wirt's Leg, so the panel's last offer is the farm, and the run is it.
const farm = flag('farm');
const shots = resolve(opt('shots', '.'));
mkdirSync(shots, { recursive: true });
const suffix = `${farm ? '-farm' : ''}-desktop${lang === 'en' ? '' : `-${lang}`}`;

async function shot(cdp: Cdp, name: string) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const file = join(shots, `${name}${suffix}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`  ${file}`);
}

/** The save for the panel, written in the page by the game's own modules: the tiers open at `tier` for `cls`. */
const SAVE = (tier: number, cls: string) => `(async () => {
  const meta = await import('/src/game/meta.ts');
  const terror = await import('/src/game/terror.ts');
  const save = meta.loadSave(${JSON.stringify(cls)});
  save.unlocked = { ...save.unlocked, ${cls}: 'hell' };
  if (${farm}) {
    const items = await import('/src/game/items.ts');
    save.inventoryByClass = { ...save.inventoryByClass, ${cls}: [items.wirtsLeg()] };
  }
  const hero = terror.freshTierHero(${JSON.stringify(cls)});
  meta.bankHero(save, hero);
  terror.openTerror(save, ${JSON.stringify(cls)});
  const record = terror.terrorOf(save, ${JSON.stringify(cls)});
  record.open = ${tier};
  record.best = ${tier - 1};
  record.offers = terror.rollOffers(${tier});
  meta.writeSave(save, true);
  return JSON.stringify(record.offers);
})()`;

let vite: ChildProcess | null = null;
const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'terror-shots' });
const { cdp } = browser;
let failed = false;
try {
  vite = await ensureVite(root, url);
  // The language, and the panel's save, before the menu loads for real.
  await cdp.send('Page.navigate', { url: `${url}?home` });
  await sleep(2000);
  await cdp.evaluate(`(localStorage.clear(), localStorage.setItem('d2s:lang', ${JSON.stringify(lang)}), localStorage.setItem('d2s:files', 'hosted'), 1)`);
  await cdp.send('Page.navigate', { url });
  if (!(await waitFor(cdp, 'window.game && game.frontend', 120_000))) throw new Error('the menu never came');
  console.log(`offers: ${await cdp.evaluate<string>(SAVE(tier, cls))}`);
  await cdp.send('Page.navigate', { url });
  if (!(await waitFor(cdp, 'window.game && game.frontend', 120_000))) throw new Error('the menu never came back');
  await sleep(3000);
  await cdp.evaluate(`(game.frontend.terror(${JSON.stringify(cls)}), 1)`);
  // The hero walks into the light and the panel comes up.
  await sleep(5000);
  await shot(cdp, '1-terror-panel');

  // A tier run: its title card, then the HUD's list under the top bar.
  await cdp.send('Page.navigate', { url: `${url}?class=${cls}&god&terror=${tier}&act=2&affixes=${affixes}${farm ? '&farm' : ''}` });
  if (!(await waitFor(cdp, "window.game && ['playing', 'levelUp'].includes(game.state)", 180_000))) throw new Error('the tier run never started');
  await sleep(1200);
  // A first card over the title card (a farm's comes with one): taken, and the card shown again for the shot.
  const cards = async () => {
    for (let i = 0; i < 4 && (await cdp.evaluate<string>('game.state')) === 'levelUp'; i++) {
      await press(cdp, '1');
      await sleep(800);
    }
  };
  if ((await cdp.evaluate<string>('game.state')) === 'levelUp') {
    await cards();
    await cdp.evaluate('(game.introduceAct(game.world.act, !!game.world.farm), 1)');
    await sleep(600);
  }
  await shot(cdp, '2-tier-title-card');
  // The HUD in play.
  await sleep(6000);
  await cards();
  await shot(cdp, '3-tier-hud');
  if (farm) {
    // On to its third step: the colours cycling, the herd doubled and Extra Fast.
    await cdp.evaluate('(game.world.actStart -= 260, 1)');
    await sleep(6000);
    await shot(cdp, '3b-farm-step-3');
  }
  // Its boss falls: his portals, the blue one home and the red ones on (HOR-8286), the clear's line in gold.
  await cdp.evaluate("(game.world.events.push({ type: 'actCleared' }), 1)");
  for (let i = 0; i < 60 && !(await cdp.evaluate<boolean>('!!game.clearing?.exits')); i++) await sleep(500);
  await sleep(1500);
  await shot(cdp, '4-tier-portals');
} catch (error) {
  failed = true;
  console.error((error as Error).message);
  await shot(cdp, 'failed').catch(() => {});
} finally {
  await browser.close();
  vite?.kill('SIGTERM');
}
process.exit(failed ? 1 : 0);
