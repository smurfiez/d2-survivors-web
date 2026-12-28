// What takes a share of a hit on the hero before her life does (Player.absorbHit, combat.ts takeHit), each source by its
// own key: the Sorceress's Energy Shield (classes/sorceress.ts), the Necromancer's Bone Armor (classes/necromancer.ts)
// and the Druid's Cyclone Armor (classes/druid.ts, HOR-5085, which reads the hit's element), as gear's +skills can give
// any of them to any class (HOR-4164). Each takes its share of what the ones before it
// left, in the order they were first set. Blood Golem's Bloodbond goes in front of them all (necromancer.ts guardLife).
import type { Element, Player, World } from './types.ts';

type Absorb = NonNullable<Player['absorbHit']>;

const layers = new WeakMap<Player, Map<string, Absorb>>();

/** Every layer the hero has, each on what the ones before it left: what they took in all. */
export function absorbLayers(world: World, damage: number, element?: Element | null) {
  let taken = 0;
  for (const take of layers.get(world.player)?.values() ?? []) taken += take(world, damage - taken, element);
  return taken;
}

/** Player.absorbHit as `p`'s layers make it: absorbLayers, or unset with none. */
export const layered = (p: Player): Player['absorbHit'] => (layers.get(p)?.size ? absorbLayers : undefined);

/**
 * Sets `key`'s share of every hit on `p`, or with none takes it away. Player.absorbHit runs them all, unless something
 * stands in front of them (Bloodbond), which runs them itself.
 */
export function setAbsorb(p: Player, key: string, take?: Absorb) {
  let mine = layers.get(p);
  if (!mine) layers.set(p, (mine = new Map()));
  if (take) mine.set(key, take);
  else mine.delete(key);
  if (!p.absorbHit || p.absorbHit === absorbLayers) p.absorbHit = layered(p);
}
