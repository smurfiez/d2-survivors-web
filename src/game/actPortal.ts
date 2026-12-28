// The way on after an act boss falls (HOR-132, HOR-409, HOR-489): D2's beat while its death plays out and the field
// falls quiet, then the red portal opens a few strides from where it fell, away from its loot, and waits for the hero
// to go in, as D2's red portals do: a click or tap on it, the pad's interact, or a second standing still in it (HOR-3782, HOR-4616). The act's blacksmith stands beside it (smith.ts). The field doesn't come on again:
// the act's end is a breather, its monsters falling in a short wave that leaves only their experience (stage.ts). A long
// backstop takes the hero on if she never walks in, shown as the control panel's stamina bar running out and the last
// seconds counted down. Pure, for the tests; Game.ts waitForPortal plays it.
import { SimMath } from './simMath.ts';

/** D2's pause before the way on: the boss's death plays out and its loot lands while the act empties. */
export const PORTAL_DELAY = 4.5;
/** It takes no one for this long once it has opened (HOR-489): its 15 opening frames and a moment to see it. */
export const PORTAL_OPENING = 1.5;
/** How long the open portal waits before it takes the hero anyway: time to pick up the floor and then some. */
export const PORTAL_BACKSTOP = 90;
/** The backstop's last seconds, counted down on the banner. */
export const PORTAL_COUNTDOWN = 5;
/**
 * Standing in a red portal this long takes her through uncalled (HOR-3782), its fill shown round its foot (portal.ts):
 * a step through it, or a tap meant for the loot beside it, no longer ends the act.
 */
export const PORTAL_DWELL = 1;

/** Her way into a red portal (HOR-3782): called or not, and how long she has stood in it uncalled (seconds). */
export interface PortalEntry {
  /** A click or tap on it, or the pad's interact: she goes through as she reaches it, as D2's portal clicked. */
  called: boolean;
  stood: number;
  /** Left standing where the smith's window found her as it closed (heldEntry, HOR-4924): no stood time till she moves. */
  held?: boolean;
}

/**
 * Whether she goes through a red portal this frame (HOR-3782, HOR-4331: a step into it took her, and the floor's finds
 * stayed behind): in it (`inPortal`) once called, or after standing still in it (`still`) PORTAL_DWELL; walking in it
 * adds nothing, stepping out empties what she stood. D2's portal takes a hero only when clicked; the dwell is for keys,
 * a pad's stick and a finger that walk rather than click (HOR-4616: only still time counts, so the place she stands in
 * can be the whole gate as drawn and a walk across it, however slow, still takes no one). Held (heldEntry), standing
 * counts from her next stop.
 */
export function portalEntry(entry: PortalEntry, inPortal: boolean, still: boolean, dt: number): boolean {
  if (!still) entry.held = false;
  if (!inPortal) {
    entry.stood = 0;
    return false;
  }
  if (entry.called) return true;
  if (still && !entry.held) entry.stood += dt;
  return entry.stood >= PORTAL_DWELL;
}

/**
 * The act's smith's window closed (HOR-4924): she stays where it found her. Walking up to a smith who stands up the
 * screen from the portal stops her feet on its gate (HOR-4616 counts all of it), and standing on after Esc took her
 * through a second later, the floor's finds left behind. So the window's close takes back a call to the portal and
 * empties the fill, and the portal counts her standing only once she has moved: a step, a click or the pad's interact.
 */
export function heldEntry(entry: PortalEntry) {
  entry.called = false;
  entry.stood = 0;
  entry.held = true;
}

/**
 * What a hero told once a session how to go through a red portal reads (HOR-4616): she walked into one and out again
 * uncalled, as keys players did after HOR-3782, when a step into it still took her. By how she's played.
 */
/** The blue Town Portal's label at an endgame level's end (HOR-8286, exitPortals.ts), the same in every mode: home with everything carried. */
export const TOWN_PORTAL_LABEL = 'Town Portal · leave with everything';

export const PORTAL_HINT = {
  keys: 'Stand still in the portal a moment, or click it, to go through',
  touch: 'Stand still in the portal a moment, or tap it, to go through',
  pad: 'Stand still in the portal a moment, or press interact, to go through',
} as const;

/** A subtile of D2's floor along either of its axes: 16 px across the screen and 8 down (sprites.ts floorSpeed). */
const SUBTILE_AXIS = 16;

/** Subtiles of D2's floor between two points `dx`, `dy` world units apart: down the screen counts twice across. */
export const floorDistance = (dx: number, dy: number) => SimMath.hypot(dy + dx / 2, dy - dx / 2) / SUBTILE_AXIS;

/**
 * A stride of D2's run, in subtiles: the hero runs 9 subtiles a second, a cycle of her run's 8 frames at 16 fps two
 * strides, so a stride is 2.25 subtiles (about 51 px across the screen).
 */
export const STRIDE = 2.25;
/** The portal opens this many strides from where the boss fell (HOR-489): the loot pile and the exit apart. */
export const PORTAL_STRIDES = 4.5;
/**
 * The smith stands this many strides beside it (smith.ts), off the hero's way in: far enough that a click meant for her
 * doesn't end in the portal (HOR-1046).
 */
export const SMITH_STRIDES = 4;
/** Nothing of the boss's loot lies within this many strides of the portal or the smith. */
const LOOT_CLEAR = 2;
/** The portal opens this far from the hero, so it isn't entered the moment it appears (portal.ts CLEARANCE). */
const HERO_CLEAR = 70;
/** And this far inside the screen's edges round the hero, so it's always in sight (portal.ts's). */
const MARGIN_X = 60;
const MARGIN_TOP = 110;
const MARGIN_BOTTOM = 40;

export interface Spot {
  x: number;
  y: number;
}

/** What the hero sees: where she stands (the view's centre) and its half sizes in world units. */
export interface ViewAround extends Spot {
  halfW: number;
  halfH: number;
}

/** A screen offset `strides` of D2's floor long, at `angle` on the screen. */
function along(angle: number, strides: number): Spot {
  const ux = SimMath.cos(angle);
  const uy = SimMath.sin(angle);
  const px = (strides * STRIDE) / floorDistance(ux, uy);
  return { x: ux * px, y: uy * px };
}

/** Whether `spot` is in sight, inside the screen's margins round the hero. */
export function inSight(spot: Spot, view: ViewAround) {
  return (
    spot.x >= view.x - view.halfW + MARGIN_X &&
    spot.x <= view.x + view.halfW - MARGIN_X &&
    spot.y >= view.y - view.halfH + MARGIN_TOP &&
    spot.y <= view.y + view.halfH - MARGIN_BOTTOM
  );
}

/** Whether nothing in `loot` lies within LOOT_CLEAR strides of `spot`. */
const clearOfLoot = (spot: Spot, loot: readonly Spot[]) => loot.every((l) => floorDistance(spot.x - l.x, spot.y - l.y) >= LOOT_CLEAR * STRIDE);

/** The turns tried from a first direction, nearest first: 0, then ±20°, ±40°... round to 180°. */
const TURNS = [0, ...Array.from({ length: 9 }, (_, i) => [(i + 1) * 20, -(i + 1) * 20]).flat()].map((d) => (d * Math.PI) / 180);

/**
 * Where the portal opens (HOR-489): PORTAL_STRIDES from where the boss fell (`fell`), on the side away from his loot
 * (`loot`, its middle through his body and on), in sight and not on the hero. Turned as little as it takes when that
 * side is off the screen or on her; with no loot, up and to the right of him, as it opened before. Pure, so the boss's
 * drops (combat.ts: the chest at (0, 12), gold at (16, 0), the items at (-16, 0) and (-28, 12)) and the exit are two
 * clear places wherever he fell.
 */
export function portalSpot(fell: Spot, loot: readonly Spot[], view: ViewAround): Spot {
  const mid = loot.length ? { x: loot.reduce((s, l) => s + l.x, 0) / loot.length, y: loot.reduce((s, l) => s + l.y, 0) / loot.length } : null;
  const away = mid && SimMath.hypot(fell.x - mid.x, fell.y - mid.y) > 1 ? SimMath.atan2(fell.y - mid.y, fell.x - mid.x) : SimMath.atan2(-60, 30);
  const at = (angle: number) => {
    const v = along(angle, PORTAL_STRIDES);
    return { x: fell.x + v.x, y: fell.y + v.y };
  };
  for (const turn of TURNS) {
    const spot = at(away + turn);
    if (inSight(spot, view) && clearOfLoot(spot, loot) && SimMath.hypot(spot.x - view.x, spot.y - view.y) >= HERO_CLEAR) return spot;
  }
  // Nowhere a full PORTAL_STRIDES off is in sight (he fell at the screen's edge): the way away, pulled into view.
  const spot = at(away);
  return {
    x: Math.min(view.x + view.halfW - MARGIN_X, Math.max(view.x - view.halfW + MARGIN_X, spot.x)),
    y: Math.min(view.y + view.halfH - MARGIN_BOTTOM, Math.max(view.y - view.halfH + MARGIN_TOP, spot.y)),
  };
}

/**
 * Where the act's smith stands (HOR-489, smith.ts): SMITH_STRIDES beside the portal, square to the way from the boss's
 * body to it, on the side further from the hero's straight way in, so walking to the portal doesn't walk her up to the
 * smith; clear of the loot and in sight where either side is.
 */
export function smithSpot(portal: Spot, fell: Spot, loot: readonly Spot[], view: ViewAround): Spot {
  const out = SimMath.atan2(portal.y - fell.y, portal.x - fell.x);
  const sides = [out + Math.PI / 2, out - Math.PI / 2].map((angle) => {
    const v = along(angle, SMITH_STRIDES);
    return { x: portal.x + v.x, y: portal.y + v.y };
  });
  const offPath = (s: Spot) => distanceToSegment(s, view, portal);
  const fits = sides.filter((s) => inSight(s, view) && clearOfLoot(s, loot));
  // Both sides as far off her way in (she stands where he fell): the one up the screen, on purpose, where the engine's
  // last bit of rounding used to pick it (HOR-7085: the same side on every machine and in a replay).
  const pick = (list: Spot[]) =>
    list.reduce((a, b) => {
      const further = offPath(b) - offPath(a);
      return further > SIDE_TIE || (further >= -SIDE_TIE && b.y < a.y) ? b : a;
    });
  return pick(fits.length ? fits : sides);
}

/** Where the act's end pile keeps off the portal's foot (HOR-8004): its walk-in reach and her body, and some. */
const PILE_OFF_FOOT = 48;
/** How far above a floor spot a piece of gear's look reaches (HOR-8004): a spot whose look would stand on the gate's picture is off. */
const PILE_LOOK = 24;
/** And off the smith's and Tyrael's feet (HOR-8004): loot under someone she'd walk up to is loot she can't see. */
const PILE_OFF_FEET = 40;

/**
 * Where the act's end pile may not put a piece (HOR-8004, pickups.ts pullEndPile): on the red portal's gate as drawn,
 * a finger's slack round it (a click or tap on loot over the gate picks the loot, HOR-3782), or by its foot, where a
 * walk to the loot is a walk into the portal; and by the feet of who stands beside it (the smith, Tyrael).
 */
export function offThePile(gate: Spot & { under(x: number, y: number, touch?: boolean): boolean }, standing: readonly Spot[]) {
  return (x: number, y: number) =>
    gate.under(x, y, true) ||
    gate.under(x, y - PILE_LOOK, true) ||
    SimMath.hypot(x - gate.x, y - gate.y) < PILE_OFF_FOOT ||
    standing.some((s) => SimMath.hypot(x - s.x, y - s.y) < PILE_OFF_FEET);
}

/** How much nearer to her way in one side of the portal may be and still count as far off as the other (smithSpot). */
const SIDE_TIE = 1e-6;

/**
 * How far apart the smith and Tyrael stand at least when both are by the portal (smithSpotBeside), a share of the
 * smith's SMITH_STRIDES from it: all of it, or in a screen's corner, where that leaves nowhere, three quarters, still
 * enough that walking up to either never comes within reach of the other.
 */
export const BESIDE_APART = { wanted: 1, least: 0.75 };

/**
 * Where the smith stands when Tyrael stands by the portal too (HOR-3375, after Baal with all ten shards, tyrael.ts):
 * SMITH_STRIDES off the portal on its side away from him (`other`), turned as little as it takes to be in sight, clear
 * of the loot and the hero, and BESIDE_APART from him, so the two never overlap. In a screen's corner, over the loot
 * and a little nearer him; with nowhere that fits, the way away from him, pulled into view.
 */
export function smithSpotBeside(portal: Spot, other: Spot, loot: readonly Spot[], view: ViewAround): Spot {
  const away = SimMath.atan2(portal.y - other.y, portal.x - other.x);
  const at = (angle: number) => {
    const v = along(angle, SMITH_STRIDES);
    return { x: portal.x + v.x, y: portal.y + v.y };
  };
  const fits = (spot: Spot, strict: boolean) =>
    floorDistance(spot.x - other.x, spot.y - other.y) >= (strict ? BESIDE_APART.wanted : BESIDE_APART.least) * SMITH_STRIDES * STRIDE &&
    inSight(spot, view) &&
    (!strict || clearOfLoot(spot, loot)) &&
    SimMath.hypot(spot.x - view.x, spot.y - view.y) >= HERO_CLEAR;
  for (const strict of [true, false]) {
    for (const turn of TURNS) {
      const spot = at(away + turn);
      if (fits(spot, strict)) return spot;
    }
  }
  const spot = at(away);
  return {
    x: Math.min(view.x + view.halfW - MARGIN_X, Math.max(view.x - view.halfW + MARGIN_X, spot.x)),
    y: Math.min(view.y + view.halfH - MARGIN_BOTTOM, Math.max(view.y - view.halfH + MARGIN_TOP, spot.y)),
  };
}

/** How far `p` lies from the segment from `a` to `b`, in subtiles of the floor. */
function distanceToSegment(p: Spot, a: Spot, b: Spot) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return floorDistance(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** The field falls in a wave over this long once the act boss has (HOR-489, stage.ts), from where he fell outward. */
export const WAVE_SECONDS = 2;
/** World units from where he fell at which the wave reaches its last (about a screen's corner). */
const WAVE_REACH = 500;

/**
 * When a monster `distance` from where the boss fell falls in the wave, in seconds after him: the nearest first, the
 * furthest by WAVE_SECONDS, `jitter` (0-1) spreading each ring a little so they don't fall as one.
 */
export function waveDelay(distance: number, jitter = 0) {
  return Math.min(WAVE_SECONDS, (WAVE_SECONDS - 0.25) * Math.min(1, distance / WAVE_REACH) + 0.25 * jitter);
}

export type PortalStep =
  /** The beat before it opens. */
  | { kind: 'beat' }
  /** It opens this frame. */
  | { kind: 'open' }
  /** Open and waiting: `left` seconds of the backstop, `bar` its share left (1 as it opens, 0 as it takes her). */
  | { kind: 'wait'; left: number; bar: number }
  /** Through it: she walked in, or the backstop ran out. */
  | { kind: 'travel'; walked: boolean };

/**
 * Where the wait stands `since` seconds after the boss fell, the portal open `open` seconds (null before it opens),
 * the hero going through it this frame or not (`through`: portalEntry, HOR-3782). Without `backstop` (a Terror
 * tier's, HOR-2527: players stepped away and its 90 s took them past the boss's loot) it waits for her for good, as D2's
 * red portal does, its bar full.
 */
export function portalStep(since: number, open: number | null, through: boolean, backstop = true): PortalStep {
  if (open === null) return since < PORTAL_DELAY ? { kind: 'beat' } : { kind: 'open' };
  if (open >= PORTAL_OPENING && through) return { kind: 'travel', walked: true };
  if (!backstop) return { kind: 'wait', left: Infinity, bar: 1 };
  if (open >= PORTAL_BACKSTOP) return { kind: 'travel', walked: false };
  const left = PORTAL_BACKSTOP - open;
  return { kind: 'wait', left, bar: left / PORTAL_BACKSTOP };
}

/** The countdown second the banner shows `left` seconds before the backstop, or null before its last seconds. */
export function countdownSecond(left: number) {
  const second = Math.ceil(left);
  return second <= PORTAL_COUNTDOWN && second > 0 ? second : null;
}

/** D2's five towns, an act's each. */
export const TOWNS = ['Rogue Encampment', 'Lut Gholein', 'Kurast Docks', 'Pandemonium Fortress', 'Harrogath'] as const;

/**
 * Where an act boss falls: the act (0-4), in the Secret Cow Level or not, in a Terror tier or not (HOR-558), in Tristram
 * or not (HOR-1634: its end opens a portal as a boss's fall does).
 */
interface FallenIn {
  act: number;
  farm?: boolean;
  terror?: object | null;
  /** A run of The Siege (HOR-8155): its act bosses open its portals, and none is its last. */
  siege?: object | null;
  tristram?: boolean;
}

/**
 * Whether the boss that fell is the run's last (HOR-965): Baal (the Cow King in the Secret Cow Level isn't), or a Terror
 * tier's, the Cow tier's King too (HOR-551). His portal leads to his screen, not on. Tristram's end never is, a tier's
 * too (HOR-2230): its portal leads back to Act I.
 */
export const lastBoss = (fell: FallenIn) => !fell.tristram && !fell.siege && (!!fell.terror || (fell.act === TOWNS.length - 1 && !fell.farm));

/**
 * Where the act's portal leads, as the banner and the stamina bar's box name it: the next act, or out of the Secret Cow
 * Level the act it was opened in (HOR-375). The last boss's leads to his act's town (HOR-965), as Tyrael's after Baal
 * leads to Harrogath; out of the Moo Moo Farm, the Rogue Encampment.
 */
export function portalTo(fell: FallenIn, numerals: readonly string[]): string {
  if (lastBoss(fell)) return TOWNS[fell.farm ? 0 : Math.min(fell.act, TOWNS.length - 1)];
  return `Act ${numerals[fell.act + (fell.farm ? 0 : 1)]}`;
}
