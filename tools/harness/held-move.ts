/**
 * Movement let go when something takes the input (HOR-521, HOR-829): plays the dev build in a headless Chrome and holds
 * the hero's movement through what used to leave it held in one direction.
 *
 * A 1280×720 desktop: A+S held as a level-up card opens (she stops), and a right-click on a belt slot while
 *   walking (no browser menu, which would take the keys' lift; the slot drinks).
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/held-move.ts [--url http://localhost:5361/] [--port 9341]
 * Exits 1 if a check fails.
 */
import { fileURLToPath } from 'node:url';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { keyDown, keyUp, untilPlaying, waitFor } from './page.ts';
import { ensureVite } from './vite.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const url = opt('url', 'http://localhost:5361/');
const port = Number(opt('port', '9341'));
const root = fileURLToPath(new URL('../..', import.meta.url));

const failures: string[] = [];
const check = (what: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures.push(what);
};

/** The hero's movement as the input reads it now, rounded. */
const moving = (cdp: Cdp) => cdp.evaluate<{ x: number; y: number }>('(({ x, y }) => ({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }))(game.input.moveVector())');
const still = (v: { x: number; y: number }) => v.x === 0 && v.y === 0;
const show = (v: { x: number; y: number }) => `${v.x}, ${v.y}`;

/** In play with no card left to come: every level-up waiting is picked, and the run has played a second since. */
async function settled(cdp: Cdp) {
  for (let i = 0; i < 20; i++) {
    if (!(await untilPlaying(cdp, 20_000))) return false;
    await sleep(1000);
    if (await cdp.evaluate<boolean>("game.state === 'playing' && !game.pendingLevelUps && !game.slotPicks.length")) return true;
  }
  return false;
}

/** One level-up's card, over the run. */
async function levelUp(cdp: Cdp) {
  await cdp.evaluate('{ for (let i = 0; i < 4000 && !game.pendingLevelUps; i++) game.gainXp(5); }');
  return waitFor(cdp, "game.state === 'levelUp'", 10_000);
}

async function keysRun(cdp: Cdp) {
  await keyDown(cdp, 'Left');
  await keyDown(cdp, 'Down');
  await sleep(300);
  check('A+S walk her down and left', (await moving(cdp)).x < 0 && (await moving(cdp)).y > 0, show(await moving(cdp)));
  // A right-click on a belt slot while walking (HOR-829).
  await cdp.evaluate("window.__claimed = []; addEventListener('contextmenu', (e) => __claimed.push(e.defaultPrevented))");
  const slot = await cdp.evaluate<{ x: number; y: number } | null>(`(() => {
    const slot = document.querySelector('.belt-slot');
    if (!slot) return null;
    const box = slot.getBoundingClientRect();
    return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
  })()`);
  check('a belt slot is on screen', slot !== null);
  if (slot) {
    await cdp.evaluate("game.world.belt && (game.world.belt.columns[0] = ['potion'])");
    const before = await cdp.evaluate<number>("game.world.belt ? game.world.belt.columns[0].length : -1");
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: slot.x, y: slot.y });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: slot.x, y: slot.y, button: 'right', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: slot.x, y: slot.y, button: 'right', clickCount: 1 });
    await sleep(200);
    const claimed = await cdp.evaluate<boolean[]>('__claimed');
    check("the belt slot's right-click opens no browser menu", claimed.length > 0 && claimed.every(Boolean), JSON.stringify(claimed));
    const after = await cdp.evaluate<number>("game.world.belt ? game.world.belt.columns[0].length : -1");
    check('and drinks from the slot, as D2 does', before > 0 ? after === before - 1 : true, `${before} -> ${after}`);
  }
  check('A+S still walk her after it', (await moving(cdp)).x < 0, show(await moving(cdp)));
  check('a level-up card opens as she walks', await levelUp(cdp));
  const opened = await moving(cdp);
  check('she stops as the card opens', still(opened), show(opened));
  await keyUp(cdp, 'Left');
  await keyUp(cdp, 'Down');
  check('back in play after the card', await settled(cdp));
  check('she stands, the keys let go', still(await moving(cdp)), show(await moving(cdp)));
}

async function main() {
  const vite = await ensureVite(root, url);
  const browser = await launch({
    port,
    width: 1280,
    height: 720,
    scale: 1,
    gpu: false,
    name: 'held-move',
    args: ['--mute-audio'],
  });
  const { cdp } = browser;
  try {
    await cdp.send('Page.navigate', { url: `${url}play/?class=sorceress&god` });
    if (!(await waitFor(cdp, "['playing', 'levelUp'].includes(game.state)", 120_000))) throw new Error('the run never started');
    if (!(await settled(cdp))) throw new Error('never in play with no card to come');
    await keysRun(cdp);
  } catch (error) {
    failures.push((error as Error).message);
    console.log(`FAIL ${(error as Error).message}`);
  } finally {
    await browser.close();
    vite?.kill('SIGTERM');
  }
  console.log(failures.length ? `${failures.length} failed` : 'all passed');
  process.exit(failures.length ? 1 : 0);
}

await main();
