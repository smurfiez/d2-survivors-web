// The rest of Node the extraction's modules import, for its browser workers (HOR-491), where none of it runs: each
// worker runs its steps in order on its own thread (tools/web/lane.ts), so lanes.ts and png-workers.ts never start
// threads (one core), and audio stays WAV (process.env.D2_AUDIO), so encode.ts never starts an encoder. The bundle
// (tools/web/build.ts) maps node:os, node:worker_threads, node:child_process and node:url here.

// node:os: one core, so lanes.ts and png-workers.ts keep to this thread.
export const availableParallelism = () => 1;
export const cpus = () => [{}];
// lanes.ts's memoryForLanes (HOR-1897): no memory to count on, so the steps run in order here as on one core.
export const freemem = () => 0;
export const totalmem = () => 0;
export const tmpdir = () => '/tmp';
export const homedir = () => '/';
export const setPriority = () => {};

// node:worker_threads: always the main thread.
export const isMainThread = true;
export const parentPort = null;
export const workerData = null;
export const receiveMessageOnPort = () => undefined;
export const MessageChannel = globalThis.MessageChannel;
export class Worker {
  constructor() {
    throw new Error('No worker threads in the browser’s extraction');
  }
}

// node:child_process: no programs to run.
const noProcess = () => {
  throw new Error('No programs run in the browser’s extraction');
};
export const spawnSync = () => ({ error: new Error('No programs run in the browser’s extraction'), status: null, stdout: '', stderr: '' });
export const execFile = noProcess;
export const execFileSync = noProcess;
export const execSync = noProcess;
export const spawn = noProcess;

// node:url
export const fileURLToPath = (url: string | URL) => (typeof url === 'string' ? url : url.pathname);
export const pathToFileURL = (path: string) => new URL(`file://${path}`);

// node:util
export const promisify = (fn: unknown) => fn;
