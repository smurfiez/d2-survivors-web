// How gear's +skills scale an evolution (HOR-387, kit.ts evolvedScale), handed in by skills.ts, which measures the
// bases on a plain hero that player.ts hands in. It imports nothing but types: kit.ts, skills.ts and player.ts all
// reach it, in whatever order they load.
import type { Player } from '../types.ts';
import type { ClassName } from './kit.ts';

/** Until skills.ts loads: what gear's +skills did to an evolution before HOR-387, +15% a level (kit.ts evolvedBoost). */
let scaleOf = (_id: string, level: number) => 1 + 0.15 * (level - 1);

/** skills.ts hands in its measure of the bases as it loads. */
export function useEvolvedScale(scale: (id: string, level: number) => number) {
  scaleOf = scale;
}

/** Evolution `id`'s scale at `level`, as skills.ts measures it. */
export function scaleOfEvolution(id: string, level: number) {
  return scaleOf(id, level);
}

let makeHero: ((cls: ClassName) => Player) | null = null;

/** player.ts hands in newPlayer as it loads: the bases are measured on a plain hero of their class. */
export function useHeroMaker(make: (cls: ClassName) => Player) {
  makeHero = make;
}

/** A plain hero of `cls`, or null before player.ts has loaded. */
export function plainHeroOf(cls: ClassName): Player | null {
  return makeHero?.(cls) ?? null;
}
