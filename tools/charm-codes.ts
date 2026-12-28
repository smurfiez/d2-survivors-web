// HOR-1367: which D2 item each of the game's charms is, beside item-codes.ts's bases and uniques: what extract-items.ts
// draws their art from and item-stats.ts reads their stats from. Kept apart from item-codes.ts, which extract-gear.ts
// reads for each base's look on a hero: a charm has none.

/** Game base name (items.ts BASES) → its misc.txt code: D2's Small, Large and Grand Charm. */
export const CHARM_BASES: Record<string, string> = {
  'Small Charm': 'cm1',
  'Large Charm': 'cm2',
  'Grand Charm': 'cm3',
};

/** Game unique name (items.ts UNIQUES) → its uniqueitems.txt index and the game base it drops as. */
export const CHARM_UNIQUES: Record<string, [index: string, base: string]> = {
  "Gheed's Fortune": ["Gheed's Fortune", 'Grand Charm'],
};

/**
 * HOR-6135: the ubers' two charms, as CHARM_UNIQUES, each with art of its own (invtrch, invmss), which no unique roll
 * reaches (lvl 110). Apart from it, which code the Gear part runs holds (extract-items.ts), so adding them extracts the
 * Items part alone again (tests/partsPins.test.ts).
 */
export const UBER_CHARMS: Record<string, [index: string, base: string]> = {
  'Hellfire Torch': ['Hellfire Torch', 'Large Charm'],
  Annihilus: ['Annihilus', 'Small Charm'],
};

/**
 * HOR-4663: the jewel and the socketing drop, beside the charms: game base name → its misc.txt code. D2's Jewel, and
 * Larzuk's Essence, which D2 hasn't got: it's drawn as the Twisted Essence of Suffering, which the game has no use for.
 */
/**
 * HOR-6256: Charsi's Forge's essence, misc.txt's own Burning Essence of Terror, as SOCKET_BASES. Apart from them, as
 * UBER_CHARMS, so the Gear part's code holds and the Items part alone extracts again (tests/partsPins.test.ts).
 */
export const FORGE_BASES: Record<string, string> = {
  'Burning Essence of Terror': 'bet',
  // HOR-8111: Tools of the Trade's two currencies, misc.txt's own, with their names and pictures.
  'Charged Essence of Hatred': 'ceh',
  'Festering Essence of Destruction': 'fed',
};

/**
 * HOR-715: the quivers, misc.txt's Arrows and Bolts (invqvr and invcqv, both lying as flpqvr), apart from BASES as
 * FORGE_BASES, so the Gear part's code holds and the Items part alone extracts again. No hero wears a quiver's look.
 */
export const QUIVER_BASES: Record<string, string> = {
  Arrows: 'aqv',
  Bolts: 'cqv',
};

export const SOCKET_BASES: Record<string, string> = {
  Jewel: 'jew',
  "Larzuk's Essence": 'tes',
};
