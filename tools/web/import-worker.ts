// The website's own-files import (HOR-491), off the page: a Web Worker that extracts the player's picked Diablo II
// folder into the Origin Private File System, where the service worker (sw.ts) serves it to the game as d2/.
//
// It runs the extraction's steps (tools/extract-all.ts STEPS) side by side in lanes (lane.ts, Web Workers of their
// own), handing them out as tools/lanes.ts does under Node: the longest way to the end first (schedule.ts), the
// manifests a step reads passed on as soon as they're shared. It stores everything they write (storage.ts), and
// stamps the stored files with each part's fingerprint as tools/extract/parts.ts does for the desktop app's data folder,
// so a later build re-extracts only the parts it extracts differently.
import { checkData, fingerprintsOf, forgetParts, frontEndCurrent, HOLLOW_BELOW, stampAfter, wholeManifest, type PartsFile } from '../../tools/extract/parts.ts';
import { nextStep, type Plan, type StepState } from '../schedule.ts';
import { FILES, previewRoot, STAMP, Storage, type DirectoryHandle } from './storage.ts';
import { errorText, laneUrl, type FromImport, type FromLane, type OwnStamp, type Picked, type ToImport, type ToLane } from './protocol.ts';

// The build's parts and steps (tools/web/build.ts): what each part's fingerprint is, and how the steps schedule.
declare const __D2_PARTS__: PartsFile;
/** A preview's build (VITE_PREVIEW, tools/web/build.ts): its storage is its own folder (storage.ts previewRoot, HOR-7642). */
declare const __D2_PREVIEW__: boolean;
declare const __D2_STEPS__: Plan[];

/** At most this many lanes: Monsters, Gear, and the missiles and audio, as under Node (lanes.ts MAX_LANES). */
const MAX_LANES = 4;

const scope = self as unknown as { postMessage(message: FromImport): void; onmessage: ((event: MessageEvent<ToImport>) => void) | null };
const post = (message: FromImport) => scope.postMessage(message);

let storage: Storage | null = null;
/** The origin's private file system, its top. */
const opfsTop = async () => (await navigator.storage.getDirectory()) as unknown as DirectoryHandle;
const store = async () => (storage ??= new Storage(__D2_PREVIEW__ ? await previewRoot(await opfsTop()) : await opfsTop()));
/** Stops the extraction under way. */
let cancel: (() => void) | null = null;

scope.onmessage = ({ data: message }) => {
  void handle(message).catch((error) => post({ type: 'error', message: errorText(error) }));
};

async function handle(message: ToImport) {
  const storage = await store();
  if (message.type === 'status') post(await status(storage));
  else if (message.type === 'extract') await extract(storage, message);
  else if (message.type === 'cancel') cancel?.();
  else if (message.type === 'enable') {
    const stamp = await storage.readJson<OwnStamp>(STAMP);
    if (stamp) await storage.writeJson(STAMP, { ...stamp, enabled: message.on });
    await storage.flush();
    post({ type: 'ok' });
  } else if (message.type === 'forget') {
    const stamp = await storage.readJson<OwnStamp>(STAMP);
    if (stamp) await storage.writeJson(STAMP, forgetParts(stamp, message.parts));
    await storage.flush();
    post({ type: 'ok' });
  } else if (message.type === 'clear') {
    await storage.remove(STAMP);
    await storage.remove(FILES);
    await storage.flush();
    post({ type: 'ok' });
  }
}

/** What's stored: the stamp, and whether it holds all this build needs (tools/extract/parts.ts checkData()). */
async function status(storage: Storage): Promise<FromImport> {
  const stamp = await storage.readJson<OwnStamp>(STAMP);
  const folder = await storage.folder(FILES);
  const top = new Set<string>();
  if (folder) {
    for await (const entry of folder.values()) {
      // A manifest written from tables the install lacked counts as missing, so it's extracted again (HOR-845).
      if (entry.kind !== 'directory' && entry.name in HOLLOW_BELOW && !wholeManifest(entry.name, (await entry.getFile()).size)) continue;
      top.add(entry.name);
    }
  }
  const check = checkData(stamp, !!folder, __D2_PARTS__.parts, (file) => top.has(file));
  return { type: 'status', stamp, check, bytes: stamp?.bytes ?? 0, frontEnd: frontEndCurrent(stamp, __D2_PARTS__.parts, __D2_PARTS__.frontEnd), parts: Object.keys(__D2_PARTS__.parts) };
}

async function extract(storage: Storage, { files, folder, kind, steps: names, fresh, lanes: most }: Extract<ToImport, { type: 'extract' }>) {
  if (cancel) throw new Error('An extraction is under way already');
  const started = performance.now();
  const steps = names ? __D2_STEPS__.filter((step) => names.includes(step.name)) : __D2_STEPS__;
  let previous: OwnStamp | null = null;
  if (fresh) {
    await storage.remove(STAMP);
    await storage.remove(FILES);
  } else {
    // Without those parts, so an extraction that stops halfway leaves them outdated, whatever's written by then.
    previous = await storage.readJson<OwnStamp>(STAMP);
    await storage.writeJson(STAMP, forgetParts(previous, steps.map((step) => step.name)));
  }
  await storage.flush();
  // What's stored already, for the steps that read it back: sizes and listings, and the manifests whole.
  const stored = fresh ? [] : await storage.list(FILES);
  const manifests: [string, Uint8Array][] = [];
  for (const [path] of stored) if (/^d2\/[^/]+\.json$/.test(path)) manifests.push([`/${path}`, (await storage.read(path))!]);

  const lanes: Worker[] = [];
  let timings: { name: string; seconds: number }[];
  try {
    // Half the cores, at most MAX_LANES, or as many as asked (setup's ?lanes=, for a busy test machine).
    const count = Math.max(1, Math.min(most ?? MAX_LANES, MAX_LANES, Math.floor((navigator.hardwareConcurrency || 2) / 2), steps.length));
    for (let i = 0; i < count; i++) lanes.push(new Worker(laneUrl(self.location.href)));
    timings = await new Promise((resolve, reject) => {
      cancel = () => reject(Object.assign(new Error('cancelled'), { cancelled: true }));
      void schedule(
        storage,
        lanes,
        steps,
        { files, stored: stored.map(([path, size]) => [`/${path}`, size]), manifests },
        (states) => post({ type: 'progress', steps: states }),
      ).then(resolve, reject);
    });
    await storage.flush();
  } catch (error) {
    for (const lane of lanes) lane.terminate();
    await storage.flush().catch(() => {});
    if ((error as { cancelled?: boolean }).cancelled) {
      post({ type: 'cancelled' });
      return;
    }
    throw error;
  } finally {
    cancel = null;
    for (const lane of lanes) lane.terminate();
  }
  const bytes = (await storage.list(FILES)).reduce((sum, [, size]) => sum + size, 0);
  const seconds = Math.round((performance.now() - started) / 100) / 10;
  const stamp: OwnStamp = stampAfter(
    previous,
    fingerprintsOf(__D2_PARTS__.parts),
    steps.map((step) => step.name),
    { at: new Date().toISOString(), seconds, bytes, install: { kind, name: folder }, audio: 'wav', enabled: true, steps: timings },
  );
  await storage.writeJson(STAMP, stamp);
  await storage.flush();
  post({ type: 'done', seconds, bytes, steps: timings });
}

/**
 * Opens the install in every lane, then hands the steps out as lanes free up, till every one has finished; how long
 * each took. What the lanes write is stored in the order written; a manifest one writes, and what one shares, goes to
 * the others.
 */
async function schedule(storage: Storage, lanes: Worker[], steps: Plan[], open: Omit<Extract<ToLane, { type: 'open' }>, 'type'>, report: (steps: StepState[]) => void) {
  const send = (lane: Worker, message: ToLane) => lane.postMessage(message);
  const others = (lane: Worker) => lanes.filter((other) => other !== lane);
  let ready = 0;
  return new Promise<{ name: string; seconds: number }[]>((resolve, reject) => {
    const started = new Set<string>();
    const finished = new Set<string>();
    const busy = new Map<Worker, string>();
    const seconds = new Map<string, number>();
    const assign = () => {
      for (const lane of lanes) {
        if (busy.has(lane)) continue;
        const step = nextStep(steps, started, finished, lanes.length - busy.size);
        if (!step) break;
        started.add(step.name);
        busy.set(lane, step.name);
        send(lane, { type: 'run', name: step.name, reads: (step.reads ?? []).filter((name) => steps.some((s) => s.name === name)) });
      }
      report(steps.map(({ name, weight }) => ({ name, weight, state: finished.has(name) ? 'done' : started.has(name) ? 'running' : 'waiting' })));
      if (finished.size === steps.length) resolve(steps.map(({ name }) => ({ name, seconds: seconds.get(name)! })));
    };
    for (const lane of lanes) {
      lane.onmessage = ({ data: message }: MessageEvent<FromLane>) => {
        switch (message.type) {
          case 'write':
            // A manifest at the top, which the others may read back (lib.ts readManifest).
            if (/^\/d2\/[^/]+\.json$/.test(message.path)) for (const other of others(lane)) send(other, { type: 'manifest', path: message.path, bytes: message.bytes });
            void storage.write(message.path.slice(1), message.bytes);
            break;
          case 'remove':
            void storage.remove(message.path.slice(1));
            break;
          case 'share':
            // To every lane, this one too: a step it runs next may read it.
            for (const each of lanes) send(each, { type: 'shared', name: message.name, data: message.data });
            break;
          case 'ready':
            if (++ready === lanes.length) assign();
            break;
          case 'done':
            finished.add(message.name);
            seconds.set(message.name, message.seconds);
            busy.delete(lane);
            for (const each of lanes) send(each, { type: 'finished', name: message.name });
            assign();
            break;
          case 'error':
            reject(new Error(message.message));
        }
      };
      lane.onerror = (event) => reject(new Error(`A lane stopped: ${event.message || 'out of memory?'}`));
      send(lane, { type: 'open', ...open });
    }
    report(steps.map(({ name, weight }) => ({ name, weight, state: 'waiting' })));
  });
}

export type { Picked };
