// The HUD's readouts that change many times a second in a fight (life, experience, kills) are redrawn at most every
// LIVE_TEXT_MS, always to the latest value (HOR-350). Each redraw lays D2's font out pixel by pixel into a new canvas
// (ui.ts BitmapFont.canvas): done for every gem and kill, it was about 7% of the CPU's work in a frame in Act IV on a
// slowed CPU (docs/perf/2026-10-15-act4.md). Ten redraws a second still reads as a running count.

/** The least time between two redraws of a live readout, in ms. */
export const LIVE_TEXT_MS = 100;

/** When each live readout last redrew; whether it may now. */
export class LiveText {
  private at = new WeakMap<object, number>();

  /** Whether `node` may redraw at `now` (ms): the first time, or LIVE_TEXT_MS after its last redraw. */
  due(node: object, now: number) {
    const at = this.at.get(node);
    return at === undefined || now - at >= LIVE_TEXT_MS;
  }

  /** `node` redrew at `now`. */
  drew(node: object, now: number) {
    this.at.set(node, now);
  }
}
