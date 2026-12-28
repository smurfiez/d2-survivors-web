// The hero's weapon blows sound as D2's do (HOR-768): each swing of the weapon in hand, then its impact on the monster
// it lands on, both by the weapon's hit class (hitClass.ts: weapons.txt's, through audio.json `weapons`), or with no
// weapon in hand, the class's starting weapon's, which she holds then (attack.ts heroHitClass).
//
// A blow is the hero starting one of D2's weapon attacks (A1, A2, or the Barbarian's second hand, S3), whatever starts
// it: D2's Attack, a weapon skill's cast (Bash, Zeal, Jab) or its own blows (Double Swing, Frenzy). The swing plays
// D2's frames into it (no later than halfway through the blow), the impact as the first physical blow of the hero's
// own lands on a monster within her reach before the next begins. A skill's sound of its own plays as it did besides,
// as D2's does. A bow, a crossbow and a claw swing silent and land as their missile or skill sounds; a Druid in a
// wereform swings as the beast it is, unheard.
import { loadSounds, play } from './audio.ts';
import { BLOW_SOUNDS, impactKey, swingKey, type HitClass } from './hitClass.ts';
import type { Enemy, Player, World } from './types.ts';

const D2_FPS = 25;
/** The hero's attack modes a weapon swings in. */
const SWINGS = new Set(['A1', 'A2', 'S3']);
/** How far past her body and the monster's a blow of hers still counts as hers (attack.ts ATTACK_REACH and some). */
const REACH = 90;

interface Blows {
  /** The action the last frame saw, so a new one is told from one going on. */
  action: Player['action'];
  /** The hit class whose sounds were asked for. */
  loaded: HitClass | null;
  /** The blow under way, whose impact hasn't sounded yet. */
  pending: HitClass | null;
}

const blows = new WeakMap<World, Blows>();

/**
 * After the hero's animation is set for the frame (Game.animateCast): a weapon blow that has just begun swings, and
 * waits for its impact. `beast`: she's in a wereform. Fetches the hit class's two sounds when it changes.
 */
export function heroBlowSounds(world: World, hitClass: HitClass, dt: number, beast = false) {
  let s = blows.get(world);
  if (!s) blows.set(world, (s = { action: null, loaded: null, pending: null }));
  const sounds = BLOW_SOUNDS[hitClass];
  if (s.loaded !== hitClass) {
    s.loaded = hitClass;
    if (sounds.swing) loadSounds((key) => key === swingKey(hitClass) || key === impactKey(hitClass));
  }
  const { action } = world.player;
  if (action === s.action) return;
  s.action = action;
  s.pending = null;
  // A new action from its first frame: a whirl, which sets one each frame partway through its swing, isn't a new blow.
  if (!action || beast || !sounds.swing || !SWINGS.has(action.mode) || action.time > dt + 1e-6) return;
  play(swingKey(hitClass), { delay: Math.min(sounds.delay / D2_FPS, action.duration / 2) });
  s.pending = hitClass;
}

/** A physical blow of the hero's that isn't a missile's (strikes.ts strike()): the blow under way lands, once. */
export function heroBlowLands(world: World, e: Enemy) {
  const s = blows.get(world);
  if (!s?.pending) return;
  const { player } = world;
  if (Math.hypot(e.x - player.x, e.y - player.y) > player.radius + e.radius + REACH) return;
  play(impactKey(s.pending));
  s.pending = null;
}
