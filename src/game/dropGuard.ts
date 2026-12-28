// Dropping gear on the ground in a run (HOR-213), kept apart from the DOM and Pixi so it can be tested on its own.

/**
 * How far past its pickup reach the hero has to get from gear she dropped before walking onto it picks it up again: as
 * in D2, a dropped item isn't snatched straight back up from under her feet. D2 picks up only on a click, as a click
 * here does at once (pickups.ts floorItemAt, HOR-998); a walk onto it does too, so she has to have left it: about a
 * second and a half of walking at the base pace (player.ts BASE_SPEED). It was 24, a third of a second, and a hero kiting about the field walked straight back onto what she
 * had just dropped (HOR-692, HOR-639).
 */
export const LEAVE_REACH = 200;

/**
 * How far past its pickup reach the hero has to step off gear she was told has no room before stepping back onto it
 * tells her again (HOR-998). D2's hero says "I can't carry any more" at each try to pick it up; here a step onto it is
 * the try, so standing on it says it once rather than every frame, and a step off and back says it again. The item
 * audit had her told once a run for each item, and a full bag read as gear that couldn't be picked up.
 */
export const STEP_OFF = 12;

/**
 * Whether to say the bag is full for gear `d` away it has no room for, with `reach` a walk onto it's: once a step onto
 * it, or at a click on it (`clicked`), D2's try. `tell` says it and is false when the cooldown held it back, so it's
 * tried again the next frame. Returns whether it was said.
 */
export function stepOnFull(p: { told?: boolean }, d: number, reach: number, clicked: boolean, tell: () => boolean) {
  if (d >= reach) {
    if (d > reach + STEP_OFF) p.told = false;
    return false;
  }
  if (p.told && !clicked) return false;
  const said = tell();
  if (said) p.told = true;
  return said;
}

/**
 * Whether gear on the floor `d` away is picked up, with `reach` the distance a walk onto it takes. Gear the hero
 * dropped (`dropped`) waits until she has left it, at `reach` + LEAVE_REACH, which clears the mark: from then on it's
 * picked up as any other.
 */
export function walkedOnto(p: { dropped: boolean }, d: number, reach: number) {
  if (p.dropped) {
    if (d > reach + LEAVE_REACH) p.dropped = false;
    return false;
  }
  return d < reach;
}

/**
 * What a click or tap outside the panels does with `item` in hand: a mouse drops it at once, as D2's does. A finger
 * asks first ("Drop <name>?"), so a stray tap doesn't lose a good item: the item `asked` about, if the last tap outside
 * asked, is dropped by the next one.
 */
export function dropTap(item: object, touch: boolean, asked: object | null): 'drop' | 'ask' {
  return !touch || asked === item ? 'drop' : 'ask';
}

/**
 * What putting down the item in hand outside the panels does (HOR-213, HOR-1271, HOR-1301): on a run's ground
 * (`ground`) it falls at the hero's feet; anywhere else Wirt's Leg or a Horadric Codex (`leg`: HOR-2939) is let go of
 * and gone, and anything else stays in the hand. The camp has no ground for it: its floor shows no items and picks none up,
 * so an item laid on it was lost unseen.
 */
export function heldDrop(ground: boolean, leg: boolean): 'ground' | 'discard' | null {
  if (ground) return 'ground';
  return leg ? 'discard' : null;
}
