// D2R's new drops that need nothing of the Warlock's (HOR-9458), for every class on either install, as D2R's runewords
// (runewordList.ts D2R_RUNEWORDS): Reign of the Warlock's uniques that carry none of his skills, D2R 2.5's Sunder Charms
// and the set Bane's Garments. Their rows are the repo's (tools/d2r-items.ts), so a classic install drops them too. The
// uniques with his skills stay his (classes/warlockItems.ts D2R_UNIQUES).

/** name is D2R's string table's; lvl uniqueitems.txt's, the item level a drop needs. */
export const D2R_SHARED_UNIQUES: readonly { name: string; base: string; lvl: number }[] = [
  { name: 'Wraithstep', base: 'Mirrored Boots', lvl: 73 },
  { name: "Hellwarden's Will", base: 'Death Mask', lvl: 55 },
  { name: "Gheed's Wager", base: 'Troll Belt', lvl: 79 },
  { name: 'Sling', base: 'Ring', lvl: 58 },
  // The Sunder Charms (D2R 2.5): each breaks its element's immunity (combat.ts sundered). Hell only, item level 75.
  { name: 'Cold Rupture', base: 'Grand Charm', lvl: 75 },
  { name: 'Flame Rift', base: 'Grand Charm', lvl: 75 },
  { name: 'Crack of the Heavens', base: 'Grand Charm', lvl: 75 },
  { name: 'Rotting Fissure', base: 'Grand Charm', lvl: 75 },
  { name: 'Bone Break', base: 'Grand Charm', lvl: 75 },
  { name: 'Black Cleft', base: 'Grand Charm', lvl: 75 },
];

/** The Sunder Charms' names, D2R_SHARED_UNIQUES' Grand Charms. */
export const SUNDER_CHARMS: readonly string[] = D2R_SHARED_UNIQUES.filter((item) => item.base === 'Grand Charm').map((item) => item.name);

/** D2R's Bane's Garments (sets.txt), its three pieces in setitems.txt's order: lvl 7 each, rarity 7. */
export const D2R_SET_ITEMS: readonly { name: string; set: string; base: string; lvl: number; rarity: number }[] = [
  { name: "Bane's Oathmaker", set: "Bane's Garments", base: 'Kris', lvl: 7, rarity: 7 },
  { name: "Bane's Wraithskin", set: "Bane's Garments", base: 'Hard Leather Armor', lvl: 7, rarity: 7 },
  { name: "Bane's Authority", set: "Bane's Garments", base: 'Light Belt', lvl: 7, rarity: 7 },
];

/**
 * HOR-9495: the properties a shared unique carries in a game with D2R's Warlock alone, beside its row. Wraithstep's
 * uniqueitems.txt names skilltab-war, no properties.txt code but a propertygroups.txt row (D2R 3.x): PickMode 1, one
 * prop, skilltab with ParMin 21 to ParMax 23 and ModMin = ModMax 1, so +1 to one of his three trees, Demon (21),
 * Eldritch (22) or Chaos (23). `par` to `parMax` is the tree rolled; the classic game's row stays without it.
 */
export const WARLOCK_TAB_PROPS: Readonly<Record<string, { stats: { stat: string; func: number }[]; min: number; max: number; par: number; parMax: number }>> = {
  Wraithstep: { stats: [{ stat: 'item_addskill_tab', func: 10 }], min: 1, max: 1, par: 21, parMax: 23 },
};
