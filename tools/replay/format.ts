/**
 * A replay bundle's bytes (HOR-7090, bundle.ts): a sim pack or a build's simulation, as one gzipped JSON of files. The
 * replay service's image holds this file and service.ts alone of the repo, so it reads nothing of the game.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

/** The files the replay box's image is built from (tools/replay/Dockerfile copies all three into it). */
export const SERVICE_FILES = ['Dockerfile', 'service.ts', 'format.ts'] as const;

/**
 * The replay service's source (HOR-7845): a hash of the files its image is built from, read in `dir` (the image's
 * /app/tools/replay, or a checkout's tools/replay). /health says the running service's; the beta update compares it
 * with the commit it ships (bundle.ts box) and rebuilds the box where they differ. On 13 Nov the update handed the box
 * its files and left it on 12 Nov's service, from before the background's spare room.
 */
export function serviceSource(dir: string): string {
  const hash = createHash('sha256');
  for (const name of SERVICE_FILES) {
    const file = join(dir, name);
    const bytes = existsSync(file) ? readFileSync(file) : null;
    hash.update(`${name}\0${bytes ? bytes.length : 'missing'}\0`);
    if (bytes) hash.update(bytes);
  }
  return hash.digest('hex').slice(0, 16);
}

export const FORMAT = 'd2s-replay-bundle/1';

export interface Bundle {
  format: typeof FORMAT;
  kind: 'pack' | 'build';
  /** The game data's hash (a pack) or the build id (a build). */
  id: string;
  /** Path to base64 bytes. */
  files: Record<string, string>;
  /** A pack's pictures: path to [width, height] (their PNG headers'), written back as headers alone. */
  sizes?: Record<string, [number, number]>;
}

/** A bundle's bytes: gzipped JSON. */
export const encodeBundle = (bundle: Bundle) => gzipSync(JSON.stringify(bundle), { level: 9 });

/** A bundle from its bytes, checked. */
export function decodeBundle(bytes: Uint8Array): Bundle {
  const bundle = JSON.parse(gunzipSync(bytes).toString('utf8')) as Bundle;
  if (bundle.format !== FORMAT || (bundle.kind !== 'pack' && bundle.kind !== 'build') || typeof bundle.id !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(bundle.id)) throw new Error('not a replay bundle');
  return bundle;
}

/** A PNG's header alone, of `width` × `height`: what the headless game reads of a picture (env.ts pngSize). */
function pngHeader(width: number, height: number) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  b[24] = 8;
  b[25] = 6;
  return b;
}

/** A bundle's files written under `dir`; no path may leave it. */
export function unpack(bundle: Bundle, dir: string) {
  const write = (path: string, bytes: Uint8Array) => {
    if (path.includes('..') || path.startsWith('/') || path.includes('\\')) throw new Error(`a bundle's path leaves its folder: ${path}`);
    const full = join(dir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, bytes);
  };
  for (const [path, b64] of Object.entries(bundle.files)) write(path, Buffer.from(b64, 'base64'));
  for (const [path, [w, h]] of Object.entries(bundle.sizes ?? {})) write(path, pngHeader(w, h));
}

/**
 * `path` made to stand for `target` (the service's and the bench's public folders: the build's own files and a pack's
 * d2/): a symbolic link, or on Windows, where one needs an administrator, a folder's junction and a file's copy.
 */
export function link(target: string, path: string) {
  if (process.platform !== 'win32') return symlinkSync(target, path);
  if (statSync(target).isDirectory()) symlinkSync(target, path, 'junction');
  else copyFileSync(target, path);
}

/**
 * Whether a line a build's worker wrote (worker.ts) is its `{ ready: true, build }` and nothing else (HOR-7484): the
 * service took any line holding the text "ready" for it, so a verdict naming an item "ready" was swallowed and its slot
 * hung till the kill.
 */
export function isReady(line: string): boolean {
  try {
    const said = JSON.parse(line) as Record<string, unknown> | null;
    return !!said && typeof said === 'object' && said.ready === true && !('verdict' in said);
  } catch {
    return false;
  }
}

/** What `timingLine` reads of a job and its verdict (online/src/replayJob.ts's, kept apart: the image holds no more of the repo). */
interface TimedJob {
  run?: string;
  kind?: string;
  tier?: number | null;
  acts?: readonly unknown[];
  upTo?: number;
}
interface TimedVerdict {
  ticks: number;
  seconds: number;
  bootSeconds: number;
  maxRssMB: number;
  cpuSeconds?: number;
  processJob?: number;
  heapMB?: number;
  error?: string;
  parted: { act: number } | null;
  agreed: readonly number[];
}

/**
 * One line a job on the service's log (HOR-7982: `docker logs d2s-replay` held nothing, and a job took 2-3 minutes under
 * the beta's load where replay.md measures seconds): the run, its kind and tier, its acts and replayed minutes; its wait
 * for a slot, its wall time, the replay's own play and boot, its CPU seconds (a share of the wall far under 1 is the
 * box's other work), which job of its process it was and the process's peak and heap; the box's load and the replays
 * running; and what came of it. Nothing of the player's account but the run's id. A job missing a field logs it as
 * null: the line never stands in a verdict's way (the service's own checks hand it bare jobs).
 */
export function timingLine(job: TimedJob, verdict: TimedVerdict, measured: { waited: number; wall: number; background: boolean; running: number; load: number }) {
  const minutes = verdict.ticks / 1800;
  return {
    replay: job.run ?? null,
    kind: job.kind ?? null,
    tier: job.tier ?? null,
    acts: job.acts?.length ?? null,
    upTo: job.upTo ?? null,
    minutes: Math.round(minutes * 10) / 10,
    waited: Math.round(measured.waited * 10) / 10,
    wall: Math.round(measured.wall * 10) / 10,
    play: Math.round(verdict.seconds * 10) / 10,
    boot: Math.round(verdict.bootSeconds * 10) / 10,
    cpu: verdict.cpuSeconds ?? null,
    perMinute: minutes > 0 ? Math.round((verdict.seconds / minutes) * 100) / 100 : null,
    processJob: verdict.processJob ?? null,
    rssMB: verdict.maxRssMB,
    heapMB: verdict.heapMB ?? null,
    background: measured.background,
    running: measured.running,
    load: Math.round(measured.load * 100) / 100,
    outcome: verdict.error ? `error: ${verdict.error.slice(0, 80)}` : verdict.parted ? `parted act ${verdict.parted.act}` : `agreed ${verdict.agreed.length}`,
  };
}

// ——— A craft win's end a tick or two past its log (HOR-8850) ———

/** The run's tick, seconds (src/game/config.ts TICK): the image holds none of the game, so it's said again here. */
const TICK_SECONDS = 1 / 30;
/** The most ticks a Tools of the Trade win's end may stand past its log's last turn (a frame's catch-up, HOR-8850). */
export const CRAFT_END_TICKS_MOST = 2;
/** A run of empty ticks in a batch's turns (src/game/inputLog.ts RUN): (byte & 0x7f) + 1 turns with nothing new. */
const TURNS_RUN = 0x80;

/** What `craftEndBehind` reads of a job (online/src/replayJob.ts ReplayJob, kept apart as timingLine's is). */
interface EndJob {
  id: string;
  kind: string;
  upTo: number;
  acts: readonly { n: number }[];
  batches: readonly { n: number; act: number; from: number; count: number; turns: string; sum: number | null; blind?: true }[];
  sumsAt?: readonly number[];
}
/** And of its verdict (ReplayVerdict). */
interface EndVerdict {
  error?: string;
  parted: { act: number; tick: number; why: string } | null;
  agreed: readonly number[];
  end?: string;
  endTick?: number;
  lastBosses?: readonly number[];
}

/** The last batch of the job's last act that carries turns, by its index in `batches`; -1 where none does. */
function lastTurnsBatch(job: EndJob): number {
  for (let i = job.batches.length - 1; i >= 0; i--) if (job.batches[i].act === job.upTo && job.batches[i].count > 0) return i;
  return -1;
}

/**
 * A build before HOR-8850 sent a Tools of the Trade win's end checksum a tick or two past its log: The Smith's fall ends
 * the act's log inside a tick (Game.ts craftWon), the end's checksum is taken once the tick is done (run.ts finish), and
 * the page's frame stepped its catch-up ticks meanwhile, in no log. Its replay parted at the very end by the clock
 * alone, "time ... (by -0.0333)", and the honest run was refused with its item taken back (HOR-8811). The ticks the page
 * stepped past its log (1 or 2) where the verdict is that and nothing else, else null:
 * - a craft job's (never a Hardcore tail's, nor a player's with checksums held back), every act before its last agreed;
 * - parted at its last act's end checksum, the tick of its last batch with turns, a box's batch with a checksum;
 * - its game ended the run `won` there, The Smith's fall its last boss's, in the log's last turn;
 * - and its world's clock behind the page's by a whole 1 or 2 ticks (the parting's numbers, batchCheck.ts).
 * The service then replays it with that many empty ticks after the last turn (withEndTicks), as the page stepped them,
 * and takes that verdict only where it agrees (endCaughtUp); nothing else is relaxed.
 */
export function craftEndBehind(job: EndJob, verdict: EndVerdict): number | null {
  const parted = verdict.parted;
  if (job.kind !== 'craft' || job.id.endsWith(':tail') || job.sumsAt?.length || verdict.error || !parted) return null;
  if (job.batches.some((b) => b.blind)) return null;
  if (parted.act !== job.upTo || job.acts.some((a) => a.n < job.upTo && !verdict.agreed.includes(a.n))) return null;
  const i = lastTurnsBatch(job);
  if (i < 0) return null;
  const last = job.batches[i];
  if (last.sum === null || last.from + last.count !== parted.tick) return null;
  const fell = verdict.endTick;
  if (verdict.end !== 'won' || fell === undefined || fell < parted.tick - 1 || fell > parted.tick || !verdict.lastBosses?.includes(fell)) return null;
  const clock = /(?:^|[\s,(;])time (-?[\d.]+(?:e[+-]?\d+)?) sent, (-?[\d.]+(?:e[+-]?\d+)?) replayed \(by (-?[\d.]+(?:e[+-]?\d+)?)\)/.exec(parted.why);
  if (!clock) return null;
  const behind = -Number(clock[3]) / TICK_SECONDS;
  const ticks = Math.round(behind);
  if (!Number.isFinite(behind) || ticks < 1 || ticks > CRAFT_END_TICKS_MOST || Math.abs(behind - ticks) > 0.05) return null;
  return ticks;
}

/**
 * The job with `ticks` empty ticks after its last act's last turn (craftEndBehind): a run of turns with nothing new
 * (inputLog.ts RUN) at the end of its last batch with turns, each the last turn's move and hold without its press or its
 * view, as the page's catch-up ticks sampled the same frame's input; the batches after it in the act (the end's own, 0
 * ticks) begin that much later. Everything else as it was.
 */
export function withEndTicks<J extends EndJob>(job: J, ticks: number): J {
  const i = lastTurnsBatch(job);
  if (i < 0 || ticks < 1 || ticks > 128) throw new Error(`no end of ${ticks} ticks for job ${job.id}`);
  const batches = job.batches.map((b, at) => {
    if (at === i) return { ...b, count: b.count + ticks, turns: Buffer.concat([Buffer.from(b.turns, 'base64'), Buffer.from([TURNS_RUN | (ticks - 1)])]).toString('base64') };
    if (at > i && b.act === job.upTo) return { ...b, from: b.from + ticks };
    return b;
  });
  return { ...job, batches };
}

/** Whether a verdict proves every act of the job, with no parting and no error (what endCaughtUp takes). */
export const agreedThrough = (job: EndJob, verdict: EndVerdict) =>
  !verdict.error && !verdict.parted && job.acts.every((a) => a.n > job.upTo || verdict.agreed.includes(a.n));
