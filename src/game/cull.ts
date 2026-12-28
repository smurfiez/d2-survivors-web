// What lies off the screen isn't drawn (HOR-286). The floor keeps its loot for the whole act (HOR-226) and its bodies
// a while (HOR-199), monsters gather past the edges, missiles fly on past them, and a preset room is laid whole once its
// plot reaches the view (HOR-221). Late in an act half of the world layer lay off the screen: in one Act V sample 185 of
// 244 pickups, 59 of 127 bodies and 43 of 99 monsters, and in Act III up to 350 room pieces and missiles
// (tools/perf/longrun.ts). Pixi collected, batched and drew every one of them each frame: the frame grew with the time
// spent in the act and with what it had laid about.
//
// A burning zone's flames are a container of sprites: they're culled with it (HOR-350). In Act IV a Sorceress's fire
// walls left 20 of 48 zones well off the screen, drawn, each a break in the layer's batches.
//
// Only `renderable` is touched, never `visible`: the game uses `visible` for what a thing shows (a magic item's name
// near the hero, a burrowed monster), and a culled sprite keeps its place, its animation and its stack order.
import { Container, Sprite } from 'pixi.js';
import type { World } from './types.ts';

/** Slack past the screen's edge, in world units, so nothing pops in at its very edge. */
export const CULL_MARGIN = 32;

/** The view in world units, padded by a margin. */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Where the run's view centres, for the simulation: on the hero, or Tristram's eye where its map's edge holds it back
 * (HOR-1222, HOR-2032), worked out on the run's view (World.view, HOR-1650).
 */
export const viewCentre = (world: World) => world.view.eye ?? world.player;

/** Where the camera looks, for the drawing: the screen's eye (the camp's, Tristram's), else the hero. */
export const screenCentre = (world: World) => (world.screen ? (world.screen.eye ?? world.player) : viewCentre(world));

/** What the screen shows, padded by `margin`. */
export function viewBox(world: World, margin = CULL_MARGIN): Box {
  const view = world.screen ?? world.view;
  const { x, y } = screenCentre(world);
  return { left: x - view.halfW - margin, right: x + view.halfW + margin, top: y - view.halfH - margin, bottom: y + view.halfH + margin };
}

/** Whether a plain sprite at (x, y) in the layer may reach into `box`. */
function reaches(sprite: Sprite, x: number, y: number, box: Box) {
  // Each property read once, and Math.sqrt rather than Math.hypot: this runs for every sprite in the layer every frame,
  // and Math.hypot is about ten times the cost (HOR-350).
  const { texture, anchor, scale } = sprite;
  const ax = anchor.x;
  const ay = anchor.y;
  const w = texture.width * (ax > 0.5 ? ax : 1 - ax);
  const h = texture.height * (ay > 0.5 ? ay : 1 - ay);
  const sx = Math.abs(scale.x);
  const sy = Math.abs(scale.y);
  const reach = Math.sqrt(w * w + h * h) * (sx > sy ? sx : sy);
  return x + reach >= box.left && x - reach <= box.right && y + reach >= box.top && y - reach <= box.bottom;
}

/** A plain sprite with nothing under it. */
const leaf = (o: Container): o is Sprite => o instanceof Sprite && o.children.length === 0;

/**
 * Whether a sprite may reach into `box`: a circle round its position as far as the farthest corner of its texture from
 * its anchor, at its scale, so a turned missile or a mirrored monster is never cut. A plain container of such sprites,
 * unscaled and unturned (a fire's flames, HOR-350), may if any of them may. Anything else (a Graphics, a sprite with
 * children, a container turned or scaled) counts as on screen.
 */
export function mayShow(child: Container, box: Box) {
  if (child instanceof Sprite) return child.children.length > 0 || reaches(child, child.x, child.y, box);
  const kids = child.children;
  if (kids.length === 0 || child.constructor !== Container) return true;
  if (child.rotation !== 0 || child.scale.x !== 1 || child.scale.y !== 1 || child.pivot.x !== 0 || child.pivot.y !== 0 || child.skew.x !== 0 || child.skew.y !== 0) return true;
  const { x, y } = child;
  for (const kid of kids) {
    if (!leaf(kid) || reaches(kid, x + kid.x, y + kid.y, box)) return true;
  }
  return false;
}

/** Draws only what may reach into the view, of everything in the world layer and the floor's names; called each frame before the draw. */
export function cullWorld(world: World, margin = CULL_MARGIN) {
  const box = viewBox(world, margin);
  // Pixi's setter marks the layer for rebuilding only when it changes.
  for (const child of world.layer.children) child.renderable = mayShow(child, box);
  // And the floor's names, in a container of their own (HOR-968).
  for (const child of world.labels?.children ?? []) child.renderable = mayShow(child, box);
}
