// A blinded monster mills about where it was blinded (HOR-8995, the owner's 3 Dec: "yes"), as D2 1.14d's do: a monster
// under Dim Vision or Cloak of Shadows thinks with its Dim Vision AI (AITHINK_Fn1_SpecialDimVision), and each think it
// walks to a random point a few subtiles off one time in five (WalkRandomOffset, radius 3), and otherwise stands ten
// frames. Before, ours took one random heading for the whole blind and walked it, so a pack drifted off every way.
// The Necromancer's Dim Vision, the Assassin's Cloak of Shadows and gear's Hit Blinds Target each keep one Mill a
// monster; what else their blind does (who it fights, what it holds back) is theirs. Rolled with the run's generator,
// so a replay mills alike.
import { simRandom } from './simRandom.ts';
import { SimMath } from './simMath.ts';

/** D2's frames a second, the think's ten frames' unit. */
const D2_FPS = 25;
/** How long a blinded monster stands between two thinks: D2's PlanNextAiMove(10), ten frames. */
export const MILL_THINK = 10 / D2_FPS;
/** The share of its thinks it takes a step: D2's roll under 0x14 of 100. */
export const MILL_STEP = 0.2;
/** How far a step reaches, in D2's subtiles: WalkRandomOffset's radius. */
export const MILL_REACH = 3;
/** A subtile of D2's floor along either of its axes: 16 px across the screen and 8 down (actPortal.ts floorDistance). */
const SUBTILE_ACROSS = 16;
const SUBTILE_DOWN = 8;
/** Within this of a step's point (world units), it's there, and stands again. */
const THERE = 4;
/** A step it can't finish (a wall, the crowd) is given up after this many seconds, and it stands again. */
const GIVE_UP = 1.5;

type Point = { x: number; y: number };

/**
 * One monster's milling: the heading it walks now (the same object throughout, so whoever steers by it can tell it's
 * this one's: {0, 0} while it stands), the point it steps to, and when it next thinks.
 */
export interface Mill {
  heading: Point;
  to: Point | null;
  next: number;
}

/** A monster just blinded at world time `time`: it thinks at once. */
export const newMill = (time: number): Mill => ({ heading: { x: 0, y: 0 }, to: null, next: time });

/**
 * D2's WalkRandomOffset(3) as a step on this game's floor (world units): one of the floor's two axes MILL_REACH subtiles
 * off, the other fewer, each either way.
 */
export function millOffset(): Point {
  const full = simRandom() < 0.5;
  const part = Math.floor(simRandom() * MILL_REACH);
  const u = (simRandom() < 0.5 ? -1 : 1) * (full ? MILL_REACH : part);
  const v = (simRandom() < 0.5 ? -1 : 1) * (full ? part : MILL_REACH);
  return { x: (u - v) * SUBTILE_ACROSS, y: ((u + v) * SUBTILE_DOWN) };
}

/**
 * The heading a blinded monster `e` walks at world time `time` (its Mill's own, set in place): toward the point of the
 * step it's taking, till it's there or gives up; otherwise it stands, and each MILL_THINK it may take another.
 */
export function mill(m: Mill, e: Point, time: number): Point {
  if (m.to) {
    const dx = m.to.x - e.x;
    const dy = m.to.y - e.y;
    const d = SimMath.hypot(dx, dy);
    if (d > THERE && time < m.next) {
      m.heading.x = dx / d;
      m.heading.y = dy / d;
      return m.heading;
    }
    m.to = null;
    m.next = time + MILL_THINK;
  }
  m.heading.x = 0;
  m.heading.y = 0;
  if (time < m.next) return m.heading;
  if (simRandom() < MILL_STEP) {
    const off = millOffset();
    m.to = { x: e.x + off.x, y: e.y + off.y };
    m.next = time + GIVE_UP;
    return mill(m, e, time);
  }
  m.next = time + MILL_THINK;
  return m.heading;
}
