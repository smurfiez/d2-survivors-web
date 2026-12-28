import type { PropArt } from './scenery.ts';

/**
 * What the hero walks behind goes see-through, so you never lose sight of yourself (HOR-1258): any piece of scenery
 * standing up from the floor and drawn over her, a rock or a bush as much as a tree, an act's braziers and torches and
 * its shrines, while its drawn box covers her middle, and a preset room's walls and roofs, tiles side by side, while one
 * covers any of her. Flat pieces (bones, corpses, a room's floor) lie under her and never do.
 *
 * It went by height before: only what stood more than 140 above its feet faded, so Stony Field's rocks (118-123) and
 * its boulder (140) never did, and a clump of them hid her. Her middle rather than a share of her: in a clump each rock
 * covers part of her, and together they hide her. Measured on the extracted art (every set's own layout, each piece's
 * pixels, every class's poses): where scenery hides half of her or more, she's left mostly hidden at 0.3% of the spots,
 * against 14% before (Stony Field: none, against 40%), and fewer of the fades are of a piece that hardly covers her
 * (11%, against 14%).
 */

/** What a piece fades to while it covers her. */
export const SEE_THROUGH = 0.55;
/** Her middle, this far over her feet: half the height of D2's heroes, about 67 px on their sheets. */
export const HERO_MIDDLE = 35;
/** A piece's art is trimmed to its pixels but rounded off: its box is taken this share of its width in at the sides... */
const INSET_SIDES = 0.05;
/** ...and this share of its height over its feet down from the top. */
const INSET_TOP = 0.1;
/**
 * Her body's core, round her feet: 90% of her pixels lie within 17 px of her across and 2-60 px over her feet on D2's
 * sheets. A preset room's walls and roofs are tiles laid edge to edge, their art filling them, and her middle can fall
 * on the seam between two, each hiding half of her: a tile over any of her core covers her.
 */
const CORE_ACROSS = 12;
const CORE_TOP = 58;
const CORE_BOTTOM = 8;
/** The share of the way to its target a piece's see-through moves each frame. */
const EASE = 0.2;

/** How a piece is drawn round its feet. */
export type Drawn = Pick<PropArt, 'width' | 'height' | 'anchorX' | 'anchorY'>;

/**
 * Whether a standing piece with its feet at (x, y), drawn in the world's order at z (its feet's y; a roof's lies further
 * down, so it's drawn over what stands under it), covers the hero standing at `hero`: she's behind it, so it's drawn
 * over her, and her middle is inside its drawn box, or for one of a room's `tiled` walls and roofs, any of her core.
 */
export function coversHero(prop: Drawn, x: number, y: number, z: number, hero: { x: number; y: number }, tiled = false) {
  if (hero.y >= z) return false;
  const left = x - prop.width * prop.anchorX;
  const right = left + prop.width;
  const up = prop.height * prop.anchorY;
  const bottom = y - up + prop.height;
  if (tiled) return left < hero.x + CORE_ACROSS && right > hero.x - CORE_ACROSS && y - up < hero.y - CORE_BOTTOM && bottom > hero.y - CORE_TOP;
  const middle = hero.y - HERO_MIDDLE;
  const inset = prop.width * INSET_SIDES;
  return hero.x > left + inset && hero.x < right - inset && middle > y - up * (1 - INSET_TOP) && middle < bottom;
}

/** A frame of a piece's see-through: on toward SEE_THROUGH while it covers her, back toward 1 once it doesn't. */
export function seeStep(see: number, covering: boolean) {
  const target = covering ? SEE_THROUGH : 1;
  const next = see + (target - see) * EASE;
  return Math.abs(target - next) < 0.005 ? target : next;
}
