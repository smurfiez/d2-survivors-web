// What the player's steering did, for COPY DIAGNOSTICS and the REPORT (HOR-4307): two phone players on 20261028.2 said
// the hero wouldn't move, or moved only diagonally, and their reports said nothing of the input. Every 2 s steered by
// one input (the keys, the touch stick or the pad), how far she went and which way is set against where she was steered:
// one that stayed put, or went off course, is counted and noted in the log, with the input's state at that moment. A
// window in which the game held her (a freeze, a kick that plants her feet, a jump between maps) counts for nothing,
// and one in which a wall took part of her step (the camp's, Tristram's) is only counted: sliding along a wall is D2's.
// Pure, so tests feed it frames.

export type SteerSource = 'keys' | 'touch' | 'pad';

/** One frame of her steering, after the frame has moved her. */
export interface SteerFrame {
  /** What steered her by hand this frame, or null: standing, or a click walking her (its way goes round walls). */
  source: SteerSource | null;
  /** Where it steered her: a unit direction, or the pad's stick at its length. */
  want: { x: number; y: number };
  /** Where she stands now, after everything that moved her this frame. */
  x: number;
  y: number;
  /** Her speed this frame, slowing in. */
  speed: number;
  dt: number;
  /** The game held her this frame: frozen, a kick planting her feet. */
  held: boolean;
  /** A wall took part of her step. */
  walled: boolean;
}

/** How long one input steers her before the watch weighs where she went. */
export const STEER_WINDOW = 2;
/** She stayed put: less than this share of the way her speed would take her in the window. */
const STAYED_SHARE = 0.25;
/** Off course: further than this from where she was steered, in degrees. */
const OFF_COURSE = 30;
/** A step longer than this in one frame is a jump (into Tristram's map, between acts), not a walk. */
const JUMP = 200;
/** At most one note in the log this many seconds steered, so the watch never crowds the log's errors out. */
const NOTE_EVERY = 60;

interface Span {
  source: SteerSource;
  time: number;
  /** Where it steered her and how far she went, summed over the window. */
  wantX: number;
  wantY: number;
  fromX: number;
  fromY: number;
  expected: number;
  held: boolean;
  walled: boolean;
}

const round1 = (n: number) => (Math.abs(n) < 0.05 ? 0 : n).toFixed(1);
const way = (x: number, y: number) => {
  const length = Math.hypot(x, y) || 1;
  return `${round1(x / length)},${round1(y / length)}`;
};

export class SteerWatch {
  /** Seconds steered by each input. */
  readonly seconds: Record<SteerSource, number> = { keys: 0, touch: 0, pad: 0 };
  /** Seconds steered in windows where she stayed put, went off course, or slid along a wall. */
  stayed = 0;
  astray = 0;
  walled = 0;
  private span: Span | null = null;
  private last: { x: number; y: number } | null = null;
  /** Seconds steered since the last note, from NOTE_EVERY so the first goes in at once. */
  private sinceNote = NOTE_EVERY;

  /**
   * After a frame that moved her: a line for the log when the window that frame closes went wrong, else null. `now`
   * says what the input is doing (Input.describe), read only for that line.
   */
  step(frame: SteerFrame, now: () => string): string | null {
    const last = this.last;
    this.last = { x: frame.x, y: frame.y };
    const jumped = !!last && Math.hypot(frame.x - last.x, frame.y - last.y) > JUMP;
    const { source } = frame;
    if (!source || !last) {
      this.span = null;
      return null;
    }
    this.seconds[source] += frame.dt;
    this.sinceNote += frame.dt;
    let w = this.span;
    if (!w || w.source !== source) {
      w = this.span = { source, time: 0, wantX: 0, wantY: 0, fromX: last.x, fromY: last.y, expected: 0, held: false, walled: false };
    }
    const length = Math.hypot(frame.want.x, frame.want.y);
    w.time += frame.dt;
    w.wantX += frame.want.x * frame.dt;
    w.wantY += frame.want.y * frame.dt;
    w.expected += Math.max(0, frame.speed) * length * frame.dt;
    w.held ||= frame.held || jumped;
    w.walled ||= frame.walled;
    if (w.time < STEER_WINDOW) return null;
    this.span = null;
    if (w.held) return null;
    if (w.walled) {
      this.walled += w.time;
      return null;
    }
    const mx = frame.x - w.fromX;
    const my = frame.y - w.fromY;
    const moved = Math.hypot(mx, my);
    const stayed = moved < Math.max(1, w.expected * STAYED_SHARE);
    const cos = (mx * w.wantX + my * w.wantY) / ((moved || 1) * (Math.hypot(w.wantX, w.wantY) || 1));
    const astray = !stayed && cos < Math.cos((OFF_COURSE * Math.PI) / 180);
    if (!stayed && !astray) return null;
    if (stayed) this.stayed += w.time;
    else this.astray += w.time;
    if (this.sinceNote < NOTE_EVERY) return null;
    this.sinceNote = 0;
    const went = stayed ? 'the hero stayed put' : `the hero went ${way(mx, my)}`;
    return `steering: ${source} toward ${way(w.wantX, w.wantY)} for ${Math.round(w.time)} s, ${went} (speed ${Math.round(frame.speed)}; ${now()})`;
  }

  /** COPY DIAGNOSTICS' line: how long each input steered her, and how long of it went wrong. */
  describe() {
    const by = (Object.keys(this.seconds) as SteerSource[]).filter((s) => this.seconds[s] >= 0.5).map((s) => `${s} ${Math.round(this.seconds[s])} s`);
    if (!by.length) return 'not steered yet';
    return `${by.join(', ')}; stayed put ${Math.round(this.stayed)} s, off course ${Math.round(this.astray)} s, along walls ${Math.round(this.walled)} s`;
  }
}
