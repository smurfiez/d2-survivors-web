import type { Application } from 'pixi.js';
import { PHONE, VIEW_HEIGHT, VIEW_WIDTH } from './config.ts';
import { guarded } from './diagnostics.ts';

/**
 * How many device pixels the world is drawn at (the renderer's resolution), by the window and by how the frames keep
 * up (HOR-218: "full screen lags to death past Act 3; windowed square plays perfectly").
 *
 * Every frame fills the whole backbuffer several times over: the floor, the glow map added over it, the units and
 * their shadows, the missiles and the light map multiplied over everything. A 2560×1440 window at 2× was a 5120×2880
 * backbuffer, 14.7 million pixels, sixteen times a 1280×720 window's; in Act V's fights the GPU took about 10 ms a frame
 * for it on an M4 (docs/perf/2026-10-15-fullscreen.md), several times that on the integrated GPUs most players have.
 *
 * - The backbuffer holds at most MAX_PIXELS: past that the resolution comes down, never below one device pixel per
 *   CSS pixel (or the screen's own density, below that). D2's art is nearest-filtered and the camera already draws a
 *   D2 pixel at 2.4 CSS pixels on a 1440p screen, so the cap leaves each D2 pixel at least 2.5 backbuffer pixels across
 *   on any 16:9 screen it touches; the browser stretches the canvas the rest of the way, as it does on a 3× phone.
 * - While a run is in play, frames over budget for 2 s step the resolution down LADDER (as many rungs as the pixels
 *   would have to come down to fit the budget, were all the time theirs), never below MIN_D2_PIXEL backbuffer pixels
 *   for a D2 pixel. After a while of frames on time it tries the rung above, and comes back down (and waits twice as
 *   long before trying again) if that's too much. A step down that doesn't make the frames faster (the time isn't
 *   going on pixels but on the CPU) is taken back, and steps down wait a minute.
 * - With no WebGL the CPU fills every one of those pixels (Pixi's canvas renderer: HOR-9279's 2015 4K iMac, 13 fps). The
 *   world is then drawn at D2's own size, one backbuffer pixel for a D2 pixel, as D2 drew it in software at 800×600, and
 *   the page scales it up in whole pixels (softwareResolution).
 */

/**
 * The most pixels the backbuffer holds (docs/perf/2026-10-15-fullscreen.md: in an Act V fight the GPU took about 4.5 ms
 * a frame for 4.5 MP on an M4, against 10 ms for 14.7 MP).
 */
export const MAX_PIXELS = 4.5e6;

/** The resolutions frames that don't keep up step down through, from the top (where the window starts) down. */
export const LADDER = [2, 1.75, 1.5, 1.25, 1, 0.85, 0.75];

/** Backbuffer pixels a D2 pixel keeps across, at the least, however far frames step the resolution down. */
export const MIN_D2_PIXEL = 1.5;

/** CSS pixels per world unit: the camera shows at least D2's 800×600 (600×800 held upright), as Game.layout draws it. */
export function viewScale(width: number, height: number) {
  const [viewW, viewH] = height > width ? [VIEW_HEIGHT, VIEW_WIDTH] : [VIEW_WIDTH, VIEW_HEIGHT];
  return Math.min(width / viewW, height / viewH);
}

/**
 * The resolution a `width`×`height` CSS-pixel window starts at: the screen's density `dpr` up to `max` (config.ts
 * RESOLUTION), brought down to hold at most `pixels`, but not below 1 (or `dpr`, when that's below 1).
 */
export function cappedResolution(width: number, height: number, dpr: number, max: number, pixels = MAX_PIXELS) {
  const top = Math.min(dpr, max);
  const area = Math.max(1, width * height);
  const fit = Math.sqrt(pixels / area);
  return Math.max(Math.min(top, fit), Math.min(top, 1));
}

/**
 * The resolution with no GPU: one backbuffer pixel for a D2 pixel at `scale` (viewScale), so the art is copied at its own
 * size. Never more than `top`, the window's own (cappedResolution): a window smaller than D2's 800×600.
 */
export function softwareResolution(scale: number, top: number) {
  return Math.min(top, 1 / Math.max(scale, 1e-6));
}

/**
 * The resolutions frames can step through, from `top` (the window's start) down: LADDER's rungs below it, to the lowest
 * that keeps a D2 pixel `minD2Pixel` backbuffer pixels across at `scale` (viewScale) and no lower than LADDER's last.
 * Phones pass a smaller allowance: a 390px-tall screen's D2 pixel is 0.65 CSS pixels across, so MIN_D2_PIXEL alone
 * would leave no rung below the top.
 */
export function rungs(top: number, scale: number, minD2Pixel = MIN_D2_PIXEL) {
  const floor = Math.max(LADDER[LADDER.length - 1], minD2Pixel / Math.max(scale, 1e-6));
  return [top, ...LADDER.filter((r) => r < top - 0.05 && r >= floor - 1e-9)];
}

export interface AdaptiveOptions {
  /** Frames are judged a window of this many ms at a time. */
  windowMs: number;
  /** Windows over budget in a row before a step down. */
  slowWindows: number;
  /** The budget: the frame time 60 fps takes (or the screen's own refresh, when that's slower) times this. */
  slack: number;
  /** ms of frames on time before trying the rung above; doubles each time the rung above proves too much. */
  probeMs: number;
  /** The longest the wait before a try at the rung above grows to. */
  maxProbeMs: number;
  /** A step down must make frames this much faster, else it's taken back. */
  gain: number;
  /** ms steps down wait after one that didn't help. */
  lockMs: number;
  /** A gap this long or longer is a hitch (a load, a hidden tab), not the frame rate: it's left out. */
  hitchMs: number;
}

export const ADAPTIVE: AdaptiveOptions = {
  windowMs: 500,
  slowWindows: 4,
  slack: 1.2,
  probeMs: 20_000,
  maxProbeMs: 240_000,
  gain: 0.1,
  lockMs: 60_000,
  hitchMs: 100,
};

/**
 * Picks a rung of `levels` (rungs()) from the time between frames, fed one gap at a time to frame(). Pure: time is the
 * frames' own, so it's driven the same way in tests. Level 0 is the top.
 */
export class AdaptiveScale {
  level = 0;
  readonly levels: number[];
  private o: AdaptiveOptions;
  private sum = 0;
  private count = 0;
  private counting = true;
  /** The screen's frame interval, as the quickest window seen. */
  private refresh = Infinity;
  private slowStreak = 0;
  private slowTotal = 0;
  private onTime = 0;
  private probeWait: number;
  private lockLeft = 0;
  /** A step just taken and being judged: the level it left, the frame time before it, the windows since it. */
  private step: { from: number; before: number; windows: number; total: number } | null = null;

  /** `refresh`: the screen's frame interval in ms, when already known (from before the window changed). */
  constructor(levels: number[], options: Partial<AdaptiveOptions> = {}, refresh = Infinity) {
    this.levels = levels;
    this.o = { ...ADAPTIVE, ...options };
    this.probeWait = this.o.probeMs;
    this.refresh = refresh;
  }

  get resolution() {
    return this.levels[this.level];
  }

  /** The screen's frame interval as far as it's seen (Infinity before a whole window). */
  get refreshMs() {
    return this.refresh;
  }

  /** The frame time it holds frames to, in ms. */
  get budget() {
    return Math.max(this.refresh === Infinity ? 0 : this.refresh, 1000 / 60) * this.o.slack;
  }

  /**
   * One frame `gapMs` after the last; true when the resolution should change (to `resolution`). Frames that don't
   * `count` (the menus, a held screen) only teach it the screen's refresh: they're cheap, so they come at its pace.
   */
  frame(gapMs: number, count = true): boolean {
    if (!(gapMs > 0) || gapMs >= this.o.hitchMs) return false;
    if (count !== this.counting) {
      // A window is all one or the other.
      this.sum = this.count = 0;
      this.counting = count;
    }
    this.sum += gapMs;
    this.count++;
    if (this.sum < this.o.windowMs) return false;
    const mean = this.sum / this.count;
    const span = this.sum;
    this.sum = this.count = 0;
    this.refresh = Math.min(this.refresh, mean);
    return count && this.window(mean, span);
  }

  private window(mean: number, span: number): boolean {
    this.lockLeft = Math.max(0, this.lockLeft - span);
    const slow = mean > this.budget;
    const step = this.step;
    if (step) {
      // The first window after a change settles (a new backbuffer, textures re-uploaded); the next two judge it.
      step.windows++;
      if (step.windows === 1) return false;
      step.total += mean;
      if (step.windows < 3) return false;
      const after = step.total / 2;
      this.step = null;
      if (this.level < step.from) {
        if (after <= this.budget) return false;
        // The rung above is too much yet: back down, and a longer wait before the next try.
        this.probeWait = Math.min(this.probeWait * 2, this.o.maxProbeMs);
        this.level = step.from;
        return true;
      }
      if (after <= step.before * (1 - this.o.gain)) return false;
      // Fewer pixels didn't help: the time goes elsewhere (the CPU), so the pixels come back, and steps down wait.
      this.lockLeft = this.o.lockMs;
      this.level = step.from;
      return true;
    }
    if (slow) {
      this.onTime = 0;
      this.slowStreak++;
      this.slowTotal += mean;
      if (this.slowStreak >= this.o.slowWindows && this.lockLeft === 0 && this.level < this.levels.length - 1) {
        const before = this.slowTotal / this.slowStreak;
        // As far down as the pixels would have to come for the budget, were all of the time theirs (it goes as the
        // square of the resolution): a rung at least, and the rest of the way on later steps if it isn't all theirs.
        const want = this.resolution * Math.sqrt(this.budget / before);
        let to = this.level + 1;
        while (to < this.levels.length - 1 && this.levels[to] > want) to++;
        return this.move(to, before);
      }
      return false;
    }
    this.slowStreak = 0;
    this.slowTotal = 0;
    this.onTime += span;
    if (this.level > 0 && this.onTime >= this.probeWait) return this.move(this.level - 1, mean);
    return false;
  }

  private move(to: number, before: number) {
    this.step = { from: this.level, before, windows: 0, total: 0 };
    this.level = to;
    this.slowStreak = 0;
    this.slowTotal = 0;
    this.onTime = 0;
    return true;
  }
}

/**
 * Keeps the renderer's resolution: capped for the window (cappedResolution), and stepped by AdaptiveScale while
 * `measuring()` says frames count (a run in play; the menus and held screens are cheap, and only show the screen's
 * refresh). A change of window
 * size or density starts again from the new window's top. `?res=1.5` holds it at that, for comparison.
 */
export class RenderScale {
  /** Whether this frame's time counts; the game sets it (a run in play). */
  measuring: () => boolean = () => false;
  adaptive: AdaptiveScale | null = null;
  readonly changes: { at: number; resolution: number }[] = [];
  private app: Application;
  private max: number;
  private fixed: number | null;
  /** Drawn on the CPU by Pixi's canvas renderer: at D2's own size, with no steps (softwareResolution). */
  private software: boolean;
  private key = '';

  constructor(app: Application, max: number, fixed: number | null = null) {
    this.app = app;
    this.max = max;
    this.fixed = fixed;
    this.software = app.renderer.name === 'canvas';
    // D2's pixels stay whole as the page scales them up; smoothed, they'd blur, and cost the CPU more.
    if (this.software) app.canvas.style.imageRendering = 'pixelated';
    // Through guarded (HOR-1246): a resize that throws costs a step of resolution, never the game loop.
    const tick = guarded('render scale', (deltaMS: number) => this.tick(deltaMS));
    app.ticker.add((ticker) => tick(ticker.deltaMS));
    tick(0);
  }

  get resolution() {
    return this.app.renderer.resolution;
  }

  /** The resolution a window of `size` starts at (the backbuffer cap), as main.ts first initialises the renderer with. */
  static initial(max: number, fixed: number | null, size = { width: innerWidth, height: innerHeight }) {
    return fixed ?? cappedResolution(size.width, size.height, devicePixelRatio || 1, max);
  }

  /** The window in CSS pixels (the renderer's screen comes back off by a fraction at a resolution that isn't whole). */
  private get size() {
    return { width: Math.round(this.app.screen.width), height: Math.round(this.app.screen.height) };
  }

  private tick(deltaMS: number) {
    const { width, height } = this.size;
    const dpr = devicePixelRatio || 1;
    const key = `${width}x${height}@${dpr}`;
    if (key !== this.key) {
      this.key = key;
      const capped = cappedResolution(width, height, dpr, this.max);
      const top = this.fixed ?? (this.software ? softwareResolution(viewScale(width, height), capped) : capped);
      this.adaptive = this.fixed === null && !this.software ? new AdaptiveScale(rungs(top, viewScale(width, height), PHONE ? 0.6 : MIN_D2_PIXEL), {}, this.adaptive?.refreshMs) : null;
      this.apply(top);
      return;
    }
    if (this.adaptive?.frame(deltaMS, this.measuring())) this.apply(this.adaptive.resolution);
  }

  private apply(resolution: number) {
    const renderer = this.app.renderer;
    if (Math.abs(renderer.resolution - resolution) < 1e-6) return;
    // The last few changes, for a look from the console (and tools/perf/fullscreen.ts).
    this.changes.push({ at: Math.round(performance.now()), resolution: Math.round(resolution * 100) / 100 });
    if (this.changes.length > 20) this.changes.shift();
    const { width, height } = this.size;
    renderer.resize(width, height, resolution);
  }
}
