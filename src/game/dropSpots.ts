// Where a dead monster's drops land (HOR-4955). D2 1.14d lays each drop at the first spot round the body, in square
// rings growing outward, that no wall, scenery or other item stands on: a pack's loot lies apart rather than in a heap,
// each name readable. Here the rings are the floor's ellipses about the body, a drop's width apart, and what blocks
// is the scenery (World.clearOfProps) and what already lies there, gems aside.
import { SimMath } from './simMath.ts';
import type { Pickup, World } from './types.ts';

/** Px between two drops' spots across the screen (the floor's ellipse: half as much up and down). */
export const DROP_SPACE = 24;
/** Rings searched round the body; past them a drop lies where it fell. */
const RINGS = 5;
/** The floor's ellipse: a subtile is 16 px across the screen and 8 down. */
const SQUASH = 0.5;
/** Px of room a drop keeps from the scenery (pickups.ts DROP_ROOM). */
const ROOM = 4;

/** Each ring's spots about (0, 0): the body's own first, then 6 more on each ring out, half a step turned each ring. */
export const DROP_RING: readonly { x: number; y: number }[] = [
  { x: 0, y: 0 },
  ...Array.from({ length: RINGS }, (_, r) => {
    const ring = r + 1;
    const count = 6 * ring;
    return Array.from({ length: count }, (_, i) => {
      const angle = ((i + (ring % 2) / 2) / count) * Math.PI * 2;
      return { x: Math.round(SimMath.cos(angle) * ring * DROP_SPACE), y: Math.round(SimMath.sin(angle) * ring * DROP_SPACE * SQUASH) };
    });
  }).flat(),
];

/** Whether a drop already lies within DROP_SPACE of (x, y). Gems aren't loot to read, and fold into each other. */
function taken(pickups: readonly Pickup[], x: number, y: number) {
  for (const p of pickups) {
    if (p.dead || p.kind === 'xp') continue;
    if (SimMath.hypot(p.x - x, (p.y - y) / SQUASH) < DROP_SPACE) return true;
  }
  return false;
}

/**
 * The first free spot round (x, y) for the next drop: nothing lying within DROP_SPACE, no scenery on it. Where every
 * spot is taken, (x, y) itself, and the drop is laid clear of the scenery as ever (pickups.ts addPickup).
 */
export function dropSpot(world: Pick<World, 'pickups' | 'clearOfProps'>, x: number, y: number) {
  for (const at of DROP_RING) {
    const sx = x + at.x;
    const sy = y + at.y;
    if (taken(world.pickups, sx, sy)) continue;
    const open = world.clearOfProps?.(sx, sy, ROOM);
    if (open && (open.x !== sx || open.y !== sy)) continue;
    return { x: sx, y: sy };
  }
  return { x, y };
}
