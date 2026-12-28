/**
 * Long runs with ?texturecheck (HOR-523): plays runs in one headless Chrome (muted) on the dev build and reports every
 * sprite the page draws with a freed texture, with what held it and the stack that freed it (src/game/textureCheck.ts),
 * and any other console error. A run goes the real way through the acts: each act boss is left a point of life and
 * walked into, the hero walks into his portal (Charsi's window closed), and Baal's screen goes on into the next
 * difficulty (Enter: CONTINUE). Meanwhile the hero walks about, takes each card, opens the shrines and breaks the
 * barrels near, and now and then saves and exits and CONTINUEs, or goes into the Cow Level.
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/texture-check.ts [--classes sorceress,necromancer] [--minutes 20] [--speed 6]
 *     [--start 0] [--difficulty normal] [--save-every 6] [--url http://localhost:5364/] [--port 9343] [--keep-going]
 *   --minutes     wall minutes per class
 *   --speed       the run's ?speed=
 *   --start       the game second it starts at (?t=); --difficulty the difficulty it starts in
 *   --save-every  wall minutes between SAVE AND EXIT and CONTINUE
 *   --keep-going  play on after a find (the page keeps reporting new ones)
 * Exits 1 if anything was drawn with a freed texture or the console logged an error.
 */
import type { ChildProcess } from 'node:child_process';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { keyDown, keyUp, press, type KeyName } from './page.ts';
import { ensureVite } from './vite.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

const root = decodeURIComponent(new URL('../..', import.meta.url).pathname);
const url = opt('url', 'http://localhost:5364/');
const port = Number(opt('port', '9343'));
const classes = opt('classes', 'sorceress,necromancer,barbarian,amazon,paladin,druid,assassin').split(',');
const minutes = Number(opt('minutes', '20'));
const speed = Number(opt('speed', '6'));
const start = Number(opt('start', '0'));
const difficulty = opt('difficulty', 'normal');
const keepGoing = flag('keep-going');
const saveEvery = Number(opt('save-every', '6'));

interface Look {
  state: string;
  act: number;
  difficulty: string;
  time: number;
  boss: { x: number; y: number } | null;
  portal: { x: number; y: number } | null;
  near: { x: number; y: number } | null;
  baal: boolean;
  found: number;
}

/** The run as the driver needs it: its state, the act boss, his portal, and the nearest shrine or barrel. */
const LOOK = `(() => {
  const g = game, w = g.world;
  if (!w) return { state: g.state, act: -1, difficulty: '', time: 0, boss: null, portal: null, near: null, baal: false, found: textureCheck.found.length };
  const b = w.actBoss && !w.actBoss.dead ? w.actBoss : null;
  if (b) b.life = Math.min(b.life, 1);
  const p = g.clearing?.portal ?? null;
  const me = w.player;
  let near = null, best = 900 * 900;
  const consider = (x, y) => { const d = (x - me.x) ** 2 + (y - me.y) ** 2; if (d < best && d > 400) { best = d; near = { x, y }; } };
  for (const e of w.enemies) if (!e.dead && e.rank === 'breakable') consider(e.x, e.y);
  for (const s of g.scenery?.shrines?.standing ?? []) if (!s.used) consider(s.x, s.y);
  return { state: g.state, act: w.act, difficulty: w.difficulty ?? '', time: w.time, boss: b && { x: b.x, y: b.y }, portal: p && { x: p.x, y: p.y }, near, baal: !!g.baalSlain, found: textureCheck.found.length };
})()`;

async function play(cls: string) {
  const errors: string[] = [];
  const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'texture-check' });
  const { cdp } = browser;
  cdp.on('Runtime.consoleAPICalled', (e) => {
    if (e.type !== 'error') return;
    const text = e.args.map((a: { value?: unknown; description?: string }) => a.value ?? a.description ?? '').join(' ');
    errors.push(text);
    console.log(`  console error: ${text}`);
  });
  cdp.on('Runtime.exceptionThrown', (e) => {
    const text = e.exceptionDetails?.exception?.description ?? e.exceptionDetails?.text ?? 'exception';
    errors.push(text);
    console.log(`  exception: ${text}`);
  });
  const walk: KeyName[] = ['Right', 'Down', 'Left', 'Up', 'Right', 'Up', 'Left', 'Down'];
  const end = Date.now() + minutes * 60_000;
  let lastSave = Date.now();
  let cow = false;
  let line = '';
  try {
    await cdp.send('Page.navigate', { url: `${url}?class=${cls}&god&texturecheck&speed=${speed}&difficulty=${difficulty}&t=${start}` });
    for (let i = 0; Date.now() < end; i++) {
      const look = await cdp.evaluate<Look>(`window.game && window.textureCheck ? ${LOOK} : null`).catch(() => null);
      if (!look) {
        await sleep(500);
        continue;
      }
      const now = `${look.difficulty} act ${look.act + 1} ${look.state}`;
      if (now !== line) console.log(`  ${new Date().toISOString().slice(11, 19)} ${now} at ${Math.floor(look.time)} s`);
      line = now;
      if ((look.found || errors.length) && !keepGoing) break;
      if (look.state === 'levelUp') await press(cdp, '1', 200);
      else if (look.state === 'town') await press(cdp, 'Escape', 400);
      else if (look.state === 'dead' || look.state === 'character') await press(cdp, look.state === 'dead' ? 'Enter' : 'Escape', 1500);
      else if (look.state === 'playing') {
        if (Date.now() - lastSave > saveEvery * 60_000) {
          // SAVE AND EXIT, then CONTINUE.
          lastSave = Date.now();
          console.log('  save and exit, continue');
          await cdp.evaluate('(game.pause(), game.saveAndExit(), game.saveAndExit(), void game.continueRun(game.kit))');
          await sleep(3000);
          continue;
        }
        if (!cow && look.act === 0 && look.difficulty !== 'normal' && look.time > 120) {
          cow = true;
          console.log('  into the Cow Level');
          await cdp.evaluate("game.travel('farm')").catch((e) => console.log(`  no farm: ${e.message}`));
          await sleep(2000);
          continue;
        }
        const target = look.boss ?? look.portal ?? (i % 3 === 0 ? look.near : null);
        if (target) {
          await cdp.evaluate(`game.walkTarget = ${JSON.stringify(target)}`);
          await sleep(300);
        } else {
          const key = walk[i % walk.length];
          await keyDown(cdp, key);
          await sleep(400);
          await keyUp(cdp, key);
        }
      } else await sleep(300);
    }
    const found = await cdp.evaluate<{ path: string; owner: string; texture: string; freed: string; ago: number }[]>('window.textureCheck?.found ?? []').catch(() => []);
    const frees = await cdp.evaluate<number>('window.textureCheck?.frees ?? 0').catch(() => 0);
    console.log(`  ${frees} textures freed, ${found.length} drawn freed`);
    for (const f of found) console.log(`\n  DRAWN FREED ${f.path}\n    owner ${f.owner || '-'}\n    texture ${f.texture}\n    freed ${f.ago} ms before, by\n${f.freed.replace(/^/gm, '      ')}`);
    return { found: found.length, errors: errors.length };
  } finally {
    await browser.close();
  }
}

let vite: ChildProcess | null = null;
let bad = 0;
try {
  vite = await ensureVite(root, url);
  for (const cls of classes) {
    console.log(`${cls}, ${difficulty} from ${start} s at speed ${speed}, ${minutes} min`);
    const { found, errors } = await play(cls);
    bad += found + errors;
    if (bad && !keepGoing) break;
  }
} finally {
  vite?.kill('SIGTERM');
}
process.exit(bad ? 1 : 0);
