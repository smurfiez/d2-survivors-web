// The whole extraction into any folder: tools/extract.ts runs it into public/d2 for the website, and the desktop app's
// worker (desktop/extract-worker.ts) into the app's data folder, from the player's own install: classic Diablo II +
// Lord of Destruction (the 1.14 MPQs) or Diablo II: Resurrected (its CASC storage, HOR-493), found by tools/install.ts.
// The steps run side by side where the machine has the cores and the memory for it (lanes.ts), else one after another,
// in STEPS order; so do the steps lanes leave when a thread of theirs runs out of memory (HOR-1897).
//   node tools/extract-all.ts [--d2r|--classic] "<install>" <out dir> [exocet.ttf]
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { audioWritten } from './encode.ts';
import { extractAudio } from './extract-audio.ts';
import { extractAutomap } from './extract-automap.ts';
import { extractClasses } from './extract-classes.ts';
import { extractFrontend } from './extract-frontend.ts';
import { extractGear } from './extract-gear.ts';
import { extractHirelings } from './extract-hirelings.ts';
import { extractItems } from './extract-items.ts';
import { extractMissiles } from './extract-missiles.ts';
import { extractMonsters } from './extract-monsters.ts';
import { extractScenery } from './extract-scenery.ts';
import { extractTiles } from './extract-tiles.ts';
import { extractTown } from './extract-town.ts';
import { extractUi } from './extract-ui.ts';
import { extractUnits } from './extract-units.ts';
import { extractWeather } from './extract-weather.ts';
import { runInLanes, watchReads, type OnRead } from './lanes.ts';
import { createContext, takeLeftOut, type Context } from './lib.ts';
import { INSTALL_NAMES, installKind, openInstall, type InstallKind } from './install.ts';
import { pngsWritten, stopPngWorkersAfter } from './png-workers.ts';
import { extractWarlock } from './extract-warlock.ts';
import { inStep } from './read-retry.ts';
import type { Plan, StepState } from './schedule.ts';

/** An area of the extraction, with the name the desktop app's progress screen shows. */
export interface Step extends Plan {
  run: (ctx: Context) => void | Promise<void>;
  /**
   * The manifests it writes (<name>.json). The desktop app re-extracts only the steps an update changed (HOR-219,
   * desktop/parts.ts); desktop/build.ts fingerprints each from `run`'s module, tools/extract-<area>.ts by its name.
   */
  manifests: string[];
}

/** How long a step took, in seconds. */
export interface Timing {
  name: string;
  seconds: number;
  /** The files it left out for not decoding (lib.ts decodedOrSkip, HOR-2747), each with why; absent with none. */
  leftOut?: string[];
}

/** Every area, in the order they run one after another. */
export const STEPS: Step[] = [
  { name: 'Floor tiles', run: extractTiles, weight: 0.5, manifests: ['tiles'] },
  { name: 'Items', run: extractItems, weight: 0.3, manifests: ['items', 'itemstats'] },
  { name: 'Monsters', run: extractMonsters, weight: 21, manifests: ['monster-catalog', 'monsters'] },
  // The old units, the smiths and Cain, and every monster look's timings (HOR-1650), from the Monsters part's looks.
  { name: 'Units', run: extractUnits, weight: 1, reads: ['Monsters'], manifests: ['units', 'npcs', 'timings'] },
  // The missile and audio areas read the monster catalog to add what monsters fire and sound like. Audio encodes
  // everything else first.
  { name: 'Missiles', run: extractMissiles, weight: 10, reads: ['Monsters'], early: true, manifests: ['missiles', 'monster-missiles'] },
  { name: 'Sounds and music', run: extractAudio, weight: 29, reads: ['Monsters', 'Missiles'], early: true, manifests: ['audio'] },
  { name: 'Heroes', run: extractClasses, weight: 8, manifests: ['classes'] },
  { name: 'Gear', run: extractGear, weight: 13, manifests: ['gear'] },
  { name: 'Interface', run: extractUi, weight: 0.3, manifests: ['ui'] },
  { name: 'Scenery', run: extractScenery, weight: 8, manifests: ['scenery'] },
  // D2's automap cels for the floors and preset rooms the other two laid (HOR-357).
  { name: 'Automap', run: extractAutomap, weight: 0.3, reads: ['Floor tiles', 'Scenery'], manifests: ['automap'] },
  { name: 'Title and menus', run: extractFrontend, weight: 7, manifests: ['frontend'] },
  // The Rogue Encampment the hero walks between runs (HOR-1128): its map, its people, its waypoint and stash.
  { name: 'Town', run: extractTown, weight: 1.5, manifests: ['town', 'tristram'] },
  // The four mercenaries (HOR-179): their looks, portraits, panel and its slots, sounds, hireling.txt and names.
  { name: 'Hirelings', run: extractHirelings, weight: 1, manifests: ['hirelings'] },
  // D2's weather (HOR-4916): which areas rain or snow, the splashes on water and the rain's loop.
  { name: 'Weather', run: extractWeather, weight: 0.2, manifests: ['weather'] },
  // D2R's Warlock (HOR-4429): his own files and his rows of the classic manifests it reads; nothing on a classic install.
  { name: 'Warlock', run: extractWarlock, weight: 10, reads: ['Heroes', 'Interface', 'Items', 'Missiles', 'Title and menus'], manifests: ['warlock'] },
];

/**
 * The areas the front end draws with: D2's fonts (in the interface's) and its title, buttons and widgets. They read
 * nothing the other areas write and take seconds, so the desktop app's setup screen extracts them first, on their
 * own, and dresses itself in them while the rest runs.
 */
export const FRONT_END_STEPS = STEPS.filter((step) => step.name === 'Interface' || step.name === 'Title and menus');

export interface Options {
  /** The Exocet font to copy in, when given one. */
  fontPath?: string;
  /** Only these areas (a subset of STEPS). */
  steps?: Step[];
  /** Hears of every step's state each time one starts or finishes. */
  onProgress?: (steps: StepState[]) => void;
  /**
   * Whether `out` starts over (the default): the sprites/ several steps share is emptied first. Off, the steps run
   * over a whole earlier extraction and every other step's files stay as they are (the desktop app's update).
   */
  fresh?: boolean;
  /** What the install is; found from its files when not given (tools/install.ts). */
  kind?: InstallKind;
  /** Hears each file a step asks its archives for (lanes.ts watchReads, HOR-1897). */
  onRead?: OnRead;
}

/** rmSync's own retries on Windows' busy codes (ENOTEMPTY, EBUSY, EPERM...), as tools/tempDir.ts clears. */
const CLEAR = { recursive: true, force: true, maxRetries: 5, retryDelay: 200 } as const;

/**
 * mkdirSync(out, recursive), again after a pause where Windows refuses it a moment (HOR-8574: "ENOENT, mkdir
 * '...\d2-extracting'", a folder removed under the recursive mkdir as it ran, by the clearing or an antivirus).
 */
export async function makeDirRetrying(out: string, make = (dir: string) => void mkdirSync(dir, { recursive: true }), tries = 5, pause = 200) {
  for (let left = tries; ; left--) {
    try {
      return make(out);
    } catch (error) {
      const code = (error as { code?: unknown }).code;
      if (left <= 1 || !(code === 'ENOENT' || code === 'EPERM' || code === 'EBUSY')) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, pause));
  }
}

/** Extracts every area (or only `steps`) from the Diablo II install at `installDir` into `out`; how long each took. */
export async function extractAll(installDir: string, out: string, { fontPath, steps = STEPS, onProgress, fresh = true, kind, onRead }: Options = {}) {
  const found = kind ?? installKind(installDir);
  // Neither: openInstall says so.
  if (!found) await openInstall(installDir, null);
  if (fresh) {
    // Again a few times where Windows says something still holds or writes into it (HOR-8574: ENOTEMPTY on sprites).
    rmSync(join(out, 'sprites'), CLEAR);
    rmSync(join(out, 'manifest.json'), CLEAR);
  }
  await makeDirRetrying(out);

  // The images flushed once the steps end, a step's own error kept as the one said (HOR-8371).
  const timings = await stopPngWorkersAfter(async () => {
    const run = await runInLanes(installDir, found!, out, steps, (states) => onProgress?.(states), onRead);
    if (run?.left.length) {
      // A thread ran out of memory (HOR-1897): the rest one at a time, with the PNGs written here, the least memory.
      const rest = await inOrder(installDir, found!, out, run.left, onProgress, onRead, run.timings);
      return steps.flatMap(({ name }) => [...run.timings, ...rest].filter((timing) => timing.name === name));
    }
    return run?.timings ?? (await inOrder(installDir, found!, out, steps, onProgress, onRead));
  });

  if (fontPath) {
    mkdirSync(join(out, 'fonts'), { recursive: true });
    copyFileSync(fontPath, join(out, 'fonts', 'exocet.ttf'));
  }
  return timings;
}

/**
 * The steps one after another, on this thread, as on a machine without the cores or the memory to spare, or with
 * D2_WORKERS=0; or those lanes left (`done`: what they finished, reported done with them), the PNG workers dropped.
 */
async function inOrder(installDir: string, kind: InstallKind, out: string, steps: Step[], onProgress?: (steps: StepState[]) => void, onRead?: OnRead, done?: Timing[]) {
  let running = '';
  const opened = await openInstall(installDir, kind);
  const archives = onRead ? watchReads(opened, () => running, onRead) : opened;
  const ctx = createContext(archives, out);
  const finished: StepState[] = (done ?? []).map((timing) => ({ ...timing, weight: STEPS.find((step) => step.name === timing.name)?.weight ?? 0, state: 'done' }));
  const states: StepState[] = steps.map(({ name, weight }) => ({ name, weight, state: 'waiting' }));
  // Every step's state in STEPS order, those finished before included.
  const at = (name: string) => STEPS.findIndex((step) => step.name === name) >>> 0;
  const report = () => onProgress?.([...finished, ...states].sort((x, y) => at(x.name) - at(y.name)).map((s) => ({ ...s })));
  const timings: Timing[] = [];
  for (const [i, { name, run }] of steps.entries()) {
    states[i].state = 'running';
    running = name;
    report();
    const started = performance.now();
    takeLeftOut();
    try {
      await run(ctx);
      // A step's images and sounds are written in the background (png-workers.ts, encode.ts); it's done once they're
      // on disk.
      pngsWritten();
      await audioWritten();
    } catch (error) {
      // Which step it was goes with it, for the setup screen to say in words (HOR-1569).
      throw inStep(error, name);
    }
    const leftOut = takeLeftOut();
    const timing = { name, seconds: Math.round((performance.now() - started) / 100) / 10, ...(leftOut.length > 0 && { leftOut }) };
    timings.push(timing);
    states[i] = { ...states[i], ...timing, state: 'done' };
  }
  report();
  archives.close();
  return timings;
}

// Run as a script; not when bundled into the desktop app or the website's import, whose import.meta is empty. In a
// function, as those bundles (CommonJS, a classic worker) can't hold a top-level await.
if (import.meta.filename && process.argv[1] && resolve(process.argv[1]) === import.meta.filename) void runAsScript();

async function runAsScript() {
  const args = process.argv.slice(2);
  const forced: InstallKind | undefined = args.includes('--d2r') ? 'd2r' : args.includes('--classic') ? 'classic' : undefined;
  const [installDir, out, fontPath] = args.filter((arg) => !arg.startsWith('--'));
  if (!installDir || !out) throw new Error('Usage: node tools/extract-all.ts [--d2r|--classic] <install folder> <out folder> [exocet.ttf]');
  const found = installKind(installDir);
  const kind = forced ?? found;
  if (!kind) await openInstall(installDir, null);
  if (forced && found !== forced) console.warn(`${installDir} doesn't look like ${INSTALL_NAMES[forced]}; reading it as one anyway.`);
  console.log(`${installDir}: ${INSTALL_NAMES[kind!]}${forced ? '' : ', found from its files'}`);
  const started = performance.now();
  const timings = await extractAll(installDir, out, { fontPath, kind: kind! });
  console.log(timings.map(({ name, seconds }) => `${name} ${seconds} s`).join(', '));
  for (const { name, leftOut } of timings) if (leftOut) console.warn(`${name}: left out ${leftOut.length} file${leftOut.length === 1 ? '' : 's'} that didn't decode: ${leftOut.join('; ')}`);
  console.log(`Extracted into ${out} in ${((performance.now() - started) / 1000).toFixed(1)} s`);
}
