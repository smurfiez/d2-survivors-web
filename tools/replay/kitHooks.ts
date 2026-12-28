/**
 * A replay kit for a build from before the kit (kit.ts makeKit's `root`, kitParity.ts `--box-root`): players' apps
 * replay other builds' runs too (the owner's 23 Nov: the backlog was 35,000 jobs of 20261120.1, which no app could take).
 * A build's kit is that build's own replay, as the box plays it: its simulation (bundle.ts makeBuild: its src/, its
 * harness and its tools/replay/, its public/ small files), the box's very code for that build. A build from before
 * HOR-8447 (20261120.1) lacks the little a player's app needs of it, which this puts in, each HOR-8447's own line:
 *
 * - env.ts `publicFile` and boot.ts's textures through it: the player's extraction read where it lies (`D2S_D2_DIR`),
 *   nothing copied or linked (HOR-8447's review: a junction emptied with its folder took the extraction with it);
 * - env.ts `holdClock`: the replay held, its page's clock standing still, while the player's frames slow;
 * - play.ts: a blind batch (its checksum held back) met as a checkpoint as the replay reaches it, never a Hardcore tail,
 *   and the world's checksum noted at each of the job's `sumsAt` ticks into the verdict's `sums`;
 * - and the kit's own worker and loader (kitWorker.ts, kitLoader.ts), this checkout's.
 *
 * A box's job carries no blind batch and no `sumsAt`, and neither `D2S_D2_DIR` nor a hold is set on the box, so the
 * hooked replay plays a box's job exactly as the build's own does (kitParity.ts proves it on that build's live jobs).
 * Each hook goes in where the build's own text stands exactly once, or no kit is made: a build these don't fit gets
 * none, and its jobs stay the box's. tests/kitHooks.test.ts holds every hook to this checkout's own lines.
 */
import { copyFileSync, existsSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('../..', import.meta.url));

/** One hook: in `file`, the build's own text `find` (exactly once) becomes `put`. */
export interface Hook {
  file: string;
  find: string;
  put: string;
}

const ENV = 'tools/harness/headless/env.ts';
const BOOT = 'tools/harness/headless/boot.ts';
const PLAY = 'tools/replay/play.ts';

export const HOOKS: readonly Hook[] = [
  {
    file: ENV,
    find: `export function publicDir(root: string) {
  return process.env.D2S_PUBLIC_DIR || join(root, 'public');
}
`,
    put: `export function publicDir(root: string) {
  return process.env.D2S_PUBLIC_DIR || join(root, 'public');
}

/**
 * The file a page's path (\`/d2/units.json\`) reads: under publicDir, but a \`/d2/\` path under \`D2S_D2_DIR\` where the
 * process is given one (HOR-8447: the desktop app's replay reads the player's extraction where it lies, the kit's own
 * files in place, so nothing is copied or linked, and nothing is ever removed). Unset (the box, the harness): unchanged.
 */
export function publicFile(root: string, pathname: string) {
  const d2 = process.env.D2S_D2_DIR;
  return d2 && pathname.startsWith('/d2/') ? join(d2, pathname.slice('/d2/'.length)) : join(publicDir(root), pathname);
}
`,
  },
  {
    file: ENV,
    find: `/** Steps the clock until \`done()\` or nothing is left to run. */
export async function pump(done: () => boolean) {
  while (!done()) if (!(await step())) await new Promise((r) => real.setImmediate(r));
}
`,
    put: `/**
 * A hold on the page's clock (HOR-8447: the desktop app pauses its replay of another player's run while the player's
 * own frames slow, tools/replay/kitWorker.ts): while it answers a promise the pump waits it out in real time and fires
 * nothing, so the page stands still as on a machine that's merely slower. None set (the box, the harness): unchanged.
 */
let hold: (() => Promise<void> | null) | null = null;
export function holdClock(h: (() => Promise<void> | null) | null) {
  hold = h;
}

/** Steps the clock until \`done()\` or nothing is left to run. */
export async function pump(done: () => boolean) {
  while (!done()) {
    const held = hold?.();
    if (held) await held;
    if (!(await step())) await new Promise((r) => real.setImmediate(r));
  }
}
`,
  },
  {
    file: ENV,
    find: 'const file = join(files, decodeURIComponent(u.pathname));',
    put: 'const file = publicFile(root, decodeURIComponent(u.pathname));',
  },
  {
    file: BOOT,
    find: "import { clock, installEnv, publicDir, pump, resetClock } from './env.ts';",
    put: "import { clock, installEnv, publicFile, pump, resetClock } from './env.ts';",
  },
  {
    file: BOOT,
    find: 'const size = pngSize(join(publicDir(root), decodeURIComponent(new URL(path, location.href).pathname))) ?? { width: 1, height: 1 };',
    put: 'const size = pngSize(publicFile(root, decodeURIComponent(new URL(path, location.href).pathname))) ?? { width: 1, height: 1 };',
  },
  {
    file: PLAY,
    find: 'if (b.sum === null && act.tailFrom === null) act.tailFrom = act.turns.length;',
    put: 'if (b.sum === null && !b.blind && act.tailFrom === null) act.tailFrom = act.turns.length;',
  },
  {
    file: PLAY,
    find: '    if (b.sum !== null && act.turns.length > 0) act.checks.push({ tick: act.turns.length, sum: b.sum >>> 0, batch: b, ...(b.check && { check: b.check }) });',
    put: `    // A blind batch (HOR-8447, a player's replay): its checksum held back, a checkpoint met as it comes, the world's
    // checksum there noted for the server (\`sumsAt\`).
    if (b.blind && act.turns.length > 0) act.checks.push({ tick: act.turns.length, sum: 0, batch: b, blind: true });
    else if (b.sum !== null && act.turns.length > 0) act.checks.push({ tick: act.turns.length, sum: b.sum >>> 0, batch: b, ...(b.check && { check: b.check }) });`,
  },
  {
    file: PLAY,
    find: 'if (sum === due.sum >>> 0) {',
    put: 'if (due.blind || sum === due.sum >>> 0) {',
  },
  {
    file: PLAY,
    find: `  const read = actsOf(job, readTurns);
  if ('parted' in read) return done({ parted: read.parted });
`,
    put: `  const read = actsOf(job, readTurns);
  if ('parted' in read) return done({ parted: read.parted });
  /** A player's replay (HOR-8447): the run's ticks whose world's checksum the verdict's \`sums\` names. None in a box's job. */
  const sumsAt = new Set(job.sumsAt ?? []);
`,
  },
  {
    file: PLAY,
    find: `        tally();
        if (!(await check(t + 1))) return;
`,
    put: `        tally();
        // Read where its checkpoint would be read, the world as a batch's checksum takes it (nothing in it makes state).
        if (sumsAt.has(runTicks)) (verdict.sums ??= {})[runTicks] = game.worldSum().all >>> 0;
        if (!(await check(t + 1))) return;
`,
  },
];

/** `source` with `hook` put in, where its text stands exactly once; else why not. */
export function applyHook(source: string, hook: Hook): string {
  const at = source.indexOf(hook.find);
  if (at < 0) throw new Error(`${hook.file} has no ${JSON.stringify(hook.find.split('\n')[0].trim())}: this build takes no kit`);
  if (source.indexOf(hook.find, at + 1) >= 0) throw new Error(`${hook.file} has ${JSON.stringify(hook.find.split('\n')[0].trim())} twice: this build takes no kit`);
  return source.slice(0, at) + hook.put + source.slice(at + hook.find.length);
}

/** Whether the checkout at `root` carries the kit itself (HOR-8447 on): its own worker, loader and hooks. */
export const carriesKit = (root: string) => existsSync(join(root, 'tools', 'replay', 'kitWorker.ts'));

/** The kit's own files a build from before it is given (this checkout's): its worker and its sealed loader. */
export const KIT_FILES = ['tools/replay/kitWorker.ts', 'tools/replay/kitLoader.ts'] as const;

/**
 * The build at `root` as a kit is made from it, in `dir` (empty): its simulation as the box is handed it (bundle.ts
 * makeBuild, `build` its id), every hook put in, this checkout's KIT_FILES beside them, and `root`'s node_modules linked
 * (the build's own packages, which the box's image holds too). Answers `dir`.
 */
export async function hookedBuild(root: string, build: string, dir: string): Promise<string> {
  const { makeBuild } = await import('./bundle.ts');
  const { unpack } = await import('./format.ts');
  unpack(makeBuild(build, root), dir);
  for (const hook of HOOKS) writeFileSync(join(dir, hook.file), applyHook(readFileSync(join(dir, hook.file), 'utf8'), hook));
  for (const file of KIT_FILES) copyFileSync(join(here, file), join(dir, file));
  // A junction on Windows: a 'dir' link needs admin or Developer Mode there, a junction nothing (HOR-8579).
  symlinkSync(realpathSync(join(root, 'node_modules')), join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  // Its real path (macOS's temp folder is under a link, /var to /private/var): Vite names modules by it, and the kit puts
  // every path under its root's mark (kit.ts), which must be the same.
  return realpathSync(dir);
}

/**
 * A hooked build made by `hookedBuild` removed: its node_modules link (a junction on Windows) taken off first, so nothing
 * goes through it; where it couldn't be, nothing is removed.
 */
export function removeHooked(dir: string) {
  const link = join(dir, 'node_modules');
  try {
    unlinkSync(link);
  } catch {
    // Never made.
  }
  if (existsSync(link)) throw new Error(`${link} couldn't be unlinked: ${dir} left as it is`);
  rmSync(dir, { recursive: true, force: true });
}
