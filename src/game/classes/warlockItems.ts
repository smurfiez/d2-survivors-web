// The Warlock's class items for his local playtest (HOR-4429, WIP): D2R's 15 grimoires (armor.txt wa1-waf, item type
// grim: a Shield and a Warlock Item), its four grimoire uniques, Horazon's Splendor's five pieces, and Reign of the
// Warlock's five runewords. Plain data with no imports. Only items.ts reads it, and only when warlockInstalled is on: no
// extraction part bundles items.ts, so classic installs and their fingerprints never see these rows. What each carries
// comes from the owner's D2R tables, read by tools/warlock-preview.ts into the itemstats.json it serves in memory,
// never from the repo. Their inventory art is D2R's legacy stand-in (invbbb) until Codex ports the HD grimoires.

/** A grimoire base: its D2R name, code, qlvl (armor.txt level) and its block. */
export interface GrimoireBase {
  name: string;
  code: string;
  qlvl: number;
  /** armor.txt maxac, the best defense it rolls. */
  defense: number;
  /** armor.txt block. */
  block: number;
}

export const GRIMOIRES: readonly GrimoireBase[] = [
  { name: 'Old Book', code: 'wa1', qlvl: 4, defense: 5, block: 3 },
  { name: 'Tome', code: 'wa2', qlvl: 8, defense: 8, block: 5 },
  { name: 'Codex', code: 'wa3', qlvl: 16, defense: 10, block: 8 },
  { name: 'Compendium', code: 'wa4', qlvl: 20, defense: 16, block: 10 },
  { name: 'Grimoire', code: 'wa5', qlvl: 24, defense: 20, block: 12 },
  { name: 'Burnt Text', code: 'wa6', qlvl: 33, defense: 48, block: 3 },
  { name: 'Dark Tome', code: 'wa7', qlvl: 39, defense: 52, block: 5 },
  { name: 'Dark Codex', code: 'wa8', qlvl: 45, defense: 55, block: 8 },
  { name: 'Possessed Compendium', code: 'wa9', qlvl: 49, defense: 64, block: 10 },
  { name: 'Possessed Grimoire', code: 'waa', qlvl: 54, defense: 70, block: 12 },
  { name: 'Forgotten Volume', code: 'wab', qlvl: 59, defense: 139, block: 3 },
  { name: 'Occult Tome', code: 'wac', qlvl: 67, defense: 141, block: 5 },
  { name: 'Occult Codex', code: 'wad', qlvl: 66, defense: 142, block: 8 },
  { name: 'Blasphemous Compendium', code: 'wae', qlvl: 81, defense: 146, block: 10 },
  { name: 'Blasphemous Grimoire', code: 'waf', qlvl: 85, defense: 148, block: 12 },
];

/**
 * The grimoire uniques: name (D2R's string table's, as the game names every unique), its uniqueitems.txt index where
 * that differs, base, and lvl (the item level a drop needs).
 */
export const GRIMOIRE_UNIQUES: readonly { name: string; index?: string; base: string; lvl: number }[] = [
  { name: 'Measured Wrath', base: 'Burnt Text', lvl: 58 },
  { name: "Ars Dul'Mephistos", base: 'Occult Tome', lvl: 85 },
  { name: "Ars Tor'Baalos", base: 'Blasphemous Compendium', lvl: 85 },
  { name: "Ars Al'Diabolos", index: "Ars Al'Diablolos", base: 'Blasphemous Grimoire', lvl: 85 },
];

/** Horazon's Splendor (sets.txt), its five pieces in setitems.txt's order: lvl 40 each, rarity 7. */
export const WARLOCK_SET_ITEMS: readonly { name: string; set: string; base: string; lvl: number; rarity: number }[] = [
  { name: "Horazon's Countenance", set: "Horazon's Splendor", base: 'Demonhead', lvl: 40, rarity: 7 },
  { name: "Horazon's Dominion", set: "Horazon's Splendor", base: 'Russet Armor', lvl: 40, rarity: 7 },
  { name: "Horazon's Hold", set: "Horazon's Splendor", base: 'Demonhide Gloves', lvl: 40, rarity: 7 },
  { name: "Horazon's Legacy", set: "Horazon's Splendor", base: 'Mirrored Boots', lvl: 40, rarity: 7 },
  { name: "Horazon's Secrets", set: "Horazon's Splendor", base: 'Occult Codex', lvl: 40, rarity: 7 },
];

/** Reign of the Warlock's five runewords (runes.txt): name, its row's key, runes in order, and the types it takes. */
export const WARLOCK_RUNEWORDS: readonly { name: string; key: string; runes: readonly string[]; types: readonly string[] }[] = [
  { name: 'Authority', key: 'Runeword3', runes: ['Hel', 'Shael', 'Ral'], types: ['tors'] },
  { name: 'Void', key: 'Runeword157', runes: ['Thul', 'Zod', 'Ist'], types: ['knif'] },
  { name: 'Coven', key: 'Runeword180', runes: ['Ist', 'Ral', 'Io'], types: ['helm'] },
  { name: 'Vigilance', key: 'Runeword181', runes: ['Dol', 'Gul'], types: ['grim', 'shld', 'head', 'ashd'] },
  { name: 'Ritual', key: 'Runeword182', runes: ['Amn', 'Shael', 'Ohm'], types: ['knif'] },
];

/**
 * Reign of the Warlock's uniques that carry his skills (HOR-9458), for any class but on a D2R install alone, as his
 * items are: their lines are his skills, which only a D2R install draws. name is D2R's string table's, index the
 * uniqueitems.txt row read where it differs. D2R's other new drops are every install's (d2rItems.ts).
 */
export const D2R_UNIQUES: readonly { name: string; index?: string; base: string; lvl: number }[] = [
  { name: 'Dreadfang', base: 'Legend Sword', lvl: 69 },
  { name: 'Bloodpact Shard', base: 'Mithril Point', lvl: 73 },
  { name: 'Opalvein', base: 'Ring', lvl: 58 },
  { name: 'Entropy Locket', base: 'Amulet', lvl: 60 },
];
