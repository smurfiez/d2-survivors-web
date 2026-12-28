/**
 * Controller support (HOR-511): plays the game in a headless Chrome on the dev build with nothing but the fake pad
 * (window.__pad, src/game/padControl.ts): the title, the main menu's Options and its CONTROLLER page,
 * the campfire and its hero's trade window with Charsi's wares, then a run from the campfire into Act II (the
 * stick kiting, the level-ups picked, the character screen's inventory, the automap, the skill list, a skill rested,
 * the game menu, the act's smith's window by its portal closed again, then A into the portal) and the death screen with
 * Charsi's window after it, back to the main menu. Then the Rogue Encampment (HOR-1134, ?camp): PLAY into it, the
 * pad's interact (A) to each of its people (Deckard Cain among them, freed in the save, whose Quest Log B shuts, and the
 * Dark Wanderer, whose menu B closes), the stash chest, a hero round the bonfire (who's then played) and the
 * waypoint, whose panel starts a run; its death screen's B back to the camp. Every step checks what the pad drives and
 * what it has focused; no key, click or tap is sent.
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/pad.ts [--lang ko] [--url http://localhost:5355/] [--port 9334] [--shots dir]
 *   --lang   the game's language (en, ko)
 *   --shots  a screenshot after each step, into dir
 * The run starts near Act I's end (?god&t=…&speed=…) so it reaches Act II in a few minutes; if Andariel still stands two
 * minutes on, the harness sets her life to 0, as it does the hero's for the death screen (the two steps a pad can't take
 * on a god-mode run). As the portal opens it stands the hero beside the act's smith, so every run meets her window and
 * then takes the portal with A from beside her. In the camp it sets the hero down a few steps from each one she goes to
 * (walking the whole camp between them would only test the stick again), and A walks her the rest. Exits 1 if a check
 * fails.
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
/** The run's start, a little before Act I's boss comes (ACT_LENGTH 360), and its pace. */
const START = 300;
const SPEED = 3;

interface PadState {
  mode: string;
  driving: string;
  focused: { id: string; className: string; text: string } | null;
  state: string;
  act: number | null;
  frontend: boolean;
}

const failures: string[] = [];
let step = 0;

async function main() {
  const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'pad' });
  const { cdp } = browser;
  const read = () =>
    cdp.evaluate<PadState>(`(() => ({
      ...__pad.state(),
      state: window.game ? game.state : 'none',
      act: window.game && game.world ? game.world.act : null,
      frontend: document.body.classList.contains('frontend-open') && !document.body.classList.contains('frontend-backdrop'),
    }))()`);
  const tap = async (name: string, times = 1, gap = 160) => {
    for (let i = 0; i < times; i++) {
      await cdp.evaluate(`__pad.tap(${JSON.stringify(name)})`);
      await sleep(gap);
    }
  };
  const waitFor = async (test: string, ms: number) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await cdp.evaluate<boolean>(`!!(window.game && window.__pad && (${test}))`).catch(() => false)) return true;
      await sleep(200);
    }
    return false;
  };
  /** Checks the step's expectation on what the pad drives (and has focused), with a screenshot. */
  const check = async (label: string, expect: (s: PadState) => string | null) => {
    await sleep(350);
    let s = await read();
    let bad = expect(s);
    // A level-up that came up since the step (they come every few seconds at this pace) isn't the step's: taken, then
    // the check again.
    if (bad && s.state === 'levelUp' && label !== 'level-up' && label !== 'level-up rerolled') {
      await takeLevelUps();
      await sleep(300);
      s = await read();
      bad = expect(s);
    }
    const focus = s.focused ? ` · focus ${s.focused.id || s.focused.className}${s.focused.text ? ` "${s.focused.text.slice(0, 30)}"` : ''}` : '';
    console.log(`  ${bad ? 'FAIL' : 'ok  '} ${label}: ${s.state}, pad ${s.mode} → ${s.driving}${focus}${bad ? ` (${bad})` : ''}`);
    if (bad) failures.push(`${label}: ${bad}`);
    if (shots) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const name = `${String(++step).padStart(2, '0')}-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
      writeFileSync(join(shots, `${name}${lang === 'en' ? '' : `-${lang}`}.png`), Buffer.from(data, 'base64'));
    }
    return s;
  };
  const on = (driving: string, focus?: RegExp) => (s: PadState) =>
    s.mode !== 'pad' ? `mode ${s.mode}` : s.driving !== driving ? `driving ${s.driving}, not ${driving}` : focus && !focus.test(`${s.focused?.id} ${s.focused?.className} ${s.focused?.text}`) ? `focus not ${focus}` : null;
  /** A button pressed in the run itself: the level-ups that keep coming are taken first, so it lands in play. */
  const runTap = async (name: string) => {
    // In play twice running, 300 ms apart: the level-up that a kill was about to bring has come by then.
    for (let i = 0, playing = 0; i < 20 && playing < 2; i++) {
      await takeLevelUps();
      playing = (await cdp.evaluate<string>('game.state')) === 'playing' ? playing + 1 : 0;
      if (playing < 2) await sleep(300);
    }
    await tap(name);
  };
  /**
   * Buttons pressed in the run until `done` holds in the page: a level-up that came up meanwhile took them, so it's
   * taken and they're pressed again (six tries).
   */
  const runStep = async (names: string[], done: string) => {
    for (let i = 0; i < 6; i++) {
      for (const [j, name] of names.entries()) await (j === 0 ? runTap(name) : tap(name));
      await sleep(200);
      if (await cdp.evaluate<boolean>(`!!(${done})`)) return true;
    }
    return false;
  };
  /** Level-ups taken with the pad's A on the focused card (and a reroll on the first), until the run plays on. */
  let rerolled = false;
  const takeLevelUps = async () => {
    for (let i = 0; i < 40 && (await cdp.evaluate<string>('game.state')) === 'levelUp'; i++) {
      if (!rerolled) {
        rerolled = true;
        await check('level-up', on('layer', /choice/));
        await tap('x');
        await sleep(500);
        await check('level-up rerolled', on('layer', /choice/));
      }
      // A stray step (the stick still turning as the cards came) is taken back onto a card first.
      for (let j = 0; j < 4 && !/choice|tree-slot/.test((await read()).focused?.className ?? ''); j++) await tap(j % 2 ? 'up' : 'down');
      await tap('a');
      await sleep(500);
    }
  };

  /**
   * The Rogue Encampment with the pad alone (HOR-1134): PLAY into it, then A to each of the camp's people (Deckard
   * Cain freed in the save, whose Quest Log B shuts, HOR-1635), the stash, a hero round the bonfire and the waypoint, the hero set down a few steps from each (nearSpot), so A's walk-up is what
   * reaches them; the waypoint's panel starts a run, and its death screen's B leads back to the camp.
   */
  const camp = async () => {
    await cdp.send('Page.navigate', { url: `${new URL('play/', url).href}?camp&god&speed=${SPEED}` });
    if (!(await waitFor('document.getElementById("frontend") && !document.getElementById("frontend").classList.contains("hidden")', 60_000))) throw new Error('the title never came (camp)');
    await sleep(2000);
    // Deckard Cain free in the save (HOR-1635), so he stands in the camp for A to reach.
    await cdp.evaluate("(game.save.cain ??= { freed: 'sorceress' }, 1)");
    await cdp.evaluate('__pad.connect()');
    await tap('a');
    await sleep(2500);
    // PLAY, the first of the menu's column.
    await tap('a');
    if (!(await waitFor("game.state === 'camp' && game.camp && game.camp.heroes.length > 0", 90_000))) throw new Error('PLAY never led into the camp');
    await sleep(800);
    await check('the camp', on('run'));
    // Walking it with the stick.
    const from = await cdp.evaluate<{ x: number; y: number }>('({ x: game.world.player.x, y: game.world.player.y })');
    await cdp.evaluate('__pad.stick(0, 1)');
    await sleep(1000);
    await cdp.evaluate('__pad.stick(0, 0)');
    const to = await cdp.evaluate<{ x: number; y: number }>('({ x: game.world.player.x, y: game.world.player.y })');
    if (Math.hypot(to.x - from.x, to.y - from.y) < 30) failures.push(`the camp: the stick walked her ${Math.round(Math.hypot(to.x - from.x, to.y - from.y))} in 1 s`);
    // Set down a few steps from `id`, where A's nearest is it (camp.ts nearestSpot), then A.
    const near = (id: string) =>
      cdp.evaluate<boolean>(`(async () => {
        const { nearestSpot, walkable, subtileAt, subtileCentre } = await import('/src/game/camp.ts');
        const camp = game.camp;
        const spots = [...camp.view.spots(), ...camp.heroes.map((h) => ({ id: 'hero:' + h.cls, x: h.x, y: h.y }))];
        const target = spots.find((s) => s.id === ${JSON.stringify(id)});
        if (!target) return false;
        const { sx, sy } = subtileAt(target.x, target.y);
        for (const r of [4, 5, 3, 6, 7]) for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          const at = subtileCentre(Math.round(sx + r * Math.cos(a)), Math.round(sy + r * Math.sin(a)));
          if (!walkable(camp.view.grid, at.x, at.y, camp.view.obstacles)) continue;
          if (nearestSpot(at, spots)?.id !== target.id) continue;
          game.world.player.x = at.x;
          game.world.player.y = at.y;
          return true;
        }
        return false;
      })()`);
    const reachBy = async (id: string, test: string, label: string, back = true) => {
      if (!(await near(id))) return void failures.push(`${label}: nowhere near to stand`);
      await sleep(300);
      await tap('a');
      if (!(await waitFor(test, 15_000))) {
        await check(label, () => `never: ${test}`);
        return;
      }
      await sleep(600);
      await check(label, (s) => (test.includes("'town'") ? on('layer')(s) : null));
      if (back && (await cdp.evaluate<string>('game.state')) === 'town') {
        await tap('b');
        if (!(await waitFor("game.state === 'camp'", 8000))) failures.push(`${label}: B never closed it`);
      }
    };
    await reachBy('charsi', "game.state === 'town' && !document.getElementById('character').classList.contains('hidden')", "Charsi's window");
    await reachBy('gheed', "game.state === 'town' && !document.getElementById('character').classList.contains('hidden')", "Gheed's gamble");
    await reachBy('stash', "game.state === 'town' && document.getElementById('character').classList.contains('stash-only')", 'the stash');
    await reachBy('kashya', "game.state === 'town' && !document.getElementById('npc-menu').classList.contains('hidden')", "Kashya's menu");
    await reachBy('akara', "game.state === 'camp' && game.camp.talkTo === null && !game.walkTarget", 'Akara');
    await reachBy('warriv1', "game.state === 'camp' && game.camp.talkTo === null && !game.walkTarget", 'Warriv');
    // The Dark Wanderer by the bonfire (HOR-3538): his menu, which B closes.
    await reachBy('darkwanderer', "game.state === 'town' && !document.getElementById('npc-menu').classList.contains('hidden')", "the Dark Wanderer's menu");
    // Cain (HOR-1635): his talk opens the Quest Log (HOR-1637), the cursor on its quests; B shuts it.
    await reachBy('cain2', "!document.getElementById('quest-log').classList.contains('hidden')", 'Cain and the Quest Log', false);
    await check('the Quest Log, a quest focused', on('layer', /ql-quest/));
    await tap('b');
    if (!(await waitFor("document.getElementById('quest-log').classList.contains('hidden') && game.state === 'camp'", 8000))) failures.push("the Quest Log: B never shut it");
    // A hero round the bonfire: she's played from then on.
    const other = await cdp.evaluate<string>('game.camp.heroes[0].cls');
    // Played once the change's fade has lifted (HOR-1223).
    await reachBy(`hero:${other}`, `game.state === 'camp' && game.kit.id === ${JSON.stringify(other)} && game.camp.heroes.length > 0 && !game.swapping`, `swapped to the ${other}`);
    // The waypoint: its panel, the cursor on its first row (Normal), and A starts the run.
    await reachBy('waypoint', "!document.getElementById('waypoint').classList.contains('hidden')", "the waypoint's panel", false);
    await check("the waypoint's panel, a row focused", on('layer', /wp-row/));
    await tap('a');
    if (!(await waitFor("game.state === 'playing' || game.state === 'levelUp'", 120_000))) throw new Error('the waypoint never started the run');
    await sleep(1500);
    await takeLevelUps();
    await check('the run from the waypoint', on('run'));
    let died = false;
    for (let i = 0; i < 5 && !died; i++) {
      await takeLevelUps();
      await cdp.evaluate("(game.state === 'playing' && (game.world.player.life = -1e9), 1)");
      died = await waitFor("game.state === 'dead'", 8000);
    }
    if (!died) return void failures.push('the camp run: no death screen');
    await sleep(4000);
    // B: ROGUE ENCAMPMENT, the screen's Esc.
    await tap('b');
    if (!(await waitFor("game.state === 'camp'", 30_000))) failures.push("the death screen's B never led back to the camp");
    await sleep(800);
    await check('back in the camp', (s) => (s.state !== 'camp' ? `state ${s.state}` : on('run')(s)));
  };

  try {
    // The language and a fresh save, before the page loads for real.
    await cdp.send('Page.navigate', { url });
    await sleep(1500);
    await cdp.evaluate(`(localStorage.clear(), localStorage.setItem('d2s:lang', ${JSON.stringify(lang)}), 1)`);
    await cdp.send('Page.navigate', { url: `${url}?god&t=${START}&speed=${SPEED}` });
    if (!(await waitFor('document.getElementById("frontend") && !document.getElementById("frontend").classList.contains("hidden")', 60_000))) throw new Error('the title never came');
    await sleep(2000);
    await cdp.evaluate('__pad.connect()');

    // The title, then the main menu.
    await tap('a');
    await sleep(2500);
    await check('main menu', on('frontend'));
    // Options (PLAY, OPTIONS: one down, HOR-497), and its CONTROLLER page: two up from SOUND OPTIONS wraps to it, past
    // PREVIOUS MENU (HOR-719, HOR-1221: SOUND, VIDEO, GAME OPTIONS, CONTROLLER).
    await tap('down', 1);
    await tap('a');
    await sleep(800);
    await check('options', on('frontend'));
    await tap('up', 2);
    await tap('a');
    await sleep(800);
    await check('controller options', on('frontend'));
    // RUMBLE off and on again, the dead zone a step wider and back, then rebinding REST SKILL to LT and back to X.
    await tap('a', 2, 300);
    await tap('down');
    await tap('right');
    await tap('left');
    await tap('down', 12);
    await tap('a');
    await tap('lt');
    const rebound = await cdp.evaluate<number>("JSON.parse(localStorage.getItem('d2s:pad')).bindings.rest");
    if (rebound !== 6) failures.push(`controller options: REST SKILL rebound to ${rebound}, not LT (6)`);
    await tap('a');
    await tap('x');
    await check('controller rebound', on('frontend'));
    await tap('b');
    await sleep(600);
    await tap('b');
    await sleep(1200);
    await check('back to the menu', on('frontend'));
    // The column is PLAY, OPTIONS, SAVES and EXIT (HOR-497): Charsi's wares are the campfire's INVENTORY's now, below,
    // and WEBSITE, DISCORD and NEWS open browser tabs or a page the pointer reaches.

    // PLAY: the campfire, a hero lit, its trade window (X, as I opens it), and back.
    await tap('a');
    if (!(await waitFor('document.body.classList.contains("frontend-open")', 20_000))) throw new Error('the campfire never came');
    await sleep(3000);
    await tap('right', 4, 250);
    await sleep(600);
    await check('campfire', on('frontend'));
    await tap('x');
    await sleep(2000);
    const trade = await check("the hero's trade window", on('layer', /cell/));
    if (trade.driving === 'layer') {
      await tap('up', 3);
      await check('trade window, the cursor on the paper doll or the store', on('layer'));
      await tap('b');
      await sleep(2500);
    }
    await check('campfire again', on('frontend'));
    // The lit hero into the firelight, and on into a run (a fresh save has Normal only).
    await tap('a');
    await sleep(2500);
    if ((await read()).state === 'select') await tap('a');
    if (!(await waitFor("game.state === 'playing' || game.state === 'levelUp'", 120_000))) throw new Error('the run never started');
    await sleep(1500);
    await takeLevelUps();
    await check('in the run', on('run'));

    // The stick walks her, kiting round in a wide circle; the pad's other buttons, each checked.
    const before = await cdp.evaluate<{ x: number; y: number }>('({ x: game.world.player.x, y: game.world.player.y })');
    await cdp.evaluate('__pad.stick(1, 0)');
    await sleep(1200);
    await cdp.evaluate('__pad.stick(0, 0)');
    const after = await cdp.evaluate<{ x: number; y: number }>('({ x: game.world.player.x, y: game.world.player.y })');
    if (after.x - before.x < 40) failures.push(`the stick: she walked ${Math.round(after.x - before.x)} to the right in 1.2 s`);
    await takeLevelUps();
    // The character screen (Y), its inventory's cursor, and closed again (B).
    await runTap('y');
    await sleep(800);
    await check('character screen', on('layer', /cell/));
    await tap('right', 2);
    await tap('up', 2);
    await check('character screen, the cursor moved', on('layer'));
    await tap('b');
    await sleep(600);
    // The automap (View) on, then round its modes to off.
    if (!(await runStep(['select'], 'game.automap.open'))) failures.push('View: the automap did not open');
    await check('automap', on('run'));
    for (let i = 0; i < 3 && (await cdp.evaluate<boolean>('game.automap.open')); i++) await runTap('select');
    // A held skill picked (RB) and rested (X), then taken up again.
    if (!(await runStep(['rb', 'x'], 'game.build.skills.some((s) => s.rested)'))) failures.push('RB then X: the skill was not rested');
    await check('a skill rested', on('run'));
    await runStep(['x'], '!game.build.skills.some((s) => s.rested)');
    // The skill list (B) and closed again.
    if (!(await runStep(['b'], 'game.hud.skillsOpen'))) failures.push('B: the skill list did not open');
    await check('skill list', on('run'));
    await tap('b');
    // The game menu (Start) and back to the game (B).
    if (!(await runStep(['start'], "game.state === 'paused'"))) failures.push('Start: no game menu');
    await sleep(800);
    await check('game menu', on('frontend'));
    await tap('b');
    await sleep(800);
    await takeLevelUps();

    // On to Act II: kite in a wide circle, taking level-ups, until the act's portal opens; then interact (A) walks her in.
    const deadline = Date.now() + 8 * 60_000;
    // A level-11 hero kills Andariel in a minute or two, or not for many: past this the harness fells her itself (as it
    // ends the run for the death screen), so the portal comes either way.
    const bossBy = Date.now() + 120_000;
    let angle = 0;
    let portalSeen = false;
    let smithWindows = 0;
    while (Date.now() < deadline) {
      const s = await read();
      if (s.act !== null && s.act >= 1) break;
      if (Date.now() > bossBy && (await cdp.evaluate<boolean>('!!(game.world.actBoss && !game.world.actBoss.dead)'))) {
        console.log('  (Andariel felled by the harness)');
        await cdp.evaluate('(game.world.actBoss.life = 0, 1)');
      }
      if (s.state === 'levelUp') {
        await cdp.evaluate('__pad.stick(0, 0)');
        await takeLevelUps();
        continue;
      }
      if (s.state === 'character') await tap('b');
      // The act's smith's window (HOR-489): A at the act's end may call on her first, she being the nearer. Closed with
      // B, and A beside her takes the portal from then on (HOR-1077): a second window is A stuck on her.
      if (s.state === 'town') {
        smithWindows++;
        await check("the smith's window", (t) => (smithWindows > 1 ? `opened ${smithWindows} times` : on('layer')(t)));
        await tap('b');
        await sleep(800);
        if (smithWindows > 3) break;
        continue;
      }
      const portal = await cdp.evaluate<boolean>('!!(game.clearing && game.clearing.portal)');
      if (portal) {
        if (!portalSeen) {
          portalSeen = true;
          await cdp.evaluate('__pad.stick(0, 0)');
          await check("the act's portal open", on('run'));
          // Beside the act's smith, as a hero who walked up to trade stands: her window opens, and once it's closed A must
          // take the portal (HOR-1077).
          await cdp.evaluate('(game.clearing.smith && Object.assign(game.world.player, { x: game.clearing.smith.x + 12, y: game.clearing.smith.y + 4 }), 1)');
          await sleep(800);
          continue;
        }
        await cdp.evaluate('__pad.stick(0, 0)');
        await tap('a');
        await sleep(1500);
        continue;
      }
      angle += 0.35;
      await cdp.evaluate(`__pad.stick(${Math.cos(angle).toFixed(3)}, ${Math.sin(angle).toFixed(3)})`);
      await sleep(400);
    }
    await cdp.evaluate('__pad.stick(0, 0)');
    if (portalSeen && smithWindows === 0) failures.push("the act's smith's window never opened");
    if (!(await waitFor("game.world && game.world.act >= 1 && (game.state === 'playing' || game.state === 'levelUp')", 60_000))) failures.push('never reached Act II');
    await takeLevelUps();
    await sleep(300);
    await takeLevelUps();
    await check('Act II', (s) => (s.act !== 1 ? `act ${s.act}` : on('run')(s)));

    // The death screen: her life gone (the one step the pad can't take in god mode), then its rows with the pad. A
    // level-up open holds the run, so it's taken first.
    let died = false;
    for (let i = 0; i < 5 && !died; i++) {
      await takeLevelUps();
      await cdp.evaluate("(game.state === 'playing' && (game.world.player.life = -1e9), 1)");
      died = await waitFor("game.state === 'dead'", 8000);
    }
    if (!died || !(await waitFor("document.body.classList.contains('frontend-open') || !document.getElementById('game-over').classList.contains('hidden')", 20_000))) failures.push('no death screen');
    await sleep(4000);
    await check('death screen', (s) => (s.driving === 'frontend' || s.driving === 'layer' ? null : `driving ${s.driving}`));
    // CHARSI'S WARES (X, as T opens them), the cursor in her window, then back out to the main menu.
    await tap('x');
    await sleep(2500);
    await check("Charsi's window after the run", on('layer'));
    await tap('b');
    await sleep(800);
    if ((await read()).driving === 'layer') await tap('b');
    await sleep(2500);
    await check('main menu at the end', (s) => (s.state !== 'select' ? `state ${s.state}` : on('frontend')(s)));

    await camp();
  } catch (error) {
    failures.push((error as Error).message);
    if (shots) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(shots, `failed${lang === 'en' ? '' : `-${lang}`}.png`), Buffer.from(data, 'base64'));
    }
  } finally {
    await browser.close();
  }
}

let vite: ChildProcess | null = null;
try {
  vite = await ensureVite(root, url);
  console.log(`pad only, ${lang}`);
  await main();
} finally {
  vite?.kill('SIGTERM');
}
if (failures.length) {
  console.error(`\n${failures.length} failed:\n${failures.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log('\nevery step played with the pad alone');
