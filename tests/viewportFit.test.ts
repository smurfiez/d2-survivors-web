import { describe, expect, it } from 'vitest';
import { POLL_MS, SETTLE_MS, SUSPECT_MS, suspect, ViewportFit, viewportSize, type Size, type ViewportReads } from '../src/game/viewportFit.ts';

const reads = (inner: Size, client = inner, visual: (Size & { scale: number }) | null = { ...inner, scale: 1 }): ViewportReads => ({ inner, client, visual });
const SCREEN = { width: 1920, height: 1080 };

describe('the size the canvas fills (HOR-2099)', () => {
  it('is innerWidth × innerHeight when the reads agree, in whole px', () => {
    expect(viewportSize(reads({ width: 393, height: 665 }))).toEqual({ width: 393, height: 665 });
    expect(viewportSize(reads({ width: 393, height: 665 }, { width: 393, height: 665 }, { width: 392.6, height: 664.8, scale: 1 }))).toEqual({ width: 393, height: 665 });
  });

  it("is the other two's when innerWidth alone is off and they agree", () => {
    // The report's: innerWidth stale at 275 while the layout and visual viewports say 393.
    const size = viewportSize(reads({ width: 275, height: 665 }, { width: 393, height: 665 }, { width: 393, height: 665, scale: 1 }));
    expect(size).toEqual({ width: 393, height: 665 });
  });

  it('keeps innerHeight when only the toolbar or the keyboard moves the others', () => {
    // The layout viewport the small one (toolbar shown); the visual one shrinks under the keyboard.
    expect(viewportSize(reads({ width: 393, height: 745 }, { width: 393, height: 665 }, { width: 393, height: 745, scale: 1 })).height).toBe(745);
    expect(viewportSize(reads({ width: 393, height: 665 }, { width: 393, height: 665 }, { width: 393, height: 330, scale: 1 })).height).toBe(665);
  });

  it("leaves the visual viewport out under a pinch's zoom", () => {
    const zoomed = reads({ width: 275, height: 665 }, { width: 393, height: 665 }, { width: 196, height: 332, scale: 2 });
    expect(viewportSize(zoomed)).toEqual({ width: 275, height: 665 });
  });

  it('falls back on the layout viewport when innerWidth reads nothing', () => {
    expect(viewportSize(reads({ width: 0, height: 0 }, { width: 393, height: 665 }, null))).toEqual({ width: 393, height: 665 });
  });
});

describe('a size that looks wrong', () => {
  it('is not a narrow window whose reads agree', () => {
    expect(suspect(reads({ width: 275, height: 665 }), SCREEN, false)).toBe(false);
  });

  it('is reads that disagree', () => {
    expect(suspect(reads({ width: 275, height: 665 }, { width: 393, height: 665 }), SCREEN, false)).toBe(true);
  });
});

/** A canvas with Pixi's off-by-a-fraction screen, and a browser whose reads a test sets. */
function rig(start: ViewportReads, resolution = 600 / 393) {
  let browser = start;
  let canvas = viewportSize(start);
  const resized: { size: Size; why: string; late: boolean }[] = [];
  const told: string[] = [];
  const fit = new ViewportFit({
    read: () => browser,
    screen: () => SCREEN,
    phone: false,
    // Pixi: the backbuffer is whole device pixels, and the screen what they come back to at the resolution.
    current: () => ({ width: Math.round(canvas.width * resolution) / resolution, height: Math.round(canvas.height * resolution) / resolution }),
    resize: (size, why, late) => {
      canvas = size;
      resized.push({ size, why, late });
    },
    tell: (why) => told.push(why),
  });
  return {
    fit,
    resized,
    told,
    set: (r: ViewportReads) => (browser = r),
    get canvas() {
      return canvas;
    },
  };
}

describe('keeping the canvas at it', () => {
  const narrow = reads({ width: 393, height: 665 });
  // innerWidth stale at 275 while the layout viewport says 393, and no visual viewport to break the tie.
  const stale = reads({ width: 275, height: 665 }, { width: 393, height: 665 }, null);

  it("puts right a resize event's stale width on a frame of the settle after it", () => {
    const r = rig(narrow);
    // The last resize event comes while the window reads 275.
    r.set(stale);
    r.fit.event('resize', 0);
    expect(r.canvas.width).toBe(275);
    // The browser reads right a moment later, with no event: the next frame of the settle sees it.
    r.set(narrow);
    r.fit.frame(16);
    expect(r.canvas).toEqual({ width: 393, height: 665 });
    expect(r.resized.at(-1)).toMatchObject({ why: 'settle', late: true });
    expect(r.fit.corrections).toBe(1);
    expect(r.fit.lastCorrection).toBe('275x665 to 393x665 (settle)');
  });

  it('puts it right on the poll long after the settle, quicker while the reads disagree', () => {
    const r = rig(narrow);
    r.set(stale);
    r.fit.event('resize', 0);
    // Past the settle, reads that disagree have the reads come every SUSPECT_MS, not POLL_MS.
    r.fit.frame(SETTLE_MS + 1);
    r.set(narrow);
    r.fit.frame(SETTLE_MS + 1 + SUSPECT_MS / 2);
    expect(r.canvas.width).toBe(275);
    r.fit.frame(SETTLE_MS + 1 + SUSPECT_MS);
    expect(r.canvas.width).toBe(393);
    expect(r.resized.at(-1)).toMatchObject({ why: 'poll', late: true });
  });

  it("polls every POLL_MS while the size looks right, and doesn't resize what's already right", () => {
    const r = rig(narrow);
    r.fit.event('start', 0);
    r.fit.frame(SETTLE_MS + 1);
    // A change with no event at all (the toolbar on a browser that sends none).
    r.set(reads({ width: 393, height: 745 }));
    r.fit.frame(SETTLE_MS + 1 + POLL_MS - 1);
    expect(r.canvas.height).toBe(665);
    r.fit.frame(SETTLE_MS + 1 + POLL_MS);
    expect(r.canvas.height).toBe(745);
    const count = r.resized.length;
    for (let t = 0; t < 10_000; t += 16) r.fit.frame(SETTLE_MS + POLL_MS + t);
    expect(r.resized.length).toBe(count);
  });

  it("isn't fooled by Pixi's screen coming back off by a fraction", () => {
    // 275.0999 × 664.82 at 1.5267, the report's: within a px of 275 × 665, so nothing to do.
    const r = rig(stale, 1.5267);
    expect(r.fit.check('poll', 0, true)).toBe(false);
  });
});

describe('telling what lays itself out by innerWidth (HOR-6069)', () => {
  const narrow = reads({ width: 393, height: 665 });
  // The resize event comes while innerWidth alone is stale: the canvas reads the other two and is right already.
  const innerStale = reads({ width: 275, height: 665 }, { width: 393, height: 665 }, { width: 393, height: 665, scale: 1 });

  it('sends a resize when innerWidth settles though the canvas was right all along', () => {
    const r = rig(narrow);
    r.fit.event('start', 0);
    r.set(innerStale);
    r.fit.event('resize', 5000);
    expect(r.canvas.width).toBe(393);
    // The browser reads innerWidth right a moment later, with no event: the HUD, which scaled itself to 275, must hear of it.
    r.set(narrow);
    r.fit.frame(5016);
    expect(r.resized.length).toBe(0);
    expect(r.told).toEqual(['settle']);
  });

  it("tells once when the canvas is put right, and nothing while innerWidth stays as the page last heard it", () => {
    const r = rig(narrow);
    r.fit.event('start', 0);
    r.set(reads({ width: 275, height: 665 }));
    r.fit.event('resize', 5000);
    expect(r.told).toEqual([]);
    r.set(narrow);
    r.fit.frame(5016);
    expect(r.told).toEqual(['settle']);
    for (let t = 5032; t < 20_000; t += 16) r.fit.frame(t);
    expect(r.told).toEqual(['settle']);
  });

  it("doesn't tell on the browser's own resize event, which the page hears itself", () => {
    const r = rig(narrow);
    r.fit.event('start', 0);
    r.set(reads({ width: 852, height: 361 }));
    r.fit.event('resize', 5000);
    expect(r.resized.at(-1)).toMatchObject({ why: 'resize' });
    expect(r.told).toEqual([]);
  });
});
