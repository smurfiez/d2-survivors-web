// PNG writing on worker threads. The extractors decode and lay out their sheets and hand each finished image here; a
// few workers encode (png.ts) and write them meanwhile, which takes most of the time otherwise. Gear's layer sheets
// come here too, to be deflated and written the same way. The extractors stay synchronous: handing over blocks while
// the workers already have 128 MB of pixels waiting, and pngsWritten() blocks until all are on disk. Where no worker
// starts, each image is written there and then instead.
//
// The thread that starts the workers shares them with the steps it runs on threads of their own (lanes.ts):
// shareWorkers() gives each a port into every worker and the same counts of what waits, so together they never run
// further ahead of the workers than one thread would. While a budget is kept (budget.ts), a worker takes a token for
// each image, and a step gives its own back while it waits to hand one over.
//
// A step running beside others counts its own images too (ownPngsWritten()), so it's done only once they're on disk:
// a lane that dies, or a process that does, then never leaves a finished step's images unwritten (HOR-1897). A worker
// that stops on its own (out of memory) is told to whoever listens (onPngWorkerStop()), which drops them all
// (dropPngWorkers()) and goes on writing on its own thread.
//
// A worker runs the module that started it: this file under Node, or the desktop app's one-file extract-worker.cjs,
// whose own code only runs on its main thread (desktop/extract-worker.ts).
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, MessageChannel, parentPort, receiveMessageOnPort, Worker, workerData, type MessagePort } from 'node:worker_threads';
import { deflateSync } from 'node:zlib';
import { currentBudget, give, PNG, take, useBudget, waiting } from './budget.ts';
import { encodeIndexed, encodePng } from './png.ts';

/** An image to write at `path`: RGBA, or palette indices with their palette (encodeIndexed()); or bytes to deflate. */
type Job = { path: string } & (
  | { width: number; height: number; rgba: Uint8Array }
  | { width: number; height: number; indices: Uint8Array; palette: number[][] }
  | { deflate: Uint8Array; level: number }
);

interface Pool {
  /** Where images go: the workers, or on a step's own thread, its ports into them. */
  targets: (Worker | MessagePort)[];
  /** The workers, on the thread that started them. */
  workers: Worker[];
  /** Images handed over and not yet written: [0] how many in all, [1] their kilobytes, then [2 + i] worker i's count. */
  pending: Int32Array;
  /** Where each worker reports an image it failed to write (on the thread that started them). */
  failures: MessagePort[];
  /** This thread's own images handed over and not yet written (ownPngsWritten()). */
  own: Int32Array;
}

/** What another thread needs to hand its images to the workers (shareWorkers(), usePngWorkers()). */
export interface SharedPool {
  ports: MessagePort[];
  pending: Int32Array;
}

/**
 * Pixels the workers may have waiting, so the extractors never run far ahead of them (sheets reach 64 MB of RGBA):
 * a few big sheets, or thousands of Gear's small ones, which would otherwise hold the steps up one by one.
 */
const QUEUED_KB = 128 * 1024;
/** How long workers get to start before the images are written on the main thread instead. */
const START_MS = 10_000;

let pool: Pool | null | undefined;
/** Who hears of a worker that stopped on its own (onPngWorkerStop()). */
const stopListeners = new Set<(error: Error) => void>();

/** Writes an RGBA image as a PNG at `path`, on a worker when there are some. */
export function writePngFile(path: string, width: number, height: number, rgba: Uint8Array) {
  handOver({ path, width, height, rgba });
}

/** Writes a palette image as a PNG at `path` (encodeIndexed()), on a worker when there are some. */
export function writeIndexedPngFile(path: string, width: number, height: number, indices: Uint8Array, palette: number[][]) {
  handOver({ path, width, height, indices, palette });
}

/** Writes `bytes` deflated at zlib's `level` to `path`, on a worker when there are some. */
export function writeDeflatedFile(path: string, bytes: Uint8Array, level: number) {
  handOver({ path, deflate: bytes, level });
}

/** Blocks until every image handed over is on disk; throws the first that failed. */
export function pngsWritten() {
  if (!pool) return;
  const { pending, failures } = pool;
  waiting(() => {
    for (let left = Atomics.load(pending, 0); left > 0; left = Atomics.load(pending, 0)) Atomics.wait(pending, 0, left);
  });
  for (const port of failures) {
    const failure = receiveMessageOnPort(port);
    if (failure) throw new Error(failure.message as string);
  }
}

/**
 * Blocks until every image this thread has handed over is on disk (not other threads'): a step running beside others
 * is done only once its own are (HOR-1897).
 */
export function ownPngsWritten() {
  if (!pool) return;
  const { own } = pool;
  waiting(() => {
    for (let left = Atomics.load(own, 0); left > 0; left = Atomics.load(own, 0)) Atomics.wait(own, 0, left);
  });
}

/**
 * Ends the workers without waiting for their images, and writes this thread's on it from then on, till
 * stopPngWorkers(): a worker has stopped, or the steps go on in order with the least memory (HOR-1897).
 */
export function dropPngWorkers() {
  for (const worker of pool?.workers ?? []) void worker.terminate();
  pool = null;
}

/** Hears of a worker that stops on its own (out of memory); returns how to stop listening. */
export function onPngWorkerStop(listener: (error: Error) => void) {
  stopListeners.add(listener);
  return () => void stopListeners.delete(listener);
}

/**
 * Runs `work` (the steps), then waits for its images and ends the workers (`stop`, stopPngWorkers). An image that failed
 * is the error only when the work itself didn't throw: else the work's own error, the first, is the one said, and the
 * image's is only warned of (HOR-8371: a Windows setup said only "ENOENT ... mkdir 'd2-extracting\\tiles'", an image
 * of the step that had stopped it, flushed in a finally that took that step's error's place).
 */
export async function stopPngWorkersAfter<T>(work: () => Promise<T>, stop: () => Promise<void> = stopPngWorkers): Promise<T> {
  let result: T;
  try {
    result = await work();
  } catch (error) {
    try {
      await stop();
    } catch (imageError) {
      console.warn(`An image also failed after the extraction stopped: ${(imageError as Error).message}`);
    }
    throw error;
  }
  await stop();
  return result;
}

/** Waits for the images, then ends the workers (the next image starts new ones). */
export async function stopPngWorkers() {
  try {
    pngsWritten();
  } finally {
    const workers = pool?.workers ?? [];
    pool = undefined;
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
}

/** Ports into the workers (started if need be) for another thread to hand its images to them with; null without workers. */
export function shareWorkers(): SharedPool | null {
  const workers = start();
  if (!workers) return null;
  const ports = workers.workers.map((worker) => {
    const { port1, port2 } = new MessageChannel();
    worker.postMessage({ port: port2 }, [port2]);
    return port1;
  });
  return { ports, pending: workers.pending };
}

/** Hands this thread's images to workers another thread shares (shareWorkers()), or writes them here with null. */
export function usePngWorkers(shared: SharedPool | null) {
  pool = shared && { targets: shared.ports, workers: [], pending: shared.pending, failures: [], own: ownCount() };
}

const ownCount = () => new Int32Array(new SharedArrayBuffer(4));

function handOver(job: Job) {
  const workers = start();
  if (!workers) {
    write(job);
    return;
  }
  const { pending, targets } = workers;
  const pixels = 'deflate' in job ? job.deflate : 'rgba' in job ? job.rgba : job.indices;
  const kb = Math.ceil(pixels.length / 1024);
  const full = () => Atomics.load(pending, 0) > 0 && Atomics.load(pending, 1) + kb > QUEUED_KB;
  if (full()) {
    waiting(() => {
      for (let queued = Atomics.load(pending, 0); full(); queued = Atomics.load(pending, 0)) Atomics.wait(pending, 0, queued);
    });
  }
  // The least busy worker. Its own copy of the pixels moves over to it: the caller may draw into them again.
  let slot = 2;
  for (let i = 3; i < pending.length; i++) if (Atomics.load(pending, i) < Atomics.load(pending, slot)) slot = i;
  Atomics.add(pending, slot, 1);
  Atomics.add(pending, 1, kb);
  Atomics.add(pending, 0, 1);
  Atomics.add(workers.own, 0, 1);
  const copy = pixels.slice();
  const message = 'deflate' in job ? { ...job, deflate: copy } : 'rgba' in job ? { ...job, rgba: copy } : { ...job, indices: copy };
  targets[slot - 2].postMessage({ ...message, kb, own: workers.own }, [copy.buffer]);
}

/** The workers, started on first use: half the cores, less the main thread's. Null when they can't start. */
function start() {
  if (pool !== undefined) return pool;
  const count = Math.floor(availableParallelism() / 2) - 1;
  if (count < 1 || process.env.D2_WORKERS === '0') return (pool = null);
  // Under Node this file; bundled, the bundle (whose __filename is its own path, where ES modules have none).
  const file = typeof __filename === 'string' ? __filename : fileURLToPath(import.meta.url);
  const pending = new Int32Array(new SharedArrayBuffer(4 * (count + 2)));
  const ready = new Int32Array(new SharedArrayBuffer(4));
  const workers: Worker[] = [];
  const failures: MessagePort[] = [];
  try {
    for (let i = 0; i < count; i++) {
      const { port1, port2 } = new MessageChannel();
      const worker = new Worker(file, {
        workerData: { pngWorker: { pending, slot: i + 2, ready, failures: port2, budget: currentBudget() } },
        transferList: [port2],
      });
      worker.unref();
      // One that stops on its own (out of memory) takes its images with it: whoever listens drops the workers. With
      // nobody listening, it ends the extraction, as it always did.
      const stopped = (error: Error) => {
        if (pool?.workers !== workers) return;
        if (!stopListeners.size) throw error;
        for (const listener of stopListeners) listener(error);
      };
      worker.on('error', stopped).on('exit', (code) => stopped(new Error(`exit code ${code}`)));
      workers.push(worker);
      failures.push(port1);
    }
    const deadline = performance.now() + START_MS;
    for (let started = Atomics.load(ready, 0); started < count && performance.now() < deadline; started = Atomics.load(ready, 0)) {
      Atomics.wait(ready, 0, started, deadline - performance.now());
    }
    if (Atomics.load(ready, 0) < count) throw new Error('PNG workers did not start');
  } catch (error) {
    console.warn(`Writing PNGs on the main thread: ${(error as Error).message}`);
    for (const worker of workers) void worker.terminate();
    return (pool = null);
  }
  return (pool = { targets: workers, workers, pending, failures, own: ownCount() });
}

function write(job: Job) {
  mkdirSync(dirname(job.path), { recursive: true });
  let file: Uint8Array;
  if ('deflate' in job) file = deflateSync(job.deflate, { level: job.level });
  else if ('rgba' in job) file = encodePng(job.width, job.height, job.rgba);
  else file = encodeIndexed(job.width, job.height, job.indices, job.palette);
  writeFileSync(job.path, file);
}

// A worker: writes each image it's handed (by the thread that started it, or through a port another thread was given),
// reports any it couldn't, and counts it done either way.
if (!isMainThread && workerData?.pngWorker) {
  const { pending, slot, ready, failures, budget } = workerData.pngWorker as {
    pending: Int32Array;
    slot: number;
    ready: Int32Array;
    failures: MessagePort;
    budget: Int32Array | null;
  };
  useBudget(budget);
  const onJob = (job: Job & { kb: number; own: Int32Array }) => {
    take(PNG);
    try {
      write(job);
    } catch (error) {
      failures.postMessage(`${job.path}: ${(error as Error).stack ?? error}`);
    } finally {
      give();
      Atomics.sub(pending, slot, 1);
      Atomics.sub(pending, 1, job.kb);
      Atomics.sub(pending, 0, 1);
      Atomics.notify(pending, 0);
      Atomics.sub(job.own, 0, 1);
      Atomics.notify(job.own, 0);
    }
  };
  parentPort!.on('message', (message: (Job & { kb: number; own: Int32Array }) | { port: MessagePort }) => {
    if ('port' in message) message.port.on('message', onJob);
    else onJob(message);
  });
  Atomics.add(ready, 0, 1);
  Atomics.notify(ready, 0);
}
