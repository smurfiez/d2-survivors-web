// D2R's new drops that need nothing of the Warlock's (HOR-9458): Reign of the Warlock's uniques and set for every class,
// and D2R 2.5's Sunder Charms, as D2R 3.4's uniqueitems.txt, setitems.txt and sets.txt have them. Like D2R's runewords
// (d2r-runewords.ts, the owner's word of 11 Nov) they drop on either install, so their rows are the repo's, read for
// either, never the install's own (a classic install has none): item-stats.ts their properties, extract-items.ts their
// pictures, 1.14's own art in D2R's tints. The uniques that carry the Warlock's skills stay his, on a D2R install alone
// (src/game/classes/warlockItems.ts D2R_UNIQUES). Plain data with no imports.
//
// Each property resolves through the install's properties.txt and itemstatcost.txt as 1.14's rows do; the codes and
// stats 1.14 lacks are here too (D2R_ITEM_PROPERTIES, D2R_ITEM_STATS). Wraithstep's skilltab-war is left out of its row:
// it's no properties.txt code but D2R's propertygroups.txt row, +1 to one of the Warlock's trees, which the game adds
// itself where he's installed (HOR-9495, src/game/d2rItems.ts WARLOCK_TAB_PROPS).

/** A uniqueitems.txt or setitems.txt prop/par/min/max column set. */
export type ItemProp = readonly [code: string, par: string, min: string, max: string];

/** The columns extract-items.ts's art reads: the item's D2 code, its own inventory file and its tints. */
export interface ItemLook {
  code: string;
  invfile?: string;
  invtransform?: string;
  chrtransform?: string;
  flippyfile?: string;
  /**
   * The base's misc.txt InvTrans, D2R's where it changed: 1.14's Grand Charm has no colour map (0), so no unique charm of
   * it took a tint; D2R's has invgreybrown (8), which the Sunder Charms' tints are drawn through.
   */
  baseInvTrans?: string;
}

/**
 * Game unique name → its D2R uniqueitems.txt row: index (the row's key), lvl req, look and props. A Sunder Charm is the
 * row Reign of the Warlock drops, its Latent one (`PreCrafted`, Hell only, item level 75), under the charm's own name:
 * the game has no Renewal to make it anything else.
 */
export const D2R_UNIQUE_ROWS: Record<string, ItemLook & { index: string; levelReq: number; props: readonly ItemProp[] }> = {
  Wraithstep: {
    index: 'Wraithstep',
    code: 'utb',
    invtransform: 'lgry',
    chrtransform: 'lgry',
    levelReq: 67,
    props: [['move1', '', '30', '30'], ['balance1', '', '20', '20'], ['ac', '', '40', '60'], ['dex', '', '10', '15'], ['enr', '', '10', '15']],
  },
  "Hellwarden's Will": {
    index: 'Unique Warlock Helm',
    code: 'xsk',
    invfile: 'invmsk',
    levelReq: 50,
    props: [['allskills', '', '1', '1'], ['pierce-fire', '', '5', '8'], ['pierce-mag', '', '5', '8'], ['cast1', '', '20', '20'], ['swing2', '', '20', '20'], ['ac%', '', '150', '215'], ['mana-kill', '', '4', '6']],
  },
  "Gheed's Wager": {
    index: "Gheed's Wager",
    code: 'utc',
    invtransform: 'dgld',
    chrtransform: 'dgld',
    levelReq: 71,
    props: [['cast1', '', '10', '20'], ['balance1', '', '10', '20'], ['move1', '', '10', '20'], ['ac%', '', '90', '150'], ['pierce-mag', '', '3', '7'], ['res-all', '', '5', '15'], ['gold%', '', '44', '75']],
  },
  Sling: {
    index: 'Sling',
    code: 'rin',
    flippyfile: 'flprin',
    levelReq: 50,
    props: [['oskill', 'Townportal O Skill', '1', '1'], ['cast1', '', '10', '10'], ['pierce-mag', '', '3', '5'], ['enr', '', '10', '15'], ['slow', '', '15', '15'], ['mag%', '', '10', '20']],
  },
  'Cold Rupture': { index: 'PreCrafted Cold Rupture', code: 'cm3', baseInvTrans: '8', invtransform: 'lblu', chrtransform: 'lblu', levelReq: 75, props: [['pierce-immunity-cold', '', '300', '300'], ['res-cold', '', '-90', '-70']] },
  'Flame Rift': { index: 'PreCrafted Flame Rift', code: 'cm3', baseInvTrans: '8', invtransform: 'lred', chrtransform: 'lred', levelReq: 75, props: [['pierce-immunity-fire', '', '300', '300'], ['res-fire', '', '-90', '-70']] },
  'Crack of the Heavens': {
    index: 'PreCrafted Crack of the Heavens',
    code: 'cm3',
    baseInvTrans: '8',
    invtransform: 'lyel',
    chrtransform: 'lyel',
    levelReq: 75,
    props: [['pierce-immunity-light', '', '300', '300'], ['res-ltng', '', '-90', '-70']],
  },
  'Rotting Fissure': {
    index: 'PreCrafted Rotting Fissure',
    code: 'cm3',
    baseInvTrans: '8',
    invtransform: 'lgrn',
    chrtransform: 'lgrn',
    levelReq: 75,
    props: [['pierce-immunity-poison', '', '300', '300'], ['res-pois', '', '-90', '-70']],
  },
  'Bone Break': { index: 'PreCrafted Bone Break', code: 'cm3', baseInvTrans: '8', invtransform: 'whit', chrtransform: 'whit', levelReq: 75, props: [['pierce-immunity-damage', '', '300', '300'], ['red-dmg%', '', '-20', '-10']] },
  'Black Cleft': { index: 'PreCrafted Black Cleft', code: 'cm3', baseInvTrans: '8', invtransform: 'lgry', chrtransform: 'lgry', levelReq: 75, props: [['pierce-immunity-magic', '', '300', '300'], ['res-mag', '', '-65', '-45']] },
};

/**
 * Game set item name → its D2R setitems.txt row: lvl req, look, props and green bonuses (aprop1a/b to aprop5a/b, add
 * func 2: by how many of the set are worn). Bane's Garments' three.
 */
export const D2R_SET_ITEM_ROWS: Record<string, ItemLook & { index: string; levelReq: number; props: readonly ItemProp[]; bonus: readonly (readonly ItemProp[])[] }> = {
  "Bane's Oathmaker": { index: "Bane's Oathmaker", code: 'kri', invfile: 'invdgr', levelReq: 8, props: [['move1', '', '20', '20'], ['dmg/lvl', '8', '', '']], bonus: [[['mana-kill', '', '3', '3']], [['deadly', '', '30', '30']]] },
  "Bane's Wraithskin": {
    index: "Bane's Wraithskin",
    code: 'hla',
    invtransform: 'dred',
    chrtransform: 'dred',
    levelReq: 8,
    props: [['ac', '', '50', '50'], ['res-mag', '', '30', '30']],
    bonus: [[['balance1', '', '25', '25']], [['att/lvl', '16', '', '']]],
  },
  "Bane's Authority": { index: "Bane's Authority", code: 'vbl', invtransform: 'dred', chrtransform: 'dred', levelReq: 8, props: [['cast1', '', '10', '10'], ['hp', '', '20', '20']], bonus: [[], [['enr', '', '15', '15']]] },
};

/** Game set name → its D2R sets.txt row: the partial bonuses with 2 to 5 worn (PCode2a...), then the full set's. */
export const D2R_SET_ROWS: Record<string, { partial: readonly (readonly ItemProp[])[]; full: readonly ItemProp[] }> = {
  "Bane's Garments": { partial: [[['dmg%', '', '80', '80']], [], [], []], full: [['allskills', '', '1', '1'], ['dex', '', '15', '15'], ['cast1', '', '25', '25'], ['mag%', '', '40', '40']] },
};

/** properties.txt rows 1.14 lacks (D2R 3.4's): the Sunders' and magic pierce. */
export const D2R_ITEM_PROPERTIES: Record<string, Record<string, string>> = {
  'pierce-immunity-cold': { code: 'pierce-immunity-cold', func1: '1', stat1: 'item_pierce_cold_immunity' },
  'pierce-immunity-fire': { code: 'pierce-immunity-fire', func1: '1', stat1: 'item_pierce_fire_immunity' },
  'pierce-immunity-light': { code: 'pierce-immunity-light', func1: '1', stat1: 'item_pierce_light_immunity' },
  'pierce-immunity-poison': { code: 'pierce-immunity-poison', func1: '1', stat1: 'item_pierce_poison_immunity' },
  'pierce-immunity-damage': { code: 'pierce-immunity-damage', func1: '1', stat1: 'item_pierce_damage_immunity' },
  'pierce-immunity-magic': { code: 'pierce-immunity-magic', func1: '1', stat1: 'item_pierce_magic_immunity' },
  'pierce-mag': { code: 'pierce-mag', func1: '1', stat1: 'passive_mag_pierce' },
};

/** A Sunder's description: D2R 3.4's itemstatcost.txt row (descfunc 19, descpriority 159) with its English both ways. */
const sunder = (element: string) => ({ priority: 159, func: 19, val: 0, pos: `Monster ${element} Immunity is Sundered`, neg: `Monster ${element} Immunity is Sundered`, str2: '' });

/** itemstatcost.txt's description of the stats 1.14 lacks, as itemstats.json writes a stat (D2R 3.4's rows). */
export const D2R_ITEM_STATS: Record<string, { priority: number; func: number; val: number; pos: string; neg: string; str2: string }> = {
  item_pierce_cold_immunity: sunder('Cold'),
  item_pierce_fire_immunity: sunder('Fire'),
  item_pierce_light_immunity: sunder('Lightning'),
  item_pierce_poison_immunity: sunder('Poison'),
  item_pierce_damage_immunity: sunder('Physical'),
  item_pierce_magic_immunity: sunder('Magic'),
  passive_mag_pierce: { priority: 88, func: 19, val: 0, pos: '-%d%% to Enemy Magic Resistance', neg: '-%d%% to Enemy Magic Resistance', str2: '' },
};

/** skills.txt rows 1.14 lacks, by Id, as itemstats.json writes a skill: Sling's oskill (D2R 3.4's 411), as D2R names it. */
export const D2R_ITEM_SKILLS: Record<string, { name: string; skill: string; reqlevel: number; maxlvl: number }> = {
  '411': { name: 'Town Portal', skill: 'Townportal O Skill', reqlevel: 1, maxlvl: 20 },
};
