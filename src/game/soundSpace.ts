/**
 * Where a sound is heard from, as D2 1.14d places it (HOR-4947): panned by its offset from the hero and faded with
 * distance. The world's units are D2's screen pixels (the view is D2's 800 × 600, a floor tile 160 × 80), so D2's own
 * numbers hold as they are.
 */

/** A point in the world: a monster, a missile, an object, or any `{ x, y }`, read each time the sound is placed. */
export interface Spot {
  x: number;
  y: number;
}

/**
 * sounds.txt Falloff (0–4) → the distance a sound starts to fade at and the distance it's gone by. D2 fades it
 * linearly between the two, and never starts one past its farthest. 4 never fades. A sound with no Falloff (an older
 * extraction's) is 1, D2's own default.
 */
export const FALLOFF: readonly (readonly [number, number])[] = [
  [60, 400],
  [60, 700],
  [200, 1000],
  [400, 1500],
  [Infinity, Infinity],
];
export const DEFAULT_FALLOFF = 1;

/** D2 pans a sound all the way to one side at this sideways offset: half its 800-pixel screen. */
export const FULL_PAN = 400;
/**
 * D2's 2D mixer also softens a sound as it would on a real stage: as if heard from this far above the floor, it falls
 * off with the inverse of its distance (6 dB each doubling), 1 at the hero and about 0.85 at the screen's side.
 */
export const LISTENER_HEIGHT = 640;
/**
 * The hero's own sounds rank this much higher than sounds.txt's Priority says, as D2 ranks the player's unit's, held
 * to D2's highest (255): D2 keeps the sum in a byte, so its own 255s wrap round to the lowest.
 */
export const HERO_PRIORITY = 80;
export const TOP_PRIORITY = 255;

/** A sound's rank for a voice: sounds.txt's Priority, the hero's own raised by HERO_PRIORITY (heroSound). */
export function rankOf(priority: number | undefined, heroSound: boolean) {
  return Math.min(TOP_PRIORITY, (priority ?? 0) + (heroSound ? HERO_PRIORITY : 0));
}

/**
 * The distance D2 measures a sound at: on the floor, so the screen's vertical offset counts twice (the isometric
 * floor is drawn at half its height).
 */
export function floorDistance(dx: number, dy: number) {
  return Math.hypot(dx, 2 * dy);
}

/**
 * How a sound `dx`, `dy` from the hero plays: its gain (D2's linear fade between its Falloff limits, times the stage's
 * roll-off) and its pan (-1 left to 1 right); null past its Falloff's farthest, where D2 never plays it.
 */
export function placeSound(dx: number, dy: number, falloff = DEFAULT_FALLOFF): { gain: number; pan: number; distance: number } | null {
  const distance = floorDistance(dx, dy);
  const [near, far] = FALLOFF[falloff] ?? FALLOFF[DEFAULT_FALLOFF];
  if (distance > far) return null;
  const fade = distance <= near ? 1 : (far - distance) / (far - near);
  const rolloff = 1 / Math.hypot(1, distance / LISTENER_HEIGHT);
  return { gain: fade * rolloff, pan: Math.max(-1, Math.min(1, dx / FULL_PAN)), distance };
}

/** A sound playing or wanting to, as voices are ranked: sounds.txt's Priority (the hero's raised), then how near. */
export interface Ranked {
  priority: number;
  distance: number;
}

/**
 * Whether `a` outranks `b` for a voice: the higher Priority, then the nearer, as D2 sorts its channels. A tie
 * outranks nothing, so a sound playing keeps its voice against an equal newcomer.
 */
export function outranks(a: Ranked, b: Ranked) {
  return a.priority !== b.priority ? a.priority > b.priority : a.distance < b.distance;
}

/** The lowest-ranked of `voices`, which a newcomer that outranks it takes the voice from; undefined for none. */
export function weakest<T extends Ranked>(voices: Iterable<T>): T | undefined {
  let worst: T | undefined;
  for (const voice of voices) if (!worst || outranks(worst, voice)) worst = voice;
  return worst;
}
