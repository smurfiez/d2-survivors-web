// What the own-files import's page, its import worker and the extraction's lanes say to each other (HOR-491):
//   page (src/game/ownFiles) ⇄ import worker (import-worker.ts): status, extract, progress, done
//   import worker ⇄ lanes (lane.ts): one step at a time, as tools/lanes.ts hands steps to its threads
import type { DataCheck, Stamp } from '../../tools/extract/parts.ts';
import type { StepState } from '../schedule.ts';

/** A file of the install the player picked: its path under the folder, and the File. */
export type Picked = [path: string, file: File];

/** The stamp of the stored files (tools/extract/parts.ts's, with what the website adds). */
export interface OwnStamp extends Stamp {
  /** When the extraction finished, how long it took (seconds), and how much it stored (bytes). */
  at?: string;
  seconds?: number;
  bytes?: number;
  /** What it was extracted from: classic (MPQs) or d2r (D2R's CASC storage), and the folder's name. */
  install?: { kind: string; name: string };
  /** Whether the game plays from these files: off while the player picks the hosted ones instead. */
  enabled?: boolean;
  /** How long each step of the last extraction took, in seconds. */
  steps?: { name: string; seconds: number }[];
}

export type ToImport =
  | { type: 'status' }
  /**
   * Extracts `steps` (by name; every step when absent) from `files`. `fresh` empties the stored files first (a first
   * extraction); otherwise the steps are extracted again over the rest, as the desktop app's update does.
   */
  | { type: 'extract'; files: Picked[]; folder: string; kind: string; steps?: string[]; fresh: boolean; lanes?: number }
  | { type: 'cancel' }
  /** Whether the game plays from the stored files (the setup screen's choice). */
  | { type: 'enable'; on: boolean }
  /** Removes the stored files and their stamp. */
  | { type: 'clear' }
  /** Takes `parts` out of the stamp, so they count as outdated: files a check found older than the stamp says (HOR-975). */
  | { type: 'forget'; parts: string[] };

export type FromImport =
  | { type: 'status'; stamp: OwnStamp | null; check: DataCheck; bytes: number; frontEnd: boolean; parts: string[] }
  | { type: 'progress'; steps: StepState[] }
  | { type: 'done'; seconds: number; bytes: number; steps: { name: string; seconds: number }[] }
  | { type: 'cancelled' }
  | { type: 'error'; message: string }
  | { type: 'ok' };

export type ToLane =
  /** The install's files; what's stored already (paths and sizes) and the stored manifests, read back as if written. */
  | { type: 'open'; files: Picked[]; stored: [string, number][]; manifests: [string, Uint8Array][] }
  | { type: 'run'; name: string; reads: string[] }
  | { type: 'finished'; name: string }
  | { type: 'shared'; name: string; data: unknown }
  /** A manifest another lane wrote. */
  | { type: 'manifest'; path: string; bytes: Uint8Array };

export type FromLane =
  | { type: 'ready' }
  | { type: 'write'; path: string; bytes: Uint8Array }
  | { type: 'remove'; path: string }
  | { type: 'share'; name: string; data: unknown }
  | { type: 'done'; name: string; seconds: number }
  | { type: 'error'; message: string };

/**
 * A lane's script beside the import worker at `worker` (its URL), under the worker's own query, the page's build
 * (src/game/ownFiles/importer.ts importWorkerUrl, HOR-975): so a browser never runs a lane cached from another build
 * with this build's worker, which stamps what the lanes extract as this build's.
 */
export function laneUrl(worker: string) {
  const url = new URL('./lane.js', worker);
  url.search = new URL(worker).search;
  return url;
}

/** Where the extractors write, inside a lane: the stored files' top (tools/web/storage.ts FILES), as a path. */
export const OUT = '/d2';

/**
 * An error as a worker sends it to the page: `Name: message` first, which the setup screen shows, and the stack after it
 * for the report. Chrome's stack starts with that line already; Firefox's and Safari's hold the frames alone, so they
 * showed a frame and never the error (HOR-2437).
 */
export function errorText(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  const head = `${error.name}: ${error.message}`;
  if (!error.stack) return head;
  return error.stack.startsWith(head) ? error.stack : `${head}\n${error.stack}`;
}
