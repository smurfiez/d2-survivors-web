// A Lure (HOR-2581's skill modifier, the class balance of 26 Nov): a spot that draws the monsters around it in, every
// half second while it lasts. Grim Ward's Lure (barbarian.ts) set the law: its totem's reach grows 6 a level from 110,
// it draws from half again as far, 30 each pulse, and it stands seven tenths of the ward's 5 s + 0.5 s a level. The
// other classes' Lures (Attract's, Mind Blast's Compel, Conversion's Beacon, the Valkyrie's, Blizzard's Vortex, the
// Warlock's Summon Goatman's) draw by
// the same law at their own skill's level, gear's +skills in (a damage skill's cast takes its card level, so its Lure
// reads the raised one), so a gathered pack is every class's to hit, not the Barbarian's alone. The law grows with the
// hero's skill levels, never with the tier.
import { enemiesWithin, pull } from '../combat.ts';
import { schedule } from '../effects.ts';
import type { Enemy, World } from '../types.ts';
import { linear } from './kit.ts';

/** Grim Ward's reach at level `l` (barbarian.ts wardRadius): what a Lure draws from, half again as far. */
export const lureRadius = linear(110, 6);
/** How far a Lure draws from at level `l`: half again its reach, as Grim Ward's Lure draws. */
export const lureReach = (l: number) => lureRadius(l) * 1.5;
/** How long a Lure stands at level `l`: seven tenths of Grim Ward's 5 s + 0.5 s a level (barbarian.ts LURE_TIME). */
export const lureTime = (l: number) => linear(5, 0.5)(l) * 0.7;
/** What a Lure draws each monster in by, each pulse (barbarian.ts LURE_PULL). */
export const LURE_PULL = 30;
/** A Lure's pulse. */
export const LURE_PULSE = 0.5;

/** Until when each skill's Lure stands, by world (one at a time, as a totem stands). */
const standing = new WeakMap<World, Map<string, number>>();

/**
 * Draws the monsters within `reach` of `at` in toward it, every LURE_PULSE for `time` seconds. `at` is a spot, or a
 * function giving one each pulse (a unit that moves: the Valkyrie, a converted monster), null once it's gone. `takes`
 * narrows who's drawn. An act boss holds its ground (combat.ts pull). With `one`, a skill's Lure stands one at a time:
 * none is raised while its last stands, so a skill cast every second draws one pile, not a dozen pulling apart. Whether
 * it raised one.
 */
export function lureAt(world: World, at: { x: number; y: number } | (() => { x: number; y: number } | null), reach: number, time: number, takes?: (e: Enemy) => boolean, one?: string) {
  if (one) {
    const until = standing.get(world) ?? new Map<string, number>();
    standing.set(world, until);
    if ((until.get(one) ?? -Infinity) > world.time) return false;
    until.set(one, world.time + time);
  }
  for (let t = 0; t < time; t += LURE_PULSE) {
    schedule(world, t, () => {
      const spot = typeof at === 'function' ? at() : at;
      if (!spot) return;
      for (const e of enemiesWithin(world, spot.x, spot.y, reach)) if (!takes || takes(e)) pull(world, e, spot, LURE_PULL);
    });
  }
  return true;
}
