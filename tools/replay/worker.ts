/**
 * One build's replays (HOR-7090), a process the replay service (service.ts) keeps for each build it plays: this
 * build's game loaded once (Vite's loader, tools/harness/headless/boot.ts, with the build's id and none of the site's
 * config), then a job a line on stdin, its verdict a line on stdout. Each job is a fresh page; the process ends after
 * RUNS_A_PROCESS jobs, so a page's leftovers never pile up, and the service starts another.
 *
 *   node <build>/tools/replay/worker.ts --build <id>
 * The job's sim pack is the public folder it names (`publicDir`): the build's own public files and the pack's d2/.
 */
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { loader, type Loader } from '../harness/headless/boot.ts';
import { cachedLoader, type CachedLoader } from './modules.ts';
import { replayJob } from './play.ts';
import { simulationOf, type ReplayJob } from '../../online/src/replayJob.ts';

/** Jobs a process plays before it ends (headless/worker.ts plays 8 runs). */
const RUNS_A_PROCESS = 8;

const args = process.argv.slice(2);
// Staging's simulation is served as "dev.<its etag>" (replayJob.ts SERVED_DEV, HOR-7718), and plays as the dev build it is.
const build = simulationOf(args[args.indexOf('--build') + 1] ?? 'dev');
const root = fileURLToPath(new URL('../..', import.meta.url));
// The game's own console noise (the fonts it can't decode from a sim pack's picture sizes) isn't the service's log: a
// replay that can't run says why in its verdict.
const quiet = () => {};
console.log = console.info = console.warn = console.debug = console.error = quiet;
const say = (line: unknown) => process.stdout.write(`${JSON.stringify(line)}\n`);
// Nothing a replay plays is ever drawn (HOR-8012, src/game/drawless.ts): what only the drawing needs is left out.
// D2S_REPLAY_DRAW=1 (a measure or a diagnosis: bench.ts's before and after) draws as the live page does.
const drawless = !process.env.D2S_REPLAY_DRAW;
// D2S_REPLAY_MODULES (the service's: a file a build): the game's modules as Vite made them for an earlier process of
// this build, so this one starts no Vite and transforms nothing (modules.ts); what it lacks is fetched and kept.
const cacheFile = process.env.D2S_REPLAY_MODULES;
const l: Loader | CachedLoader = cacheFile ? await cachedLoader(root, { build, cacheFile }) : await loader(root, { build });
say({ ready: true, build });
let played = 0;
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const { job, publicDir } = JSON.parse(line) as { job: ReplayJob; publicDir: string };
  // D2S_REPLAY_FULL_ART (a diagnosis only): the checkout's own public/, the art and all, in place of the sim pack.
  process.env.D2S_PUBLIC_DIR = process.env.D2S_REPLAY_FULL_ART ? `${root}public` : publicDir;
  // Its own CPU time and which of the process's jobs it is (HOR-7982): the service's timing line sets them beside the
  // wall time, so a job slow for the box's other work is told from one slow for its own.
  const cpu = process.cpuUsage();
  const measured = () => {
    const used = process.cpuUsage(cpu);
    return { cpuSeconds: Math.round((used.user + used.system) / 1e4) / 100, processJob: played + 1, heapMB: Math.round(process.memoryUsage().heapUsed / 1048576) };
  };
  try {
    say({ verdict: { ...(await replayJob(l, job, { drawless })), ...measured() } });
  } catch (error) {
    say({ verdict: { v: 1, id: job.id, error: `the replay crashed: ${(error as Error).message}`, parted: null, agreed: [], died: null, items: {}, gold: 0, xp: 0, ticks: 0, seconds: 0, bootSeconds: 0, maxRssMB: 0, ...measured() } });
  }
  // What this job fetched that the cache lacked, kept for the next process (never in a verdict's way).
  try {
    if ('save' in l) l.save();
  } catch {
    // kept next time
  }
  if (++played >= RUNS_A_PROCESS) break;
}
process.exit(0);
