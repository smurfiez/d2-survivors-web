// What a lockstep run plays of the items' art loaded up front where a picture failed (HOR-8157): items.json's numbers
// (ItemArt.sheets), each made once. Apart from itemArt.ts so the simulation's modules (effects.ts, enemies.ts) reach it
// without itemArt.ts's imports (items.ts and the rest), which they're imported by.
import { Texture } from 'pixi.js';
import type { Flippy, FloorPickup, ItemArt } from './itemArt.ts';
import type { Anim, AnimSet, SheetInfo } from './sprites.ts';

/** Stand-ins made once, by the art they stand in for. */
const standIns = new WeakMap<ItemArt, Map<string, Flippy | AnimSet>>();

function made<T extends Flippy | AnimSet>(art: ItemArt, key: string, make: () => T): T {
  let kept = standIns.get(art);
  if (!kept) standIns.set(art, (kept = new Map()));
  let value = kept.get(key) as T | undefined;
  if (!value) kept.set(key, (value = make()));
  return value;
}

/** `info`'s numbers as an animation, every frame `frame`, as sprites.ts loadAnim cuts its picture. */
function numbersOf(info: SheetInfo, frame: Texture): Anim {
  return {
    frames: Array.from({ length: info.directions }, () => Array.from({ length: info.framesPerDirection }, () => frame)),
    directions: info.directions,
    framesPerDirection: info.framesPerDirection,
    anchorX: info.originX / info.frameWidth,
    anchorY: info.originY / info.frameHeight,
    ...(info.fps && { fps: info.fps }),
  };
}

/**
 * A floor pickup's fall as what plays reads it in a lockstep run (HOR-8157): its picture's where it came, else
 * items.json's numbers drawn with `placeholder` (the shape it lies as without art). A page whose pickup failed at load
 * (orRetried tries again later) dropped its gold and potions with no fall, to pick up at once, and parted from its
 * replay, which has them all. Null where items.json has none.
 */
export function playedPickup(art: ItemArt | null, kind: FloorPickup, placeholder: Texture): Flippy | null {
  if (!art) return null;
  const drawn = art.pickups[kind];
  if (drawn) return drawn;
  const info = art.sheets?.pickups[kind];
  return info ? made(art, `pickup ${kind}`, () => ({ anim: { ...numbersOf(info, placeholder), anchorX: 0.5, anchorY: 0.5 }, restTop: info.restTop })) : null;
}

/**
 * An object's modes (a barrel's, an urn's, a chest's) as what plays reads them in a lockstep run (HOR-8157): its
 * pictures' where they came, else items.json's numbers drawing nothing. A page whose object failed at load broke its
 * barrels and opened its chests with no body left (`world.corpses`, which the checksum counts) and laid its chests with
 * no fall. Null where items.json has none.
 */
export function playedObject(art: ItemArt | null, key: string): AnimSet | null {
  if (!art) return null;
  const drawn = art.objects[key];
  if (drawn) return drawn;
  const modes = art.sheets?.objects[key];
  return modes ? made(art, `object ${key}`, () => Object.fromEntries(Object.entries(modes).map(([mode, info]) => [mode, numbersOf(info, Texture.EMPTY)])) as AnimSet) : null;
}
