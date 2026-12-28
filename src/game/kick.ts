// The hero kicks barrels and urns open as she walks into them, as D2's heroes do with their kick (mode KK), and the
// scenery's containers D2 opens for loot (scenery.ts updateContainers, HOR-1117).
// Skills, summons and monsters pass over props (combat.ts), so a kick is the only thing that breaks one.
import { warlockInstalled } from './classes/warlockInstalled.ts';
import { sumState } from './checksum.ts';
import { play } from './audio.ts';
import { breakProp } from './combat.ts';
import type { Enemy, World } from './types.ts';

/** D2 plays the hero's kick at 25 frames a second (animdata.d2 speed 256). */
const D2_FPS = 25;
/**
 * animdata.d2's <class>KK<weapon class> for each class: frames per direction and the frame its attack event lands on,
 * where the prop breaks. They're the same in every weapon class (the Druid's 1HS/2HS play slower; not modelled).
 */
const KICKS: Record<string, { frames: number; hit: number }> = {
  amazon: { frames: 12, hit: 5 },
  assassin: { frames: 13, hit: 4 },
  barbarian: { frames: 12, hit: 4 },
  druid: { frames: 12, hit: 5 },
  necromancer: { frames: 12, hit: 6 },
  paladin: { frames: 12, hit: 5 },
  sorceress: { frames: 12, hit: 6 },
  ...(warlockInstalled && { warlock: { frames: 12, hit: 6 } }), // D2R WKKK1HS
};
const DEFAULT_KICK = { frames: 12, hit: 5 };
/** A kick reaches this far past the hero's and the prop's bodies touching: a short step, like D2's melee range. */
const REACH = 10;

export interface Kick {
  target: Enemy;
  /** Seconds since it started. */
  time: number;
  /** When it lands (the hit frame) and when the animation is over. */
  hitAt: number;
  duration: number;
  landed: boolean;
}

const kicks = new WeakMap<World, Kick>();
sumState('kick', (world) => kicks.get(world));

/** The kick under way, if any. */
export function currentKick(world: World): Kick | null {
  return kicks.get(world) ?? null;
}

/**
 * Plays the kick under way (the prop breaks on its hit frame) and, once it's done, starts one at the nearest prop in
 * reach: one at a time, so a cluster of urns is kicked open one after another. `frames` is the hero's own kick
 * animation's length, when it has one. Returns the kick that just started, or null.
 */
export function updateKick(world: World, dt: number, frames?: number): Kick | null {
  const kick = kicks.get(world);
  if (kick) {
    kick.time += dt;
    if (!kick.landed && kick.time >= kick.hitAt) {
      kick.landed = true;
      if (!kick.target.dead) {
        play('kick');
        breakProp(world, kick.target);
      }
    }
    // A prop taken away before the kick landed (the recycler) ends it at once.
    if (kick.time < kick.duration && (kick.landed || !kick.target.dead)) return null;
    kicks.delete(world);
  }
  const target = propInReach(world);
  if (!target) return null;
  const d2 = KICKS[world.player.cls] ?? DEFAULT_KICK;
  const length = frames ?? d2.frames;
  const started: Kick = { target, time: 0, hitAt: Math.min(d2.hit, length - 1) / D2_FPS, duration: length / D2_FPS, landed: false };
  kicks.set(world, started);
  return started;
}

/** The nearest standing prop within a kick's reach of the hero. */
function propInReach(world: World) {
  const { player } = world;
  let best: Enemy | null = null;
  let bestD = Infinity;
  for (const e of world.enemies) {
    if (e.dead || e.rank !== 'breakable') continue;
    const reach = player.radius + e.radius + REACH;
    const d = (e.x - player.x) ** 2 + (e.y - player.y) ** 2;
    if (d <= reach * reach && d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}
