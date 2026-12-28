// D2's runewords (HOR-180): runes.txt's 78 complete rows of Diablo II 1.14d, the ladder's among them as D2R 2.4 opened
// them offline, and D2R's 16 (HOR-7670, D2R_RUNEWORDS), by their D2 names (the string tables', not the table's comment column, which reads "None" for
// Infinity, tools/item-codes.ts RUNEWORDS keys each by its row), each with its runes in order and the item types it
// takes (itype1-6, never etype1-3). They drop finished,
// as uniques do: no rune, socket or white base is ever an item. What each one carries, its own properties and its
// runes', is itemstats.json's (tools/item-stats.ts): D2's table, never the repo's. Plain data with no imports, so the
// game, the tools and the tests read it alike.

/** D2's 33 runes (misc.txt r01-r33): name and levelreq, the level a runeword with it asks. */
export const RUNES: readonly { code: string; name: string; level: number }[] = [
  ['El', 11], ['Eld', 11], ['Tir', 13], ['Nef', 13], ['Eth', 15], ['Ith', 15], ['Tal', 17], ['Ral', 19], ['Ort', 21],
  ['Thul', 23], ['Amn', 25], ['Sol', 27], ['Shael', 29], ['Dol', 31], ['Hel', 33], ['Io', 35], ['Lum', 37], ['Ko', 39],
  ['Fal', 41], ['Lem', 43], ['Pul', 45], ['Um', 47], ['Mal', 49], ['Ist', 51], ['Gul', 53], ['Vex', 55], ['Ohm', 57],
  ['Lo', 59], ['Sur', 61], ['Ber', 63], ['Jah', 65], ['Cham', 67], ['Zod', 69],
].map(([name, level], i) => ({ code: `r${String(i + 1).padStart(2, '0')}`, name: name as string, level: level as number }));

const RUNE_BY_NAME = new Map(RUNES.map((rune) => [rune.name, rune]));

/**
 * The runes whose runewords drop only from Terror's item levels on (TERROR_RUNE_LEVEL): D2's six rarest, the owner's
 * line (HOR-180, 28 Oct).
 */
export const TOP_RUNES: ReadonlySet<string> = new Set(['Lo', 'Sur', 'Ber', 'Jah', 'Cham', 'Zod']);

/** Terror's first tier's item level (terror.ts tierLevel(1)): where a runeword of a top rune can first drop. */
export const TERROR_RUNE_LEVEL = 86;

export interface RunewordDef {
  name: string;
  /** Its runes in D2's order, which its item box spells out ('JahIthBer'). */
  runes: readonly string[];
  /** runes.txt itype1-6: the D2 item types (itemtypes.txt Code) its base can be. */
  types: readonly string[];
  /** runes.txt etype1-3: item types its base can't be, though one of `types`. */
  excluded?: readonly string[];
  /**
   * The item level a drop needs to be it: its highest rune's levelreq (D2's runeword level requirement), Terror's
   * first tier's for a top rune's (TOP_RUNES).
   */
  lvl: number;
}

const rw = (name: string, runes: string[], types: string[], excluded?: string[]): RunewordDef => {
  const level = Math.max(...runes.map((r) => RUNE_BY_NAME.get(r)!.level));
  const lvl = runes.some((r) => TOP_RUNES.has(r)) ? Math.max(level, TERROR_RUNE_LEVEL) : level;
  return { name, runes, types, ...(excluded && { excluded }), lvl };
};

/** Every runeword, in runes.txt's order. */
export const RUNEWORDS: readonly RunewordDef[] = [
  rw("Ancients' Pledge", ['Ral', 'Ort', 'Tal'], ['shld']),
  rw('Beast', ['Ber', 'Tir', 'Um', 'Mal', 'Lum'], ['axe', 'scep', 'hamm']),
  rw('Black', ['Thul', 'Io', 'Nef'], ['club', 'hamm', 'mace']),
  rw('Bone', ['Sol', 'Um', 'Um'], ['tors']),
  rw('Bramble', ['Ral', 'Ohm', 'Sur', 'Eth'], ['tors']),
  rw('Brand', ['Jah', 'Lo', 'Mal', 'Gul'], ['miss']),
  rw('Breath of the Dying', ['Vex', 'Hel', 'El', 'Eld', 'Zod', 'Eth'], ['weap']),
  rw('Call to Arms', ['Amn', 'Ral', 'Mal', 'Ist', 'Ohm'], ['weap']),
  rw('Chains of Honor', ['Dol', 'Um', 'Ber', 'Ist'], ['tors']),
  rw('Chaos', ['Fal', 'Ohm', 'Um'], ['h2h']),
  rw('Crescent Moon', ['Shael', 'Um', 'Tir'], ['axe', 'swor', 'pole']),
  rw('Death', ['Hel', 'El', 'Vex', 'Ort', 'Gul'], ['swor', 'axe']),
  rw('Delirium', ['Lem', 'Ist', 'Io'], ['helm']),
  rw('Destruction', ['Vex', 'Lo', 'Ber', 'Jah', 'Ko'], ['pole', 'swor']),
  rw('Doom', ['Hel', 'Ohm', 'Um', 'Lo', 'Cham'], ['axe', 'pole', 'hamm']),
  rw('Dragon', ['Sur', 'Lo', 'Sol'], ['tors', 'shld']),
  rw('Dream', ['Io', 'Jah', 'Pul'], ['helm', 'shld']),
  rw('Duress', ['Shael', 'Um', 'Thul'], ['tors']),
  rw('Edge', ['Tir', 'Tal', 'Amn'], ['miss']),
  rw('Enigma', ['Jah', 'Ith', 'Ber'], ['tors']),
  rw('Enlightenment', ['Pul', 'Ral', 'Sol'], ['tors']),
  rw('Eternity', ['Amn', 'Ber', 'Ist', 'Sol', 'Sur'], ['mele']),
  rw('Exile', ['Vex', 'Ohm', 'Ist', 'Dol'], ['pala']),
  rw('Faith', ['Ohm', 'Jah', 'Lem', 'Eld'], ['miss']),
  rw('Famine', ['Fal', 'Ohm', 'Ort', 'Jah'], ['axe', 'hamm']),
  rw('Fortitude', ['El', 'Sol', 'Dol', 'Lo'], ['weap', 'tors']),
  rw('Fury', ['Jah', 'Gul', 'Eth'], ['mele']),
  rw('Gloom', ['Fal', 'Um', 'Pul'], ['tors']),
  rw('Grief', ['Eth', 'Tir', 'Lo', 'Mal', 'Ral'], ['swor', 'axe']),
  rw('Hand of Justice', ['Sur', 'Cham', 'Amn', 'Lo'], ['weap']),
  rw('Harmony', ['Tir', 'Ith', 'Sol', 'Ko'], ['miss']),
  rw('Heart of the Oak', ['Ko', 'Vex', 'Pul', 'Thul'], ['staf', 'mace']),
  rw('Holy Thunder', ['Eth', 'Ral', 'Ort', 'Tal'], ['scep']),
  rw('Honor', ['Amn', 'El', 'Ith', 'Tir', 'Sol'], ['mele']),
  rw('Ice', ['Amn', 'Shael', 'Jah', 'Lo'], ['miss']),
  rw('Infinity', ['Ber', 'Mal', 'Ber', 'Ist'], ['pole']),
  rw('Insight', ['Ral', 'Tir', 'Tal', 'Sol'], ['pole', 'staf']),
  rw("King's Grace", ['Amn', 'Ral', 'Thul'], ['swor', 'scep']),
  rw('Kingslayer', ['Mal', 'Um', 'Gul', 'Fal'], ['swor', 'axe']),
  rw('Last Wish', ['Jah', 'Mal', 'Jah', 'Sur', 'Jah', 'Ber'], ['swor', 'hamm', 'axe']),
  rw('Lawbringer', ['Amn', 'Lem', 'Ko'], ['swor', 'hamm', 'scep']),
  rw('Leaf', ['Tir', 'Ral'], ['staf']),
  rw('Lionheart', ['Hel', 'Lum', 'Fal'], ['tors']),
  rw('Lore', ['Ort', 'Sol'], ['helm']),
  rw('Malice', ['Ith', 'El', 'Eth'], ['mele']),
  rw('Melody', ['Shael', 'Ko', 'Nef'], ['miss']),
  rw('Memory', ['Lum', 'Io', 'Sol', 'Eth'], ['staf']),
  rw('Myth', ['Hel', 'Amn', 'Nef'], ['tors']),
  rw('Nadir', ['Nef', 'Tir'], ['helm']),
  rw('Oath', ['Shael', 'Pul', 'Mal', 'Lum'], ['swor', 'axe', 'mace']),
  rw('Obedience', ['Hel', 'Ko', 'Thul', 'Eth', 'Fal'], ['pole']),
  rw('Passion', ['Dol', 'Ort', 'Eld', 'Lem'], ['weap']),
  rw('Peace', ['Shael', 'Thul', 'Amn'], ['tors']),
  rw('Voice of Reason', ['Lem', 'Ko', 'El', 'Eld'], ['swor', 'mace']),
  rw('Phoenix', ['Vex', 'Vex', 'Lo', 'Jah'], ['weap', 'shld']),
  rw('Pride', ['Cham', 'Sur', 'Io', 'Lo'], ['pole']),
  rw('Principle', ['Ral', 'Gul', 'Eld'], ['tors']),
  rw('Prudence', ['Mal', 'Tir'], ['tors']),
  rw('Radiance', ['Nef', 'Sol', 'Ith'], ['helm']),
  rw('Rain', ['Ort', 'Mal', 'Ith'], ['tors']),
  rw('Rhyme', ['Shael', 'Eth'], ['shld']),
  rw('Rift', ['Hel', 'Ko', 'Lem', 'Gul'], ['pole', 'scep']),
  rw('Sanctuary', ['Ko', 'Ko', 'Mal'], ['shld']),
  rw('Silence', ['Dol', 'Eld', 'Hel', 'Ist', 'Tir', 'Vex'], ['weap']),
  rw('Smoke', ['Nef', 'Lum'], ['tors']),
  rw('Spirit', ['Tal', 'Thul', 'Ort', 'Amn'], ['swor', 'shld']),
  rw('Splendor', ['Eth', 'Lum'], ['shld']),
  rw('Stealth', ['Tal', 'Eth'], ['tors']),
  rw('Steel', ['Tir', 'El'], ['swor', 'axe', 'mace']),
  rw('Stone', ['Shael', 'Um', 'Pul', 'Lum'], ['tors']),
  rw('Strength', ['Amn', 'Tir'], ['mele']),
  rw('Treachery', ['Shael', 'Thul', 'Lem'], ['tors']),
  rw('Venom', ['Tal', 'Dol', 'Mal'], ['weap']),
  rw('Wealth', ['Lem', 'Ko', 'Tir'], ['tors']),
  rw('White', ['Dol', 'Io'], ['wand']),
  rw('Wind', ['Sur', 'El'], ['mele']),
  rw('Wrath', ['Pul', 'Lum', 'Ber', 'Mal'], ['miss']),
  rw('Zephyr', ['Ort', 'Eth'], ['miss']),
  ...D2R_RUNEWORDS(),
];

/**
 * D2R's sixteen (HOR-7670): the rows D2R 2.4 (Ladder 1) finished and 2.6 (Ladder 3) added, in runes.txt's order, by
 * the names D2R 3.4's string table gives them. 2.6's Hustle is two rows, Hysteria on body armor and Mania on weapons.
 * No classic install has them, so their properties are the repo's (tools/d2r-runewords.ts), for either install alike.
 * Reign of the Warlock's five (Authority, Void, Coven, Vigilance, Ritual) cast the Warlock's skills, and aren't here.
 */
function D2R_RUNEWORDS(): RunewordDef[] {
  return [
    rw('Flickering Flame', ['Nef', 'Pul', 'Vex'], ['helm']),
    rw('Mist', ['Cham', 'Shael', 'Gul', 'Thul', 'Ith'], ['miss']),
    rw('Obsession', ['Zod', 'Ist', 'Lem', 'Lum', 'Io', 'Nef'], ['staf']),
    rw('Pattern', ['Tal', 'Ort', 'Thul'], ['h2h']),
    rw('Plague', ['Cham', 'Shael', 'Um'], ['swor', 'knif', 'h2h']),
    rw('Unbending Will', ['Fal', 'Io', 'Ith', 'Eld', 'El', 'Hel'], ['swor']),
    rw('Wisdom', ['Pul', 'Ith', 'Eld'], ['helm']),
    rw('Hysteria', ['Shael', 'Ko', 'Eld'], ['tors']),
    rw('Mania', ['Shael', 'Ko', 'Eld'], ['weap']),
    rw('Mosaic', ['Mal', 'Gul', 'Amn'], ['h2h']),
    rw('Metamorphosis', ['Io', 'Cham', 'Fal'], ['helm']),
    rw('Ground', ['Shael', 'Io', 'Ort'], ['helm']),
    rw('Temper', ['Shael', 'Io', 'Ral'], ['helm']),
    rw('Hearth', ['Shael', 'Io', 'Thul'], ['helm']),
    rw('Cure', ['Shael', 'Io', 'Tal'], ['helm']),
    rw('Bulwark', ['Shael', 'Io', 'Sol'], ['helm']),
  ];
}

/** D2R's runewords' names (HOR-7670): the repo carries their rows, where 1.14d's are the install's. */
export const D2R_RUNEWORD_NAMES: ReadonlySet<string> = new Set(D2R_RUNEWORDS().map((def) => def.name));
