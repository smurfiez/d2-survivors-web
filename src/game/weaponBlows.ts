// Whether what deals a hit (World.source) deals weapon blows (HOR-693): a physical hit of a weapon skill carries the
// gear's added elements, each resisted on its own, so a physical immune takes a Lightsabre's lightning. A fact of the
// skill, the same from a run's first tick on the page and in its replay (HOR-8116): it was noted as a skill's damage
// first read attackPower, kept for the page's whole life, so a run on a page that had played others knew skills its
// replay, one run in a fresh process, didn't yet: a hireling aimed at a physical immune before her first shot on the
// page, and passed it by in the replay. skills.ts measures each skill once by its own damage (measureWeaponBlows) and
// hands the measure in as it loads; combat.ts reads it. This module imports nothing, so either may load first.

let measure: (source: string) => boolean = () => false;

/** skills.ts hands in its measure of the skills as it loads. */
export function useWeaponBlows(measured: (source: string) => boolean) {
  measure = measured;
}

/** Whether `source`'s hits are weapon blows: its skill's damage reads the weapon's (attackPower), whatever happened before. */
export const dealsWeaponBlows = (source: string) => measure(source);

/** Whether a measure is under way, and whether what it ran read the weapon's damage. */
let measuring = false;
let read = false;

/** attackPower's, and D2's recipe's (weaponRecipe.ts weaponHit): the damage being worked out reads the weapon's. */
export function noteWeaponRead() {
  if (measuring) read = true;
}

/** Whether `run`, a skill's damage worked out, reads the weapon's damage. Nothing else is noted by it. */
export function readsWeapon(run: () => unknown): boolean {
  const was = [measuring, read] as const;
  measuring = true;
  read = false;
  try {
    run();
    return read;
  } finally {
    [measuring, read] = was;
  }
}
