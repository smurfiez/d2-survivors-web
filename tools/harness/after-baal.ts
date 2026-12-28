/**
 * The HUD after Baal (HOR-468): plays each way on from Baal's screen in a headless Chrome on the dev build and checks,
 * after every step, that the run's HUD is there to show (no `no-run` on the page while a run lies under the screens)
 * and, once the run is in play again, that the HUD and the control panel are visible.
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/after-baal.ts [--paths continue,end] [--url http://localhost:5354/] [--port 9333]
 *     [--shots dir]
 *   --paths   the ways on to play (default all of PATHS below)
 *   --port    the Chrome's debugging port
 *   --shots   a screenshot after each step, into dir
 * Each path starts a Sorceress at Act V (?class=sorceress&god&t=1900) and kills Baal by the run's own victory() (the
 * beat after his death), so a path takes well under a minute. Exits 1 if any check fails.
 */
import type { ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, sleep } from '../video/browser.ts';
import { hudProblems, press, readHud, untilPlaying, waitFor, type KeyName } from './page.ts';
import { ensureVite } from './vite.ts';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);

/** Baal's ways on, as the keys Baal's screen, Charsi's window and the ending take; `run` waits for the run in play. */
const PATHS: Record<string, (KeyName | 'run' | 'save-exit')[]> = {
  continue: ['Enter', 'run'],
  'charsi-continue': ['T', 'Escape', 'Enter', 'run'],
  // Charsi's twice, then on: her second opening hid the HUD for the rest of the run (HOR-468).
  'charsi-twice-continue': ['T', 'Escape', 'T', 'Escape', 'Enter', 'run'],
  // END THE RUN after her, then her window from the ending and another run from it.
  'charsi-end': ['T', 'Escape', 'Escape', 'T', 'Enter', 'run'],
  end: ['Escape', 'T', 'Enter', 'run'],
  // The continued run left by Save and Exit and taken up again by CONTINUE.
  'continue-save-exit': ['Enter', 'run', 'save-exit', 'run'],
};

const root = fileURLToPath(new URL('../..', import.meta.url));
const url = opt('url', 'http://localhost:5354/');
const port = Number(opt('port', '9333'));
const paths = opt('paths', Object.keys(PATHS).join(',')).split(',');
const shots = flag('shots') ? resolve(opt('shots', '.')) : null;
if (shots) mkdirSync(shots, { recursive: true });
for (const path of paths) if (!PATHS[path]) throw new Error(`no path ${path}: ${Object.keys(PATHS).join(', ')}`);

async function play(path: string): Promise<string[]> {
  const failures: string[] = [];
  const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'after-baal' });
  const { cdp } = browser;
  let step = 0;
  const check = async (label: string, inPlay: boolean) => {
    const s = await readHud(cdp);
    const bad = hudProblems(s, inPlay);
    console.log(`  ${bad.length ? 'FAIL' : 'ok  '} ${label}: ${s.state}, ${s.difficulty}, #hud ${s.hud}, #ctrlpnl ${s.ctrlpnl}${s.noRun ? ', no-run' : ''}`);
    if (bad.length) failures.push(`${path}: ${label}: ${bad.join(', ')}`);
    if (shots) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(shots, `${path}-${++step}-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`), Buffer.from(data, 'base64'));
    }
  };
  try {
    await cdp.send('Page.navigate', { url: `${url}?class=sorceress&god&first=fireBolt&t=1900` });
    if (!(await waitFor(cdp, "game.state === 'playing'", 120_000))) throw new Error('the run never started');
    await sleep(1500);
    await cdp.evaluate('game.victory()');
    await sleep(1500);
    await check("Baal's screen", false);
    for (const key of PATHS[path]) {
      if (key === 'run') {
        // A level-up the hero earns meanwhile (her kills as the act comes in) is taken too, before the check.
        let playing = false;
        for (let i = 0; i < 3; i++) {
          playing = await untilPlaying(cdp);
          await sleep(1500);
          if (playing && (await cdp.evaluate<string>('game.state')) === 'playing') break;
        }
        if (!playing) failures.push(`${path}: the run never came back into play`);
        await check('in play', true);
      } else if (key === 'save-exit') {
        // The Esc menu's SAVE AND EXIT, then the campfire's CONTINUE for the hero.
        await cdp.evaluate('(game.pause(), game.saveAndExit(), game.saveAndExit(), void game.continueRun(game.kit))');
      } else {
        await press(cdp, key);
        await sleep(1000);
        await check(`after ${key}`, false);
      }
    }
  } catch (error) {
    failures.push(`${path}: ${(error as Error).message}`);
  } finally {
    await browser.close();
  }
  return failures;
}

let vite: ChildProcess | null = null;
const failures: string[] = [];
try {
  vite = await ensureVite(root, url);
  for (const path of paths) {
    console.log(path);
    failures.push(...(await play(path)));
  }
} finally {
  vite?.kill('SIGTERM');
}
if (failures.length) {
  console.error(`\n${failures.length} failed:\n${failures.map((f) => `  ${f}`).join('\n')}`);
  process.exit(1);
}
console.log(`\nall ${paths.length} paths keep the HUD`);
