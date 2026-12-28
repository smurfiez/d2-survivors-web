import type { Save } from './meta.ts';

/**
 * Players came into the Rogue Encampment (HOR-1129) and took it for a dead end (HOR-1290): nothing named its one way
 * out, the waypoint, nor said that the heroes round the bonfire are theirs to play, and on a touch screen there's no
 * hover to find either. Until the waypoint is first taken, each arrival in the camp has one D2-style line naming both,
 * and the waypoint's name stays up over it, as D2 names what's under the cursor: no popup, nothing that holds the camp.
 */
export const CAMP_HINT = 'Click the waypoint to start a run, or a hero by the fire to play that hero';
export const CAMP_TOUCH_HINT = 'Tap the waypoint to start a run, or a hero by the fire to play that hero';

/** How long the line stays up (ms). */
export const CAMP_HINT_MS = 12000;

/**
 * How long the line rests once it's down before it comes again (ms), while the waypoint is off the screen and not yet
 * taken (HOR-2778): new players who walked to the camp's gate or bridge first had nothing left naming the way out.
 */
export const CAMP_HINT_AGAIN_MS = 20000;

/**
 * Whether the line comes again this frame (HOR-2778): the camp still names its way out (`due`, campHintDue), the
 * waypoint is off the screen, where its name over it can't be read (`seen`), and the line last showed `sinceShown` ms
 * ago, long enough to have been down CAMP_HINT_AGAIN_MS. Never a popup, nothing that holds the camp: the same line.
 */
export function campHintAgain(due: boolean, seen: boolean, sinceShown: number): boolean {
  return due && !seen && sinceShown >= CAMP_HINT_MS + CAMP_HINT_AGAIN_MS;
}

/** Whether `waypoint` lies on the screen: within the view's half sizes of where the camp's camera looks (camp.ts campEye). */
export function waypointInView(waypoint: { x: number; y: number } | null, eye: { x: number; y: number }, halfW: number, halfH: number): boolean {
  return !!waypoint && Math.abs(waypoint.x - eye.x) <= halfW && Math.abs(waypoint.y - eye.y) <= halfH;
}

/**
 * Whether the camp still names its way out, by its line and the waypoint's cue (campCue.ts): the waypoint has never
 * been taken in this save, and it has played no run. A save that has (a best time, `bestTimes`) knows the way though it
 * lacks the flag: one from before HOR-1290 put it there on 21 Oct, which a returning player still showed the new
 * player's arrows (the owner, 29 Oct: not for players who know how to play).
 */
export function campHintDue(save: Pick<Save, 'waypointFound' | 'bestTimes'>): boolean {
  return !save.waypointFound && !Object.values(save.bestTimes ?? {}).some((seconds) => seconds > 0);
}

/** The waypoint is taken: the way out is known, so the camp stops naming it (the caller writes the save). */
export function waypointFound(save: Save) {
  save.waypointFound = true;
}

/**
 * The Dark Wanderer by the bonfire (HOR-3538), named once a save as the waypoint is: the way between the two saves,
 * which nothing else says. Once the waypoint is known, so the camp never says two things at once.
 */
export const WANDERER_HINT = { softcore: 'The Dark Wanderer by the bonfire leads to Hardcore', hardcore: 'The Dark Wanderer by the bonfire leads back to Softcore' } as const;

/** Whether the camp names the Dark Wanderer on this arrival: the waypoint is known, and he hasn't been named yet. */
export function wandererHintDue(save: Save): boolean {
  return !campHintDue(save) && !save.wandererNamed;
}

/** He's been named (the caller writes the save). */
export function wandererNamed(save: Save) {
  save.wandererNamed = true;
}
