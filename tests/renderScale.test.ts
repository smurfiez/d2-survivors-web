import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdaptiveScale, cappedResolution, LADDER, MAX_PIXELS, MIN_D2_PIXEL, RenderScale, rungs, softwareResolution, viewScale } from '../src/game/renderScale.ts';

const pixels = (w: number, h: number, r: number) => Math.round(w * r) * Math.round(h * r);

describe('the backbuffer cap (HOR-218)', () => {
  it('leaves a window under the budget at its density', () => {
    expect(cappedResolution(1280, 720, 1, 2)).toBe(1);
    expect(cappedResolution(1280, 720, 2, 2)).toBe(2);
    expect(cappedResolution(1000, 1000, 2, 2)).toBe(2);
    // A 3× screen is still held to RESOLUTION.
    expect(cappedResolution(390, 844, 3, 1.54)).toBe(1.54);
  });

  it('brings a big window at 2× down to the budget', () => {
    for (const [w, h] of [
      [1920, 1080],
      [2560, 1440],
      [1728, 1117],
      [2048, 1280],
    ]) {
      const r = cappedResolution(w, h, 2, 2);
      expect(r).toBeLessThan(2);
      expect(r).toBeGreaterThanOrEqual(1);
      expect(pixels(w, h, r)).toBeLessThanOrEqual(MAX_PIXELS * 1.01);
    }
    // 2560×1440 at 2× was 14.7 MP.
    expect(pixels(2560, 1440, cappedResolution(2560, 1440, 2, 2)) / 1e6).toBeCloseTo(4.5, 1);
  });

  it('never goes below one device pixel per CSS pixel, nor above the density', () => {
    expect(cappedResolution(3840, 2160, 1, 2)).toBe(1);
    expect(cappedResolution(5120, 2880, 2, 2)).toBe(1);
    // A 3440×1440 ultrawide at 2× would need 0.96 to fit: it stays at 1, 5 MP.
    expect(cappedResolution(3440, 1440, 2, 2)).toBe(1);
    expect(cappedResolution(3840, 2160, 0.8, 2)).toBe(0.8);
  });

  it('keeps every D2 pixel at least 2.5 backbuffer pixels across on 16:9 screens it touches', () => {
    for (const [w, h] of [
      [1920, 1080],
      [2560, 1440],
    ]) {
      expect(viewScale(w, h) * cappedResolution(w, h, 2, 2)).toBeGreaterThanOrEqual(2.5);
    }
  });
});

describe('the rungs frames step through', () => {
  it('start at the window and go down the ladder', () => {
    expect(rungs(2, 2)).toEqual(LADDER);
    expect(rungs(2, 1)).toEqual([2, 1.75, 1.5]);
    expect(rungs(1.1, 2.4)).toEqual([1.1, 1, 0.85, 0.75]);
  });

  it('stop where a D2 pixel would be under MIN_D2_PIXEL backbuffer pixels', () => {
    // 1920×1080: the camera draws a D2 pixel 1.8 CSS pixels across.
    const scale = viewScale(1920, 1080);
    expect(scale).toBeCloseTo(1.8);
    const levels = rungs(1, scale);
    expect(levels).toEqual([1, 0.85]);
    for (const r of levels) expect(r * scale).toBeGreaterThanOrEqual(MIN_D2_PIXEL);
  });

  it('never go below the ladder', () => {
    expect(rungs(1, 10).at(-1)).toBe(LADDER.at(-1));
  });

  it('gives a 390px-tall phone rungs down to 1 when its pixel allowance is 0.6', () => {
    // 844×390: the camera draws a D2 pixel 0.65 CSS pixels across.
    const scale = viewScale(844, 390);
    expect(scale).toBeCloseTo(0.65);
    // MIN_D2_PIXEL's 1.5 over 0.65 is 2.31, above every ladder rung: only the top would be left.
    expect(rungs(1.54, scale)).toEqual([1.54]);
    // The phone's 0.6 over 0.65 is 0.923: the rungs down to 1 stay.
    expect(rungs(1.54, scale, 0.6)).toEqual([1.54, 1.25, 1]);
    // The default allowance is unchanged.
    expect(rungs(2, 2, MIN_D2_PIXEL)).toEqual(rungs(2, 2));
  });
});

/** Feeds `seconds` of frames at `ms` each (or as long as `ms(resolution)` takes); the resolutions it moved to. */
function run(scale: AdaptiveScale, ms: number | ((r: number) => number), seconds: number, count = true) {
  return timed(scale, ms, seconds, count).map((m) => m.r);
}

/** As run(), with when (s, from the start of this run) each move came. */
function timed(scale: AdaptiveScale, ms: number | ((r: number) => number), seconds: number, count = true) {
  const moves: { t: number; r: number }[] = [];
  for (let t = 0; t < seconds * 1000; ) {
    const gap = typeof ms === 'number' ? ms : ms(scale.resolution);
    t += gap;
    if (scale.frame(gap, count)) moves.push({ t: t / 1000, r: scale.resolution });
  }
  return moves;
}

/** A GPU-bound frame: its time goes with the pixels, `at2` ms at 2×; never quicker than a 60 Hz screen. */
const gpu = (at2: number) => (r: number) => Math.max(16.7, at2 * (r / 2) ** 2);

describe('the adaptive render scale', () => {
  const levels = [2, 1.75, 1.5, 1.25, 1];

  it('holds when frames keep up', () => {
    const s = new AdaptiveScale(levels);
    expect(run(s, 16.7, 120)).toEqual([]);
    expect(s.resolution).toBe(2);
  });

  it('steps down after 2 s over budget, a rung for frames a little over', () => {
    const s = new AdaptiveScale(levels);
    run(s, 16.7, 2);
    // 23 ms at 2×: 1.75 brings it to 17.6 ms.
    const moves = timed(s, gpu(23), 20);
    expect(moves.map((m) => m.r)).toEqual([1.75]);
    expect(moves[0].t).toBeCloseTo(2, 0);
  });

  it('steps as far down as the pixels would have to come for frames far over', () => {
    const s = new AdaptiveScale(levels);
    run(s, 16.7, 2);
    // 30 ms at 2×: the budget's 20 ms wants 1.63, so 1.5.
    expect(run(s, gpu(30), 20)).toEqual([1.5]);
    // 60 ms at 2× wants 1.15: 1, then it keeps up.
    const t = new AdaptiveScale(levels);
    run(t, 16.7, 2);
    expect(run(t, gpu(60), 20)).toEqual([1]);
  });

  it('keeps stepping when the first step was not enough', () => {
    const s = new AdaptiveScale(levels);
    run(s, 16.7, 2);
    // Half of a 40 ms frame is the pixels', half isn't: the first guess (1.41, so 1.25) leaves it at 27.8 ms.
    expect(run(s, (r) => 20 + 20 * (r / 2) ** 2, 20)).toEqual([1.25, 1]);
  });

  it("doesn't step on a short hitch, nor count gaps of a hidden tab or a load", () => {
    const s = new AdaptiveScale(levels);
    run(s, 16.7, 2);
    expect(run(s, 40, 1)).toEqual([]);
    expect(run(s, 16.7, 2)).toEqual([]);
    for (let i = 0; i < 100; i++) expect(s.frame(100)).toBe(false);
    expect(s.resolution).toBe(2);
  });

  it("doesn't judge frames that don't count (the menus, a held screen), but learns the refresh from them", () => {
    const s = new AdaptiveScale(levels);
    expect(run(s, 40, 30, false)).toEqual([]);
    expect(s.refreshMs).toBeCloseTo(40);
    const t = new AdaptiveScale(levels);
    run(t, 16.7, 2, false);
    expect(t.refreshMs).toBeCloseTo(16.7);
    expect(run(t, gpu(30), 5)).toEqual([1.5]);
  });

  it('keeps the refresh it learned across a change of window', () => {
    const s = new AdaptiveScale(levels, {}, 33.3);
    expect(s.budget).toBeCloseTo(40, 0);
    expect(run(s, 33.3, 30)).toEqual([]);
  });

  it("takes a step down back when it didn't help (CPU-bound), and waits before stepping down again", () => {
    const s = new AdaptiveScale(levels, { lockMs: 30_000 });
    run(s, 16.7, 2);
    expect(run(s, 30, 10)).toEqual([1.5, 2]);
    // Locked: still slow, no step for 30 s, then it tries again.
    const again = timed(s, 30, 40);
    expect(again.map((m) => m.r)).toEqual([1.5, 2]);
    // (The revert came 3.5 s into the first 10 s: the lock runs out 23.5 s into these.)
    expect(again[0].t).toBeGreaterThan(23);
  });

  it('tries the rung above after a while on time, and keeps it when it holds', () => {
    const s = new AdaptiveScale(levels, { probeMs: 10_000 });
    run(s, 16.7, 2);
    run(s, gpu(30), 10);
    expect(s.resolution).toBe(1.5);
    // The fight thins out: the rungs above fit again.
    expect(run(s, 16.7, 25)).toEqual([1.75, 2]);
  });

  it('comes back down from a rung above that proves too much, and waits twice as long before each next try', () => {
    const s = new AdaptiveScale(levels, { probeMs: 10_000, maxProbeMs: 40_000 });
    run(s, 16.7, 2);
    // 1.5 fits (16.9 ms is within budget), 1.75 doesn't (23 ms).
    const moves = timed(s, gpu(30), 200);
    expect(moves[0].r).toBe(1.5);
    const tries = moves.filter((m) => m.r === 1.75).map((m) => m.t);
    const backs = moves.filter((m, i) => i > 0 && m.r === 1.5).map((m) => m.t);
    expect(backs.length).toBe(tries.length);
    expect(s.resolution).toBe(1.5);
    // Each try comes that long after the last came back (the first, after the step down was judged): 10 s, 20 s,
    // then 40 s at the most.
    const waits = tries.map((t, i) => t - (i === 0 ? moves[0].t + 1.5 : backs[i - 1]));
    expect(waits.length).toBeGreaterThanOrEqual(4);
    for (const [i, want] of [10, 20, 40, 40].entries()) expect(Math.abs(waits[i] - want)).toBeLessThan(1);
  });

  it("holds a 30 Hz screen (or a laptop's low power mode) to its own refresh, not 60 fps", () => {
    const s = new AdaptiveScale(levels);
    expect(run(s, 33.3, 60)).toEqual([]);
    expect(s.budget).toBeCloseTo(40, 0);
  });

  it('holds a 144 Hz screen to 60 fps: 100 fps is on time', () => {
    const s = new AdaptiveScale(levels);
    run(s, 6.9, 2);
    expect(run(s, 10, 30)).toEqual([]);
    // A GPU-bound 40 fps at 2×.
    expect(run(s, (r) => 25 * (r / 2) ** 2, 5)).toEqual([1.75]);
  });

  it('never steps past the bottom rung', () => {
    const s = new AdaptiveScale([1, 0.85]);
    run(s, 16.7, 2);
    run(s, (r) => 50 * r * r, 60);
    expect(s.resolution).toBe(0.85);
  });
});

describe('with no GPU, the world at D2\'s own size (HOR-9279)', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** An app drawn by Pixi's `name` renderer in a window, and what RenderScale does with it. */
  function scaled(name: string, width: number, height: number, dpr: number, fixed: number | null = null) {
    vi.stubGlobal('devicePixelRatio', dpr);
    const listeners: ((ticker: { deltaMS: number }) => void)[] = [];
    const style: Record<string, string> = {};
    const screen = { width, height };
    const renderer = {
      name,
      resolution: 0,
      resize(w: number, h: number, resolution: number) {
        Object.assign(screen, { width: w, height: h });
        renderer.resolution = resolution;
      },
    };
    const app = { renderer, screen, canvas: { style }, ticker: { add: (f: (typeof listeners)[number]) => listeners.push(f) } };
    const scale = new RenderScale(app as never, 2, fixed);
    scale.measuring = () => true;
    return { scale, renderer, screen, style, frames: (n: number, deltaMS: number) => { for (let i = 0; i < n; i++) for (const f of listeners) f({ deltaMS }); } };
  }

  it('draws one backbuffer pixel for a D2 pixel, whatever the window', () => {
    for (const [w, h, dpr] of [[2048, 1152, 2], [1920, 1080, 1], [800, 1200, 1]]) {
      const { renderer, style } = scaled('canvas', w, h, dpr);
      expect(renderer.resolution * viewScale(w, h)).toBeCloseTo(1);
      expect(style.imageRendering).toBe('pixelated');
    }
    // The 4K iMac's: 0.6 MP for the 4.5 MP it was.
    expect(pixels(2048, 1152, softwareResolution(viewScale(2048, 1152), 2)) / 1e6).toBeCloseTo(0.64, 2);
  });

  it('never draws a small window at more than its own pixels', () => {
    expect(scaled('canvas', 640, 480, 1).renderer.resolution).toBe(1);
  });

  it('holds that size however slow or quick the frames, and follows the window', () => {
    const { renderer, screen, frames } = scaled('canvas', 2048, 1152, 2);
    const at = renderer.resolution;
    frames(600, 60);
    frames(3000, 10);
    expect(renderer.resolution).toBe(at);
    Object.assign(screen, { width: 1600, height: 1200 });
    frames(1, 16);
    expect(renderer.resolution).toBeCloseTo(0.5);
  });

  it('leaves ?res in charge', () => {
    expect(scaled('canvas', 2048, 1152, 2, 1.5).renderer.resolution).toBe(1.5);
  });

  it('changes nothing for a player with a GPU', () => {
    for (const name of ['webgl', 'webgpu']) {
      const { scale, renderer, style, frames } = scaled(name, 2048, 1152, 2);
      expect(renderer.resolution).toBe(cappedResolution(2048, 1152, 2, 2));
      expect(style).toEqual({});
      expect(scale.adaptive?.levels).toEqual(rungs(cappedResolution(2048, 1152, 2, 2), viewScale(2048, 1152)));
      frames(60, 16.7);
      // Frames over budget for 2 s step it down, as before.
      frames(70, 40);
      expect(renderer.resolution).toBeLessThan(cappedResolution(2048, 1152, 2, 2));
    }
  });
});
