// The extraction's steps side by side. Each runs on a worker thread of its own, a lane, with its own archives
// (StormLib's WASM state is per thread): Monsters, the missiles and audio that wait on its catalog, and Gear at once,
// then the rest as lanes free up, the longest way to the end first (schedule.ts). Monsters shares its catalog as soon
// as it has read it, before drawing a sprite, so those two need not wait for the drawing. The steps' images go to the
// PNG workers this thread starts (png-workers.ts), their audio to the encoders this thread runs (encode.ts), and
// everything at work keeps to one budget of half the cores (budget.ts). This thread only hands out the steps, so its
// event loop is always free to start the next encode.
//
// Lanes cost memory, each its own D2R storage opened and the step's sheets (HOR-1897: players' 8 GB PCs ran out with
// four), so no more start than the memory available has room for (laneCount()). One that dies anyway, out of memory,
// or a PNG worker that does, stops them all: the steps finished stay finished (each only once its images are on disk),
// and extract-all.ts runs the rest in order, one at a time, on its own thread.
//
// A lane runs the module that started it, as the PNG workers do: this file under Node, or the desktop app's one-file
// extract-worker.cjs.
import { availableParallelism, freemem, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, MessageChannel, parentPort, Worker, workerData, type MessagePort } from 'node:worker_threads';
import { createBudget, currentBudget, hold, liftBudget, release, useBudget, waitingFor } from './budget.ts';
import { audioWritten, serveEncodes, stopEncodes, useEncoderThread } from './encode.ts';
import { STEPS, type Step, type Timing } from './extract-all.ts';
import { createContext, readManifest, takeLeftOut } from './lib.ts';
import { openInstall, type InstallKind } from './install.ts';
import { dropPngWorkers, onPngWorkerStop, ownPngsWritten, pngsWritten, shareWorkers, usePngWorkers, type SharedPool } from './png-workers.ts';
import type { Archives } from './archives.ts';
import { errorDetail, errorFromDetail, inStep, type ErrorDetail } from './read-retry.ts';
import { nextStep, type StepState } from './schedule.ts';

/** Monsters, Missiles, the audio and Gear at once. More would only wait for the budget, in more memory. */
const MAX_LANES = 4;
const MB = 1024 * 1024;
/**
 * What each lane adds to the extractor's peak, a little over what a D2R 3.x extraction in the earlier desktop runtime measured
 * (HOR-1897, 29 Oct, a Mac): 1.77 GB with two lanes, 2.37 GB with four, so 300 MB a lane, its storage opened (the
 * indices' keys, 150 MB of JS heap) and its share of the steps' sheets and sounds.
 */
export const LANE_BYTES = 400 * MB;
/** What it takes besides (1.16 GB from the same: this thread, the PNG workers and their queue), and room to spare. */
export const BASE_BYTES = 1536 * MB;
/** How long lanes get to start (and open the archives) before the steps run in order on this thread instead. */
const START_MS = 10_000;

/**
 * What a lane is told: run a step (whose inputs are `reads`), that a step has finished, or a manifest one has shared
 * (`data` undefined: written, so on disk).
 */
type ToLane = { type: 'run'; name: string; reads: string[] } | { type: 'finished'; name: string } | { type: 'shared'; name: string; data: unknown };
type FromLane =
  | { type: 'ready' }
  /** `leftOut`: the files it left out for not decoding (lib.ts decodedOrSkip, HOR-2747), if any. */
  | { type: 'done'; name: string; seconds: number; leftOut?: string[] }
  | { type: 'share'; name: string; data: unknown }
  /** The file step `name` has just asked its archives for (HOR-1897, watchReads). */
  | { type: 'at'; name: string; file: string }
  /** Its code, file and call kept (HOR-820), so the setup screen can say what to do about a read that failed. */
  | { type: 'error'; error: ErrorDetail };

/** Hears each file a step asks its archives for (watchReads), for what a native crash's report says it was on. */
export type OnRead = (step: string, file: string) => void;

/**
 * `archives`, telling `heard` of each file asked for while a step runs (`step()`, empty between steps), once per file in
 * a row (HOR-1897). The extractor's process can die in native code with no JavaScript error, an exit code its only
 * word; the desktop app keeps each step's last file as the worker posts it, so its report says where.
 */
export function watchReads(archives: Archives, step: () => string, heard: OnRead): Archives {
  let last = '';
  return {
    read(path) {
      const name = step();
      if (name && path !== last) {
        last = path;
        heard(name, path);
      }
      return archives.read(path);
    },
    has: (path) => archives.has(path),
    close: () => archives.close(),
    ...(archives.raw && { raw: (name: string) => archives.raw!(name) }),
  };
}

interface Lane {
  worker: Worker;
  /** Where its encodes come in. */
  encodes: MessagePort;
}

/**
 * How many lanes run `steps` steps: half the cores (the budget), at most MAX_LANES and one a step, and no more than
 * `available` bytes of memory have room for beside the rest (HOR-1897). Below two, the steps run in order.
 */
export function laneCount(steps: number, cores: number, available: number): number {
  const byMemory = Math.floor((available - BASE_BYTES) / LANE_BYTES);
  return Math.max(0, Math.min(MAX_LANES, steps, Math.floor(cores / 2), byMemory));
}

/**
 * The memory the extraction may count on: what Windows and Linux say is available (free, or theirs to free). macOS
 * says only what's free, which its compressed memory keeps low: half the machine's there.
 */
export function memoryForLanes() {
  return process.platform === 'darwin' ? totalmem() / 2 : freemem();
}

/** What a run in lanes finished, and what it left when a thread stopped (out of memory) for the steps in order. */
export interface LanesRun {
  /** How long each step finished took, in STEPS order. */
  timings: Timing[];
  /** The steps not finished when a lane or a PNG worker stopped, to run in order on this thread; empty when none did. */
  left: Step[];
}

/**
 * Runs `steps` in lanes: how long each took, and any left when a thread stopped (LanesRun); or null (nothing run) when
 * there aren't the cores or the memory for two lanes, workers are off (D2_WORKERS=0) or lanes can't start. `onRead`
 * hears each file a step asks for (watchReads).
 */
export async function runInLanes(
  installDir: string,
  kind: InstallKind,
  out: string,
  steps: Step[],
  report: (steps: StepState[]) => void,
  onRead?: OnRead,
): Promise<LanesRun | null> {
  // Threads and encoders at work at once: half the cores. D2_LANES caps the lanes (measuring them).
  const size = Math.floor(availableParallelism() / 2);
  const count = Math.min(laneCount(steps.length, availableParallelism(), memoryForLanes()), Number(process.env.D2_LANES) || MAX_LANES);
  if (count < 2 || process.env.D2_WORKERS === '0') return null;
  useBudget(createBudget(size));
  const lanes = await startLanes(count, installDir, kind, out);
  if (!lanes) {
    useBudget(null);
    return null;
  }
  try {
    const run = await schedule(lanes, steps, report, onRead);
    // Every finished step's images are on disk (ownPngsWritten()); a step a stopped thread left may have some on the
    // way, and the steps in order write their own (dropPngWorkers()).
    if (run.left.length) dropPngWorkers();
    else pngsWritten();
    return run;
  } catch (error) {
    stopEncodes();
    throw error;
  } finally {
    await Promise.all(lanes.map(({ worker }) => worker.terminate()));
    for (const { encodes } of lanes) encodes.close();
    // A thread that died may have held a token, or been counted waiting: the encodes this thread still runs mustn't wait.
    liftBudget();
    useBudget(null);
  }
}

/** Starts `count` lanes and waits till each has its archives open; null when they don't all start. */
async function startLanes(count: number, installDir: string, kind: InstallKind, out: string) {
  // Under Node this file; bundled, the bundle (whose __filename is its own path, where ES modules have none).
  const file = typeof __filename === 'string' ? __filename : fileURLToPath(import.meta.url);
  const lanes: Lane[] = [];
  try {
    for (let i = 0; i < count; i++) {
      const png = shareWorkers();
      const { port1, port2 } = new MessageChannel();
      serveEncodes(port1);
      const worker = new Worker(file, {
        workerData: { extractLane: { installDir, kind, out, budget: currentBudget(), png, encoder: port2 } },
        transferList: [...(png?.ports ?? []), port2],
      });
      lanes.push({ worker, encodes: port1 });
    }
    await Promise.all(
      lanes.map(
        ({ worker }) =>
          new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('timed out')), START_MS);
            const settle = (error?: Error) => {
              clearTimeout(timer);
              worker.off('message', onMessage).off('error', settle).off('exit', onExit);
              if (error) reject(error);
              else resolve();
            };
            const onMessage = (message: FromLane) => settle(message.type === 'error' ? errorFromDetail(message.error) : undefined);
            const onExit = (code: number) => settle(new Error(`exit code ${code}`));
            worker.on('message', onMessage).on('error', settle).on('exit', onExit);
          }),
      ),
    );
    return lanes;
  } catch (error) {
    console.warn(`Running the steps in order: their threads did not start (${(error as Error).message})`);
    await Promise.all(lanes.map(({ worker }) => worker.terminate()));
    for (const { encodes } of lanes) encodes.close();
    return null;
  }
}

/**
 * Hands the steps out to the lanes as they free up, till every one has finished, or till a lane or a PNG worker stops
 * on its own (out of memory): what's finished then, and what's left (LanesRun). A step that fails rejects.
 */
function schedule(lanes: Lane[], steps: Step[], report: (steps: StepState[]) => void, onRead?: OnRead) {
  return new Promise<LanesRun>((resolve, reject) => {
    const started = new Set<string>();
    const finished = new Set<string>();
    const busy = new Map<Lane, string>();
    const seconds = new Map<string, number>();
    const leftOut = new Map<string, string[]>();
    const send = (lane: Lane, message: ToLane) => lane.worker.postMessage(message);
    const timings = () =>
      steps.filter(({ name }) => finished.has(name)).map(({ name }) => ({ name, seconds: seconds.get(name)!, ...(leftOut.has(name) && { leftOut: leftOut.get(name) }) }));
    let settled = false;
    /** A thread stopped on its own: the steps finished stay, the rest go on in order (HOR-1897). */
    const stopped = (what: string, error: Error) => {
      if (settled) return;
      settled = true;
      unlisten();
      const left = steps.filter(({ name }) => !finished.has(name));
      console.warn(`${what} stopped (${error.message}): ${left.map(({ name }) => name).join(', ')} go on one at a time`);
      resolve({ timings: timings(), left });
    };
    const unlisten = onPngWorkerStop((error) => stopped('A PNG worker', error));
    const assign = () => {
      for (const lane of lanes) {
        if (busy.has(lane)) continue;
        const step = nextStep(steps, started, finished, lanes.length - busy.size);
        if (!step) break;
        started.add(step.name);
        busy.set(lane, step.name);
        // Its inputs among these steps: the others it reads are on disk already, or not wanted.
        send(lane, { type: 'run', name: step.name, reads: (step.reads ?? []).filter((name) => steps.some((s) => s.name === name)) });
      }
      report(
        steps.map(({ name, weight }) =>
          finished.has(name)
            ? { name, weight, state: 'done', seconds: seconds.get(name)!, ...(leftOut.has(name) && { leftOut: leftOut.get(name) }) }
            : { name, weight, state: started.has(name) ? 'running' : 'waiting' },
        ),
      );
      if (finished.size === steps.length && !settled) {
        settled = true;
        unlisten();
        resolve({ timings: timings(), left: [] });
      }
    };
    for (const lane of lanes) {
      lane.worker.on('message', (message: FromLane) => {
        if (settled) return;
        if (message.type === 'error') {
          settled = true;
          unlisten();
          reject(errorFromDetail(message.error));
        }
        if (message.type === 'at') onRead?.(message.name, message.file);
        if (message.type === 'share') for (const other of lanes) send(other, { type: 'shared', name: message.name, data: message.data });
        if (message.type !== 'done') return;
        finished.add(message.name);
        seconds.set(message.name, message.seconds);
        if (message.leftOut?.length) leftOut.set(message.name, message.leftOut);
        busy.delete(lane);
        for (const other of lanes) send(other, { type: 'finished', name: message.name });
        assign();
      });
      // A lane that dies (out of memory: ERR_WORKER_OUT_OF_MEMORY) says nothing of its own.
      const step = () => busy.get(lane) ?? 'none';
      lane.worker.on('error', (error) => stopped(`A step's thread (${step()})`, error instanceof Error ? error : new Error(String(error))));
      lane.worker.on('exit', (code) => stopped(`A step's thread (${step()})`, new Error(`exit code ${code}`)));
    }
    assign();
  });
}

/**
 * A lane: opens the archives, then runs each step it's given. A step that starts early gets the manifests it reads as
 * their steps share them, or once those have finished.
 */
async function lane({
  installDir,
  kind,
  out,
  budget,
  png,
  encoder,
}: {
  installDir: string;
  kind: InstallKind;
  out: string;
  budget: Int32Array | null; png: SharedPool | null; encoder: MessagePort }) {
  const port = parentPort!;
  const post = (message: FromLane) => port.postMessage(message);
  try {
    useBudget(budget);
    usePngWorkers(png);
    useEncoderThread(encoder);
    /**
     * The steps finished so far; the manifests shared, with what of them was (undefined once written: it's on disk);
     * the inputs of the step running, and who waits for more.
     */
    const finished = new Set<string>();
    const shared = new Map<string, unknown>();
    let reads: string[] = [];
    const waiters: (() => void)[] = [];
    // Each file the step running asks for goes to the host as it does (HOR-1897).
    let running = '';
    const archives = watchReads(await openInstall(installDir, kind), () => running, (name, file) => post({ type: 'at', name, file }));
    const ctx = createContext(archives, out, {
      async input<T>(name: string) {
        while (!shared.has(name) && !reads.every((step) => finished.has(step))) await waitingFor(new Promise<void>((resolve) => waiters.push(resolve)));
        return (shared.get(name) as T | undefined) ?? readManifest<T>(out, name);
      },
      share: (name, data) => post({ type: 'share', name, data }),
      wrote: (name) => post({ type: 'share', name, data: undefined }),
    });
    port.on('message', async (message: ToLane) => {
      if (message.type !== 'run') {
        if (message.type === 'finished') finished.add(message.name);
        else shared.set(message.name, message.data);
        for (const wake of waiters.splice(0)) wake();
        return;
      }
      const step = STEPS.find((s) => s.name === message.name)!;
      reads = message.reads;
      running = step.name;
      const at = performance.now();
      hold();
      takeLeftOut();
      try {
        await step.run(ctx);
        await audioWritten();
        // Its images on disk too, so a step finished is finished whatever stops after it (HOR-1897).
        ownPngsWritten();
        const leftOut = takeLeftOut();
        post({ type: 'done', name: step.name, seconds: Math.round((performance.now() - at) / 100) / 10, ...(leftOut.length > 0 && { leftOut }) });
      } catch (error) {
        // Which step it was goes with it, for the setup screen to say in words (HOR-1569).
        post({ type: 'error', error: errorDetail(inStep(error, step.name)) });
      } finally {
        running = '';
        release();
      }
    });
    post({ type: 'ready' });
  } catch (error) {
    post({ type: 'error', error: errorDetail(error) });
  }
}

if (!isMainThread && workerData?.extractLane) void lane(workerData.extractLane);
