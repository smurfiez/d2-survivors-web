// The Frost Grump's table (HOR-9101, docs/design/2026-12-04-christmas-merc.md §4), data alone: what hirelings.json holds
// for D2's four (his rows, names, portrait), written here as D2 has no such hireling. His kind (mercs/frostGrump.ts)
// reads his rows from it, and every reader of the Hirelings part's table gets it beside D2's (hirelingArt.ts
// withOwnHirelings): the game, the server's rule checks and the leaderboard's seed. Nothing of Blizzard's: his look and
// portrait come from the player's own files (the Frozen Horror's sheets, mercPortrait.ts).
import type { HirelingRow, HirelingSkill, HirelingTypeInfo } from '../hirelingArt.ts';
import { FROST_GRUMP_NAMES } from '../hire.ts';

/** D2's Frozen Horror, the monster his look is (monstats frozenhorror1). */
export const GRUMP_LOOK = 'frozenhorror1';
/** His green (§2: the Grinch's colour, the owner's "green taint"), multiplied over the Horror's pale blue. */
export const GRUMP_TINT = 0x9cf08a;

/** One of his skills as hireling.txt writes a row's: its D2 name, its id here, Chance, ChancePerLvl, Level and LvlPerLvl. */
const skill = (name: string, id: string, chance: number, level: number): HirelingSkill => ({ skill: name, id, mode: 4, chance, chancePerLevel: 0, level, levelThirtySecondsPerLevel: 10 });

/**
 * A row of his, as hireling.txt's columns: life, Defense, Strength, Dexterity, damage and resistances with what each
 * grows a level past it (Strength, Dexterity and damage in eighths, resistances in quarters), Arctic Blast's and Maul's
 * levels there.
 */
function row(level: number, hp: [number, number], defense: [number, number], str: [number, number], dex: [number, number], dmg: [number, number, number], resist: [number, number], arctic: number, maul: number): HirelingRow {
  return {
    hireling: 'Frost Grump',
    subType: 'Frost - Normal',
    id: 1,
    look: GRUMP_LOOK,
    act: 1,
    difficulty: 1,
    level,
    gold: 1000,
    expPerLevel: 120,
    hp: hp[0],
    hpPerLevel: hp[1],
    defense: defense[0],
    defensePerLevel: defense[1],
    str: str[0],
    strEighthsPerLevel: str[1],
    dex: dex[0],
    dexEighthsPerLevel: dex[1],
    ar: 0,
    arPerLevel: 0,
    dmgMin: dmg[0],
    dmgMax: dmg[1],
    dmgEighthsPerLevel: dmg[2],
    resist: resist[0],
    resistQuartersPerLevel: resist[1],
    weaponTypes: ['axe', 'mace', 'club'],
    defaultChance: 40,
    skills: [skill('Arctic Blast', 'arcticBlast', 40, arctic), skill('Maul', 'maul', 60, maul)],
    head: 0,
    torso: 0,
    weapon: 0,
    shield: 0,
    nameFirst: '',
    nameLast: '',
  };
}

/**
 * His rows (§4), between the Desert Mercenary's and the Barbarian's: life about 200, 700 and 1,350 at 15, 45 and 78;
 * Defense 110, 420 and 1,050; damage 10-16, 28-35 and 52-60; resistances 35, 90 and 140 (his cold more: his kind's
 * body). Starting numbers: the ladder sets the rest.
 */
export const FROST_GRUMP_ROWS: readonly HirelingRow[] = [
  row(15, [200, 17], [110, 10], [60, 12], [40, 8], [10, 16, 5], [35, 7], 4, 3),
  row(45, [700, 20], [420, 19], [105, 12], [70, 8], [28, 35, 6], [90, 6], 14, 13),
  row(78, [1350, 25], [1050, 30], [155, 12], [103, 8], [52, 60, 6], [140, 4], 25, 24),
];

/** His table as hirelings.json has each type's: no look or portrait file of the part's (his are made from the player's own). */
export const FROST_GRUMP_INFO: HirelingTypeInfo = {
  name: 'Frost Grump',
  hireling: 'Frost Grump',
  act: 1,
  looks: [],
  portrait: '',
  sounds: {},
  hitDelay: 0,
  deathDelay: 0,
  names: [...FROST_GRUMP_NAMES],
  rows: [...FROST_GRUMP_ROWS],
};
