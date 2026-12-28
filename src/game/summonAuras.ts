// What the auras from her side do to her summons (HOR-3581), handed in by classes/paladin.ts as it loads and read by
// minions.ts; Spirit of Barbs on a struck summon (HOR-6270) and her gear's Heart of Wolverine (HOR-6161), handed in by
// classes/druid.ts, and her Frost Grump's (HOR-9101), by mercs/frostGrump.ts. It imports nothing but types: paladin.ts
// imports minions.ts, and either may load first, so neither can hold it for the other (scaleHook.ts's way); druid.ts the
// same.
import type { Enemy, World } from './types.ts';

export interface SummonAuras {
  /** The auras lifting a summon standing at `at`, by id (paladin.ts liftsAt). */
  at(world: World, at: { x: number; y: number }): Partial<Record<string, number>>;
  /** Defiance's Damage Reduced, in points: a percent of the crowd's hurt taken off, as the hero's (combat.ts physicalTaken). */
  defiance(level: number): number;
  /** Prayer's life a second. */
  prayer(level: number): number;
  /** Thorns' share of a blow sent back. */
  thorns(level: number): number;
  /** Fanaticism's attack speed, as a multiplier. */
  haste(level: number): number;
}

let auras: SummonAuras | null = null;

/** classes/paladin.ts hands in what the auras do to a summon as it loads. */
export function useSummonAuras(a: SummonAuras) {
  auras = a;
}

/** What the auras do to a summon, or null before paladin.ts has loaded (no aura then reaches one). */
export const summonAuras = () => auras;

/**
 * Spirit of Barbs on a summon struck in melee for `taken` (HOR-6270), handed in by classes/druid.ts as it loads and
 * read by minions.ts thornsOnStruck, here for the same reason as the auras: druid.ts imports minions.ts, and either may
 * load first. It deals its thorns as the hero's Barbs does (druid.ts summonBarbs): gear's on any class, a Druid's own.
 */
type SpiritThorns = (world: World, by: Enemy, taken: number) => void;
let barbs: SpiritThorns | null = null;

/** classes/druid.ts hands in Spirit of Barbs on a summon as it loads. */
export function useSpiritThorns(f: SpiritThorns) {
  barbs = f;
}

/** Spirit of Barbs on a summon, or null before druid.ts has loaded. */
export const spiritThorns = () => barbs;

let wolverine: ((world: World) => number) | null = null;

/** classes/druid.ts hands in the +% damage her gear's Heart of Wolverine gives her summons' blows as it loads (HOR-6161). */
export function useSummonWolverine(f: (world: World) => number) {
  wolverine = f;
}

let own: ((world: World) => { damage: number; crit: number }) | null = null;

/** classes/druid.ts hands in the hero's own Heart of Wolverine on her blows now (his spirit's or her gear's) as it loads. */
export function useHeroWolverine(f: (world: World) => { damage: number; crit: number }) {
  own = f;
}

/**
 * The hero's own Heart of Wolverine on her weapon blows now, damage and critical strike chance (none before druid.ts
 * has loaded): what the Frost Grump's never stacks on (mercs/frostGrump.ts keepWolverine), as summonWolverine.
 */
export const heroWolverine = (world: World) => own?.(world) ?? { damage: 0, crit: 0 };

/** The Frost Grump's Heart of Wolverine on each run's hero (HOR-9101, mercs/frostGrump.ts keepWolverine), while he stands. */
const lent = new WeakMap<World, number>();

/** mercs/frostGrump.ts sets the +% damage his Heart of Wolverine gives her summons' physical hits now (0 as he falls). */
export function lendWolverine(world: World, boost: number) {
  lent.set(world, boost);
}

/**
 * The +% damage on her summons' physical hits from Heart of Wolverine her gear raised (HOR-6161) or her Frost Grump
 * bears (HOR-9101), the stronger, never both: D2's Wolverine Aura reaches allied monsters (skills.txt aurafilter 65795)
 * and never stacks on itself. Her gear's none before druid.ts has loaded; a Druid's beast holds his own spirit's in its
 * blow already (druid.ts beastHit, MinionDef.wolverine).
 */
export const summonWolverine = (world: World) => Math.max(wolverine?.(world) ?? 0, lent.get(world) ?? 0);
