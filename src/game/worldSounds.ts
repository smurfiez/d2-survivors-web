/**
 * The world's own sounds, as D2 1.14d plays them (HOR-4948), each placed where it comes from (audio.ts `at`, HOR-4947):
 * - a monster's idle sound (monsounds.txt Neutral) as it starts walking, now and then;
 * - the loops things play as long as they're there: a brazier's or torch's fire, flies (scenery-sounds.ts OBJECT_LOOPS),
 *   a monster's Init (a swarm's or mosquitoes' hum, a will-o'-wisp's, a fire golem's fire), one voice a loop at the
 *   nearest that has it (audio.ts holdLoops); an Init that doesn't loop plays once as the monster comes in;
 * - the Fallen's scream as one flees (monsounds.txt Flee).
 */
import { holdLoops, isLoop, isSilent, play } from './audio.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { monsterSound } from './enemies.ts';
import { minionsOf } from './minions.ts';
import { floorDistance, type Spot } from './soundSpace.ts';
import type { Enemy, World } from './types.ts';

const D2_FPS = 25;

/** D2 tries a monster's idle sound only within this distance of the hero (in D2's units, as soundSpace.ts measures). */
export const NEUTRAL_REACH = 700;
/** As it starts walking, a monster plays its idle sound on one roll in this many. */
export const NEUTRAL_ODDS = 16;
/** After any monster's idle sound (or a looping one's start), none for a random 30-90 frames. */
export const NEUTRAL_REST: readonly [number, number] = [30 / D2_FPS, 90 / D2_FPS];
/** A Fallen's scream comes 6-8 frames after it turns to flee, and none within 3 frames of the last. */
export const FLEE_DELAY: readonly [number, number] = [6 / D2_FPS, 8 / D2_FPS];
export const FLEE_GAP = 3 / D2_FPS;

/** What D2 checks before a monster's idle sound: all in seconds, but `distance` and the 0-1 `roll`. */
export interface NeutralTry {
  now: number;
  /** When the last idle sound of any monster played, and the rest drawn after it. */
  last: number;
  rest: number;
  /** When this monster's last played, and its monsounds.txt NeuTime. */
  own: number;
  neuTime: number;
  distance: number;
  roll: number;
}

/**
 * Whether a monster that starts walking plays its idle sound, by D2's rule: the rest after the last one is over, its
 * own NeuTime has passed since its last, it's within NEUTRAL_REACH of the hero, and one roll in NEUTRAL_ODDS. About
 * one voice at a time, whatever the horde.
 */
export function neutralDue(t: NeutralTry) {
  return t.now - t.last >= t.rest && t.now - t.own >= t.neuTime && t.distance <= NEUTRAL_REACH && t.roll * NEUTRAL_ODDS < 1;
}

/** The modes D2 counts as walking: a monster coming into one of them from another (or onto the field) starts walking. */
const WALKING = new Set(['walk', 'idle']);

/** A monster's monsounds.txt set, as enemies.ts monsterSound picks it: an elite's own, else its type's. */
const soundSet = (e: Enemy) => (e.rank === 'boss' || e.rank === 'champion' ? e.type.uniqueSound : e.type.sound);

export class WorldSounds {
  /** The last idle sound of any monster, and the rest drawn after it. */
  private lastNeutral = -Infinity;
  private rest = 0;
  private lastFlee = -Infinity;
  /** Each monster's mode last frame, and when it last played its idle sound. */
  private modes = new WeakMap<object, string>();
  private ownNeutral = new WeakMap<object, number>();
  /** Monsters and summons already on the field, whose Init has played. */
  private seen = new WeakSet<object>();

  /**
   * Each frame of a run: the monsters' idle sounds and Inits, and every loop the field holds (`props`: its braziers and
   * torches, scenery.ts loopingProps) at its nearest.
   */
  update(world: World, props: readonly (Spot & { loop: string })[]) {
    // A page with no sound (a replay's, HOR-7535) has none to time.
    if (isSilent()) return;
    const loops = new Map<string, Spot[]>();
    const hold = (key: string, at: Spot) => {
      const spots = loops.get(key);
      if (spots) spots.push(at);
      else loops.set(key, [at]);
    };
    for (const p of props) hold(p.loop, p);
    const { player } = world;
    for (const e of world.enemies) {
      if (e.dead) continue;
      const set = soundSet(e);
      if (!set) continue;
      const init = `mon.${set}.init`;
      if (isLoop(init)) hold(init, e);
      else if (!this.seen.has(e)) play(init, { at: e });
      this.seen.add(e);
      const was = this.modes.get(e);
      this.modes.set(e, e.mode);
      if (!WALKING.has(e.mode) || (was !== undefined && WALKING.has(was))) continue;
      const due = neutralDue({
        now: world.time,
        last: this.lastNeutral,
        rest: this.rest,
        own: this.ownNeutral.get(e) ?? -Infinity,
        neuTime: (e.type.soundTiming?.neutralTime ?? 0) / D2_FPS,
        distance: floorDistance(e.x - player.x, e.y - player.y),
        roll: cosmeticRandom(),
      });
      if (!due) continue;
      monsterSound(e, 'neutral');
      this.ownNeutral.set(e, world.time);
      this.lastNeutral = world.time;
      this.rest = NEUTRAL_REST[0] + cosmeticRandom() * (NEUTRAL_REST[1] - NEUTRAL_REST[0]);
    }
    for (const m of minionsOf(world)) {
      if (!m.def.sound) continue;
      const init = `${m.def.sound}.init`;
      if (isLoop(init)) hold(init, m);
      else if (!this.seen.has(m)) play(init, { at: m });
      this.seen.add(m);
    }
    holdLoops(loops);
  }

  /** A monster turning to flee (afflictions.ts scare): its scream, if its set has one (the Fallen's), as D2 times it. */
  fled(world: World, e: Enemy) {
    if (world.time - this.lastFlee <= FLEE_GAP) return;
    this.lastFlee = world.time;
    monsterSound(e, 'flee', { delay: FLEE_DELAY[0] + cosmeticRandom() * (FLEE_DELAY[1] - FLEE_DELAY[0]) });
  }
}

/** The run's world sounds: Game.ts updates them each frame, afflictions.ts tells them of a monster's flight. */
export const worldSounds = new WorldSounds();
