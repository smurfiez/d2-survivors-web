// How the frames are keeping up, for a player to send (HOR-350: Act IV runs slowly). Options' COPY DIAGNOSTICS gets a line on the frame rate over the last half minute in play,
// and one on the resolution the world is drawn at; the GPU is on its renderer line already (display.ts). `?perf` shows
// the same numbers in a corner as the run goes. Nothing is shown in normal play.
import { UPDATE_PRIORITY, type Application } from 'pixi.js';
import { diagnostics, guarded } from './diagnostics.ts';
import type { RenderScale } from './renderScale.ts';

/** Frames kept: about the last half minute at 60 fps. */
export const FRAMES_KEPT = 1800;

/** A gap this long or longer is a pause (a hidden tab, a load), not a frame: it's left out. */
export const PAUSE_MS = 1000;

export interface FrameSummary {
  frames: number;
  /** Frames a second at the median gap between frames. */
  fpsP50: number;
  /** Frames a second at the slowest 5% of gaps: the low a player feels. */
  fpsP5: number;
  /** The 95th percentile of the gap between frames, in ms. */
  frameP95: number;
  /** The 95th percentile of the CPU's work in a frame (the game's step and the draw's submission), in ms. */
  workP95: number;
}

const percentile = (sorted: Float64Array, p: number) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length * p) / 100))] ?? 0;

/** The last FRAMES_KEPT frames' gaps and work, in ring buffers. Pure: fed one frame at a time. */
export class FrameStats {
  private gaps: Float64Array;
  private work: Float64Array;
  private next = 0;
  private count = 0;
  /** Every frame taken since the page opened: whether frames are still coming (helpReplays.ts, HOR-8447). */
  total = 0;

  constructor(size = FRAMES_KEPT) {
    this.gaps = new Float64Array(size);
    this.work = new Float64Array(size);
  }

  /** One frame `gapMs` after the last, whose CPU work took `workMs`. */
  add(gapMs: number, workMs: number) {
    if (!(gapMs > 0) || gapMs >= PAUSE_MS) return;
    this.gaps[this.next] = gapMs;
    this.work[this.next] = workMs;
    this.next = (this.next + 1) % this.gaps.length;
    this.count = Math.min(this.count + 1, this.gaps.length);
    this.total++;
  }

  clear() {
    this.next = this.count = 0;
  }

  /** The last `last` frames (all kept, by default); null before any. */
  summary(last = this.count): FrameSummary | null {
    const n = Math.min(last, this.count);
    if (n === 0) return null;
    const gaps = new Float64Array(n);
    const work = new Float64Array(n);
    const size = this.gaps.length;
    for (let i = 0; i < n; i++) {
      const at = (this.next - n + i + size) % size;
      gaps[i] = this.gaps[at];
      work[i] = this.work[at];
    }
    gaps.sort();
    work.sort();
    return {
      frames: n,
      fpsP50: 1000 / percentile(gaps, 50),
      fpsP5: 1000 / percentile(gaps, 95),
      frameP95: percentile(gaps, 95),
      workP95: percentile(work, 95),
    };
  }
}

/** A frame slower than this belongs to a stall: under 20 fps, where the game plays a frame as more than one step. */
export const STALL_FRAME_MS = 50;
/** A stall worth noting: its slow frames in a row add up to this much. */
export const STALL_MS = 250;
/** A gap this long is a pause (the window hidden, the machine asleep), not a stall. */
export const STALL_PAUSE_MS = 10_000;

/** A run of slow frames in play: how long it lasted, how many frames it drew, its worst, and where the run stood. */
export interface Stall {
  ms: number;
  frames: number;
  worstMs: number;
  where: string;
}

/**
 * The stalls since the page opened (HOR-466: the frame rate fell to a few frames as bosses came and the
 * ground changed): frames over STALL_FRAME_MS in a row, kept when they add up to STALL_MS. The
 * frames line covers only the last half minute; this says how often play stalled, for how long, and where (the act,
 * its clock, whether art was loading), the longest few kept. Pure: fed one frame at a time.
 */
export class StallLog {
  count = 0;
  totalMs = 0;
  readonly longest: Stall[] = [];
  private current: Stall | null = null;
  private readonly keep: number;

  constructor(keep = 3) {
    this.keep = keep;
  }

  /** One frame in play `gapMs` after the last; `where` says where the run stands, read as a stall begins. */
  add(gapMs: number, where: () => string) {
    if (gapMs > STALL_FRAME_MS && gapMs < STALL_PAUSE_MS) {
      const stall = (this.current ??= { ms: 0, frames: 0, worstMs: 0, where: where() });
      stall.ms += gapMs;
      stall.frames++;
      stall.worstMs = Math.max(stall.worstMs, gapMs);
      return;
    }
    this.end();
  }

  /** Ends the stall under way, if any (a frame on time, or play stopping). */
  end() {
    const stall = this.current;
    this.current = null;
    if (!stall || stall.ms < STALL_MS) return;
    this.count++;
    this.totalMs += stall.ms;
    this.longest.push(stall);
    this.longest.sort((a, b) => b.ms - a.ms);
    this.longest.length = Math.min(this.longest.length, this.keep);
  }
}

/** The stalls line of COPY DIAGNOSTICS. */
export function formatStalls(log: StallLog) {
  if (!log.count) return 'none in play';
  const each = log.longest.map((s) => `${round(s.ms / 1000)} s at ${Math.max(1, Math.round((s.frames * 1000) / s.ms))} fps (${s.where})`);
  return `${log.count} in play, ${round(log.totalMs / 1000)} s in all; longest ${each.join(', ')}`;
}

let stallWhere: () => string = () => '';

/** Where the run stands, for a stall's line (Game: the act, its clock, art loading). */
export function describeStalls(where: () => string) {
  stallWhere = where;
}

const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;

/** The frames line of COPY DIAGNOSTICS. */
export function formatFrames(s: FrameSummary | null) {
  if (!s) return 'none in play yet';
  return `${Math.round(s.fpsP50)} fps (median), ${Math.round(s.fpsP5)} fps (slowest 5%), frame p95 ${round(s.frameP95)} ms, CPU p95 ${round(s.workP95)} ms, last ${s.frames} frames in play`;
}

/** The render-scale line: the resolution the world is drawn at, the backbuffer, and the last steps it took. */
export function formatScale(resolution: number, width: number, height: number, changes: readonly { resolution: number }[], fixed: boolean) {
  const mp = round((width * height) / 1e6);
  const steps = changes.length ? `, last steps ${changes.slice(-3).map((c) => c.resolution).join(' > ')}` : '';
  return `${round(resolution, 2)} (${width}x${height}, ${mp} MP${fixed ? ', held by ?res' : ''}${steps})`;
}

/**
 * Times every frame while `scale.measuring()` says a run is in play: the gap since the last, and the CPU's work from
 * the first of the ticker's listeners to the last (after Pixi's draw). Adds the frames and render-scale lines to the
 * diagnostics, and with `?perf` a corner readout.
 */
export function installFrameStats(app: Application, scale: RenderScale, fixed: boolean) {
  const stats = new FrameStats();
  const stalls = new StallLog();
  let start = 0;
  let last = 0;
  app.ticker.add(() => (start = performance.now()), null, UPDATE_PRIORITY.INTERACTION + 1);
  // Through guarded (HOR-1246): what the stalls ask of the game (stallWhere) may throw, and must not stop the loop.
  app.ticker.add(
    guarded('frame stats', () => {
      const now = performance.now();
      if (scale.measuring() && last) {
        stats.add(start - last, now - start);
        stalls.add(start - last, stallWhere);
      } else stalls.end();
      last = start;
    }),
    null,
    UPDATE_PRIORITY.UTILITY - 1,
  );
  diagnostics.fact('frames', () => formatFrames(stats.summary()));
  diagnostics.fact('stalls', () => formatStalls(stalls));
  diagnostics.fact('render scale', () => {
    const canvas = app.renderer.canvas;
    return formatScale(scale.resolution, canvas.width, canvas.height, scale.changes, fixed);
  });
  if (new URLSearchParams(location.search).has('perf')) showOverlay(app, stats, scale);
  return stats;
}

/** `?perf`: the last few seconds' frames and the resolution, in a corner, twice a second. */
function showOverlay(app: Application, stats: FrameStats, scale: RenderScale) {
  const box = document.createElement('div');
  box.id = 'perf-overlay';
  Object.assign(box.style, {
    position: 'fixed',
    left: '4px',
    top: '4px',
    zIndex: '9999',
    padding: '2px 6px',
    font: '11px monospace',
    color: '#c7b377',
    background: 'rgba(0, 0, 0, 0.6)',
    pointerEvents: 'none',
    whiteSpace: 'pre',
  });
  document.body.append(box);
  setInterval(() => {
    const s = stats.summary(300);
    const canvas = app.renderer.canvas;
    const res = `res ${round(scale.resolution, 2)} ${round((canvas.width * canvas.height) / 1e6)} MP`;
    box.textContent = s ? `${Math.round(s.fpsP50)} fps, low ${Math.round(s.fpsP5)}, p95 ${round(s.frameP95)} ms, CPU ${round(s.workP95)} ms\n${res}` : `not in play\n${res}`;
  }, 500);
}
