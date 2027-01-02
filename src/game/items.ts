import { SimMath } from './simMath.ts';
import { drawingFrom, idRandom, simRandom } from './simRandom.ts';
import { addFcr, fcrPoints } from './fcr.ts';
import { energyDamageOf, TOUCH } from './config.ts';
import { ACT_LENGTH, ACTS, zoneAt } from './acts/index.ts';
import type { ClassName } from './classes/kit.ts';
import {
  CLASS_TREES,
  classOfStat,
  classSkillStat,
  SKILL_PAGES,
  treeOfStat,
  treeStat,
  type ClassSkillStat,
  type TreeStat,
} from './classes/trees.ts';
import { addFrw } from './frw.ts';
import { procLine, runCharges } from './gearHooks.ts';
import {
  baseInfo,
  blockFactor,
  describeStats,
  hasItemStats,
  indestructibleRow,
  itemRanges,
  itemRatios,
  rangeKey,
  itemString,
  rangeText,
  AR_PER_POINT,
  baseDefense,
  upgradedDefense,
  bonusPlacesOn,
  MANA_CAST_RATE,
  MANA_INCOME,
  MANA_POOL,
  rollDefense,
  rollSetItemStats,
  alwaysOnStats,
  hasRunewords,
  hasRunewordRow,
  rollRunewordStats,
  runesOnly,
  socketsAt,
  socketsPar,
  type RuneSlot,
  unparredPlaces,
  requirementPercent,
  rollUniqueStats,
  fixedRowStats,
  setBonusStats,
  setItemLevelReq,
  skillLevelReq,
  hasStaffMods,
  isSingleSkillStat,
  staffSkills,
  statClasses,
  statMods,
  type ChargesLeft,
  type ItemRatio,
  type ItemStat,
  type QualityRatio,
  uniqueLevelReq,
  withOtherInstallRow,
  withUniqueRow,
} from './itemStats.ts';
import { OWN_PAST, OWN_UNIQUES } from './ownUniques.ts';
import { asReduced, DEFENSE_ROLLS } from './defense.ts';
import { keepGearLife, LIFE_SCALE, lifePerVitality } from './life.ts';
import { SET_ITEMS as CLASSIC_SET_ITEMS, type SetItemDef } from './setList.ts';
import { RUNES, RUNEWORDS as CLASSIC_RUNEWORDS, TERROR_RUNE_LEVEL, TOP_RUNES, type RunewordDef } from './runewordList.ts';
import { D2R_SHARED_UNIQUES } from './d2rItems.ts';
import { D2R_UNIQUES, GRIMOIRE_UNIQUES, GRIMOIRES, WARLOCK_RUNEWORDS, WARLOCK_SET_ITEMS } from './classes/warlockItems.ts';
import { installedClasses, warlockInstalled, warlockPoolsAside, withoutWarlockPools } from './classes/warlockInstalled.ts';
import { describeQuestItem, isBound, isCodex, isQuestItem, questItemSize, readQuestItem } from './questItems.ts';
import type { QuestId } from './quests.ts';
import { ROLL_MARGIN } from '../leaderboard/rolls.ts';
import { FORGEABLE, readForge, type ForgeState } from '../leaderboard/forge.ts';
import { itemTemperMost, itemTempers, temperedItem } from './forge.ts';
import { addBaseChains, baseUp } from '../leaderboard/baseChains.ts';
import { addStrikes, strikeStats, type StrikeStats } from './strikes.ts';
import { ELEMENTS, type Element, type LeftHand, type Player } from './types.ts';

// `quest`: D2's quest items Cain's quests pay (questItems.ts, HOR-1636), worn by no one. Wirt's Leg stays a weapon.
// `charm`: D2's Small, Large and Grand Charms (HOR-1367), worn by no one: they count from the Charms window (CHARMS).
// `jewel`: D2's Jewel (HOR-4663), worn by no one: it counts from a socket of a worn item (withSocketed).
// `essence`: Larzuk's Essence (HOR-4663), this game's socketing drop: it stacks, and gives an item Larzuk's sockets.
export type ItemType = 'weapon' | 'head' | 'amulet' | 'shield' | 'quiver' | 'body' | 'gloves' | 'ring' | 'belt' | 'boots' | 'charm' | 'jewel' | 'essence' | 'quest';
/** The types a base has: every one but `quest`. A charm, a jewel and the essence are, but no slot takes them (WornType). */
export type GearType = Exclude<ItemType, 'quest'>;
/** The types a paper doll's slots take: a base's, but a charm's, a jewel's or the essence's. */
export type WornType = Exclude<GearType, 'charm' | 'jewel' | 'essence'>;
export type EquipSlot = 'weapon' | 'head' | 'amulet' | 'shield' | 'body' | 'gloves' | 'ring1' | 'ring2' | 'belt' | 'boots';
// `set`: D2's set items (HOR-174, setList.ts), between rare and unique as D2 rolls them. `crafted`: D2's orange quality,
// made only by Tools of the Trade (HOR-8111, craft.ts), never dropped.
export type ItemRarity = 'normal' | 'magic' | 'rare' | 'set' | 'runeword' | 'unique' | 'crafted';
type BaseStatId =
  | 'allSkills'
  // "+N to Fire Skills" on every fire skill, whatever the class (Magefist's); magic gear rolls its class's trees now.
  | 'fireSkills'
  | 'coldSkills'
  | 'lightningSkills'
  | 'damage'
  // A weapon's own damage: raises the class's weapon skills (arrows, javelins, swings, throws), not its spells.
  | 'attackDamage'
  | 'damageReduction'
  // D2's attribute points, each doing a fifth of a level-up's pick of it (upgrades.ts ATTRIBUTE_DEFS). Vitality is Life.
  | 'strength'
  | 'dexterity'
  | 'energy'
  | 'life'
  | 'regen'
  | 'fcr'
  | 'frw'
  | 'goldFind'
  | 'magicFind'
  | 'pickup'
  // The rest only come with uniques' D2 properties (itemStats.ts, HOR-164). Vitality is D2's: its class's life a point.
  | 'vitality'
  // Life per character level, in eighths (D2's hp/lvl).
  | 'lifePerLevel'
  | 'fireResist'
  | 'coldResist'
  | 'lightningResist'
  | 'poisonResist'
  | 'maxFireResist'
  | 'maxColdResist'
  | 'maxLightningResist'
  | 'maxPoisonResist'
  // +% to an element's skill damage, on that element's mastery.
  | 'fireMastery'
  | 'coldMastery'
  | 'lightningMastery'
  | 'poisonMastery'
  // +% to magic skill damage (HOR-4663: a jewel's caster row), on the hero's magic mastery: no D2 item has it.
  | 'magicMastery'
  // -% to an element's enemy resistance, off every monster's resistance short of immunity (combat.ts resistance, HOR-732).
  | 'firePierce'
  | 'coldPierce'
  | 'lightningPierce'
  | 'poisonPierce'
  // -% to Enemy Magic Resistance (D2R's passive_mag_pierce, the Warlock's grimoires and HOR-9458's uniques), as the four.
  | 'magicPierce'
  // The hero's Magic Resist % (D2's magicresist on her: Black Cleft's cost, Bane's Wraithskin, HOR-9458).
  | 'magicResist'
  // D2R's Sunder Charms (HOR-9458): "Monster <element> Immunity is Sundered", each its element's (combat.ts sundered).
  | 'fireSunder'
  | 'coldSunder'
  | 'lightningSunder'
  | 'poisonSunder'
  | 'physicalSunder'
  | 'magicSunder'
  // Attack Rating as a percent, which crits here (itemStats.ts AR_PER_POINT).
  | 'attackRating'
  | 'deadlyStrike'
  // Deadly Strike per character level, in eighths.
  | 'deadlyPerLevel'
  | 'crushingBlow'
  | 'openWounds'
  | 'lifeLeech'
  | 'pierce'
  | 'undeadDamage'
  | 'demonDamage'
  // The average damage flat damage adds to a blow, any element's (gearTotals turns it into Attack Damage).
  | 'flatDamage'
  // D2's weapon properties as D2 words and adds them up (HOR-227), a magic affix's and a unique's alike; gearTotals
  // turns them into what they do here: Enhanced Damage into Attack Damage, added damage into flat damage, Increased
  // Attack Speed and Mana Stolen into Faster Cast Rate.
  | 'enhancedDamage'
  | 'minDamage'
  | 'maxDamage'
  | 'fireMinDamage'
  | 'fireMaxDamage'
  | 'coldMinDamage'
  | 'coldMaxDamage'
  | 'lightningMinDamage'
  | 'magicMinDamage'
  | 'magicMaxDamage'
  | 'lightningMaxDamage'
  | 'attackSpeed'
  | 'manaLeech'
  // D2's tohit, "+N to Attack Rating" in D2 points (HOR-230), a magic affix's and a unique's: gearTotals turns it into
  // attackRating, a quarter of a percent a point (itemStats.ts AR_PER_POINT).
  | 'attackRatingPoints'
  // D2's item_armor_percent, "+N% Enhanced Defense": a magic or rare armour's prefix (magicprefix.txt group 101, ac%,
  // HOR-258) and a unique's (HOR-312) alike. gearTotals turns each item's into Damage Reduction
  // (enhancedDefenseReduction).
  | 'enhancedDefense'
  // D2's maxmana, "+N to Mana" (HOR-258): a magic affix's (magicprefix.txt group 115), a unique's and an orb's automagic.
  // gearTotals makes it the Faster Cast Rate a unique's mana always made, a quarter of a percent a point (MANA_POOL).
  | 'mana'
  // D2's normal_damage_reduction, "Damage Reduced by N" (HOR-313): a magic affix's (magicsuffix.txt group 1, red-dmg)
  // and a unique's. gearTotals makes it the Damage Reduction a unique's always made, a third of a percent a point.
  | 'damageReduced'
  // D2's hpregen, "Replenish Life +N" in D2's points (HOR-313): a magic affix's (magicsuffix.txt group 19) and a
  // unique's. gearTotals makes it a third as much `regen` (life a second), as a unique's always made. `regen` itself is
  // this game's old of Regeneration to of Revivification, which a save's items may still hold.
  | 'replenishLife'
  // D2's poisonmindam and poisonmaxdam (HOR-235): poison a frame in 256ths, the min's mod carrying the length in frames
  // (D2's poisonlength), one mod each for a magic affix (dmg-pois, HOR-230), a voodoo head's automagic (pois-min,
  // pois-max, pois-len) and a unique's poison alike. gearTotals adds them up as D2 does (poisonOf) and turns them into
  // their dose in points, which it puts into flat damage.
  | 'poisonMinDamage'
  | 'poisonMaxDamage'
  // Attacker Takes Damage and Attacker Takes Lightning Damage, in D2 points.
  | 'thorns'
  | 'lightningThorns'
  | 'lifeAfterKill'
  // Life after each Demon Kill, in D2 points (HOR-754).
  | 'lifeAfterDemonKill'
  | 'cannotBeFrozen'
  // Half Freeze Duration, counted by the items that give it (HOR-754).
  | 'halfFreeze'
  | 'poisonLength'
  // HOR-171's. +/- Light Radius in D2's subtiles.
  | 'lightRadius'
  // Increased Chance of Blocking, plus the worn shield's own Chance to Block (gearTotals); `shield` counts the shield.
  | 'block'
  | 'shield'
  | 'fasterBlock'
  // Absorb, by element: flat D2 points, percent, and per character level in eighths.
  | 'absorbFire'
  | 'absorbCold'
  | 'absorbLightning'
  | 'absorbMagic'
  | 'absorbFirePercent'
  | 'absorbColdPercent'
  | 'absorbLightningPercent'
  | 'absorbFirePerLevel'
  | 'absorbColdPerLevel'
  | 'absorbLightningPerLevel'
  // Magic Damage Reduced, in D2 points; Defense vs. Missile as Damage Reduction against missiles, and Defense vs. Melee
  // against melee blows (HOR-1019).
  | 'magicReduced'
  | 'missileReduction'
  | 'meleeReduction'
  // HOR-1019: Increase Maximum Life N%, a share of her own life (applyGear); +N% to Experience Gained.
  | 'lifePercent'
  | 'addExperience'
  // What the hero's attacks do to a monster they hit (strikes.ts): blind, freeze (its points), slow (percent), flee
  // (percent chance), knockback, Ignore Target's Defense, -% Target Defense, Prevent Monster Heal.
  | 'blindTarget'
  | 'freezeTarget'
  | 'slowTarget'
  | 'fleeTarget'
  | 'knockback'
  | 'ignoreDefense'
  | 'targetDefense'
  // -N to Monster Defense per Hit, in D2 Defense (HOR-754).
  | 'defensePerHit'
  | 'preventHeal'
  | 'restInPeace'
  // Attack Rating against Undead and Demons, as a percent (itemStats.ts AR_PER_POINT), which crits against them.
  | 'undeadAttackRating'
  | 'demonAttackRating'
  // Fires Magic Arrows and Fires Explosive Arrows or Bolts, at the item's level of the skill.
  | 'magicArrows'
  | 'explosiveArrows'
  // Mana per character level, in eighths, as Faster Cast Rate (itemStats.ts MANA_POOL).
  | 'manaPerLevel'
  // D2R's chance for finishing moves to not consume charges, a percent (HOR-7670: Mosaic; classes/assassin.ts).
  | 'chargeKeep'
  // HOR-365: the rest of D2's per-character-level properties, in eighths, each on the flat stat it scales at the hero's
  // level (levelledTotals): Vitality, Maximum Damage, Defense (as Damage Reduction, ÷60), Magic Find, Damage to Demons,
  // Lightning Resist and Attacker Takes Damage. HOR-1023: Attack Rating and Bonus to Attack Rating, in halves a level
  // (item_tohit_perlevel and item_tohitpercent_perlevel's op param 1). HOR-1019: Strength, Dexterity, Enhanced Maximum
  // Damage, Damage to Undead and Extra Gold in eighths; Attack Rating against Undead and against Demons in halves.
  | 'vitalityPerLevel'
  | 'maxDamagePerLevel'
  | 'defensePerLevel'
  | 'magicFindPerLevel'
  | 'demonDamagePerLevel'
  | 'lightningResistPerLevel'
  | 'thornsPerLevel'
  | 'attackRatingPerLevel'
  | 'attackRatingPercentPerLevel'
  | 'strengthPerLevel'
  | 'dexterityPerLevel'
  | 'maxDamagePercentPerLevel'
  | 'undeadDamagePerLevel'
  | 'goldFindPerLevel'
  | 'undeadAttackRatingPerLevel'
  | 'demonAttackRatingPerLevel'
  // HOR-174: Maximum Fire, Cold and Lightning Damage a level, in eighths, which only sets carry (Heaven's Brethren,
  // Vidala's Rig and Arctic Gear, Milabrega's Regalia): on that element's maximum damage at the hero's level.
  | 'fireMaxDamagePerLevel'
  | 'coldMaxDamagePerLevel'
  | 'lightningMaxDamagePerLevel'
  // HOR-1367: the charms' own D2 stats. armorclass, "+N Defense" (magicprefix.txt group 101's ac): Damage Reduction at a
  // sixtieth a point, as a unique's armorclass. item_fastergethitrate, "+N% Faster Hit Recovery" (magicsuffix.txt group
  // 18's balance1-3), on the hero's get-hit (combat.ts hitRecovery).
  | 'defense'
  | 'fhr'
  // HOR-5223 (the owner, 31 Oct): the hero runs without stamina here, so D2's stamina stats are life regeneration.
  // maxstamina, "+N Maximum Stamina" (group 109's stam, a unique's): a third of a Replenish Life point's life a second a
  // point (STAMINA_REGEN); item_stamina_perlevel the same by level. staminarecoverybonus, "Heal Stamina Plus N%", and
  // item_regenstamina_perlevel: N% more of all her life regeneration (Player.regenPercent).
  | 'stamina'
  | 'staminaPerLevel'
  | 'healStamina'
  | 'healStaminaPerLevel'
  // item_reducedprices, "Reduces all Vendor Prices N%" (Gheed's Fortune's, Edge's): off what Charsi and Gheed ask the
  // hero who wears it or whose Charms window holds it (meta.ts vendorDiscount).
  | 'reducedPrices';
/** "+N to <skill>": D2's single-skill mod, on one of the kit's skills by its id. */
export type SkillStat = `skill:${string}`;
/**
 * A proc, a charge or an aura (gearSkills.ts): proc:hit:lightning:16 (its chance), charge:grimWard:13 (its charges),
 * aura:sanctuary (its level).
 */
export type GearSkillStat = `proc:${string}` | `charge:${string}` | `aura:${string}`;
/**
 * "+N to <skill>" of another class's list, D2's oskill (item_nonclassskill), on one of the kit's skills by its id: apart
 * from a single skill's, as another class casts it from the gear (gearSkills.ts, HOR-180).
 */
export type OskillStat = `oskill:${string}`;
/**
 * A gear stat; +tree skills are D2's skilltab mods, one stat per class tree, and +class skills D2's "+N to <Class>
 * Skill Levels", one stat per class (classes/trees.ts).
 */
export type StatId = BaseStatId | TreeStat | ClassSkillStat | SkillStat | OskillStat | GearSkillStat;

export interface Mod {
  stat: StatId;
  value: number;
  /** Comes with the base item (armor's damage reduction, an orb's damage) rather than an affix. */
  implicit?: boolean;
  /** A class base's automagic.txt mod (an Amazon bow's +1 to Bow and Crossbow Skills): a property, but no affix. */
  auto?: boolean;
  /** One of a class base's StaffMods (HOR-5878: a Primal Helm's +3 to Battle Orders): a property, but no affix. */
  staff?: boolean;
  /** A poisonMinDamage mod's length in frames, 25 a second (D2's poisonlength); no other mod has one. */
  length?: number;
}

export interface Item {
  id: string;
  base: string;
  type: ItemType;
  rarity: ItemRarity;
  name: string;
  /** Its price level, which its sell price goes by: where it was made (priceLevel, HOR-3051), once its run's minute. */
  level: number;
  /** What it does in this game: its affixes, or a unique's D2 stats in this game's terms (from `stats`). */
  mods: Mod[];
  /** A unique's or set item's D2 properties as it rolled them (HOR-164), which its tooltip lists and its mods come from. */
  stats?: ItemStat[];
  /**
   * A set item's green bonuses as it rolled them (HOR-174), by place (setitems.txt aprop1-5): each place's stats work
   * while enough of its set is worn (withSetBonuses), and none of them is in its mods.
   */
  bonus?: ItemStat[][];
  /** A unique armour's D2 base defense as rolled (armor.txt minac-maxac), before its Enhanced Defense and Defense. */
  defense?: number;
  /**
   * An ethereal runeword (HOR-180): its base's damage, or its defense, half again, and 10 less Strength and Dexterity
   * asked, as D2's ethereal items. A unique's is its name's (isEthereal), never this.
   */
  ethereal?: true;
  /**
   * Its top-left cell in the inventory or stash it lies in (HOR-181), as a D2 item keeps its column and row: where it
   * was put down. None anywhere else (worn, on the floor, in Charsi's stock), or past the grid's room.
   */
  at?: { x: number; y: number };
  /** A quest item's quest, whose reward it is (HOR-1636): using it marks that quest, so a copy does nothing. */
  quest?: QuestId;
  /** The roll it came from (HOR-2866, RollStamp): rolled again from it, an item edited since doesn't match (rollMatches). */
  roll?: RollStamp;
  /** The gold it cost from a vendor: gambled or imbued (HOR-3533), a ware or a Buy Back (HOR-4744): Charsi never pays more for it (meta.ts charsiPays). */
  paid?: number;
  /** In a gamble's offer (HOR-5561, GambleRoll): what D2 decides as its window fills. A bought item has none. */
  gambleRoll?: GambleRoll;
  /**
   * How many sockets it has (HOR-4663, D2's "Socketed (n)"): a unique's or set item's own (ownSockets), or Larzuk's from
   * Larzuk's Essence (larzukSockets). Never a runeword's, whose runes fill its base's (its box counts them). Its roll
   * never holds them, so rollMatches reads it as rolled.
   */
  sockets?: number;
  /** The jewels in its sockets (HOR-4663), in the order they went in, each an item of its own; never more than `sockets`. */
  socketed?: Item[];
  /** A stack's size (HOR-4663): essences and the Horadric Codex stack, up to STACK_MOST. None is one. */
  count?: number;
  /**
   * What Charsi's Forge did to it (HOR-6256): its tempers and its upgrade. Its lines as rolled stay in
   * `mods` and `stats`, so its roll still matches; forge.ts temperedItem puts the tempers on.
   */
  forge?: ForgeState;
  /**
   * Burning Essences of Terror paid for a try at the Forge whose answer never came, not even a look's (HOR-6256): held
   * till the service says whether it rolled it (Game.ts settleHeld), then given back or kept.
   */
  forgeHeld?: number;
  /**
   * Burning Essences of Terror owed back for this item's tempers (HOR-6743: a magic item's reset) that had no room in
   * the inventory yet: given as room comes (Game.ts settleForge).
   */
  forgeOwed?: number;
  /** The id of a claim on essences owed back, kept till the service answers it (forgeSend.ts claimForge, HOR-6743). */
  forgeClaim?: string;
  /**
   * The line its last Forge try raised (HOR-7782, leaderboard/forge.ts LastTemper): set by a temper that took, gone
   * with any other try. Undo takes back that temper alone. Beside `forge`, never in it: a build before it reads the
   * Forge state strictly and would drop the item's tempers over a key it doesn't know, where it drops this alone.
   */
  forgeLast?: string;
  /**
   * A crafted item's recipe (HOR-8111, craft.ts): the lines Tools of the Trade's picks gave it, from which its stats,
   * name and defense are made again (craft.ts craftedItem). An item whose lines aren't its recipe's is refused.
   */
  craft?: CraftRecipe;
}

/**
 * What a crafted item was made from (HOR-8111): each line's key (craft.ts) and its tier, 0 white to 3 unique, in the
 * order they were picked, and the seed its name and defense drew from.
 */
export interface CraftRecipe {
  lines: [key: string, tier: number][];
  seed: number;
}

/**
 * What a gamble's offer decided for one of its places as its window filled, as D2 1.14 decides it (HOR-5561): the
 * base it was filled with (a ring, an amulet or one of GAMBLE_CHAINS') and the item level rolled for it. The item's own
 * base is what that base turned into at that item level (gambleUpgrade), so the window shows what's bought, and its
 * purchase rolls at that item level.
 */
export type GambleRoll = { from: string; ilvl: number };

/**
 * The roll an item came from (HOR-2866): ROLL_VERSION, the seed its roll drew every number from, its item level and the
 * class it rolled for (a class's affixes and +skills). Its base, rarity and level are the item's own.
 */
export type RollStamp = [version: number, seed: number, ilvl: number, cls?: ClassName];

/**
 * The rolls' version (HOR-2866): raised whenever the same seed would roll another item (an affix, weight, unique or
 * draw order changed). An item stamped with an older one isn't rolled again, but for 1's (STAFF_ROLL); tests/itemSeeds.test.ts
 * holds the rolls' fingerprint to it.
 */
export const ROLL_VERSION = 2;

/**
 * The version whose rolls first draw a class base's StaffMods (HOR-5878), after everything else, so a seed stamped 1
 * rolls what it did then with none (rolledOn's `version`) and is still rolled again. An item rolled where the tables have
 * no StaffMods (an extraction older than them) is stamped 1: it rolled none either.
 */
const STAFF_ROLL = 2;

/** Whether `version` is one an item's roll is rolled again at (rollMatches). */
const rolledAgainAt = (version: number) => version === ROLL_VERSION || version === STAFF_ROLL - 1;

/** mulberry32: an item's roll draws its numbers from its seed. */
function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `roll` with simRandom drawing from `seed`, and simRandom as it was after (the world's, or a test's). */
const seeded = <T>(seed: number, roll: () => T): T => drawingFrom(seededRandom(seed), roll);

/** A roll's seed, one draw of the world's own generator (simRandom.ts, HOR-1647). */
const newSeed = () => Math.floor(simRandom() * 4294967296);

/**
 * Whether rolls draw from seeds of their own: always in the game and the harness. The tests turn it off
 * (`globalThis.d2sItemSeeds = false`, tests/setup.ts), as many steer the game's draws to a roll's least or most, and back
 * on where they test the seeds.
 */
const seedsOn = () => (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds !== false;

/**
 * Every base stat, plus the +tree, +class and single skills the gear has. Poison's min and max are its dose in points
 * there, and poisonFrames how long it lasts; weaponAverage is the worn weapon's own average damage, which flat damage
 * adds to (gearTotals, levelledTotals).
 */
export type StatTotals = Record<BaseStatId, number> &
  Partial<Record<TreeStat | ClassSkillStat | SkillStat | OskillStat | GearSkillStat, number>> & {
    poisonFrames: number;
    weaponAverage: number;
    /** The worn weapon's own maximum damage, which Enhanced Maximum Damage a level raises (levelledTotals, HOR-1019). */
    weaponMax?: number;
    /** An ethereal weapon's weaponAverage had it not been ethereal (etherealBlow, HOR-8605); unset for any other. */
    weaponPlainAverage?: number;
    /** With a weapon in each hand (HOR-374): the left hand's Attack Damage, as gearTotals counts it. */
    offhandAttackDamage?: number;
    /** The held weapon's weapons.txt StrBonus and DexBonus, a hundredth each (weaponBonus, HOR-1068); unset with none. */
    strBonus?: number;
    dexBonus?: number;
    /**
     * The held weapon's D2 item type (weapons.txt type: axe, swor, mace...), for the weapon masteries (HOR-1102): its
     * place in ITEM_TYPE_CODES, so the totals stay numbers.
     */
    weaponType?: number;
    /** Her armour's and charms' Defense in D2's points (HOR-5089, itemDefense), the D2 Defense monsters roll against. */
    armorDefense?: number;
    /**
     * The held weapon's own Enhanced Damage, its jewels' with it (HOR-6337): D2 raises the weapon's base damage by it
     * (itemstatcost op 13) before the rest of the Enhanced Damage joins the percentage sum (weaponRecipe.ts).
     */
    weaponEnhancedDamage?: number;
    /** The held weapon's speed (weapons.txt speed, WSM: −30 a fast Phase Blade), a weapon in each hand their average (HOR-6337). */
    weaponSpeed?: number;
    /** Gear's own Faster Cast Rate, before its attack speed's and mana lines' share joins it in `fcr` (HOR-6337). */
    gearFcr?: number;
    /**
     * Of damageReduction, what her Defense gives (HOR-5089): bases' own, Enhanced Defense, a unique's and a charm's
     * +Defense, Defense a level. It leaves Damage Reduced once Defense is its own stat (defense.ts asReduced, gearReduced).
     */
    defenseReduction?: number;
  };

/**
 * What a weapon is. Drops roll a kind first, the playing class's own kinds more often (WIELDS), then a base of that
 * kind by D2's treasure classes (pickBase). A class's own armour counts as its own kind the same way.
 */
export type WeaponKind =
  | 'orb'
  | 'wand'
  | 'staff'
  | 'bow'
  | 'crossbow'
  | 'javelin'
  | 'spear'
  | 'polearm'
  | 'dagger'
  | 'scepter'
  | 'mace'
  | 'sword'
  | 'axe'
  | 'throwing'
  | 'claw';

/**
 * D2's item types (itemtypes.txt Code) the game's bases and affixes name: what each also counts as (Equiv1, Equiv2) and,
 * for a class's own, its class (Class). A Stag Bow is an Amazon Bow, so a Bow, a Missile Weapon and a Weapon, and an
 * Amazon Item; a Throwing Axe is a Combo Weapon and an Axe, never a Spear or a Missile Weapon.
 */
const ITEM_TYPES: Record<string, { equiv: string[]; cls?: ClassName }> = {
  weap: { equiv: [] },
  mele: { equiv: ['weap'] },
  miss: { equiv: ['weap'] },
  thro: { equiv: ['weap'] },
  comb: { equiv: ['mele', 'thro'] },
  blun: { equiv: ['mele'] },
  rod: { equiv: ['blun'] },
  armo: { equiv: [] },
  shld: { equiv: ['armo', 'seco'] },
  seco: { equiv: [] },
  misc: { equiv: [] },
  clas: { equiv: [] },
  amaz: { equiv: ['clas'], cls: 'amazon' },
  barb: { equiv: ['clas'], cls: 'barbarian' },
  necr: { equiv: ['clas'], cls: 'necromancer' },
  pala: { equiv: ['clas'], cls: 'paladin' },
  sorc: { equiv: ['clas'], cls: 'sorceress' },
  assn: { equiv: ['clas'], cls: 'assassin' },
  drui: { equiv: ['clas'], cls: 'druid' },
  shie: { equiv: ['shld'] },
  tors: { equiv: ['armo'] },
  helm: { equiv: ['armo'] },
  glov: { equiv: ['armo'] },
  boot: { equiv: ['armo'] },
  belt: { equiv: ['armo'] },
  ring: { equiv: ['misc'] },
  amul: { equiv: ['misc'] },
  scep: { equiv: ['rod'] },
  wand: { equiv: ['rod'] },
  staf: { equiv: ['rod'] },
  bow: { equiv: ['miss'] },
  xbow: { equiv: ['miss'] },
  axe: { equiv: ['mele'] },
  club: { equiv: ['blun'] },
  swor: { equiv: ['mele'] },
  hamm: { equiv: ['blun'] },
  knif: { equiv: ['mele'] },
  spea: { equiv: ['mele'] },
  pole: { equiv: ['mele'] },
  mace: { equiv: ['blun'] },
  tkni: { equiv: ['comb', 'knif'] },
  taxe: { equiv: ['comb', 'axe'] },
  jave: { equiv: ['comb', 'spea'] },
  circ: { equiv: ['helm'] },
  h2h: { equiv: ['mele', 'assn'], cls: 'assassin' },
  h2h2: { equiv: ['h2h'], cls: 'assassin' },
  orb: { equiv: ['weap', 'sorc'], cls: 'sorceress' },
  head: { equiv: ['shld', 'necr'], cls: 'necromancer' },
  ashd: { equiv: ['shld', 'pala'], cls: 'paladin' },
  phlm: { equiv: ['helm', 'barb'], cls: 'barbarian' },
  pelt: { equiv: ['helm', 'drui'], cls: 'druid' },
  cloa: { equiv: ['tors', 'assn'], cls: 'assassin' },
  abow: { equiv: ['bow', 'amaz'], cls: 'amazon' },
  aspe: { equiv: ['spea', 'amaz'], cls: 'amazon' },
  ajav: { equiv: ['jave', 'amaz'], cls: 'amazon' },
  // HOR-1367: D2's charms, each size its own type (Small Charm scha, Large mcha, Grand lcha), all of them Charms.
  char: { equiv: ['misc'] },
  scha: { equiv: ['char'] },
  mcha: { equiv: ['char'] },
  lcha: { equiv: ['char'] },
  // HOR-4663: D2's Jewel, and Larzuk's Essence's own type, which no D2 table has.
  jewl: { equiv: ['misc'] },
  larz: { equiv: ['misc'] },
  // HOR-6256: Charsi's Burning Essence of Terror's own type, as Larzuk's.
  bete: { equiv: ['misc'] },
  // HOR-8111: Tools of the Trade's two essences' own types.
  cehr: { equiv: ['misc'] },
  fedr: { equiv: ['misc'] },
  // HOR-715: D2's quivers, Arrows a Bow Quiver and Bolts a Crossbow Quiver, both Missiles, which are Miscellaneous.
  misl: { equiv: ['misc'] },
  bowq: { equiv: ['misl'] },
  xboq: { equiv: ['misl'] },
  // HOR-4429: the Warlock's own (itemtypes.txt warl, and grim, his grimoire: a Shield), in his playtest alone, last.
  ...(warlockInstalled && { warl: { equiv: ['clas'], cls: 'warlock' as const }, grim: { equiv: ['shld', 'warl'], cls: 'warlock' as const } }),
};

/** ITEM_TYPES' codes, in order: StatTotals.weaponType is a place in it. */
const ITEM_TYPE_CODES = Object.keys(ITEM_TYPES);

/**
 * Whether D2 item type `itype` is a `of`: the same type, or one it counts as through itemtypes.txt's Equiv columns. A
 * type itemtypes.txt hasn't got (magicprefix.txt's "staff") is nothing's.
 */
export function isItemType(itype: string, of: string): boolean {
  if (itype === of) return Object.hasOwn(ITEM_TYPES, of);
  return (ITEM_TYPES[itype]?.equiv ?? []).some((parent) => isItemType(parent, of));
}

interface Base {
  name: string;
  type: GearType;
  /** Inventory cells, D2 sizes. */
  size: [number, number];
  /**
   * A minute of a Normal run, which its gamble cost goes by (baseCost): before HOR-220 the first minute it dropped in;
   * for HOR-220's bases, the Normal minute whose item level (itemLevelAt) reaches its qlvl, at most the run's 30. Which
   * bases drop goes by `qlvl` against the drop's treasure class (baseCap), not by this.
   */
  level: number;
  implicit?: Mod;
  /** A class-specific base (its D2 item type's itemtypes.txt Class): only that class can use it. */
  cls?: ClassName;
  kind?: WeaponKind;
  /** weapons.txt damage, for the hover box: one-hand (mindam-maxdam) and two-hand (2handmindam-2handmaxdam). */
  oneHand?: [number, number];
  twoHand?: [number, number];
  /** weapons.txt 1or2handed: a two-handed sword the Barbarian can swing in one hand, beside a shield. */
  oneOrTwo?: true;
  /** Its D2 row (weapons.txt, armor.txt, misc.txt): code, item type, item level (qlvl) and a weapon's speed. */
  code: string;
  itype: string;
  qlvl: number;
  speed?: number;
  /**
   * HOR-220's bases: the base already in the game whose D2 art (armor.txt / weapons.txt invfile, flippyfile, and its
   * look on a hero) this one shares, as D2's exceptional and elite bases share their normal one's. Drawn with it until
   * an extraction lists this base under its own name (tools/item-codes.ts).
   */
  art?: string;
  /** armor.txt block, for a shield HOR-220 or HOR-259 added, until itemstats.json lists it (itemStats.ts baseInfo). */
  block?: number;
  /**
   * A quiver's (HOR-715): the weapon it goes beside (itemtypes.txt's Quiver column: a Bow Quiver's bow, a Crossbow
   * Quiver's xbow), whose D2 item type its affixes and rare words go by (affixType), the owner's departure from D2.
   */
  quiverOf?: 'bow' | 'xbow';
}

/** A base's D2 row: its code, its itemtypes.txt type, its level column (qlvl) and, for a weapon, its speed (WSM). */
type D2Row = Pick<Base, 'code' | 'itype' | 'qlvl' | 'speed' | 'cls'>;
function d2(code: string, itype: string, qlvl: number, speed?: number): D2Row {
  const cls = ITEM_TYPES[itype]?.cls;
  return { code, itype, qlvl, ...(speed !== undefined && { speed }), ...(cls && { cls }) };
}

type Damage = { one?: [number, number]; two?: [number, number] };
const one = (min: number, max: number): Damage => ({ one: [min, max] });
const two = (min: number, max: number): Damage => ({ two: [min, max] });

const dr = (value: number): Mod => ({ stat: 'damageReduction', value, implicit: true });
const dmg = (value: number): Mod => ({ stat: 'damage', value, implicit: true });

/**
 * A weapon base from its weapons.txt row. Its Attack Damage (what it adds to the class's weapon skills, the way a D2
 * weapon's damage drives its attacks) comes from the average of its D2 damage, two-handed where it has that,
 * square-rooted so D2's wide spread (a Short Bow's 1-4, a Berserker Axe's 24-71) stays in a survivors range.
 */
function weapon(name: string, kind: WeaponKind, size: [number, number], level: number, damage: Damage, row: D2Row, extra: Partial<Base> = {}): Base {
  const [min, max] = damage.two ?? damage.one!;
  const attack: Mod = { stat: 'attackDamage', value: Math.round(attackDamageOf((min + max) / 2)), implicit: true };
  return { name, type: 'weapon', size, level, kind, oneHand: damage.one, twoHand: damage.two, implicit: attack, ...row, ...extra };
}

/** The Attack Damage a blow of this average D2 damage makes. */
function attackDamageOf(average: number) {
  return 6 * Math.sqrt(average);
}

/**
 * A caster's weapon (orb, wand, staff): its D2 damage shows, but like an orb it raises every skill's damage. Its own
 * damage and its Enhanced Damage are Attack Damage as any weapon's, for its attacks only (casterAttackDamage, HOR-3074).
 */
function caster(name: string, kind: WeaponKind, size: [number, number], level: number, damage: Damage, bonus: number, row: D2Row): Base {
  return { name, type: 'weapon', size, level, kind, oneHand: damage.one, twoHand: damage.two, implicit: dmg(bonus), ...row };
}

/**
 * A caster's weapon's own damage as Attack Damage, as any weapon's is (weapon(), ethereal's half again), for its attacks
 * only: its base's stat stays every skill's Damage, which spells take (HOR-3074, D2's rule). 0 for any other item.
 */
function casterAttackDamage(item: Item): number {
  const base = BASE_BY_NAME.get(item.base);
  if (base?.type !== 'weapon' || base.implicit?.stat !== 'damage') return 0;
  const { one, two } = baseDamage(base, isEthereal(item));
  const [min, max] = two ?? one ?? [0, 0];
  return Math.round(attackDamageOf((min + max) / 2));
}

/** An armour base, its defense as Damage Reduction (`reduction`%). */
function armor(name: string, type: GearType, size: [number, number], level: number, reduction: number, row: D2Row): Base {
  return { name, type, size, level, implicit: dr(reduction), ...row };
}

/** A ring or an amulet. */
function jewel(name: string, type: GearType, row: D2Row): Base {
  return { name, type, size: [1, 1], level: 0, ...row };
}

/** A charm (HOR-1367): misc.txt's invwidth and invheight, no stat of its own. */
function charm(name: string, size: [number, number], row: D2Row): Base {
  return { name, type: 'charm', size, level: 0, ...row };
}

/** A 1×1 with no stat of its own (HOR-4663): D2's Jewel, or Larzuk's Essence. */
function small(name: string, type: 'jewel' | 'essence', row: D2Row): Base {
  return { name, type, size: [1, 1], level: 0, ...row };
}

/**
 * A quiver (HOR-715): misc.txt's Arrows or Bolts, 1×3 cells, no stat of its own and no ammo count (the game counts no
 * arrow), worn in the left hand beside its own kind of weapon (`of`, wornTogether).
 */
function quiver(name: string, of: 'bow' | 'xbow', row: D2Row): Base {
  return { name, type: 'quiver', size: [1, 3], level: 0, quiverOf: of, ...row };
}

/** The Paladin's 15 shields' level and reduction, by place: a grimoire's tier takes its counterpart's (HOR-4429). */
const GRIMOIRE_TIERS: [level: number, reduction: number][] = [
  [2, 3], [6, 4], [12, 5], [16, 6], [21, 7], [23, 7], [24, 8], [25, 8], [26, 8], [26, 8], [28, 8], [28, 8], [28, 8], [29, 9], [29, 9],
];

/** A base HOR-220 added, drawn with `art`'s D2 art until extracted (Base.art); a shield with its armor.txt `block`. */
function sharing(art: string, base: Base, block?: number): Base {
  return { ...base, art, ...(block !== undefined && { block }) };
}

/** A shield HOR-259 added, with its armor.txt `block` until itemstats.json lists it. */
function blocking(base: Base, block: number): Base {
  return { ...base, block };
}

/** misc.txt's two quivers (HOR-715), as its string table names them. */
export const ARROWS = 'Arrows';
export const BOLTS = 'Bolts';

/** D2's Jewel (HOR-4663), as its string table names it. */
export const JEWEL = 'Jewel';
/** This game's socketing drop (HOR-4663): Larzuk is the smith who sockets items in D2. */
export const ESSENCE = "Larzuk's Essence";
/** What Charsi's Forge is paid with (HOR-6256): D2's own Burning Essence of Terror, which only Terror drops here. */
export const TERROR_ESSENCE = 'Burning Essence of Terror';
/** Tools of the Trade's two currencies (HOR-8111, craft.ts): D2's misc.txt ceh and fed, which D2 never uses. */
export const HATRED_ESSENCE = 'Charged Essence of Hatred';
export const DESTRUCTION_ESSENCE = 'Festering Essence of Destruction';
/** The essences that stack (STACK_MOST), each its own. */
export type EssenceBase = typeof ESSENCE | typeof TERROR_ESSENCE | typeof HATRED_ESSENCE | typeof DESTRUCTION_ESSENCE;

/**
 * D2's bases, normal, exceptional and elite (weapons.txt and armor.txt NormCode, UberCode, UltraCode). Orbs, claws,
 * the Amazon's own bows, javelins and spears, voodoo heads, auric shields, primal helms and pelts are their class's
 * (itemtypes.txt Class); the rest anyone can use. Which drop goes by each one's `qlvl` against the drop's treasure
 * class (pickBase, HOR-220), whatever their order here.
 */
const BASES: Base[] = [
  armor('Cap', 'head', [2, 2], 0, 2, d2('cap', 'helm', 1)),
  armor('Skull Cap', 'head', [2, 2], 4, 3, d2('skp', 'helm', 5)),
  armor('Helm', 'head', [2, 2], 9, 4, d2('hlm', 'helm', 11)),
  armor('Mask', 'head', [2, 2], 15, 5, d2('msk', 'helm', 19)),
  armor('Circlet', 'head', [2, 2], 16, 5, d2('ci0', 'circ', 24)),
  armor('Casque', 'head', [2, 2], 18, 6, d2('xlm', 'helm', 42)),
  armor('Coronet', 'head', [2, 2], 21, 6, d2('ci1', 'circ', 52)),
  armor('Shako', 'head', [2, 2], 22, 6, d2('uap', 'helm', 58)),
  armor('Tiara', 'head', [2, 2], 28, 6, d2('ci2', 'circ', 70)),
  armor('Diadem', 'head', [2, 2], 29, 6, d2('ci3', 'circ', 85)),
  armor('Jawbone Cap', 'head', [2, 2], 2, 3, d2('ba1', 'phlm', 4)),
  armor('Fanged Helm', 'head', [2, 2], 6, 4, d2('ba2', 'phlm', 8)),
  armor('Horned Helm', 'head', [2, 2], 11, 5, d2('ba3', 'phlm', 16)),
  armor('Assault Helmet', 'head', [2, 2], 16, 6, d2('ba4', 'phlm', 20)),
  armor('Avenger Guard', 'head', [2, 2], 21, 7, d2('ba5', 'phlm', 24)),
  armor('Jawbone Visor', 'head', [2, 2], 23, 7, d2('ba6', 'phlm', 33)),
  armor('Lion Helm', 'head', [2, 2], 23, 7, d2('ba7', 'phlm', 38)),
  armor('Rage Mask', 'head', [2, 2], 24, 8, d2('ba8', 'phlm', 44)),
  armor('Savage Helmet', 'head', [2, 2], 25, 8, d2('ba9', 'phlm', 49)),
  armor('Slayer Guard', 'head', [2, 2], 26, 8, d2('baa', 'phlm', 54)),
  armor('Carnage Helm', 'head', [2, 2], 26, 8, d2('bab', 'phlm', 60)),
  armor('Fury Visor', 'head', [2, 2], 28, 8, d2('bac', 'phlm', 66)),
  armor('Destroyer Helm', 'head', [2, 2], 28, 8, d2('bad', 'phlm', 73)),
  armor('Conqueror Crown', 'head', [2, 2], 29, 9, d2('bae', 'phlm', 80)),
  armor('Guardian Crown', 'head', [2, 2], 29, 9, d2('baf', 'phlm', 85)),
  armor('Wolf Head', 'head', [2, 2], 2, 3, d2('dr1', 'pelt', 4)),
  armor('Hawk Helm', 'head', [2, 2], 6, 4, d2('dr2', 'pelt', 8)),
  armor('Antlers', 'head', [2, 2], 11, 5, d2('dr3', 'pelt', 16)),
  armor('Falcon Mask', 'head', [2, 2], 16, 6, d2('dr4', 'pelt', 20)),
  armor('Spirit Mask', 'head', [2, 2], 21, 7, d2('dr5', 'pelt', 24)),
  armor('Alpha Helm', 'head', [2, 2], 23, 7, d2('dr6', 'pelt', 35)),
  armor('Griffon Headdress', 'head', [2, 2], 24, 8, d2('dr7', 'pelt', 40)),
  armor("Hunter's Guise", 'head', [2, 2], 25, 8, d2('dr8', 'pelt', 46)),
  armor('Sacred Feathers', 'head', [2, 2], 25, 8, d2('dr9', 'pelt', 50)),
  armor('Totemic Mask', 'head', [2, 2], 26, 8, d2('dra', 'pelt', 55)),
  armor('Blood Spirit', 'head', [2, 2], 27, 8, d2('drb', 'pelt', 62)),
  armor('Sun Spirit', 'head', [2, 2], 28, 9, d2('drc', 'pelt', 69)),
  armor('Earth Spirit', 'head', [2, 2], 28, 9, d2('drd', 'pelt', 76)),
  armor('Sky Spirit', 'head', [2, 2], 29, 9, d2('dre', 'pelt', 83)),
  armor('Dream Spirit', 'head', [2, 2], 29, 9, d2('drf', 'pelt', 85)),
  armor('Quilted Armor', 'body', [2, 3], 0, 4, d2('qui', 'tors', 1)),
  armor('Leather Armor', 'body', [2, 3], 3, 5, d2('lea', 'tors', 3)),
  armor('Chain Mail', 'body', [2, 3], 8, 7, d2('chn', 'tors', 15)),
  armor('Serpentskin Armor', 'body', [2, 3], 14, 8, d2('xea', 'tors', 36)),
  armor('Mage Plate', 'body', [2, 3], 18, 9, d2('xtp', 'tors', 60)),
  armor('Dusk Shroud', 'body', [2, 3], 25, 11, d2('uui', 'tors', 65)),
  caster('Eagle Orb', 'orb', [1, 2], 0, one(2, 5), 5, d2('ob1', 'orb', 1, -10)),
  caster('Sacred Globe', 'orb', [1, 2], 6, one(3, 8), 10, d2('ob2', 'orb', 8, -10)),
  caster('Smoked Sphere', 'orb', [1, 2], 12, one(4, 10), 15, d2('ob3', 'orb', 12, 0)),
  caster('Clasped Orb', 'orb', [1, 2], 13, one(5, 12), 16, d2('ob4', 'orb', 17, 0)),
  caster("Jared's Stone", 'orb', [1, 3], 14, one(8, 18), 17, d2('ob5', 'orb', 24, 10)),
  caster('Glowing Orb', 'orb', [1, 2], 15, one(8, 21), 18, d2('ob6', 'orb', 32, -10)),
  caster('Crystalline Globe', 'orb', [1, 2], 16, one(10, 26), 18, d2('ob7', 'orb', 37, -10)),
  caster('Cloudy Sphere', 'orb', [1, 2], 17, one(11, 29), 19, d2('ob8', 'orb', 41, 0)),
  caster('Sparkling Ball', 'orb', [1, 2], 17, one(13, 32), 19, d2('ob9', 'orb', 46, 0)),
  caster('Swirling Crystal', 'orb', [1, 3], 18, one(18, 42), 20, d2('oba', 'orb', 50, 10)),
  caster('Heavenly Stone', 'orb', [1, 2], 20, one(21, 46), 23, d2('obb', 'orb', 59, -10)),
  caster('Eldritch Orb', 'orb', [1, 2], 22, one(18, 50), 25, d2('obc', 'orb', 67, -10)),
  caster('Demon Heart', 'orb', [1, 2], 23, one(23, 55), 27, d2('obd', 'orb', 75, 0)),
  caster('Vortex Orb', 'orb', [1, 2], 25, one(12, 66), 30, d2('obe', 'orb', 84, 0)),
  caster('Dimensional Shard', 'orb', [1, 3], 25, one(30, 53), 30, d2('obf', 'orb', 85, 10)),
  caster('Wand', 'wand', [1, 2], 0, one(2, 4), 5, d2('wnd', 'wand', 2, 0)),
  caster('Yew Wand', 'wand', [1, 2], 6, one(2, 8), 10, d2('ywn', 'wand', 12, 10)),
  caster('Bone Wand', 'wand', [1, 2], 12, one(3, 7), 15, d2('bwn', 'wand', 18, -20)),
  caster('Grim Wand', 'wand', [1, 2], 18, one(5, 11), 20, d2('gwn', 'wand', 26, 0)),
  caster('Burnt Wand', 'wand', [1, 2], 20, one(8, 18), 23, d2('9wn', 'wand', 31, 0)),
  caster('Petrified Wand', 'wand', [1, 2], 22, one(8, 24), 26, d2('9yw', 'wand', 38, 10)),
  caster('Tomb Wand', 'wand', [1, 2], 23, one(10, 22), 27, d2('9bw', 'wand', 43, -20)),
  caster('Grave Wand', 'wand', [1, 2], 25, one(13, 29), 30, d2('9gw', 'wand', 49, 0)),
  caster('Polished Wand', 'wand', [1, 2], 25, one(18, 33), 30, d2('7wn', 'wand', 55, 0)),
  caster('Ghost Wand', 'wand', [1, 2], 26, one(20, 40), 32, d2('7yw', 'wand', 65, 10)),
  caster('Lich Wand', 'wand', [1, 2], 27, one(10, 31), 33, d2('7bw', 'wand', 75, -20)),
  caster('Unearthed Wand', 'wand', [1, 2], 28, one(22, 28), 35, d2('7gw', 'wand', 86, 0)),
  caster('Short Staff', 'staff', [1, 3], 0, two(1, 5), 5, d2('sst', 'staf', 1, -10)),
  caster('Long Staff', 'staff', [1, 4], 5, two(2, 8), 9, d2('lst', 'staf', 8, 0)),
  caster('Gnarled Staff', 'staff', [1, 4], 10, two(4, 12), 14, d2('cst', 'staf', 12, 10)),
  caster('Battle Staff', 'staff', [1, 4], 15, two(6, 13), 19, d2('bst', 'staf', 17, 0)),
  caster('War Staff', 'staff', [2, 4], 21, two(12, 28), 26, d2('wst', 'staf', 24, 20)),
  weapon('Short Bow', 'bow', [2, 3], 0, two(1, 4), d2('sbw', 'bow', 1, 5)),
  weapon("Hunter's Bow", 'bow', [2, 3], 4, two(2, 6), d2('hbw', 'bow', 5, -10)),
  weapon('Long Bow', 'bow', [2, 4], 8, two(3, 10), d2('lbw', 'bow', 8, 0)),
  weapon('Stag Bow', 'bow', [2, 4], 10, two(7, 12), d2('am1', 'abow', 18, 0)),
  weapon('Composite Bow', 'bow', [2, 3], 12, two(4, 8), d2('cbw', 'bow', 12, -10)),
  weapon('Short Battle Bow', 'bow', [2, 3], 15, two(5, 11), d2('sbb', 'bow', 18, 0)),
  weapon('Reflex Bow', 'bow', [2, 4], 16, two(9, 19), d2('am2', 'abow', 27, 10)),
  weapon('Short War Bow', 'bow', [2, 3], 19, two(6, 14), d2('swb', 'bow', 27, 0)),
  weapon('Ceremonial Bow', 'bow', [2, 4], 22, two(19, 41), d2('am7', 'abow', 47, 10)),
  weapon('Long War Bow', 'bow', [2, 4], 24, two(3, 23), d2('lwb', 'bow', 31, 10)),
  weapon('Ashwood Bow', 'bow', [2, 4], 24, two(16, 29), d2('am6', 'abow', 39, 0)),
  weapon('Matriarchal Bow', 'bow', [2, 4], 26, two(20, 47), d2('amb', 'abow', 53, -10)),
  weapon('Grand Matron Bow', 'bow', [2, 4], 29, two(14, 72), d2('amc', 'abow', 78, 10)),
  weapon('Javelin', 'javelin', [1, 3], 0, one(1, 5), d2('jav', 'jave', 1, -10)),
  weapon('Pilum', 'javelin', [1, 3], 6, one(4, 9), d2('pil', 'jave', 10, 0)),
  weapon('Maiden Javelin', 'javelin', [1, 3], 9, one(8, 14), d2('am5', 'ajav', 23, -10)),
  weapon('Short Spear', 'javelin', [1, 3], 12, one(2, 13), d2('ssp', 'jave', 15, 10)),
  weapon('Glaive', 'javelin', [1, 4], 17, one(5, 17), d2('glv', 'jave', 23, 20)),
  weapon('Ceremonial Javelin', 'javelin', [1, 3], 22, one(18, 35), d2('ama', 'ajav', 35, -10)),
  weapon('Matriarchal Javelin', 'javelin', [1, 3], 26, one(30, 54), d2('amf', 'ajav', 65, -10)),
  weapon('Maiden Spear', 'spear', [2, 4], 14, two(18, 24), d2('am3', 'aspe', 18, 0)),
  weapon('Maiden Pike', 'spear', [2, 4], 19, two(23, 55), d2('am4', 'aspe', 27, 10)),
  weapon('Ceremonial Spear', 'spear', [2, 4], 23, two(34, 51), d2('am8', 'aspe', 43, 0)),
  weapon('Ceremonial Pike', 'spear', [2, 4], 24, two(42, 101), d2('am9', 'aspe', 51, 20)),
  weapon('Matriarchal Spear', 'spear', [2, 4], 25, two(65, 95), d2('amd', 'aspe', 61, 0)),
  weapon('Matriarchal Pike', 'spear', [2, 4], 29, two(37, 153), d2('ame', 'aspe', 81, 20)),
  weapon('Scepter', 'scepter', [1, 3], 2, one(6, 11), d2('scp', 'scep', 3, 0)),
  weapon('Grand Scepter', 'scepter', [1, 3], 10, one(8, 18), d2('gsc', 'scep', 15, 10)),
  weapon('War Scepter', 'scepter', [2, 3], 16, one(10, 17), d2('wsp', 'scep', 21, -10)),
  weapon('Rune Scepter', 'scepter', [1, 3], 19, one(13, 24), d2('9sc', 'scep', 31, 0)),
  weapon('Holy Water Sprinkler', 'scepter', [1, 3], 22, one(14, 36), d2('9qs', 'scep', 40, 10)),
  weapon('Divine Scepter', 'scepter', [2, 3], 23, one(16, 38), d2('9ws', 'scep', 45, -10)),
  weapon('Mighty Scepter', 'scepter', [1, 3], 28, one(40, 52), d2('7sc', 'scep', 62, 0)),
  weapon('Seraph Rod', 'scepter', [1, 3], 28, one(45, 54), d2('7qs', 'scep', 76, 10)),
  weapon('Caduceus', 'scepter', [2, 3], 29, one(37, 43), d2('7ws', 'scep', 85, -10)),
  weapon('Club', 'mace', [1, 3], 0, one(1, 6), d2('clb', 'club', 1, -10)),
  weapon('Mace', 'mace', [1, 3], 5, one(3, 10), d2('mac', 'mace', 8, 0)),
  weapon('Morning Star', 'mace', [1, 3], 9, one(7, 16), d2('mst', 'mace', 13, 10)),
  weapon('Flail', 'mace', [2, 3], 14, one(1, 24), d2('fla', 'mace', 19, -10)),
  weapon('War Hammer', 'mace', [2, 3], 19, one(19, 29), d2('whm', 'hamm', 25, 20)),
  weapon('Devil Star', 'mace', [1, 3], 25, one(43, 53), d2('7mt', 'mace', 70, 10)),
  weapon('Short Sword', 'sword', [1, 3], 0, one(2, 7), d2('ssd', 'swor', 1, 0)),
  weapon('Scimitar', 'sword', [1, 3], 3, one(2, 6), d2('scm', 'swor', 5, -20)),
  weapon('Two-Handed Sword', 'sword', [1, 4], 6, { one: [2, 9], two: [8, 17] }, d2('2hs', 'swor', 10, 0), { oneOrTwo: true }),
  weapon('Broad Sword', 'sword', [2, 3], 10, one(7, 14), d2('bsd', 'swor', 15, 0)),
  weapon('Claymore', 'sword', [1, 4], 11, { one: [5, 12], two: [13, 30] }, d2('clm', 'swor', 17, 10), { oneOrTwo: true }),
  weapon('Long Sword', 'sword', [2, 3], 14, one(3, 19), d2('lsd', 'swor', 20, -10)),
  weapon('Giant Sword', 'sword', [1, 4], 15, { one: [3, 16], two: [9, 28] }, d2('gis', 'swor', 21, 0), { oneOrTwo: true }),
  weapon('War Sword', 'sword', [1, 3], 19, one(8, 20), d2('wsd', 'swor', 27, 0)),
  weapon('Great Sword', 'sword', [2, 4], 21, { one: [12, 20], two: [25, 42] }, d2('gsd', 'swor', 33, 10), { oneOrTwo: true }),
  weapon('Phase Blade', 'sword', [2, 3], 25, one(31, 35), d2('7cr', 'swor', 73, -30)),
  weapon('Hand Axe', 'axe', [1, 3], 0, one(3, 6), d2('hax', 'axe', 3, 0)),
  weapon('Axe', 'axe', [2, 3], 4, one(4, 11), d2('axe', 'axe', 7, 10)),
  weapon('Large Axe', 'axe', [2, 3], 6, two(6, 13), d2('lax', 'axe', 6, -10)),
  weapon('Double Axe', 'axe', [2, 3], 9, one(5, 13), d2('2ax', 'axe', 13, 10)),
  weapon('Battle Axe', 'axe', [2, 3], 12, two(12, 32), d2('btx', 'axe', 17, 10)),
  weapon('War Axe', 'axe', [2, 3], 16, one(10, 18), d2('wax', 'axe', 25, 0)),
  weapon('Great Axe', 'axe', [2, 4], 18, two(9, 30), d2('gax', 'axe', 23, -10)),
  weapon('Giant Axe', 'axe', [2, 3], 21, two(22, 45), d2('gix', 'axe', 27, 10)),
  weapon('Berserker Axe', 'axe', [2, 3], 25, one(24, 71), d2('7wa', 'axe', 85, 0)),
  weapon('Throwing Axe', 'throwing', [1, 2], 3, one(4, 7), d2('tax', 'taxe', 7, 10)),
  weapon('Balanced Axe', 'throwing', [2, 3], 11, one(5, 10), d2('bal', 'taxe', 16, -10)),
  weapon('Francisca', 'throwing', [1, 2], 19, one(11, 22), d2('9ta', 'taxe', 34, 10)),
  weapon('Katar', 'claw', [1, 3], 0, one(4, 7), d2('ktr', 'h2h', 1, -10)),
  weapon('Wrist Blade', 'claw', [1, 3], 4, one(5, 9), d2('wrb', 'h2h', 9, 0)),
  weapon('Hatchet Hands', 'claw', [1, 3], 6, one(2, 15), d2('axf', 'h2h', 12, 10)),
  weapon('Cestus', 'claw', [1, 3], 9, one(7, 15), d2('ces', 'h2h', 15, 0)),
  weapon('Claws', 'claw', [1, 3], 12, one(8, 15), d2('clw', 'h2h', 18, -10)),
  weapon('Blade Talons', 'claw', [1, 3], 15, one(10, 14), d2('btl', 'h2h', 21, -20)),
  weapon('Scissors Katar', 'claw', [1, 3], 18, one(9, 17), d2('skr', 'h2h', 24, -10)),
  weapon('Quhab', 'claw', [1, 3], 19, one(11, 24), d2('9ar', 'h2h', 28, 0)),
  weapon('Wrist Spike', 'claw', [1, 3], 20, one(13, 27), d2('9wb', 'h2h', 32, -10)),
  weapon('Fascia', 'claw', [1, 3], 21, one(8, 37), d2('9xf', 'h2h', 36, 10)),
  weapon('Hand Scythe', 'claw', [1, 3], 23, one(16, 37), d2('9cs', 'h2h2', 41, -10)),
  weapon('Greater Claws', 'claw', [1, 3], 24, one(18, 37), d2('9lw', 'h2h2', 45, -20)),
  weapon('Greater Talons', 'claw', [1, 3], 25, one(21, 35), d2('9tw', 'h2h2', 50, -30)),
  weapon('Scissors Quhab', 'claw', [1, 3], 26, one(19, 40), d2('9qr', 'h2h2', 54, 0)),
  weapon('Suwayyah', 'claw', [1, 3], 27, one(39, 52), d2('7ar', 'h2h2', 59, 0)),
  weapon('Wrist Sword', 'claw', [1, 3], 28, one(34, 45), d2('7wb', 'h2h2', 62, -10)),
  weapon('War Fist', 'claw', [1, 3], 28, one(44, 53), d2('7xf', 'h2h2', 68, 10)),
  weapon('Battle Cestus', 'claw', [1, 3], 28, one(36, 42), d2('7cs', 'h2h2', 73, -10)),
  weapon('Feral Claws', 'claw', [1, 3], 29, one(22, 53), d2('7lw', 'h2h2', 78, -20)),
  weapon('Runic Talons', 'claw', [1, 3], 29, one(24, 44), d2('7tw', 'h2h2', 81, -30)),
  weapon('Scissors Suwayyah', 'claw', [1, 3], 29, one(40, 51), d2('7qr', 'h2h2', 85, 0)),
  armor('Buckler', 'shield', [2, 2], 0, 2, d2('buc', 'shie', 1)),
  armor('Small Shield', 'shield', [2, 2], 3, 3, d2('sml', 'shie', 5)),
  armor('Large Shield', 'shield', [2, 3], 8, 4, d2('lrg', 'shie', 11)),
  armor('Grim Shield', 'shield', [2, 3], 14, 5, d2('xsh', 'shie', 48)),
  armor('Kite Shield', 'shield', [2, 3], 20, 6, d2('kit', 'shie', 15)),
  armor('Preserved Head', 'shield', [2, 2], 2, 3, d2('ne1', 'head', 4)),
  armor('Zombie Head', 'shield', [2, 2], 6, 4, d2('ne2', 'head', 8)),
  armor('Unraveller Head', 'shield', [2, 2], 12, 5, d2('ne3', 'head', 16)),
  armor('Gargoyle Head', 'shield', [2, 2], 16, 6, d2('ne4', 'head', 20)),
  armor('Demon Head', 'shield', [2, 2], 21, 7, d2('ne5', 'head', 24)),
  armor('Mummified Trophy', 'shield', [2, 2], 23, 7, d2('ne6', 'head', 33)),
  armor('Fetish Trophy', 'shield', [2, 2], 24, 8, d2('ne7', 'head', 39)),
  armor('Sexton Trophy', 'shield', [2, 2], 25, 8, d2('ne8', 'head', 45)),
  armor('Cantor Trophy', 'shield', [2, 2], 25, 8, d2('ne9', 'head', 49)),
  armor('Hierophant Trophy', 'shield', [2, 2], 26, 8, d2('nea', 'head', 54)),
  armor('Minion Skull', 'shield', [2, 2], 26, 8, d2('neb', 'head', 59)),
  armor('Overseer Skull', 'shield', [2, 2], 28, 8, d2('ned', 'head', 66)),
  armor('Hellspawn Skull', 'shield', [2, 2], 28, 8, d2('neg', 'head', 67)),
  armor('Succubus Skull', 'shield', [2, 2], 29, 9, d2('nee', 'head', 81)),
  armor('Bloodlord Skull', 'shield', [2, 2], 29, 9, d2('nef', 'head', 85)),
  armor('Targe', 'shield', [2, 2], 2, 3, d2('pa1', 'ashd', 4)),
  armor('Rondache', 'shield', [2, 2], 6, 4, d2('pa2', 'ashd', 8)),
  armor('Heraldic Shield', 'shield', [2, 4], 12, 5, d2('pa3', 'ashd', 16)),
  armor('Aerin Shield', 'shield', [2, 4], 16, 6, d2('pa4', 'ashd', 20)),
  armor('Crown Shield', 'shield', [2, 2], 21, 7, d2('pa5', 'ashd', 24)),
  armor('Akaran Targe', 'shield', [2, 2], 23, 7, d2('pa6', 'ashd', 35)),
  armor('Akaran Rondache', 'shield', [2, 2], 24, 8, d2('pa7', 'ashd', 40)),
  armor('Protector Shield', 'shield', [2, 4], 25, 8, d2('pa8', 'ashd', 46)),
  armor('Gilded Shield', 'shield', [2, 4], 26, 8, d2('pa9', 'ashd', 51)),
  armor('Royal Shield', 'shield', [2, 2], 26, 8, d2('paa', 'ashd', 55)),
  armor('Sacred Targe', 'shield', [2, 2], 28, 8, d2('pab', 'ashd', 63)),
  armor('Sacred Rondache', 'shield', [2, 2], 28, 8, d2('pac', 'ashd', 70)),
  armor('Kurast Shield', 'shield', [2, 4], 28, 8, d2('pad', 'ashd', 74)),
  armor('Zakarum Shield', 'shield', [2, 4], 29, 9, d2('pae', 'ashd', 82)),
  armor('Vortex Shield', 'shield', [2, 2], 29, 9, d2('paf', 'ashd', 85)),
  armor('Leather Gloves', 'gloves', [2, 2], 0, 1, d2('lgl', 'glov', 3)),
  armor('Heavy Gloves', 'gloves', [2, 2], 4, 1, d2('vgl', 'glov', 7)),
  armor('Light Gauntlets', 'gloves', [2, 2], 8, 2, d2('tgl', 'glov', 20)),
  armor('Chain Gloves', 'gloves', [2, 2], 12, 2, d2('mgl', 'glov', 12)),
  armor('Sash', 'belt', [2, 1], 0, 1, d2('lbl', 'belt', 3)),
  armor('Heavy Belt', 'belt', [2, 1], 8, 2, d2('tbl', 'belt', 20)),
  armor('Spiderweb Sash', 'belt', [2, 1], 18, 2, d2('ulc', 'belt', 61)),
  armor('Boots', 'boots', [2, 2], 0, 1, d2('lbt', 'boot', 3)),
  armor('Heavy Boots', 'boots', [2, 2], 6, 1, d2('vbt', 'boot', 7)),
  armor('Chain Boots', 'boots', [2, 2], 12, 2, d2('mbt', 'boot', 12)),
  armor('Battle Boots', 'boots', [2, 2], 18, 3, d2('xtb', 'boot', 49)),
  // HOR-220: the exceptional and elite tiers of anyone's bases (weapons.txt / armor.txt UberCode and UltraCode of the
  // normal bases above), and the normal bases whose art is one of theirs (Crystal Sword, Bone Shield, Light Plate, Light
  // Plated Boots). Each has its D2 row, damage, size and a shield its armor.txt block. An armour's Damage Reduction is
  // its armor.txt defense (minac-maxac's average) on its slot's log curve, fitted to the slot's bases above (helms
  // 0.46 + 1.35 ln, body 0.09 + 1.70 ln, shields 1.36 + 0.95 ln, gloves 0.11 + 0.79 ln, belts 1.12 + 0.25 ln, boots
  // 0.13 + 0.76 ln); a staff's spell damage is the War Staff's 26 plus a quarter a qlvl past its 24, as the wands climb.
  // Each shares the art of the base named first (Base.art).
  // Axes.
  sharing('Hand Axe', weapon('Hatchet', 'axe', [1, 3], 22, one(10, 21), d2('9ha', 'axe', 31, 0))),
  sharing('Axe', weapon('Cleaver', 'axe', [2, 3], 24, one(10, 33), d2('9ax', 'axe', 34, 10))),
  sharing('Large Axe', weapon('Military Axe', 'axe', [2, 3], 24, two(14, 34), d2('9la', 'axe', 34, -10))),
  sharing('Double Axe', weapon('Twin Axe', 'axe', [2, 3], 27, one(13, 38), d2('92a', 'axe', 39, 10))),
  sharing('Battle Axe', weapon('Tabar', 'axe', [2, 3], 29, two(24, 77), d2('9bt', 'axe', 42, 10))),
  sharing('Great Axe', weapon('Gothic Axe', 'axe', [2, 4], 30, two(18, 70), d2('9ga', 'axe', 46, -10))),
  sharing('War Axe', weapon('Naga', 'axe', [2, 3], 30, one(16, 45), d2('9wa', 'axe', 48, 0))),
  sharing('Giant Axe', weapon('Ancient Axe', 'axe', [2, 3], 30, two(43, 85), d2('9gi', 'axe', 51, 10))),
  sharing('Hand Axe', weapon('Tomahawk', 'axe', [1, 3], 30, one(33, 58), d2('7ha', 'axe', 54, 0))),
  sharing('Large Axe', weapon('Feral Axe', 'axe', [2, 3], 30, two(25, 123), d2('7la', 'axe', 57, -15))),
  sharing('Axe', weapon('Small Crescent', 'axe', [2, 3], 30, one(38, 60), d2('7ax', 'axe', 61, 10))),
  sharing('Double Axe', weapon('Ettin Axe', 'axe', [2, 3], 30, one(33, 66), d2('72a', 'axe', 70, 10))),
  sharing('Battle Axe', weapon('Decapitator', 'axe', [2, 3], 30, two(49, 137), d2('7bt', 'axe', 73, 10))),
  sharing('Great Axe', weapon('Champion Axe', 'axe', [2, 4], 30, two(59, 94), d2('7ga', 'axe', 82, -10))),
  sharing('Giant Axe', weapon('Glorious Axe', 'axe', [2, 3], 30, two(60, 124), d2('7gi', 'axe', 85, 10))),
  // Belts.
  sharing('Sash', armor('Demonhide Sash', 'belt', [2, 1], 25, 2, d2('zlb', 'belt', 36))),
  sharing('Heavy Belt', armor('Battle Belt', 'belt', [2, 1], 30, 2, d2('ztb', 'belt', 49))),
  sharing('Heavy Belt', armor('Troll Belt', 'belt', [2, 1], 30, 2, d2('utc', 'belt', 82))),
  // Boots.
  sharing('Battle Boots', armor('Light Plated Boots', 'boots', [2, 2], 14, 2, d2('tbt', 'boot', 20))),
  sharing('Boots', armor('Demonhide Boots', 'boots', [2, 2], 25, 3, d2('xlb', 'boot', 36))),
  sharing('Heavy Boots', armor('Sharkskin Boots', 'boots', [2, 2], 27, 3, d2('xvb', 'boot', 39))),
  sharing('Chain Boots', armor('Mesh Boots', 'boots', [2, 2], 30, 3, d2('xmb', 'boot', 43))),
  sharing('Boots', armor('Wyrmhide Boots', 'boots', [2, 2], 30, 3, d2('ulb', 'boot', 60))),
  sharing('Heavy Boots', armor('Scarabshell Boots', 'boots', [2, 2], 30, 3, d2('uvb', 'boot', 66))),
  sharing('Chain Boots', armor('Boneweave Boots', 'boots', [2, 2], 30, 3, d2('umb', 'boot', 72))),
  sharing('Battle Boots', armor('Mirrored Boots', 'boots', [2, 2], 30, 3, d2('utb', 'boot', 81))),
  // Bows.
  sharing('Short Bow', weapon('Edge Bow', 'bow', [2, 3], 21, two(6, 19), d2('8sb', 'bow', 30, 5))),
  sharing("Hunter's Bow", weapon('Razor Bow', 'bow', [2, 3], 23, two(8, 22), d2('8hb', 'bow', 33, -10))),
  sharing('Long Bow', weapon('Cedar Bow', 'bow', [2, 4], 24, two(10, 29), d2('8lb', 'bow', 35, 0))),
  sharing('Composite Bow', weapon('Double Bow', 'bow', [2, 3], 27, two(11, 26), d2('8cb', 'bow', 39, -10))),
  sharing('Short Battle Bow', weapon('Short Siege Bow', 'bow', [2, 3], 30, two(13, 30), d2('8s8', 'bow', 43, 0))),
  sharing('Short War Bow', weapon('Rune Bow', 'bow', [2, 3], 30, two(14, 35), d2('8sw', 'bow', 49, 0))),
  sharing('Long War Bow', weapon('Gothic Bow', 'bow', [2, 4], 30, two(10, 50), d2('8lw', 'bow', 52, 10))),
  sharing('Short Bow', weapon('Spider Bow', 'bow', [2, 3], 30, two(23, 50), d2('6sb', 'bow', 55, 5))),
  sharing("Hunter's Bow", weapon('Blade Bow', 'bow', [2, 3], 30, two(21, 41), d2('6hb', 'bow', 60, -10))),
  sharing('Long Bow', weapon('Shadow Bow', 'bow', [2, 4], 30, two(15, 59), d2('6lb', 'bow', 63, 0))),
  sharing('Composite Bow', weapon('Great Bow', 'bow', [2, 3], 30, two(12, 52), d2('6cb', 'bow', 68, -10))),
  sharing('Short Battle Bow', weapon('Diamond Bow', 'bow', [2, 3], 30, two(33, 40), d2('6s7', 'bow', 72, 0))),
  sharing('Short War Bow', weapon('Ward Bow', 'bow', [2, 3], 30, two(20, 53), d2('6sw', 'bow', 80, 0))),
  sharing('Long War Bow', weapon('Hydra Bow', 'bow', [2, 4], 30, two(10, 68), d2('6lw', 'bow', 85, 10))),
  // Clubs.
  sharing('Club', weapon('Cudgel', 'mace', [1, 3], 21, one(6, 21), d2('9cl', 'club', 30, -10))),
  sharing('Club', weapon('Truncheon', 'mace', [1, 3], 30, one(35, 43), d2('7cl', 'club', 52, -10))),
  // Gloves.
  sharing('Leather Gloves', armor('Demonhide Gloves', 'gloves', [2, 2], 23, 3, d2('xlg', 'glov', 33))),
  sharing('Heavy Gloves', armor('Sharkskin Gloves', 'gloves', [2, 2], 27, 3, d2('xvg', 'glov', 39))),
  sharing('Chain Gloves', armor('Heavy Bracers', 'gloves', [2, 2], 30, 3, d2('xmg', 'glov', 43))),
  sharing('Light Gauntlets', armor('Battle Gauntlets', 'gloves', [2, 2], 30, 3, d2('xtg', 'glov', 49))),
  sharing('Leather Gloves', armor('Bramble Mitts', 'gloves', [2, 2], 30, 3, d2('ulg', 'glov', 57))),
  sharing('Heavy Gloves', armor('Vampirebone Gloves', 'gloves', [2, 2], 30, 3, d2('uvg', 'glov', 63))),
  sharing('Chain Gloves', armor('Vambraces', 'gloves', [2, 2], 30, 3, d2('umg', 'glov', 69))),
  sharing('Light Gauntlets', armor('Crusader Gauntlets', 'gloves', [2, 2], 30, 3, d2('utg', 'glov', 76))),
  // Hammers.
  sharing('War Hammer', weapon('Battle Hammer', 'mace', [2, 3], 30, one(35, 58), d2('9wh', 'hamm', 48, 20))),
  sharing('War Hammer', weapon('Legendary Mallet', 'mace', [2, 3], 30, one(50, 61), d2('7wh', 'hamm', 82, 20))),
  // Helms.
  sharing('Cap', armor('War Hat', 'head', [2, 2], 24, 6, d2('xap', 'helm', 34))),
  sharing('Skull Cap', armor('Sallet', 'head', [2, 2], 26, 6, d2('xkp', 'helm', 37))),
  sharing('Mask', armor('Death Mask', 'head', [2, 2], 30, 6, d2('xsk', 'helm', 48))),
  sharing('Skull Cap', armor('Hydraskull', 'head', [2, 2], 30, 7, d2('ukp', 'helm', 63))),
  sharing('Helm', armor('Armet', 'head', [2, 2], 30, 7, d2('ulm', 'helm', 68))),
  sharing('Mask', armor('Demonhead', 'head', [2, 2], 30, 7, d2('usk', 'helm', 74))),
  // Javelins.
  sharing('Javelin', weapon('War Javelin', 'javelin', [1, 3], 21, one(6, 19), d2('9ja', 'jave', 30, -10))),
  sharing('Pilum', weapon('Great Pilum', 'javelin', [1, 3], 26, one(11, 26), d2('9pi', 'jave', 37, 0))),
  sharing('Short Spear', weapon('Simbilan', 'javelin', [1, 3], 28, one(8, 32), d2('9s9', 'jave', 40, 10))),
  sharing('Glaive', weapon('Spiculum', 'javelin', [1, 4], 30, one(13, 38), d2('9gl', 'jave', 46, 20))),
  sharing('Javelin', weapon('Hyperion Javelin', 'javelin', [1, 3], 30, one(21, 57), d2('7ja', 'jave', 54, -10))),
  sharing('Pilum', weapon('Stygian Pilum', 'javelin', [1, 3], 30, one(14, 64), d2('7pi', 'jave', 62, 0))),
  sharing('Short Spear', weapon('Balrog Spear', 'javelin', [1, 3], 30, one(33, 63), d2('7s7', 'jave', 71, 10))),
  sharing('Glaive', weapon('Ghost Glaive', 'javelin', [1, 4], 30, one(19, 60), d2('7gl', 'jave', 79, 20))),
  // Maces.
  sharing('Mace', weapon('Flanged Mace', 'mace', [1, 3], 24, one(15, 23), d2('9ma', 'mace', 35, 0))),
  sharing('Morning Star', weapon('Jagged Star', 'mace', [1, 3], 27, one(20, 31), d2('9mt', 'mace', 39, 10))),
  sharing('Flail', weapon('Knout', 'mace', [2, 3], 30, one(13, 35), d2('9fl', 'mace', 43, -10))),
  sharing('Mace', weapon('Reinforced Mace', 'mace', [1, 3], 30, one(41, 49), d2('7ma', 'mace', 63, 0))),
  sharing('Flail', weapon('Scourge', 'mace', [2, 3], 30, one(3, 80), d2('7fl', 'mace', 76, -10))),
  // Shields.
  sharing('Grim Shield', armor('Bone Shield', 'shield', [2, 3], 13, 4, d2('bsh', 'shie', 19)), 20),
  sharing('Buckler', armor('Defender', 'shield', [2, 2], 24, 5, d2('xuc', 'shie', 34)), 10),
  sharing('Small Shield', armor('Round Shield', 'shield', [2, 2], 26, 5, d2('xml', 'shie', 37)), 12),
  sharing('Large Shield', armor('Scutum', 'shield', [2, 3], 29, 5, d2('xrg', 'shie', 42)), 14),
  sharing('Kite Shield', armor('Dragon Shield', 'shield', [2, 3], 30, 5, d2('xit', 'shie', 45)), 18),
  sharing('Buckler', armor('Heater', 'shield', [2, 2], 30, 6, d2('uuc', 'shie', 58)), 22),
  sharing('Small Shield', armor('Luna', 'shield', [2, 2], 30, 6, d2('uml', 'shie', 61)), 20),
  sharing('Large Shield', armor('Hyperion', 'shield', [2, 3], 30, 6, d2('urg', 'shie', 64)), 24),
  sharing('Kite Shield', armor('Monarch', 'shield', [2, 3], 30, 6, d2('uit', 'shie', 72)), 22),
  sharing('Grim Shield', armor('Troll Nest', 'shield', [2, 3], 30, 6, d2('ush', 'shie', 76)), 20),
  // Staves.
  sharing('Short Staff', caster('Jo Staff', 'staff', [1, 3], 21, two(6, 21), 28, d2('8ss', 'staf', 30, -10))),
  sharing('Long Staff', caster('Quarterstaff', 'staff', [1, 4], 24, two(8, 26), 29, d2('8ls', 'staf', 35, 0))),
  sharing('Gnarled Staff', caster('Cedar Staff', 'staff', [1, 4], 27, two(11, 32), 30, d2('8cs', 'staf', 38, 10))),
  sharing('Battle Staff', caster('Gothic Staff', 'staff', [1, 4], 29, two(14, 34), 30, d2('8bs', 'staf', 42, 0))),
  sharing('War Staff', caster('Rune Staff', 'staff', [2, 4], 30, two(24, 58), 32, d2('8ws', 'staf', 47, 20))),
  sharing('Short Staff', caster('Walking Stick', 'staff', [1, 3], 30, two(69, 85), 34, d2('6ss', 'staf', 58, -10))),
  sharing('Long Staff', caster('Stalagmite', 'staff', [1, 4], 30, two(75, 107), 36, d2('6ls', 'staf', 66, 10))),
  sharing('Gnarled Staff', caster('Elder Staff', 'staff', [1, 4], 30, two(80, 93), 38, d2('6cs', 'staf', 74, 0))),
  sharing('Battle Staff', caster('Shillelagh', 'staff', [1, 4], 30, two(65, 108), 41, d2('6bs', 'staf', 83, 0))),
  sharing('War Staff', caster('Archon Staff', 'staff', [2, 4], 30, two(83, 99), 41, d2('6ws', 'staf', 85, 10))),
  // Swords.
  sharing('Phase Blade', weapon('Crystal Sword', 'sword', [2, 3], 7, one(5, 15), d2('crs', 'swor', 11, 0))),
  sharing('Short Sword', weapon('Gladius', 'sword', [1, 3], 21, one(8, 22), d2('9ss', 'swor', 30, 0))),
  sharing('Two-Handed Sword', weapon('Espandon', 'sword', [1, 4], 26, { one: [8, 26], two: [18, 40] }, d2('92h', 'swor', 37, 0), { oneOrTwo: true })),
  sharing('Phase Blade', weapon('Dimensional Blade', 'sword', [2, 3], 26, one(13, 35), d2('9cr', 'swor', 37, 0))),
  sharing('Broad Sword', weapon('Battle Sword', 'sword', [2, 3], 28, one(16, 34), d2('9bs', 'swor', 40, 0))),
  sharing('Claymore', weapon('Dacian Falx', 'sword', [1, 4], 29, { one: [13, 30], two: [26, 61] }, d2('9cm', 'swor', 42, 10), { oneOrTwo: true })),
  sharing('Scimitar', weapon('Cutlass', 'sword', [1, 3], 30, one(8, 21), d2('9sm', 'swor', 43, -30))),
  sharing('Long Sword', weapon('Rune Sword', 'sword', [2, 3], 30, one(10, 42), d2('9ls', 'swor', 44, -10))),
  sharing('Giant Sword', weapon('Tusk Sword', 'sword', [1, 4], 30, { one: [10, 37], two: [19, 58] }, d2('9gs', 'swor', 45, 0), { oneOrTwo: true })),
  sharing('War Sword', weapon('Ancient Sword', 'sword', [1, 3], 30, one(18, 43), d2('9wd', 'swor', 49, 0))),
  sharing('Great Sword', weapon('Executioner Sword', 'sword', [2, 4], 30, { one: [24, 40], two: [47, 80] }, d2('9gd', 'swor', 54, 10), { oneOrTwo: true })),
  sharing('Short Sword', weapon('Falcata', 'sword', [1, 3], 30, one(31, 59), d2('7ss', 'swor', 56, 0))),
  sharing('Two-Handed Sword', weapon('Legend Sword', 'sword', [1, 4], 30, { one: [22, 56], two: [50, 94] }, d2('72h', 'swor', 59, -15), { oneOrTwo: true })),
  sharing('Scimitar', weapon('Ataghan', 'sword', [1, 3], 30, one(26, 46), d2('7sm', 'swor', 61, -20))),
  sharing('Claymore', weapon('Highland Blade', 'sword', [1, 4], 30, { one: [22, 62], two: [67, 96] }, d2('7cm', 'swor', 66, -5), { oneOrTwo: true })),
  sharing('Giant Sword', weapon('Balrog Blade', 'sword', [1, 4], 30, { one: [15, 75], two: [55, 118] }, d2('7gs', 'swor', 71, 0), { oneOrTwo: true })),
  sharing('Broad Sword', weapon('Conquest Sword', 'sword', [2, 3], 30, one(37, 53), d2('7bs', 'swor', 78, 0))),
  sharing('Long Sword', weapon('Cryptic Sword', 'sword', [2, 3], 30, one(5, 77), d2('7ls', 'swor', 82, -10))),
  sharing('Great Sword', weapon('Colossus Blade', 'sword', [2, 4], 30, { one: [25, 65], two: [58, 115] }, d2('7gd', 'swor', 85, 5), { oneOrTwo: true })),
  sharing('War Sword', weapon('Mythical Sword', 'sword', [1, 3], 30, one(40, 50), d2('7wd', 'swor', 85, 0))),
  // Throwing axes.
  sharing('Balanced Axe', weapon('Hurlbat', 'throwing', [2, 3], 29, one(13, 27), d2('9b8', 'taxe', 41, -10))),
  sharing('Throwing Axe', weapon('Flying Axe', 'throwing', [1, 2], 30, one(17, 65), d2('7ta', 'taxe', 56, 10))),
  sharing('Balanced Axe', weapon('Winged Axe', 'throwing', [2, 3], 30, one(11, 56), d2('7b8', 'taxe', 80, -10))),
  // Body armour.
  sharing('Quilted Armor', armor('Ghost Armor', 'body', [2, 3], 24, 8, d2('xui', 'tors', 34))),
  sharing('Mage Plate', armor('Light Plate', 'body', [2, 3], 24, 8, d2('ltp', 'tors', 35))),
  sharing('Chain Mail', armor('Mesh Armor', 'body', [2, 3], 30, 9, d2('xhn', 'tors', 45))),
  sharing('Chain Mail', armor('Boneweave', 'body', [2, 3], 30, 10, d2('uhn', 'tors', 62))),
  sharing('Leather Armor', armor('Wyrmhide', 'body', [2, 3], 30, 10, d2('uea', 'tors', 67))),
  sharing('Mage Plate', armor('Archon Plate', 'body', [2, 3], 30, 11, d2('utp', 'tors', 84))),
  // HOR-259: the weapon kinds class skills use and the armour ladders' gaps, not every base D2 has (the selection rule
  // and what was skipped: docs/items/2026-10-15-bases.md). Each comes with its exceptional and elite tiers, D2's damage,
  // size and speed, and an armour's Damage Reduction on HOR-220's curve for its slot. They are extracted under their
  // own names (tools/item-codes.ts), so none borrows another base's art.
  // Crossbows: the Amazon's Bow and Crossbow Skills (XBW on her).
  weapon('Light Crossbow', 'crossbow', [2, 3], 4, two(6, 9), d2('lxb', 'xbow', 6, -10)),
  weapon('Heavy Crossbow', 'crossbow', [2, 4], 17, two(14, 26), d2('hxb', 'xbow', 24, 10)),
  weapon('Arbalest', 'crossbow', [2, 3], 24, two(14, 27), d2('8lx', 'xbow', 34, -10)),
  weapon('Ballista', 'crossbow', [2, 4], 30, two(33, 55), d2('8hx', 'xbow', 47, 10)),
  weapon('Pellet Bow', 'crossbow', [2, 3], 30, two(28, 73), d2('6lx', 'xbow', 57, -10)),
  weapon('Colossus Crossbow', 'crossbow', [2, 4], 30, two(32, 91), d2('6hx', 'xbow', 75, 10)),
  // Spears: anyone's, beside the Amazon's (her Jab; the Barbarian's Spear Mastery).
  weapon('Spear', 'spear', [2, 4], 3, two(3, 15), d2('spr', 'spea', 5, -10)),
  weapon('Pike', 'spear', [2, 4], 17, two(14, 63), d2('pik', 'spea', 24, 20)),
  weapon('War Spear', 'spear', [2, 4], 23, two(10, 37), d2('9sr', 'spea', 33, -10)),
  weapon('Lance', 'spear', [2, 4], 30, two(27, 114), d2('9p9', 'spea', 47, 20)),
  weapon('Hyperion Spear', 'spear', [2, 4], 30, two(35, 119), d2('7sr', 'spea', 58, -10)),
  weapon('War Pike', 'spear', [2, 4], 30, two(33, 178), d2('7p7', 'spea', 85, 20)),
  // Throwing spears: the one javelin line the game lacked.
  weapon('Throwing Spear', 'javelin', [1, 4], 20, one(5, 15), d2('tsp', 'jave', 29, -10)),
  weapon('Harpoon', 'javelin', [1, 4], 30, one(13, 35), d2('9ts', 'jave', 51, -10)),
  weapon('Winged Harpoon', 'javelin', [1, 4], 30, one(27, 35), d2('7ts', 'jave', 85, -10)),
  // Daggers and throwing knives: the Necromancer's (his Poison and Bone Skills and class skills roll on knives).
  weapon('Throwing Knife', 'dagger', [1, 2], 1, one(2, 3), d2('tkf', 'tkni', 2, 0)),
  weapon('Dagger', 'dagger', [1, 2], 2, one(1, 4), d2('dgr', 'knif', 3, -20)),
  weapon('Blade', 'dagger', [1, 3], 16, one(4, 15), d2('bld', 'knif', 23, -10)),
  weapon('Poignard', 'dagger', [1, 2], 22, one(6, 18), d2('9dg', 'knif', 31, -20)),
  weapon('Battle Dart', 'dagger', [1, 2], 22, one(8, 16), d2('9tk', 'tkni', 31, 0)),
  weapon('Stiletto', 'dagger', [1, 3], 30, one(19, 36), d2('9bl', 'knif', 46, -10)),
  weapon('Bone Knife', 'dagger', [1, 2], 30, one(23, 49), d2('7dg', 'knif', 58, -20)),
  weapon('Flying Knife', 'dagger', [1, 2], 30, one(23, 54), d2('7tk', 'tkni', 64, 0)),
  weapon('Legend Spike', 'dagger', [1, 3], 30, one(31, 47), d2('7bl', 'knif', 85, -10)),
  // Polearms: the Barbarian's Pole Arm Mastery (STF, as D2 draws them).
  weapon('Bardiche', 'polearm', [2, 4], 3, two(1, 27), d2('bar', 'pole', 5, 10)),
  weapon('Halberd', 'polearm', [2, 4], 20, two(12, 45), d2('hal', 'pole', 29, 0)),
  weapon('Lochaber Axe', 'polearm', [2, 4], 23, two(6, 58), d2('9b7', 'pole', 33, 10)),
  weapon('Bec-de-Corbin', 'polearm', [2, 4], 30, two(13, 85), d2('9h9', 'pole', 51, 0)),
  weapon('Ogre Axe', 'polearm', [2, 4], 30, two(28, 145), d2('7o7', 'pole', 60, 0)),
  weapon('Great Poleaxe', 'polearm', [2, 4], 30, two(46, 127), d2('7h7', 'pole', 84, 0)),
  // Body armour: Chain Mail (15) to Light Plate (35) had nothing between, nor Leather Armor (3) to Chain Mail.
  armor('Studded Leather', 'body', [2, 3], 5, 6, d2('stu', 'tors', 8)),
  armor('Splint Mail', 'body', [2, 3], 14, 8, d2('spl', 'tors', 20)),
  armor('Field Plate', 'body', [2, 3], 19, 8, d2('fld', 'tors', 28)),
  armor('Trellised Armor', 'body', [2, 3], 28, 9, d2('xtu', 'tors', 40)),
  armor('Russet Armor', 'body', [2, 3], 30, 9, d2('xpl', 'tors', 49)),
  armor('Sharktooth Armor', 'body', [2, 3], 30, 9, d2('xld', 'tors', 55)),
  armor('Wire Fleece', 'body', [2, 3], 30, 10, d2('utu', 'tors', 70)),
  armor('Balrog Skin', 'body', [2, 3], 30, 11, d2('upl', 'tors', 76)),
  armor('Kraken Shell', 'body', [2, 3], 30, 11, d2('uld', 'tors', 81)),
  // Helms: Mask (19) was the last normal helm before War Hat (34).
  armor('Great Helm', 'head', [2, 2], 16, 5, d2('ghm', 'helm', 23)),
  armor('Crown', 'head', [2, 2], 20, 5, d2('crn', 'helm', 29)),
  armor('Winged Helm', 'head', [2, 2], 30, 7, d2('xhm', 'helm', 51)),
  armor('Grand Crown', 'head', [2, 2], 30, 7, d2('xrn', 'helm', 55)),
  armor('Spired Helm', 'head', [2, 2], 30, 7, d2('uhm', 'helm', 79)),
  armor('Corona', 'head', [2, 2], 30, 7, d2('urn', 'helm', 85)),
  // Shields: Bone Shield (19) was the last normal shield before Defender (34).
  blocking(armor('Tower Shield', 'shield', [2, 3], 15, 4, d2('tow', 'shie', 22)), 24),
  blocking(armor('Gothic Shield', 'shield', [2, 4], 21, 5, d2('gts', 'shie', 30)), 16),
  blocking(armor('Pavise', 'shield', [2, 3], 30, 5, d2('xow', 'shie', 50)), 24),
  blocking(armor('Ancient Shield', 'shield', [2, 4], 30, 6, d2('xts', 'shie', 56)), 16),
  blocking(armor('Aegis', 'shield', [2, 3], 30, 6, d2('uow', 'shie', 79)), 24),
  blocking(armor('Ward', 'shield', [2, 4], 30, 6, d2('uts', 'shie', 84)), 24),
  // Gloves, belts and boots: their slots' last lines, so each is whole.
  armor('Gauntlets', 'gloves', [2, 2], 19, 2, d2('hgl', 'glov', 27)),
  armor('War Gauntlets', 'gloves', [2, 2], 30, 3, d2('xhg', 'glov', 54)),
  armor('Ogre Gauntlets', 'gloves', [2, 2], 30, 3, d2('uhg', 'glov', 85)),
  armor('Light Belt', 'belt', [2, 1], 4, 1, d2('vbl', 'belt', 7)),
  armor('Belt', 'belt', [2, 1], 8, 2, d2('mbl', 'belt', 12)),
  armor('Plated Belt', 'belt', [2, 1], 19, 2, d2('hbl', 'belt', 27)),
  armor('Sharkskin Belt', 'belt', [2, 1], 27, 2, d2('zvb', 'belt', 39)),
  armor('Mesh Belt', 'belt', [2, 1], 30, 2, d2('zmb', 'belt', 43)),
  armor('War Belt', 'belt', [2, 1], 30, 2, d2('zhb', 'belt', 54)),
  armor('Vampirefang Belt', 'belt', [2, 1], 30, 2, d2('uvc', 'belt', 68)),
  armor('Mithril Coil', 'belt', [2, 1], 30, 2, d2('umc', 'belt', 75)),
  armor('Colossus Girdle', 'belt', [2, 1], 30, 2, d2('uhc', 'belt', 85)),
  armor('Greaves', 'boots', [2, 2], 19, 2, d2('hbt', 'boot', 27)),
  armor('War Boots', 'boots', [2, 2], 30, 3, d2('xhb', 'boot', 54)),
  armor('Myrmidon Greaves', 'boots', [2, 2], 30, 3, d2('uhb', 'boot', 85)),
  // HOR-866: the bases D2 1.14d's uniques drop on that the game lacked, each line at its three tiers (weapons.txt /
  // armor.txt NormCode, UberCode, UltraCode), as HOR-259's: D2's damage, size, speed, rarity and own art, an armour's
  // Damage Reduction on HOR-220's curve for its slot and a shield's armor.txt block. HOR-259 skipped most of these lines
  // as near duplicates; every D2 unique on its own base brings them in.
  // Axes: the Broad Axe and Military Pick lines.
weapon('Broad Axe', 'axe', [2, 3], 8, two(10, 18), d2('bax', 'axe', 12, 0)),
  weapon('Bearded Axe', 'axe', [2, 3], 27, two(21, 49), d2('9ba', 'axe', 38, 0)),
  weapon('Silver-edged Axe', 'axe', [2, 3], 30, two(62, 110), d2('7ba', 'axe', 65, 0)),
  weapon('Military Pick', 'axe', [2, 3], 13, one(7, 11), d2('mpi', 'axe', 19, -10)),
  weapon('Crowbill', 'axe', [2, 3], 30, one(14, 34), d2('9mp', 'axe', 43, -10)),
  weapon('War Spike', 'axe', [2, 3], 30, one(30, 48), d2('7mp', 'axe', 79, -10)),
  // Clubs: the Spiked Club line.
  weapon('Spiked Club', 'mace', [1, 3], 2, one(5, 8), d2('spc', 'club', 4, 0)),
  weapon('Barbed Club', 'mace', [1, 3], 22, one(13, 25), d2('9sp', 'club', 32, 0)),
  weapon('Tyrant Club', 'mace', [1, 3], 30, one(32, 58), d2('7sp', 'club', 57, 0)),
  // Hammers: the Maul and Great Maul lines.
  weapon('Maul', 'mace', [2, 4], 14, two(30, 43), d2('mau', 'hamm', 21, 10)),
  weapon('War Club', 'mace', [2, 4], 30, two(53, 78), d2('9m9', 'hamm', 45, 10)),
  weapon('Ogre Maul', 'mace', [2, 4], 30, two(77, 106), d2('7m7', 'hamm', 69, 10)),
  weapon('Great Maul', 'mace', [2, 3], 22, two(38, 58), d2('gma', 'hamm', 32, 20)),
  weapon('Martel de Fer', 'mace', [2, 3], 30, two(61, 99), d2('9gm', 'hamm', 53, 20)),
  weapon('Thunder Maul', 'mace', [2, 3], 30, two(33, 180), d2('7gm', 'hamm', 85, 20)),
  // Swords: the Sabre, Falchion, Bastard Sword and Flamberge lines.
  weapon('Sabre', 'sword', [1, 3], 5, one(3, 8), d2('sbr', 'swor', 8, -10)),
  weapon('Shamshir', 'sword', [1, 3], 24, one(10, 24), d2('9sb', 'swor', 35, -10)),
  weapon('Elegant Blade', 'sword', [1, 3], 30, one(33, 45), d2('7sb', 'swor', 63, -10)),
  weapon('Falchion', 'sword', [1, 3], 7, one(9, 17), d2('flc', 'swor', 11, 20)),
  weapon('Tulwar', 'sword', [1, 3], 26, one(16, 35), d2('9fc', 'swor', 37, 20)),
  weapon('Hydra Edge', 'sword', [1, 3], 30, one(28, 68), d2('7fc', 'swor', 69, 10)),
  weapon('Bastard Sword', 'sword', [1, 4], 17, { one: [7, 19], two: [20, 28] }, d2('bsw', 'swor', 24, 10), { oneOrTwo: true }),
  weapon('Gothic Sword', 'sword', [1, 4], 30, { one: [14, 40], two: [39, 60] }, d2('9b9', 'swor', 48, 10), { oneOrTwo: true }),
  weapon('Champion Sword', 'sword', [1, 4], 30, { one: [24, 54], two: [71, 83] }, d2('7b7', 'swor', 77, -10), { oneOrTwo: true }),
  weapon('Flamberge', 'sword', [2, 4], 19, { one: [9, 15], two: [13, 26] }, d2('flb', 'swor', 27, -10), { oneOrTwo: true }),
  weapon('Zweihander', 'sword', [2, 4], 30, { one: [19, 35], two: [29, 54] }, d2('9fb', 'swor', 49, -10), { oneOrTwo: true }),
  weapon('Colossus Sword', 'sword', [2, 4], 30, { one: [26, 70], two: [61, 121] }, d2('7fb', 'swor', 80, 10), { oneOrTwo: true }),
  // Daggers: the Dirk and Kris lines.
  weapon('Dirk', 'dagger', [1, 2], 6, one(3, 9), d2('dir', 'knif', 9, 0)),
  weapon('Rondel', 'dagger', [1, 2], 25, one(10, 26), d2('9di', 'knif', 36, 0)),
  weapon('Mithril Point', 'dagger', [1, 2], 30, one(37, 53), d2('7di', 'knif', 70, 0)),
  weapon('Kris', 'dagger', [1, 3], 12, one(2, 11), d2('kri', 'knif', 17, -20)),
  weapon('Cinquedeas', 'dagger', [1, 3], 29, one(15, 31), d2('9kr', 'knif', 42, -20)),
  weapon('Fanged Knife', 'dagger', [1, 3], 30, one(15, 57), d2('7kr', 'knif', 83, -20)),
  // Throwing knives: the Balanced Knife line.
  weapon('Balanced Knife', 'dagger', [1, 2], 9, one(1, 8), d2('bkf', 'tkni', 13, -20)),
  weapon('War Dart', 'dagger', [1, 2], 27, one(6, 24), d2('9bk', 'tkni', 39, -20)),
  weapon('Winged Knife', 'dagger', [1, 2], 30, one(27, 35), d2('7bk', 'tkni', 77, -20)),
  // Spears: the Trident, Brandistock and Spetum lines.
  weapon('Trident', 'spear', [2, 4], 6, two(9, 15), d2('tri', 'spea', 9, 0)),
  weapon('Fuscina', 'spear', [2, 4], 25, two(19, 37), d2('9tr', 'spea', 36, 0)),
  weapon('Stygian Pike', 'spear', [2, 4], 30, two(29, 144), d2('7tr', 'spea', 66, 0)),
  weapon('Brandistock', 'spear', [2, 4], 11, two(7, 17), d2('brn', 'spea', 16, -20)),
  weapon('War Fork', 'spear', [2, 4], 29, two(16, 40), d2('9br', 'spea', 41, -20)),
  weapon('Mancatcher', 'spear', [2, 4], 30, two(42, 92), d2('7br', 'spea', 74, -20)),
  weapon('Spetum', 'spear', [2, 4], 14, two(15, 23), d2('spt', 'spea', 20, 0)),
  weapon('Yari', 'spear', [2, 4], 30, two(29, 59), d2('9st', 'spea', 44, 0)),
  weapon('Ghost Spear', 'spear', [2, 4], 30, two(18, 155), d2('7st', 'spea', 83, 0)),
  // Polearms: the Voulge, Scythe, Poleaxe and War Scythe lines.
  weapon('Voulge', 'polearm', [2, 4], 7, two(6, 21), d2('vou', 'pole', 11, 0)),
  weapon('Bill', 'polearm', [2, 4], 26, two(14, 53), d2('9vo', 'pole', 37, 0)),
  weapon('Colossus Voulge', 'polearm', [2, 4], 30, two(17, 165), d2('7vo', 'pole', 64, 10)),
  weapon('Scythe', 'polearm', [2, 4], 10, two(8, 20), d2('scy', 'pole', 15, -10)),
  weapon('Battle Scythe', 'polearm', [2, 4], 28, two(18, 45), d2('9s8', 'pole', 40, -10)),
  weapon('Thresher', 'polearm', [2, 4], 30, two(12, 141), d2('7s8', 'pole', 71, -10)),
  weapon('Poleaxe', 'polearm', [2, 4], 14, two(18, 39), d2('pax', 'pole', 21, 10)),
  weapon('Partizan', 'polearm', [2, 4], 24, two(34, 75), d2('9pa', 'pole', 35, 10)),
  weapon('Cryptic Axe', 'polearm', [2, 4], 30, two(33, 150), d2('7pa', 'pole', 79, 10)),
  weapon('War Scythe', 'polearm', [2, 4], 24, two(15, 36), d2('wsc', 'pole', 34, -10)),
  weapon('Grim Scythe', 'polearm', [2, 4], 30, two(30, 70), d2('9wc', 'pole', 55, -10)),
  weapon('Giant Thresher', 'polearm', [2, 4], 30, two(40, 114), d2('7wc', 'pole', 85, -10)),
  // Bows: the Long Battle Bow line.
  weapon('Long Battle Bow', 'bow', [2, 4], 16, two(3, 18), d2('lbb', 'bow', 23, 10)),
  weapon('Large Siege Bow', 'bow', [2, 4], 30, two(10, 42), d2('8l8', 'bow', 46, 10)),
  weapon('Crusader Bow', 'bow', [2, 4], 30, two(15, 63), d2('6l7', 'bow', 77, 10)),
  // Crossbows: the Crossbow and Repeating Crossbow lines.
  weapon('Crossbow', 'crossbow', [2, 3], 10, two(9, 16), d2('mxb', 'xbow', 15, 0)),
  weapon('Siege Crossbow', 'crossbow', [2, 3], 28, two(20, 42), d2('8mx', 'xbow', 40, 0)),
  weapon('Gorgon Crossbow', 'crossbow', [2, 3], 30, two(25, 87), d2('6mx', 'xbow', 67, 0)),
  weapon('Repeating Crossbow', 'crossbow', [2, 3], 23, two(6, 12), d2('rxb', 'xbow', 33, -40)),
  weapon('Chu-Ko-Nu', 'crossbow', [2, 3], 30, two(14, 32), d2('8rx', 'xbow', 54, -60)),
  weapon('Demon Crossbow', 'crossbow', [2, 3], 30, two(26, 40), d2('6rx', 'xbow', 84, -60)),
  // Helms: the Full Helm and Bone Helm lines.
  armor('Full Helm', 'head', [2, 2], 10, 5, d2('fhl', 'helm', 15)),
  armor('Basinet', 'head', [2, 2], 30, 6, d2('xhl', 'helm', 45)),
  armor('Giant Conch', 'head', [2, 2], 30, 7, d2('uhl', 'helm', 54)),
  armor('Bone Helm', 'head', [2, 2], 15, 5, d2('bhm', 'helm', 22)),
  armor('Grim Helm', 'head', [2, 2], 30, 7, d2('xh9', 'helm', 50)),
  armor('Bone Visage', 'head', [2, 2], 30, 7, d2('uh9', 'helm', 84)),
  // Body armour: the Hard Leather, Ring Mail, Scale Mail, Breast Plate, Plate Mail, Gothic Plate, Full Plate and Ancient Armor lines.
  armor('Hard Leather Armor', 'body', [2, 3], 3, 5, d2('hla', 'tors', 5)),
  armor('Demonhide Armor', 'body', [2, 3], 26, 8, d2('xla', 'tors', 37)),
  armor('Scarab Husk', 'body', [2, 3], 30, 10, d2('ula', 'tors', 68)),
  armor('Ring Mail', 'body', [2, 3], 7, 7, d2('rng', 'tors', 11)),
  armor('Linked Mail', 'body', [2, 3], 29, 9, d2('xng', 'tors', 42)),
  armor('Diamond Mail', 'body', [2, 3], 30, 10, d2('ung', 'tors', 72)),
  armor('Scale Mail', 'body', [2, 3], 9, 7, d2('scl', 'tors', 13)),
  armor('Tigulated Mail', 'body', [2, 3], 30, 9, d2('xcl', 'tors', 43)),
  armor('Loricated Mail', 'body', [2, 3], 30, 10, d2('ucl', 'tors', 73)),
  armor('Breast Plate', 'body', [2, 3], 12, 7, d2('brs', 'tors', 18)),
  armor('Cuirass', 'body', [2, 3], 30, 9, d2('xrs', 'tors', 47)),
  armor('Great Hauberk', 'body', [2, 3], 30, 10, d2('urs', 'tors', 75)),
  armor('Plate Mail', 'body', [2, 3], 17, 8, d2('plt', 'tors', 24)),
  armor('Templar Coat', 'body', [2, 3], 30, 10, d2('xlt', 'tors', 52)),
  armor('Hellforge Plate', 'body', [2, 3], 30, 11, d2('ult', 'tors', 78)),
  armor('Gothic Plate', 'body', [2, 3], 22, 8, d2('gth', 'tors', 32)),
  armor('Embossed Plate', 'body', [2, 3], 30, 10, d2('xth', 'tors', 58)),
  armor('Lacquered Plate', 'body', [2, 3], 30, 11, d2('uth', 'tors', 82)),
  armor('Full Plate Mail', 'body', [2, 3], 26, 9, d2('ful', 'tors', 37)),
  armor('Chaos Armor', 'body', [2, 3], 30, 10, d2('xul', 'tors', 61)),
  armor('Shadow Plate', 'body', [2, 3], 30, 11, d2('uul', 'tors', 83)),
  armor('Ancient Armor', 'body', [2, 3], 28, 9, d2('aar', 'tors', 40)),
  armor('Ornate Plate', 'body', [2, 3], 30, 10, d2('xar', 'tors', 64)),
  armor('Sacred Armor', 'body', [2, 3], 30, 11, d2('uar', 'tors', 85)),
  // Shields: the Spiked Shield line.
  blocking(armor('Spiked Shield', 'shield', [2, 3], 7, 4, d2('spk', 'shie', 11)), 10),
  blocking(armor('Barbed Shield', 'shield', [2, 3], 29, 5, d2('xpk', 'shie', 42)), 17),
  blocking(armor('Blade Barrier', 'shield', [2, 3], 30, 6, d2('upk', 'shie', 68)), 20),
  jewel('Ring', 'ring', d2('rin', 'ring', 1)),
  jewel('Amulet', 'amulet', d2('amu', 'amul', 1)),
  // HOR-1367: misc.txt's Charm Small, Charm Medium and Charm Large, by D2's names for them (its string table's cm1-3).
  charm('Small Charm', [1, 1], d2('cm1', 'scha', 28)),
  charm('Large Charm', [1, 2], d2('cm2', 'mcha', 14)),
  charm('Grand Charm', [1, 3], d2('cm3', 'lcha', 1)),
  // HOR-4663: misc.txt's Jewel, and Larzuk's Essence: D2 has no such item; it's drawn as the Twisted Essence of
  // Suffering (tes), which this game has no other use for, and its item type is its own (larz).
  small(JEWEL, 'jewel', d2('jew', 'jewl', 1)),
  small(ESSENCE, 'essence', d2('tes', 'larz', 1)),
  // HOR-6256: misc.txt's Burning Essence of Terror, with its own name and picture, which D2 uses for the Token of
  // Absolution's recipe alone; its item type is its own (bete).
  small(TERROR_ESSENCE, 'essence', d2('bet', 'bete', 1)),
  // HOR-715: misc.txt's Arrows and Bolts (aqv, cqv), qlvl 0, last so no other base's place moves.
  quiver(ARROWS, 'bow', d2('aqv', 'bowq', 0)),
  quiver(BOLTS, 'xbow', d2('cqv', 'xboq', 0)),
  // HOR-8111: misc.txt's Charged Essence of Hatred and Festering Essence of Destruction, Tools of the Trade's currencies,
  // with their own names and pictures, each its own item type as Charsi's essence is; last, so no other base's place moves.
  small(HATRED_ESSENCE, 'essence', d2('ceh', 'cehr', 1)),
  small(DESTRUCTION_ESSENCE, 'essence', d2('fed', 'fedr', 1)),
  // HOR-4429: the Warlock's 15 grimoires (armor.txt wa1-waf), in his playtest alone, last: each tier as the Paladin's
  // shield of its place, drawn as a Buckler until Codex ports D2R's grimoire art (D2R's own stand-in is invbbb).
  ...(warlockInstalled ? GRIMOIRES.map((g, i) => sharing('Buckler', armor(g.name, 'shield', [2, 2], GRIMOIRE_TIERS[i][0], GRIMOIRE_TIERS[i][1], d2(g.code, 'grim', g.qlvl)), g.block)) : []),
];
const BASE_BY_NAME = new Map(BASES.map((b) => [b.name, b]));
/** The Small, Large and Grand Charm (HOR-1367). */
const CHARM_BASES = BASES.filter((b) => b.type === 'charm');
/** Arrows and Bolts (HOR-715). */
const QUIVER_BASES = BASES.filter((b) => b.type === 'quiver');

/**
 * weapons.txt 1.14d StrBonus and DexBonus (HOR-1068), a hundredth each: the per cent of a weapon's damage each point of
 * Strength and of Dexterity adds to its blows (D2MOO SUnitDmg.cpp), by the base's item type. A bow or a crossbow takes
 * Dexterity's alone; claws, daggers, javelins and throwing weapons 75 of each; the Amazon's spears and javelins 80 of
 * Strength and 50 of Dexterity; hammers 110 of Strength; every other weapon (axes, swords, maces, clubs, scepters,
 * polearms, spears, staves, wands, orbs) Strength's alone. D2's quest dagger and hammers, the two that differ, aren't here.
 */
const WEAPON_BONUS: Record<string, { str: number; dex: number }> = {
  bow: { str: 0, dex: 1 },
  abow: { str: 0, dex: 1 },
  xbow: { str: 0, dex: 1 },
  h2h: { str: 0.75, dex: 0.75 },
  h2h2: { str: 0.75, dex: 0.75 },
  knif: { str: 0.75, dex: 0.75 },
  jave: { str: 0.75, dex: 0.75 },
  tkni: { str: 0.75, dex: 0.75 },
  taxe: { str: 0.75, dex: 0.75 },
  aspe: { str: 0.8, dex: 0.5 },
  ajav: { str: 0.8, dex: 0.5 },
  hamm: { str: 1.1, dex: 0 },
};
const STRENGTH_ONLY = { str: 1, dex: 0 };

/** The share of Strength's and Dexterity's damage a blow of the weapon `base` takes (WEAPON_BONUS). */
export function weaponBonus(base: string): { str: number; dex: number } {
  const known = BASE_BY_NAME.get(base);
  return WEAPON_BONUS[known?.itype ?? ''] ?? STRENGTH_ONLY;
}

/** Each class's starting weapon (attack.ts STARTING_WEAPONS), which she strikes with when she holds none. */
const STARTING_BASES = installedClasses<Record<ClassName, string>>({
  warlock: 'Dagger',
  amazon: 'Short Bow',
  assassin: 'Katar',
  barbarian: 'Hand Axe',
  druid: 'Club',
  necromancer: 'Wand',
  paladin: 'Short Sword',
  sorceress: 'Short Staff',
});

/** The share of Strength's and Dexterity's damage her blows take: the held weapon's, else her starting weapon's. */
export function heldBonus(p: Pick<Player, 'cls' | 'weaponBonus'>): { str: number; dex: number } {
  return p.weaponBonus ?? weaponBonus(STARTING_BASES[p.cls]);
}

/** The held weapon's D2 item type in gear totals (StatTotals.weaponType), if they hold a weapon. */
export function weaponTypeOf(t: Pick<StatTotals, 'weaponType'>): string | undefined {
  return t.weaponType === undefined ? undefined : ITEM_TYPE_CODES[t.weaponType];
}

/**
 * The D2 item type of the weapon her blows strike with (weapons.txt type): the held one's, else her starting weapon's
 * (the Barbarian's Hand Axe is an axe). The Barbarian's masteries count by it (HOR-1102), as D2's passiveitype does.
 */
export function heldType(p: Pick<Player, 'cls' | 'weaponType'>): string {
  return p.weaponType ?? BASE_BY_NAME.get(STARTING_BASES[p.cls])?.itype ?? '';
}

/**
 * The game's exceptional and elite bases by code: weapons.txt / armor.txt rows whose code is their UberCode or their
 * UltraCode. Every other base is normal (its NormCode), rings and amulets too.
 */
const EXCEPTIONAL = new Set(
  (
    'xlm ci2 ba6 ba7 ba8 ba9 baa dr6 dr7 dr8 dr9 dra xea xtp ob6 ob7 ob8 ob9 oba 9wn 9yw 9bw 9gw am7 am6 ama am8 am9 9sc 9qs 9ws ' +
    '9ta 9ar 9wb 9xf 9cs 9lw 9tw 9qr xsh ne6 ne7 ne8 ne9 nea pa6 pa7 pa8 pa9 paa xtb 9ha 9ax 9la 92a 9bt 9ga 9wa 9gi zlb ztb xlb ' +
    'xvb xmb 8sb 8hb 8lb 8cb 8s8 8sw 8lw 9cl xlg xvg xmg xtg 9wh xap xkp xsk 9ja 9pi 9s9 9gl 9ma 9mt 9fl xuc xml xrg xit 8ss 8ls ' +
    '8cs 8bs 8ws 9ss 92h 9cr 9bs 9cm 9sm 9ls 9gs 9wd 9gd 9b8 xui xhn 8lx 8hx 9sr 9p9 9ts 9dg 9bl 9tk 9b7 9h9 xtu xpl ' +
    'xld xhm xrn xow xts xhg zvb zmb zhb xhb ' +
    // HOR-866.
    '9ba 9mp 9sp 9m9 9gm 9sb 9fc 9b9 9fb 9di 9kr 9bk 9tr 9br 9st 9vo 9s8 9pa 9wc 8l8 8mx 8rx xhl xh9 xla xng xcl xrs xlt xth xul xar xpk'
  ).split(' '),
);
const ELITE = new Set(
  (
    'uap ci3 bab bac bad bae baf drb drc drd dre drf uui obb obc obd obe obf 7wn 7yw 7bw 7gw amb amc amf amd ame 7sc 7qs 7ws 7mt ' +
    '7cr 7wa 7ar 7wb 7xf 7cs 7lw 7tw 7qr neb ned neg nee nef pab pac pad pae paf ulc 7ha 7la 7ax 72a 7bt 7ga 7gi utc ulb uvb umb ' +
    'utb 6sb 6hb 6lb 6cb 6s7 6sw 6lw 7cl ulg uvg umg utg 7wh ukp ulm usk 7ja 7pi 7s7 7gl 7ma 7fl uuc uml urg uit ush 6ss 6ls 6cs ' +
    '6bs 6ws 7ss 72h 7sm 7cm 7gs 7bs 7ls 7gd 7wd 7ta 7b8 uhn uea utp 6lx 6hx 7sr 7p7 7ts 7dg 7bl 7tk 7o7 7h7 utu upl ' +
    'uld uhm urn uow uts uhg uvc umc uhc uhb ' +
    // HOR-866.
    '7ba 7mp 7sp 7m7 7gm 7sb 7fc 7b7 7fb 7di 7kr 7bk 7tr 7br 7st 7vo 7s8 7pa 7wc 6l7 6mx 6rx uhl uh9 ula ung ucl urs ult uth uul uar upk'
  ).split(' '),
);

/** D2's tier of a base: 0 normal, 1 exceptional, 2 elite. */
export type BaseTier = 0 | 1 | 2;
const tierOf = (code: string): BaseTier => (ELITE.has(code) ? 2 : EXCEPTIONAL.has(code) ? 1 : 0);

/** A base as the base table lists it (docs/items/2026-10-15-bases.md): its D2 row and tier, minute, class and kind. */
export type BaseRow = Pick<Base, 'name' | 'type' | 'code' | 'itype' | 'qlvl' | 'level' | 'cls' | 'kind' | 'art' | 'quiverOf'> & { tier: BaseTier };

/** Every base the game drops: each kind's before HOR-220 weakest first, then HOR-220's by type and qlvl. */
export function baseList(): BaseRow[] {
  return BASES.map(({ name, type, code, itype, qlvl, level, cls, kind, art, quiverOf }) => ({
    ...{ name, type, code, itype, qlvl, level, tier: tierOf(code) },
    ...(cls && { cls }),
    ...(kind && { kind }),
    ...(art && { art }),
    ...(quiverOf && { quiverOf }),
  }));
}

/**
 * The base whose art (inventory icon, floor drop, look on a hero) the base named `base` is drawn with: its own, or for
 * one HOR-220 added, the base it shares D2's art with until an extraction lists it (Base.art).
 */
export function artBase(base: string): string {
  return BASE_BY_NAME.get(base)?.art ?? base;
}

/** A shield's armor.txt block: itemstats.json's, or a HOR-220 shield's own until it lists it; none without the tables. */
function shieldBlock(name: string): number {
  return baseInfo(name).block ?? (hasItemStats() ? BASE_BY_NAME.get(name)?.block : undefined) ?? 0;
}

// How often each kind of gear drops, relative to the others: what Charsi's stock, a gamble and carried gear pick from.
const GEAR_WEIGHTS: [ItemType, number][] = [
  ['weapon', 1],
  ['head', 1],
  ['body', 1],
  ['shield', 1],
  ['gloves', 1],
  ['belt', 1],
  ['boots', 1],
  ['ring', 0.6],
  ['amulet', 0.4],
];

/**
 * How often a charm drops beside the gear (HOR-1367), the three sizes together, each a third (pickBase). D2's Jewelry
 * treasure classes give each size 2 picks of a ring's 8, 0.45 here beside a ring's 0.6; it's far below that, set against
 * the plan's measured target of about one charm a Hell run (docs/balance/2026-10-25-charms.md), raised a third to about
 * 1.3 (the owner, 25 Oct: "a little"). Only drops roll them: no vendor sells one and no gamble offers one, as in D2.
 */
export const CHARM_WEIGHT = 0.06;

/**
 * How often a jewel drops beside the gear (HOR-4663): a little more often than the charms' 0.06, about 1.8 a Hell run
 * where they're 1.3 (the owner, 3 Nov: "rare like charms", then "perhaps slightly more often. ppl say charms are already
 * quite rare"). D2's Jewelry treasure classes give it 2 picks of a ring's 8, a third of the charms' 6; the plan's very
 * rare jewel moved to its rolls: the top rows are magic only and a perfect one is near impossible on D2's weights.
 */
export const JEWEL_WEIGHT = 0.08;

/**
 * How often a quiver drops beside the gear (HOR-715), Arrows and Bolts alike, as D2's Ammo treasure class picks aqv and
 * cqv (1 each). D2 drops them from its Junk classes, white, some one item in five; here they're a bow's off-hand with
 * affixes, so a third of a ring's 0.6: about one drop in 40, and every other kind of item drops 2.4% less often than
 * before them.
 */
export const QUIVER_WEIGHT = 0.2;

/** How often each kind of item drops, relative to the others: the gear's, the charms', the jewels' and the quivers'. */
const TYPE_WEIGHTS: [ItemType, number][] = [...GEAR_WEIGHTS, ['charm', CHARM_WEIGHT], ['jewel', JEWEL_WEIGHT], ['quiver', QUIVER_WEIGHT]];

/**
 * The weapons each class's skills are built around, which its drops favour: D2's class weapons and the ones its
 * weapon skills want. A staff suits anyone. HOR-259's kinds go to the classes whose D2 skill tabs or class skills roll
 * on them (magicprefix.txt), or whose masteries are for them: crossbows to the Amazon (Bow and Crossbow Skills), spears
 * and polearms to the Barbarian (Spear and Pole Arm Mastery, his Combat Skills on any weapon), daggers to the
 * Necromancer (Poison and Bone Skills and his class skills on knives). No skill row of the Sorceress, the Assassin or the
 * Paladin names a knife or a polearm, so to them those are another hero's finds.
 */
const WIELDS = installedClasses<Record<ClassName, WeaponKind[]>>({
  warlock: ['dagger', 'sword', 'staff'],
  amazon: ['bow', 'crossbow', 'javelin', 'spear', 'staff'],
  assassin: ['claw', 'staff'],
  barbarian: ['sword', 'axe', 'throwing', 'spear', 'polearm', 'staff'],
  druid: ['mace', 'staff'],
  necromancer: ['wand', 'dagger', 'staff'],
  paladin: ['scepter', 'mace', 'staff'],
  sorceress: ['orb', 'staff'],
});
/**
 * Another class's kind of weapon or class armour drops this much less often than the playing class's own (an orb for
 * the Paladin, a voodoo head for the Amazon): D2 drops every class's alike, and with the shared stash (HOR-145) those
 * finds are another hero's, so the bias is a modest one. About four drops in five suit the hero (suitsClass), against
 * three in four with none (D2's) and nine in ten at the old 0.15.
 */
const OTHER_KIND_WEIGHT = 0.5;
/** How often a unique is picked from the playing class's own (its weapons and anyone's armour) rather than any. */
const OWN_UNIQUE_SHARE = 0.75;
/**
 * A unique more than this many levels below the drop's item level comes up a quarter as often, as D2's treasure
 * classes mostly pass over the low bases deeper in: Hell finds Hell's uniques, and only now and then Normal's.
 */
const OUTLEVELLED = 25;
const OUTLEVELLED_WEIGHT = 0.25;

export type Difficulty = 'normal' | 'nightmare' | 'hell';

/** A run's minutes: five acts of six (acts/index.ts ACT_LENGTH). */
const RUN_MINUTES = 30;

/**
 * D2's monster levels on each difficulty, the Blood Moor's to the Throne of Destruction's (levels.txt MonLvlEx), which
 * a run's minutes walk through evenly (itemLevelAt): a monster's level for experience (experience.ts) and a pet's
 * (druid.ts). Drops go by each area's own level instead (dropItemLevel, HOR-220).
 */
export const DIFFICULTY_ITEM_LEVELS: Record<Difficulty, [first: number, last: number]> = {
  normal: [1, 43],
  nightmare: [36, 66],
  hell: [67, 85],
};

/** Andariel's, Duriel's, Mephisto's, Diablo's and Baal's monster levels (monstats.txt): what each act boss drops at. */
export const ACT_BOSS_ITEM_LEVELS: Record<Difficulty, number[]> = {
  normal: [12, 22, 26, 40, 60],
  nightmare: [49, 55, 59, 62, 75],
  hell: [75, 88, 87, 94, 99],
};

/**
 * The level of the treasure class each act boss drops from on each difficulty (HOR-220): the level of the Equip
 * treasure class its own names in TreasureClassEx.txt (Andariel → Act 2 Equip A, Andariel (N) → Act 2 (N) Equip A,
 * Andariel (H) → Act 2 (H) Equip A; Duriel's "- Base", Mephisto's, Diablo's and Baal's likewise, the quest drops'
 * the same). It caps the bases they drop (baseCap), as their monster level (ACT_BOSS_ITEM_LEVELS) does the uniques and
 * affixes: Baal's Normal drops are item level 60 on Nightmare Act I's bases (Act 1 (N) Equip A, level 38). Only their
 * Equip picks are modelled: their gold, Junk and Good picks (potions, gems, runes), Hell's essences (tes, ceh, bet,
 * fed) are left out, as runes are deferred (HOR-180). Their Set column is not their own either: every drop's set roll
 * is SET_SHARE of its Unique column (rollQuality, HOR-3090).
 */
export const ACT_BOSS_TREASURE_LEVELS: Record<Difficulty, number[]> = {
  normal: [12, 20, 26, 32, 38],
  nightmare: [44, 50, 56, 62, 68],
  hell: [73, 77, 80, 83, 84],
};

/** D2's item level of a drop `minute` minutes into a run on `difficulty`, by the run's even climb (DIFFICULTY_ITEM_LEVELS). */
export function itemLevelAt(minute: number, difficulty: Difficulty = 'normal'): number {
  const [first, last] = DIFFICULTY_ITEM_LEVELS[difficulty];
  return Math.round(first + ((last - first) * Math.min(Math.max(minute, 0), RUN_MINUTES)) / RUN_MINUTES);
}

/** The item level act `act`'s boss drops at (0 Andariel to 4 Baal). */
export function actBossItemLevel(act: number, difficulty: Difficulty = 'normal'): number {
  const levels = ACT_BOSS_ITEM_LEVELS[difficulty];
  return levels[Math.min(Math.max(act, 0), levels.length - 1)];
}

/** The treasure class level act `act`'s boss drops from (ACT_BOSS_TREASURE_LEVELS). */
export function actBossTreasureLevel(act: number, difficulty: Difficulty = 'normal'): number {
  const levels = ACT_BOSS_TREASURE_LEVELS[difficulty];
  return levels[Math.min(Math.max(act, 0), levels.length - 1)];
}

/**
 * D2's monster level in each area a run's phases name, on Normal, Nightmare and Hell (levels.txt MonLvl1Ex, MonLvl2Ex,
 * MonLvl3Ex): D2's item level is the level of the monster that drops it, and on Nightmare and Hell that is its area's.
 * An area of several levels (the Catacombs, the Durance, the Worldstone Keep) is its first, as phaseMonsters reads it.
 * Normal's Act V is mostly outdoors at 24 to 29, below Nightmare's Act I (36 to 43), as in D2 (HOR-220).
 */
const AREA_LEVELS: Record<string, [normal: number, nightmare: number, hell: number]> = {
  'Blood Moor': [1, 36, 67],
  'Cold Plains': [2, 36, 68],
  'Stony Field': [4, 37, 68],
  'Dark Wood': [5, 38, 68],
  'Tamoe Highland': [8, 39, 69],
  Catacombs: [11, 42, 72],
  'Rocky Waste': [14, 43, 75],
  'Dry Hills': [15, 44, 76],
  'Far Oasis': [16, 45, 76],
  'Lost City': [17, 46, 77],
  'Valley of Snakes': [18, 46, 77],
  'Claw Viper Temple': [14, 47, 82],
  'Arcane Sanctuary': [14, 48, 79],
  "Tal Rasha's Tomb": [17, 49, 80],
  'Spider Forest': [21, 49, 79],
  'Great Marsh': [21, 50, 80],
  'Flayer Jungle': [22, 50, 80],
  'Lower Kurast': [22, 52, 80],
  'Kurast Bazaar': [22, 52, 81],
  'Upper Kurast': [23, 52, 81],
  'Kurast Causeway': [24, 53, 81],
  Travincal: [24, 54, 82],
  'Durance of Hate': [25, 55, 83],
  'Outer Steppes': [26, 56, 82],
  'Plains of Despair': [26, 56, 83],
  'City of the Damned': [27, 57, 84],
  'River of Flame': [27, 57, 85],
  'Chaos Sanctuary': [28, 58, 85],
  'Bloody Foothills': [24, 58, 80],
  'Frigid Highlands': [25, 59, 81],
  'Arreat Plateau': [26, 60, 81],
  'Crystalline Passage': [29, 61, 82],
  'Frozen River': [29, 61, 83],
  "Nihlathak's Temple": [32, 63, 83],
  'Halls of Vaught': [36, 64, 84],
  'Glacial Trail': [29, 61, 83],
  'Frozen Tundra': [27, 60, 81],
  "Ancients' Way": [29, 62, 82],
  'Arreat Summit': [37, 68, 87],
  'Worldstone Keep': [39, 65, 85],
  'Throne of Destruction': [43, 66, 85],
};

const DIFFICULTY_INDEX: Record<Difficulty, number> = { normal: 0, nightmare: 1, hell: 2 };

/**
 * D2's item level of a drop `actTime` seconds into act `act` (0 to 4) on `difficulty` (HOR-220): its area's monster
 * level (AREA_LEVELS) for the phase playing; the run's even climb (itemLevelAt) where a phase names no area it knows.
 */
export function dropItemLevel(act: number, actTime: number, difficulty: Difficulty = 'normal'): number {
  const index = Math.min(Math.max(act, 0), ACTS.length - 1);
  const zone = zoneAt(ACTS[index], Math.max(0, actTime));
  const levels = AREA_LEVELS[zone];
  return levels ? levels[DIFFICULTY_INDEX[difficulty]] : itemLevelAt(index * ACT_LENGTH / 60 + actTime / 60, difficulty);
}

/** dropItemLevel `minute` minutes into a run whose acts each took their ACT_LENGTH: Charsi's and the gamble's level. */
export function runItemLevel(minute: number, difficulty: Difficulty = 'normal'): number {
  const seconds = Math.min(Math.max(minute, 0), RUN_MINUTES) * 60;
  const act = Math.min(Math.floor(seconds / ACT_LENGTH), ACTS.length - 1);
  return dropItemLevel(act, seconds - act * ACT_LENGTH, difficulty);
}

/**
 * D2's Equip treasure classes (TreasureClassEx.txt "Act 1 Equip A" to "Act 5 (H) Equip C"): each one's level, the
 * weapN and armoN groups it picks with their Prob (a group holds the weapons or armour of qlvl N-2 to N), and the Prob
 * of the Equip treasure class it falls back to, by that one's level (Act 2 Equip A's 30 to Act 1 Equip C). A monster
 * drops from the highest of them its level reaches (D2's treasure class upgrade), and the highest base it can drop is
 * that one's highest group's (baseCap); which base, by the whole chain (groupOdds, HOR-330).
 */
const EQUIP_TCS: [level: number, weap: string, armo: string, chain: number, chainLevel: number][] = [
  [0, '3:7', '3:7', 0, 0], // Act 1 Equip A
  [5, '3:3 6:7', '3:3 6:7', 0, 0], // Act 1 Equip B
  [9, '3:2 6:6 9:14 12:2', '3:1 6:3 9:7 12:1', 0, 0], // Act 1 Equip C
  [12, '6:2 9:6 12:14 15:2', '6:1 9:3 12:7 15:1', 30, 9], // Act 2 Equip A
  [15, '9:2 12:6 15:14 18:2', '9:1 12:3 15:7 18:1', 60, 12], // Act 2 Equip B
  [18, '12:2 15:6 18:14 21:2', '12:1 15:3 18:7 21:1', 80, 15], // Act 2 Equip C
  [20, '15:2 18:6 21:14 24:2', '15:1 18:3 21:7 24:1', 100, 18], // Act 3 Equip A
  [22, '18:2 21:6 24:14 27:2', '18:1 21:3 24:7 27:1', 200, 20], // Act 3 Equip B
  [24, '21:2 24:6 27:14 30:2', '21:1 24:3 27:7 30:1', 340, 22], // Act 3 Equip C
  [26, '24:2 27:6 30:14 33:2', '24:1 27:3 30:4 33:1', 430, 24], // Act 4 Equip A
  [29, '27:2 30:6 33:14 36:2', '27:1 30:3 33:3 36:1', 500, 26], // Act 4 Equip B
  [32, '27:2 30:6 33:14 36:7', '27:1 30:3 33:3 36:5', 629, 29], // Act 5 Equip A
  [34, '30:2 33:6 36:14 39:2', '30:1 33:2 36:7 39:1', 731, 32], // Act 5 Equip B
  [36, '30:2 33:6 36:14 39:2', '30:1 33:2 36:7 39:1', 833, 34], // Act 5 Equip C
  [38, '33:2 36:6 39:14 42:2', '33:1 36:3 39:7 42:1', 935, 36], // Act 1 (N) Equip A
  [40, '33:2 36:6 39:14 42:6', '33:1 36:3 39:7 42:3', 1105, 38], // Act 1 (N) Equip B
  [42, '36:2 39:6 42:14 45:2', '36:1 39:3 42:7 45:1', 1020, 38], // Act 1 (N) Equip C
  [44, '36:2 39:6 42:14 45:6', '36:1 39:3 42:7 45:3', 1233, 40], // Act 2 (N) Equip A
  [46, '39:2 42:6 45:14 48:2', '39:1 42:3 45:7 48:1', 1105, 44], // Act 2 (N) Equip B
  [48, '39:2 42:6 45:14 48:6', '39:1 42:3 45:7 48:3', 1318, 44], // Act 2 (N) Equip C
  [50, '42:2 45:6 48:14 51:2', '42:1 45:3 48:7 51:1', 1190, 46], // Act 3 (N) Equip A
  [52, '42:2 45:6 48:14 51:6', '42:1 45:3 48:7 51:3', 1445, 50], // Act 3 (N) Equip B
  [54, '45:2 48:6 51:14 54:2', '45:1 48:3 51:7 54:1', 1275, 50], // Act 3 (N) Equip C
  [56, '45:2 48:6 51:14 54:6', '45:1 48:3 51:7 54:3', 1530, 52], // Act 4 (N) Equip A
  [58, '48:2 51:6 54:14 57:2', '48:1 51:3 54:7 57:1', 1360, 56], // Act 4 (N) Equip B
  [60, '48:2 51:6 54:14 57:6', '48:1 51:3 54:7 57:3', 1658, 56], // Act 4 (N) Equip C
  [62, '51:2 54:6 57:14 60:2', '51:1 54:3 57:7 60:1', 1445, 58], // Act 5 (N) Equip A
  [64, '51:2 54:6 57:14 60:6', '51:1 54:3 57:7 60:3', 1743, 62], // Act 5 (N) Equip B
  [66, '54:2 57:6 60:14 63:2', '54:1 57:3 60:7 63:1', 1530, 64], // Act 5 (N) Equip C
  [68, '54:2 57:6 60:14 63:6', '54:1 57:3 60:7 63:3', 1785, 66], // Act 1 (H) Equip A
  [70, '57:2 60:6 63:14 66:2', '57:1 60:3 63:7 66:1', 1530, 68], // Act 1 (H) Equip B
  [71, '57:2 60:6 63:14 66:6', '57:1 60:3 63:7 66:3', 1785, 68], // Act 1 (H) Equip C
  [73, '60:2 63:6 66:14 69:2', '60:1 63:3 66:7 69:1', 1530, 70], // Act 2 (H) Equip A
  [75, '60:2 63:6 66:14 69:6', '60:1 63:3 66:7 69:3', 1785, 73], // Act 2 (H) Equip B
  [76, '63:2 66:6 69:14 72:2', '63:1 66:3 69:7 72:1', 1530, 73], // Act 2 (H) Equip C
  [77, '63:2 66:6 69:14 72:6', '63:1 66:3 69:7 72:3', 1785, 75], // Act 3 (H) Equip A
  [78, '66:2 69:6 72:14 75:2', '66:1 69:3 72:7 75:1', 1530, 77], // Act 3 (H) Equip B
  [79, '66:2 69:6 72:14 75:6', '66:1 69:3 72:7 75:3', 1785, 77], // Act 3 (H) Equip C
  [80, '69:2 72:6 75:14 78:2', '69:1 72:3 75:7 78:1', 1530, 78], // Act 4 (H) Equip A
  [81, '69:2 72:6 75:14 78:6', '69:1 72:3 75:7 78:3', 1785, 80], // Act 4 (H) Equip B
  [82, '72:2 75:6 78:14 81:2', '72:1 75:3 78:7 81:1', 1530, 80], // Act 4 (H) Equip C
  [83, '75:2 78:6 81:14 84:2', '75:1 78:3 81:7 84:1', 1530, 81], // Act 5 (H) Equip A
  [84, '78:2 81:6 84:14 87:2', '78:1 81:3 84:7 87:1', 1530, 83], // Act 5 (H) Equip B
  [85, '81:2 84:6 87:14 87:1', '81:1 84:3 87:7 87:1', 1530, 84], // Act 5 (H) Equip C
];

/** The Equip treasure class a drop of treasure class level `treasure` picks from: the highest its level reaches. */
function equipTc(treasure: number) {
  let tc = EQUIP_TCS[0];
  for (const row of EQUIP_TCS) if (row[0] <= treasure) tc = row;
  return tc;
}

/** A treasure class's groups as written: "27:2 30:6" is [[27, 2], [30, 6]]. */
const groupsOf = (spec: string) => spec.split(' ').map((g) => g.split(':').map(Number) as [group: number, prob: number]);

/**
 * The highest qlvl a drop of treasure class level `treasure` (a monster's level, or an act boss's own treasure class)
 * can be, by D2's Equip treasure classes: its own highest group.
 */
export function baseCap(treasure: number): number {
  return Math.max(...groupsOf(equipTc(treasure)[1]).map(([group]) => group));
}

const GROUP_ODDS = new Map<string, Map<number, number>>();
/**
 * How often a weapon (`weap`) or armour (`armo`) drop of treasure class level `treasure` comes from each group, as D2
 * picks it (HOR-330): one of the Equip treasure class's own groups or the one it falls back to, by their Prob, the
 * other kind's groups passed over (the drop is of that kind), all the way down the chain.
 */
export function groupOdds(treasure: number, kind: 'weap' | 'armo'): Map<number, number> {
  const [level, weap, armo, chain, chainLevel] = equipTc(treasure);
  const key = `${level}|${kind}`;
  let odds = GROUP_ODDS.get(key);
  if (odds) return odds;
  odds = new Map();
  const own = groupsOf(kind === 'weap' ? weap : armo);
  const total = own.reduce((sum, [, prob]) => sum + prob, 0) + chain;
  for (const [group, prob] of own) odds.set(group, (odds.get(group) ?? 0) + prob / total);
  if (chain > 0) for (const [group, p] of groupOdds(chainLevel, kind)) odds.set(group, (odds.get(group) ?? 0) + (p * chain) / total);
  GROUP_ODDS.set(key, odds);
  return odds;
}

/** The armo / weap group a base of qlvl `qlvl` is in. */
const groupOf = (qlvl: number) => Math.max(3, Math.ceil(qlvl / 3) * 3);

/**
 * armor.txt's and weapons.txt's rarity of the bases here, which D2 picks a base of a group by: 2 unless listed. A
 * Cap's 1 against a Skull Cap's 4; circlets 1; most bows, staves and class armour 2.
 */
const BASE_RARITY: Record<number, string[]> = {
  1: (
    'cap qui lgl vgl lbt vbt lbl xap xui xlg xvg xlb xvb zlb dr1 dr2 dr3 dr4 dr5 ne1 ne2 ne3 ne4 ne5 ci0 ci1 ' +
    'ci2 ci3 uap uui ulg uvg ulb uvb ulc dr6 dr7 dr8 dr9 dra ne6 ne7 ne8 ne9 nea drb drc drd dre drf neb neg ' +
    'ned nee nef wnd ywn bwn gwn clb 9wn 9yw 9bw 9gw 9cl 7wn 7yw 7bw 7gw 7cl vbl zvb uvc'
  ).split(' '),
  3: (
    'sml tgl tbt xml xtg xtb uml utg utb hax ssd scm 9ha 9ss 9sm 7ha 7ss 7sm ob2 ob3 am1 am2 am3 am4 am5 ob7 ' +
    'ob8 am6 am7 am8 am9 ama obc obd amb amc amd ame amf bld 9bl 7bl hbl zhb uhc ' +
    // HOR-866.
    'spc 9sp 7sp gma 9gm 7gm sbr 9sb 7sb wsc 9wc 7wc hla xla ula spk xpk upk'
  ).split(' '),
  4: (
    'skp hlm msk chn ltp lrg kit xkp xlm xsk xhn xtp xrg xit ukp ulm usk uhn utp urg uit axe 2ax wax lax btx ' +
    'gax gix gsc wsp mac mst fla whm bsd lsd wsd 2hs clm gis gsd jav pil ssp glv 9ax 92a 9wa 9la 9bt 9ga 9gi ' +
    '9qs 9ws 9ma 9mt 9fl 9wh 9bs 9ls 9wd 92h 9cm 9gs 9gd 9ja 9pi 9s9 9gl 7ax 72a 7wa 7la 7bt 7ga 7gi 7qs 7ws ' +
    '7ma 7mt 7fl 7wh 7bs 7ls 7wd 72h 7cm 7gs 7gd 7ja 7pi 7s7 7gl ob4 ob9 obe spr pik 9sr 9p9 7sr 7p7 tsp 9ts 7ts ' +
    'bar hal 9b7 9h9 7o7 7h7 stu spl fld xtu xpl xld utu upl uld ghm crn xhm xrn uhm urn tow gts xow xts uow uts hgl ' +
    'xhg uhg hbt xhb uhb ' +
    // HOR-866.
    'bax 9ba 7ba mpi 9mp 7mp mau 9m9 7m7 flc 9fc 7fc bsw 9b9 7b7 flb 9fb 7fb tri 9tr 7tr brn 9br 7br spt 9st 7st vou 9vo 7vo ' +
    'scy 9s8 7s8 pax 9pa 7pa fhl xhl uhl rng xng ung scl xcl ucl brs xrs urs plt xlt ult gth xth uth ful xul uul aar xar uar'
  ).split(' '),
  5: (
    'ob5 oba obf'
  ).split(' '),
};
const RARITY_OF = new Map(Object.entries(BASE_RARITY).flatMap(([rarity, codes]) => codes.map((code) => [code, Number(rarity)] as const)));
if (warlockInstalled) for (const { code } of GRIMOIRES) RARITY_OF.set(code, 1);
// His grimoires' Upgrade chains in his playtest (HOR-4429): armor.txt's NormCode, UberCode and UltraCode put each of the
// five normal books with the one five and ten places on (Old Book, Burnt Text, Forgotten Volume).
if (warlockInstalled) addBaseChains([0, 1, 2, 3, 4].map((i) => [GRIMOIRES[i].name, GRIMOIRES[i + 5].name, GRIMOIRES[i + 10].name] as const));
const rarityOf = (base: Pick<Base, 'code'>) => RARITY_OF.get(base.code) ?? 2;

/**
 * The rarity of each of D2's whole armo and weap groups, 3 to 87 (every spawnable base of armor.txt and weapons.txt,
 * not only the ones here): a base's share of its group is its rarity over this.
 */
const GROUP_RARITY: Record<'weap' | 'armo', number[]> = {
  armo: [9, 16, 13, 21, 16, 10, 24, 21, 11, 12, 8, 15, 20, 26, 25, 13, 28, 23, 16, 15, 20, 13, 17, 17, 18, 14, 18, 23, 26],
  weap: [26, 22, 28, 32, 30, 33, 34, 35, 29, 22, 38, 41, 43, 41, 39, 40, 33, 24, 20, 22, 27, 24, 17, 24, 20, 25, 25, 30, 49],
};

/**
 * The first minute of a run on `difficulty` a unique of item level `lvl` can drop in, or null if the run's monsters
 * never reach it (only an act boss's drop can, if its level does).
 */
export function uniqueMinute(lvl: number, difficulty: Difficulty = 'normal'): number | null {
  for (let minute = 0; minute <= RUN_MINUTES; minute++) if (itemLevelAt(minute, difficulty) >= lvl) return minute;
  return null;
}

/** The first minute of a run on `difficulty` whose drops reach item level `ilvl`; the run's last past what it reaches. */
export function minuteOfItemLevel(ilvl: number, difficulty: Difficulty = 'normal'): number {
  return uniqueMinute(ilvl, difficulty) ?? RUN_MINUTES;
}

/**
 * What a price level (Item.level) is on each difficulty over the item's D2 item level (priceLevel): as much as a career's
 * hero sold for there while an item's level was her clock, a few percent more (HOR-3051's measure,
 * docs/balance/2026-10-25-price-level.md).
 */
const PRICE_LEVELS: Record<Difficulty, number> = { normal: -10, nightmare: 3, hell: 20 };
/** A Terror tier's price level: this much, and TERROR_PRICE_PER_TIER more a tier, as players' clocks grew a tier. */
const TERROR_PRICE_FROM = 105;
const TERROR_PRICE_PER_TIER = 8;
/**
 * The tier past which a Terror drop's price level stops rising (HOR-5676, the owner's call, 1 Nov): a deep clear's
 * gold was mostly its drops sold, whose number and price both climbed a tier, so it grew with the tier's square (a
 * clear at tier 300 paid 2.5 million). Only the price stops: the drops' number, item level and quality go on climbing.
 */
export const TERROR_PRICE_TOP = 100;

/**
 * The price level (Item.level, which sellPrice and Charsi's ask go by) of an item made at D2 item level `ilvl` on
 * `difficulty`, or in Terror tier `tier` (HOR-3051): where it dropped, never how long its hero has played. It was the
 * run's world minute, which a career and a Terror climb keep growing, so the same drop sold for more the longer a hero
 * had played, and past what any item level is (HOR-2879). Past TERROR_PRICE_TOP a tier's is that tier's. Items already
 * held keep theirs.
 */
export function priceLevel(difficulty: Difficulty, ilvl: number, tier = 0): number {
  if (tier > 0) return TERROR_PRICE_FROM + TERROR_PRICE_PER_TIER * Math.min(tier, TERROR_PRICE_TOP);
  return Math.max(0, ilvl + PRICE_LEVELS[difficulty]);
}

export interface UniqueInfo {
  name: string;
  base: string;
  type: ItemType;
  /** uniqueitems.txt lvl: the item level a drop needs. */
  lvl: number;
  /** Its base's class, for a class item (an orb's Sorceress). */
  cls?: ClassName;
  /** A weapon's kind (its base's): the stash's unique collection keeps each kind together (HOR-846). */
  kind?: WeaponKind;
}

/**
 * Every unique, lowest level first, to filter by item level: a difficulty's are those up to its last level, e.g.
 * `uniqueList().filter((u) => u.lvl > DIFFICULTY_ITEM_LEVELS.normal[1])` are the ones Normal's monsters never drop.
 */
export function uniqueList(): UniqueInfo[] {
  return UNIQUES.map(({ name, base, lvl }) => {
    const { type, cls, kind } = BASE_BY_NAME.get(base)!;
    return { name, base, type, lvl, ...(cls && { cls }), ...(kind && { kind }) };
  }).sort((a, b) => a.lvl - b.lvl);
}

/**
 * One of an affix's D2 rows: the item types it rolls on (magicprefix.txt / magicsuffix.txt itype1-7) and those it
 * never does (etype1-5), through itemtypes.txt's hierarchy (isItemType).
 */
interface AffixRow {
  on: string[];
  not: string[];
}

interface Affix {
  name: string;
  kind: 'prefix' | 'suffix';
  stat: StatId;
  min: number;
  max: number;
  /**
   * For this game's own, the minute of a Normal run it starts rolling at: from that minute's item level on every
   * difficulty (ownAffixLevel). A D2 row's goes by D2's affix level instead (`d2`).
   */
  level: number;
  /** Its name's D2 rows (the expansion's, version 1 and 100): it rolls on a base any of them allows. */
  rows: AffixRow[];
  /** A class's affix (+tree and +class skills, D2's classspecific): rolls only for that class, never on another's base. */
  cls?: ClassName;
  /**
   * For this game's own (no `d2`), the Required Level its D2 rows ask (magicprefix.txt levelreq, HOR-451), one for each
   * of `rows`: a +class skills prefix asks more on an amulet than on the class's weapon, as D2's rows do. None asks 1.
   */
  req?: number[];
  /** A D2 row as it is, its numbers D2's (HOR-227): the weapon affixes. */
  d2?: D2Affix;
}

/** What a D2 affix row has besides its item types and first property (magicprefix.txt / magicsuffix.txt). */
interface D2Affix {
  /** level and maxlevel: the affix levels it rolls at (affixLevel). */
  level: number;
  maxLevel?: number;
  /** levelreq: the character level an item with it asks (requiredLevel, HOR-451). */
  req: number;
  /** frequency: its weight among the tiers that can roll. */
  frequency: number;
  /** group: an item has one affix of a group at most. */
  group: number;
  /** A blank rare: magic items only. */
  magicOnly?: true;
  /** Its second property: an element's (or poison's) max damage beside its min, or group 111's Enhanced Damage. */
  also?: { stat: StatId; min: number; max: number };
  /**
   * Stats that take the same roll as its first (Properties.txt func 3): res-all's cold, lightning and poison
   * resistances beside its fire (HOR-258).
   */
  alike?: StatId[];
  /**
   * The family of this game's own prefix stat a D2 group took the place of (HOR-232's group 111 for Fine to King's +%
   * Damage, HOR-258's group 101 for Strong to Blessed's Damage Reduction, HOR-313's group 114 for Fortuitous): it counts
   * as this game's own in the class's +skills share (pickAffix, HOR-281).
   */
  heir?: string;
  /** A poison row's length in frames (dmg-pois's param), which its min's mod carries. */
  length?: number;
  /**
   * A Grand Charm's skiller (HOR-1367, magicprefix.txt group 125 on lcha): +1 to one of any class's trees, D2's own
   * frequency times SKILLER_WEIGHT.
   */
  skiller?: true;
}

/** D2 rows as written here: "tors,belt,amul | shld,pelt" is two rows, "phlm,weap,helm -miss,rod" one with its etypes. */
function affixRows(spec: string): AffixRow[] {
  return spec.split('|').map((row) => {
    const [on, not = ''] = row.trim().split(/\s+-/);
    return { on: on.split(','), not: not ? not.split(',') : [] };
  });
}

/**
 * Whether the affix can roll on `base` for the class `playing`, D2's way: one of its rows takes the base's item type
 * and none of that row's etypes does; a class's affix only on that class's own base, or on anyone's for that class
 * (D2 rolls every class's; we spare the hero the others' junk, but another class's base is that class's).
 */
function affixFits(affix: Affix, base: Base, playing?: ClassName) {
  if (affix.cls && affix.cls !== (base.cls ?? playing)) return false;
  const itype = affixType(base);
  return affix.rows.some((row) => row.on.some((t) => isItemType(itype, t)) && !row.not.some((t) => isItemType(itype, t)));
}

/**
 * The D2 item type `base`'s affixes and rare words go by: its own, but a quiver's weapon's (HOR-715). D2 1.14's quivers
 * are always white (itemtypes.txt bowq and xboq: Normal 1, no affix row names them); here they roll magic and rare, on
 * the rows D2's tables give a bow or a crossbow, the owner's departure (5 Nov: "Magic/rare, bow affixes").
 */
function affixType(base: Pick<Base, 'itype' | 'quiverOf'>): string {
  return base.quiverOf ?? base.itype;
}

// The Normal minute each tier of +tree skills (+1, +2, +3) and of +class skills (+1, +2) starts rolling at (Affix.level).
const TREE_TIER_LEVELS = [4, 12, 22];
const CLASS_SKILL_LEVELS = [10, 22];
/** magicprefix.txt levelreq of the skill tab prefixes (skilltab, group 125) +1 to +3, Fletcher's to Archer's: on every row. */
const TREE_TIER_REQS = [15, 30, 45];
// D2's weapon affixes (weaponAffixes): a blank rare column, and the weapons most of them roll on, all but a staff, a
// wand and an orb.
const MAGIC_ONLY = { magicOnly: true } as const;
const STRIKING = 'weap -staf,wand,orb';
// D2's Attack Rating rows (magicprefix.txt group 110) from Iron to Platinum: weapons, rings and circlets.
const AR_ROWS = 'weap,ring,circ -staf,wand,orb';
// D2's rows of the four resistances on armour (armo, every armour type) and jewellery, and those that also take D2's
// orbs, circlets and weapons (magicprefix.txt groups 117-120).
const RES_ROWS = 'armo,ring,amul,orb,circ';
const RES_TOP = 'rod,boot,amul,orb,circ';
const RES_WEAPON = 'weap -orb';
// magicsuffix.txt's attribute rows: group 31 (str), 17 (dex) and 23 (enr), each set of rows on its item types.
const STR_ROWS = ['amul,belt,club,hamm,circ', 'ring,scep,mace,tors', 'mele,glov,shld -blun'];
const DEX_ROWS = ['amul,miss,circ', 'ring,glov', 'tors,boot -glov'];
const ENR_ROWS = ['amul,orb,circ,wand,staf', 'ring', 'helm,scep'];
// magicsuffix.txt group 26 (hp): the life rows' three sets of item types.
const LIFE_ROWS = ['tors,belt,amul,phlm,circ', 'shld,pelt', 'club,hamm,mace,ring,helm'];

/**
 * D2 affix names on their D2 rows' item types (magicprefix.txt, magicsuffix.txt), numbers retuned for this game, then
 * D2's weapon affixes (weaponAffixes) and armour and jewellery affixes (armourAffixes, moreArmourAffixes) with D2's
 * own. Of Attraction is this game's pickup radius under D2's name (D2's is a charged skill), on that name's rows.
 * HOR-232, HOR-258 and HOR-313 made this game's Fine to King's (+% Damage), Strong to Blessed (Damage Reduction), its
 * six life tiers, of Pacing to of Speed, of Regeneration to of Revivification, of the Apprentice and of the Magus, of
 * Greed and of Wealth, of Luck, of Fortune and Fortuitous D2's own rows of their groups (111, 101, 26, 35, 19, 9, 21,
 * 22, 114); a save's item rolled with them keeps its mods.
 */
const AFFIXES: Affix[] = [
  ...classSkillAffixes(),
  ...treeAffixes(),
  { name: 'of Attraction', kind: 'suffix', stat: 'pickup', min: 20, max: 30, level: 0, rows: affixRows('ring,amul,circ') },
  ...weaponAffixes(),
  ...armourAffixes(),
  ...moreArmourAffixes(),
  ...charmAffixes(),
  ...skillerAffixes(),
  // HOR-4663: last, so every other base's rolls draw from the same rows in the same order.
  ...jewelAffixes(),
];

/**
 * The affixes a game with D2R's Warlock adds to the pools (HOR-4429): his +skills, his trees' and his three Grand Charm
 * skillers, beside the seven classes'. Empty in a classic game. Only the skillers, which roll for no class, join a roll
 * for another class: his others are his own rolls'.
 */
const WARLOCK_AFFIXES: ReadonlySet<Affix> = new Set(
  warlockInstalled ? AFFIXES.filter((a) => a.cls === 'warlock' || SKILL_PAGES.some((page) => a.stat === treeStat('warlock', page))) : [],
);

/**
 * One D2 affix row (magicprefix.txt / magicsuffix.txt, version 1 or 100): Name, level, levelreq, frequency, mod1min and
 * mod1max, then its itype1-7 and, after a "-", etype1-5. A blank rare column is MAGIC_ONLY, a maxlevel `{ maxLevel }`.
 */
type D2Line = [name: string, level: number, req: number, frequency: number, min: number, max: number, rows: string, extra?: Pick<D2Affix, 'maxLevel' | 'magicOnly'>];
/** An element's added damage, as D2Line but its min damage's mod1min-mod1max then its max damage's mod2min-mod2max. */
type ElementLine = [name: string, level: number, req: number, frequency: number, min: [number, number], max: [number, number], rows: string, extra?: Pick<D2Affix, 'maxLevel' | 'magicOnly'>];

/** A D2 group's rows on one stat. */
function d2Affixes(kind: Affix['kind'], stat: StatId, group: number, lines: D2Line[]): Affix[] {
  return lines.map(([name, level, req, frequency, min, max, rows, extra]) => ({
    ...{ name, kind, stat, min, max, level: 0, rows: affixRows(rows) },
    d2: { level, req, frequency, group, ...extra },
  }));
}

/** Two stats rolled apart, as D2Line but mod1min-mod1max then mod2min-mod2max: group 111's Attack Rating and ED. */
type PairLine = [name: string, level: number, req: number, frequency: number, first: [number, number], second: [number, number], rows: string, extra?: Pick<D2Affix, 'maxLevel' | 'magicOnly'>];

/** A D2 group's rows of two properties, each its own roll (HOR-232). */
function pairAffixes(kind: Affix['kind'], stat: StatId, second: StatId, group: number, lines: PairLine[]): Affix[] {
  return lines.map(([name, level, req, frequency, [min, max], [alsoMin, alsoMax], rows, extra]) => ({
    ...{ name, kind, stat, min, max, level: 0, rows: affixRows(rows) },
    d2: { level, req, frequency, group, also: { stat: second, min: alsoMin, max: alsoMax }, ...extra },
  }));
}

/** The affix with more of its D2 row's columns. */
function withD2(a: Affix, more: Partial<D2Affix>): Affix {
  return { ...a, d2: { ...a.d2!, ...more } };
}

/** A D2 group's rows of an element's added damage: its min damage, and its max beside it. */
function elementAffixes(kind: Affix['kind'], element: 'fire' | 'cold' | 'lightning', group: number, lines: ElementLine[]): Affix[] {
  return lines.map(([name, level, req, frequency, [min, max], [maxMin, maxMax], rows, extra]) => ({
    ...{ name, kind, stat: `${element}MinDamage` as const, min, max, level: 0, rows: affixRows(rows) },
    d2: { level, req, frequency, group, also: { stat: `${element}MaxDamage` as const, min: maxMin, max: maxMax }, ...extra },
  }));
}

/**
 * A poison row (dmg-pois), as D2Line but its mod1param, the length in frames, then its poison a frame in 256ths
 * (mod1min, which is its mod1max on every row).
 */
type PoisonLine = [name: string, level: number, req: number, frequency: number, length: number, perFrame: number, rows: string, extra?: Pick<D2Affix, 'maxLevel' | 'magicOnly'>];

/**
 * A D2 group's poison rows, as dmg-pois sets them: poisonmindam from mod1min with the length on its mod, poisonmaxdam
 * from mod1max beside it (HOR-235).
 */
function poisonAffixes(kind: Affix['kind'], group: number, lines: PoisonLine[]): Affix[] {
  return lines.map(([name, level, req, frequency, length, perFrame, rows, extra]) => ({
    ...{ name, kind, stat: 'poisonMinDamage' as const, min: perFrame, max: perFrame, level: 0, rows: affixRows(rows) },
    d2: { level, req, frequency, group, length, also: { stat: 'poisonMaxDamage' as const, min: perFrame, max: perFrame }, ...extra },
  }));
}

/**
 * D2 1.14's affixes of its weapon properties, every expansion row (version 1 or 100, spawnable) a base here can roll,
 * as the tables have them: their levels, frequencies and groups, their item types, and D2's numbers, which do here what
 * a unique's do (gearTotals). HOR-227 brought the weapon rows (some also roll on circlets, rings and amulets, as D2's
 * do). HOR-230 adds the same groups' rows for rings, amulets, circlets, gloves, belts, boots and shields, each with its
 * own numbers and levels, and the poison (dmg-pois) and Attack Rating (att) rows. D2's jewel and charm rows (jewl,
 * scha, mcha, lcha) are left out: the game has neither. The elements' rows that set a fixed min and max (dmg-fire,
 * dmg-cold, dmg-ltng) roll them as such; a cold row's length (cold-len) does nothing here and is left out. D2 has no
 * magic affix for Crushing Blow, Deadly Strike or Open Wounds: only uniques, sets, runewords and crafted items have them.
 */
function weaponAffixes(): Affix[] {
  return [
    // magicprefix.txt group 105 (dmg%): Enhanced Damage.
    ...d2Affixes('prefix', 'enhancedDamage', 105, [
      ['Jagged', 1, 1, 9, 10, 20, 'weap,circ -staf,wand,orb'],
      ['Deadly', 5, 3, 9, 21, 30, 'weap,circ -staf,wand,orb'],
      ['Vicious', 8, 6, 8, 31, 40, STRIKING],
      ['Brutal', 14, 10, 8, 41, 50, STRIKING],
      ['Massive', 20, 15, 7, 51, 65, STRIKING],
      ['Savage', 26, 19, 7, 66, 80, STRIKING],
      ['Merciless', 32, 24, 6, 81, 100, STRIKING],
      ['Ferocious', 41, 33, 6, 101, 200, STRIKING],
      ['Cruel', 51, 43, 5, 201, 300, STRIKING, MAGIC_ONLY],
      ['Cruel', 56, 48, 1, 201, 300, STRIKING],
    ]),
    // Its per-level row (HOR-1023): Gritty's dmg/lvl, Maximum Damage in eighths a level (its mod1param).
    ...d2Affixes('prefix', 'maxDamagePerLevel', 105, [['Gritty', 50, 37, 7, 6, 6, STRIKING]]),
    // magicprefix.txt groups 137, 138 and 139 (cold-min, cold-max; fire-min, fire-max; ltng-min, ltng-max).
    ...elementAffixes('prefix', 'cold', 137, [
      ['Snowflake', 25, 18, 3, [6, 9], [19, 30], 'weap,circ'],
      ['Shivering', 35, 26, 2, [10, 15], [31, 45], 'weap'],
      ['Boreal', 50, 40, 1, [16, 23], [46, 90], 'weap'],
      ['Hibernal', 70, 60, 1, [24, 45], [91, 140], 'weap'],
    ]),
    ...elementAffixes('prefix', 'fire', 138, [
      ['Ember', 25, 18, 3, [16, 25], [31, 60], 'weap,circ'],
      ['Smoldering', 35, 26, 2, [26, 50], [61, 90], 'weap'],
      ['Smoking', 47, 37, 1, [51, 80], [91, 130], 'weap'],
      ['Flaming', 61, 51, 1, [81, 120], [131, 180], 'weap'],
      ['Scorching', 77, 67, 1, [121, 170], [181, 240], 'weap'],
    ]),
    ...elementAffixes('prefix', 'lightning', 139, [
      ['Static', 25, 18, 3, [1, 1], [49, 120], 'weap,circ'],
      ['Glowing', 34, 25, 2, [1, 1], [121, 180], 'weap'],
      ['Buzzing', 46, 36, 1, [1, 1], [181, 260], 'weap'],
      ['Arcing', 60, 50, 1, [1, 1], [261, 360], 'weap'],
      ['Shocking', 76, 66, 1, [1, 1], [361, 480], 'weap'],
    ]),
    // magicprefix.txt group 140 (dmg-pois; mod1param the length, mod1min = mod1max a frame's poison): HOR-230. Corosive
    // is D2's own spelling.
    ...poisonAffixes('prefix', 140, [
      ['Septic', 1, 1, 3, 50, 31, 'weap,circ'],
      ['Envenomed', 10, 7, 2, 75, 41, 'weap'],
      ['Corosive', 20, 15, 1, 100, 205, 'weap'],
      ['Toxic', 35, 26, 1, 125, 308, 'weap'],
      ['Pestilent', 50, 37, 1, 150, 470, 'weap', MAGIC_ONLY],
    ]),
    // magicprefix.txt group 110 (att): +N to Attack Rating, HOR-230.
    ...d2Affixes('prefix', 'attackRatingPoints', 110, [
      ['Bronze', 1, 1, 8, 10, 20, 'weap,ring,glov,amul,circ -staf,wand,orb'],
      ['Iron', 4, 3, 8, 21, 40, AR_ROWS],
      ['Steel', 8, 6, 7, 41, 60, AR_ROWS],
      ['Silver', 12, 9, 7, 61, 80, AR_ROWS],
      ['Gold', 17, 12, 6, 81, 100, AR_ROWS],
      ['Platinum', 22, 16, 6, 101, 120, AR_ROWS],
      ['Meteoric', 27, 20, 5, 121, 150, STRIKING],
      ['Strange', 32, 24, 5, 151, 300, STRIKING],
      ['Weird', 37, 27, 4, 301, 450, STRIKING, MAGIC_ONLY],
    ]),
    // magicprefix.txt group 111 (att, then dmg%): Attack Rating with Enhanced Damage, HOR-232. Fine, Warrior's, Master's
    // and King's were this game's +% Damage to every skill; now they are D2's, and the group counts as that stat in the
    // class's +skills share (heir).
    ...pairAffixes('prefix', 'attackRatingPoints', 'enhancedDamage', 111, [
      ['Sharp', 5, 3, 9, [10, 20], [10, 20], STRIKING],
      ['Fine', 12, 9, 9, [21, 40], [21, 30], STRIKING],
      ["Warrior's", 19, 13, 8, [41, 60], [31, 40], STRIKING],
      ["Soldier's", 27, 19, 8, [61, 80], [41, 50], STRIKING],
      ["Knight's", 38, 30, 7, [81, 100], [51, 65], STRIKING],
      ["Lord's", 47, 39, 6, [101, 120], [66, 80], STRIKING],
      ["King's", 56, 48, 5, [121, 150], [81, 100], STRIKING],
      ["Master's", 56, 48, 5, [151, 250], [101, 150], STRIKING],
      ["Grandmaster's", 69, 61, 4, [251, 300], [151, 200], STRIKING, MAGIC_ONLY],
    ]).map((a) => withD2(a, { heir: 'damage' })),
    // Its per-level rows (HOR-1023), their mod1param and mod2param: Trump's Maximum Damage in eighths a level and Attack
    // Rating in halves, Hawkeye's Attack Rating. Visionary's Bonus to Attack Rating (halves) takes helms and missile
    // weapons too; it has no heir, as the group's rows don't roll on a helm, so a circlet's or a Barbarian's helm's
    // +skills share stays as HOR-281 has it.
    ...pairAffixes('prefix', 'maxDamagePerLevel', 'attackRatingPerLevel', 111, [['Trump', 50, 37, 7, [4, 4], [33, 33], STRIKING]]).map((a) => withD2(a, { heir: 'damage' })),
    ...d2Affixes('prefix', 'attackRatingPerLevel', 111, [['Hawkeye', 35, 26, 7, 12, 12, STRIKING, MAGIC_ONLY]]).map((a) => withD2(a, { heir: 'damage' })),
    ...d2Affixes('prefix', 'attackRatingPercentPerLevel', 111, [['Visionary', 25, 18, 1, 2, 2, 'helm,miss']]),
    // magicsuffix.txt group 7 (swing1, swing2, swing3): Increased Attack Speed. Then the gloves' rows (HOR-230).
    ...d2Affixes('suffix', 'attackSpeed', 7, [
      ['of Readiness', 5, 3, 6, 10, 10, 'weap -wand,orb'],
      ['of Alacrity', 25, 17, 6, 20, 20, 'weap -wand,orb'],
      ['of Swiftness', 34, 26, 6, 30, 30, 'mele -wand,staf,orb'],
      ['of Quickness', 46, 38, 5, 40, 40, 'mele -wand,staf,orb'],
      ['of Readiness', 20, 15, 2, 10, 10, 'glov'],
      ['of Alacrity', 43, 35, 4, 20, 20, 'glov'],
    ]),
    // magicsuffix.txt groups 10, 12 and 13 (cold-min, cold-max, or dmg-cold; fire-min, fire-max, or dmg-fire; ltng-min,
    // ltng-max, or dmg-ltng). Each ends with its row for jewellery, gloves, belts or boots (HOR-230).
    ...elementAffixes('suffix', 'cold', 10, [
      ['of Frost', 1, 1, 4, [1, 1], [1, 1], STRIKING, { maxLevel: 3 }],
      ['of Frost', 4, 3, 5, [1, 1], [1, 2], 'weap -wand,orb'],
      ['of the Icicle', 13, 9, 4, [1, 1], [3, 4], 'weap -wand,orb'],
      ['of the Glacier', 27, 20, 3, [2, 4], [4, 15], 'weap -wand,orb'],
      ['of Winter', 45, 37, 2, [5, 9], [16, 50], 'mele -wand,orb'],
      ['of Frost', 55, 41, 2, [1, 1], [3, 6], 'belt,amul'],
    ]),
    ...elementAffixes('suffix', 'fire', 12, [
      ['of Flame', 1, 1, 4, [1, 1], [2, 2], STRIKING, { maxLevel: 3 }],
      ['of Flame', 4, 3, 5, [1, 1], [2, 5], 'weap -wand,orb'],
      ['of Fire', 15, 11, 4, [1, 4], [6, 11], 'weap -wand,orb'],
      ['of Burning', 25, 18, 3, [5, 9], [10, 20], 'weap -wand,orb'],
      ['of Incineration', 43, 35, 2, [10, 20], [21, 75], 'mele -wand,orb'],
      ['of Flame', 40, 30, 2, [1, 1], [2, 6], 'glov,ring,amul'],
    ]),
    ...elementAffixes('suffix', 'lightning', 13, [
      ['of Shock', 1, 1, 4, [1, 1], [3, 3], STRIKING, { maxLevel: 3 }],
      ['of Shock', 4, 3, 5, [1, 1], [6, 8], 'weap -wand,orb'],
      ['of Lightning', 15, 11, 4, [1, 1], [9, 16], 'weap -wand,orb'],
      ['of Thunder', 25, 18, 3, [1, 1], [17, 40], 'weap -wand,orb'],
      ['of Storms', 34, 26, 2, [1, 6], [41, 120], 'mele -wand,orb'],
      ['of Shock', 50, 37, 2, [1, 1], [11, 23], 'boot,ring,amul'],
    ]),
    // magicsuffix.txt group 16 (dmg-pois; mod1param the length, mod1min = mod1max a frame's poison): HOR-230.
    ...poisonAffixes('suffix', 16, [
      ['of Blight', 1, 1, 4, 50, 8, 'weap -scep,staf,orb', { maxLevel: 4 }],
      ['of Blight', 5, 3, 5, 75, 24, 'weap,circ -rod,orb'],
      ['of Venom', 15, 11, 4, 100, 54, 'weap,circ -rod,orb'],
      ['of Pestilence', 25, 18, 3, 125, 103, 'weap,circ -rod,orb'],
      ['of Anthrax', 33, 25, 2, 150, 171, 'weap -rod,orb'],
      ['of Blight', 45, 33, 2, 75, 171, 'ring,amul'],
    ]),
    // magicsuffix.txt group 14 (dmg-max) and 15 (dmg-min). After the weapons', the rows for shields, rings, amulets
    // and circlets (HOR-230).
    ...d2Affixes('suffix', 'maxDamage', 14, [
      ['of Craftsmanship', 1, 1, 8, 1, 1, 'weap,ring,amul -wand,staf,orb'],
      ['of Quality', 4, 3, 8, 2, 2, STRIKING],
      ['of Maiming', 7, 5, 7, 3, 4, STRIKING],
      ['of Slaying', 11, 8, 7, 5, 7, STRIKING],
      ['of Gore', 14, 10, 6, 8, 10, STRIKING],
      ['of Carnage', 19, 14, 6, 11, 14, STRIKING],
      ['of Slaughter', 25, 18, 5, 15, 20, STRIKING],
      ['of Butchery', 35, 27, 5, 21, 40, STRIKING, MAGIC_ONLY],
      ['of Evisceration', 45, 37, 4, 41, 63, STRIKING, MAGIC_ONLY],
      ['of Maiming', 42, 34, 4, 3, 4, 'shld,ring,amul'],
      ['of Craftsmanship', 1, 1, 4, 1, 2, 'circ', { maxLevel: 7 }],
      ['of Craftsmanship', 8, 6, 4, 2, 3, 'circ', { maxLevel: 14 }],
      ['of Craftsmanship', 15, 11, 4, 4, 5, 'circ'],
      ['of Quality', 23, 17, 4, 6, 7, 'circ', { maxLevel: 29 }],
      ['of Quality', 30, 22, 4, 7, 8, 'circ'],
      ['of Maiming', 37, 29, 4, 9, 10, 'circ', { maxLevel: 44, magicOnly: true }],
      ['of Maiming', 45, 37, 4, 11, 12, 'circ', MAGIC_ONLY],
    ]),
    ...d2Affixes('suffix', 'minDamage', 15, [
      ['of Worth', 1, 1, 8, 1, 2, STRIKING],
      ['of Measure', 12, 9, 7, 3, 4, STRIKING],
      ['of Excellence', 24, 18, 6, 5, 8, STRIKING],
      ['of Performance', 48, 40, 5, 9, 14, STRIKING],
      ['of Transcendence', 76, 68, 4, 15, 20, STRIKING],
      ['of Worth', 15, 11, 4, 2, 3, 'ring,amul,circ'],
      ['of Measure', 37, 29, 4, 4, 5, 'ring,amul,circ'],
      ['of Excellence', 59, 51, 4, 6, 9, 'ring,amul,circ'],
      ['of Performance', 81, 73, 4, 10, 13, 'ring,amul,circ', MAGIC_ONLY],
    ]),
    // magicsuffix.txt group 27 (lifesteal) and 28 (manasteal): Life and Mana Stolen Per Hit. After the weapons', the
    // rows for rings, amulets, circlets and gloves (HOR-230).
    ...d2Affixes('suffix', 'lifeLeech', 27, [
      ['of the Leech', 6, 4, 7, 4, 5, 'weap -orb'],
      ['of the Locust', 20, 15, 7, 6, 7, 'mele -orb'],
      ['of the Lamprey', 55, 43, 7, 8, 9, 'mele -orb'],
      ['of the Leech', 14, 10, 4, 3, 4, 'ring,circ'],
      ['of the Locust', 47, 35, 4, 5, 6, 'ring,circ'],
      ['of the Lamprey', 77, 65, 4, 7, 8, 'ring,circ'],
      ['of the Leech', 34, 26, 4, 3, 3, 'glov'],
      ['of the Leech', 24, 20, 2, 2, 3, 'amul'],
      ['of the Locust', 57, 45, 2, 4, 5, 'amul'],
      ['of the Lamprey', 85, 73, 2, 6, 6, 'amul'],
    ]),
    ...d2Affixes('suffix', 'manaLeech', 28, [
      ['of the Bat', 7, 4, 7, 4, 5, 'weap -orb'],
      ['of the Wraith', 21, 16, 7, 6, 7, 'mele'],
      ['of the Vampire', 56, 48, 7, 8, 9, 'mele'],
      ['of the Bat', 15, 11, 4, 3, 4, 'amul,circ'],
      ['of the Wraith', 58, 40, 4, 5, 6, 'amul,circ'],
      ['of the Vampire', 78, 66, 4, 7, 8, 'amul,circ'],
      ['of the Bat', 35, 27, 4, 3, 3, 'glov'],
      ['of the Bat', 25, 21, 2, 2, 3, 'ring'],
      ['of the Wraith', 58, 46, 2, 4, 5, 'ring'],
      ['of the Vampire', 86, 74, 2, 6, 6, 'ring'],
    ]),
  ];
}

/**
 * D2 1.14's armour and jewellery affixes (HOR-258), every expansion row (version 1 or 100, spawnable) of these groups an
 * item type here can roll, as weaponAffixes: the tables' Name, level, maxlevel, frequency, group, rare column,
 * itype1-7 and etype1-5, and mod1min-mod1max. Where a row also takes weapons or orbs (Azure, of Strength, of Energy,
 * Lizard's), those roll it too, as in D2. magicprefix.txt groups 101 (ac%), 115 (mana), 116 (res-all) and 117-120
 * (res-cold, res-fire, res-ltng, res-pois); magicsuffix.txt groups 17 (dex), 23 (enr), 26 (hp), 31 (str) and 35
 * (move1-3). D2 1.14 has no magic affix of Vitality (no vit row in either table). What they do here is what a unique's
 * do (gearTotals): resistances and attributes as they are, Enhanced Defense as Damage Reduction, mana as Faster Cast
 * Rate. The rows left out, and why, are in docs/items/2026-10-15-armour-affixes.md.
 */
function armourAffixes(): Affix[] {
  return [
    // magicprefix.txt group 101 (ac%): Enhanced Defense, in the place of this game's Strong, Glorious and Blessed (heir).
    ...d2Affixes('prefix', 'enhancedDefense', 101, [
      ['Sturdy', 1, 1, 9, 10, 20, 'armo'],
      ['Sturdy', 4, 3, 9, 21, 30, 'armo'],
      ['Strong', 9, 6, 8, 31, 40, 'armo'],
      ['Glorious', 19, 14, 8, 41, 50, 'armo'],
      ['Blessed', 25, 18, 7, 51, 65, 'armo'],
      ['Saintly', 31, 23, 7, 66, 80, 'armo'],
      ['Holy', 36, 27, 6, 81, 100, 'armo'],
      ['Godly', 45, 38, 3, 101, 200, 'armo', MAGIC_ONLY],
      ['Godly', 50, 43, 1, 101, 200, 'armo'],
    ]).map((a) => withD2(a, { heir: 'damageReduction' })),
    // Its per-level rows (HOR-1023): Paleocene's ac/lvl, Defense in eighths a level, on body armour and on the rest.
    ...d2Affixes('prefix', 'defensePerLevel', 101, [
      ['Paleocene', 30, 22, 4, 24, 24, 'tors'],
      ['Paleocene', 30, 22, 3, 4, 4, 'glov,boot,belt,shld'],
    ]).map((a) => withD2(a, { heir: 'damageReduction' })),
    // magicprefix.txt group 115 (mana): +N to Mana.
    ...d2Affixes('prefix', 'mana', 115, [
      ["Lizard's", 1, 1, 4, 1, 2, 'armo,ring,amul,rod,orb -boot,glov', { maxLevel: 2 }],
      ["Lizard's", 3, 2, 4, 3, 5, 'armo,ring,amul,rod,orb -boot,glov'],
      ["Snake's", 6, 4, 4, 5, 10, 'shld,rod,belt,ring,amul,circ'],
      ["Serpent's", 14, 10, 3, 11, 20, 'shld,rod,belt,ring,amul,circ'],
      ["Serpent's", 37, 27, 2, 11, 20, 'tors,boot,glov,weap,orb -rod'],
      ["Drake's", 20, 15, 2, 21, 30, 'rod,ring,amul,orb,circ'],
      ["Dragon's", 24, 18, 2, 31, 40, 'rod,ring,amul,orb,circ'],
      ["Dragon's", 52, 39, 2, 31, 40, 'tors,boot,glov'],
      ["Wyrm's", 30, 22, 2, 41, 60, 'rod,ring,amul,orb,circ'],
      ["Great Wyrm's", 37, 29, 2, 61, 90, 'rod,ring,amul,orb,circ'],
      ["Bahamut's", 45, 37, 2, 91, 120, 'rod,ring,amul,orb,circ', MAGIC_ONLY],
    ]),
    // magicprefix.txt group 116 (res-all: fireresist, then lightresist, coldresist and poisonresist on the same roll):
    // All Resistances. Shields' rows, then amulets' and circlets', then rings'.
    ...d2Affixes('prefix', 'fireResist', 116, [
      ['Shimmering', 6, 4, 5, 3, 7, 'shld'],
      ['Rainbow', 18, 13, 5, 8, 11, 'shld'],
      ['Scintillating', 28, 21, 5, 12, 15, 'shld'],
      ['Prismatic', 39, 31, 4, 16, 20, 'shld'],
      ['Chromatic', 50, 42, 4, 21, 30, 'shld', MAGIC_ONLY],
      ['Shimmering', 8, 6, 5, 3, 7, 'amul,circ'],
      ['Rainbow', 21, 15, 5, 8, 11, 'amul,circ'],
      ['Scintillating', 34, 25, 5, 12, 15, 'amul,circ'],
      ['Prismatic', 42, 31, 4, 16, 20, 'amul,circ'],
      ['Chromatic', 55, 41, 3, 21, 30, 'amul,circ', MAGIC_ONLY],
      ['Shimmering', 45, 37, 3, 3, 7, 'ring'],
      ['Rainbow', 56, 48, 2, 8, 11, 'ring'],
      ['Scintillating', 67, 59, 2, 12, 15, 'ring', MAGIC_ONLY],
    ]).map((a) => withD2(a, { alike: ['lightningResist', 'coldResist', 'poisonResist'] })),
    // magicprefix.txt groups 117 (res-cold), 118 (res-fire), 119 (res-ltng) and 120 (res-pois): each element's rows from
    // level 1 (maxlevel 4) to 25, then the weapons' own.
    ...d2Affixes('prefix', 'coldResist', 117, [
      ['Azure', 1, 1, 3, 5, 5, RES_ROWS, { maxLevel: 4 }],
      ['Azure', 5, 3, 2, 5, 10, `${RES_ROWS},weap`],
      ['Lapis', 12, 9, 4, 11, 20, RES_ROWS],
      ['Cobalt', 18, 13, 3, 21, 30, RES_ROWS],
      ['Sapphire', 25, 18, 3, 31, 40, RES_TOP],
      ['Lapis', 35, 26, 2, 11, 20, RES_WEAPON],
      ['Cobalt', 55, 41, 2, 21, 30, RES_WEAPON],
    ]),
    ...d2Affixes('prefix', 'fireResist', 118, [
      ['Crimson', 1, 1, 3, 5, 5, RES_ROWS, { maxLevel: 4 }],
      ['Crimson', 5, 3, 4, 5, 10, `${RES_ROWS},weap`],
      ['Russet', 12, 9, 4, 11, 20, RES_ROWS],
      ['Garnet', 18, 13, 3, 21, 30, RES_ROWS],
      ['Ruby', 25, 18, 3, 31, 40, RES_TOP],
      ['Russet', 35, 26, 1, 11, 20, RES_WEAPON],
      ['Garnet', 55, 41, 1, 21, 30, RES_WEAPON],
    ]),
    ...d2Affixes('prefix', 'lightningResist', 119, [
      ['Tangerine', 1, 1, 3, 5, 5, RES_ROWS, { maxLevel: 4 }],
      ['Tangerine', 5, 3, 4, 5, 10, `${RES_ROWS},weap`],
      ['Ocher', 12, 9, 4, 11, 20, RES_ROWS],
      ['Coral', 18, 13, 3, 21, 30, RES_ROWS],
      ['Amber', 25, 18, 3, 31, 40, RES_TOP],
      ['Ocher', 35, 26, 1, 11, 20, RES_WEAPON],
      ['Coral', 55, 41, 1, 21, 30, RES_WEAPON],
    ]),
    ...d2Affixes('prefix', 'poisonResist', 120, [
      ['Beryl', 1, 1, 3, 5, 5, RES_ROWS, { maxLevel: 4 }],
      ['Beryl', 5, 3, 4, 5, 10, `${RES_ROWS},weap`],
      ['Viridian', 12, 9, 4, 11, 20, RES_ROWS],
      ['Jade', 18, 13, 3, 21, 30, RES_ROWS],
      ['Emerald', 25, 18, 3, 31, 40, RES_TOP],
      ['Viridian', 35, 26, 1, 11, 20, RES_WEAPON],
      ['Jade', 55, 41, 1, 21, 30, RES_WEAPON],
    ]),
    // magicsuffix.txt group 31 (str): +N to Strength. Each set of item types its rows, then the one-point rows of the
    // first levels (maxlevel).
    ...d2Affixes('suffix', 'strength', 31, [
      ...tiers(STR_ROWS[0], [['of Strength', 1, 1, 4, 1, 2], ['of Might', 10, 8, 3, 3, 5], ['of the Ox', 26, 19, 3, 6, 9], ['of the Giant', 42, 34, 3, 10, 15], ['of the Titan', 58, 50, 3, 16, 20], ['of Atlus', 71, 63, 3, 21, 30]]),
      ...tiers(STR_ROWS[1], [['of Strength', 5, 3, 4, 1, 2], ['of Might', 21, 15, 3, 3, 5], ['of the Ox', 38, 30, 3, 6, 9], ['of the Giant', 55, 47, 3, 10, 15], ['of the Titan', 74, 66, 3, 16, 20]]),
      ...tiers(STR_ROWS[2], [['of Strength', 12, 8, 3, 1, 2], ['of Might', 33, 25, 3, 3, 5], ['of the Ox', 45, 37, 3, 6, 9]]),
      ['of the Giant', 59, 51, 3, 10, 15, 'mele,glov -blun'],
      ['of Strength', 1, 1, 4, 1, 1, 'glov', { maxLevel: 11 }],
      ['of Strength', 1, 1, 4, 1, 1, 'ring', { maxLevel: 4 }],
    ]),
    // magicsuffix.txt group 17 (dex): +N to Dexterity.
    ...d2Affixes('suffix', 'dexterity', 17, [
      ...tiers(DEX_ROWS[0], [['of Dexterity', 1, 1, 4, 1, 2], ['of Skill', 11, 8, 3, 3, 5], ['of Accuracy', 27, 20, 3, 6, 9], ['of Precision', 43, 35, 3, 10, 15], ['of Perfection', 59, 51, 3, 16, 20]]),
      ['of Nirvana', 72, 64, 3, 21, 30, DEX_ROWS[0], MAGIC_ONLY],
      ...tiers(DEX_ROWS[1], [['of Dexterity', 6, 4, 4, 1, 2], ['of Skill', 22, 16, 3, 3, 5], ['of Accuracy', 39, 31, 3, 6, 9], ['of Precision', 56, 48, 3, 10, 15]]),
      ['of Perfection', 75, 67, 3, 16, 20, DEX_ROWS[1], MAGIC_ONLY],
      ...tiers(DEX_ROWS[2], [['of Dexterity', 13, 9, 3, 2, 3], ['of Skill', 34, 26, 3, 4, 5], ['of Accuracy', 46, 38, 3, 6, 9]]),
      ['of Precision', 60, 52, 3, 10, 15, DEX_ROWS[2], MAGIC_ONLY],
      ['of Dexterity', 1, 1, 4, 1, 1, 'boot,glov', { maxLevel: 12 }],
      ['of Dexterity', 1, 1, 4, 1, 1, 'ring', { maxLevel: 5 }],
    ]),
    // magicsuffix.txt group 23 (enr): +N to Energy.
    ...d2Affixes('suffix', 'energy', 23, [
      ...tiers(ENR_ROWS[0], [['of Energy', 1, 1, 4, 1, 3], ['of the Mind', 7, 3, 4, 4, 6], ['of Brilliance', 13, 9, 3, 7, 10], ['of Sorcery', 21, 16, 3, 11, 15], ['of Wizardry', 31, 23, 3, 16, 20]]),
      ['of Enlightenment', 41, 33, 3, 21, 30, ENR_ROWS[0], MAGIC_ONLY],
      ...tiers(ENR_ROWS[1], [['of Energy', 7, 5, 4, 1, 3], ['of the Mind', 13, 9, 3, 4, 6], ['of Brilliance', 21, 16, 3, 7, 10], ['of Sorcery', 31, 23, 3, 11, 15]]),
      ['of Wizardry', 41, 33, 3, 16, 20, ENR_ROWS[1], MAGIC_ONLY],
      ...tiers(ENR_ROWS[2], [['of Energy', 4, 3, 3, 1, 3], ['of the Mind', 10, 7, 3, 4, 6], ['of Brilliance', 16, 12, 3, 7, 10]]),
      ['of Sorcery', 26, 21, 3, 11, 15, ENR_ROWS[2], MAGIC_ONLY],
      ['of Energy', 1, 1, 4, 1, 1, 'amul,orb,circ,wand,staf,helm,ring', { maxLevel: 4 }],
    ]),
    // magicsuffix.txt group 26 (hp): +N to Life, D2's eight tiers in the place of this game's six. "of the Colosuss" is
    // D2's own spelling.
    ...d2Affixes('suffix', 'life', 26, [
      ...tiers(LIFE_ROWS[0], [['of the Jackal', 1, 1, 3, 1, 5], ['of the Fox', 7, 5, 3, 6, 10], ['of the Wolf', 15, 11, 3, 11, 20], ['of the Tiger', 20, 15, 3, 21, 30], ['of the Mammoth', 25, 18, 3, 31, 40], ['of the Colosuss', 30, 22, 3, 41, 60]]),
      ['of the Squid', 40, 30, 3, 61, 80, LIFE_ROWS[0], MAGIC_ONLY],
      ['of the Whale', 50, 37, 3, 81, 100, LIFE_ROWS[0], MAGIC_ONLY],
      ...tiers(LIFE_ROWS[1], [['of the Jackal', 4, 3, 3, 1, 5], ['of the Fox', 11, 8, 3, 6, 10], ['of the Wolf', 27, 20, 3, 11, 20], ['of the Tiger', 43, 35, 3, 21, 30], ['of the Mammoth', 59, 51, 3, 31, 40]]),
      ['of the Colosuss', 75, 67, 3, 41, 60, LIFE_ROWS[1], MAGIC_ONLY],
      ...tiers(LIFE_ROWS[2], [['of the Jackal', 8, 6, 3, 1, 5], ['of the Fox', 17, 13, 3, 6, 10], ['of the Wolf', 34, 26, 3, 11, 20], ['of the Tiger', 51, 43, 3, 21, 30], ['of the Mammoth', 68, 60, 3, 31, 40]]),
    ]),
    // magicsuffix.txt group 35 (move1, move2, move3): Faster Run/Walk. Of Traveling's stamdrain does nothing here.
    ...d2Affixes('suffix', 'frw', 35, [
      ['of Pacing', 12, 8, 3, 10, 10, 'boot,circ'],
      ['of Haste', 22, 16, 4, 20, 20, 'boot,circ'],
      ['of Speed', 37, 29, 4, 30, 30, 'boot,circ'],
      ['of Acceleration', 51, 43, 4, 40, 40, 'boot', MAGIC_ONLY],
      ['of Traveling', 65, 57, 4, 30, 30, 'boot', MAGIC_ONLY],
    ]),
  ];
}

/**
 * HOR-313: the rest of D2 1.14's armour and jewellery groups that have a stat here, every expansion row (version 1 or
 * 100, spawnable) but jewels' and charms', as the tables have them, and this game's own Replenish Life, Faster Cast
 * Rate, gold and Magic Find affixes as D2's rows of their groups. magicprefix.txt groups 112 (light), 114 (mag%) and
 * Mnemonic of 115 (mana/lvl); magicsuffix.txt groups 1 (red-dmg), 2 (red-mag), 6 (thorns), 8 (block, block2), 9
 * (cast1, cast3), 19 (regen), 21 (gold%), 22 (mag%), 25 (light with att or att%), 29 (res-pois-len) and 41 (hp/lvl,
 * mana/lvl). Each does what a unique's does (itemStats.ts): Damage Reduced a third of a percent of Damage Reduction a
 * point, Replenish Life a third of a life a second, the rest as they are. D2's per-level prefixes (Gritty, Trump,
 * Hawkeye, Visionary, Paleocene) are in their groups since HOR-1023, with weaponAffixes's and armourAffixes's rows.
 */
function moreArmourAffixes(): Affix[] {
  return [
    // magicprefix.txt group 112 (light): +N to Light Radius.
    ...d2Affixes('prefix', 'lightRadius', 112, [
      ['Glimmering', 1, 1, 1, 1, 1, 'armo,wand,staf,ring,amul,orb'],
      ['Glowing', 6, 4, 1, 2, 2, 'armo,wand,staf,ring,amul,orb'],
    ]),
    // magicprefix.txt group 114 (mag%): Magic Find, in the place of this game's Fortuitous (heir).
    ...d2Affixes('prefix', 'magicFind', 114, [
      ['Felicitous', 5, 3, 4, 5, 10, 'ring,amul,circ'],
      ['Fortuitous', 12, 8, 4, 11, 15, 'ring,amul,circ', MAGIC_ONLY],
    ]).map((a) => withD2(a, { heir: 'magicFind' })),
    // magicprefix.txt group 115's Mnemonic (mana/lvl, param 6): mana a level in eighths.
    ...d2Affixes('prefix', 'manaPerLevel', 115, [['Mnemonic', 25, 18, 1, 6, 6, 'helm']]),
    // magicsuffix.txt group 1 (red-dmg): Damage Reduced by N. Jewellery's and circlets' rows, then body armour's,
    // shields' and circlets'.
    ...d2Affixes('suffix', 'damageReduced', 1, [
      ['of Health', 7, 5, 4, 1, 1, 'tors,shld,ring,amul,circ'],
      ['of Protection', 18, 13, 4, 2, 2, 'ring,amul,circ'],
      ['of Absorption', 26, 19, 4, 3, 3, 'amul,circ'],
      ['of Life', 35, 26, 4, 4, 4, 'amul,circ'],
      ['of Life Everlasting', 45, 37, 4, 10, 25, 'amul,circ', MAGIC_ONLY],
      ['of Protection', 24, 18, 4, 2, 2, 'tors,shld,circ'],
      ['of Absorption', 32, 24, 4, 3, 3, 'tors,shld,circ'],
      ['of Life', 41, 33, 4, 4, 7, 'tors,shld,circ'],
      ['of Anima', 51, 43, 4, 8, 15, 'tors,shld,circ', MAGIC_ONLY],
    ]),
    // magicsuffix.txt group 2 (red-mag): Magic Damage Reduced by N.
    ...d2Affixes('suffix', 'magicReduced', 2, [
      ['of Warding', 7, 5, 4, 1, 1, 'tors,shld,ring,amul,orb,circ'],
      ['of the Sentinel', 18, 12, 4, 2, 2, 'ring,amul,orb,circ'],
      ['of Guarding', 26, 19, 4, 3, 3, 'amul,orb,circ'],
      ['of Negation', 42, 35, 4, 4, 6, 'amul,orb,circ', MAGIC_ONLY],
      ['of the Sentinel', 24, 18, 4, 2, 2, 'tors,shld,circ'],
      ['of Guarding', 32, 24, 4, 3, 3, 'tors,shld,circ'],
      ['of Negation', 41, 33, 4, 4, 6, 'tors,shld,circ', MAGIC_ONLY],
    ]),
    // magicsuffix.txt group 6 (thorns): Attacker Takes Damage of N.
    ...d2Affixes('suffix', 'thorns', 6, [
      ['of Thorns', 1, 1, 4, 1, 1, 'tors,belt,shld', { maxLevel: 13 }],
      ['of Thorns', 14, 10, 4, 1, 3, 'tors,shld,belt,circ'],
      ['of Spikes', 21, 15, 4, 4, 6, 'tors,shld,belt,circ'],
      ['of Razors', 34, 26, 4, 7, 9, 'tors,shld,circ'],
      ['of Swords', 47, 39, 4, 10, 20, 'tors,shld,circ', MAGIC_ONLY],
    ]),
    // magicsuffix.txt group 8 (block, block2): Increased Chance of Blocking with Faster Block Rate.
    ...pairAffixes('suffix', 'block', 'fasterBlock', 8, [
      ['of Blocking', 1, 1, 7, [10, 10], [15, 15], 'shld'],
      ['of Deflecting', 11, 8, 6, [20, 20], [30, 30], 'shld'],
    ]),
    // magicsuffix.txt group 9 (cast1, cast3): Faster Cast Rate, this game's of the Apprentice and of the Magus at D2's levels.
    ...d2Affixes('suffix', 'fcr', 9, [
      ['of the Apprentice', 5, 3, 6, 10, 10, 'rod,ring,amul,orb,circ'],
      ['of the Magus', 29, 21, 5, 20, 20, 'rod,orb,circ -scep'],
    ]),
    // magicsuffix.txt group 19 (regen): Replenish Life, in the place of this game's own of the same names.
    ...d2Affixes('suffix', 'replenishLife', 19, [
      ['of Regeneration', 1, 1, 3, 2, 2, 'amul,circ', { maxLevel: 9 }],
      ['of Regeneration', 10, 7, 4, 3, 5, 'scep,belt,ring,amul,circ'],
      ['of Regeneration', 40, 30, 4, 3, 5, 'shld,glov'],
      ['of Regeneration', 70, 52, 4, 3, 5, 'tors,weap,boot -scep'],
      ['of Regrowth', 17, 12, 4, 6, 10, 'scep,amul,circ'],
      ['of Regrowth', 55, 41, 4, 6, 9, 'belt,ring'],
      ['of Revivification', 38, 30, 4, 11, 15, 'scep,amul,circ', MAGIC_ONLY],
    ]),
    // magicsuffix.txt group 21 (gold%): Extra Gold from Monsters.
    ...d2Affixes('suffix', 'goldFind', 21, [
      ['of Greed', 1, 1, 4, 25, 40, 'ring,amul,circ'],
      ['of Wealth', 17, 12, 4, 41, 80, 'boot,glov,belt,amul,circ'],
    ]),
    // magicsuffix.txt group 22 (mag%): Magic Find.
    ...d2Affixes('suffix', 'magicFind', 22, [
      ['of Chance', 12, 9, 4, 5, 15, 'boot,glov,ring,amul,circ'],
      ['of Fortune', 16, 12, 4, 16, 25, 'boot,glov,amul,circ'],
      ['of Fortune', 42, 31, 4, 16, 25, 'ring', MAGIC_ONLY],
      ['of Luck', 26, 19, 4, 26, 35, 'boot,amul,circ', MAGIC_ONLY],
    ]),
    // magicsuffix.txt group 25 (light with att, or att%): Light Radius with Attack Rating, of the Sun's as a percent.
    ...pairAffixes('suffix', 'lightRadius', 'attackRatingPoints', 25, [
      ['of Light', 1, 1, 4, [1, 1], [10, 10], 'ring,amul', { maxLevel: 5 }],
      ['of Light', 6, 4, 1, [1, 1], [15, 15], 'armo,rod,ring,amul'],
      ['of Radiance', 15, 11, 1, [3, 3], [30, 30], 'rod,miss,ring,amul,helm'],
    ]),
    ...pairAffixes('suffix', 'lightRadius', 'attackRating', 25, [['of the Sun', 17, 12, 1, [5, 5], [5, 5], 'rod,miss,glov,ring,amul,helm']]),
    // magicsuffix.txt group 29 (res-pois-len): Poison Length Reduced by N%.
    ...d2Affixes('suffix', 'poisonLength', 29, [
      ['of Remedy', 7, 5, 3, 25, 25, 'armo,ring,amul,circ'],
      ['of Amelioration', 18, 13, 3, 50, 50, 'tors,shld,amul,circ'],
      ['of Defiance', 25, 18, 2, 75, 75, 'tors,shld,amul,circ'],
    ]),
    // magicsuffix.txt group 41 (hp/lvl, mana/lvl): life and mana a level in eighths (their param).
    ...d2Affixes('suffix', 'lifePerLevel', 41, [['of the Kraken', 20, 1, 1, 6, 6, 'tors,amul,pelt,phlm', MAGIC_ONLY]]),
    ...d2Affixes('suffix', 'manaPerLevel', 41, [['of Memory', 20, 1, 1, 6, 6, 'circ,amul,pelt', MAGIC_ONLY]]),
    ...pairAffixes('suffix', 'lifePerLevel', 'manaPerLevel', 41, [['of the Elephant', 37, 7, 2, [4, 4], [2, 2], 'circ,pelt', MAGIC_ONLY]]),
  ];
}

/**
 * HOR-1367: D2 1.14's charm affixes, every expansion row (version 100, spawnable) of magicprefix.txt and magicsuffix.txt
 * on a charm (itype1 scha, mcha or lcha: the Small, Large and Grand Charm), as the tables have them: Name, level,
 * maxlevel, levelreq, frequency, group, rare column and mod1min-mod1max (a second or third mod's too). 215 prefixes and
 * 98 suffixes, the skillers among the prefixes (skillerAffixes). Each is named as D2's string table shows it, which for
 * group 26's "of Substinence" is "of Sustenance". A cold row's length (cold-len) does nothing here and is
 * left out, as on weapons. Their stats do what the same stat does on gear; Defense, Faster Hit Recovery and Maximum
 * Stamina are the charms' own (BaseStatId). tests/charmAffixes.test.ts holds each row to the tables.
 */
function charmAffixes(): Affix[] {
  return [
    ...d2Affixes('prefix', 'defense', 101, [
      ['Stout', 1, 1, 4, 3, 5, 'lcha'],
      ['Stout', 7, 5, 4, 6, 9, 'lcha'],
      ['Stout', 12, 9, 4, 10, 12, 'lcha'],
      ['Burly', 17, 12, 4, 13, 15, 'lcha'],
      ['Burly', 22, 16, 4, 16, 22, 'lcha'],
      ['Burly', 27, 20, 4, 23, 30, 'lcha'],
      ['Stalwart', 32, 24, 4, 33, 40, 'lcha', MAGIC_ONLY],
      ['Stalwart', 37, 29, 4, 44, 50, 'lcha', MAGIC_ONLY],
      ['Stalwart', 42, 34, 4, 60, 100, 'lcha', MAGIC_ONLY],
      ['Stout', 1, 1, 4, 2, 3, 'mcha'],
      ['Stout', 14, 10, 4, 4, 6, 'mcha'],
      ['Stout', 20, 15, 4, 8, 12, 'mcha'],
      ['Burly', 26, 19, 4, 13, 18, 'mcha'],
      ['Burly', 32, 24, 4, 20, 30, 'mcha'],
      ['Stalwart', 38, 30, 4, 30, 40, 'mcha', MAGIC_ONLY],
      ['Stalwart', 45, 37, 4, 45, 60, 'mcha', MAGIC_ONLY],
      ['Stout', 1, 1, 4, 1, 1, 'scha'],
      ['Stout', 21, 15, 4, 4, 8, 'scha'],
      ['Burly', 36, 28, 4, 15, 20, 'scha'],
      ['Stalwart', 48, 40, 4, 20, 30, 'scha', MAGIC_ONLY],
    ]),
    ...d2Affixes('prefix', 'stamina', 109, [
      ['Rugged', 1, 1, 4, 12, 24, 'lcha'],
      ['Rugged', 7, 5, 4, 25, 36, 'lcha'],
      ['Rugged', 21, 15, 4, 37, 50, 'lcha'],
      ['Rugged', 1, 0, 4, 8, 16, 'mcha'],
      ['Rugged', 7, 5, 4, 17, 25, 'mcha'],
      ['Rugged', 21, 15, 4, 26, 32, 'mcha'],
      ['Rugged', 1, 0, 4, 4, 8, 'scha'],
      ['Rugged', 21, 15, 4, 9, 16, 'scha'],
    ]),
    ...d2Affixes('prefix', 'attackRatingPoints', 110, [
      ['Bronze', 1, 1, 4, 6, 12, 'lcha'],
      ['Bronze', 7, 5, 4, 13, 27, 'lcha'],
      ['Bronze', 13, 9, 4, 28, 42, 'lcha'],
      ['Iron', 19, 14, 4, 43, 57, 'lcha'],
      ['Iron', 25, 18, 4, 58, 72, 'lcha'],
      ['Iron', 31, 23, 4, 73, 87, 'lcha'],
      ['Steel', 37, 29, 4, 88, 102, 'lcha', MAGIC_ONLY],
      ['Steel', 43, 35, 4, 103, 117, 'lcha', MAGIC_ONLY],
      ['Steel', 49, 41, 4, 118, 132, 'lcha', MAGIC_ONLY],
      ['Bronze', 1, 1, 4, 4, 8, 'mcha'],
      ['Bronze', 7, 5, 4, 6, 12, 'mcha'],
      ['Bronze', 16, 12, 4, 13, 25, 'mcha'],
      ['Iron', 25, 18, 4, 26, 38, 'mcha'],
      ['Iron', 34, 26, 4, 39, 51, 'mcha'],
      ['Steel', 43, 36, 4, 52, 64, 'mcha', MAGIC_ONLY],
      ['Steel', 52, 44, 4, 65, 77, 'mcha', MAGIC_ONLY],
      ['Bronze', 1, 1, 4, 2, 4, 'scha'],
      ['Bronze', 21, 15, 4, 6, 12, 'scha'],
      ['Iron', 39, 31, 4, 13, 24, 'scha'],
      ['Steel', 57, 49, 4, 25, 36, 'scha', MAGIC_ONLY],
    ]),
    ...pairAffixes('prefix', 'attackRatingPoints', 'maxDamage', 111, [
      ['Fine', 15, 11, 4, [10, 20], [1, 3], 'lcha'],
      ['Fine', 22, 16, 4, [21, 48], [4, 6], 'lcha'],
      ['Sharp', 29, 21, 4, [49, 76], [7, 10], 'lcha'],
      ['Fine', 19, 14, 4, [10, 20], [1, 3], 'mcha'],
      ['Sharp', 28, 21, 4, [21, 48], [4, 6], 'mcha'],
      ['Fine', 28, 21, 4, [10, 20], [1, 3], 'scha', MAGIC_ONLY],
    ]),
    ...d2Affixes('prefix', 'magicFind', 114, [
      ['Lucky', 21, 0, 4, 1, 4, 'lcha'],
      ['Lucky', 38, 0, 4, 5, 7, 'lcha', MAGIC_ONLY],
      ['Lucky', 55, 0, 4, 8, 12, 'lcha', MAGIC_ONLY],
      ['Lucky', 34, 0, 4, 1, 1, 'mcha'],
      ['Lucky', 53, 0, 4, 2, 3, 'mcha', MAGIC_ONLY],
      ['Lucky', 51, 0, 4, 4, 6, 'mcha', MAGIC_ONLY],
    ]),
    ...d2Affixes('prefix', 'mana', 115, [
      ["Lizard's", 1, 1, 4, 3, 7, 'lcha'],
      ["Lizard's", 7, 5, 4, 8, 13, 'lcha'],
      ["Lizard's", 13, 9, 4, 14, 20, 'lcha'],
      ["Snake's", 19, 14, 4, 21, 26, 'lcha'],
      ["Snake's", 25, 18, 4, 27, 33, 'lcha'],
      ["Snake's", 31, 23, 4, 34, 39, 'lcha'],
      ["Serpent's", 37, 29, 4, 40, 46, 'lcha'],
      ["Serpent's", 43, 35, 4, 47, 52, 'lcha'],
      ["Serpent's", 49, 41, 4, 53, 59, 'lcha'],
      ["Lizard's", 1, 1, 4, 2, 4, 'mcha'],
      ["Lizard's", 9, 6, 4, 5, 7, 'mcha'],
      ["Lizard's", 17, 12, 4, 8, 12, 'mcha'],
      ["Snake's", 25, 18, 4, 13, 18, 'mcha'],
      ["Snake's", 33, 25, 4, 19, 23, 'mcha'],
      ["Serpent's", 41, 33, 4, 24, 29, 'mcha'],
      ["Serpent's", 49, 41, 4, 30, 34, 'mcha'],
      ["Lizard's", 16, 12, 4, 1, 2, 'scha'],
      ["Lizard's", 16, 12, 4, 3, 7, 'scha'],
      ["Snake's", 32, 24, 4, 8, 12, 'scha'],
      ["Serpent's", 48, 40, 4, 13, 17, 'scha', MAGIC_ONLY],
    ]),
    ...d2Affixes('prefix', 'fireResist', 116, [
      ['Shimmering', 8, 6, 1, 3, 6, 'lcha', { maxLevel: 13, magicOnly: true }],
      ['Shimmering', 14, 10, 1, 8, 12, 'lcha', { maxLevel: 34, magicOnly: true }],
      ['Shimmering', 35, 27, 1, 13, 15, 'lcha', MAGIC_ONLY],
      ['Shimmering', 17, 12, 1, 3, 5, 'mcha', { maxLevel: 33, magicOnly: true }],
      ['Shimmering', 34, 26, 1, 6, 8, 'mcha', MAGIC_ONLY],
      ['Shimmering', 33, 25, 1, 3, 5, 'scha', MAGIC_ONLY],
    ]).map((a) => withD2(a, { alike: ['lightningResist', 'coldResist', 'poisonResist'] })),
    ...d2Affixes('prefix', 'coldResist', 117, [
      ['Azure', 1, 1, 2, 7, 15, 'lcha'],
      ['Lapis', 10, 7, 2, 16, 20, 'lcha'],
      ['Cobalt', 20, 15, 2, 21, 25, 'lcha'],
      ['Sapphire', 30, 22, 2, 26, 30, 'lcha', MAGIC_ONLY],
      ['Azure', 1, 1, 2, 4, 7, 'mcha'],
      ['Lapis', 16, 12, 2, 8, 10, 'mcha'],
      ['Cobalt', 25, 18, 2, 11, 12, 'mcha'],
      ['Sapphire', 35, 27, 2, 13, 15, 'mcha', MAGIC_ONLY],
      ['Azure', 1, 1, 2, 3, 5, 'scha'],
      ['Lapis', 14, 10, 2, 6, 7, 'scha'],
      ['Cobalt', 27, 20, 2, 8, 9, 'scha'],
      ['Sapphire', 40, 32, 2, 10, 11, 'scha', MAGIC_ONLY],
    ]),
    ...d2Affixes('prefix', 'fireResist', 118, [
      ['Crimson', 1, 1, 2, 7, 15, 'lcha'],
      ['Russet', 10, 7, 2, 16, 20, 'lcha'],
      ['Garnet', 20, 15, 2, 21, 25, 'lcha'],
      ['Ruby', 30, 22, 2, 26, 30, 'lcha', MAGIC_ONLY],
      ['Crimson', 1, 1, 2, 4, 7, 'mcha'],
      ['Russet', 16, 12, 2, 8, 10, 'mcha'],
      ['Garnet', 25, 18, 2, 11, 12, 'mcha'],
      ['Ruby', 35, 27, 2, 13, 15, 'mcha', MAGIC_ONLY],
      ['Crimson', 1, 1, 2, 3, 5, 'scha'],
      ['Russet', 14, 10, 2, 6, 7, 'scha'],
      ['Garnet', 27, 20, 2, 8, 9, 'scha', MAGIC_ONLY],
      ['Ruby', 40, 32, 2, 10, 11, 'scha'],
    ]),
    ...d2Affixes('prefix', 'lightningResist', 119, [
      ['Tangerine', 1, 1, 2, 7, 15, 'lcha'],
      ['Ocher', 10, 7, 2, 16, 20, 'lcha'],
      ['Coral', 20, 15, 2, 21, 25, 'lcha'],
      ['Amber', 30, 22, 2, 26, 30, 'lcha', MAGIC_ONLY],
      ['Tangerine', 1, 1, 2, 4, 7, 'mcha'],
      ['Ocher', 16, 12, 2, 8, 10, 'mcha'],
      ['Coral', 25, 18, 2, 11, 12, 'mcha'],
      ['Amber', 35, 27, 2, 13, 15, 'mcha', MAGIC_ONLY],
      ['Tangerine', 1, 1, 2, 3, 5, 'scha'],
      ['Ocher', 14, 10, 2, 6, 7, 'scha'],
      ['Coral', 27, 20, 2, 8, 9, 'scha'],
      ['Amber', 40, 32, 2, 10, 11, 'scha', MAGIC_ONLY],
    ]),
    ...d2Affixes('prefix', 'poisonResist', 120, [
      ['Beryl', 1, 1, 2, 7, 15, 'lcha'],
      ['Viridian', 10, 7, 2, 16, 20, 'lcha'],
      ['Jade', 20, 15, 2, 21, 25, 'lcha'],
      ['Emerald', 30, 22, 2, 26, 30, 'lcha', MAGIC_ONLY],
      ['Beryl', 1, 1, 2, 4, 7, 'mcha'],
      ['Viridian', 16, 12, 2, 8, 10, 'mcha'],
      ['Jade', 25, 18, 2, 11, 12, 'mcha'],
      ['Emerald', 35, 27, 2, 13, 15, 'mcha', MAGIC_ONLY],
      ['Beryl', 1, 1, 2, 3, 5, 'scha'],
      ['Viridian', 14, 10, 2, 6, 7, 'scha'],
      ['Jade', 27, 20, 2, 8, 9, 'scha'],
      ['Emerald', 40, 32, 2, 10, 11, 'scha', MAGIC_ONLY],
    ]),
    ...d2Affixes('prefix', 'minDamage', 103, [
      ['Red', 15, 11, 4, 1, 1, 'lcha'],
      ['Sanguinary', 45, 37, 4, 2, 2, 'lcha'],
      ['Bloody', 75, 67, 4, 3, 3, 'lcha', MAGIC_ONLY],
      ['Red', 30, 22, 4, 1, 1, 'mcha'],
      ['Sanguinary', 60, 52, 4, 2, 2, 'mcha', MAGIC_ONLY],
      ['Red', 90, 82, 4, 1, 1, 'scha'],
    ]),
    ...d2Affixes('prefix', 'maxDamage', 104, [
      ['Jagged', 7, 5, 4, 1, 1, 'lcha'],
      ['Forked', 37, 29, 4, 2, 2, 'lcha'],
      ['Serrated', 67, 59, 4, 3, 3, 'lcha', MAGIC_ONLY],
      ['Jagged', 22, 16, 4, 1, 1, 'mcha'],
      ['Forked', 52, 44, 4, 2, 2, 'mcha', MAGIC_ONLY],
      ['Jagged', 81, 73, 4, 1, 1, 'scha'],
    ]),
    ...elementAffixes('prefix', 'cold', 137, [
      ['Snowflake', 9, 6, 2, [1, 1], [2, 3], 'lcha'],
      ['Shivering', 15, 11, 1, [2, 4], [4, 8], 'lcha'],
      ['Boreal', 30, 22, 1, [5, 7], [9, 15], 'lcha'],
      ['Hibernal', 45, 38, 1, [8, 13], [16, 25], 'lcha', MAGIC_ONLY],
      ['Snowflake', 18, 13, 2, [2, 3], [3, 5], 'mcha'],
      ['Shivering', 29, 21, 1, [4, 5], [6, 10], 'mcha'],
      ['Boreal', 49, 41, 1, [6, 10], [11, 20], 'mcha'],
      ['Hibernal', 69, 61, 1, [11, 15], [21, 30], 'mcha', MAGIC_ONLY],
      ['Snowflake', 27, 20, 2, [1, 2], [2, 4], 'scha'],
      ['Shivering', 42, 34, 1, [3, 4], [5, 8], 'scha'],
      ['Boreal', 66, 58, 1, [5, 7], [9, 14], 'scha'],
      ['Hibernal', 91, 83, 1, [8, 10], [15, 20], 'scha', MAGIC_ONLY],
    ]),
    ...elementAffixes('prefix', 'fire', 138, [
      ['Ember', 5, 3, 2, [1, 1], [2, 3], 'lcha'],
      ['Smoldering', 15, 11, 1, [2, 3], [4, 7], 'lcha'],
      ['Smoking', 28, 21, 1, [4, 7], [8, 19], 'lcha'],
      ['Flaming', 43, 35, 1, [8, 18], [20, 36], 'lcha', MAGIC_ONLY],
      ['Ember', 13, 9, 2, [1, 1], [2, 3], 'mcha'],
      ['Smoldering', 27, 20, 1, [2, 3], [4, 12], 'mcha'],
      ['Smoking', 47, 39, 1, [4, 9], [13, 27], 'mcha'],
      ['Flaming', 67, 59, 1, [10, 27], [28, 43], 'mcha', MAGIC_ONLY],
      ['Ember', 21, 15, 2, [1, 1], [2, 3], 'scha'],
      ['Smoldering', 40, 32, 1, [2, 3], [4, 10], 'scha'],
      ['Smoking', 64, 56, 1, [4, 9], [11, 19], 'scha'],
      ['Flaming', 89, 81, 1, [10, 19], [20, 29], 'scha', MAGIC_ONLY],
    ]),
    ...elementAffixes('prefix', 'lightning', 139, [
      ['Static', 7, 5, 2, [1, 1], [4, 5], 'lcha'],
      ['Glowing', 14, 10, 1, [1, 1], [6, 17], 'lcha'],
      ['Arcing', 29, 21, 1, [1, 1], [18, 44], 'lcha'],
      ['Shocking', 44, 36, 1, [1, 1], [45, 79], 'lcha', MAGIC_ONLY],
      ['Static', 14, 10, 2, [1, 1], [5, 9], 'mcha'],
      ['Glowing', 28, 20, 1, [1, 1], [10, 26], 'mcha'],
      ['Arcing', 48, 40, 1, [1, 1], [27, 58], 'mcha'],
      ['Shocking', 68, 60, 1, [1, 1], [59, 90], 'mcha', MAGIC_ONLY],
      ['Static', 23, 17, 2, [1, 1], [6, 11], 'scha'],
      ['Glowing', 41, 33, 1, [1, 1], [12, 24], 'scha'],
      ['Arcing', 65, 57, 1, [1, 1], [25, 43], 'scha'],
      ['Shocking', 90, 82, 1, [1, 1], [44, 71], 'scha', MAGIC_ONLY],
    ]),
    ...poisonAffixes('prefix', 140, [
      ['Septic', 1, 1, 2, 75, 18, 'lcha'],
      ['Envenomed', 12, 9, 1, 100, 39, 'lcha'],
      ['Toxic', 27, 20, 1, 125, 103, 'lcha'],
      ['Pestilent', 42, 34, 1, 150, 171, 'lcha', MAGIC_ONLY],
      ['Septic', 9, 6, 2, 75, 35, 'mcha'],
      ['Envenomed', 26, 19, 1, 100, 77, 'mcha'],
      ['Toxic', 46, 38, 1, 125, 185, 'mcha'],
      ['Pestilent', 66, 58, 1, 150, 299, 'mcha', MAGIC_ONLY],
      ['Septic', 18, 13, 2, 75, 52, 'scha'],
      ['Envenomed', 39, 31, 1, 100, 128, 'scha'],
      ['Toxic', 63, 55, 1, 125, 205, 'scha'],
      ['Pestilent', 88, 80, 1, 150, 299, 'scha', MAGIC_ONLY],
    ]),
    ...d2Affixes('suffix', 'dexterity', 31, [
      ['of Dexterity', 1, 1, 4, 3, 4, 'lcha'],
      ['of Dexterity', 3, 2, 4, 2, 3, 'mcha'],
      ['of Dexterity', 7, 5, 4, 1, 1, 'scha'],
      ['of Dexterity', 14, 10, 4, 5, 6, 'lcha'],
      ['of Dexterity', 18, 13, 4, 4, 5, 'mcha'],
      ['of Dexterity', 22, 16, 4, 2, 2, 'scha'],
    ]),
    ...d2Affixes('suffix', 'fhr', 18, [
      ['of Balance', 1, 1, 4, 12, 12, 'lcha'],
      ['of Balance', 19, 14, 4, 8, 8, 'mcha'],
      ['of Balance', 37, 29, 4, 5, 5, 'scha'],
    ]),
    ...d2Affixes('suffix', 'goldFind', 21, [
      ['of Greed', 1, 1, 4, 10, 20, 'lcha'],
      ['of Greed', 7, 5, 4, 21, 30, 'lcha'],
      ['of Greed', 19, 14, 4, 31, 40, 'lcha'],
      ['of Greed', 1, 5, 4, 5, 10, 'mcha'],
      ['of Greed', 20, 15, 4, 11, 22, 'mcha'],
      ['of Greed', 1, 15, 4, 5, 10, 'scha'],
    ]),
    ...d2Affixes('suffix', 'magicFind', 22, [
      ['of Fortune', 31, 18, 3, 3, 5, 'scha'],
      ['of Good Luck', 47, 33, 2, 6, 7, 'scha', MAGIC_ONLY],
    ]),
    ...d2Affixes('suffix', 'life', 26, [
      ['of Life', 1, 1, 4, 5, 10, 'lcha'],
      ['of Life', 9, 6, 4, 11, 15, 'lcha'],
      ['of Life', 19, 14, 4, 16, 20, 'lcha'],
      ['of Sustenance', 31, 23, 4, 21, 25, 'lcha'],
      ['of Sustenance', 45, 37, 4, 26, 30, 'lcha'],
      ['of Sustenance', 61, 53, 4, 31, 35, 'lcha'],
      ['of Vita', 77, 69, 4, 36, 40, 'lcha', MAGIC_ONLY],
      ['of Vita', 91, 83, 4, 41, 45, 'lcha', MAGIC_ONLY],
      ['of Vita', 110, 97, 4, 46, 50, 'lcha', MAGIC_ONLY],
      ['of Life', 1, 9, 4, 6, 10, 'mcha'],
      ['of Life', 12, 9, 4, 11, 15, 'mcha'],
      ['of Sustenance', 26, 19, 4, 16, 20, 'mcha'],
      ['of Sustenance', 42, 34, 4, 21, 25, 'mcha'],
      ['of Vita', 58, 50, 4, 26, 30, 'mcha', MAGIC_ONLY],
      ['of Vita', 74, 66, 4, 31, 35, 'mcha', MAGIC_ONLY],
      ['of Life', 1, 14, 4, 5, 10, 'scha'],
      ['of Sustenance', 23, 17, 4, 11, 15, 'scha'],
      ['of Vita', 47, 39, 4, 16, 20, 'scha', MAGIC_ONLY],
    ]),
    ...d2Affixes('suffix', 'strength', 31, [
      ['of Strength', 1, 1, 4, 3, 4, 'lcha'],
      ['of Strength', 3, 2, 4, 2, 3, 'mcha'],
      ['of Strength', 7, 5, 4, 1, 1, 'scha'],
      ['of Strength', 14, 10, 4, 5, 6, 'lcha'],
      ['of Strength', 18, 13, 4, 4, 5, 'mcha'],
      ['of Strength', 22, 16, 4, 2, 2, 'scha'],
    ]),
    ...d2Affixes('suffix', 'frw', 35, [
      ['of Inertia', 19, 14, 4, 7, 7, 'lcha'],
      ['of Inertia', 24, 18, 4, 5, 5, 'mcha'],
      ['of Inertia', 35, 27, 4, 3, 3, 'scha', MAGIC_ONLY],
    ]),
    ...d2Affixes('suffix', 'maxDamage', 14, [
      ['of Craftsmanship', 1, 1, 4, 1, 1, 'lcha'],
      ['of Quality', 41, 33, 4, 2, 2, 'lcha'],
      ['of Maiming', 71, 63, 4, 3, 4, 'lcha', MAGIC_ONLY],
      ['of Craftsmanship', 26, 19, 4, 1, 1, 'mcha'],
      ['of Quality', 56, 48, 4, 2, 2, 'mcha', MAGIC_ONLY],
      ['of Craftsmanship', 85, 77, 4, 1, 1, 'scha'],
    ]),
    ...poisonAffixes('suffix', 16, [
      ['of Blight', 1, 1, 2, 75, 21, 'lcha'],
      ['of Venom', 6, 4, 1, 100, 39, 'lcha'],
      ['of Pestilence', 14, 10, 1, 125, 52, 'lcha'],
      ['of Anthrax', 21, 15, 1, 150, 86, 'lcha', MAGIC_ONLY],
      ['of Blight', 5, 3, 2, 75, 21, 'mcha'],
      ['of Venom', 13, 9, 1, 100, 39, 'mcha'],
      ['of Pestilence', 23, 17, 1, 125, 52, 'mcha'],
      ['of Anthrax', 33, 25, 1, 150, 86, 'mcha', MAGIC_ONLY],
      ['of Blight', 9, 6, 2, 75, 21, 'scha'],
      ['of Venom', 20, 15, 1, 100, 39, 'scha'],
      ['of Pestilence', 32, 24, 1, 125, 52, 'scha'],
      ['of Anthrax', 44, 36, 1, 150, 86, 'scha', MAGIC_ONLY],
    ]),
    ...elementAffixes('suffix', 'cold', 10, [
      ['of Frost', 5, 3, 2, [1, 1], [2, 2], 'lcha'],
      ['of the Icicle', 8, 6, 1, [2, 2], [3, 4], 'lcha'],
      ['of the Glacier', 15, 11, 1, [3, 3], [5, 7], 'lcha'],
      ['of Winter', 23, 17, 1, [4, 6], [8, 11], 'lcha', MAGIC_ONLY],
      ['of Frost', 9, 6, 2, [1, 1], [2, 3], 'mcha'],
      ['of the Icicle', 15, 11, 1, [2, 2], [4, 5], 'mcha'],
      ['of the Glacier', 25, 18, 1, [3, 3], [6, 8], 'mcha'],
      ['of Winter', 35, 27, 1, [4, 6], [9, 12], 'mcha', MAGIC_ONLY],
      ['of Frost', 14, 10, 2, [1, 1], [2, 2], 'scha'],
      ['of the Icicle', 21, 15, 1, [2, 2], [3, 4], 'scha'],
      ['of the Glacier', 33, 25, 1, [3, 3], [5, 6], 'scha'],
      ['of Winter', 46, 38, 1, [4, 5], [7, 9], 'scha', MAGIC_ONLY],
    ]),
    ...elementAffixes('suffix', 'fire', 12, [
      ['of Flame', 3, 2, 2, [1, 1], [2, 2], 'lcha'],
      ['of Fire', 8, 6, 1, [1, 2], [3, 3], 'lcha'],
      ['of Burning', 14, 10, 1, [2, 3], [4, 7], 'lcha'],
      ['of Incineration', 22, 16, 1, [4, 7], [8, 14], 'lcha', MAGIC_ONLY],
      ['of Flame', 7, 5, 2, [1, 1], [2, 2], 'mcha'],
      ['of Fire', 14, 10, 1, [2, 2], [3, 5], 'mcha'],
      ['of Burning', 24, 18, 1, [3, 5], [6, 11], 'mcha'],
      ['of Incineration', 34, 26, 1, [6, 10], [12, 17], 'mcha', MAGIC_ONLY],
      ['of Flame', 11, 8, 2, [1, 1], [2, 2], 'scha'],
      ['of Fire', 20, 15, 1, [2, 2], [3, 4], 'scha'],
      ['of Burning', 32, 24, 1, [3, 4], [5, 8], 'scha'],
      ['of Incineration', 45, 37, 1, [5, 7], [9, 13], 'scha', MAGIC_ONLY],
    ]),
    ...elementAffixes('suffix', 'lightning', 13, [
      ['of Shock', 4, 3, 2, [1, 1], [2, 3], 'lcha'],
      ['of Lightning', 7, 5, 1, [1, 1], [4, 7], 'lcha'],
      ['of Thunder', 15, 11, 1, [1, 1], [8, 21], 'lcha'],
      ['of Storms', 22, 16, 1, [1, 1], [22, 33], 'lcha', MAGIC_ONLY],
      ['of Shock', 7, 5, 2, [1, 1], [3, 5], 'mcha'],
      ['of Lightning', 14, 10, 1, [1, 1], [6, 13], 'mcha'],
      ['of Thunder', 24, 18, 1, [1, 1], [14, 25], 'mcha'],
      ['of Storms', 34, 26, 1, [1, 1], [26, 38], 'mcha', MAGIC_ONLY],
      ['of Shock', 12, 9, 2, [1, 1], [3, 6], 'scha'],
      ['of Lightning', 21, 15, 1, [1, 1], [7, 10], 'scha'],
      ['of Thunder', 33, 25, 1, [1, 1], [11, 18], 'scha'],
      ['of Storms', 45, 37, 1, [1, 1], [19, 28], 'scha', MAGIC_ONLY],
    ]),
  ];
}

/**
 * HOR-4663: D2 1.14's jewel affixes, every expansion row (version 100, spawnable) of magicprefix.txt and magicsuffix.txt
 * on a jewel (itype jewl), as the tables have them, the way charmAffixes has the charms': 35 prefixes and 32 suffixes.
 * Left out, as their stat does nothing here or no affix has it: Dun (Damage Taken Goes to Mana), Aureolin (+Mana after
 * each Kill), of Freedom (Requirements, which the game asks none of), Diamond and Pearl (+Attack Rating and +% Damage
 * against Demons or Undead, a unique's alone). A cold row's length (cold-len) does nothing here, as on weapons.
 * tests/jewelAffixes.test.ts holds each row to the tables.
 *
 * Then this game's caster rows (the owner, 29 Oct: casters lag, and jewels are a chance to lift them), which no D2 jewel
 * has: +% to an element's or magic's Skill Damage, a suffix, and -% to an element's Enemy Resistance, a prefix, each in
 * two tiers, a rare's and the magic-only top, as D2's strongest jewel rows are magic only. Sized in the record
 * docs/balance/2026-10-29-jewels.md: four perfect ones lift a Sorceress about 1.4-1.5 on a boss, four rare ones about
 * 1.25, twice what four jewels give a physical build. The suffixes take D2's names (Phoenix, Yeti, Nova, Cobra, Grace),
 * the prefixes names of their own: D2's elemental prefixes are the +skills' and the added damage's.
 */
function jewelAffixes(): Affix[] {
  const JEWL = 'jewl';
  return [
    ...d2Affixes('prefix', 'defense', 101, [
      ['Blanched', 1, 1, 4, 5, 8, JEWL],
      ['Eburin', 16, 12, 4, 9, 20, JEWL],
      ['Bone', 32, 24, 4, 21, 40, JEWL],
      ['Ivory', 64, 56, 4, 41, 64, JEWL, MAGIC_ONLY],
    ]),
    ...d2Affixes('prefix', 'minDamage', 103, [
      ['Scarlet', 8, 6, 4, 1, 4, JEWL],
      ['Crimson', 38, 30, 4, 5, 8, JEWL],
    ]),
    ...d2Affixes('prefix', 'maxDamage', 104, [
      ['Carbuncle', 12, 9, 4, 1, 5, JEWL],
      ['Carmine', 35, 27, 4, 6, 9, JEWL],
      ['Vermillion', 58, 50, 4, 11, 15, JEWL, MAGIC_ONLY],
    ]),
    ...d2Affixes('prefix', 'enhancedDamage', 105, [
      ['Cinnabar', 1, 1, 4, 5, 10, JEWL],
      ['Rusty', 13, 9, 4, 11, 20, JEWL],
      ['Realgar', 45, 37, 4, 21, 30, JEWL],
      ['Ruby', 66, 58, 4, 31, 40, JEWL, MAGIC_ONLY],
    ]),
    ...d2Affixes('prefix', 'healStamina', 108, [['Brown', 39, 31, 4, 10, 15, JEWL]]),
    ...d2Affixes('prefix', 'stamina', 109, [
      ['Chestnut', 1, 1, 4, 10, 15, JEWL],
      ['Maroon', 17, 12, 4, 16, 25, JEWL],
    ]),
    ...d2Affixes('prefix', 'attackRatingPoints', 110, [
      ['Nickel', 1, 1, 4, 10, 20, JEWL],
      ['Tin', 8, 6, 4, 21, 40, JEWL],
      ['Silver', 25, 18, 4, 41, 60, JEWL],
      ['Argent', 44, 36, 4, 61, 100, JEWL, MAGIC_ONLY],
    ]),
    ...pairAffixes('prefix', 'lightRadius', 'attackRatingPoints', 112, [['Bright', 1, 1, 1, [1, 1], [10, 10], JEWL]]),
    ...d2Affixes('prefix', 'magicFind', 114, [['Emerald', 16, 12, 4, 3, 7, JEWL]]),
    ...d2Affixes('prefix', 'mana', 115, [
      ['Zircon', 3, 2, 2, 5, 10, JEWL],
      ['Jacinth', 17, 12, 2, 11, 15, JEWL],
      ['Turquoise', 29, 21, 2, 16, 20, JEWL, MAGIC_ONLY],
    ]),
    ...d2Affixes('prefix', 'fireResist', 116, [
      ['Shimmering', 16, 12, 1, 5, 10, JEWL],
      ['Scintillating', 34, 26, 1, 11, 15, JEWL, MAGIC_ONLY],
    ]).map((a) => withD2(a, { alike: ['lightningResist', 'coldResist', 'poisonResist'] })),
    ...d2Affixes('prefix', 'coldResist', 117, [
      ['Lapis Lazuli', 2, 1, 4, 5, 15, JEWL],
      ['Sapphire', 19, 14, 4, 16, 30, JEWL],
    ]),
    ...d2Affixes('prefix', 'fireResist', 117, [
      ['Garnet', 2, 1, 4, 5, 15, JEWL],
      ['Ruby', 18, 13, 4, 16, 30, JEWL],
    ]),
    ...d2Affixes('prefix', 'lightningResist', 117, [
      ['Camphor', 2, 1, 4, 5, 15, JEWL],
      ['Ambergris', 19, 14, 4, 16, 30, JEWL],
    ]),
    ...d2Affixes('prefix', 'poisonResist', 117, [
      ['Beryl', 2, 1, 4, 5, 15, JEWL],
      ['Jade', 19, 14, 4, 16, 30, JEWL],
    ]),
    ...d2Affixes('suffix', 'thorns', 6, [['of Malice', 37, 29, 4, 1, 5, JEWL]]),
    ...d2Affixes('suffix', 'attackSpeed', 7, [['of Fervor', 39, 31, 4, 15, 15, JEWL, MAGIC_ONLY]]),
    ...elementAffixes('suffix', 'cold', 10, [
      ['of Frigidity', 16, 12, 2, [1, 1], [3, 5], JEWL],
      ['of the Icicle', 37, 29, 2, [2, 3], [6, 10], JEWL],
      ['of the Glacier', 58, 50, 2, [4, 5], [11, 15], JEWL, MAGIC_ONLY],
    ]),
    ...elementAffixes('suffix', 'fire', 12, [
      ['of Passion', 15, 11, 2, [1, 3], [6, 10], JEWL],
      ['of Fire', 36, 28, 2, [4, 10], [11, 30], JEWL],
      ['of Burning', 57, 49, 2, [11, 25], [31, 50], JEWL],
    ]),
    ...elementAffixes('suffix', 'lightning', 13, [
      ['of Ennui', 15, 11, 2, [1, 1], [10, 20], JEWL],
      ['of Lightning', 36, 28, 2, [1, 1], [21, 60], JEWL],
      ['of Thunder', 57, 49, 2, [1, 1], [61, 100], JEWL],
    ]),
    ...d2Affixes('suffix', 'maxDamage', 14, [
      ['of Ire', 4, 3, 4, 2, 5, JEWL],
      ['of Wrath', 11, 8, 4, 6, 9, JEWL],
      ['of Carnage', 25, 18, 4, 11, 15, JEWL, MAGIC_ONLY],
    ]),
    ...d2Affixes('suffix', 'minDamage', 15, [
      ['of Joyfulness', 5, 3, 4, 1, 4, JEWL],
      ['of Bliss', 43, 37, 4, 5, 10, JEWL],
    ]),
    ...poisonAffixes('suffix', 16, [['of Envy', 1, 1, 2, 50, 103, JEWL]]),
    ...d2Affixes('suffix', 'dexterity', 17, [
      ['of Daring', 7, 5, 3, 1, 3, JEWL],
      ['of Daring', 19, 14, 3, 4, 6, JEWL],
      ['of Daring', 36, 28, 3, 7, 9, JEWL],
    ]),
    ...d2Affixes('suffix', 'fhr', 18, [['of Truth', 44, 36, 4, 7, 7, JEWL]]),
    ...d2Affixes('suffix', 'replenishLife', 19, [['of Honor', 47, 35, 4, 1, 4, JEWL]]),
    ...d2Affixes('suffix', 'goldFind', 21, [['of Avarice', 1, 1, 4, 10, 30, JEWL]]),
    ...d2Affixes('suffix', 'magicFind', 22, [['of Prosperity', 26, 19, 2, 5, 10, JEWL]]),
    ...d2Affixes('suffix', 'energy', 23, [
      ['of Knowledge', 9, 6, 3, 1, 5, JEWL],
      ['of Knowledge', 24, 18, 3, 4, 6, JEWL],
      ['of Knowledge', 41, 33, 3, 7, 9, JEWL],
    ]),
    ...d2Affixes('suffix', 'life', 26, [
      ['of Spirit', 1, 1, 4, 3, 8, JEWL],
      ['of Hope', 45, 37, 4, 9, 20, JEWL, MAGIC_ONLY],
    ]),
    ...d2Affixes('suffix', 'strength', 31, [
      ['of Virility', 18, 13, 4, 1, 4, JEWL],
      ['of Virility', 33, 25, 4, 5, 6, JEWL],
      ['of Virility', 50, 42, 4, 7, 9, JEWL],
    ]),
    ...jewelCasterAffixes(),
  ];
}

/** The caster rows (jewelAffixes): +% Skill Damage 20-25% from item level 30, 40-50% magic only from 66; -% Enemy Resistance 2-4% from 40, 5-8% magic only from 66. */
function jewelCasterAffixes(): Affix[] {
  // This game's own groups, one an element and family.
  const mastery: [StatId, string, number][] = [
    ['fireMastery', 'of the Phoenix', 60],
    ['coldMastery', 'of the Yeti', 61],
    ['lightningMastery', 'of Nova', 62],
    ['poisonMastery', 'of the Cobra', 63],
    ['magicMastery', 'of Grace', 64],
  ];
  const pierce: [StatId, string, number][] = [
    ['firePierce', 'Searing', 160],
    ['coldPierce', 'Rimed', 161],
    ['lightningPierce', 'Thundering', 162],
    ['poisonPierce', 'Corroding', 163],
  ];
  return [
    ...mastery.flatMap(([stat, name, group]) =>
      d2Affixes('suffix', stat, group, [
        [name, 30, 22, 2, 20, 25, 'jewl'],
        [name, 66, 58, 2, 40, 50, 'jewl', MAGIC_ONLY],
      ]),
    ),
    ...pierce.flatMap(([stat, name, group]) =>
      d2Affixes('prefix', stat, group, [
        [name, 40, 32, 2, 2, 4, 'jewl'],
        [name, 66, 58, 2, 5, 8, 'jewl', MAGIC_ONLY],
      ]),
    ),
  ];
}

/**
 * The Grand Charm's skillers (magicprefix.txt group 125, mod1code skilltab, itype1 lcha): +1 to a class's tree, one row a
 * tree, each named as the tree's +1 prefix (Fletcher's, Acrobat's...), level 50, levelreq 42, frequency 1. As in D2 a
 * charm rolls every class's (an item type with no class takes any class's classspecific row), so they're no class's
 * affix (no `cls`): a Grand Charm the Amazon finds can be the Sorceress's Burning. Their weight is D2's frequency times
 * SKILLER_WEIGHT (rowWeight).
 */
function skillerAffixes(): Affix[] {
  return (Object.keys(CLASS_TREES) as ClassName[]).flatMap((cls) =>
    SKILL_PAGES.map((page) => ({
      ...{ name: CLASS_TREES[cls].trees[page - 1].affixes[0], kind: 'prefix' as const, stat: treeStat(cls, page), min: 1, max: 1, level: 0, rows: affixRows('lcha') },
      // magicprefix.txt leaves the Amazon's three rare columns blank, every other class's 1: no matter on a charm.
      d2: { level: 50, req: 42, frequency: 1, group: 125, skiller: true as const, ...(cls === 'amazon' && MAGIC_ONLY) },
    })),
  );
}

/** A charm affix row as the game rolls it (HOR-1367), for tests/charmAffixes.test.ts to hold to the tables' own. */
export interface CharmAffixRow {
  kind: 'prefix' | 'suffix';
  name: string;
  itype: string;
  level: number;
  maxLevel: number;
  req: number;
  frequency: number;
  group: number;
  magicOnly: boolean;
  /** Its mods: the first stat's roll, res-all's alike, then a second stat's. */
  mods: { stat: StatId; min: number; max: number; length?: number }[];
}

/** Every charm affix row (charmAffixes, skillerAffixes), as CharmAffixRow. */
export function charmAffixList(): CharmAffixRow[] {
  return AFFIXES.filter(isCharmAffix).map(affixRow);
}

/** Every jewel affix row (HOR-4663, jewelAffixes), D2's and the caster rows, as CharmAffixRow, for tests/jewelAffixes.test.ts. */
export function jewelAffixList(): CharmAffixRow[] {
  return AFFIXES.filter(isJewelAffix).map(affixRow);
}

/** A D2 affix row as CharmAffixRow (charmAffixList, jewelAffixList). */
function affixRow(a: Affix): CharmAffixRow {
  return {
    kind: a.kind,
    name: a.name,
    itype: a.rows[0].on[0],
    level: a.d2!.level,
    maxLevel: a.d2!.maxLevel ?? 0,
    req: a.d2!.req,
    frequency: a.d2!.frequency,
    group: a.d2!.group,
    magicOnly: !!a.d2!.magicOnly,
    mods: [
      { stat: a.stat, min: a.min, max: a.max, ...(a.d2!.length && { length: a.d2!.length }) },
      ...(a.d2!.alike ?? []).map((stat) => ({ stat, min: a.min, max: a.max })),
      ...(a.d2!.also ? [{ ...a.d2!.also }] : []),
    ],
  };
}

/** Whether every row of the affix is a charm's (HOR-1367): its stats pair as no gear's affix does (pairedStats). */
const isCharmAffix = (a: Affix) => a.rows.every((row) => row.on.every((t) => isItemType(t, 'char')));

/** A set of D2 rows on the same item types: [Name, level, levelreq, frequency, mod1min, mod1max] each. */
function tiers(rows: string, lines: [name: string, level: number, req: number, frequency: number, min: number, max: number][]): D2Line[] {
  return lines.map(([name, level, req, frequency, min, max]) => [name, level, req, frequency, min, max, rows]);
}

/**
 * magicprefix.txt levelreq of the class skill prefixes (group 125, mod1code the class's code): on amulets and circlets
 * (their first row) +1 asks 27 and +2 67 (Angel's, Arch-Angel's), on the class's weapons 22 and 42, and the Paladin's
 * Monk's and Priest's on swords, maces, hammers and shields (his third row) 27 and 58.
 */
function classSkillReq(cls: ClassName, row: number): [number, number] {
  if (row === 0) return [27, 67];
  return cls === 'paladin' && row === 2 ? [27, 58] : [22, 42];
}

/** D2's class skill prefixes: +1 and +2 to a class's skills, Angel's and Arch-Angel's the Sorceress's. */
function classSkillAffixes(): Affix[] {
  return (Object.keys(CLASS_TREES) as ClassName[]).flatMap((cls) => {
    const { affixes, on } = CLASS_TREES[cls].skills;
    const rows = affixRows(on);
    return affixes.map((name, i) => ({
      name,
      kind: 'prefix' as const,
      stat: classSkillStat(cls),
      min: i + 1,
      max: i + 1,
      level: CLASS_SKILL_LEVELS[i],
      rows,
      req: rows.map((_, row) => classSkillReq(cls, row)[i]),
      cls,
    }));
  });
}

/** D2's class skill tab prefixes: +1 to +3 to one of the class's trees, for every class's three trees. */
function treeAffixes(): Affix[] {
  return (Object.keys(CLASS_TREES) as ClassName[]).flatMap((cls) =>
    SKILL_PAGES.flatMap((page) => {
      const tree = CLASS_TREES[cls].trees[page - 1];
      const rows = affixRows(tree.on);
      return tree.affixes.map((name, i) => ({
        name,
        kind: 'prefix' as const,
        stat: treeStat(cls, page),
        min: i + 1,
        max: i + 1,
        level: TREE_TIER_LEVELS[i],
        rows,
        req: rows.map(() => TREE_TIER_REQS[i]),
        cls,
      }));
    }),
  );
}

/** One property of an automagic row: D2 stats ("stat" or "stat:param") all set to one roll from min to max. */
interface AutoProp {
  stats: string[];
  min: number;
  max: number;
}
/**
 * An automagic.txt row: the affix level it needs (level), the character level it asks (levelreq, HOR-451), its weight
 * among its group's (frequency), its properties; a blank rare column, magic and normal items only (HOR-1021).
 */
interface AutoRow {
  level: number;
  req: number;
  frequency: number;
  props: AutoProp[];
  magicOnly?: true;
}
const prop = (stats: string, min: number, max = min): AutoProp => ({ stats: stats.split(','), min, max });
const autoRow = (level: number, req: number, frequency: number, ...props: AutoProp[]): AutoRow => ({ level, req, frequency, props });
/** The row with a blank rare column: automagic.txt's Archer's, of the Colossus, Great Wyrm's, Chromatic, of Anthrax. */
const magicOnlyRow = (row: AutoRow): AutoRow => ({ ...row, magicOnly: true });
/**
 * "+1 to +3 to a skill tab": Fletcher's, Bowyer's and Archer's (or Harpoonist's...) at affix levels 1, 40 and 60,
 * asking 15, 30 and 45; the +3 (Archer's, Athlete's, Lancer's) on magic items only.
 */
const tabRows = (tab: number) =>
  [1, 2, 3].map((n) => {
    const row = autoRow([1, 40, 60][n - 1], [15, 30, 45][n - 1], 4 - n, prop(`item_addskill_tab:${tab}`, n));
    return n === 3 ? magicOnlyRow(row) : row;
  });
const RESIST_ALL = 'fireresist,coldresist,lightresist,poisonresist';
const ENHANCED_DAMAGE = 'item_maxdamage_percent,item_mindamage_percent';
// automagic.txt group 305: mod1code pois-min, mod2code pois-max, mod3code pois-len, each with mod min = mod max, which
// set poisonmindam, poisonmaxdam and poisonlength (Properties.txt func1 1).
const poison = (level: number, req: number, frequency: number, min: number, max: number, length: number) =>
  autoRow(level, req, frequency, prop('poisonmindam', min), prop('poisonmaxdam', max), prop('poisonlength', length));

/**
 * D2's automagic.txt: the mod a class base comes with whatever its rarity, from the group its weapons.txt / armor.txt
 * "auto prefix" names, here by the bases' item type: the Amazon's bows +1 to +3 to Bow and Crossbow Skills (group 300),
 * her spears and javelins to Javelin and Spear Skills (302), orbs life or mana (303), auric shields all resistances or
 * Attack Rating with Enhanced Damage (304), voodoo heads poison damage (305). Its numbers are D2's, which do here what
 * a unique's do (itemStats.ts statMods).
 */
const AUTOMAGIC: Record<string, AutoRow[]> = {
  abow: tabRows(0),
  aspe: tabRows(2),
  ajav: tabRows(2),
  orb: [
    // Of the Colossus (75) and Great Wyrm's (67): magic only.
    ...([[1, 3, 6, 1, 5], [11, 8, 5, 6, 10], [27, 20, 4, 11, 20], [43, 35, 3, 21, 30], [59, 51, 2, 31, 40], [75, 67, 1, 41, 60]] as const).map(([lvl, req, f, min, max]) =>
      lvl === 75 ? magicOnlyRow(autoRow(lvl, req, f, prop('maxhp', min, max))) : autoRow(lvl, req, f, prop('maxhp', min, max)),
    ),
    ...([[3, 2, 4, 1, 5], [12, 9, 3, 5, 10], [23, 16, 2, 11, 20], [34, 26, 2, 21, 30], [45, 37, 1, 31, 40], [56, 48, 1, 41, 60], [67, 59, 1, 61, 80]] as const).map(
      ([lvl, req, f, min, max]) => (lvl === 67 ? magicOnlyRow(autoRow(lvl, req, f, prop('maxmana', min, max))) : autoRow(lvl, req, f, prop('maxmana', min, max))),
    ),
  ],
  ashd: [
    // Chromatic (50): magic only.
    ...([[1, 3, 8, 5, 10], [18, 13, 7, 8, 15], [28, 21, 6, 16, 30], [39, 31, 5, 25, 35], [50, 42, 4, 35, 45]] as const).map(([lvl, req, f, min, max]) =>
      lvl === 50 ? magicOnlyRow(autoRow(lvl, req, f, prop(RESIST_ALL, min, max))) : autoRow(lvl, req, f, prop(RESIST_ALL, min, max)),
    ),
    ...([[10, 5, 3, 15, 30, 10, 20], [18, 13, 3, 31, 60, 21, 30], [30, 23, 2, 61, 80, 31, 40], [42, 34, 2, 81, 100, 41, 50], [50, 42, 2, 101, 121, 51, 65]] as const).map(
      ([lvl, req, f, ar, arMax, ed, edMax]) => autoRow(lvl, req, f, prop('tohit', ar, arMax), prop(ENHANCED_DAMAGE, ed, edMax)),
    ),
  ],
  // Of Anthrax (33): magic only.
  head: [poison(1, 3, 3, 8, 24, 75), poison(15, 11, 2, 16, 48, 75), poison(25, 18, 2, 32, 72, 100), magicOnlyRow(poison(33, 25, 2, 64, 128, 100))],
  // The Warlock's grimoires, in his playtest alone (HOR-4429): D2R's automagic.txt group 306, of Shadows to of
  // Nightmares (magic damage) and of Ember to of Inferno (fire damage); the level-33 two on magic items only.
  ...(warlockInstalled && {
    grim: [
      // dmg-mag sets the minimum and the maximum, each fixed (properties.txt functions 15 and 16), as fire's two.
      ...([[1, 3, 3, 3, 5], [15, 11, 2, 6, 10], [25, 18, 2, 11, 20], [33, 25, 2, 21, 30]] as const).map(([lvl, req, f, min, max]) => {
        const row = autoRow(lvl, req, f, prop('magicmindam', min), prop('magicmaxdam', max));
        return lvl === 33 ? magicOnlyRow(row) : row;
      }),
      ...([[1, 3, 3, 3, 8], [15, 11, 2, 5, 16], [25, 18, 2, 8, 18], [33, 25, 2, 16, 32]] as const).map(([lvl, req, f, min, max]) => {
        const row = autoRow(lvl, req, f, prop('firemindam', min), prop('firemaxdam', max));
        return lvl === 33 ? magicOnlyRow(row) : row;
      }),
    ],
  }),
};

/**
 * The automagic mod `base` comes with at item level `ilvl`, as mods flagged `auto`; none if it has no group. D2 rolls
 * it as an affix within the base's group (D2MOO ITEMS_RollMagicAffixesNew, HOR-1021): its rows up to the base's affix
 * level (affixLevel), not the item level; on a rare (`rare`) none with a blank rare column; weighed as affixes are
 * (rowWeight: level × frequency on an orb).
 */
function automagic(base: Base, ilvl: number, rare: boolean): Mod[] {
  const alvl = affixLevel(base, ilvl);
  const rows = (AUTOMAGIC[base.itype] ?? []).filter((row) => row.level <= alvl && !(rare && row.magicOnly));
  if (rows.length === 0) return [];
  return autoMods(weighted(rows.map((row): [AutoRow, number] => [row, rowWeight(base, row)])));
}

/**
 * An automagic row's properties rolled, as the mods flagged `auto` that their D2 stats make (itemStats.ts statMods); `at`
 * the low or high end of every roll instead (automagicReq).
 */
function autoMods(row: AutoRow, at?: 'min' | 'max'): Mod[] {
  const stats = row.props.flatMap(({ stats, min, max }) => {
    const value = at ? (at === 'min' ? min : max) : min + Math.floor(simRandom() * (max - min + 1));
    return stats.map((name): ItemStat => {
      const [stat, param] = name.split(':');
      return { stat, value, ...(param !== undefined && { param: Number(param) }) };
    });
  });
  return statMods(stats).map((mod) => ({ ...mod, auto: true }));
}

/** D2's StaffMods tiers (HOR-5878): the most item level of each, the fifth above them all. */
const STAFF_TIERS = [11, 18, 24, 36];
/** D2 draws a class's skills in blocks of five of skills.txt's order, one block a tier. */
const STAFF_TIER_SIZE = 5;
/** How many times D2 draws a skill its weapon type allows and the item hasn't yet, before it keeps the last drawn. */
const STAFF_TRIES = 6;
/** The most skills StaffMods give one item. */
export const MAX_STAFF_MODS = 3;
/** The most +N StaffMods give one skill. */
export const STAFF_MOST = 3;

/**
 * D2's StaffMods (HOR-5878): the +1 to +3 to single skills a class base rolls on a normal, magic or rare drop, and on
 * the normal item a runeword's runes go in (no unique or set item), from the class itemtypes.txt names for its type
 * (staffSkills: a sceptre's are the Paladin's, a Primal Helm's the Barbarian's), as D2 1.14d rolls them: no skill 31
 * times in 100, one 40, two 20, three 9. Each comes from a block of five of the class's skills in skills.txt's order
 * (roughly its required levels: the Barbarian's six level-1 skills put Taunt in the third), the block of the item
 * level's tier (STAFF_TIERS) 50 times in 100, the one above 19, one below 20 and two below 11, never below the first;
 * drawn up to STAFF_TRIES times for one the base's type allows (Leap Attack asks a melee weapon) and the item hasn't
 * yet, else the last drawn, so a helm's Leap Attack is rare but D2's too. Each is +1 60 times in 100, +2 30 and +3 10;
 * one drawn twice keeps its later number, as D2 sets it again. Mods flagged `staff`; a skill no kit of this game's has
 * is drawn but gives none.
 */
function staffMods(base: Base, ilvl: number): Mod[] {
  const skills = staffSkills(base.itype);
  if (skills.length === 0) return [];
  const d100 = () => Math.floor(simRandom() * 100);
  const n = d100();
  const count = n > 90 ? 3 : n > 70 ? 2 : n > 30 ? 1 : 0;
  const found = STAFF_TIERS.findIndex((most) => ilvl <= most);
  const tier = found < 0 ? STAFF_TIERS.length + 1 : found + 1;
  const drawn: number[] = [];
  const levels = new Map<number, number>();
  for (let i = 0; i < count; i++) {
    const t = d100();
    const step = Math.max(1, t > 80 ? tier + 1 : t > 30 ? tier : t > 10 ? tier - 1 : tier - 2);
    let id = -1;
    for (let tries = 0; tries < STAFF_TRIES; tries++) {
      const skill = skills[STAFF_TIER_SIZE * (step - 1) + Math.floor(simRandom() * STAFF_TIER_SIZE)];
      if (!skill) continue;
      id = skill.id;
      if ((!skill.itype || isItemType(base.itype, skill.itype)) && !drawn.includes(id)) {
        drawn.push(id);
        break;
      }
    }
    const v = d100();
    if (id >= 0) levels.set(id, v >= 90 ? 3 : v >= 60 ? 2 : 1);
  }
  return statMods([...levels].map(([param, value]): ItemStat => ({ stat: 'item_singleskill', value, param }))).map((mod) => ({ ...mod, staff: true }));
}

/** Each StaffMods class's skills (staffSkills) by the stat each makes here (HOR-5878), for the tables they came with. */
const STAFF_STATS = new WeakMap<readonly object[], ReadonlyMap<string, number>>();

/** `base`'s StaffMods skills by the stat each makes here (HOR-5878): its class's skills a kit here has. None without the tables. */
function staffStatsOf(base: Base): ReadonlyMap<string, number> {
  const skills = staffSkills(base.itype);
  let stats = STAFF_STATS.get(skills);
  if (!stats) {
    stats = new Map(skills.flatMap((skill) => statMods([{ stat: 'item_singleskill', value: 1, param: skill.id }]).map((mod): [string, number] => [mod.stat, skill.id])));
    STAFF_STATS.set(skills, stats);
  }
  return stats;
}

/** The D2 skill (skills.txt Id) a StaffMods mod on `base` raises (HOR-5878), or undefined. */
function staffSkillOf(mod: Mod, base: Base): number | undefined {
  return staffStatsOf(base).get(mod.stat);
}

/** A StaffMods mod's line (HOR-5878) as D2 words its single skill, with the class it's for; null without the tables. */
function staffLine(mod: Mod, base: Base, clvl: number) {
  const param = staffSkillOf(mod, base);
  return param === undefined ? null : (describeStats([{ stat: 'item_singleskill', value: mod.value, param }], clvl)[0] ?? null);
}

/** An item's StaffMods (HOR-5878) as the D2 stats they came from, for its box and its Required Level. */
function staffStats(item: Item, base: Base): ItemStat[] {
  return item.mods.flatMap((mod): ItemStat[] => {
    const param = mod.staff ? staffSkillOf(mod, base) : undefined;
    return param === undefined ? [] : [{ stat: 'item_singleskill', value: mod.value, param }];
  });
}


interface UniqueDef {
  name: string;
  base: string;
  /** uniqueitems.txt lvl: the item level a drop needs to be this unique, as in D2 (see itemLevelAt). */
  lvl: number;
  /** uniqueitems.txt's `ethereal` property: it always drops ethereal, its base damage half again (etherealDamage). */
  ethereal?: true;
}

const u = (name: string, base: string, lvl: number, ethereal = false): UniqueDef => ({ name, base, lvl, ...(ethereal && { ethereal: true as const }) });

/**
 * D2's uniques (uniqueitems.txt), by their D2 names (the string tables', not the index's: "Rogue's Bow", not
 * "Piercerib"), each on its own D2 base. Each drops with all its D2 properties, rolled in D2's ranges from
 * itemstats.json (itemStats.ts), and does in this game what those stats can do here (itemStats.ts EFFECTS):
 * - +All Skills, +Fire Skills, +<tree>, +<Class> Skill Levels as they are, and +N to one skill on that skill where the
 *   class's kit has it as an active skill.
 * - Strength, Dexterity, Vitality and Energy as attribute points, Life (and per character level), Replenish Life ÷3.
 * - Faster Cast Rate and Faster Run/Walk as they are; Increased Attack Speed as half its Faster Cast Rate, since
 *   attacks here are skills on the same cooldowns.
 * - Enhanced Damage (on anything but a caster's orb, wand or staff, where D2's doesn't touch spells) as 0.4× Attack
 *   Damage; flat damage of any element, on any gear, adds its average to the weapon's (gearTotals); +% to an element's
 *   skill damage and -% to enemy resistance as that element's mastery.
 * - Defense and Damage Reduced as Damage Reduction: Enhanced Defense ÷40, Defense ÷60, "by N%" as is, "by N" ÷3.
 * - Resistances (and their maximums) against that element's hits; Attacker Takes Damage on melee attackers.
 * - Deadly Strike as critical strike chance, Attack Rating too (as Blessed Aim's), Crushing Blow, Open Wounds, Life
 *   Stolen, Piercing Attack, +% Damage to Undead and Demons, Life after each Kill (and each Demon Kill), Cannot Be
 *   Frozen, Half Freeze Duration, Poison Length Reduced, Gold and Magic Find.
 * - Since HOR-171: Light Radius on the hero's light; a shield's block (Increased Chance of Blocking, Faster Block Rate)
 *   by D2's formula; Fire, Cold and Lightning Absorb; Magic Damage Reduced; Defense vs. Missile; what a blow does to a
 *   monster (blind, freeze, slow, flee, knockback, Ignore Target's Defense, -% Target Defense, -N to Monster Defense
 *   per Hit, Prevent Monster Heal),
 *   Slain Monsters Rest in Peace, Attack Rating against Undead and Demons as crit chance against them; Fires Magic and
 *   Explosive Arrows on the Amazon's plain Attack, as D2's (HOR-5935: not her bow skills); mana as shorter cooldowns;
 *   procs, charges and auras on whichever kit has the skill (gearSkills.ts), and a passive that's a timed spell in D2
 *   (Enchant, Venom, Fade, Lower Resist) for D2's length (HOR-1028).
 * - Since HOR-1019, what HOR-866's uniques brought: Strength, Dexterity, Enhanced Maximum Damage, Damage to Undead,
 *   Extra Gold and Attack Rating against Undead and Demons a level; Increase Maximum Life as a share of her own life;
 *   Experience Gained; Defense vs. Melee; a proc on a kill.
 * - Since HOR-1367, Faster Hit Recovery on the hero's get-hit, as a charm's.
 * What's left (requirements, quantity, durability) has no counterpart and reads greyed; stamina is life regeneration
 * (HOR-5223).
 * So does Tomb Reaver's Reanimate As (HOR-1064): D2 raises the slain as a Returned under the hero's command (itemevent
 * kill, itemeventfunc 31), and there's no minion of any class's own for it yet (HOR-1560).
 * Without itemstats.json a unique has only its base's own stat.
 */
const UNIQUES: UniqueDef[] = [
  // Anyone's armour and jewellery.
  u("Pelta Lunata", "Buckler", 3),
  u("Biggin's Bonnet", "Cap", 4),
  u("Hotspur", "Boots", 7),
  u("The Hand of Broc", "Leather Gloves", 7),
  u("Nagelring", "Ring", 10),
  u("Greyform", "Quilted Armor", 10),
  u("Bloodfist", "Heavy Gloves", 12),
  u("Gorefoot", "Heavy Boots", 12),
  u("Umbral Disk", "Small Shield", 12),
  u("Blinkbat's Form", "Leather Armor", 16),
  u("Stormguild", "Large Shield", 18),
  u("Treads of Cthon", "Chain Boots", 20),
  u("Tarnhelm", "Skull Cap", 20),
  u("Chance Guards", "Chain Gloves", 20),
  u("The Eye of Etlich", "Amulet", 20),
  u("Manald Heal", "Ring", 20),
  u("Sparking Mail", "Chain Mail", 23),
  u("Steelclash", "Kite Shield", 23),
  u("The Face of Horror", "Mask", 27),
  u("Magefist", "Light Gauntlets", 31),
  u("The Mahim-Oak Curio", "Amulet", 34),
  u("Goldwrap", "Heavy Belt", 36),
  u("Skin of the Vipermagi", "Serpentskin Armor", 37),
  u("The Stone of Jordan", "Ring", 39),
  u("Stealskull", "Casque", 43),
  u("Lidless Wall", "Grim Shield", 49),
  u("War Traveler", "Battle Boots", 50),
  u("Dwarf Star", "Ring", 53),
  u("Raven Frost", "Ring", 53),
  u("Saracen's Chance", "Amulet", 55),
  u("The Cat's Eye", "Amulet", 58),
  u("Que-Hegan's Wisdom", "Mage Plate", 59),
  u("Bul-Kathos' Wedding Band", "Ring", 66),
  u("Harlequin Crest", "Shako", 69),
  u("The Rising Sun", "Amulet", 73),
  u("Highlord's Wrath", "Amulet", 73),
  u("Seraph's Hymn", "Amulet", 73),
  u("Nature's Peace", "Ring", 77),
  u("Mara's Kaleidoscope", "Amulet", 80),
  u("Ormus' Robes", "Dusk Shroud", 83),
  u("Wisp Projector", "Ring", 84),
  u("Metalgrid", "Amulet", 85),
  u("Arachnid Mesh", "Spiderweb Sash", 87),
  u("Griffon's Eye", "Diadem", 84),
  u("Kira's Guardian", "Tiara", 85),
  // Staves: anyone's weapon, with the Sorceress's skills.
  u("Bane Ash", "Short Staff", 7),
  u("Spire of Lazarus", "Gnarled Staff", 24),
  u("The Salamander", "Battle Staff", 28),
  u("The Iron Jang Bong", "War Staff", 38),
  // Amazon: bows and javelins.
  u("Pluckeye", "Short Bow", 10),
  u("Witherstring", "Hunter's Bow", 18),
  u("Raven Claw", "Long Bow", 20),
  u("Rogue's Bow", "Composite Bow", 27),
  u("Stormstrike", "Short Battle Bow", 34),
  u("Hellclap", "Short War Bow", 36),
  u("Blastbark", "Long War Bow", 38),
  u("Lycander's Aim", "Ceremonial Bow", 50),
  u("Titan's Revenge", "Ceremonial Javelin", 50),
  u("Thunderstroke", "Matriarchal Javelin", 77),
  u("Lycander's Flank", "Ceremonial Pike", 50),
  u("Stoneraven", "Matriarchal Spear", 72),
  u("Blood Raven's Charge", "Matriarchal Bow", 79),
  // Sorceress: orbs.
  u("The Oculus", "Swirling Crystal", 50),
  u("Eschuta's Temper", "Eldritch Orb", 80),
  u("Death's Fathom", "Dimensional Shard", 81),
  // Necromancer: wands and voodoo heads.
  u("Torch of Iro", "Wand", 7),
  u("Maelstrom", "Yew Wand", 19),
  u("Gravenspine", "Bone Wand", 27),
  u("Ume's Lament", "Grim Wand", 38),
  u("Blackhand Key", "Grave Wand", 49),
  u("Homunculus", "Hierophant Trophy", 50),
  u("Death's Web", "Unearthed Wand", 74),
  u("Suicide Branch", "Burnt Wand", 41),
  u("Carin Shard", "Petrified Wand", 43),
  u("Arm of King Leoric", "Tomb Wand", 44),
  u("Darkforce Spawn", "Bloodlord Skull", 72),
  u("Boneflame", "Succubus Skull", 80),
  u("Boneshade", "Lich Wand", 84),
  // Paladin (and the Druid's maces): scepters, maces and auric shields.
  u("Felloak", "Club", 4),
  u("Knell Striker", "Scepter", 7),
  u("Crushflange", "Mace", 12),
  u("Bloodrise", "Morning Star", 20),
  u("Rusthandle", "Grand Scepter", 23),
  u("The General's Tan Do Li Ga", "Flail", 28),
  u("Stormeye", "War Scepter", 31),
  u("Ironstone", "War Hammer", 36),
  u("Hand of Blessed Light", "Divine Scepter", 50),
  u("Herald of Zakarum", "Gilded Shield", 50),
  u("Baranar's Star", "Devil Star", 70),
  u("Zakarum's Hand", "Rune Scepter", 45),
  u("The Fetid Sprinkler", "Holy Water Sprinkler", 46),
  u("Astreon's Iron Ward", "Caduceus", 68),
  u("Heaven's Light", "Mighty Scepter", 69),
  u("The Redeemer", "Mighty Scepter", 80),
  u("Dragonscale", "Zakarum Shield", 84),
  u("Alma Negra", "Sacred Rondache", 85),
  // Barbarian: swords, axes and primal helms.
  u("Rixot's Keen", "Short Sword", 3),
  u("The Gnasher", "Hand Axe", 7),
  u("Blood Crescent", "Scimitar", 10),
  u("Axe of Fechmar", "Large Axe", 11),
  u("Deathspade", "Axe", 12),
  u("Shadowfang", "Two-Handed Sword", 16),
  u("Bladebone", "Double Axe", 20),
  u("Griswold's Edge", "Broad Sword", 23),
  u("Soulflay", "Claymore", 26),
  u("The Chieftain", "Battle Axe", 26),
  u("Hellplague", "Long Sword", 30),
  u("Kinemil's Awl", "Giant Sword", 31),
  u("Brainhew", "Great Axe", 34),
  u("Rakescar", "War Axe", 36),
  u("Culwen's Point", "War Sword", 39),
  u("Humongous", "Giant Axe", 39),
  u("The Patriarch", "Great Sword", 39),
  u("Arreat's Face", "Slayer Guard", 50),
  u("The Scalper", "Francisca", 65),
  u("Lightsabre", "Phase Blade", 66),
  u("Death Cleaver", "Berserker Axe", 78),
  u("Azurewrath", "Phase Blade", 87),
  u("Demonhorn's Edge", "Destroyer Helm", 69),
  u("Wolfhowl", "Fury Visor", 85),
  u("Halaberd's Reign", "Conqueror Crown", 85),
  // Druid: pelts.
  u("Jalal's Mane", "Totemic Mask", 50),
  u("Ravenlore", "Sky Spirit", 82),
  u("Cerebus' Bite", "Blood Spirit", 71),
  u("Spirit Keeper", "Earth Spirit", 75),
  // Assassin: claws.
  u("Bartuc's Cut-Throat", "Greater Talons", 50),
  u("Jade Talon", "Wrist Sword", 74),
  u("Firelizard's Talons", "Feral Claws", 75),
  u("Shadow Killer", "Battle Cestus", 85, true),
  // HOR-351: uniqueitems.txt's enabled uniques on HOR-259's bases, all 60, after the others so the uniques before keep
  // their looks and their order. Anyone's armour.
  u("Twitchthroe", "Studded Leather", 22),
  u("Iceblink", "Splint Mail", 30),
  u("Rockfleece", "Field Plate", 38),
  u("Iron Pelt", "Trellised Armor", 41),
  u("Skullder's Ire", "Russet Armor", 50),
  u("Toothrow", "Sharktooth Armor", 56),
  u("Leviathan", "Kraken Shell", 73),
  u("Arkaine's Valor", "Balrog Skin", 85),
  u("The Gladiator's Bane", "Wire Fleece", 85),
  u("Howltusk", "Great Helm", 34),
  u("Undead Crown", "Crown", 39),
  u("Valkyrie Wing", "Winged Helm", 52),
  u("Crown of Thieves", "Grand Crown", 57),
  u("Nightwing's Veil", "Spired Helm", 75),
  u("Veil of Steel", "Spired Helm", 77),
  u("Crown of Ages", "Corona", 86),
  u("Bverrit Keep", "Tower Shield", 26),
  u("The Ward", "Gothic Shield", 35),
  u("Gerke's Sanctuary", "Pavise", 52),
  u("Radament's Sphere", "Ancient Shield", 58),
  u("Spirit Ward", "Ward", 76),
  u("Medusa's Gaze", "Aegis", 84),
  u("Frostburn", "Gauntlets", 39),
  u("Hellmouth", "War Gauntlets", 55),
  u("Steelrend", "Ogre Gauntlets", 78),
  u("Snakecord", "Light Belt", 16),
  u("Nightsmoke", "Belt", 27),
  u("Bladebuckle", "Plated Belt", 39),
  u("Razortail", "Sharkskin Belt", 39),
  u("Gloom's Trap", "Mesh Belt", 45),
  u("Thundergod's Vigor", "War Belt", 55),
  u("Nosferatu's Coil", "Vampirefang Belt", 68),
  u("Verdungo's Hearty Cord", "Mithril Coil", 71),
  u("Tearhaunch", "Greaves", 39),
  u("Gore Rider", "War Boots", 55),
  u("Shadow Dancer", "Myrmidon Greaves", 79),
  // Crossbows (the Amazon's).
  u("Leadcrow", "Light Crossbow", 12),
  u("Hellcast", "Heavy Crossbow", 36),
  u("Langer Briser", "Arbalest", 40),
  u("Buriza-Do Kyanon", "Ballista", 59),
  u("Hellrack", "Colossus Crossbow", 84),
  // Spears (the Amazon's and the Barbarian's), throwing spears (the Amazon's) and polearms (the Barbarian's).
  u("The Dragon Chang", "Spear", 11),
  u("The Tannr Gorerod", "Pike", 36),
  u("The Impaler", "War Spear", 39),
  u("Spire of Honor", "Lance", 47),
  u("Steel Pillar", "War Pike", 77),
  u("Arioc's Needle", "Hyperion Spear", 85),
  u("Gargoyle's Bite", "Winged Harpoon", 78),
  u("Dimoak's Hew", "Bardiche", 11),
  u("Woestave", "Halberd", 38),
  u("The Meat Scraper", "Lochaber Axe", 49),
  u("Husoldal Evo", "Bec-de-Corbin", 52),
  u("Bonehew", "Ogre Axe", 72),
  // Daggers and throwing knives (the Necromancer's).
  u("Gull", "Dagger", 6),
  u("Spectral Shard", "Blade", 34),
  u("Spineripper", "Poignard", 40),
  u("Stormspike", "Stiletto", 49),
  u("Deathbit", "Battle Dart", 52),
  u("Wizardspike", "Bone Knife", 69),
  u("Ghostflame", "Legend Spike", 70, true),
  // HOR-866: the rest of uniqueitems.txt's enabled uniques (1.14d), all but the charms (last: Gheed's Fortune since HOR-1367, the ubers' two since HOR-6135) and Rainbow Facet
  // (tests/uniquesCoverage.test.ts), in its row order, after the others so the uniques before keep their looks and
  // their order. On normal bases.
  u("Skull Splitter", "Military Pick", 28),
  u("Goreshovel", "Broad Axe", 19),
  u("Stoutnail", "Spiked Club", 7),
  u("Bonesnap", "Maul", 32),
  u("Steeldriver", "Great Maul", 39),
  u("Skewer of Krintiz", "Sabre", 14),
  u("Gleamscythe", "Falchion", 18),
  u("Blacktongue", "Bastard Sword", 35),
  u("Ripsaw", "Flamberge", 35),
  u("The Diggler", "Dirk", 15),
  u("The Jade Tan Do", "Kris", 26),
  u("Razortine", "Trident", 16),
  u("Bloodthief", "Brandistock", 23),
  u("Lance of Yaggai", "Spetum", 30),
  u("Steelgoad", "Voulge", 19),
  u("Soul Harvest", "Scythe", 26),
  u("The Battlebranch", "Poleaxe", 34),
  u("The Grim Reaper", "War Scythe", 39),
  u("Serpent Lord", "Long Staff", 12),
  u("Wizendraw", "Long Battle Bow", 35),
  u("Ichorsting", "Crossbow", 24),
  u("Doomslinger", "Repeating Crossbow", 38),
  u("Coif of Glory", "Helm", 19),
  u("Duskdeep", "Full Helm", 23),
  u("Wormskull", "Bone Helm", 28),
  u("The Centurion", "Hard Leather Armor", 19),
  u("Darkglow", "Ring Mail", 19),
  u("Hawkmail", "Scale Mail", 20),
  u("Venom Ward", "Breast Plate", 27),
  u("Boneflesh", "Plate Mail", 35),
  u("Rattlecage", "Gothic Plate", 39),
  u("Goldskin", "Full Plate Mail", 38),
  u("Silks of the Victor", "Ancient Armor", 38),
  u("Heavenly Garb", "Light Plate", 39),
  u("Wall of the Eyeless", "Bone Shield", 27),
  u("Swordback Hold", "Spiked Shield", 20),
  u("Goblin Toe", "Light Plated Boots", 30),
  u("Lenymo", "Sash", 10),
  u("Nokozan Relic", "Amulet", 14),
  // On exceptional bases.
  u("Coldkill", "Hatchet", 44),
  u("Butcher's Pupil", "Cleaver", 47),
  u("Islestrike", "Twin Axe", 51),
  u("Pompeii's Wrath", "Crowbill", 53),
  u("Guardian Naga", "Naga", 56),
  u("Warlord's Trust", "Military Axe", 43),
  u("Spellsteel", "Bearded Axe", 47),
  u("Stormrider", "Tabar", 49),
  u("Boneslayer Blade", "Gothic Axe", 50),
  u("The Minotaur", "Ancient Axe", 53),
  u("Dark Clan Crusher", "Cudgel", 42),
  u("Fleshrender", "Barbed Club", 46),
  u("Sureshrill Frost", "Flanged Mace", 47),
  u("Moonfall", "Jagged Star", 50),
  u("Baezil's Vortex", "Knout", 53),
  u("Earthshaker", "Battle Hammer", 51),
  u("Bloodtree Stump", "War Club", 56),
  u("The Gavel of Pain", "Martel de Fer", 53),
  u("Bloodletter", "Gladius", 38),
  u("Coldsteel Eye", "Cutlass", 39),
  u("Hexfire", "Shamshir", 41),
  u("Blade of Ali Baba", "Tulwar", 43),
  u("Ginther's Rift", "Dimensional Blade", 45),
  u("Headstriker", "Battle Sword", 47),
  u("Plague Bearer", "Rune Sword", 49),
  u("The Atlantean", "Ancient Sword", 50),
  u("Crainte Vomir", "Espandon", 50),
  u("Bing Sz Wang", "Dacian Falx", 51),
  u("The Vile Husk", "Tusk Sword", 52),
  u("Cloudcrack", "Gothic Sword", 53),
  u("Todesfaelle Flamme", "Zweihander", 54),
  u("Swordguard", "Executioner Sword", 55),
  u("Heart Carver", "Rondel", 44),
  u("Blackbog's Sharp", "Cinquedeas", 46),
  u("Kelpie Snare", "Fuscina", 41),
  u("Soulfeast Tine", "War Fork", 43),
  u("Hone Sundan", "Yari", 45),
  u("Blackleach Blade", "Bill", 50),
  u("Athena's Wrath", "Battle Scythe", 50),
  u("Pierre Tombale Couant", "Partizan", 51),
  u("Grim's Burning Dead", "Grim Scythe", 52),
  u("Razorswitch", "Jo Staff", 36),
  u("Ribcracker", "Quarterstaff", 39),
  u("Chromatic Ire", "Cedar Staff", 43),
  u("Warpspear", "Gothic Staff", 47),
  u("Skull Collector", "Rune Staff", 49),
  u("Skystrike", "Edge Bow", 36),
  u("Riphook", "Razor Bow", 39),
  u("Kuko Shakaku", "Cedar Bow", 41),
  u("Endlesshail", "Double Bow", 44),
  u("Witchwild String", "Short Siege Bow", 47),
  u("Cliffkiller", "Large Siege Bow", 49),
  u("Magewrath", "Rune Bow", 51),
  u("Goldstrike Arch", "Gothic Bow", 54),
  u("Pus Spitter", "Siege Crossbow", 44),
  u("Demon Machine", "Chu-Ko-Nu", 57),
  u("Peasant Crown", "War Hat", 36),
  u("Rockstopper", "Sallet", 39),
  u("Darksight Helm", "Basinet", 46),
  u("Blackhorn's Face", "Death Mask", 49),
  u("Vampire Gaze", "Grim Helm", 49),
  u("The Spirit Shroud", "Ghost Armor", 36),
  u("Skin of the Flayed One", "Demonhide Armor", 39),
  u("Spirit Forge", "Linked Mail", 43),
  u("Crow Caw", "Tigulated Mail", 45),
  u("Shaftstop", "Mesh Armor", 46),
  u("Duriel's Shell", "Cuirass", 49),
  u("Guardian Angel", "Templar Coat", 53),
  u("Atma's Wail", "Embossed Plate", 59),
  u("Black Hades", "Chaos Armor", 61),
  u("Corpsemourn", "Ornate Plate", 63),
  u("Visceratuant", "Defender", 36),
  u("Moser's Blessed Circle", "Round Shield", 39),
  u("Stormchaser", "Scutum", 43),
  u("Tiamat's Rebuke", "Dragon Shield", 46),
  u("Lance Guard", "Barbed Shield", 43),
  u("Venom Grip", "Demonhide Gloves", 37),
  u("Gravepalm", "Sharkskin Gloves", 39),
  u("Ghoulhide", "Heavy Bracers", 44),
  u("Lava Gout", "Battle Gauntlets", 50),
  u("Infernostride", "Demonhide Boots", 37),
  u("Waterwalk", "Sharkskin Boots", 40),
  u("Silkweave", "Mesh Boots", 44),
  u("String of Ears", "Demonhide Sash", 37),
  u("Snowclash", "Battle Belt", 49),
  // On elite bases, and Lord of Destruction's rings and amulets.
  u("Blackoak Shield", "Luna", 67),
  u("Stormshield", "Monarch", 77),
  u("Hellslayer", "Decapitator", 71),
  u("Messerschmidt's Reaver", "Champion Axe", 75),
  u("Schaefer's Hammer", "Legendary Mallet", 83),
  u("The Cranium Basher", "Thunder Maul", 85),
  u("Doombringer", "Champion Sword", 75),
  u("The Grandfather", "Colossus Blade", 85),
  u("Stormspire", "Giant Thresher", 78),
  u("Eaglehorn", "Crusader Bow", 77),
  u("Windforce", "Hydra Bow", 80),
  u("Crescent Moon", "Amulet", 58),
  u("Atma's Scarab", "Amulet", 60),
  u("Bloodmoon", "Elegant Blade", 69),
  u("Djinn Slayer", "Ataghan", 73),
  u("Warshrike", "Winged Knife", 83),
  u("Gut Siphon", "Demon Crossbow", 79),
  u("Razor's Edge", "Tomahawk", 75),
  u("Demon Limb", "Tyrant Club", 71),
  u("Steel Shade", "Armet", 70),
  u("Tomb Reaver", "Cryptic Axe", 86),
  u("Fleshripper", "Fanged Knife", 76),
  u("Horizon's Tornado", "Scourge", 72),
  u("Stone Crusher", "Legendary Mallet", 76),
  u("Tyrael's Might", "Sacred Armor", 87),
  u("Soul Drainer", "Vambraces", 82),
  u("Rune Master", "Ettin Axe", 80),
  u("Executioner's Justice", "Glorious Axe", 83),
  u("Lacerator", "Winged Axe", 76),
  u("Mang Song's Lesson", "Archon Staff", 86),
  u("Viperfork", "Mancatcher", 79),
  u("Ethereal Edge", "Silver-edged Axe", 82, true),
  u("The Reaper's Toll", "Thresher", 83),
  u("Widowmaker", "Ward Bow", 73),
  u("Gimmershred", "Flying Axe", 78),
  u("Windhammer", "Ogre Maul", 76),
  u("Demon's Arch", "Balrog Spear", 76),
  u("Andariel's Visage", "Demonhead", 85),
  u("Steel Carapace", "Shadow Plate", 74),
  u("Flamebellow", "Balrog Blade", 79),
  u("Stormlash", "Scourge", 86),
  u("Spike Thorn", "Blade Barrier", 78),
  u("Dracul's Grasp", "Vampirebone Gloves", 84),
  u("Frostwind", "Cryptic Sword", 78),
  u("Templar's Might", "Sacred Armor", 82),
  u("Sandstorm Trek", "Scarabshell Boots", 72),
  u("Marrowwalk", "Boneweave Boots", 74),
  u("Carrion Wind", "Ring", 68),
  u("Giant Skull", "Bone Visage", 73),
  u("Cranebeak", "War Spike", 71),
  u("Nord's Tenderizer", "Truncheon", 76),
  u("Earth Shifter", "Thunder Maul", 77),
  u("Wraith Flight", "Ghost Glaive", 84, true),
  u("Ondal's Wisdom", "Elder Staff", 74),
  u("Head Hunter's Glory", "Troll Nest", 83),
  // HOR-1367: the one charm a monster drops. One counts at a time, as D2 lets a hero carry one (carry1, CHARMS).
  u("Gheed's Fortune", "Grand Charm", 70),
  // HOR-6135: the ubers' two, at D2's lvl 110, past any drop's item level, so no unique roll is one: Uber Tristram's
  // Hellfire Torch and the Diablo Clone's Annihilus give them (HOR-2136, HOR-406). One of each counts, as Gheed's.
  u("Hellfire Torch", "Large Charm", 110),
  u("Annihilus", "Small Charm", 110),
  // HOR-9089: ours, no D2 unique, its stats ours too (itemStats.ts OWN_UNIQUES): the Stolen Presents' reward at the
  // Christmas tree (saveActions.ts christmasTree), and past the first event a drop as rare as The Stone of Jordan, in a
  // run that drops it alone (DropOptions.horns, christmas.ts hornsDropRun). lvl as D2 sets a helm's over its level 45.
  u("Krampus's Horns", "Grim Helm", 53),
  // HOR-9177: its mercenary's twin, ours too, for twelve more stolen presents (saveActions.ts christmasTree), and past the
  // first event a drop as rare as the Horns. D2's Death Mask; lvl as the Horns'.
  u("Krampus's Mask", "Death Mask", 53),
  // HOR-9184: the Frost Grump's weapon, ours too, for twelve more stolen presents past the Mask's, and past the first
  // event a drop as rare as the helms. D2's Knout, a flail; lvl as the Horns'.
  u("Krampus's Lash", "Knout", 53),
  // HOR-9188: the Frost Grump's body armour, ours too, for twelve more stolen presents past the Lash's, and past the first
  // event a drop as rare as the others. D2's Demonhide Armor; lvl as the Horns'.
  u("Krampus's Hide", "Demonhide Armor", 53),
  // HOR-9458: D2R's new uniques that need nothing of the Warlock's, the Sunder Charms among them, on either install, as
  // D2R's runewords drop (d2rItems.ts; their rows the repo's, tools/d2r-items.ts).
  ...D2R_SHARED_UNIQUES.map((g) => u(g.name, g.base, g.lvl)),
  // HOR-4429: the Warlock's grimoire uniques, and D2R's uniques with his skills (HOR-9458), on a D2R install alone, last.
  ...(warlockInstalled ? [...GRIMOIRE_UNIQUES, ...D2R_UNIQUES].map((g) => u(g.name, g.base, g.lvl)) : []),
];

/**
 * Krampus's Horns (HOR-9089, the owner's, 4 Dec): the Stolen Presents' reward, a unique of ours, not D2's, on D2's Grim
 * Helm, the horned skull every class wears. Powerful, as he asked, in the event's gifts and frost (itemStats.ts
 * OWN_UNIQUES), its stats fixed. Rolled at KRAMPUS_HORNS_ILVL from a seed as any unique, so the legit check rolls it again.
 */
export const KRAMPUS_HORNS = "Krampus's Horns";
export const KRAMPUS_HORNS_ILVL = 85;
export function makeKrampusHorns(): Item {
  return makeUnique(UNIQUES.find((def) => def.name === KRAMPUS_HORNS)!, KRAMPUS_HORNS_ILVL, KRAMPUS_HORNS_ILVL);
}

/**
 * Krampus's Mask (HOR-9177, the owner, 6 Dec): the mercenary's Krampus helm (ownUniques.ts), the tree's for twelve more
 * stolen presents (quests.ts maskOwed). Rolled as the Horns are, at their item level.
 */
export const KRAMPUS_MASK = "Krampus's Mask";
export function makeKrampusMask(): Item {
  return makeUnique(UNIQUES.find((def) => def.name === KRAMPUS_MASK)!, KRAMPUS_HORNS_ILVL, KRAMPUS_HORNS_ILVL);
}

/**
 * Krampus's Lash (HOR-9184, the owner, 6 Dec): the Frost Grump's Krampus weapon (ownUniques.ts), the tree's for twelve
 * more stolen presents past the Mask's (quests.ts lashOwed). Rolled as the Horns are, at their item level.
 */
export const KRAMPUS_LASH = "Krampus's Lash";
export function makeKrampusLash(): Item {
  return makeUnique(UNIQUES.find((def) => def.name === KRAMPUS_LASH)!, KRAMPUS_HORNS_ILVL, KRAMPUS_HORNS_ILVL);
}

/**
 * Krampus's Hide (HOR-9188, the owner, 6 Dec): the Frost Grump's Krampus body armour (ownUniques.ts), the tree's for
 * twelve more stolen presents past the Lash's (quests.ts hideOwed). Rolled as the Horns are, at their item level.
 */
export const KRAMPUS_HIDE = "Krampus's Hide";
export function makeKrampusHide(): Item {
  return makeUnique(UNIQUES.find((def) => def.name === KRAMPUS_HIDE)!, KRAMPUS_HORNS_ILVL, KRAMPUS_HORNS_ILVL);
}

/** Krampus's gifts (HOR-9089, HOR-9177, HOR-9184, HOR-9188): the tree's, which drop only past the first event or once the Stolen Presents are done (DropOptions.horns, HOR-9455). */
const KRAMPUS_GIFTS: ReadonlySet<string> = new Set([KRAMPUS_HORNS, KRAMPUS_MASK, KRAMPUS_LASH, KRAMPUS_HIDE]);

/** The uniques a drop or a gamble picks from where it doesn't take Krampus's gifts (DropOptions.horns): every other. */
const DROPPED_UNIQUES = UNIQUES.filter((def) => !KRAMPUS_GIFTS.has(def.name));

/**
 * D2 1.14's rare names (HOR-2827): one of rareprefix.txt's first words and one of raresuffix.txt's second, each drawn
 * evenly from the rows whose item types (itype1-7) the base is, through itemtypes.txt's Equiv (isItemType), in the
 * English of D2's string tables (GhoulRI is "Ghoul", Holocaust "Armageddon"). D2 rolls them the same way, its rows for
 * a base found by ITEMMOD_CanApplyAffix; a word on two rows (Storm) comes twice as often. rareprefix.txt's Warp and Rift
 * name no type, so D2 never gives them. The lists before were the first gear commit's own, with words D2 never uses
 * (Dragon, Vengeance, Orb, Road) and D2's on types it keeps them off (Coil on belts, Mallet on sceptres).
 */
const RARE_PREFIXES: [string, string[]][] = [
  ['Beast', ['armo', 'weap', 'misc']],
  ['Eagle', ['armo', 'weap', 'misc']],
  ['Raven', ['armo', 'weap', 'misc']],
  ['Viper', ['armo', 'weap', 'misc']],
  ['Ghoul', ['armo', 'weap', 'misc']],
  ['Skull', ['armo', 'weap', 'misc']],
  ['Blood', ['armo', 'weap', 'misc']],
  ['Dread', ['armo', 'weap', 'misc']],
  ['Doom', ['armo', 'weap', 'misc']],
  ['Grim', ['armo', 'weap', 'misc']],
  ['Bone', ['armo', 'weap', 'misc']],
  ['Death', ['armo', 'weap', 'misc']],
  ['Shadow', ['armo', 'weap', 'misc']],
  ['Storm', ['armo', 'weap', 'misc']],
  ['Rune', ['armo', 'weap', 'misc']],
  ['Plague', ['armo', 'weap', 'misc']],
  ['Stone', ['armo', 'weap', 'misc']],
  ['Wraith', ['armo', 'weap', 'misc']],
  ['Spirit', ['armo', 'rod']],
  ['Storm', ['armo', 'weap']],
  ['Demon', ['armo', 'weap']],
  ['Cruel', ['armo', 'weap']],
  ['Empyrian', ['rod']],
  ['Bramble', ['armo', 'weap']],
  ['Pain', ['armo', 'weap']],
  ['Loath', ['armo', 'weap']],
  ['Glyph', ['armo', 'weap']],
  ['Imp', ['armo', 'weap']],
  ['Fiend', ['armo', 'weap']],
  ['Hailstone', ['armo', 'weap']],
  ['Gale', ['armo', 'weap']],
  ['Dire', ['armo', 'weap']],
  ['Soul', ['armo', 'weap']],
  ['Brimstone', ['armo', 'weap']],
  ['Corpse', ['armo', 'weap']],
  ['Carrion', ['armo', 'weap']],
  ['Armageddon', ['tors', 'helm', 'shld', 'swor', 'axe']],
  ['Havoc', ['armo', 'weap', 'misc']],
  ['Bitter', ['armo', 'weap', 'misc']],
  ['Entropy', ['ring', 'amul']],
  ['Chaos', ['ring', 'amul']],
  ['Order', ['ring', 'amul', 'scep']],
  ['Rule', ['rod']],
  ['Corruption', ['ring', 'amul']],
];
const RARE_SUFFIXES: [string, string[]][] = [
  ['Bite', ['swor', 'knif', 'spea', 'pole', 'axe', 'h2h']],
  ['Scratch', ['swor', 'knif', 'spea', 'pole', 'h2h']],
  ['Scalpel', ['swor', 'knif']],
  ['Fang', ['swor', 'knif', 'spea', 'pole']],
  ['Gutter', ['swor', 'knif', 'spea', 'pole']],
  ['Thirst', ['swor', 'knif', 'spea', 'pole', 'axe', 'h2h']],
  ['Razor', ['swor', 'knif', 'axe', 'h2h']],
  ['Scythe', ['swor', 'axe', 'pole']],
  ['Edge', ['swor', 'knif', 'axe']],
  ['Saw', ['swor']],
  ['Splitter', ['axe', 'mace', 'club', 'hamm']],
  ['Cleaver', ['swor', 'axe']],
  ['Sever', ['swor', 'axe']],
  ['Sunder', ['axe']],
  ['Rend', ['axe']],
  ['Mangler', ['axe', 'mace', 'club', 'hamm']],
  ['Slayer', ['axe']],
  ['Reaver', ['axe']],
  ['Spawn', ['axe', 'hamm']],
  ['Gnash', ['axe', 'club', 'hamm']],
  ['Star', ['mace', 'hamm', 'scep', 'wand']],
  ['Blow', ['mace', 'club', 'hamm', 'scep']],
  ['Smasher', ['mace', 'club', 'hamm', 'scep']],
  ['Bane', ['mace', 'scep', 'wand']],
  ['Crusher', ['mace', 'club', 'hamm', 'scep']],
  ['Breaker', ['mace', 'club', 'hamm', 'scep']],
  ['Grinder', ['mace', 'club', 'hamm', 'scep']],
  ['Crack', ['mace', 'club', 'hamm', 'scep', 'wand']],
  ['Mallet', ['hamm', 'club']],
  ['Knell', ['mace', 'club', 'scep', 'wand']],
  ['Lance', ['spea', 'pole']],
  ['Spike', ['swor', 'knif', 'spea', 'pole']],
  ['Impaler', ['swor', 'knif', 'spea', 'pole']],
  ['Skewer', ['swor', 'knif', 'spea']],
  ['Prod', ['spea', 'pole']],
  ['Scourge', ['spea', 'pole']],
  ['Wand', ['wand']],
  ['Wrack', ['spea', 'pole']],
  ['Barb', ['swor', 'knif', 'axe', 'spea', 'pole', 'h2h']],
  ['Needle', ['swor', 'knif', 'spea', 'miss']],
  ['Dart', ['spea', 'miss']],
  ['Bolt', ['miss', 'jave']],
  ['Quarrel', ['miss']],
  ['Fletch', ['miss']],
  ['Flight', ['miss', 'jave']],
  ['Nock', ['miss']],
  ['Horn', ['helm', 'miss', 'knif']],
  ['Stinger', ['swor', 'knif', 'spea', 'miss']],
  ['Quill', ['knif', 'miss']],
  ['Goad', ['spea', 'pole', 'staf']],
  ['Branch', ['spea', 'staf', 'bow']],
  ['Spire', ['staf']],
  ['Song', ['weap']],
  ['Call', ['rod']],
  ['Cry', ['rod']],
  ['Spell', ['rod']],
  ['Chant', ['rod']],
  ['Weaver', ['rod']],
  ['Gnarl', ['club', 'wand', 'staf']],
  ['Visage', ['helm']],
  ['Crest', ['helm']],
  ['Circlet', ['helm']],
  ['Veil', ['helm']],
  ['Hood', ['helm']],
  ['Mask', ['helm']],
  ['Brow', ['helm']],
  ['Casque', ['helm']],
  ['Visor', ['helm']],
  ['Cowl', ['helm']],
  ['Hide', ['tors']],
  ['Pelt', ['tors']],
  ['Carapace', ['tors']],
  ['Coat', ['tors']],
  ['Wrap', ['tors']],
  ['Suit', ['tors']],
  ['Cloak', ['tors']],
  ['Shroud', ['tors']],
  ['Jack', ['tors']],
  ['Mantle', ['tors']],
  ['Guard', ['shld']],
  ['Badge', ['shld']],
  ['Rock', ['shld']],
  ['Aegis', ['shld']],
  ['Ward', ['shld']],
  ['Tower', ['shld']],
  ['Shield', ['shld']],
  ['Wing', ['shld', 'amul']],
  ['Mark', ['shld', 'amul']],
  ['Emblem', ['shld', 'amul']],
  ['Hand', ['glov']],
  ['Fist', ['glov', 'h2h']],
  ['Claw', ['glov', 'h2h']],
  ['Clutches', ['glov']],
  ['Grip', ['glov', 'ring']],
  ['Grasp', ['glov', 'ring']],
  ['Hold', ['glov', 'ring']],
  ['Touch', ['glov', 'ring']],
  ['Finger', ['glov', 'ring']],
  ['Knuckle', ['glov']],
  ['Shank', ['boot']],
  ['Spur', ['boot']],
  ['Tread', ['boot']],
  ['Stalker', ['boot']],
  ['Greaves', ['boot']],
  ['Blazer', ['boot']],
  ['Nails', ['boot', 'spea', 'pole']],
  ['Trample', ['boot']],
  ['Brogues', ['boot']],
  ['Track', ['boot']],
  ['Slippers', ['boot']],
  ['Clasp', ['belt', 'amul']],
  ['Buckle', ['belt']],
  ['Harness', ['belt']],
  ['Lock', ['belt']],
  ['Fringe', ['belt']],
  ['Winding', ['belt']],
  ['Chain', ['belt']],
  ['Strap', ['belt']],
  ['Lash', ['belt']],
  ['Cord', ['belt']],
  ['Knot', ['ring']],
  ['Circle', ['ring']],
  ['Loop', ['ring']],
  ['Eye', ['misc']],
  ['Turn', ['ring']],
  ['Spiral', ['ring']],
  ['Coil', ['ring']],
  ['Gyre', ['ring', 'orb', 'jewl']],
  ['Band', ['ring']],
  ['Whorl', ['ring', 'orb', 'jewl']],
  ['Talisman', ['amul', 'jewl']],
  ['Heart', ['amul', 'orb', 'jewl']],
  ['Noose', ['amul']],
  ['Necklace', ['amul']],
  ['Collar', ['amul']],
  ['Beads', ['amul']],
  ['Torc', ['amul']],
  ['Gorget', ['amul']],
  ['Scarab', ['amul', 'jewl']],
  ['Wood', ['spea', 'pole', 'wand', 'staf']],
  ['Brand', ['blun']],
  ['Bludgeon', ['blun']],
  ['Cudgel', ['club', 'wand']],
  ['Loom', ['miss']],
  ['Harp', ['miss']],
  ['Master', ['ring']],
  ['Bar', ['blun', 'spea', 'pole']],
  ['Hew', ['swor', 'knif', 'axe']],
  ['Crook', ['staf']],
  ['Mar', ['swor', 'knif', 'mace', 'club', 'hamm', 'spea']],
  ['Shell', ['tors', 'helm', 'shld']],
  ['Stake', ['spea', 'pole']],
  ['Picket', ['spea', 'pole']],
  ['Pale', ['spea', 'pole']],
  ['Flange', ['tors', 'mace', 'hamm', 'scep']],
];

/** The rare words of `words` (RARE_PREFIXES, RARE_SUFFIXES) D2 gives a base of item type `itype`. */
export function rareWords(words: 'prefix' | 'suffix', itype: string) {
  return (words === 'prefix' ? RARE_PREFIXES : RARE_SUFFIXES).filter(([, types]) => types.some((type) => isItemType(itype, type))).map(([word]) => word);
}

const STAT_TEXT: Record<BaseStatId, (v: number) => string> = {
  allSkills: (v) => `+${v} to All Skills`,
  fireSkills: (v) => `+${v} to Fire Skills`,
  coldSkills: (v) => `+${v} to Cold Skills`,
  lightningSkills: (v) => `+${v} to Lightning Skills`,
  damage: (v) => `+${v}% Damage`,
  attackDamage: (v) => `+${v}% Attack Damage`,
  damageReduction: (v) => `Damage Reduced by ${v}%`,
  strength: (v) => `+${v} to Strength`,
  dexterity: (v) => `+${v} to Dexterity`,
  energy: (v) => `+${v} to Energy`,
  life: (v) => `+${v} to Life`,
  regen: (v) => `Replenish Life +${v}`,
  fcr: (v) => `+${v}% Faster Cast Rate`,
  frw: (v) => `+${v}% Faster Run/Walk`,
  goldFind: (v) => `${v}% Extra Gold from Monsters`,
  magicFind: (v) => `${v}% Better Chance of Getting Magic Items`,
  pickup: (v) => `+${v}% Pickup Radius`,
  // A unique's own lines are D2's (itemStats.ts describeStats); these only name the stats.
  vitality: (v) => `+${v} to Vitality`,
  lifePerLevel: (v) => `+${v / 8} to Life per Level`,
  fireResist: (v) => `Fire Resist +${v}%`,
  coldResist: (v) => `Cold Resist +${v}%`,
  lightningResist: (v) => `Lightning Resist +${v}%`,
  poisonResist: (v) => `Poison Resist +${v}%`,
  maxFireResist: (v) => `+${v}% to Maximum Fire Resist`,
  maxColdResist: (v) => `+${v}% to Maximum Cold Resist`,
  maxLightningResist: (v) => `+${v}% to Maximum Lightning Resist`,
  maxPoisonResist: (v) => `+${v}% to Maximum Poison Resist`,
  fireMastery: (v) => `+${v}% to Fire Skill Damage`,
  coldMastery: (v) => `+${v}% to Cold Skill Damage`,
  lightningMastery: (v) => `+${v}% to Lightning Skill Damage`,
  poisonMastery: (v) => `+${v}% to Poison Skill Damage`,
  // HOR-4663: a jewel's caster row, worded as D2 words the elements' (no D2 item has it).
  magicMastery: (v) => `+${v}% to Magic Skill Damage`,
  firePierce: (v) => `-${v}% to Enemy Fire Resistance`,
  coldPierce: (v) => `-${v}% to Enemy Cold Resistance`,
  lightningPierce: (v) => `-${v}% to Enemy Lightning Resistance`,
  poisonPierce: (v) => `-${v}% to Enemy Poison Resistance`,
  magicPierce: (v) => `-${v}% to Enemy Magic Resistance`,
  // D2's ModStr1m, as D2R words it.
  magicResist: (v) => `Magic Resist ${v >= 0 ? '+' : ''}${v}%`,
  // D2R's ModItemMon<Element>Sunder: its value is no amount the line shows.
  fireSunder: () => 'Monster Fire Immunity is Sundered',
  coldSunder: () => 'Monster Cold Immunity is Sundered',
  lightningSunder: () => 'Monster Lightning Immunity is Sundered',
  poisonSunder: () => 'Monster Poison Immunity is Sundered',
  physicalSunder: () => 'Monster Physical Immunity is Sundered',
  magicSunder: () => 'Monster Magic Immunity is Sundered',
  attackRating: (v) => `+${v}% Bonus to Attack Rating`,
  deadlyStrike: (v) => `${v}% Deadly Strike`,
  deadlyPerLevel: (v) => `${v / 8}% Deadly Strike per Level`,
  crushingBlow: (v) => `${v}% Chance of Crushing Blow`,
  openWounds: (v) => `${v}% Chance of Open Wounds`,
  lifeLeech: (v) => `${v}% Life Stolen Per Hit`,
  pierce: (v) => `${v}% Piercing Attack`,
  undeadDamage: (v) => `+${v}% Damage to Undead`,
  demonDamage: (v) => `+${v}% Damage to Demons`,
  flatDamage: (v) => `+${v} Average Damage`,
  enhancedDamage: (v) => `+${v}% Enhanced Damage`,
  minDamage: (v) => `+${v} to Minimum Damage`,
  maxDamage: (v) => `+${v} to Maximum Damage`,
  // An element's min and max read as one line, "Adds 1-5 Fire Damage" (describeItem's DAMAGE_PAIRS).
  fireMinDamage: (v) => `+${v} to Minimum Fire Damage`,
  fireMaxDamage: (v) => `+${v} to Maximum Fire Damage`,
  coldMinDamage: (v) => `+${v} to Minimum Cold Damage`,
  coldMaxDamage: (v) => `+${v} to Maximum Cold Damage`,
  lightningMinDamage: (v) => `+${v} to Minimum Lightning Damage`,
  lightningMaxDamage: (v) => `+${v} to Maximum Lightning Damage`,
  magicMinDamage: (v) => `+${v} to Minimum Magic Damage`,
  magicMaxDamage: (v) => `+${v} to Maximum Magic Damage`,
  attackSpeed: (v) => `+${v}% Increased Attack Speed`,
  manaLeech: (v) => `${v}% Mana Stolen Per Hit`,
  attackRatingPoints: (v) => `+${v} to Attack Rating`,
  // ItemStatCost.txt's descstrpos Modstr2v and ModStr1e (HOR-258).
  enhancedDefense: (v) => `+${v}% Enhanced Defense`,
  mana: (v) => `+${v} to Mana`,
  // ModStr2u and ModStr2l (HOR-313).
  damageReduced: (v) => `Damage Reduced by ${v}`,
  replenishLife: (v) => `Replenish Life +${v}`,
  // In 256ths a frame (ItemStatCost.txt's descstrpos ModStr4i, ModStr4h); describeItem writes D2's line, the dose over
  // its seconds, instead (poisonText).
  poisonMinDamage: (v) => `+${v} to Minimum Poison Damage`,
  poisonMaxDamage: (v) => `+${v} to Maximum Poison Damage`,
  thorns: (v) => `Attacker Takes Damage of ${v}`,
  lightningThorns: (v) => `Attacker Takes Lightning Damage of ${v}`,
  lifeAfterKill: (v) => `+${v} Life after each Kill`,
  lifeAfterDemonKill: (v) => `+${v} Life after each Demon Kill`,
  cannotBeFrozen: () => 'Cannot Be Frozen',
  halfFreeze: () => 'Half Freeze Duration',
  poisonLength: (v) => `Poison Length Reduced by ${v}%`,
  lightRadius: (v) => `${v >= 0 ? '+' : ''}${v} to Light Radius`,
  block: (v) => `${v}% Increased Chance of Blocking`,
  shield: () => 'Shield',
  fasterBlock: (v) => `+${v}% Faster Block Rate`,
  absorbFire: (v) => `+${v} Fire Absorb`,
  absorbCold: (v) => `+${v} Cold Absorb`,
  absorbLightning: (v) => `+${v} Lightning Absorb`,
  absorbMagic: (v) => `+${v} Magic Absorb`,
  absorbFirePercent: (v) => `Fire Absorb ${v}%`,
  absorbColdPercent: (v) => `Cold Absorb ${v}%`,
  absorbLightningPercent: (v) => `Lightning Absorb ${v}%`,
  absorbFirePerLevel: (v) => `Absorbs Fire Damage (+${v / 8} per Character Level)`,
  absorbColdPerLevel: (v) => `Absorbs Cold Damage (+${v / 8} per Character Level)`,
  absorbLightningPerLevel: (v) => `Absorbs Lightning Damage (+${v / 8} per Character Level)`,
  magicReduced: (v) => `Magic Damage Reduced by ${v}`,
  missileReduction: (v) => `Missile Damage Reduced by ${v}%`,
  meleeReduction: (v) => `Melee Damage Reduced by ${v}%`,
  lifePercent: (v) => `Increase Maximum Life ${v}%`,
  addExperience: (v) => `+${v}% to Experience Gained`,
  blindTarget: () => 'Hit Blinds Target',
  freezeTarget: (v) => `Freezes Target +${v}`,
  slowTarget: (v) => `Slows Target by ${v}%`,
  fleeTarget: (v) => `Hit Causes Monster to Flee ${v}%`,
  knockback: () => 'Knockback',
  ignoreDefense: () => "Ignore Target's Defense",
  targetDefense: (v) => `-${v}% Target Defense`,
  defensePerHit: (v) => `-${v} to Monster Defense Per Hit`,
  preventHeal: () => 'Prevent Monster Heal',
  restInPeace: () => 'Slain Monsters Rest in Peace',
  undeadAttackRating: (v) => `+${v}% Attack Rating against Undead`,
  demonAttackRating: (v) => `+${v}% Attack Rating against Demons`,
  magicArrows: () => 'Fires Magic Arrows',
  explosiveArrows: () => 'Fires Explosive Arrows or Bolts',
  manaPerLevel: (v) => `+${v / 8} to Mana per Level`,
  chargeKeep: (v) => `+${v}% chance for finishing moves to not consume charges`,
  vitalityPerLevel: (v) => `+${v / 8} to Vitality per Level`,
  maxDamagePerLevel: (v) => `+${v / 8} to Maximum Damage per Level`,
  fireMaxDamagePerLevel: (v) => `+${v / 8} to Maximum Fire Damage per Level`,
  coldMaxDamagePerLevel: (v) => `+${v / 8} to Maximum Cold Damage per Level`,
  lightningMaxDamagePerLevel: (v) => `+${v / 8} to Maximum Lightning Damage per Level`,
  defensePerLevel: (v) => `+${v / 8} Defense per Level`,
  magicFindPerLevel: (v) => `${v / 8}% Better Chance of Getting Magic Items per Level`,
  demonDamagePerLevel: (v) => `+${v / 8}% Damage to Demons per Level`,
  lightningResistPerLevel: (v) => `Lightning Resist ${v / 8}% per Level`,
  thornsPerLevel: (v) => `Attacker Takes Damage of ${v / 8} per Level`,
  attackRatingPerLevel: (v) => `+${v / 2} to Attack Rating per Level`,
  attackRatingPercentPerLevel: (v) => `+${v / 2}% Bonus to Attack Rating per Level`,
  strengthPerLevel: (v) => `+${v / 8} to Strength per Level`,
  dexterityPerLevel: (v) => `+${v / 8} to Dexterity per Level`,
  maxDamagePercentPerLevel: (v) => `+${v / 8}% Enhanced Maximum Damage per Level`,
  undeadDamagePerLevel: (v) => `+${v / 8}% Damage to Undead per Level`,
  goldFindPerLevel: (v) => `${v / 8}% Extra Gold from Monsters per Level`,
  undeadAttackRatingPerLevel: (v) => `+${v / 2} to Attack Rating against Undead per Level`,
  demonAttackRatingPerLevel: (v) => `+${v / 2} to Attack Rating against Demons per Level`,
  // ItemStatCost.txt's descstrpos ModStr1i, ModStr4p and ModStr5d (HOR-1367).
  defense: (v) => `+${v} Defense`,
  fhr: (v) => `+${v}% Faster Hit Recovery`,
  stamina: (v) => `+${v} Maximum Stamina`,
  staminaPerLevel: (v) => `+${v / 8} Maximum Stamina per Level`,
  healStamina: (v) => `Heal Stamina Plus ${v}%`,
  healStaminaPerLevel: (v) => `+${v / 8}% Heal Stamina per Level`,
  reducedPrices: (v) => `Reduces all Vendor Prices ${v}%`,
};

/** A magic affix's stats with nothing they do here, which its box reads grey as a unique's are (HOR-1367). */
const INERT_STATS = new Set<StatId>();

/** A mod's line, D2's way: "+2 to Bow and Crossbow Skills (Amazon Only)", "+2 to Amazon Skill Levels". */
function statText(stat: StatId, value: number, left?: ChargesLeft) {
  const tree = treeOfStat(stat);
  if (tree) {
    const { trees, only } = CLASS_TREES[tree.cls];
    return `+${value} to ${trees[tree.page - 1].name} ${only}`;
  }
  const cls = classOfStat(stat);
  // "(Amazon Only)" → "Amazon".
  if (cls) return `+${value} to ${CLASS_TREES[cls].only.slice(1, -' Only)'.length)} Skill Levels`;
  const skill = skillOfStat(stat);
  if (skill) return `+${value} to ${skillName(skill)}`;
  // A proc, a charge or an aura, kept with the item's stats (gearSkills.ts), in D2's words.
  const [kind, a, b, c] = stat.split(':');
  if (kind === 'proc') return procLine(`${value}% Chance to cast level ${c} ${skillName(b)} ${PROC_WORDS[a] ?? ''}`.trim(), b);
  // What's left this run first (HOR-3570), as D2's "(12/30 Charges)", of a RESTED skill's at most what a run spends
  // (gearHooks.ts runCharges, HOR-180).
  if (kind === 'charge') return `Level ${b} ${skillName(a)} (${left ? left(stat, value) : runCharges(a, value)}/${value} Charges)`;
  if (kind === 'aura') return `Level ${value} ${skillName(a)} Aura When Equipped`;
  return STAT_TEXT[stat as BaseStatId](value);
}

/**
 * A mod's line as the item box words it (`statText`), for the website's word table (tools/site/words.ts, HOR-8691):
 * null for a stat this build has no words for. Reads no game file.
 */
export function modLineText(stat: string, value: number): string | null {
  try {
    return statText(stat as StatId, value);
  } catch {
    return null;
  }
}

/** Every base stat the item box words (`STAT_TEXT`'s keys), for the website's word table. */
export const BASE_STAT_IDS: readonly string[] = Object.keys(STAT_TEXT);

const PROC_WORDS: Record<string, string> = { hit: 'on striking', attack: 'on attack', struck: 'when struck', kill: 'when you Kill an Enemy' };

/** "fireBolt" → "Fire Bolt". */
function skillName(id: string) {
  return id.replace(/^./, (c) => c.toUpperCase()).replace(/([A-Z])/g, ' $1').trim();
}

/** The kit skill a single-skill stat or an oskill raises, or null. */
function skillOfStat(stat: string) {
  return stat.startsWith('skill:') ? stat.slice('skill:'.length) : stat.startsWith('oskill:') ? stat.slice('oskill:'.length) : null;
}

/** The class a stat only works for (its +tree or +class skills), or null for everyone's. */
function statClass(stat: StatId): ClassName | null {
  return treeOfStat(stat)?.cls ?? classOfStat(stat);
}

/**
 * D2 lists an item's mods by itemstatcost.txt descpriority, highest first; these are the priorities of the D2 stats
 * each of ours stands for (+tree skills are 151, +class skills 150).
 */
const STAT_PRIORITY: Record<BaseStatId, number> = {
  allSkills: 158,
  fireSkills: 157,
  coldSkills: 157,
  lightningSkills: 157,
  frw: 148,
  fcr: 142,
  attackDamage: 129,
  damage: 129,
  damageReduction: 22,
  strength: 67,
  dexterity: 65,
  energy: 61,
  life: 59,
  regen: 56,
  goldFind: 10,
  magicFind: 8,
  pickup: 7,
  vitality: 63,
  lifePerLevel: 57,
  fireResist: 36,
  coldResist: 40,
  lightningResist: 38,
  poisonResist: 34,
  maxFireResist: 42,
  maxColdResist: 44,
  maxLightningResist: 43,
  maxPoisonResist: 41,
  fireMastery: 88,
  coldMastery: 88,
  lightningMastery: 88,
  poisonMastery: 88,
  magicMastery: 88,
  firePierce: 88,
  coldPierce: 88,
  lightningPierce: 88,
  poisonPierce: 88,
  // itemstatcost.txt descpriority: passive_mag_pierce 88, magicresist 41, the Sunders' 159.
  magicPierce: 88,
  magicResist: 41,
  fireSunder: 159,
  coldSunder: 159,
  lightningSunder: 159,
  poisonSunder: 159,
  physicalSunder: 159,
  magicSunder: 159,
  attackRating: 117,
  deadlyStrike: 85,
  deadlyPerLevel: 84,
  crushingBlow: 87,
  openWounds: 83,
  lifeLeech: 88,
  pierce: 132,
  undeadDamage: 108,
  demonDamage: 112,
  flatDamage: 126,
  // item_maxdamage_percent, mindamage, maxdamage, the elements' min and max, item_fasterattackrate, manadrainmindam.
  enhancedDamage: 129,
  minDamage: 127,
  maxDamage: 126,
  fireMinDamage: 102,
  fireMaxDamage: 101,
  coldMinDamage: 96,
  coldMaxDamage: 95,
  lightningMinDamage: 99,
  lightningMaxDamage: 98,
  magicMinDamage: 104,
  magicMaxDamage: 103,
  attackSpeed: 145,
  manaLeech: 89,
  // tohit; poisonmindam, poisonmaxdam.
  attackRatingPoints: 115,
  // item_armor_percent, maxmana.
  enhancedDefense: 74,
  mana: 55,
  // normal_damage_reduction, hpregen.
  damageReduced: 22,
  replenishLife: 56,
  poisonMinDamage: 92,
  poisonMaxDamage: 91,
  thorns: 13,
  lightningThorns: 14,
  lifeAfterKill: 16,
  lifeAfterDemonKill: 15,
  cannotBeFrozen: 20,
  halfFreeze: 19,
  poisonLength: 18,
  lightRadius: 6,
  block: 134,
  shield: 0,
  fasterBlock: 136,
  absorbFire: 27,
  absorbCold: 27,
  absorbLightning: 27,
  absorbMagic: 33,
  absorbFirePercent: 23,
  absorbColdPercent: 25,
  absorbLightningPercent: 24,
  absorbFirePerLevel: 28,
  absorbColdPerLevel: 28,
  absorbLightningPerLevel: 28,
  magicReduced: 21,
  missileReduction: 69,
  // armorclass_vs_hth, item_maxhp_percent, item_addexperience.
  meleeReduction: 70,
  lifePercent: 58,
  addExperience: 11,
  blindTarget: 80,
  freezeTarget: 78,
  slowTarget: 77,
  fleeTarget: 79,
  knockback: 76,
  ignoreDefense: 119,
  targetDefense: 118,
  defensePerHit: 75,
  preventHeal: 81,
  restInPeace: 81,
  undeadAttackRating: 106,
  demonAttackRating: 110,
  magicArrows: 131,
  explosiveArrows: 133,
  manaPerLevel: 53,
  // item_charge_noconsume, D2R's.
  chargeKeep: 157,
  // item_vitality_perlevel, item_maxdamage_perlevel, item_armor_perlevel, item_find_magic_perlevel,
  // item_damage_demon_perlevel, item_resist_ltng_perlevel, item_thorns_perlevel, item_tohit_perlevel,
  // item_tohitpercent_perlevel.
  vitalityPerLevel: 62,
  maxDamagePerLevel: 125,
  // item_fire_damagemax_perlevel, item_cold_damagemax_perlevel, item_ltng_damagemax_perlevel (HOR-174).
  fireMaxDamagePerLevel: 100,
  coldMaxDamagePerLevel: 94,
  lightningMaxDamagePerLevel: 97,
  defensePerLevel: 72,
  magicFindPerLevel: 7,
  demonDamagePerLevel: 111,
  lightningResistPerLevel: 37,
  thornsPerLevel: 12,
  attackRatingPerLevel: 114,
  attackRatingPercentPerLevel: 116,
  // item_strength_perlevel, item_dexterity_perlevel, item_maxdamage_percent_perlevel, item_damage_undead_perlevel,
  // item_find_gold_perlevel, item_tohit_undead_perlevel, item_tohit_demon_perlevel (HOR-1019).
  strengthPerLevel: 66,
  dexterityPerLevel: 64,
  maxDamagePercentPerLevel: 128,
  undeadDamagePerLevel: 107,
  goldFindPerLevel: 9,
  undeadAttackRatingPerLevel: 105,
  demonAttackRatingPerLevel: 109,
  // armorclass, item_fastergethitrate, maxstamina (HOR-1367).
  defense: 71,
  fhr: 139,
  stamina: 51,
  staminaPerLevel: 51,
  healStamina: 51,
  healStaminaPerLevel: 51,
  reducedPrices: 8,
};

function statPriority(stat: StatId) {
  if (treeOfStat(stat)) return 151;
  if (classOfStat(stat)) return 150;
  // item_skillonhit and the other procs 160, item_aura 159, item_charged_skill 1.
  if (stat.startsWith('proc:')) return 160;
  if (stat.startsWith('aura:')) return 159;
  if (stat.startsWith('charge:')) return 1;
  return STAT_PRIORITY[stat as BaseStatId] ?? 0;
}

// How the base item's own stat reads, in white above the affixes.
const IMPLICIT_TEXT: Partial<Record<BaseStatId, (v: number) => string>> = {
  damageReduction: (v) => `Base Damage Reduction: ${v}%`,
  damage: (v) => `Base Damage: +${v}%`,
  attackDamage: (v) => `Attack Damage: +${v}%`,
};

// The per-level stats as D2 words them (ItemStatCost.txt descfunc 6 to 9 and descval), at the hero's level: life and
// mana (HOR-313), and HOR-365's.
const BASED = '(Based on Character Level)';
const PER_LEVEL_TEXT: Partial<Record<BaseStatId, (v: number) => string>> = {
  lifePerLevel: (v) => `+${v} to Life ${BASED}`,
  staminaPerLevel: (v) => `+${v} Maximum Stamina ${BASED}`,
  healStaminaPerLevel: (v) => `Heal Stamina Plus ${v}% ${BASED}`,
  manaPerLevel: (v) => `+${v} to Mana ${BASED}`,
  vitalityPerLevel: (v) => `+${v} to Vitality ${BASED}`,
  maxDamagePerLevel: (v) => `+${v} to Maximum Damage ${BASED}`,
  fireMaxDamagePerLevel: (v) => `+${v} to Maximum Fire Damage ${BASED}`,
  coldMaxDamagePerLevel: (v) => `+${v} to Maximum Cold Damage ${BASED}`,
  lightningMaxDamagePerLevel: (v) => `+${v} to Maximum Lightning Damage ${BASED}`,
  defensePerLevel: (v) => `+${v} Defense ${BASED}`,
  magicFindPerLevel: (v) => `${v}% Better Chance of Getting Magic Items ${BASED}`,
  demonDamagePerLevel: (v) => `+${v}% Damage to Demons ${BASED}`,
  lightningResistPerLevel: (v) => `Lightning Resist ${v}% ${BASED}`,
  thornsPerLevel: (v) => `Attacker Takes Damage of ${v} ${BASED}`,
  attackRatingPerLevel: (v) => `+${v} to Attack Rating ${BASED}`,
  attackRatingPercentPerLevel: (v) => `+${v}% Bonus to Attack Rating ${BASED}`,
  strengthPerLevel: (v) => `+${v} to Strength ${BASED}`,
  dexterityPerLevel: (v) => `+${v} to Dexterity ${BASED}`,
  maxDamagePercentPerLevel: (v) => `+${v}% Enhanced Maximum Damage ${BASED}`,
  undeadDamagePerLevel: (v) => `+${v}% Damage to Undead ${BASED}`,
  goldFindPerLevel: (v) => `${v}% Extra Gold from Monsters ${BASED}`,
  undeadAttackRatingPerLevel: (v) => `+${v} to Attack Rating against Undead ${BASED}`,
  demonAttackRatingPerLevel: (v) => `+${v} to Attack Rating against Demons ${BASED}`,
};

const RARITY_ORDER: ItemRarity[] = ['normal', 'magic', 'rare', 'crafted', 'set', 'runeword', 'unique'];
// A crafted item (HOR-8111) sells as a unique: it's made, never found, and worth a run's risk.
const SELL_PRICE: Record<ItemRarity, number> = { normal: 10, magic: 25, rare: 60, set: 120, runeword: 200, unique: 200, crafted: 200 };
// Gear's +skills by damage type.
const SKILL_STAT: Partial<Record<Element, BaseStatId>> = { fire: 'fireSkills', cold: 'coldSkills', lightning: 'lightningSkills' };
export const MAX_DAMAGE_REDUCTION = 50;
// D2's res-all: the four resistances, which a hover box lists as one line when they're alike.
const ALL_RESISTS: StatId[] = ['fireResist', 'coldResist', 'lightningResist', 'poisonResist'];
// An element's min and max damage, which D2's hover box puts on one line.
const DAMAGE_PAIRS: [min: StatId, max: StatId, element: string][] = [
  ['fireMinDamage', 'fireMaxDamage', 'Fire'],
  ['coldMinDamage', 'coldMaxDamage', 'Cold'],
  ['lightningMinDamage', 'lightningMaxDamage', 'Lightning'],
  ['magicMinDamage', 'magicMaxDamage', 'Magic'],
];
/** D2's strModFireDamageRange and strModFireDamage (and Cold's, Lightning's): "Adds 1-5 Fire Damage", "+3 Fire Damage". */
const addedDamage = (element: string, min: number, max: number) => (min === max ? `+${min} ${element} Damage` : `Adds ${min}-${max} ${element} Damage`);

/** Poison as gear adds it up: its least and most dose in points, over how many frames. */
export interface Poison {
  min: number;
  max: number;
  frames: number;
}

/**
 * Poison mods added up as D2 adds them (HOR-230, HOR-235), a magic affix's, a voodoo head's and a unique's alike: its
 * stats are sums like any other, a frame's least and most poison and the lengths, and poison_count, one for each mod
 * with a length (each min's), divides the length back to their average. So two poisons last as long as their average,
 * at both rates together: the dose, in points, is the rates' sum in 256ths a frame over that length. One's is its own,
 * value × length ÷ 256. Null with no length.
 */
export function poisonOf(mods: readonly Mod[]): Poison | null {
  const lengths = mods.flatMap((mod) => (mod.stat === 'poisonMinDamage' && mod.length ? [mod.length] : []));
  if (lengths.length === 0) return null;
  const frames = lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
  const dose = (stat: StatId) => (mods.reduce((sum, mod) => (mod.stat === stat ? sum + mod.value : sum), 0) * frames) / 256;
  return { min: dose('poisonMinDamage'), max: dose('poisonMaxDamage'), frames };
}

/**
 * D2's strModPoisonDamageRange and strModPoisonDamage, at 25 frames a second: "Adds 2-7 Poison Damage over 3 Seconds",
 * "+21 Poison Damage over 4 Seconds" when the least and the most are alike. D2's item box takes the lengths' average in
 * whole frames and its seconds rounded down, the dose at that length (HOR-2828): Envenomed (75 frames) with of Venom
 * (100) is 87 frames, "over 3 Seconds", where rounding read 4. Only the line: what the poison deals is poisonOf's.
 */
function poisonText({ min, max, frames }: Poison) {
  const whole = Math.floor(frames);
  const at = frames > 0 ? whole / frames : 0;
  const [low, high] = [min * at, max * at].map(Math.round);
  const seconds = Math.floor(whole / 25);
  return low === high ? `+${low} Poison Damage over ${seconds} Seconds` : `Adds ${low}-${high} Poison Damage over ${seconds} Seconds`;
}
// Poison's two stats, which a hover box and the gear's totals take together (poisonOf).
const POISON_STATS = new Set<StatId>(['poisonMinDamage', 'poisonMaxDamage']);

/** Each hero's own inventory grid, D2's 10×4. */
export const INVENTORY_COLS = 10;
export const INVENTORY_ROWS = 4;
/**
 * Each tab of the stash (HOR-405): a hero's personal tab and three every hero shares, D2R's 10 wide and 12 tall where
 * D2R's are 10 (HOR-6177, the owner's, 3 Nov: taller tabs for the players' loot). 12 is as tall as the screen takes
 * beside the inventory, the stash panel's foot level with its foot and clear of the life globe (d2hud.ts STASH_MORE).
 */
export const STASH_COLS = 10;
export const STASH_ROWS = 12;
/** The tabs' rows before HOR-6177, D2R's 10: what a build from before it reads (meta.ts DROPPED_BELOW). */
export const STASH_ROWS_BEFORE = 10;
// The widest and the tallest grid an item lies on, for a cell read from a save (readCell): since HOR-6177 the stash is
// taller than it's wide, so each its own.
const MAX_GRID_COLS = Math.max(INVENTORY_COLS, STASH_COLS);
const MAX_GRID_ROWS = Math.max(INVENTORY_ROWS, STASH_ROWS);

export interface DropOptions {
  /** What dropped it, for the harness's drop log (HOR-959). */
  source?: string;
  minRarity?: ItemRarity;
  /**
   * Magic Find on top of the hero's (pickups.ts dropItem), as D2 diminishes it for each quality (rollQuality): the
   * treasure thief's large boost (HOR-2552, thief.ts THIEF_MAGIC_FIND), the loot model's own knob (HOR-993).
   */
  magicFind?: number;
  /**
   * Multiplies the unique chance, as D2's treasure classes' Unique column U does (1024 / (1024 - U)): the drop rolls its
   * quality with U = 1024 - 1024 / uniqueBoost (tcQuality). 0 rules uniques out (Charsi's stock).
   */
  uniqueBoost?: number;
  /**
   * Multiplies the rare chance by the treasure classes' Rare column the same way: a champion's or a super unique's item
   * is more often rare than one off the horde (HOR-155).
   */
  rareBoost?: number;
  /**
   * D2's item level of the drop, which decides the uniques it can be (lvl at most this) and its affixes. By default the
   * run's minute on `difficulty` (itemLevelAt); a monster's drop is at its area's level (dropItemLevel), an act boss's
   * at its own monster level (actBossItemLevel).
   */
  itemLevel?: number;
  /**
   * D2's treasure class level of the drop, which caps its base's qlvl (baseCap): by default its item level, as a
   * monster's treasure class is upgraded to its level; an act boss drops from its own (actBossTreasureLevel).
   */
  treasureLevel?: number;
  /** Which D2 difficulty the run's minutes stand for, for the default item level. Normal unless given. */
  difficulty?: Difficulty;
  /**
   * Multiplies The Stone of Jordan's weight among the uniques a unique roll picks from (pickUnique): the Secret Cow
   * Level's extra chance at it (HOR-8322, config.ts COW_TIER_SOJ). How many uniques fall, and every other's odds against
   * the rest, stay as they are.
   */
  sojBoost?: number;
  /**
   * Whether Krampus's gifts are among the uniques a unique roll picks from (pickUnique), each as rare as The Stone of
   * Jordan: the Horns, the Mask, the Lash and the Hide (HOR-9177, HOR-9184, HOR-9188), a drop in a run past the first Christmas event,
   * outside any (HOR-9089), and in any run of a save that has finished the Stolen Presents (HOR-9455; christmas.ts
   * hornsDropRun). Never otherwise.
   */
  horns?: boolean;
  /**
   * The class playing: its +tree skills affixes can roll, no other class's (D2 rolls every class's; we spare you the
   * junk) except on another class's own base, and its own weapons and class armour drop more often.
   */
  cls?: ClassName;
  /**
   * HOR-220's pick of the base, one of its kind's two highest in reach, rather than D2's treasure class chain
   * (pickBase): Charsi's stock (D2's vendors sell from their own lists, not the treasure classes) and a finished hero's
   * carried gear (carryOver.ts: the best of what a run dropped).
   */
  bestBases?: boolean;
}

/**
 * Rolls an item of level `level` (Item.level, its price: priceLevel). Its base, uniques and affixes go by D2's item
 * level and treasure class (DropOptions). A drop's quality is D2's (HOR-973): its base first, as its treasure class
 * picks one (pickBase), then its quality on that base by itemratio.txt (rollQuality); a unique is then any in reach, by
 * HOR-866's weights (pickUnique). Charsi's stock and carried gear (bestBases), which no treasure class drops, keep their
 * flat chances (flatRarity).
 */
export function rollItem(level: number, magicFind: number, options: DropOptions = {}): Item {
  const ilvl = options.itemLevel ?? itemLevelAt(level, options.difficulty);
  const treasure = options.treasureLevel ?? ilvl;
  if (options.bestBases) {
    let rarity = flatRarity(magicFind, options);
    if (rarity === 'unique') {
      const unique = pickUnique(ilvl, baseCap(treasure), options.cls, options.sojBoost, options.horns);
      if (unique) return makeUnique(unique, level, ilvl);
      rarity = 'rare';
    }
    return rollOn(pickBase(treasure, options.cls, GEAR_WEIGHTS, 'best'), rarity, level, ilvl, options.cls);
  }
  const base = pickBase(treasure, options.cls, TYPE_WEIGHTS);
  let rarity = rollQuality(base, ilvl, magicFind, options);
  if (rarity === 'unique') {
    // Which unique, by HOR-866's softened weights (pickUnique): D2's own, base first, put a Shako 1 in 2,170 uniques and
    // Windforce 1 in 16,000, hundreds of hours' hunt (HOR-973's measure), past "not impossible as in the original".
    const unique = pickUnique(ilvl, baseCap(treasure), options.cls, options.sojBoost, options.horns);
    if (unique) return makeUnique(unique, level, ilvl);
    // None is low enough yet (the run's first minutes): a rare instead, as D2 falls back when no unique fits.
    rarity = 'rare';
  }
  if (rarity === 'runeword') {
    // Which runeword, as a set item (pickRuneword): any in reach on a base the treasure class reaches, the rarest rune's
    // weight. With none in reach (the first minutes, before Steel's level 13), a rare, as a unique falls back.
    const made = pickRuneword(ilvl, baseCap(treasure), options.cls);
    if (made) return makeRuneword(made.def, made.base, made.ethereal, level, ilvl);
    rarity = 'rare';
  }
  if (rarity === 'set') {
    // Which set item, as a unique (pickSetItem, HOR-3105): any in reach, on its own base, the class's own more often. D2
    // keeps it to the base that dropped, which put an elite piece some 1,700 Hell runs away. With none in reach, magic,
    // as D2 falls back (rare where the drop is rare or better, an act boss's).
    const def = pickSetItem(ilvl, baseCap(treasure));
    if (def) return makeSetItem(def, level, ilvl);
    rarity = atLeast('magic', options.minRarity ?? 'normal');
  }
  return rollOn(base, rarity, level, ilvl, options.cls);
}

/**
 * A magic weapon of `kind` (HOR-3298, Akara's stock: akaraWares.ts) for minute `level` at item level `ilvl`, on one of
 * the kind's two highest bases that item level reaches, as Charsi's stock picks hers (pickBase's `best`), so a Hell
 * stock's are elite where the kind has them. Rolled as any drop on that base, its +skills `playing`'s.
 */
export function rollKindItem(kind: WeaponKind, level: number, ilvl: number, playing?: ClassName): Item {
  const bases = KINDS.get('weapon')?.get(kind) ?? [];
  const cap = baseCap(ilvl);
  const reached = bases.filter((base) => base.qlvl <= cap);
  const options = reached.length ? reached : bases.slice(0, 1);
  return rollOn(options[options.length - 1 - Math.floor(simRandom() * Math.min(2, options.length))], 'magic', level, ilvl, playing);
}

/**
 * A normal, magic or rare item on the base named `base`, as a drop of minute `level` and item level `ilvl` that the
 * class `playing` finds: rollItem's roll once it has its base, for checking what each base can roll.
 */
export function rollBase(base: string, rarity: Exclude<ItemRarity, 'unique' | 'set'>, level: number, ilvl: number, playing?: ClassName): Item {
  return rollOn(BASE_BY_NAME.get(base)!, rarity, level, ilvl, playing);
}

/**
 * A normal, magic or rare item on `base` for minute `level`: its class base's automagic mod at item level `ilvl`, then
 * affixes its D2 item type takes (affixFits), their +skills those of the class `playing`, then its StaffMods (HOR-5878).
 */
function rollOn(base: Base, rarity: ItemRarity, level: number, ilvl: number, playing?: ClassName): Item {
  if (!seedsOn()) return rolledOn(base, rarity, level, ilvl, playing);
  const seed = newSeed();
  const version = hasStaffMods() ? ROLL_VERSION : STAFF_ROLL - 1;
  const item = seeded(seed, () => rolledOn(base, rarity, level, ilvl, playing, version));
  item.id = newId();
  item.roll = playing ? [version, seed, ilvl, playing] : [version, seed, ilvl];
  return item;
}

/**
 * rollOn's roll itself, every number from simRandom: drawn from the item's seed (seeded), again to check it; as
 * roll `version` rolls it (STAFF_ROLL).
 */
function rolledOn(base: Base, rarity: ItemRarity, level: number, ilvl: number, playing?: ClassName, version = ROLL_VERSION): Item {
  // Rings, amulets and circlets are never white, as in D2.
  if (rarity === 'normal' && (base.type === 'ring' || base.type === 'amulet' || base.itype === 'circ')) rarity = 'magic';
  // A charm is always magic (HOR-1367): itemtypes.txt's charm types are Magic 1 with no Rare, so D2 makes a white or rare
  // roll on one magic (a unique is its own roll, before).
  if (base.type === 'charm') rarity = 'magic';
  // A jewel is never white (itemtypes.txt jewl: Normal 0), as rings aren't (HOR-4663).
  if (base.type === 'jewel' && rarity === 'normal') rarity = 'magic';
  const mods: Mod[] = [...(base.implicit ? [{ ...base.implicit }] : []), ...automagic(base, ilvl, rarity === 'rare')];
  let name = base.name;
  const affixes: AffixRoll = { base, ilvl, alvl: affixLevel(base, ilvl), rare: rarity === 'rare', playing, mods, affixes: [] };

  if (rarity === 'magic') {
    // D2's (HOR-1022, D2MOO's magic roll): a prefix on a coin toss, then a suffix on another, or surely without a
    // prefix: a prefix half the time, a suffix three times in four.
    let prefix = simRandom() < 0.5 ? pickAffix(affixes, 'prefix') : null;
    const suffix = !prefix || simRandom() < 0.5 ? pickAffix(affixes, 'suffix') : null;
    // A base no suffix fits yet: a prefix instead, so it isn't magic with nothing on it.
    if (!prefix && !suffix) prefix = pickAffix(affixes, 'prefix');
    name = [prefix?.name, base.name, suffix?.name].filter(Boolean).join(' ');
  } else if (rarity === 'rare') {
    rollRareAffixes(affixes, base.type === 'jewel' ? JEWEL_AFFIX_COUNTS : RARE_AFFIX_COUNTS);
    name = `${pick(rareWords('prefix', affixType(base)))} ${pick(rareWords('suffix', affixType(base)))}`;
  }
  // Drawn last, so a seed stamped before them rolls the rest as it did.
  if (version >= STAFF_ROLL) mods.push(...staffMods(base, ilvl));
  return { id: newId(), base: base.name, type: base.type, rarity, name, level: madeLevel(level), mods };
}

/**
 * D2 1.14's rare affixes (HOR-922; D2MOO ItemsMagic.cpp D2GAME_RollRareItem_6FC53360): it aims for one of 3, 4, 4, 5, 5,
 * 5, 6 or 6 affixes, each a suffix or a prefix on a coin toss, at most RARE_SIDE of each; a side with nothing left that
 * fits is done, and the roll doesn't count. So a rare holds 3 to 6, 4.6 on average where the item level opens enough of
 * them. It was 3 or 4 (4 two times in five), a prefix first and the two sides in turn. A rare jewel aims for 3 or 4,
 * as D2's (HOR-4663, JEWEL_AFFIX_COUNTS).
 */
const RARE_AFFIX_COUNTS = [3, 4, 4, 5, 5, 5, 6, 6];
const JEWEL_AFFIX_COUNTS = [3, 4];
const RARE_SIDE = 3;
function rollRareAffixes(roll: AffixRoll, counts = RARE_AFFIX_COUNTS) {
  const count = counts[Math.floor(simRandom() * counts.length)];
  const rolled = { prefix: 0, suffix: 0 };
  const done = { prefix: false, suffix: false };
  const start = roll.mods.length;
  const chunks: { kind: Affix['kind']; mods: Mod[] }[] = [];
  for (let n = 0; n < count && !(done.prefix && done.suffix); ) {
    const kind = !done.suffix && (done.prefix || simRandom() < 0.5) ? 'suffix' : 'prefix';
    const before = roll.mods.length;
    if (!pickAffix(roll, kind)) done[kind] = true;
    else {
      chunks.push({ kind, mods: roll.mods.slice(before) });
      n++;
      if (++rolled[kind] >= RARE_SIDE) done[kind] = true;
    }
  }
  roll.mods.splice(start, Infinity, ...readableOrder(roll, roll.mods.slice(0, start), chunks));
}

/**
 * A rare's affixes' mods in an order rolledAffixes reads back as those affixes: it tells where one ends by the mods
 * that follow it (an Attack Rating's Enhanced Damage is group 111's own), which held while a rare's prefixes and
 * suffixes alternated. Now two prefixes can meet (an Attack Rating's beside an Enhanced Damage's), so: the two sides in
 * turn, prefixes first, as before; else the first order that reads right. D2 keeps each affix apart; the order of the
 * mods means nothing in play.
 */
function readableOrder(roll: AffixRoll, kept: Mod[], chunks: { kind: Affix['kind']; mods: Mod[] }[]): Mod[] {
  const prefixes = chunks.filter((c) => c.kind === 'prefix');
  const suffixes = chunks.filter((c) => c.kind === 'suffix');
  const turns = Array.from({ length: Math.max(prefixes.length, suffixes.length) }, (_, i) => [prefixes[i], suffixes[i]]).flat().filter((c) => !!c);
  // No affix's last mod beside the next one's first where one affix has those two together (an Attack Rating, then an
  // Enhanced Damage), and read back as as many affixes.
  const reads = (order: typeof chunks) => {
    if (order.some((c, i) => i > 0 && pairedStats().has(`${order[i - 1].mods.at(-1)!.stat}>${c.mods[0].stat}`))) return false;
    const item = { base: roll.base.name, rarity: 'rare', name: '', mods: [...kept, ...order.flatMap((c) => c.mods)] } as unknown as Item;
    return rolledAffixes(item).length === chunks.length;
  };
  if (reads(turns)) return turns.flatMap((c) => c.mods);
  for (const order of permutations(turns)) if (reads(order)) return order.flatMap((c) => c.mods);
  return turns.flatMap((c) => c.mods);
}

/** "a>b" for each affix whose first mod, of stat a, has a second of stat b right after it (pickAffix): res-all, an element's max, group 111. */
let paired: Set<string> | null = null;
function pairedStats() {
  // A charm's (HOR-1367) are no rare's: charms are never rare.
  paired ??= new Set(AFFIXES.filter((a) => !isCharmAffix(a)).flatMap((a) => {
    const second = a.d2?.alike?.[0] ?? a.d2?.also?.stat;
    return second ? [`${a.stat}>${second}`] : [];
  }));
  return paired;
}

function* permutations<T>(list: T[]): Generator<T[]> {
  if (list.length <= 1) return yield list;
  for (let i = 0; i < list.length; i++) {
    for (const rest of permutations([...list.slice(0, i), ...list.slice(i + 1)])) yield [list[i], ...rest];
  }
}

/**
 * The D2 affixes an item rolled, prefixes first: a magic item's from its name, a rare's from its mods. D2 tints gear
 * on the character by the first of them that has a colour (classes/gear.ts).
 */
export function itemAffixes(item: Item): string[] {
  return rolledAffixes(item).map((a) => a.name);
}

/** Whether a mod is an affix's: not its base's own, its automagic or its StaffMods (HOR-5878). */
const isAffixMod = (mod: Mod) => !mod.implicit && !mod.auto && !mod.staff;

/** The affixes an item rolled (itemAffixes), as their rows: a rare's of two that fit alike, the one asking less. */
function rolledAffixes(item: Item): Affix[] {
  const base = BASE_BY_NAME.get(item.base);
  if (!base) return [];
  // An affix that could be on the base, and whose stat the item has in its range (Master's is a weapon's Attack Rating
  // with Enhanced Damage and the Barbarian's +3 Combat Skills), an element's max damage too.
  const affixMod = (mod: Mod, { stat, min, max }: Pick<Affix, 'stat' | 'min' | 'max'>) =>
    isAffixMod(mod) && mod.stat === stat && mod.value >= min && mod.value <= max;
  // A poison row's length too, and res-all's other resistances at its value.
  const alike = (a: Affix, mod: Mod) =>
    (a.d2?.alike ?? []).every((stat) => item.mods.some((other) => isAffixMod(other) && other.stat === stat && other.value === mod.value));
  const rolled = (a: Affix, mod: Mod) =>
    affixMod(mod, a) && mod.length === a.d2?.length && (!a.d2?.also || item.mods.some((other) => affixMod(other, a.d2!.also!))) && alike(a, mod);
  const fits = (a: Affix) => affixFits(a, base, a.cls);
  let found: Affix[] = [];
  if (item.rarity === 'magic') {
    found = AFFIXES.filter(
      (a) =>
        (a.kind === 'prefix' ? item.name.startsWith(`${a.name} `) : item.name.endsWith(` ${a.name}`)) &&
        fits(a) &&
        item.mods.some((mod) => rolled(a, mod)),
    );
    // A name on two D2 rows (Cruel, of Frost) is one affix: the row asking less (requiredLevel), as either could be it.
    found.sort((a, b) => affixReq(a, base) - affixReq(b, base));
    found = found.filter((a, i) => found.findIndex((b) => b.kind === a.kind && b.name === a.name) === i);
  } else if (item.rarity === 'rare') {
    // An affix's other mods come right after its first (pickAffix): res-all's resistances, an element's max, group
    // 111's Enhanced Damage. The affix whose others follow is the one rolled (Sharp, not Bronze then Jagged), and they
    // are its own, not affixes of their own.
    const mods = item.mods.filter(isAffixMod);
    const others = (a: Affix, at: number) => {
      const after = mods.slice(at + 1);
      const alikeOk = (a.d2?.alike ?? []).every((stat, k) => after[k]?.stat === stat && after[k].value === mods[at].value);
      const alsoAt = a.d2?.alike?.length ?? 0;
      const alsoOk = !a.d2?.also || (after[alsoAt] !== undefined && affixMod(after[alsoAt], a.d2.also));
      return alikeOk && alsoOk ? alsoAt + (a.d2?.also ? 1 : 0) : -1;
    };
    for (let at = 0; at < mods.length; at++) {
      const options = AFFIXES.filter((a) => affixMod(mods[at], a) && mods[at].length === a.d2?.length && fits(a) && others(a, at) >= 0);
      const affix = options.sort((a, b) => others(b, at) - others(a, at) || affixReq(a, base) - affixReq(b, base))[0];
      if (!affix) continue;
      found.push(affix);
      at += others(affix, at);
    }
  }
  return [...found.filter((a) => a.kind === 'prefix'), ...found.filter((a) => a.kind === 'suffix')];
}

/** A roll's stamp as a save holds it (RollStamp), or null. */
function readStamp(raw: unknown): RollStamp | null {
  if (!Array.isArray(raw) || raw.length < 3 || raw.length > 4) return null;
  const [version, seed, ilvl, cls] = raw as unknown[];
  const seedOk = typeof seed === 'number' && Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff;
  if (!isCount(version) || !seedOk || !isCount(ilvl)) return null;
  if (cls !== undefined && !(typeof cls === 'string' && Object.hasOwn(CLASS_TREES, cls))) return null;
  return cls === undefined ? [version, seed, ilvl] : [version, seed, ilvl, cls as ClassName];
}

/**
 * Whether `item` is what its roll makes (HOR-2866, Item.roll): rolled again from its seed, the same name and mods, or a
 * unique's or set item's same D2 stats (and green bonuses) and defense (its mods follow from them). Null when that
 * can't be told: no stamp, a version it isn't rolled again at (rolledAgainAt), or a unique or set item without the tables. An
 * edited number, an added mod or another name is false.
 */
export function rollMatches(item: Item): boolean | null {
  const stamp = item.roll;
  if (!stamp || !rolledAgainAt(stamp[0])) return null;
  const [version, seed, ilvl, cls] = stamp;
  const base = BASE_BY_NAME.get(item.base);
  if (!base) return false;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (item.rarity === 'unique' || item.rarity === 'runeword' || item.rarity === 'set') {
    const again = rolledAgain(item);
    if (!again) return false;
    if (!again.stats) return null;
    // A runeword's StaffMods too (HOR-5878), where its stamp says it has them.
    const staff = (list: readonly Mod[] = []) => list.filter((m) => m.staff).map((m) => [m.stat, m.value]);
    const staffOk = (rolled: Partial<Item>) => item.rarity !== 'runeword' || version < STAFF_ROLL || same(staff(rolled.mods), staff(item.mods));
    const matches = (rolled: Partial<Item>) =>
      same(rolled.stats, item.stats) && (item.rarity !== 'set' || same(rolled.bonus, item.bonus)) && rolled.defense === item.defense && staffOk(rolled);
    if (matches(again)) return true;
    // HOR-9177: a unique of ours made on a row it had before (ownUniques.ts OWN_PAST: Krampus's Horns' proc), what its
    // seed rolls on that row, defense and all. Legit, as the leaderboard's and the online server's checks take it
    // (rolls.ts); a device's copy is brought up to the row as it's read (upgradeOwnUnique), an online save's as the
    // server brings it to SAVE_VERSION 24, and one worn in a run meanwhile stays legit.
    if (item.rarity === 'unique' && Object.hasOwn(OWN_PAST, item.name)) {
      for (const row of OWN_PAST[item.name]) {
        const past = withUniqueRow(item.name, row, () => rolledAgain(item));
        if (past?.stats && matches(past)) return true;
      }
    }
    // HOR-9480: a Hellfire Torch rolled before the Warlock could be its class (20261216.3 and earlier) drew among the
    // seven (itemStats.ts classSkillMax), so it's what its seed rolls there. So is a Wraithstep rolled before it had
    // his tree (HOR-9495, 20261217.2 and earlier: itemStats.ts withWarlockTab).
    if (item.rarity === 'unique' && warlockInstalled) {
      const seven = withoutWarlockPools(() => rolledAgain(item));
      if (seven?.stats && matches(seven)) return true;
    }
    // HOR-4810: rolled where the tables are the other install's, D2R's or 1.14d's (d2rRows.ts: Bul-Kathos' Sacred
    // Charge, Naj's Circlet, Famine), it's what its seed rolls on that row.
    const other = item.rarity === 'unique' ? undefined : withOtherInstallRow(item.rarity, item.name, () => rolledAgain(item));
    return !!other?.stats && matches(other);
  }
  const mods = (list: readonly Mod[]) => list.map((m) => [m.stat, m.value, !!m.implicit, !!m.auto, !!m.staff, m.length ?? null]);
  const matches = (again: Item) => again.name === item.name && again.rarity === item.rarity && same(mods(again.mods), mods(item.mods));
  if (matches(seeded(seed, () => rolledOn(base, item.rarity, item.level, ilvl, cls, version)))) return true;
  // A game with D2R's Warlock (HOR-4429): an item rolled before he came (20261216.2) drew from the pools without him,
  // his affixes and his StaffMods (withoutWarlockPools), so it's what its seed rolls there.
  return warlockInstalled && cls !== 'warlock' && withoutWarlockPools(() => matches(seeded(seed, () => rolledOn(base, item.rarity, item.level, ilvl, cls, version))));
}

/**
 * A unique, set item or runeword rolled again from its stamp's seed (rollMatches), or null when it can't be: no stamp,
 * a version it isn't rolled again at (rolledAgainAt), or no row of its name on its base. Their rolls are the same at
 * both versions: a runeword's StaffMods are drawn after its stats and defense.
 */
function rolledAgain(item: Item): Partial<Item> | null {
  const stamp = item.roll;
  const base = BASE_BY_NAME.get(item.base);
  if (!stamp || !rolledAgainAt(stamp[0]) || !base) return null;
  const [, seed, ilvl] = stamp;
  if (item.rarity === 'unique') {
    const def = UNIQUES.find((d) => d.name === item.name && d.base === item.base);
    return def ? seeded(seed, () => rolledUniqueOf(def, item.level, ilvl)) : null;
  }
  if (item.rarity === 'runeword') {
    const def = RUNEWORD_BY_NAME.get(item.name);
    return def && takesRuneword(def, base) ? seeded(seed, () => rolledRunewordOf(def, base, !!item.ethereal, item.level, ilvl)) : null;
  }
  if (item.rarity === 'set') {
    const def = SET_BY_NAME.get(item.name);
    return def && def.base === item.base ? seeded(seed, () => rolledSetItemOf(def, item.level, ilvl)) : null;
  }
  return null;
}

/** Each base's pool (basePool): what its affixes, automagic rows and own mod can make, by stat, the most of each. */
const POOLS = new Map<string, { affix: Map<string, number>; auto: Map<string, number>; implicit: Map<string, number> }>();

/**
 * What can roll on `base` (HOR-2866), whatever class finds it: its affixes' stats (a class's on its own base or any
 * other) with their highest rolls, its automagic rows', and its own mod.
 */
function basePool(base: Base) {
  let pool = POOLS.get(base.name);
  if (pool) return pool;
  pool = { affix: new Map(), auto: new Map(), implicit: new Map() };
  const raise = (map: Map<string, number>, stat: string, value: number) => map.set(stat, Math.max(map.get(stat) ?? -Infinity, value));
  for (const a of AFFIXES) {
    if (!affixFits(a, base, a.cls)) continue;
    raise(pool.affix, a.stat, a.max);
    for (const stat of a.d2?.alike ?? []) raise(pool.affix, stat, a.max);
    if (a.d2?.also) raise(pool.affix, a.d2.also.stat, a.d2.also.max);
  }
  for (const row of AUTOMAGIC[base.itype] ?? []) for (const mod of autoMods(row, 'max')) raise(pool.auto, mod.stat, mod.value);
  if (base.implicit) raise(pool.implicit, base.implicit.stat, base.implicit.value);
  POOLS.set(base.name, pool);
  return pool;
}


/** The affixes a rarity holds at most: a magic item's prefix and suffix, a rare's three of each (RARE_SIDE). */
const MOST_AFFIXES: Partial<Record<ItemRarity, number>> = { normal: 0, magic: 2, rare: 2 * RARE_SIDE };

/**
 * Why a magic, rare or white item's mods are none its base rolls (HOR-2866, saveCheck.ts), or null: a mod of a stat
 * its affixes, automagic rows or own mod don't give on this base (`stat`), an affix's or automagic row's past the most
 * it rolls there (`range`: a quarter over, for an affix retuned since it dropped: src/leaderboard/rolls.ts ROLL_MARGIN),
 * an affix on a white item, or more affixes than its rarity holds (`affixes`). Its StaffMods (HOR-5878) are its base's
 * class's single skills (staffStatsOf), MAX_STAFF_MODS at most, each STAFF_MOST at most; not told without the tables. A unique's and
 * a set item's rows are rolls.ts'.
 */
export function baseRollProblem(item: Item): { fault: 'stat' | 'range' | 'affixes' | 'rule'; why: string } | null {
  // A crafted item (HOR-8111) is held to its recipe (craft.ts craftMatches, the leaderboard's rolls.ts), not to an affix's.
  if (item.rarity === 'unique' || item.rarity === 'set' || item.rarity === 'runeword' || item.rarity === 'crafted' || item.type === 'quest') return null;
  const base = BASE_BY_NAME.get(item.base);
  if (!base) return { fault: 'stat', why: 'a base the game has none of' };
  const pool = basePool(base);
  if (item.rarity === 'normal' && item.mods.some(isAffixMod)) return { fault: 'affixes', why: 'an affix on a white item' };
  const staff = item.mods.filter((mod) => mod.staff);
  if (staff.length > MAX_STAFF_MODS) return { fault: 'affixes', why: `more than ${MAX_STAFF_MODS} StaffMods` };
  for (const mod of staff) {
    if (!hasStaffMods()) break;
    if (!staffStatsOf(base).has(mod.stat)) return { fault: 'stat', why: `${mod.stat}: no StaffMods skill of ${base.name}'s` };
    if (mod.value > STAFF_MOST) return { fault: 'range', why: `${mod.stat} ${mod.value} past its most on ${base.name}, ${STAFF_MOST}` };
  }
  for (const mod of item.mods) {
    if (mod.staff) continue;
    const from = mod.implicit ? pool.implicit : mod.auto ? pool.auto : pool.affix;
    const most = from.get(mod.stat);
    if (most === undefined) return { fault: 'stat', why: `${mod.stat}: no ${mod.implicit ? 'own' : mod.auto ? 'automagic' : 'affix'} stat of ${base.name}'s` };
    // A base's own mod is held to its stat alone: the bases were reworked (HOR-220, HOR-259), and an item keeps the mod
    // it dropped with. The leaderboard's ceilings (rolls.ts) hold its value.
    if (!mod.implicit && mod.value > Math.ceil(most * ROLL_MARGIN)) return { fault: 'range', why: `${mod.stat} ${mod.value} past its most on ${base.name}, ${most}` };
  }
  // A rare jewel holds 4 at most (HOR-4663, JEWEL_AFFIX_COUNTS).
  const most = base.type === 'jewel' && item.rarity === 'rare' ? Math.max(...JEWEL_AFFIX_COUNTS) : (MOST_AFFIXES[item.rarity] ?? 0);
  if (rolledAffixes(item).length > most) return { fault: 'affixes', why: `more affixes than a ${item.rarity} item holds` };
  // The +skills prefixes, a class's skills or one of its trees, are all D2's group 125: an item takes one at most
  // (HOR-1020, 19 Oct). One rolled before holds two or more, a rule no drop breaks now (the owner, 25 Oct: "i dont want
  // to allow them because they are ultra strong"). A base's own and its automagic mods aside.
  if (skillsPrefixes(item.mods.filter(isAffixMod).map((mod) => mod.stat)) > 1) return { fault: 'rule', why: 'two +skills prefixes, where an item takes one' };
  return null;
}

/** How many of `stats` are a +skills prefix's: a class's skills or one of its trees (D2's group 125). */
const skillsPrefixes = (stats: readonly string[]) => stats.filter((stat) => /^(classskills|skilltab)\d+$/.test(stat)).length;

/**
 * The most one mod of each stat can be on an item this game rolls (HOR-2866): the highest roll of every affix (its
 * second stat's and res-all's others too), of every base's automagic rows and of the bases' own mods. The leaderboard
 * holds a magic, rare or white item's mods to them (src/leaderboard/rolls.ts MOD_CEILINGS, which
 * tests/leaderboardRolls.test.ts holds equal to this).
 */
export function modCeilings(): Record<string, number> {
  const most: Record<string, number> = {};
  const raise = (stat: string, value: number) => {
    most[stat] = Math.max(most[stat] ?? -Infinity, value);
  };
  // A jewel's are its own (HOR-4663, jewelCeilings): its caster rows on no other item.
  for (const a of AFFIXES) {
    if (isJewelAffix(a)) continue;
    raise(a.stat, a.max);
    for (const stat of a.d2?.alike ?? []) raise(stat, a.max);
    if (a.d2?.also) raise(a.d2.also.stat, a.d2.also.max);
  }
  for (const base of BASES) {
    if (base.implicit) raise(base.implicit.stat, base.implicit.value);
    for (const row of AUTOMAGIC[base.itype] ?? []) for (const mod of autoMods(row, 'max')) raise(mod.stat, mod.value);
  }
  return Object.fromEntries(Object.entries(most).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * The most one mod of each stat can be on each charm (HOR-1367), by base: the highest roll of its affixes an item can
 * reach (a second stat's and res-all's others too, as basePool has them), which leaves out the Grand Charm's "of Vita"
 * row at level 110 (46-50 life): affixLevel stops at 99, as D2's does. The leaderboard holds a charm's mods to its own
 * base's (src/leaderboard/rolls.ts CHARM_CEILINGS, which tests/leaderboardRolls.test.ts holds equal to this), tighter
 * than the global ceilings: a Small Charm's life is at most 20, where gear's is 100.
 */
export function charmCeilings(): Record<string, Record<string, number>> {
  return Object.fromEntries(
    CHARM_BASES.map((base) => {
      const most = new Map<string, number>();
      const raise = (stat: string, value: number) => most.set(stat, Math.max(most.get(stat) ?? -Infinity, value));
      for (const a of AFFIXES) {
        if (!affixFits(a, base, a.cls) || (a.d2?.level ?? 0) > 99) continue;
        raise(a.stat, a.max);
        for (const stat of a.d2?.alike ?? []) raise(stat, a.max);
        if (a.d2?.also) raise(a.d2.also.stat, a.d2.also.max);
      }
      return [base.name, Object.fromEntries([...most].sort(([a], [b]) => a.localeCompare(b)))];
    }),
  );
}

/**
 * The stats each prefix and each suffix gives a charm (HOR-1367), by base: every affix it can reach as `stat+stat`, the
 * stats sorted, a res-all's four and an element's min and max together. A magic charm's mods are one prefix's and one
 * suffix's at most (D2's), which the leaderboard holds a charm to (src/leaderboard/rolls.ts CHARM_SHAPES, held equal by
 * tests/leaderboardRolls.test.ts): the record keeps a charm's mods, not its affixes.
 */
export function charmShapes(): Record<string, { prefix: string[]; suffix: string[] }> {
  return Object.fromEntries(
    CHARM_BASES.map((base) => {
      const shapes = { prefix: new Set<string>(), suffix: new Set<string>() };
      for (const a of AFFIXES) {
        if (!affixFits(a, base, a.cls) || (a.d2?.level ?? 0) > 99) continue;
        const stats = [a.stat, ...(a.d2?.alike ?? []), ...(a.d2?.also ? [a.d2.also.stat] : [])].sort();
        shapes[a.kind].add(stats.join('+'));
      }
      return [base.name, { prefix: [...shapes.prefix].sort(), suffix: [...shapes.suffix].sort() }];
    }),
  );
}

/** How often a gem shrine's jewel is rare rather than magic (HOR-6686: the owner's "high tier", Perfect possible but not guaranteed). */
export const SHRINE_JEWEL_RARE = 0.25;

/**
 * A gem shrine's jewel (HOR-6686, the owner, 5 Nov: "jewels drop from shrines"): magic, or rare `SHRINE_JEWEL_RARE` of
 * the time, rolled on D2's jewel at item level `ilvl` as any dropped jewel is (rolledOn), for `playing`'s class rows.
 */
export function rollShrineJewel(level: number, ilvl: number, playing?: ClassName, random = simRandom): Item {
  return rolledOn(BASE_BY_NAME.get(JEWEL)!, random() < SHRINE_JEWEL_RARE ? 'rare' : 'magic', level, ilvl, playing);
}

/** Whether every row of the affix is a jewel's (HOR-4663). */
const isJewelAffix = (a: Affix) => a.rows.every((row) => row.on.every((t) => t === 'jewl'));

/**
 * The most one mod of each stat can be on a jewel (HOR-4663), by its rarity: a magic one's of every jewel affix, a rare
 * one's of those a rare rolls (D2's blank rare column leaves Ruby, of Fervor and the caster rows' top tier to magic
 * jewels). The leaderboard holds a jewel's mods to these, with no margin (src/leaderboard/rolls.ts JEWEL_CEILINGS, which
 * tests/leaderboardRolls.test.ts holds equal to this).
 */
export function jewelCeilings(): Record<'magic' | 'rare', Record<string, number>> {
  const base = BASE_BY_NAME.get(JEWEL)!;
  const of = (rare: boolean) => {
    const most = new Map<string, number>();
    const raise = (stat: string, value: number) => most.set(stat, Math.max(most.get(stat) ?? -Infinity, value));
    for (const a of AFFIXES) {
      if (!affixFits(a, base, a.cls) || (rare && a.d2?.magicOnly)) continue;
      raise(a.stat, a.max);
      for (const stat of a.d2?.alike ?? []) raise(stat, a.max);
      if (a.d2?.also) raise(a.d2.also.stat, a.d2.also.max);
    }
    return Object.fromEntries([...most].sort(([a], [b]) => a.localeCompare(b)));
  };
  return { magic: of(false), rare: of(true) };
}

/**
 * The stats each prefix and each suffix gives a jewel (HOR-4663), by its rarity, as charmShapes has a charm's: a magic
 * jewel's mods are one prefix's and one suffix's at most, a rare one's 3 or 4 affixes' with 3 of a side at most
 * (src/leaderboard/rolls.ts JEWEL_SHAPES, held equal by tests/leaderboardRolls.test.ts).
 */
export function jewelShapes(): Record<'magic' | 'rare', { prefix: string[]; suffix: string[] }> {
  const base = BASE_BY_NAME.get(JEWEL)!;
  const of = (rare: boolean) => {
    const shapes = { prefix: new Set<string>(), suffix: new Set<string>() };
    for (const a of AFFIXES) {
      if (!affixFits(a, base, a.cls) || (rare && a.d2?.magicOnly)) continue;
      shapes[a.kind].add([a.stat, ...(a.d2?.alike ?? []), ...(a.d2?.also ? [a.d2.also.stat] : [])].sort().join('+'));
    }
    return { prefix: [...shapes.prefix].sort(), suffix: [...shapes.suffix].sort() };
  };
  return { magic: of(false), rare: of(true) };
}

/**
 * The Required Level an affix gives an item on `base` (HOR-451): its D2 row's levelreq, or for this game's own the
 * levelreq of the D2 row whose item types take the base (Affix.req). 0 where none asks one (Of Attraction).
 */
function affixReq(affix: Affix, base: Base): number {
  if (affix.d2) return affix.d2.req;
  if (!affix.req) return 0;
  const row = affix.rows.findIndex((r) => r.on.some((t) => isItemType(base.itype, t)) && !r.not.some((t) => isItemType(base.itype, t)));
  return affix.req[Math.max(0, row)] ?? 0;
}

/**
 * The automagic.txt row an item's automagic mods came from, the one asking least of those its mods fit (two rows' ranges
 * can overlap, an auric shield's res-all), and that row's levelreq; 0 without any.
 */
function automagicReq(item: Item, base: Base): number {
  const reqs = autoRowsOf(item, base).map((row) => row.req);
  return reqs.length ? Math.min(...reqs) : 0;
}

/**
 * A D2 stat's one mod (statMods), by its name and par, or null where it makes none or several. A found one is kept, as it
 * never changes; none is asked again, as the item tables a stat's effect may read can load later (useItemStats).
 */
const LONE_MOD = new Map<string, string | null>();
function loneModStat(stat: Omit<ItemStat, 'value'>): string | null {
  const key = `${stat.stat}:${stat.param ?? ''}`;
  let found = LONE_MOD.get(key);
  if (found === undefined) {
    const made = statMods([{ ...stat, value: 1 }]);
    found = made.length === 1 ? made[0].stat : null;
    if (found !== null) LONE_MOD.set(key, found);
  }
  return found;
}

/**
 * The automagic.txt rows an item's automagic mods fit, in automagic.txt's order; none without any. `raised`: a mod
 * may stand past its row's top, as Charsi's Forge raises it (HOR-6669: a tempered Amazon bow's +5 Bow and Crossbow
 * Skills fit no 1-3 row, and the line went from its box).
 */
function autoRowsOf(item: Item, base: Base, raised = false): AutoRow[] {
  const auto = item.mods.filter((mod) => mod.auto);
  if (auto.length === 0) return [];
  const fits = (row: AutoRow) => {
    const [low, high] = [autoMods(row, 'min'), autoMods(row, 'max')];
    return low.length === auto.length && auto.every((mod, i) => mod.stat === low[i].stat && mod.value >= low[i].value && (raised || mod.value <= high[i].value));
  };
  return (AUTOMAGIC[base.itype] ?? []).filter(fits);
}

/**
 * A runeword's automagic as the D2 stats its box adds to its own (automagicStats), for the Forge's lines that must word
 * them as the box does (forgeView.ts lineText, HOR-9161). None on any other item, whose box doesn't sum them.
 */
export function runewordAutoStats(item: Item): ItemStat[] {
  const base = item.rarity === 'runeword' ? BASE_BY_NAME.get(item.base) : undefined;
  return base ? automagicStats(item, base) : [];
}

/**
 * A runeword's automagic mods (HOR-4921) as the D2 stats of the automagic.txt row they came from, for its box: D2 adds
 * them to its own and its runes' ("Poison Resist" sums a Tal's and an auric shield's resistances). None without any.
 */
function automagicStats(item: Item, base: Base): ItemStat[] {
  // A tempered mod is past its row's top (HOR-6669): any row of its stats words it, each stat taking its mod's value.
  const row = autoRowsOf(item, base)[0] ?? autoRowsOf(item, base, true)[0];
  if (!row) return [];
  const auto = item.mods.filter((mod) => mod.auto);
  let at = 0;
  return row.props.flatMap((prop) => {
    // A property's stats all take its one roll; the mods it makes (autoMods) follow it in order. One that makes none is
    // carried by another's mod: a voodoo head's poisonlength by its poisonMinDamage's length, as the hero gets it, which
    // a tempered head's fallback row (poison(1, …), 75 frames) would otherwise word for its 100 (HOR-6669).
    const made = autoMods({ ...row, props: [prop] }, 'min').length;
    const carried = made === 0 && prop.stats.includes('poisonlength') ? auto.find((mod) => mod.length !== undefined)?.length : undefined;
    const stats = prop.stats.map((name) => {
      const [stat, param] = name.split(':');
      return { stat, ...(param !== undefined && { param: Number(param) }) };
    });
    // Each stat its own mod's value where each makes its own, as the Forge tempers each alone (an auric shield's
    // all-resistances, one temper line a resistance); else the property's first mod's.
    const mine = auto.slice(at, at + made);
    const ownMod = (stat: Omit<ItemStat, 'value'>) => {
      const one = loneModStat(stat);
      return one ? mine.find((mod) => mod.stat === one) : undefined;
    };
    const first = made > 0 ? auto[at].value : (carried ?? prop.min);
    const out = stats.map((stat): ItemStat => ({ ...stat, value: ownMod(stat)?.value ?? first }));
    at += made;
    return out;
  });
}

/**
 * D2's Required Level (HOR-451), as ITEMS_GetRequiredLevel (D2MOO Items.cpp) works it out, whoever wears the item
 * (`cls`): the highest of its base's (weapons.txt, armor.txt, misc.txt levelreq); a magic item's prefix's and suffix's
 * (magicprefix.txt, magicsuffix.txt levelreq) and its automagic's (automagic.txt levelreq); a rare's every affix and its
 * automagic (rareprefix.txt and raresuffix.txt are only names: a rare's affixes are magicprefix's and magicsuffix's
 * rows); a unique's (uniqueitems.txt lvl req); and any +N to a single skill's (skills.txt reqlevel, 6 more for another
 * class's, item_nonclassskill), its StaffMods' among them (HOR-5878). A plain item asks only its base's and its
 * StaffMods', as D2's normal quality reads no affix. A set item
 * asks setitems.txt's lvl req (HOR-174). No item asks the hero Strength or Dexterity (HOR-175); the mercenary, who
 * has them, is asked them too (itemNeeds). 0 or 1: it asks nothing.
 */
export function requiredLevel(item: Item, cls?: ClassName): number {
  // An upgraded item (HOR-6256) asks its new base's, as D2's Cube upgrade raises it.
  const base = BASE_BY_NAME.get(upgradedBase(item));
  if (!base || isWirtsLeg(item)) return 0;
  let req = baseInfo(base.name).level ?? 0;
  if (item.rarity === 'magic' || item.rarity === 'rare') {
    for (const affix of rolledAffixes(item)) req = Math.max(req, affixReq(affix, base));
    req = Math.max(req, automagicReq(item, base));
  } else if (item.rarity === 'unique') req = Math.max(req, uniqueLevelReq(item.name));
  else if (item.rarity === 'set') req = Math.max(req, setItemLevelReq(item.name));
  // A runeword asks its highest rune's level, as D2's (HOR-180): Enigma's Jah, 65.
  else if (item.rarity === 'runeword') req = Math.max(req, runewordLevelReq(item.name));
  // Its StaffMods' skills too (HOR-5878), whatever its quality, as D2 reads every single skill on it.
  for (const stat of [...(item.stats ?? []), ...staffStats(item, base)]) req = Math.max(req, skillLevelReq(stat, cls));
  return req;
}

/**
 * D2's requirements to wear the item (HOR-1682), for the one who has them, the mercenary (docs/design/2026-10-21-mercenaries.md
 * §5.2): its Required Level (requiredLevel) and its base's Strength and Dexterity (itemstats.json, armor.txt and
 * weapons.txt reqstr and reqdex), 10 less for an ethereal item, as D2 lowers both. 0 for what it doesn't ask.
 */
export function itemNeeds(item: Item, cls?: ClassName): { level: number; str: number; dex: number } {
  const info = isWirtsLeg(item) ? {} : baseInfo(upgradedBase(item));
  // As D2 1.14 does (HOR-3177): Requirements -N% (or +N%, Humongous's) scales the base's first, rounded down, then an
  // ethereal item asks 10 less. Tyrael's Might's -100% asks a mercenary no Strength at all.
  const percent = requirementPercent(item.stats ?? []);
  const less = isEthereal(item) ? 10 : 0;
  const need = (base = 0) => Math.max(0, Math.floor((base * (100 + percent)) / 100) - less);
  return { level: requiredLevel(item, cls), str: need(info.str), dex: need(info.dex) };
}

/**
 * A base's D2 item type and class (itemtypes.txt Code, Class) and whether it takes both hands for any wielder but the
 * Barbarian hero (weapons.txt 2handed, a Bastard Sword's 1or2handed too): what a mercenary's gear kinds read (HOR-1682).
 */
export function itemKind(item: Item): { itype: string; cls?: ClassName; bothHands: boolean } | null {
  const base = BASE_BY_NAME.get(item.base);
  if (!base || isWirtsLeg(item)) return null;
  return { itype: base.itype, ...(base.cls && { cls: base.cls }), bothHands: !!base.twoHand };
}

/** Who an item box reads requirements against besides the hero's class (HOR-1682): the mercenary, his panel open. */
export interface Wearer {
  level: number;
  strength: number;
  dexterity: number;
}

/**
 * Whether gear asks its Required Level at all (HOR-451). Off since 17 Oct (the user, HOR-490): a stash carries gear
 * from run to run while her level starts at 1 each time, so the rule left veterans unable to use their own items, the
 * part players were hooked on, and a newcomer, with no stash, never felt it. Every worn item works at any level, and
 * its Required Level line reads white. On, an item above her level gives nothing until she reaches it (tests turn it
 * on to keep that path checked).
 */
export let gearLevelRule = false;
/** Turns the rule on or off (tests). */
export function setGearLevelRule(on: boolean) {
  gearLevelRule = on;
}

/** Whether the item works for a hero of character level `level`: always, unless gearLevelRule asks its Required Level. */
export function isActive(item: Item, level: number, cls?: ClassName): boolean {
  return !gearLevelRule || requiredLevel(item, cls) <= level;
}

/**
 * The worn gear that works at character level `level` (HOR-451): all of it can be worn, but an item above her level
 * gives nothing, its stats, skills, charges, auras and procs alike, until she reaches it. A weapon that doesn't work yet
 * strikes with nothing; a dual wielder's other weapon strikes alone (gearTotals), as D2's other hand does.
 */
export function activeGear(worn: Partial<Record<EquipSlot, Item>>, level: number, cls?: ClassName): Partial<Record<EquipSlot, Item>> {
  const active: Partial<Record<EquipSlot, Item>> = {};
  for (const [slot, item] of Object.entries(worn) as [EquipSlot, Item | undefined][]) if (item && isActive(item, level, cls)) active[slot] = item;
  return active;
}

// Uniques saved under a name this game gave them before it took D2's (HOR-122): they come back under D2's.
const RENAMED_UNIQUES: Record<string, string> = {
  'Stone of Jordan': 'The Stone of Jordan',
  'Lazarus Spire': 'Spire of Lazarus',
  Piercerib: "Rogue's Bow",
  "Iro's Torch": 'Torch of Iro',
};

// What an item from outside the game (a pasted save code) may hold; the game's own stay within these. A rare's six
// affixes make at most two mods each (an element's least and most), but res-all's four (pickAffix), beside its base's
// one implicit mod and its automagic's (HOR-693: a Paladin shield's res-all is four more, which took a rare one to 13,
// past the 12 mods in all this held them to, and refused its whole code).
const MAX_MODS = 14;
const MAX_AUTO_MODS = 4;
const MAX_IMPLICIT_MODS = 1;
const MAX_MOD_VALUE = 1000;
// An item's level (Item.level) goes by nothing but its price, and once grew with the hero's whole clock: past the 1,000
// this once was, the reader refused every drop of a long career and the legit check drew it red (HOR-2879). So a level
// is held to the leaderboard's own most (pack.ts, a million) as an item is made (priceLevel) and as one is read, never
// refused for it: no clock, however long, makes an item the game turns away.
const MAX_ITEM_LEVEL = 1_000_000;
/** An item's level as an item is made: from 0 to MAX_ITEM_LEVEL. */
const madeLevel = (level: number) => Math.min(MAX_ITEM_LEVEL, Math.max(0, level));
// itemstatcost.txt's poisonlength: 9 save bits, so at most 511 frames.
const MAX_POISON_FRAMES = 511;
// HOR-230's poison mod, a frame's poison in 256ths that was its min and max alike, which a save may still hold.
const LEGACY_POISON = 'poisonDamage';
// A unique holds at most uniqueitems.txt's 12 properties, each a few stats (res-all's four).
const MAX_STATS = 48;
// A set item's green bonuses: setitems.txt's aprop1-5 (HOR-174).
const MAX_BONUS_PLACES = 5;
// Every name the game gives is D2's words: letters, spaces, apostrophes and hyphens (Arch-Angel's). So no name from
// a code can carry markup, even if one were ever shown as HTML (none is: item text only goes in as text).
const ITEM_NAME = /^[A-Za-z' -]{1,64}$/;
const ITEM_ID = /^[\w-]{1,32}$/;
// itemstatcost.txt's Stat names: item_magicbonus, fireresist.
const STAT_NAME = /^[a-z0-9_]{1,48}$/;
// HOR-258's stats, which every affix rolls whole and from 0 (as D2's item_armor_percent and maxmana are): a code's must
// be the same, so no Enhanced Defense under -100% makes the log of its defense no number.
const WHOLE_STATS = new Set<StatId>(['enhancedDefense', 'mana']);

/**
 * An item from outside the game as a clean copy holding only an item's fields, or null unless it's one this version
 * could have made: a known base of its own type, a known rarity, known stats with sane values, and a name in D2's letters.
 * A unique's mods are worked out from its D2 stats (upgradeItem), which one from before HOR-164 rolls now.
 */
export function readItem(value: unknown): Item | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { id, base, type, rarity, name, level, mods, stats, bonus, defense, ethereal, at, roll, paid, gambleRoll, sockets, socketed, count, forge, forgeHeld, forgeOwed, forgeClaim, forgeLast, craft } = value as Record<string, unknown>;
  // A quest item (HOR-1636) comes in as questItems.ts makes it, and keeps its cell.
  if (type === 'quest') {
    const item = readQuestItem(value as Record<string, unknown>);
    const cell = item && readCell(at);
    if (item && cell) item.at = cell;
    return item;
  }
  // Wirt's Leg (HOR-376) is no base of BASES: it comes in as the game makes it, and keeps its cell.
  if (base === WIRTS_LEG) {
    if (typeof id !== 'string' || !ITEM_ID.test(id) || name !== WIRTS_LEG || rarity !== 'unique' || type !== 'weapon') return null;
    if (!Array.isArray(mods) || mods.length || stats !== undefined || defense !== undefined || level !== 0) return null;
    const leg: Item = { ...wirtsLeg(), id };
    const cell = readCell(at);
    if (cell) leg.at = cell;
    return leg;
  }
  const known = typeof base === 'string' ? BASE_BY_NAME.get(base) : undefined;
  if (!known || type !== known.type || !RARITY_ORDER.includes(rarity as ItemRarity)) return null;
  if (typeof id !== 'string' || !ITEM_ID.test(id) || typeof name !== 'string' || !ITEM_NAME.test(name)) return null;
  if (typeof level !== 'number' || !Number.isFinite(level) || level < 0) return null;
  if (!Array.isArray(mods)) return null;
  const rolled = stats === undefined ? undefined : readStats(stats);
  if (rolled === null || (rolled && rarity !== 'unique' && rarity !== 'set' && rarity !== 'runeword' && rarity !== 'crafted')) return null;
  // A crafted item (HOR-8111) is its recipe's: its D2 stats and the recipe they came from, both, and nothing else has one.
  const recipe = craft === undefined ? undefined : readRecipe(craft);
  if (recipe === null || (rarity === 'crafted') !== !!recipe || (rarity === 'crafted' && !rolled)) return null;
  // An ethereal runeword (HOR-180) keeps it; nothing else is.
  if (ethereal !== undefined && (ethereal !== true || rarity !== 'runeword')) return null;
  // A set item's green bonuses (HOR-174), only beside its stats.
  const bonuses = bonus === undefined ? undefined : readBonus(bonus);
  if (bonuses === null || (bonuses && (rarity !== 'set' || !rolled))) return null;
  if (defense !== undefined && !isCount(defense)) return null;
  const clean: Mod[] = [];
  // A unique's mods follow from its stats, so only an item without them is held to the affixes' count and stats; a
  // runeword's base's automagic mods (HOR-4921) and StaffMods (HOR-5878) beside its stats are read too, as no stat
  // holds them.
  const baseOwn = (mod: unknown) => typeof mod === 'object' && mod !== null && ((mod as Mod).auto === true || (mod as Mod).staff === true);
  const read = !rolled ? mods : rarity === 'runeword' ? mods.filter(baseOwn) : null;
  if (read) {
    const kinds = { affix: 0, auto: 0, staff: 0, implicit: 0 };
    for (const mod of read) {
      if (typeof mod !== 'object' || mod === null) return null;
      const { stat, value: amount, implicit, auto, staff, length } = mod as Record<string, unknown>;
      const legacy = stat === LEGACY_POISON;
      // A StaffMods mod is one single skill's, and only that (HOR-5878).
      const single = staff === true && typeof stat === 'string' && isSingleSkillStat(stat);
      if (!(isStat(stat) || legacy || single) || typeof amount !== 'number' || !(Math.abs(amount) <= MAX_MOD_VALUE)) return null;
      if ((implicit !== undefined && typeof implicit !== 'boolean') || (auto !== undefined && typeof auto !== 'boolean')) return null;
      if (staff !== undefined && typeof staff !== 'boolean') return null;
      if (staff && (implicit || auto || !single)) return null;
      kinds[implicit ? 'implicit' : auto ? 'auto' : staff ? 'staff' : 'affix']++;
      if (kinds.affix > MAX_MODS || kinds.auto > MAX_AUTO_MODS || kinds.staff > MAX_STAFF_MODS || kinds.implicit > MAX_IMPLICIT_MODS) return null;
      // A length on poison's min (or HOR-230's poisonDamage) and only there: a whole number of frames D2's poisonlength
      // could hold. No poison below nothing.
      const lengthy = stat === 'poisonMinDamage' || legacy;
      if (lengthy !== (length !== undefined)) return null;
      if (lengthy && !(isCount(length) && length > 0 && length <= MAX_POISON_FRAMES)) return null;
      if ((lengthy || stat === 'poisonMaxDamage') && amount < 0) return null;
      if (WHOLE_STATS.has(stat as StatId) && !isCount(amount)) return null;
      // HOR-230's poisonDamage comes in as it was; upgradeItem makes it the pair it is now.
      clean.push({
        stat: stat as StatId,
        value: amount,
        ...(implicit && { implicit }),
        ...(auto && { auto }),
        ...(staff === true && { staff: true }),
        ...(lengthy && { length: length as number }),
      });
    }
    // Poison's least and most come in pairs, one of each a poison (HOR-230's poisonDamage is both).
    const count = (stat: string) => clean.filter((mod) => mod.stat === stat).length;
    if (count('poisonMinDamage') !== count('poisonMaxDamage')) return null;
  }
  const item: Item = { id, base: known.name, type: known.type, rarity: rarity as ItemRarity, name, level: Math.min(level, MAX_ITEM_LEVEL), mods: clean };
  if (rolled) item.stats = rolled;
  // A crafted item's mods follow from its stats, as a unique's, beside its base's own.
  if (recipe && rolled) {
    item.craft = recipe;
    item.mods = uniqueMods(known, rolled);
  }
  if (bonuses) item.bonus = bonuses;
  if (isCount(defense)) item.defense = defense;
  if (ethereal) item.ethereal = true;
  // Its roll's stamp (HOR-2866), kept as it is when it's one; anything else is dropped (the item gets the rule checks).
  const stamp = readStamp(roll);
  if (stamp) item.roll = stamp;
  // What it cost from Charsi (HOR-3533), a whole number of gold; anything else is dropped.
  if (Number.isSafeInteger(paid) && (paid as number) >= 0) item.paid = paid as number;
  // A gamble offer's decision (HOR-5561), on a white base alone; anything else is dropped (meta.ts gambleFor rolls the
  // offer again).
  const gambled = rarity === 'normal' ? readGambleRoll(gambleRoll) : null;
  if (gambled) item.gambleRoll = gambled;
  const cell = readCell(at);
  if (cell) item.at = cell;
  // HOR-4663: its sockets (1 to 6), the jewels in them (each read as an item of its own, no more than its sockets), and a
  // stack's size (Larzuk's Essence alone, 2 to STACK_MOST). An item whose sockets or jewels don't read is refused whole,
  // as one with a mod that doesn't; a count that doesn't read is one.
  if (sockets !== undefined) {
    if (!isCount(sockets) || sockets < 1 || sockets > MAX_SOCKETS || rarity === 'runeword' || known.type === 'jewel' || known.type === 'essence') return null;
    item.sockets = sockets;
  }
  if (socketed !== undefined) {
    if (!Array.isArray(socketed) || socketed.length > (item.sockets ?? 0)) return null;
    const jewels = socketed.map((raw) => (raw && typeof raw === 'object' && !('socketed' in raw) ? readItem(raw) : null));
    if (jewels.some((jewel) => !jewel || !isJewel(jewel))) return null;
    for (const jewel of jewels as Item[]) delete jewel.at;
    if (jewels.length) item.socketed = jewels as Item[];
  }
  if (known.type === 'essence' && Number.isInteger(count) && (count as number) > 1) item.count = Math.min(count as number, STACK_MOST);
  // (A quest item's Codex count is read by questItems.ts readQuestItem.)
  // HOR-6256: what Charsi's Forge did to it, on gear the Forge takes. One that doesn't read is dropped, never the item:
  // the leaderboard service holds every try (leaderboard/forge.ts), and its record puts the item's back.
  const forged = forge === undefined || !FORGEABLE(known.type) ? null : readForge(forge);
  if (forged && Object.keys(forged).length) item.forge = forged;
  if (FORGEABLE(known.type) && Number.isInteger(forgeHeld) && (forgeHeld as number) >= 1 && (forgeHeld as number) <= MAX_HELD) item.forgeHeld = forgeHeld as number;
  if (FORGEABLE(known.type) && Number.isInteger(forgeOwed) && (forgeOwed as number) >= 1 && (forgeOwed as number) <= MAX_OWED) item.forgeOwed = forgeOwed as number;
  if (FORGEABLE(known.type) && typeof forgeClaim === 'string' && /^[0-9a-f]{16,64}$/.test(forgeClaim)) item.forgeClaim = forgeClaim;
  // The line the last try raised (HOR-7782): only where the item still holds a temper on it.
  if (typeof forgeLast === 'string' && (item.forge?.t?.[forgeLast] ?? 0) > 0) item.forgeLast = forgeLast;
  upgradeItem(item);
  return item;
}

/** A crafted item's recipe from outside the game (HOR-8111), or null unless each line is a key and a tier 0-3 and its seed a uint32. */
function readRecipe(value: unknown): CraftRecipe | null {
  if (typeof value !== 'object' || value === null) return null;
  const { lines, seed } = value as Record<string, unknown>;
  if (!Array.isArray(lines) || lines.length > MAX_CRAFT_LINES || !Number.isInteger(seed) || (seed as number) < 0 || (seed as number) > 0xffffffff) return null;
  const out: [string, number][] = [];
  for (const line of lines) {
    if (!Array.isArray(line) || line.length !== 2) return null;
    const [key, tier] = line as unknown[];
    if (typeof key !== 'string' || key.length > 64 || !Number.isInteger(tier) || (tier as number) < 0 || (tier as number) > 3) return null;
    out.push([key, tier as number]);
  }
  return { lines: out, seed: seed as number };
}

/** The most lines a crafted item's recipe holds (craft.ts CRAFT_LINES). */
const MAX_CRAFT_LINES = 6;

/** The most essences a save may say an item holds for unanswered tries (Item.forgeHeld): a few lost answers' worth. */
const MAX_HELD = 60;
/** The most essences a save may say are owed back for an item (Item.forgeOwed, HOR-6743). */
const MAX_OWED = 100_000;

/** The most sockets any item holds (HOR-4663): D2's 6. */
const MAX_SOCKETS = 6;

/** A grid cell as an item keeps it; one off any grid is dropped: the item takes the first free one instead (itemGrid.ts). */
function readCell(at: unknown): { x: number; y: number } | null {
  if (typeof at !== 'object' || at === null) return null;
  const { x, y } = at as Record<string, unknown>;
  return isCount(x) && isCount(y) && x < MAX_GRID_COLS && y < MAX_GRID_ROWS ? { x, y } : null;
}

/** A whole number from 0 to MAX_MOD_VALUE: a base defense, a stat's param or level. */
function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_MOD_VALUE;
}

/** A unique's D2 stats from outside the game, or null unless each is a stat's name with sane numbers. */
function readStats(value: unknown): ItemStat[] | null {
  if (!Array.isArray(value) || value.length > MAX_STATS) return null;
  const stats: ItemStat[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) return null;
    const { stat, value: amount, param, level } = entry as Record<string, unknown>;
    if (typeof stat !== 'string' || !STAT_NAME.test(stat)) return null;
    if (typeof amount !== 'number' || !Number.isInteger(amount) || Math.abs(amount) > MAX_MOD_VALUE) return null;
    if ((param !== undefined && !isCount(param)) || (level !== undefined && !isCount(level))) return null;
    stats.push({ stat, value: amount, ...(isCount(param) && { param }), ...(isCount(level) && { level }) });
  }
  return stats;
}

/** A set item's green bonuses from outside the game (HOR-174): at most setitems.txt's five places, each as readStats reads stats. */
function readBonus(value: unknown): ItemStat[][] | null {
  if (!Array.isArray(value) || value.length > MAX_BONUS_PLACES) return null;
  const places: ItemStat[][] = [];
  for (const place of value) {
    const stats = readStats(place);
    if (!stats || stats.length > MAX_STATS / 4) return null;
    places.push(stats);
  }
  return places;
}

/**
 * Brings a saved item up to date, in place: its poison from before HOR-235 takes its mods of now (upgradePoison), a
 * unique under an old name takes D2's (HOR-122), one from before HOR-164 rolls its D2 properties now (once
 * itemstats.json is in; until then it keeps its old mods), every unique's mods are worked out again from its stats, and
 * a runeword on a class base from before HOR-4921 gets its base's automagic mod, and one from before HOR-5878 its
 * StaffMods (upgradeRuneword). True when it rolled
 * new stats or mods or changed old poison, so the save is worth writing.
 */
export function upgradeItem(item: Item): boolean {
  const poisoned = upgradePoison(item);
  const restored = restoreRuneword(item);
  const unparred = upgradeUnparred(item);
  const automagicGained = upgradeRuneword(item);
  const rolled = upgradeUnique(item) || upgradeSetItem(item);
  return upgradeSockets(item) || rolled || poisoned || restored || unparred || automagicGained;
}

/**
 * A unique or set item found before HOR-4663 gets the sockets its row gives it (ownSockets), as it would drop with them
 * now: Rune Master its 3-5 as it rolled them, Hone Sundan its 3. True when it gained them, so the save is written.
 */
function upgradeSockets(item: Item): boolean {
  const own = ownSockets(item);
  // Its own follow its stats: one whose stats were rolled again as it loaded (upgradeUnique) takes the new count, never
  // fewer than the jewels already in it.
  if (own === 0 || item.sockets === own || (item.socketed?.length ?? 0) > own) return false;
  item.sockets = own;
  return true;
}

/**
 * A runeword that dropped with its runes' stats alone (HOR-4922: its extraction's runes.txt row read no properties of
 * its own, runesOnly) rolled again with them, once the tables hold them: from its seed where its stamp is this build's,
 * so it is what its roll makes now (rollMatches), anew at its item level otherwise. Its base and ethereal stay. True
 * when it rolled.
 */
function restoreRuneword(item: Item): boolean {
  const def = item.rarity === 'runeword' && Array.isArray(item.stats) ? RUNEWORD_BY_NAME.get(item.name) : undefined;
  const base = def && BASE_BY_NAME.get(item.base);
  if (!def || !base || !runesOnly(def.name, def.runes, runeSlot(base), item.stats!)) return false;
  const again = rolledAgain(item);
  const stats = again?.stats ?? rollRunewordStats(def.name, def.runes, runeSlot(base), item.roll?.[2] ?? def.lvl);
  if (!stats) return false;
  item.stats = stats;
  if (again?.defense !== undefined) item.defense = again.defense;
  return true;
}

/**
 * A unique's, set item's or runeword's func-17 line with no par (itemStats.ts unparredPlaces), rolled 0 before HOR-4305,
 * rolled now between its min and max, as D2 1.14d rolls it: from the item's seed where its stamp is this build's, so it
 * is the number its roll makes (rollMatches), anew otherwise. Its mods follow (upgradeRuneword, upgradeUnique,
 * upgradeSetItem). True when one changed.
 */
function upgradeUnparred(item: Item): boolean {
  const stats = item.stats;
  if (!Array.isArray(stats) || (item.rarity !== 'unique' && item.rarity !== 'set' && item.rarity !== 'runeword')) return false;
  const base = BASE_BY_NAME.get(item.base);
  const runes = item.rarity === 'runeword' ? RUNEWORD_BY_NAME.get(item.name)?.runes : undefined;
  const places = unparredPlaces(rangesOf(item), item.name, runes, base && runeSlot(base));
  const zeroed = places.filter((p) => stats[p.index]?.stat === p.stat && stats[p.index].value === 0);
  if (zeroed.length === 0) return false;
  const again = rolledAgain(item)?.stats;
  for (const { index, stat, min, max } of zeroed) {
    const seeded = again?.[index]?.stat === stat ? again[index].value : 0;
    stats[index] = { ...stats[index], value: seeded || min + Math.floor(simRandom() * (max - min + 1)) };
  }
  return true;
}

/**
 * A runeword's mods worked out again from its D2 stats (HOR-180), as a unique's are, and its base's automagic mods
 * (HOR-4921) and StaffMods (HOR-5878) kept, which no D2 stat holds. It never lacks them: none drops without the tables.
 *
 * One on a class base saved before HOR-4921, with no automagic mod, gets the one its seed rolls (rolledAgain: rolled
 * last, after its stats and defense), the mod it would have dropped with: every load of the same stored save gives the
 * same one, and the save is written back with it (upgradeItem's true), so it's never rolled again. One with any
 * automagic mod is left as it is, and so is one its seed can't roll again (no stamp or another ROLL_VERSION's, as a
 * leaderboard record's packed items, or the tables not in). The same for StaffMods: one stamped before them (STAFF_ROLL)
 * gets those its seed rolls, drawn after its automagic, none as often as D2 rolls none, and its stamp says it has them.
 * True when it gained any or was stamped anew.
 */
function upgradeRuneword(item: Item): boolean {
  const base = item.rarity === 'runeword' && Array.isArray(item.stats) ? BASE_BY_NAME.get(item.base) : undefined;
  if (!base) return false;
  const kept = item.mods.filter((mod) => mod.auto || mod.staff);
  const autoGained = !kept.some((mod) => mod.auto) && AUTOMAGIC[base.itype];
  const staffGained = item.roll && item.roll[0] < STAFF_ROLL && staffSkills(base.itype).length > 0;
  const again = autoGained || staffGained ? rolledAgain(item) : null;
  const gained = (again?.mods ?? []).filter((mod) => (autoGained && mod.auto) || (staffGained && mod.staff));
  item.mods = [...uniqueMods(base, item.stats!, isEthereal(item)), ...kept, ...gained];
  if (!(staffGained && again)) return gained.length > 0;
  item.roll = [STAFF_ROLL, ...item.roll!.slice(1)] as RollStamp;
  return true;
}

/**
 * A set item's mods worked out again from its D2 stats (HOR-174), as a unique's are; one dropped before the tables had
 * set items (an extraction older than HOR-174's) rolls its properties and green bonuses now, as upgradeUnique rolls a
 * unique from before HOR-164. One saved before its always-on bonus stats (HOR-5125: Trang-Oul's Claws' +25% to Poison
 * Skill Damage) gets them after its own, as its seed rolls them now (rollMatches).
 */
function upgradeSetItem(item: Item): boolean {
  if (item.rarity !== 'set') return false;
  const base = BASE_BY_NAME.get(item.base);
  if (!base) return false;
  if (Array.isArray(item.stats)) {
    const had = item.stats;
    const missing = alwaysOnStats(item.name, item.roll?.[2] ?? SET_BY_NAME.get(item.name)?.lvl ?? 1).filter((s) => !had.some((o) => o.stat === s.stat && o.param === s.param));
    if (missing.length) item.stats = [...had, ...missing];
    item.mods = uniqueMods(base, item.stats);
    return missing.length > 0;
  }
  const def = SET_BY_NAME.get(item.name);
  const rolled = def && def.base === item.base ? rollSetItemStats(def.name, def.lvl) : null;
  if (!rolled) return false;
  Object.assign(item, rolledSetItem(base, rolled));
  return true;
}

function upgradeUnique(item: Item): boolean {
  if (item.rarity !== 'unique') return false;
  if (Object.hasOwn(RENAMED_UNIQUES, item.name)) item.name = RENAMED_UNIQUES[item.name];
  const base = BASE_BY_NAME.get(item.base);
  if (!base) return false;
  if (Array.isArray(item.stats)) {
    const brought = upgradeOwnUnique(item, base);
    item.mods = uniqueMods(base, item.stats, isEthereal(item));
    return brought;
  }
  const def = UNIQUES.find((d) => d.name === item.name && d.base === item.base);
  const stats = def && rollUniqueStats(def.name, def.lvl);
  if (!stats) return false;
  Object.assign(item, rolledUnique(base, stats, isEthereal(item)));
  return true;
}

/**
 * A unique of ours found under a row it had before (ownUniques.ts OWN_PAST, HOR-9177: Krampus's Horns' proc before its
 * Blizzard and Holy Freeze) brought up to its row, in place; true if it was. Its stats and defense are what its seed
 * rolls on the row now, as makeUnique would have made it (rollMatches then holds it to them), drawn apart from the
 * world's generator; with no seed, the row's fixed stats, its defense kept. Its Forge state stays as it is: a row of ours
 * keeps every line of the one before in its place, so each temper stays on the line it raised. Never without the tables.
 */
function upgradeOwnUnique(item: Item, base: Base): boolean {
  const past = OWN_PAST[item.name];
  const stats = item.stats;
  if (!past || !stats || !hasItemStats()) return false;
  const ilvl = item.roll?.[2] ?? KRAMPUS_HORNS_ILVL;
  const same = (a: readonly ItemStat[], b: readonly ItemStat[]) =>
    a.length === b.length && a.every((s, i) => s.stat === b[i].stat && s.value === b[i].value && s.param === b[i].param && s.level === b[i].level);
  if (!past.some((row) => same(stats, fixedRowStats(row.props, ilvl)))) return false;
  const seed = item.roll?.[1];
  const now =
    seed === undefined
      ? { stats: fixedRowStats(OWN_UNIQUES[item.name].props, ilvl), defense: item.defense }
      : seeded(seed, () => {
          const rolled = rollUniqueStats(item.name, ilvl);
          return rolled && { stats: rolled, defense: rollDefense(base.name, rolled) };
        });
  if (!now) return false;
  item.stats = now.stats;
  if (now.defense === undefined) delete item.defense;
  else item.defense = now.defense;
  return true;
}

/**
 * Each voodoo head's automagic row (automagic.txt group 305) with what it was saved as before HOR-235: the flat damage
 * its poisonmindam and poisonmaxdam made, each half its dose (value × length ÷ 256 ÷ 2), in that order.
 */
const OLD_HEAD_POISON = AUTOMAGIC.head.map((row) => {
  const [min, max, length] = row.props.map((p) => p.min);
  return { row, flat: [min, max].map((v) => (v * length) / 256 / 2) };
});

/**
 * An item's poison saved before HOR-235 as its mods are now, in place; true if any changed. HOR-230's poisonDamage, a
 * frame's poison that was its min and max alike, becomes the pair. A voodoo head's automagic poison, saved as the two
 * auto flatDamage mods it did, becomes the mods of the automagic row whose numbers they are (OLD_HEAD_POISON); one that
 * matches no row keeps its flat damage, which does what it did.
 */
function upgradePoison(item: Item): boolean {
  let changed = false;
  let mods = item.mods.flatMap((mod): Mod[] => {
    if ((mod.stat as string) !== LEGACY_POISON) return [mod];
    changed = true;
    const flags = { ...(mod.implicit && { implicit: true }), ...(mod.auto && { auto: true }) };
    return [
      { stat: 'poisonMinDamage', value: mod.value, ...flags, ...(mod.length !== undefined && { length: mod.length }) },
      { stat: 'poisonMaxDamage', value: mod.value, ...flags },
    ];
  });
  const base = BASE_BY_NAME.get(item.base);
  const flat = mods.filter((mod) => mod.auto && mod.stat === 'flatDamage');
  const old = base?.itype === 'head' && flat.length === 2 && OLD_HEAD_POISON.find((o) => o.flat.every((v, i) => v === flat[i].value));
  if (base && old) {
    changed = true;
    mods = mods.flatMap((mod) => (mod === flat[0] ? autoMods(old.row) : mod === flat[1] ? [] : [mod]));
  }
  if (changed) item.mods = mods;
  return changed;
}

/** A unique's D2 stats with its base defense and the mods they make. */
function rolledUnique(base: Base, stats: ItemStat[], ethereal = false): Pick<Item, 'stats' | 'defense' | 'mods'> {
  const defense = rollDefense(base.name, stats);
  return { stats, mods: uniqueMods(base, stats, ethereal), ...(defense !== undefined && { defense }) };
}

/** The base's own stat (an ethereal one's on its ethereal damage), then what the unique's D2 stats do here. */
function uniqueMods(base: Base, stats: ItemStat[], ethereal = false): Mod[] {
  return [...baseMods(base, ethereal), ...statMods(stats)];
}

/** The base's own stat: a weapon's Attack Damage on its damage, ethereal's half again on an ethereal one (HOR-1024). */
function baseMods(base: Base, ethereal: boolean): Mod[] {
  if (!base.implicit) return [];
  if (!ethereal || base.implicit.stat !== 'attackDamage') return [{ ...base.implicit }];
  const [min, max] = baseDamage(base, true).two ?? baseDamage(base, true).one!;
  return [{ ...base.implicit, value: Math.round(attackDamageOf((min + max) / 2)) }];
}

/** The uniques uniqueitems.txt makes ethereal (UniqueDef.ethereal): Ghostflame, Shadow Killer, Ethereal Edge, Wraith Flight. */
const ETHEREAL_UNIQUES = new Set(UNIQUES.filter((d) => d.ethereal).map((d) => d.name));

/**
 * Whether the item is ethereal: one of D2's ethereal uniques (HOR-1024), worked out from its name so saved ones are too,
 * or a runeword that rolled ethereal (HOR-180, Item.ethereal).
 */
export function isEthereal(item: Pick<Item, 'rarity' | 'name' | 'ethereal'>) {
  return (item.rarity === 'unique' && ETHEREAL_UNIQUES.has(item.name)) || (item.rarity === 'runeword' && !!item.ethereal);
}

/**
 * A weapon base's one- and two-hand damage, ethereal's where `ethereal`: D2 sets an ethereal item's mindamage, maxdamage
 * and two-hand damage to 3 × base / 2, rounded down (D2MOO D2Common Items.cpp, IFLAG_ETHEREAL), and Enhanced Damage
 * then raises that.
 */
function baseDamage(base: Base, ethereal: boolean): { one?: [number, number]; two?: [number, number] } {
  const eth = (range?: [number, number]) => range && (ethereal ? (range.map((v) => Math.floor((3 * v) / 2)) as [number, number]) : range);
  return { one: eth(base.oneHand), two: eth(base.twoHand) };
}

/** A weapon's D2 one- and two-hand damage (weapons.txt), ethereal's where it is: what a mercenary's blow adds (HOR-1682). */
export function weaponDamage(item: Item): { one?: [number, number]; two?: [number, number] } {
  const base = BASE_BY_NAME.get(upgradedBase(item));
  return base && !isWirtsLeg(item) ? baseDamage(base, isEthereal(item)) : {};
}

/**
 * A stat gear can have: a base stat (an own key, so not "toString"), or a class tree's skilltab or a class's skills
 * as treeStat and classSkillStat write them.
 */
function isStat(stat: unknown): stat is StatId {
  if (typeof stat !== 'string') return false;
  if (Object.hasOwn(STAT_TEXT, stat)) return true;
  const tree = treeOfStat(stat);
  if (tree) return treeStat(tree.cls, tree.page) === stat;
  const cls = classOfStat(stat);
  return !!cls && classSkillStat(cls) === stat;
}

/**
 * Whether the item can sit in that equipment slot: its own type's, either hand for a ring, the shield's for a quiver
 * (HOR-715) and for a weapon `cls` can hold in its left hand (canDualWield, HOR-374).
 */
export function fitsSlot(item: Item, slot: EquipSlot, cls?: ClassName) {
  if (item.type === 'ring') return slot === 'ring1' || slot === 'ring2';
  // A quiver (HOR-715) sits in the left hand, the shield's slot, as D2's.
  if (item.type === 'quiver') return slot === 'shield';
  if (slot === 'shield' && item.type === 'weapon') return !!cls && canDualWield(item, cls);
  return slot === item.type;
}

export function itemSize(item: Item): [number, number] {
  if (isWirtsLeg(item)) return WIRTS_LEG_ROW.size;
  if (isQuestItem(item)) return questItemSize(item);
  return BASE_BY_NAME.get(item.base)?.size ?? [1, 1];
}

/**
 * Wirt's Leg (HOR-376): weapons.txt leg, D2's quest item (quest 1), a club of 1×3 cells (invwidth, invheight) dealing
 * 2-8 (mindam, maxdam). Griswold drops it in Tristram (cowLevel.ts). It's an item like any other in the inventory and
 * the stash, but it isn't a base drops roll, Charsi won't buy it (D2's vendors take no quest item), and no hero wears
 * it here.
 */
export const WIRTS_LEG = "Wirt's Leg";
const WIRTS_LEG_ROW = { size: [1, 3] as [number, number], oneHand: [2, 8] as [number, number] };
/** Its item box's last line: D2's voice, a hint and nothing more. */
export const WIRTS_LEG_HINT = 'Bring it back to Tristram, in a harder world.';

export const isWirtsLeg = (item: Pick<Item, 'base'>) => item.base === WIRTS_LEG;

/** A new Wirt's Leg, in D2's unique gold. */
export function wirtsLeg(): Item {
  return { id: newId(), base: WIRTS_LEG, type: 'weapon', rarity: 'unique', name: WIRTS_LEG, level: 0, mods: [] };
}

/**
 * The classes an item is restricted to: its base's (an orb's Sorceress), its class skill tabs' ("+2 to Fire Skills
 * (Sorceress Only)") and its class skills' ("+2 to Necromancer Skill Levels"). Empty means anyone can use it; more
 * than one class means no one can.
 */
export function itemClasses(item: Item): ClassName[] {
  const classes = new Set<ClassName>();
  const base = BASE_BY_NAME.get(item.base)?.cls;
  if (base) classes.add(base);
  for (const mod of item.mods) {
    const cls = statClass(mod.stat);
    if (cls) classes.add(cls);
  }
  // A unique's single skills too, even one this game's kit hasn't got: Bane Ash's Fire Bolt and Warmth are the Sorceress's.
  for (const cls of statClasses(item.stats ?? [])) classes.add(cls);
  return [...classes];
}

/**
 * Whether `cls` can equip the item. As in D2, only class-only bases (the Sorceress's orbs) refuse other classes;
 * another class's skill-tab affix doesn't stop anyone wearing the item, it just does nothing for them (its line
 * shows in red).
 */
export function canEquip(item: Item, cls: ClassName): boolean {
  if (isWirtsLeg(item) || isQuestItem(item) || isCharm(item)) return false;
  const base = BASE_BY_NAME.get(item.base)?.cls;
  return !base || base === cls;
}

/** A charm (HOR-1367): no slot takes it, and it counts from the Charms window alone. */
export const isCharm = (item: Pick<Item, 'type'>) => item.type === 'charm';

/**
 * A charm's line in its box (HOR-1367): D2's "Keep in Inventory to Gain Bonus" (its string 0x4fd6, under the base lines),
 * with the window it counts from here.
 */
export const CHARM_LINE = 'Keep in the Charms Window to Gain Bonus';

/** One line of an item's hover box. */
export interface ItemLine {
  text: string;
  /** The base's own (white) rather than a property (blue). */
  implicit: boolean;
  /** Keeps `cls` from using it, or does nothing for it: D2's red. */
  unusable: boolean;
  /** A D2 property with nothing it does in this game: greyed. */
  inert?: boolean;
  /**
   * What it could roll, "[10-30]" (HOR-3192): the box shows it after the line in grey while Alt is held, on the Shift
   * compare, or with Options' STAT RANGES on (statRanges.ts). None for a line that doesn't roll (a base's own, a fixed one).
   */
  range?: string;
  /**
   * A set item's own colours (HOR-174): green for a green bonus on and a piece of its set worn, gold for its set's name
   * and the set's own bonuses on. A piece not worn is `unusable`, D2's red.
   */
  tone?: 'set' | 'gold';
  /**
   * A line the item's set or its sockets add (setLines, socketedLines), never one of its own: Charsi's Forge marks none,
   * whatever its words (HOR-6794: Sazabi's set's All Resistances read as tempered).
   */
  added?: true;
}

/**
 * The item's hover lines. With `cls`, the lines that keep that class from using it are flagged `unusable` (D2's red),
 * and so is its Required Level (HOR-451) above character level `clvl`, which per-level properties read at too. A unique
 * lists D2's own lines. No item asks the hero Strength or Dexterity (HOR-175); with `wearer` (the mercenary, his panel
 * open, HOR-1682) the box adds D2's Required Dexterity and Required Strength and reads all three against him. A set
 * item's lists its set after its properties (setLines), read against the gear `worn` by whoever is looking. `left`: the
 * charges it has left this run (HOR-3570), where its charge lines read "(12/30 Charges)"; unset, full.
 */
export function describeItem(
  item: Item,
  cls?: ClassName,
  clvl = 1,
  wearer?: Wearer,
  worn: Partial<Record<EquipSlot, Item>> = {},
  left?: ChargesLeft,
): { name: string; base: string | null; lines: ItemLine[]; price: number } {
  // Its tempers' numbers in its lines (HOR-6256), and the Forge's line last. The forged copy stands in its own slot,
  // so a tempered set piece worn still reads as worn and its green bonuses on (HOR-7174).
  const forgedOne = forgedItem(item);
  const seen = forgedOne === item ? worn : (Object.fromEntries(Object.entries(worn).map(([slot, on]) => [slot, on === item ? forgedOne : on])) as typeof worn);
  const box = describeRolled(forgedOne, cls, clvl, wearer, seen, left);
  const forged = forgeLines(item);
  return forged.length ? { ...box, lines: [...box.lines, ...forged], price: sellPrice(item) } : box;
}

/**
 * The Forge's lines (HOR-6256), after D2's "Socketed (n)", as the box's last: "Tempered (3/6)", its tempers against the
 * most it holds (HOR-7784, the owner, 12 Nov: "make a ui ux that explain that you get 2 temper changes per mod line up
 * to ten"). Nothing else: an item whose Hellforge failed says nothing of it (HOR-9247, the owner, 8 Dec: "Remove it:
 * the item shows nothing after a failure"). It said "Hellforge Failed" in red from HOR-8321, when a failure was for
 * good; since HOR-9015 the item goes again at its cap, and players read the line as a brick that stayed.
 */
function forgeLines(item: Item): ItemLine[] {
  const lines: ItemLine[] = [];
  const held = itemTempers(item);
  if (held) lines.push({ text: temperedText(held, itemTemperMost(item)), implicit: true, unusable: false });
  return lines;
}

/** A tempered item's line (HOR-6256), as D2's "Socketed (n)" reads: its tempers against its most (HOR-7784). */
export const temperedText = (held: number, most: number) => `Tempered (${held}/${most})`;

function describeRolled(
  item: Item,
  cls?: ClassName,
  clvl = 1,
  wearer?: Wearer,
  worn: Partial<Record<EquipSlot, Item>> = {},
  left?: ChargesLeft,
): { name: string; base: string | null; lines: ItemLine[]; price: number } {
  if (isWirtsLeg(item)) {
    const [min, max] = WIRTS_LEG_ROW.oneHand;
    return {
      name: item.name,
      base: null,
      lines: [
        { text: `One-Hand Damage: ${min} to ${max}`, implicit: true, unusable: false },
        { text: WIRTS_LEG_HINT, implicit: true, unusable: false },
      ],
      price: 0,
    };
  }
  if (isQuestItem(item)) {
    const box = describeQuestItem(item);
    // A Codex's box opens with its stack's Quantity line, as the essences' do (2027-01-02), in D2's own words.
    return isCodex(item) ? { ...box, lines: [quantityLine(item), ...box.lines] } : box;
  }
  const base = BASE_BY_NAME.get(item.base);
  const baseCls = base?.cls;
  if (item.stats && base && hasItemStats()) {
    const box = describeUnique(item, item.rarity === 'runeword' ? [...item.stats, ...automagicStats(item, base), ...staffStats(item, base)] : item.stats, base, cls, clvl, wearer, left);
    return { ...box, lines: [...box.lines, ...setLines(item, clvl, worn)], price: sellPrice(item) };
  }
  // A weapon's D2 damage first, as D2 lists it: one-hand, two-hand or both (a two-handed sword). Raised by its own
  // Enhanced Damage, then +min and +max (with their per-level shares at `clvl`), in blue, as a unique's is
  // (describeUnique) and as D2's box shows a magic or rare weapon's (HOR-2476: it showed the base's numbers alone).
  const damage = base ? weaponDamageLines(item, base, clvl) : [];
  // D2's order: by descpriority, highest first (a stable sort keeps the order of equals). A unique's mods from its D2
  // stats (when the tables have gone) can be fractions or nothing: whole numbers, none left at 0. One line a stat, as
  // D2 adds them up: an Amazon bow's automagic +1 and its Bowyer's +2 read "+3 to Bow and Crossbow Skills".
  // Its jewels' too (HOR-4663), summed into its own lines as D2's box sums them; a line they add to shows no range.
  const jewels = socketedMods(item);
  const joined = new Set(jewels.map((mod) => mod.stat));
  const summed = new Map<StatId, Mod>();
  for (const mod of [...item.mods, ...jewels]) {
    if (mod.implicit || POISON_STATS.has(mod.stat)) continue;
    const same = summed.get(mod.stat);
    summed.set(mod.stat, same ? { ...same, value: same.value + mod.value } : { ...mod });
  }
  // Poison as one line too, its dose over its seconds (poisonOf): an affix's, a voodoo head's automagic and both.
  const poison = poisonOf([...item.mods, ...jewels]);
  if (poison) summed.set('poisonMinDamage', { stat: 'poisonMinDamage', value: Math.max(poison.min, poison.max) });
  // A caster's weapon's Attack Damage under its Base Damage, as any weapon's reads (casterAttackDamage).
  const casterAttack: Mod[] = casterAttackDamage(item) ? [{ stat: 'attackDamage', value: casterAttackDamage(item), implicit: true }] : [];
  const shown = [...item.mods.filter((mod) => mod.implicit), ...casterAttack, ...[...summed.values()].map((mod) => ({ ...mod, value: Math.round(mod.value) }))].filter(
    (mod) => mod.value !== 0,
  );
  // The four resistances alike read as one, as D2's res-all (an auric shield's automagic): "All Resistances +20".
  const resists = shown.filter((mod) => !mod.implicit && ALL_RESISTS.includes(mod.stat));
  const allResist = resists.length === ALL_RESISTS.length && resists.every((mod) => mod.value === resists[0].value);
  const resisted = allResist ? shown.filter((mod) => mod.implicit || mod.stat === ALL_RESISTS[0] || !ALL_RESISTS.includes(mod.stat)) : shown;
  // An element's min and max damage read as one line, on the min's: "Adds 1-5 Fire Damage".
  const added = (stat: StatId) => resisted.find((mod) => !mod.implicit && mod.stat === stat);
  const maxOf = (mod: Mod) => (mod.implicit ? undefined : DAMAGE_PAIRS.find(([min]) => min === mod.stat));
  const listed = resisted.filter((mod) => mod.implicit || !DAMAGE_PAIRS.some(([min, max]) => mod.stat === max && added(min)));
  const sorted = listed.sort((a, b) => statPriority(b.stat) - statPriority(a.stat));
  const mods = sorted.map((mod) => {
    // An armour's own Damage Reduction is its Defense once Defense is its own stat (HOR-5089): D2's "Defense:" line,
    // raised by its Enhanced Defense and a unique's +Defense (itemDefense).
    // Without the tables (no base's Defense known) it reads as before.
    const armour = DEFENSE_ROLLS && mod.implicit && mod.stat === 'damageReduction' && (item.defense ?? baseDefense(item.base)) !== undefined;
    const implicit = armour ? () => `${itemString('ItemStats1h').trim() || 'Defense:'} ${itemDefense(item)}` : mod.implicit && IMPLICIT_TEXT[mod.stat as BaseStatId];
    // A StaffMods mod reads as D2 words its single skill (HOR-5878): "+3 to Battle Orders (Barbarian Only)".
    const staff = mod.staff && base ? staffLine(mod, base, clvl) : null;
    const only = staff ? (staff.cls ?? null) : statClass(mod.stat);
    const all = allResist && !mod.implicit && mod.stat === ALL_RESISTS[0];
    const pair = maxOf(mod);
    const max = pair && added(pair[1]);
    // What it could roll (HOR-3192): an affix's, not a base's own, a per-level one or a poison's dose.
    const ranged = !mod.implicit && base && !PER_LEVEL_TEXT[mod.stat as BaseStatId] && !(poison && mod.stat === 'poisonMinDamage') && !joined.has(mod.stat) && !(pair && joined.has(pair[1]));
    const range = ranged ? modRange(item, base, mod.stat, pair && max ? pair[1] : undefined) : undefined;
    return {
      text: staff
        ? staff.text
        : implicit
          ? implicit(mod.value)
          : all
            ? `All Resistances +${mod.value}`
            : pair && max
              ? addedDamage(pair[2], mod.value, max.value)
              : poison && mod.stat === 'poisonMinDamage'
                ? poisonText(poison)
                : PER_LEVEL_TEXT[mod.stat as BaseStatId]
                  ? PER_LEVEL_TEXT[mod.stat as BaseStatId]!(statPerLevel(mod.stat, mod.value, clvl))
                  : statText(mod.stat, mod.value, left),
      implicit: !!mod.implicit,
      unusable: !!cls && !!only && only !== cls,
      ...(INERT_STATS.has(mod.stat) && { inert: true }),
      ...(range && { range }),
    };
  });
  // A shield's Chance to Block under its base stats, as D2 lists it, for the class looking at it.
  const block = base && cls && chanceToBlock(base, cls);
  if (block) mods.unshift({ text: `${itemString('ItemStats1r').trim() || 'Chance to Block:'} ${block}%`, implicit: true, unusable: false });
  const implicits = mods.filter((line) => line.implicit);
  // A class item's "(Sorceress Only)", under its base stats like D2's, then its Required Level.
  const only = baseCls ? [{ text: CLASS_TREES[baseCls].only, implicit: true, unusable: !!cls && baseCls !== cls }] : [];
  // A charm's D2 line (HOR-1367), where D2 has "Keep in Inventory to Gain Bonus".
  if (base?.type === 'charm') only.push({ text: CHARM_LINE, implicit: true, unusable: false });
  // Larzuk's Essence's (HOR-4663): its quantity and what it does.
  only.push(...stackLines(item));
  // Its sockets last, as D2's (HOR-4663): "Socketed (n)", the jewels' stats summed into the lines above.
  const sockets = item.sockets ? [{ text: socketedText(item.sockets), implicit: false, unusable: false }] : [];
  return {
    name: item.name,
    // D2 shows the base under rare, set and unique names.
    base: item.rarity === 'rare' || item.rarity === 'set' || item.rarity === 'unique' ? item.base : null,
    lines: [...damage, ...implicits, ...only, ...requirementLine(item, cls, clvl, wearer), ...mods.filter((line) => !line.implicit), ...sockets],
    price: sellPrice(item),
  };
}

/**
 * What a magic or rare item's line of `stat` could roll (HOR-3192), in the line's own numbers ("[10-30]"; an element's
 * damage "[1-3]-[8-12]" with `maxStat`): the range of the affix it rolled from. An item doesn't keep its affixes, so it's
 * the one that rolls on its base with that stat and a range holding its value: of those, the one its name says (a magic
 * item's "of the Fox"), else the narrowest. None for a stat two sources add up (two affixes, the base's automagic), a
 * fixed one, or one no affix explains.
 */
function modRange(item: Item, base: Base, stat: StatId, maxStat?: StatId): string | undefined {
  const one = (which: StatId): [number, number] | null => {
    const from = item.mods.filter((m) => m.stat === which && !m.implicit);
    if (from.length !== 1 || from[0].auto) return null;
    const value = from[0].value;
    const fits = AFFIXES.flatMap((a): { a: Affix; r: [number, number] }[] => {
      const r: [number, number] | null =
        a.stat === which || a.d2?.alike?.includes(which) ? [a.min, a.max] : a.d2?.also?.stat === which ? [a.d2.also.min, a.d2.also.max] : null;
      return r && value >= Math.min(...r) && value <= Math.max(...r) && affixFits(a, base, a.cls) ? [{ a, r: [Math.min(...r), Math.max(...r)] }] : [];
    });
    const named = fits.find(({ a }) => item.name.split(/\s+/).length > 1 && item.name.includes(a.name));
    const pick = named ?? fits.sort((x, y) => x.r[1] - x.r[0] - (y.r[1] - y.r[0]))[0];
    return pick && pick.r[0] !== pick.r[1] ? pick.r : null;
  };
  // In the line's numbers: a percent kept as a share reads as its percent (statText's), as the line's value does.
  const shown = (which: StatId, [min, max]: [number, number]) => {
    const number = (v: number) => Number(/[-+]?\d+(?:\.\d+)?/.exec(statText(which, v))?.[0] ?? v);
    return rangeText([number(min), number(max)]);
  };
  if (maxStat) {
    const [low, high] = [one(stat), one(maxStat)];
    if (!low && !high) return undefined;
    const value = (which: StatId) => item.mods.find((m) => m.stat === which && !m.implicit)?.value ?? 0;
    return `${low ? shown(stat, low) : value(stat)}-${high ? shown(maxStat, high) : value(maxStat)}`;
  }
  const r = one(stat);
  return r ? shown(stat, r) : undefined;
}

/**
 * A magic, rare or normal weapon's damage lines (HOR-2476), as D2's box reads them: its base's damage (ethereal's half
 * again), Enhanced Damage raising both ends, Enhanced Maximum Damage a level the most, then +min and +max (Maximum
 * Damage a level at character level `clvl`) added; the most always above the least. Blue where a property raises it.
 * Only the box's: a blow counts the same mods as it always has (gearTotals).
 */
function weaponDamageLines(item: Item, base: Base, clvl: number): ItemLine[] {
  const total = (stat: StatId) => item.mods.reduce((sum, mod) => (mod.stat === stat ? sum + mod.value : sum), 0);
  const [ed, addMin, addMax] = [total('enhancedDamage'), total('minDamage'), total('maxDamage')];
  const levelMax = statPerLevel('maxDamagePerLevel', total('maxDamagePerLevel'), clvl);
  const levelEd = statPerLevel('maxDamagePercentPerLevel', total('maxDamagePercentPerLevel'), clvl);
  const raised = ed !== 0 || addMin !== 0 || addMax !== 0 || levelMax !== 0 || levelEd !== 0;
  const range = ([min, max]: [number, number]): [number, number] => {
    const low = Math.floor((min * (100 + ed)) / 100) + addMin;
    const high = Math.floor((max * (100 + ed + levelEd)) / 100) + addMax + levelMax;
    return [Math.round(low), Math.round(raised ? Math.max(low + 1, high) : high)];
  };
  const line = (text: string): ItemLine => ({ text, implicit: !raised, unusable: false });
  const { one, two } = baseDamage(base, isEthereal(item));
  const [oneLow, oneHigh] = one ? range(one) : [0, 0];
  const [twoLow, twoHigh] = two ? range(two) : [0, 0];
  return [...(one ? [line(`One-Hand Damage: ${oneLow} to ${oneHigh}`)] : []), ...(two ? [line(`Two-Hand Damage: ${twoLow} to ${twoHigh}`)] : [])];
}

/**
 * D2's "Required Level: 62" (HOR-451), white, or red for `cls` below it at character level `clvl` while gearLevelRule
 * is on (the item is worn but gives nothing yet). None for an item that asks 1 or nothing, as D2 lists none.
 */
function requirementLine(item: Item, cls: ClassName | undefined, clvl: number, wearer?: Wearer): ItemLine[] {
  const req = requiredLevel(item, cls);
  const level = req <= 1 ? [] : [{ text: `${itemString('ItemStats1p').trim() || 'Required Level:'} ${req}`, implicit: true, unusable: wearer ? req > wearer.level : gearLevelRule && !!cls && req > clvl }];
  if (!wearer) return level;
  // The mercenary's (HOR-1682): D2's Required Dexterity and Required Strength above it, red where he falls short.
  const { str, dex } = itemNeeds(item, cls);
  return [
    ...(dex > 0 ? [{ text: `${itemString('ItemStats1f').trim() || 'Required Dexterity:'} ${dex}`, implicit: true, unusable: dex > wearer.dexterity }] : []),
    ...(str > 0 ? [{ text: `${itemString('ItemStats1e').trim() || 'Required Strength:'} ${str}`, implicit: true, unusable: str > wearer.strength }] : []),
    ...level,
  ];
}

/**
 * A unique's box, in D2's order: its defense or weapon damage (blue where its properties raise it, with its per-level
 * damage at character level `clvl`), a class item's "(Sorceress Only)", its Required Level (HOR-451), then its
 * properties in descpriority order (itemStats.ts describeStats).
 */
function describeUnique(item: Item, stats: ItemStat[], base: Base, cls: ClassName | undefined, clvl: number, wearer?: Wearer, left?: ChargesLeft) {
  const total = (stat: string) => stats.reduce((sum, s) => (s.stat === stat ? sum + s.value : sum), 0);
  const lines: ItemLine[] = [];
  const line = (text: string, raised = false) => lines.push({ text, implicit: !raised, unusable: false });
  // A runeword's runes in gold, quoted, as D2 spells them under its base (HOR-180): 'JahIthBer'.
  const runes = runesOf(item);
  if (runes) lines.push({ text: `'${runes.join('')}'`, implicit: false, unusable: false, tone: 'gold' });
  if (item.defense !== undefined) {
    // D2's: the base defense raised by Enhanced Defense, then Defense added.
    const [ed, ac] = [total('item_armor_percent'), total('armorclass')];
    line(`${itemString('ItemStats1h')} ${Math.floor((item.defense * (100 + ed)) / 100) + ac}`, ed !== 0 || ac !== 0);
  }
  // Enhanced Damage raises the weapon's own damage, then +min and +max add to it; the most is always above the least.
  // HOR-1307: the most at character level `clvl` too, as levelledTotals counts a blow there and D2's box shows it.
  // Maximum Damage a level (item_maxdamage_perlevel, op 4) adds to it as +max does: Buriza-Do Kyanon at 99, 412. Enhanced
  // Maximum Damage a level (item_maxdamage_percent_perlevel, op 5) is a percent of the weapon's own beside Enhanced
  // Damage's: Hellslayer at 60, 98 to 520 (520.6 in play).
  const [ed, addMin, addMax] = [total('item_maxdamage_percent'), total('mindamage'), total('maxdamage')];
  const levelMax = statPerLevel('maxDamagePerLevel', total('item_maxdamage_perlevel'), clvl);
  const levelEd = statPerLevel('maxDamagePercentPerLevel', total('item_maxdamage_percent_perlevel'), clvl);
  const damage = (label: string, [min, max]: [number, number]) => {
    const low = Math.floor((min * (100 + ed)) / 100) + addMin;
    const high = Math.max(low + 1, Math.floor((max * (100 + ed + levelEd)) / 100) + addMax + levelMax);
    line(`${itemString(label)} ${low} ${itemString('ItemStast1k')} ${high}`, ed !== 0 || addMin !== 0 || addMax !== 0 || levelMax !== 0 || levelEd !== 0);
  };
  // An ethereal unique's is ethereal's half again, as D2's box shows it (HOR-1024).
  const { one, two } = baseDamage(base, isEthereal(item));
  if (one) damage('ItemStats1l', one);
  if (two) damage('ItemStats1m', two);
  // A shield's Chance to Block, D2's: armor.txt's and the class's BlockFactor, blue where Increased Chance of Blocking adds.
  const block = cls && chanceToBlock(base, cls);
  if (block) line(`${itemString('ItemStats1r').trim()} ${block + total('toblock')}%`, total('toblock') !== 0);
  if (base.cls) lines.push({ text: CLASS_TREES[base.cls].only, implicit: true, unusable: !!cls && base.cls !== cls });
  if (base.type === 'charm') lines.push({ text: CHARM_LINE, implicit: true, unusable: false });
  lines.push(...requirementLine(item, cls, clvl, wearer));
  // A runeword's automagic stats (automagicStats) sum with its own, so a line they add to has no row's range.
  const ranges = itemRanges(item.name, rangesOf(item), runes ?? [], runeSlot(base));
  for (const s of stats.slice(item.stats?.length ?? stats.length)) ranges.delete(rangeKey(s.stat, s.param));
  for (const stat of describeStats(stats, clvl, ranges, left)) {
    lines.push({ text: stat.text, implicit: false, unusable: !!cls && !!stat.cls && stat.cls !== cls, ...(stat.inert && { inert: true }), ...(stat.range && { range: stat.range }) });
  }
  // D2's "Indestructible" after its properties (HOR-5632), for a row with properties.txt's indestruct, which sets no stat
  // but the durability to none: only where its base has durability to lose, as D2's box reads it.
  if (indestructibleRow(item.rarity, item.name) && !baseInfo(base.name).noDurability) line(itemString('ModStre9s') || INDESTRUCTIBLE_LINE, true);
  // Last, as D2's: an ethereal runeword's ETHEREAL_LINE and its sockets, filled with its runes ("Socketable" and the
  // count D2's code adds to it); an ethereal unique's ETHEREAL_LINE alone (HOR-5118: Wraith Flight read as not ethereal).
  // A unique's or set item's own sockets, or Larzuk's (HOR-4663), the jewels' lines above, as D2's are.
  const sockets = runes?.length ?? item.sockets ?? 0;
  if (!runes) lines.push(...socketedLines(item, cls, clvl));
  if (sockets > 0) {
    const socketed = socketedText(sockets);
    line(isEthereal(item) || item.ethereal ? `${ETHEREAL_LINE}, ${socketed}` : socketed, true);
  } else if (isEthereal(item)) line(ETHEREAL_LINE, true);
  return { name: item.name, base: item.base, lines };
}

/** D2's "Socketed (n)" (HOR-180, HOR-4663): its "Socketable" string, and the count D2's code adds to it. */
export const socketedText = (sockets: number) => `${itemString('Socketable') || 'Socketed'} (${sockets})`;

/**
 * What an item's jewels add, as D2's box lists them on the item (HOR-4663): their mods summed into lines, as a magic
 * item's are. None for an item with no jewel.
 */
function socketedLines(item: Item, cls?: ClassName, clvl = 1): ItemLine[] {
  const mods = socketedMods(item);
  if (mods.length === 0) return [];
  const all: Item = { id: 'socketed', base: JEWEL, type: 'jewel', rarity: 'magic', name: JEWEL, level: 0, mods };
  return describeItem(all, cls, clvl)
    .lines.filter((line) => !line.implicit)
    .map((line) => ({ ...line, added: true as const }));
}

/** D2's "Quantity:" line on a stack (HOR-4663, HOR-2581 for the Codex), in D2's own words where the tables have them. */
function quantityLine(item: Item): ItemLine {
  return { text: `${itemString('ItemStats1i') || 'Quantity:'} ${stackCount(item)}`, implicit: true, unusable: false };
}

/** D2's "Quantity:" line on a stack (HOR-4663), and Larzuk's words under it on his Essence, or what the others pay for. */
function stackLines(item: Item): ItemLine[] {
  if (!isStackable(item)) return [];
  const quantity = quantityLine(item);
  const use = ESSENCE_PAYS[item.base as EssenceBase];
  if (use) return [quantity, { text: use, implicit: true, unusable: false }];
  if (!isLarzuk(item)) return [quantity];
  return [
    quantity,
    { text: itemString('Addsocketsui2') || ESSENCE_LINE, implicit: true, unusable: false },
    // How it's used (HOR-6544): a click on its count beside the keys (a finger's second tap, HOR-8315) lifts one, then
    // the item to socket. Players who moved the stack onto an item saw it swap and read the essence as broken or gone
    // (6 reports since 20261104.2).
    { text: TOUCH ? ESSENCE_USE.touch : ESSENCE_USE.mouse, implicit: true, unusable: false },
  ];
}

/**
 * What the other three essences pay for, under their Quantity (HOR-8682: their boxes said a name and a count alone): the
 * Forge spends the Burning ones (forgeAnvil.ts), Tools of the Trade's Reroll and Raise the other two (craft.ts CRAFT_COSTS).
 */
const ESSENCE_PAYS: Partial<Record<EssenceBase, string>> = {
  [TERROR_ESSENCE]: "Tempers and improves items at Charsi's Forge",
  [HATRED_ESSENCE]: 'Rerolls the cards in Tools of the Trade',
  [DESTRUCTION_ESSENCE]: 'Raises a Tools of the Trade card one tier',
};

/** Larzuk's Essence's box line (HOR-4663): D2's Larzuk's words as he asks for an item, without the tables. */
export const ESSENCE_LINE = 'Choose the item to which you wish to add sockets.';

/**
 * How Larzuk's Essence is used (HOR-6544, Game.ts liftToUse): since HOR-8315 off its count beside the keys, a click (a
 * finger's second tap) lifts one into the hand.
 */
export const ESSENCE_USE = { mouse: 'Click, then click the item to socket', touch: 'Tap again, then tap the item to socket' };

/**
 * A set item's lines after its own properties (HOR-174): its green bonuses, in green where the gear `worn` turns them on
 * (only while it's worn itself); its set's name in gold, and each piece of the set, green where it's worn, red where it
 * isn't; then the set's own bonuses (sets.txt's partial ones and the full set's), in gold where they're on. Every bonus
 * is listed, the ones off in grey (HOR-3159, as D2R's box does: 1.14's showed only what's on), each where it falls in
 * its row, so a player choosing pieces sees what more of the set would bring. None for any other item.
 */
function setLines(item: Item, clvl: number, worn: Partial<Record<EquipSlot, Item>>): ItemLine[] {
  const set = setOf(item);
  if (!set) return [];
  const names = wornSetNames(worn);
  // Off: grey, with no tone of its own (ItemLine.tone is the colour of a bonus that's on).
  const statLines = (stats: ItemStat[], tone: ItemLine['tone'], off = false): ItemLine[] =>
    describeStats(stats, clvl).map((stat) => ({ text: stat.text, implicit: false, unusable: false, ...(off ? { inert: true } : { tone }), ...(stat.inert && { inert: true }) }));
  const on = Object.values(worn).includes(item) ? bonusPlacesOn(item.name, set.pieces, names) : [];
  const count = set.pieces.filter((piece) => names.has(piece)).length;
  const tiers = setBonusStats(set.set);
  const lines: ItemLine[] = [
    ...(item.bonus ?? []).flatMap((stats, place) => statLines(stats, 'set', !on.includes(place))),
    { text: set.set, implicit: false, unusable: false, tone: 'gold' },
    ...set.pieces.map((piece): ItemLine => (names.has(piece) ? { text: piece, implicit: false, unusable: false, tone: 'set' } : { text: piece, implicit: false, unusable: true })),
    // sets.txt's partial bonus k is on from k + 2 pieces worn, the full set's with all (setBonusesOn).
    ...(tiers ? [...tiers.partial.flatMap((stats, k) => statLines(stats, 'gold', count < k + 2)), ...statLines(tiers.full, 'gold', count < set.pieces.length)] : []),
  ];
  return lines.map((line) => ({ ...line, added: true }));
}

/** A shield's D2 Chance to Block in `cls`'s hands, before Increased Chance of Blocking: armor.txt's and BlockFactor. */
function chanceToBlock(base: Base, cls: ClassName) {
  return base.type === 'shield' ? shieldBlock(base.name) + blockFactor(cls) : 0;
}

/**
 * Whether the item takes both of `cls`'s hands: bows, crossbows, staves, spears, polearms, two-handed axes and swords
 * (weapons.txt 2handed). As in D2 the Barbarian
 * swings a two-handed sword in one hand, so he can keep his shield.
 */
export function isTwoHanded(item: Item, cls: ClassName): boolean {
  const base = BASE_BY_NAME.get(item.base);
  return !!base?.twoHand && !(base.oneOrTwo && cls === 'barbarian');
}

/**
 * Whether `cls` can hold the weapon in its left hand, in the shield's place (HOR-374), as D2 lets two classes dual
 * wield: the Barbarian any one-handed weapon (and a two-handed sword, which he swings in one hand), the Assassin a claw.
 * Bows, staves and the rest that take both hands never go there.
 */
export function canDualWield(item: Item, cls: ClassName): boolean {
  if (item.type !== 'weapon' || !canEquip(item, cls)) return false;
  if (cls === 'assassin') return BASE_BY_NAME.get(item.base)?.kind === 'claw';
  return cls === 'barbarian' && !isTwoHanded(item, cls);
}

/** The weapon in the left hand (HOR-374): a dual wielder's second weapon, in the shield slot. */
export function offhandWeapon(equipped: Partial<Record<EquipSlot, Item>>): Item | undefined {
  return equipped.shield?.type === 'weapon' ? equipped.shield : undefined;
}

/**
 * Whether `weapon` in the right hand and `left` in the left (a shield, a quiver, or a dual wielder's second weapon) go
 * together, as in D2: a quiver only beside its own kind of weapon (Arrows a bow, Bolts a crossbow, HOR-715), nothing
 * else beside a two-handed weapon, and the Assassin's second claw only beside a claw.
 */
function wornTogether(weapon: Item, left: Item, cls: ClassName): boolean {
  const quiverOf = BASE_BY_NAME.get(left.base)?.quiverOf;
  if (quiverOf) return isItemType(BASE_BY_NAME.get(weapon.base)?.itype ?? '', quiverOf);
  if (isTwoHanded(weapon, cls)) return false;
  return left.type !== 'weapon' || cls !== 'assassin' || BASE_BY_NAME.get(weapon.base)?.kind === 'claw';
}

/**
 * What equipping `item` in `slot` (its own type's by default) takes off, as D2 does: the other hand's, when the two
 * don't go together (wornTogether): the shield for a two-handed weapon, a two-handed weapon for a shield, a quiver for
 * any weapon but its own kind and that weapon for it (HOR-715), and the Assassin's second claw for a weapon that isn't
 * one.
 */
export function displacedBy(
  item: Item,
  equipped: Partial<Record<EquipSlot, Item>>,
  cls: ClassName,
  // A quest item is never worn (canEquip): only gear comes here.
  slot: EquipSlot = wornSlot(item.type as WornType),
): EquipSlot[] {
  const other: EquipSlot | null = slot === 'weapon' ? 'shield' : slot === 'shield' ? 'weapon' : null;
  const held = other && equipped[other];
  if (!other || !held || held === item) return [];
  return wornTogether(slot === 'weapon' ? item : held, slot === 'weapon' ? held : item, cls) ? [] : [other];
}

/** Whether a worn set's two hands go together (wornTogether), as the game never puts on otherwise. */
export function handsFit(equipped: Partial<Record<EquipSlot, Item>>, cls: ClassName): boolean {
  return !equipped.weapon || !equipped.shield || wornTogether(equipped.weapon, equipped.shield, cls);
}

export function sellPrice(item: Item): number {
  // Charsi buys no quest item but the Horadric Codex (HOR-2939), a unique's price.
  if (isWirtsLeg(item) || isBound(item)) return 0;
  // A stack's for each (HOR-4663); an item's jewels sell with it, for its price and theirs, as D2's.
  const own = (SELL_PRICE[item.rarity] + item.level * 2) * stackCount(item);
  return own + (item.socketed ?? []).reduce((sum, jewel) => sum + sellPrice(jewel), 0);
}

/**
 * The chance a Terror tier's boss drops Larzuk's Essence (HOR-4663, the owner, 3 Nov: "only TZ, only drop by TZ boss,
 * MF related"), on its own roll beside his items, at no Magic Find (essenceChance raises it): Terror's chase, as Path
 * of Exile's currency drops on its own roll. A tier drops some 9-12 items (pickups.ts ENDGAME_UNIQUE's measure), about a
 * tenth of a jewel among them (JEWEL_WEIGHT), so a socket waits about as often as a jewel drops.
 */
export const ESSENCE_CHANCE = 0.12;

/**
 * ESSENCE_CHANCE with `magicFind`, raised as D2 raises a unique's chance (diminishedMagicFind's unique factor): 300%
 * Magic Find a little more than doubles it, and no amount takes it past three and a half times.
 */
export function essenceChance(magicFind: number): number {
  return Math.min(1, ESSENCE_CHANCE * (1 + diminishedMagicFind(magicFind, MF_FACTOR.unique) / 100));
}

/**
 * One Larzuk's Essence (HOR-4663), of price level `level` (sellPrice): normal, with no stat of its own; or one of
 * `base`'s, the other essence, Charsi's Burning Essence of Terror (HOR-6256).
 */
export function makeEssence(level: number, count = 1, base: EssenceBase = ESSENCE): Item {
  return { id: newId(), base, type: 'essence', rarity: 'normal', name: base, level: madeLevel(level), mods: [], ...(count > 1 && { count }) };
}

/**
 * The chance a Terror drop brings a Burning Essence of Terror beside it (HOR-6256, the owner, 4 Nov: "rare drops too,
 * like a charm"): about one in 12 tier clears, as the design said. A charm's share of the drop types' weight (0.74%)
 * gave about one in three: the 20261105.1 balance check's tier clears drop some 46 items each (chests, champions,
 * random uniques), not the 10 that share was worked out on (HOR-6667, the owner, 5 Nov: "ppl say they drop too much").
 * HOR-8179 took it away with the Pit; HOR-8852 brought it back, in The Siege too (pickups.ts dropItem).
 */
export const TERROR_ESSENCE_ODDS = 1 / 550;

/** A tier's boss drops one more Burning Essence of Terror every this many tiers (HOR-7024). */
export const ESSENCE_TIERS = 50;

/**
 * The Burning Essences of Terror a tier's boss drops always (HOR-7024, the owner, 8 Nov: one more every ESSENCE_TIERS
 * tiers): 1 below tier 50, 2 from 50, 3 from 100. Players farmed tier 1 in two-minute runs for the one a deep tier paid.
 */
export const bossEssences = (tier: number) => 1 + Math.floor(Math.max(0, tier) / ESSENCE_TIERS);

/**
 * The Burning Essences of Terror the treasure thief pays caught (HOR-8313, the owner, 19 Nov, from a suggestion on
 * Discord): what a tier's boss drops always at the tier he's
 * caught in (bossEssences), so a catch in The Siege pays a Pit clear's own count at the same tier without its act's, its
 * stray's or its chance's one more; in a Normal, Nightmare or Hell run (no tier) one. One stack, at most STACK_MOST.
 * Measured on the endgame economy's live heroes (docs/balance/2026-11-19-thief-essences.md): a farming player's
 * thieves pay a small share of what an hour of the Pit pays, so the Pit stays the essences' source.
 */
export const thiefEssences = (tier: number | null | undefined) => Math.min(STACK_MOST, bossEssences(tier ?? 0));

/**
 * A Terror tier's boss pays one more item every this many tiers (HOR-8179, the Pit: no loot before him; the endgame
 * economy, decided 17 Nov, docs/balance/2026-11-17-endgame-economy.md): a reward that grows with depth, never a farm,
 * the items' volume The Siege's. An hour of the push pays 5-13% of the uniques an hour of The Siege pays the same hero.
 */
export const PICK_TIERS = 100;

/**
 * The items a Terror tier's boss drops as he falls (HOR-8179): his quest drop (combat.ts DROPS.actBossQuest, D2's
 * Andarielq and its kin), then his ordinary drop and one more every PICK_TIERS tiers (DROPS.actBoss): 2 below tier 100,
 * 3 from 100, 5 at 300, 12 at 1000.
 */
export const bossPicks = (tier: number) => 2 + Math.floor(Math.max(0, tier) / PICK_TIERS);


/**
 * Where an item goes when equipped: rings fill the free hand first, and so does a dual wielder's second weapon (`cls`'s,
 * HOR-374): into the empty left hand beside the weapon it goes with.
 */
/** The slot a worn type goes in: its own, the first ring's for a ring, the shield's for a quiver (HOR-715). */
export function wornSlot(type: WornType): EquipSlot {
  return type === 'ring' ? 'ring1' : type === 'quiver' ? 'shield' : type;
}

export function equipSlotFor(item: Item, equipped: Partial<Record<EquipSlot, Item>>, cls?: ClassName): EquipSlot {
  if (item.type === 'weapon' && cls && equipped.weapon && equipped.weapon !== item && !equipped.shield && canDualWield(item, cls)) {
    if (wornTogether(equipped.weapon, item, cls)) return 'shield';
  }
  if (item.type !== 'ring') return wornSlot(item.type as WornType);
  if (!equipped.ring1) return 'ring1';
  if (!equipped.ring2) return 'ring2';
  return 'ring1';
}

/**
 * The gear's stats added up. With a weapon in each hand (HOR-374, HOR-4644), as D2 counts them, each weapon's
 * damage-related stats (handStat: its damage, elements and poison, Attack Rating, Deadly Strike, Crushing Blow, Life
 * Stolen, its procs on striking...) count only for its own hand's blows: the totals are the right hand's, leftHandTotals
 * the left hand's and `offhandAttackDamage` its Attack Damage, each with the other weapon's other stats (its skills,
 * life, resistances...) counting as every other item's do, and each weapon's speed at half (halfSpeed). A weapon alone
 * in the left hand strikes as the right would. Sets worn add their bonuses (withSetBonuses).
 */
export function gearTotals(worn: Partial<Record<EquipSlot, Item>>, charms: readonly Item[] = []): StatTotals {
  // A set's bonuses for what of it is worn, on its items (HOR-174). A whole set's own a weapon would carry (one all of
  // whose pieces worn are weapons: Bul-Kathos' Children) are the hero's, every blow's as D2's, so they count as a charm's.
  // Each item's jewels are its own (HOR-4663, withSocketed): a weapon's count for its hand's blows.
  const wide: Mod[] = [];
  const equipped = withSetBonuses(withSocketed(worn), wide);
  // The Charms window's (HOR-1367), counted with every item's but a hand's own weapon: one Gheed's Fortune.
  const working = workingCharms(charms);
  if (wide.length > 0) working.push({ id: 'set', base: '', type: 'charm', rarity: 'set', name: '', level: 0, mods: wide });
  const left = offhandWeapon(equipped);
  const right = equipped.weapon;
  if (left && right) {
    const [l, r] = [halfSpeed(left), halfSpeed(right)];
    const totals = handTotals({ ...equipped, weapon: r, shield: handless(l) }, working);
    const leftHand = handTotals({ ...equipped, weapon: l, shield: handless(r) }, working);
    totals.offhandAttackDamage = leftHand.attackDamage;
    LEFT_HANDS.set(totals, leftHand);
    const held = withHeldWeapon(totals, right);
    // D2 swings a weapon in each hand at their two speeds' average (Units.cpp UpdateAnimSpeed, HOR-6337).
    held.weaponSpeed = ((BASE_BY_NAME.get(right.base)?.speed ?? 0) + (BASE_BY_NAME.get(left.base)?.speed ?? 0)) / 2;
    return held;
  }
  const totals = !left ? handTotals(equipped, working) : handTotals({ ...equipped, weapon: left, shield: undefined }, working);
  return withHeldWeapon(totals, right ?? left);
}

/**
 * What `mods` alone add to the hero's totals, for applyGear to put on and take off again (HOR-7670: Metamorphosis's
 * marks, gearSkills.ts): counted as a charm's are, less what nothing worn gives. They hold no weapon: applyGear takes
 * them with `worn` false, beside the gear's (HOR-8256).
 */
export function modTotals(mods: readonly Mod[]): StatTotals {
  const bare = gearTotals({});
  const totals = gearTotals({}, [{ id: '', base: '', type: 'charm', rarity: 'magic', name: '', level: 0, mods: [...mods] }]);
  for (const key of Object.keys(totals) as (keyof StatTotals)[]) {
    const [on, off] = [totals[key], bare[key]];
    if (typeof on === 'number' && typeof off === 'number') (totals as Record<string, number>)[key] = on - off;
  }
  return totals;
}

/** The totals with the held weapon's Strength and Dexterity bonus and its kind. */
function withHeldWeapon(totals: StatTotals, held: Item | undefined): StatTotals {
  // Strength's and Dexterity's share by the weapon that strikes (HOR-1068): the right hand's, or the left's alone.
  if (held) {
    const bonus = weaponBonus(held.base);
    totals.strBonus = bonus.str;
    totals.dexBonus = bonus.dex;
    const itype = ITEM_TYPE_CODES.indexOf(BASE_BY_NAME.get(held.base)?.itype ?? '');
    if (itype >= 0) totals.weaponType = itype;
    totals.weaponSpeed = BASE_BY_NAME.get(held.base)?.speed ?? 0;
  }
  return totals;
}

/**
 * The uniques D2 lets a hero carry one of (uniqueitems.txt carry1, HOR-1367): Gheed's Fortune, the Hellfire Torch and
 * Annihilus (HOR-6135), each its own, so the three count together. D2 refuses to pick up a second (it checks every page
 * but a corpse's); here the Charms window refuses one, and a second one in it some other way (an edited save) gives
 * nothing.
 */
export const CARRY_ONE = new Set(["Gheed's Fortune", 'Hellfire Torch', 'Annihilus']);

/** The ubers' charms (HOR-6135), which no unique roll reaches (UNIQUES: lvl 110). */
export type UberCharm = 'Hellfire Torch' | 'Annihilus';

/**
 * One of the ubers' charms (HOR-6135), its D2 properties rolled at item level `ilvl` from a seed as any unique's: the
 * Torch's class among the seven, the eight with the Warlock (randclassskill, itemStats.ts classSkillMax, HOR-9480). What gives one: Uber Tristram's fall, the
 * Diablo Clone's (HOR-2136, HOR-406), and ?chase in a dev build (Game.ts layChase).
 */
export function makeUberCharm(name: UberCharm, ilvl: number): Item {
  return makeUnique(UNIQUES.find((def) => def.name === name)!, ilvl, ilvl);
}

/** The charms that count, of those in the Charms window (HOR-1367): charms alone, and one of each CARRY_ONE unique. */
export function workingCharms(charms: readonly Item[]): Item[] {
  const seen = new Set<string>();
  return charms.filter((item) => {
    if (!isCharm(item)) return false;
    if (item.rarity !== 'unique' || !CARRY_ONE.has(item.name)) return true;
    if (seen.has(item.name)) return false;
    seen.add(item.name);
    return true;
  });
}

/**
 * What the Charms window's charms give (HOR-1367), as D2's box words each stat, a line a stat added up over every charm
 * that counts (workingCharms): its lines but the base's. None with no charm.
 */
export function charmTotalsLines(charms: readonly Item[], cls?: ClassName, clvl = 1): ItemLine[] {
  const mods = workingCharms(charms).flatMap((item) => item.mods.filter((mod) => !mod.implicit));
  if (mods.length === 0) return [];
  const all: Item = { id: 'charms', base: CHARM_BASES[2].name, type: 'charm', rarity: 'magic', name: CHARM_BASES[2].name, level: 0, mods };
  return describeItem(all, cls, clvl).lines.filter((line) => !line.implicit);
}

/** The item without the stats only its own hand gets (handStat): the other hand's weapon, as the totals of one hand see it. */
function handless(item: Item): Item {
  return { ...item, mods: item.mods.filter((mod) => !handStat(mod.stat)) };
}

/** A weapon of a dual wielder's, its speed stats (SPEED_STATS) at half. */
function halfSpeed(item: Item): Item {
  return { ...item, mods: item.mods.map((mod) => (SPEED_STATS.has(mod.stat) ? { ...mod, value: mod.value / 2 } : mod)) };
}

/** Each hand's totals with a weapon in each (gearTotals): the left hand's, where only the right's are the totals. */
const LEFT_HANDS = new WeakMap<StatTotals, StatTotals>();

/** The left hand's totals of a dual wielder's gearTotals (HOR-4644), undefined with one weapon or none. */
export function leftHandTotals(t: StatTotals): StatTotals | undefined {
  return LEFT_HANDS.get(t);
}

function handTotals(equipped: Partial<Record<EquipSlot, Item>>, charms: readonly Item[] = []): StatTotals {
  const totals = Object.fromEntries(Object.keys(STAT_TEXT).map((stat) => [stat, 0])) as StatTotals;
  const items = [...Object.values(equipped), ...charms];
  for (const item of items) {
    if (!item) continue;
    for (const mod of item.mods) if (!POISON_STATS.has(mod.stat)) totals[mod.stat] = (totals[mod.stat] ?? 0) + mod.value;
    if (item === equipped.weapon) totals.weaponEnhancedDamage = item.mods.reduce((sum, mod) => (mod.stat === 'enhancedDamage' ? sum + mod.value : sum), 0);
    // An armour's Enhanced Defense raises its own defense, as D2's does: its Damage Reduction (HOR-258), a magic or rare
    // one's and a unique's alike (HOR-312).
    const enhanced = enhancedDefenseReduction(item.mods.reduce((sum, mod) => (mod.stat === 'enhancedDefense' ? sum + mod.value : sum), 0));
    totals.damageReduction += enhanced;
    totals.armorDefense = (totals.armorDefense ?? 0) + itemDefense(item);
    // Of it, her Defense's (HOR-5089): its base's own (an implicit Damage Reduction), its Enhanced Defense and a
    // unique's +Defense (armorclass, itemStats.ts EFFECTS: a sixtieth of a percent a point).
    const implicit = item.mods.reduce((sum, mod) => (mod.implicit && mod.stat === 'damageReduction' ? sum + mod.value : sum), 0);
    const armorclass = item.stats?.reduce((sum, st) => (st.stat === 'armorclass' ? sum + st.value : sum), 0) ?? 0;
    totals.defenseReduction = (totals.defenseReduction ?? 0) + enhanced + implicit + armorclass * DEFENSE_REDUCTION;
  }
  // Poison as its least and most dose in points and how long it lasts, the gear's added up as D2 adds a character's
  // (poisonOf).
  const poison = poisonOf(items.flatMap((item) => item?.mods ?? []));
  totals.poisonMinDamage = poison?.min ?? 0;
  totals.poisonMaxDamage = poison?.max ?? 0;
  totals.poisonFrames = poison?.frames ?? 0;
  // D2's weapon properties, kept as D2 words them, do what HOR-164 tuned them to: added damage of every element its
  // average as flat damage, and Attack Rating's points what a unique's tohit did. Not poison's dose: D2's is a poison
  // over its length on the monster hit, never more damage on the blow (applyGear's Player.gearPoison, HOR-3566). As
  // flat damage, one +50 charm raised every blow's Attack Damage, a Strafe's hundreds a second.
  totals.attackDamage += totals.enhancedDamage * ENHANCED_ATTACK_DAMAGE;
  totals.flatDamage += ADDED_DAMAGE.reduce((sum, stat) => sum + totals[stat], 0) / 2;
  // Gear's own Faster Cast Rate apart (HOR-6337): D2's speeds spells alone, so a weapon skill's attack rate leaves it out.
  totals.gearFcr = totals.fcr;
  totals.fcr += totals.attackSpeed * ATTACK_SPEED_CAST_RATE + totals.manaLeech * MANA_INCOME + totals.mana * MANA_POOL;
  // Damage Reduced by N and Replenish Life in D2's points, a magic affix's and a unique's alike (HOR-313).
  totals.damageReduction += totals.damageReduced * DAMAGE_REDUCED_PERCENT;
  totals.regen += totals.replenishLife * REPLENISH_LIFE_REGEN + totals.stamina * STAMINA_REGEN;
  totals.attackRating += totals.attackRatingPoints * AR_PER_POINT;
  // A charm's +N Defense (HOR-1367) as a unique's armorclass: a sixtieth of a percent of Damage Reduction a point.
  totals.damageReduction += totals.defense * DEFENSE_REDUCTION;
  totals.defenseReduction = (totals.defenseReduction ?? 0) + totals.defense * DEFENSE_REDUCTION;
  // And in D2's points, a magic armour's +Defense with it (HOR-5089).
  totals.armorDefense = (totals.armorDefense ?? 0) + totals.defense;
  // Flat damage adds to every blow of the weapon, as D2's does: its average on the weapon's own, through the same
  // square root that makes a weapon's Attack Damage (weapon()), so a Short Sword gains more from it than a Phase Blade.
  const weapon = equipped.weapon && BASE_BY_NAME.get(equipped.weapon.base);
  const held = weapon && baseDamage(weapon, isEthereal(equipped.weapon!));
  // A two-handed sword the Barbarian swings in one hand beside a shield or a second weapon (weapons.txt 1or2handed) deals
  // its one-hand damage, as D2's does (HOR-3610): its base's Attack Damage, the two-hand average's, is its one-hand's.
  const oneHanded = !!weapon?.oneOrTwo && !!equipped.shield && !!held?.one && !!held.two;
  if (oneHanded && weapon?.implicit?.stat === 'attackDamage') {
    const [one, two] = [held!.one!, held!.two!];
    totals.attackDamage += Math.round(attackDamageOf((one[0] + one[1]) / 2)) - Math.round(attackDamageOf((two[0] + two[1]) / 2));
  }
  const [min, max] = (oneHanded ? held?.one : held?.two) ?? held?.one ?? [0, 0];
  totals.weaponAverage = (min + max) / 2;
  totals.weaponMax = max;
  if (weapon && isEthereal(equipped.weapon!)) {
    // The same hand's damage had it not been ethereal, for a hireling's blow (etherealBlow, HOR-8605).
    const plain = baseDamage(weapon, false);
    const [low, high] = (oneHanded ? plain.one : plain.two) ?? plain.one ?? [0, 0];
    totals.weaponPlainAverage = (low + high) / 2;
  }
  if (equipped.weapon) totals.attackDamage += casterAttackDamage(equipped.weapon);
  if (totals.flatDamage > 0) totals.attackDamage += flatAttackDamage(totals.weaponAverage, 0, totals.flatDamage);
  // A shield blocks with its own Chance to Block (armor.txt), which Increased Chance of Blocking adds to.
  if (equipped.shield?.type === 'shield') {
    totals.shield = 1;
    totals.block += shieldBlock(equipped.shield.base);
  }
  return totals;
}

/**
 * The share of a weapon blow that each element's added damage is (HOR-693), as D2 adds them to a blow: the weapon's own
 * average damage raised by its Enhanced Damage, with the gear's added physical damage, beside each element's added
 * average: fire, cold, lightning and magic. Poison is no share of it, but a poison the blow leaves (Player.gearPoison,
 * HOR-3566). The blow deals each share as its element (combat.ts damageEnemy), so a physical immune still takes a
 * Lightsabre's magic and lightning. Null with no elemental damage. A dual wielder's right hand's from its totals, the
 * left's from leftHandTotals (Player.leftHand, HOR-4644).
 */
export function weaponElements(t: StatTotals): Partial<Record<Element, number>> | null {
  return elementShares(blowOf(t));
}

/**
 * The base average, in D2's points, that what skills add (the holy auras, Dream's among them, Enchant, Fire Claws) is
 * measured against (Player.blow rides and plain, HOR-9040): a Crowbill's 14-34, the smallest of the bases players ran
 * them on (Crowbill, Greater Talons, Phase Blade). Taken against the worn base, their share of the skill's old blow fell
 * about as 1 / its average deep in gear's +skills, so a bigger base lowered the hit (a Berserker Axe's Beast with Dream
 * 0.71 times a Crowbill's at +129) and players hunted the weakest bases. Against one number the aura's part is the same
 * on every base and the base's own damage adds on top: a better base always hits harder (the owner, 3 Dec: "better
 * base should do more damage"). A Crowbill's hit stays what it was; Greater Talons and Phase Blade gain a little.
 */
export const AURA_REFERENCE_AVERAGE = 24;

/** A weapon blow's D2 damage as the gear makes it (Player.blow): what weaponElements() and attackAdds() work from. */
function blowOf(t: StatTotals): NonNullable<Player['blow']> {
  // A stat missing (one stat's worth, tools/loot-ladder.ts) is none.
  const average = (min = 0, max = 0) => (min + max) / 2;
  const elements: Partial<Record<Element, number>> = {};
  for (const [element, v] of [
    ['fire', average(t.fireMinDamage, t.fireMaxDamage)],
    ['cold', average(t.coldMinDamage, t.coldMaxDamage)],
    ['lightning', average(t.lightningMinDamage, t.lightningMaxDamage)],
    ['magic', average(t.magicMinDamage, t.magicMaxDamage)],
  ] as [Element, number][]) {
    if (v > 0) elements[element] = v;
  }
  // The elements' Attack Damage (HOR-4502): their flat damage's, on top of the weapon's and its physical flat damage's.
  let elemental = 0;
  for (const v of Object.values(elements)) elemental += v;
  const flat = t.flatDamage ?? 0;
  return {
    average: t.weaponAverage ?? 0,
    flat,
    physical: Math.max(0, (t.weaponAverage ?? 0) * (1 + (t.enhancedDamage ?? 0) / 100) + average(t.minDamage, t.maxDamage)),
    // What skills add rides the skill's old blow at their share of this (weaponRecipe.ts withElements, HOR-8818): a
    // base of AURA_REFERENCE_AVERAGE's damage, whatever is worn (HOR-9040), raised by the Enhanced Damage, with none of
    // gear's +damage.
    rides: Math.max(0, AURA_REFERENCE_AVERAGE * (1 + (t.enhancedDamage ?? 0) / 100)),
    // What skills add makes its Attack Damage over this (refreshBlow, HOR-8990): AURA_REFERENCE_AVERAGE as well
    // (HOR-9040), none of gear's +damage or elements.
    plain: AURA_REFERENCE_AVERAGE,
    elements,
    attackDamage: t.attackDamage ?? 0,
    elementDamage: elemental > 0 ? flatAttackDamage(t.weaponAverage ?? 0, Math.max(0, flat - elemental), elemental) : 0,
    // D2's recipe (HOR-6337, weaponRecipe.ts): the weapon's average raised by its own Enhanced Damage, gear's +damage
    // added; the rest of the Enhanced Damage goes in the percentage sum. Its two ends as well, for the character
    // screen's Weapon Damage (HOR-8649): the weapon's own least and most (ethereal's, weaponMax) raised the same way,
    // gear's +Minimum and +Maximum Damage on each.
    d2: d2Blow(t),
  };
}

/**
 * A blow's D2 part (Player.blow d2): its average, the Enhanced Damage worn off the weapon, and its two ends. The average
 * is worked out as it always was, not from the ends, so no hit moves by a rounding.
 */
function d2Blow(t: StatTotals): NonNullable<NonNullable<Player['blow']>['d2']> {
  const average = (min = 0, max = 0) => (min + max) / 2;
  const own = 1 + (t.weaponEnhancedDamage ?? 0) / 100;
  const weapon = t.weaponAverage ?? 0;
  const most = t.weaponMax ?? weapon;
  return {
    physical: weapon * own + average(t.minDamage, t.maxDamage),
    offED: ((t.enhancedDamage ?? 0) - (t.weaponEnhancedDamage ?? 0)) / 100,
    min: (2 * weapon - most) * own + (t.minDamage ?? 0),
    max: most * own + (t.maxDamage ?? 0),
  };
}

/**
 * What an ethereal weapon multiplies a hireling's blow by (Player.etherealBlow, HOR-8605, HOR-6568), so it gains what D2
 * 1.14d's does. His blow is his row's damage through attackPower, the gear's Attack Damage: the weapon's 6·√(average)
 * and Enhanced Damage at 0.4 a percent, so ethereal's half again on the base reached him under its square root, an eth
 * Infinity Thresher under +10%. D2 adds his weapon's damage to his own (hireling.txt's, `own`, D2 points), the weapon's
 * base half again if ethereal and raised by its own Enhanced Damage, gear's +Minimum and +Maximum Damage beside it, all
 * times one percentage sum (SUnitDmg.cpp DAMAGE_CalculatePhysicalDamage), so the sum cancels from ethereal's gain:
 * (own + eth × ED + flat) ÷ (own + plain × ED + flat). This is that gain over what the square root already gave, on his
 * blow's physical part (Player.weaponElements' rest): his gear's elements take none, as D2's don't. 1 for a weapon that
 * isn't ethereal; never below 1.
 */
export function etherealBlow(t: StatTotals, own: number, elements: Partial<Record<Element, number>> | null | undefined): number {
  const eth = t.weaponAverage ?? 0;
  const plain = t.weaponPlainAverage;
  if (plain === undefined || !(eth > plain)) return 1;
  const ed = 1 + (t.weaponEnhancedDamage ?? 0) / 100;
  const flat = ((t.minDamage ?? 0) + (t.maxDamage ?? 0)) / 2;
  const d2 = (own + eth * ed + flat) / (own + plain * ed + flat);
  // What the square root gave it: the base's own Attack Damage (baseMods, rounded) and flat damage's on top of it
  // (flatAttackDamage), each from the ethereal average and the plain one.
  const added = Math.max(0, t.flatDamage ?? 0);
  const rooted = (average: number) => Math.round(attackDamageOf(average)) + flatAttackDamage(average, 0, added);
  const all = 1 + (t.attackDamage ?? 0) / 100;
  const old = all / (all - (rooted(eth) - rooted(plain)) / 100);
  let elemental = 0;
  for (const v of Object.values(elements ?? {})) elemental += v ?? 0;
  const physical = Math.max(0, 1 - elemental);
  return Math.max(1, (physical * d2 + (1 - physical)) / old);
}

/**
 * The share of a blow of `blow` that it deals without its elements (Player.weaponPhysical, HOR-4502): the gear's Attack
 * Damage less what their flat damage made, and without `adds`, the Attack Damage auras' and Enchant's put on
 * (Player.attackAddsDamage). D2 adds a blow's elements on top of its physical damage, which a crit doubles; here they
 * raise its Attack Damage, so this is the physical blow they came on top of.
 */
function physicalShare(blow: NonNullable<Player['blow']>, adds = 1) {
  const all = 1 + (blow.attackDamage ?? 0) / 100;
  return (all - (blow.elementDamage ?? 0) / 100) / all / adds;
}

/** Each element's share of a blow of `blow` with `more` added (averages in D2's points by element); null with none. */
function elementShares(blow: NonNullable<Player['blow']>, more: Partial<Record<Element, number>> = {}) {
  const added = new Map<Element, number>();
  for (const parts of [blow.elements, more]) {
    for (const [element, v] of Object.entries(parts) as [Element, number][]) if (v > 0) added.set(element, (added.get(element) ?? 0) + v);
  }
  let elemental = 0;
  for (const v of added.values()) elemental += v;
  if (elemental <= 0) return null;
  return Object.fromEntries([...added].map(([element, v]) => [element, v / (blow.physical + elemental)])) as Partial<Record<Element, number>>;
}

const NO_BLOW: NonNullable<Player['blow']> = { average: 0, flat: 0, physical: 0, elements: {} };

/**
 * Damage added to every attack he makes, average D2 points by element, as gear's added damage is (HOR-1138: D2's Holy
 * Fire, Holy Freeze and Holy Shock give their passivestat, skills.txt Param5 times their damage, to the Paladin's own
 * attacks). It joins the weapon's: its Attack Damage through the same square root as gear's flat damage (gearTotals),
 * and its share of each blow dealt as its element (weaponElements). Gear changing keeps it (applyGear).
 */
export function attackAdds(p: Player, added: Partial<Record<Element, number>> | null) {
  if (added && Object.values(added).some((v) => v > 0)) p.attackAdds = added;
  else delete p.attackAdds;
  refreshBlow(p);
}

/**
 * Enchant's fire on every attack she makes, average D2 points (HOR-1684: an Iron Wolf's, cast on her), beside what the
 * holy auras add (attackAdds): the two are summed, as D2 sums every source of added fire. 0 takes it off.
 */
export function enchantAdds(p: Player, fire: number) {
  if (fire > 0) p.enchantFire = fire;
  else delete p.enchantFire;
  refreshBlow(p);
}

/**
 * Fire Claws' fire on every weapon blow of the Druid's, average D2 points (HOR-4942: D2's Fire Claws adds its own fire to
 * the claw's blow, skills.txt EMin/EMax with its synergies): summed with the auras' and Enchant's fire, as D2 sums every
 * source of added fire. 0 takes it off.
 */
export function fireClawsAdds(p: Player, fire: number) {
  if (fire > 0) p.fireClaws = fire;
  else delete p.fireClaws;
  refreshBlow(p);
}

/**
 * Enchant's fire on every attack, average D2 points, while one her gear cast lasts (HOR-4025, gearSkills.ts: Lava
 * Gout's, Immortal King's Soul Cage's), on whoever wears it. D2 has one Enchant on her at a time, so the stronger of it
 * and a hireling's counts (refreshBlow). 0 takes it off.
 */
export function gearEnchantAdds(p: Player, fire: number) {
  if (fire > 0) p.gearEnchantFire = fire;
  else delete p.gearEnchantFire;
  refreshBlow(p);
}

/**
 * Puts gear's blow, attackAdds' and Enchant's (a hireling's or the gear's, the stronger) together: Player.weaponElements and their Attack Damage on weaponDamage.
 */
function refreshBlow(p: Player) {
  const blow = p.blow ?? NO_BLOW;
  p.weaponDamage /= p.attackAddsDamage ?? 1;
  const more = attackAddsOf(p);
  let extra = 0;
  for (const v of Object.values(more)) extra += v ?? 0;
  // Its Attack Damage is the square root's rise from one base's average, AURA_REFERENCE_AVERAGE, none of the worn
  // base's, gear's +damage or elements (Player.blow plain, HOR-8990, HOR-9040). From the whole blow, each of those
  // lowered the rise (the root flattens), and the hit with it: what auras add multiplies the gear's whole Attack
  // Damage, Enhanced Damage's too, so the rise it lost outweighed what the weapon's own root gained, and with Dream's
  // Holy Shock an ethereal base, a damage charm or a bigger base lowered the hit.
  p.attackAddsDamage = extra > 0 ? 1 + flatAttackDamage(blow.plain ?? blow.average, 0, extra) / 100 : undefined;
  p.weaponDamage *= p.attackAddsDamage ?? 1;
  const elements = elementShares(blow, more);
  if (elements) p.weaponElements = elements;
  else delete p.weaponElements;
  // What a crit doubles at least (HOR-4502): the blow without its elements' Attack Damage.
  const physical = physicalShare(blow, p.attackAddsDamage);
  if (elements && physical < 1) p.weaponPhysical = physical;
  else delete p.weaponPhysical;
  // A dual wielder's left hand's (HOR-4644), with the same auras' adds.
  if (p.leftHand) {
    const left = p.leftHand.blow && elementShares(p.leftHand.blow, more);
    if (left) p.leftHand.weaponElements = left;
    else delete p.leftHand.weaponElements;
    const leftPhysical = p.leftHand.blow ? physicalShare(p.leftHand.blow, p.attackAddsDamage) : 1;
    if (left && leftPhysical < 1) p.leftHand.weaponPhysical = leftPhysical;
    else delete p.leftHand.weaponPhysical;
  }
}

/**
 * What skills and hirelings add to every one of her attacks, average D2 points by element: the holy auras' (attackAdds),
 * Enchant's, a hireling's or the gear's, the stronger, and Fire Claws'. refreshBlow puts them on the blow;
 * weaponRecipe.ts weaponHit rides them on the skill's old blow while gear's own elements go flat (HOR-8656).
 */
export function attackAddsOf(p: Pick<Player, 'attackAdds' | 'enchantFire' | 'gearEnchantFire' | 'fireClaws'>): Partial<Record<Element, number>> {
  const fire = Math.max(p.enchantFire ?? 0, p.gearEnchantFire ?? 0) + (p.fireClaws ?? 0);
  return fire ? { ...p.attackAdds, fire: (p.attackAdds?.fire ?? 0) + fire } : (p.attackAdds ?? {});
}

/** The Attack Damage `more` flat damage adds to a blow of a weapon of `average` damage that has `flat` already. */
function flatAttackDamage(average: number, flat: number, more: number) {
  return attackDamageOf(average + flat + more) - attackDamageOf(average + flat);
}

/**
 * The totals at character level `level`, the per-level stats on the flat stats they scale as D2 adds them (eighths a
 * level, rounded down, or halves: HALF_PER_LEVEL). HOR-365's: Arkaine's Valor's Vitality, Buriza-Do Kyanon's Maximum
 * Damage (half of it flat damage, on the weapon's Attack Damage as gearTotals puts it), Iron Pelt's Defense (Damage
 * Reduction, ÷60 as armorclass's), Skullder's Ire's Magic Find, Spire of Honor's Damage to Demons, Stormspike's
 * Lightning Resist and Razortail's Attacker Takes Damage. HOR-1023's Attack Rating and Bonus to Attack Rating (Trump,
 * Hawkeye, Visionary), on the Attack Rating gearTotals makes. HOR-1019's Strength (Hellslayer), Dexterity (Blackoak
 * Shield), Damage and Attack Rating against Undead (The Vile Husk), Attack Rating against Demons (Guardian Angel), Extra
 * Gold (Blade of Ali Baba), and Enhanced Maximum Damage (Hellslayer, Messerschmidt's Reaver, Eaglehorn) as the Enhanced
 * Damage it makes of a blow. Life, Mana and Deadly Strike a level stay as they are, which applyGear and gearLevelUp
 * take at the hero's level themselves. A stat missing (one stat's worth, tools/loot-ladder.ts) is none.
 */
export function levelledTotals(t: StatTotals, level: number): StatTotals {
  const at = (stat: BaseStatId) => statPerLevel(stat, t[stat] ?? 0, level);
  if (PER_LEVEL_STATS.every((stat) => !at(stat))) return t;
  const l = { ...t };
  const add = (stat: BaseStatId, v: number) => (l[stat] = (l[stat] ?? 0) + v);
  for (const [stat, flat] of LEVELLED) add(flat, at(stat));
  const maxDamage = at('maxDamagePerLevel');
  add('maxDamage', maxDamage);
  // An element's maximum a level (HOR-174) adds half itself as flat damage, as gearTotals takes added damage, beside
  // Maximum Damage's.
  const added = maxDamage + ELEMENT_MAX_PER_LEVEL.reduce((sum, stat) => sum + at(stat), 0);
  if (added) {
    const flat = Math.max(0, t.flatDamage ?? 0);
    add('flatDamage', added / 2);
    add('attackDamage', flatAttackDamage(t.weaponAverage ?? 0, flat, added / 2));
  }
  add('damageReduction', at('defensePerLevel') / 60);
  l.defenseReduction = (l.defenseReduction ?? 0) + at('defensePerLevel') / 60;
  l.armorDefense = (l.armorDefense ?? 0) + at('defensePerLevel');
  // HOR-1023: Attack Rating's points as gearTotals takes them, a quarter of a percent each, beside its percent.
  const attackRating = at('attackRatingPerLevel');
  add('attackRatingPoints', attackRating);
  add('attackRating', attackRating * AR_PER_POINT + at('attackRatingPercentPerLevel'));
  // HOR-1019: against Undead and Demons, a quarter of a percent a point as their flat ones (itemStats.ts EFFECTS).
  add('undeadAttackRating', at('undeadAttackRatingPerLevel') * AR_PER_POINT);
  add('demonAttackRating', at('demonAttackRatingPerLevel') * AR_PER_POINT);
  // Enhanced Maximum Damage: op 5 adds its percent of the weapon's own maximum, beside Enhanced Damage's percent of it
  // (item_maxdamage_percent, op 13), so a blow's average rises by max ÷ (min + max) of what as much Enhanced Damage
  // gives: Hellslayer's +180% at level 60 on a Decapitator's 49-137 is +132.6% Enhanced Damage.
  const average = t.weaponAverage ?? 0;
  const enhanced = average > 0 ? (at('maxDamagePercentPerLevel') * (t.weaponMax ?? 0)) / (2 * average) : 0;
  add('enhancedDamage', enhanced);
  add('attackDamage', enhanced * ENHANCED_ATTACK_DAMAGE);
  return l;
}

/** The per-level stats that are as much of a flat stat a level: Arkaine's Valor's Vitality, Hellslayer's Strength. */
const LEVELLED: [perLevel: BaseStatId, flat: BaseStatId][] = [
  // HOR-174's: an element's maximum, whose added damage levelledTotals puts on the blow too.
  ['fireMaxDamagePerLevel', 'fireMaxDamage'],
  ['coldMaxDamagePerLevel', 'coldMaxDamage'],
  ['lightningMaxDamagePerLevel', 'lightningMaxDamage'],
  ['vitalityPerLevel', 'vitality'],
  ['magicFindPerLevel', 'magicFind'],
  ['demonDamagePerLevel', 'demonDamage'],
  ['lightningResistPerLevel', 'lightningResist'],
  ['thornsPerLevel', 'thorns'],
  ['strengthPerLevel', 'strength'],
  ['dexterityPerLevel', 'dexterity'],
  ['undeadDamagePerLevel', 'undeadDamage'],
  ['goldFindPerLevel', 'goldFind'],
];

const ELEMENT_MAX_PER_LEVEL: BaseStatId[] = ['fireMaxDamagePerLevel', 'coldMaxDamagePerLevel', 'lightningMaxDamagePerLevel'];

const PER_LEVEL_STATS: BaseStatId[] = [
  ...LEVELLED.map(([stat]) => stat),
  'maxDamagePerLevel',
  'defensePerLevel',
  'attackRatingPerLevel',
  'attackRatingPercentPerLevel',
  'undeadAttackRatingPerLevel',
  'demonAttackRatingPerLevel',
  'maxDamagePercentPerLevel',
];

/**
 * The per-level stats D2 takes in halves a level (itemstatcost.txt op param 1), not eighths: the Attack Ratings, against
 * any monster, Undead and Demons.
 */
const HALF_PER_LEVEL = new Set<StatId>(['attackRatingPerLevel', 'attackRatingPercentPerLevel', 'undeadAttackRatingPerLevel', 'demonAttackRatingPerLevel']);
/** A per-level stat's `value` at character level `level`, rounded down: eighths a level, or halves (HALF_PER_LEVEL). */
const statPerLevel = (stat: StatId, value: number, level: number) => (HALF_PER_LEVEL.has(stat) ? Math.floor((value * level) / 2) : perLevel(value, level));

/**
 * The gear's D2 weapon and hit properties added up, as the character screen lists them (HOR-227): only those it has,
 * Deadly Strike with its per-level share at character level `clvl`, poison as its dose over its seconds (HOR-235), and
 * armour's Enhanced Defense and Mana (HOR-258). The screen shows attributes, Damage Reduced and resistances on its own.
 */
export function gearProperties(totals: StatTotals, clvl: number): { label: string; value: string }[] {
  // Maximum Damage with its per-level share (HOR-365).
  const t = levelledTotals(totals, clvl);
  const n = (v: number) => Math.round(v);
  const range = (min: number, max: number) => (n(min) === n(max) ? `+${n(min)}` : `${n(min)}-${n(max)}`);
  const lines: [string, number, string][] = [
    ['Enhanced Damage', t.enhancedDamage, `+${n(t.enhancedDamage)}%`],
    ['Minimum Damage', t.minDamage, `+${n(t.minDamage)}`],
    ['Maximum Damage', t.maxDamage, `+${n(t.maxDamage)}`],
    ['Attack Rating', t.attackRatingPoints, `+${n(t.attackRatingPoints)}`],
    // HOR-258: armour's Enhanced Defense (what it adds to Damage Reduced), and Mana.
    ['Enhanced Defense', t.enhancedDefense, `+${n(t.enhancedDefense)}%`],
    ['Mana', t.mana, `+${n(t.mana)}`],
    ['Fire Damage', t.fireMaxDamage, range(t.fireMinDamage, t.fireMaxDamage)],
    ['Cold Damage', t.coldMaxDamage, range(t.coldMinDamage, t.coldMaxDamage)],
    ['Lightning Damage', t.lightningMaxDamage, range(t.lightningMinDamage, t.lightningMaxDamage)],
    ['Magic Damage', t.magicMaxDamage, range(t.magicMinDamage, t.magicMaxDamage)],
    // Its dose and seconds, as the hover box's line (poisonText).
    ['Poison Damage', t.poisonMaxDamage, `${range(t.poisonMinDamage, t.poisonMaxDamage)} over ${n(t.poisonFrames / 25)} seconds`],
    ['Increased Attack Speed', t.attackSpeed, `+${n(t.attackSpeed)}%`],
    ['Life Stolen Per Hit', t.lifeLeech, `${n(t.lifeLeech)}%`],
    ['Mana Stolen Per Hit', t.manaLeech, `${n(t.manaLeech)}%`],
    ['Crushing Blow', t.crushingBlow, `${n(t.crushingBlow)}%`],
    ['Deadly Strike', t.deadlyStrike + perLevel(t.deadlyPerLevel, clvl), `${n(t.deadlyStrike + perLevel(t.deadlyPerLevel, clvl))}%`],
    ['Open Wounds', t.openWounds, `${n(t.openWounds)}%`],
  ];
  return lines.filter(([, amount]) => Math.round(amount) > 0).map(([label, , value]) => ({ label, value }));
}

// What D2's weapon properties do here (HOR-164's tuning, on HOR-227's stats). Enhanced Damage is 0.4× Attack Damage, as
// the affixes' Damage is tuned. Added damage of any element is half of its min and half of its max: the average it adds
// to a blow. Increased Attack Speed is half as much Faster Cast Rate, as attacks here are skills on the same cooldowns
// as spells; Mana Stolen a whole point of it a point, as what fighting pours in (itemStats.ts MANA_INCOME).
const ENHANCED_ATTACK_DAMAGE = 0.4;
const ADDED_DAMAGE: BaseStatId[] = [
  'minDamage',
  'maxDamage',
  'fireMinDamage',
  'fireMaxDamage',
  'coldMinDamage',
  'coldMaxDamage',
  'lightningMinDamage',
  'lightningMaxDamage',
  'magicMinDamage',
  'magicMaxDamage',
];
/**
 * A weapon's stats that only its own hand's blows get (gearTotals, HOR-374, HOR-4644): those D2's ItemStatCost.txt flags
 * damagerelated, which D2 1.14d counts only for the weapon that strikes. Its damage, elements and poison, Attack Rating,
 * Deadly Strike, Crushing Blow, Open Wounds, Life Stolen, what it does to the monster hit, and against Undead and Demons.
 */
const HAND_STATS = new Set<StatId>([
  ...['attackDamage', 'enhancedDamage', ...ADDED_DAMAGE, 'poisonMinDamage', 'poisonMaxDamage', 'flatDamage'] as const,
  ...['maxDamagePerLevel', 'maxDamagePercentPerLevel', 'fireMaxDamagePerLevel', 'coldMaxDamagePerLevel', 'lightningMaxDamagePerLevel'] as const,
  ...['attackRating', 'attackRatingPoints', 'attackRatingPerLevel', 'attackRatingPercentPerLevel'] as const,
  ...['deadlyStrike', 'deadlyPerLevel', 'crushingBlow', 'openWounds', 'lifeLeech', 'pierce'] as const,
  ...['blindTarget', 'freezeTarget', 'slowTarget', 'fleeTarget', 'knockback', 'ignoreDefense', 'targetDefense', 'defensePerHit', 'preventHeal', 'restInPeace'] as const,
  ...['undeadDamage', 'undeadDamagePerLevel', 'demonDamage', 'demonDamagePerLevel'] as const,
  ...['undeadAttackRating', 'undeadAttackRatingPerLevel', 'demonAttackRating', 'demonAttackRatingPerLevel'] as const,
]);

/** A weapon's procs on striking, on attack and on a kill (gearSkills.ts TRIGGERS), D2's damagerelated too. */
const HAND_PROC = /^proc:(hit|attack|kill):/;

/** A hand's own stat (HAND_STATS), or a proc on striking, on attack or on a kill, D2's damagerelated too; one when struck is every blow's. */
function handStat(stat: StatId) {
  return HAND_STATS.has(stat) || HAND_PROC.test(stat);
}

/**
 * The speed stats of a weapon in each hand: Increased Attack Speed and Mana Stolen (its Faster Cast Rate here, MANA_INCOME).
 * D2 counts each for its own hand's blows; here they're one cooldown speed every skill shares, so each counts half,
 * the two hands' average (HOR-4644).
 */
const SPEED_STATS = new Set<StatId>(['attackSpeed', 'manaLeech']);
const ATTACK_SPEED_CAST_RATE = 0.5;
// HOR-164's tuning of a unique's normal_damage_reduction and hpregen, which a magic affix's take too (HOR-313): a point
// of Damage Reduced is a third of a percent of Damage Reduction, a point of Replenish Life a third of a life a second.
const DAMAGE_REDUCED_PERCENT = 1 / 3;
const REPLENISH_LIFE_REGEN = 1 / 3;
/** A point of D2's stamina as life regeneration (HOR-5223): a third of a Replenish Life point's, a +50 charm 5.6 life a second. */
const STAMINA_REGEN = REPLENISH_LIFE_REGEN / 3;
/** Defense as Damage Reduction, as a unique's armorclass (itemStats.ts EFFECTS): +60 Defense is 1%. */
const DEFENSE_REDUCTION = 1 / 60;

/**
 * An armour's Defense in D2's points (HOR-5089): its base's (a unique's or runeword's as rolled, Item.defense, a magic
 * or rare one's the middle of armor.txt's), raised by its Enhanced Defense, with a unique's +Defense (armorclass). A
 * magic armour's +Defense is a mod, counted with the charms' (handTotals). 0 for a weapon or a jewel.
 */
function itemDefense(item: Item): number {
  const base = item.defense ?? baseDefense(item.base);
  const armorclass = item.stats?.reduce((sum, s) => (s.stat === 'armorclass' ? sum + s.value : sum), 0) ?? 0;
  if (base === undefined) return armorclass;
  const ed = item.mods.reduce((sum, mod) => (mod.stat === 'enhancedDefense' ? sum + mod.value : sum), 0);
  return Math.floor((base * (100 + ed)) / 100) + armorclass;
}

/**
 * Damage Reduction from an item's Enhanced Defense (HOR-258). D2's Enhanced Defense multiplies the item's defense, and
 * this game's Damage Reduction goes with the log of an armour's defense (HOR-220's slot curves), so a share more defense
 * is a fixed amount more Damage Reduction, whatever the base: ENHANCED_DEFENSE_REDUCTION × ln(1 + ED / 100). 15 puts D2's
 * Blessed (51-65%) at 6.2-7.5, where this game's Blessed (Damage Reduced by 6-8%) was; Sturdy's 10-20% is 1.4-2.7 and
 * Godly's 101-200% 10.5-16.5. The hero's total stays at MAX_DAMAGE_REDUCTION at most.
 */
const ENHANCED_DEFENSE_REDUCTION = 15;
export function enhancedDefenseReduction(ed: number): number {
  return ed > 0 ? ENHANCED_DEFENSE_REDUCTION * SimMath.log(1 + ed / 100) : 0;
}

/**
 * Gear's points of Damage Reduced (HOR-747): its Damage Reduction, its Defense's share as defense.ts asReduced keeps it
 * (all of it with the roll off, none once Defense is its own stat, HOR-5089). A mercenary (`rolls` false) is never
 * rolled against (defense.ts monsterHitChance), so his gear's Defense stays Damage Reduced, as it was before the roll.
 */
export function gearReduced(t: Pick<StatTotals, 'damageReduction' | 'defenseReduction'>, rolls = true) {
  const defense = t.defenseReduction ?? 0;
  return t.damageReduction - defense + (rolls ? asReduced(defense) : defense);
}

/**
 * Adds (sign 1) or removes (sign -1) equipment stats, so gear can change mid-run without rebuilding the player. The
 * per-level stats go on at the hero's level, which gearLevelUp keeps up as she levels. `worn` false for totals that come
 * on beside the gear's (modTotals), which leave the worn weapon's own numbers (applyWeapon) as they are.
 */
export function applyGear(p: Player, totals: StatTotals, sign: 1 | -1, worn = true) {
  const t = levelledTotals(totals, p.level);
  p.allSkills += sign * t.allSkills;
  for (const element of ELEMENTS) {
    const stat = SKILL_STAT[element];
    if (stat) p.elementSkills[element] += sign * t[stat];
  }
  // Another class's +tree and +class skills do nothing for this one, like D2's (Sorceress Only). +Class skills raise
  // every tree of the class's.
  const classSkills = t[classSkillStat(p.cls)] ?? 0;
  for (const page of SKILL_PAGES) p.treeSkills[page - 1] += sign * ((t[treeStat(p.cls, page)] ?? 0) + classSkills);
  // Gear's +% Damage adds to the Combat Shrine's, D2's +% damage being one sum (shrines.ts, HOR-755).
  p.might += (sign * t.damage) / 100;
  p.weaponDamage *= SimMath.pow(1 + t.attackDamage / 100, sign);
  // What the worn weapon strikes with, which gear's totals set rather than add to: totals that come on beside the
  // gear's (`worn` false, modTotals: Metamorphosis's marks, HOR-8256) leave it as it is. A mark's have no weapon, so
  // one took the weapon's blow, kind, speed and Strength bonus away while it held, and its end for the rest of the run.
  if (worn) applyWeapon(p, totals, sign);
  // Gear's Damage Reduction (its Defense and Damage Reduced %): points in her one physical pool (combat.ts, HOR-747),
  // without its Defense's once Defense is its own stat (gearReduced, HOR-5089).
  p.damageReduced = (p.damageReduced ?? 0) + sign * gearReduced(t, !p.hireling);
  // Its Defense in D2's points, which monsters' attack rating rolls against (defense.ts, HOR-5089).
  p.defense = (p.defense ?? 0) + sign * (t.armorDefense ?? 0);
  p.ias = (p.ias ?? 0) + sign * t.attackSpeed;
  p.gearFcr = (p.gearFcr ?? 0) + sign * (t.gearFcr ?? 0);
  applyAttributePoints(p, t, sign);
  // Gear's +Life in D2's points, on the hero's LIFE_SCALE times D2's life as all her life is (life.ts, HOR-732): D2's
  // item maxhp, which a skill's +% maximum life takes its share of (op 11, life.ts baseLife, HOR-5832).
  gainGearLife(p, sign * t.life * LIFE_SCALE, true);
  p.life = Math.min(p.life, p.maxLife);
  p.regen += sign * (t.regen + perLevel(t.staminaPerLevel, p.level) * STAMINA_REGEN);
  // Heal Stamina Plus %: more of all her life regeneration (HOR-5223).
  p.regenPercent = (p.regenPercent ?? 0) + sign * (t.healStamina + perLevel(t.healStaminaPerLevel, p.level));
  // Her one Faster Cast Rate total, gear's, its mana lines' and the card's, through D2's curve and cap (fcr.ts, HOR-746).
  addFcr(p, sign * t.fcr);
  // Her one Faster Run/Walk total, gear's and the card's, through D2's diminishing returns (frw.ts, HOR-458).
  addFrw(p, sign * t.frw);
  // Faster Hit Recovery (HOR-1367), on her get-hit through D2's diminishing returns (combat.ts hitRecovery).
  p.fhr = (p.fhr ?? 0) + sign * t.fhr;
  p.goldGain += (sign * t.goldFind) / 100;
  p.magicFind += sign * t.magicFind;
  p.pickupRadius *= SimMath.pow(1 + t.pickup / 100, sign);
  applyUniqueStats(p, t, sign);
}

/** The worn weapon's own numbers a blow strikes with, from gear's totals (applyGear): set on, or taken off with `sign` -1. */
function applyWeapon(p: Player, totals: StatTotals, sign: 1 | -1) {
  // A weapon in each hand (HOR-374): the left hand's blows strike with its own damage.
  if (sign > 0 && totals.offhandAttackDamage !== undefined) p.offhand = offhandShare(totals, p.level);
  else delete p.offhand;
  // And with its other damage-related stats (HOR-4644): what a left-hand blow strikes with in the right's place.
  const leftHand = sign > 0 ? leftHandOf(totals, p.level) : undefined;
  if (leftHand) p.leftHand = leftHand;
  else delete p.leftHand;
  // Its blows' elemental shares (HOR-693): the gear's, while it's on, with what his auras add (attackAdds, HOR-1138).
  // Set to undefined rather than deleted, so a preview's take-off and put-back (heroStats.ts withGear) leaves the hero
  // as it was, to its keys' order.
  p.blow = sign > 0 ? blowOf(totals) : undefined;
  refreshBlow(p);
  // Its poison (HOR-3566): the dose's average in D2's points over its length, which each weapon blow leaves on the
  // monster it hits (strikes.ts strike). Undefined rather than deleted, as the blow is.
  p.gearPoison = sign > 0 ? poisonDose(totals) : undefined;
  // Strength's and Dexterity's damage on a weapon blow go by the held weapon (heldBonus, HOR-1068).
  if (sign > 0 && totals.strBonus !== undefined) p.weaponBonus = { str: totals.strBonus, dex: totals.dexBonus ?? 0 };
  else delete p.weaponBonus;
  // And the weapon masteries by its kind (heldType, HOR-1102).
  const weaponType = sign > 0 ? weaponTypeOf(totals) : undefined;
  if (weaponType) p.weaponType = weaponType;
  else delete p.weaponType;
  // D2's attack rate's (HOR-6337 step C, weaponRecipe.ts attackRate): the held weapon's speed and gear's Increased
  // Attack Speed in D2's points.
  if (sign > 0 && totals.weaponSpeed !== undefined) p.weaponSpeed = totals.weaponSpeed;
  else delete p.weaponSpeed;
}

/**
 * Attribute points on the hero outside the build (`sign` -1 takes them off): gear's, and Lam Esen's Tomes'
 * (cainRewards.ts applyGifts). Each does a fifth of what a level-up's pick does (a pick is 5): Strength +1% physical
 * damage, Dexterity +0.2% critical strike chance and a fifth of the pick's +3% weapon damage (Player.dexDamage), Energy
 * its class's ENERGY_DAMAGE to every spell element. Dexterity itself, which block weighs, goes on by each caller
 * (applyGearProperties, applyGifts).
 */
export function applyAttributePoints(p: Player, t: { strength: number; dexterity: number; energy: number }, sign: 1 | -1) {
  p.mastery.physical += (sign * t.strength) / 100;
  p.strDamage = (p.strDamage ?? 0) + (sign * t.strength) / 100;
  strikeStats(p).crit += (sign * t.dexterity) / 500;
  p.dexDamage = (p.dexDamage ?? 0) + (sign * t.dexterity * 0.6) / 100;
  const energy = sign * t.energy * energyDamageOf(p.cls);
  for (const element of ELEMENTS) if (element !== 'physical') p.mastery[element] += energy;
  p.energyDamage = (p.energyDamage ?? 0) + energy;
}

// D2's resistances and +% to Maximum Resist, added to the hero's; combat.ts resisted() caps their sum as D2 does.
const RESISTS: [Element, BaseStatId, BaseStatId][] = [
  ['fire', 'fireResist', 'maxFireResist'],
  ['cold', 'coldResist', 'maxColdResist'],
  ['lightning', 'lightningResist', 'maxLightningResist'],
  ['poison', 'poisonResist', 'maxPoisonResist'],
];
const MASTERIES: [Element, BaseStatId][] = [
  ['fire', 'fireMastery'],
  ['cold', 'coldMastery'],
  ['lightning', 'lightningMastery'],
  ['poison', 'poisonMastery'],
  ['magic', 'magicMastery'],
];
const PIERCES: [Element, BaseStatId][] = [
  ['fire', 'firePierce'],
  ['cold', 'coldPierce'],
  ['lightning', 'lightningPierce'],
  ['poison', 'poisonPierce'],
  ['magic', 'magicPierce'],
];
/** D2R's Sunder Charms (HOR-9458), each breaking its element's immunity (combat.ts sundered). */
const SUNDERS: [Element, BaseStatId][] = [
  ['fire', 'fireSunder'],
  ['cold', 'coldSunder'],
  ['lightning', 'lightningSunder'],
  ['poison', 'poisonSunder'],
  ['physical', 'physicalSunder'],
  ['magic', 'magicSunder'],
];
/** D2's Blessed Aim is +75% Attack Rating at level 1, and 6% crit chance here (classes/paladin.ts BLESSED_AIM). */
const CRIT_PER_ATTACK_RATING = 0.06 / 75;

/**
 * The strike stats gear's totals `t` at the hero's `level` (levelledTotals) give: Deadly Strike, Attack Rating's crits,
 * Crushing Blow, Open Wounds, Life Stolen, what a hit does to the monster, and against Undead and Demons. Deadly Strike
 * doubles a hit's physical damage as this game's critical strike does, rolled after it as D2's (strikes.ts critChance).
 */
function gearStrikes(t: StatTotals, level: number): Partial<StrikeStats> {
  return {
    ...{ deadly: (t.deadlyStrike + perLevel(t.deadlyPerLevel, level)) / 100, crit: t.attackRating * CRIT_PER_ATTACK_RATING },
    ...{ crushingBlow: t.crushingBlow / 100, openWounds: t.openWounds / 100, lifeLeech: t.lifeLeech / 100, pierce: t.pierce / 100 },
    ...{ undead: t.undeadDamage / 100, demon: t.demonDamage / 100 },
    ...{ blind: t.blindTarget, freeze: t.freezeTarget, slow: t.slowTarget / 100, flee: t.fleeTarget / 100 },
    ...{ knockback: t.knockback, ignoreDefense: t.ignoreDefense, targetDefense: t.targetDefense / 100 },
    ...{ defensePerHit: t.defensePerHit, preventHeal: t.preventHeal },
    ...{ undeadCrit: t.undeadAttackRating * CRIT_PER_ATTACK_RATING, demonCrit: t.demonAttackRating * CRIT_PER_ATTACK_RATING },
  };
}

/** The poison the gear's weapon blows leave (Player.gearPoison, HOR-3566): its dose's average in D2's points and its seconds. */
function poisonDose(t: StatTotals): Player['gearPoison'] {
  return t.poisonFrames > 0 && t.poisonMaxDamage > 0 ? { dose: (t.poisonMinDamage + t.poisonMaxDamage) / 2, seconds: t.poisonFrames / 25 } : undefined;
}


/**
 * A dual wielder's left-hand blow at character level `level` (Player.leftHand, HOR-4644): its weapon's damage-related
 * stats where the right's are, from leftHandTotals. Undefined with one weapon or none.
 */
export function leftHandOf(totals: StatTotals, level: number): LeftHand | undefined {
  const leftTotals = leftHandTotals(totals);
  if (!leftTotals) return undefined;
  const [right, left] = [levelledTotals(totals, level), levelledTotals(leftTotals, level)];
  const [r, l] = [gearStrikes(right, level), gearStrikes(left, level)];
  const strikes: Partial<StrikeStats> = {};
  for (const key of Object.keys(l) as (keyof StrikeStats)[]) {
    const more = l[key]! - r[key]!;
    if (more) strikes[key] = more;
  }
  const procs: Partial<Record<string, number>> = {};
  const [rightProcs, leftProcs] = [totals, leftTotals] as Partial<Record<string, number>>[];
  for (const stat of new Set([...Object.keys(totals), ...Object.keys(leftTotals)])) {
    const more = HAND_PROC.test(stat) ? (leftProcs[stat] ?? 0) - (rightProcs[stat] ?? 0) : 0;
    if (more) procs[stat] = more;
  }
  const poison = poisonDose(leftTotals);
  return { strikes, blow: blowOf(leftTotals), ...(poison && { gearPoison: poison }), restInPeace: left.restInPeace - right.restInPeace, procs };
}

/**
 * A left-hand blow's Attack Damage over a right-hand one's (Player.offhand, HOR-374), the right hand's at character
 * level `level` (levelledTotals); the left weapon's own per-level damage is left out (HAND_STATS keeps it off the right
 * hand's). 1 without a weapon in each hand.
 */
export function offhandShare(t: StatTotals, level: number): number {
  if (t.offhandAttackDamage === undefined) return 1;
  return (1 + t.offhandAttackDamage / 100) / (1 + levelledTotals(t, level).attackDamage / 100);
}


/** A per-character-level stat at `level`, D2's way: eighths of a point a level, rounded down. */
const perLevel = (eighths: number, level: number) => Math.floor((eighths * level) / 8);

/** Worn gear's mana (HOR-540): what it adds to D2's maximum mana, and the Faster Cast Rate it makes here instead. */
export interface GearMana {
  /** "+N to Mana", with "+N to Mana (Based on Character Level)" at the hero's level. */
  mana: number;
  /** "Increase Maximum Mana N%". */
  percent: number;
  /**
   * The Faster Cast Rate all of the gear's mana makes (itemStats.ts EFFECTS, gearTotals): +Mana and Mana per Level a
   * point at MANA_POOL, Mana Stolen Per Hit at MANA_INCOME, and the stats that go straight to it (MANA_CAST_RATE).
   */
  fcr: number;
  /** What refills the pool with ?mana (HOR-570, overdrive.ts): Mana Stolen Per Hit and Regenerate Mana in percent, Mana After Each Kill. */
  leech: number;
  regen: number;
  afterKill: number;
}

/** `equipped`'s mana at `level` (pass the gear that works at her level: activeGear). */
export function gearMana(equipped: Partial<Record<EquipSlot, Item>>, level: number, charms: readonly Item[] = []): GearMana {
  let flat = 0;
  let eighths = 0;
  let leech = 0;
  let percent = 0;
  let direct = 0;
  let regen = 0;
  let afterKill = 0;
  // The Charms window's too (HOR-1367): a Lizard's charm's mana. A weapon in each hand steals at half each (halfSpeed).
  // Each item's jewels too (HOR-4663): a Zircon's mana.
  const dual = !!equipped.weapon && !!offhandWeapon(equipped);
  for (const worn of [...Object.values(withSocketed(equipped)), ...workingCharms(charms)]) {
    if (!worn) continue;
    const item = dual && worn.type === 'weapon' ? halfSpeed(worn) : worn;
    for (const mod of item.mods) {
      if (mod.stat === 'mana') flat += mod.value;
      else if (mod.stat === 'manaPerLevel') eighths += mod.value;
      else if (mod.stat === 'manaLeech') leech += mod.value;
    }
    for (const stat of item.stats ?? []) {
      if (stat.stat === 'item_maxmana_percent') percent += stat.value;
      if (stat.stat === 'manarecoverybonus') regen += stat.value;
      if (stat.stat === 'item_manaafterkill') afterKill += stat.value;
      if (Object.hasOwn(MANA_CAST_RATE, stat.stat)) direct += stat.value * MANA_CAST_RATE[stat.stat as keyof typeof MANA_CAST_RATE];
    }
  }
  const levelled = perLevel(eighths, level);
  return { mana: flat + levelled, percent, fcr: (flat + levelled) * MANA_POOL + leech * MANA_INCOME + direct, leech, regen, afterKill };
}

/**
 * Maximum life from gear, counted apart too (Player.gearLife). `maxhp` for D2's item maxhp (+Life), in the life a
 * skill's +% maximum life takes its share of (Player.gearMaxhp, life.ts baseLife); +Vitality's and Life per Level's
 * are D2's op 9 and op 2, added after it and left out of it (HOR-5832).
 */
function gainGearLife(p: Player, life: number, maxhp = false) {
  p.maxLife += life;
  p.gearLife = (p.gearLife ?? 0) + life;
  if (maxhp) p.gearMaxhp = (p.gearMaxhp ?? 0) + life;
}

/** The stats only uniques' D2 properties bring (HOR-164), as applyGear's. */
function applyUniqueStats(p: Player, t: StatTotals, sign: 1 | -1) {
  // D2's Vitality is its class's life a point (life.ts), as a level-up's; Life per level at the hero's level.
  gainGearLife(p, sign * (t.vitality * lifePerVitality(p.cls) + perLevel(t.lifePerLevel, p.level) * LIFE_SCALE));
  p.life = Math.min(p.life, p.maxLife);
  // Increase Maximum Life (HOR-1019): item_maxhp_percent, op 11, a share of her own life as Battle Orders' is, the two
  // adding up as D2's one stat does and neither a share of the other's (life.ts lendLife). Kept up as her own life
  // grows: on level-up (gearLevelUp) and every frame (gearSkills.ts updateGearSkills, for Vitality picked).
  if (t.lifePercent) {
    p.lifePercent = (p.lifePercent ?? 0) + sign * t.lifePercent;
    keepGearLife(p);
  }
  // +% to Experience Gained (HOR-1019), which Game.gainXp adds to the Experience Shrine's.
  p.addExperience = (p.addExperience ?? 0) + sign * t.addExperience;
  for (const [element, resist, max] of RESISTS) {
    if (t[resist]) (p.resist ??= {})[element] = (p.resist[element] ?? 0) + sign * t[resist];
    if (t[max]) (p.maxResist ??= {})[element] = (p.maxResist[element] ?? 0) + sign * t[max];
  }
  for (const [element, stat] of MASTERIES) {
    p.mastery[element] += (sign * t[stat]) / 100;
    // D2's skill-damage pool, which combat.ts elementPool multiplies apart (HOR-7534).
    if (t[stat]) (p.elementOwn ??= {})[element] = (p.elementOwn[element] ?? 0) + (sign * t[stat]) / 100;
  }
  for (const [element, stat] of PIERCES) if (t[stat]) (p.pierce ??= {})[element] = (p.pierce[element] ?? 0) + sign * t[stat];
  // Magic Resist % (HOR-9458): D2 caps magic's as the elements' and no difficulty lowers it (combat.ts heroResistance).
  if (t.magicResist) (p.resist ??= {}).magic = (p.resist.magic ?? 0) + sign * t.magicResist;
  // A count per element, each Sunder Charm one: an immunity stays broken while any is carried.
  for (const [element, stat] of SUNDERS) if (t[stat]) (p.sunder ??= {})[element] = (p.sunder[element] ?? 0) + sign * t[stat];
  addStrikes(strikeStats(p), gearStrikes(t, p.level), sign);
  const thorns = (p.thorns ??= {});
  thorns.physical = (thorns.physical ?? 0) + sign * t.thorns;
  thorns.lightning = (thorns.lightning ?? 0) + sign * t.lightningThorns;
  p.lifeAfterKill = (p.lifeAfterKill ?? 0) + sign * t.lifeAfterKill * LIFE_SCALE;
  p.lifeAfterDemonKill = (p.lifeAfterDemonKill ?? 0) + sign * t.lifeAfterDemonKill * LIFE_SCALE;
  p.cannotBeFrozen = (p.cannotBeFrozen ?? 0) + sign * t.cannotBeFrozen;
  p.halfFreeze = (p.halfFreeze ?? 0) + sign * t.halfFreeze;
  // Points, not a share: the difficulty's penalty goes in before D2's bounds (playerAfflictions.ts, HOR-1058).
  p.poisonLengthReduced = (p.poisonLengthReduced ?? 0) + sign * t.poisonLength;
  // +N to one skill: that skill's level, past its max as +skills go, an oskill's whole as a single skill's (HOR-4792,
  // the owner, 30 Oct: "+N to a skill" gives N on every class; D2 1.14d holds an oskill to +3 on its own class's).
  for (const [stat, value] of Object.entries(t)) {
    const id = skillOfStat(stat);
    if (id && value) (p.skillLevels ??= {})[id] = (p.skillLevels[id] ?? 0) + sign * value;
  }
  applyGearProperties(p, t, sign);
}

// Magic's is flat points alone, the one D2's runewords carry (HOR-180).
const ABSORBS: [Element, BaseStatId, BaseStatId?, BaseStatId?][] = [
  ['fire', 'absorbFire', 'absorbFirePercent', 'absorbFirePerLevel'],
  ['cold', 'absorbCold', 'absorbColdPercent', 'absorbColdPerLevel'],
  ['lightning', 'absorbLightning', 'absorbLightningPercent', 'absorbLightningPerLevel'],
  ['magic', 'absorbMagic'],
];

/** Mana per level as Faster Cast Rate at `level` (itemStats.ts MANA_POOL): a multiplier on the cooldowns. */
const manaHaste = (eighths: number, level: number) => 1 / (1 + (perLevel(eighths, level) * MANA_POOL) / 100);

/** The rest of the uniques' D2 properties (HOR-171), as applyGear's. */
function applyGearProperties(p: Player, t: StatTotals, sign: 1 | -1) {
  p.dexterity = (p.dexterity ?? 0) + sign * t.dexterity;
  p.lightRadius = (p.lightRadius ?? 0) + sign * t.lightRadius;
  // D2's block: the shield's own, the class's and Increased Chance of Blocking; nothing without a shield.
  p.block = (p.block ?? 0) + sign * (t.shield > 0 ? t.block + blockFactor(p.cls) : 0);
  p.fasterBlock = (p.fasterBlock ?? 0) + sign * t.fasterBlock;
  for (const [element, flat, percent, level] of ABSORBS) {
    const [byPercent, byLevel] = [percent ? t[percent] : 0, level ? t[level] : 0];
    if (!t[flat] && !byPercent && !byLevel) continue;
    const absorb = ((p.absorb ??= {})[element] ??= { flat: 0, percent: 0, perLevel: 0 });
    absorb.flat += sign * t[flat];
    absorb.percent += sign * byPercent;
    absorb.perLevel += sign * byLevel;
  }
  p.magicReduced = (p.magicReduced ?? 0) + sign * t.magicReduced;
  p.missileTaken = (p.missileTaken ?? 1) * SimMath.pow(1 - Math.min(t.missileReduction, MAX_DAMAGE_REDUCTION) / 100, sign);
  // Defense vs. Melee the same way, on a monster's melee blow (enemies.ts strike, HOR-1019).
  p.meleeTaken = (p.meleeTaken ?? 1) * SimMath.pow(1 - Math.min(t.meleeReduction, MAX_DAMAGE_REDUCTION) / 100, sign);
  p.restInPeace = (p.restInPeace ?? 0) + sign * t.restInPeace;
  p.chargeKeep = (p.chargeKeep ?? 0) + sign * t.chargeKeep;
  addFcr(p, sign * fcrPoints(manaHaste(t.manaPerLevel, p.level)));
  const s = strikeStats(p);
  s.magicArrows += sign * t.magicArrows;
  s.explosiveArrows += sign * t.explosiveArrows;
  // Procs, charges, auras and oskills (another class's skill, HOR-180): gearSkills.ts casts them. A new set each time,
  // which it reads afresh.
  const held = { ...p.gearSkills };
  for (const [stat, value] of Object.entries(t)) {
    if (!value || !isGearSkillStat(stat)) continue;
    held[stat] = (held[stat] ?? 0) + sign * value;
    if (!held[stat]) delete held[stat];
  }
  p.gearSkills = held;
}

function isGearSkillStat(stat: string): stat is GearSkillStat | OskillStat {
  return stat.startsWith('proc:') || stat.startsWith('charge:') || stat.startsWith('aura:') || stat.startsWith('oskill:');
}

/**
 * The gear's per-level stats (Harlequin Crest's Life, Highlord's Wrath's Deadly Strike, Arkaine's Valor's Vitality) as
 * the hero levels from `from`: what applyGear put on at `from` makes way for what it puts on now. Life the level gives,
 * Vitality's too, fills as well as raising the most, as D2's does.
 */
export function gearLevelUp(p: Player, t: StatTotals, from: number) {
  const gained = (eighths: number) => perLevel(eighths, p.level) - perLevel(eighths, from);
  const [was, now] = [levelledTotals(t, from), levelledTotals(t, p.level)];
  const more = (stat: BaseStatId) => now[stat] - was[stat];
  const life = gained(t.lifePerLevel) * LIFE_SCALE + more('vitality') * lifePerVitality(p.cls);
  gainGearLife(p, life);
  p.life += life;
  const strikes = strikeStats(p);
  strikes.deadly += gained(t.deadlyPerLevel) / 100;
  addFcr(p, fcrPoints(manaHaste(t.manaPerLevel, p.level)) - fcrPoints(manaHaste(t.manaPerLevel, from)));
  // HOR-365's: each through what applyGear does with its flat stat.
  p.weaponDamage *= (1 + now.attackDamage / 100) / (1 + was.attackDamage / 100);
  if (t.offhandAttackDamage !== undefined) p.offhand = offhandShare(t, p.level);
  const leftHand = leftHandOf(t, p.level);
  if (leftHand) {
    p.leftHand = leftHand;
    refreshBlow(p);
  }
  p.damageReduced = (p.damageReduced ?? 0) + gearReduced(now, !p.hireling) - gearReduced(was, !p.hireling);
  p.defense = (p.defense ?? 0) + (now.armorDefense ?? 0) - (was.armorDefense ?? 0);
  p.magicFind += more('magicFind');
  strikes.demon += more('demonDamage') / 100;
  if (more('lightningResist')) (p.resist ??= {}).lightning = (p.resist.lightning ?? 0) + more('lightningResist');
  if (more('thorns')) (p.thorns ??= {}).physical = (p.thorns.physical ?? 0) + more('thorns');
  strikes.crit += more('attackRating') * CRIT_PER_ATTACK_RATING;
  // HOR-1019's: Strength and Dexterity as applyGear's attribute points, Damage and Attack Rating against Undead and
  // Demons, Extra Gold; Enhanced Maximum Damage came in with the Attack Damage above.
  const strength = more('strength');
  if (strength) {
    p.mastery.physical += strength / 100;
    p.strDamage = (p.strDamage ?? 0) + strength / 100;
  }
  const dexterity = more('dexterity');
  if (dexterity) {
    strikes.crit += dexterity / 500;
    p.dexDamage = (p.dexDamage ?? 0) + (dexterity * 0.6) / 100;
    p.dexterity = (p.dexterity ?? 0) + dexterity;
  }
  strikes.undead += more('undeadDamage') / 100;
  strikes.undeadCrit += more('undeadAttackRating') * CRIT_PER_ATTACK_RATING;
  strikes.demonCrit += more('demonAttackRating') * CRIT_PER_ATTACK_RATING;
  p.goldGain += more('goldFind') / 100;
  // Increase Maximum Life's share of her own life, which the level has raised.
  if (p.lifePercent) keepGearLife(p);
}

const atLeast = (rolled: ItemRarity, minRarity: ItemRarity) => (RARITY_ORDER.indexOf(rolled) < RARITY_ORDER.indexOf(minRarity) ? minRarity : rolled);

/**
 * The flat chances Charsi's stock and carried gear (DropOptions.bestBases) roll their rarity by, as every drop did
 * before HOR-973: 1.2% unique, 7% rare, 35% magic, Magic Find diminishing on the first two as D2's does.
 */
function flatRarity(magicFind: number, { minRarity = 'normal', uniqueBoost = 1, rareBoost = 1 }: DropOptions): ItemRarity {
  const effective = (k: number) => (magicFind * k) / (magicFind + k);
  const unique = 0.012 * (1 + effective(250) / 100) * uniqueBoost;
  const rare = 0.07 * (1 + effective(600) / 100) * rareBoost;
  const magic = 0.35 * (1 + magicFind / 100);
  const r = simRandom();
  const rolled: ItemRarity = r < unique ? 'unique' : r < unique + rare ? 'rare' : r < unique + rare + magic ? 'magic' : 'normal';
  return atLeast(rolled, minRarity);
}

/** D2's diminishing of Magic Find on a quality, MF × k / (MF + k) (D2MOO ITEMS_RollQuality); magic takes it whole. */
export const MF_FACTOR = { unique: 250, set: 500, rare: 600 } as const;

/**
 * The treasure class column (Unique or Rare, 0 to 1024) a boost stands for (DropOptions.uniqueBoost): the one whose
 * 1024 / (1024 - column) is the boost, to the nearest point. 0 for none. A boost under 1 is a column below 0, which
 * D2's tables never have, and makes the quality rarer by the same factor: the set roll's (SET_SHARE, HOR-3090).
 */
export const tcQuality = (boost: number) => Math.round(1024 - 1024 / boost);

/**
 * D2 1.14's odds of a quality (D2MOO ITEMS_RollQuality, itemratio.txt), as the `chance` an item takes it with when
 * rand(chance) < 128, so 1 in chance / 128: for item level `ilvl` on a base of qlvl `qlvl`, (ratio - (ilvl - qlvl) /
 * divisor) × 128 × 100 / (100 + `magicFind`, already diminished for the quality); then at least min, so Magic Find
 * never takes it past itemratio.txt's min (HOR-1061: a ring is rare 1 in 25 at best, not 1 in 12 at 1000%); then less
 * chance × `tc` / 1024, the treasure class's column for it. In D2's integers.
 */
export function qualityChance(ratio: QualityRatio, ilvl: number, qlvl: number, magicFind: number, tc = 0): number {
  const base = (ratio.ratio - Math.trunc((ilvl - qlvl) / ratio.divisor)) * 128;
  const chance = Math.max(ratio.min, Math.floor((base * 100) / (100 + magicFind)));
  return chance - Math.floor((chance * tc) / 1024);
}

/** Magic Find on a quality of factor `k` (MF_FACTOR) as D2 diminishes it, or whole without one; none below 0. */
export function diminishedMagicFind(magicFind: number, k?: number) {
  const mf = Math.max(0, magicFind);
  return k === undefined || mf === 0 ? mf : Math.floor((mf * k) / (mf + k));
}

/**
 * The itemratio.txt row `base` rolls its quality by: Lord of Destruction's (Version 1), Uber for an exceptional or
 * elite base, Class Specific for a class's own.
 */
export function itemRatioOf(base: Pick<Base, 'code' | 'cls'>): ItemRatio {
  const [uber, classSpecific] = [tierOf(base.code) > 0, !!base.cls];
  const rows = itemRatios();
  const lod = rows.filter((row) => row.version === 1);
  return lod.find((row) => row.uber === uber && row.classSpecific === classSpecific) ?? lod.find((row) => row.classSpecific === classSpecific) ?? rows[rows.length - 1];
}

/**
 * The set roll's share of the unique boost (HOR-3090), the loot model's knob for set items (HOR-993): a drop's Set
 * column stands for uniqueBoost × this (tcQuality), where D2's elite treasure classes have it alike with the Unique.
 * D2's Set ratio is the likelier one, so with the Unique's boost a drop was a set item 1.5-2 times as often as a unique
 * at every source; the owner (25 Oct) wants about half the uniques' rate. At this, every source (horde, champion, super
 * unique, chest, treasure thief, act boss, Cow King, Hell and Terror) drops 0.4-0.6 set items a unique, more of them
 * at high Magic Find as D2 diminishes it less on sets (MF_FACTOR); measured in docs/balance/2026-10-25-set-rate.md.
 * HOR-3105 took it from 0.3 to 0.2 at the same rate: a set roll that hits is now always a set item (pickSetItem, any
 * in reach), where on a base with none it was magic, a third of the hits (docs/balance/2026-10-25-set-pick.md).
 */
export const SET_SHARE = 0.2;

/**
 * The runeword roll's share of the unique boost (HOR-180), the loot model's knob for runewords as SET_SHARE is for set
 * items: a drop's runeword roll goes by the Unique column at uniqueBoost × this (tcQuality), so runewords come rarer than
 * uniques, as the owner asked (28 Oct: they shouldn't make the uniques obsolete). D2 has no such roll: its runewords are
 * made from runes, whose own rarity RUNE_STEP keeps.
 */
export const RUNEWORD_SHARE = 0.25;

/**
 * A drop's quality on `base` at item level `ilvl`, as D2 1.14 rolls it (HOR-973): unique, then set (HOR-174), then
 * rare, then magic, each its own roll (qualityChance), the first to hit wins, else normal. The treasure class's Unique
 * and Rare columns are the boosts' (tcQuality), and its Set column SET_SHARE of the Unique's; no unique, no set
 * (Charsi's stock). At least `minRarity`; rings, amulets and circlets are never white (rollOn).
 */
function rollQuality(base: Base, ilvl: number, magicFind: number, options: DropOptions): ItemRarity {
  const chance = qualityChances(base, ilvl, magicFind, options);
  // A roll that can't hit draws nothing, so a drop of no unique takes the draws it always did.
  const hits = (quality: keyof QualityChances) => chance[quality] !== Infinity && Math.floor(simRandom() * chance[quality]) < 128;
  const rolled: ItemRarity = hits('unique') ? 'unique' : hits('runeword') ? 'runeword' : hits('set') ? 'set' : hits('rare') ? 'rare' : hits('magic') ? 'magic' : 'normal';
  return atLeast(rolled, options.minRarity ?? 'normal');
}

/** Each of rollQuality's rolls as its `chance` (qualityChance: it hits when rand(chance) < 128); Infinity never hits. */
export type QualityChances = Record<'unique' | 'runeword' | 'set' | 'rare' | 'magic', number>;

/**
 * The chances rollQuality rolls a drop's quality on `base` at item level `ilvl` by, in its order: the unique's by the
 * Unique column (uniqueBoost), the set's by SET_SHARE of it, the rare's by the Rare column (rareBoost), the magic's by
 * Magic Find whole. No unique and no set with a boost of 0 (Charsi's stock). Exported for the tests' exact odds.
 */
export function qualityChances(base: Pick<Base, 'code' | 'cls' | 'qlvl'>, ilvl: number, magicFind: number, { uniqueBoost = 1, rareBoost = 1 }: DropOptions = {}): QualityChances {
  const row = itemRatioOf(base);
  const chance = (ratio: QualityRatio, mf: number, tc = 0) => qualityChance(ratio, ilvl, base.qlvl, mf, tc);
  return {
    unique: uniqueBoost > 0 ? chance(row.unique, diminishedMagicFind(magicFind, MF_FACTOR.unique), tcQuality(uniqueBoost)) : Infinity,
    // HOR-180: as a unique, at RUNEWORD_SHARE of its boost; none without the tables, which hold what they carry.
    runeword: uniqueBoost > 0 && hasRunewords() ? chance(row.unique, diminishedMagicFind(magicFind, MF_FACTOR.unique), tcQuality(uniqueBoost * RUNEWORD_SHARE)) : Infinity,
    set: uniqueBoost > 0 ? chance(row.set, diminishedMagicFind(magicFind, MF_FACTOR.set), tcQuality(uniqueBoost * SET_SHARE)) : Infinity,
    rare: chance(row.rare, diminishedMagicFind(magicFind, MF_FACTOR.rare), tcQuality(rareBoost)),
    magic: chance(row.magic, diminishedMagicFind(magicFind)),
  };
}

/**
 * uniqueitems.txt rarity, where it isn't 1: how often D2 picks a unique over the others on its base. A Nagelring comes
 * up fifteen times for each Stone of Jordan.
 */
const UNIQUE_RARITY: Record<string, number> = {
  Nagelring: 15,
  'Manald Heal': 15,
  'Dwarf Star': 10,
  'Raven Frost': 10,
  "Nature's Peace": 3,
  'The Mahim-Oak Curio': 10,
  'The Eye of Etlich': 5,
  "Saracen's Chance": 5,
  "The Cat's Eye": 5,
  'The Rising Sun': 5,
  "Highlord's Wrath": 5,
  "Mara's Kaleidoscope": 5,
  "Seraph's Hymn": 3,
  Metalgrid: 2,
  Lightsabre: 5,
  // HOR-866.
  'Nokozan Relic': 20,
  'Crescent Moon': 5,
  "Atma's Scarab": 5,
  "Horizon's Tornado": 5,
  'Stone Crusher': 4,
  "Templar's Might": 8,
  'Carrion Wind': 3,
};

/** The Stone of Jordan's name among UNIQUES (clone.ts SOJ, which the Diablo Clone's rules read). */
const STONE_OF_JORDAN = 'The Stone of Jordan';

/**
 * Each unique's weight against the others on its base, by D2's rarity softened to its square root (HOR-866): a base's
 * uniques together weigh as many as they number, so rings as a whole come up no more often, the Stone of Jordan less,
 * but a Nagelring now four times for each, not fifteen. With D2's whole pool of 361 at Hell's item levels, D2's own
 * weights put the Stone of Jordan 1 in 160-190 Hell runs, "impossible as in the original" for a fast, casual game (the
 * user, 18 Oct); softened, 1 in 44-97, and Shako 5-7, Windforce 18, Griffon's Eye 17, The Grandfather 36.
 */
const UNIQUE_WEIGHT = (() => {
  const rarity = (def: UniqueDef) => Math.sqrt(UNIQUE_RARITY[def.name] ?? 1);
  const byBase = new Map<string, number[]>();
  // Krampus's gifts (HOR-9089, HOR-9177, HOR-9184, HOR-9188) never drop: counted on their bases, they'd move the other
  // Grim Helms', Death Masks', Knouts' and Demonhide Armors' weights.
  for (const def of DROPPED_UNIQUES) byBase.set(def.base, [...(byBase.get(def.base) ?? []), rarity(def)]);
  const weights = new Map(
    DROPPED_UNIQUES.map((def) => {
      const all = byBase.get(def.base)!;
      return [def, (rarity(def) * all.length) / all.reduce((sum, r) => sum + r, 0)];
    }),
  );
  // Krampus's helms as rare as The Stone of Jordan (HOR-9089, the owner, 4 Dec: "very rare chance. like a soj"; the
  // Mask, the Lash and the Hide likewise, HOR-9177, HOR-9184, HOR-9188): its weight, where a drop takes them (DropOptions.horns).
  const soj = [...weights].find(([def]) => def.name === STONE_OF_JORDAN)![1];
  for (const def of UNIQUES) if (KRAMPUS_GIFTS.has(def.name)) weights.set(def, soj);
  return weights;
})();

/**
 * A unique's weight in a drop's pick (pickUnique): HOR-866's softened one (UNIQUE_WEIGHT), The Stone of Jordan's times
 * `sojBoost` (DropOptions.sojBoost: the Secret Cow Level's, HOR-8322).
 */
const uniqueWeight = (sojBoost = 1) => (def: UniqueDef) => UNIQUE_WEIGHT.get(def)! * (def.name === STONE_OF_JORDAN ? sojBoost : 1);

/**
 * A unique for item level `ilvl` on a base of qlvl `cap` at most: any whose lvl it reaches, on a base the treasure class
 * of that level reaches (Baal's Normal drop is never a Que-Hegan's Wisdom, as its treasure class's bases stop at qlvl 42
 * and a Mage Plate is 60), by HOR-866's softened weights (UNIQUE_WEIGHT), the class's own more often, the outlevelled
 * less, and The Stone of Jordan's times `sojBoost` (uniqueWeight). Jewellery (qlvl 1) is always in reach. Null if none
 * is left. One draw for the class's own and one for the pick, whatever the weights, so a boost moves no other roll.
 */
function pickUnique(ilvl: number, cap: number, cls?: ClassName, sojBoost = 1, horns = false): UniqueDef | null {
  // As D2: a unique drops by the item level alone, whatever the finder's level; above it, it waits inactive (HOR-451).
  return pickFrom(dropPool(horns ? UNIQUES : DROPPED_UNIQUES, uniqueWeight(sojBoost), ilvl, cap, cls));
}

/** A drop's choice of uniques or set items (dropPool): those in reach with their weights, and the class's own among them. */
interface DropPool<T> {
  all: [T, number][];
  own: [T, number][];
}

/**
 * The uniques of `defs` a drop of item level `ilvl` can be on a base of qlvl `cap` at most (pickUnique): those whose lvl
 * it reaches, each by its `weight`, OUTLEVELLED_WEIGHT of it when its lvl is outlevelled, and those of them on a base the
 * class `cls` finds as its own (favours). A set item's pool is setPool's.
 */
function dropPool<T extends { base: string; lvl: number }>(defs: readonly T[], weight: (def: T) => number, ilvl: number, cap: number, cls?: ClassName): DropPool<T> {
  const eligible = defs.filter((def) => def.lvl <= ilvl && BASE_BY_NAME.get(def.base)!.qlvl <= cap);
  const weighed = (list: readonly T[]) => list.map((def): [T, number] => [def, weight(def) * (def.lvl < ilvl - OUTLEVELLED ? OUTLEVELLED_WEIGHT : 1)]);
  return { all: weighed(eligible), own: cls ? weighed(eligible.filter((def) => favours(cls, BASE_BY_NAME.get(def.base)!))) : [] };
}

/** One of a drop pool's, from the class's own OWN_UNIQUE_SHARE of the time where it has any; null for an empty pool. */
function pickFrom<T>({ all, own }: DropPool<T>): T | null {
  if (all.length === 0) return null;
  return weighted(own.length > 0 && simRandom() < OWN_UNIQUE_SHARE ? own : all);
}

/** Each of a drop pool's odds of being pickFrom's pick. */
function poolOdds<T>({ all, own }: DropPool<T>): Map<T, number> {
  const odds = new Map<T, number>();
  const add = (list: [T, number][], share: number) => {
    const total = list.reduce((sum, [, w]) => sum + w, 0);
    for (const [def, w] of list) odds.set(def, (odds.get(def) ?? 0) + (share * w) / total);
  };
  if (own.length > 0) {
    add(own, OWN_UNIQUE_SHARE);
    add(all, 1 - OWN_UNIQUE_SHARE);
  } else add(all, 1);
  return odds;
}

/** A unique or set item a drop can be, and its odds of being the one picked (uniquePickOdds, setPickOdds). */
export interface PickOdds {
  name: string;
  base: string;
  lvl: number;
  odds: number;
}

/**
 * pickUnique's odds of each unique a drop of item level `ilvl` on a base of qlvl `cap` at most can be, for the class
 * `cls`, with The Stone of Jordan's weight times `sojBoost`: for the tests and the chase measure (tools/set-chase.ts).
 */
export function uniquePickOdds(ilvl: number, cap: number, cls?: ClassName, sojBoost = 1, horns = false): PickOdds[] {
  return [...poolOdds(dropPool(horns ? UNIQUES : DROPPED_UNIQUES, uniqueWeight(sojBoost), ilvl, cap, cls))].map(([{ name, base, lvl }, odds]) => ({ name, base, lvl, odds }));
}

/**
 * A unique ring or amulet for item level `ilvl`, by the drops' weights (UNIQUE_WEIGHT), The Stone of Jordan left out:
 * the Christmas tree's present (HOR-9090, christmasGift.ts), which gives it on a roll of its own. Null if none is in reach.
 */
export function pickJewelleryUnique(ilvl: number): UniqueDef | null {
  const jewellery = DROPPED_UNIQUES.filter((def) => (def.base === 'Ring' || def.base === 'Amulet') && def.name !== STONE_OF_JORDAN);
  return pickFrom(dropPool(jewellery, uniqueWeight(), ilvl, 1));
}

/**
 * The unique with its D2 properties rolled at item level `ilvl`, from a seed it keeps (HOR-2866); without the tables,
 * its base's own stat alone, and no seed.
 */
export function makeUnique(def: Pick<UniqueDef, 'name' | 'base'>, level: number, ilvl: number): Item {
  if (!seedsOn()) return rolledUniqueOf(def, level, ilvl);
  const seed = newSeed();
  const item = seeded(seed, () => rolledUniqueOf(def, level, ilvl));
  item.id = newId();
  if (item.stats) item.roll = [ROLL_VERSION, seed, ilvl];
  return item;
}

/** makeUnique's roll itself, every number from simRandom. */
function rolledUniqueOf(def: Pick<UniqueDef, 'name' | 'base'>, level: number, ilvl: number): Item {
  const base = BASE_BY_NAME.get(def.base)!;
  const stats = rollUniqueStats(def.name, ilvl);
  const ethereal = isEthereal({ rarity: 'unique', name: def.name });
  const rolled = stats ? rolledUnique(base, stats, ethereal) : { mods: baseMods(base, ethereal) };
  return withOwnSockets({ id: newId(), base: base.name, type: base.type, rarity: 'unique', name: def.name, level: madeLevel(level), ...rolled }, ilvl);
}

/** The set items by name, and each set's pieces in setitems.txt's order (D2's order for bonusPlacesOn). */
/**
 * Every set item and runeword: D2's, D2R's Bane's Garments (HOR-9458, setList.ts), and the Warlock's where he is
 * installed (HOR-4429, classes/warlockItems.ts).
 */
const SET_ITEMS: readonly SetItemDef[] = warlockInstalled ? [...CLASSIC_SET_ITEMS, ...WARLOCK_SET_ITEMS] : CLASSIC_SET_ITEMS;
const RUNEWORDS: readonly RunewordDef[] = warlockInstalled ? [...CLASSIC_RUNEWORDS, ...WARLOCK_RUNEWORDS.map(warlockRuneword)] : CLASSIC_RUNEWORDS;
/** The runewords this game makes, the Warlock's with them where it has the Warlock (the leaderboard's checks, itemStats.ts). */
export const runewordDefs = (): readonly RunewordDef[] => RUNEWORDS;
function warlockRuneword({ name, runes, types }: (typeof WARLOCK_RUNEWORDS)[number]): RunewordDef {
  const level = Math.max(...runes.map((r) => RUNES.find((rune) => rune.name === r)!.level));
  return { name, runes, types, lvl: runes.some((r) => TOP_RUNES.has(r)) ? Math.max(level, TERROR_RUNE_LEVEL) : level };
}
const SET_BY_NAME = new Map(SET_ITEMS.map((def) => [def.name, def]));
const SET_PIECES = new Map<string, string[]>();
for (const def of SET_ITEMS) SET_PIECES.set(def.set, [...(SET_PIECES.get(def.set) ?? []), def.name]);

/**
 * Each set item's weight against the others in a drop's reach (pickSetItem): its setitems.txt rarity against the others
 * on its base, as UNIQUE_WEIGHT weighs a unique's, so a base's set items together weigh as many as they number. Nearly
 * every one is a 7, alone on its base; the amulets' and rings' are 1, 3 or 7 against each other, and stay so: Tal
 * Rasha's Adjudication comes up once for each 7 Civerb's Icons, as in D2.
 */
const SET_WEIGHT = (() => {
  const byBase = new Map<string, number[]>();
  for (const def of SET_ITEMS) byBase.set(def.base, [...(byBase.get(def.base) ?? []), def.rarity]);
  return new Map(
    SET_ITEMS.map((def) => {
      const all = byBase.get(def.base)!;
      return [def, (def.rarity * all.length) / all.reduce((sum, r) => sum + r, 0)];
    }),
  );
})();

/**
 * pickSetItem's pool for a drop of item level `ilvl` on a base of qlvl `cap` at most: every set item in reach by its
 * rarity alone (SET_WEIGHT), none outlevelled and none the class's own (HOR-3731). An elite base counted as Hell's own
 * and the class's own three times in four put Tal Rasha's Guardianship 20 times as often as her amulet in Hell, where
 * she was a set like any other.
 */
const setPool = (ilvl: number, cap: number): DropPool<SetItemDef> => ({
  all: SET_ITEMS.filter((def) => def.lvl <= ilvl && BASE_BY_NAME.get(def.base)!.qlvl <= cap).map((def): [SetItemDef, number] => [def, SET_WEIGHT.get(def)!]),
  own: [],
});

/**
 * A set item for a drop of item level `ilvl` on a base of qlvl `cap` at most, as a unique is picked (pickUnique,
 * HOR-3105, the owner's call, 25 Oct): any whose lvl it reaches, on a base the treasure class reaches, by setitems.txt
 * rarity (SET_WEIGHT, setPool); made on its own base, whatever base dropped. Null if none is left. D2 keeps a set item
 * to the base that dropped (HOR-174), which put an elite piece some 1,700 Hell runs away, against 50 for an elite unique
 * (docs/balance/2026-10-25-set-pick.md); D2's odds of each piece in this pick would put them there again (HOR-3731).
 */
function pickSetItem(ilvl: number, cap: number): SetItemDef | null {
  return pickFrom(setPool(ilvl, cap));
}

/** pickSetItem's odds of each set item a drop can be, as uniquePickOdds; the same for every class (`_cls`). */
export function setPickOdds(ilvl: number, cap: number, _cls?: ClassName): PickOdds[] {
  return [...poolOdds(setPool(ilvl, cap))].map(([{ name, base, lvl }, odds]) => ({ name, base, lvl, odds }));
}

/**
 * A gamble's set item on `base` at item level `ilvl`, as D2 picks one (HOR-174): any of that base's whose lvl the item
 * level reaches, by setitems.txt rarity. Null when the base has none in reach: D2's gamble is magic then.
 */
function baseSetItem(base: Base, ilvl: number): SetItemDef | null {
  const eligible = SET_ITEMS.filter((def) => def.base === base.name && def.lvl <= ilvl);
  return eligible.length > 0 ? weighted(eligible.map((def): [SetItemDef, number] => [def, def.rarity])) : null;
}

/**
 * The set item with its D2 properties and green bonuses rolled at item level `ilvl`, from a seed it keeps, as a unique
 * (makeUnique); without the tables its base's own stat alone, and no seed.
 */
export function makeSetItem(def: Pick<SetItemDef, 'name' | 'base'>, level: number, ilvl: number): Item {
  if (!seedsOn()) return rolledSetItemOf(def, level, ilvl);
  const seed = newSeed();
  const item = seeded(seed, () => rolledSetItemOf(def, level, ilvl));
  item.id = newId();
  if (item.stats) item.roll = [ROLL_VERSION, seed, ilvl];
  return item;
}

/** makeSetItem's roll itself, every number from simRandom. */
function rolledSetItemOf(def: Pick<SetItemDef, 'name' | 'base'>, level: number, ilvl: number): Item {
  const base = BASE_BY_NAME.get(def.base)!;
  const rolled = rollSetItemStats(def.name, ilvl);
  return withOwnSockets({ id: newId(), base: base.name, type: base.type, rarity: 'set', name: def.name, level: madeLevel(level), ...(rolled ? rolledSetItem(base, rolled) : { mods: baseMods(base, false) }) }, ilvl);
}

/** A unique or set item with its own sockets (HOR-4663, ownSockets) at item level `ilvl`, as it drops with them in D2. */
function withOwnSockets(item: Item, ilvl: number): Item {
  const own = ownSockets({ ...item, roll: [ROLL_VERSION, 0, ilvl] });
  if (own > 0) item.sockets = own;
  return item;
}

/** A set item's D2 stats, green bonuses, base defense and the mods its own stats make (its bonuses' are withSetBonuses'). */
function rolledSetItem(base: Base, rolled: { stats: ItemStat[]; bonus?: ItemStat[][] }): Pick<Item, 'stats' | 'bonus' | 'defense' | 'mods'> {
  return { ...rolledUnique(base, rolled.stats), ...(rolled.bonus && { bonus: rolled.bonus }) };
}

/** A set item's set and its pieces in D2's order (HOR-174), or null for anything that isn't one of D2's set items. */
export function setOf(item: Pick<Item, 'rarity' | 'name'>): { set: string; pieces: readonly string[] } | null {
  const def = item.rarity === 'set' ? SET_BY_NAME.get(item.name) : undefined;
  return def ? { set: def.set, pieces: SET_PIECES.get(def.set)! } : null;
}

/** A set item as the stash's collection lists it (HOR-846): a unique's info, and its set. */
export interface SetItemInfo extends UniqueInfo {
  set: string;
}

// --- Runewords (HOR-180) ------------------------------------------------------------------------------------------

const RUNEWORD_BY_NAME = new Map(RUNEWORDS.map((def) => [def.name, def]));
const RUNE_INDEX = new Map(RUNES.map((rune, i) => [rune.name, i]));

/**
 * How much rarer each rune is than the one before (HOR-180): a runeword's weight against the others in a drop's reach
 * is RUNE_STEP to the minus its rarest rune's place (El 0, Zod 32), as D2's rune treasure classes make each rune rarer
 * than the last, softened as HOR-866 softened the uniques' rarity: D2's own steps put a Jah runeword thousands of
 * drops away. At this a Jah runeword comes up once for each two Sol ones, and Enigma or Grief is about 1 in 100 Terror
 * runs' worth of runewords, the Stone of Jordan's chase (docs/balance/2026-10-28-runewords.md).
 */
export const RUNE_STEP = 1.04;
const runewordWeight = (def: RunewordDef) => SimMath.pow(RUNE_STEP, -Math.max(...def.runes.map((r) => RUNE_INDEX.get(r)!)));

/** D2's chance a runeword drop is ethereal (HOR-180): an item's 1 in 20 where its base can be, as D2 rolls it. */
export const RUNEWORD_ETHEREAL = 0.05;

/**
 * Whether a drop on `base` can be ethereal (HOR-4922): D2 1.14d makes only a weapon or armour with durability ethereal,
 * never a bow, a crossbow or the Phase Blade (weapons.txt nodurability). Any base from an extraction older than it.
 */
export const etherealBase = (base: Pick<Base, 'name'>) => !baseInfo(base.name).noDurability;

/** Whether `base` takes runeword `def`: one of its item types and none of its excluded ones (runes.txt itype, etype). */
function takesRuneword(def: RunewordDef, base: Base) {
  return def.types.some((t) => isItemType(base.itype, t)) && !def.excluded?.some((t) => isItemType(base.itype, t));
}

/** What a base's runes add as (gems.txt): a weapon's, a shield's, or a helm's for any other armour, as D2's. */
function runeSlot(base: Base): RuneSlot {
  return base.type === 'weapon' ? 'weapon' : base.type === 'shield' ? 'shield' : 'helm';
}

/**
 * How good a base is for a runeword (HOR-180, the owner's "no junk bases"): its average damage or its most defense,
 * less for the Strength it asks, as D2's players pick a Phase Blade for Grief and a Mage Plate for Enigma. It picks a
 * runeword's picture (bestRunewordBase), never how often a base comes (HOR-4434). A weapon's at `damage`, its two-hand
 * damage unless told (runewordBaseKinds' one hand).
 */
function runewordBaseScore(base: Base, damage = base.twoHand ?? base.oneHand) {
  const info = baseInfo(base.name);
  const [min, max] = damage ?? [0, 0];
  const value = base.type === 'weapon' ? (min + max) / 2 : (info.defense?.[1] ?? 1);
  return value / (1 + (info.str ?? 0) / 100);
}

/** How few bases of the top tier a runeword's pick widens past to the tier below (runewordBases, HOR-4434). */
export const RUNEWORD_MIN_BASES = 3;

/**
 * How good a base a high-end runeword gets (HOR-4451, the owner's "a high end rw should drop with at least a decent
 * base"): at least this share of the best score (runewordBaseScore) of its own kind among its bases in reach, a
 * one-handed axe against the one-handed axes, a staff against the staves (runewordBaseKinds, runewordBaseFloor).
 */
export const RUNEWORD_BASE_FLOOR = 0.75;
/** The runeword levels (RunewordDef.lvl, its rarest rune's) the floor rises between: none to Amn's, all from Ohm's. */
export const RUNEWORD_FLOOR_LEVELS = [RUNES.find((r) => r.name === 'Amn')!.level, RUNES.find((r) => r.name === 'Ohm')!.level];

/**
 * What a runeword's base is measured against for its floor (runewordBaseFloor, HOR-4451), with its score there: its
 * item type, and for a weapon its hands too, each at that hand's damage, so a Berserker Axe isn't cut for want of a
 * Glorious Axe's two-handed damage. A sword a Barbarian can wield in one hand or two is both: a one-hander at its
 * one-hand damage and a two-hander at its two-hand damage.
 */
function runewordBaseKinds(base: Base): [string, number][] {
  if (base.type !== 'weapon') return [[base.itype, runewordBaseScore(base)]];
  const hands: [string, [number, number] | undefined][] = [[`${base.itype} 1`, base.oneHand], [`${base.itype} 2`, base.twoHand]];
  return hands.filter(([, damage]) => damage).map(([kind, damage]) => [kind, runewordBaseScore(base, damage)]);
}

/**
 * The share of its kind's best score runeword `def`'s base reaches at least (HOR-4451): the rarer the runeword, the
 * better its base. None for Spirit, Insight and the rest to Amn's level, so they come on anything they fit; from 0 to
 * RUNEWORD_BASE_FLOOR between Amn's and Ohm's, and all of it for Call to Arms and every Terror runeword.
 */
function runewordBaseFloor(def: RunewordDef) {
  const [low, high] = RUNEWORD_FLOOR_LEVELS;
  return RUNEWORD_BASE_FLOOR * Math.min(1, Math.max(0, (def.lvl - low) / (high - low)));
}

/**
 * The bases runeword `def` can come on in a drop of item level `ilvl` from a treasure class of qlvl `cap` at most
 * (HOR-180): those of its item types the treasure class reaches, with sockets enough for its runes at that item level
 * (socketsAt), the class `cls`'s own where any are (another class's shield or claw is no use to it). Of the highest
 * tier among them (normal, exceptional, elite), so a Hell drop is never on a normal base, and the tier below too where
 * the top has fewer than RUNEWORD_MIN_BASES: an early Hell drop reaches one or two elite polearms, and Insight and Rift
 * were all Colossus Voulges. Of those, the ones whose score reaches the runeword's floor (runewordBaseFloor) of its
 * kind's best (runewordBaseKinds: a one-handed axe against the one-handed axes, so an Archon Staff's score doesn't push
 * the axes out), and at least RUNEWORD_MIN_BASES, the best: a Terror Enigma is never on a Shadow Plate (HOR-4451). Any
 * of them can come, as D2's runeword is any base of its types with the sockets; how likely each is goes by its item
 * type (runewordBaseWeights; HOR-4434: by its score squared, a few bases took most of each; by armor.txt and
 * weapons.txt rarity, a Jawbone Visor half of Lore's). None when it has no base in reach.
 */
function runewordBases(def: RunewordDef, ilvl: number, cap: number, cls?: ClassName): Base[] {
  const fits = BASES.filter((base) => base.qlvl <= cap && takesRuneword(def, base) && socketsAt(base.name, ilvl) >= def.runes.length);
  const usable = cls ? fits.filter((base) => !base.cls || base.cls === cls) : fits;
  const pool = usable.length > 0 ? usable : fits;
  const top = Math.max(...pool.map((base) => tierOf(base.code)));
  const floor = pool.filter((base) => tierOf(base.code) === top).length < RUNEWORD_MIN_BASES ? top - 1 : top;
  const inTier = pool.filter((base) => tierOf(base.code) >= floor);
  if (inTier.length === 0) return inTier;
  const best = new Map<string, number>();
  for (const [kind, score] of inTier.flatMap(runewordBaseKinds)) best.set(kind, Math.max(best.get(kind) ?? 0, score));
  const share = (base: Base) => Math.max(...runewordBaseKinds(base).map(([kind, score]) => score / best.get(kind)!));
  const least = Math.min(RUNEWORD_MIN_BASES, inTier.length);
  const ranked = [...inTier].sort((a, b) => share(b) - share(a));
  const bar = Math.min(runewordBaseFloor(def), share(ranked[least - 1]));
  return inTier.filter((base) => share(base) >= bar);
}

/**
 * How likely each of runeword `def`'s bases (runewordBases) is in a drop (HOR-6211, the owner's call): each of its
 * runes.txt item types among them as likely as the next, and each base as likely within its type, so Fortitude
 * (weapons and body armour) is half body armour where its 8 armours beside 40 weapons had made it a weapon 4 times in 5,
 * and Spirit half shields. A base is of the first of the runeword's types it is.
 */
function runewordBaseWeights(def: RunewordDef, bases: Base[]): [Base, number][] {
  const typeOf = (base: Base) => def.types.find((t) => isItemType(base.itype, t))!;
  const count = new Map<string, number>();
  for (const base of bases) count.set(typeOf(base), (count.get(typeOf(base)) ?? 0) + 1);
  return bases.map((base) => [base, 1 / count.size / count.get(typeOf(base))!]);
}

/** The best of a runeword's bases (runewordBaseScore), the one D2's players would pick: its picture's. */
function bestRunewordBase(bases: Base[]): Base {
  return bases.reduce((best, base) => (runewordBaseScore(base) > runewordBaseScore(best) ? base : best));
}

/**
 * pickRuneword's pool: each runeword in reach (its lvl reached, its row in the tables and a base for it) by its weight
 * (runewordWeight).
 */
function runewordPool(ilvl: number, cap: number, cls?: ClassName): [RunewordDef, number][] {
  return RUNEWORDS.filter((def) => def.lvl <= ilvl && hasRunewordRow(def.name) && runewordBases(def, ilvl, cap, cls).length > 0).map((def): [RunewordDef, number] => [def, runewordWeight(def)]);
}

/**
 * A runeword for a drop of item level `ilvl` from a treasure class of qlvl `cap` at most (HOR-180): any whose level it
 * reaches (RunewordDef.lvl: its highest rune's, Terror's for a top rune's) with a base in reach, by its rarest rune
 * (RUNE_STEP); then its base (runewordBases) and whether it's ethereal (RUNEWORD_ETHEREAL, where etherealBase). Null if
 * none is in reach.
 */
function pickRuneword(ilvl: number, cap: number, cls?: ClassName): { def: RunewordDef; base: Base; ethereal: boolean } | null {
  const pool = runewordPool(ilvl, cap, cls);
  if (pool.length === 0) return null;
  const def = weighted(pool);
  const base = weighted(runewordBaseWeights(def, runewordBases(def, ilvl, cap, cls)));
  // The ethereal roll is drawn on any base, as it was, so a drop's other draws don't move.
  return { def, base, ethereal: simRandom() < RUNEWORD_ETHEREAL && etherealBase(base) };
}

/** pickRuneword's odds of each runeword a drop can be, as uniquePickOdds; `base` is its best base's (bestRunewordBase). */
export function runewordPickOdds(ilvl: number, cap: number, cls?: ClassName): PickOdds[] {
  const pool = runewordPool(ilvl, cap, cls);
  const total = pool.reduce((sum, [, w]) => sum + w, 0);
  return pool.map(([def, w]) => ({ name: def.name, base: bestRunewordBase(runewordBases(def, ilvl, cap, cls)).name, lvl: def.lvl, odds: w / total }));
}

/** The bases runeword `name` can come on in a drop (runewordBases; their odds are runewordBaseOdds'); none out of reach. */
export function runewordBaseNames(name: string, ilvl: number, cap: number, cls?: ClassName): string[] {
  const def = RUNEWORD_BY_NAME.get(name);
  return def ? runewordBases(def, ilvl, cap, cls).map((base) => base.name) : [];
}

/** The odds of each base runeword `name` can come on in a drop (runewordBases, runewordBaseWeights), in their order. */
export function runewordBaseOdds(name: string, ilvl: number, cap: number, cls?: ClassName): [string, number][] {
  const def = RUNEWORD_BY_NAME.get(name);
  return def ? runewordBaseWeights(def, runewordBases(def, ilvl, cap, cls)).map(([base, odds]) => [base.name, odds]) : [];
}

/**
 * Runeword `def` on base `base` (a Base, or its name), ethereal or not, with its D2 properties and its runes' rolled at
 * item level `ilvl`, from a seed it keeps, as a unique (makeUnique). Exported for the tests and the arena.
 */
export function makeRuneword(def: RunewordDef, on: Base | string, ethereal: boolean, level: number, ilvl: number): Item {
  const base = typeof on === 'string' ? BASE_BY_NAME.get(on)! : on;
  if (!seedsOn()) return rolledRunewordOf(def, base, ethereal, level, ilvl);
  const seed = newSeed();
  const item = seeded(seed, () => rolledRunewordOf(def, base, ethereal, level, ilvl));
  item.id = newId();
  // Stamped before StaffMods where the tables have none (STAFF_ROLL), so it gets them once they do (upgradeRuneword).
  if (item.stats) item.roll = [hasStaffMods() ? ROLL_VERSION : STAFF_ROLL - 1, seed, ilvl];
  return item;
}

/**
 * makeRuneword's roll itself, every number from simRandom. An ethereal one's defense is half again, as D2's. A class
 * base keeps its automagic mod and its StaffMods, as D2 rolls them on the normal item the runes go in (HOR-4921: a
 * Paladin shield's resistances, an Amazon bow's +skills; HOR-5878: a Primal Helm's +3 to Battle Orders), rolled last,
 * so a seed's stats and defense stay what they were before them.
 */
function rolledRunewordOf(def: RunewordDef, base: Base, ethereal: boolean, level: number, ilvl: number): Item {
  const stats = rollRunewordStats(def.name, def.runes, runeSlot(base), ilvl);
  const rolled = stats ? rolledUnique(base, stats, ethereal) : { mods: baseMods(base, ethereal) };
  if (stats) rolled.mods = [...rolled.mods, ...automagic(base, ilvl, false), ...staffMods(base, ilvl)];
  if (ethereal && rolled.defense !== undefined) rolled.defense = Math.floor((rolled.defense * 3) / 2);
  return { id: newId(), base: base.name, type: base.type, rarity: 'runeword', name: def.name, level: madeLevel(level), ...(ethereal && { ethereal: true as const }), ...rolled };
}

/** What D2's code writes on an ethereal item (no string table has it), before its sockets (HOR-180). */
export const ETHEREAL_LINE = 'Ethereal (Cannot be Repaired)';
/** D2's ModStre9s (HOR-5632), where the tables' strings lack it. */
const INDESTRUCTIBLE_LINE = 'Indestructible';

/** A runeword's level requirement (HOR-180): its highest rune's levelreq, as D2's; 0 for a name that's none. */
export function runewordLevelReq(name: string) {
  const def = RUNEWORD_BY_NAME.get(name);
  return def ? Math.max(...def.runes.map((r) => RUNES[RUNE_INDEX.get(r)!].level)) : 0;
}

/** Which of itemStats.ts's rows an item's ranges are (itemRanges): a set item's, a runeword's, or a unique's. */
export const rangesOf = (item: Pick<Item, 'rarity'>) => (item.rarity === 'set' ? 'set' : item.rarity === 'runeword' ? 'runeword' : 'unique');

/** A runeword's runes in D2's order (HOR-180), for its item box's 'JahIthBer'; null for anything else. */
export function runesOf(item: Pick<Item, 'rarity' | 'name'>): readonly string[] | null {
  return item.rarity === 'runeword' ? (RUNEWORD_BY_NAME.get(item.name)?.runes ?? null) : null;
}

/** A runeword as the stash's collection lists it (HOR-180): a unique's info, its runes and its item types. */
export interface RunewordInfo extends Omit<UniqueInfo, 'base' | 'type'> {
  runes: readonly string[];
  /** Its best base at its own level (runewordPicture), for its picture. */
  base: string;
  type: GearType;
}

/**
 * Every runeword, lowest level first, each on the best base its own level gives it, as uniqueList lists the uniques.
 * Without the tables (the Uniques tab's list is made as the game loads) none has a base: each stands on the first.
 */
export function runewordList(): RunewordInfo[] {
  return RUNEWORDS.map(({ name, runes, lvl }) => {
    const base = BASE_BY_NAME.get(runewordPicture(name) ?? '') ?? BASES[0];
    return { name, runes, lvl, base: base.name, type: base.type };
  }).sort((a, b) => a.lvl - b.lvl);
}

/**
 * The base runeword `name`'s picture is on: the best its own level gives it (runewordBases, bestRunewordBase), read
 * from the tables as it's drawn; null without them or for no runeword.
 */
export function runewordPicture(name: string): string | null {
  const def = RUNEWORD_BY_NAME.get(name);
  const bases = def ? runewordBases(def, Math.max(def.lvl, 41), 99) : [];
  return bases.length ? bestRunewordBase(bases).name : null;
}

/**
 * The kind of base a runeword is on, as the stash's Uniques tab keeps one of each (HOR-6356): the slot it fills (a helm,
 * a body armour, a shield) or, for a weapon, its hands (weapons.txt 2handed: a two-handed sword is two-handed, as it is
 * for every class but the Barbarian). Null for a base this version doesn't know.
 */
export type RunewordBaseType = 'one-hand' | 'two-hand' | 'shield' | 'head' | 'body';
export function runewordBaseType(baseName: string): RunewordBaseType | null {
  const base = BASE_BY_NAME.get(baseName);
  if (!base) return null;
  if (base.type === 'weapon') return base.twoHand ? 'two-hand' : 'one-hand';
  return base.type === 'shield' || base.type === 'head' || base.type === 'body' ? base.type : null;
}

/** The item levels runewordBaseTypes reads a runeword's bases at, past its own: every tier's sockets and reach. */
const BASE_TYPE_LEVELS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 99];
const RUNEWORD_BASE_TYPES = new Map<string, readonly RunewordBaseType[]>();
/** The order the kinds of base go in, as the paper doll's: the weapon hands, then the shield, the helm, the body armour. */
const BASE_TYPE_ORDER: readonly RunewordBaseType[] = ['one-hand', 'two-hand', 'shield', 'head', 'body'];

/**
 * The kinds of base runeword `name` comes on in a drop (HOR-6356, runewordBaseType): of every base runewordBases gives
 * it at any item level from its own to 99, as the tables have them. Spirit's are a one-hand and a two-hand sword and a
 * shield; Dream's a helm and a shield. None without the tables or for no runeword.
 */
export function runewordBaseTypes(name: string): readonly RunewordBaseType[] {
  const had = RUNEWORD_BASE_TYPES.get(name);
  if (had) return had;
  const def = RUNEWORD_BY_NAME.get(name);
  if (!def || !hasRunewordRow(name)) return [];
  const found = new Set<RunewordBaseType>();
  for (const ilvl of BASE_TYPE_LEVELS.filter((l) => l >= def.lvl).concat(def.lvl)) for (const base of runewordBases(def, ilvl, 99)) found.add(runewordBaseType(base.name)!);
  const types = BASE_TYPE_ORDER.filter((t) => found.has(t));
  if (types.length > 0) RUNEWORD_BASE_TYPES.set(name, types);
  return types;
}

/** Every set item, lowest level first, as uniqueList lists the uniques. */
export function setItemList(): SetItemInfo[] {
  return SET_ITEMS.map(({ name, set, base, lvl }) => {
    const { type, cls, kind } = BASE_BY_NAME.get(base)!;
    return { name, set, base, type, lvl, ...(cls && { cls }), ...(kind && { kind }) };
  }).sort((a, b) => a.lvl - b.lvl);
}

/** The names of the set items worn, each once: what a set counts (HOR-174). */
function wornSetNames(equipped: Partial<Record<EquipSlot, Item>>): Set<string> {
  return new Set(Object.values(equipped).flatMap((item) => (item && setOf(item) ? [item.name] : [])));
}

/** A set's own bonuses on with `count` of its pieces worn (setBonusStats): its partial ones up to that many, and the full set's with all. */
function setBonusesOn(set: string, count: number): ItemStat[] {
  const stats = setBonusStats(set);
  const pieces = SET_PIECES.get(set)?.length ?? 0;
  if (!stats || count < 2) return [];
  return [...stats.partial.slice(0, count - 1).flat(), ...(count >= pieces ? stats.full : [])];
}

/**
 * The gear with its sets' bonuses on (HOR-174), as D2 adds them: each set item's green bonuses that its set worn turns
 * on (itemStats.ts bonusPlacesOn) join its own mods, and each set's own bonuses for the pieces worn (sets.txt's partial
 * ones from two, the full set's with all) join one of its pieces, the first that isn't a weapon, so no hand takes them
 * as its own weapon's damage (HAND_STATS). What D2 adds to the character, here on one of her items. With `wide`, those
 * that would go on a weapon (a set whose pieces worn are all weapons) go into it instead, for gearTotals to count as
 * every hand's (HOR-4644). Gear with no two pieces of a set is as it was.
 */
export function withSetBonuses(equipped: Partial<Record<EquipSlot, Item>>, wide?: Mod[]): Partial<Record<EquipSlot, Item>> {
  const names = wornSetNames(equipped);
  if (names.size < 2) return equipped;
  const out = { ...equipped };
  const carriers = new Map<string, EquipSlot>();
  for (const [slot, item] of Object.entries(equipped) as [EquipSlot, Item | undefined][]) {
    const set = item && setOf(item);
    if (!item || !set) continue;
    const extra = bonusPlacesOn(item.name, set.pieces, names).flatMap((place) => statMods(item.bonus?.[place] ?? []));
    if (extra.length > 0) out[slot] = { ...item, mods: [...item.mods, ...extra] };
    const carrier = carriers.get(set.set);
    if (carrier === undefined || (equipped[carrier]!.type === 'weapon' && item.type !== 'weapon')) carriers.set(set.set, slot);
  }
  for (const [set, slot] of carriers) {
    const count = SET_PIECES.get(set)!.filter((piece) => names.has(piece)).length;
    const mods = statMods(setBonusesOn(set, count));
    if (wide && out[slot]!.type === 'weapon') wide.push(...mods);
    else if (mods.length > 0) out[slot] = { ...out[slot]!, mods: [...out[slot]!.mods, ...mods] };
  }
  return out;
}

// ——— Sockets and jewels (HOR-4663, docs/design/2026-10-29-sockets-and-jewels.md) ———

/**
 * The worn gear with each item's jewels' mods on it (HOR-4663), as withSetBonuses puts a set's bonuses on its pieces: a
 * jewel's stats count whatever it's socketed in, as D2's do, and every reader of worn gear (gearTotals, gearMana) sees
 * them. The item's own mods never take them in, so its roll still reads as rolled (rollMatches).
 */
/**
 * The base Upgrade took the item to at Charsi's Forge (HOR-6256, Item.forge.up), up its chain from the one it dropped on
 * (leaderboard/baseChains.ts); the item's own base without one.
 */
export function upgradedBase(item: Pick<Item, 'base' | 'forge'>): string {
  const up = item.forge?.up;
  return (up && baseUp(item.base, up)) || item.base;
}

/**
 * The item on the base Upgrade took it to (HOR-6256), a copy (the item itself without one): that base's name, its own
 * damage or defense mod (baseMods), a unique's or runeword's rolled defense scaled to the new base's range, and a white
 * or magic item's name, which says its base. Every line and temper it has stays: the item keeps the base it dropped on,
 * so its roll still matches (rollMatches) and the leaderboard's record of it is unchanged.
 */
export function withUpgrade(item: Item): Item {
  const name = upgradedBase(item);
  if (name === item.base) return item;
  const from = BASE_BY_NAME.get(item.base);
  const to = BASE_BY_NAME.get(name);
  if (!from || !to) return item;
  const own = (mod: Mod) => mod.implicit && !mod.auto && !mod.staff;
  const mods = [...baseMods(to, isEthereal(item)), ...item.mods.filter((mod) => !own(mod))];
  const defense = item.defense === undefined ? undefined : upgradedDefense(item.defense, from.name, to.name);
  const named = item.rarity === 'normal' || item.rarity === 'magic' ? item.name.replace(from.name, to.name) : item.name;
  // The copy is on its new base already: its upgrade off it, so nothing reading it steps up again (itemNeeds).
  const { up: _up, ...forge } = item.forge!;
  return { ...item, base: to.name, name: named, mods, forge, ...(defense !== undefined && { defense }) };
}

/** The item as Charsi's Forge made it (HOR-6256): its tempers on, on its upgraded base. */
export const forgedItem = (item: Item): Item => withUpgrade(temperedItem(item));

export function withSocketed(equipped: Partial<Record<EquipSlot, Item>>): Partial<Record<EquipSlot, Item>> {
  if (!Object.values(equipped).some((item) => item?.socketed?.length || (item && (itemTempers(item) || item.forge?.up)))) return equipped;
  const out = { ...equipped };
  for (const [slot, item] of Object.entries(equipped) as [EquipSlot, Item | undefined][]) {
    if (!item) continue;
    // Its tempers on first, on its upgraded base (HOR-6256), then its jewels' mods beside its own.
    const tempered = forgedItem(item);
    if (item.socketed?.length) out[slot] = { ...tempered, mods: [...tempered.mods, ...socketedMods(item)] };
    else if (tempered !== item) out[slot] = tempered;
  }
  return out;
}

/** What an item's jewels add (HOR-4663): each jewel's mods but its base's own, which a jewel hasn't any of. */
export function socketedMods(item: Pick<Item, 'socketed'>): Mod[] {
  return (item.socketed ?? []).filter(isJewel).flatMap((jewel) => jewel.mods.filter((mod) => !mod.implicit));
}

/** A jewel (HOR-4663): no slot takes it; it counts from a socket. */
export const isJewel = (item: Pick<Item, 'type'>) => item.type === 'jewel';
/** An essence (HOR-4663, HOR-6256): Larzuk's or Charsi's Burning Essence of Terror. It stacks with its own kind. */
export const isEssence = (item: Pick<Item, 'type'>) => item.type === 'essence';
/** Larzuk's Essence (HOR-4663): right-clicked, it gives an item Larzuk's sockets. */
export const isLarzuk = (item: Pick<Item, 'type' | 'base'>) => isEssence(item) && item.base === ESSENCE;
/** Whether `item` stacks with its own kind (HOR-4663): an essence or the Horadric Codex. */
export const isStackable = (item: Pick<Item, 'type' | 'base'>) => isEssence(item) || isCodex(item);
/** Whether `a` and `b` stack together: essences of one kind, or two Horadric Codexes. */
export const sameStack = (a: Pick<Item, 'type' | 'base'>, b: Pick<Item, 'type' | 'base'>) => (isEssence(a) && isEssence(b) && a.base === b.base) || (isCodex(a) && isCodex(b));

/**
 * The most a stack holds (HOR-4663): 99 of an essence (the owner, 5 Nov: "i think the 20 cap is too low, should be 99";
 * D2's tome's 20 before). The leaderboard's packed item holds a stack to the same (leaderboard/pack.ts).
 */
export const STACK_MOST = 99;

/** A stack's size (HOR-4663): its count, one with none. */
export const stackCount = (item: Pick<Item, 'count'>) => item.count ?? 1;

/** `item` with `count` in its stack (HOR-4663), in place: none written for one. */
export function setCount(item: Item, count: number) {
  if (count > 1) item.count = count;
  else delete item.count;
}

/**
 * `item`, a stack of an essence or a Horadric Codex, joined into the stacks of its kind among `items` that have room
 * (HOR-4663, HOR-6256: never Larzuk's with Charsi's), as a D2 pickup joins a stack: in place, the first first. What's
 * left of it, 0 when it all went in.
 */
export function fillStacks(items: readonly Item[], item: Item): number {
  let left = stackCount(item);
  if (!isStackable(item)) return left;
  for (const stack of items) {
    if (left === 0) break;
    if (stack === item || !sameStack(stack, item) || stackCount(stack) >= STACK_MOST) continue;
    const moved = Math.min(left, STACK_MOST - stackCount(stack));
    setCount(stack, stackCount(stack) + moved);
    left -= moved;
  }
  setCount(item, left);
  return left;
}

/** One taken off the stack `stack` (HOR-4663), the new item that one is; the stack keeps the rest. Null for one alone. */
export function takeOne(stack: Item): Item | null {
  if (!isStackable(stack) || stackCount(stack) < 2) return null;
  setCount(stack, stackCount(stack) - 1);
  return { ...stack, id: newId(), count: undefined, at: undefined };
}

/**
 * The item level an item's sockets go by (HOR-4663): its roll's, else its price level's D2 item level at the deepest
 * difficulty, where a socket's most has stopped growing (41 on).
 */
function socketLevel(item: Item): number {
  return item.roll?.[2] ?? MAX_ITEM_LEVEL_D2;
}
const MAX_ITEM_LEVEL_D2 = 99;

/**
 * The most sockets `item` can hold (HOR-4663): its base's at its item level (itemStats.ts socketsAt: gemsockets as
 * itemtypes.txt's MaxSock1, MaxSock25 and MaxSock40 cap it). 0 for a ring, an amulet, a charm, a jewel, a throwing
 * weapon or the essence.
 */
export function mostSockets(item: Item): number {
  // An upgraded item's (HOR-6256) are its new base's, as D2's Larzuk reads the base an item is.
  const base = upgradedBase(item);
  return BASE_BY_NAME.has(base) ? socketsAt(base, socketLevel(item)) : 0;
}

/**
 * A unique's or set item's own sockets (HOR-4663): its item_numsockets as it rolled it (Rune Master's 3-5), or its row's
 * par where the row reads 0-0 (itemStats.ts socketsPar), no more than its base's most, as D2's property function 14
 * caps it. 0 for any other item, and without the tables.
 */
export function ownSockets(item: Item): number {
  if ((item.rarity !== 'unique' && item.rarity !== 'set') || !item.stats) return 0;
  const stat = item.stats.find((s) => s.stat === 'item_numsockets');
  if (!stat) return 0;
  const count = stat.value > 0 ? stat.value : (socketsPar(item.rarity, item.name) ?? 0);
  return Math.min(count, mostSockets(item));
}

/** Why Larzuk's Essence won't socket `item` (HOR-4663), as D2's Larzuk refuses; null when it will. */
export type SocketRefusal = 'socketed' | 'none' | 'quest';

/** What the hero's "I can't" says for each (HOR-4663). */
export const SOCKET_REFUSALS: Record<SocketRefusal, string> = {
  socketed: 'That item has sockets already',
  none: "That item can't hold sockets",
  quest: "That item can't hold sockets",
};

/**
 * Whether Larzuk's Essence takes `item` (HOR-4663), as D2's Larzuk does: not an item with sockets already (one it
 * socketed, a unique's own) or a runeword, whose runes fill its sockets; not one whose base holds none (a ring, an
 * amulet, a charm, a jewel, a throwing weapon); not a quest item or Wirt's Leg.
 */
export function socketRefusal(item: Item): SocketRefusal | null {
  if (item.type === 'quest' || isWirtsLeg(item)) return 'quest';
  if ((item.sockets ?? 0) > 0 || item.rarity === 'runeword' || ownSockets(item) > 0) return 'socketed';
  return mostSockets(item) > 0 ? null : 'none';
}

/**
 * The sockets Larzuk's Essence gives `item` (HOR-4663), D2's Larzuk's: a normal item its most, a magic one 1 or 2 at
 * random (no more than its most), a rare, set or unique one 1. `random` is the draw for a magic item's.
 */
export function larzukSockets(item: Item, random = simRandom): number {
  const most = mostSockets(item);
  if (item.rarity === 'normal') return most;
  if (item.rarity === 'magic') return Math.min(most, random() < 0.5 ? 1 : 2);
  return Math.min(most, 1);
}

/** Whether `item` has an empty socket for a jewel (HOR-4663). */
export const hasEmptySocket = (item: Pick<Item, 'sockets' | 'socketed'>) => (item.sockets ?? 0) > (item.socketed?.length ?? 0);

/**
 * Puts `jewel` in `item`'s first empty socket (HOR-4663), as D2's: in place, true when it went in. It comes out again
 * only for another jewel (replaceJewel).
 */
export function socketJewel(item: Item, jewel: Item): boolean {
  if (!isJewel(jewel) || !hasEmptySocket(item)) return false;
  const { at: _at, ...inSocket } = jewel;
  item.socketed = [...(item.socketed ?? []), inSocket];
  return true;
}

/**
 * Puts `jewel` in `item`'s filled socket `index` in place of the jewel there (HOR-6137, the owner's call: D2 1.14 never
 * takes one out), in place; the jewel taken out whole, or null where that socket holds none.
 */
export function replaceJewel(item: Item, jewel: Item, index: number): Item | null {
  const old = item.socketed?.[index];
  if (!isJewel(jewel) || !old) return null;
  const { at: _at, ...inSocket } = jewel;
  item.socketed = item.socketed!.map((j, i) => (i === index ? inSocket : j));
  return old;
}

/** Where one socket lies over its item's art: its top-left corner, in cells from the item's (half cells for some). */
export interface SocketSpot {
  x: number;
  y: number;
}

/**
 * Where `item`'s sockets lie over its art (HOR-4663, character.ts showSockets), in the order they fill, as D2 1.14d
 * draws them (HOR-6402): see socketSpotsFor.
 */
export function socketSpots(item: Item): SocketSpot[] {
  const [w, h] = itemSize(item);
  return socketSpotsFor(w, h, socketFill(item).length);
}

/**
 * Where `count` sockets lie on a `w`×`h` item, in the order they fill, as D2 1.14d lays them out by count and size
 * (HOR-6402: five drew as two columns and a helm's three as a column). Most make a column down the item's middle, or a
 * row across a one-high one, centred. D2's own patterns are the rest:
 * - two on a 2×4 item sit a cell apart, its upper and lower halves' middles;
 * - three on a 2×2 item are a V, two above and one below between them;
 * - four on a 2×2 or 2×3 item are a square, filled top-left, bottom-right, bottom-left, top-right (on a 2×4, a column);
 * - five on a 2×3 or 2×4 item are a die's five, the centre first, then the corners in the square's order;
 * - six on a 2×3 or 2×4 item are two columns of three, the left one first.
 * A count D2 never puts on a size (more sockets than cells) falls back to the centred column.
 */
export function socketSpotsFor(w: number, h: number, count: number): SocketSpot[] {
  const spot = (x: number, y: number): SocketSpot => ({ x, y });
  if (w === 2 && h >= 2) {
    // A pattern's rows centred in the item's height: `rows` tall, its top row at `top`.
    const top = (rows: number) => (h - rows) / 2;
    const square = (t: number, rows: number) => [spot(0, t), spot(1, t + rows - 1), spot(0, t + rows - 1), spot(1, t)];
    if (count === 2 && h === 4) return [spot(0.5, 0.5), spot(0.5, 2.5)];
    if (count === 3 && h === 2) return [spot(0, 0), spot(1, 0), spot(0.5, 1)];
    if (count === 4 && h <= 3) return square(top(2), 2);
    if (count === 5 && h >= 3) return [spot(0.5, top(3) + 1), ...square(top(3), 3)];
    if (count === 6 && h >= 3) return [0, 1].flatMap((x) => [0, 1, 2].map((row) => spot(x, top(3) + row)));
  }
  if (h === 1) return Array.from({ length: count }, (_, i) => spot((w - count) / 2 + i, 0));
  return Array.from({ length: count }, (_, i) => spot((w - 1) / 2, (h - count) / 2 + i));
}

/** What fills one socket as showSockets draws it: a runeword's rune, or a jewel (null in an empty socket). */
export type SocketFill = { rune: string } | { jewel: Item | null };

/**
 * What `item`'s sockets hold, in order, as D2 draws them on the item under the mouse (HOR-6181): a runeword's runes, one
 * a socket, since its runes are kept in its name and not in `sockets` (its box's "Socketed (n)" counts them); else its
 * own sockets, each with its jewel or empty. None on an item with no socket.
 */
export function socketFill(item: Item): SocketFill[] {
  const runes = runesOf(item);
  if (runes) return runes.map((rune) => ({ rune }));
  return Array.from({ length: item.sockets ?? 0 }, (_, i) => ({ jewel: item.socketed?.[i] ?? null }));
}

/**
 * The socket of `item` under the point (x, y), its tile in `box` (HOR-6137): the index of the one showSockets draws
 * there (socketSpots, over the item's cells centred in the tile), a `cell` each (the grid's cell, by default the tile's
 * width over the item's), or null off every socket.
 */
export function socketAt(
  box: { left: number; top: number; width: number; height: number },
  item: Item,
  x: number,
  y: number,
  cell = box.width / itemSize(item)[0],
): number | null {
  const count = item.sockets ?? 0;
  if (count === 0 || box.width === 0 || !(cell > 0)) return null;
  const [w, h] = itemSize(item);
  const left = box.left + (box.width - w * cell) / 2;
  const top = box.top + (box.height - h * cell) / 2;
  const index = socketSpots(item).findIndex((spot) => {
    const dx = x - left - spot.x * cell;
    const dy = y - top - spot.y * cell;
    return dx >= 0 && dx < cell && dy >= 0 && dy < cell;
  });
  return index >= 0 && index < count ? index : null;
}

// Gambling (HOR-173). D2 1.14's odds: a gambled item is unique 1 time in 2000, a set item 1 in 1000 and rare 1 in 10,
// else magic, whatever the character's Magic Find.
export const GAMBLE_UNIQUE = 1 / 2000;
export const GAMBLE_SET = 1 / 1000;
export const GAMBLE_RARE = 1 / 10;
/**
 * D2 1.14's chances that a gamble's base comes out exceptional and elite (difficultylevels.txt GambleUber 90 and
 * GambleUltra 33, the same on every difficulty), out of 10,000, a level of item level past that tier's qlvl
 * (gambleUpgrade, HOR-5561).
 */
export const GAMBLE_UBER = 90;
export const GAMBLE_ULTRA = 33;
const JEWELRY: ItemType[] = ['ring', 'amulet'];
/**
 * The bases a gamble offers beside its ring and amulet: D2 1.14's gamble.txt (HOR-5561, the owner's call, 1 Nov: "D2's
 * list"), then this game's own orbs, staves, wands and scepters (HOR-6240, the owner's call, 3 Nov: "own kinds back"),
 * which D2's lacks, so a Sorceress is offered a weapon under the class filter (favours), and the Barbarian's helms and
 * the Druid's pelts (HOR-8935, the owner's call, 1 Dec: "add them to gamble"), each to its own class alone. Every one
 * normal, each with its exceptional and elite versions (armor.txt and weapons.txt UberCode and UltraCode), as
 * normal/exceptional/elite codes. No other class's item but the Assassin's claws, the Sorceress's orbs, the Barbarian's
 * helms and the Druid's pelts; the circlets are there.
 */
const GAMBLE_CHAINS = (
  'hax/9ha/7ha axe/9ax/7ax 2ax/92a/72a mpi/9mp/7mp wax/9wa/7wa lax/9la/7la bax/9ba/7ba btx/9bt/7bt gax/9ga/7ga gix/9gi/7gi ' +
  'clb/9cl/7cl spc/9sp/7sp mac/9ma/7ma mst/9mt/7mt fla/9fl/7fl whm/9wh/7wh mau/9m9/7m7 gma/9gm/7gm ssd/9ss/7ss scm/9sm/7sm ' +
  'sbr/9sb/7sb flc/9fc/7fc crs/9cr/7cr bsd/9bs/7bs lsd/9ls/7ls wsd/9wd/7wd 2hs/92h/72h clm/9cm/7cm gis/9gs/7gs bsw/9b9/7b7 ' +
  'flb/9fb/7fb gsd/9gd/7gd dgr/9dg/7dg dir/9di/7di kri/9kr/7kr bld/9bl/7bl spr/9sr/7sr tri/9tr/7tr brn/9br/7br spt/9st/7st ' +
  'pik/9p9/7p7 bar/9b7/7o7 vou/9vo/7vo scy/9s8/7s8 pax/9pa/7pa hal/9h9/7h7 wsc/9wc/7wc sbw/8sb/6sb hbw/8hb/6hb lbw/8lb/6lb ' +
  'cbw/8cb/6cb sbb/8s8/6s7 lbb/8l8/6l7 swb/8sw/6sw lwb/8lw/6lw lxb/8lx/6lx mxb/8mx/6mx hxb/8hx/6hx rxb/8rx/6rx cap/xap/uap ' +
  'skp/xkp/ukp hlm/xlm/ulm fhl/xhl/uhl ghm/xhm/uhm crn/xrn/urn msk/xsk/usk qui/xui/uui lea/xea/uea hla/xla/ula stu/xtu/utu ' +
  'rng/xng/ung scl/xcl/ucl chn/xhn/uhn brs/xrs/urs spl/xpl/upl plt/xlt/ult fld/xld/uld gth/xth/uth ful/xul/uul aar/xar/uar ' +
  'ltp/xtp/utp buc/xuc/uuc sml/xml/uml lrg/xrg/urg kit/xit/uit tow/xow/uow gts/xts/uts lgl/xlg/ulg vgl/xvg/uvg mgl/xmg/umg ' +
  'tgl/xtg/utg hgl/xhg/uhg lbt/xlb/ulb vbt/xvb/uvb mbt/xmb/umb tbt/xtb/utb hbt/xhb/uhb lbl/zlb/ulc vbl/zvb/uvc mbl/zmb/umc ' +
  'tbl/ztb/utc hbl/zhb/uhc bhm/xh9/uh9 bsh/xsh/ush spk/xpk/upk tkf/9tk/7tk tax/9ta/7ta bkf/9bk/7bk bal/9b8/7b8 jav/9ja/7ja ' +
  'pil/9pi/7pi ssp/9s9/7s7 glv/9gl/7gl tsp/9ts/7ts ktr/9ar/7ar wrb/9wb/7wb axf/9xf/7xf ces/9cs/7cs clw/9lw/7lw btl/9tw/7tw ' +
  'skr/9qr/7qr ci0/ci2/ci3 ci1/ci2/ci3 ' +
  // HOR-6240: the orbs, staves, wands and scepters, beside D2's list.
  'ob1/ob6/obb ob2/ob7/obc ob3/ob8/obd ob4/ob9/obe ob5/oba/obf sst/8ss/6ss lst/8ls/6ls cst/8cs/6cs bst/8bs/6bs wst/8ws/6ws ' +
  'wnd/9wn/7wn ywn/9yw/7yw bwn/9bw/7bw gwn/9gw/7gw scp/9sc/7sc gsc/9qs/7qs wsp/9ws/7ws ' +
  // HOR-8935: the Barbarian's helms and the Druid's pelts, beside D2's list, so the two classes whose head slot is
  // their own can gamble it (the owner, 1 Dec: "add them to gamble").
  'ba1/ba6/bab ba2/ba7/bac ba3/ba8/bad ba4/ba9/bae ba5/baa/baf dr1/dr6/drb dr2/dr7/drc dr3/dr8/drd dr4/dr9/dre dr5/dra/drf'
)
  .split(' ')
  .map((chain) => chain.split('/').map((code) => BASES.find((base) => base.code === code)!) as [Base, Base, Base]);
/**
 * The gamble's bases with no exceptional or elite version: misc.txt's Arrows and Bolts (HOR-715), which D2's gamble.txt
 * lacks (HOR-7242, the owner's call, 8 Nov: "Add quivers and bolts"). Each rolls magic, rare, set or unique at the
 * gamble's odds like any other (gamble), offered to the classes whose weapon takes it (favours), and never upgrades.
 */
const GAMBLE_SINGLES = QUIVER_BASES;
/** The gamble's bases (GAMBLE_CHAINS' normal ones and GAMBLE_SINGLES), lowest qlvl first, as D2 sorts gamble.txt's to pick from. */
const GAMBLE_BASES = [...GAMBLE_CHAINS.map(([normal]) => normal), ...GAMBLE_SINGLES].sort((a, b) => a.qlvl - b.qlvl);
const GAMBLE_UPGRADES = new Map(GAMBLE_CHAINS.map(([normal, uber, ultra]) => [normal, [uber, ultra] as const]));
/** The gamble's bases by name (GAMBLE_CHAINS), each as its normal, exceptional and elite versions. */
export const gambleChains = () => GAMBLE_CHAINS.map((chain) => chain.map((base) => base.name) as [string, string, string]);
/** Whether a gamble offers `base`: a ring, an amulet, one of GAMBLE_CHAINS' normal bases or a quiver (GAMBLE_SINGLES). */
export const isGambleBase = (name: string) => JEWELRY.includes(BASE_BY_NAME.get(name)?.type as ItemType) || GAMBLE_BASES.some((base) => base.name === name);
/** The kinds of gear Charsi imbues: any but jewellery, as often as drops roll each type. */
const IMBUE_TYPES = GEAR_WEIGHTS.filter(([type]) => !JEWELRY.includes(type));
/** Rolls per base before an offer settles for fewer (early on, when few bases are in reach). */
const GAMBLE_TRIES = 20;
/** D2's gamble item level: the character's level, from this many below it to this many above, within 5 to 99. */
export const GAMBLE_BELOW = 5;
export const GAMBLE_ABOVE = 4;
export const GAMBLE_MIN_ILVL = 5;
export const GAMBLE_MAX_ILVL = 99;

/** A gamble's item level, as D2 1.14 rolls each: from GAMBLE_BELOW under the character's level `clvl` to GAMBLE_ABOVE over. */
export const gambleItemLevel = (clvl: number) =>
  Math.min(Math.max(clvl - GAMBLE_BELOW + Math.floor(simRandom() * (GAMBLE_BELOW + GAMBLE_ABOVE + 1)), GAMBLE_MIN_ILVL), GAMBLE_MAX_ILVL);

/**
 * The base a gamble on `base` turns out to be at item level `ilvl`, as D2 1.14 upgrades it (HOR-5561): exceptional
 * at (ilvl − its qlvl) × GAMBLE_UBER + 1 in 10,000, and only if not, elite at (ilvl − its qlvl) × GAMBLE_ULTRA + 1;
 * a tier the item level is below its qlvl gets no chance, and none after it. A ring, an amulet or any base not on
 * GAMBLE_CHAINS stays as it is.
 */
export function gambleUpgrade(base: Base, ilvl: number): Base {
  const upgrades = GAMBLE_UPGRADES.get(base);
  if (!upgrades) return base;
  for (const [upgrade, per] of [[upgrades[0], GAMBLE_UBER], [upgrades[1], GAMBLE_ULTRA]] as const) {
    const chance = (ilvl - upgrade.qlvl) * per + 1;
    if (chance <= 0) return base;
    if (Math.floor(simRandom() * 10000) < chance) return upgrade;
  }
  return base;
}

/**
 * A place of a gamble's offer filled with `from` at item level `ilvl`, as D2's window fills one: unidentified, white
 * and plain, its base already what `from` turns into there (gambleUpgrade), which the window shows and its price goes
 * by, and the decision kept with it (Item.gambleRoll), of level `level` (Item.level).
 */
function gambleSlot(from: Base, ilvl: number, level: number): Item {
  const base = gambleUpgrade(from, ilvl);
  return {
    id: newId(),
    base: base.name,
    type: base.type,
    rarity: 'normal',
    name: base.name,
    level,
    mods: base.implicit ? [{ ...base.implicit }] : [],
    gambleRoll: { from: from.name, ilvl },
  };
}

/**
 * A gamble's offer, as D2 1.14's window fills (HOR-5561): a ring and an amulet always, as D2's has, then GAMBLE_CHAINS'
 * bases, each picked as D2 picks one: alike from those whose qlvl its own item level at the character's level `clvl`
 * reaches (gambleItemLevel), of those `cls` finds as its own (favours, this game's own), no two alike, `size` in all.
 * Each is upgraded there and then (gambleSlot), so what the window shows is what's bought, on every look and load.
 */
export function gambleOffer(level: number, clvl: number, cls: ClassName, size: number): Item[] {
  const picks: [Base, number][] = JEWELRY.map((type) => [BASES.find((base) => base.type === type)!, gambleItemLevel(clvl)]);
  const own = GAMBLE_BASES.filter((base) => favours(cls, base));
  for (let tries = 0; picks.length < size && tries < size * GAMBLE_TRIES; tries++) {
    const ilvl = gambleItemLevel(clvl);
    const reached = own.filter((base) => base.qlvl <= ilvl);
    const base = reached.length > 0 ? pick(reached) : undefined;
    if (base && !picks.some(([picked]) => picked === base)) picks.push([base, ilvl]);
  }
  return picks.map(([base, ilvl]) => gambleSlot(base, ilvl, level));
}

/**
 * Another of `offered`'s base in its place once it's bought (this game's own: D2's window leaves the place empty), filled
 * as the window fills one (gambleSlot): its item level rolled again at the character's level `clvl`, among those that
 * reach the base, and its upgrade decided anew there. Null for an item no offer filled (no Item.gambleRoll).
 */
export function gambleRefill(offered: Item, clvl: number): Item | null {
  const from = offered.gambleRoll && BASE_BY_NAME.get(offered.gambleRoll.from);
  if (!from) return null;
  let ilvl = gambleItemLevel(clvl);
  for (let tries = 1; tries < GAMBLE_TRIES && ilvl < from.qlvl; tries++) ilvl = gambleItemLevel(clvl);
  return gambleSlot(from, Math.min(Math.max(ilvl, from.qlvl), GAMBLE_MAX_ILVL), offered.level);
}

/**
 * Whether `item` is one a gamble's offer fills now (HOR-5561): one with its window's decision (Item.gambleRoll), filled
 * with a ring, an amulet or a GAMBLE_CHAINS base, at an item level that reaches it, and of the base it turned into there.
 * An offer saved before HOR-5561 (an elite base) or before its decisions were kept has none, and is rolled
 * again (meta.ts gambleFor).
 */
export function isGambleSlot(item: Item): boolean {
  const roll = item.gambleRoll;
  const from = roll && BASE_BY_NAME.get(roll.from);
  if (!roll || !from || !isGambleBase(from.name) || item.rarity !== 'normal') return false;
  if (!Number.isInteger(roll.ilvl) || roll.ilvl < Math.max(GAMBLE_MIN_ILVL, from.qlvl) || roll.ilvl > GAMBLE_MAX_ILVL) return false;
  const turned = [from, ...(GAMBLE_UPGRADES.get(from) ?? [])].find((base) => base.name === item.base);
  return !!turned && turned.qlvl <= roll.ilvl && item.name === turned.name;
}

/** A saved gamble's decision (GambleRoll) as it reads: a known base's name and a whole item level, else null. */
function readGambleRoll(value: unknown): GambleRoll | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { from, ilvl } = value as Record<string, unknown>;
  if (typeof from !== 'string' || !BASE_BY_NAME.has(from) || !Number.isInteger(ilvl)) return null;
  return { from, ilvl: ilvl as number };
}

/**
 * What a gamble on `offered` (one of gambleOffer's places) turns out to be at item level `ilvl` (its Item.gambleRoll's),
 * by D2's rules: on the base its window decided (gambleSlot), its rarity at D2's odds, then for a unique or set item
 * one of that base's that item level reaches (lvl at most ilvl, as pickUnique), by D2's rarity softened to its square
 * root as drops weigh them (UNIQUE_WEIGHT, HOR-866, HOR-2861: a gambled ring is a Stone of Jordan about 1 in 4
 * Nagelrings, where D2's own rarity gives 1 in 15); with none to give it comes out rare, as D2's does. A magic or rare
 * one rolls its affixes for minute `level`. D2 rolls the quality as its window fills too; here it's rolled when bought,
 * the same odds for each purchase, and unseen either way.
 */
export function gamble(offered: Item, ilvl: number, level: number, cls: ClassName): Item {
  const base = BASE_BY_NAME.get(offered.base)!;
  const r = simRandom();
  let rarity: ItemRarity =
    r < GAMBLE_UNIQUE ? 'unique' : r < GAMBLE_UNIQUE + GAMBLE_SET ? 'set' : r < GAMBLE_UNIQUE + GAMBLE_SET + GAMBLE_RARE ? 'rare' : 'magic';
  if (rarity === 'unique') {
    const eligible = uniquesOf(base.name, ilvl);
    if (eligible.length > 0) return makeUnique(weighted(eligible.map((def): [UniqueDef, number] => [def, UNIQUE_WEIGHT.get(def)!])), level, ilvl);
    rarity = 'rare';
  }
  // A set item (HOR-174): one of its base's at `ilvl` (baseSetItem), as D2's; with none, magic. A gamble is on the base
  // the hero chose, so it keeps to it, where a drop's is any in reach (pickSetItem, HOR-3105).
  if (rarity === 'set') {
    const def = baseSetItem(base, ilvl);
    if (def) return makeSetItem(def, level, ilvl);
    rarity = 'magic';
  }
  return rollOn(base, rarity, level, ilvl, cls);
}

/** The uniques of `base` an item of level `ilvl` can be: D2's rule for a unique's qlvl, as a gamble's (gamble). */
function uniquesOf(base: string, ilvl: number): UniqueDef[] {
  return DROPPED_UNIQUES.filter((def) => def.base === base && def.lvl <= ilvl);
}

/**
 * A plain base for Charsi to imbue (HOR-380): white, of a kind `cls` finds as its own among the bases drops of item
 * level `ilvl` have (no ring or amulet: D2 has no white jewellery), of level `level` (Item.level). Since HOR-5887 one
 * with a unique in reach at `ilvl` (imbue): a type by its drop weight, shared among its kinds that have such a base,
 * then one of the kind's two best such bases, as `pickBase`'s 'best' picks. With none anywhere (never in D2's tables),
 * the best base of a kind as before, which makes a rare.
 */
export function imbueBase(level: number, ilvl: number, cls: ClassName): Item {
  const cap = baseCap(ilvl);
  const kinds = IMBUE_TYPES.flatMap(([type, weight]) => {
    const found = [...(KINDS.get(type)?.values() ?? [])]
      .map((bases) => bases.filter((base) => base.qlvl <= cap && favours(cls, base) && uniquesOf(base.name, ilvl).length > 0))
      .filter((bases) => bases.length > 0);
    return found.map((bases): [Base[], number] => [bases, weight / found.length]);
  });
  let base: Base;
  if (kinds.length > 0) {
    const options = weighted(kinds);
    base = options[options.length - 1 - Math.floor(simRandom() * Math.min(2, options.length))];
  } else {
    base = pickBase(ilvl, cls, IMBUE_TYPES, 'best');
    for (let tries = 1; tries < GAMBLE_TRIES && !favours(cls, base); tries++) base = pickBase(ilvl, cls, IMBUE_TYPES, 'best');
  }
  return { id: newId(), base: base.name, type: base.type, rarity: 'normal', name: base.name, level, mods: base.implicit ? [{ ...base.implicit }] : [] };
}

/**
 * Charsi's Imbue (D2's Tools of the Trade, HOR-380): `offered`'s base made one of its uniques of item level `ilvl`,
 * picked by D2's rarity as a gamble's (the owner's call, 8 Nov, HOR-5887: D2's rare was hardly worth her price). A base
 * with none in reach makes a rare, as D2's Imbue always does, its affixes rolled for minute `level`.
 */
export function imbue(offered: Item, ilvl: number, level: number, cls: ClassName): Item {
  const eligible = uniquesOf(offered.base, ilvl);
  if (eligible.length > 0) return makeUnique(weighted(eligible.map((def): [UniqueDef, number] => [def, UNIQUE_WEIGHT.get(def)!])), level, ilvl);
  return rollOn(BASE_BY_NAME.get(offered.base)!, 'rare', level, ilvl, cls);
}

// A base's cost, which gambling's price goes by: this game's stand-in for D2's cost column (armor.txt, weapons.txt,
// misc.txt), which neither BASES nor itemstats.json carry and whose thousands of gold belong to D2's economy. A later
// base costs more; rings and amulets most, as D2's gamble costs make them.
const BASE_COST = 300;
const BASE_COST_PER_MINUTE = 10;
const JEWELRY_COST: Partial<Record<ItemType, number>> = { ring: 450, amulet: 600 };

/** What `item`'s base costs (see BASE_COST). */
export function baseCost(item: Item): number {
  return JEWELRY_COST[item.type] ?? BASE_COST + (BASE_BY_NAME.get(item.base)?.level ?? 0) * BASE_COST_PER_MINUTE;
}

/**
 * How often the circlets' kind comes up beside a helm's (HOR-311): D2's armor.txt rarity, which its treasure classes
 * pick a base of an armo group by, is 1 for each circlet against 4 for most helms, 4 in all against the helms' 81. So
 * circlets drop wherever their bases are in reach, as D2's do, and at about D2's share of heads (3 in a hundred over
 * armor.txt): 2 in a hundred, where as one of the head kind's two highest bases they were 11 to 14 in a hundred in
 * Normal's and Nightmare's Act V and none in Nightmare's and Hell's Act I.
 */
const CIRCLET_KIND = 'circlet';
const CIRCLET_WEIGHT = 4 / 81;

/**
 * Each type's bases by kind (a bow, a mace, a primal helm, a circlet), each kind lowest qlvl first. Circlets are a kind
 * of their own (HOR-311): D2's own item type (circ), not a helm.
 */
const KINDS = (() => {
  const byType = new Map<ItemType, Map<string, Base[]>>();
  for (const base of [...BASES].sort((a, b) => a.qlvl - b.qlvl)) {
    const kinds = byType.get(base.type) ?? new Map<string, Base[]>();
    byType.set(base.type, kinds);
    const kind = base.kind ?? (base.cls ? `${base.type}-${base.cls}` : base.itype === 'circ' ? CIRCLET_KIND : base.type);
    kinds.set(kind, [...(kinds.get(kind) ?? []), base]);
  }
  return byType;
})();

/**
 * A random item type, then a kind of it (a bow, a mace, a primal helm, a circlet), the playing class's own kinds more
 * likely than another class's and circlets at D2's rarity (CIRCLET_WEIGHT), then a base of that kind the drop's
 * treasure class (of level `treasure`) reaches, as D2 picks it (HOR-330): its group by the Equip chain's odds
 * (groupOdds), and the base by its share of that group, its armor.txt or weapons.txt rarity over the group's. A
 * Charsi's stock, her imbue's base and carried gear (`best`, DropOptions.bestBases) keep HOR-220's pick: one of the
 * kind's two highest bases in reach. A gamble's offer is D2's own pick (gambleOffer).
 */
function pickBase(treasure: number, cls?: ClassName, types = TYPE_WEIGHTS, rule: 'drop' | 'best' = 'drop'): Base {
  const cap = baseCap(treasure);
  const type = weighted(types);
  // A charm (HOR-1367): one of the three, as D2's Jewelry treasure classes pick cm1, cm2 and cm3 alike (2 each), at any
  // treasure class level, their qlvl only raising the affix level's floor (affixLevel).
  if (type === 'charm') return pick(CHARM_BASES);
  // A jewel (HOR-4663): D2's one, at any treasure class level, as the charms.
  if (type === 'jewel') return BASE_BY_NAME.get(JEWEL)!;
  // A quiver (HOR-715): Arrows or Bolts alike, at any treasure class level, as D2's Ammo class.
  if (type === 'quiver') return pick(QUIVER_BASES);
  const kinds = [...KINDS.get(type)!].flatMap(([kind, bases]): [Base[], number][] => {
    const reached = bases.filter((base) => base.qlvl <= cap);
    if (reached.length === 0) return [];
    return [[reached, (!cls || favours(cls, bases[0]) ? 1 : OTHER_KIND_WEIGHT) * (kind === CIRCLET_KIND ? CIRCLET_WEIGHT : 1)]];
  });
  // Nothing of the type that low (never with D2's lowest treasure class, whose bases reach qlvl 3): its lowest base.
  if (kinds.length === 0) return [...KINDS.get(type)!.values()].flat().reduce((a, b) => (b.qlvl < a.qlvl ? b : a));
  const options = weighted(kinds);
  if (rule === 'best') return options[options.length - 1 - Math.floor(simRandom() * Math.min(2, options.length))];
  const group = type === 'weapon' ? 'weap' : 'armo';
  const odds = groupOdds(treasure, group);
  const share = (base: Base) => ((odds.get(groupOf(base.qlvl)) ?? 0) * rarityOf(base)) / GROUP_RARITY[group][groupOf(base.qlvl) / 3 - 1];
  const weights = options.map((base): [Base, number] => [base, share(base)]);
  // Rings and amulets are no group's: their one base.
  return weights.some(([, w]) => w > 0) ? weighted(weights) : options[options.length - 1];
}

/**
 * Whether the item is one of `cls`'s own: a base it finds as its own (favours) with no other class's skill mods, so all
 * of it works for that class. Anything else is for the stash, another hero's, or Charsi.
 */
export function suitsClass(item: Item, cls: ClassName): boolean {
  const base = BASE_BY_NAME.get(item.base);
  return !!base && favours(cls, base) && itemClasses(item).every((c) => c === cls);
}

/** Whether `cls` finds the base named `name` as one of its own (favours): Tools of the Trade's bases (HOR-8682). */
export function classBase(cls: ClassName, name: string): boolean {
  const base = BASE_BY_NAME.get(name);
  return !!base && favours(cls, base);
}

/**
 * Whether `cls` finds `base` as one of its own: its class item, a weapon it wields or that weapon's quiver (any armour
 * or jewellery is everyone's).
 */
function favours(cls: ClassName, base: Base) {
  if (base.cls) return base.cls === cls;
  // A quiver (HOR-715) is a class's whose drops favour its weapon: Arrows a bow's, Bolts a crossbow's.
  if (base.quiverOf) return WIELDS[cls].includes(base.quiverOf === 'bow' ? 'bow' : 'crossbow');
  return !base.kind || WIELDS[cls].includes(base.kind);
}

function weighted<T>(options: [T, number][]): T {
  let roll = simRandom() * options.reduce((sum, [, w]) => sum + w, 0);
  for (const [option, w] of options) {
    roll -= w;
    if (roll < 0) return option;
  }
  return options[options.length - 1][0];
}

/** An item's affixes as they roll: its base, what decides which affixes it can have, and what it has so far. */
interface AffixRoll {
  base: Base;
  /** D2's item level, which this game's own affixes go by (ownAffixLevel). */
  ilvl: number;
  /** D2's affix level, which its rows go by (affixLevel). */
  alvl: number;
  rare: boolean;
  /** The class finding it, whose +skills it rolls (affixFits). */
  playing?: ClassName;
  mods: Mod[];
  affixes: Affix[];
}

// weapons.txt and armor.txt "magic lvl": staves, wands and orbs 1, circlets 3, 8, 13 and 18 by tier. The Elite wands
// (Polished, Ghost, Lich and Unearthed Wand) have none in 1.14 (HOR-1021), only the Normal and Exceptional ones.
const MAGIC_LEVELS: Record<string, number> = { staf: 1, wand: 1, orb: 1 };
const CIRCLET_MAGIC_LEVELS: Record<string, number> = { ci0: 3, ci1: 8, ci2: 13, ci3: 18 };
const NO_MAGIC_LEVEL = new Set(['7wn', '7yw', '7bw', '7gw']);

/** The base's weapons.txt / armor.txt magic lvl, 0 for none. */
const magicLevel = (base: Pick<Base, 'itype' | 'code'>) => (NO_MAGIC_LEVEL.has(base.code) ? 0 : (CIRCLET_MAGIC_LEVELS[base.code] ?? MAGIC_LEVELS[base.itype] ?? 0));

/**
 * A D2 row's weight on `base` (D2MOO ItemsMagic.cpp ComputeAffixFrequency, HOR-1021): its level × its frequency on a
 * base with a magic lvl, which favours its higher rows as its affix level opens them; its frequency alone otherwise.
 */
const rowWeight = (base: Pick<Base, 'itype' | 'code'>, row: { level: number; frequency: number; skiller?: true }) =>
  (magicLevel(base) > 0 ? row.level * row.frequency : row.frequency) * (row.skiller ? SKILLER_WEIGHT : 1);

/**
 * The skillers' knob (HOR-1367, the loot model's way: HOR-993), on top of D2's frequency 1 for each: how much more often
 * a Grand Charm's prefix is one of them than D2's frequency makes it. Set against the plan's measured targets
 * (docs/balance/2026-10-25-charms.md).
 */
export const SKILLER_WEIGHT = 26;

/**
 * D2's affix level of an item of level `ilvl` on `base`, which its affixes' level and maxlevel are held to: the item
 * level (at least the base's qlvl, at most 99) plus the base's magic lvl; without one, less half its qlvl, or twice the
 * item level less 99 once that is more. At most 99.
 */
export function affixLevel(base: Pick<Base, 'qlvl' | 'itype' | 'code'>, ilvl: number): number {
  const level = Math.max(Math.min(ilvl, 99), base.qlvl);
  const magic = magicLevel(base);
  const half = Math.floor(base.qlvl / 2);
  return Math.min(99, magic > 0 ? level + magic : level < 99 - half ? level - half : 2 * level - 99);
}

/**
 * The item level this game's own affix rolls from (HOR-220): the item level a Normal run's drops have at its minute
 * (itemLevelAt), so on Normal it rolls from the same minute as before, and on Nightmare and Hell by their item levels
 * rather than a few minutes ahead: Nightmare's first drops (item level 36) have the tiers of Normal's 25th minute.
 */
const ownAffixLevel = (a: Affix) => itemLevelAt(a.level, 'normal');

/** Whether the affix can roll yet: this game's own by the item level, D2's rows by D2's affix level and rare column. */
function inReach(a: Affix, { ilvl, alvl, rare }: AffixRoll) {
  if (!a.d2) return ownAffixLevel(a) <= ilvl;
  return a.d2.level <= alvl && alvl <= (a.d2.maxLevel ?? Infinity) && !(rare && a.d2.magicOnly);
}

/**
 * D2 allows an item one affix of a group (each table numbers its own: a fire prefix and a fire suffix can go together);
 * this game's own, one of a stat. The class's +skills prefixes, to its skills or to one of its trees, are all D2's
 * group 125 (magicprefix.txt), so a rare takes one at most (HOR-1020), not +3 to each of its three trees.
 */
const exclusive = (a: Affix) => (a.cls ? 'prefix:125' : a.d2 ? `${a.kind}:${a.d2.group}` : a.stat);

// Poison too (HOR-230): D2's fourth element.
const ELEMENT_DAMAGE = new Set<StatId>(['fireMinDamage', 'coldMinDamage', 'lightningMinDamage', 'poisonMinDamage']);
// The four resistances and res-all (HOR-258), one family as the elements' damage is.
const RESISTANCES = new Set<StatId>(ALL_RESISTS);
/**
 * The families this game's own affixes keep their share by (pickAffix): the class's +skills as one, each of this game's
 * own stats, and, as they were counted beside them before HOR-329, each D2 stat, an element's added damage as one, the
 * resistances as one, and a D2 group that took the place of one of this game's own (D2Affix.heir) as that one.
 */
const familyOf = (a: Affix) =>
  a.cls ? 'class' : (a.d2?.heir ?? (ELEMENT_DAMAGE.has(a.stat) ? 'element' : RESISTANCES.has(a.stat) ? 'resist' : a.stat));

// The prefixes or suffixes each base takes, for each class playing: worked out once, as rolls ask for them often.
const FITTING = new Map<string, Affix[]>();
function fitting(base: Base, kind: Affix['kind'], playing: ClassName | undefined) {
  const key = `${base.name}|${kind}|${playing ?? ''}${warlockPoolsAside() ? '|classic' : ''}`;
  let list = FITTING.get(key);
  if (!list) FITTING.set(key, (list = AFFIXES.filter((a) => a.kind === kind && affixFits(a, base, playing) && !(warlockPoolsAside() && WARLOCK_AFFIXES.has(a)))));
  return list;
}

/**
 * Adds an affix the roll's base takes (affixFits, for the class playing) and can have yet (inReach), of a group (or, for
 * this game's own, a stat) the item hasn't already; returns it, or null if none fit.
 */
function pickAffix(roll: AffixRoll, kind: Affix['kind']) {
  const { base, playing, mods } = roll;
  const taken = new Set(roll.affixes.map(exclusive));
  const options = fitting(base, kind, playing).filter((a) => inReach(a, roll) && !taken.has(exclusive(a)));
  if (options.length === 0) return null;
  // HOR-329: D2's rows by their frequency, among all that fit, as D2 picks them (by level × frequency on a base with a
  // magic lvl, HOR-1021: rowWeight); families only where this game's own need them. The class's +skills (HOR-223's
  // rule, kept as D2's rows came in, HOR-281) have the chance they had
  // beside this game's own prefix stats alone, 1 / (1 + those available here), a D2 group that took the place of one
  // (HOR-232's group 111, HOR-258's group 101, HOR-313's group 114) counting as that one; then one of the class's
  // stats, and the strongest of its tiers this minute. This game's own other stats (of Attraction) keep the share one
  // family had: 1 / the families (familyOf) the roll could take. A rare's prefix already rolled from one of D2's other
  // families (a resistance, mana, Attack Rating, an element: no heir) takes the place of one of this game's own, as an
  // own prefix in its place would have (HOR-353): so a rare Necromancer's head or amulet whose first prefix is a
  // resistance doesn't leave its second a coin toss against an own family still free. A magic item has one prefix, so
  // its share is as it was.
  let pool = options;
  if (kind === 'prefix' && options.some((a) => a.cls)) {
    const used = roll.affixes.filter((a) => a.kind === 'prefix' && !a.cls && a.d2 && !a.d2.heir).length;
    const own = Math.max(0, new Set(options.filter((a) => !a.cls && (!a.d2 || a.d2.heir)).map(familyOf)).size - used);
    const classes = options.filter((a) => a.cls);
    pool = simRandom() < 1 / (1 + own) || classes.length === options.length ? classes : options.filter((a) => !a.cls);
  }
  let affix: Affix;
  const ownStats = [...new Set(pool.filter((a) => !a.d2).map((a) => a.stat))];
  const families = new Set(pool.map(familyOf)).size;
  if (ownStats.length > 0 && (ownStats.length === families || simRandom() < ownStats.length / families)) {
    // One of this game's own stats, then the strongest of its tiers available this minute.
    const stat = pick(ownStats);
    const tiers = pool.filter((a) => !a.d2 && a.stat === stat);
    affix = tiers[tiers.length - 1 - Math.floor(simRandom() * Math.min(3, tiers.length))];
  } else {
    affix = weighted(pool.filter((a) => a.d2).map((a): [Affix, number] => [a, rowWeight(base, a.d2!)]));
  }
  // A poison row's length goes on its min's mod. Its max is dmg-pois's mod1max as it is (Properties.txt func2 16, no
  // roll); an element's max damage rolls in its own range.
  const value = ({ min, max }: { min: number; max: number }) => min + Math.floor(simRandom() * (max - min + 1));
  // res-all's other resistances take its one roll (Properties.txt res-all func2-4 3).
  const { length, also, alike = [] } = affix.d2 ?? {};
  const rolled = value(affix);
  mods.push({ stat: affix.stat, value: rolled, ...(length && { length }) });
  for (const stat of alike) mods.push({ stat, value: rolled });
  if (also) mods.push({ stat: also.stat, value: length ? also.max : value(also) });
  roll.affixes.push(affix);
  return affix;
}

/**
 * The D2 rows a magic or rare `kind` roll on the base named `base` at item level `ilvl` picks among, with their D2
 * weight (pickAffix, HOR-329; rowWeight, HOR-1021): every row that fits and is in reach, the class's +skills and this
 * game's own aside.
 */
export function affixWeights(base: string, kind: Affix['kind'], ilvl: number, rarity: 'magic' | 'rare'): { name: string; weight: number }[] {
  const known = BASE_BY_NAME.get(base)!;
  const roll: AffixRoll = { base: known, ilvl, alvl: affixLevel(known, ilvl), rare: rarity === 'rare', mods: [], affixes: [] };
  return fitting(known, kind, undefined)
    .filter((a) => a.d2 && inReach(a, roll))
    .map((a) => ({ name: a.name, weight: rowWeight(known, a.d2!) }));
}

function pick<T>(list: T[]): T {
  return list[Math.floor(simRandom() * list.length)];
}

/**
 * A magic affix group as Tools of the Trade offers it as one line (HOR-8111, craft.ts): its stat (with res-all's other
 * resistances, `alike`, and an element's max damage, `also`), and the span its rows roll over on the base, the lowest
 * row's least to the highest row's most (+Life 1-60). A D2 group is its D2 rows'; one of this game's own, its stat's.
 */
export interface AffixGroup {
  key: string;
  kind: Affix['kind'];
  stat: StatId;
  min: number;
  max: number;
  alike?: StatId[];
  also?: { stat: StatId; min: number; max: number };
  /** A class's +skills: offered only to that class. */
  cls?: ClassName;
}

/**
 * The magic affix groups that roll on the base named `base` for `cls` (HOR-8111): every affix its D2 rows allow there,
 * the class's own +skills among them, none of a charm's or a jewel's, nor a poison row (its length is its own) or the
 * Grand Charm's skillers. Each group once, at its whole span.
 */
export function affixGroups(base: string, cls: ClassName): AffixGroup[] {
  const known = BASE_BY_NAME.get(base);
  if (!known) return [];
  const groups = new Map<string, AffixGroup>();
  for (const a of AFFIXES) {
    if (isCharmAffix(a) || isJewelAffix(a) || a.d2?.skiller || a.d2?.length || !affixFits(a, known, cls)) continue;
    const key = a.d2 ? `g${a.d2.group}:${a.stat}` : `s:${a.stat}`;
    const [min, max] = [Math.min(a.min, a.max), Math.max(a.min, a.max)];
    const had = groups.get(key);
    const also = a.d2?.also;
    if (!had) {
      groups.set(key, {
        key,
        kind: a.kind,
        stat: a.stat,
        min,
        max,
        ...(a.d2?.alike && { alike: [...a.d2.alike] }),
        ...(also && { also: { stat: also.stat, min: Math.min(also.min, also.max), max: Math.max(also.min, also.max) } }),
        ...(a.cls && { cls: a.cls }),
      });
      continue;
    }
    had.min = Math.min(had.min, min);
    had.max = Math.max(had.max, max);
    if (also && had.also) had.also = { stat: had.also.stat, min: Math.min(had.also.min, also.min, also.max), max: Math.max(had.also.max, also.min, also.max) };
  }
  return [...groups.values()];
}

/**
 * A crafted item's parts on the base named `base` (HOR-8111, craft.ts craftedItem): its type, its base's own stat and
 * what its D2 stats do here (as a unique's), and an armour's defense, drawn from `seed`.
 */
export function craftedParts(base: string, stats: ItemStat[], seed: number): Pick<Item, 'type' | 'mods' | 'defense'> | null {
  const known = BASE_BY_NAME.get(base);
  if (!known) return null;
  const rolled = seeded(seed, () => rolledUnique(known, stats));
  return { type: known.type, ...rolled };
}

/** The base named `name`'s inventory size, item type and class, or null for none the game has (HOR-8111). */
export function baseOf(name: string): Pick<Base, 'name' | 'type' | 'itype' | 'cls' | 'code' | 'qlvl' | 'kind'> | null {
  return BASE_BY_NAME.get(name) ?? null;
}

/** Every affix name of `kind` an item can roll, for the Korean names' coverage (HOR-1069). */
export function affixNames(kind: Affix['kind']): string[] {
  return [...new Set(AFFIXES.filter((a) => a.kind === kind).map((a) => a.name))];
}

/** Where new ids come from instead of the device's draw and clock (makingIds): an online action's (HOR-7088). */
let idMaker: (() => string) | null = null;

/**
 * `body` with every new id from `make`: an online action's, made from the seed and time the server gave it
 * (saveActions.ts onlineId), so the server and the game's copy make the same ids. The id's draw is still taken, so an
 * item rolls the same as it would offline.
 */
export function makingIds<T>(make: () => string, body: () => T): T {
  const was = idMaker;
  idMaker = make;
  try {
    return body();
  } finally {
    idMaker = was;
  }
}

/**
 * The clock a new item's id takes its millisecond from: the device's, or an online run's own (HOR-7090: the server's
 * time as its ticket was given plus the world's time), so the same run makes the same ids wherever it plays, its replay
 * on the server too. A wall clock there gave an item another id in the replay, and what goes by an item's id (the
 * order she weighs her finds in) played otherwise from then on.
 */
let idClock: (() => number) | null = null;
export function useIdClock(clock: (() => number) | null) {
  idClock = clock;
}

/** A new item's save id: 8 characters drawn, then the millisecond it was made (its last 8). */
export function newId() {
  const drawn = idRandom();
  return idMaker ? idMaker() : drawn.toString(36).slice(2, 10) + Math.floor(idClock ? idClock() : Date.now()).toString(36);
}

/**
 * The class's starting weapon's speed (WSM) and D2 average damage (HOR-6337): what D2's recipe strikes with while no
 * weapon is worn, as the hero is drawn holding it (attack.ts).
 */
export function startingWeaponSpeed(cls: ClassName) {
  return BASE_BY_NAME.get(STARTING_BASES[cls])?.speed ?? 0;
}

export function startingWeaponAverage(cls: ClassName) {
  const [min, max] = startingWeaponDamage(cls);
  return (min + max) / 2;
}

/** The class's starting weapon's least and most damage, D2's (weapons.txt), as startingWeaponAverage reads them. */
export function startingWeaponDamage(cls: ClassName): [number, number] {
  const base = BASE_BY_NAME.get(STARTING_BASES[cls]);
  if (!base) return [0, 0];
  const damage = baseDamage(base, false);
  return damage.two ?? damage.one ?? [0, 0];
}

