// The pad's focus between a screen's targets (HOR-511): which one a D-pad or stick step lands on. Pure, on rectangles,
// so it's tested without a page (tests/padFocus.test.ts); padFocus.ts gathers the rectangles from the screen.
import type { Direction } from './gamepad.ts';

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const STEP: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** How much more a step's sideways distance weighs than its distance ahead: rows and columns hold. */
const ACROSS = 3;

function centre(r: Rect) {
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * The target a step from `from` lands on: of those ahead of it in the step's direction, the one nearest along it, with
 * the distance across weighed ACROSS times, so a step right stays on its row when the row goes on. Ahead means past
 * `from`'s edge, not just its centre: in a grid of cells, a step never lands on a cell beside the one it left. -1 when
 * nothing lies that way (focus stays put, as at the end of a menu).
 */
export function nextTarget(rects: readonly Rect[], from: Rect, direction: Direction): number {
  const step = STEP[direction];
  const at = centre(from);
  let best = -1;
  let bestScore = Infinity;
  rects.forEach((r, i) => {
    const c = centre(r);
    const dx = c.x - at.x;
    const dy = c.y - at.y;
    const ahead = dx * step.x + dy * step.y;
    // Its near edge past ours, or at least its centre well past ours where the two overlap (nested, odd sizes).
    const nearEdge = step.x > 0 ? r.left - (from.left + from.width) : step.x < 0 ? from.left - (r.left + r.width) : step.y > 0 ? r.top - (from.top + from.height) : from.top - (r.top + r.height);
    if (ahead <= 1 || (nearEdge < -1 && ahead < (step.x ? from.width : from.height) / 2)) return;
    // How far off the line of travel it lies: little where the two overlap across it, its whole offset where they don't.
    const offset = Math.abs(step.x ? dy : dx);
    const overlap = step.x ? overlapOf(from.top, from.height, r.top, r.height) : overlapOf(from.left, from.width, r.left, r.width);
    const across = overlap > 1 ? offset * 0.2 : offset;
    const score = Math.max(0, nearEdge) + ahead * 0.25 + across * ACROSS;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** How much two spans on one axis overlap (0 where they don't). */
function overlapOf(a: number, aSize: number, b: number, bSize: number) {
  return Math.max(0, Math.min(a + aSize, b + bSize) - Math.max(a, b));
}

/** The target nearest a point: where focus goes back to when the one it was on is redrawn or gone. */
export function nearestTarget(rects: readonly Rect[], x: number, y: number): number {
  let best = -1;
  let bestDistance = Infinity;
  rects.forEach((r, i) => {
    const dx = Math.max(r.left - x, 0, x - (r.left + r.width));
    const dy = Math.max(r.top - y, 0, y - (r.top + r.height));
    const d = Math.hypot(dx, dy);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  });
  return best;
}
