/**
 * The desktop app's replay of another player's run (HOR-8447): one job, its verdict, and the process ends, so a page's
 * leftovers never pile up. The replay is the box's own (tools/replay/play.ts on the box's headless page, drawless as
 * the box's worker.ts plays it), its game modules from the replay kit (tools/replay/kitLoader.ts), on the player's own
 * extraction. Bundled into the kit as tools/replay/worker.mjs (kit.ts), so `../..` from it is the kit.
 *
 * Under the app it's an Electron utility process (desktop/replays.ts): a message in ({ job, publicDir, d2Dir, due }), a message out
 * ({ verdict }), and `{ hold: true | false }` while it plays: held, the page's clock stands still (env.ts holdClock) and
 * nothing of the replay moves, so the player's own frames get the core back. Under plain Node (ELECTRON_RUN_AS_NODE, a
 * measure or a check) lines on stdin and a line out.
 * It asks the system for its lowest priority itself, so the player's game and other apps always come first.
 */
import { readFileSync } from 'node:fs';
import { constants, setPriority } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as realSetTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';
import { simulationOf, type ReplayJob, type ReplayVerdict } from '../../online/src/replayJob.ts';
import { holdClock } from '../harness/headless/env.ts';
import { kitLoader } from './kitLoader.ts';
import { replayJob } from './play.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
try {
  setPriority(constants.priority.PRIORITY_LOW);
} catch {
  // Not allowed here: the app set it from outside as it started us.
}
// The game's own console noise isn't the app's log: a replay that can't run says why in its verdict.
const quiet = () => {};
console.log = console.info = console.warn = console.debug = console.error = quiet;

interface Port {
  on(event: 'message', listener: (e: { data: unknown }) => void): void;
  postMessage(message: unknown): void;
}
const port = (process as unknown as { parentPort?: Port }).parentPort;

/** What the app says: the job (first), then `{ hold }` as the player's frames slow and recover. */
type Asked = { job: ReplayJob; publicDir: string; d2Dir?: string; due?: number };
/** Held: the page's clock stands still (env.ts holdClock), its replay paused, till the app lets it go. */
let held = false;
let first: (asked: Asked) => void = () => {};
const heard = (message: unknown) => {
  const m = message as Partial<Asked> & { hold?: boolean };
  if (m && typeof m.hold === 'boolean') held = m.hold;
  else if (m?.job) first(m as Asked);
};
if (port) port.on('message', (e) => heard(e.data));
else createInterface({ input: process.stdin }).on('line', (line) => line.trim() && heard(JSON.parse(line)));
const asked = await new Promise<Asked>((resolve) => (first = resolve));
// Checked between the pump's steps, which each give the event loop a turn, so a hold lands within a step.
const pause = () => new Promise<void>((resolve) => realSetTimeout(resolve, 100));
holdClock(() =>
  held
    ? (async () => {
        while (held) await pause();
      })()
    : null,
);
const kit = JSON.parse(readFileSync(join(root, 'kit.json'), 'utf8')) as { build: string };
process.env.D2S_PUBLIC_DIR = asked.publicDir;
// The player's extraction where it lies (env.ts publicFile): never copied or linked.
if (asked.d2Dir) process.env.D2S_D2_DIR = asked.d2Dir;
const cpu = process.cpuUsage();
const measured = () => {
  const used = process.cpuUsage(cpu);
  return { cpuSeconds: Math.round((used.user + used.system) / 1e4) / 100, processJob: 1, heapMB: Math.round(process.memoryUsage().heapUsed / 1048576) };
};
let verdict: ReplayVerdict;
try {
  // Staging's "dev.<etag>" plays as the dev build it is (replayJob.ts simulationOf), as on the box.
  if (simulationOf(asked.job.build) !== kit.build) throw new Error(`the job is build ${asked.job.build}'s, the kit ${kit.build}'s`);
  const l = await kitLoader(root, kit.build);
  // Its time is the lease's at least: a replay held for the player's frames takes longer than the box's would.
  const timeout = Math.max(asked.job.timeout ?? 600_000, (asked.due ?? 0) - Date.now());
  verdict = { ...(await replayJob(l, asked.job, { drawless: true, timeout })), ...measured() };
} catch (error) {
  verdict = { v: 1, id: asked.job.id, error: `the replay crashed: ${(error as Error).message}`, parted: null, agreed: [], died: null, items: {}, gold: 0, xp: 0, ticks: 0, seconds: 0, bootSeconds: 0, maxRssMB: 0, ...measured() };
}
// The message goes before the process does.
if (port) {
  port.postMessage({ verdict });
  // The real clock: the page's env virtualized the global one.
  realSetTimeout(() => process.exit(0), 200);
} else process.stdout.write(`${JSON.stringify({ verdict })}\n`, () => process.exit(0));
