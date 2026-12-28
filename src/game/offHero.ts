// What a class keeps of a hero off the hero (a WeakMap of its own), kept and put back around a preview (HOR-8092).
// heroStats.ts withGear swaps gear on the run's hero, syncs his passives, reads, and puts every field of the hero back;
// a class's own count of a passive lives beside him, not on him, and a passive that counts by more than its level
// (Increased Stamina's share of his maximum life as of the last sync) came out of the preview changed. Each class with
// such state registers a keeper here, so withGear puts it back with the hero without importing a class.

/** Takes a hero's off-hero state as it stands; the call it returns puts it back. */
export type OffHeroKeeper<P extends object> = (player: P) => () => void;

const keepers: OffHeroKeeper<object>[] = [];

/** A class's keeper of what it holds of a hero off the hero (barbarian.ts keepHim). */
export function keepOffHero<P extends object>(keeper: OffHeroKeeper<P>) {
  keepers.push(keeper as OffHeroKeeper<object>);
}

/** Every class's off-hero state of `player` as it stands, and a call that puts it all back. */
export function keepOffHeroState(player: object): () => void {
  const back = keepers.map((keep) => keep(player));
  return () => {
    for (const put of back) put();
  };
}

/** A class's off-hero record of plain data, by its name: what offHeroSnapshot reads of it (HOR-8019). */
const plain: { name: string; map: WeakMap<object, object> }[] = [];

/** A deep copy of plain data: numbers, strings, booleans, arrays and records of them. */
const copyPlain = <T>(value: T): T => (value === null || typeof value !== 'object' ? value : Array.isArray(value) ? (value.map(copyPlain) as T) : (Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copyPlain(v)])) as T));

/**
 * A record put back by a preview, its keys back in `keys`' order too (HOR-8481): it holds those keys and no others
 * already, and only those from the first out of place are taken out and put in again, in order. A key deleted and set
 * again goes last, and the simulation walks some records in their keys' order (upgrades.ts syncPassives, her levels): a
 * passive the preview's sync took to 0 and back came after the others, and the run's next sync that moved two at once
 * added them in another order than its replay, a bit apart (a player's Fanaticism and Penetrate).
 */
export function putKeysInOrder(record: Record<string, unknown>, keys: readonly string[]) {
  const from = Object.keys(record).findIndex((key, i) => key !== keys[i]);
  if (from < 0) return;
  for (const key of keys.slice(from)) {
    const value = record[key];
    delete record[key];
    record[key] = value;
  }
}

/**
 * A class's WeakMap of plain records kept off the hero (HOR-8019, after HOR-8092): its passives' counts (the Amazon's
 * Dodge, Avoid and Evade, the Assassin's Fade, the Druid's shapes, the Necromancer's masteries, the Paladin's auras, the
 * Sorceress's Enchant), which a preview's two syncs move and move back. Kept and put back around a preview as any
 * keeper's, the record itself put back in place, its fields as they were: whoever holds it keeps the same object.
 */
export function keepPlainOffHero<P extends object, R extends object>(name: string, map: WeakMap<P, R>) {
  plain.push({ name, map: map as unknown as WeakMap<object, object> });
  keepOffHero<P>((player) => {
    const was = map.get(player);
    const copy = was && copyPlain(was);
    return () => {
      if (!was || !copy) return void map.delete(player);
      for (const key of Object.keys(was)) if (!(key in copy)) delete (was as Record<string, unknown>)[key];
      Object.assign(was, copyPlain(copy));
      // Its own keys in their order too (HOR-8481); the records in it are fresh copies, in theirs already.
      putKeysInOrder(was as Record<string, unknown>, Object.keys(copy));
      map.set(player, was);
    };
  });
}

/** What every class keeps of `player` in its plain records, by name (tests and diagnostics: HOR-8019). */
export function offHeroSnapshot(player: object): Record<string, unknown> {
  return Object.fromEntries(plain.map(({ name, map }) => [name, copyPlain(map.get(player) ?? null)]));
}
