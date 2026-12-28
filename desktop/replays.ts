// The desktop app checks other players' runs in the background (HOR-8447; the server's side: online/src/playerReplays.ts,
// docs/reference/online.md). Whenever the app is open (the owner's 22 Nov: during runs too, minimized or behind other
// windows; never once it's closed), with GAME OPTIONS' HELP CHECK RUNS on (the page tells it: src/game/frontend/
// helpReplays.ts), signed in and on mains power, the app asks the online server for runs to replay, replays each in a
// utility process of its own at the system's lowest priority (the replay kit's worker, tools/replay/kitWorker.ts: the
// box's own replay on the player's extraction), and sends the verdicts back.
//
// - **Cores** (`coresFor`): while a run is being played, one replay, and only on a machine of 4 logical cores or more;
//   in town, the menus or minimized, up to half the logical cores, 3 at most. Past the budget the newest replay stops
//   and its lease is given up (the job goes back to the box, unchanged).
// - **The player's frames first** (`FrameGate`): the page reports its frames' 95th percentile every few seconds while it
//   plays. A baseline is taken with no replay going (each run begins held for it); where the frames slow clearly past
//   it, every replay is held (its page's clock stands still: env.ts holdClock) till they recover, longer each time.
// - **Battery:** off on battery; a replay going is stopped and its lease given up.
// - **Other builds' runs** (the owner's 23 Nov: the backlog was the old build's): the app says it fetches kits, and a
//   lease for a run of another build names that build's kit, fetched, checked and kept (replayKits.ts) and replayed with
//   as its own kit is, by the same rules. A kit that can't be had gives the lease up (the job goes back to the box), and
//   the app asks for its own build's runs alone for an hour.
// - **Another app's copy** (HOR-9107): each ask says whether this is our app (`app`, asarIntegrity.ts leaseWord), and
//   the server leases another app's nothing and stops it, as it does an app caught calling a canary proven.
//
// Nothing here decides anything about anyone: the server takes a verdict only where a second player's app agrees on
// what neither was sent, and never to refuse a run.
import { powerMonitor, utilityProcess, type UtilityProcess } from 'electron';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { availableParallelism, setPriority } from 'node:os';
import { join } from 'node:path';
import { HASHED_FILES, hashTexts } from '../src/game/dataHash.ts';
import { leaseWord, type AsarState } from './asarIntegrity.ts';
import { allowedServer, signedInAt, type OnlineBytes, type OnlineSend } from './online.ts';
import { KIT_BYTES_MOST, kitCache, readLeaseKit, type LeaseKit } from './replayKits.ts';

/** What the page tells the app (src/game/frontend/helpReplays.ts ReplayState). */
export interface ReplayState {
  on: boolean;
  /** At rest (the menus or the camp) or hidden (minimized): no run being played. */
  free: boolean;
  server: string | null;
  build: string;
  /** The 95th percentile of its frames' gaps over the last few seconds of play, ms; null when it isn't playing. */
  frameP95?: number | null;
}

/** How long to wait before asking again: after an error or a refusal, and at least between any two asks. */
export const ASK_AGAIN_ERROR_MS = 10 * 60_000;
export const ASK_LEAST_MS = 60_000;
/**
 * The lease ask waits this long for its answer, and one that failed (no answer, or not a 200) is asked again this long
 * on (HOR-9129): at 20 s and 10 minutes, the server wrote leases whose answer never reached the app (5 Dec, live: two in
 * three, HOR-9127), and each waited 10 minutes to be handed again.
 */
export const LEASE_ASK_MS = 60_000;
export const ASK_AGAIN_FAILED_MS = 60_000;
/** A replay past this long is stopped (its lease would have lapsed on the server anyway). */
export const REPLAY_MOST_MS = 30 * 60_000;
/** After another build's kit couldn't be had, the app asks for its own build's runs alone this long. */
export const KITS_OFF_MS = 60 * 60_000;

/** Whether the app may replay at all now: the page's line on, a server, signed in there, on mains power. */
export function mayReplay(state: ReplayState | null, onBattery: boolean, signedIn: (server: string) => boolean): state is ReplayState & { server: string } {
  return !!state && state.on && !onBattery && !!state.server && !!allowedServer(state.server) && signedIn(state.server);
}

/**
 * The replays at once on a machine of `logical` cores: during a run one, on 4 cores or more (else none); at rest or
 * minimized half of them, 3 at most (the owner's 22 Nov).
 */
export function coresFor(logical: number, free: boolean): number {
  if (!free) return logical >= 4 ? 1 : 0;
  return Math.max(0, Math.min(3, Math.floor(logical / 2)));
}

/** Frames this much slower than the baseline at the 95th percentile, and by this many ms, hold the replays. */
export const SLOW_RATIO = 1.25;
export const SLOW_MS = 2;
/** The first hold's least length; each slowdown within RESLOW_MS of a release doubles it, to HOLD_MOST_MS. */
export const HOLD_LEAST_MS = 15_000;
export const HOLD_MOST_MS = 120_000;
export const RESLOW_MS = 60_000;
/** A frame report older than this is none: the page stopped playing (the menus, minimized), nothing to protect. */
export const FRAMES_STALE_MS = 15_000;
/** Baseline reports kept: their median is the baseline. */
const BASELINE_KEPT = 5;

/**
 * The replays held for the player's frames (the module's header). Fed each frame report with whether a replay was
 * going (unheld) as it was measured; `held` says whether they're held now.
 */
export class FrameGate {
  private baseline: number[] = [];
  private holdUntil = 0;
  private holdMs = HOLD_LEAST_MS;
  private releasedAt = -Infinity;
  private heldNow = false;
  private lastReport = -Infinity;
  /** A run's start: held till a report with no replay going gives it a baseline. */
  private needBaseline = true;

  /** A run begins (or play comes back): its baseline is taken afresh, the replays held for it. */
  runBegan(now: number) {
    this.baseline = [];
    this.needBaseline = true;
    // Held from this moment, before the run's first report comes.
    this.lastReport = now;
  }

  report(p95: number, replaying: boolean, now: number) {
    this.lastReport = now;
    // The run's own pace: frames with no replay going, never those of a hold for a slowdown, which may last because the
    // run itself got heavier (HOR-8447's review: slow frames became the baseline and the hold let go unrecovered).
    if (!replaying && !this.heldNow) {
      this.baseline.push(p95);
      if (this.baseline.length > BASELINE_KEPT) this.baseline.shift();
      this.needBaseline = false;
    }
    const base = this.base();
    if (base === null) return;
    if (replaying && !this.heldNow && p95 > base * SLOW_RATIO && p95 - base > SLOW_MS) {
      this.holdMs = now - this.releasedAt < RESLOW_MS ? Math.min(HOLD_MOST_MS, this.holdMs * 2) : HOLD_LEAST_MS;
      this.holdUntil = now + this.holdMs;
      this.heldNow = true;
    } else if (this.heldNow && now >= this.holdUntil && p95 <= base * 1.1 + 1) {
      this.heldNow = false;
      this.releasedAt = now;
    }
  }

  /** The baseline: the median of the reports with no replay going; null before any. */
  base(): number | null {
    if (!this.baseline.length) return null;
    const sorted = [...this.baseline].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  /** Whether the replays are held at `now`: for a slowdown, or for a run's baseline; never once the frames stop. */
  held(now: number): boolean {
    if (now - this.lastReport > FRAMES_STALE_MS) return false;
    return this.heldNow || this.needBaseline;
  }
}

/**
 * The game data hash of the extraction at `d2` (dataHash.ts's, as a page works it out): what a lease asks for. Read off
 * the main process's thread (about 12 MB), hashed on it in some tens of milliseconds.
 */
export async function dataHashAt(d2: string): Promise<string> {
  const texts = await Promise.all(HASHED_FILES.map(async (file) => [file, await readFile(join(d2, file), 'utf8').catch(() => null)] as const));
  return hashTexts(texts);
}

interface Lease {
  lease: string;
  job: { id: string; build: string; data: string };
  due: number;
  /** Another build's kit, for a run of that build (online/src/playerKits.ts). */
  kit?: LeaseKit;
}

/** A replay going: its process, its lease, where it was asked, its kit's folder, and whether it's held. */
interface Playing {
  child: UtilityProcess;
  lease: Lease;
  server: string;
  build: string;
  kit: string;
  limit: NodeJS.Timeout;
  held: boolean;
}

/**
 * The background replays, started once the app is ready. `send` is the online session's (online.ts), `kit` the replay
 * kit's folder, `d2` the player's extraction; `kits` where other builds' kits are kept (the app's data), fetched with
 * `bytes` (online.ts): without them, its own build's runs alone. `app`: the app's check of itself (main.ts integrity,
 * asarIntegrity.ts), null till it's done; each ask carries its word (HOR-9107).
 */
export function startReplays({ send, bytes, kit, kits, d2, app = () => null, log = (line: string) => console.log(`[replays] ${line}`), cores = availableParallelism() }: { send: OnlineSend; bytes?: OnlineBytes; kit: string; kits?: string; d2: string; app?: () => AsarState | null; log?: (line: string) => void; cores?: number }) {
  let state: ReplayState | null = null;
  let onBattery = powerMonitor.isOnBatteryPower();
  let nextAsk = 0;
  let asking = false;
  const playing = new Map<string, Playing>();
  const gate = new FrameGate();
  let timer: NodeJS.Timeout | null = null;
  let data: string | null = null;
  const worker = join(kit, 'tools', 'replay', 'worker.cjs');
  /** Where the last ask was made: other builds' kits come from there. */
  let asked: { server: string; build: string } | null = null;
  const cache =
    kits && bytes
      ? kitCache({
          dir: kits,
          fetchKit: async (b) => (asked ? (await bytes(asked.server, asked.build, `/v1/replays/kit/${b}`, KIT_BYTES_MOST)).bytes : null),
          inUse: () => new Set([...playing.values()].map((p) => p.kit)),
          log,
        })
      : null;
  /** Till when the app asks for its own build's runs alone: another build's kit couldn't be had. */
  let kitsOffUntil = 0;
  const kitBuild = (() => {
    try {
      return (JSON.parse(readFileSync(join(kit, 'kit.json'), 'utf8')) as { build: string }).build;
    } catch {
      return null;
    }
  })();

  const later = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void tick(), Math.max(1000, ms));
  };

  /** One replay stopped and its lease given up (past the budget, battery, the line off, the app closing). */
  const stop = (p: Playing, why: string) => {
    if (playing.get(p.lease.lease) !== p) return;
    playing.delete(p.lease.lease);
    clearTimeout(p.limit);
    p.child.kill();
    log(`stopped (${why}): lease given up`);
    void send(p.server, p.build, 'POST', `/v1/replays/lease/${p.lease.lease}/drop`, '{}').catch(() => {});
  };
  const stopAll = (why: string) => {
    for (const p of [...playing.values()]) stop(p, why);
  };

  const play = (lease: Lease, server: string, build: string, kitDir: string) => {
    const child = utilityProcess.fork(join(kitDir, 'tools', 'replay', 'worker.cjs'), [], { serviceName: 'D2 Survivors run check', stdio: 'ignore' });
    child.once('spawn', () => {
      try {
        // Below everything else the player runs (Windows' IDLE class, nice 19): the worker asks for the lowest itself too.
        if (child.pid) setPriority(child.pid, 19);
      } catch {
        // Not allowed here: its own ask stands.
      }
    });
    const p: Playing = { child, lease, server, build, kit: kitDir, limit: setTimeout(() => stop(p, 'past its lease'), Math.max(60_000, lease.due - Date.now())), held: false };
    playing.set(lease.lease, p);
    child.on('message', (message: { verdict?: unknown }) => {
      if (playing.get(lease.lease) !== p || !message?.verdict) return;
      playing.delete(lease.lease);
      clearTimeout(p.limit);
      void send(server, build, 'POST', `/v1/replays/lease/${lease.lease}`, JSON.stringify({ verdict: message.verdict })).then((answer) => {
        const again = answer.status === 200 ? Number((JSON.parse(answer.body ?? '{}') as { again?: number }).again) : NaN;
        nextAsk = Math.max(nextAsk, Date.now() + (Number.isFinite(again) ? Math.max(ASK_LEAST_MS, again * 1000) : ASK_AGAIN_ERROR_MS));
        later(nextAsk - Date.now());
      });
    });
    child.on('exit', () => {
      if (playing.get(lease.lease) !== p) return;
      // Ended with no verdict (a crash): the lease given up, asked again later.
      stop(p, 'the replay ended without a verdict');
      nextAsk = Date.now() + ASK_AGAIN_ERROR_MS;
      later(ASK_AGAIN_ERROR_MS);
    });
    // The kit's own small files in place and the player's extraction where it lies (env.ts publicFile): nothing copied,
    // linked or ever removed (HOR-8447's review: a junction emptied with the folder took the extraction with it).
    child.postMessage({ job: lease.job, publicDir: join(kitDir, 'public'), d2Dir: d2, due: lease.due });
    hold(p, gate.held(Date.now()));
  };

  /** A replay held or let go (the player's frames). */
  const hold = (p: Playing, on: boolean) => {
    if (p.held === on) return;
    p.held = on;
    p.child.postMessage({ hold: on });
  };

  /** Where things stand: replays past the budget stopped, held or let go for the frames, more asked for where there's room. */
  async function tick() {
    timer = null;
    const now = Date.now();
    if (!mayReplay(state, onBattery, signedInAt) || !kitBuild || !existsSync(worker) || state.build !== kitBuild) {
      stopAll(onBattery ? 'on battery' : 'off');
      return;
    }
    const budget = coresFor(cores, state.free);
    // Past the budget (a run began): the newest stop.
    for (const p of [...playing.values()].reverse().slice(0, Math.max(0, playing.size - budget))) stop(p, 'a run began');
    const held = gate.held(now);
    for (const p of playing.values()) hold(p, held);
    // The gate looked at again soon while it holds, or a report may never come.
    if (held) later(5_000);
    if (asking || playing.size >= budget) return;
    const wait = nextAsk - now;
    if (wait > 0) return later(wait);
    const { server, build } = state;
    asking = true;
    try {
      data ??= await dataHashAt(d2);
      asked = { server, build };
      // It fetches other builds' kits where it can, and none failed in the last hour.
      const fetchesKits = !!cache && Date.now() >= kitsOffUntil;
      // The leases it's playing (`held`, HOR-9129): the server hands back one it wrote that never reached the app, never
      // one it holds.
      const held = [...playing.keys()];
      const answer = await send(server, build, 'POST', '/v1/replays/lease', JSON.stringify({ data, slots: budget, ...(fetchesKits && { kits: true }), app: leaseWord(app(), build), held }), LEASE_ASK_MS);
      const read = answer.status === 200 ? (JSON.parse(answer.body ?? '{}') as Partial<Lease> & { none?: true; again?: number }) : null;
      if (!read) {
        nextAsk = Date.now() + ASK_AGAIN_FAILED_MS;
        return later(ASK_AGAIN_FAILED_MS);
      }
      if (read.none || !read.lease || !read.job) {
        nextAsk = Date.now() + (read.again ? Math.max(ASK_LEAST_MS, read.again * 1000) : ASK_AGAIN_ERROR_MS);
        return later(nextAsk - Date.now());
      }
      // One it's already playing (a server before HOR-9129 hands an app asking past its slots its oldest): never started
      // twice, nor given up, as it plays. Asked again in a minute.
      if (playing.has(read.lease)) {
        nextAsk = Date.now() + ASK_LEAST_MS;
        return later(ASK_LEAST_MS);
      }
      const giveUp = () => void send(server, build, 'POST', `/v1/replays/lease/${read.lease}/drop`, '{}').catch(() => {});
      // Room for another at once; else asked again in a minute at the least.
      nextAsk = playing.size + 1 < budget ? Date.now() : Date.now() + ASK_LEAST_MS;
      // A run of its own build plays on its own kit; another build's on that build's kit, fetched and checked first. One
      // that can't be had gives the lease up (the job goes back to the box), and the app asks for its own runs an hour.
      let kitDir = kit;
      if (read.job.build !== kitBuild) {
        const other = readLeaseKit(read.kit);
        try {
          if (!cache || !other || other.build !== read.job.build) throw new Error(`a run of build ${read.job.build} came with no kit of it`);
          kitDir = await cache.kitFor(other);
        } catch (error) {
          log(`couldn't have build ${read.job.build}'s replay kit (${String(error)}): lease given up; its own build's runs alone for an hour`);
          kitsOffUntil = Date.now() + KITS_OFF_MS;
          giveUp();
          nextAsk = Math.max(nextAsk, Date.now() + ASK_LEAST_MS);
          return later(nextAsk - Date.now());
        }
      }
      // Still room as the answer came (and its kit, where it was fetched): else given up at once.
      if (!mayReplay(state, onBattery, signedInAt) || playing.size >= coresFor(cores, state.free)) return giveUp();
      play(read as Lease, server, build, kitDir);
      later(nextAsk - Date.now());
    } catch (error) {
      log(`couldn't ask for a run to check: ${String(error)}`);
      nextAsk = Date.now() + ASK_AGAIN_FAILED_MS;
      later(ASK_AGAIN_FAILED_MS);
    } finally {
      asking = false;
    }
  }

  powerMonitor.on('on-battery', () => {
    onBattery = true;
    void tick();
  });
  powerMonitor.on('on-ac', () => {
    onBattery = false;
    void tick();
  });
  return {
    /** The page's word (preload.ts d2app.replays): the line, rest, the server and build, its frames. */
    state(next: ReplayState) {
      const now = Date.now();
      const runBegan = !next.free && !!state?.free;
      state = next;
      if (runBegan) gate.runBegan(now);
      if (typeof next.frameP95 === 'number' && next.frameP95 > 0) gate.report(next.frameP95, [...playing.values()].some((p) => !p.held), now);
      void tick();
    },
    /** The app closing: every replay stopped, its lease given up. Nothing runs once the app is closed. */
    close() {
      if (timer) clearTimeout(timer);
      stopAll('the app is closing');
    },
  };
}
