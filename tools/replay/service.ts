/**
 * The replay service (HOR-7090; the design, section 6): the container image's process, on Cloudflare Containers for
 * staging (online/src/replayer.ts Replayer) or any Docker host (the VPS: REPLAY_PLACE 'url', or 'url,containers' with
 * Containers its overflow, HOR-7092; deploy/d2s-replay.service). It plays a
 * run's job (online/src/replayJob.ts) on the run's own build and answers what it saw. It holds nothing of D2 but what
 * it's handed: each sim pack and build comes from the online server's private buckets the first time a job needs it
 * (bundle.ts), kept on its disk after.
 *
 *   GET  /health            { ok, packs, builds, running, waiting, workers, queue, waitingMost, full, processes, heapMB, serviceHeapMB,
 *                           spareJobs, asyncJobs, asyncOverflow, firstJobs, source } (`source`: format.ts serviceSource, the
 *                           hash of the files its image was built from; `serviceHeapMB`: this process's own heap in use,
 *                           HOR-8873, where `heapMB` is each replay process's cap)
 *   PUT  /packs/<data hash> a sim pack (bundle.ts), unpacked
 *   PUT  /builds/<build>    a build's simulation, unpacked beside the image's node_modules
 *   POST /replay            a job; its verdict. 200 at once, a newline every 15 s while it plays (a proxy's idle
 *                           timeout never ends a long one), then the verdict. 503 `full` at once where the caller has
 *                           somewhere else to go (`x-d2s-overflow: 1`) and every slot and place to wait is taken.
 *                           A background job (`x-d2s-spare: 1`, HOR-7772's red team, round 3) only into spare room:
 *                           taken where a slot is idle and nothing waits, else 503 `busy` at once; never counted
 *                           against `full`, and stopped (its answer `preempted`) for any other job that would wait.
 *                           /health's `spareJobs` says it takes them: the Worker sends none to a box that doesn't.
 *                           A long job by collect (`x-d2s-async: 1`, HOR-8168): taken and answered 202 { taken, state }
 *                           at once, played in its turn as any job (with `x-d2s-spare`, into spare room alone, 503
 *                           `busy` as above), its verdict kept HELD_MS for GET /replay/<id>. One already held playing or
 *                           waiting under the same id is never played twice: the same 202. One held played is played
 *                           anew (the Worker asks again only to have it played again: an error's retry, a stopped one).
 *                           With `x-d2s-overflow` too (the owner's PC's every job, HOR-8299), 503 `full` at once as
 *                           above (`asyncOverflow` on /health says it does).
 *                           A job that goes first (`x-d2s-first: 1`, HOR-8399: a locked Hardcore hero's tail), by
 *                           collect or not: never `full`, and ahead of every job waiting but the first ones before it,
 *                           so it plays as the next slot frees. /health's `firstJobs` says it takes them.
 *                           Past REPLAY_WAITING_MOST jobs waiting, every job but a first one is answered 503 `full` at
 *                           once and not taken, its caller's last place or not (HOR-8946): it stays in the server's
 *                           queue, asked again as a crash's were. /health's `waitingMost` says the cap.
 *   GET  /replay/<job id>   a long job's verdict once played (200); 202 { state: 'waiting' | 'playing' } before; 404 for
 *                           one it doesn't hold (never taken, or taken before its service restarted)
 * With REPLAY_KEY set, every call but /health carries it as a bearer token.
 *
 *   node tools/replay/service.ts [--port 8080] [--data /data] [--workers 2] [--queue 2] [--build-root dev=/path] [--no-key]
 * Without REPLAY_KEY it refuses to start, unless --no-key (or REPLAY_NO_KEY=1) says to run open (HOR-7484).
 * --workers (REPLAY_WORKERS): replays at once. --queue (REPLAY_QUEUE): the jobs that may wait for a slot when the caller
 * could go elsewhere; unset, any number wait (the last place a job can go: Containers, or a VPS alone).
 * --build-root plays a build from a checkout as it stands rather than an unpacked bundle (the local check).
 * REPLAY_HEAP_MB: each process's V8 heap (HOR-8330), 3072 unset.
 * REPLAY_WAITING_MOST: the most jobs that wait for a slot, any caller (HOR-8946), 20,000 unset; REPLAY_UNASKED_MS: a job
 * by collect waiting this long with no ask for its verdict is dropped unplayed, 30 minutes unset.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { agreedThrough, craftEndBehind, decodeBundle, isReady, link, serviceSource, timingLine, unpack, withEndTicks } from './format.ts';
import type { ReplayJob, ReplayVerdict } from '../../online/src/replayJob.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const here = fileURLToPath(new URL('../..', import.meta.url));
const port = Number(opt('port', process.env.PORT ?? '8080'));
const data = opt('data', process.env.REPLAY_DATA ?? '/data');
const key = process.env.REPLAY_KEY ?? '';
// No key, no service (HOR-7484): with none it took every call, so a VPS whose env file went missing took a build's code
// to run from anyone behind its proxy (PUT /builds/<id>). Only where it says so, as Cloudflare Containers (no internet,
// replayer.ts Replayer: REPLAY_NO_KEY) and the local checks (--no-key), does it run open.
if (!key && !args.includes('--no-key') && process.env.REPLAY_NO_KEY !== '1') {
  process.stderr.write('No REPLAY_KEY: the replay service runs open only with --no-key (or REPLAY_NO_KEY=1).\n');
  process.exit(1);
}
/** Replays at once, each a process of 0.5-0.8 GB (the design §6's measures): the cores, or as many as fit. */
const workers = Number(opt('workers', process.env.REPLAY_WORKERS ?? String(Math.max(1, Math.min(availableParallelism(), 4)))));
/**
 * Jobs that may wait for a slot when their caller could play them elsewhere: past them, it's told `full` at once
 * (null: no limit, every job waits). The VPS's: its two slots and two waiting (deploy/d2s-replay.service).
 */
const queueText = opt('queue', process.env.REPLAY_QUEUE ?? '');
const queueLimit = queueText === '' ? null : Math.max(0, Number(queueText));
/**
 * The most jobs that wait for a slot, whoever asks (HOR-8946): past it, every job but a first one is told `full` at once
 * and stays in the server's queue (D1). Since HOR-8873 a job waits on the disk, and the box, the Worker's last place,
 * took every job it was handed: 8,812 waiting on 1 Dec at 14:46 CET, 7.5 GB, growing about 1 GB an hour, where the
 * crash every 3 hours had dropped them before. 20,000 unset: about 3 GB gzipped (`park`), and about half a day of the
 * Worker's sending from empty, so a Worker from before HOR-8946, which takes a last place's `full` as an outage's error
 * and asks again at once, meets it only after that.
 */
const waitingMost = Math.max(0, Number(process.env.REPLAY_WAITING_MOST) || 20_000);
/**
 * A job by collect waiting this long with no ask for its verdict is dropped before it plays (HOR-8946): the Worker asks
 * every minute while it holds the job, and stops only once it no longer wants it (judged, dropped, sent again) or lost
 * its message, which it parks and sends again. 30 minutes unset, the Worker's own COLLECT_LOST_MS. Before, such a job
 * played all the same and its verdict was dropped unasked an hour later (148 since 30 Nov).
 */
const UNASKED_MS = Number(process.env.REPLAY_UNASKED_MS) || 30 * 60_000;
const nodeModules = opt('node-modules', join(here, 'node_modules'));
const packsDir = join(data, 'packs');
const buildsDir = join(data, 'builds');
const publicDir = join(data, 'public');
/**
 * Each build's game modules as Vite made them (worker.ts D2S_REPLAY_MODULES, modules.ts): its first process transforms
 * them and keeps them here, and every later one starts without Vite. REPLAY_MODULE_CACHE=0 turns it off: each process
 * transforms them again, as before (a before and after, or a diagnosis).
 */
const modulesDir = process.env.REPLAY_MODULE_CACHE === '0' ? null : join(data, 'modules');
/** The jobs waiting for a slot, each a file till its turn (HOR-8873, `park`); emptied at each start. */
const waitingDir = join(data, 'waiting');
rmSync(waitingDir, { recursive: true, force: true });
for (const dir of [packsDir, buildsDir, publicDir, waitingDir, ...(modulesDir ? [modulesDir] : [])]) mkdirSync(dir, { recursive: true });

/** Builds played from a folder as it stands (--build-root id=dir). */
const roots = new Map<string, string>();
for (let i = 0; i < args.length; i++) {
  if (args[i] !== '--build-root') continue;
  const [id, dir] = (args[i + 1] ?? '').split('=');
  if (id && dir) roots.set(id, dir);
}

const ID = /^[A-Za-z0-9._-]{1,64}$/;
const packs = () => readdirSync(packsDir).filter((d) => ID.test(d));
const builds = () => [...new Set([...roots.keys(), ...readdirSync(buildsDir).filter((d) => ID.test(d))])];
const buildRoot = (id: string) => roots.get(id) ?? join(buildsDir, id);

// ——— Each build's processes ———

interface Worker {
  child: ChildProcess;
  ready: Promise<void>;
  busy: boolean;
  next: ((line: string) => void) | null;
  gone: boolean;
  /** Its end once it's sat idle IDLE_MS. */
  idle?: NodeJS.Timeout;
  /** Jobs it has played. */
  jobs: number;
  /** How it ended, once it has: its exit code, or the signal that ended it. */
  ended?: string;
}
const pools = new Map<string, Worker[]>();
/**
 * A build's process idle this long ends (REPLAY_IDLE_MS): each holds its game loaded, 0.5-0.9 GB, and the VPS shares
 * its memory with the site (HOR-7092). The next job starts another, its boot a few seconds.
 */
const IDLE_MS = Number(process.env.REPLAY_IDLE_MS) || 5 * 60_000;
/**
 * Each process's V8 heap, MB (REPLAY_HEAP_MB, HOR-8330; 3072 unset, Cloudflare Containers' and the owner's PC's): a run's
 * replay holds more of it the longer the run, and on 20 Nov a 17-act run's (180,297 ticks) ran its process out of 3 GB on
 * the box every try. The box gives more (deploy/d2s-replay-ax42.service); a process past it dies (`crashed` below).
 */
const HEAP_MB = Number(process.env.REPLAY_HEAP_MB) || 3072;
/**
 * Jobs a build's process plays before the service ends it (REPLAY_JOBS_A_PROCESS; unset, the process's own 8,
 * worker.ts): its peak memory grows with each, about 0.75 GB at its first and 1.1 GB by its sixth (8 Nov, the image),
 * so the VPS's ends them sooner to keep two under its memory cap.
 */
const JOBS_A_PROCESS = Number(process.env.REPLAY_JOBS_A_PROCESS) || Infinity;
/**
 * A job waiting for a slot: its turn, and whether it goes first (`x-d2s-first`, HOR-8399). On 21 Nov, launch day, 496
 * long campaign runs waited here first come first served, each 41 to 74 minutes, and a locked Hardcore hero's tail,
 * which can't start a run or a camp action till it's played, never got in.
 */
interface Turn {
  /** Its slot (true), or dropped unplayed (false: `dropUnasked`). */
  done: (play: boolean) => void;
  first: boolean;
  /** A long job's id (`held`), for `dropUnasked`. */
  id?: string;
}
const waiting: Turn[] = [];
let running = 0;

/**
 * The background jobs playing (HOR-7772's red team, round 3: `x-d2s-spare`), each with its stop: they hold a slot only
 * while no other job wants it. One stopped has left this set (its slot passes on as its process ends).
 */
interface Spare {
  stopped: boolean;
  stop(): void;
}
const spares = new Set<Spare>();
/** Background jobs stopped whose slot hasn't passed yet to the job that stopped it (waiting meanwhile). */
let handing = 0;
/**
 * Whether a caller with somewhere else to go would be told `full`: every slot busy and every place to wait taken. A
 * background job's slot counts as free, since a job that would wait stops it (`slot`): the background never sends
 * another job elsewhere.
 */
const full = () => capped() || (queueLimit !== null && running - spares.size - handing + waiting.length >= workers + queueLimit);
/** Every place to wait taken, for any caller (HOR-8946, REPLAY_WAITING_MOST): only a first job still waits. */
const capped = () => waiting.length >= waitingMost;
/** Spare room for a background job: a slot idle and nothing waiting. */
const spareRoom = () => running < workers && waiting.length === 0;

/**
 * A slot: at once where one is free, else in turn. The slot freed passes straight to the next waiting, so none slips in.
 * A job that goes `first` waits ahead of every job but the first ones before it, which keep their order.
 */
function slot(first = false, id?: string): Promise<boolean> | null {
  if (running < workers) {
    running++;
    return null;
  }
  const turn = new Promise<boolean>((done) => {
    const at = first ? waiting.findIndex((w) => !w.first) : -1;
    if (at < 0) waiting.push({ done, first, id });
    else waiting.splice(at, 0, { done, first, id });
  });
  // A job that would wait stops a background job: its slot passes to this one (the first waiting) as its process ends.
  const [spare] = spares;
  if (spare) {
    spares.delete(spare);
    spare.stopped = true;
    handing++;
    spare.stop();
  }
  return turn;
}
function release() {
  const next = waiting.shift();
  if (next) next.done(true);
  else running--;
}

function startWorker(build: string): Worker {
  const root = buildRoot(build);
  const env = { ...process.env, ...(modulesDir && { D2S_REPLAY_MODULES: join(modulesDir, `${build}.json`) }) };
  const child = spawn(process.execPath, [`--max-old-space-size=${HEAP_MB}`, join(root, 'tools/replay/worker.ts'), '--build', build], { cwd: root, env, stdio: ['pipe', 'pipe', 'inherit'] });
  const worker: Worker = { child, busy: false, next: null, gone: false, ready: Promise.resolve(), jobs: 0 };
  let readied: () => void = () => {};
  worker.ready = new Promise((done) => (readied = done));
  createInterface({ input: child.stdout! }).on('line', (line) => {
    // The worker's ready line itself (HOR-7484): a verdict holding the text "ready" (an item's id) was taken for it,
    // swallowed, and its slot hung till the kill.
    if (isReady(line)) return readied();
    worker.next?.(line);
  });
  // A job written to a process that has just died (killed for another job, or out of memory) fails on its pipe with
  // EPIPE, emitted as an 'error' event: unhandled, it ended the whole service, every later replay with it (the stage's
  // heavy scenario, 18 Nov). The exit below already ends that job as "its process died", to be asked again.
  child.stdin!.on('error', () => {});
  child.on('exit', (code, signal) => {
    worker.gone = true;
    worker.ended = signal ?? `exit code ${code}`;
    readied();
    worker.next?.('');
    pools.set(build, (pools.get(build) ?? []).filter((w) => w !== worker));
  });
  return worker;
}

/** A free process of `build`'s, started if none is. */
function workerFor(build: string): Worker {
  const pool = pools.get(build) ?? [];
  pools.set(build, pool);
  const free = pool.find((w) => !w.busy && !w.gone && !w.child.killed);
  if (free) {
    clearTimeout(free.idle);
    return free;
  }
  const worker = startWorker(build);
  pool.push(worker);
  return worker;
}

// ——— Long jobs by collect (HOR-8168) ———

/** A long job taken by collect: waiting for its slot, playing, or played (its verdict), and when it last changed. */
interface Held {
  state: 'waiting' | 'playing' | 'done';
  verdict?: ReplayVerdict;
  at: number;
  /** The run it replays, for the line a verdict dropped unasked writes (nothing of the player's account but it). */
  run: string | null;
  /** Its verdict answered at GET /replay/<id> since it was played. */
  asked?: boolean;
  /** When it was last handed over or asked for (HOR-8946): one waiting UNASKED_MS unasked is dropped unplayed. */
  heard: number;
}
const held = new Map<string, Held>();
/**
 * A played long job's verdict is kept this long for the Worker to collect (REPLAY_HELD_MS): it asks every minute, so an
 * hour covers its queue's delays and a Worker deploy; one never asked for by then goes, and a late ask is told 404 (an
 * outage's error there, the job asked again).
 */
const HELD_MS = Number(process.env.REPLAY_HELD_MS) || 3600_000;
/**
 * The most played verdicts kept at once: past them, the longest held go first (each job's verdict is a few KB to 1 MB).
 * Only the played count: the jobs waiting for a slot or playing are never held against them. On 21-22 Nov the box held
 * over 450 long jobs waiting, so every verdict went as it was played, before the Worker's next ask a minute on: each
 * collect was told 404, an outage's error, and the job played again, every one, from 21 Nov 14:00 UTC; a locked Hardcore
 * hero's tail agreed 16 times in 4 hours and she stayed locked (HOR-8442).
 */
const HELD_MOST = 200;
function sweepHeld(now: number) {
  const played = [...held].filter(([, h]) => h.state === 'done').sort((a, b) => a[1].at - b[1].at);
  let over = played.length - HELD_MOST;
  for (const [id, h] of played) {
    const old = now - h.at > HELD_MS;
    if (!old && over <= 0) break;
    held.delete(id);
    over--;
    // Never asked for: the Worker plays the job again when it asks (HOR-8442), so it's said.
    if (!h.asked) console.log(JSON.stringify({ held: 'dropped unasked', run: h.run, why: old ? 'its hour' : `past ${HELD_MOST} played`, minutes: Math.round((now - h.at) / 6_000) / 10 }));
  }
  dropUnasked(now);
}

/**
 * The jobs by collect waiting with no ask for UNASKED_MS dropped before they play (HOR-8946), their files with them: the
 * Worker no longer wants their verdict, and each held a place to wait. Looked at once a minute at most (thousands wait).
 */
let unaskedLooked = 0;
function dropUnasked(now: number) {
  if (now - unaskedLooked < Math.min(60_000, UNASKED_MS / 2)) return;
  unaskedLooked = now;
  for (let i = waiting.length - 1; i >= 0; i--) {
    const turn = waiting[i];
    const h = turn.id === undefined ? undefined : held.get(turn.id);
    if (!h || h.state !== 'waiting' || now - h.heard <= UNASKED_MS) continue;
    waiting.splice(i, 1);
    held.delete(turn.id!);
    console.log(JSON.stringify({ held: 'dropped unasked', run: h.run, why: 'unasked as it waited', minutes: Math.round((now - h.heard) / 6_000) / 10 }));
    turn.done(false);
  }
}

const failed = (job: Pick<ReplayJob, 'id'>, error: string): ReplayVerdict => ({ v: 1, id: job.id, error, parted: null, agreed: [], died: null, items: {}, gold: 0, xp: 0, ticks: 0, seconds: 0, bootSeconds: 0, maxRssMB: 0 });

/** The public folder a job's page reads: its build's own files, and its sim pack's d2/. */
function publicFor(build: string, pack: string) {
  const dir = join(publicDir, build, pack);
  if (existsSync(join(dir, 'd2'))) return dir;
  mkdirSync(dir, { recursive: true });
  const own = join(buildRoot(build), 'public');
  if (existsSync(own)) for (const name of readdirSync(own)) if (name !== 'd2' && !existsSync(join(dir, name))) link(join(own, name), join(dir, name));
  link(join(packsDir, pack, 'd2'), join(dir, 'd2'));
  return dir;
}

/**
 * A job played: its verdict, or 'full' (at once, nothing played) where `elsewhere` (the caller may play it at another
 * place) and every slot and place to wait is taken. The check and the place taken are one step, so none overfills it.
 * One that goes `first` (HOR-8399) is never full and waits ahead of the rest.
 */
function replay(job: ReplayJob, elsewhere: boolean, background = false, began?: () => void, first = false, byCollect = false): 'full' | 'busy' | Promise<ReplayVerdict> {
  if (!ID.test(job.build) || !builds().includes(job.build)) return Promise.resolve(failed(job, `no simulation for build ${job.build}`));
  if (!ID.test(job.data) || !packs().includes(job.data)) return Promise.resolve(failed(job, `no sim pack for the game data ${job.data}`));
  // A background job: spare room or nothing, never a place to wait (HOR-7772's red team, round 3).
  if (background) {
    if (!spareRoom()) return 'busy';
    running++;
    const spare: Spare = { stopped: false, stop: () => {} };
    spares.add(spare);
    return played(job, null, spare, began);
  }
  if (elsewhere && !first && full()) return 'full';
  // Past the cap, the last place's caller is told so too (HOR-8946): the job stays in the server's queue. A first one
  // still waits, ahead of the rest.
  if (!first && capped()) return 'full';
  // One replay a worker slot; the rest wait their turn.
  return played(job, slot(first, byCollect ? job.id : undefined), undefined, began);
}

/**
 * A job waiting for a slot waits on the disk (HOR-8873): the service held each one whole in its heap (a run's log, about
 * 1 MB, up to 64), and on live's box, the last place every job by collect can go, the queue has no end (2,008 waiting 78
 * minutes after a restart on 1 Dec). Its 4 GB heap filled about every 3 hours and the process died out of memory, the 8
 * replays playing and every job waiting lost with it, all asked again. Written as it's taken, read back as its slot
 * frees; a file that can't be written leaves it in memory, as before. No closure here or in its callers may hold `job`
 * across the wait, or the heap keeps it all the same (tests/replayServiceWaiting.test.ts holds it).
 */
let parkedCount = 0;
function park(job: ReplayJob): string | null {
  // Gzipped (HOR-8946): a real 1.1 MB job is 0.15 MB, in 9 ms (a run's log is JSON of its turns).
  const file = join(waitingDir, `${++parkedCount}.json.gz`);
  try {
    writeFileSync(file, gzipSync(JSON.stringify(job)));
    return file;
  } catch {
    rmSync(file, { force: true });
    return null;
  }
}
function unpark(file: string): ReplayJob {
  try {
    return JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as ReplayJob;
  } finally {
    rmSync(file, { force: true });
  }
}

async function played(job: ReplayJob, turn: Promise<boolean> | null, spare?: Spare, onBegin?: () => void): Promise<ReplayVerdict> {
  const asked = Date.now();
  if (turn) {
    const id = job.id;
    const file = park(job);
    // Its only reference here dropped while it waits (the file holds it).
    if (file) job = null as unknown as ReplayJob;
    // Dropped unasked as it waited (`dropUnasked`): never played, and no slot of its own to pass on.
    if (!(await turn)) {
      if (file) rmSync(file, { force: true });
      return failed({ id }, 'dropped unasked as it waited');
    }
    if (file) {
      try {
        job = unpark(file);
      } catch (error) {
        release();
        return { ...failed({ id }, `the replay service lost the job as it waited: ${(error as Error).message}`), infra: true };
      }
    }
  }
  onBegin?.();
  const began = Date.now();
  const verdict = await endCaughtUp(job, await playedNow(job, spare));
  // A job stopped for another, or never played, isn't timed: nothing of the run was.
  // Never in a verdict's way: a line that can't be made is left out, the verdict answered all the same.
  if (!verdict.preempted && verdict.ticks > 0) {
    try {
      console.log(JSON.stringify(timingLine(job, verdict, { waited: (began - asked) / 1000, wall: (Date.now() - began) / 1000, background: !!spare, running, load: loadavg()[0] })));
    } catch {
      // nothing logged
    }
  }
  return verdict;
}

/**
 * A Tools of the Trade win whose end a build before HOR-8850 sent a tick or two past its log (format.ts craftEndBehind):
 * played once more, in a slot of its own, with those empty ticks after its last turn as the page stepped them, and that
 * verdict taken only where it proves every act; otherwise the first stands. Here in the service, not the build's own
 * replay (tools/replay/play.ts ships in each build's simulation), so the runs already played on those builds prove too.
 */
async function endCaughtUp(job: ReplayJob, verdict: ReplayVerdict): Promise<ReplayVerdict> {
  const ticks = craftEndBehind(job, verdict);
  if (ticks === null) return verdict;
  const turn = slot();
  // Never dropped: a turn with no id.
  if (turn) await turn;
  const again = await playedNow(withEndTicks(job, ticks));
  const agreed = agreedThrough(job, again);
  console.log(JSON.stringify({ craftEnd: agreed ? 'agreed' : 'still parted', run: job.run, ticks }));
  return agreed ? { ...again, endTicks: ticks } : verdict;
}

async function playedNow(job: ReplayJob, spare?: Spare): Promise<ReplayVerdict> {
  const stopped = (): ReplayVerdict => ({ ...failed(job, 'stopped for a job that would have waited: the background plays in spare room alone'), infra: true, preempted: true });
  try {
    if (spare?.stopped) return stopped();
    const worker = workerFor(job.build);
    worker.busy = true;
    // Stopped for another job: its process ends (the next job starts another), and its slot passes on.
    if (spare) spare.stop = () => worker.child.kill('SIGKILL');
    await worker.ready;
    if (spare?.stopped) {
      worker.child.kill('SIGKILL');
      return stopped();
    }
    if (worker.gone) return failed(job, "the build's process ended as it started");
    const timeout = (job.timeout ?? 600_000) + 60_000;
    let late = false;
    const line = await new Promise<string>((done) => {
      const timer = setTimeout(() => {
        late = true;
        worker.child.kill('SIGKILL');
        done('');
      }, timeout);
      worker.next = (text) => {
        clearTimeout(timer);
        done(text);
      };
      worker.child.stdin!.write(`${JSON.stringify({ job, publicDir: publicFor(job.build, job.data) })}\n`);
    });
    worker.next = null;
    worker.busy = false;
    if (++worker.jobs >= JOBS_A_PROCESS) worker.child.kill();
    else
      worker.idle = setTimeout(() => {
        if (!worker.busy) worker.child.kill();
      }, IDLE_MS);
    if (spare?.stopped) return stopped();
    if (!line && late) return failed(job, 'the replay took too long');
    // Its process died under it (HOR-8330): out of its heap (V8 aborts: SIGABRT), or killed for the container's memory.
    // The job's own, played again it dies again: `crashed`, which the account object holds for a moderator at its
    // second (replays.ts verdict) where a slower error has its REPLAY_TRIES.
    if (!line) return { ...failed(job, `the replay's process died as it played (${worker.ended ?? 'its output closed'})`), crashed: true };
    return (JSON.parse(line) as { verdict: ReplayVerdict }).verdict;
  } catch (error) {
    return failed(job, `the replay service failed: ${(error as Error).message}`);
  } finally {
    if (spare) spares.delete(spare);
    if (spare?.stopped) handing--;
    release();
  }
}

// ——— The HTTP side ———

async function body(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function send(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(value));
}

/**
 * A bundle put in its folder whole, or not at all. One already held under its id is kept: an id names one content (a
 * build, a game data hash), and two jobs of a new build that each hand it over at once (HOR-7092's overflow check) must
 * never have the second swap the folder out under the process the first one started from it.
 */
function take(kind: 'pack' | 'build', id: string, bytes: Buffer) {
  const bundle = decodeBundle(bytes);
  // Staging's "dev" simulation is handed over under a name of its own each put (HOR-7718, online/src/replayJob.ts
  // SERVED_DEV: dev.<12 hex of its etag>), its bundle still saying "dev": taken under that name (12 Nov: refused, every
  // beta replay after the update erred "the replay service didn't take the job's files").
  const served = kind === 'build' && bundle.id === 'dev' && /^dev\.[0-9a-f]{12}$/.test(id);
  if (bundle.kind !== kind || (bundle.id !== id && !served)) throw new Error(`that's ${bundle.kind} ${bundle.id}, not ${kind} ${id}`);
  const dir = join(kind === 'pack' ? packsDir : buildsDir, id);
  if (existsSync(dir)) return;
  const temp = `${dir}.part`;
  rmSync(temp, { recursive: true, force: true });
  unpack(bundle, temp);
  if (kind === 'build' && existsSync(nodeModules)) link(nodeModules, join(temp, 'node_modules'));
  rmSync(dir, { recursive: true, force: true });
  renameSync(temp, dir);
}

/**
 * A long job taken by collect (HOR-8168): answered at once, 202 with its state, and played in its turn, its verdict
 * held for GET /replay/<id>. Never `full` for the box (the one place a long run plays, so it waits its turn); a
 * background one into spare room alone, `busy` otherwise. The owner's PC is handed every job by collect with
 * `x-d2s-overflow` (HOR-8299: `elsewhere`): `full` past its slots and REPLAY_QUEUE, as a job it would play at once is.
 */
function takeLong(response: ServerResponse, job: ReplayJob, background: boolean, elsewhere = false, first = false) {
  const now = Date.now();
  sweepHeld(now);
  const known = typeof job.id === 'string' ? held.get(job.id) : undefined;
  if (known && known.state !== 'done') {
    known.heard = now;
    return send(response, 202, { taken: job.id, state: known.state });
  }
  const entry: Held = { state: 'waiting', at: now, run: typeof job.run === 'string' ? job.run : null, heard: now };
  const verdict = replay(
    job,
    elsewhere,
    background,
    () => {
      entry.state = 'playing';
      entry.at = Date.now();
    },
    first,
    typeof job.id === 'string',
  );
  if (verdict === 'busy' || verdict === 'full') {
    response.writeHead(503, { 'content-type': 'application/json', 'retry-after': '30' });
    return response.end(JSON.stringify({ error: verdict, running, waiting: waiting.length, workers, ...(verdict === 'full' && { queue: queueLimit, waitingMost }) }));
  }
  // The id alone in the closure below: one naming `job` would hold the whole job in the heap while it waits (HOR-8873).
  const id = job.id;
  held.set(id, entry);
  void verdict.then((v) => {
    // Taken again meanwhile (played anew after this one was done) is never overwritten by this one's late verdict.
    if (held.get(id) !== entry) return;
    entry.state = 'done';
    entry.verdict = v;
    entry.at = Date.now();
  });
  return send(response, 202, { taken: job.id, state: entry.state });
}

/** The bearer token against REPLAY_KEY, in constant time. */
function authorized(request: IncomingMessage) {
  if (!key) return true;
  const said = Buffer.from(String(request.headers.authorization ?? ''));
  const want = Buffer.from(`Bearer ${key}`);
  return said.length === want.length && timingSafeEqual(said, want);
}

/** How often a replay under way sends a newline down its open answer (REPLAY_BEAT_MS for a test). */
const BEAT_MS = Number(process.env.REPLAY_BEAT_MS) || 15_000;

/** What this service was built from (HOR-7845): its own folder's Dockerfile, service.ts and format.ts, read once. */
const SOURCE = serviceSource(dirname(fileURLToPath(import.meta.url)));

const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url ?? '/', 'http://service').pathname;
    if (path === '/health' && request.method === 'GET') return send(response, 200, { ok: true, packs: packs(), builds: builds(), running, waiting: waiting.length, workers, queue: queueLimit, waitingMost, full: full(), processes: [...pools.values()].flat().filter((w) => !w.gone).length, heapMB: HEAP_MB, serviceHeapMB: Math.round(process.memoryUsage().heapUsed / 1048576), spareJobs: true, asyncJobs: true, asyncOverflow: true, firstJobs: true, source: SOURCE });
    if (!authorized(request)) return send(response, 401, { error: 'unauthorized' });
    const put = /^\/(packs|builds)\/([A-Za-z0-9._-]{1,64})$/.exec(path);
    if (put && request.method === 'PUT') {
      take(put[1] === 'packs' ? 'pack' : 'build', put[2], await body(request));
      return send(response, 200, { taken: put[2] });
    }
    // A long job's verdict (HOR-8168): asked for by the Worker every minute till it's played.
    const asked = /^\/replay\/([^/]{1,512})$/.exec(path);
    if (asked && request.method === 'GET') {
      sweepHeld(Date.now());
      const h = held.get(decodeURIComponent(asked[1]));
      if (!h) return send(response, 404, { error: 'unknown' });
      h.heard = Date.now();
      if (h.state !== 'done') return send(response, 202, { state: h.state });
      h.asked = true;
      return send(response, 200, h.verdict);
    }
    if (path === '/replay' && request.method === 'POST') {
      const job = JSON.parse((await body(request)).toString('utf8')) as ReplayJob;
      // A job that goes first (HOR-8399): a background one stays the background's, in spare room alone.
      const first = request.headers['x-d2s-first'] === '1';
      if (request.headers['x-d2s-async'] === '1') return takeLong(response, job, request.headers['x-d2s-spare'] === '1', request.headers['x-d2s-overflow'] === '1', first);
      // Answered in a function of its own: this one's frame, which holds `job`, ends here rather than wait on its verdict.
      return answerPlaying(response, replay(job, request.headers['x-d2s-overflow'] === '1', request.headers['x-d2s-spare'] === '1', undefined, first));
    }
    return send(response, 404, { error: 'not_found' });
  } catch (error) {
    return send(response, 400, { error: (error as Error).message });
  }
});

/** A job waited on: 503 at once where it wasn't taken, else 200 now, a newline every BEAT_MS, then its verdict. */
async function answerPlaying(response: ServerResponse, verdict: 'full' | 'busy' | Promise<ReplayVerdict>) {
  if (verdict === 'busy' || verdict === 'full') {
    response.writeHead(503, { 'content-type': 'application/json', 'retry-after': '30' });
    return response.end(JSON.stringify({ error: verdict, running, waiting: waiting.length, workers, ...(verdict === 'full' && { queue: queueLimit, waitingMost }) }));
  }
  // Taken: the answer starts now and stays open, a newline every BEAT_MS (JSON allows it before the verdict).
  response.writeHead(200, { 'content-type': 'application/json' });
  response.flushHeaders();
  const beat = setInterval(() => response.write('\n'), BEAT_MS);
  try {
    response.end(JSON.stringify(await verdict));
  } catch {
    // Its answer already begun: nothing else to say but to end it.
    response.destroy();
  } finally {
    clearInterval(beat);
  }
}

server.listen(port, () => {
  const address = server.address();
  process.stdout.write(`${JSON.stringify({ listening: typeof address === 'object' && address ? address.port : port, packs: packs(), builds: builds(), workers, queue: queueLimit, waitingMost })}\n`);
});
