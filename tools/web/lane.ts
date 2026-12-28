// A lane of the browser's extraction (HOR-491): a Web Worker that opens the picked install and runs the steps the
// import worker hands it, one at a time, as tools/lanes.ts's threads do under Node. The extractors are tools/extract-
// *.ts as they are, over Node's APIs as tools/web/node/ gives them: what they write goes to the import worker (which
// stores it), and the PNGs are encoded here, on this thread, as they're written (png-workers.ts finds one core).
//
// A step that starts early (Missiles, the audio) gets the manifests it reads as their steps share them, or once those
// have finished, exactly as in lanes.ts.
import './node/globals.ts';
import { blobFileSource } from '../casc/source.ts';
import { audioWritten } from '../encode.ts';
import { STEPS } from '../extract-all.ts';
import { createContext, readManifest } from '../lib.ts';
import { openInstall } from '../open-install.ts';
import { pngsWritten } from '../png-workers.ts';
import { addManifest, useFs } from './node/fs.ts';
import { errorText, OUT, type FromLane, type ToLane } from './protocol.ts';

const scope = self as unknown as { postMessage(message: FromLane, transfer?: Transferable[]): void; onmessage: ((event: MessageEvent<ToLane>) => void) | null };
const post = (message: FromLane, transfer: Transferable[] = []) => scope.postMessage(message, transfer);
const failed = (error: unknown) => post({ type: 'error', message: errorText(error) });

const finished = new Set<string>();
const shared = new Map<string, unknown>();
let reads: string[] = [];
const waiters: (() => void)[] = [];
let ctx: ReturnType<typeof createContext> | null = null;
/** The steps given, run one after another. */
let queue: Promise<void> = Promise.resolve();

scope.onmessage = ({ data: message }) => {
  if (message.type === 'open') void open(message);
  else if (message.type === 'run') queue = queue.then(() => run(message.name, message.reads));
  else if (message.type === 'manifest') addManifest(message.path, message.bytes);
  else {
    if (message.type === 'finished') finished.add(message.name);
    else shared.set(message.name, message.data);
    for (const wake of waiters.splice(0)) wake();
  }
};

async function open({ files, stored, manifests }: Extract<ToLane, { type: 'open' }>) {
  try {
    useFs(
      {
        // The bytes are this worker's own copy (fs.ts), so they move over.
        write: (path, bytes) => post({ type: 'write', path, bytes }, [bytes.buffer as ArrayBuffer]),
        remove: (path) => post({ type: 'remove', path }),
      },
      stored,
      manifests,
    );
    const archives = await openInstall(blobFileSource(files));
    ctx = createContext(archives, OUT, {
      async input<T>(name: string) {
        while (!shared.has(name) && !reads.every((step) => finished.has(step))) await new Promise<void>((resolve) => waiters.push(resolve));
        return (shared.get(name) as T | undefined) ?? readManifest<T>(OUT, name);
      },
      share: (name, data) => post({ type: 'share', name, data }),
      wrote: (name) => post({ type: 'share', name, data: undefined }),
    });
    post({ type: 'ready' });
  } catch (error) {
    failed(error);
  }
}

async function run(name: string, inputs: string[]) {
  const step = STEPS.find((s) => s.name === name);
  if (!step || !ctx) return failed(new Error(`Can't run ${name}`));
  reads = inputs;
  const at = performance.now();
  try {
    await step.run(ctx);
    pngsWritten();
    await audioWritten();
    post({ type: 'done', name, seconds: Math.round((performance.now() - at) / 100) / 10 });
  } catch (error) {
    failed(error);
  }
}
