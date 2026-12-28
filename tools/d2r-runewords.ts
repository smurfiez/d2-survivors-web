// D2R's runewords' own properties (HOR-7670): the sixteen rows Diablo II: Resurrected 2.4 finished and 2.6 added
// (src/game/runewordList.ts D2R_RUNEWORDS), as D2R 3.4's runes.txt has them. The game's item data is extracted from the
// player's own install, classic or D2R, and both must give the same game (tools/d2r-parity.ts); a classic runes.txt has
// none of these rows (five are empty, Pattern and Plague unfinished with other runes), so item-stats.ts reads these for
// either install, never the install's own row. The owner's word, 11 Nov: the one place D2's table rows are the repo's.
//
// Each property resolves through the install's properties.txt, itemstatcost.txt and skills.txt as 1.14d's rows do; the
// one property, stat and two skills 1.14d's tables lack are here too (D2R_PROPERTIES, D2R_STATS, D2R_SKILLS). Plain
// data with no imports.

/** A runes.txt T1Code/T1Param/T1Min/T1Max column set. */
export type RunewordProp = readonly [code: string, par: string, min: string, max: string];

/** Game runeword name → D2R 3.4's runes.txt Name (its row's key) and its T1 properties, in order. */
export const D2R_RUNEWORD_ROWS: Record<string, { key: string; props: readonly RunewordProp[] }> = {
  'Flickering Flame': {
    key: 'Runeword40',
    props: [['fireskill', '', '3', '3'], ['aura', 'Resist Fire', '4', '8'], ['pierce-fire', '', '10', '15'], ['mana', '', '50', '75'], ['half-freeze', '', '1', '1'], ['res-pois-len', '', '50', '50']],
  },
  Mist: {
    key: 'Runeword84',
    props: [['allskills', '', '3', '3'], ['dmg%', '', '325', '375'], ['aura', 'Concentration', '8', '12'], ['pierce', '', '100', '100'], ['vit', '', '24', '24'], ['res-all', '', '40', '40']],
  },
  Obsession: {
    key: 'Runeword94',
    props: [['allskills', '', '4', '4'], ['gethit-skill', 'Weaken', '24', '10'], ['cast3', '', '65', '65'], ['balance3', '', '60', '60'], ['res-all', '', '60', '70'], ['hp%', '', '15', '25'], ['regen-mana', '', '15', '30']],
  },
  Pattern: {
    key: 'Runeword97',
    props: [['att%', '', '10', '10'], ['dmg%', '', '40', '80'], ['dmg-fire', '', '12', '32'], ['res-all', '', '15', '15'], ['str', '', '6', '6'], ['dex', '', '6', '6'], ['block2', '', '30', '30']],
  },
  Plague: {
    key: 'Runeword106',
    props: [['dmg%', '', '220', '320'], ['gethit-skill', 'Lower Resist', '20', '12'], ['hit-skill', 'Poison Nova', '25', '15'], ['pierce-pois', '', '23', '23'], ['deadly/lvl', '3', '', ''], ['aura', 'Cleansing', '13', '17'], ['allskills', '', '1', '2']],
  },
  'Unbending Will': {
    key: 'Runeword151',
    props: [['skilltab', '12', '3', '3'], ['hit-skill', 'Taunt', '18', '18'], ['swing2', '', '20', '30'], ['dmg%', '', '300', '350'], ['red-dmg', '', '8', '8'], ['noheal', '', '1', '1'], ['lifesteal', '', '8', '10']],
  },
  Wisdom: {
    key: 'Runeword165',
    props: [['pierce', '', '33', '33'], ['manasteal', '', '4', '8'], ['att%', '', '15', '25'], ['mana-kill', '', '5', '5'], ['nofreeze', '', '1', '1'], ['enr', '', '10', '10']],
  },
  Hysteria: {
    key: 'Runeword171',
    props: [['move2', '', '65', '65'], ['stamdrain', '', '35', '35'], ['swing2', '', '40', '40'], ['res-all', '', '10', '10'], ['oskill', 'Evade', '6', '6']],
  },
  Mania: {
    key: 'Runeword172',
    props: [['hit-skill', 'Quickness', '5', '1'], ['swing2', '', '10', '10'], ['dmg%', '', '180', '200'], ['aura', 'Fanaticism', '1', '1']],
  },
  Mosaic: {
    key: 'Runeword173',
    props: [['skilltab', '20', '2', '2'], ['charge-noconsume', '', '50', '50'], ['swing2', '', '20', '20'], ['dmg%', '', '200', '250'], ['extra-fire', '', '8', '15'], ['extra-cold', '', '8', '15'], ['extra-ltng', '', '8', '15']],
  },
  Metamorphosis: {
    key: 'Runeword174',
    props: [['hit-skill', 'Mark of the Bear', '100', '1'], ['hit-skill', 'Mark of the Wolf', '100', '1'], ['skilltab', '16', '5', '5'], ['ac%', '', '50', '80'], ['res-all', '', '10', '10'], ['crush', '', '25', '25']],
  },
  Ground: { key: 'Runeword175', props: [['hp%', '', '5', '5'], ['ac%', '', '75', '100'], ['res-ltng', '', '10', '30'], ['abs-ltng%', '', '10', '15']] },
  Temper: { key: 'Runeword176', props: [['hp%', '', '5', '5'], ['ac%', '', '75', '100'], ['res-fire', '', '10', '30'], ['abs-fire%', '', '10', '15']] },
  Hearth: { key: 'Runeword177', props: [['hp%', '', '5', '5'], ['ac%', '', '75', '100'], ['res-cold', '', '10', '30'], ['abs-cold%', '', '10', '15'], ['nofreeze', '', '1', '1']] },
  Cure: { key: 'Runeword178', props: [['hp%', '', '5', '5'], ['ac%', '', '75', '100'], ['res-pois', '', '10', '30'], ['res-pois-len', '', '50', '50'], ['aura', 'Cleansing', '1', '1']] },
  Bulwark: { key: 'Runeword179', props: [['hp%', '', '5', '5'], ['ac%', '', '75', '100'], ['red-dmg%', '', '10', '15'], ['regen', '', '30', '30'], ['lifesteal', '', '4', '6']] },
};

/** properties.txt rows 1.14d lacks (D2R 3.4's): Mosaic's charge-noconsume, which sets stat 200 (1.14's unused200). */
export const D2R_PROPERTIES: Record<string, Record<string, string>> = {
  'charge-noconsume': { code: 'charge-noconsume', func1: '1', stat1: 'item_charge_noconsume' },
};

/**
 * itemstatcost.txt's description of the stats 1.14d lacks, as itemstats.json writes a stat (D2R 3.4's row: descfunc 19,
 * descpriority 157, ModStr6k's English both ways).
 */
export const D2R_STATS: Record<string, { priority: number; func: number; val: number; pos: string; neg: string; str2: string }> = {
  item_charge_noconsume: {
    priority: 157,
    func: 19,
    val: 0,
    pos: '%+d%% chance for finishing moves to not consume charges',
    neg: '%+d%% chance for finishing moves to not consume charges',
    str2: '',
  },
};

/**
 * skills.txt rows 1.14d lacks, by Id, as itemstats.json writes a skill: Metamorphosis's two marks (D2R 3.4's 371 and 372,
 * the Druid's in all but charclass: srvdofunc 18, a 4,500-frame state, cast only in their form, State1).
 */
export const D2R_SKILLS: Record<string, { name: string; skill: string; reqlevel: number; maxlvl: number }> = {
  '371': { name: 'Mark of the Bear', skill: 'Mark of the Bear', reqlevel: 1, maxlvl: 20 },
  '372': { name: 'Mark of the Wolf', skill: 'Mark of the Wolf', reqlevel: 1, maxlvl: 20 },
};
