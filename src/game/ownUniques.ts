// Uniques of ours, no D2 table's (HOR-9089), laid as itemstats.json's rows so every reader takes them as D2's: the game
// merges them into its tables (itemStats.ts useItemStats), and the leaderboard's rolls check reads them beside the
// hosted extraction's (src/leaderboard/rolls.ts uniqueRow). Plain data with no imports, so either may take it.

/** A row's property, as itemstats.json lays it: its stats and their func, the range, and the param (a skill's id). */
interface OwnProp {
  stats: { stat: string; func: number }[];
  min: number;
  max: number;
  par?: number;
}

/** One fixed stat of a row of ours: `stat` at `value`, as D2's func 1 rows lay it. */
const fixed = (stat: string, value: number): OwnProp => ({ stats: [{ stat, func: 1 }], min: value, max: value });

/**
 * Krampus's Horns' properties before HOR-9177, with `skills` to All Skills: its proc, a level 20 Blizzard on kill. Kept
 * as they were for what reads them still: the crafts' frozen row (CRAFT_ROWS) and the Horns found before (OWN_PAST).
 */
const hornsBefore = (skills: number): OwnProp[] => [
  fixed('item_allskills', skills),
  fixed('item_maxhp_percent', 20),
  fixed('item_magicbonus', 50),
  fixed('item_goldbonus', 100),
  fixed('coldresist', 30),
  fixed('item_cannotbefrozen', 1),
  { stats: [{ stat: 'item_skillonkill', func: 11 }], min: 10, max: 20, par: 59 },
];

/** D2's skill ids its lines name (itemstats.json skills): Blizzard, Holy Freeze, Frost Nova, Conviction and Lower Resist. */
const BLIZZARD = 59;
const HOLY_FREEZE = 114;
const FROST_NOVA = 44;
const CONVICTION = 123;
const LOWER_RESIST = 91;

/**
 * Krampus's Horns now (HOR-9177, the owner, 6 Dec): the lines before it in their places, the proc's place taking +3 to
 * Blizzard (D2's oskill, item_nonclassskill), and a level 12 Holy Freeze aura when equipped after them, as D2's Doom
 * carries one. Every line keeps its place in the list, so the Forge's tempers on a copy found before stay on the line they
 * raised (forge.ts keys a line by its place): the proc's on the Blizzard, a level for a level.
 */
const hornsProps = (): OwnProp[] => [
  ...hornsBefore(4).slice(0, 6),
  { stats: [{ stat: 'item_nonclassskill', func: 22 }], min: 3, max: 3, par: BLIZZARD },
  { stats: [{ stat: 'item_aura', func: 22 }], min: 12, max: 12, par: HOLY_FREEZE },
];

/**
 * Krampus's Mask (HOR-9177, the owner, 6 Dec): the mercenary's Krampus helm, on D2's Death Mask, for twelve more stolen
 * presents (quests.ts maskOwed). What a hireling wants and the Horns lacked (Discord, 6 Dec: "no lifesteal, no damage
 * reduction, no 3x sockets"): +4 to All Skills as the Horns, 8% Life stolen as Andariel's Visage, Damage Reduced by 15%
 * as Vampire Gaze, two sockets (a Death Mask's most in D2, fixed as Crown of Ages' are), +20% Increased Attack Speed,
 * Krampus's Blizzard on kill, which a hireling's blows set off as a hero's do (gearSkills.ts), and Cannot Be Frozen.
 * Required level 45, every value fixed.
 */
const maskProps = (): OwnProp[] => [
  fixed('item_allskills', 4),
  fixed('lifedrainmindam', 8),
  fixed('damageresist', 15),
  { stats: [{ stat: 'item_fasterattackrate', func: 8 }], min: 20, max: 20 },
  { stats: [{ stat: 'item_skillonkill', func: 11 }], min: 10, max: 20, par: BLIZZARD },
  fixed('item_cannotbefrozen', 1),
  { stats: [{ stat: 'item_numsockets', func: 14 }], min: 2, max: 2 },
];

/**
 * Krampus's Lash (HOR-9184, the owner, 6 Dec): the Frost Grump's Krampus weapon, on D2's Knout, a flail, the one
 * hireling who takes maces (mercGear.ts), for twelve more stolen presents past the Mask's (quests.ts lashOwed). Made to
 * stand beside the hireling's weapon at depth, Infinity on the Desert Mercenary (live, 6 Dec: 93% of mercs at T600+):
 * its level 12 Conviction aura, Krampus judging the naughty; +250% Enhanced Damage, 40% Crushing Blow and Prevent
 * Monster Heal, Infinity's; a level 20 Frost Nova on kill in its Chain Lightning's place; -20% to Enemy Cold Resistance
 * for his Arctic Blast, and Freezes Target. Required level 45, every value fixed.
 */
const lashProps = (): OwnProp[] => [
  { stats: [{ stat: 'item_aura', func: 22 }], min: 12, max: 12, par: CONVICTION },
  { stats: [{ stat: 'item_maxdamage_percent', func: 1 }, { stat: 'item_mindamage_percent', func: 3 }], min: 250, max: 250 },
  fixed('item_crushingblow', 40),
  fixed('item_preventheal', 1),
  { stats: [{ stat: 'item_skillonkill', func: 11 }], min: 50, max: 20, par: FROST_NOVA },
  fixed('passive_cold_pierce', 20),
  fixed('item_freeze', 1),
];

/**
 * Krampus's Hide (HOR-9188, the owner, 6 Dec): the Frost Grump's Krampus body armour, on D2's Demonhide Armor, for twelve
 * more stolen presents past the Lash's (quests.ts hideOwed). Beside what deep hirelings wear there (live, 6 Dec:
 * Arkaine's Valor and Chains of Honor on 210 of 252 Desert Mercenaries at T600+): their +2 to All Skills, Damage Reduced
 * by 15% and +40 to All Resistances; and a Lower Resist curse on his blows (gearSkills.ts: a hireling's casts it on
 * the monster he strikes), what neither hireling's own multiplier gives a caster: Might and Heart of Wolverine raise
 * only her weapon blows. Required level 45, every value fixed.
 */
const hideProps = (): OwnProp[] => [
  fixed('item_allskills', 2),
  fixed('damageresist', 15),
  {
    stats: [
      { stat: 'fireresist', func: 1 },
      { stat: 'lightresist', func: 1 },
      { stat: 'coldresist', func: 1 },
      { stat: 'poisonresist', func: 1 },
    ],
    min: 40,
    max: 40,
  },
  { stats: [{ stat: 'item_skillonhit', func: 11 }], min: 15, max: 15, par: LOWER_RESIST },
];

/**
 * Krampus's Horns (HOR-9089, items.ts KRAMPUS_HORNS), the Stolen Presents' reward. The owner's (4 Dec): Gifts and
 * Frost, "+2 skills, life, magic find, gold, cold", then the same day "buff horns to +3 skills", with a level 20
 * Blizzard on kill (D2's skill 59) for the 6% life stolen, which only a melee hero takes. Required level 45, every
 * value fixed. +4 to All Skills since 5 Dec (the owner, HOR-9141: "krampus horns needs to go to +4 skills and only
 * that helm"): crafted helms reach +3 since 20261205.1, and the Horns stays the one helm above them. +3 to Blizzard and
 * Holy Freeze since HOR-9177 (hornsProps). Krampus's Mask beside it (maskProps), Krampus's Lash (lashProps) and Krampus's Hide (hideProps).
 */
export const OWN_UNIQUES: Record<string, { level: number; props: OwnProp[] }> = {
  "Krampus's Horns": { level: 45, props: hornsProps() },
  "Krampus's Mask": { level: 45, props: maskProps() },
  "Krampus's Lash": { level: 45, props: lashProps() },
  "Krampus's Hide": { level: 45, props: hideProps() },
};

/**
 * The rows a unique of ours had before its own (HOR-9177), newest first: a copy found under one is legit still, and
 * brought up to its row as it's read (items.ts upgradeOwnUnique), its stats rolled again from its seed. The Horns of
 * 20261205.2 and .3 (+4 and the proc), and of 20261205.1 (+3 and the proc).
 */
export const OWN_PAST: Record<string, { level: number; props: OwnProp[] }[]> = {
  "Krampus's Horns": [
    { level: 45, props: hornsBefore(4) },
    { level: 45, props: hornsBefore(3) },
  ],
};

/**
 * What a unique of ours gives Tools of the Trade's lines (craft.ts uniqueLines, HOR-9141), apart from its own row: the
 * Horns as 20261205.1 had it, +3 to All Skills and the proc. That build put the Horns among a helm's uniques, so crafted
 * helms reach +3 to All Skills and take its 20% Increase Maximum Life, and the owner kept that (5 Dec: "crafted goes now
 * to +3 ... we need to keep that"). Frozen here: the Horns' own numbers move without moving a single crafted item, as its
 * +4, its Blizzard and its aura do. A unique of ours with no row here gives crafts nothing: Krampus's Mask, Lash and Hide.
 */
export const CRAFT_ROWS: Record<string, { level: number; props: OwnProp[] }> = {
  "Krampus's Horns": { level: 45, props: hornsBefore(3) },
};

/** Whether a unique is one of ours, whose row no extraction holds. */
export const isOwnUnique = (name: string) => Object.hasOwn(OWN_UNIQUES, name);
